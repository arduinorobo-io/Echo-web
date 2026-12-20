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
  | 'mini_stats'
  | 'lyric_quote'
  | 'ambient_mixer'
  | 'pomodoro_radio';

export type DashboardBreakpoint = 'lg' | 'md' | 'sm' | 'xs';
export type DashboardDensity = 'compact' | 'comfortable' | 'cozy';
export type TabSizePreset = 'sm' | 'md' | 'lg' | 'xl';
export type CardScalePreset = 'sm' | 'md' | 'lg';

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

export interface WidgetLayoutItem {
  i: DashboardSectionId;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
}

export type DashboardLayouts = Record<DashboardBreakpoint, WidgetLayoutItem[]>;

export interface DashboardWidgetMeta {
  id: DashboardSectionId;
  label: string;
  description: string;
}

export const DASHBOARD_WIDGET_CATALOG: DashboardWidgetMeta[] = [
  { id: 'mood_chips', label: 'Mood & Activity', description: 'Quick filter pills & live mood mix' },
  { id: 'quick_resume', label: 'Quick Resume & Flow', description: 'Hero launcher & Music Flow card' },
  { id: 'recently_played', label: 'Recently Played', description: 'Your recent track rotation' },
  { id: 'daily_mixes', label: 'Daily Vibe Mixes', description: 'Clustered taste playlists' },
  { id: 'trending_now', label: 'Trending & Quick Picks', description: 'Charts & personalized quick picks' },
  { id: 'pinned_playlists', label: 'Pinned & Speed Dial', description: 'Speed dial & personal playlists' },
  { id: 'discovery_radar', label: 'Discovery Radar', description: 'Fresh acoustic & Spotify bridge picks' },
  { id: 'mini_stats', label: 'Listening Snapshot', description: 'Listen time & top artist tile' },
  { id: 'lyric_quote', label: 'Lyric Highlights', description: 'Rotating saved lyric quote card' },
  { id: 'ambient_mixer', label: 'Ambient Soundscape', description: 'Rain, vinyl, café & midnight train mixer' },
  { id: 'pomodoro_radio', label: 'Pomodoro Radio', description: 'Focus sprint timer synced to chill beats' },
];

export const DEFAULT_ACTIVE_WIDGETS: DashboardSectionId[] = [
  'mood_chips',
  'quick_resume',
  'ambient_mixer',
  'pomodoro_radio',
  'lyric_quote',
  'mini_stats',
  'recently_played',
  'daily_mixes',
  'trending_now',
  'pinned_playlists',
  'discovery_radar',
];

