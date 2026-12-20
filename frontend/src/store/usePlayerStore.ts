'use client';

import { create } from 'zustand';
import { api } from '@/lib/api';
import { getCircadianTheme } from '@/lib/circadian';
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
  type InteractionSignalType,
  type LyricsResult,
  type MoodType,
  type SongItem,
  type SponsorBlockSegment,
} from '@/lib/types';
import { DASHBOARD_MOOD_THEMES, useDashboardStore } from './useDashboardStore';
import { useFeedCacheStore } from './useFeedCacheStore';
import { useOfflineStore } from './useOfflineStore';
import { usePersonalVaultStore } from './usePersonalVaultStore';
import { useUiStore } from './useUiStore';

export type RepeatMode = 'off' | 'all' | 'one';
export type RightDrawerTab = 'queue' | 'lyrics' | null;
export type PlaybackRate = 0.75 | 1 | 1.25 | 1.5;
export type SleepTimerPreset = 'off' | '15m' | '30m' | '45m' | '60m' | 'end_of_track';
export type CinemaViewMode = 'song' | 'video';

const REPEAT_MODE_STORAGE_KEY = 'auralis_repeat_mode';
const SPONSORBLOCK_STORAGE_KEY = 'auralis_sponsorblock_enabled';
const SOFT_RAMP_STORAGE_KEY = 'auralis_soft_ramp_v1';
const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const COMPLETION_THRESHOLD_RATIO = 0.80;
const HEARTBEAT_FLUSH_INTERVAL_MS = 25_000;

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

let rateHandler: ((rate: PlaybackRate) => void) | null = null;
export function registerPlaybackRateHandler(handler: ((rate: PlaybackRate) => void) | null): void {
  rateHandler = handler;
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
  playbackRate: PlaybackRate;

  rightDrawerTab: RightDrawerTab;
  isFullscreen: boolean;
  cinemaViewMode: CinemaViewMode;
  sidebarCollapsed: boolean;

  lyrics: LyricsResult | null;
  lyricsLoading: boolean;
  sponsorSegments: SponsorBlockSegment[];
  sponsorBlockEnabled: boolean;
  softVolumeRamp: boolean;
  gestureModeOpen: boolean;

  // A-B Loop markers
  abLoopA: number | null;
  abLoopB: number | null;

  // Sleep Timer
  sleepTimerPreset: SleepTimerPreset;
  sleepTimerEndsAt: number | null;
  sleepTimerRemainingSec: number | null;
  sleepTimerPreFadeVolume: number | null;

  detectedMood: MoodType;
  moodOverride: MoodType | null;
  hasManualMoodOverride: boolean;
  animationIntensity: AnimationIntensity;
  adaptivePalette: AdaptivePalette | null;

  // Internal play tracking for stats & recommendation signals
  trackListenedMs: number;
  unflushedMs: number;
  hasCompletedCurrentPlay: boolean;
  lastRadioFetchedForId: string | null;

  // Actions
  hydratePreferences: () => void;
  playTrack: (song: SongItem, queueList?: SongItem[], index?: number, initialTimeSec?: number) => Promise<void>;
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
  cycleRepeatMode: () => void;
  setPlaybackRate: (rate: PlaybackRate) => void;
  setRightDrawerTab: (tab: RightDrawerTab) => void;
  toggleRightDrawer: (tab: Exclude<RightDrawerTab, null>) => void;
  setFullscreen: (open: boolean) => void;
  setCinemaViewMode: (mode: CinemaViewMode) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setSponsorBlockEnabled: (enabled: boolean) => void;
  setSoftVolumeRamp: (enabled: boolean) => void;
  setGestureModeOpen: (open: boolean) => void;

  toggleAbLoop: () => void;
  clearAbLoop: () => void;

  setSleepTimer: (preset: SleepTimerPreset) => void;
  tickSleepTimer: () => void;

  addToQueue: (song: SongItem) => void;
  playNext: (song: SongItem) => void;
  playNextInQueue: (song: SongItem) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  startSongRadio: (song: SongItem) => Promise<void>;
  flushCurrentStatsSnapshot: (opts?: { skipped?: boolean; completed?: boolean }) => Promise<void>;

  setMoodOverride: (mood: MoodType | null) => void;
  setAnimationIntensity: (intensity: AnimationIntensity) => void;
  getEffectiveMood: () => MoodType;
  getAccentColor: () => string;
}

