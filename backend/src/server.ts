import cors from '@fastify/cors';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import { config } from './config.js';
import { getSupabase } from './db/supabase.js';
import { registerAdminRoutes } from './routes/adminRoutes.js';
import { registerFeedbackRoutes } from './routes/feedbackRoutes.js';
import { registerLibraryRoutes } from './routes/libraryRoutes.js';
import { registerMediaMetaRoutes } from './routes/mediaMetaRoutes.js';
import { registerRecommendationRoutes } from './routes/recommendationRoutes.js';
import { registerSpotifyRoutes } from './routes/spotifyRoutes.js';
import { registerYoutubeRoutes } from './routes/youtubeRoutes.js';

const SUPABASE_PING_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
let lastSupabasePingAt = 0;

function triggerSupabaseKeepAlive(logger: FastifyBaseLogger): void {
  const now = Date.now();
  if (now - lastSupabasePingAt < SUPABASE_PING_INTERVAL_MS) return;

  const supabase = getSupabase();
  if (!supabase) return;

  lastSupabasePingAt = now;

  void (async () => {
    try {
      const { error } = await supabase
        .from('keep_alive')
        .select('id, updated_at')
        .eq('id', 1)
        .maybeSingle();

      if (error) {
        // Fallback read in case keep_alive table hasn't been created yet
        const fallback = await supabase.from('songs').select('id').limit(1);
        if (fallback.error) {
          logger.debug({ err: error.message }, 'Supabase keep-alive ping skipped');
        }
      }
    } catch (err) {
      logger.debug({ err }, 'Supabase keep-alive ping failed');
    }
  })();
}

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
    triggerSupabaseKeepAlive(app.log);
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
