import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(backendRoot, '.env') });

export type StreamMode = 'direct' | 'iframe';

export const config = {
  port: Number(process.env.PORT) || 4000,
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  streamMode: (process.env.STREAM_MODE === 'iframe' ? 'iframe' : 'direct') as StreamMode,
  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
  supabaseJwksUrl: process.env.SUPABASE_JWKS_URL ?? '',
  databaseUrl: process.env.DATABASE_URL ?? '',
  directUrl: process.env.DIRECT_URL ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  lastFmApiKey: process.env.LASTFM_API_KEY ?? '',
  adminEmail: process.env.ADMIN_EMAIL ?? '',
  assetsDir: path.join(backendRoot, 'assets'),
} as const;
