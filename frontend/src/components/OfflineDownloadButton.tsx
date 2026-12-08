'use client';

import { CheckCircle2, Download, Loader2 } from 'lucide-react';
import type { SongItem } from '@/lib/types';
import { useOfflineStore } from '@/store/useOfflineStore';

interface OfflineDownloadButtonProps {
  song: SongItem;
  size?: number;
  className?: string;
}

export function OfflineDownloadButton({
  song,
  size = 15,
  className = '',
}: OfflineDownloadButtonProps) {
  const downloadedIds = useOfflineStore((s) => s.downloadedIds);
  const downloadingIds = useOfflineStore((s) => s.downloadingIds);
  const downloadSong = useOfflineStore((s) => s.downloadSong);
  const removeSong = useOfflineStore((s) => s.removeSong);

  const isDownloaded = downloadedIds.has(song.id);
  const isDownloading = downloadingIds.has(song.id);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDownloading) return;
    if (isDownloaded) {
      void removeSong(song.id);
    } else {
      void downloadSong(song);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isDownloading}
      title={
        isDownloading
          ? 'Downloading for offline playback...'
          : isDownloaded
            ? 'Saved offline (click to remove)'
            : 'Save for offline playback'
      }
      className={`inline-flex items-center justify-center rounded-full p-1.5 transition hover:bg-white/10 ${className}`}
    >
      {isDownloading ? (
        <Loader2 size={size} className="animate-spin text-white/75" />
      ) : isDownloaded ? (
        <CheckCircle2 size={size} className="text-emerald-400" />
      ) : (
        <Download size={size} className="text-white/55 hover:text-white" />
      )}
    </button>
  );
}