export const DEFAULT_DASHBOARD_LAYOUTS: DashboardLayouts = {
  lg: [
    { i: 'mood_chips', x: 0, y: 0, w: 12, h: 2, minW: 3, minH: 2 },
    { i: 'quick_resume', x: 0, y: 2, w: 8, h: 5, minW: 3, minH: 3 },
    { i: 'ambient_mixer', x: 8, y: 2, w: 4, h: 3, minW: 2, minH: 2 },
    { i: 'pomodoro_radio', x: 8, y: 5, w: 4, h: 2, minW: 2, minH: 2 },
    { i: 'lyric_quote', x: 0, y: 7, w: 4, h: 3, minW: 2, minH: 2 },
    { i: 'mini_stats', x: 4, y: 7, w: 4, h: 3, minW: 2, minH: 2 },
    { i: 'recently_played', x: 8, y: 7, w: 4, h: 3, minW: 3, minH: 2 },
    { i: 'daily_mixes', x: 0, y: 10, w: 12, h: 4, minW: 3, minH: 3 },
    { i: 'trending_now', x: 0, y: 14, w: 12, h: 6, minW: 4, minH: 3 },
    { i: 'pinned_playlists', x: 0, y: 20, w: 6, h: 4, minW: 3, minH: 3 },
    { i: 'discovery_radar', x: 6, y: 20, w: 6, h: 4, minW: 3, minH: 3 },
  ],
  md: [
    { i: 'mood_chips', x: 0, y: 0, w: 8, h: 2, minW: 3, minH: 2 },
    { i: 'quick_resume', x: 0, y: 2, w: 5, h: 5, minW: 3, minH: 3 },
    { i: 'ambient_mixer', x: 5, y: 2, w: 3, h: 3, minW: 2, minH: 2 },
    { i: 'pomodoro_radio', x: 5, y: 5, w: 3, h: 2, minW: 2, minH: 2 },
    { i: 'lyric_quote', x: 0, y: 7, w: 4, h: 3, minW: 2, minH: 2 },
    { i: 'mini_stats', x: 4, y: 7, w: 4, h: 3, minW: 2, minH: 2 },
    { i: 'recently_played', x: 0, y: 10, w: 8, h: 3, minW: 3, minH: 2 },
    { i: 'daily_mixes', x: 0, y: 13, w: 8, h: 4, minW: 3, minH: 3 },
    { i: 'trending_now', x: 0, y: 17, w: 8, h: 6, minW: 3, minH: 3 },
    { i: 'pinned_playlists', x: 0, y: 23, w: 4, h: 4, minW: 3, minH: 3 },
    { i: 'discovery_radar', x: 4, y: 23, w: 4, h: 4, minW: 3, minH: 3 },
  ],
  sm: [
    { i: 'mood_chips', x: 0, y: 0, w: 4, h: 2, minW: 2, minH: 2 },
    { i: 'quick_resume', x: 0, y: 2, w: 4, h: 5, minW: 2, minH: 3 },
    { i: 'ambient_mixer', x: 0, y: 7, w: 2, h: 3, minW: 2, minH: 2 },
    { i: 'pomodoro_radio', x: 2, y: 7, w: 2, h: 3, minW: 2, minH: 2 },
    { i: 'lyric_quote', x: 0, y: 10, w: 2, h: 3, minW: 2, minH: 2 },
    { i: 'mini_stats', x: 2, y: 10, w: 2, h: 3, minW: 2, minH: 2 },
    { i: 'recently_played', x: 0, y: 13, w: 4, h: 4, minW: 2, minH: 2 },
    { i: 'daily_mixes', x: 0, y: 17, w: 4, h: 5, minW: 2, minH: 3 },
    { i: 'trending_now', x: 0, y: 22, w: 4, h: 7, minW: 2, minH: 3 },
    { i: 'pinned_playlists', x: 0, y: 29, w: 4, h: 4, minW: 2, minH: 3 },
    { i: 'discovery_radar', x: 0, y: 33, w: 4, h: 4, minW: 2, minH: 3 },
  ],
  xs: [
    { i: 'mood_chips', x: 0, y: 0, w: 4, h: 2, minW: 2, minH: 2 },
    { i: 'quick_resume', x: 0, y: 2, w: 4, h: 5, minW: 2, minH: 3 },
    { i: 'ambient_mixer', x: 0, y: 7, w: 2, h: 3, minW: 2, minH: 2 },
    { i: 'pomodoro_radio', x: 2, y: 7, w: 2, h: 3, minW: 2, minH: 2 },
    { i: 'lyric_quote', x: 0, y: 10, w: 2, h: 3, minW: 2, minH: 2 },
    { i: 'mini_stats', x: 2, y: 10, w: 2, h: 3, minW: 2, minH: 2 },
    { i: 'recently_played', x: 0, y: 13, w: 4, h: 4, minW: 2, minH: 2 },
    { i: 'daily_mixes', x: 0, y: 17, w: 4, h: 5, minW: 2, minH: 3 },
    { i: 'trending_now', x: 0, y: 22, w: 4, h: 7, minW: 2, minH: 3 },
    { i: 'pinned_playlists', x: 0, y: 29, w: 4, h: 4, minW: 2, minH: 3 },
    { i: 'discovery_radar', x: 0, y: 33, w: 4, h: 4, minW: 2, minH: 3 },
  ],
};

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

