-- ============================================================================
-- Auralis — Supabase PostgreSQL Migrations (Dashboard, Handoff & Sharing)
-- Safe to re-run (idempotent) in the Supabase SQL Editor.
-- ============================================================================

BEGIN;

-- 1. User Preferences (Dashboard layout, density, mood themes & flow prefs)
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  hide_explicit BOOLEAN NOT NULL DEFAULT FALSE,
  hide_video_songs BOOLEAN NOT NULL DEFAULT FALSE,
  data_saver BOOLEAN NOT NULL DEFAULT FALSE,
  audio_quality TEXT NOT NULL DEFAULT 'AUTO',
  music_flow_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  lastfm_username TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_preferences_owner_all ON public.user_preferences;
CREATE POLICY user_preferences_owner_all
  ON public.user_preferences
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS user_preferences_service_role_all ON public.user_preferences;
CREATE POLICY user_preferences_service_role_all
  ON public.user_preferences
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 2. Cross-Device Playback Handoff Sessions
CREATE TABLE IF NOT EXISTS public.playback_sessions (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT 'Desktop',
  current_track JSONB NOT NULL,
  current_time INTEGER NOT NULL DEFAULT 0,
  queue JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_playback_sessions_user_updated
  ON public.playback_sessions (user_id, updated_at DESC);

ALTER TABLE public.playback_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS playback_sessions_owner_all ON public.playback_sessions;
CREATE POLICY playback_sessions_owner_all
  ON public.playback_sessions
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS playback_sessions_service_role_all ON public.playback_sessions;
CREATE POLICY playback_sessions_service_role_all
  ON public.playback_sessions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 3. Public Share Links & Collaborative Mode on Playlists
ALTER TABLE public.playlists
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.playlists
  ADD COLUMN IF NOT EXISTS is_collaborative BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_playlists_public_lookup
  ON public.playlists (id)
  WHERE is_public = TRUE OR is_collaborative = TRUE;

DROP POLICY IF EXISTS playlists_public_read ON public.playlists;
CREATE POLICY playlists_public_read
  ON public.playlists
  FOR SELECT
  TO anon, authenticated
  USING (is_public = TRUE OR is_collaborative = TRUE);

DROP POLICY IF EXISTS playlist_song_map_public_read ON public.playlist_song_map;
CREATE POLICY playlist_song_map_public_read
  ON public.playlist_song_map
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.playlists p
      WHERE p.user_id = playlist_song_map.user_id
        AND p.id = playlist_song_map.playlist_id
        AND (p.is_public = TRUE OR p.is_collaborative = TRUE)
    )
  );

DROP POLICY IF EXISTS playlist_song_map_collaborator_insert ON public.playlist_song_map;
CREATE POLICY playlist_song_map_collaborator_insert
  ON public.playlist_song_map
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.playlists p
      WHERE p.user_id = playlist_song_map.user_id
        AND p.id = playlist_song_map.playlist_id
        AND p.is_collaborative = TRUE
    )
  );

COMMIT;
