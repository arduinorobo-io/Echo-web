import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { config } from '../config.js';

export interface TrackMappingRow {
  spotify_track_id: string;
  youtube_video_id: string | null;
  spotify_title: string;
  spotify_artist: string;
  spotify_duration_ms: number;
  isrc: string | null;
  match_score: number;
  hide_explicit: boolean;
  updated_at?: string;
}

export interface SongRow {
  id: string;
  title: string;
  duration: number;
  thumbnail_url?: string | null;
  album_id?: string | null;
  album_name?: string | null;
  explicit?: boolean;
  is_video?: boolean;
}

export interface LyricsRow {
  id: string;
  lyrics: string;
  provider: string;
  translated_lyrics?: string;
  translation_language?: string;
  translation_mode?: string;
  updated_at?: string;
}

export interface UserIntegrationRow {
  user_id: string;
  spotify_sp_dc: string | null;
  spotify_sp_key: string | null;
  spotify_access_token: string | null;
  spotify_expires_at: number | null;
  spotify_account_name: string | null;
  spotify_avatar_url: string | null;
  youtube_cookie: string | null;
  youtube_visitor_data: string | null;
  youtube_data_sync_id: string | null;
  updated_at?: string;
}

let supabaseClient: SupabaseClient | null = null;
let pgPool: Pool | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!config.supabaseUrl || !config.supabaseSecretKey) return null;
  if (!supabaseClient) {
    supabaseClient = createClient(config.supabaseUrl, config.supabaseSecretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return supabaseClient;
}

export function getPgPool(): Pool | null {
  if (!config.databaseUrl) return null;
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: config.databaseUrl,
      ssl: config.databaseUrl.includes('supabase.com')
        ? { rejectUnauthorized: false }
        : undefined,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return pgPool;
}

export interface AuthUser {
  id: string;
  email: string | null;
}

export async function getAuthUser(authHeader?: string): Promise<AuthUser | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const jwt = authHeader.slice('Bearer '.length).trim();
  if (!jwt) return null;
  const supabase = getSupabase();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getUser(jwt);
    if (error || !data.user) return null;
    return {
      id: data.user.id,
      email: data.user.email ?? null,
    };
  } catch {
    return null;
  }
}

export async function getAuthUserId(authHeader?: string): Promise<string | null> {
  const user = await getAuthUser(authHeader);
  return user?.id ?? null;
}

export async function upsertSong(song: SongRow): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  try {
    await supabase.from('songs').upsert(
      {
        id: song.id,
        title: song.title,
        duration: song.duration ?? -1,
        thumbnail_url: song.thumbnail_url ?? null,
        album_id: song.album_id ?? null,
        album_name: song.album_name ?? null,
        explicit: song.explicit ?? false,
        is_video: song.is_video ?? false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
  } catch {
    // Non-fatal cache write
  }
}

export async function getSong(id: string): Promise<SongRow | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('songs')
      .select('id, title, duration, thumbnail_url, album_id, album_name, explicit, is_video')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return null;
    return data as SongRow;
  } catch {
    return null;
  }
}

export async function getCachedTrackMapping(
  spotifyTrackId: string,
  hideExplicit: boolean,
): Promise<TrackMappingRow | null> {
  const supabase = getSupabase();
  if (!supabase || !spotifyTrackId) return null;
  try {
    const { data, error } = await supabase
      .from('track_mappings')
      .select('*')
      .eq('spotify_track_id', spotifyTrackId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as TrackMappingRow;
    // If cached result was explicit and caller now requests hideExplicit, bypass cache
    if (hideExplicit && !row.hide_explicit) return null;
    if (!row.youtube_video_id) return null;
    return row;
  } catch {
    return null;
  }
}

export async function upsertTrackMapping(mapping: TrackMappingRow): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !mapping.spotify_track_id) return;
  try {
    await supabase.from('track_mappings').upsert(
      {
        ...mapping,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'spotify_track_id' },
    );
  } catch {
    // Non-fatal cache write
  }
}

export async function getCachedLyrics(id: string): Promise<LyricsRow | null> {
  const supabase = getSupabase();
  if (!supabase || !id) return null;
  try {
    const { data, error } = await supabase
      .from('lyrics')
      .select('id, lyrics, provider, translated_lyrics, translation_language, translation_mode, updated_at')
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return null;
    return data as LyricsRow;
  } catch {
    return null;
  }
}

export async function upsertLyrics(row: LyricsRow): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !row.id) return;
  try {
    await supabase.from('lyrics').upsert(
      {
        id: row.id,
        lyrics: row.lyrics,
        provider: row.provider,
        translated_lyrics: row.translated_lyrics ?? '',
        translation_language: row.translation_language ?? '',
        translation_mode: row.translation_mode ?? '',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
  } catch {
    // Non-fatal cache write
  }
}

export async function getUserIntegration(userId: string): Promise<UserIntegrationRow | null> {
  const supabase = getSupabase();
  if (!supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('user_integrations')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) return null;
    return data as UserIntegrationRow;
  } catch {
    return null;
  }
}

export async function upsertSpotifyIntegration(
  userId: string,
  fields: Partial<Omit<UserIntegrationRow, 'user_id'>>,
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !userId) return;
  const { error } = await supabase.from('user_integrations').upsert(
    {
      user_id: userId,
      ...fields,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) {
    throw new Error(`Failed to persist user_integrations: ${error.message}`);
  }
}

export async function clearSpotifyIntegration(userId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !userId) return;
  await supabase
    .from('user_integrations')
    .update({
      spotify_sp_dc: null,
      spotify_sp_key: null,
      spotify_access_token: null,
      spotify_expires_at: 0,
      spotify_account_name: null,
      spotify_avatar_url: null,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId);
}
