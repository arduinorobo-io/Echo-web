export interface ArtistRef {
  name: string;
  id: string | null;
}

export interface AlbumRef {
  name: string;
  id: string;
}

export interface SongItem {
  type: 'song';
  id: string;
  title: string;
  artists: ArtistRef[];
  album?: AlbumRef | null;
  duration: number | null;
  thumbnail: string;
  explicit: boolean;
  musicVideoType?: string | null;
  setVideoId?: string | null;
}

export interface AlbumItem {
  type: 'album';
  browseId: string;
  playlistId: string;
  title: string;
  artists?: ArtistRef[] | null;
  year?: number | null;
  thumbnail: string;
  explicit: boolean;
}

export interface ArtistItem {
  type: 'artist';
  id: string;
  title: string;
  thumbnail: string | null;
  channelId?: string | null;
}

export interface PlaylistItem {
  type: 'playlist';
  id: string;
  title: string;
  author?: ArtistRef | null;
  songCountText?: string | null;
  thumbnail: string | null;
}

export type YTItem = SongItem | AlbumItem | ArtistItem | PlaylistItem;

export interface SearchResult {
  items: YTItem[];
  continuation: string | null;
}

export interface SearchSummary {
  title: string;
  items: YTItem[];
}

export interface SearchSummaryPage {
  summaries: SearchSummary[];
  ranked: YTItem[];
}

export interface HomeChip {
  title: string;
  endpoint: { browseId: string; params?: string | null } | null;
  deselectEndpoint: { browseId: string; params?: string | null } | null;
}

export interface HomeSection {
  title: string;
  label: string | null;
  thumbnail: string | null;
  endpoint: { browseId: string; params?: string | null } | null;
  items: YTItem[];
}

export interface HomePage {
  chips: HomeChip[] | null;
  sections: HomeSection[];
  continuation: string | null;
}

export interface AlbumPage {
  album: AlbumItem;
  songs: SongItem[];
  otherVersions: AlbumItem[];
  releasesForYou: AlbumItem[];
  description: string | null;
}

export interface ArtistSection {
  title: string;
  items: YTItem[];
  moreEndpoint: { browseId: string; params?: string | null } | null;
}

export interface ArtistPage {
  artist: ArtistItem;
  sections: ArtistSection[];
  description: string | null;
  subscriberCountText: string | null;
  monthlyListenerCount: string | null;
}

export interface PlaylistPage {
  playlist: PlaylistItem;
  songs: SongItem[];
  songsContinuation: string | null;
  continuation: string | null;
  related?: YTItem[] | null;
}

export interface NextResult {
  title: string | null;
  items: SongItem[];
  currentIndex: number | null;
  continuation: string | null;
}

export interface ParsedLyricLine {
  timeMs: number;
  text: string;
}

export interface LyricsResult {
  id: string;
  track: string;
  artist: string;
  synced: boolean;
  provider: string;
  rawLrc: string;
  lines: ParsedLyricLine[];
  plainLyrics: string | null;
  cached: boolean;
}

export interface SponsorBlockSegment {
  category: string;
  start: number;
  end: number;
}

export interface HomeRecommendationsResponse {
  personalized: boolean;
  timeOfDay: string;
  tasteMix: {
    playlistId: string;
    playlistName: string;
    timeOfDay: string;
    songs: SongItem[];
    source: string;
  } | null;
  topGenres: Array<{ genre: string; weight: number }>;
  youtubeSections: HomeSection[];
  spotify: {
    connected: boolean;
    greeting: string | null;
    sections: Array<{
      sectionUri: string;
      title: string | null;
      items: Array<{
        kind: string;
        id: string;
        name: string;
        imageUrl: string | null;
        ownerName?: string | null;
      }>;
    }>;
    recommendedTracks: SongItem[];
  };
  charts: {
    india: SongItem[];
    global: SongItem[];
  };
}

export interface MusicFlowItem {
  song: SongItem;
  source: 'NOW_PLAYING' | 'HISTORY' | 'LIKED' | 'QUICK_PICKS' | 'CATALOG' | 'OFFLINE';
  songId: string;
  primaryArtistKey: string | null;
  trackKey: string;
}

export interface MusicFlowNextResponse {
  sessionId: string;
  items: MusicFlowItem[];
  hasMore: boolean;
  feedTailArtists: Array<string | null>;
}

export interface StatsSummaryResult {
  totalPlayTimeMs: number;
  totalCompletedPlays: number;
  totalSkips: number;
  uniqueTracksPlayed: number;
  topTracks: Array<{
    track_key: string;
    title: string;
    artist: string;
    video_id: string | null;
    artwork_url: string | null;
    total_play_time_ms: number;
    play_count: number;
    skip_count: number;
    last_played_at_millis: number;
  }>;
  topArtists: Array<{
    artist: string;
    playCount: number;
    totalPlayTimeMs: number;
    skipCount: number;
  }>;
  recentEvents: Array<{
    song_id: string;
    played_at: string;
    play_time: number;
    title: string | null;
    thumbnail_url: string | null;
  }>;
  monthlyPlayCounts: Array<{
    year: number;
    month: number;
    totalCount: number;
  }>;
}

export interface UserPlaylistRow {
  id: string;
  name: string;
  thumbnail_url: string | null;
  is_pinned: boolean;
  is_local: boolean;
  last_update_time: string | null;
  created_at: string | null;
}

export interface SpeedDialRow {
  id: string;
  secondary_id: string | null;
  title: string;
  subtitle: string | null;
  thumbnail_url: string | null;
  type: 'SONG' | 'ALBUM' | 'ARTIST' | 'PLAYLIST';
  explicit: boolean;
  create_date: number;
}

export interface UserPreferences {
  hide_explicit: boolean;
  hide_video_songs: boolean;
  data_saver: boolean;
  audio_quality: string;
  music_flow_prefs: Record<string, unknown>;
  lastfm_username: string | null;
}

export interface SpotifyImportResult {
  playlist: {
    id: string;
    name: string;
    description: string | null;
    ownerName: string | null;
    thumbnailUrl: string | null;
    totalTracks: number;
  };
  matchedCount: number;
  unmatchedCount: number;
  tracks: Array<{
    spotifyId: string;
    title: string;
    artists: string[];
    album: string | null;
    durationMs: number;
    explicit: boolean;
    thumbnailUrl: string | null;
    youtube: { song: SongItem; matchScore: number; cached: boolean } | null;
  }>;
}

export interface BetaFeedbackRow {
  id: string;
  user_id: string;
  category: string;
  rating: number | null;
  message: string;
  current_track_id: string | null;
  device_info: string | null;
  page_url: string | null;
  status: string;
  created_at: string;
}

export type MoodType =
  | 'romantic'
  | 'sad'
  | 'chill'
  | 'energetic'
  | 'dreamy'
  | 'peaceful'
  | 'adaptive';

export type AnimationIntensity = 'full' | 'subtle' | 'off';

export function formatArtists(artists?: ArtistRef[] | null): string {
  if (!artists || artists.length === 0) return 'Unknown Artist';
  return artists.map((a) => a.name).filter(Boolean).join(', ');
}

export function formatDuration(seconds?: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function upgradeThumbnail(url?: string | null, size = 544): string {
  if (!url) return '';
  return url.replace(/w\d+-h\d+/g, `w${size}-h${size}`).replace(/=s\d+-c/g, `=s${size}-c`);
}
