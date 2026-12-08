import type { FastifyInstance, FastifyRequest } from 'fastify';
import { getAuthUserId } from '../db/supabase.js';
import { SpotifyException } from '../spotify/SpotifyAuth.js';
import {
  spotifyImportRepository,
  type SpotifySessionInput,
} from '../spotifyimport/SpotifyImportRepository.js';

async function buildSessionInput(
  request: FastifyRequest,
  body?: { spDc?: string; spKey?: string },
): Promise<SpotifySessionInput> {
  const userId = await getAuthUserId(request.headers.authorization);
  const headerSpDc = request.headers['x-spotify-sp-dc'];
  const headerSpKey = request.headers['x-spotify-sp-key'];

  return {
    userId,
    spDc: body?.spDc ?? (typeof headerSpDc === 'string' ? headerSpDc : undefined),
    spKey: body?.spKey ?? (typeof headerSpKey === 'string' ? headerSpKey : undefined),
  };
}

function handleSpotifyError(err: unknown, reply: { status: (code: number) => { send: (body: unknown) => unknown } }) {
  if (err instanceof SpotifyException) {
    return reply.status(err.statusCode >= 400 ? err.statusCode : 502).send({
      error: err.message,
      statusCode: err.statusCode,
      retryAfterSec: err.retryAfterSec ?? null,
    });
  }
  const message = err instanceof Error ? err.message : 'Spotify request failed';
  return reply.status(500).send({ error: message });
}

export async function registerSpotifyRoutes(app: FastifyInstance): Promise<void> {
  app.post<{
    Body: { spDc?: string; spKey?: string };
  }>('/api/spotify/connect', async (request, reply) => {
    try {
      const spDc =
        request.body?.spDc ??
        (typeof request.headers['x-spotify-sp-dc'] === 'string'
          ? request.headers['x-spotify-sp-dc']
          : '');
      const spKey =
        request.body?.spKey ??
        (typeof request.headers['x-spotify-sp-key'] === 'string'
          ? request.headers['x-spotify-sp-key']
          : undefined);

      const userId = await getAuthUserId(request.headers.authorization);
      const result = await spotifyImportRepository.connectSession(spDc, spKey, userId);
      return reply.send(result);
    } catch (err) {
      return handleSpotifyError(err, reply);
    }
  });

  app.get('/api/spotify/status', async (request, reply) => {
    try {
      const userId = await getAuthUserId(request.headers.authorization);
      if (!userId) {
        return reply.send({
          connected: false,
          accountName: null,
          avatarUrl: null,
          expiresAt: null,
        });
      }
      const status = await spotifyImportRepository.getStatus(userId);
      return reply.send(status);
    } catch (err) {
      return handleSpotifyError(err, reply);
    }
  });

  app.delete('/api/spotify/disconnect', async (request, reply) => {
    try {
      const userId = await getAuthUserId(request.headers.authorization);
      if (!userId) {
        return reply.status(401).send({ error: 'Authentication required to clear stored session' });
      }
      await spotifyImportRepository.disconnect(userId);
      return reply.send({ disconnected: true });
    } catch (err) {
      return handleSpotifyError(err, reply);
    }
  });

  app.get('/api/spotify/library', async (request, reply) => {
    try {
      const session = await buildSessionInput(request);
      const result = await spotifyImportRepository.loadSources(session);
      return reply.send(result);
    } catch (err) {
      return handleSpotifyError(err, reply);
    }
  });

  app.get<{
    Querystring: { limit?: string; timeZone?: string };
  }>('/api/spotify/home', async (request, reply) => {
    try {
      const session = await buildSessionInput(request);
      const sectionItemsLimit = request.query.limit
        ? Number.parseInt(request.query.limit, 10)
        : 10;
      const homeFeed = await spotifyImportRepository.getHomeFeed(session, {
        sectionItemsLimit: Number.isFinite(sectionItemsLimit) ? sectionItemsLimit : 10,
        timeZone: request.query.timeZone,
      });
      return reply.send(homeFeed);
    } catch (err) {
      return handleSpotifyError(err, reply);
    }
  });

  app.get<{
    Querystring: { limit?: string };
  }>('/api/spotify/recommendations', async (request, reply) => {
    try {
      const session = await buildSessionInput(request);
      const limit = request.query.limit ? Number.parseInt(request.query.limit, 10) : 20;
      const recs = await spotifyImportRepository.getRecommendations(
        session,
        Number.isFinite(limit) ? limit : 20,
      );
      return reply.send(recs);
    } catch (err) {
      return handleSpotifyError(err, reply);
    }
  });

  app.post<{
    Body: {
      url?: string;
      spDc?: string;
      spKey?: string;
      hideExplicit?: boolean;
      resolveTracks?: boolean;
      maxTracks?: number;
    };
  }>('/api/spotify/import-url', async (request, reply) => {
    try {
      const url = request.body?.url?.trim();
      if (!url) {
        return reply.status(400).send({ error: 'Missing required field: url' });
      }

      const session = await buildSessionInput(request, request.body);
      const result = await spotifyImportRepository.importPlaylistByUrl(url, session, {
        hideExplicit: request.body?.hideExplicit,
        resolveTracks: request.body?.resolveTracks,
        maxTracks: request.body?.maxTracks,
      });
      return reply.send(result);
    } catch (err) {
      return handleSpotifyError(err, reply);
    }
  });
}
