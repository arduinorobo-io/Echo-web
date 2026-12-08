-- ============================================================================
-- Echo Music Web — Supabase PostgreSQL Schema Migration
-- Derived from Android Room v48 (PORTING_MAP.md)
-- Safe to re-run (idempotent) in the Supabase SQL Editor.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. SHARED CATALOG & MEDIA METADATA TABLES
--    Readable by `authenticated`, writable only by `service_role` (backend).
-- ============================================================================

-- 1.1 Songs catalog (global fields from Room `song`)
CREATE TABLE IF NOT EXISTS public.songs (
  id TEXT PRIMARY KEY,                          -- YouTube videoId or local track id
  title TEXT NOT NULL,
  duration INTEGER NOT NULL DEFAULT -1,         -- seconds (-1 = unknown)
  thumbnail_url TEXT,
  album_id TEXT,
  album_name TEXT,
  explicit BOOLEAN NOT NULL DEFAULT FALSE,
  year INTEGER,
  release_date TIMESTAMPTZ,                     -- Room `date`
  date_modified TIMESTAMPTZ,
  library_add_token TEXT,
  library_remove_token TEXT,
  is_local BOOLEAN NOT NULL DEFAULT FALSE,
  is_downloaded BOOLEAN NOT NULL DEFAULT FALSE, -- legacy/client cache hint
  is_video BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_songs_album_id
  ON public.songs (album_id);
CREATE INDEX IF NOT EXISTS idx_songs_title_lower
  ON public.songs (lower(title) text_pattern_ops);
CREATE INDEX IF NOT EXISTS idx_songs_title_fts
  ON public.songs USING gin (to_tsvector('simple', title));

-- 1.2 Artists catalog (global fields from Room `artist`)
CREATE TABLE IF NOT EXISTS public.artists (
  id TEXT PRIMARY KEY,                          -- UC... / FEmusic_... / LA...
  name TEXT NOT NULL,
  thumbnail_url TEXT,
  channel_id TEXT,
  is_local BOOLEAN NOT NULL DEFAULT FALSE,
  last_update_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_artists_name_lower
  ON public.artists (lower(name) text_pattern_ops);
CREATE INDEX IF NOT EXISTS idx_artists_name_fts
  ON public.artists USING gin (to_tsvector('simple', name));
CREATE INDEX IF NOT EXISTS idx_artists_channel_id
  ON public.artists (channel_id)
  WHERE channel_id IS NOT NULL;

-- 1.3 Albums catalog (global fields from Room `album`)
CREATE TABLE IF NOT EXISTS public.albums (
  id TEXT PRIMARY KEY,                          -- MPREb... browseId
  playlist_id TEXT,
  title TEXT NOT NULL,
  year INTEGER,
  thumbnail_url TEXT,
  theme_color INTEGER,
  song_count INTEGER NOT NULL DEFAULT 0,
  duration INTEGER NOT NULL DEFAULT 0,
  explicit BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  is_local BOOLEAN NOT NULL DEFAULT FALSE,
  last_update_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_albums_title_lower
  ON public.albums (lower(title) text_pattern_ops);
CREATE INDEX IF NOT EXISTS idx_albums_title_fts
  ON public.albums USING gin (to_tsvector('simple', title));
CREATE INDEX IF NOT EXISTS idx_albums_playlist_id
  ON public.albums (playlist_id)
  WHERE playlist_id IS NOT NULL;

-- 1.4 Song <-> Artist mapping (Room `song_artist_map`)
CREATE TABLE IF NOT EXISTS public.song_artist_map (
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (song_id, artist_id)
);

CREATE INDEX IF NOT EXISTS idx_song_artist_map_song_id
  ON public.song_artist_map (song_id, position);
CREATE INDEX IF NOT EXISTS idx_song_artist_map_artist_id
  ON public.song_artist_map (artist_id);

-- 1.5 Song <-> Album mapping (Room `song_album_map`)
CREATE TABLE IF NOT EXISTS public.song_album_map (
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  album_id TEXT NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  track_index INTEGER NOT NULL,                 -- replaces reserved `index`
  PRIMARY KEY (song_id, album_id)
);

CREATE INDEX IF NOT EXISTS idx_song_album_map_song_id
  ON public.song_album_map (song_id);
CREATE INDEX IF NOT EXISTS idx_song_album_map_album_id
  ON public.song_album_map (album_id, track_index);

-- 1.6 Album <-> Artist mapping (Room `album_artist_map`)
CREATE TABLE IF NOT EXISTS public.album_artist_map (
  album_id TEXT NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  artist_order INTEGER NOT NULL,                -- replaces reserved `order`
  PRIMARY KEY (album_id, artist_id)
);

CREATE INDEX IF NOT EXISTS idx_album_artist_map_album_id
  ON public.album_artist_map (album_id, artist_order);
CREATE INDEX IF NOT EXISTS idx_album_artist_map_artist_id
  ON public.album_artist_map (artist_id);

-- 1.7 Related songs graph (Room `related_song_map`)
CREATE TABLE IF NOT EXISTS public.related_song_map (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  related_song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_related_song_map_song_id
  ON public.related_song_map (song_id);
CREATE INDEX IF NOT EXISTS idx_related_song_map_related_song_id
  ON public.related_song_map (related_song_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_related_song_map_unique_pair
  ON public.related_song_map (song_id, related_song_id);

-- 1.8 Audio format metadata cache (Room `format`)
CREATE TABLE IF NOT EXISTS public.formats (
  id TEXT PRIMARY KEY,                          -- YouTube videoId
  itag INTEGER NOT NULL,
  mime_type TEXT NOT NULL,
  codecs TEXT NOT NULL,
  bitrate INTEGER NOT NULL,
  sample_rate INTEGER,
  content_length BIGINT NOT NULL,
  loudness_db DOUBLE PRECISION,
  perceptual_loudness_db DOUBLE PRECISION,
  playback_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.9 Lyrics cache (Room `lyrics`)
CREATE TABLE IF NOT EXISTS public.lyrics (
  id TEXT PRIMARY KEY,                          -- YouTube videoId
  lyrics TEXT NOT NULL,                         -- or 'LYRICS_NOT_FOUND'
  provider TEXT NOT NULL DEFAULT 'Unknown',
  translated_lyrics TEXT NOT NULL DEFAULT '',
  translation_language TEXT NOT NULL DEFAULT '',
  translation_mode TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.10 Beat / Automix analysis cache (Room `beat_info`)
CREATE TABLE IF NOT EXISTS public.beat_info (
  song_id TEXT PRIMARY KEY,
  bpm REAL NOT NULL,
  first_beat_offset_ms BIGINT NOT NULL,
  confidence REAL NOT NULL,
  analyzed_at BIGINT NOT NULL,                  -- epoch ms
  mix_in_point_ms BIGINT,
  mix_out_point_ms BIGINT,
  key_pitch_class INTEGER,                      -- 0..11 (C..B)
  key_is_minor BOOLEAN
);

-- 1.11 Spotify-to-YouTube track resolution cache (replaces in-memory SpotifyPlaybackResolver cache)
CREATE TABLE IF NOT EXISTS public.track_mappings (
  spotify_track_id TEXT PRIMARY KEY,            -- Spotify track ID (base62)
  youtube_video_id TEXT REFERENCES public.songs(id) ON DELETE SET NULL,
  spotify_title TEXT NOT NULL,
  spotify_artist TEXT NOT NULL,
  spotify_duration_ms INTEGER NOT NULL DEFAULT 0,
  isrc TEXT,
  match_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  hide_explicit BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_track_mappings_youtube_video_id
  ON public.track_mappings (youtube_video_id)
  WHERE youtube_video_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_track_mappings_title_artist_lower
  ON public.track_mappings (lower(spotify_title), lower(spotify_artist));
CREATE INDEX IF NOT EXISTS idx_track_mappings_isrc
  ON public.track_mappings (isrc)
  WHERE isrc IS NOT NULL;


-- ============================================================================
-- 2. USER-SCOPED LIBRARY, PLAYLISTS, STATS & PERSONALIZATION TABLES
--    Protected by RLS: `auth.uid() = user_id` for all operations.
-- ============================================================================

-- 2.1 Per-user song state (user fields split from Room `song`)
CREATE TABLE IF NOT EXISTS public.user_songs (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  liked BOOLEAN NOT NULL DEFAULT FALSE,
  liked_date TIMESTAMPTZ,
  in_library TIMESTAMPTZ,
  date_download TIMESTAMPTZ,
  total_play_time BIGINT NOT NULL DEFAULT 0,    -- ms
  lyrics_offset INTEGER NOT NULL DEFAULT 0,
  romanize_lyrics BOOLEAN NOT NULL DEFAULT TRUE,
  is_uploaded BOOLEAN NOT NULL DEFAULT FALSE,
  hide_from_quick_picks BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, song_id)
);

CREATE INDEX IF NOT EXISTS idx_user_songs_user_liked
  ON public.user_songs (user_id, liked_date DESC)
  WHERE liked = TRUE;
CREATE INDEX IF NOT EXISTS idx_user_songs_user_library
  ON public.user_songs (user_id, in_library DESC)
  WHERE in_library IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_user_songs_quick_picks
  ON public.user_songs (user_id, song_id)
  WHERE hide_from_quick_picks = FALSE;

-- 2.2 Per-user artist bookmarks (user fields split from Room `artist`)
CREATE TABLE IF NOT EXISTS public.user_artists (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL REFERENCES public.artists(id) ON DELETE CASCADE,
  bookmarked_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, artist_id)
);

CREATE INDEX IF NOT EXISTS idx_user_artists_bookmarked
  ON public.user_artists (user_id, bookmarked_at DESC)
  WHERE bookmarked_at IS NOT NULL;

-- 2.3 Per-user album library/bookmarks (user fields split from Room `album`)
CREATE TABLE IF NOT EXISTS public.user_albums (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  album_id TEXT NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  bookmarked_at TIMESTAMPTZ,
  liked_date TIMESTAMPTZ,
  in_library TIMESTAMPTZ,
  PRIMARY KEY (user_id, album_id)
);

CREATE INDEX IF NOT EXISTS idx_user_albums_bookmarked
  ON public.user_albums (user_id, bookmarked_at DESC)
  WHERE bookmarked_at IS NOT NULL;

-- 2.4 Playlists (Room `playlist`)
CREATE TABLE IF NOT EXISTS public.playlists (
  id TEXT NOT NULL,                             -- 'LP...', 'SPOTIFY_PLAYLIST_...', 'local_taste_...'
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  browse_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_update_time TIMESTAMPTZ DEFAULT NOW(),
  is_editable BOOLEAN NOT NULL DEFAULT TRUE,
  bookmarked_at TIMESTAMPTZ,
  remote_song_count INTEGER,
  play_endpoint_params TEXT,
  thumbnail_url TEXT,
  shuffle_endpoint_params TEXT,
  radio_endpoint_params TEXT,
  is_local BOOLEAN NOT NULL DEFAULT FALSE,
  is_auto_sync BOOLEAN NOT NULL DEFAULT FALSE,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_playlists_user_updated
  ON public.playlists (user_id, is_pinned DESC, last_update_time DESC);
CREATE INDEX IF NOT EXISTS idx_playlists_browse_id
  ON public.playlists (user_id, browse_id)
  WHERE browse_id IS NOT NULL;

-- 2.5 Playlist tracks (Room `playlist_song_map`)
CREATE TABLE IF NOT EXISTS public.playlist_song_map (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL,
  playlist_id TEXT NOT NULL,
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  set_video_id TEXT,
  FOREIGN KEY (user_id, playlist_id) REFERENCES public.playlists(user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_playlist_song_map_playlist
  ON public.playlist_song_map (user_id, playlist_id, position);
CREATE INDEX IF NOT EXISTS idx_playlist_song_map_song_id
  ON public.playlist_song_map (song_id);

-- 2.6 YouTube playlist setVideoId cache (Room `set_video_id`)
CREATE TABLE IF NOT EXISTS public.set_video_ids (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL,
  set_video_id TEXT,
  PRIMARY KEY (user_id, video_id)
);

-- 2.7 Playback history events (Room `event`)
CREATE TABLE IF NOT EXISTS public.play_events (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  song_id TEXT NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), -- Room `timestamp`
  play_time BIGINT NOT NULL                     -- ms
);

CREATE INDEX IF NOT EXISTS idx_play_events_user_song
  ON public.play_events (user_id, song_id);
CREATE INDEX IF NOT EXISTS idx_play_events_user_played_at
  ON public.play_events (user_id, played_at DESC);

-- 2.8 Monthly play count rollup (Room `playCount`)
CREATE TABLE IF NOT EXISTS public.play_counts (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  song_id TEXT NOT NULL,                        -- Room `song`
  year INTEGER NOT NULL DEFAULT -1,
  month INTEGER NOT NULL DEFAULT -1,
  count INTEGER NOT NULL DEFAULT -1,
  PRIMARY KEY (user_id, song_id, year, month)
);

CREATE INDEX IF NOT EXISTS idx_play_counts_user_song
  ON public.play_counts (user_id, song_id);

-- 2.9 Local Taste Engine stats (Room `song_play_stats`)
CREATE TABLE IF NOT EXISTS public.song_play_stats (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track_key TEXT NOT NULL,                      -- lower(trim(title) || '|' || trim(artist))
  title TEXT NOT NULL DEFAULT '',
  artist TEXT NOT NULL DEFAULT '',
  video_id TEXT,
  artwork_url TEXT,
  total_play_time_ms BIGINT NOT NULL DEFAULT 0,
  play_count INTEGER NOT NULL DEFAULT 0,
  skip_count INTEGER NOT NULL DEFAULT 0,
  last_played_at_millis BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, track_key)
);

CREATE INDEX IF NOT EXISTS idx_song_play_stats_user_recent
  ON public.song_play_stats (user_id, last_played_at_millis DESC, total_play_time_ms DESC);
CREATE INDEX IF NOT EXISTS idx_song_play_stats_auto_dl
  ON public.song_play_stats (user_id, last_played_at_millis DESC, play_count DESC, total_play_time_ms DESC)
  WHERE play_count >= 2 AND video_id IS NOT NULL AND video_id <> '';

-- 2.10 Recommendation exclusions ("Never recommend again", Room `recommendation_exclusions`)
CREATE TABLE IF NOT EXISTS public.recommendation_exclusions (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track_key TEXT NOT NULL,
  excluded_at_millis BIGINT NOT NULL,
  track_name TEXT NOT NULL DEFAULT '',
  artist_name TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, track_key)
);

CREATE INDEX IF NOT EXISTS idx_recommendation_exclusions_user_time
  ON public.recommendation_exclusions (user_id, excluded_at_millis DESC);

-- 2.11 Last.fm taste snapshot cache (Room `taste_profile`)
CREATE TABLE IF NOT EXISTS public.taste_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  top_artists_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  top_tracks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  top_genres_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence REAL NOT NULL DEFAULT 0,
  updated_at_millis BIGINT NOT NULL DEFAULT 0
);

-- 2.12 Search history (Room `search_history`)
CREATE TABLE IF NOT EXISTS public.search_history (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  query TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, query)
);

CREATE INDEX IF NOT EXISTS idx_search_history_user_created
  ON public.search_history (user_id, created_at DESC);

-- 2.13 Echo Find recognition history (Room `recognition_history`)
CREATE TABLE IF NOT EXISTS public.recognition_history (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track_id TEXT NOT NULL,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album TEXT,
  cover_art_url TEXT,
  cover_art_hq_url TEXT,
  genre TEXT,
  release_date TEXT,
  label TEXT,
  shazam_url TEXT,
  apple_music_url TEXT,
  spotify_url TEXT,
  isrc TEXT,
  youtube_video_id TEXT,
  recognized_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  liked BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_recognition_history_user_track
  ON public.recognition_history (user_id, track_id);
CREATE INDEX IF NOT EXISTS idx_recognition_history_user_time
  ON public.recognition_history (user_id, recognized_at DESC);

-- 2.14 Speed dial pinned items (Room `speed_dial_item`)
CREATE TABLE IF NOT EXISTS public.speed_dial_items (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  secondary_id TEXT,
  title TEXT NOT NULL,
  subtitle TEXT,
  thumbnail_url TEXT,
  type TEXT NOT NULL CHECK (type IN ('SONG', 'ALBUM', 'ARTIST', 'PLAYLIST')),
  explicit BOOLEAN NOT NULL DEFAULT FALSE,
  create_date BIGINT NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_speed_dial_items_user_created
  ON public.speed_dial_items (user_id, create_date DESC);


-- ============================================================================
-- 3. WEB-ONLY TABLES (DataStore replacements & Beta Feedback)
-- ============================================================================

-- 3.1 User preferences (replaces Android DataStore PreferenceKeys)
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

-- 3.2 User external integrations (encrypted/user-scoped Spotify sp_dc & YouTube sessions)
CREATE TABLE IF NOT EXISTS public.user_integrations (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  spotify_sp_dc TEXT,
  spotify_sp_key TEXT,
  spotify_access_token TEXT,
  spotify_expires_at BIGINT DEFAULT 0,
  spotify_account_name TEXT,
  spotify_avatar_url TEXT,
  youtube_cookie TEXT,
  youtube_visitor_data TEXT,
  youtube_data_sync_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.3 Beta tester feedback & bug reports
CREATE TABLE IF NOT EXISTS public.beta_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'bug',
  rating SMALLINT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  message TEXT NOT NULL,
  current_track_id TEXT,
  device_info TEXT,
  page_url TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_beta_feedback_user_created
  ON public.beta_feedback (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_beta_feedback_status_created
  ON public.beta_feedback (status, created_at DESC);

-- 3.4 User session & activity telemetry (signups, logins, heartbeats)
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('signup', 'login', 'heartbeat')),
  device_info TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_created
  ON public.user_sessions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_sessions_created_at
  ON public.user_sessions (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_sessions_event_created
  ON public.user_sessions (event_type, created_at DESC);


-- ============================================================================
-- 4. DATABASE VIEWS (replaces Room @DatabaseView)
-- ============================================================================

CREATE OR REPLACE VIEW public.sorted_song_artist_map
WITH (security_invoker = true) AS
  SELECT song_id, artist_id, position
  FROM public.song_artist_map
  ORDER BY position;

CREATE OR REPLACE VIEW public.sorted_song_album_map
WITH (security_invoker = true) AS
  SELECT song_id, album_id, track_index
  FROM public.song_album_map
  ORDER BY track_index;

CREATE OR REPLACE VIEW public.playlist_song_map_preview
WITH (security_invoker = true) AS
  SELECT id, user_id, playlist_id, song_id, position, set_video_id
  FROM public.playlist_song_map
  WHERE position <= 3
  ORDER BY position;


-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

-- 5A. Shared Catalog Tables:
--     Authenticated users can SELECT; backend (`service_role`) can read/write.
DO $$
DECLARE
  catalog_table TEXT;
  catalog_tables TEXT[] := ARRAY[
    'songs',
    'artists',
    'albums',
    'song_artist_map',
    'song_album_map',
    'album_artist_map',
    'related_song_map',
    'formats',
    'lyrics',
    'beat_info',
    'track_mappings'
  ];
BEGIN
  FOREACH catalog_table IN ARRAY catalog_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', catalog_table);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', catalog_table || '_authenticated_read', catalog_table);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true);',
      catalog_table || '_authenticated_read',
      catalog_table
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', catalog_table || '_service_role_all', catalog_table);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      catalog_table || '_service_role_all',
      catalog_table
    );
  END LOOP;
END $$;

-- 5B. User-Scoped Tables:
--     Logged-in users can only read/write rows where `auth.uid() = user_id`.
DO $$
DECLARE
  user_table TEXT;
  user_tables TEXT[] := ARRAY[
    'user_songs',
    'user_artists',
    'user_albums',
    'playlists',
    'playlist_song_map',
    'set_video_ids',
    'play_events',
    'play_counts',
    'song_play_stats',
    'recommendation_exclusions',
    'taste_profiles',
    'search_history',
    'recognition_history',
    'speed_dial_items',
    'user_preferences',
    'user_integrations',
    'beta_feedback',
    'user_sessions'
  ];
BEGIN
  FOREACH user_table IN ARRAY user_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', user_table);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', user_table || '_owner_all', user_table);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      user_table || '_owner_all',
      user_table
    );
  END LOOP;
END $$;

COMMIT;
