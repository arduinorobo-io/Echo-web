import { getAccessToken } from './supabaseClient';
import type {
  AdminActivityEvent,
  AdminOverview,
  AdminUserDetail,
  AdminUserSummary,
  AiClueSearchResponse,
  AlbumPage,
  ArtistPage,
  BetaFeedbackRow,
  HomePage,
  HomeRecommendationsResponse,
  InteractionSignalType,
  LyricsResult,
  LyricsTranslationResult,
  MusicFlowNextResponse,
  NextResult,
  PlaylistPage,
  SearchResult,
  SearchSummaryPage,
  SongItem,
  SongRadioResponse,
  SpeedDialRow,
  SponsorBlockSegment,
  SpotifyImportResult,
  StatsSummaryResult,
  UserPlaylistRow,
  UserPreferences,
} from './types';

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

const SPOTIFY_COOKIE_STORAGE_KEY = 'echo_spotify_sp_dc';

export function getStoredSpotifyCookie(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(SPOTIFY_COOKIE_STORAGE_KEY);
}

export function setStoredSpotifyCookie(spDc: string | null): void {
  if (typeof window === 'undefined') return;
  if (spDc && spDc.trim()) {
    window.localStorage.setItem(SPOTIFY_COOKIE_STORAGE_KEY, spDc.trim());
  } else {
    window.localStorage.removeItem(SPOTIFY_COOKIE_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  options: { includeSpotifyHeader?: boolean } = {},
): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);

  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.includeSpotifyHeader) {
    const spDc = getStoredSpotifyCookie();
    if (spDc && !headers.has('x-spotify-sp-dc')) {
      headers.set('x-spotify-sp-dc', spDc);
    }
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const payload = (await res.json()) as { error?: string; message?: string };
      errMsg = payload.error || payload.message || errMsg;
    } catch {
      // Ignore JSON parse error
    }
    throw new ApiError(res.status, errMsg);
  }

  return (await res.json()) as T;
}

