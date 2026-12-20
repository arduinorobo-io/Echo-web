'use client';

import {
  Bookmark,
  Clock,
  DownloadCloud,
  Heart,
  Image as ImageIcon,
  Library as LibraryIcon,
  ListMusic,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LyricCardModal } from '@/components/LyricCardModal';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { upgradeThumbnail, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useOfflineStore } from '@/store/useOfflineStore';
import {
  usePersonalVaultStore,
  type LyricHighlightRecord,
} from '@/store/usePersonalVaultStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';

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

  const highlights = usePersonalVaultStore((s) => s.highlights);
  const removeHighlight = usePersonalVaultStore((s) => s.removeHighlight);
  const snoozed = usePersonalVaultStore((s) => s.snoozed);
  const unsnoozeItem = usePersonalVaultStore((s) => s.unsnoozeItem);
  const showToast = useUiStore((s) => s.showToast);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [tab, setTab] = useState<'liked' | 'playlists' | 'saved' | 'offline' | 'vault' | 'snoozed'>(
    user ? 'liked' : 'offline',
  );
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [cardTarget, setCardTarget] = useState<LyricHighlightRecord | null>(null);

  useEffect(() => {
    usePersonalVaultStore.getState().hydrate();
    if (typeof window !== 'undefined') {
      const qTab = new URLSearchParams(window.location.search).get('tab');
      if (
        qTab === 'liked' ||
        qTab === 'playlists' ||
        qTab === 'saved' ||
        qTab === 'offline' ||
        qTab === 'vault' ||
        qTab === 'snoozed'
      ) {
        setTab(qTab);
      }
    }
  }, []);

  const activeSnoozed = snoozed.filter((item) => Date.parse(item.snoozed_until) > Date.now());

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
            {
              id: 'vault' as const,
              label: `Lyric Vault (${highlights.length})`,
              icon: Bookmark,
            },
            {
              id: 'snoozed' as const,
              label: `Snoozed (${activeSnoozed.length})`,
              icon: Clock,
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

      {!user && tab !== 'offline' && tab !== 'vault' && tab !== 'snoozed' ? (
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
      ) : tab === 'offline' ? (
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
      ) : tab === 'vault' ? (
        <section className="space-y-4">
          <p className="text-xs text-white/55">
            Your saved lyric lines. Tap any highlight to replay its song or export a shareable PNG Lyric Card.
          </p>
          {highlights.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-12 text-center text-sm text-white/50">
              Open the Lyrics panel on any track and tap the Bookmark icon next to a line to save it here.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {highlights.map((h) => {
                const trackObj: SongItem = {
                  type: 'song',
                  id: h.video_id,
                  title: h.track_title,
                  artists: [{ name: h.artist, id: null }],
                  duration: null,
                  thumbnail: h.thumbnail,
                  explicit: false,
                };
                return (
                  <div
                    key={h.id}
                    className="flex flex-col justify-between gap-3 rounded-3xl border border-white/12 bg-white/[0.045] p-4 backdrop-blur-xl"
                  >
                    <p className="text-sm font-semibold leading-relaxed text-white">
                      &ldquo;{h.lyric_line}&rdquo;
                    </p>
                    <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                      <button
                        type="button"
                        onClick={() => void playTrack(trackObj, [trackObj], 0)}
                        className="flex min-w-0 items-center gap-2.5 text-left hover:opacity-85"
                      >
                        <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-white/10">
                          {h.thumbnail ? (
                            <img
                              src={upgradeThumbnail(h.thumbnail, 120)}
                              alt={h.track_title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-white/40">
                              <Play size={14} />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">
                            {h.track_title}
                          </div>
                          <div className="truncate text-[11px] text-white/50">{h.artist}</div>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setCardTarget(h)}
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/85 hover:bg-white/15"
                          title="Export shareable Lyric Card"
                        >
                          <ImageIcon size={12} />
                          <span>Card</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await removeHighlight(h.id);
                            showToast('Removed from Lyric Vault');
                          }}
                          className="rounded-full p-1.5 text-white/45 hover:bg-rose-500/15 hover:text-rose-200"
                          title="Delete highlight"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {cardTarget && (
            <LyricCardModal
              open={true}
              onClose={() => setCardTarget(null)}
              track={{
                type: 'song',
                id: cardTarget.video_id,
                title: cardTarget.track_title,
                artists: [{ name: cardTarget.artist, id: null }],
                duration: null,
                thumbnail: cardTarget.thumbnail,
                explicit: false,
              }}
              lines={[cardTarget.lyric_line]}
              accentColor={accentColor}
            />
          )}
        </section>
      ) : (
        <section className="space-y-4">
          <p className="text-xs text-white/55">
            Snoozed tracks and artists stay hidden from recommendations, radio, shuffle, and autoplay for 30 days.
          </p>
          {activeSnoozed.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-12 text-center text-sm text-white/50">
              No active snoozed songs or artists. Use any 3-dot menu to take a 30-day break from a track or artist.
            </div>
          ) : (
            <div className="divide-y divide-white/10 rounded-3xl border border-white/10 bg-white/[0.03] p-2 backdrop-blur-xl">
              {activeSnoozed.map((item) => {
                const daysLeft = Math.max(
                  1,
                  Math.ceil((Date.parse(item.snoozed_until) - Date.now()) / (24 * 60 * 60 * 1000)),
                );
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-white">{item.label}</div>
                      <div className="mt-0.5 text-[11px] text-white/45">
                        <span className="capitalize">{item.item_type}</span> • {daysLeft}d remaining
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await unsnoozeItem(item.id);
                        showToast(`Un-snoozed ${item.label}`, 'success');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/85 hover:bg-white/15"
                    >
                      <RotateCcw size={12} />
                      <span>Un-snooze</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
