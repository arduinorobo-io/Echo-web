'use client';

import { create } from 'zustand';
import { api } from '@/lib/api';
import { getOfflineTrack } from '@/lib/offlineStorage';
import {
  classifyTrackMood,
  extractAdaptivePalette,
  MOOD_THEMES,
  type AdaptivePalette,
} from '@/lib/moodEngine';
import { getAccessToken } from '@/lib/supabaseClient';
import {
  formatArtists,
  upgradeThumbnail,
  type AnimationIntensity,
  type LyricsResult,
  type MoodType,
  type SongItem,
  type SponsorBlockSegment,
} from '@/lib/types';
import { useOfflineStore } from './useOfflineStore';

export type RepeatMode = 'off' | 'all' | 'one';
export type RightDrawerTab = 'queue' | 'lyrics' | null;

const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
export function isValidYoutubeVideoId(id?: string | null): boolean {
  return Boolean(id && YOUTUBE_VIDEO_ID_RE.test(id));
}

// High-frequency live energy reader exposed without causing React state re-renders
let audioEnergySampler: (() => number) | null = null;
export function registerAudioEnergySampler(sampler: (() => number) | null): void {
  audioEnergySampler = sampler;
}
export function sampleAudioEnergy(): number {
  return audioEnergySampler ? audioEnergySampler() : 0;
}

// Imperative callbacks registered by AudioEngine
let seekHandler: ((timeSec: number) => void) | null = null;
export function registerSeekHandler(handler: ((timeSec: number) => void) | null): void {
  seekHandler = handler;
}

let playbackHandler: { play: () => void; pause: () => void } | null = null;
export function registerPlaybackHandler(
  handler: { play: () => void; pause: () => void } | null,
): void {
  playbackHandler = handler;
}

let iframeLoadHandler: ((videoId: string) => void) | null = null;
export function registerIframeLoadHandler(handler: ((videoId: string) => void) | null): void {
  iframeLoadHandler = handler;
}

interface PlayerState {
  queue: SongItem[];
  currentIndex: number;
  currentTrack: SongItem | null;
  streamMode: 'direct' | 'iframe';
  streamUrl: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  duration: number;
  currentTime: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;

  rightDrawerTab: RightDrawerTab;
  isFullscreen: boolean;
  sidebarCollapsed: boolean;

  lyrics: LyricsResult | null;
  lyricsLoading: boolean;
  sponsorSegments: SponsorBlockSegment[];

  detectedMood: MoodType;
  moodOverride: MoodType | null;
  animationIntensity: AnimationIntensity;
  adaptivePalette: AdaptivePalette | null;

  // Internal play tracking for stats
  trackListenedMs: number;
  lastRadioFetchedForId: string | null;

