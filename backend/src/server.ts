import cors from '@fastify/cors';
import Fastify from 'fastify';
import { config } from './config.js';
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

  await app.register(cors, {
    origin: config.frontendUrl,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.get('/health', async () => {
    return {
      status: 'ok',
      streamMode: process.env.STREAM_MODE ?? config.streamMode,
    };
  });

  await registerYoutubeRoutes(app);
  await registerSpotifyRoutes(app);
  await registerMediaMetaRoutes(app);
  await registerRecommendationRoutes(app);
  await registerLibraryRoutes(app);
  await registerFeedbackRoutes(app);

  return app;
}

const app = await buildServer();

try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
