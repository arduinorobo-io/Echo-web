'use client';

import { Sparkles as ClueSparklesIcon } from 'lucide-react';
import { useState as useSearchModeState } from 'react';
import { AiClueSearchPanel } from '@/components/AiClueSearchPanel';

import { Search as SearchIcon, Trash2 } from 'lucide-react';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { MediaItemCard } from '@/components/MediaItemGrid';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import type { SongItem, YTItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlayerStore } from '@/store/usePlayerStore';

const FILTERS = [
  { id: 'SONG', label: 'Songs' },
  { id: 'ALBUM', label: 'Albums' },
  { id: 'ARTIST', label: 'Artists' },
  { id: 'COMMUNITY_PLAYLIST', label: 'Playlists' },
  { id: 'VIDEO', label: 'Videos' },
];

function SearchContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') ?? '';

  const user = useAuthStore((s) => s.user);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [query, setQuery] = useState(initialQ);
  const [filter, setFilter] = useState('SONG');
  const [items, setItems] = useState<YTItem[]>([]);
  const [continuation, setContinuation] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<string[]>([]);

  useEffect(() => {
    setQuery(initialQ);
  }, [initialQ]);

  useEffect(() => {
    if (!user) return;
    api
      .searchHistory()
      .then((res) => setHistory(res.items.map((x) => x.query)))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    const q = initialQ.trim();
    if (!q) {
      setItems([]);
      setContinuation(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .search(q, filter)
      .then((res) => {
        if (!cancelled) {
          setItems(res.items);
          setContinuation(res.continuation);
          if (user) {
            void api.addSearchHistory(q).catch(() => {});
          }
        }
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialQ, filter, user]);

  const submitSearch = (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    router.push(`/search?q=${encodeURIComponent(clean)}`);
  };

  const loadMore = async () => {
    if (!continuation) return;
    const res = await api.search(initialQ, filter, continuation).catch(() => null);
    if (res) {
      setItems((prev) => [...prev, ...res.items]);
      setContinuation(res.continuation);
    }
  };

  const songResults = items.filter((i): i is SongItem => i.type === 'song');
  const otherResults = items.filter((i) => i.type !== 'song');

  return (
    <div className="mx-auto max-w-6xl space-y-7 pb-12">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitSearch(query);
        }}
        className="flex items-center gap-3 rounded-3xl border border-white/15 bg-white/[0.06] px-5 py-3.5 backdrop-blur-2xl"
      >
        <SearchIcon size={19} className="text-white/50" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="What do you want to feel right now?"
          className="flex-1 bg-transparent text-base text-white placeholder-white/40 outline-none"
        />
        <button
          type="submit"
          className="rounded-full px-5 py-1.5 text-xs font-semibold text-black transition hover:opacity-90"
          style={{ backgroundColor: accentColor }}
        >
          Search
        </button>
      </form>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
              filter === f.id
                ? 'bg-white text-black'
                : 'border border-white/12 bg-white/[0.05] text-white/70 hover:bg-white/[0.1] hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Recent Searches when idle */}
      {!initialQ.trim() && history.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white/70">Recent Searches</h2>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                void api.clearSearchHistory().catch(() => {});
              }}
              className="inline-flex items-center gap-1 text-xs text-white/45 hover:text-white"
            >
              <Trash2 size={12} />
              <span>Clear</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {history.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => submitSearch(h)}
                className="rounded-full border border-white/10 bg-white/[0.05] px-4 py-1.5 text-xs text-white/80 hover:bg-white/12"
              >
                {h}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-14 rounded-2xl bg-white/[0.05] animate-pulse" />
          ))}
        </div>
      ) : songResults.length > 0 ? (
        <div className="space-y-2 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
          {songResults.map((song, idx) => (
            <SongRow key={`${song.id}-${idx}`} song={song} index={idx} queue={songResults} />
          ))}
        </div>
      ) : otherResults.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {otherResults.map((item, idx) => (
            <MediaItemCard
              key={`${item.type}-${item.type === 'album' ? item.browseId : item.id}-${idx}`}
              item={item}
              index={idx}
            />
          ))}
        </div>
      ) : initialQ.trim() ? (
        <div className="py-16 text-center text-sm text-white/45">
          No matches found for &ldquo;{initialQ}&rdquo;
        </div>
      ) : null}

      {continuation && !loading && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            className="rounded-full border border-white/15 bg-white/[0.06] px-6 py-2 text-xs font-medium text-white/85 hover:bg-white/15"
          >
            Load More Results
          </button>
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  const [searchMode, setSearchMode] = useSearchModeState<'catalog' | 'clue'>('catalog');

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] p-1 backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setSearchMode('catalog')}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              searchMode === 'catalog' ? 'bg-white text-black' : 'text-white/65 hover:text-white'
            }`}
          >
            Standard Search
          </button>
          <button
            type="button"
            onClick={() => setSearchMode('clue')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              searchMode === 'clue'
                ? 'bg-gradient-to-r from-sky-400 to-fuchsia-400 text-black shadow'
                : 'text-white/75 hover:text-white'
            }`}
          >
            <ClueSparklesIcon size={13} />
            <span>Vibe / Clue Search</span>
          </button>
        </div>
      </div>

      {searchMode === 'clue' ? (
        <AiClueSearchPanel />
      ) : (
        <Suspense fallback={<div className="p-8 text-sm text-white/50">Loading search...</div>}>
          <SearchContent />
        </Suspense>
      )}
    </div>
  );
}
