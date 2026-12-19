'use client';

import { BarChart3, Clock, Disc, Music2, RefreshCw, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AuralisWrappedModal } from '@/components/AuralisWrappedModal';
import { SongActionMenu } from '@/components/SongActionMenu';
import { api } from '@/lib/api';
import { upgradeThumbnail, type SongItem, type StatsSummaryResult } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useFeedCacheStore } from '@/store/useFeedCacheStore';
import { usePlayerStore } from '@/store/usePlayerStore';

function formatHoursMinutes(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalMinutes = Math.round(safeMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

export default function StatsPage() {
  const user = useAuthStore((s) => s.user);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const cachedStats = useFeedCacheStore((s) => s.statsSummary);
  const localStats = useFeedCacheStore((s) => s.localStats);
  const hydrateFromStorage = useFeedCacheStore((s) => s.hydrateFromStorage);
  const setStatsSummary = useFeedCacheStore((s) => s.setStatsSummary);
  const isCacheFresh = useFeedCacheStore((s) => s.isCacheFresh);

  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wrappedOpen, setWrappedOpen] = useState(false);

  useEffect(() => {
    hydrateFromStorage();
  }, [hydrateFromStorage]);

  const userStats: StatsSummaryResult | null =
    user && cachedStats?.key === user.id ? cachedStats.data : null;

  const fetchStats = useCallback(
    async (force = false) => {
      if (!user) return;
      const latest = useFeedCacheStore.getState().statsSummary;
      const isFresh = latest && latest.key === user.id && isCacheFresh(latest.fetchedAt);
      if (!force && isFresh) return;

      if (!latest || force) setRefreshing(true);
      setError(null);
      try {
        const res = await api.statsSummary();
        setStatsSummary(user.id, res);
      } catch (err) {
        if (!useFeedCacheStore.getState().statsSummary) {
          setError(err instanceof Error ? err.message : 'Unable to load listening stats');
        }
      } finally {
        setRefreshing(false);
      }
    },
    [user, isCacheFresh, setStatsSummary],
  );

  useEffect(() => {
    if (user) {
      void fetchStats(false);
    }
  }, [user?.id, fetchStats]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderStatsDashboard = (stats: StatsSummaryResult, isLocalPreview: boolean) => {
    const isEmpty =
      stats.uniqueTracksPlayed === 0 &&
      stats.totalCompletedPlays === 0 &&
      stats.totalPlayTimeMs === 0 &&
      stats.recentEvents.length === 0;

    if (isEmpty) {
      return (
        <div className="mx-auto my-8 flex max-w-lg flex-col items-center rounded-3xl border border-white/12 bg-white/[0.04] p-10 text-center backdrop-blur-2xl">
          <Music2 size={36} className="mb-4 text-white/45" style={{ color: accentColor }} />
          <h2 className="text-lg font-bold text-white">Your Listening Story Starts Here</h2>
          <p className="mt-2 text-sm text-white/60">
            Play tracks across Auralis to unlock your total listen time, top tracks, favorite artists, and personalized Daily Mixes.
          </p>
        </div>
      );
    }

    return (
      <>
        {isLocalPreview && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.04] px-4 py-3 text-xs text-white/75">
            <span>Showing local session listening stats on this device. Sign in to sync across devices.</span>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-white/90"
            >
              Sign In
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            {
              label: 'Time Listened',
              value: formatHoursMinutes(stats.totalPlayTimeMs),
              icon: Clock,
            },
            {
              label: 'Completed Plays',
              value: String(stats.totalCompletedPlays),
              icon: Disc,
            },
            {
              label: 'Unique Tracks',
              value: String(stats.uniqueTracksPlayed),
              icon: Music2,
            },
            {
              label: 'Skips Logged',
              value: String(stats.totalSkips),
              icon: Sparkles,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-3xl border border-white/12 bg-white/[0.045] p-5 backdrop-blur-2xl"
              >
                <Icon size={17} className="mb-3 text-white/55" style={{ color: accentColor }} />
                <div className="text-2xl font-extrabold text-white">{card.value}</div>
                <div className="mt-0.5 text-xs text-white/50">{card.label}</div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Top Tracks */}
          <section className="space-y-3 rounded-3xl border border-white/12 bg-white/[0.04] p-5 backdrop-blur-2xl">
            <h2 className="text-lg font-bold text-white">Most Played Tracks</h2>
            {stats.topTracks.length === 0 ? (
              <p className="py-6 text-sm text-white/45">Play a few songs to populate top tracks.</p>
            ) : (
              <div className="space-y-1.5">
                {stats.topTracks.slice(0, 10).map((t, i) => {
                  const songObj: SongItem | null = t.video_id
                    ? {
                        type: 'song',
                        id: t.video_id,
                        title: t.title,
                        artists: [{ name: t.artist || 'Unknown Artist', id: null }],
                        duration: null,
                        thumbnail: t.artwork_url ?? '',
                        explicit: false,
                      }
                    : null;

                  return (
                    <div
                      key={`${t.track_key}-${i}`}
                      className="group flex items-center gap-3 rounded-2xl p-2 transition hover:bg-white/[0.07]"
                    >
                      <button
                        type="button"
                        onClick={() => songObj && void playTrack(songObj)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span className="w-5 shrink-0 text-xs font-semibold text-white/40">
                          {i + 1}
                        </span>
                        <img
                          src={upgradeThumbnail(t.artwork_url, 120)}
                          alt={t.title}
                          className="h-10 w-10 shrink-0 rounded-xl bg-white/10 object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-white">{t.title}</div>
                          <div className="truncate text-xs text-white/50">
                            {t.artist || 'Unknown Artist'}
                          </div>
                        </div>
                      </button>
                      <div className="text-right">
                        <div className="text-xs font-semibold text-white/80">
                          {t.play_count} plays
                        </div>
                        <div className="text-[11px] text-white/40">
                          {formatHoursMinutes(t.total_play_time_ms)}
                        </div>
                      </div>
                      {songObj && <SongActionMenu track={songObj} size={15} alwaysVisible={false} />}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Top Artists & Recent Activity */}
          <div className="space-y-6">
            <section className="space-y-3 rounded-3xl border border-white/12 bg-white/[0.04] p-5 backdrop-blur-2xl">
              <h2 className="text-lg font-bold text-white">Top Artists</h2>
              {stats.topArtists.length === 0 ? (
                <p className="py-6 text-sm text-white/45">No artist data recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {stats.topArtists.slice(0, 8).map((a, i) => (
                    <div
                      key={`${a.artist}-${i}`}
                      className="flex items-center justify-between rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-5 text-xs font-semibold text-white/40">{i + 1}</span>
                        <span className="text-sm font-semibold text-white">{a.artist}</span>
                      </div>
                      <div className="text-xs text-white/60">
                        {a.playCount} plays • {formatHoursMinutes(a.totalPlayTimeMs)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {stats.recentEvents.length > 0 && (
              <section className="space-y-3 rounded-3xl border border-white/12 bg-white/[0.04] p-5 backdrop-blur-2xl">
                <h2 className="text-lg font-bold text-white">Recent Listens</h2>
                <div className="space-y-2">
                  {stats.recentEvents.slice(0, 6).map((ev, idx) => (
                    <div
                      key={`${ev.song_id}-${ev.played_at}-${idx}`}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-white/5 bg-white/[0.03] px-3.5 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {ev.thumbnail_url && (
                          <img
                            src={upgradeThumbnail(ev.thumbnail_url, 120)}
                            alt={ev.title ?? ev.song_id}
                            className="h-8 w-8 shrink-0 rounded-lg bg-white/10 object-cover"
                          />
                        )}
                        <span className="truncate text-xs font-medium text-white">
                          {ev.title || ev.song_id}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-white/45">
                        {Math.max(1, Math.round(ev.play_time / 1000))}s
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </>
    );
  };

  if (!user) {
    const hasLocalActivity =
      localStats.uniqueTracksPlayed > 0 ||
      localStats.totalPlayTimeMs > 0 ||
      localStats.recentEvents.length > 0;

    return (
      <div className="mx-auto max-w-6xl space-y-8 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/15 bg-gradient-to-r from-white/[0.08] via-white/[0.04] to-transparent p-6 backdrop-blur-2xl">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-white/60">
              <Sparkles size={13} style={{ color: accentColor }} />
              <span>Your Story In Sound</span>
            </div>
            <h2 className="text-xl font-extrabold text-white">Auralis Wrapped</h2>
            <p className="text-xs text-white/60">
              Replay your top tracks, vibe aura, and export a story poster.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setWrappedOpen(true)}
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-black shadow-lg transition hover:brightness-110"
            style={{ backgroundColor: accentColor }}
          >
            <Sparkles size={14} />
            <span>View Your Auralis Wrapped</span>
          </button>
        </div>

        <div className="mx-auto my-6 flex max-w-lg flex-col items-center rounded-3xl border border-white/12 bg-white/[0.04] p-9 text-center backdrop-blur-2xl">
          <BarChart3 size={36} className="mb-4 text-white/50" style={{ color: accentColor }} />
          <h1 className="text-xl font-bold text-white">Sign in to sync your Listening Stats</h1>
          <p className="mt-2 text-sm text-white/60">
            Auralis tracks your completed plays, listen time, and favorite artists across every session.
          </p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="mt-6 rounded-full bg-white px-6 py-2.5 text-xs font-semibold text-black hover:bg-white/90"
          >
            Sign In / Create Account
          </button>
        </div>

        {hasLocalActivity && renderStatsDashboard(localStats, true)}

        <AuralisWrappedModal
          open={wrappedOpen}
          onClose={() => setWrappedOpen(false)}
          stats={localStats}
          userEmail={null}
          accentColor={accentColor}
        />
      </div>
    );
  }

  const activeStats: StatsSummaryResult = userStats ?? {
    totalPlayTimeMs: 0,
    totalCompletedPlays: 0,
    totalSkips: 0,
    uniqueTracksPlayed: 0,
    topTracks: [],
    topArtists: [],
    recentEvents: [],
    monthlyPlayCounts: [],
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      {/* Auralis Wrapped Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/15 bg-gradient-to-r from-white/[0.08] via-white/[0.04] to-transparent p-6 backdrop-blur-2xl">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-white/60">
            <Sparkles size={13} style={{ color: accentColor }} />
            <span>Your Story In Sound</span>
          </div>
          <h2 className="text-xl font-extrabold text-white">Auralis Wrapped</h2>
          <p className="text-xs text-white/60">
            Swipe through your listening minutes, top artist, track on repeat & exportable receipt poster.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setWrappedOpen(true)}
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-black shadow-lg transition hover:brightness-110"
          style={{ backgroundColor: accentColor }}
        >
          <Sparkles size={14} />
          <span>View Your Auralis Wrapped</span>
        </button>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/45">
            <BarChart3 size={14} style={{ color: accentColor }} />
            <span>Taste Telemetry</span>
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
            Listening Stats
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void fetchStats(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-4 py-1.5 text-xs font-medium text-white/75 transition hover:bg-white/12 hover:text-white disabled:opacity-45"
        >
          <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-amber-400/25 bg-amber-500/10 p-4 text-xs text-amber-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void fetchStats(true)}
            className="rounded-full bg-amber-400/20 px-3 py-1 font-semibold text-amber-100"
          >
            Retry
          </button>
        </div>
      )}

      {refreshing && !userStats ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-3xl bg-white/[0.05] animate-pulse" />
          ))}
        </div>
      ) : (
        renderStatsDashboard(activeStats, false)
      )}

      <AuralisWrappedModal
        open={wrappedOpen}
        onClose={() => setWrappedOpen(false)}
        stats={activeStats}
        userEmail={user.email ?? null}
        accentColor={accentColor}
      />
    </div>
  );
}
