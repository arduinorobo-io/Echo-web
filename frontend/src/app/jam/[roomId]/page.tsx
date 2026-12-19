'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  Crown,
  Loader2,
  LogOut,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  SkipBack,
  SkipForward,
  Users,
} from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { OneUiWaveSlider } from '@/components/OneUiWaveSlider';
import { SongActionMenu } from '@/components/SongActionMenu';
import { api } from '@/lib/api';
import { formatArtists, formatDuration, upgradeThumbnail, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useJamStore } from '@/store/useJamStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';

const REACTION_EMOJIS = ['🔥', '❤️', '🎧', '✨'];

export default function JamRoomPage() {
  const params = useParams<{ roomId: string }>();
  const router = useRouter();
  const roomId = decodeURIComponent(params.roomId);

  const user = useAuthStore((s) => s.user);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const queue = usePlayerStore((s) => s.queue);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const participants = useJamStore((s) => s.participants);
  const hostId = useJamStore((s) => s.hostId);
  const isHost = useJamStore((s) => s.isHost);
  const connectionStatus = useJamStore((s) => s.connectionStatus);
  const error = useJamStore((s) => s.error);
  const jamQueue = useJamStore((s) => s.jamQueue);
  const reactions = useJamStore((s) => s.reactions);
  const joinRoom = useJamStore((s) => s.joinRoom);
  const leaveRoom = useJamStore((s) => s.leaveRoom);
  const addSongToJam = useJamStore((s) => s.addSongToJam);
  const sendReaction = useJamStore((s) => s.sendReaction);
  const broadcastSeek = useJamStore((s) => s.broadcastSeek);

  const [copied, setCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SongItem[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const hostHint =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('host') === '1';
    void joinRoom(roomId, { hostHint, userEmail: user?.email ?? null });
  }, [roomId, user?.email, joinRoom]);

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/jam/${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      useUiStore.getState().showToast('Jam link copied to clipboard', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      useUiStore.getState().showToast(shareUrl);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    try {
      const res = await api.search(q, 'songs');
      setSearchResults(
        res.items.filter((x): x is SongItem => x.type === 'song').slice(0, 8),
      );
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const displayQueue = queue.length > 0 ? queue : jamQueue;

  return (
    <div className="relative mx-auto max-w-6xl space-y-7 pb-16">
      {/* Floating Emoji Reaction Overlay */}
      <div className="pointer-events-none fixed inset-x-0 bottom-36 z-40 h-56 overflow-hidden">
        <AnimatePresence>
          {reactions.map((r) => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 40, scale: 0.7 }}
              animate={{ opacity: [0, 1, 1, 0], y: -150, scale: [0.8, 1.25, 1] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 2.2, ease: 'easeOut' }}
              className="absolute bottom-0 flex flex-col items-center"
              style={{ left: `${r.xPct}%` }}
            >
              <span className="text-3xl drop-shadow-lg">{r.emoji}</span>
              <span className="mt-0.5 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white/80 backdrop-blur-md">
                {r.senderName}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Room Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[2rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-200">
              <Radio size={12} className="animate-pulse" />
              <span>Auralis Jam • {roomId}</span>
            </span>
            <span className="text-xs text-white/55">
              {connectionStatus === 'connected'
                ? isHost
                  ? 'You are hosting playback'
                  : 'Synced to host'
                : connectionStatus === 'connecting'
                  ? 'Connecting...'
                  : 'Offline'}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Live Shared Listening Room
          </h1>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 text-xs text-white/60">
              <Users size={13} />
              <span>{participants.length} listening:</span>
            </span>
            {participants.map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-[11px] text-white/85"
              >
                {p.id === hostId && <Crown size={11} style={{ color: accentColor }} />}
                <span>{p.name}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-black shadow transition hover:brightness-110"
            style={{ backgroundColor: accentColor }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Link Copied' : 'Copy Jam Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              leaveRoom();
              router.push('/jam');
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white/80 transition hover:bg-rose-500/20 hover:text-rose-200"
          >
            <LogOut size={13} />
            <span>Leave Jam</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-3xl border border-rose-400/25 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Stage & Reactions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-5 rounded-[2rem] border border-white/12 bg-white/[0.04] p-6 backdrop-blur-2xl lg:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-white/55">
              Now Syncing
            </h2>
            <div className="flex items-center gap-1.5">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => sendReaction(emoji)}
                  className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-base transition hover:scale-110 hover:bg-white/15"
                  title={`Send ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {currentTrack ? (
            <div className="space-y-5">
              <div className="flex items-center gap-4">
                <img
                  src={upgradeThumbnail(currentTrack.thumbnail, 320)}
                  alt={currentTrack.title}
                  className="h-24 w-24 shrink-0 rounded-2xl bg-white/10 object-cover shadow-xl"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xl font-bold text-white">{currentTrack.title}</div>
                  <div className="mt-1 truncate text-sm text-white/60">
                    {formatArtists(currentTrack.artists)}
                  </div>
                </div>
                <SongActionMenu track={currentTrack} size={16} />
              </div>

              <div className="space-y-2">
                <OneUiWaveSlider
                  value={currentTime}
                  max={duration || currentTrack.duration || 1}
                  isPlaying={isPlaying}
                  accentColor={accentColor}
                  height={28}
                  disabled={!isHost}
                  onSeek={(t) => {
                    if (!isHost) return;
                    seekTo(t);
                    broadcastSeek(t);
                  }}
                />
                <div className="flex justify-between text-[11px] tabular-nums text-white/45">
                  <span>{formatDuration(currentTime)}</span>
                  <span>{formatDuration(duration || currentTrack.duration)}</span>
                </div>
              </div>

              {isHost ? (
                <div className="flex items-center justify-center gap-5 pt-1">
                  <button
                    type="button"
                    onClick={() => void prevTrack()}
                    className="rounded-full p-2 text-white/75 transition hover:bg-white/10 hover:text-white"
                  >
                    <SkipBack size={20} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:scale-105"
                  >
                    {isPlaying ? (
                      <Pause size={20} fill="currentColor" />
                    ) : (
                      <Play size={20} fill="currentColor" className="ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void nextTrack()}
                    className="rounded-full p-2 text-white/75 transition hover:bg-white/10 hover:text-white"
                  >
                    <SkipForward size={20} fill="currentColor" />
                  </button>
                </div>
              ) : (
                <p className="text-center text-xs text-white/50">
                  Playback is controlled by the Jam host. Add songs on the right or send reactions above!
                </p>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-white/50">
              {isHost
                ? 'Search below or pick any track from your library to kick off the Jam!'
                : 'Waiting for the host to start playing a song...'}
            </div>
          )}
        </section>

        {/* Add Tracks + Shared Jam Queue */}
        <section className="space-y-4 rounded-[2rem] border border-white/12 bg-white/[0.04] p-6 backdrop-blur-2xl lg:col-span-6">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-white/55">
            Shared Jam Queue ({displayQueue.length})
          </h2>

          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-2xl border border-white/12 bg-black/30 px-3.5 py-2">
              <Search size={14} className="text-white/45" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Add a song to the Jam queue..."
                className="w-full bg-transparent text-xs text-white placeholder-white/40 outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !searchQuery.trim()}
              className="rounded-2xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-white/90 disabled:opacity-45"
            >
              {searching ? <Loader2 size={14} className="animate-spin" /> : 'Find'}
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-2xl border border-white/10 bg-black/35 p-2.5">
              {searchResults.map((song) => (
                <div
                  key={song.id}
                  className="flex items-center justify-between gap-2.5 rounded-xl p-1.5 hover:bg-white/[0.07]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={upgradeThumbnail(song.thumbnail, 120)}
                      alt={song.title}
                      className="h-9 w-9 shrink-0 rounded-lg bg-white/10 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-white">{song.title}</div>
                      <div className="truncate text-[11px] text-white/50">
                        {formatArtists(song.artists)}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => void playTrack(song, [song, ...displayQueue], 0)}
                        className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                      >
                        Play
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => addSongToJam(song)}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-black"
                      style={{ backgroundColor: accentColor }}
                    >
                      <Plus size={12} />
                      <span>Queue</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {displayQueue.length === 0 ? (
              <p className="py-8 text-center text-xs text-white/45">
                No tracks queued yet. Use search above to build the Jam playlist together.
              </p>
            ) : (
              displayQueue.map((song, idx) => {
                const isCurrent = currentTrack?.id === song.id;
                return (
                  <div
                    key={`${song.id}-${idx}`}
                    className={`flex items-center justify-between gap-2.5 rounded-2xl px-3 py-2 transition ${
                      isCurrent ? 'bg-white/[0.11]' : 'bg-white/[0.03] hover:bg-white/[0.07]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!isHost}
                      onClick={() => isHost && void playTrack(song, displayQueue, idx)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <img
                        src={upgradeThumbnail(song.thumbnail, 120)}
                        alt={song.title}
                        className="h-9 w-9 shrink-0 rounded-xl bg-white/10 object-cover"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-white">
                          {song.title}
                        </div>
                        <div className="truncate text-[11px] text-white/50">
                          {formatArtists(song.artists)}
                        </div>
                      </div>
                    </button>
                    <SongActionMenu track={song} size={14} />
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
