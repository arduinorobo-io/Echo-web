'use client';

import { Pin, Play, Shuffle } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MediaItemCard } from '@/components/MediaItemGrid';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { formatArtists, upgradeThumbnail, type AlbumPage as AlbumPageData } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export default function AlbumDetailPage() {
  const params = useParams<{ browseId: string }>();
  const browseId = decodeURIComponent(params.browseId);

  const user = useAuthStore((s) => s.user);
  const speedDial = useLibraryStore((s) => s.speedDial);
  const pinToSpeedDial = useLibraryStore((s) => s.pinToSpeedDial);
  const unpinFromSpeedDial = useLibraryStore((s) => s.unpinFromSpeedDial);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [data, setData] = useState<AlbumPageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .album(browseId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [browseId]);

  const isPinned = speedDial.some((s) => s.id === browseId);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-56 rounded-3xl bg-white/[0.05] animate-pulse" />
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-14 rounded-2xl bg-white/[0.05] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="p-12 text-center text-sm text-white/50">Album not found.</div>;
  }

  const { album, songs, otherVersions } = data;

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-7 rounded-[2rem] border border-white/12 bg-white/[0.045] p-7 backdrop-blur-2xl md:flex-row md:items-end">
        <img
          src={upgradeThumbnail(album.thumbnail, 600)}
          alt={album.title}
          className="h-52 w-52 shrink-0 rounded-3xl object-cover shadow-2xl bg-white/10"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-widest text-white/50">
            Album {album.year ? `• ${album.year}` : ''}
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            {album.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-white/70">
            {album.artists?.map((a, i) => (
              <span key={`${a.name}-${i}`}>
                {i > 0 && ', '}
                {a.id ? (
                  <Link href={`/artist/${encodeURIComponent(a.id)}`} className="hover:text-white hover:underline">
                    {a.name}
                  </Link>
                ) : (
                  a.name
                )}
              </span>
            ))}
            <span className="text-white/40">• {songs.length} tracks</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {songs.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void playTrack(songs[0], songs, 0)}
                  className="inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold text-black shadow-lg transition hover:scale-[1.02]"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play size={14} fill="currentColor" />
                  <span>Play Album</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const shuffled = [...songs].sort(() => Math.random() - 0.5);
                    void playTrack(shuffled[0], shuffled, 0);
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-medium text-white/85 hover:bg-white/[0.12]"
                >
                  <Shuffle size={14} />
                  <span>Shuffle</span>
                </button>
              </>
            )}

            {user && (
              <button
                type="button"
                onClick={() => {
                  if (isPinned) {
                    void unpinFromSpeedDial(browseId);
                  } else {
                    void pinToSpeedDial({
                      id: browseId,
                      secondaryId: album.playlistId,
                      title: album.title,
                      subtitle: formatArtists(album.artists),
                      thumbnailUrl: album.thumbnail,
                      type: 'ALBUM',
                      explicit: album.explicit,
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
                <span>{isPinned ? 'Pinned to Speed Dial' : 'Pin'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tracklist */}
      <div className="space-y-1.5 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
        {songs.map((song, idx) => (
          <SongRow key={`${song.id}-${idx}`} song={song} index={idx} queue={songs} />
        ))}
      </div>

      {otherVersions.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-white">Other Versions</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {otherVersions.map((ver, idx) => (
              <MediaItemCard key={`${ver.browseId}-${idx}`} item={ver} index={idx} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
