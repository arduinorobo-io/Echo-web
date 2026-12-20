'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Check,
  Clock,
  CloudRain,
  Compass,
  Edit2,
  Flame,
  History,
  ListMusic,
  Pause,
  Pin,
  Play,
  Plus,
  Quote,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Timer,
  Wand2,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AMBIENT_LAYERS } from '@/components/AmbientMixerControl';
import type { WidgetRenderSize } from '@/components/DashboardGridShell';
import { SectionShelf } from '@/components/MediaItemGrid';
import { formatMmSs } from '@/components/PomodoroControl';
import { SongActionMenu } from '@/components/SongActionMenu';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { MOOD_THEMES } from '@/lib/moodEngine';
import { upgradeThumbnail, type SongItem } from '@/lib/types';
import { AMBIENT_PRESETS, useAmbientStore } from '@/store/useAmbientStore';
import { useAuthStore } from '@/store/useAuthStore';
import {
  DASHBOARD_MOOD_THEMES,
  DASHBOARD_WIDGET_CATALOG,
  QUICK_MOOD_CHIPS,
  useDashboardStore,
  type CardScalePreset,
  type DashboardMoodTheme,
  type DashboardSectionId,
  type QuickMoodChipId,
  type TabSizePreset,
} from '@/store/useDashboardStore';
import { useFeedCacheStore } from '@/store/useFeedCacheStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePersonalVaultStore } from '@/store/usePersonalVaultStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { usePomodoroStore } from '@/store/usePomodoroStore';

const DashboardGridShell = dynamic(
  () => import('@/components/DashboardGridShell').then((m) => m.DashboardGridShell),
  {
    ssr: false,
    loading: () => (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="h-24 rounded-[1.75rem] bg-white/[0.04] animate-pulse md:col-span-2 lg:col-span-3" />
        <div className="h-64 rounded-[1.75rem] bg-white/[0.04] animate-pulse lg:col-span-2" />
        <div className="h-64 rounded-[1.75rem] bg-white/[0.04] animate-pulse" />
      </div>
    ),
  },
);

const TAB_SIZE_OPTIONS: Array<{ id: TabSizePreset; label: string }> = [
  { id: 'sm', label: 'S' },
  { id: 'md', label: 'M' },
  { id: 'lg', label: 'L' },
  { id: 'xl', label: 'XL' },
];

const CARD_SIZE_OPTIONS: Array<{ id: CardScalePreset; label: string }> = [
  { id: 'sm', label: 'Small' },
  { id: 'md', label: 'Medium' },
  { id: 'lg', label: 'Large' },
];

const STARTER_LYRIC_QUOTES = [
  {
    line: 'Everything you lose is a step you take — let the music hold the night.',
    track: 'Midnight Echoes',
    artist: 'Auralis Sessions',
  },
  {
    line: 'Raatein guzarti hain, dhun wahi rehti hai dil ke kareeb.',
    track: 'Twilight Unplugged',
    artist: 'Indie Collective',
  },
  {
    line: 'Turn the noise down, raise the frequency up.',
    track: 'Pure Sound • Live Frequency',
    artist: 'Auralis Studio',
  },
];

function getGreeting(timeOfDay?: string): string {
  if (timeOfDay === 'morning') return 'Good morning';
  if (timeOfDay === 'afternoon') return 'Good afternoon';
  if (timeOfDay === 'evening') return 'Good evening';
  if (timeOfDay === 'night') return 'Late night listening';
  return 'Welcome back';
}

