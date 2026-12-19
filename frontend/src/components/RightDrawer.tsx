'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { ArrowDown, ArrowUp, GripVertical, ListMusic, Mic2, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatArtists, upgradeThumbnail } from '@/lib/types';
import { usePlayerStore } from '@/store/usePlayerStore';
import { SongActionMenu } from './SongActionMenu';
import { ActiveWaveBars } from './SongRow';

export function RightDrawer() {
  const rightDrawerTab = usePlayerStore((s) => s.rightDrawerTab);
  const setRightDrawerTab = usePlayerStore((s) => s.setRightDrawerTab);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const playTrack = usePlayerStore((s) => s.playTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const clearQueue = usePlayerStore((s) => s.clearQueue);
  const reorderQueue = usePlayerStore((s) => s.reorderQueue);

  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    const nowMs = currentTime * 1000;
    let active = -1;
    for (let i = 0; i < lyrics.lines.length; i += 1) {
      if (lyrics.lines[i].timeMs <= nowMs + 150) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (rightDrawerTab === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, rightDrawerTab]);

  const upcomingEntries = useMemo(() => {
    return queue
      .map((song, idx) => ({ song, idx }))
      .filter(({ idx }) => idx > currentIndex);
  }, [queue, currentIndex]);

  return (
    <AnimatePresence>
      {rightDrawerTab !== null && (
        <motion.aside
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 340, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className="hidden h-full shrink-0 overflow-hidden border-l border-white/10 bg-black/30 backdrop-blur-2xl lg:flex lg:flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
            <div className="flex items-center gap-1 rounded-2xl bg-white/[0.06] p-1">
              <button
                type="button"
                onClick={() => setRightDrawerTab('lyrics')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  rightDrawerTab === 'lyrics'
                    ? 'bg-white/15 text-white'
                    : 'text-white/55 hover:text-white/85'
                }`}
              >
                <Mic2 size={13} />
                <span>Lyrics</span>
              </button>
              <button
                type="button"
                onClick={() => setRightDrawerTab('queue')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  rightDrawerTab === 'queue'
                    ? 'bg-white/15 text-white'
                    : 'text-white/55 hover:text-white/85'
                }`}
              >
                <ListMusic size={13} />
                <span>Queue ({queue.length})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRightDrawerTab(null)}
              className="rounded-full p-1.5 text-white/50 transition hover:bg-white/10 hover:text-white"
              aria-label="Close panel"
            >
              <X size={16} />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {rightDrawerTab === 'lyrics' ? (
              !currentTrack ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-white/45">
                  <Mic2 size={28} className="mb-3 opacity-40" />
                  <p>Play any song to see live synced lyrics.</p>
                </div>
              ) : lyricsLoading ? (
                <div className="space-y-3 py-6">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-5 rounded-full bg-white/[0.06] animate-pulse"
                      style={{ width: `${62 + ((i * 19) % 32)}%` }}
                    />
                  ))}
                </div>
              ) : lyrics && lyrics.synced && lyrics.lines.length > 0 ? (
                <div className="space-y-3 pb-16">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-white/35">
                    Synced Lyrics • {lyrics.provider}
                  </div>
                  {lyrics.lines.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    const isPast = idx < activeLyricIndex;
                    return (
                      <button
                        key={`${line.timeMs}-${idx}`}
                        ref={isActive ? activeLineRef : undefined}
                        type="button"
                        onClick={() => seekTo(line.timeMs / 1000)}
                        className={`block w-full rounded-xl px-2.5 py-1.5 text-left transition-all duration-300 ${
                          isActive
                            ? 'bg-white/[0.07] text-lg font-semibold leading-snug text-white'
                            : isPast
                              ? 'text-sm font-medium text-white/35 hover:text-white/75'
                              : 'text-sm font-medium text-white/60 hover:text-white/95'
                        }`}
                        style={
                          isActive
                            ? {
                                textShadow: `0 0 22px ${accentColor}88`,
                                borderLeft: `2px solid ${accentColor}`,
                              }
                            : undefined
                        }
                      >
                        {line.text || '• • •'}
                      </button>
                    );
                  })}
                </div>
              ) : lyrics?.plainLyrics ? (
                <div className="space-y-2 pb-16">
                  <div className="mb-3 text-[10px] font-semibold uppercase tracking-widest text-white/35">
                    Plain Lyrics • {lyrics.provider}
                  </div>
                  <div className="space-y-1.5 text-sm leading-relaxed text-white/80">
                    {lyrics.plainLyrics.split(/\r?\n/).map((line, idx) => (
                      <p key={idx} className={line.trim() ? 'min-h-[1.2em]' : 'h-2.5'}>
                        {line}
                      </p>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-white/45">
                  <Mic2 size={28} className="mb-3 opacity-40" />
                  <p>No lyrics available for this track yet.</p>
                </div>
              )
            ) : queue.length === 0 && !currentTrack ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-sm text-white/45">
                <ListMusic size={28} className="mb-3 opacity-40" />
                <p>Your queue is empty.</p>
              </div>
            ) : (
              <div className="space-y-5 pb-12">
                {/* Active Track */}
                {currentTrack && (
                  <div className="space-y-2">
                    <div className="px-1 text-[10px] font-semibold uppercase tracking-widest text-white/40">
                      Now Playing
                    </div>
                    <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 p-2.5">
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white/10">
                        {currentTrack.thumbnail && (
                          <img
                            src={upgradeThumbnail(currentTrack.thumbnail, 120)}
                            alt={currentTrack.title}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-xs font-semibold"
                          style={{ color: accentColor }}
                        >
                          {currentTrack.title}
                        </div>
                        <div className="truncate text-[11px] text-white/55">
                          {formatArtists(currentTrack.artists)}
                        </div>
                      </div>
                      {isPlaying && <ActiveWaveBars accentColor={accentColor} />}
                      <SongActionMenu track={currentTrack} size={14} />
                    </div>
                  </div>
                )}

                {/* Up Next */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-white/40">
                      Up Next ({upcomingEntries.length})
                    </span>
                    {upcomingEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={clearQueue}
                        className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-white/60 transition hover:bg-white/15 hover:text-white"
                      >
                        Clear Queue
                      </button>
                    )}
                  </div>

                  {upcomingEntries.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                      No upcoming tracks queued. Use any song&apos;s 3-dot menu to add tracks!
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {upcomingEntries.map(({ song: item, idx }) => (
                        <div
                          key={`${item.id}-${idx}`}
                          draggable
                          onDragStart={() => setDragIdx(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIdx !== null && dragIdx !== idx) {
                              reorderQueue(dragIdx, idx);
                            }
                            setDragIdx(null);
                          }}
                          className="group flex items-center gap-1.5 rounded-2xl border border-transparent p-2 transition hover:bg-white/[0.06]"
                        >
                          <span className="cursor-grab text-white/30 group-hover:text-white/65">
                            <GripVertical size={13} />
                          </span>
                          <button
                            type="button"
                            onClick={() => void playTrack(item, queue, idx)}
                            className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/10"
                          >
                            {item.thumbnail && (
                              <img
                                src={upgradeThumbnail(item.thumbnail, 120)}
                                alt={item.title}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void playTrack(item, queue, idx)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate text-xs font-semibold text-white/90">
                              {item.title}
                            </div>
                            <div className="truncate text-[11px] text-white/50">
                              {formatArtists(item.artists)}
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                            {idx > currentIndex + 1 && (
                              <button
                                type="button"
                                onClick={() => reorderQueue(idx, idx - 1)}
                                className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
                                title="Move up"
                              >
                                <ArrowUp size={12} />
                              </button>
                            )}
                            {idx < queue.length - 1 && (
                              <button
                                type="button"
                                onClick={() => reorderQueue(idx, idx + 1)}
                                className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
                                title="Move down"
                              >
                                <ArrowDown size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => removeFromQueue(idx)}
                              className="rounded p-1 text-white/50 hover:bg-red-500/20 hover:text-red-300"
                              title="Remove from queue"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                          <SongActionMenu track={item} size={13} alwaysVisible={false} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
