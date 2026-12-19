'use client';

import { Repeat } from 'lucide-react';
import { usePlayerStore } from '@/store/usePlayerStore';

interface RepeatToggleButtonProps {
  size?: number;
  className?: string;
}

export function RepeatToggleButton({ size = 16, className = '' }: RepeatToggleButtonProps) {
  const repeatMode = usePlayerStore((s) => s.repeatMode);
  const cycleRepeatMode = usePlayerStore((s) => s.cycleRepeatMode);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const active = repeatMode !== 'off';
  const label =
    repeatMode === 'one'
      ? 'Repeat: Single Track (1)'
      : repeatMode === 'all'
        ? 'Repeat: Queue Loop'
        : 'Repeat: Off';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        cycleRepeatMode();
      }}
      title={label}
      aria-label={label}
      className={`relative inline-flex items-center justify-center rounded-full p-1.5 transition ${
        active ? 'bg-white/12' : 'hover:bg-white/10'
      } ${className}`}
      style={{
        color: active ? accentColor : 'rgba(255,255,255,0.55)',
        boxShadow: active ? `0 0 12px ${accentColor}33` : undefined,
      }}
    >
      <Repeat size={size} />
      {repeatMode === 'one' && (
        <span
          className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full px-0.5 text-[9px] font-extrabold leading-none text-black shadow"
          style={{ backgroundColor: accentColor }}
        >
          1
        </span>
      )}
    </button>
  );
}
