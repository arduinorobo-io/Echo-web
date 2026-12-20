import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import {
  CACHE_TTL_10_MIN,
  CACHE_TTL_15_MIN,
  homeRouteCache,
  searchRouteCache,
} from '../lib/ttlCache.js';
import { SearchFilter, youtube, type SearchFilterValue } from '../youtube/innertube.js';
import {
  getIframeStreamPayload,
  resolveDirectStream,
  resolveStreamForMode,
} from '../youtube/streamResolver.js';

function sanitizeFilename(input: string): string {
  const cleaned = input.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 100) || 'audio';
}

function getExtensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('ogg') || lower.includes('opus')) return 'ogg';
  return 'm4a';
}

function parseSearchFilter(raw?: string): SearchFilterValue | undefined {
  if (!raw) return undefined;
  const key = raw.trim().toUpperCase();
  if (key in SearchFilter) {
    return SearchFilter[key as keyof typeof SearchFilter];
  }
  return undefined;
}

export async function registerYoutubeRoutes(app: FastifyInstance): Promise<void> {
  app.get<{
    Querystring: {
      q?: string;
      filter?: string;
      summary?: string;
      continuation?: string;
      refresh?: string;
    };
  }>('/api/search', async (request, reply) => {
    const { q, filter, summary, continuation, refresh } = request.query;
    const bypass = refresh === '1' || refresh === 'true';

    if (continuation && continuation.trim()) {
      const contKey = `cont:${continuation.trim()}`;
      const result = await searchRouteCache.getOrLoad(
        contKey,
        () => youtube.searchContinuation(continuation.trim()),
        {
          ttlMs: CACHE_TTL_10_MIN,
          bypass,
          shouldCache: (v) => (v as { items?: unknown[] }).items?.length !== 0,
        },
      );
      return reply.send(result);
    }

    if (!q || !q.trim()) {
      return reply.status(400).send({ error: 'Missing required query parameter: q' });
    }

    const query = q.trim();
    if (summary === '1' || summary === 'true') {
      const summaryKey = `summary:${query.toLowerCase()}`;
      const summaryPage = await searchRouteCache.getOrLoad(
        summaryKey,
        () => youtube.searchSummary(query),
        {
          ttlMs: CACHE_TTL_10_MIN,
          bypass,
          shouldCache: (v) => (v as { ranked?: unknown[] }).ranked?.length !== 0,
        },
      );
      return reply.send(summaryPage);
    }

    const filterValue = parseSearchFilter(filter) ?? (filter ? undefined : SearchFilter.SONG);
    const searchKey = `search:${filter?.trim().toUpperCase() || 'SONG'}:${query.toLowerCase()}`;
    const result = await searchRouteCache.getOrLoad(
      searchKey,
      () => youtube.search(query, filterValue),
      {
        ttlMs: CACHE_TTL_10_MIN,
        bypass,
        shouldCache: (v) => (v as { items?: unknown[] }).items?.length !== 0,
      },
    );
    return reply.send(result);
  });

  app.post<{
    Body: { clue?: string };
  }>('/api/search/clue', async (request, reply) => {
    const clue = String(request.body?.clue ?? '').trim();
    if (clue.length < 3) {
      return reply.status(400).send({
        error: 'Enter at least 3 characters describing lyrics, artist, scene, or vibe.',
      });
    }

    const cacheKey = `clue:${clue.toLowerCase()}`;
    const cached = searchRouteCache.get(cacheKey) as
      | {
          clue: string;
          results: Array<{ song: unknown; reason: string }>;
        }
      | undefined;
    if (cached) {
      return reply.send({ ...cached, cached: true });
    }

    interface ClueAiResponse {
      matches?: Array<{
        title?: string;
        artist?: string;
        reason?: string;
      }>;
    }

    try {
      const { generateGeminiJson } = await import('../ai/geminiClient.js');
      const parsed = await generateGeminiJson<ClueAiResponse>({
        systemInstruction: [
          'You are an expert music detective specializing in Global, English, Hindi/Bollywood, Punjabi, Sufi, and Indie music.',
          'Given a user clue (fragment/misheard lyrics, music video scene, movie context, artist description, or mood vibe), identify up to 5 real released songs that best match.',
          'Respond strictly in JSON: {"matches":[{"title":"Song Title","artist":"Primary Artist","reason":"Short 1-sentence reason <= 18 words"}]}',
          'Do not invent fake songs. Rank the strongest match first.',
        ].join(' '),
        userPrompt: `Clue: ${clue}`,
      });

      const candidates = (parsed?.matches ?? [])
        .map((m) => ({
          title: String(m?.title ?? '').trim(),
          artist: String(m?.artist ?? '').trim(),
          reason: String(m?.reason ?? 'Matches your clue').trim(),
        }))
        .filter((m) => m.title.length > 0)
        .slice(0, 5);

      if (candidates.length === 0) {
        return reply.send({ clue, results: [], cached: false });
      }

      const settled = await Promise.allSettled(
        candidates.map(async (candidate) => {
          const query = `${candidate.title} ${candidate.artist}`.trim();
          const songRes = await youtube.search(query, SearchFilter.SONG);
          const matchedSong = (songRes.items ?? []).find((item) => item.type === 'song');
          if (matchedSong) {
            return { song: matchedSong, reason: candidate.reason };
          }
          const anyRes = await youtube.search(query, undefined);
          const fallbackSong = (anyRes.items ?? []).find((item) => item.type === 'song');
          if (fallbackSong) {
            return { song: fallbackSong, reason: candidate.reason };
          }
          return null;
        }),
      );

      const seenIds = new Set<string>();
      const results: Array<{ song: { id: string }; reason: string }> = [];
      for (const outcome of settled) {
        if (outcome.status !== 'fulfilled' || !outcome.value) continue;
        const song = outcome.value.song as { id?: string };
        if (!song?.id || seenIds.has(song.id)) continue;
        seenIds.add(song.id);
        results.push({ song: song as { id: string }, reason: outcome.value.reason });
      }

      const payload = { clue, results };
      if (results.length > 0) {
        searchRouteCache.set(cacheKey, payload, CACHE_TTL_10_MIN);
      }
      return reply.send({ ...payload, cached: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to run AI clue search';
      const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
      return reply.status(status).send({ error: msg });
    }
  });

  app.get<{
    Querystring: {
      continuation?: string;
      browseId?: string;
      params?: string;
      refresh?: string;
    };
  }>('/api/home', async (request, reply) => {
    const { continuation, browseId, params, refresh } = request.query;
    const bypass = refresh === '1' || refresh === 'true';
    const key = `home:${browseId ?? 'FEmusic_home'}:${params ?? ''}:${continuation ?? ''}`;
    const homePage = await homeRouteCache.getOrLoad(
      key,
      () => youtube.home(continuation, browseId, params),
      {
        ttlMs: CACHE_TTL_15_MIN,
        bypass,
        shouldCache: (v) => ((v as { sections?: unknown[] }).sections?.length ?? 0) > 0,
      },
    );
    return reply.send(homePage);
  });

  app.get<{
    Params: { browseId: string };
    Querystring: { withSongs?: string };
  }>('/api/album/:browseId', async (request, reply) => {
    const { browseId } = request.params;
    const withSongs = request.query.withSongs !== 'false';
    const albumPage = await youtube.album(browseId, withSongs);
    return reply.send(albumPage);
  });

  app.get<{
    Params: { browseId: string };
  }>('/api/artist/:browseId', async (request, reply) => {
    const { browseId } = request.params;
    const artistPage = await youtube.artist(browseId);
    return reply.send(artistPage);
  });

  app.get<{
    Params: { playlistId: string };
  }>('/api/playlist/:playlistId', async (request, reply) => {
    const { playlistId } = request.params;
    const playlistPage = await youtube.playlist(playlistId);
    return reply.send(playlistPage);
  });

  app.get<{
    Params: { videoId: string };
    Querystring: { continuation?: string; playlistId?: string; includeRelated?: string };
  }>('/api/radio/:videoId', async (request, reply) => {
    const { videoId } = request.params;
    const { continuation, playlistId, includeRelated } = request.query;

    const nextResult = await youtube.next({ videoId, playlistId }, continuation);
    if (
      (includeRelated === '1' || includeRelated === 'true') &&
      nextResult.relatedEndpoint
    ) {
      const related = await youtube.related(nextResult.relatedEndpoint).catch(() => null);
      return reply.send({ ...nextResult, related });
    }

    return reply.send(nextResult);
  });

  app.get<{
    Params: { videoId: string };
    Querystring: { resolve?: string; mode?: string; forceOpus?: string; refresh?: string };
  }>('/api/stream/:videoId', async (request, reply) => {
    const { videoId } = request.params;
    const requestedMode = request.query.mode;

    if (config.streamMode === 'iframe' || requestedMode === 'iframe') {
      const payload = await getIframeStreamPayload(videoId);
      return reply.send(payload);
    }

    if (request.query.resolve === '1' || request.query.resolve === 'true') {
      const resolved = await resolveStreamForMode(videoId);
      return reply.send(resolved);
    }

    const forceOpus = request.query.forceOpus === '1' || request.query.forceOpus === 'true';
    const forceRefresh = request.query.refresh === '1' || request.query.refresh === 'true';

    let extracted = await resolveDirectStream(videoId, { forceOpus, forceRefresh });
    const rangeHeader = request.headers.range;

    const buildUpstreamHeaders = (streamHeaders: Record<string, string>): Record<string, string> => {
      const out: Record<string, string> = { ...streamHeaders };
      if (rangeHeader) {
        out.Range = rangeHeader;
      }
      return out;
    };

    let upstream = await fetch(extracted.url, {
      method: 'GET',
      headers: buildUpstreamHeaders(extracted.headers),
    });

    // Retry once with a freshly solved URL if upstream rejects cached URL with 403.
    if (upstream.status === 403 && !forceRefresh) {
      extracted = await resolveDirectStream(videoId, { forceOpus, forceRefresh: true });
      upstream = await fetch(extracted.url, {
        method: 'GET',
        headers: buildUpstreamHeaders(extracted.headers),
      });
    }

    if (!upstream.ok && upstream.status !== 206) {
      return reply.status(502).send({
        error: `Upstream YouTube audio stream returned HTTP ${upstream.status}`,
        videoId,
        clientName: extracted.clientName,
      });
    }

    const contentType = upstream.headers.get('content-type') || extracted.mimeType || 'audio/mp4';
    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');

    reply.code(upstream.status);
    reply.header('Content-Type', contentType);
    reply.header('Accept-Ranges', 'bytes');
    reply.header('Cache-Control', 'no-store');
    if (contentLength) reply.header('Content-Length', contentLength);
    if (contentRange) reply.header('Content-Range', contentRange);

    if (!upstream.body) {
      return reply.send(Buffer.alloc(0));
    }

    const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
    return reply.send(nodeStream);
  });

  app.get<{
    Params: { videoId: string };
    Querystring: { forceOpus?: string };
  }>('/api/download/:videoId', async (request, reply) => {
    const { videoId } = request.params;

    if (config.streamMode === 'iframe') {
      return reply.status(400).send({
        error: 'Direct audio downloads are disabled when STREAM_MODE=iframe',
        mode: 'iframe',
        videoId,
      });
    }

    const forceOpus = request.query.forceOpus === '1' || request.query.forceOpus === 'true';
    const extracted = await resolveDirectStream(videoId, { forceOpus });
    const rangeHeader = request.headers.range;

    const headers: Record<string, string> = { ...extracted.headers };
    if (rangeHeader) headers.Range = rangeHeader;

    const upstream = await fetch(extracted.url, {
      method: 'GET',
      headers,
    });

    if (!upstream.ok && upstream.status !== 206) {
      return reply.status(502).send({
        error: `Upstream download stream returned HTTP ${upstream.status}`,
        videoId,
      });
    }

    const mimeType = upstream.headers.get('content-type') || extracted.mimeType || 'audio/mp4';
    const ext = getExtensionFromMime(mimeType);
    const titlePart = extracted.title ? sanitizeFilename(extracted.title) : videoId;
    const filename = `${titlePart}.${ext}`;

    reply.code(upstream.status);
    reply.header('Content-Type', mimeType);
    reply.header('Accept-Ranges', 'bytes');
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);

    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    if (contentLength) reply.header('Content-Length', contentLength);
    if (contentRange) reply.header('Content-Range', contentRange);

    if (!upstream.body) {
      return reply.send(Buffer.alloc(0));
    }

    const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
    return reply.send(nodeStream);
  });
}
