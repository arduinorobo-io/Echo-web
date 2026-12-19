'use client';

import { motion } from 'framer-motion';
import { MOOD_THEMES } from '@/lib/moodEngine';
import { DASHBOARD_MOOD_THEMES, useDashboardStore } from '@/store/useDashboardStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export function AmbientMeshLayer({
  variant = 'workspace',
}: {
  variant?: 'workspace' | 'cinema';
}) {
  const ambientMeshEnabled = useDashboardStore((s) => s.ambientMeshEnabled);
  const moodTheme = useDashboardStore((s) => s.moodTheme);
  const adaptivePalette = usePlayerStore((s) => s.adaptivePalette);
  const detectedMood = usePlayerStore((s) => s.detectedMood);
  const moodOverride = usePlayerStore((s) => s.moodOverride);

  if (!ambientMeshEnabled) return null;

  const effectiveMood = moodOverride ?? detectedMood;
  const preset = DASHBOARD_MOOD_THEMES[moodTheme];
  const moodBase = MOOD_THEMES[effectiveMood];

  const useDashOverride = moodTheme !== 'adaptive';
  const useCoverAdaptive = !useDashOverride && effectiveMood === 'adaptive' && adaptivePalette;

  const c1 = useDashOverride
    ? preset.accentHex
    : useCoverAdaptive
      ? adaptivePalette.accentHex
      : moodBase.accentHex;
  const c2 = useDashOverride
    ? preset.secondaryHex
    : useCoverAdaptive
      ? adaptivePalette.secondaryHex
      : moodBase.secondaryHex;
  const c3 = useDashOverride
    ? preset.bgStops[1]
    : useCoverAdaptive
      ? adaptivePalette.tertiaryHex
      : moodBase.particleColor;

  const opacity = variant === 'cinema' ? 0.36 * preset.ambientStrength : 0.16 * preset.ambientStrength;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      style={{ zIndex: variant === 'cinema' ? 0 : 1, opacity: Math.min(0.6, opacity) }}
    >
      <motion.div
        animate={{
          x: ['-4%', '5%', '-2%'],
          y: ['-3%', '4%', '-3%'],
          scale: [1, 1.08, 1],
        }}
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full blur-[110px] will-change-transform"
        style={{ backgroundColor: c1 }}
      />
      <motion.div
        animate={{
          x: ['4%', '-6%', '4%'],
          y: ['3%', '-4%', '3%'],
          scale: [1.05, 0.96, 1.05],
        }}
        transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -right-24 top-1/4 h-[380px] w-[380px] rounded-full blur-[120px] will-change-transform"
        style={{ backgroundColor: c2 }}
      />
      <motion.div
        animate={{
          x: ['-3%', '4%', '-3%'],
          y: ['5%', '-3%', '5%'],
          scale: [0.98, 1.06, 0.98],
        }}
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute bottom-0 left-1/3 h-[340px] w-[340px] rounded-full blur-[120px] will-change-transform"
        style={{ backgroundColor: c3 }}
      />
    </div>
  );
}
