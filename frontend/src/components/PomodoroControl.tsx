'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePlayerStore } from '@/store/usePlayerStore';
import { usePomodoroStore, type PomodoroPresetId } from '@/store/usePomodoroStore';

export function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function PomodoroControl({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const preset = usePomodoroStore((s) => s.preset);
  const focusMinutes = usePomodoroStore((s) => s.focusMinutes);
  const breakMinutes = usePomodoroStore((s) => s.breakMinutes);
  const phase = usePomodoroStore((s) => s.phase);
  const running = usePomodoroStore((s) => s.running);
  const remainingSec = usePomodoroStore((s) => s.remainingSec);
  const pauseMusicOnBreak = usePomodoroStore((s) => s.pauseMusicOnBreak);
  const completedSessions = usePomodoroStore((s) => s.completedSessions);

  const setPreset = usePomodoroStore((s) => s.setPreset);
  const setCustomMinutes = usePomodoroStore((s) => s.setCustomMinutes);
  const togglePauseMusicOnBreak = usePomodoroStore((s) => s.togglePauseMusicOnBreak);
  const toggleRunning = usePomodoroStore((s) => s.toggleRunning);
  const resetTimer = usePomodoroStore((s) => s.resetTimer);

  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [customFocusInput, setCustomFocusInput] = useState(String(focusMinutes));
  const [customBreakInput, setCustomBreakInput] = useState(String(breakMinutes));

  useEffect(() => {
    setCustomFocusInput(String(focusMinutes));
    setCustomBreakInput(String(breakMinutes));
  }, [focusMinutes, breakMinutes]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [open]);

  const totalPhaseSec = (phase === 'focus' ? focusMinutes : breakMinutes) * 60;
  const pct = totalPhaseSec > 0 ? (remainingSec / totalPhaseSec) : 1;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Pomodoro Radio"
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition ${
          running
            ? 'border-white/25 bg-white/15 text-white'
            : 'border-white/12 bg-white/[0.05] text-white/75 hover:bg-white/10 hover:text-white'
        }`}
      >
        <Timer size={compact ? 13 : 14} style={running ? { color: accentColor } : undefined} />
        {(running || !compact) && (
          <span className="tabular-nums text-[11px]">{formatMmSs(remainingSec)}</span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="absolute right-0 top-11 z-50 w-72 rounded-3xl border border-white/15 bg-[#12131d]/95 p-4 shadow-2xl backdrop-blur-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white">Pomodoro Radio</div>
                <div className="text-[10px] text-white/50">
                  {phase === 'focus' ? 'Deep Focus' : 'Recharge Break'} • {completedSessions} completed
                </div>
              </div>
              <span
                className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase text-black"
                style={{ backgroundColor: phase === 'focus' ? accentColor : '#34d399' }}
              >
                {phase}
              </span>
            </div>

            {/* Circular Countdown Ring */}
            <div className="my-3 flex items-center justify-center">
              <div className="relative flex h-24 w-24 items-center justify-center">
                <svg className="-rotate-90 h-full w-full" viewBox="0 0 96 96">
                  <circle
                    cx="48"
                    cy="48"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.1)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r={radius}
                    fill="none"
                    stroke={phase === 'focus' ? accentColor : '#34d399'}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - pct)}
                    style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                  />
                </svg>
                <div className="absolute text-center">
                  <div className="text-lg font-extrabold tabular-nums text-white">
                    {formatMmSs(remainingSec)}
                  </div>
                </div>
              </div>
            </div>

            {/* Play / Pause & Reset */}
            <div className="mb-3 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={toggleRunning}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold text-black shadow"
                style={{ backgroundColor: accentColor }}
              >
                {running ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
                <span>{running ? 'Pause' : 'Start Focus'}</span>
              </button>
              <button
                type="button"
                onClick={resetTimer}
                title="Reset Timer"
                className="rounded-full border border-white/12 bg-white/[0.06] p-2 text-white/75 hover:bg-white/12 hover:text-white"
              >
                <RotateCcw size={14} />
              </button>
            </div>

            {/* Presets */}
            <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-2xl bg-white/[0.05] p-1 text-[11px]">
              {(
                [
                  { id: '25_5', label: '25/5 Focus' },
                  { id: '50_10', label: '50/10 Deep' },
                  { id: 'custom', label: 'Custom' },
                ] as Array<{ id: PomodoroPresetId; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPreset(item.id)}
                  className={`rounded-xl py-1 font-semibold transition ${
                    preset === item.id ? 'bg-white text-black' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {preset === 'custom' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setCustomMinutes(Number(customFocusInput), Number(customBreakInput));
                }}
                className="mb-2.5 flex items-center gap-1.5 text-[11px]"
              >
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={customFocusInput}
                  onChange={(e) => setCustomFocusInput(e.target.value)}
                  className="w-16 rounded-xl border border-white/12 bg-black/30 px-2 py-1 text-center text-white outline-none"
                  aria-label="Focus minutes"
                />
                <span className="text-white/45">/</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={customBreakInput}
                  onChange={(e) => setCustomBreakInput(e.target.value)}
                  className="w-14 rounded-xl border border-white/12 bg-black/30 px-2 py-1 text-center text-white outline-none"
                  aria-label="Break minutes"
                />
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-white/15 py-1 font-semibold text-white hover:bg-white/25"
                >
                  Set
                </button>
              </form>
            )}

            <label className="flex cursor-pointer items-center justify-between pt-1 text-[11px] text-white/70">
              <span>Pause music during breaks</span>
              <input
                type="checkbox"
                checked={pauseMusicOnBreak}
                onChange={togglePauseMusicOnBreak}
                className="h-3.5 w-3.5 accent-white"
              />
            </label>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
