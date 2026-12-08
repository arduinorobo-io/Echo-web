'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles, Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MOOD_THEMES } from '@/lib/moodEngine';
import type { AnimationIntensity, MoodType } from '@/lib/types';
import { usePlayerStore } from '@/store/usePlayerStore';

const ALL_MOODS: MoodType[] = [
  'romantic',
  'sad',
  'chill',
  'energetic',
  'dreamy',
  'peaceful',
  'adaptive',
];

const INTENSITIES: Array<{ id: AnimationIntensity; label: string }> = [
  { id: 'full', label: 'Full' },
  { id: 'subtle', label: 'Subtle' },
  { id: 'off', label: 'Off' },
];

export function MoodPill({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const detectedMood = usePlayerStore((s) => s.detectedMood);
  const moodOverride = usePlayerStore((s) => s.moodOverride);
  const animationIntensity = usePlayerStore((s) => s.animationIntensity);
  const adaptivePalette = usePlayerStore((s) => s.adaptivePalette);
  const setMoodOverride = usePlayerStore((s) => s.setMoodOverride);
  const setAnimationIntensity = usePlayerStore((s) => s.setAnimationIntensity);

  const activeMood = moodOverride ?? detectedMood;
  const theme = MOOD_THEMES[activeMood];
  const dotColor =
    activeMood === 'adaptive' && adaptivePalette ? adaptivePalette.accentHex : theme.accentHex;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur-xl transition hover:bg-white/[0.11]"
        title="Emotional Mood Theme & Backdrop Controls"
      >
        <span
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: dotColor, boxShadow: `0 0 10px ${dotColor}` }}
        />
        <span>{compact ? theme.shortLabel : theme.label}</span>
        {moodOverride === null && (
          <span className="text-[10px] uppercase tracking-wider text-white/45">Auto</span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            className="absolute bottom-full right-0 mb-3 w-72 rounded-3xl border border-white/15 bg-[#121218]/90 p-4 shadow-2xl backdrop-blur-2xl z-50"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
                <Sparkles size={13} style={{ color: dotColor }} />
                <span>Mood Atmosphere</span>
              </div>
              <button
                type="button"
                onClick={() => setMoodOverride(null)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  moodOverride === null
                    ? 'bg-white text-black'
                    : 'bg-white/10 text-white/70 hover:bg-white/20'
                }`}
              >
                Auto ({MOOD_THEMES[detectedMood].shortLabel})
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 mb-4">
              {ALL_MOODS.map((m) => {
                const t = MOOD_THEMES[m];
                const isSelected = activeMood === m && moodOverride !== null;
                const isEffective = activeMood === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMoodOverride(m)}
                    className={`flex items-center justify-between rounded-2xl border px-3 py-2 text-left text-xs transition ${
                      isSelected
                        ? 'border-white/30 bg-white/15 text-white'
                        : isEffective
                          ? 'border-white/20 bg-white/[0.08] text-white/90'
                          : 'border-white/5 bg-white/[0.03] text-white/70 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: t.accentHex }}
                      />
                      <span className="truncate">{t.shortLabel}</span>
                    </span>
                    {isEffective && <Check size={12} className="shrink-0 text-white/80" />}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-white/10 pt-3">
              <div className="mb-2 text-[11px] font-medium text-white/50">Backdrop Motion</div>
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white/[0.04] p-1">
                {INTENSITIES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAnimationIntensity(opt.id)}
                    className={`rounded-xl py-1.5 text-xs font-medium transition ${
                      animationIntensity === opt.id
                        ? 'bg-white/20 text-white shadow-sm'
                        : 'text-white/55 hover:text-white/85'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
