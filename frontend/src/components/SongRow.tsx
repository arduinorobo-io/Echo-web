'use client';

import { motion } from 'framer-motion';
import { ListPlus, Pause, Play, Plus } from 'lucide-react';
import Link from 'next/link';
import { formatArtists, formatDuration, upgradeThumbnail, type SongItem } from '@/lib/types';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { HeartBurstButton } from './HeartBurstButton';
import { OfflineDownloadButton } from './OfflineDownloadButton';

interface SongRowProps {
  song: SongItem;
  index?: number;
  queue?: SongItem[];
  showIndex?: boolean;
  onRightAction?: React.ReactNode;
}

export function ActiveWaveBars({ accentColor }: { accentColor: string }) {
  return (
    <span className="inline-flex h-3.5 items-end gap-[2px]" aria-hidden="true">
      {[0, 0.15, 0.3].map((delay, idx) => (
        <motion.span
          key={idx}
          className="w-[2.5px] rounded-full"
          style={{ backgroundColor: accentColor }}
          animate={{ height: ['25%', '100%', '40%', '85%', '25%'] }}
          transition={{
            duration: 1.05,
            repeat: Infinity,
            delay,
            ease: 'easeInOut',
          }}
        />
      ))}
    </span>
  );
}

export function SongRow({ song, index, queue, showIndex = true }: SongRowProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const isCurrent = currentTrack?.id === song.id;
  const isLiked = likedIds.has(song.id);

  const handlePlay = () => {
    if (isCurrent) {
      togglePlay();
    } else {
      void playTrack(song, queue ?? [song], index ?? 0);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min((index ?? 0) * 0.02, 0.28) }}
      onDoubleClick={handlePlay}
      className={`group flex items-center gap-3.5 rounded-2xl px-3 py-2 transition-all ${
        isCurrent
          ? 'bg-white/[0.11] border border-white/15 shadow-lg'
          : 'border border-transparent hover:bg-white/[0.06]'
      }`}
    >
      {showIndex && (
        <div className="w-6 shrink-0 text-center text-xs font-medium text-white/45">
          {isCurrent && isPlaying ? (
            <ActiveWaveBars accentColor={accentColor} />
          ) : (
            <>
              <span className="group-hover:hidden">{(index ?? 0) + 1}</span>
              <button
                type="button"
                onClick={handlePlay}
                className="hidden group-hover:inline-flex items-center justify-center text-white"
                aria-label={`Play ${song.title}`}
              >
                {isCurrent && isPlaying ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
              </button>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={handlePlay}
        className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/10"
      >
        {song.thumbnail ? (
          <img
            src={upgradeThumbnail(song.thumbnail, 160)}
            alt={song.title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-white/40">♪</div>
        )}
        {!showIndex && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
            {isCurrent && isPlaying ? (
              <Pause size={16} className="text-white" />
            ) : (
              <Play size={16} className="text-white" fill="currentColor" />
            )}
          </div>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={handlePlay}
          className="block w-full truncate text-left text-sm font-medium transition"
          style={{ color: isCurrent ? accentColor : 'rgba(255,255,255,0.95)' }}
        >
          {song.title}
        </button>
        <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-white/55">
          {song.explicit && (
            <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-white/15 text-[9px] font-bold text-white/80">
              E
            </span>
          )}
          <span className="truncate">
            {song.artists.map((a, idx) => (
              <span key={`${a.name}-${idx}`}>
                {idx > 0 && ', '}
                {a.id ? (
                  <Link href={`/artist/${encodeURIComponent(a.id)}`} className="hover:text-white hover:underline">
                    {a.name}
                  </Link>
                ) : (
                  a.name
                )}
              </span>
            ))}
          </span>
        </div>
      </div>

      {song.album?.id && (
        <Link
          href={`/album/${encodeURIComponent(song.album.id)}`}
          className="hidden max-w-[180px] truncate text-xs text-white/45 hover:text-white/80 md:block"
        >
          {song.album.name}
        </Link>
      )}

      <div className="flex items-center gap-1">
        <HeartBurstButton
          liked={isLiked}
          accentColor={accentColor}
          size={15}
          onClick={(e) => {
            e.stopPropagation();
            void toggleLike(song);
          }}
        />
        <span className="opacity-0 transition group-hover:opacity-100">
          <OfflineDownloadButton song={song} size={14} />
        </span>
        <button
          type="button"
          onClick={() => addToQueue(song)}
          title="Add to queue"
          className="rounded-full p-1.5 text-white/45 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100"
        >
          <ListPlus size={15} />
        </button>
        <span className="w-11 text-right text-xs tabular-nums text-white/45">
          {formatDuration(song.duration)}
        </span>
      </div>
    </motion.div>
  );
}

export function SongCard({
  song,
  index,
  queue,
}: {
  song: SongItem;
  index?: number;
  queue?: SongItem[];
}) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const isCurrent = currentTrack?.id === song.id;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: Math.min((index ?? 0) * 0.03, 0.32) }}
      whileHover={{ y: -3 }}
      className="group relative flex flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-xl transition-colors hover:border-white/20 hover:bg-white/[0.08]"
    >
      <div
        onClick={() => {
          if (isCurrent) togglePlay();
          else void playTrack(song, queue ?? [song], index ?? 0);
        }}
        className="relative aspect-square w-full cursor-pointer overflow-hidden rounded-2xl bg-white/10"
      >
        {song.thumbnail ? (
          <img
            src={upgradeThumbnail(song.thumbnail, 400)}
            alt={song.title}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-2xl text-white/30">♪</div>
        )}
        <div
          className={`absolute inset-0 flex items-end justify-end bg-gradient-to-t from-black/60 via-transparent to-transparent p-2.5 transition-opacity ${
            isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <span
            className="flex h-10 w-10 items-center justify-center rounded-full text-white shadow-xl backdrop-blur-md transition transform group-hover:scale-105"
            style={{ backgroundColor: accentColor }}
          >
            {isCurrent && isPlaying ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" className="ml-0.5" />
            )}
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div
            className="truncate text-sm font-semibold"
            style={{ color: isCurrent ? accentColor : 'rgba(255,255,255,0.94)' }}
          >
            {song.title}
          </div>
          <div className="mt-0.5 truncate text-xs text-white/55">{formatArtists(song.artists)}</div>
        </div>
        <button
          type="button"
          onClick={() => addToQueue(song)}
          title="Add to queue"
          className="mt-0.5 shrink-0 rounded-full p-1 text-white/40 transition hover:bg-white/10 hover:text-white"
        >
          <Plus size={14} />
        </button>
      </div>
    </motion.div>
  );
}
