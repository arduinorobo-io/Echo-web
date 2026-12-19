'use client';

import { motion } from 'framer-motion';
import { Flame, Play, RefreshCw, Sparkles, Wand2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SectionShelf } from '@/components/MediaItemGrid';
import { SongActionMenu } from '@/components/SongActionMenu';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { MOOD_THEMES } from '@/lib/moodEngine';
import { upgradeThumbnail, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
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

export default function HomePage() {
  const user = useAuthStore((s) => s.user);
  const authInitialized = useAuthStore((s) => s.initialized);
  const speedDial = useLibraryStore((s) => s.speedDial);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());
  const detectedMood = usePlayerStore((s) => s.moodOverride ?? s.detectedMood);

  const cachedHome = useFeedCacheStore((s) => s.homeRecs);
  const hydrateFromStorage = useFeedCacheStore((s) => s.hydrateFromStorage);
  const setHomeRecs = useFeedCacheStore((s) => s.setHomeRecs);
  const isCacheFresh = useFeedCacheStore((s) => s.isCacheFresh);

  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        // Keep stale cached tracks visible if backend cold-starts or blips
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
  }, [hydrateFromStorage]);

  useEffect(() => {
    void fetchHomeRecommendations(false);
  }, [fetchHomeRecommendations]);

  const quickPickSongs: SongItem[] =
    data?.tasteMix?.songs && data.tasteMix.songs.length > 0
      ? data.tasteMix.songs
      : data?.charts.india && data.charts.india.length > 0
        ? data.charts.india
        : [];

  const loading = refreshing && !data;

  return (
    <div className="mx-auto max-w-7xl space-y-10 pb-12">
      {/* Hero Greeting + Music Flow Entry Card */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="grid gap-5 lg:grid-cols-3"
      >
        <div className="flex flex-col justify-between rounded-[2rem] border border-white/12 bg-white/[0.045] p-7 backdrop-blur-2xl lg:col-span-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-white/75">
                <Sparkles size={12} style={{ color: accentColor }} />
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
                  <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} />
                  <span>{refreshing ? 'Syncing' : 'Refresh'}</span>
                </button>
              )}
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              {getGreeting(data?.timeOfDay)}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-white/60">
              {data?.personalized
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
                <Play size={14} fill="currentColor" />
                <span>{data?.personalized ? 'Play My Taste Mix' : 'Play Trending Mix'}</span>
              </button>
            )}
            <Link
              href="/ai"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-medium text-white/85 transition hover:bg-white/[0.12]"
            >
              <Wand2 size={14} style={{ color: accentColor }} />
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

        {/* MusicFlowEntryCard */}
        <Link
          href="/flow"
          className="group flex flex-col justify-between rounded-[1.75rem] border border-white/12 bg-white/[0.05] p-6 backdrop-blur-2xl transition hover:border-white/25 hover:bg-white/[0.09]"
        >
          <div className="flex items-start justify-between">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-lg transition duration-300 group-hover:scale-105">
              <Flame size={22} fill="currentColor" />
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

      {/* Speed Dial Pins */}
      {speedDial.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-tight text-white">Speed Dial</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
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
                <div className="group flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.045] p-2.5 backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.09]">
                  <img
                    src={upgradeThumbnail(item.thumbnail_url, 160)}
                    alt={item.title}
                    className={`h-11 w-11 shrink-0 bg-white/10 object-cover ${
                      item.type === 'ARTIST' ? 'rounded-full' : 'rounded-xl'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-white">{item.title}</div>
                    <div className="truncate text-[11px] text-white/50">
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
        </section>
      )}

      {/* Made For You — Daily Mix Vibe Clusters */}
      {data?.dailyMixes && data.dailyMixes.length > 0 && (
        <section className="space-y-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/45">
              Made For You
            </p>
            <h2 className="text-xl font-bold tracking-tight text-white">
              Your Daily Vibe Mixes
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {data.dailyMixes.slice(0, 3).map((mix) => (
              <div
                key={mix.id}
                className="group flex flex-col justify-between rounded-3xl border border-white/12 bg-white/[0.045] p-4 backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.08]"
              >
                <div className="flex items-start gap-3.5">
                  <div className="grid h-16 w-16 shrink-0 grid-cols-2 gap-0.5 overflow-hidden rounded-2xl bg-white/10">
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
                    <h3 className="truncate text-sm font-bold text-white">{mix.title}</h3>
                    <p className="mt-0.5 line-clamp-2 text-xs text-white/55">{mix.subtitle}</p>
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
                    <Play size={12} fill="currentColor" />
                    <span>Play Mix</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quick Picks / Personalized Taste Mix */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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
            <div className="grid grid-cols-1 gap-2 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl lg:grid-cols-2">
              {quickPickSongs.slice(0, 10).map((song, idx) => (
                <SongRow key={`${song.id}-${idx}`} song={song} index={idx} queue={quickPickSongs} />
              ))}
            </div>
          </section>
        )
      )}

      {/* Spotify Recommendations when connected */}
      {data?.spotify.connected && data.spotify.recommendedTracks.length > 0 && (
        <SectionShelf
          title={data.spotify.greeting || 'Matched from Spotify'}
          subtitle="Spotify Taste Bridge"
          items={data.spotify.recommendedTracks}
        />
      )}

      {/* Global Charts Fallback */}
      {data?.charts.global && data.charts.global.length > 0 && (
        <SectionShelf
          title="Global Top Picks"
          subtitle="Worldwide Charts"
          items={data.charts.global}
        />
      )}

      {/* YouTube Music Home Carousels */}
      {data?.youtubeSections.map((sec, idx) => (
        <SectionShelf
          key={`${sec.title}-${idx}`}
          title={sec.title}
          subtitle={sec.label}
          items={sec.items}
        />
      ))}
    </div>
  );
}
