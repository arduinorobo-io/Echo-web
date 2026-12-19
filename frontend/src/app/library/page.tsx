'use client';

import { DownloadCloud, Heart, Library as LibraryIcon, ListMusic, Plus, RefreshCw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { upgradeThumbnail, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useOfflineStore } from '@/store/useOfflineStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export default function LibraryPage() {
  const user = useAuthStore((s) => s.user);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);

  const likedSongs = useLibraryStore((s) => s.likedSongs);
  const librarySongs = useLibraryStore((s) => s.librarySongs);
  const playlists = useLibraryStore((s) => s.playlists);
  const loading = useLibraryStore((s) => s.loading);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const refreshIfStale = useLibraryStore((s) => s.refreshIfStale);

  const offlineTracks = useOfflineStore((s) => s.tracks);
  const offlineBytes = useOfflineStore((s) => s.totalBytes);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [tab, setTab] = useState<'liked' | 'playlists' | 'saved' | 'offline'>(
    user ? 'liked' : 'offline',
  );
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (user) {
      void refreshIfStale(user.id);
    }
  }, [user?.id, refreshIfStale]); // eslint-disable-line react-hooks/exhaustive-deps

  const offlineSongItems: SongItem[] = offlineTracks.map((t) => ({
    type: 'song',
    id: t.videoId,
    title: t.title,
    artists: [{ name: t.artist, id: null }],
    duration: t.durationMs > 0 ? Math.round(t.durationMs / 1000) : null,
    thumbnail: t.thumbnail,
    explicit: false,
  }));

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !user) return;
    setCreating(true);
    await createPlaylist(newName.trim());
    setNewName('');
    setCreating(false);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-white/45">
            Personal Collection
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">Your Library</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] p-1">
          {[
            { id: 'liked' as const, label: `Liked (${likedSongs.length})`, icon: Heart },
            { id: 'playlists' as const, label: `Playlists (${playlists.length})`, icon: ListMusic },
            { id: 'saved' as const, label: `Saved (${librarySongs.length})`, icon: LibraryIcon },
            {
              id: 'offline' as const,
              label: `Offline (${offlineSongItems.length})`,
              icon: DownloadCloud,
            },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
                  tab === t.id ? 'bg-white text-black' : 'text-white/65 hover:text-white'
                }`}
              >
                <Icon size={13} />
                <span>{t.label}</span>
              </button>
            );
          })}
          {user && (
            <button
              type="button"
              onClick={() => void refreshAll(true)}
              disabled={loading}
              title="Refresh Library"
              className="rounded-xl p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            </button>
          )}
        </div>
      </div>

      {!user && tab !== 'offline' ? (
        <div className="mx-auto flex max-w-lg flex-col items-center justify-center rounded-3xl border border-white/12 bg-white/[0.04] p-10 text-center backdrop-blur-2xl my-8">
          <LibraryIcon size={36} className="mb-4 text-white/50" />
          <h2 className="text-xl font-bold text-white">Sign in to sync your Library</h2>
          <p className="mt-2 text-sm text-white/60">
            Liked Songs, custom playlists, and Speed Dial pins sync via Supabase. Offline Downloads work without signing in!
          </p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="mt-6 rounded-full bg-white px-6 py-2.5 text-xs font-semibold text-black hover:bg-white/90"
          >
            Sign In / Create Account
          </button>
        </div>
      ) : tab === 'liked' ? (
        <section className="space-y-4">
          {likedSongs.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-12 text-center text-sm text-white/50">
              Tap the heart on any song to build your Liked Songs collection.
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void playTrack(likedSongs[0], likedSongs, 0)}
                className="rounded-full px-5 py-2 text-xs font-semibold text-black shadow-lg"
                style={{ backgroundColor: accentColor }}
              >
                Play All Liked Songs
              </button>
              <div className="space-y-1.5 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
                {likedSongs.map((song, idx) => (
                  <SongRow key={song.id} song={song} index={idx} queue={likedSongs} />
                ))}
              </div>
            </>
          )}
        </section>
      ) : tab === 'playlists' ? (
        <section className="space-y-6">
          <form
            onSubmit={handleCreatePlaylist}
            className="flex max-w-md items-center gap-2 rounded-2xl border border-white/12 bg-white/[0.05] p-1.5"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Create a new playlist..."
              className="flex-1 bg-transparent px-3 text-sm text-white placeholder-white/40 outline-none"
            />
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black disabled:opacity-40"
            >
              <Plus size={14} />
              <span>Create</span>
            </button>
          </form>

          {playlists.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-12 text-center text-sm text-white/50">
              No playlists yet. Create one above or generate with AI!
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  className="group relative flex flex-col rounded-3xl border border-white/10 bg-white/[0.045] p-3 backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.08]"
                >
                  <Link href={`/playlist/${encodeURIComponent(pl.id)}`} className="block">
                    <div className="aspect-square w-full overflow-hidden rounded-2xl bg-white/10">
                      {pl.thumbnail_url ? (
                        <img
                          src={upgradeThumbnail(pl.thumbnail_url, 400)}
                          alt={pl.name}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-2xl text-white/30">
                          <ListMusic size={28} />
                        </div>
                      )}
                    </div>
                    <div className="mt-3 truncate text-sm font-semibold text-white">{pl.name}</div>
                    <div className="mt-0.5 text-[11px] text-white/45">
                      {pl.is_local ? 'Saved Playlist' : 'Synced'}
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deletePlaylist(pl.id).catch(() => {});
                      void refreshAll();
                    }}
                    title="Delete playlist"
                    className="absolute right-5 top-5 rounded-full bg-black/65 p-1.5 text-white/60 opacity-0 transition hover:text-red-300 group-hover:opacity-100"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : tab === 'saved' ? (
        <section className="space-y-2 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
          {librarySongs.length === 0 ? (
            <div className="p-10 text-center text-sm text-white/50">No saved tracks yet.</div>
          ) : (
            librarySongs.map((song, idx) => (
              <SongRow key={song.id} song={song} index={idx} queue={librarySongs} />
            ))
          )}
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-white/55">
              Stored locally in IndexedDB ({(offlineBytes / (1024 * 1024)).toFixed(1)} MB) — plays instantaneously without internet.
            </p>
            {offlineSongItems.length > 0 && (
              <button
                type="button"
                onClick={() => void playTrack(offlineSongItems[0], offlineSongItems, 0)}
                className="rounded-full px-5 py-2 text-xs font-semibold text-black shadow-lg"
                style={{ backgroundColor: accentColor }}
              >
                Play All Offline
              </button>
            )}
          </div>
          <div className="space-y-1.5 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
            {offlineSongItems.length === 0 ? (
              <div className="p-10 text-center text-sm text-white/50">
                Click the Download icon on any song to save it for offline playback.
              </div>
            ) : (
              offlineSongItems.map((song, idx) => (
                <SongRow key={song.id} song={song} index={idx} queue={offlineSongItems} />
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
