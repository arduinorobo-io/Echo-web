'use client';

import { motion } from 'framer-motion';
import { Loader2, Search, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { AiClueSearchItem } from '@/lib/types';
import { usePersonalVaultStore } from '@/store/usePersonalVaultStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { SongRow } from './SongRow';

const CLUE_EXAMPLES = [
  'Acoustic Hindi song about rain and late-night train rides',
  'Upbeat synth pop track from an 80s neon car chase',
  'Punjabi romantic track by Diljit with soft guitar',
  'That viral slowed lofi track humming "tum hi ho"',
];

export function AiClueSearchPanel() {
  const accentColor = usePlayerStore((s) => s.getAccentColor());
  const filterSongs = usePersonalVaultStore((s) => s.filterSongs);

  const [clue, setClue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<AiClueSearchItem[]>([]);
  const [searchedClue, setSearchedClue] = useState<string | null>(null);

  const runClueSearch = async (rawClue: string) => {
    const clean = rawClue.trim();
    if (clean.length < 3) {
      setError('Describe at least a few words of the vibe, lyrics, artist, or scene.');
      return;
    }

    setLoading(true);
    setError(null);
    setSearchedClue(clean);
    try {
      const res = await api.searchByClue(clean);
      const allowedIds = new Set(filterSongs(res.results.map((r) => r.song)).map((s) => s.id));
      setResults(res.results.filter((r) => allowedIds.has(r.song.id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to identify songs from that clue.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const playableSongs = results.map((r) => r.song);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5"
    >
      <div className="rounded-3xl border border-white/12 bg-white/[0.045] p-5 backdrop-blur-2xl">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-white/60">
          <Sparkles size={14} style={{ color: accentColor }} />
          <span>Can&apos;t Remember the Name? AI Song Detective</span>
        </div>
        <p className="mt-1.5 text-xs text-white/55">
          Type fuzzy lyrics, a movie scene, mood, or music video description — Auralis finds the
          exact playable tracks.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runClueSearch(clue);
          }}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/40"
            />
            <input
              type="text"
              value={clue}
              onChange={(e) => setClue(e.target.value)}
              placeholder="e.g. Hindi indie song with whistling, beach roadtrip vibe..."
              className="w-full rounded-2xl border border-white/15 bg-black/35 py-3 pl-11 pr-4 text-sm text-white placeholder:text-white/35 focus:border-white/35 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || clue.trim().length < 3}
            className="inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-3 text-xs font-semibold text-black shadow-lg transition hover:brightness-110 disabled:opacity-45"
            style={{ backgroundColor: accentColor }}
          >
            {loading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            <span>{loading ? 'Searching...' : 'Find Track'}</span>
          </button>
        </form>

        <div className="mt-3 flex flex-wrap gap-2">
          {CLUE_EXAMPLES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setClue(sample);
                void runClueSearch(sample);
              }}
              className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-white/65 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
            >
              {sample}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="space-y-2 rounded-3xl border border-white/10 bg-white/[0.03] p-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 rounded-2xl bg-white/[0.05] animate-pulse" />
          ))}
        </div>
      )}

      {!loading && searchedClue && results.length === 0 && !error && (
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-10 text-center text-sm text-white/50">
          No clear match found for &ldquo;{searchedClue}&rdquo;. Try adding an artist, language,
          or extra lyric phrase.
        </div>
      )}

      {!loading && results.length > 0 && (
        <div className="space-y-3 rounded-3xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-xl">
          {results.map((item, idx) => (
            <div
              key={`${item.song.id}-${idx}`}
              className="rounded-2xl border border-white/10 bg-white/[0.025] p-1.5"
            >
              <SongRow song={item.song} index={idx} queue={playableSongs} />
              <div className="flex items-center gap-2 px-3 pb-1.5 pt-0.5 text-[11px] text-white/65">
                <Sparkles size={11} className="shrink-0" style={{ color: accentColor }} />
                <span>{item.reason}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}
