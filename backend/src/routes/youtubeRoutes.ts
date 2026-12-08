import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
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
    };
  }>('/api/search', async (request, reply) => {
    const { q, filter, summary, continuation } = request.query;

    if (continuation && continuation.trim()) {
      const result = await youtube.searchContinuation(continuation.trim());
      return reply.send(result);
    }

    if (!q || !q.trim()) {
      return reply.status(400).send({ error: 'Missing required query parameter: q' });
    }

    const query = q.trim();
    if (summary === '1' || summary === 'true') {
      const summaryPage = await youtube.searchSummary(query);
      return reply.send(summaryPage);
    }

    const filterValue = parseSearchFilter(filter) ?? (filter ? undefined : SearchFilter.SONG);
    const result = await youtube.search(query, filterValue);
    return reply.send(result);
  });

  app.get<{
    Querystring: {
      continuation?: string;
      browseId?: string;
      params?: string;
    };
  }>('/api/home', async (request, reply) => {
    const { continuation, browseId, params } = request.query;
    const homePage = await youtube.home(continuation, browseId, params);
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
