'use client';

import { create } from 'zustand';
import type { SongItem } from '@/lib/types';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'default' | 'success' | 'error';
}

interface UiState {
  toasts: ToastItem[];
  playlistPickerSong: SongItem | null;
  songNoteTarget: SongItem | null;

  showToast: (message: string, tone?: 'default' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
  openPlaylistPicker: (song: SongItem) => void;
  closePlaylistPicker: () => void;
  openSongNoteModal: (song: SongItem) => void;
  closeSongNoteModal: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  toasts: [],
  playlistPickerSong: null,
  songNoteTarget: null,

  showToast: (message, tone = 'default') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({
      toasts: [...s.toasts.slice(-3), { id, message, tone }],
    }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((s) => ({
          toasts: s.toasts.filter((t) => t.id !== id),
        }));
      }, 2600);
    }
  },

  dismissToast: (id) =>
    set((s) => ({
      toasts: s.toasts.filter((t) => t.id !== id),
    })),

  openPlaylistPicker: (song) => set({ playlistPickerSong: song }),
  closePlaylistPicker: () => set({ playlistPickerSong: null }),
  openSongNoteModal: (song) => set({ songNoteTarget: song }),
  closeSongNoteModal: () => set({ songNoteTarget: null }),
}));