export const api = {
  health() {
    return requestJson<{
      ok?: boolean;
      timestamp?: number;
      status: string;
      streamMode: 'direct' | 'iframe';
    }>('/health');
  },

  streamUrl(videoId: string) {
    return `${API_BASE_URL}/api/stream/${encodeURIComponent(videoId)}`;
  },

  downloadUrl(videoId: string) {
    return `${API_BASE_URL}/api/download/${encodeURIComponent(videoId)}`;
  },

  resolveStream(videoId: string) {
    return requestJson<{
      mode: 'direct' | 'iframe';
      videoId: string;
      url?: string;
      metadata?: {
        title: string | null;
        artist: string | null;
        durationSeconds: number | null;
        thumbnail: string | null;
      };
    }>(`/api/stream/${encodeURIComponent(videoId)}?resolve=1`);
  },

  search(q: string, filter = 'SONG', continuation?: string) {
    const qs = new URLSearchParams({ q, filter });
    if (continuation) qs.set('continuation', continuation);
    return requestJson<SearchResult>(`/api/search?${qs.toString()}`);
  },

  searchSummary(q: string) {
    const qs = new URLSearchParams({ q, summary: '1' });
    return requestJson<SearchSummaryPage>(`/api/search?${qs.toString()}`);
  },

  searchByClue(clue: string) {
    return requestJson<AiClueSearchResponse>('/api/search/clue', {
      method: 'POST',
      body: JSON.stringify({ clue }),
    });
  },

  home(params?: { continuation?: string; browseId?: string; params?: string; refresh?: boolean }) {
    const qs = new URLSearchParams();
    if (params?.continuation) qs.set('continuation', params.continuation);
    if (params?.browseId) qs.set('browseId', params.browseId);
    if (params?.params) qs.set('params', params.params);
    if (params?.refresh) qs.set('refresh', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<HomePage>(`/api/home${suffix}`);
  },

  album(browseId: string) {
    return requestJson<AlbumPage>(`/api/album/${encodeURIComponent(browseId)}`);
  },

  artist(browseId: string) {
    return requestJson<ArtistPage>(`/api/artist/${encodeURIComponent(browseId)}`);
  },

  playlist(playlistId: string) {
    return requestJson<PlaylistPage>(`/api/playlist/${encodeURIComponent(playlistId)}`);
  },

  radio(videoId: string, continuation?: string) {
    const qs = continuation ? `?continuation=${encodeURIComponent(continuation)}` : '';
    return requestJson<NextResult>(`/api/radio/${encodeURIComponent(videoId)}${qs}`);
  },

  lyrics(params: { track: string; artist: string; duration?: number; videoId?: string }) {
    const qs = new URLSearchParams({
      track: params.track,
      artist: params.artist,
    });
    if (params.duration && params.duration > 0) {
      qs.set('duration', String(Math.round(params.duration)));
    }
    if (params.videoId) qs.set('videoId', params.videoId);
    return requestJson<LyricsResult>(`/api/lyrics?${qs.toString()}`);
  },

  translateLyrics(payload: {
    videoId?: string;
    lyrics: string | string[];
    title: string;
    artist: string;
    targetLanguage: 'English' | 'Hinglish';
  }) {
    return requestJson<LyricsTranslationResult>('/api/lyrics/translate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async sponsorblock(videoId: string): Promise<SponsorBlockSegment[]> {
    try {
      const res = await requestJson<{ videoId: string; segments: SponsorBlockSegment[] }>(
        `/api/sponsorblock/${encodeURIComponent(videoId)}`,
      );
      return res.segments ?? [];
    } catch {
      try {
        const categories = JSON.stringify(['music_offtopic']);
        const res = await fetch(
          `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(
            videoId,
          )}&categories=${encodeURIComponent(categories)}`,
          { signal: AbortSignal.timeout(2_500) },
        );
        if (!res.ok) return [];
        const raw = (await res.json()) as Array<{ category?: string; segment?: number[] }>;
        if (!Array.isArray(raw)) return [];
        return raw
          .filter((item) => item.category && Array.isArray(item.segment) && item.segment.length >= 2)
          .map((item) => ({
            category: item.category!,
            start: Number(item.segment![0]),
            end: Number(item.segment![1]),
          }))
          .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start);
      } catch {
        return [];
      }
    }
  },

  recommendationsHome(refresh = false) {
    const qs = refresh ? '?refresh=1' : '';
    return requestJson<HomeRecommendationsResponse>(
      `/api/recommendations/home${qs}`,
      {},
      { includeSpotifyHeader: true },
    );
  },

  recommendationsRadio(
    videoId: string,
    opts?: { title?: string; artist?: string; limit?: number },
  ) {
    const qs = new URLSearchParams({ videoId });
    if (opts?.title) qs.set('title', opts.title);
    if (opts?.artist) qs.set('artist', opts.artist);
    if (opts?.limit) qs.set('limit', String(opts.limit));
    return requestJson<SongRadioResponse>(`/api/recommendations/radio?${qs.toString()}`);
  },

  recordRecommendationSignal(payload: {
    type: InteractionSignalType;
    songId?: string;
    title: string;
    artist: string;
  }) {
    return requestJson<{ ok: boolean; persisted: boolean; weight: number }>(
      '/api/recommendations/signal',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  recordPlay(payload: {
    songId: string;
    title: string;
    artist: string;
    artworkUrl?: string | null;
    durationSec?: number;
    listenedMs: number;
    completed?: boolean;
    skipped?: boolean;
    isMusicFlowBrowse?: boolean;
  }) {
    return requestJson<{ trackKey: string; completed: boolean; skipRecorded: boolean }>(
      '/api/stats/play',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  statsSummary() {
    return requestJson<StatsSummaryResult>('/api/stats/summary');
  },

  musicFlowNext(payload: {
    sessionId?: string;
    nowPlayingVideoId?: string;
    seenSongIds?: string[];
    seenTrackKeys?: string[];
    feedTailArtists?: Array<string | null>;
    limit?: number;
    reset?: boolean;
  }) {
    return requestJson<MusicFlowNextResponse>('/api/musicflow/next', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  musicFlowFeedback(payload: {
    sessionId?: string;
    action: 'less_like_this' | 'not_interested' | 'exclude' | 'like';
    songId: string;
    title: string;
    artist: string;
    artistId?: string | null;
  }) {
    return requestJson<{ ok: boolean; action: string }>('/api/musicflow/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // ── Spotify ─────────────────────────────────────────────────────────────────

  spotifyConnect(spDc: string, spKey?: string) {
    return requestJson<{
      connected: boolean;
      profile: { id: string; displayName?: string | null; images: Array<{ url: string }> };
      expiresAtMs: number;
      persisted: boolean;
    }>('/api/spotify/connect', {
      method: 'POST',
      body: JSON.stringify({ spDc, spKey }),
    });
  },

  spotifyStatus() {
    return requestJson<{
      connected: boolean;
      accountName: string | null;
      avatarUrl: string | null;
      expiresAt: number | null;
    }>('/api/spotify/status');
  },

  spotifyDisconnect() {
    return requestJson<{ disconnected: boolean }>('/api/spotify/disconnect', {
      method: 'DELETE',
    });
  },

  spotifyLibrary() {
    return requestJson<{
      likedTotal: number;
      sources: Array<{
        id: string;
        name: string;
        type: 'liked' | 'playlist';
        trackCount: number;
        thumbnailUrl: string | null;
        ownerName: string | null;
      }>;
    }>('/api/spotify/library', {}, { includeSpotifyHeader: true });
  },

  spotifyHome() {
    return requestJson<HomeRecommendationsResponse['spotify']>(
      '/api/spotify/home',
      {},
      { includeSpotifyHeader: true },
    );
  },

  spotifyImportUrl(url: string, options?: { hideExplicit?: boolean; resolveTracks?: boolean }) {
    return requestJson<SpotifyImportResult>(
      '/api/spotify/import-url',
      {
        method: 'POST',
        body: JSON.stringify({ url, ...options }),
      },
      { includeSpotifyHeader: true },
    );
  },

  // ── Library & Playlists ─────────────────────────────────────────────────────

  librarySongs(filter?: { liked?: boolean; inLibrary?: boolean }) {
    const qs = new URLSearchParams();
    if (filter?.liked) qs.set('liked', '1');
    if (filter?.inLibrary) qs.set('inLibrary', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{
      items: Array<{
        song_id: string;
        liked: boolean;
        liked_date: string | null;
        in_library: string | null;
        songs: {
          id: string;
          title: string;
          duration: number;
          thumbnail_url: string | null;
          album_id: string | null;
          album_name: string | null;
          explicit: boolean;
          is_video: boolean;
          song_artist_map?: Array<{
            position: number;
            artists: { id: string; name: string } | null;
          }>;
        } | null;
      }>;
    }>(`/api/library/songs${suffix}`);
  },

  likeSong(song: SongItem, liked: boolean) {
    return requestJson(`/api/library/songs/${encodeURIComponent(song.id)}/like`, {
      method: 'POST',
      body: JSON.stringify({
        liked,
        title: song.title,
        duration: song.duration ?? -1,
        thumbnailUrl: song.thumbnail || null,
        albumId: song.album?.id ?? null,
        albumName: song.album?.name ?? null,
        explicit: song.explicit,
        isVideo: Boolean(song.musicVideoType && song.musicVideoType !== 'MUSIC_VIDEO_TYPE_ATV'),
        artists: song.artists,
      }),
    });
  },

  toggleSongInLibrary(song: SongItem, inLibrary: boolean) {
    return requestJson(`/api/library/songs/${encodeURIComponent(song.id)}/library`, {
      method: 'POST',
      body: JSON.stringify({
        inLibrary,
        title: song.title,
        duration: song.duration ?? -1,
        thumbnailUrl: song.thumbnail || null,
        albumId: song.album?.id ?? null,
        albumName: song.album?.name ?? null,
        explicit: song.explicit,
        isVideo: Boolean(song.musicVideoType && song.musicVideoType !== 'MUSIC_VIDEO_TYPE_ATV'),
        artists: song.artists,
      }),
    });
  },

  libraryPlaylists() {
    return requestJson<{ playlists: UserPlaylistRow[] }>('/api/library/playlists');
  },

  libraryPlaylistDetail(playlistId: string) {
    return requestJson<{
      playlist: UserPlaylistRow;
      tracks: Array<{
        id: number;
        position: number;
        song_id: string;
        songs: {
          id: string;
          title: string;
          duration: number;
          thumbnail_url: string | null;
          album_id: string | null;
          album_name: string | null;
          explicit: boolean;
          is_video: boolean;
          song_artist_map?: Array<{
            position: number;
            artists: { id: string; name: string } | null;
          }>;
        } | null;
      }>;
    }>(`/api/library/playlists/${encodeURIComponent(playlistId)}`);
  },

  createPlaylist(payload: { name: string; songs?: Array<{ songId: string; title: string; duration?: number; thumbnailUrl?: string | null; artists?: Array<{ id?: string | null; name: string }> }> }) {
    return requestJson<{ playlist: UserPlaylistRow }>('/api/library/playlists', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updatePlaylist(
    playlistId: string,
    patch: {
      name?: string;
      isPinned?: boolean;
      isPublic?: boolean;
      isCollaborative?: boolean;
    },
  ) {
    return requestJson<{ playlist: UserPlaylistRow }>(
      `/api/library/playlists/${encodeURIComponent(playlistId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
    );
  },

  sharedPlaylistDetail(playlistId: string) {
    return requestJson<{
      playlist: UserPlaylistRow;
      tracks: Array<{
        id: number;
        position: number;
        song_id: string;
        songs: {
          id: string;
          title: string;
          duration: number;
          thumbnail_url: string | null;
          album_id: string | null;
          album_name: string | null;
          explicit: boolean;
          is_video: boolean;
          song_artist_map?: Array<{
            position: number;
            artists: { id: string; name: string } | null;
          }>;
        } | null;
      }>;
      isOwner: boolean;
      canEdit: boolean;
    }>(`/api/playlists/shared/${encodeURIComponent(playlistId)}`);
  },

  addSongToSharedPlaylist(playlistId: string, song: SongItem) {
    return requestJson(`/api/playlists/shared/${encodeURIComponent(playlistId)}/songs`, {
      method: 'POST',
      body: JSON.stringify({
        songId: song.id,
        title: song.title,
        duration: song.duration ?? -1,
        thumbnailUrl: song.thumbnail || null,
        albumId: song.album?.id ?? null,
        albumName: song.album?.name ?? null,
        explicit: song.explicit,
        isVideo: Boolean(song.musicVideoType && song.musicVideoType !== 'MUSIC_VIDEO_TYPE_ATV'),
        artists: song.artists,
      }),
    });
  },

  deletePlaylist(playlistId: string) {
    return requestJson(`/api/library/playlists/${encodeURIComponent(playlistId)}`, {
      method: 'DELETE',
    });
  },

  addSongToPlaylist(playlistId: string, song: SongItem) {
    return requestJson(`/api/library/playlists/${encodeURIComponent(playlistId)}/songs`, {
      method: 'POST',
      body: JSON.stringify({
        songId: song.id,
        title: song.title,
        duration: song.duration ?? -1,
        thumbnailUrl: song.thumbnail || null,
        albumId: song.album?.id ?? null,
        albumName: song.album?.name ?? null,
        explicit: song.explicit,
        isVideo: Boolean(song.musicVideoType && song.musicVideoType !== 'MUSIC_VIDEO_TYPE_ATV'),
        artists: song.artists,
      }),
    });
  },

  removeSongFromPlaylist(playlistId: string, songId: string) {
    return requestJson(
      `/api/library/playlists/${encodeURIComponent(playlistId)}/songs/${encodeURIComponent(songId)}`,
      { method: 'DELETE' },
    );
  },

  speedDial() {
    return requestJson<{ items: SpeedDialRow[] }>('/api/library/speed-dial');
  },

  pinSpeedDial(item: {
    id: string;
    secondaryId?: string | null;
    title: string;
    subtitle?: string | null;
    thumbnailUrl?: string | null;
    type: 'SONG' | 'ALBUM' | 'ARTIST' | 'PLAYLIST';
    explicit?: boolean;
  }) {
    return requestJson<{ item: SpeedDialRow }>('/api/library/speed-dial', {
      method: 'POST',
      body: JSON.stringify(item),
    });
  },

  unpinSpeedDial(id: string) {
    return requestJson(`/api/library/speed-dial/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  searchHistory() {
    return requestJson<{ items: Array<{ id: number; query: string; created_at: string }> }>(
      '/api/library/search-history',
    );
  },

  addSearchHistory(query: string) {
    return requestJson('/api/library/search-history', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  },

  clearSearchHistory(query?: string) {
    const qs = query ? `?query=${encodeURIComponent(query)}` : '';
    return requestJson(`/api/library/search-history${qs}`, {
      method: 'DELETE',
    });
  },

  preferences() {
    return requestJson<{ preferences: UserPreferences }>('/api/library/preferences');
  },

  updatePreferences(patch: Partial<UserPreferences>) {
    return requestJson<{ preferences: UserPreferences }>('/api/library/preferences', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  // ── AI Playlists ────────────────────────────────────────────────────────────

  aiGeneratePlaylist(payload: {
    prompt: string;
    numberOfSongs?: number;
    weatherInfo?: {
      condition: string;
      weatherEmoji?: string;
      temperature: number;
      feelsLike: number;
      humidity: number;
      windSpeed: number;
      isDay: boolean;
    } | null;
    persist?: boolean;
  }) {
    return requestJson<{
      playlistId: string;
      name: string;
      suggestedCount: number;
      matchedCount: number;
      songs: SongItem[];
      persisted: boolean;
    }>('/api/ai/playlist/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  aiModifyPlaylist(payload: {
    playlistId?: string;
    currentSongs?: Array<{ id: string | number; title: string; artist: string }>;
    prompt: string;
  }) {
    return requestJson<{
      playlistId: string | null;
      removedIds: Array<string | number>;
      addedSongs: SongItem[];
      persisted: boolean;
    }>('/api/ai/playlist/modify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // ── Beta Feedback & Admin ───────────────────────────────────────────────────

  submitFeedback(payload: {
    category: string;
    rating?: number | null;
    message: string;
    current_track_id?: string | null;
    device_info?: string | null;
    page_url?: string | null;
  }) {
    return requestJson<{ feedback: BetaFeedbackRow }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminListFeedback(status?: string) {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return requestJson<{ items: BetaFeedbackRow[] }>(`/api/admin/feedback${qs}`);
  },

  adminUpdateFeedback(id: string, status: string) {
    return requestJson<{ feedback: BetaFeedbackRow }>(
      `/api/admin/feedback/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    );
  },

  // ── Session Telemetry & Owner Admin Control Center ──────────────────────────

  authMe() {
    return requestJson<{
      authenticated: boolean;
      userId: string | null;
      email: string | null;
      isAdmin: boolean;
    }>('/api/auth/me');
  },

  telemetrySession(eventType: 'signup' | 'login' | 'heartbeat', deviceInfo?: string | null) {
    return requestJson<{ ok: boolean }>('/api/telemetry/session', {
      method: 'POST',
      body: JSON.stringify({
        event_type: eventType,
        device_info:
          deviceInfo ??
          (typeof navigator !== 'undefined' ? navigator.userAgent : null),
      }),
    });
  },

  adminOverview() {
    return requestJson<AdminOverview>('/api/admin/overview');
  },

  adminUsers() {
    return requestJson<{ users: AdminUserSummary[] }>('/api/admin/users');
  },

  adminUserDetail(userId: string) {
    return requestJson<AdminUserDetail>(`/api/admin/users/${encodeURIComponent(userId)}`);
  },

  adminUserControl(userId: string, action: 'suspend' | 'unsuspend' | 'signout') {
    return requestJson<{ ok: boolean; action: string; banned_until?: string | null }>(
      `/api/admin/users/${encodeURIComponent(userId)}/control`,
      {
        method: 'POST',
        body: JSON.stringify({ action }),
      },
    );
  },

  adminActivity() {
    return requestJson<{ activity: AdminActivityEvent[] }>('/api/admin/activity');
  },
};