const STORAGE_KEY = 'auralis_dashboard_prefs_v2';
const LEGACY_STORAGE_KEY = 'auralis_dashboard_prefs_v1';
export const INTRO_ENABLED_KEY = 'auralis_intro_enabled_v1';

const VALID_WIDGET_IDS = new Set<DashboardSectionId>(
  DASHBOARD_WIDGET_CATALOG.map((w) => w.id),
);

interface PersistedDashboardConfig {
  activeWidgets: DashboardSectionId[];
  layouts: DashboardLayouts;
  density: DashboardDensity;
  moodTheme: DashboardMoodTheme;
  ambientMeshEnabled: boolean;
  circadianMoodEnabled: boolean;
  iconScale: number;
  tabSize: TabSizePreset;
  cardScale: CardScalePreset;
  introEnabled: boolean;
}

function cloneDefaultLayouts(): DashboardLayouts {
  return {
    lg: DEFAULT_DASHBOARD_LAYOUTS.lg.map((l) => ({ ...l })),
    md: DEFAULT_DASHBOARD_LAYOUTS.md.map((l) => ({ ...l })),
    sm: DEFAULT_DASHBOARD_LAYOUTS.sm.map((l) => ({ ...l })),
    xs: DEFAULT_DASHBOARD_LAYOUTS.xs.map((l) => ({ ...l })),
  };
}

function clampIconScale(raw?: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 1.0;
  const clamped = Math.min(1.4, Math.max(0.8, num));
  return Math.round(clamped * 20) / 20;
}

function normalizeTabSize(raw?: unknown, fallback: TabSizePreset = 'md'): TabSizePreset {
  return raw === 'sm' || raw === 'md' || raw === 'lg' || raw === 'xl' ? raw : fallback;
}

function normalizeCardScale(raw?: unknown, fallback: CardScalePreset = 'md'): CardScalePreset {
  return raw === 'sm' || raw === 'md' || raw === 'lg' ? raw : fallback;
}

function normalizeActiveWidgets(
  rawActive?: unknown,
  legacySections?: Array<{ id?: string; visible?: boolean }>,
): DashboardSectionId[] {
  if (Array.isArray(rawActive) && rawActive.length > 0) {
    const clean = rawActive.filter(
      (id): id is DashboardSectionId =>
        typeof id === 'string' && VALID_WIDGET_IDS.has(id as DashboardSectionId),
    );
    if (clean.length > 0) return Array.from(new Set(clean));
  }
  if (Array.isArray(legacySections) && legacySections.length > 0) {
    const visibleLegacy = legacySections
      .filter(
        (s) =>
          s?.visible !== false &&
          typeof s?.id === 'string' &&
          VALID_WIDGET_IDS.has(s.id as DashboardSectionId),
      )
      .map((s) => s.id as DashboardSectionId);
    if (visibleLegacy.length > 0) return Array.from(new Set(visibleLegacy));
  }
  return [...DEFAULT_ACTIVE_WIDGETS];
}

function mergeBreakpointLayout(
  bp: DashboardBreakpoint,
  rawList?: unknown,
): WidgetLayoutItem[] {
  const defaults = DEFAULT_DASHBOARD_LAYOUTS[bp];
  const byDefault = new Map(defaults.map((item) => [item.i, item]));
  const result: WidgetLayoutItem[] = [];
  const seen = new Set<DashboardSectionId>();

  if (Array.isArray(rawList)) {
    for (const raw of rawList) {
      if (!raw || typeof raw !== 'object') continue;
      const candidate = raw as Partial<WidgetLayoutItem>;
      if (typeof candidate.i !== 'string' || !VALID_WIDGET_IDS.has(candidate.i as DashboardSectionId)) {
        continue;
      }
      const id = candidate.i as DashboardSectionId;
      if (seen.has(id)) continue;
      seen.add(id);
      const def = byDefault.get(id) ?? defaults[0];
      const maxCols = bp === 'lg' ? 12 : bp === 'md' ? 8 : 4;
      const minW = def.minW ?? 2;
      const minH = def.minH ?? 2;
      const w = Math.max(minW, Math.min(maxCols, Number(candidate.w) || def.w));
      const h = Math.max(minH, Number(candidate.h) || def.h);
      const x = Math.max(0, Math.min(maxCols - w, Number(candidate.x) || 0));
      const y = Math.max(0, Number(candidate.y) || 0);
      result.push({
        i: id,
        x,
        y,
        w,
        h,
        minW,
        minH,
        maxW: def.maxW,
        maxH: def.maxH,
      });
    }
  }

  for (const def of defaults) {
    if (!seen.has(def.i)) {
      result.push({ ...def });
    }
  }
  return result;
}

