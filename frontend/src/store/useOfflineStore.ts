'use client';

import { create } from 'zustand';
import { api } from '@/lib/api';
import {
  clearAllOfflineTracks,
  deleteOfflineTrack,
  getAllOfflineTracks,
  saveOfflineTrack,
  type OfflineTrackRecord,
} from '@/lib/offlineStorage';
import { formatArtists, type SongItem } from '@/lib/types';

interface OfflineState {
  tracks: OfflineTrackRecord[];
  downloadedIds: Set<string>;
  downloadingIds: Set<string>;
  totalBytes: number;
  initialized: boolean;

  refreshOffline: () => Promise<void>;
  downloadSong: (song: SongItem) => Promise<boolean>;
  removeSong: (videoId: string) => Promise<void>;
  clearCache: () => Promise<void>;
}

export const useOfflineStore = create<OfflineState>((set, get) => ({
  tracks: [],
  downloadedIds: new Set<string>(),
  downloadingIds: new Set<string>(),
  totalBytes: 0,
  initialized: false,

  refreshOffline: async () => {
    const rows = await getAllOfflineTracks();
    const totalBytes = rows.reduce((sum, r) => sum + (r.blob?.size ?? 0), 0);
    set({
      tracks: rows,
      downloadedIds: new Set(rows.map((r) => r.videoId)),
      totalBytes,
      initialized: true,
    });
  },

  downloadSong: async (song) => {
    const { downloadedIds, downloadingIds } = get();
    if (downloadedIds.has(song.id) || downloadingIds.has(song.id)) {
      return downloadedIds.has(song.id);
    }

    const nextDownloading = new Set(downloadingIds);
    nextDownloading.add(song.id);
    set({ downloadingIds: nextDownloading });

    try {
      let res = await fetch(api.downloadUrl(song.id));
      if (!res.ok) {
        res = await fetch(api.streamUrl(song.id));
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const blob = await res.blob();
      if (blob.size === 0) {
        throw new Error('Empty audio stream');
      }

      const mimeType = res.headers.get('content-type') || blob.type || 'audio/mp4';
      await saveOfflineTrack({
        videoId: song.id,
        blob,
        mimeType,
        title: song.title,
        artist: formatArtists(song.artists),
        thumbnail: song.thumbnail ?? '',
        durationMs: song.duration && song.duration > 0 ? song.duration * 1000 : 0,
        downloadedAt: Date.now(),
      });

      await get().refreshOffline();
      return true;
    } catch {
      return false;
    } finally {
      set((state) => {
        const updated = new Set(state.downloadingIds);
        updated.delete(song.id);
        return { downloadingIds: updated };
      });
    }
  },

  removeSong: async (videoId) => {
    await deleteOfflineTrack(videoId);
    await get().refreshOffline();
  },

  clearCache: async () => {
    await clearAllOfflineTracks();
    set({
      tracks: [],
      downloadedIds: new Set<string>(),
      totalBytes: 0,
    });
  },
}));
