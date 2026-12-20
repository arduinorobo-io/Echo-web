'use client';

import { create } from 'zustand';
import { syncAmbientLevels, type AmbientLayerId } from '@/lib/ambientEngine';

export type AmbientPresetId =
  | 'late_night_rain'
  | 'lofi_vinyl'
  | 'study_cafe'
  | 'night_train';

export const AMBIENT_PRESETS: Array<{
  id: AmbientPresetId;
  label: string;
  levels: Record<AmbientLayerId, number>;
}> = [
  {
    id: 'late_night_rain',
    label: 'Late Night Rain',
    levels: { rain: 0.72, vinyl: 0.18, cafe: 0, train: 0 },
  },
  {
    id: 'lofi_vinyl',
    label: 'Lo-Fi Vinyl',
    levels: { rain: 0.15, vinyl: 0.65, cafe: 0, train: 0 },
  },
  {
    id: 'study_cafe',
    label: 'Study Café',
    levels: { rain: 0.25, vinyl: 0.1, cafe: 0.68, train: 0 },
  },
  {
    id: 'night_train',
    label: 'Midnight Train',
    levels: { rain: 0.35, vinyl: 0, cafe: 0, train: 0.7 },
  },
];

const AMBIENT_STORAGE_KEY = 'auralis_ambient_soundscape_v1';

interface AmbientState {
  hydrated: boolean;
  enabled: boolean;
  levels: Record<AmbientLayerId, number>;
  activePreset: AmbientPresetId | null;

  hydrateAmbient: () => void;
  toggleMaster: (force?: boolean) => void;
  setLayerLevel: (layer: AmbientLayerId, value: number) => void;
  applyPreset: (presetId: AmbientPresetId) => void;
}

const DEFAULT_LEVELS: Record<AmbientLayerId, number> = {
  rain: 0.55,
  vinyl: 0.25,
  cafe: 0,
  train: 0,
};

function persistAmbient(enabled: boolean, levels: Record<AmbientLayerId, number>, preset: AmbientPresetId | null) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AMBIENT_STORAGE_KEY,
      JSON.stringify({ enabled, levels, activePreset: preset }),
    );
  } catch {
    // ignore
  }
}

export const useAmbientStore = create<AmbientState>((set, get) => ({
  hydrated: false,
  enabled: false,
  levels: { ...DEFAULT_LEVELS },
  activePreset: null,

  hydrateAmbient: () => {
    if (typeof window === 'undefined' || get().hydrated) return;
    try {
      const raw = window.localStorage.getItem(AMBIENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          enabled?: boolean;
          levels?: Partial<Record<AmbientLayerId, number>>;
          activePreset?: AmbientPresetId | null;
        };
        const levels: Record<AmbientLayerId, number> = {
          rain: typeof parsed.levels?.rain === 'number' ? parsed.levels.rain : DEFAULT_LEVELS.rain,
          vinyl: typeof parsed.levels?.vinyl === 'number' ? parsed.levels.vinyl : DEFAULT_LEVELS.vinyl,
          cafe: typeof parsed.levels?.cafe === 'number' ? parsed.levels.cafe : DEFAULT_LEVELS.cafe,
          train: typeof parsed.levels?.train === 'number' ? parsed.levels.train : DEFAULT_LEVELS.train,
        };
        set({
          hydrated: true,
          enabled: Boolean(parsed.enabled),
          levels,
          activePreset: parsed.activePreset ?? null,
        });
        return;
      }
    } catch {
      // ignore
    }
    set({ hydrated: true });
  },

  toggleMaster: (force) => {
    const next = typeof force === 'boolean' ? force : !get().enabled;
    const levels = get().levels;
    set({ enabled: next });
    syncAmbientLevels(next, levels);
    persistAmbient(next, levels, get().activePreset);
  },

  setLayerLevel: (layer, value) => {
    const clamped = Math.max(0, Math.min(1, value));
    const nextLevels = { ...get().levels, [layer]: clamped };
    const shouldEnable = clamped > 0 ? true : get().enabled;
    set({ levels: nextLevels, enabled: shouldEnable, activePreset: null });
    syncAmbientLevels(shouldEnable, nextLevels);
    persistAmbient(shouldEnable, nextLevels, null);
  },

  applyPreset: (presetId) => {
    const preset = AMBIENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const nextLevels = { ...preset.levels };
    set({ enabled: true, levels: nextLevels, activePreset: presetId });
    syncAmbientLevels(true, nextLevels);
    persistAmbient(true, nextLevels, presetId);
  },
}));
