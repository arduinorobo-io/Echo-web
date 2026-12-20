'use client';

import { create } from 'zustand';
import { playFocusChime } from '@/lib/ambientEngine';
import { api } from '@/lib/api';
import type { SongItem } from '@/lib/types';
import { usePlayerStore } from './usePlayerStore';
import { useUiStore } from './useUiStore';

export type PomodoroPresetId = '25_5' | '50_10' | 'custom';
export type PomodoroPhase = 'focus' | 'break';

interface PomodoroState {
  preset: PomodoroPresetId;
  focusMinutes: number;
  breakMinutes: number;
  phase: PomodoroPhase;
  running: boolean;
  remainingSec: number;
  pauseMusicOnBreak: boolean;
  pausedByBreak: boolean;
  completedSessions: number;

  setPreset: (preset: PomodoroPresetId) => void;
  setCustomMinutes: (focusM: number, breakM: number) => void;
  togglePauseMusicOnBreak: () => void;
  startFocus: () => Promise<void>;
  toggleRunning: () => void;
  resetTimer: () => void;
  tick: () => void;
}

async function ensureFocusPlayback(): Promise<void> {
  const player = usePlayerStore.getState();
  if (player.currentTrack) {
    if (!player.isPlaying) {
      player.togglePlay();
    }
    return;
  }

  try {
    const res = await api.search('Deep focus lofi ambient instrumental study beats', 'SONG');
    const songs = res.items.filter((i): i is SongItem => i.type === 'song').slice(0, 15);
    if (songs.length > 0) {
      await player.playTrack(songs[0], songs, 0);
    }
  } catch {
    // ignore if offline
  }
}

export const usePomodoroStore = create<PomodoroState>((set, get) => ({
  preset: '25_5',
  focusMinutes: 25,
  breakMinutes: 5,
  phase: 'focus',
  running: false,
  remainingSec: 25 * 60,
  pauseMusicOnBreak: true,
  pausedByBreak: false,
  completedSessions: 0,

  setPreset: (preset) => {
    if (preset === '25_5') {
      set({
        preset,
        focusMinutes: 25,
        breakMinutes: 5,
        phase: 'focus',
        running: false,
        remainingSec: 25 * 60,
      });
    } else if (preset === '50_10') {
      set({
        preset,
        focusMinutes: 50,
        breakMinutes: 10,
        phase: 'focus',
        running: false,
        remainingSec: 50 * 60,
      });
    } else {
      set({ preset: 'custom' });
    }
  },

  setCustomMinutes: (focusM, breakM) => {
    const safeFocus = Math.max(1, Math.min(180, Math.round(focusM) || 25));
    const safeBreak = Math.max(1, Math.min(60, Math.round(breakM) || 5));
    set({
      preset: 'custom',
      focusMinutes: safeFocus,
      breakMinutes: safeBreak,
      phase: 'focus',
      running: false,
      remainingSec: safeFocus * 60,
    });
  },

  togglePauseMusicOnBreak: () =>
    set((s) => ({ pauseMusicOnBreak: !s.pauseMusicOnBreak })),

  startFocus: async () => {
    const st = get();
    set({
      phase: 'focus',
      running: true,
      remainingSec: st.remainingSec > 0 ? st.remainingSec : st.focusMinutes * 60,
    });
    await ensureFocusPlayback();
  },

  toggleRunning: () => {
    const st = get();
    if (!st.running && st.phase === 'focus') {
      void st.startFocus();
      return;
    }
    set({ running: !st.running });
  },

  resetTimer: () => {
    const st = get();
    set({
      phase: 'focus',
      running: false,
      remainingSec: st.focusMinutes * 60,
      pausedByBreak: false,
    });
  },

  tick: () => {
    const st = get();
    if (!st.running) return;
    if (st.remainingSec > 1) {
      set({ remainingSec: st.remainingSec - 1 });
      return;
    }

    // Phase completed -> chime + swap focus <-> break
    playFocusChime();
    const player = usePlayerStore.getState();

    if (st.phase === 'focus') {
      const shouldPause = st.pauseMusicOnBreak && player.isPlaying;
      if (shouldPause) {
        player.togglePlay();
      }
      set({
        phase: 'break',
        remainingSec: st.breakMinutes * 60,
        completedSessions: st.completedSessions + 1,
        pausedByBreak: shouldPause,
      });
      useUiStore
        .getState()
        .showToast(`Focus sprint complete! Enjoy your ${st.breakMinutes}m break.`, 'success');
    } else {
      if (st.pausedByBreak && !player.isPlaying && player.currentTrack) {
        player.togglePlay();
      } else if (!player.currentTrack) {
        void ensureFocusPlayback();
      }
      set({
        phase: 'focus',
        remainingSec: st.focusMinutes * 60,
        pausedByBreak: false,
      });
      useUiStore.getState().showToast('Break over — Focus session started!');
    }
  },
}));
