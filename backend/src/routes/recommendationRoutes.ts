import type { FastifyInstance } from 'fastify';
import { aiPlaylistGenerator, type WeatherInfo } from '../ai/AiPlaylistGenerator.js';
import { aiPlaylistModifier, type ModifyPlaylistSongEntry } from '../ai/AiPlaylistModifier.js';
import { getSupabase, getAuthUserId } from '../db/supabase.js';
import { recommendationEngine } from '../generate/RecommendationEngine.js';
import { songPlayStatsRepository } from '../generate/SongPlayStatsRepository.js';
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

    const result = await songPlayStatsRepository.recordPlay({
      userId,
      songId: body.songId?.trim() ?? '',
      title,
      artist: body.artist?.trim() ?? '',
      artworkUrl: body.artworkUrl ?? null,
      durationSec: body.durationSec,
      listenedMs: Number(body.listenedMs ?? 0),
      completed: body.completed,
      skipped: body.skipped,
      isMusicFlowBrowse: body.isMusicFlowBrowse,
    });

    // Keep user_songs.total_play_time in sync when songId is known
    const supabase = getSupabase();
    const listenedMs = Math.max(0, Math.round(Number(body.listenedMs ?? 0)));
    if (supabase && body.songId?.trim() && listenedMs > 0) {
      const songId = body.songId.trim();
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
    }

    return reply.send(result);
  });

  app.get('/api/stats/summary', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) {
      return reply.status(401).send({ error: 'Authentication required' });
    }
    const summary = await songPlayStatsRepository.getStatsSummary(userId);
    return reply.send(summary);
  });

  // ── Hybrid Home Recommendations ─────────────────────────────────────────────

  app.get('/api/recommendations/home', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    const spDc =
      typeof request.headers['x-spotify-sp-dc'] === 'string'
        ? request.headers['x-spotify-sp-dc']
        : undefined;
    const spKey =
      typeof request.headers['x-spotify-sp-key'] === 'string'
        ? request.headers['x-spotify-sp-key']
        : undefined;

    const payload = await recommendationEngine.getHomeRecommendations({
      userId,
      spDc,
      spKey,
    });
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