function mergeLayouts(raw?: Partial<Record<DashboardBreakpoint, unknown>>): DashboardLayouts {
  if (!raw || typeof raw !== 'object') return cloneDefaultLayouts();
  return {
    lg: mergeBreakpointLayout('lg', raw.lg),
    md: mergeBreakpointLayout('md', raw.md),
    sm: mergeBreakpointLayout('sm', raw.sm),
    xs: mergeBreakpointLayout('xs', raw.xs),
  };
}

function saveToLocal(cfg: PersistedDashboardConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    window.localStorage.setItem(INTRO_ENABLED_KEY, cfg.introEnabled ? '1' : '0');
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
  selectedWidgetId: DashboardSectionId | null;
  activeWidgets: DashboardSectionId[];
  layouts: DashboardLayouts;
  density: DashboardDensity;
  moodTheme: DashboardMoodTheme;
  ambientMeshEnabled: boolean;
  circadianMoodEnabled: boolean;
  manualThemeTouched: boolean;
  circadianPillDismissed: boolean;
  activeMoodChip: QuickMoodChipId;
  iconScale: number;
  tabSize: TabSizePreset;
  cardScale: CardScalePreset;
  introEnabled: boolean;
  introReplayToken: number;

  hydrateFromStorage: () => void;
  applyRemotePreferences: (musicFlowPrefs?: Record<string, unknown> | null) => void;
  toggleEditMode: (force?: boolean) => void;
  setSelectedWidgetId: (id: DashboardSectionId | null) => void;
  setLayouts: (nextLayouts: Partial<Record<DashboardBreakpoint, WidgetLayoutItem[]>>) => void;
  addWidget: (id: DashboardSectionId) => void;
  removeWidget: (id: DashboardSectionId) => void;
  setDensity: (density: DashboardDensity) => void;
  setMoodTheme: (theme: DashboardMoodTheme) => void;
  toggleAmbientMesh: (force?: boolean) => void;
  toggleCircadianMood: (force?: boolean) => void;
  dismissCircadianPill: () => void;
  setIconScale: (scale: number) => void;
  setTabSize: (size: TabSizePreset) => void;
  setCardScale: (size: CardScalePreset) => void;
  setIntroEnabled: (enabled: boolean) => void;
  triggerReplayIntro: () => void;
  setActiveMoodChip: (chip: QuickMoodChipId) => void;
  resetDashboard: () => void;
}

function persistSnapshot(get: () => DashboardState): void {
  const snapshot: PersistedDashboardConfig = {
    activeWidgets: get().activeWidgets,
    layouts: get().layouts,
    density: get().density,
    moodTheme: get().moodTheme,
    ambientMeshEnabled: get().ambientMeshEnabled,
    circadianMoodEnabled: get().circadianMoodEnabled,
    iconScale: get().iconScale,
    tabSize: get().tabSize,
    cardScale: get().cardScale,
    introEnabled: get().introEnabled,
  };
  saveToLocal(snapshot);
  void syncToSupabasePrefs(snapshot);
}

