'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Disc3,
  HelpCircle,
  Link2,
  Play,
  PlusCircle,
  Unplug,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { SongRow } from '@/components/SongRow';
import {
  api,
  getStoredSpotifyCookie,
  setStoredSpotifyCookie,
} from '@/lib/api';
import { upgradeThumbnail, type SongItem, type SpotifyImportResult } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export default function SpotifyPage() {
  const user = useAuthStore((s) => s.user);
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  // Session state
  const [connected, setConnected] = useState(false);
  const [accountName, setAccountName] = useState<string | null>(null);
  const [spDc, setSpDc] = useState('');
  const [spKey, setSpKey] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  // User Spotify sources when connected
  const [sources, setSources] = useState<
    Array<{
      id: string;
      name: string;
      type: 'liked' | 'playlist';
      trackCount: number;
      thumbnailUrl: string | null;
      ownerName: string | null;
    }>
  >([]);

  // Public URL Importer
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [imported, setImported] = useState<SpotifyImportResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadLibrary = async () => {
    try {
      const lib = await api.spotifyLibrary();
      setSources(lib.sources);
    } catch {
      setSources([]);
    }
  };

  useEffect(() => {
    const localCookie = getStoredSpotifyCookie();
    if (localCookie) setSpDc(localCookie);

    if (user) {
      api
        .spotifyStatus()
        .then((st) => {
          setConnected(st.connected);
          setAccountName(st.accountName);
          if (st.connected) void loadLibrary();
        })
        .catch(() => {});
    } else if (localCookie) {
      setConnected(true);
      void loadLibrary();
    }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spDc.trim()) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const res = await api.spotifyConnect(spDc.trim(), spKey.trim() || undefined);
      setStoredSpotifyCookie(spDc.trim());
      setConnected(true);
      setAccountName(res.profile.displayName || res.profile.id);
      await loadLibrary();
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Failed to connect Spotify session');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setStoredSpotifyCookie(null);
    setSpDc('');
    setSpKey('');
    setConnected(false);
    setAccountName(null);
    setSources([]);
    if (user) {
      await api.spotifyDisconnect().catch(() => {});
    }
  };

  const handleImportUrl = async (urlToImport: string) => {
    const trimmed = urlToImport.trim();
    if (!trimmed) return;
    setImporting(true);
    setImportError(null);
    setSavedMsg(null);
    try {
      const res = await api.spotifyImportUrl(trimmed, { resolveTracks: true });
      setImported(res);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
      setImported(null);
    } finally {
      setImporting(false);
    }
  };

  const resolvedSongs: SongItem[] = (imported?.tracks ?? [])
    .map((t) => t.youtube?.song ?? null)
    .filter((s): s is SongItem => s !== null);

  const handleSaveImported = async () => {
    if (!imported || resolvedSongs.length === 0) return;
    setSaving(true);
    const created = await createPlaylist(imported.playlist.name, resolvedSongs);
    setSaving(false);
    setSavedMsg(
      created
        ? `Saved "${created.name}" (${resolvedSongs.length} tracks) to your Echo Library!`
        : 'Sign in first to save playlists to your Library.',
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-12">
      <div>
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-emerald-400">
          <Disc3 size={14} />
          <span>Spotify Bridge</span>
        </div>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
          Import & Sync from Spotify
        </h1>
        <p className="mt-1 text-sm text-white/60">
          Paste any public Spotify playlist URL for instant YouTube resolution, or link your `sp_dc` session for personal playlists & recommendations.
        </p>
      </div>

      {/* 1. Instant Public URL Import */}
      <section className="rounded-[2rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl space-y-4">
        <div className="flex items-center gap-2 text-base font-bold text-white">
          <Link2 size={18} style={{ color: accentColor }} />
          <span>Instant Public Playlist URL Import</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleImportUrl(playlistUrl);
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            value={playlistUrl}
            onChange={(e) => setPlaylistUrl(e.target.value)}
            placeholder="https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"
            className="flex-1 rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-3 text-sm text-white placeholder-white/35 outline-none focus:border-white/35"
          />
          <button
            type="submit"
            disabled={importing || !playlistUrl.trim()}
            className="rounded-2xl bg-white px-6 py-3 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-45"
          >
            {importing ? 'Matching Tracks...' : 'Import & Match'}
          </button>
        </form>

        {importError && (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            {importError}
          </div>
        )}

        {imported && (
          <div className="mt-4 space-y-4 border-t border-white/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {imported.playlist.thumbnailUrl && (
                  <img
                    src={imported.playlist.thumbnailUrl}
                    alt={imported.playlist.name}
                    className="h-16 w-16 rounded-2xl object-cover"
                  />
                )}
                <div>
                  <h2 className="text-lg font-bold text-white">{imported.playlist.name}</h2>
                  <p className="text-xs text-white/60">
                    Matched {imported.matchedCount} of {imported.tracks.length} tracks
                    {imported.unmatchedCount > 0 ? ` (${imported.unmatchedCount} unmatched)` : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {resolvedSongs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void playTrack(resolvedSongs[0], resolvedSongs, 0)}
                    className="inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold text-black"
                    style={{ backgroundColor: accentColor }}
                  >
                    <Play size={13} fill="currentColor" />
                    <span>Play Matched Mix</span>
                  </button>
                )}
                {resolvedSongs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleSaveImported()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white hover:bg-white/15"
                  >
                    <PlusCircle size={13} />
                    <span>{saving ? 'Saving...' : 'Save to Library'}</span>
                  </button>
                )}
              </div>
            </div>

            {savedMsg && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
                {savedMsg}
              </div>
            )}

            <div className="max-h-96 space-y-1 overflow-y-auto rounded-2xl border border-white/10 bg-black/20 p-2">
              {resolvedSongs.map((song, idx) => (
                <SongRow key={`${song.id}-${idx}`} song={song} index={idx} queue={resolvedSongs} />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Personal Spotify Session Sync (sp_dc) */}
      <section className="rounded-[2rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Personal Library Sync (`sp_dc`)</h2>
            <p className="text-xs text-white/55">
              Connect your Spotify web session cookie to view your private playlists & personalized feed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-white/80 hover:bg-white/15"
          >
            <HelpCircle size={14} />
            <span>How to get `sp_dc`?</span>
          </button>
        </div>

        {connected ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3">
              <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-200">
                <CheckCircle2 size={17} />
                <span>Connected{accountName ? ` as ${accountName}` : ''}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white/80 hover:bg-red-500/20 hover:text-red-200"
              >
                <Unplug size={13} />
                <span>Disconnect</span>
              </button>
            </div>

            {sources.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sources.map((src) => (
                  <div
                    key={src.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <img
                        src={upgradeThumbnail(src.thumbnailUrl, 160)}
                        alt={src.name}
                        className="h-12 w-12 shrink-0 rounded-xl bg-white/10 object-cover"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-white">{src.name}</div>
                        <div className="text-xs text-white/50">{src.trackCount} tracks</div>
                      </div>
                    </div>
                    {src.type === 'playlist' && (
                      <button
                        type="button"
                        onClick={() => void handleImportUrl(src.id)}
                        className="shrink-0 rounded-full bg-white/12 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/25"
                      >
                        Import
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleConnect} className="grid gap-3 md:grid-cols-3">
            <input
              type="password"
              required
              value={spDc}
              onChange={(e) => setSpDc(e.target.value)}
              placeholder="Paste sp_dc cookie value..."
              className="rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-sm text-white placeholder-white/35 outline-none focus:border-white/35 md:col-span-2"
            />
            <div className="flex gap-2">
              <input
                type="password"
                value={spKey}
                onChange={(e) => setSpKey(e.target.value)}
                placeholder="sp_key (optional)"
                className="w-full rounded-2xl border border-white/12 bg-white/[0.05] px-3 py-2.5 text-sm text-white placeholder-white/35 outline-none focus:border-white/35"
              />
              <button
                type="submit"
                disabled={connecting}
                className="shrink-0 rounded-2xl bg-emerald-400 px-5 py-2.5 text-xs font-semibold text-black hover:bg-emerald-300 disabled:opacity-50"
              >
                {connecting ? 'Linking...' : 'Connect'}
              </button>
            </div>
            {connectError && (
              <div className="md:col-span-3 rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-300">
                {connectError}
              </div>
            )}
          </form>
        )}
      </section>

      {/* Step-by-Step sp_dc Guide Modal */}
      <AnimatePresence>
        {guideOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setGuideOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#121218]/95 p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-bold text-white">How to copy your Spotify `sp_dc` cookie</h3>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  className="rounded-full p-1 text-white/50 hover:bg-white/10 hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>
              <ol className="list-decimal space-y-2.5 pl-5 text-sm text-white/75">
                <li>
                  Open <span className="text-white font-medium">open.spotify.com</span> in Chrome, Edge, or Brave and make sure you are logged in.
                </li>
                <li>
                  Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-xs">F12</kbd> (or Right-click → Inspect) to open DevTools.
                </li>
                <li>
                  Open the <span className="text-white font-medium">Application</span> tab → expand <span className="text-white font-medium">Cookies</span> → click <span className="text-white font-medium">https://open.spotify.com</span>.
                </li>
                <li>
                  Find the row named <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-emerald-300">sp_dc</code> and copy its Value.
                </li>
                <li>
                  Paste it here! Echo uses it strictly on the backend to refresh your library tokens cleanly.
                </li>
              </ol>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
