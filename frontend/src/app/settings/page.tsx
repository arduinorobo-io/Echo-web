'use client';

import { CircadianAndSnoozeSettings } from '@/components/SnoozedItemsSection';

import {
  Download,
  ExternalLink,
  HardDrive,
  Mail,
  RotateCcw,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  APP_NAME,
  APP_TAGLINE,
  DEVELOPER_EMAIL,
  DEVELOPER_GITHUB,
  DEVELOPER_NAME,
} from '@/config/brand';
import { api } from '@/lib/api';
import { MOOD_THEMES } from '@/lib/moodEngine';
import type { AnimationIntensity, MoodType } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useDashboardStore } from '@/store/useDashboardStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { useOfflineStore } from '@/store/useOfflineStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { usePwaStore } from '@/store/usePwaStore';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  const preferences = useLibraryStore((s) => s.preferences);
  const updatePreferences = useLibraryStore((s) => s.updatePreferences);

  const moodOverride = usePlayerStore((s) => s.moodOverride);
  const setMoodOverride = usePlayerStore((s) => s.setMoodOverride);
  const animationIntensity = usePlayerStore((s) => s.animationIntensity);
  const setAnimationIntensity = usePlayerStore((s) => s.setAnimationIntensity);
  const sponsorBlockEnabled = usePlayerStore((s) => s.sponsorBlockEnabled);
  const setSponsorBlockEnabled = usePlayerStore((s) => s.setSponsorBlockEnabled);
  const softVolumeRamp = usePlayerStore((s) => s.softVolumeRamp);
  const setSoftVolumeRamp = usePlayerStore((s) => s.setSoftVolumeRamp);

  const introEnabled = useDashboardStore((s) => s.introEnabled);
  const setIntroEnabled = useDashboardStore((s) => s.setIntroEnabled);
  const triggerReplayIntro = useDashboardStore((s) => s.triggerReplayIntro);

  const [lastFmInput, setLastFmInput] = useState(preferences.lastfm_username ?? '');
  const [backendMode, setBackendMode] = useState<'direct' | 'iframe' | 'unknown'>('unknown');
  const [savedNotice, setSavedNotice] = useState(false);

  const installPrompt = usePwaStore((s) => s.installPrompt);
  const isInstalled = usePwaStore((s) => s.isInstalled);
  const promptInstall = usePwaStore((s) => s.promptInstall);

  const offlineTracks = useOfflineStore((s) => s.tracks);
  const offlineBytes = useOfflineStore((s) => s.totalBytes);
  const clearCache = useOfflineStore((s) => s.clearCache);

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

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                <Sparkles size={14} className="text-sky-400" />
                <span>Intro Animation</span>
              </div>
              <div className="text-xs text-white/50">
                Play the 3-second kinetic Auralis audio launch splash on fresh app open
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={triggerReplayIntro}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/15"
              >
                <RotateCcw size={12} />
                <span>Replay Intro</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIntroEnabled(!introEnabled);
                  flashSaved();
                }}
                aria-label="Toggle Intro Animation"
                className={`h-6 w-11 rounded-full p-0.5 transition ${
                  introEnabled ? 'bg-emerald-400' : 'bg-white/20'
                }`}
              >
                <span
                  className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    introEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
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
          <div className="flex items-center justify-between py-3.5">
            <div>
              <div className="text-sm font-medium text-white">SponsorBlock Auto-Skip</div>
              <div className="text-xs text-white/50">
                Automatically skip non-music intros, skits &amp; outros (`music_offtopic`) during playback
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSponsorBlockEnabled(!sponsorBlockEnabled);
                flashSaved();
              }}
              aria-label="Toggle SponsorBlock Auto-Skip"
              className={`h-6 w-11 rounded-full p-0.5 transition ${
                sponsorBlockEnabled ? 'bg-emerald-400' : 'bg-white/20'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  sponsorBlockEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <div>
              <div className="text-sm font-medium text-white">Soft Volume Ramp</div>
              <div className="text-xs text-white/50">
                Gently fade tracks in from 15% to target volume over 1.2s on start &amp; skip
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSoftVolumeRamp(!softVolumeRamp);
                flashSaved();
              }}
              aria-label="Toggle Soft Volume Ramp"
              className={`h-6 w-11 rounded-full p-0.5 transition ${
                softVolumeRamp ? 'bg-emerald-400' : 'bg-white/20'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  softVolumeRamp ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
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

      {/* PWA App Install & Offline IndexedDB Cache */}
      <section className="space-y-4 rounded-[1.75rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl">
        <h2 className="text-base font-bold text-white">App & Offline Storage</h2>
        <div className="divide-y divide-white/10">
          <div className="flex items-center justify-between py-3">
            <div>
              <div className="text-sm font-medium text-white">Install Echo Web as Desktop / Mobile App</div>
              <div className="text-xs text-white/50">
                {isInstalled
                  ? 'Running in standalone installed mode.'
                  : installPrompt
                    ? 'Ready to install with offline shell support.'
                    : 'Use your browser menu ("Install app" / "Add to Home Screen") if prompted.'}
              </div>
            </div>
            {installPrompt && !isInstalled && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400 px-4 py-2 text-xs font-semibold text-black hover:bg-emerald-300"
              >
                <Download size={14} />
                <span>Install App</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between pt-3">
            <div className="flex items-center gap-3">
              <HardDrive size={18} className="text-white/55" />
              <div>
                <div className="text-sm font-medium text-white">
                  Offline Downloads ({offlineTracks.length} tracks)
                </div>
                <div className="text-xs text-white/50">
                  Using {(offlineBytes / (1024 * 1024)).toFixed(2)} MB in browser IndexedDB
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={offlineTracks.length === 0}
              onClick={() => {
                void clearCache();
                flashSaved();
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-red-400/30 bg-red-500/10 px-4 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/20 disabled:opacity-40"
            >
              <Trash2 size={13} />
              <span>Clear Cache</span>
            </button>
          </div>
        </div>
      </section>

      {/* Circadian Auto-Mood & 30-Day Snoozed Items */}
      <CircadianAndSnoozeSettings onSaved={flashSaved} />

      {/* About & Developer */}
      <section className="space-y-3 rounded-[1.75rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl">
        <h2 className="text-base font-bold text-white">About &amp; Developer</h2>
        <div className="space-y-1">
          <div className="text-sm font-semibold text-white">{APP_NAME}</div>
          <p className="text-xs text-white/50">{APP_TAGLINE}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
          <div className="text-xs text-white/75">
            Crafted by <span className="font-semibold text-white">{DEVELOPER_NAME}</span>
          </div>
          {DEVELOPER_GITHUB || DEVELOPER_EMAIL ? (
            <div className="flex flex-wrap items-center gap-2">
              {DEVELOPER_GITHUB && (
                <a
                  href={DEVELOPER_GITHUB}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs text-white/85 transition hover:bg-white/15"
                >
                  <ExternalLink size={12} />
                  <span>GitHub</span>
                </a>
              )}
              {DEVELOPER_EMAIL && (
                <a
                  href={`mailto:${DEVELOPER_EMAIL}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs text-white/85 transition hover:bg-white/15"
                >
                  <Mail size={12} />
                  <span>Email</span>
                </a>
              )}
            </div>
          ) : (
            <span className="text-[11px] italic text-white/40">
              Contact details coming soon
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
