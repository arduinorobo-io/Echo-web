import type { FastifyInstance } from 'fastify';
import { generateGeminiJson } from '../ai/geminiClient.js';
import { CACHE_TTL_60_MIN, lyricsTranslateCache } from '../lib/ttlCache.js';
import { getLyrics } from '../lyrics/LrcLib.js';
import { sponsorBlockRepository } from '../sponsorblock/SponsorBlockRepository.js';

interface LyricsTranslateAiJson {
  translatedLines?: string[];
  meaning?: string;
}

export async function registerMediaMetaRoutes(app: FastifyInstance): Promise<void> {
  app.get<{
    Params: { videoId: string };
  }>('/api/sponsorblock/:videoId', async (request, reply) => {
    const { videoId } = request.params;
    const segments = await sponsorBlockRepository.getSkipSegments(videoId).catch(() => []);
    return reply.send({ videoId, segments });
  });

  app.get<{
    Querystring: {
      track?: string;
      artist?: string;
      duration?: string;
      album?: string;
      videoId?: string;
    };
  }>('/api/lyrics', async (request, reply) => {
    const track = request.query.track?.trim() ?? '';
    const artist = request.query.artist?.trim() ?? '';

    if (!track && !request.query.videoId?.trim()) {
      return reply.status(400).send({
        error: 'track or videoId query parameter is required',
      });
    }

    const durationParsed = request.query.duration
      ? Number.parseFloat(request.query.duration)
      : undefined;
    const duration =
      durationParsed !== undefined && Number.isFinite(durationParsed) && durationParsed > 0
        ? durationParsed
        : undefined;

    try {
      const result = await getLyrics({
        track,
        artist,
        duration,
        album: request.query.album?.trim() || undefined,
        videoId: request.query.videoId?.trim() || undefined,
      });

      if (!result) {
        return reply.status(404).send({
          error: 'Lyrics not found',
          track,
          artist,
          lines: [],
        });
      }

      return reply.send(result);
    } catch (err) {
      request.log.warn({ err, track, artist }, 'Lyrics lookup error');
      return reply.status(404).send({
        error: 'Lyrics unavailable',
        track,
        artist,
        lines: [],
      });
    }
  });

  app.post<{
    Body: {
      videoId?: string;
      lyrics?: string | string[];
      title?: string;
      artist?: string;
      targetLanguage?: 'English' | 'Hinglish' | string;
    };
  }>('/api/lyrics/translate', async (request, reply) => {
    const body = request.body ?? {};
    const title = body.title?.trim() ?? '';
    const artist = body.artist?.trim() ?? '';
    const rawTarget = body.targetLanguage?.trim() ?? 'English';
    const targetLanguage = /^hinglish$/i.test(rawTarget) ? 'Hinglish' : 'English';

    const inputLines: string[] = Array.isArray(body.lyrics)
      ? body.lyrics.map((l) => String(l ?? ''))
      : typeof body.lyrics === 'string'
        ? body.lyrics.split(/\r?\n/)
        : [];

    if (!title && inputLines.length === 0) {
      return reply.status(400).send({ error: 'lyrics or title is required' });
    }

    const cacheId = body.videoId?.trim() || `${title.toLowerCase()}::${artist.toLowerCase()}`;
    const cacheKey = `${cacheId}::${targetLanguage}`;

    const cached = lyricsTranslateCache.get(cacheKey);
    if (cached) {
      return reply.send({ ...(cached as Record<string, unknown>), cached: true });
    }

    const trimmedSample = inputLines.slice(0, 140);
    const systemInstruction = `You are a poetic, culturally fluent music lyricist and translator.
Translate the provided song lyrics line-by-line into natural ${targetLanguage}, AND provide a concise 2-3 sentence summary of the song's emotional vibe and meaning.
${
  targetLanguage === 'Hinglish'
    ? 'For Hinglish: convert non-Latin scripts into expressive Hindi/Punjabi written in natural Roman Latin script or blend smooth conversational English/Hindi when already Romanized, keeping poetic rhythm.'
    : 'For English: translate non-English lyrics (Hindi, Punjabi, Urdu, Korean, Spanish, etc.) into fluent, emotive English while keeping already-English lines polished and natural.'
}

CRITICAL RULES:
1. "translatedLines" MUST be an array of the exact same length (${trimmedSample.length}) as the input lines array, preserving index correspondence. Keep empty lines as "".
2. "meaning" MUST be 2-3 concise sentences explaining the track's emotional theme, imagery, and vibe.
3. Output ONLY valid JSON in the shape: {"translatedLines": ["..."], "meaning": "..."}`;

    const userPrompt = `Song: "${title || 'Unknown'}" by "${artist || 'Unknown'}"
Target Language: ${targetLanguage}
Input Lines (${trimmedSample.length}):
${JSON.stringify(trimmedSample)}`;

    try {
      const parsed = await generateGeminiJson<LyricsTranslateAiJson>({
        systemInstruction,
        userPrompt,
      });

      const rawTranslated = Array.isArray(parsed.translatedLines)
        ? parsed.translatedLines.map((l) => String(l ?? ''))
        : [];
      const alignedLines =
        trimmedSample.length > 0
          ? trimmedSample.map((orig, idx) => rawTranslated[idx] ?? orig)
          : rawTranslated;

      const payload = {
        videoId: body.videoId ?? null,
        targetLanguage,
        translatedLines: alignedLines,
        translatedText: alignedLines.join('\n'),
        meaning: parsed.meaning?.trim() || 'An expressive musical piece blending mood and storytelling.',
        cached: false,
      };

      lyricsTranslateCache.set(cacheKey, payload, CACHE_TTL_60_MIN);
      return reply.send(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to translate lyrics';
      return reply.status(502).send({ error: msg });
    }
  });
}
