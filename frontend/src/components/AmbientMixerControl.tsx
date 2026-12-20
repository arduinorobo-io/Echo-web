'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CloudRain, Coffee, Disc3, TrainFront, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AmbientLayerId } from '@/lib/ambientEngine';
import { AMBIENT_PRESETS, useAmbientStore } from '@/store/useAmbientStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export const AMBIENT_LAYERS: Array<{
  id: AmbientLayerId;
  label: string;
  icon: typeof CloudRain;
}> = [
  { id: 'rain', label: 'Rain', icon: CloudRain },
  { id: 'vinyl', label: 'Vinyl Crackle', icon: Disc3 },
  { id: 'cafe', label: 'Café Ambience', icon: Coffee },
  { id: 'train', label: 'Midnight Train', icon: TrainFront },
];

export function AmbientMixerControl({ size = 15 }: { size?: number }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const enabled = useAmbientStore((s) => s.enabled);
  const levels = useAmbientStore((s) => s.levels);
  const activePreset = useAmbientStore((s) => s.activePreset);
  const hydrateAmbient = useAmbientStore((s) => s.hydrateAmbient);
  const toggleMaster = useAmbientStore((s) => s.toggleMaster);
  const setLayerLevel = useAmbientStore((s) => s.setLayerLevel);
  const applyPreset = useAmbientStore((s) => s.applyPreset);

  const accentColor = usePlayerStore((s) => s.getAccentColor());
  const isAudible = enabled && Object.values(levels).some((v) => v > 0.01);

  useEffect(() => {
    hydrateAmbient();
  }, [hydrateAmbient]);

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

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Ambient Soundscape Mixer"
        className={`inline-flex items-center gap-1 rounded-full p-2 transition ${
          isAudible
            ? 'bg-white/15 text-white'
            : 'text-white/55 hover:bg-white/10 hover:text-white'
        }`}
        style={isAudible ? { color: accentColor } : undefined}
      >
        <CloudRain size={size} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="absolute right-0 bottom-11 z-50 w-72 rounded-3xl border border-white/15 bg-[#12131d]/95 p-4 shadow-2xl backdrop-blur-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Volume2 size={14} style={{ color: accentColor }} />
                <span>Ambient Soundscape</span>
              </div>
              <button
                type="button"
                onClick={() => toggleMaster()}
                aria-label="Toggle Ambient Soundscape"
                className={`h-5 w-9 rounded-full p-0.5 transition ${
                  enabled ? 'bg-emerald-400' : 'bg-white/20'
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    enabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="mb-3 flex flex-wrap gap-1.5">
              {AMBIENT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
                    activePreset === p.id && enabled
                      ? 'bg-white text-black'
                      : 'border border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/10'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Sliders */}
            <div className="space-y-2.5">
              {AMBIENT_LAYERS.map((layer) => {
                const Icon = layer.icon;
                const val = Math.round((levels[layer.id] ?? 0) * 100);
                return (
                  <div key={layer.id} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1.5 text-white/80">
                        <Icon size={12} style={{ color: val > 0 && enabled ? accentColor : undefined }} />
                        <span>{layer.label}</span>
                      </span>
                      <span className="tabular-nums text-white/45">{val}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={val}
                      onChange={(e) => setLayerLevel(layer.id, Number(e.target.value) / 100)}
                      aria-label={layer.label}
                      className="h-1 w-full cursor-pointer accent-white"
                    />
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
