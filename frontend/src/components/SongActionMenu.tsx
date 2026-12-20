'use client';

import {
  Clock as VaultSnoozeIcon,
  StickyNote as VaultNoteIcon,
  UserX as VaultArtistSnoozeIcon,
} from 'lucide-react';
import { usePersonalVaultStore } from '@/store/usePersonalVaultStore';

import {
  CheckCircle2,
  Download,
  Heart,
  ListEnd,
  ListPlus,
  ListStart,
  Loader2,
  MoreVertical,
  Radio,
  Share2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatArtists, upgradeThumbnail, type SongItem } from '@/lib/types';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useOfflineStore } from '@/store/useOfflineStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';

interface SongActionMenuProps {
  track: SongItem;
  size?: number;
  className?: string;
  alwaysVisible?: boolean;
}

export function SongActionMenu({
  track,
  size = 16,
  className = '',
  alwaysVisible = true,
}: SongActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const playNext = usePlayerStore((s) => s.playNext);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const startSongRadio = usePlayerStore((s) => s.startSongRadio);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const downloadedIds = useOfflineStore((s) => s.downloadedIds);
  const downloadingIds = useOfflineStore((s) => s.downloadingIds);
  const downloadSong = useOfflineStore((s) => s.downloadSong);
  const removeSong = useOfflineStore((s) => s.removeSong);

  const openPlaylistPicker = useUiStore((s) => s.openPlaylistPicker);
  const showToast = useUiStore((s) => s.showToast);

  const isLiked = likedIds.has(track.id);
  const isDownloaded = downloadedIds.has(track.id);
  const isDownloading = downloadingIds.has(track.id);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScroll = () => setOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const handleOpen = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (open) {
      setOpen(false);
      return;
    }

    const mobile = typeof window !== 'undefined' && window.innerWidth < 768;
    setIsMobile(mobile);

    if (!mobile && triggerRef.current && typeof window !== 'undefined') {
      const rect = triggerRef.current.getBoundingClientRect();
      const menuWidth = 228;
      const menuHeight = 310;
      const left = Math.max(
        12,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12),
      );
      const fitsBelow = rect.bottom + menuHeight + 12 <= window.innerHeight;
      const top = fitsBelow
        ? rect.bottom + 6
        : Math.max(12, rect.top - menuHeight - 6);
      setCoords({ top, left });
    }

    setOpen(true);
  };

  const runAction = (fn: () => unknown) => {
    setOpen(false);
    void fn();
  };

  const handleShare = async () => {
    setOpen(false);
    const artist = formatArtists(track.artists);
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/search?q=${encodeURIComponent(`${track.title} ${artist}`.trim())}`
        : `https://music.youtube.com/watch?v=${encodeURIComponent(track.id)}`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: track.title,
          text: `${track.title} — ${artist}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy if cancelled or unsupported
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Link copied to clipboard', 'success');
        return;
      } catch {
        // Ignore
      }
    }
    showToast('Share link ready', 'default');
  };

  const menuActions = (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => runAction(() => playNext(track))}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
      >
        <ListStart size={15} className="shrink-0 text-white/65" />
        <span>Play Next</span>
      </button>

      <button
        type="button"
        onClick={() => runAction(() => addToQueue(track))}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
      >
        <ListEnd size={15} className="shrink-0 text-white/65" />
        <span>Add to Queue</span>
      </button>

      <button
        type="button"
        onClick={() => runAction(() => toggleLike(track))}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
      >
        <Heart
          size={15}
          className="shrink-0"
          style={isLiked ? { color: accentColor, fill: accentColor } : { color: 'rgba(255,255,255,0.65)' }}
        />
        <span>{isLiked ? 'Remove from Liked' : 'Like Song'}</span>
      </button>

      <button
        type="button"
        onClick={() => runAction(() => openPlaylistPicker(track))}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
      >
        <ListPlus size={15} className="shrink-0 text-white/65" />
        <span>Add to Playlist</span>
      </button>

      <button
        type="button"
        onClick={() => runAction(() => startSongRadio(track))}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
      >
        <Radio size={15} className="shrink-0" style={{ color: accentColor }} />
        <span>Start Song Radio</span>
      </button>

      <button
        type="button"
        disabled={isDownloading}
        onClick={() =>
          runAction(async () => {
            if (isDownloaded) {
              await removeSong(track.id);
              showToast('Removed offline download');
            } else {
              showToast(`Downloading "${track.title}"...`);
              const ok = await downloadSong(track);
              showToast(
                ok ? 'Saved for offline playback' : 'Offline download unavailable in IFrame mode',
                ok ? 'success' : 'error',
              );
            }
          })
        }
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10 disabled:opacity-50"
      >
        {isDownloading ? (
          <Loader2 size={15} className="shrink-0 animate-spin text-white/65" />
        ) : isDownloaded ? (
          <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
        ) : (
          <Download size={15} className="shrink-0 text-white/65" />
        )}
        <span>
          {isDownloading
            ? 'Downloading...'
            : isDownloaded
              ? 'Remove Offline Download'
              : 'Download Offline'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          setOpen(false);
          useUiStore.getState().openSongNoteModal(track);
        }}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
      >
        <VaultNoteIcon size={15} className="shrink-0 text-white/65" />
        <span>Add / Edit Memory Note</span>
      </button>

      <button
        type="button"
        onClick={async () => {
          setOpen(false);
          const vault = usePersonalVaultStore.getState();
          await vault.snoozeItem({
            itemType: 'song',
            itemKey: track.id,
            label: track.title,
          });
          useUiStore.getState().showToast(`Snoozed "${track.title}" for 30 days`);
          const ps = usePlayerStore.getState();
          if (ps.currentTrack?.id === track.id) {
            void ps.nextTrack();
          }
        }}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
      >
        <VaultSnoozeIcon size={15} className="shrink-0 text-white/65" />
        <span>Snooze Song (30 days)</span>
      </button>

      {formatArtists(track.artists) !== 'Unknown Artist' && (
        <button
          type="button"
          onClick={async () => {
            setOpen(false);
            const primaryArtist =
              track.artists?.find((a) => a.name?.trim())?.name.trim() ||
              formatArtists(track.artists);
            await usePersonalVaultStore.getState().snoozeItem({
              itemType: 'artist',
              itemKey: primaryArtist,
              label: primaryArtist,
            });
            useUiStore.getState().showToast(`Snoozed ${primaryArtist} for 30 days`);
            const ps = usePlayerStore.getState();
            if (ps.currentTrack && usePersonalVaultStore.getState().isSongSnoozed(ps.currentTrack)) {
              void ps.nextTrack();
            }
          }}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
        >
          <VaultArtistSnoozeIcon size={15} className="shrink-0 text-white/65" />
          <span>Snooze Artist (30 days)</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => void handleShare()}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/90 transition hover:bg-white/10"
      >
        <Share2 size={15} className="shrink-0 text-white/65" />
        <span>Share / Copy Link</span>
      </button>
    </div>
  );

  const portalContent =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
            className="fixed inset-0 z-[75]"
          >
            {isMobile ? (
              <div className="flex h-full w-full items-end bg-black/60 backdrop-blur-sm">
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/15 bg-[#12131c]/96 p-5 pb-8 shadow-2xl backdrop-blur-2xl"
                >
                  <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
                  <div className="mb-4 flex items-center gap-3 border-b border-white/10 pb-3.5">
                    {track.thumbnail && (
                      <img
                        src={upgradeThumbnail(track.thumbnail, 120)}
                        alt={track.title}
                        className="h-12 w-12 shrink-0 rounded-xl bg-white/10 object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-white">{track.title}</div>
                      <div className="truncate text-xs text-white/55">
                        {formatArtists(track.artists)}
                      </div>
                    </div>
                  </div>
                  {menuActions}
                </div>
              </div>
            ) : (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{ top: coords.top, left: coords.left }}
                className="fixed max-h-[75vh] w-[236px] overflow-y-auto rounded-2xl border border-white/15 bg-[#14151f]/95 p-1.5 shadow-2xl backdrop-blur-2xl"
              >
                {menuActions}
              </div>
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleOpen}
        aria-label={`More actions for ${track.title}`}
        title="More options"
        className={`inline-flex items-center justify-center rounded-full p-1.5 text-white/55 transition hover:bg-white/12 hover:text-white ${
          alwaysVisible ? 'opacity-100' : 'opacity-70 md:opacity-0 md:group-hover:opacity-100'
        } ${className}`}
      >
        <MoreVertical size={size} />
      </button>
      {portalContent}
    </>
  );
}
