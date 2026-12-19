'use client';

import { create } from 'zustand';
import { api } from '@/lib/api';
import { getAccessToken } from '@/lib/supabaseClient';

export type DashboardSectionId =
  | 'mood_chips'
  | 'quick_resume'
  | 'recently_played'
  | 'daily_mixes'
  | 'trending_now'
  | 'pinned_playlists'
  | 'discovery_radar'
  | 'mini_stats';

export type DashboardDensity = 'compact' | 'comfortable' | 'cozy';

export type DashboardMoodTheme =
  | 'adaptive'
  | 'midnight_neon'
  | 'warm_lofi'
  | 'minimal_focus'
  | 'emerald_pulse';

export type QuickMoodChipId =
  | 'all'
  | 'late_night'
  | 'workout'
  | 'focus'
  | 'commute'
  | 'bollywood_chill'
  | 'indie_vibes';

export interface DashboardSectionConfig {
  id: DashboardSectionId;
  label: string;
  visible: boolean;
}

export const DEFAULT_DASHBOARD_SECTIONS: DashboardSectionConfig[] = [
  { id: 'mood_chips', label: 'Mood & Activity', visible: true },
  { id: 'quick_resume', label: 'Quick Resume & Music Flow', visible: true },
  { id: 'recently_played', label: 'Recently Played', visible: true },
  { id: 'daily_mixes', label: 'Daily Vibe Mixes', visible: true },
  { id: 'trending_now', label: 'Trending & Quick Picks', visible: true },
  { id: 'pinned_playlists', label: 'Pinned & Speed Dial', visible: true },
  { id: 'discovery_radar', label: 'Discovery Radar', visible: true },
  { id: 'mini_stats', label: 'Listening Snapshot', visible: true },
];

export const DASHBOARD_MOOD_THEMES: Record<
  DashboardMoodTheme,
  {
    id: DashboardMoodTheme;
    label: string;
    accentHex: string;
    secondaryHex: string;
    bgStops: [string, string, string];
    glassClass: string;
    ambientStrength: number;
  }
> = {
  adaptive: {
    id: 'adaptive',
    label: 'Adaptive',
    accentHex: '#38BDF8',
    secondaryHex: '#A855F7',
    bgStops: ['#09090d', '#141421', '#09090d'],
    glassClass: 'bg-white/[0.045] border-white/12',
    ambientStrength: 1,
  },
  midnight_neon: {
    id: 'midnight_neon',
    label: 'Midnight Neon',
    accentHex: '#38BDF8',
    secondaryHex: '#F43F5E',
    bgStops: ['#060814', '#131633', '#160921'],
    glassClass: 'bg-sky-950/25 border-sky-400/20',
    ambientStrength: 1.15,
  },
  warm_lofi: {
    id: 'warm_lofi',
    label: 'Warm Lo-Fi',
    accentHex: '#F59E0B',
    secondaryHex: '#FB7185',
    bgStops: ['#140D0B', '#24171A', '#120C0F'],
    glassClass: 'bg-amber-950/20 border-amber-300/18',
    ambientStrength: 0.95,
  },
  minimal_focus: {
    id: 'minimal_focus',
    label: 'Minimal Focus',
    accentHex: '#E4E4E7',
    secondaryHex: '#71717A',
    bgStops: ['#09090B', '#111115', '#09090B'],
    glassClass: 'bg-white/[0.03] border-white/10',
    ambientStrength: 0.45,
  },
  emerald_pulse: {
    id: 'emerald_pulse',
    label: 'Emerald Pulse',
    accentHex: '#10B981',
    secondaryHex: '#14B8A6',
    bgStops: ['#07120E', '#0D221B', '#081417'],
    glassClass: 'bg-emerald-950/22 border-emerald-400/20',
    ambientStrength: 1.05,
  },
};

