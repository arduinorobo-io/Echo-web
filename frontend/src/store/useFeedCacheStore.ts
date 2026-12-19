'use client';

import { create } from 'zustand';
import {
  formatArtists,
  type HomePage,
  type HomeRecommendationsResponse,
  type InteractionSignalType,
  type SongItem,
  type StatsSummaryResult,
} from '@/lib/types';

export const FRONTEND_CACHE_TTL_MS = 5 * 60_000;

const HOME_STORAGE_KEY = 'auralis_cache_home_v1';
const EXPLORE_STORAGE_KEY = 'auralis_cache_explore_v1';
const STATS_STORAGE_KEY = 'auralis_cache_stats_v1';
const LOCAL_STATS_STORAGE_KEY = 'auralis_local_stats_v1';
const LOCAL_SIGNALS_STORAGE_KEY = 'auralis_local_signals_v1';

interface CachedEntry<T> {
  key: string;
  data: T;
  fetchedAt: number;
}

export interface LocalSignalEntry {
  type: InteractionSignalType;
  songId: string;
  title: string;
  artist: string;
  timestampMs: number;
}

const EMPTY_LOCAL_STATS: StatsSummaryResult = {
  totalPlayTimeMs: 0,
  totalCompletedPlays: 0,
  totalSkips: 0,
  uniqueTracksPlayed: 0,
  topTracks: [],
  topArtists: [],
  recentEvents: [],
  monthlyPlayCounts: [],
};