function dispatchSignal(type: InteractionSignalType, song: SongItem): void {
  const artist = formatArtists(song.artists);
  useFeedCacheStore.getState().recordLocalSignal({
    type,
    songId: song.id,
    title: song.title,
    artist,
    timestampMs: Date.now(),
  });
  void api
    .recordRecommendationSignal({
      type,
      songId: song.id,
      title: song.title,
      artist,
    })
    .catch(() => {});
}

async function postPlayStats(params: {
  song: SongItem | null;
  listenedMs: number;
  durationSec: number;
  completed?: boolean;
  skipped: boolean;
}): Promise<void> {
  const { song, listenedMs, durationSec, completed, skipped } = params;
  if (!song || (listenedMs <= 1000 && !completed)) return;

  const effectiveDur = durationSec > 0 ? durationSec : (song.duration ?? 0);
  const resolvedCompleted =
    Boolean(completed) ||
    (effectiveDur > 0 ? listenedMs / (effectiveDur * 1000) >= COMPLETION_THRESHOLD_RATIO : false);

  useFeedCacheStore.getState().recordLocalPlay({
    song,
    listenedMs,
    completed: resolvedCompleted,
    skipped: !resolvedCompleted && skipped,
  });
  useFeedCacheStore.getState().invalidateStatsCache();

  if (resolvedCompleted) {
    dispatchSignal('full_play', song);
  } else if (skipped && listenedMs < 30_000) {
    dispatchSignal('early_skip', song);
  }

  const token = await getAccessToken();
  if (!token) return;
  try {
    await api.recordPlay({
      songId: song.id,
      title: song.title,
      artist: formatArtists(song.artists),
      artworkUrl: song.thumbnail || null,
      durationSec: effectiveDur > 0 ? effectiveDur : undefined,
      listenedMs,
      completed: resolvedCompleted,
      skipped: !resolvedCompleted && skipped,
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
  playbackRate: 1,

  rightDrawerTab: 'lyrics',
  isFullscreen: false,
  cinemaViewMode: 'song',
  sidebarCollapsed: false,

  lyrics: null,
  lyricsLoading: false,
  sponsorSegments: [],
  sponsorBlockEnabled: true,
  softVolumeRamp: true,
  gestureModeOpen: false,

  abLoopA: null,
  abLoopB: null,

  sleepTimerPreset: 'off',
  sleepTimerEndsAt: null,
  sleepTimerRemainingSec: null,
  sleepTimerPreFadeVolume: null,

  detectedMood: 'adaptive',
  moodOverride: null,
  hasManualMoodOverride: false,
  animationIntensity: 'full',
  adaptivePalette: null,

  trackListenedMs: 0,
  unflushedMs: 0,
  hasCompletedCurrentPlay: false,
  lastRadioFetchedForId: null,

  hydratePreferences: () => {
    if (typeof window === 'undefined') return;
    const savedRepeat = window.localStorage.getItem(REPEAT_MODE_STORAGE_KEY);
    const savedSb = window.localStorage.getItem(SPONSORBLOCK_STORAGE_KEY);
    const savedRamp = window.localStorage.getItem(SOFT_RAMP_STORAGE_KEY);
    set({
      ...(savedRepeat === 'off' || savedRepeat === 'all' || savedRepeat === 'one'
        ? { repeatMode: savedRepeat }
        : {}),
      ...(savedSb === 'false' ? { sponsorBlockEnabled: false } : {}),
      ...(savedRamp === 'false' ? { softVolumeRamp: false } : {}),
    });
  },

  flushCurrentStatsSnapshot: async (opts) => {
    const s = get();
    if (!s.currentTrack) return;
    const msToSend = s.unflushedMs;
    const shouldComplete = Boolean(opts?.completed && !s.hasCompletedCurrentPlay);
    if (msToSend <= 1000 && !shouldComplete) return;

    set({
      unflushedMs: 0,
      hasCompletedCurrentPlay: s.hasCompletedCurrentPlay || shouldComplete,
    });

    await postPlayStats({
      song: s.currentTrack,
      listenedMs: msToSend,
      durationSec: s.duration,
      completed: shouldComplete,
      skipped: Boolean(opts?.skipped),
    });
  },

  playTrack: async (song, queueList, index, initialTimeSec) => {
    const prev = get();
    if (prev.currentTrack) {
      if (prev.currentTrack.id === song.id && prev.trackListenedMs > 10_000) {
        dispatchSignal('repeat_listen', song);
      }
      if (prev.currentTrack.id !== song.id) {
        void postPlayStats({
          song: prev.currentTrack,
          listenedMs: prev.unflushedMs,
          durationSec: prev.duration,
          completed: prev.hasCompletedCurrentPlay,
          skipped: !prev.hasCompletedCurrentPlay,
        });
      }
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
    const immediateIframe = !hasOffline && hasValidYtId;

    set({
      queue: nextQueue,
      currentIndex: nextIndex,
      currentTrack: song,
      streamMode: immediateIframe ? 'iframe' : get().streamMode,
      streamUrl: immediateIframe ? null : get().streamUrl,
      isLoading: true,
      isPlaying: true,
      currentTime: initialTimeSec && initialTimeSec > 0 ? initialTimeSec : 0,
      duration: song.duration && song.duration > 0 ? song.duration : 0,
      trackListenedMs: 0,
      unflushedMs: 0,
      hasCompletedCurrentPlay: false,
      abLoopA: null,
      abLoopB: null,
      lyrics: null,
      lyricsLoading: true,
      sponsorSegments: [],
      detectedMood: initialMood,
    });

    if (immediateIframe) {
      iframeLoadHandler?.(song.id);
      if (initialTimeSec && initialTimeSec > 0) {
        window.setTimeout(() => seekHandler?.(initialTimeSec), 400);
      }
    } else {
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

    if (artUrl) {
      extractAdaptivePalette(artUrl).then((palette) => {
        if (get().currentTrack?.id === song.id && palette) {
          set({ adaptivePalette: palette });
        }
      });
    }

    if (get().sponsorBlockEnabled) {
      api.sponsorblock(song.id).then((segments) => {
        if (get().currentTrack?.id === song.id) {
          set({ sponsorSegments: segments });
        }
      });
    }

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
        .recommendationsRadio(song.id, {
          title: song.title,
          artist: formatArtists(song.artists),
          limit: 12,
        })
        .then((radioRes) => {
          const state = get();
          const vault = usePersonalVaultStore.getState();
          const existingIds = new Set(state.queue.map((q) => q.id));
          const additions = vault
            .filterSongs(radioRes.items)
            .filter((s) => !existingIds.has(s.id));
          if (additions.length > 0) {
            set({ queue: [...state.queue, ...additions] });
          }
        })
        .catch(() => {
          api
            .musicFlowNext({
              nowPlayingVideoId: song.id,
              seenSongIds: nextQueue.map((s) => s.id),
              limit: 10,
            })
            .then((flow) => {
              const state = get();
              const vault = usePersonalVaultStore.getState();
              const existingIds = new Set(state.queue.map((q) => q.id));
              const additions = vault
                .filterSongs(flow.items.map((it) => it.song))
                .filter((s) => !existingIds.has(s.id));
              if (additions.length > 0) {
                set({ queue: [...state.queue, ...additions] });
              }
            })
            .catch(() => {});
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
      void get().flushCurrentStatsSnapshot({ skipped: false });
    }
  },

  setPlaying: (playing) => {
    set({ isPlaying: playing });
    if (playing) {
      playbackHandler?.play();
    } else {
      playbackHandler?.pause();
      void get().flushCurrentStatsSnapshot({ skipped: false });
    }
  },

  nextTrack: async (options) => {
    const state = get();
    if (state.queue.length === 0 && !state.currentTrack) return;

    // Sleep timer "End of Current Track" check
    if (options?.auto && state.sleepTimerPreset === 'end_of_track') {
      const restoreVol = state.sleepTimerPreFadeVolume ?? state.volume;
      set({
        isPlaying: false,
        sleepTimerPreset: 'off',
        sleepTimerEndsAt: null,
        sleepTimerRemainingSec: null,
        sleepTimerPreFadeVolume: null,
        volume: restoreVol,
      });
      playbackHandler?.pause();
      useUiStore.getState().showToast('Sleep timer finished — paused after track');
      if (state.currentTrack) {
        void postPlayStats({
          song: state.currentTrack,
          listenedMs: state.unflushedMs,
          durationSec: state.duration,
          completed: true,
          skipped: false,
        });
      }
      return;
    }

    const skipped = !options?.auto;

    if (options?.auto && state.repeatMode === 'one' && state.currentTrack) {
      await postPlayStats({
        song: state.currentTrack,
        listenedMs: state.unflushedMs,
        durationSec: state.duration,
        completed: true,
        skipped: false,
      });
      dispatchSignal('repeat_listen', state.currentTrack);
      seekHandler?.(0);
      playbackHandler?.play();
      set({
        currentTime: 0,
        isPlaying: true,
        isLoading: false,
        trackListenedMs: 0,
        unflushedMs: 0,
        hasCompletedCurrentPlay: false,
      });
      return;
    }

    if (state.currentTrack) {
      void postPlayStats({
        song: state.currentTrack,
        listenedMs: state.unflushedMs,
        durationSec: state.duration,
        completed: state.hasCompletedCurrentPlay || Boolean(options?.auto),
        skipped: skipped && !state.hasCompletedCurrentPlay,
      });
      set({ unflushedMs: 0 });
    }

    const vault = usePersonalVaultStore.getState();
    let nextIdx: number;
    if (state.shuffle && state.queue.length > 1) {
      const eligibleIndices: number[] = [];
      for (let i = 0; i < state.queue.length; i += 1) {
        if (i !== state.currentIndex && !vault.isSongSnoozed(state.queue[i])) {
          eligibleIndices.push(i);
        }
      }
      if (eligibleIndices.length > 0) {
        nextIdx = eligibleIndices[Math.floor(Math.random() * eligibleIndices.length)];
      } else {
        do {
          nextIdx = Math.floor(Math.random() * state.queue.length);
        } while (nextIdx === state.currentIndex);
      }
    } else {
      nextIdx = state.currentIndex + 1;
      while (nextIdx < state.queue.length && vault.isSongSnoozed(state.queue[nextIdx])) {
        nextIdx += 1;
      }
    }

    if (nextIdx >= state.queue.length) {
      if (state.repeatMode === 'all' && state.queue.length > 0) {
        const firstAllowed = state.queue.findIndex((s) => !vault.isSongSnoozed(s));
        nextIdx = firstAllowed >= 0 ? firstAllowed : 0;
      } else if (state.currentTrack) {
        try {
          set({ isLoading: true });
          const seed = state.currentTrack;
          const radio = await api
            .recommendationsRadio(seed.id, {
              title: seed.title,
              artist: formatArtists(seed.artists),
              limit: 12,
            })
            .catch(() => null);
          const existingIds = new Set(get().queue.map((q) => q.id));
          const additions = vault
            .filterSongs(radio?.items ?? [])
            .filter((s) => !existingIds.has(s.id));
          if (additions.length > 0) {
            const updatedQueue = [...get().queue, ...additions];
            await get().playTrack(updatedQueue[state.queue.length], updatedQueue, state.queue.length);
            return;
          }
        } catch {
          // Fall through cleanly
        }
        set({ isPlaying: false, isLoading: false });
        return;
      } else {
        set({ isPlaying: false, isLoading: false });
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

  setTime: (currentTime, deltaMs = 0) => {
    const safeDelta = Math.max(0, deltaMs);
    const prev = get();
    const nextTotal = prev.trackListenedMs + safeDelta;
    const nextUnflushed = prev.unflushedMs + safeDelta;

    set({
      currentTime,
      trackListenedMs: nextTotal,
      unflushedMs: nextUnflushed,
    });

    const song = prev.currentTrack;
    if (!song || !prev.isPlaying) return;

    const effDurationSec = prev.duration > 0 ? prev.duration : (song.duration ?? 0);
    const crossedFullThreshold =
      !prev.hasCompletedCurrentPlay &&
      effDurationSec > 0 &&
      nextTotal >= effDurationSec * 1000 * COMPLETION_THRESHOLD_RATIO;

    if (crossedFullThreshold) {
      set({ unflushedMs: 0, hasCompletedCurrentPlay: true });
      void postPlayStats({
        song,
        listenedMs: nextUnflushed,
        durationSec: effDurationSec,
        completed: true,
        skipped: false,
      });
    } else if (nextUnflushed >= HEARTBEAT_FLUSH_INTERVAL_MS) {
      set({ unflushedMs: 0 });
      void postPlayStats({
        song,
        listenedMs: nextUnflushed,
        durationSec: effDurationSec,
        completed: false,
        skipped: false,
      });
    }
  },

  setDuration: (duration) => set({ duration }),

  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)), muted: volume === 0 }),
  toggleMute: () => set((s) => ({ muted: !s.muted })),
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),

  cycleRepeatMode: () => {
    set((s) => {
      const next: RepeatMode =
        s.repeatMode === 'off' ? 'all' : s.repeatMode === 'all' ? 'one' : 'off';
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(REPEAT_MODE_STORAGE_KEY, next);
      }
      return { repeatMode: next };
    });
  },
  cycleRepeat: () => get().cycleRepeatMode(),

  setPlaybackRate: (playbackRate) => {
    set({ playbackRate });
    rateHandler?.(playbackRate);
  },

  setRightDrawerTab: (tab) => set({ rightDrawerTab: tab }),
  toggleRightDrawer: (tab) =>
    set((s) => ({
      rightDrawerTab: s.rightDrawerTab === tab ? null : tab,
    })),
  setFullscreen: (open) => set({ isFullscreen: open }),
  setCinemaViewMode: (cinemaViewMode) => set({ cinemaViewMode }),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  setSponsorBlockEnabled: (enabled) => {
    set({ sponsorBlockEnabled: enabled, ...(!enabled ? { sponsorSegments: [] } : {}) });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SPONSORBLOCK_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  },

  setSoftVolumeRamp: (enabled) => {
    set({ softVolumeRamp: enabled });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SOFT_RAMP_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  },

  setGestureModeOpen: (gestureModeOpen) => set({ gestureModeOpen }),

  toggleAbLoop: () => {
    const s = get();
    if (!s.currentTrack) return;
    if (s.abLoopA === null) {
      set({ abLoopA: s.currentTime, abLoopB: null });
      useUiStore.getState().showToast('Loop point A set');
      return;
    }
    if (s.abLoopB === null) {
      const a = s.abLoopA;
      const b = s.currentTime;
      if (Math.abs(b - a) < 0.5) {
        useUiStore.getState().showToast('Wait at least 0.5s before setting Point B', 'error');
        return;
      }
      const start = Math.min(a, b);
      const end = Math.max(a, b);
      set({ abLoopA: start, abLoopB: end });
      seekHandler?.(start);
      set({ currentTime: start });
      useUiStore.getState().showToast('A–B Loop active', 'success');
      return;
    }
    set({ abLoopA: null, abLoopB: null });
    useUiStore.getState().showToast('A–B Loop cleared');
  },

  clearAbLoop: () => set({ abLoopA: null, abLoopB: null }),

  setSleepTimer: (preset) => {
    if (preset === 'off') {
      const restore = get().sleepTimerPreFadeVolume;
      set((s) => ({
        sleepTimerPreset: 'off',
        sleepTimerEndsAt: null,
        sleepTimerRemainingSec: null,
        sleepTimerPreFadeVolume: null,
        ...(restore !== null ? { volume: restore } : { volume: s.volume }),
      }));
      useUiStore.getState().showToast('Sleep timer turned off');
      return;
    }

    if (preset === 'end_of_track') {
      set({
        sleepTimerPreset: 'end_of_track',
        sleepTimerEndsAt: null,
        sleepTimerRemainingSec: null,
        sleepTimerPreFadeVolume: null,
      });
      useUiStore.getState().showToast('Sleep timer: Pauses after current track', 'success');
      return;
    }

    const minutes =
      preset === '15m' ? 15 : preset === '30m' ? 30 : preset === '45m' ? 45 : 60;
    const endsAt = Date.now() + minutes * 60_000;
    set({
      sleepTimerPreset: preset,
      sleepTimerEndsAt: endsAt,
      sleepTimerRemainingSec: minutes * 60,
      sleepTimerPreFadeVolume: null,
    });
    useUiStore.getState().showToast(`Sleep timer set for ${minutes}m`, 'success');
  },

  tickSleepTimer: () => {
    const s = get();
    if (s.sleepTimerPreset === 'off') return;

    // Fade volume gently during final 15s of End-of-Track mode
    if (s.sleepTimerPreset === 'end_of_track') {
      if (s.isPlaying && s.duration > 16) {
        const remTrack = Math.max(0, s.duration - s.currentTime);
        if (remTrack <= 15 && remTrack > 0) {
          const baseVol = s.sleepTimerPreFadeVolume ?? (s.volume > 0 ? s.volume : 0.85);
          if (s.sleepTimerPreFadeVolume === null) {
            set({ sleepTimerPreFadeVolume: baseVol });
          }
          set({ volume: Math.max(0.02, baseVol * (remTrack / 15)) });
        }
      }
      return;
    }

    if (!s.sleepTimerEndsAt) return;
    const remainingSec = Math.max(0, Math.ceil((s.sleepTimerEndsAt - Date.now()) / 1000));
    set({ sleepTimerRemainingSec: remainingSec });

    if (remainingSec <= 15 && remainingSec > 0) {
      const baseVol = s.sleepTimerPreFadeVolume ?? (s.volume > 0 ? s.volume : 0.85);
      if (s.sleepTimerPreFadeVolume === null) {
        set({ sleepTimerPreFadeVolume: baseVol });
      }
      set({ volume: Math.max(0.01, baseVol * (remainingSec / 15)) });
    } else if (remainingSec <= 0) {
      const restoreVol = s.sleepTimerPreFadeVolume ?? s.volume;
      playbackHandler?.pause();
      set({
        isPlaying: false,
        sleepTimerPreset: 'off',
        sleepTimerEndsAt: null,
        sleepTimerRemainingSec: null,
        sleepTimerPreFadeVolume: null,
        volume: restoreVol,
      });
      void s.flushCurrentStatsSnapshot({ skipped: false });
      useUiStore.getState().showToast('Sleep timer complete — playback paused');
    }
  },

  addToQueue: (song) => {
    const s = get();
    if (!s.currentTrack) {
      useUiStore.getState().showToast('Added to queue', 'success');
      dispatchSignal('add_to_queue', song);
      void get().playTrack(song, [song], 0);
      return;
    }
    set({ queue: [...s.queue, song] });
    useUiStore.getState().showToast('Added to queue', 'success');
    dispatchSignal('add_to_queue', song);
  },

  playNext: (song) => {
    const s = get();
    if (!s.currentTrack) {
      useUiStore.getState().showToast('Playing next', 'success');
      dispatchSignal('add_to_queue', song);
      void get().playTrack(song, [song], 0);
      return;
    }
    const nextQueue = [...s.queue];
    const currIdx = nextQueue.findIndex((q, idx) => idx === s.currentIndex && q.id === s.currentTrack?.id);
    const activeIdx = currIdx >= 0 ? currIdx : Math.max(0, s.currentIndex);
    if (nextQueue[activeIdx + 1]?.id !== song.id) {
      nextQueue.splice(activeIdx + 1, 0, song);
    }
    set({ queue: nextQueue, currentIndex: activeIdx });
    useUiStore.getState().showToast('Playing next', 'success');
    dispatchSignal('add_to_queue', song);
  },
  playNextInQueue: (song) => get().playNext(song),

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

  clearQueue: () => {
    const s = get();
    if (s.currentTrack) {
      set({ queue: [s.currentTrack], currentIndex: 0 });
    } else {
      set({ queue: [], currentIndex: -1 });
    }
    useUiStore.getState().showToast('Queue cleared');
  },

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

  startSongRadio: async (song) => {
    useUiStore.getState().showToast(`Starting ${song.title} Radio...`);
    try {
      const radio = await api
        .recommendationsRadio(song.id, {
          title: song.title,
          artist: formatArtists(song.artists),
          limit: 20,
        })
        .catch(() => api.radio(song.id));

      const radioItems = usePersonalVaultStore
        .getState()
        .filterSongs(radio.items ?? [])
        .filter((item) => item.id !== song.id);
      const curr = get().currentTrack;
      if (curr && curr.id === song.id) {
        const prefix = get().queue.slice(0, Math.max(0, get().currentIndex) + 1);
        set({
          queue: prefix.length > 0 ? [...prefix, ...radioItems] : [song, ...radioItems],
          lastRadioFetchedForId: song.id,
        });
      } else {
        const newQueue = [song, ...radioItems];
        set({ lastRadioFetchedForId: song.id });
        await get().playTrack(song, newQueue, 0);
      }
      useUiStore.getState().showToast('Started Song Radio', 'success');
    } catch {
      useUiStore.getState().showToast('Could not load radio tracks right now', 'error');
    }
  },

  setMoodOverride: (mood) => set({ moodOverride: mood, hasManualMoodOverride: true }),
  setAnimationIntensity: (intensity) => set({ animationIntensity: intensity }),

  getEffectiveMood: () => {
    const s = get();
    return s.moodOverride ?? s.detectedMood;
  },

  getAccentColor: () => {
    const s = get();
    const dashState = useDashboardStore.getState();
    if (dashState.moodTheme !== 'adaptive') {
      return DASHBOARD_MOOD_THEMES[dashState.moodTheme].accentHex;
    }
    const manualMood = s.moodOverride ?? (s.hasManualMoodOverride ? 'adaptive' : null);
    if (manualMood) {
      if (manualMood === 'adaptive' && s.adaptivePalette) {
        return s.adaptivePalette.accentHex;
      }
      return MOOD_THEMES[manualMood].accentHex;
    }
    const circadian =
      dashState.circadianMoodEnabled && !dashState.manualThemeTouched
        ? getCircadianTheme()
        : null;
    if (!s.currentTrack && circadian && circadian.period !== 'daylight') {
      return circadian.accentHex;
    }
    const mood = s.detectedMood;
    if (mood === 'adaptive' && s.adaptivePalette) {
      return s.adaptivePalette.accentHex;
    }
    if (mood === 'adaptive' && circadian && circadian.period !== 'daylight') {
      return circadian.accentHex;
    }
    return MOOD_THEMES[mood].accentHex;
  },
}));