export const QUICK_MOOD_CHIPS: Array<{
  id: QuickMoodChipId;
  label: string;
  query: string;
}> = [
  { id: 'all', label: 'All', query: '' },
  { id: 'late_night', label: 'Late Night', query: 'Late night slowed reverb midnight vibes songs' },
  { id: 'workout', label: 'Workout', query: 'High energy workout gym pump hits' },
  { id: 'focus', label: 'Focus', query: 'Deep focus instrumental ambient lofi study beats' },
  { id: 'commute', label: 'Commute', query: 'Feel good drive highway roadtrip songs' },
  { id: 'bollywood_chill', label: 'Bollywood Chill', query: 'Bollywood chill acoustic unplugged Arijit Pritam' },
  { id: 'indie_vibes', label: 'Indie Vibes', query: 'Indian indie Prateek Kuhad Anuv Jain When Chai Met Toast' },
];

const STORAGE_KEY = 'auralis_dashboard_prefs_v1';

interface PersistedDashboardConfig {
  sections: DashboardSectionConfig[];
  density: DashboardDensity;
  moodTheme: DashboardMoodTheme;
  ambientMeshEnabled: boolean;
}

function mergeWithDefaultSections(raw?: DashboardSectionConfig[]): DashboardSectionConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_DASHBOARD_SECTIONS.map((s) => ({ ...s }));
  }
  const byDefault = new Map(DEFAULT_DASHBOARD_SECTIONS.map((s) => [s.id, s]));
  const seen = new Set<DashboardSectionId>();
  const result: DashboardSectionConfig[] = [];

  for (const item of raw) {
    if (!item || typeof item.id !== 'string' || !byDefault.has(item.id as DashboardSectionId)) {
      continue;
    }
    const id = item.id as DashboardSectionId;
    if (seen.has(id)) continue;
    seen.add(id);
    const def = byDefault.get(id)!;
    result.push({
      id,
      label: typeof item.label === 'string' && item.label.trim() ? item.label : def.label,
      visible: typeof item.visible === 'boolean' ? item.visible : def.visible,
    });
  }

  for (const def of DEFAULT_DASHBOARD_SECTIONS) {
    if (!seen.has(def.id)) {
      result.push({ ...def });
    }
  }
  return result;
}

