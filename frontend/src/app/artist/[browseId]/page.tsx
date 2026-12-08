'use client';

import { Pin, Play } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SectionShelf } from '@/components/MediaItemGrid';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { upgradeThumbnail, type ArtistPage as ArtistPageData, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export default function ArtistDetailPage() {
  const params = useParams<{ browseId: string }>();
  const browseId = decodeURIComponent(params.browseId);

  const user = useAuthStore((s) => s.user);
  const speedDial = useLibraryStore((s) => s.speedDial);
  const pinToSpeedDial = useLibraryStore((s) => s.pinToSpeedDial);
  const unpinFromSpeedDial = useLibraryStore((s) => s.unpinFromSpeedDial);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [data, setData] = useState<ArtistPageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .artist(browseId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [browseId]);

  const isPinned = speedDial.some((s) => s.id === browseId);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-60 rounded-3xl bg-white/[0.05] animate-pulse" />
        <div className="h-44 rounded-3xl bg-white/[0.05] animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return <div className="p-12 text-center text-sm text-white/50">Artist not found.</div>;
  }

  const { artist, sections, subscriberCountText, monthlyListenerCount, description } = data;
  const topSongsSection = sections.find((sec) => sec.items.some((i) => i.type === 'song'));
  const topSongs = (topSongsSection?.items ?? []).filter((i): i is SongItem => i.type === 'song');

  return (
    <div className="mx-auto max-w-7xl space-y-10 pb-12">
      {/* Artist Banner */}
      <div className="flex flex-col items-start gap-6 rounded-[2rem] border border-white/12 bg-white/[0.045] p-7 backdrop-blur-2xl sm:flex-row sm:items-end">
        <img
          src={upgradeThumbnail(artist.thumbnail, 600)}
          alt={artist.title}
          className="h-44 w-44 shrink-0 rounded-full border border-white/20 object-cover shadow-2xl bg-white/10"
        />
        <div className="flex-1 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-widest text-white/45">Artist</div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            {artist.title}
          </h1>
          <div className="flex flex-wrap gap-4 text-xs text-white/60">
            {monthlyListenerCount && <span>{monthlyListenerCount}</span>}
            {subscriberCountText && <span>{subscriberCountText} subscribers</span>}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {topSongs.length > 0 && (
              <button
                type="button"
                onClick={() => void playTrack(topSongs[0], topSongs, 0)}
                className="inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold text-black shadow-lg"
                style={{ backgroundColor: accentColor }}
              >
                <Play size={14} fill="currentColor" />
                <span>Play Top Songs</span>
              </button>
            )}

            {user && (
              <button
                type="button"
                onClick={() => {
                  if (isPinned) void unpinFromSpeedDial(browseId);
                  else {
                    void pinToSpeedDial({
                      id: browseId,
                      title: artist.title,
                      subtitle: monthlyListenerCount || 'Artist',
                      thumbnailUrl: artist.thumbnail,
                      type: 'ARTIST',
                    });
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-medium transition ${
                  isPinned
                    ? 'border-white/30 bg-white/15 text-white'
                    : 'border-white/15 bg-white/[0.05] text-white/75 hover:bg-white/12'
                }`}
              >
                <Pin size={13} />
                <span>{isPinned ? 'Pinned' : 'Pin Artist'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Top Songs List */}
      {topSongs.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-white">{topSongsSection?.title || 'Songs'}</h2>
          <div className="space-y-1.5 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
            {topSongs.slice(0, 10).map((song, idx) => (
              <SongRow key={`${song.id}-${idx}`} song={song} index={idx} queue={topSongs} />
            ))}
          </div>
        </section>
      )}

      {/* Remaining Artist Shelves (Albums, Singles, Similar Artists) */}
      {sections
        .filter((sec) => sec !== topSongsSection)
        .map((sec, idx) => (
          <SectionShelf key={`${sec.title}-${idx}`} title={sec.title} items={sec.items} />
        ))}

      {description && (
        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 text-sm leading-relaxed text-white/65">
          <h3 className="mb-2 text-base font-semibold text-white">About</h3>
          <p>{description}</p>
        </section>
      )}
    </div>
  );
}