  // Actions
  playTrack: (song: SongItem, queueList?: SongItem[], index?: number) => Promise<void>;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  nextTrack: (options?: { auto?: boolean }) => Promise<void>;
  prevTrack: () => Promise<void>;
  seekTo: (timeSec: number) => void;
  setTime: (currentTime: number, deltaMs?: number) => void;
  setDuration: (duration: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setRightDrawerTab: (tab: RightDrawerTab) => void;
  toggleRightDrawer: (tab: Exclude<RightDrawerTab, null>) => void;
  setFullscreen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;

  addToQueue: (song: SongItem) => void;
  playNextInQueue: (song: SongItem) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;

  setMoodOverride: (mood: MoodType | null) => void;
  setAnimationIntensity: (intensity: AnimationIntensity) => void;
  getEffectiveMood: () => MoodType;
  getAccentColor: () => string;
}

async function flushTrackStats(
  song: SongItem | null,
  listenedMs: number,
  durationSec: number,
  skipped: boolean,
): Promise<void> {
  if (!song || listenedMs <= 1000) return;
  const token = await getAccessToken();
  if (!token) return;
  try {
    await api.recordPlay({
      songId: song.id,
      title: song.title,
      artist: formatArtists(song.artists),
      artworkUrl: song.thumbnail || null,
      durationSec: durationSec > 0 ? durationSec : (song.duration ?? undefined),
      listenedMs,
      skipped,
    });
  } catch {
    // Non-fatal telemetry
  }
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  queue: [],
  currentIndex: -1,
  currentTrack: null,
  streamMode: 'direct',
  streamUrl: null,
  isPlaying: false,
  isLoading: false,
  duration: 0,
  currentTime: 0,
  volume: 0.85,
  muted: false,
  shuffle: false,
  repeatMode: 'off',

  rightDrawerTab: 'lyrics',
  isFullscreen: false,
  sidebarCollapsed: false,

  lyrics: null,
  lyricsLoading: false,
  sponsorSegments: [],

  detectedMood: 'adaptive',
  moodOverride: null,
  animationIntensity: 'full',
  adaptivePalette: null,

  trackListenedMs: 0,
  lastRadioFetchedForId: null,

  playTrack: async (song, queueList, index) => {
    const prev = get();
    if (prev.currentTrack && prev.currentTrack.id !== song.id) {
      void flushTrackStats(prev.currentTrack, prev.trackListenedMs, prev.duration, true);
    }

    let nextQueue = prev.queue;
    let nextIndex = prev.currentIndex;

    if (queueList && queueList.length > 0) {
      nextQueue = queueList;
      nextIndex =
        typeof index === 'number' && index >= 0
          ? index
          : Math.max(0, queueList.findIndex((s) => s.id === song.id));
    } else {
      const existingIdx = prev.queue.findIndex((s) => s.id === song.id);
      if (existingIdx >= 0) {
        nextIndex = existingIdx;
      } else {
        nextQueue = [song, ...prev.queue];
        nextIndex = 0;
      }
    }

    const initialMood = classifyTrackMood(song, null);
    const artUrl = upgradeThumbnail(song.thumbnail, 544);
    const hasOffline = useOfflineStore.getState().downloadedIds.has(song.id);
    const hasValidYtId = isValidYoutubeVideoId(song.id);

    // Fast path: if not cached offline and has an 11-char YouTube ID, enter iframe mode immediately
    // with zero blocking round-trip to Render /api/stream.
    const immediateIframe = !hasOffline && hasValidYtId;

    set({
      queue: nextQueue,
      currentIndex: nextIndex,
      currentTrack: song,
      streamMode: immediateIframe ? 'iframe' : get().streamMode,
      streamUrl: immediateIframe ? null : get().streamUrl,
      isLoading: true,
      isPlaying: true,
      currentTime: 0,
      duration: song.duration && song.duration > 0 ? song.duration : 0,
      trackListenedMs: 0,
      lyrics: null,
      lyricsLoading: true,
      sponsorSegments: [],
      detectedMood: initialMood,
    });

    if (immediateIframe) {
      iframeLoadHandler?.(song.id);
    } else {
      // Check IndexedDB offline cache before streaming over network
      const offlineCached = await getOfflineTrack(song.id).catch(() => null);
      if (get().currentTrack?.id !== song.id) return;

      if (offlineCached) {
        const objectUrl = URL.createObjectURL(offlineCached.blob);
        set({
          streamMode: 'direct',
          streamUrl: objectUrl,
          isLoading: false,
          duration:
            offlineCached.durationMs > 0
              ? Math.round(offlineCached.durationMs / 1000)
              : get().duration,
        });
      } else {
        // Fallback backend stream resolution only for non-YouTube IDs
        api
          .resolveStream(song.id)
          .then((res) => {
            if (get().currentTrack?.id !== song.id) return;
            set({
              streamMode: res.mode,
              streamUrl: res.mode === 'direct' ? api.streamUrl(song.id) : null,
              duration:
                res.metadata?.durationSeconds && res.metadata.durationSeconds > 0
                  ? res.metadata.durationSeconds
                  : get().duration,
            });
            if (res.mode === 'iframe') {
              iframeLoadHandler?.(song.id);
            }
          })
          .catch(() => {
            if (get().currentTrack?.id !== song.id) return;
            set({ streamMode: 'direct', streamUrl: api.streamUrl(song.id) });
          });
      }
    }

    // Extract dynamic Cover Art Palette for Adaptive mode
    if (artUrl) {
      extractAdaptivePalette(artUrl).then((palette) => {
        if (get().currentTrack?.id === song.id && palette) {
          set({ adaptivePalette: palette });
        }
      });
    }

    // Fetch SponsorBlock skip segments
    api.sponsorblock(song.id).then((segments) => {
      if (get().currentTrack?.id === song.id) {
        set({ sponsorSegments: segments });
      }
    });

    // Fetch synced lyrics & refine mood classification with lyric keywords
    api
      .lyrics({
        track: song.title,
        artist: formatArtists(song.artists),
        duration: song.duration ?? undefined,
        videoId: song.id,
      })
      .then((lyricsRes) => {
        if (get().currentTrack?.id !== song.id) return;
        const refinedMood = classifyTrackMood(song, lyricsRes);
        set({
          lyrics: lyricsRes,
          lyricsLoading: false,
          detectedMood: refinedMood,
        });
      })
      .catch(() => {
        if (get().currentTrack?.id === song.id) {
          set({ lyrics: null, lyricsLoading: false });
        }
      });

    // Prefetch radio / infinite queue if near the end of the queue
    if (nextQueue.length - nextIndex <= 2 && prev.lastRadioFetchedForId !== song.id) {
      set({ lastRadioFetchedForId: song.id });
      api
        .musicFlowNext({
          nowPlayingVideoId: song.id,
          seenSongIds: nextQueue.map((s) => s.id),
          limit: 10,
        })
        .then((flow) => {
          const state = get();
          const existingIds = new Set(state.queue.map((q) => q.id));
          const additions = flow.items
            .map((it) => it.song)
            .filter((s) => !existingIds.has(s.id));
          if (additions.length > 0) {
            set({ queue: [...state.queue, ...additions] });
          }
        })
        .catch(async () => {
          const radio = await api.radio(song.id).catch(() => null);
          if (!radio?.items?.length) return;
          const state = get();
          const existingIds = new Set(state.queue.map((q) => q.id));
          const additions = radio.items.filter((s) => !existingIds.has(s.id));
          if (additions.length > 0) {
            set({ queue: [...state.queue, ...additions] });
          }
        });
    }
  },

  togglePlay: () => {
    const next = !get().isPlaying;
    set({ isPlaying: next, isLoading: false });
    if (next) {
      playbackHandler?.play();
    } else {
      playbackHandler?.pause();
    }
  },
  setPlaying: (playing) => {
    set({ isPlaying: playing });
    if (playing) {
      playbackHandler?.play();
    } else {
      playbackHandler?.pause();
    }
  },

  nextTrack: async (options) => {
    const state = get();
    if (state.queue.length === 0) return;

    const skipped = !options?.auto;
    if (state.currentTrack) {
      void flushTrackStats(state.currentTrack, state.trackListenedMs, state.duration, skipped);
    }

    if (options?.auto && state.repeatMode === 'one' && state.currentTrack) {
      seekHandler?.(0);
      set({ currentTime: 0, isPlaying: true, trackListenedMs: 0 });
      return;
    }

    let nextIdx: number;
    if (state.shuffle && state.queue.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * state.queue.length);
      } while (nextIdx === state.currentIndex);
    } else {
      nextIdx = state.currentIndex + 1;
    }

