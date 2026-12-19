import cors from '@fastify/cors';
import Fastify from 'fastify';
import { config } from './config.js';
import { registerAdminRoutes } from './routes/adminRoutes.js';
import { registerFeedbackRoutes } from './routes/feedbackRoutes.js';
import { registerLibraryRoutes } from './routes/libraryRoutes.js';
import { registerMediaMetaRoutes } from './routes/mediaMetaRoutes.js';
import { registerRecommendationRoutes } from './routes/recommendationRoutes.js';
import { registerSpotifyRoutes } from './routes/spotifyRoutes.js';
import { registerYoutubeRoutes } from './routes/youtubeRoutes.js';

async function buildServer() {
  const app = Fastify({
    logger: true,
    trustProxy: true,
  });

  const allowedOrigins = config.frontendUrl
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: allowedOrigins.length <= 1 ? (allowedOrigins[0] ?? '*') : allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.get('/health', async (_request, reply) => {
    return reply.status(200).send({
      ok: true,
      timestamp: Date.now(),
      status: 'ok',
      streamMode: process.env.STREAM_MODE ?? config.streamMode,
    });
  });

  await registerYoutubeRoutes(app);
  await registerSpotifyRoutes(app);
  await registerMediaMetaRoutes(app);
  await registerRecommendationRoutes(app);
  await registerLibraryRoutes(app);
  await registerFeedbackRoutes(app);
  await registerAdminRoutes(app);

  return app;
}

const app = await buildServer();

try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
