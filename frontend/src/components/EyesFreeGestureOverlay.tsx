'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Heart, Pause, Play, SkipBack, SkipForward, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatArtists, upgradeThumbnail } from '@/lib/types';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

const GESTURE_HINT_SEEN_KEY = 'auralis_gesture_hints_seen_v1';

interface FlashState {
  id: number;
  kind: 'play' | 'pause' | 'next' | 'prev' | 'like' | 'volume';
  label: string;
}

export function EyesFreeGestureOverlay() {
  const open = usePlayerStore((s) => s.gestureModeOpen);
  const setOpen = usePlayerStore((s) => s.setGestureModeOpen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const setVolume = usePlayerStore((s) => s.setVolume);

  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const [flash, setFlash] = useState<FlashState | null>(null);
  const [showOnboardingHint, setShowOnboardingHint] = useState(false);

  const pointerStartRef = useRef<{ x: number; y: number; vol: number; time: number } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const lastTapAtRef = useRef<number>(0);
  const movedRef = useRef(false);
  const handledHoldRef = useRef(false);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    try {
      const seen = window.localStorage.getItem(GESTURE_HINT_SEEN_KEY);
      if (!seen) {
        setShowOnboardingHint(true);
        window.localStorage.setItem(GESTURE_HINT_SEEN_KEY, '1');
      } else {
        setShowOnboardingHint(false);
      }
    } catch {
      setShowOnboardingHint(false);
    }

    return () => {
      document.body.style.overflow = prev;
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, [open]);

  const triggerFlash = (kind: FlashState['kind'], label: string) => {
    const id = Date.now();
    setFlash({ id, kind, label });
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        setFlash((curr) => (curr?.id === id ? null : curr));
      }, 650);
    }
  };

  const clearHold = () => {
    if (holdTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;

    movedRef.current = false;
    handledHoldRef.current = false;
    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      vol: usePlayerStore.getState().volume,
      time: Date.now(),
    };

    clearHold();
    holdTimerRef.current = window.setTimeout(() => {
      if (!movedRef.current) {
        handledHoldRef.current = true;
        setOpen(false);
      }
    }, 700);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      movedRef.current = true;
      clearHold();
    }

    // Live vertical swipe volume control
    if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) {
      const deltaVol = -dy / 260;
      const nextVol = Math.max(0, Math.min(1, start.vol + deltaVol));
      setVolume(nextVol);
      triggerFlash('volume', `${Math.round(nextVol * 100)}%`);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    clearHold();
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start || handledHoldRef.current) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Horizontal swipe Left / Right -> Next / Prev track
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) {
        triggerFlash('next', 'Next Track');
        void nextTrack();
      } else {
        triggerFlash('prev', 'Previous Track');
        void prevTrack();
      }
      return;
    }

    if (movedRef.current) return;

    // Tap vs Double-Tap recognition
    const now = Date.now();
    if (now - lastTapAtRef.current < 260) {
      lastTapAtRef.current = 0;
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      if (currentTrack) {
        triggerFlash('like', 'Toggled Like');
        void toggleLike(currentTrack);
      }
      return;
    }

    lastTapAtRef.current = now;
    tapTimerRef.current = window.setTimeout(() => {
      tapTimerRef.current = null;
      lastTapAtRef.current = 0;
      const playing = usePlayerStore.getState().isPlaying;
      togglePlay();
      triggerFlash(playing ? 'pause' : 'play', playing ? 'Paused' : 'Playing');
    }, 260);
  };

  return (
    <AnimatePresence>
      {open && currentTrack && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={clearHold}
          className="fixed inset-0 z-[85] flex flex-col justify-between overflow-hidden bg-[#020205] p-6 text-white select-none touch-none sm:p-10"
        >
          {/* Dimmed Ambient Album Aura */}
          {currentTrack.thumbnail && (
            <img
              src={upgradeThumbnail(currentTrack.thumbnail, 400)}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-15 blur-3xl"
            />
          )}

          {/* Top Bar */}
          <div className="relative z-10 flex items-center justify-between">
            <span className="rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-white/60">
              Eyes-Free Mode
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.08] px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <X size={14} />
              <span>Exit</span>
            </button>
          </div>

          {/* Center Track Display & Gesture Flash */}
          <div className="relative z-10 mx-auto flex max-w-xl flex-col items-center text-center">
            <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full border border-white/10 bg-white/[0.04]">
              <AnimatePresence mode="wait">
                {flash ? (
                  <motion.div
                    key={flash.id}
                    initial={{ scale: 0.7, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 1.15, opacity: 0 }}
                    className="flex flex-col items-center gap-1"
                  >
                    {flash.kind === 'play' && <Play size={34} fill="currentColor" style={{ color: accentColor }} />}
                    {flash.kind === 'pause' && <Pause size={34} fill="currentColor" style={{ color: accentColor }} />}
                    {flash.kind === 'next' && <SkipForward size={34} fill="currentColor" style={{ color: accentColor }} />}
                    {flash.kind === 'prev' && <SkipBack size={34} fill="currentColor" style={{ color: accentColor }} />}
                    {flash.kind === 'like' && <Heart size={34} fill="currentColor" className="text-rose-400" />}
                    {flash.kind === 'volume' && <Volume2 size={32} style={{ color: accentColor }} />}
                    <span className="text-[11px] font-bold text-white/85">{flash.label}</span>
                  </motion.div>
                ) : (
                  <motion.div
                    key="idle-wave"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex items-end gap-1.5 h-8"
                  >
                    {[0.4, 0.85, 1, 0.7, 0.45].map((scale, i) => (
                      <motion.span
                        key={i}
                        className="w-1.5 rounded-full"
                        style={{ backgroundColor: accentColor }}
                        animate={
                          isPlaying
                            ? { height: [`${scale * 35}%`, `${scale * 100}%`, `${scale * 40}%`] }
                            : { height: '25%' }
                        }
                        transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.14 }}
                      />
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <h1 className="line-clamp-2 text-3xl font-black tracking-tight text-white sm:text-4xl">
              {currentTrack.title}
            </h1>
            <p className="mt-2 text-base font-medium text-white/55">
              {formatArtists(currentTrack.artists)}
            </p>
            <div className="mt-4 text-xs tabular-nums text-white/40">
              Volume {Math.round(volume * 100)}% • {isPlaying ? 'Playing' : 'Paused'}
            </div>
          </div>

          {/* Subtle Gesture Guide */}
          <div className="relative z-10 text-center">
            <div
              className={`mx-auto inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[11px] transition ${
                showOnboardingHint ? 'text-white/85' : 'text-white/45'
              }`}
            >
              <span>Tap: Play/Pause</span>
              <span>•</span>
              <span>Swipe ←/→: Skip</span>
              <span>•</span>
              <span>Swipe ↑/↓: Volume</span>
              <span>•</span>
              <span>Double-Tap: Like</span>
              <span>•</span>
              <span>Hold 0.7s: Exit</span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
