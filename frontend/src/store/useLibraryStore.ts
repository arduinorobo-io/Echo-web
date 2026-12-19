'use client';

import { create } from 'zustand';
import { api } from '@/lib/api';
import { getAccessToken } from '@/lib/supabaseClient';
import { formatArtists, type SongItem, type SpeedDialRow, type UserPlaylistRow, type UserPreferences } from '@/lib/types';
import { useDashboardStore } from './useDashboardStore';
import { FRONTEND_CACHE_TTL_MS, useFeedCacheStore } from './useFeedCacheStore';
import { useUiStore } from './useUiStore';

interface LibraryState {
  likedSongs: SongItem[];
  likedIds: Set<string>;
  librarySongs: SongItem[];
  libraryIds: Set<string>;
  playlists: UserPlaylistRow[];
  speedDial: SpeedDialRow[];
  preferences: UserPreferences;
  loading: boolean;
  lastFetchedAt: number;
  lastFetchedUserId: string | null;

  refreshAll: (force?: boolean) => Promise<void>;
  refreshIfStale: (userId?: string | null) => Promise<void>;
  toggleLike: (song: SongItem) => Promise<boolean>;
  toggleInLibrary: (song: SongItem) => Promise<boolean>;
  createPlaylist: (name: string, songs?: SongItem[]) => Promise<UserPlaylistRow | null>;
  addSongToPlaylist: (playlistId: string, song: SongItem, playlistName?: string) => Promise<void>;
  pinToSpeedDial: (item: {
    id: string;
    secondaryId?: string | null;
    title: string;
    subtitle?: string | null;
    thumbnailUrl?: string | null;
    type: 'SONG' | 'ALBUM' | 'ARTIST' | 'PLAYLIST';
    explicit?: boolean;
  }) => Promise<void>;
  unpinFromSpeedDial: (id: string) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  clearLocalState: () => void;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  hide_explicit: false,
  hide_video_songs: false,
  data_saver: false,
  audio_quality: 'AUTO',
  music_flow_prefs: {},
  lastfm_username: null,
};