function formatShortDurationMs(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const mins = Math.round(safe / 60_000);
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export default function HomePage() {
  const user = useAuthStore((s) => s.user);
  const authInitialized = useAuthStore((s) => s.initialized);
  const speedDial = useLibraryStore((s) => s.speedDial);
  const playlists = useLibraryStore((s) => s.playlists);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const detectedMood = usePlayerStore((s) => s.moodOverride ?? s.detectedMood);

  // Ambient Mixer & Pomodoro Radio Widget Hooks
  const ambientEnabled = useAmbientStore((s) => s.enabled);
  const ambientLevels = useAmbientStore((s) => s.levels);
  const ambientPreset = useAmbientStore((s) => s.activePreset);
  const toggleAmbientMaster = useAmbientStore((s) => s.toggleMaster);
  const setAmbientLayer = useAmbientStore((s) => s.setLayerLevel);
  const applyAmbientPreset = useAmbientStore((s) => s.applyPreset);

  const pomoPhase = usePomodoroStore((s) => s.phase);
  const pomoRunning = usePomodoroStore((s) => s.running);
  const pomoRemainingSec = usePomodoroStore((s) => s.remainingSec);
  const pomoFocusMinutes = usePomodoroStore((s) => s.focusMinutes);
  const pomoBreakMinutes = usePomodoroStore((s) => s.breakMinutes);
  const pomoToggle = usePomodoroStore((s) => s.toggleRunning);
  const pomoReset = usePomodoroStore((s) => s.resetTimer);
  const pomoSetPreset = usePomodoroStore((s) => s.setPreset);
  const pomoPreset = usePomodoroStore((s) => s.preset);

  // Free-form Dashboard Customisation Store
  const activeWidgets = useDashboardStore((s) => s.activeWidgets);
  const moodTheme = useDashboardStore((s) => s.moodTheme);
  const ambientMeshEnabled = useDashboardStore((s) => s.ambientMeshEnabled);
  const circadianMoodEnabled = useDashboardStore((s) => s.circadianMoodEnabled);
  const editMode = useDashboardStore((s) => s.editMode);
  const activeMoodChip = useDashboardStore((s) => s.activeMoodChip);
  const iconScale = useDashboardStore((s) => s.iconScale);
  const tabSize = useDashboardStore((s) => s.tabSize);
  const cardScale = useDashboardStore((s) => s.cardScale);

  const toggleEditMode = useDashboardStore((s) => s.toggleEditMode);
  const addWidget = useDashboardStore((s) => s.addWidget);
  const removeWidget = useDashboardStore((s) => s.removeWidget);
  const setMoodTheme = useDashboardStore((s) => s.setMoodTheme);
  const toggleAmbientMesh = useDashboardStore((s) => s.toggleAmbientMesh);
  const toggleCircadianMood = useDashboardStore((s) => s.toggleCircadianMood);
  const setIconScale = useDashboardStore((s) => s.setIconScale);
  const setTabSize = useDashboardStore((s) => s.setTabSize);
  const setCardScale = useDashboardStore((s) => s.setCardScale);
  const triggerReplayIntro = useDashboardStore((s) => s.triggerReplayIntro);
  const setActiveMoodChip = useDashboardStore((s) => s.setActiveMoodChip);
  const resetDashboard = useDashboardStore((s) => s.resetDashboard);

  const vaultHighlights = usePersonalVaultStore((s) => s.highlights);
  const snoozedItems = usePersonalVaultStore((s) => s.snoozed);
  const filterSongs = usePersonalVaultStore((s) => s.filterSongs);

  const accentColor = usePlayerStore((s) => s.getAccentColor());
  const themePreset = DASHBOARD_MOOD_THEMES[moodTheme];

  const cachedHome = useFeedCacheStore((s) => s.homeRecs);
  const moodFeeds = useFeedCacheStore((s) => s.moodFeeds);
  const localStats = useFeedCacheStore((s) => s.localStats);
  const statsSummary = useFeedCacheStore((s) => s.statsSummary);
  const hydrateFromStorage = useFeedCacheStore((s) => s.hydrateFromStorage);
  const setHomeRecs = useFeedCacheStore((s) => s.setHomeRecs);
  const setMoodFeed = useFeedCacheStore((s) => s.setMoodFeed);
  const isCacheFresh = useFeedCacheStore((s) => s.isCacheFresh);

  const [refreshing, setRefreshing] = useState(false);
  const [moodLoading, setMoodLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [widgetDrawerOpen, setWidgetDrawerOpen] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(0);

  const inFlightRef = useRef(false);
  const checkedKeysRef = useRef<Set<string>>(new Set());

  const data = cachedHome?.data ?? null;

  const fetchHomeRecommendations = useCallback(
    async (force = false) => {
      if (!authInitialized && !force) return;
      const userKey = user?.id ?? 'guest';
      const latestCache = useFeedCacheStore.getState().homeRecs;
      const hasFreshMatchingCache =
        latestCache &&
        latestCache.key === userKey &&
        isCacheFresh(latestCache.fetchedAt);

      if (
        !force &&
        (inFlightRef.current || hasFreshMatchingCache || checkedKeysRef.current.has(userKey))
      ) {
        return;
      }

      inFlightRef.current = true;
      checkedKeysRef.current.add(userKey);
      if (!latestCache || force) {
        setRefreshing(true);
      }

      try {
        const res = await api.recommendationsHome(force);
        setHomeRecs(userKey, res);
        setError(null);
      } catch (err) {
        if (!useFeedCacheStore.getState().homeRecs?.data) {
          setError(err instanceof Error ? err.message : 'Unable to reach backend');
        }
      } finally {
        inFlightRef.current = false;
        setRefreshing(false);
      }
    },
    [authInitialized, user?.id, isCacheFresh, setHomeRecs],
  );

  useEffect(() => {
    hydrateFromStorage();
    useDashboardStore.getState().hydrateFromStorage();
    useAmbientStore.getState().hydrateAmbient();
    usePersonalVaultStore.getState().hydrate();
  }, [hydrateFromStorage]);

  useEffect(() => {
    void fetchHomeRecommendations(false);
  }, [fetchHomeRecommendations]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setInterval(() => {
      setQuoteIndex((i) => i + 1);
    }, 9000);
    return () => window.clearInterval(timer);
  }, []);

  // Fetch matching tracks when Quick Mood chip is selected
  useEffect(() => {
    if (activeMoodChip === 'all') return;
    const chip = QUICK_MOOD_CHIPS.find((c) => c.id === activeMoodChip);
    if (!chip || !chip.query) return;

    const existing = useFeedCacheStore.getState().moodFeeds[activeMoodChip];
    if (existing && isCacheFresh(existing.fetchedAt) && existing.data.length > 0) {
      return;
    }

    let cancelled = false;
    setMoodLoading(true);
    api
      .search(chip.query, 'SONG')
      .then((res) => {
        if (cancelled) return;
        const songs = res.items.filter((i): i is SongItem => i.type === 'song').slice(0, 14);
        setMoodFeed(activeMoodChip, songs);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setMoodLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeMoodChip, isCacheFresh, setMoodFeed]);

  const rawQuickPickSongs: SongItem[] =
    data?.tasteMix?.songs && data.tasteMix.songs.length > 0
      ? data.tasteMix.songs
      : data?.charts.india && data.charts.india.length > 0
        ? data.charts.india
        : [];
  const quickPickSongs: SongItem[] = (() => {
    void snoozedItems;
    return filterSongs(rawQuickPickSongs);
  })();

  const activeMoodTracks: SongItem[] = (() => {
    void snoozedItems;
    const raw = activeMoodChip !== 'all' ? (moodFeeds[activeMoodChip]?.data ?? []) : [];
    return filterSongs(raw);
  })();

  const loading = refreshing && !data;
  const activeStats = user && statsSummary?.key === user.id ? statsSummary.data : localStats;

  const recentSongs: SongItem[] = (() => {
    void snoozedItems;
    const out: SongItem[] = [];
    const seen = new Set<string>();
    for (const t of activeStats.topTracks) {
      if (!t.video_id || seen.has(t.video_id)) continue;
      seen.add(t.video_id);
      out.push({
        type: 'song',
        id: t.video_id,
        title: t.title,
        artists: [{ name: t.artist || 'Artist', id: null }],
        duration: null,
        thumbnail: t.artwork_url ?? '',
        explicit: false,
      });
      if (out.length >= 12) break;
    }
    return filterSongs(out).slice(0, 10);
  })();

  const discoveryRadarSongs: SongItem[] = (() => {
    void snoozedItems;
    if (data?.spotify.connected && data.spotify.recommendedTracks.length > 0) {
      return filterSongs(data.spotify.recommendedTracks);
    }
    const mixes = data?.dailyMixes ?? [];
    if (mixes.length > 0) {
      const merged = mixes.flatMap((m) => m.songs.slice(0, 4));
      return filterSongs(merged).slice(0, 12);
    }
    return filterSongs(data?.charts.global?.slice(0, 14) ?? []).slice(0, 12);
  })();

  const renderAdaptiveWidget = (id: DashboardSectionId, size: WidgetRenderSize) => {
    const { tier, h } = size;

    switch (id) {
      case 'mood_chips': {
        if (tier === 'compact') {
          const activeLabel =
            QUICK_MOOD_CHIPS.find((c) => c.id === activeMoodChip)?.label ?? 'All Vibes';
          return (
            <div
              className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
            >
              <div className="flex items-center justify-between">
                <Sparkles className="auralis-icon-sm" style={{ color: accentColor }} />
                <span className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
                  Mood
                </span>
              </div>
              <div>
                <div className="truncate text-base font-bold text-white">{activeLabel}</div>
                <button
                  type="button"
                  onClick={() => {
                    const idx = QUICK_MOOD_CHIPS.findIndex((c) => c.id === activeMoodChip);
                    const next = QUICK_MOOD_CHIPS[(idx + 1) % QUICK_MOOD_CHIPS.length];
                    setActiveMoodChip(next.id);
                  }}
                  className="mt-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                >
                  Cycle Mood
                </button>
              </div>
            </div>
          );
        }

        return (
          <div
            className={`flex h-full flex-col justify-center rounded-[1.75rem] border ${themePreset.glassClass} px-4 py-3 backdrop-blur-2xl`}
          >
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {QUICK_MOOD_CHIPS.map((chip) => {
                const isActive = activeMoodChip === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setActiveMoodChip(chip.id as QuickMoodChipId)}
                    className={`auralis-mood-tab inline-flex shrink-0 items-center rounded-full border font-semibold transition ${
                      isActive
                        ? 'border-transparent text-black shadow-lg'
                        : 'border-white/12 bg-white/[0.05] text-white/75 hover:border-white/25 hover:bg-white/[0.1] hover:text-white'
                    }`}
                    style={
                      isActive
                        ? {
                            backgroundColor: accentColor,
                            boxShadow: `0 4px 20px ${accentColor}44`,
                          }
                        : undefined
                    }
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {h >= 3 && activeMoodChip !== 'all' && (
              <div className="mt-3 flex-1 overflow-y-auto pr-1">
                {moodLoading && activeMoodTracks.length === 0 ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-12 rounded-2xl bg-white/[0.05] animate-pulse" />
                    ))}
                  </div>
                ) : activeMoodTracks.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                    {activeMoodTracks.slice(0, 8).map((song, idx) => (
                      <SongRow
                        key={`${song.id}-${idx}`}
                        song={song}
                        index={idx}
                        queue={activeMoodTracks}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-white/50">No tracks found for this mood.</p>
                )}
              </div>
            )}
          </div>
        );
      }

      case 'quick_resume': {
        const heroSong = currentTrack ?? quickPickSongs[0] ?? null;

        if (tier === 'compact') {
          return (
            <div
              className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
            >
              {heroSong?.thumbnail && (
                <img
                  src={upgradeThumbnail(heroSong.thumbnail, 320)}
                  alt={heroSong.title}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 transition duration-500 group-hover:scale-105"
                />
              )}
              <div className="relative z-10 flex items-center justify-between">
                <span className="rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/80">
                  Quick Play
                </span>
                <Sparkles className="auralis-icon-sm" style={{ color: accentColor }} />
              </div>
              <div className="relative z-10 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">
                    {heroSong?.title || getGreeting(data?.timeOfDay)}
                  </div>
                  <div className="truncate text-[11px] text-white/65">
                    {data?.personalized ? 'Taste Mix' : 'Trending'}
                  </div>
                </div>
                {quickPickSongs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void playTrack(quickPickSongs[0], quickPickSongs, 0)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-black shadow-lg"
                    style={{ backgroundColor: accentColor }}
                    aria-label="Play Mix"
                  >
                    <Play className="auralis-icon-sm ml-0.5" fill="currentColor" />
                  </button>
                )}
              </div>
            </div>
          );
        }

        if (tier === 'pill') {
          return (
            <div
              className={`flex h-full items-center justify-between gap-3 rounded-[1.75rem] border ${themePreset.glassClass} px-5 py-3 backdrop-blur-2xl`}
            >
              <div className="flex min-w-0 items-center gap-3">
                {heroSong?.thumbnail ? (
                  <img
                    src={upgradeThumbnail(heroSong.thumbnail, 160)}
                    alt={heroSong.title}
                    className="h-11 w-11 shrink-0 rounded-2xl object-cover"
                  />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10">
                    <Flame className="auralis-icon-sm" style={{ color: accentColor }} />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">
                    {getGreeting(data?.timeOfDay)}
                  </div>
                  <div className="truncate text-xs text-white/60">
                    {heroSong ? heroSong.title : 'Ready to resume your vibe'}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {quickPickSongs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void playTrack(quickPickSongs[0], quickPickSongs, 0)}
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-black"
                    style={{ backgroundColor: accentColor }}
                  >
                    <Play className="auralis-icon-sm" fill="currentColor" />
                    <span>Play</span>
                  </button>
                )}
                <Link
                  href="/flow"
                  className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-white/85 hover:bg-white/15"
                >
                  Flow
                </Link>
              </div>
            </div>
          );
        }

        // Expanded Quick Resume + Flow
        return (
          <div className="grid h-full grid-cols-1 gap-3 lg:grid-cols-3">
            <div
              className={`flex h-full flex-col justify-between overflow-y-auto rounded-[1.75rem] border ${themePreset.glassClass} p-5 backdrop-blur-2xl lg:col-span-2`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-white/75">
                    <Sparkles className="auralis-icon-sm" style={{ color: accentColor }} />
                    <span className="truncate">{MOOD_THEMES[detectedMood].tagline}</span>
                  </div>
                  {data && (
                    <button
                      type="button"
                      onClick={() => void fetchHomeRecommendations(true)}
                      disabled={refreshing}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-white/65 hover:bg-white/12 hover:text-white disabled:opacity-45"
                    >
                      <RefreshCw className={`auralis-icon-sm ${refreshing ? 'animate-spin' : ''}`} />
                      <span>{refreshing ? 'Syncing' : 'Refresh'}</span>
                    </button>
                  )}
                </div>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  {getGreeting(data?.timeOfDay)}
                </h1>
                <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-white/65 sm:text-sm">
                  {currentTrack
                    ? `Currently cued: "${currentTrack.title}" — ${MOOD_THEMES[detectedMood].label} atmosphere.`
                    : data?.personalized
                      ? `Your ${data.tasteMix?.playlistName ?? 'Taste Mix'} blends your weighted listening DNA with 25% live acoustic discovery.`
                      : 'Discover trending Bollywood, Indie, and Global hits—or jump into Music Flow for endless tracks.'}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {quickPickSongs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void playTrack(quickPickSongs[0], quickPickSongs, 0)}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black shadow-lg transition hover:scale-[1.02]"
                  >
                    <Play className="auralis-icon-sm" fill="currentColor" />
                    <span>{data?.personalized ? 'Play My Taste Mix' : 'Play Trending Mix'}</span>
                  </button>
                )}
                <Link
                  href="/ai"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/85 transition hover:bg-white/[0.12]"
                >
                  <Wand2 className="auralis-icon-sm" style={{ color: accentColor }} />
                  <span>AI Playlist</span>
                </Link>
                <Link
                  href="/spotify"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/85 transition hover:bg-white/[0.12]"
                >
                  <span>Spotify URL</span>
                </Link>
              </div>
            </div>

            <Link
              href="/flow"
              className={`group flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-5 backdrop-blur-2xl transition hover:border-white/25 hover:bg-white/[0.09]`}
            >
              <div className="flex items-start justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-black shadow-lg transition group-hover:scale-105">
                  <Flame className="auralis-nav-icon" fill="currentColor" />
                </span>
                <span className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/70">
                  Flow
                </span>
              </div>
              <div className="mt-4">
                <h2 className="text-lg font-bold tracking-tight text-white">Music Flow</h2>
                <p className="mt-1 line-clamp-2 text-xs text-white/60">
                  Endless vertical discovery tuned to your taste.
                </p>
              </div>
            </Link>
          </div>
        );
      }

      case 'recently_played': {
        if (recentSongs.length === 0) {
          return (
            <div
              className={`flex h-full flex-col justify-center rounded-[1.75rem] border ${themePreset.glassClass} p-4 text-xs text-white/55 backdrop-blur-2xl`}
            >
              <div className="flex items-center gap-2 font-semibold text-white/80">
                <History className="auralis-icon-sm" style={{ color: accentColor }} />
                <span>Recently Played</span>
              </div>
              <p className="mt-1 text-white/50">Play tracks to build your recent rotation.</p>
            </div>
          );
        }

        if (tier === 'compact') {
          const top = recentSongs[0];
          return (
            <div
              className={`group relative flex h-full flex-col justify-between overflow-hidden rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
            >
              {top.thumbnail && (
                <img
                  src={upgradeThumbnail(top.thumbnail, 240)}
                  alt={top.title}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
                />
              )}
              <div className="relative z-10 flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-white/75">
                <span>Recent</span>
                <History className="auralis-icon-sm" />
              </div>
              <div className="relative z-10 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">{top.title}</div>
                  <div className="truncate text-[11px] text-white/70">
                    {top.artists[0]?.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void playTrack(top, recentSongs, 0)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-black shadow"
                  aria-label="Resume recent song"
                >
                  <Play className="auralis-icon-sm ml-0.5" fill="currentColor" />
                </button>
              </div>
            </div>
          );
        }

        if (tier === 'pill') {
          return (
            <div
              className={`flex h-full items-center gap-3 overflow-x-auto rounded-[1.75rem] border ${themePreset.glassClass} px-4 py-2 backdrop-blur-2xl no-scrollbar`}
            >
              <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-white/55">
                Recent
              </span>
              {recentSongs.slice(0, 6).map((song, idx) => (
                <button
                  key={`${song.id}-${idx}`}
                  type="button"
                  onClick={() => void playTrack(song, recentSongs, idx)}
                  className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] py-1 pl-1.5 pr-3 transition hover:bg-white/[0.12]"
                >
                  <img
                    src={upgradeThumbnail(song.thumbnail, 120)}
                    alt={song.title}
                    className="h-7 w-7 rounded-full object-cover"
                  />
                  <span className="max-w-[120px] truncate text-xs font-medium text-white">
                    {song.title}
                  </span>
                </button>
              ))}
            </div>
          );
        }

        return (
          <div
            className={`flex h-full flex-col rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
          >
            <div className="mb-3 flex shrink-0 items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="auralis-icon-sm" style={{ color: accentColor }} />
                <h2 className="text-base font-bold text-white">Recently Played</h2>
              </div>
              <button
                type="button"
                onClick={() => void playTrack(recentSongs[0], recentSongs, 0)}
                className="rounded-full border border-white/12 bg-white/[0.05] px-3 py-1 text-[11px] font-medium text-white/80 hover:bg-white/12"
              >
                Play All
              </button>
            </div>
            <div className="auralis-card-grid flex-1 overflow-y-auto pr-1">
              {recentSongs.map((song, idx) => (
                <div
                  key={`${song.id}-${idx}`}
                  onClick={() => void playTrack(song, recentSongs, idx)}
                  className="auralis-row-surface group flex cursor-pointer items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] transition hover:border-white/25 hover:bg-white/[0.09]"
                >
                  <img
                    src={upgradeThumbnail(song.thumbnail, 160)}
                    alt={song.title}
                    className="auralis-row-thumb shrink-0 rounded-xl bg-white/10 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="auralis-card-title truncate font-semibold text-white">
                      {song.title}
                    </div>
                    <div className="auralis-card-sub truncate text-white/50">
                      {song.artists.map((a) => a.name).join(', ')}
                    </div>
                  </div>
                  <SongActionMenu track={song} size={14} alwaysVisible={false} />
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'daily_mixes': {
        const mixes = data?.dailyMixes ?? [];
        if (mixes.length === 0) {
          return (
            <div
              className={`flex h-full flex-col justify-center rounded-[1.75rem] border ${themePreset.glassClass} p-4 text-xs text-white/55 backdrop-blur-2xl`}
            >
              Daily Vibe Mixes populate once home recommendations load.
            </div>
          );
        }

        if (tier === 'compact') {
          const first = mixes[0];
          return (
            <div
              className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-widest text-white/50">
                {first.vibe}
              </div>
              <div>
                <div className="truncate text-sm font-bold text-white">{first.title}</div>
                <button
                  type="button"
                  onClick={() => first.songs[0] && void playTrack(first.songs[0], first.songs, 0)}
                  className="mt-2 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-black"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play className="auralis-icon-sm" fill="currentColor" />
                  <span>Play</span>
                </button>
              </div>
            </div>
          );
        }

        if (tier === 'pill') {
          return (
            <div
              className={`flex h-full items-center gap-2.5 overflow-x-auto rounded-[1.75rem] border ${themePreset.glassClass} px-4 py-2 backdrop-blur-2xl no-scrollbar`}
            >
              <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-white/55">
                Daily Mixes
              </span>
              {mixes.slice(0, 4).map((mix) => (
                <button
                  key={mix.id}
                  type="button"
                  onClick={() => mix.songs[0] && void playTrack(mix.songs[0], mix.songs, 0)}
                  className="flex shrink-0 items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] py-1.5 px-3.5 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <Play size={11} fill="currentColor" style={{ color: accentColor }} />
                  <span>{mix.title}</span>
                </button>
              ))}
            </div>
          );
        }

        return (
          <div
            className={`flex h-full flex-col rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
          >
            <div className="mb-3 shrink-0">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
                Made For You
              </p>
              <h2 className="text-lg font-bold tracking-tight text-white">Your Daily Vibe Mixes</h2>
            </div>
            <div className="grid flex-1 gap-3 overflow-y-auto pr-1 md:grid-cols-3">
              {mixes.slice(0, 3).map((mix) => (
                <div
                  key={mix.id}
                  className="auralis-card-surface flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.04] transition hover:border-white/25 hover:bg-white/[0.08]"
                >
                  <div className="flex items-start gap-3">
                    <div className="auralis-row-thumb grid shrink-0 grid-cols-2 gap-0.5 overflow-hidden rounded-xl bg-white/10">
                      {mix.songs.slice(0, 4).map((s, idx) => (
                        <img
                          key={`${s.id}-${idx}`}
                          src={upgradeThumbnail(s.thumbnail, 120)}
                          alt={s.title}
                          className="h-full w-full object-cover"
                        />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                        {mix.vibe}
                      </div>
                      <h3 className="auralis-card-title truncate font-bold text-white">{mix.title}</h3>
                      <p className="auralis-card-sub mt-0.5 line-clamp-2 text-white/55">{mix.subtitle}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                    <span className="text-[11px] text-white/45">{mix.songs.length} tracks</span>
                    <button
                      type="button"
                      onClick={() => mix.songs[0] && void playTrack(mix.songs[0], mix.songs, 0)}
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-black"
                      style={{ backgroundColor: accentColor }}
                    >
                      <Play size={11} fill="currentColor" />
                      <span>Play</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'trending_now': {
        if (tier === 'compact') {
          const first = quickPickSongs[0];
          return (
            <div
              className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-widest text-white/50">
                Trending #1
              </div>
              {first ? (
                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-white">{first.title}</div>
                    <div className="truncate text-[11px] text-white/60">
                      {first.artists[0]?.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void playTrack(first, quickPickSongs, 0)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-black"
                    style={{ backgroundColor: accentColor }}
                    aria-label="Play top trending"
                  >
                    <Play className="auralis-icon-sm ml-0.5" fill="currentColor" />
                  </button>
                </div>
              ) : (
                <div className="text-xs text-white/50">Loading charts...</div>
              )}
            </div>
          );
        }

        if (tier === 'pill') {
          return (
            <div
              className={`flex h-full items-center gap-2.5 overflow-x-auto rounded-[1.75rem] border ${themePreset.glassClass} px-4 py-2 backdrop-blur-2xl no-scrollbar`}
            >
              <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-white/55">
                Trending
              </span>
              {quickPickSongs.slice(0, 8).map((song, idx) => (
                <button
                  key={`${song.id}-${idx}`}
                  type="button"
                  onClick={() => void playTrack(song, quickPickSongs, idx)}
                  className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] py-1 pl-1.5 pr-3 hover:bg-white/12"
                >
                  <img
                    src={upgradeThumbnail(song.thumbnail, 120)}
                    alt={song.title}
                    className="h-7 w-7 rounded-full object-cover"
                  />
                  <span className="max-w-[130px] truncate text-xs font-medium text-white">
                    {song.title}
                  </span>
                </button>
              ))}
            </div>
          );
        }

        return (
          <div
            className={`flex h-full flex-col rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
          >
            <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
                  {data?.personalized ? 'Tuned to your listening DNA' : 'Quick Picks'}
                </p>
                <h2 className="text-lg font-bold tracking-tight text-white">
                  {data?.personalized
                    ? data.tasteMix?.playlistName || 'My Taste Mix'
                    : 'Trending in India & Charts'}
                </h2>
              </div>
              {quickPickSongs.length > 0 && (
                <button
                  type="button"
                  onClick={() => void playTrack(quickPickSongs[0], quickPickSongs, 0)}
                  className="rounded-full border border-white/12 bg-white/[0.05] px-3.5 py-1 text-xs font-medium text-white/80 hover:bg-white/12"
                >
                  Play Queue
                </button>
              )}
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto pr-1">
              {loading ? (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-2xl bg-white/[0.05] animate-pulse" />
                  ))}
                </div>
              ) : (
                quickPickSongs.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                    {quickPickSongs.slice(0, 12).map((song, idx) => (
                      <SongRow
                        key={`${song.id}-${idx}`}
                        song={song}
                        index={idx}
                        queue={quickPickSongs}
                      />
                    ))}
                  </div>
                )
              )}

              {data?.charts.global && data.charts.global.length > 0 && (
                <SectionShelf
                  title="Global Top Picks"
                  subtitle="Worldwide Charts"
                  items={data.charts.global}
                />
              )}

              {data?.youtubeSections.slice(0, 2).map((secItem, idx) => (
                <SectionShelf
                  key={`${secItem.title}-${idx}`}
                  title={secItem.title}
                  subtitle={secItem.label}
                  items={secItem.items}
                />
              ))}
            </div>
          </div>
        );
      }

      case 'pinned_playlists': {
        if (speedDial.length === 0 && playlists.length === 0) {
          return (
            <div
              className={`flex h-full flex-col justify-center rounded-[1.75rem] border ${themePreset.glassClass} p-4 text-xs text-white/55 backdrop-blur-2xl`}
            >
              <div className="flex items-center gap-2 font-semibold text-white/80">
                <Pin className="auralis-icon-sm" style={{ color: accentColor }} />
                <span>Pinned &amp; Speed Dial</span>
              </div>
              <p className="mt-1">Create playlists or pin items to Speed Dial to see them here.</p>
            </div>
          );
        }

        if (tier === 'compact') {
          const pl = playlists[0];
          const sd = speedDial[0];
          return (
            <Link
              href={pl ? `/playlist/${encodeURIComponent(pl.id)}` : '/library'}
              className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl transition hover:bg-white/[0.08]`}
            >
              <div className="flex items-center justify-between">
                <ListMusic className="auralis-icon-sm" style={{ color: accentColor }} />
                <span className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
                  Pinned
                </span>
              </div>
              <div>
                <div className="truncate text-sm font-bold text-white">
                  {pl?.name ?? sd?.title ?? 'Library'}
                </div>
                <div className="text-[11px] text-white/50">
                  {playlists.length} playlists • {speedDial.length} pinned
                </div>
              </div>
            </Link>
          );
        }

        if (tier === 'pill') {
          return (
            <div
              className={`flex h-full items-center gap-2 overflow-x-auto rounded-[1.75rem] border ${themePreset.glassClass} px-4 py-2 backdrop-blur-2xl no-scrollbar`}
            >
              <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-white/55">
                Pinned
              </span>
              {playlists.slice(0, 6).map((pl) => (
                <Link
                  key={pl.id}
                  href={`/playlist/${encodeURIComponent(pl.id)}`}
                  className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/12"
                >
                  <ListMusic size={12} style={{ color: accentColor }} />
                  <span className="max-w-[120px] truncate">{pl.name}</span>
                </Link>
              ))}
            </div>
          );
        }

        return (
          <div
            className={`flex h-full flex-col rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
          >
            <div className="mb-3 flex shrink-0 items-center justify-between">
              <div className="flex items-center gap-2">
                <Pin className="auralis-icon-sm" style={{ color: accentColor }} />
                <h2 className="text-base font-bold text-white">Pinned &amp; Playlists</h2>
              </div>
              <Link href="/library" className="text-xs text-white/55 hover:text-white">
                View All
              </Link>
            </div>
            <div className="auralis-card-grid flex-1 overflow-y-auto pr-1">
              {playlists.slice(0, 6).map((pl) => (
                <Link
                  key={pl.id}
                  href={`/playlist/${encodeURIComponent(pl.id)}`}
                  className="auralis-row-surface group flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] transition hover:border-white/25 hover:bg-white/[0.09]"
                >
                  {pl.thumbnail_url ? (
                    <img
                      src={upgradeThumbnail(pl.thumbnail_url, 160)}
                      alt={pl.name}
                      className="auralis-row-thumb shrink-0 rounded-xl bg-white/10 object-cover"
                    />
                  ) : (
                    <div className="auralis-row-thumb flex shrink-0 items-center justify-center rounded-xl bg-white/10 text-white/40">
                      <ListMusic className="auralis-icon-sm" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="auralis-card-title truncate font-semibold text-white">
                      {pl.name}
                    </div>
                    <div className="auralis-card-sub truncate text-white/45">Playlist</div>
                  </div>
                </Link>
              ))}
              {speedDial.slice(0, 6).map((item) => {
                const href =
                  item.type === 'ALBUM'
                    ? `/album/${encodeURIComponent(item.id)}`
                    : item.type === 'ARTIST'
                      ? `/artist/${encodeURIComponent(item.id)}`
                      : item.type === 'PLAYLIST'
                        ? `/playlist/${encodeURIComponent(item.id)}`
                        : null;
                const inner = (
                  <div className="auralis-row-surface flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] transition hover:border-white/25 hover:bg-white/[0.09]">
                    <img
                      src={upgradeThumbnail(item.thumbnail_url, 160)}
                      alt={item.title}
                      className={`auralis-row-thumb shrink-0 bg-white/10 object-cover ${
                        item.type === 'ARTIST' ? 'rounded-full' : 'rounded-xl'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="auralis-card-title truncate font-semibold text-white">
                        {item.title}
                      </div>
                      <div className="auralis-card-sub truncate text-white/50">
                        {item.subtitle || item.type.toLowerCase()}
                      </div>
                    </div>
                  </div>
                );
                if (href) {
                  return (
                    <Link key={item.id} href={href}>
                      {inner}
                    </Link>
                  );
                }
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      void playTrack({
                        type: 'song',
                        id: item.id,
                        title: item.title,
                        artists: [{ name: item.subtitle || 'Artist', id: null }],
                        duration: null,
                        thumbnail: item.thumbnail_url ?? '',
                        explicit: item.explicit,
                      })
                    }
                    className="text-left"
                  >
                    {inner}
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      case 'discovery_radar': {
        if (discoveryRadarSongs.length === 0) {
          return (
            <div
              className={`flex h-full flex-col justify-center rounded-[1.75rem] border ${themePreset.glassClass} p-4 text-xs text-white/55 backdrop-blur-2xl`}
            >
              <div className="flex items-center gap-2 font-semibold text-white/80">
                <Compass className="auralis-icon-sm" style={{ color: accentColor }} />
                <span>Discovery Radar</span>
              </div>
              <p className="mt-1">Connect Spotify or listen to a few songs to unlock fresh picks.</p>
            </div>
          );
        }

        if (tier === 'compact') {
          const top = discoveryRadarSongs[0];
          return (
            <div
              className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
            >
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-white/45">
                <span>Radar</span>
                <Compass className="auralis-icon-sm" style={{ color: accentColor }} />
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">{top.title}</div>
                  <div className="truncate text-[11px] text-white/55">{top.artists[0]?.name}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void playTrack(top, discoveryRadarSongs, 0)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-black"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play className="auralis-icon-sm ml-0.5" fill="currentColor" />
                </button>
              </div>
            </div>
          );
        }

        if (tier === 'pill') {
          return (
            <div
              className={`flex h-full items-center gap-2.5 overflow-x-auto rounded-[1.75rem] border ${themePreset.glassClass} px-4 py-2 backdrop-blur-2xl no-scrollbar`}
            >
              <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-white/55">
                Radar
              </span>
              {discoveryRadarSongs.slice(0, 8).map((song, idx) => (
                <button
                  key={`${song.id}-${idx}`}
                  type="button"
                  onClick={() => void playTrack(song, discoveryRadarSongs, idx)}
                  className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] py-1 pl-1.5 pr-3 hover:bg-white/12"
                >
                  <img
                    src={upgradeThumbnail(song.thumbnail, 120)}
                    alt={song.title}
                    className="h-7 w-7 rounded-full object-cover"
                  />
                  <span className="max-w-[130px] truncate text-xs font-medium text-white">
                    {song.title}
                  </span>
                </button>
              ))}
            </div>
          );
        }

        return (
          <div
            className={`flex h-full flex-col rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
          >
            <div className="flex-1 overflow-y-auto pr-1">
              <SectionShelf
                title={
                  data?.spotify.connected && data.spotify.greeting
                    ? data.spotify.greeting
                    : 'Discovery Radar'
                }
                subtitle={
                  data?.spotify.connected
                    ? 'Spotify Taste Bridge & Fresh Finds'
                    : 'Fresh Adjacent Tracks'
                }
                items={discoveryRadarSongs}
              />
            </div>
          </div>
        );
      }

      case 'mini_stats': {
        if (tier === 'compact') {
          return (
            <Link
              href="/stats"
              className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl transition hover:bg-white/[0.08]`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
                  Listened
                </span>
                <BarChart3 className="auralis-icon-sm" style={{ color: accentColor }} />
              </div>
              <div>
                <div className="text-3xl font-black tracking-tight text-white">
                  {formatShortDurationMs(activeStats.totalPlayTimeMs)}
                </div>
                <div className="truncate text-[11px] text-white/55">
                  {activeStats.totalCompletedPlays} plays • Stats →
                </div>
              </div>
            </Link>
          );
        }

        if (tier === 'pill') {
          return (
            <div
              className={`flex h-full items-center justify-between gap-3 rounded-[1.75rem] border ${themePreset.glassClass} px-5 py-2.5 backdrop-blur-2xl`}
            >
              <div className="flex items-center gap-3">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-black"
                  style={{ backgroundColor: accentColor }}
                >
                  <BarChart3 className="auralis-icon-sm" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">
                    {formatShortDurationMs(activeStats.totalPlayTimeMs)} listened
                  </div>
                  <div className="text-[11px] text-white/55">
                    Top: {activeStats.topArtists[0]?.artist ?? 'Play tracks'}
                  </div>
                </div>
              </div>
              <Link
                href="/stats"
                className="shrink-0 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                Wrapped
              </Link>
            </div>
          );
        }

        return (
          <div
            className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-5 backdrop-blur-2xl`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="auralis-row-thumb flex items-center justify-center rounded-2xl text-black shadow"
                  style={{ backgroundColor: accentColor }}
                >
                  <BarChart3 className="auralis-icon-sm" />
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
                    Listening Snapshot
                  </div>
                  <h2 className="text-lg font-bold text-white">
                    {formatShortDurationMs(activeStats.totalPlayTimeMs)} listened
                  </h2>
                </div>
              </div>
              <Link
                href="/stats"
                className="rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                Open Stats &amp; Wrapped
              </Link>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-white/[0.04] px-2 py-2">
                <div className="text-sm font-bold text-white">
                  {activeStats.totalCompletedPlays}
                </div>
                <div className="text-[10px] text-white/50">Plays</div>
              </div>
              <div className="rounded-2xl bg-white/[0.04] px-2 py-2">
                <div className="text-sm font-bold text-white">
                  {activeStats.uniqueTracksPlayed}
                </div>
                <div className="text-[10px] text-white/50">Tracks</div>
              </div>
              <div className="rounded-2xl bg-white/[0.04] px-2 py-2">
                <div className="truncate text-xs font-bold text-white">
                  {activeStats.topArtists[0]?.artist ?? '—'}
                </div>
                <div className="text-[10px] text-white/50">Top Artist</div>
              </div>
            </div>
          </div>
        );
      }

      case 'lyric_quote': {
        const quotePool: Array<{
          line: string;
          track: string;
          artist: string;
          song: SongItem | null;
        }> =
          vaultHighlights.length > 0
            ? vaultHighlights.map((h) => ({
                line: h.lyric_line,
                track: h.track_title,
                artist: h.artist,
                song: {
                  type: 'song' as const,
                  id: h.video_id,
                  title: h.track_title,
                  artists: [{ name: h.artist, id: null }],
                  duration: null,
                  thumbnail: h.thumbnail,
                  explicit: false,
                },
              }))
            : STARTER_LYRIC_QUOTES.map((item) => ({ ...item, song: null }));

        const q = quotePool[quoteIndex % quotePool.length];
        if (tier === 'compact') {
          return (
            <div
              className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
            >
              <Quote className="auralis-icon-sm" style={{ color: accentColor }} />
              <p className="line-clamp-3 text-xs font-semibold leading-snug text-white">
                &ldquo;{q.line}&rdquo;
              </p>
              {q.song ? (
                <button
                  type="button"
                  onClick={() => void playTrack(q.song!, [q.song!], 0)}
                  className="truncate text-left text-[10px] font-medium text-white/60 hover:text-white"
                >
                  ▶ {q.track}
                </button>
              ) : (
                <div className="truncate text-[10px] text-white/50">{q.track}</div>
              )}
            </div>
          );
        }
        return (
          <div
            className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
          >
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-white/45">
              <span>{vaultHighlights.length > 0 ? 'Lyric Vault Highlight' : 'Lyric Highlight'}</span>
              <Quote className="auralis-icon-sm" style={{ color: accentColor }} />
            </div>
            <p className="line-clamp-2 text-sm font-semibold leading-relaxed text-white">
              &ldquo;{q.line}&rdquo;
            </p>
            <div className="flex items-center justify-between gap-2 text-xs text-white/60">
              {q.song ? (
                <button
                  type="button"
                  onClick={() => void playTrack(q.song!, [q.song!], 0)}
                  className="truncate text-left hover:text-white"
                >
                  ▶ {q.track} • {q.artist}
                </button>
              ) : (
                <span className="truncate">
                  {q.track} • {q.artist}
                </span>
              )}
              <Link href="/library?tab=vault" className="shrink-0 font-semibold hover:text-white">
                Vault →
              </Link>
            </div>
          </div>
        );
      }

      case 'ambient_mixer': {
        if (tier === 'compact') {
          return (
            <div
              className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
            >
              <div className="flex items-center justify-between">
                <CloudRain
                  className="auralis-icon-sm"
                  style={{ color: ambientEnabled ? accentColor : undefined }}
                />
                <button
                  type="button"
                  onClick={() => toggleAmbientMaster()}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    ambientEnabled ? 'bg-emerald-400 text-black' : 'bg-white/10 text-white/70'
                  }`}
                >
                  {ambientEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {AMBIENT_PRESETS.slice(0, 2).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyAmbientPreset(p.id)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      ambientPreset === p.id && ambientEnabled
                        ? 'bg-white text-black'
                        : 'bg-white/[0.06] text-white/75'
                    }`}
                  >
                    {p.label.split(' ').slice(-1)[0]}
                  </button>
                ))}
              </div>
            </div>
          );
        }

        if (tier === 'pill') {
          return (
            <div
              className={`flex h-full items-center justify-between gap-3 rounded-[1.75rem] border ${themePreset.glassClass} px-4 py-2 backdrop-blur-2xl`}
            >
              <div className="flex items-center gap-2">
                <CloudRain
                  className="auralis-icon-sm"
                  style={{ color: ambientEnabled ? accentColor : undefined }}
                />
                <span className="text-xs font-bold text-white">Soundscape</span>
              </div>
              <div className="flex flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar">
                {AMBIENT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyAmbientPreset(p.id)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                      ambientPreset === p.id && ambientEnabled
                        ? 'bg-white text-black'
                        : 'border border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/10'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => toggleAmbientMaster()}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  ambientEnabled ? 'bg-emerald-400 text-black' : 'bg-white/10 text-white/75'
                }`}
              >
                {ambientEnabled ? 'On' : 'Off'}
              </button>
            </div>
          );
        }

        return (
          <div
            className={`flex h-full flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} p-4 backdrop-blur-2xl`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudRain
                  className="auralis-icon-sm"
                  style={{ color: ambientEnabled ? accentColor : undefined }}
                />
                <span className="text-xs font-bold text-white">Ambient Soundscape</span>
              </div>
              <button
                type="button"
                onClick={() => toggleAmbientMaster()}
                aria-label="Master Ambient Switch"
                className={`h-5 w-9 rounded-full p-0.5 transition ${
                  ambientEnabled ? 'bg-emerald-400' : 'bg-white/20'
                }`}
              >
                <span
                  className={`block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    ambientEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="my-2 grid flex-1 grid-cols-2 gap-x-3 gap-y-1.5 overflow-y-auto pr-1">
              {AMBIENT_LAYERS.map((layer) => {
                const Icon = layer.icon;
                const val = Math.round((ambientLevels[layer.id] ?? 0) * 100);
                return (
                  <div key={layer.id} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[10px] text-white/75">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Icon size={11} />
                        <span>{layer.label}</span>
                      </span>
                      <span className="tabular-nums text-white/45">{val}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={val}
                      onChange={(e) => setAmbientLayer(layer.id, Number(e.target.value) / 100)}
                      aria-label={layer.label}
                      className="h-1 w-full cursor-pointer accent-white"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {AMBIENT_PRESETS.slice(0, 3).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyAmbientPreset(p.id)}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition ${
                    ambientPreset === p.id && ambientEnabled
                      ? 'bg-white text-black'
                      : 'border border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/12'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        );
      }

      case 'pomodoro_radio': {
        const totalPomoSec = (pomoPhase === 'focus' ? pomoFocusMinutes : pomoBreakMinutes) * 60;
        const pct = totalPomoSec > 0 ? pomoRemainingSec / totalPomoSec : 1;
        const r = 17;
        const circ = 2 * Math.PI * r;

        return (
          <div
            className={`flex h-full items-center justify-between gap-3 rounded-[1.75rem] border ${themePreset.glassClass} px-4 py-3 backdrop-blur-2xl`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
                <svg className="-rotate-90 h-full w-full" viewBox="0 0 42 42">
                  <circle cx="21" cy="21" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="3" />
                  <circle
                    cx="21"
                    cy="21"
                    r={r}
                    fill="none"
                    stroke={pomoPhase === 'focus' ? accentColor : '#34d399'}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={circ}
                    strokeDashoffset={circ * (1 - pct)}
                  />
                </svg>
                <Timer className="absolute auralis-icon-sm" style={{ color: accentColor }} />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-white">
                    {formatMmSs(pomoRemainingSec)}
                  </span>
                  <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white/75">
                    {pomoPhase}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1 text-[10px]">
                  {(['25_5', '50_10'] as const).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => pomoSetPreset(pid)}
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        pomoPreset === pid
                          ? 'bg-white text-black'
                          : 'bg-white/[0.06] text-white/65 hover:text-white'
                      }`}
                    >
                      {pid === '25_5' ? '25/5' : '50/10'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={pomoToggle}
                className="flex h-8 w-8 items-center justify-center rounded-full text-black shadow"
                style={{ backgroundColor: accentColor }}
                aria-label={pomoRunning ? 'Pause Pomodoro' : 'Start Pomodoro'}
              >
                {pomoRunning ? (
                  <Pause size={13} fill="currentColor" />
                ) : (
                  <Play size={13} fill="currentColor" className="ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={pomoReset}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/70 hover:bg-white/12"
                aria-label="Reset Pomodoro"
              >
                <RotateCcw size={12} />
              </button>
            </div>
          </div>
        );
      }
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-16">
      {/* Home Header Customisation Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/45">
          <span>Home Dashboard</span>
          {editMode && (
            <span className="rounded-full border border-sky-400/35 bg-sky-400/15 px-2.5 py-0.5 text-[10px] font-bold text-sky-200">
              Drag &amp; Resize Mode
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => toggleEditMode()}
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
            editMode
              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
              : 'border-white/12 bg-white/[0.05] text-white/75 hover:bg-white/12 hover:text-white'
          }`}
          title="Customise Home Dashboard"
        >
          {editMode ? <Check size={14} /> : <Edit2 size={14} />}
          <span className="hidden sm:inline">{editMode ? 'Done Editing' : 'Customise'}</span>
        </button>
      </div>

      {/* Floating Pencil Edit Mode Toolbar */}
      <AnimatePresence>
        {editMode && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="sticky top-2 z-30 space-y-3 rounded-3xl border border-white/20 bg-[#12131d]/94 p-4 shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-white/90">
                  Drag Widgets, Pull Edges/Corners to Resize
                </div>
                <p className="text-[11px] text-white/50">
                  Tap any widget to select, or long-press on mobile anytime.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWidgetDrawerOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-black shadow transition hover:brightness-110"
                  style={{ backgroundColor: accentColor }}
                >
                  <Plus size={13} />
                  <span>Add Widget</span>
                </button>
                <button
                  type="button"
                  onClick={resetDashboard}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/75 hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw size={12} />
                  <span>Reset Layout</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWidgetDrawerOpen(false);
                    toggleEditMode(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400 px-4 py-1.5 text-xs font-bold text-black shadow hover:bg-emerald-300"
                >
                  <Check size={13} />
                  <span>Done</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 border-t border-white/10 pt-2.5 text-xs">
              {/* Mood Theme Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-white/50">Theme:</span>
                {(Object.keys(DASHBOARD_MOOD_THEMES) as DashboardMoodTheme[]).map((themeKey) => {
                  const t = DASHBOARD_MOOD_THEMES[themeKey];
                  const active = moodTheme === themeKey;
                  return (
                    <button
                      key={themeKey}
                      type="button"
                      onClick={() => setMoodTheme(themeKey)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'border-white/40 bg-white text-black'
                          : 'border-white/12 bg-white/[0.04] text-white/75 hover:bg-white/12'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: t.accentHex }}
                      />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Ambient Mesh Toggle */}
              <button
                type="button"
                onClick={() => toggleAmbientMesh()}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                  ambientMeshEnabled
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/12 bg-white/[0.04] text-white/60'
                }`}
              >
                <span>Ambient Mesh: {ambientMeshEnabled ? 'On' : 'Off'}</span>
              </button>

              {/* Circadian Auto-Mood Toggle */}
              <button
                type="button"
                onClick={() => toggleCircadianMood()}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                  circadianMoodEnabled
                    ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
                    : 'border-white/12 bg-white/[0.04] text-white/60'
                }`}
              >
                <span>Circadian Mood: {circadianMoodEnabled ? 'On' : 'Off'}</span>
              </button>

              {/* Replay Intro Splash */}
              <button
                type="button"
                onClick={triggerReplayIntro}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-white/85 transition hover:bg-white/15 hover:text-white"
              >
                <Sparkles size={12} style={{ color: accentColor }} />
                <span>Replay Intro</span>
              </button>
            </div>

            {/* Live Navigation & Card Scale Controls */}
            <div className="flex flex-wrap items-center gap-4 border-t border-white/10 pt-2.5 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-white/50">Tab Size:</span>
                <div className="inline-flex rounded-full border border-white/12 bg-white/[0.04] p-0.5">
                  {TAB_SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTabSize(opt.id)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        tabSize === opt.id ? 'bg-white text-black' : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-white/50">Icon Size:</span>
                <input
                  type="range"
                  min={0.8}
                  max={1.4}
                  step={0.05}
                  value={iconScale}
                  onChange={(e) => setIconScale(Number.parseFloat(e.target.value))}
                  aria-label="Icon Size"
                  className="h-1.5 w-24 cursor-pointer accent-white sm:w-28"
                />
                <span className="w-10 text-right text-[11px] font-semibold tabular-nums text-white/80">
                  {Math.round(iconScale * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-white/50">Card Size:</span>
                <div className="inline-flex rounded-full border border-white/12 bg-white/[0.04] p-0.5">
                  {CARD_SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCardScale(opt.id)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        cardScale === opt.id ? 'bg-white text-black' : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* + Add Widget Drawer Sheet */}
      <AnimatePresence>
        {widgetDrawerOpen && editMode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setWidgetDrawerOpen(false)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[82vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/15 bg-[#12131d]/95 p-6 shadow-2xl backdrop-blur-2xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-white">Add or Restore Widgets</h3>
                  <p className="text-xs text-white/55">
                    Tap any widget below to add it to your free-form grid.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWidgetDrawerOpen(false)}
                  className="rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {DASHBOARD_WIDGET_CATALOG.map((meta) => {
                  const active = activeWidgets.includes(meta.id);
                  return (
                    <div
                      key={meta.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">{meta.label}</div>
                        <div className="truncate text-[11px] text-white/50">{meta.description}</div>
                      </div>
                      {active ? (
                        <button
                          type="button"
                          onClick={() => removeWidget(meta.id)}
                          className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-rose-500/20 hover:border-rose-400/40 hover:text-rose-200"
                        >
                          Added ✓
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addWidget(meta.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold text-black"
                          style={{ backgroundColor: accentColor }}
                        >
                          <Plus size={12} />
                          <span>Add</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-amber-400/25 bg-amber-500/10 p-5 text-sm text-amber-200">
          <div>
            {error} — make sure the backend server configured in{' '}
            <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">NEXT_PUBLIC_API_URL</code>{' '}
            {process.env.NEXT_PUBLIC_API_URL ? `(${process.env.NEXT_PUBLIC_API_URL}) ` : ''}
            is running.
          </div>
          <button
            type="button"
            onClick={() => void fetchHomeRecommendations(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-400/30"
          >
            <RefreshCw size={13} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Responsive Free-Form Drag & Resize Snap Grid */}
      <DashboardGridShell accentColor={accentColor} renderWidget={renderAdaptiveWidget} />
    </div>
  );
}