    if (nextIdx >= state.queue.length) {
      if (state.repeatMode === 'all') {
        nextIdx = 0;
      } else {
        set({ isPlaying: false });
        return;
      }
    }

    await get().playTrack(state.queue[nextIdx], state.queue, nextIdx);
  },

  prevTrack: async () => {
    const state = get();
    if (state.currentTime > 4) {
      seekHandler?.(0);
      set({ currentTime: 0 });
      return;
    }
    if (state.queue.length === 0) return;
    const prevIdx =
      state.currentIndex > 0
        ? state.currentIndex - 1
        : state.repeatMode === 'all'
          ? state.queue.length - 1
          : 0;
    await get().playTrack(state.queue[prevIdx], state.queue, prevIdx);
  },

  seekTo: (timeSec) => {
    const clamped = Math.max(0, Math.min(timeSec, get().duration || timeSec));
    seekHandler?.(clamped);
    set({ currentTime: clamped });
  },

  setTime: (currentTime, deltaMs = 0) =>
    set((s) => ({
      currentTime,
      trackListenedMs: s.trackListenedMs + Math.max(0, deltaMs),
    })),

  setDuration: (duration) => set({ duration }),

  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)), muted: volume === 0 }),
  toggleMute: () => set((s) => ({ muted: !s.muted })),
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  cycleRepeat: () =>
    set((s) => ({
      repeatMode: s.repeatMode === 'off' ? 'all' : s.repeatMode === 'all' ? 'one' : 'off',
    })),

  setRightDrawerTab: (tab) => set({ rightDrawerTab: tab }),
  toggleRightDrawer: (tab) =>
    set((s) => ({
      rightDrawerTab: s.rightDrawerTab === tab ? null : tab,
    })),
  setFullscreen: (open) => set({ isFullscreen: open }),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  addToQueue: (song) =>
    set((s) => {
      if (s.queue.some((q) => q.id === song.id)) return s;
      const nextQueue = [...s.queue, song];
      if (!s.currentTrack) {
        void get().playTrack(song, nextQueue, 0);
        return s;
      }
      return { queue: nextQueue };
    }),

  playNextInQueue: (song) =>
    set((s) => {
      if (!s.currentTrack) {
        void get().playTrack(song, [song], 0);
        return s;
      }
      const filtered = s.queue.filter((q) => q.id !== song.id);
      const currIdx = filtered.findIndex((q) => q.id === s.currentTrack?.id);
      const insertAt = currIdx >= 0 ? currIdx + 1 : 0;
      filtered.splice(insertAt, 0, song);
      return { queue: filtered, currentIndex: Math.max(0, currIdx) };
    }),

  removeFromQueue: (index) =>
    set((s) => {
      if (index < 0 || index >= s.queue.length) return s;
      const next = [...s.queue];
      next.splice(index, 1);
      let nextIndex = s.currentIndex;
      if (index < s.currentIndex) nextIndex -= 1;
      else if (index === s.currentIndex) {
        nextIndex = Math.min(nextIndex, next.length - 1);
      }
      return { queue: next, currentIndex: nextIndex };
    }),

  reorderQueue: (fromIndex, toIndex) =>
    set((s) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= s.queue.length ||
        toIndex >= s.queue.length
      ) {
        return s;
      }
      const next = [...s.queue];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      const currentId = s.currentTrack?.id;
      const newCurrIdx = currentId ? next.findIndex((q) => q.id === currentId) : s.currentIndex;
      return { queue: next, currentIndex: newCurrIdx };
    }),

  setMoodOverride: (mood) => set({ moodOverride: mood }),
  setAnimationIntensity: (intensity) => set({ animationIntensity: intensity }),

  getEffectiveMood: () => {
    const s = get();
    return s.moodOverride ?? s.detectedMood;
  },

  getAccentColor: () => {
    const s = get();
    const mood = s.moodOverride ?? s.detectedMood;
    if (mood === 'adaptive' && s.adaptivePalette) {
      return s.adaptivePalette.accentHex;
    }
    return MOOD_THEMES[mood].accentHex;
  },
}));
