'use client';

import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Pause,
  Play,
  ThumbsDown,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HeartBurstButton } from '@/components/HeartBurstButton';
import { OneUiWaveSlider } from '@/components/OneUiWaveSlider';
import { SongActionMenu } from '@/components/SongActionMenu';
import { api } from '@/lib/api';
import { formatArtists, upgradeThumbnail, type MusicFlowItem } from '@/lib/types';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export default function MusicFlowPage() {
  const [items, setItems] = useState<MusicFlowItem[]>([]);
  const [index, setIndex] = useState(0);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [feedTailArtists, setFeedTailArtists] = useState<Array<string | null>>([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const fetchMore = useCallback(
    async (reset = false) => {
      try {
        const res = await api.musicFlowNext({
          sessionId: reset ? undefined : sessionId,
          nowPlayingVideoId: reset ? currentTrack?.id : undefined,
          feedTailArtists: reset ? undefined : feedTailArtists,
          limit: 12,
          reset,
        });
        setSessionId(res.sessionId);
        setFeedTailArtists(res.feedTailArtists);
        setHasMore(res.hasMore);
        setItems((prev) => (reset ? res.items : [...prev, ...res.items]));
        if (reset && res.items.length > 0) {
          setIndex(0);
          void playTrack(
            res.items[0].song,
            res.items.map((x) => x.song),
            0,
          );
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setLoading(false);
      }
    },
    [sessionId, currentTrack?.id, feedTailArtists, playTrack],
  );

  useEffect(() => {
    void fetchMore(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeItem = items[index] ?? null;

  // Prefetch next batch when within 4 items of the end (PREFETCH_THRESHOLD = 4)
  useEffect(() => {
    if (hasMore && items.length > 0 && items.length - index <= 4) {
      void fetchMore(false);
    }
  }, [index, items.length, hasMore]); // eslint-disable-line react-hooks/exhaustive-deps

  const goTo = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= items.length) return;
    setIndex(nextIdx);
    const target = items[nextIdx];
    void playTrack(
      target.song,
      items.map((x) => x.song),
      nextIdx,
    );
  };

  const handleFeedback = async (action: 'less_like_this' | 'not_interested') => {
    if (!activeItem) return;
    await api
      .musicFlowFeedback({
        sessionId,
        action,
        songId: activeItem.song.id,
        title: activeItem.song.title,
        artist: formatArtists(activeItem.song.artists),
        artistId: activeItem.song.artists[0]?.id ?? null,
      })
      .catch(() => {});

    setFeedbackNotice(
      action === 'less_like_this'
        ? "Got it — we'll tune down similar artists"
        : 'Removed from future Music Flow feeds',
    );
    window.setTimeout(() => setFeedbackNotice(null), 2200);

    if (index + 1 < items.length) {
      goTo(index + 1);
    }
  };

  // Current + Next lyric preview matching DESIGN.md Music Flow spec
  const lyricPair = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0 || currentTrack?.id !== activeItem?.song.id) {
      return null;
    }
    const nowMs = currentTime * 1000;
    let active = 0;
    for (let i = 0; i < lyrics.lines.length; i += 1) {
      if (lyrics.lines[i].timeMs <= nowMs + 150) active = i;
      else break;
    }
    return {
      current: lyrics.lines[active]?.text || '• • •',
      next: lyrics.lines[active + 1]?.text || '',
    };
  }, [lyrics, currentTime, currentTrack?.id, activeItem?.song.id]);

  if (loading && items.length === 0) {
    return (
      <div className="mx-auto flex h-[72vh] max-w-4xl items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-white/60">
          <Flame size={34} className="animate-pulse" style={{ color: accentColor }} />
          <p className="text-sm font-medium">Tuning your Music Flow...</p>
        </div>
      </div>
    );
  }

  if (!activeItem) {
    return (
      <div className="mx-auto max-w-lg py-20 text-center text-sm text-white/50">
        No Music Flow recommendations available right now.
      </div>
    );
  }

  const isThisPlaying = currentTrack?.id === activeItem.song.id && isPlaying;
  const isLiked = likedIds.has(activeItem.song.id);

  return (
    <div className="mx-auto flex h-[calc(100vh-11rem)] max-w-5xl items-center justify-center gap-8">
      <div className="relative flex w-full max-w-3xl flex-col items-center rounded-[2.25rem] border border-white/15 bg-black/35 p-8 shadow-2xl backdrop-blur-2xl">
        <div className="mb-4 flex w-full items-center justify-between">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1 text-xs font-medium text-white/80">
            <Flame size={13} style={{ color: accentColor }} />
            <span>Music Flow</span>
            <span className="text-white/40">• {activeItem.source.toLowerCase().replace('_', ' ')}</span>
          </div>
          {feedbackNotice && (
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs text-white">
              {feedbackNotice}
            </span>
          )}
        </div>

        {/* Live Lyrics First (DESIGN.md) */}
        <div className="mb-5 min-h-[58px] w-full text-center">
          {lyricPair ? (
            <div className="space-y-1">
              <p className="text-lg font-extrabold text-white">{lyricPair.current}</p>
              {lyricPair.next && <p className="text-sm text-white/45">{lyricPair.next}</p>}
            </div>
          ) : (
            <p className="text-xs uppercase tracking-widest text-white/35">
              Track {index + 1} of {items.length}
            </p>
          )}
        </div>

        {/* Center Blurred Backdrop & Sharp Artwork */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeItem.song.id}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -18, scale: 0.96 }}
            transition={{ duration: 0.28 }}
            className="flex w-full flex-col items-center"
          >
            <button
              type="button"
              onClick={() => {
                if (currentTrack?.id === activeItem.song.id) togglePlay();
                else {
                  void playTrack(
                    activeItem.song,
                    items.map((x) => x.song),
                    index,
                  );
                }
              }}
              className="group relative aspect-square w-64 overflow-hidden rounded-3xl border border-white/20 bg-white/10 shadow-2xl sm:w-72"
              style={{ boxShadow: `0 24px 70px -15px ${accentColor}55` }}
            >
              <img
                src={upgradeThumbnail(activeItem.song.thumbnail, 640)}
                alt={activeItem.song.title}
                className="h-full w-full object-cover"
              />
              <div
                className={`absolute inset-0 flex items-center justify-center bg-black/30 transition-opacity ${
                  isThisPlaying ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'
                }`}
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md">
                  {isThisPlaying ? (
                    <Pause size={28} fill="currentColor" />
                  ) : (
                    <Play size={28} fill="currentColor" className="ml-1" />
                  )}
                </span>
              </div>
            </button>

            <div className="mt-6 w-full max-w-md text-center">
              <h2 className="truncate text-2xl font-bold text-white">{activeItem.song.title}</h2>
              <div className="mt-1.5 flex items-center justify-center gap-2 text-sm text-white/70">
                <span>{formatArtists(activeItem.song.artists)}</span>
                {activeItem.song.artists[0]?.id && (
                  <Link
                    href={`/artist/${encodeURIComponent(activeItem.song.artists[0].id)}`}
                    className="rounded-full border border-white/25 px-3 py-0.5 text-[11px] text-white/80 hover:bg-white/10"
                  >
                    View Artist
                  </Link>
                )}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Wave Progress + Action Row */}
        <div className="mt-5 w-full max-w-md">
          <OneUiWaveSlider
            value={currentTrack?.id === activeItem.song.id ? currentTime : 0}
            max={
              currentTrack?.id === activeItem.song.id
                ? duration || activeItem.song.duration || 1
                : activeItem.song.duration || 1
            }
            isPlaying={isThisPlaying}
            accentColor={accentColor}
            height={26}
            onSeek={seekTo}
          />
        </div>

        <div className="mt-4 flex w-full max-w-md items-center justify-between">
          <div className="flex items-center gap-2">
            <HeartBurstButton
              liked={isLiked}
              accentColor={accentColor}
              size={20}
              onClick={() => void toggleLike(activeItem.song)}
            />
            <button
              type="button"
              onClick={() => void handleFeedback('less_like_this')}
              title="Less like this artist"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-white/70 transition hover:bg-white/12 hover:text-white"
            >
              <ThumbsDown size={14} />
              <span>Less like this</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <SongActionMenu track={activeItem.song} size={16} />
            <button
              type="button"
              onClick={() => void handleFeedback('not_interested')}
              title="Never recommend this track again"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs text-white/70 transition hover:bg-red-500/20 hover:text-red-200"
            >
              <XCircle size={14} />
              <span>Hide</span>
            </button>
          </div>
        </div>
      </div>

      {/* Vertical Navigation Controls */}
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={() => goTo(index - 1)}
          disabled={index <= 0}
          className="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white backdrop-blur-xl transition hover:bg-white/15 disabled:opacity-30"
          title="Previous Track"
        >
          <ChevronUp size={22} />
        </button>
        <button
          type="button"
          onClick={() => goTo(index + 1)}
          disabled={index >= items.length - 1}
          className="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white backdrop-blur-xl transition hover:bg-white/15 disabled:opacity-30"
          title="Next Track"
        >
          <ChevronDown size={22} />
        </button>
      </div>
    </div>
  );
}
