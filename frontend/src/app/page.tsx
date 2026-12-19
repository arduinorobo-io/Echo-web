'use client';

import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Clock,
  Columns2,
  Compass,
  Edit2,
  Eye,
  EyeOff,
  Flame,
  GripVertical,
  History,
  ListMusic,
  Maximize2,
  Pin,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { SectionShelf } from '@/components/MediaItemGrid';
import { SongActionMenu } from '@/components/SongActionMenu';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { MOOD_THEMES } from '@/lib/moodEngine';
import { upgradeThumbnail, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import {
  DASHBOARD_MOOD_THEMES,
  QUICK_MOOD_CHIPS,
  useDashboardStore,
  type CardScalePreset,
  type DashboardDensity,
  type DashboardMoodTheme,
  type DashboardSectionConfig,
  type DashboardSectionId,
  type QuickMoodChipId,
  type SectionCardSizeMode,
  type TabSizePreset,
} from '@/store/useDashboardStore';
import { useFeedCacheStore } from '@/store/useFeedCacheStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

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

function getSectionCardVars(cardSize: SectionCardSizeMode): CSSProperties {
  if (cardSize === 'compact') {
    return {
      '--auralis-widget-card-width': '136px',
      '--auralis-widget-card-pad': '8px',
      '--auralis-widget-card-title': '12px',
      '--auralis-widget-card-sub': '11px',
      '--auralis-widget-row-pad': '6px 10px',
      '--auralis-widget-thumb': '38px',
    } as CSSProperties;
  }
  if (cardSize === 'large') {
    return {
      '--auralis-widget-card-width': '216px',
      '--auralis-widget-card-pad': '16px',
      '--auralis-widget-card-title': '15px',
      '--auralis-widget-card-sub': '13px',
      '--auralis-widget-row-pad': '11px 14px',
      '--auralis-widget-thumb': '54px',
    } as CSSProperties;
  }
  return {};
}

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

const WIDGET_SIZE_OPTIONS: Array<{ id: SectionCardSizeMode; label: string }> = [
  { id: 'compact', label: 'S' },
  { id: 'default', label: 'M' },
  { id: 'large', label: 'L' },
];

export default function HomePage() {
  const user = useAuthStore((s) => s.user);
  const authInitialized = useAuthStore((s) => s.initialized);
  const speedDial = useLibraryStore((s) => s.speedDial);
  const playlists = useLibraryStore((s) => s.playlists);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const detectedMood = usePlayerStore((s) => s.moodOverride ?? s.detectedMood);

  // Dashboard customisation store
  const sections = useDashboardStore((s) => s.sections);
  const density = useDashboardStore((s) => s.density);
  const moodTheme = useDashboardStore((s) => s.moodTheme);
  const ambientMeshEnabled = useDashboardStore((s) => s.ambientMeshEnabled);
  const editMode = useDashboardStore((s) => s.editMode);
  const activeMoodChip = useDashboardStore((s) => s.activeMoodChip);
  const iconScale = useDashboardStore((s) => s.iconScale);
  const tabSize = useDashboardStore((s) => s.tabSize);
  const cardScale = useDashboardStore((s) => s.cardScale);

  const toggleEditMode = useDashboardStore((s) => s.toggleEditMode);
  const moveSection = useDashboardStore((s) => s.moveSection);
  const toggleSectionVisibility = useDashboardStore((s) => s.toggleSectionVisibility);
  const setSectionWidth = useDashboardStore((s) => s.setSectionWidth);
  const setSectionCardSize = useDashboardStore((s) => s.setSectionCardSize);
  const setDensity = useDashboardStore((s) => s.setDensity);
  const setMoodTheme = useDashboardStore((s) => s.setMoodTheme);
  const toggleAmbientMesh = useDashboardStore((s) => s.toggleAmbientMesh);
  const setIconScale = useDashboardStore((s) => s.setIconScale);
  const setTabSize = useDashboardStore((s) => s.setTabSize);
  const setCardScale = useDashboardStore((s) => s.setCardScale);
  const triggerReplayIntro = useDashboardStore((s) => s.triggerReplayIntro);
  const setActiveMoodChip = useDashboardStore((s) => s.setActiveMoodChip);
  const resetDashboard = useDashboardStore((s) => s.resetDashboard);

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
  const [dragIndex, setDragIndex] = useState<number | null>(null);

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

      if (!force && (inFlightRef.current || hasFreshMatchingCache || checkedKeysRef.current.has(userKey))) {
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
  }, [hydrateFromStorage]);

  useEffect(() => {
    void fetchHomeRecommendations(false);
  }, [fetchHomeRecommendations]);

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

  const quickPickSongs: SongItem[] =
    data?.tasteMix?.songs && data.tasteMix.songs.length > 0
      ? data.tasteMix.songs
      : data?.charts.india && data.charts.india.length > 0
        ? data.charts.india
        : [];

  const activeMoodTracks: SongItem[] =
    activeMoodChip !== 'all' ? (moodFeeds[activeMoodChip]?.data ?? []) : [];

  const loading = refreshing && !data;

  // Density responsive spacing tokens
  const densityClasses =
    density === 'compact'
      ? { stack: 'space-y-5', cardPad: 'p-4', gridCols: 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-6' }
      : density === 'cozy'
        ? { stack: 'space-y-12', cardPad: 'p-8', gridCols: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' }
        : { stack: 'space-y-9', cardPad: 'p-6', gridCols: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' };

  const activeStats = user && statsSummary?.key === user.id ? statsSummary.data : localStats;

  const recentSongs: SongItem[] = (() => {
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
      if (out.length >= 8) break;
    }
    return out;
  })();

  const discoveryRadarSongs: SongItem[] = (() => {
    if (data?.spotify.connected && data.spotify.recommendedTracks.length > 0) {
      return data.spotify.recommendedTracks;
    }
    const mixes = data?.dailyMixes ?? [];
    if (mixes.length > 0) {
      const merged = mixes.flatMap((m) => m.songs.slice(0, 4));
      return merged.slice(0, 10);
    }
    return data?.charts.global?.slice(0, 10) ?? [];
  })();

  const renderSectionContent = (sec: DashboardSectionConfig) => {
    const id = sec.id;
    const isHalf = sec.width === 'half';

    switch (id) {
      case 'mood_chips':
        return (
          <section className="space-y-4">
            <div className="flex max-w-full items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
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

            {activeMoodChip !== 'all' && (
              <div className={`rounded-3xl border ${themePreset.glassClass} p-4 backdrop-blur-2xl space-y-3`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
                      Activity Mood Mix
                    </p>
                    <h2 className="text-lg font-bold text-white">
                      {QUICK_MOOD_CHIPS.find((c) => c.id === activeMoodChip)?.label} Selection
                    </h2>
                  </div>
                  {activeMoodTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void playTrack(activeMoodTracks[0], activeMoodTracks, 0)}
                      className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-black"
                      style={{ backgroundColor: accentColor }}
                    >
                      <Play className="auralis-icon-sm" fill="currentColor" />
                      <span>Play Vibe</span>
                    </button>
                  )}
                </div>

                {moodLoading && activeMoodTracks.length === 0 ? (
                  <div className={`grid grid-cols-1 gap-2 ${isHalf ? '' : 'md:grid-cols-2'}`}>
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-14 rounded-2xl bg-white/[0.05] animate-pulse" />
                    ))}
                  </div>
                ) : activeMoodTracks.length > 0 ? (
                  <div className={`grid grid-cols-1 gap-2 ${isHalf ? '' : 'lg:grid-cols-2'}`}>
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
                  <p className="py-4 text-xs text-white/50">No tracks found for this mood right now.</p>
                )}
              </div>
            )}
          </section>
        );

      case 'quick_resume':
        return (
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className={`grid gap-5 ${isHalf ? 'grid-cols-1' : 'lg:grid-cols-3'}`}
          >
            <div
              className={`flex flex-col justify-between rounded-[2rem] border ${themePreset.glassClass} ${densityClasses.cardPad} backdrop-blur-2xl ${
                isHalf ? '' : 'lg:col-span-2'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-white/75">
                    <Sparkles className="auralis-icon-sm" style={{ color: accentColor }} />
                    <span>{MOOD_THEMES[detectedMood].tagline}</span>
                  </div>
                  {data && (
                    <button
                      type="button"
                      onClick={() => void fetchHomeRecommendations(true)}
                      disabled={refreshing}
                      title="Refresh recommendations"
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-white/60 transition hover:bg-white/12 hover:text-white disabled:opacity-45"
                    >
                      <RefreshCw className={`auralis-icon-sm ${refreshing ? 'animate-spin' : ''}`} />
                      <span>{refreshing ? 'Syncing' : 'Refresh'}</span>
                    </button>
                  )}
                </div>
                <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  {getGreeting(data?.timeOfDay)}
                </h1>
                <p className="mt-2 max-w-xl text-sm text-white/60">
                  {currentTrack
                    ? `Currently cued: "${currentTrack.title}" — ${MOOD_THEMES[detectedMood].label} atmosphere.`
                    : data?.personalized
                      ? `Your ${data.tasteMix?.playlistName ?? 'Taste Mix'} blends your weighted listening DNA with 25% live acoustic discovery.`
                      : 'Discover trending Bollywood, Indie, and Global hits—or jump into Music Flow for endless vibe-matched tracks.'}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {quickPickSongs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void playTrack(quickPickSongs[0], quickPickSongs, 0)}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-black shadow-lg transition hover:scale-[1.02]"
                  >
                    <Play className="auralis-icon-sm" fill="currentColor" />
                    <span>{data?.personalized ? 'Play My Taste Mix' : 'Play Trending Mix'}</span>
                  </button>
                )}
                <Link
                  href="/ai"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-medium text-white/85 transition hover:bg-white/[0.12]"
                >
                  <Wand2 className="auralis-icon-sm" style={{ color: accentColor }} />
                  <span>Generate AI Playlist</span>
                </Link>
                <Link
                  href="/spotify"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-medium text-white/85 transition hover:bg-white/[0.12]"
                >
                  <span>Import Spotify URL</span>
                </Link>
              </div>
            </div>

            <Link
              href="/flow"
              className={`group flex flex-col justify-between rounded-[1.75rem] border ${themePreset.glassClass} ${densityClasses.cardPad} backdrop-blur-2xl transition hover:border-white/25 hover:bg-white/[0.09]`}
            >
              <div className="flex items-start justify-between">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-lg transition duration-300 group-hover:scale-105">
                  <Flame className="auralis-nav-icon" fill="currentColor" />
                </span>
                <span className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/70">
                  Endless Feed
                </span>
              </div>
              <div className="mt-6">
                <h2 className="text-xl font-bold tracking-tight text-white">Music Flow</h2>
                <p className="mt-1 text-xs leading-relaxed text-white/60">
                  Full-art vertical discovery tuned to your liked artists, recency, and live feedback.
                </p>
              </div>
            </Link>
          </motion.section>
        );

      case 'recently_played':
        if (recentSongs.length === 0) {
          if (!editMode) return null;
          return (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 text-xs text-white/50">
              <div className="flex items-center gap-2 font-semibold text-white/75">
                <History className="auralis-icon-sm" />
                <span>Recently Played</span>
              </div>
              <p className="mt-1">Play songs to populate your Recently Played shelf automatically.</p>
            </div>
          );
        }
        return (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-white/45">
                  Pick up where you left off
                </p>
                <h2 className="text-xl font-bold tracking-tight text-white">Recently Played</h2>
              </div>
              <button
                type="button"
                onClick={() => void playTrack(recentSongs[0], recentSongs, 0)}
                className="rounded-full border border-white/12 bg-white/[0.05] px-4 py-1.5 text-xs font-medium text-white/80 hover:bg-white/[0.12]"
              >
                Play All
              </button>
            </div>
            <div className="auralis-card-grid">
              {recentSongs.slice(0, density === 'compact' ? 6 : 4).map((song, idx) => (
                <div
                  key={`${song.id}-${idx}`}
                  onClick={() => void playTrack(song, recentSongs, idx)}
                  className={`auralis-row-surface group flex cursor-pointer items-center gap-3 rounded-2xl border ${themePreset.glassClass} backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.09]`}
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
          </section>
        );

      case 'daily_mixes':
        if (!data?.dailyMixes || data.dailyMixes.length === 0) {
          if (!editMode) return null;
          return (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 text-xs text-white/50">
              Daily Vibe Mixes appear here as your home feed loads.
            </div>
          );
        }
        return (
          <section className="space-y-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-white/45">
                Made For You
              </p>
              <h2 className="text-xl font-bold tracking-tight text-white">
                Your Daily Vibe Mixes
              </h2>
            </div>

            <div className={`grid gap-4 ${isHalf ? 'grid-cols-1' : 'md:grid-cols-3'}`}>
              {data.dailyMixes.slice(0, 3).map((mix) => (
                <div
                  key={mix.id}
                  className={`auralis-card-surface group flex flex-col justify-between rounded-3xl border ${themePreset.glassClass} backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.08]`}
                >
                  <div className="flex items-start gap-3.5">
                    <div className="auralis-row-thumb grid shrink-0 grid-cols-2 gap-0.5 overflow-hidden rounded-2xl bg-white/10">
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

                  <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-3">
                    <span className="text-[11px] text-white/45">{mix.songs.length} tracks</span>
                    <button
                      type="button"
                      onClick={() => mix.songs.length > 0 && void playTrack(mix.songs[0], mix.songs, 0)}
                      className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-black shadow transition hover:scale-105"
                      style={{ backgroundColor: accentColor }}
                    >
                      <Play className="auralis-icon-sm" fill="currentColor" />
                      <span>Play Mix</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );

      case 'trending_now':
        return (
          <div className={densityClasses.stack}>
            {loading ? (
              <div className={`grid grid-cols-1 gap-3 ${isHalf ? '' : 'md:grid-cols-2'}`}>
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-16 rounded-2xl bg-white/[0.05] animate-pulse" />
                ))}
              </div>
            ) : (
              quickPickSongs.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-widest text-white/45">
                        {data?.personalized ? 'Tuned to your listening DNA' : 'Quick Picks'}
                      </p>
                      <h2 className="text-xl font-bold tracking-tight text-white">
                        {data?.personalized
                          ? data.tasteMix?.playlistName || 'My Taste Mix'
                          : 'Trending in India'}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => void playTrack(quickPickSongs[0], quickPickSongs, 0)}
                      className="rounded-full border border-white/12 bg-white/[0.05] px-4 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/[0.12]"
                    >
                      Play Queue
                    </button>
                  </div>
                  <div
                    className={`grid grid-cols-1 gap-2 rounded-3xl border ${themePreset.glassClass} p-3 backdrop-blur-xl ${
                      isHalf ? '' : 'lg:grid-cols-2'
                    }`}
                  >
                    {quickPickSongs.slice(0, density === 'compact' ? 8 : 10).map((song, idx) => (
                      <SongRow
                        key={`${song.id}-${idx}`}
                        song={song}
                        index={idx}
                        queue={quickPickSongs}
                      />
                    ))}
                  </div>
                </section>
              )
            )}

            {data?.charts.global && data.charts.global.length > 0 && (
              <SectionShelf
                title="Global Top Picks"
                subtitle="Worldwide Charts"
                items={data.charts.global}
              />
            )}

            {data?.youtubeSections.map((secItem, idx) => (
              <SectionShelf
                key={`${secItem.title}-${idx}`}
                title={secItem.title}
                subtitle={secItem.label}
                items={secItem.items}
              />
            ))}
          </div>
        );

      case 'pinned_playlists':
        if (speedDial.length === 0 && playlists.length === 0) {
          if (!editMode) return null;
          return (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 text-xs text-white/50">
              <div className="flex items-center gap-2 font-semibold text-white/75">
                <Pin className="auralis-icon-sm" />
                <span>Pinned &amp; Speed Dial</span>
              </div>
              <p className="mt-1">Create playlists or pin albums/artists to Speed Dial to see them here.</p>
            </div>
          );
        }
        return (
          <section className="space-y-5">
            {speedDial.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-xl font-bold tracking-tight text-white">Speed Dial</h2>
                <div className="auralis-card-grid">
                  {speedDial.slice(0, 6).map((item) => {
                    const href =
                      item.type === 'ALBUM'
                        ? `/album/${encodeURIComponent(item.id)}`
                        : item.type === 'ARTIST'
                          ? `/artist/${encodeURIComponent(item.id)}`
                          : item.type === 'PLAYLIST'
                            ? `/playlist/${encodeURIComponent(item.id)}`
                            : null;

                    const songObj: SongItem | null = !href
                      ? {
                          type: 'song',
                          id: item.id,
                          title: item.title,
                          artists: [{ name: item.subtitle || 'Artist', id: null }],
                          duration: null,
                          thumbnail: item.thumbnail_url ?? '',
                          explicit: item.explicit,
                        }
                      : null;

                    const inner = (
                      <div className={`auralis-row-surface group flex items-center gap-2.5 rounded-2xl border ${themePreset.glassClass} backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.09]`}>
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
                        {songObj && <SongActionMenu track={songObj} size={14} alwaysVisible={false} />}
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
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => songObj && void playTrack(songObj)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && songObj) void playTrack(songObj);
                        }}
                        className="cursor-pointer text-left"
                      >
                        {inner}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {playlists.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold tracking-tight text-white">Your Playlists</h2>
                  <Link href="/library" className="text-xs text-white/55 hover:text-white">
                    View All
                  </Link>
                </div>
                <div className="auralis-card-grid">
                  {playlists.slice(0, 5).map((pl) => (
                    <Link
                      key={pl.id}
                      href={`/playlist/${encodeURIComponent(pl.id)}`}
                      className={`auralis-row-surface group flex items-center gap-3 rounded-2xl border ${themePreset.glassClass} backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.09]`}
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
                </div>
              </div>
            )}
          </section>
        );

      case 'discovery_radar':
        if (discoveryRadarSongs.length === 0) {
          if (!editMode) return null;
          return (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 text-xs text-white/50">
              <div className="flex items-center gap-2 font-semibold text-white/75">
                <Compass className="auralis-icon-sm" />
                <span>Discovery Radar</span>
              </div>
              <p className="mt-1">Connect Spotify or listen to a few tracks to unlock Discovery Radar.</p>
            </div>
          );
        }
        return (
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
        );

      case 'mini_stats':
        return (
          <section className={`auralis-card-surface rounded-3xl border ${themePreset.glassClass} backdrop-blur-2xl`}>
            <div className="flex flex-wrap items-center justify-between gap-4">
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
                  <h2 className="auralis-card-title font-bold text-white">
                    {formatShortDurationMs(activeStats.totalPlayTimeMs)} listened •{' '}
                    {activeStats.totalCompletedPlays} completed plays
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-white/70">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="auralis-icon-sm" style={{ color: accentColor }} />
                  <span>Top Artist: {activeStats.topArtists[0]?.artist ?? 'Play tracks to unlock'}</span>
                </span>
                <Link
                  href="/stats"
                  className="rounded-full border border-white/15 bg-white/[0.06] px-4 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                >
                  Open Stats &amp; Wrapped
                </Link>
              </div>
            </div>
          </section>
        );
    }
  };

  const visibleSections = sections.filter((s) => s.visible);
  const hiddenSections = sections.filter((s) => !s.visible);

  return (
    <div className={`mx-auto max-w-7xl pb-12 ${densityClasses.stack}`}>
      {/* Home Header Customisation Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-semibold uppercase tracking-widest text-white/45">
          Home Dashboard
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
            className="sticky top-2 z-20 space-y-3 rounded-3xl border border-white/20 bg-[#12131d]/92 p-4 shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-bold uppercase tracking-wider text-white/85">
                Customise Dashboard Layout &amp; Theme
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetDashboard}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/75 hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw size={12} />
                  <span>Reset to Default</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleEditMode(false)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400 px-4 py-1.5 text-xs font-bold text-black shadow hover:bg-emerald-300"
                >
                  <Check size={13} />
                  <span>Done</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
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

              {/* Density Selector */}
              <div className="flex items-center gap-1.5">
                <span className="text-white/50">Density:</span>
                <div className="inline-flex rounded-full border border-white/12 bg-white/[0.04] p-0.5">
                  {(['compact', 'comfortable', 'cozy'] as DashboardDensity[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDensity(d)}
                      className={`rounded-full px-3 py-1 text-[11px] font-medium capitalize transition ${
                        density === d ? 'bg-white text-black' : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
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

            {/* Live Tab, Icon & Card Sizing Row */}
            <div className="flex flex-wrap items-center gap-4 border-t border-white/10 pt-3 text-xs">
              {/* Tab Size */}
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

              {/* Icon Size Slider */}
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

              {/* Global Card Size */}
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

      {/* Render Dashboard Widgets in Responsive Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {visibleSections.map((sec) => {
          const fullIdx = sections.findIndex((s) => s.id === sec.id);
          const content = renderSectionContent(sec);
          if (!content) return null;

          const colSpanClass = sec.width === 'half' ? 'lg:col-span-1' : 'lg:col-span-2';
          const widgetStyle = getSectionCardVars(sec.cardSize);

          if (!editMode) {
            return (
              <div key={sec.id} className={`min-w-0 ${colSpanClass}`} style={widgetStyle}>
                {content}
              </div>
            );
          }

          return (
            <div
              key={sec.id}
              draggable
              onDragStart={() => setDragIndex(fullIdx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== fullIdx) {
                  moveSection(dragIndex, fullIdx);
                }
                setDragIndex(null);
              }}
              style={widgetStyle}
              className={`relative min-w-0 rounded-[2rem] border border-dashed border-white/25 bg-white/[0.02] p-3 transition ${colSpanClass}`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/35 px-3 py-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-white/85">
                  <GripVertical size={15} className="cursor-grab text-white/45" />
                  <span>{sec.label}</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Width Toggle (Desktop Half / Full) */}
                  <button
                    type="button"
                    onClick={() =>
                      setSectionWidth(sec.id, sec.width === 'half' ? 'full' : 'half')
                    }
                    title="Toggle desktop column width (Half / Full)"
                    className={`hidden items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition lg:inline-flex ${
                      sec.width === 'half'
                        ? 'bg-sky-400/20 text-sky-200 ring-1 ring-sky-400/35'
                        : 'bg-white/10 text-white/80 hover:bg-white/15'
                    }`}
                  >
                    {sec.width === 'half' ? <Columns2 size={12} /> : <Maximize2 size={12} />}
                    <span>{sec.width === 'half' ? 'Half' : 'Full'}</span>
                  </button>

                  {/* Per-Widget Size Pill (S / M / L) */}
                  <div
                    className="inline-flex rounded-full border border-white/10 bg-white/[0.04] p-0.5"
                    title="Widget Card Size"
                  >
                    {WIDGET_SIZE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSectionCardSize(sec.id, opt.id)}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                          sec.cardSize === opt.id
                            ? 'bg-white text-black'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={fullIdx === 0}
                    onClick={() => moveSection(fullIdx, fullIdx - 1)}
                    title="Move up"
                    className="rounded-full p-1.5 text-white/65 hover:bg-white/10 hover:text-white disabled:opacity-30"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={fullIdx === sections.length - 1}
                    onClick={() => moveSection(fullIdx, fullIdx + 1)}
                    title="Move down"
                    className="rounded-full p-1.5 text-white/65 hover:bg-white/10 hover:text-white disabled:opacity-30"
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSectionVisibility(sec.id)}
                    title="Hide section"
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/85 hover:bg-red-500/20 hover:text-red-200"
                  >
                    <Eye size={13} />
                    <span>Hide</span>
                  </button>
                </div>
              </div>
              {content}
            </div>
          );
        })}
      </div>

      {/* Hidden Widgets Restore Bar in Edit Mode */}
      {editMode && hiddenSections.length > 0 && (
        <div className="rounded-3xl border border-dashed border-white/20 bg-white/[0.03] p-4 backdrop-blur-xl">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/55">
            <EyeOff size={14} />
            <span>Hidden Widgets (tap to restore)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {hiddenSections.map((sec: DashboardSectionConfig) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => toggleSectionVisibility(sec.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-white/85 transition hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-emerald-200"
              >
                <Eye size={12} />
                <span>+ {sec.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