export const useDashboardStore = create<DashboardState>((set, get) => ({
  hydrated: false,
  editMode: false,
  selectedWidgetId: null,
  activeWidgets: [...DEFAULT_ACTIVE_WIDGETS],
  layouts: cloneDefaultLayouts(),
  density: 'comfortable',
  moodTheme: 'adaptive',
  ambientMeshEnabled: true,
  circadianMoodEnabled: true,
  manualThemeTouched: false,
  circadianPillDismissed: false,
  activeMoodChip: 'all',
  iconScale: 1.0,
  tabSize: 'md',
  cardScale: 'md',
  introEnabled: true,
  introReplayToken: 0,

  hydrateFromStorage: () => {
    if (typeof window === 'undefined' || get().hydrated) return;
    try {
      const dedicatedIntro = window.localStorage.getItem(INTRO_ENABLED_KEY);
      const raw =
        window.localStorage.getItem(STORAGE_KEY) ??
        window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedDashboardConfig> & {
          sections?: Array<{ id?: string; visible?: boolean }>;
        };
        const introVal =
          dedicatedIntro === '0'
            ? false
            : dedicatedIntro === '1'
              ? true
              : typeof parsed.introEnabled === 'boolean'
                ? parsed.introEnabled
                : true;
        set({
          hydrated: true,
          activeWidgets: normalizeActiveWidgets(parsed.activeWidgets, parsed.sections),
          layouts: mergeLayouts(parsed.layouts),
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
          circadianMoodEnabled:
            typeof parsed.circadianMoodEnabled === 'boolean' ? parsed.circadianMoodEnabled : true,
          iconScale: parsed.iconScale !== undefined ? clampIconScale(parsed.iconScale) : 1.0,
          tabSize: normalizeTabSize(parsed.tabSize, 'md'),
          cardScale: normalizeCardScale(parsed.cardScale, 'md'),
          introEnabled: introVal,
        });
        return;
      }
      if (dedicatedIntro === '0' || dedicatedIntro === '1') {
        set({ hydrated: true, introEnabled: dedicatedIntro === '1' });
        return;
      }
    } catch {
      // Ignore corrupt storage
    }
    set({ hydrated: true });
  },

  applyRemotePreferences: (musicFlowPrefs) => {
    if (!musicFlowPrefs || typeof musicFlowPrefs !== 'object') return;
    const remote = musicFlowPrefs.dashboard as
      | (Partial<PersistedDashboardConfig> & {
          sections?: Array<{ id?: string; visible?: boolean }>;
        })
      | undefined;
    if (!remote || typeof remote !== 'object') return;

    const nextCfg: PersistedDashboardConfig = {
      activeWidgets: normalizeActiveWidgets(remote.activeWidgets, remote.sections),
      layouts: mergeLayouts(remote.layouts),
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
      circadianMoodEnabled:
        typeof remote.circadianMoodEnabled === 'boolean'
          ? remote.circadianMoodEnabled
          : get().circadianMoodEnabled,
      iconScale:
        remote.iconScale !== undefined ? clampIconScale(remote.iconScale) : get().iconScale,
      tabSize: normalizeTabSize(remote.tabSize, get().tabSize),
      cardScale: normalizeCardScale(remote.cardScale, get().cardScale),
      introEnabled:
        typeof remote.introEnabled === 'boolean' ? remote.introEnabled : get().introEnabled,
    };
    set(nextCfg);
    saveToLocal(nextCfg);
  },

  toggleEditMode: (force) =>
    set((s) => {
      const next = typeof force === 'boolean' ? force : !s.editMode;
      return {
        editMode: next,
        selectedWidgetId: next ? s.selectedWidgetId : null,
      };
    }),

  setSelectedWidgetId: (selectedWidgetId) => set({ selectedWidgetId }),

  setLayouts: (nextLayouts) => {
    const curr = get().layouts;
    const merged: DashboardLayouts = {
      lg: nextLayouts.lg ? mergeBreakpointLayout('lg', nextLayouts.lg) : curr.lg,
      md: nextLayouts.md ? mergeBreakpointLayout('md', nextLayouts.md) : curr.md,
      sm: nextLayouts.sm ? mergeBreakpointLayout('sm', nextLayouts.sm) : curr.sm,
      xs: nextLayouts.xs ? mergeBreakpointLayout('xs', nextLayouts.xs) : curr.xs,
    };
    set({ layouts: merged });
    persistSnapshot(get);
  },

  addWidget: (id) => {
    if (!VALID_WIDGET_IDS.has(id)) return;
    const state = get();
    if (state.activeWidgets.includes(id)) return;

    const nextActive = [...state.activeWidgets, id];
    const nextLayouts = cloneDefaultLayouts();

    (['lg', 'md', 'sm', 'xs'] as DashboardBreakpoint[]).forEach((bp) => {
      const existing = state.layouts[bp] ?? [];
      const hasItem = existing.find((item) => item.i === id);
      const maxY = existing.reduce((acc, item) => Math.max(acc, item.y + item.h), 0);
      const def =
        DEFAULT_DASHBOARD_LAYOUTS[bp].find((d) => d.i === id) ??
        DEFAULT_DASHBOARD_LAYOUTS[bp][0];

      if (hasItem) {
        nextLayouts[bp] = existing.map((it) =>
          it.i === id ? { ...it, y: maxY, x: 0 } : it,
        );
      } else {
        nextLayouts[bp] = [...existing, { ...def, x: 0, y: maxY }];
      }
    });

    set({
      activeWidgets: nextActive,
      layouts: nextLayouts,
      selectedWidgetId: id,
    });
    persistSnapshot(get);
  },

  removeWidget: (id) => {
    set((s) => ({
      activeWidgets: s.activeWidgets.filter((w) => w !== id),
      selectedWidgetId: s.selectedWidgetId === id ? null : s.selectedWidgetId,
    }));
    persistSnapshot(get);
  },

  setDensity: (density) => {
    set({ density });
    persistSnapshot(get);
  },

  setMoodTheme: (moodTheme) => {
    set({ moodTheme, manualThemeTouched: true });
    persistSnapshot(get);
  },

  toggleAmbientMesh: (force) => {
    set((s) => ({
      ambientMeshEnabled: typeof force === 'boolean' ? force : !s.ambientMeshEnabled,
    }));
    persistSnapshot(get);
  },

  toggleCircadianMood: (force) => {
    set((s) => ({
      circadianMoodEnabled:
        typeof force === 'boolean' ? force : !s.circadianMoodEnabled,
    }));
    persistSnapshot(get);
  },

  dismissCircadianPill: () => set({ circadianPillDismissed: true }),

  setIconScale: (scale) => {
    set({ iconScale: clampIconScale(scale) });
    persistSnapshot(get);
  },

  setTabSize: (tabSize) => {
    set({ tabSize: normalizeTabSize(tabSize, 'md') });
    persistSnapshot(get);
  },

  setCardScale: (cardScale) => {
    set({ cardScale: normalizeCardScale(cardScale, 'md') });
    persistSnapshot(get);
  },

  setIntroEnabled: (introEnabled) => {
    set({ introEnabled });
    persistSnapshot(get);
  },

  triggerReplayIntro: () =>
    set((s) => ({ introReplayToken: s.introReplayToken + 1 })),

  setActiveMoodChip: (activeMoodChip) => set({ activeMoodChip }),

  resetDashboard: () => {
    const defaults: PersistedDashboardConfig = {
      activeWidgets: [...DEFAULT_ACTIVE_WIDGETS],
      layouts: cloneDefaultLayouts(),
      density: 'comfortable',
      moodTheme: 'adaptive',
      ambientMeshEnabled: true,
      circadianMoodEnabled: true,
      iconScale: 1.0,
      tabSize: 'md',
      cardScale: 'md',
      introEnabled: true,
    };
    set({
      ...defaults,
      selectedWidgetId: null,
    });
    persistSnapshot(get);
  },
}));
