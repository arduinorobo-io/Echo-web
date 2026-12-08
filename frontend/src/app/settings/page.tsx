'use client';

import { Settings as SettingsIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { MOOD_THEMES } from '@/lib/moodEngine';
import type { AnimationIntensity, MoodType } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const preferences = useLibraryStore((s) => s.preferences);
  const updatePreferences = useLibraryStore((s) => s.updatePreferences);

  const moodOverride = usePlayerStore((s) => s.moodOverride);
  const setMoodOverride = usePlayerStore((s) => s.setMoodOverride);
  const animationIntensity = usePlayerStore((s) => s.animationIntensity);
  const setAnimationIntensity = usePlayerStore((s) => s.setAnimationIntensity);

  const [lastFmInput, setLastFmInput] = useState(preferences.lastfm_username ?? '');
  const [backendMode, setBackendMode] = useState<'direct' | 'iframe' | 'unknown'>('unknown');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setLastFmInput(preferences.lastfm_username ?? '');
  }, [preferences.lastfm_username]);

  useEffect(() => {
    api
      .health()
      .then((h) => setBackendMode(h.streamMode))
      .catch(() => setBackendMode('unknown'));
  }, []);

  const flashSaved = () => {
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8 pb-12">
      <div className="flex items-end justify-between">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/45">
            <SettingsIcon size={14} />
            <span>Preferences</span>
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">Settings</h1>
        </div>
        {savedNotice && (
          <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs text-emerald-200">
            Saved
          </span>
        )}
      </div>

      {/* Emotional Backdrop & Mood Theme */}
      <section className="space-y-4 rounded-[1.75rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl">
        <h2 className="text-base font-bold text-white">Emotional Mood Backdrop</h2>
        <div className="space-y-3">
          <div className="text-xs text-white/55">Theme Mode</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMoodOverride(null)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                moodOverride === null
                  ? 'bg-white text-black'
                  : 'border border-white/12 bg-white/[0.05] text-white/75'
              }`}
            >
              Auto Detect per Track
            </button>
            {(Object.keys(MOOD_THEMES) as MoodType[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMoodOverride(m)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  moodOverride === m
                    ? 'border-white/35 bg-white text-black'
                    : 'border-white/12 bg-white/[0.05] text-white/75 hover:bg-white/10'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: MOOD_THEMES[m].accentHex }}
                />
                <span>{MOOD_THEMES[m].label}</span>
              </button>
            ))}
          </div>

          <div className="pt-2 text-xs text-white/55">Particle & Canvas Animation Intensity</div>
          <div className="inline-flex rounded-2xl bg-white/[0.05] p-1">
            {(['full', 'subtle', 'off'] as AnimationIntensity[]).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setAnimationIntensity(level)}
                className={`rounded-xl px-4 py-1.5 text-xs font-medium capitalize transition ${
                  animationIntensity === level
                    ? 'bg-white text-black'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Playback & Filtering Preferences */}
      <section className="space-y-4 rounded-[1.75rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Playback & Discovery Filters</h2>
          <span className="rounded-full border border-white/12 bg-white/[0.05] px-3 py-1 text-[11px] text-white/70">
            Stream Mode: <strong className="uppercase text-white">{backendMode}</strong>
          </span>
        </div>

        <div className="divide-y divide-white/10">
          {[
            {
              key: 'hide_explicit' as const,
              title: 'Hide Explicit Tracks',
              desc: 'Skip explicit content during recommendations & Spotify matching',
              val: preferences.hide_explicit,
            },
            {
              key: 'hide_video_songs' as const,
              title: 'Hide Music Videos in Feeds',
              desc: 'Prefer studio ATV audio tracks in Music Flow & Quick Picks',
              val: preferences.hide_video_songs,
            },
            {
              key: 'data_saver' as const,
              title: 'Data Saver',
              desc: 'Lower bandwidth media choices across discovery feeds',
              val: preferences.data_saver,
            },
          ].map((row) => (
            <div key={row.key} className="flex items-center justify-between py-3.5">
              <div>
                <div className="text-sm font-medium text-white">{row.title}</div>
                <div className="text-xs text-white/50">{row.desc}</div>
              </div>
              <button
                type="button"
                disabled={!user}
                onClick={async () => {
                  await updatePreferences({ [row.key]: !row.val });
                  flashSaved();
                }}
                className={`h-6 w-11 rounded-full p-0.5 transition ${
                  row.val ? 'bg-emerald-400' : 'bg-white/20'
                } ${!user ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    row.val ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!user) return;
            await updatePreferences({ lastfm_username: lastFmInput.trim() || null });
            flashSaved();
          }}
          className="flex flex-col gap-2 pt-2 sm:flex-row sm:items-center"
        >
          <input
            type="text"
            disabled={!user}
            value={lastFmInput}
            onChange={(e) => setLastFmInput(e.target.value)}
            placeholder={
              user ? 'Optional Last.fm username for taste sync' : 'Sign in to sync Last.fm'
            }
            className="flex-1 rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-2 text-sm text-white placeholder-white/35 outline-none disabled:opacity-45"
          />
          <button
            type="submit"
            disabled={!user}
            className="rounded-2xl bg-white px-5 py-2 text-xs font-semibold text-black disabled:opacity-40"
          >
            Save Last.fm
          </button>
        </form>
      </section>
    </div>
  );
}
