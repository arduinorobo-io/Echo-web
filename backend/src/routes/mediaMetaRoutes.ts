import type { FastifyInstance } from 'fastify';
import { getLyrics } from '../lyrics/LrcLib.js';
import { sponsorBlockRepository } from '../sponsorblock/SponsorBlockRepository.js';

export async function registerMediaMetaRoutes(app: FastifyInstance): Promise<void> {
  app.get<{
    Params: { videoId: string };
  }>('/api/sponsorblock/:videoId', async (request, reply) => {
    const { videoId } = request.params;
    const segments = await sponsorBlockRepository.getSkipSegments(videoId);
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
}
