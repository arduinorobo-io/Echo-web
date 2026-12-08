'use client';

import { CloudRain, Moon, Play, PlusCircle, Sparkles, Sun, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { formatArtists, type SongItem } from '@/lib/types';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

const ATMOSPHERE_PRESETS = [
  {
    id: 'rainy',
    label: 'Rainy Monsoon',
    icon: CloudRain,
    weather: {
      condition: 'Rainy',
      weatherEmoji: '🌧️',
      temperature: 22,
      feelsLike: 21,
      humidity: 88,
      windSpeed: 14,
      isDay: false,
    },
    promptHint: 'Cozy rainy evening Bollywood lofi, acoustic Hindi and warm indie tracks',
  },
  {
    id: 'night',
    label: 'Midnight Drive',
    icon: Moon,
    weather: {
      condition: 'Clear Night',
      weatherEmoji: '🌙',
      temperature: 19,
      feelsLike: 18,
      humidity: 60,
      windSpeed: 8,
      isDay: false,
    },
    promptHint: 'Atmospheric late night synthwave, slowed R&B, and dreamy Hindi songs',
  },
  {
    id: 'sunny',
    label: 'Golden Morning',
    icon: Sun,
    weather: {
      condition: 'Sunny & Bright',
      weatherEmoji: '☀️',
      temperature: 26,
      feelsLike: 27,
      humidity: 45,
      windSpeed: 10,
      isDay: true,
    },
    promptHint: 'Uplifting feel-good morning indie pop, acoustic sunrise, fresh energy',
  },
];

export default function AiPlaylistPage() {
  const createPlaylist = useLibraryStore((s) => s.createPlaylist);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState(15);
  const [selectedWeather, setSelectedWeather] = useState<(typeof ATMOSPHERE_PRESETS)[number] | null>(
    null,
  );
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [generated, setGenerated] = useState<{
    playlistId: string;
    name: string;
    songs: SongItem[];
    persisted: boolean;
  } | null>(null);

  const [modifyPrompt, setModifyPrompt] = useState('');
  const [modifying, setModifying] = useState(false);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() && !selectedWeather) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await api.aiGeneratePlaylist({
        prompt: prompt.trim() || selectedWeather?.promptHint || '',
        numberOfSongs: count,
        weatherInfo: selectedWeather?.weather ?? null,
        persist: true,
      });
      setGenerated({
        playlistId: res.playlistId,
        name: res.name,
        songs: res.songs,
        persisted: res.persisted,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate AI playlist');
    } finally {
      setGenerating(false);
    }
  };

  const handleModify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!generated || !modifyPrompt.trim()) return;
    setModifying(true);
    try {
      const res = await api.aiModifyPlaylist({
        playlistId: generated.persisted ? generated.playlistId : undefined,
        currentSongs: generated.songs.map((s, idx) => ({
          id: idx,
          title: s.title,
          artist: formatArtists(s.artists),
        })),
        prompt: modifyPrompt.trim(),
      });
      const removed = new Set(res.removedIds.map((x) => String(x)));
      setGenerated((prev) =>
        prev
          ? {
              ...prev,
              songs: [
                ...prev.songs.filter((_, i) => !removed.has(String(i))),
                ...res.addedSongs,
              ],
            }
          : null,
      );
      setModifyPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI modification failed');
    } finally {
      setModifying(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 pb-12">
      <div>
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/45">
          <Wand2 size={14} style={{ color: accentColor }} />
          <span>Gemini Curator</span>
        </div>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
          AI Playlist Generator
        </h1>
        <p className="mt-1 text-sm text-white/60">
          Describe a feeling, story, movie scene, or weather vibe. Echo curates verified tracks with Gemini and resolves playable streams automatically.
        </p>
      </div>

      <form
        onSubmit={handleGenerate}
        className="space-y-5 rounded-[2rem] border border-white/12 bg-white/[0.045] p-6 backdrop-blur-2xl"
      >
        <div>
          <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-white/50">
            Prompt / Feeling
          </label>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g., Nostalgic 2010s Bollywood romantic songs for a quiet 2 AM hostel walk..."
            className="w-full resize-none rounded-2xl border border-white/12 bg-white/[0.05] p-4 text-sm text-white placeholder-white/35 outline-none focus:border-white/35"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-white/50">Atmosphere Preset:</span>
            {ATMOSPHERE_PRESETS.map((preset) => {
              const Icon = preset.icon;
              const active = selectedWeather?.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSelectedWeather(active ? null : preset);
                    if (!prompt.trim()) setPrompt(preset.promptHint);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-white/35 bg-white text-black'
                      : 'border-white/12 bg-white/[0.05] text-white/75 hover:bg-white/12'
                  }`}
                >
                  <Icon size={13} />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-white/60">Tracks: {count}</span>
            <input
              type="range"
              min={5}
              max={30}
              step={1}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-28 accent-white"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={generating || (!prompt.trim() && !selectedWeather)}
          className="inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold text-black shadow-lg transition hover:scale-[1.02] disabled:opacity-45"
          style={{ backgroundColor: accentColor }}
        >
          <Sparkles size={14} />
          <span>{generating ? 'Curating & Resolving...' : 'Generate Playlist'}</span>
        </button>
      </form>

      {generated && (
        <section className="space-y-5 rounded-[2rem] border border-white/12 bg-white/[0.04] p-6 backdrop-blur-2xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-white">{generated.name}</h2>
              <p className="text-xs text-white/55">
                {generated.songs.length} resolved playable tracks
                {generated.persisted ? ' • Saved to your Library' : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {generated.songs.length > 0 && (
                <button
                  type="button"
                  onClick={() => void playTrack(generated.songs[0], generated.songs, 0)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-semibold text-black"
                >
                  <Play size={13} fill="currentColor" />
                  <span>Play All</span>
                </button>
              )}
              {!generated.persisted && (
                <button
                  type="button"
                  onClick={() => void createPlaylist(generated.name, generated.songs)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white hover:bg-white/15"
                >
                  <PlusCircle size={13} />
                  <span>Save Copy</span>
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleModify} className="flex gap-2">
            <input
              type="text"
              value={modifyPrompt}
              onChange={(e) => setModifyPrompt(e.target.value)}
              placeholder="Refine with AI (e.g., 'Swap slower songs for more upbeat indie')..."
              className="flex-1 rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-2 text-sm text-white placeholder-white/35 outline-none"
            />
            <button
              type="submit"
              disabled={modifying || !modifyPrompt.trim()}
              className="rounded-2xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-40"
            >
              {modifying ? 'Refining...' : 'Modify'}
            </button>
          </form>

          <div className="space-y-1.5">
            {generated.songs.map((song, idx) => (
              <SongRow
                key={`${song.id}-${idx}`}
                song={song}
                index={idx}
                queue={generated.songs}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