function saveToLocal(cfg: PersistedDashboardConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

async function syncToSupabasePrefs(cfg: PersistedDashboardConfig): Promise<void> {
  const token = await getAccessToken();
  if (!token) return;
  try {
    const res = await api.preferences().catch(() => null);
    const prevFlowPrefs = res?.preferences?.music_flow_prefs ?? {};
    await api.updatePreferences({
      music_flow_prefs: {
        ...prevFlowPrefs,
        dashboard: cfg,
      },
    });
  } catch {
    // Degrade silently to localStorage if offline or column unavailable
  }
}

interface DashboardState {
  hydrated: boolean;
  editMode: boolean;
  sections: DashboardSectionConfig[];
  density: DashboardDensity;
  moodTheme: DashboardMoodTheme;
  ambientMeshEnabled: boolean;
  activeMoodChip: QuickMoodChipId;

  hydrateFromStorage: () => void;
  applyRemotePreferences: (musicFlowPrefs?: Record<string, unknown> | null) => void;
  toggleEditMode: (force?: boolean) => void;
  moveSection: (fromIndex: number, toIndex: number) => void;
  toggleSectionVisibility: (id: DashboardSectionId) => void;
  setDensity: (density: DashboardDensity) => void;
  setMoodTheme: (theme: DashboardMoodTheme) => void;
  toggleAmbientMesh: (force?: boolean) => void;
  setActiveMoodChip: (chip: QuickMoodChipId) => void;
  resetDashboard: () => void;
}

function persistSnapshot(get: () => DashboardState): void {
  const snapshot: PersistedDashboardConfig = {
    sections: get().sections,
    density: get().density,
    moodTheme: get().moodTheme,
    ambientMeshEnabled: get().ambientMeshEnabled,
  };
  saveToLocal(snapshot);
  void syncToSupabasePrefs(snapshot);
}

export const useDashboardStore = create<DashboardState>((set, get) => ({
  hydrated: false,
  editMode: false,
  sections: DEFAULT_DASHBOARD_SECTIONS.map((s) => ({ ...s })),
  density: 'comfortable',
  moodTheme: 'adaptive',
  ambientMeshEnabled: true,
  activeMoodChip: 'all',

  hydrateFromStorage: () => {
    if (typeof window === 'undefined' || get().hydrated) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedDashboardConfig>;
        set({
          hydrated: true,
          sections: mergeWithDefaultSections(parsed.sections),
          density:
            parsed.density === 'compact' ||
            parsed.density === 'comfortable' ||
            parsed.density === 'cozy'
              ? parsed.density
              : 'comfortable',
          moodTheme:
            parsed.moodTheme && parsed.moodTheme in DASHBOARD_MOOD_THEMES
              ? parsed.moodTheme
              : 'adaptive',
          ambientMeshEnabled:
            typeof parsed.ambientMeshEnabled === 'boolean' ? parsed.ambientMeshEnabled : true,
        });
        return;
      }
    } catch {
      // Ignore corrupt storage
    }
    set({ hydrated: true });
  },

  applyRemotePreferences: (musicFlowPrefs) => {
    if (!musicFlowPrefs || typeof musicFlowPrefs !== 'object') return;
    const remote = musicFlowPrefs.dashboard as Partial<PersistedDashboardConfig> | undefined;
    if (!remote || typeof remote !== 'object') return;

    const mergedSections = mergeWithDefaultSections(remote.sections);
    const nextCfg: PersistedDashboardConfig = {
      sections: mergedSections,
      density:
        remote.density === 'compact' ||
        remote.density === 'comfortable' ||
        remote.density === 'cozy'
          ? remote.density
          : get().density,
      moodTheme:
        remote.moodTheme && remote.moodTheme in DASHBOARD_MOOD_THEMES
          ? remote.moodTheme
          : get().moodTheme,
      ambientMeshEnabled:
        typeof remote.ambientMeshEnabled === 'boolean'
          ? remote.ambientMeshEnabled
          : get().ambientMeshEnabled,
    };
    set(nextCfg);
    saveToLocal(nextCfg);
  },

  toggleEditMode: (force) =>
    set((s) => ({
      editMode: typeof force === 'boolean' ? force : !s.editMode,
    })),

  moveSection: (fromIndex, toIndex) => {
    const curr = get().sections;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= curr.length ||
      toIndex >= curr.length
    ) {
      return;
    }
    const next = [...curr];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    set({ sections: next });
    persistSnapshot(get);
  },

  toggleSectionVisibility: (id) => {
    set((s) => ({
      sections: s.sections.map((sec) =>
        sec.id === id ? { ...sec, visible: !sec.visible } : sec,
      ),
    }));
    persistSnapshot(get);
  },

  setDensity: (density) => {
    set({ density });
    persistSnapshot(get);
  },

  setMoodTheme: (moodTheme) => {
    set({ moodTheme });
    persistSnapshot(get);
  },

  toggleAmbientMesh: (force) => {
    set((s) => ({
      ambientMeshEnabled: typeof force === 'boolean' ? force : !s.ambientMeshEnabled,
    }));
    persistSnapshot(get);
  },

  setActiveMoodChip: (activeMoodChip) => set({ activeMoodChip }),

  resetDashboard: () => {
    const defaults: PersistedDashboardConfig = {
      sections: DEFAULT_DASHBOARD_SECTIONS.map((s) => ({ ...s })),
      density: 'comfortable',
      moodTheme: 'adaptive',
      ambientMeshEnabled: true,
    };
    set(defaults);
    persistSnapshot(get);
  },
}));