function safeReadJson<T>(storageKey: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(storageKey: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

interface FeedCacheState {
  hydrated: boolean;
  homeRecs: CachedEntry<HomeRecommendationsResponse> | null;
  exploreHome: CachedEntry<HomePage> | null;
  statsSummary: CachedEntry<StatsSummaryResult> | null;
  moodFeeds: Record<string, CachedEntry<SongItem[]>>;
  localStats: StatsSummaryResult;
  localSignals: LocalSignalEntry[];

  hydrateFromStorage: () => void;
  setHomeRecs: (key: string, data: HomeRecommendationsResponse) => void;
  setExploreHome: (data: HomePage) => void;
  setStatsSummary: (userId: string, data: StatsSummaryResult) => void;
  setMoodFeed: (chipId: string, songs: SongItem[]) => void;
  invalidateStatsCache: () => void;

  recordLocalPlay: (params: {
    song: SongItem;
    listenedMs: number;
    completed: boolean;
    skipped: boolean;
  }) => void;
  recordLocalSignal: (entry: LocalSignalEntry) => void;
  isCacheFresh: (fetchedAt?: number | null) => boolean;
}

export const useFeedCacheStore = create<FeedCacheState>((set, get) => ({
  hydrated: false,
  homeRecs: null,
  exploreHome: null,
  statsSummary: null,
  moodFeeds: {},
  localStats: EMPTY_LOCAL_STATS,
  localSignals: [],

  hydrateFromStorage: () => {
    if (typeof window === 'undefined' || get().hydrated) return;
    const homeRecs = safeReadJson<CachedEntry<HomeRecommendationsResponse>>(HOME_STORAGE_KEY);
    const exploreHome = safeReadJson<CachedEntry<HomePage>>(EXPLORE_STORAGE_KEY);
    const statsSummary = safeReadJson<CachedEntry<StatsSummaryResult>>(STATS_STORAGE_KEY);
    const localStats = safeReadJson<StatsSummaryResult>(LOCAL_STATS_STORAGE_KEY) ?? EMPTY_LOCAL_STATS;
    const localSignals = safeReadJson<LocalSignalEntry[]>(LOCAL_SIGNALS_STORAGE_KEY) ?? [];

    set({
      hydrated: true,
      homeRecs,
      exploreHome,
      statsSummary,
      localStats,
      localSignals,
    });
  },

  setHomeRecs: (key, data) => {
    const entry: CachedEntry<HomeRecommendationsResponse> = {
      key,
      data,
      fetchedAt: Date.now(),
    };
    set({ homeRecs: entry });
    safeWriteJson(HOME_STORAGE_KEY, entry);
  },

  setExploreHome: (data) => {
    const entry: CachedEntry<HomePage> = {
      key: 'default',
      data,
      fetchedAt: Date.now(),
    };
    set({ exploreHome: entry });
    safeWriteJson(EXPLORE_STORAGE_KEY, entry);
  },

  setStatsSummary: (userId, data) => {
    const entry: CachedEntry<StatsSummaryResult> = {
      key: userId,
      data,
      fetchedAt: Date.now(),
    };
    set({ statsSummary: entry });
    safeWriteJson(STATS_STORAGE_KEY, entry);
  },

  setMoodFeed: (chipId, songs) => {
    set((s) => ({
      moodFeeds: {
        ...s.moodFeeds,
        [chipId]: {
          key: chipId,
          data: songs,
          fetchedAt: Date.now(),
        },
      },
    }));
  },

  invalidateStatsCache: () => {
    set((s) => ({
      statsSummary: s.statsSummary ? { ...s.statsSummary, fetchedAt: 0 } : null,
    }));
  },

  recordLocalPlay: ({ song, listenedMs, completed, skipped }) => {
    if (listenedMs <= 0 && !completed && !skipped) return;
    const prev = get().localStats;
    const artistStr = formatArtists(song.artists);
    const leadArtist = song.artists[0]?.name?.trim() || 'Unknown Artist';
    const trackKey = `${song.title.trim()}|${artistStr.trim()}`.toLowerCase();
    const safeMs = Math.max(0, Math.round(listenedMs));

    const nextTracks = [...prev.topTracks];
    const existingIdx = nextTracks.findIndex((t) => t.track_key === trackKey);
    if (existingIdx >= 0) {
      const curr = nextTracks[existingIdx];
      nextTracks[existingIdx] = {
        ...curr,
        total_play_time_ms: curr.total_play_time_ms + safeMs,
        play_count: completed ? curr.play_count + 1 : curr.play_count,
        skip_count: skipped ? curr.skip_count + 1 : curr.skip_count,
        last_played_at_millis: Date.now(),
      };
    } else {
      nextTracks.push({
        track_key: trackKey,
        title: song.title,
        artist: artistStr,
        video_id: song.id,
        artwork_url: song.thumbnail || null,
        total_play_time_ms: safeMs,
        play_count: completed ? 1 : 0,
        skip_count: skipped ? 1 : 0,
        last_played_at_millis: Date.now(),
      });
    }
    nextTracks.sort((a, b) => b.total_play_time_ms - a.total_play_time_ms);

    const nextArtists = [...prev.topArtists];
    const aIdx = nextArtists.findIndex((a) => a.artist.toLowerCase() === leadArtist.toLowerCase());
    if (aIdx >= 0) {
      const currA = nextArtists[aIdx];
      nextArtists[aIdx] = {
        ...currA,
        totalPlayTimeMs: currA.totalPlayTimeMs + safeMs,
        playCount: completed ? currA.playCount + 1 : currA.playCount,
        skipCount: skipped ? currA.skipCount + 1 : currA.skipCount,
      };
    } else {
      nextArtists.push({
        artist: leadArtist,
        totalPlayTimeMs: safeMs,
        playCount: completed ? 1 : 0,
        skipCount: skipped ? 1 : 0,
      });
    }
    nextArtists.sort((a, b) => b.totalPlayTimeMs - a.totalPlayTimeMs);

    const nextEvents = [
      {
        song_id: song.id,
        played_at: new Date().toISOString(),
        play_time: safeMs,
        title: song.title,
        thumbnail_url: song.thumbnail || null,
      },
      ...prev.recentEvents,
    ].slice(0, 30);

    const updated: StatsSummaryResult = {
      totalPlayTimeMs: prev.totalPlayTimeMs + safeMs,
      totalCompletedPlays: prev.totalCompletedPlays + (completed ? 1 : 0),
      totalSkips: prev.totalSkips + (skipped ? 1 : 0),
      uniqueTracksPlayed: nextTracks.length,
      topTracks: nextTracks.slice(0, 25),
      topArtists: nextArtists.slice(0, 20),
      recentEvents: nextEvents,
      monthlyPlayCounts: prev.monthlyPlayCounts,
    };

    set({ localStats: updated });
    safeWriteJson(LOCAL_STATS_STORAGE_KEY, updated);
  },

  recordLocalSignal: (entry) => {
    const next = [...get().localSignals, entry].slice(-200);
    set({ localSignals: next });
    safeWriteJson(LOCAL_SIGNALS_STORAGE_KEY, next);
  },

  isCacheFresh: (fetchedAt) => {
    if (!fetchedAt) return false;
    return Date.now() - fetchedAt < FRONTEND_CACHE_TTL_MS;
  },
}));
