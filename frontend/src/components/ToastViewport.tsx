'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, ListMusic, Plus, X, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { formatArtists, upgradeThumbnail } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';

export function ToastViewport() {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-24 right-4 z-[70] flex flex-col items-end gap-2 md:bottom-24 md:right-6"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            onClick={() => dismissToast(toast.id)}
            className="pointer-events-auto flex cursor-pointer items-center gap-2.5 rounded-2xl border border-white/15 bg-[#12131c]/90 px-4 py-2.5 text-xs font-medium text-white shadow-2xl backdrop-blur-2xl"
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
            ) : toast.tone === 'error' ? (
              <AlertCircle size={15} className="shrink-0 text-red-400" />
            ) : (
              <Info size={15} className="shrink-0" style={{ color: accentColor }} />
            )}
            <span>{toast.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function PlaylistPickerModal() {
  const song = useUiStore((s) => s.playlistPickerSong);
  const close = useUiStore((s) => s.closePlaylistPicker);
  const showToast = useUiStore((s) => s.showToast);

  const user = useAuthStore((s) => s.user);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);

  const playlists = useLibraryStore((s) => s.playlists);
  const addSongToPlaylist = useLibraryStore((s) => s.addSongToPlaylist);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);

  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const handleAdd = async (playlistId: string, name: string) => {
    if (!song || busyId) return;
    setBusyId(playlistId);
    try {
      await addSongToPlaylist(playlistId, song, name);
      close();
    } catch {
      showToast('Failed to add to playlist', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!song || !newPlaylistName.trim() || creating) return;
    setCreating(true);
    try {
      const created = await createPlaylist(newPlaylistName.trim(), [song]);
      if (created) {
        showToast(`Created "${created.name}" & added song`, 'success');
        setNewPlaylistName('');
        close();
      } else {
        showToast('Sign in to create playlists', 'error');
      }
    } catch {
      showToast('Could not create playlist', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <AnimatePresence>
      {song && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-[#12121a]/95 p-6 shadow-2xl backdrop-blur-2xl"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {song.thumbnail && (
                  <img
                    src={upgradeThumbnail(song.thumbnail, 120)}
                    alt={song.title}
                    className="h-11 w-11 shrink-0 rounded-xl bg-white/10 object-cover"
                  />
                )}
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-white">Add to Playlist</h3>
                  <p className="truncate text-xs text-white/55">
                    {song.title} • {formatArtists(song.artists)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={close}
                className="rounded-full p-1.5 text-white/45 hover:bg-white/10 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {!user ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-center">
                <p className="text-sm text-white/75">Sign in to save tracks into your playlists.</p>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    setAuthModalOpen(true);
                  }}
                  className="mt-4 rounded-full bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-white/90"
                >
                  Sign In
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <form
                  onSubmit={handleCreateAndAdd}
                  className="flex items-center gap-2 rounded-2xl border border-white/12 bg-white/[0.05] p-1.5"
                >
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="Create new playlist..."
                    className="flex-1 bg-transparent px-3 text-sm text-white placeholder-white/35 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={creating || !newPlaylistName.trim()}
                    className="inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold text-black disabled:opacity-40"
                    style={{ backgroundColor: accentColor }}
                  >
                    <Plus size={13} />
                    <span>{creating ? 'Creating...' : 'Create'}</span>
                  </button>
                </form>

                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                  {playlists.length === 0 ? (
                    <div className="py-6 text-center text-xs text-white/45">
                      No playlists yet — create your first playlist above.
                    </div>
                  ) : (
                    playlists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        disabled={busyId === pl.id}
                        onClick={() => void handleAdd(pl.id, pl.name)}
                        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-2.5 text-left transition hover:border-white/20 hover:bg-white/[0.08]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {pl.thumbnail_url ? (
                            <img
                              src={upgradeThumbnail(pl.thumbnail_url, 120)}
                              alt={pl.name}
                              className="h-10 w-10 shrink-0 rounded-xl bg-white/10 object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white/45">
                              <ListMusic size={16} />
                            </div>
                          )}
                          <span className="truncate text-sm font-medium text-white">{pl.name}</span>
                        </div>
                        <span className="shrink-0 text-[11px] font-medium text-white/50">
                          {busyId === pl.id ? 'Adding...' : 'Add'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
