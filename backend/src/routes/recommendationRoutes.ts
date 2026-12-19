import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { aiPlaylistGenerator, type WeatherInfo } from '../ai/AiPlaylistGenerator.js';
import { aiPlaylistModifier, type ModifyPlaylistSongEntry } from '../ai/AiPlaylistModifier.js';
import { getSupabase, getAuthUserId } from '../db/supabase.js';
import {
  SIGNAL_WEIGHTS,
  appendUserSignalEvent,
  type InteractionSignalType,
} from '../generate/LocalTasteEngine.js';
import { recommendationEngine } from '../generate/RecommendationEngine.js';
import { songPlayStatsRepository } from '../generate/SongPlayStatsRepository.js';
import {
  CACHE_TTL_15_MIN,
  recommendationsHomeCache,
} from '../lib/ttlCache.js';
import { musicFlowCoordinator } from '../musicflow/MusicFlowCoordinator.js';

export async function registerRecommendationRoutes(app: FastifyInstance): Promise<void> {
  // ── Play Stats & Listening Summary ──────────────────────────────────────────

  app.post<{
    Body: {
      songId?: string;
      title?: string;
      artist?: string;
      artworkUrl?: string | null;
      durationSec?: number;
      listenedMs?: number;
      completed?: boolean;
      skipped?: boolean;
      isMusicFlowBrowse?: boolean;
    };
  }>('/api/stats/play', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) {
      return reply.status(401).send({ error: 'Authentication required' });
    }

    const body = request.body ?? {};
    const title = body.title?.trim() ?? '';
    if (!title) {
      return reply.status(400).send({ error: 'Missing required field: title' });
    }

    const artist = body.artist?.trim() ?? '';
    const songId = body.songId?.trim() ?? '';

    const result = await songPlayStatsRepository.recordPlay({
      userId,
      songId,
      title,
      artist,
      artworkUrl: body.artworkUrl ?? null,
      durationSec: body.durationSec,
      listenedMs: Number(body.listenedMs ?? 0),
      completed: body.completed,
      skipped: body.skipped,
      isMusicFlowBrowse: body.isMusicFlowBrowse,
    });

    // Keep user_songs.total_play_time in sync when songId is known
    const supabase = getSupabase();
    const listenedMs = Math.max(0, Math.round(Number(body.listenedMs ?? 0) || 0));
    if (supabase && songId && listenedMs > 0) {
      try {
        const { data: existing } = await supabase
          .from('user_songs')
          .select('total_play_time')
          .eq('user_id', userId)
          .eq('song_id', songId)
          .maybeSingle();

        const nextTotal = Number(existing?.total_play_time ?? 0) + listenedMs;
        await supabase.from('user_songs').upsert(
          {
            user_id: userId,
            song_id: songId,
            total_play_time: nextTotal,
          },
          { onConflict: 'user_id,song_id' },
        );
      } catch {
        // Non-fatal sync
      }
    }

    // Record implicit weighted hybrid recommendation signals
    if (result.completed) {
      void appendUserSignalEvent(userId, {
        type: result.stats && result.stats.play_count >= 2 ? 'repeat_listen' : 'full_play',
        songId,
        title,
        artist,
        timestampMs: Date.now(),
      });
    } else if (result.earlySkip) {
      void appendUserSignalEvent(userId, {
        type: 'early_skip',
        songId,
        title,
        artist,
        timestampMs: Date.now(),
      });
    }

    return reply.send(result);
  });

  app.get('/api/stats/summary', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) {
      return reply.status(401).send({ error: 'Authentication required' });
    }
    try {
      const summary = await songPlayStatsRepository.getStatsSummary(userId);
      return reply.send(summary);
    } catch (err) {
      request.log.warn({ err, userId }, 'Stats summary fallback');
      return reply.send({
        totalPlayTimeMs: 0,
        totalCompletedPlays: 0,
        totalSkips: 0,
        uniqueTracksPlayed: 0,
        topTracks: [],
        topArtists: [],
        recentEvents: [],
        monthlyPlayCounts: [],
      });
    }
  });

  // ── Hybrid Recommendation Signals, Radio & Home ─────────────────────────────

  app.post<{
    Body: {
      type?: InteractionSignalType;
      songId?: string;
      title?: string;
      artist?: string;
    };
  }>('/api/recommendations/signal', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    const body = request.body ?? {};
    const type = body.type;
    if (!type || !(type in SIGNAL_WEIGHTS)) {
      return reply.status(400).send({ error: 'Valid interaction signal type is required' });
    }

    if (userId && body.title?.trim()) {
      await appendUserSignalEvent(userId, {
        type,
        songId: body.songId?.trim(),
        title: body.title.trim(),
        artist: body.artist?.trim() ?? '',
        timestampMs: Date.now(),
      });
      if (type === 'like_save' || type === 'early_skip') {
        recommendationsHomeCache.deleteByPrefix(`rec_home:${userId}:`);
      }
    }

    return reply.send({
      ok: true,
      persisted: Boolean(userId),
      weight: SIGNAL_WEIGHTS[type],
    });
  });

  app.get<{
    Querystring: {
      videoId?: string;
      title?: string;
      artist?: string;
      limit?: string;
    };
  }>('/api/recommendations/radio', async (request, reply) => {
    const videoId = request.query.videoId?.trim() ?? '';
    if (!videoId) {
      return reply.status(400).send({ error: 'Missing required query parameter: videoId' });
    }

    const userId = await getAuthUserId(request.headers.authorization);
    const limitParsed = request.query.limit ? Number.parseInt(request.query.limit, 10) : 20;
    const limit = Number.isFinite(limitParsed) ? limitParsed : 20;

    const radio = await recommendationEngine.getSongRadio({
      videoId,
      userId,
      title: request.query.title?.trim() || undefined,
      artist: request.query.artist?.trim() || undefined,
      limit,
    });
    return reply.send(radio);
  });

  app.get<{
    Querystring: { refresh?: string };
  }>('/api/recommendations/home', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    const spDc =
      typeof request.headers['x-spotify-sp-dc'] === 'string'
        ? request.headers['x-spotify-sp-dc']
        : undefined;
    const spKey =
      typeof request.headers['x-spotify-sp-key'] === 'string'
        ? request.headers['x-spotify-sp-key']
        : undefined;

    const spHash = spDc ? crypto.createHash('sha1').update(spDc).digest('hex').slice(0, 10) : '0';
    const cacheKey = `rec_home:${userId ?? 'anon'}:sp_${spHash}`;
    const bypass = request.query.refresh === '1' || request.query.refresh === 'true';

    const payload = await recommendationsHomeCache.getOrLoad(
      cacheKey,
      () =>
        recommendationEngine.getHomeRecommendations({
          userId,
          spDc,
          spKey,
        }),
      {
        ttlMs: CACHE_TTL_15_MIN,
        bypass,
        shouldCache: (v) => {
          const res = v as {
            youtubeSections?: unknown[];
            charts?: { india?: unknown[]; global?: unknown[] };
            tasteMix?: { songs?: unknown[] } | null;
          };
          return Boolean(
            (res.youtubeSections?.length ?? 0) > 0 ||
              (res.charts?.india?.length ?? 0) > 0 ||
              (res.charts?.global?.length ?? 0) > 0 ||
              (res.tasteMix?.songs?.length ?? 0) > 0,
          );
        },
      },
    );

    return reply.send(payload);
  });

  // ── Music Flow Engine ───────────────────────────────────────────────────────

  app.post<{
    Body: {
      sessionId?: string;
      nowPlayingVideoId?: string;
      seenSongIds?: string[];
      seenTrackKeys?: string[];
      feedTailArtists?: Array<string | null>;
      limit?: number;
      reset?: boolean;
    };
  }>('/api/musicflow/next', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    const body = request.body ?? {};
    const result = await musicFlowCoordinator.next({
      userId,
      sessionId: body.sessionId,
      nowPlayingVideoId: body.nowPlayingVideoId,
      seenSongIds: body.seenSongIds,
      seenTrackKeys: body.seenTrackKeys,
      feedTailArtists: body.feedTailArtists,
      limit: body.limit,
      reset: body.reset,
    });
    return reply.send(result);
  });

  app.post<{
    Body: {
      sessionId?: string;
      action?: 'less_like_this' | 'not_interested' | 'exclude' | 'like';
      songId?: string;
      title?: string;
      artist?: string;
      artistId?: string | null;
    };
  }>('/api/musicflow/feedback', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    const body = request.body ?? {};
    if (!body.action || !body.songId || !body.title) {
      return reply.status(400).send({
        error: 'action, songId, and title are required',
      });
    }

    const result = await musicFlowCoordinator.feedback({
      userId,
      sessionId: body.sessionId,
      action: body.action,
      songId: body.songId,
      title: body.title,
      artist: body.artist ?? '',
      artistId: body.artistId ?? null,
    });

    if (userId) {
      recommendationsHomeCache.deleteByPrefix(`rec_home:${userId}:`);
    }
    return reply.send(result);
  });

  // ── AI Playlist Generator & Modifier ────────────────────────────────────────

  app.post<{
    Body: {
      prompt?: string;
      numberOfSongs?: number;
      weatherInfo?: WeatherInfo | null;
      persist?: boolean;
    };
  }>('/api/ai/playlist/generate', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    const body = request.body ?? {};
    const prompt = body.prompt?.trim() ?? '';
    if (!prompt && !body.weatherInfo) {
      return reply.status(400).send({ error: 'prompt or weatherInfo is required' });
    }

    try {
      const result = await aiPlaylistGenerator.generatePlaylist({
        prompt,
        numberOfSongs: body.numberOfSongs,
        weatherInfo: body.weatherInfo,
        userId,
        persist: body.persist,
      });
      return reply.send(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate AI playlist';
      return reply.status(502).send({ error: message });
    }
  });

  app.post<{
    Body: {
      playlistId?: string;
      currentSongs?: ModifyPlaylistSongEntry[];
      prompt?: string;
    };
  }>('/api/ai/playlist/modify', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    const body = request.body ?? {};
    const prompt = body.prompt?.trim() ?? '';
    if (!prompt) {
      return reply.status(400).send({ error: 'Missing required field: prompt' });
    }
    if (!body.playlistId && (!body.currentSongs || body.currentSongs.length === 0)) {
      return reply
        .status(400)
        .send({ error: 'Provide either playlistId (authenticated) or currentSongs' });
    }

    try {
      const result = await aiPlaylistModifier.modifyPlaylist({
        userId,
        playlistId: body.playlistId,
        currentSongs: body.currentSongs,
        prompt,
      });
      return reply.send(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to modify AI playlist';
      return reply.status(502).send({ error: message });
    }
  });
}
