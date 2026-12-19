'use client';

import { motion } from 'framer-motion';
import { Compass, RefreshCw, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SectionShelf } from '@/components/MediaItemGrid';
import { api } from '@/lib/api';
import { MOOD_THEMES } from '@/lib/moodEngine';
import type { HomePage as HomePageData, MoodType } from '@/lib/types';
import { useFeedCacheStore } from '@/store/useFeedCacheStore';
import { usePlayerStore } from '@/store/usePlayerStore';

const MOOD_CARDS: Array<{ id: MoodType; query: string }> = [
  { id: 'romantic', query: 'Best romantic Bollywood and acoustic love songs' },
  { id: 'sad', query: 'Emotional heartbreak and melancholic Hindi English songs' },
  { id: 'chill', query: 'Late night lofi chill indie songs' },
  { id: 'energetic', query: 'High energy Punjabi dance party hits' },
  { id: 'dreamy', query: 'Dreamy synthwave shoegaze nocturnal songs' },
  { id: 'peaceful', query: 'Peaceful sufi instrumental meditation music' },
];

export default function ExplorePage() {
  const cachedExplore = useFeedCacheStore((s) => s.exploreHome);
  const hydrateFromStorage = useFeedCacheStore((s) => s.hydrateFromStorage);
  const setExploreHome = useFeedCacheStore((s) => s.setExploreHome);
  const isCacheFresh = useFeedCacheStore((s) => s.isCacheFresh);

  const [overrideHome, setOverrideHome] = useState<HomePageData | null>(null);
  const [loading, setLoading] = useState(false);

  const setMoodOverride = usePlayerStore((s) => s.setMoodOverride);
  const playTrack = usePlayerStore((s) => s.playTrack);

  useEffect(() => {
    hydrateFromStorage();
  }, [hydrateFromStorage]);

  const home = overrideHome ?? cachedExplore?.data ?? null;

  useEffect(() => {
    const cache = useFeedCacheStore.getState().exploreHome;
    if (cache && isCacheFresh(cache.fetchedAt)) {
      return;
    }

    if (!cache) setLoading(true);
    api
      .home()
      .then((res) => {
        setExploreHome(res);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isCacheFresh, setExploreHome]);

  const launchMoodRadio = async (mood: MoodType, query: string) => {
    setMoodOverride(mood);
    try {
      const res = await api.search(query, 'SONG');
      const songs = res.items.filter((i) => i.type === 'song');
      if (songs.length > 0) {
        await playTrack(songs[0], songs, 0);
      }
    } catch {
      // Ignore
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-10 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/45">
            <Compass size={14} />
            <span>Explore</span>
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
            Moods, Vibes & Charts
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            setOverrideHome(null);
            setLoading(true);
            api
              .home({ refresh: true })
              .then((res) => setExploreHome(res))
              .catch(() => {})
              .finally(() => setLoading(false));
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3.5 py-1.5 text-xs text-white/70 transition hover:bg-white/12 hover:text-white"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          <span>Refresh Charts</span>
        </button>
      </div>

      {/* Emotional Mood Launchers */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-white/60" />
          <h2 className="text-lg font-bold text-white">Tap a Mood to Shift Atmosphere & Play</h2>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MOOD_CARDS.map((card, i) => {
            const theme = MOOD_THEMES[card.id];
            return (
              <motion.button
                key={card.id}
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                whileHover={{ y: -2 }}
                onClick={() => void launchMoodRadio(card.id, card.query)}
                className="flex items-center justify-between rounded-3xl border border-white/12 bg-white/[0.045] p-5 text-left backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.08]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{
                        backgroundColor: theme.accentHex,
                        boxShadow: `0 0 12px ${theme.accentHex}`,
                      }}
                    />
                    <span className="text-base font-bold text-white">{theme.label}</span>
                  </div>
                  <p className="mt-1 text-xs text-white/55">{theme.tagline}</p>
                </div>
                <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-white/85">
                  Tune In
                </span>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* Filter Chips from YouTube Music */}
      {home?.chips && home.chips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {home.chips.map((chip) => (
            <button
              key={chip.title}
              type="button"
              onClick={async () => {
                if (!chip.endpoint) return;
                setLoading(true);
                const next = await api
                  .home({ browseId: chip.endpoint.browseId, params: chip.endpoint.params ?? undefined })
                  .catch(() => null);
                if (next) setOverrideHome(next);
                setLoading(false);
              }}
              className="rounded-full border border-white/12 bg-white/[0.05] px-4 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/15 hover:text-white"
            >
              {chip.title}
            </button>
          ))}
        </div>
      )}

      {loading && !home ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="aspect-square rounded-3xl bg-white/[0.05] animate-pulse" />
          ))}
        </div>
      ) : (
        home?.sections.map((sec, idx) => (
          <SectionShelf
            key={`${sec.title}-${idx}`}
            title={sec.title}
            subtitle={sec.label}
            items={sec.items}
          />
        ))
      )}
    </div>
  );
}
