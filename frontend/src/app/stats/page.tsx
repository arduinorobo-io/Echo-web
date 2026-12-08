'use client';

import { BarChart3, Clock, Disc, Music2, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { upgradeThumbnail, type StatsSummaryResult } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlayerStore } from '@/store/usePlayerStore';

function formatHoursMinutes(ms: number): string {
  const totalMinutes = Math.round(ms / 60_000);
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

  const [stats, setStats] = useState<StatsSummaryResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    api
      .statsSummary()
      .then(setStats)
      .catch(() => setStats(null))
      .finally(() => setLoading(false));
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) {
    return (
      <div className="mx-auto my-12 flex max-w-lg flex-col items-center rounded-3xl border border-white/12 bg-white/[0.04] p-10 text-center backdrop-blur-2xl">
        <BarChart3 size={36} className="mb-4 text-white/50" />
        <h1 className="text-xl font-bold text-white">Sign in to view your Listening Stats</h1>
        <p className="mt-2 text-sm text-white/60">
          Echo tracks your completed plays, listen time, and favorite artists across every session.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="mt-6 rounded-full bg-white px-6 py-2.5 text-xs font-semibold text-black"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      <div>
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/45">
          <BarChart3 size={14} style={{ color: accentColor }} />
          <span>Taste Telemetry</span>
        </div>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
          Listening Stats
        </h1>
      </div>

      {loading || !stats ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-3xl bg-white/[0.05] animate-pulse" />
          ))}
        </div>
      ) : (
        <>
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
                <div className="space-y-2">
                  {stats.topTracks.slice(0, 10).map((t, i) => (
                    <button
                      key={t.track_key}
                      type="button"
                      onClick={() => {
                        if (!t.video_id) return;
                        void playTrack({
                          type: 'song',
                          id: t.video_id,
                          title: t.title,
                          artists: [{ name: t.artist, id: null }],
                          duration: null,
                          thumbnail: t.artwork_url ?? '',
                          explicit: false,
                        });
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-white/[0.07]"
                    >
                      <span className="w-5 text-xs font-semibold text-white/40">{i + 1}</span>
                      <img
                        src={upgradeThumbnail(t.artwork_url, 120)}
                        alt={t.title}
                        className="h-10 w-10 rounded-xl bg-white/10 object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-white">{t.title}</div>
                        <div className="truncate text-xs text-white/50">{t.artist}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-semibold text-white/80">
                          {t.play_count} plays
                        </div>
                        <div className="text-[11px] text-white/40">
                          {formatHoursMinutes(t.total_play_time_ms)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Top Artists */}
            <section className="space-y-3 rounded-3xl border border-white/12 bg-white/[0.04] p-5 backdrop-blur-2xl">
              <h2 className="text-lg font-bold text-white">Top Artists</h2>
              {stats.topArtists.length === 0 ? (
                <p className="py-6 text-sm text-white/45">No artist data recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {stats.topArtists.slice(0, 10).map((a, i) => (
                    <div
                      key={a.artist}
                      className="flex items-center justify-between rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-3"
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
          </div>
        </>
      )}
    </div>
  );
}
