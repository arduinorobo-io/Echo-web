'use client';

import { Moon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDuration } from '@/lib/types';
import { usePlayerStore, type SleepTimerPreset } from '@/store/usePlayerStore';

const TIMER_OPTIONS: Array<{ id: SleepTimerPreset; label: string }> = [
  { id: '15m', label: '15 minutes' },
  { id: '30m', label: '30 minutes' },
  { id: '45m', label: '45 minutes' },
  { id: '60m', label: '60 minutes' },
  { id: 'end_of_track', label: 'End of Current Track' },
  { id: 'off', label: 'Off' },
];

export function SleepTimerControl({ size = 15 }: { size?: number }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const preset = usePlayerStore((s) => s.sleepTimerPreset);
  const remainingSec = usePlayerStore((s) => s.sleepTimerRemainingSec);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const active = preset !== 'off';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (open) {
      setOpen(false);
      return;
    }
    if (triggerRef.current && typeof window !== 'undefined') {
      const rect = triggerRef.current.getBoundingClientRect();
      const width = 215;
      const height = 245;
      const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
      const fitsAbove = rect.top > height + 16;
      const top = fitsAbove ? rect.top - height - 8 : Math.min(window.innerHeight - height - 12, rect.bottom + 8);
      setCoords({ top, left });
    }
    setOpen(true);
  };

  const badgeText =
    preset === 'end_of_track'
      ? '1T'
      : remainingSec !== null
        ? formatDuration(remainingSec)
        : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        title={active ? `Sleep timer active (${badgeText ?? preset})` : 'Sleep Timer'}
        aria-label="Sleep Timer"
        className={`relative inline-flex items-center gap-1 rounded-full p-1.5 transition ${
          active ? 'bg-white/12 px-2' : 'text-white/55 hover:bg-white/10 hover:text-white'
        }`}
        style={active ? { color: accentColor } : undefined}
      >
        <Moon size={size} />
        {active && badgeText && (
          <span className="text-[10px] font-bold tabular-nums leading-none">{badgeText}</span>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div onClick={() => setOpen(false)} className="fixed inset-0 z-[75]">
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ top: coords.top, left: coords.left }}
              className="fixed w-[215px] rounded-2xl border border-white/15 bg-[#13141f]/95 p-2 shadow-2xl backdrop-blur-2xl"
            >
              <div className="mb-1.5 px-2.5 pt-1 text-[10px] font-semibold uppercase tracking-widest text-white/45">
                Sleep Timer
              </div>
              <div className="space-y-0.5">
                {TIMER_OPTIONS.map((opt) => {
                  const selected = preset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSleepTimer(opt.id);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-medium transition ${
                        selected ? 'bg-white/15 text-white' : 'text-white/80 hover:bg-white/10'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {selected && (
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: accentColor }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