function mapRowToSongItem(row: {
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
}): SongItem | null {
  const s = row.songs;
  if (!s) return null;
  const artists = (s.song_artist_map ?? [])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((m) => ({
      id: m.artists?.id ?? null,
      name: m.artists?.name ?? 'Unknown Artist',
    }));

  return {
    type: 'song',
    id: s.id,
    title: s.title,
    artists,
    album: s.album_id && s.album_name ? { id: s.album_id, name: s.album_name } : null,
    duration: s.duration > 0 ? s.duration : null,
    thumbnail: s.thumbnail_url ?? '',
    explicit: s.explicit,
    musicVideoType: s.is_video ? 'MUSIC_VIDEO_TYPE_OMV' : 'MUSIC_VIDEO_TYPE_ATV',
  };
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  likedSongs: [],
  likedIds: new Set<string>(),
  librarySongs: [],
  libraryIds: new Set<string>(),
  playlists: [],
  speedDial: [],
  preferences: DEFAULT_PREFERENCES,
  loading: false,
  lastFetchedAt: 0,
  lastFetchedUserId: null,

  refreshAll: async (force = false) => {
    const token = await getAccessToken();
    if (!token) return;
    const { loading, lastFetchedAt } = get();
    if (!force && !loading && lastFetchedAt > 0 && Date.now() - lastFetchedAt < FRONTEND_CACHE_TTL_MS) {
      return;
    }

    const showLoading = force || lastFetchedAt === 0;
    if (showLoading) set({ loading: true });

    try {
      const [likedRes, libRes, playlistsRes, speedDialRes, prefsRes] = await Promise.all([
        api.librarySongs({ liked: true }).catch(() => ({ items: [] })),
        api.librarySongs({ inLibrary: true }).catch(() => ({ items: [] })),
        api.libraryPlaylists().catch(() => ({ playlists: [] })),
        api.speedDial().catch(() => ({ items: [] })),
        api.preferences().catch(() => ({ preferences: DEFAULT_PREFERENCES })),
      ]);

      const likedSongs = likedRes.items
        .map(mapRowToSongItem)
        .filter((x): x is SongItem => x !== null);
      const librarySongs = libRes.items
        .map(mapRowToSongItem)
        .filter((x): x is SongItem => x !== null);

      set({
        likedSongs,
        likedIds: new Set(likedSongs.map((s) => s.id)),
        librarySongs,
        libraryIds: new Set(librarySongs.map((s) => s.id)),
        playlists: playlistsRes.playlists,
        speedDial: speedDialRes.items,
        preferences: prefsRes.preferences,
        loading: false,
        lastFetchedAt: Date.now(),
      });
      useDashboardStore.getState().applyRemotePreferences(prefsRes.preferences?.music_flow_prefs);
    } catch {
      set({ loading: false });
    }
  },

  refreshIfStale: async (userId) => {
    const { lastFetchedAt, lastFetchedUserId } = get();
    const isSameUser = (userId ?? null) === lastFetchedUserId;
    const isFresh = isSameUser && lastFetchedAt > 0 && Date.now() - lastFetchedAt < FRONTEND_CACHE_TTL_MS;
    if (isFresh) return;
    set({ lastFetchedUserId: userId ?? null });
    await get().refreshAll(true);
  },

  toggleLike: async (song) => {
    const { likedIds, likedSongs } = get();
    const nextLiked = !likedIds.has(song.id);

    const nextIds = new Set(likedIds);
    let nextSongs: SongItem[];
    if (nextLiked) {
      nextIds.add(song.id);
      nextSongs = [song, ...likedSongs.filter((s) => s.id !== song.id)];
    } else {
      nextIds.delete(song.id);
      nextSongs = likedSongs.filter((s) => s.id !== song.id);
    }
    set({ likedIds: nextIds, likedSongs: nextSongs });

    useUiStore
      .getState()
      .showToast(nextLiked ? 'Added to Liked Songs' : 'Removed from Liked Songs', 'success');

    if (nextLiked) {
      const artist = formatArtists(song.artists);
      useFeedCacheStore.getState().recordLocalSignal({
        type: 'like_save',
        songId: song.id,
        title: song.title,
        artist,
        timestampMs: Date.now(),
      });
      void api.recordRecommendationSignal({
        type: 'like_save',
        songId: song.id,
        title: song.title,
        artist,
      }).catch(() => {});
    }

    const token = await getAccessToken();
    if (token) {
      try {
        await api.likeSong(song, nextLiked);
      } catch {
        // Keep optimistic state locally if network blips
      }
    }
    return nextLiked;
  },

  toggleInLibrary: async (song) => {
    const { libraryIds, librarySongs } = get();
    const nextInLib = !libraryIds.has(song.id);

    const nextIds = new Set(libraryIds);
    const nextSongs = nextInLib
      ? [song, ...librarySongs.filter((s) => s.id !== song.id)]
      : librarySongs.filter((s) => s.id !== song.id);
    if (nextInLib) nextIds.add(song.id);
    else nextIds.delete(song.id);

    set({ libraryIds: nextIds, librarySongs: nextSongs });

    const token = await getAccessToken();
    if (token) {
      await api.toggleSongInLibrary(song, nextInLib).catch(() => {});
    }
    return nextInLib;
  },

  createPlaylist: async (name, songs = []) => {
    const token = await getAccessToken();
    if (!token) return null;
    const res = await api.createPlaylist({
      name,
      songs: songs.map((s) => ({
        songId: s.id,
        title: s.title,
        duration: s.duration ?? -1,
        thumbnailUrl: s.thumbnail || null,
        artists: s.artists,
      })),
    });
    set((state) => ({ playlists: [res.playlist, ...state.playlists] }));
    return res.playlist;
  },

  addSongToPlaylist: async (playlistId, song, playlistName) => {
    const token = await getAccessToken();
    if (!token) {
      useUiStore.getState().showToast('Sign in to add tracks to playlists', 'error');
      return;
    }
    await api.addSongToPlaylist(playlistId, song);
    useUiStore
      .getState()
      .showToast(
        playlistName ? `Added to "${playlistName}"` : 'Added to playlist',
        'success',
      );
  },

  pinToSpeedDial: async (item) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await api.pinSpeedDial(item);
    set((state) => ({
      speedDial: [res.item, ...state.speedDial.filter((x) => x.id !== item.id)],
    }));
  },

  unpinFromSpeedDial: async (id) => {
    set((state) => ({
      speedDial: state.speedDial.filter((x) => x.id !== id),
    }));
    const token = await getAccessToken();
    if (token) {
      await api.unpinSpeedDial(id).catch(() => {});
    }
  },

  updatePreferences: async (patch) => {
    set((state) => ({ preferences: { ...state.preferences, ...patch } }));
    const token = await getAccessToken();
    if (token) {
      await api.updatePreferences(patch).catch(() => {});
    }
  },

  clearLocalState: () =>
    set({
      likedSongs: [],
      likedIds: new Set<string>(),
      librarySongs: [],
      libraryIds: new Set<string>(),
      playlists: [],
      speedDial: [],
      preferences: DEFAULT_PREFERENCES,
      lastFetchedAt: 0,
      lastFetchedUserId: null,
    }),
}));
