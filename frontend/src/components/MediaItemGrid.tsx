'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import { formatArtists, upgradeThumbnail, type SongItem, type YTItem } from '@/lib/types';
import { usePlayerStore } from '@/store/usePlayerStore';
import { SongCard } from './SongRow';

export function MediaItemCard({
  item,
  index = 0,
  songQueue,
}: {
  item: YTItem;
  index?: number;
  songQueue?: SongItem[];
}) {
  if (item.type === 'song') {
    return <SongCard song={item} index={index} queue={songQueue} />;
  }

  const href =
    item.type === 'album'
      ? `/album/${encodeURIComponent(item.browseId)}`
      : item.type === 'artist'
        ? `/artist/${encodeURIComponent(item.id)}`
        : `/playlist/${encodeURIComponent(item.id)}`;

  const subtitle =
    item.type === 'album'
      ? `${item.artists ? formatArtists(item.artists) : 'Album'}${item.year ? ` • ${item.year}` : ''}`
      : item.type === 'artist'
        ? 'Artist'
        : item.author?.name || item.songCountText || 'Playlist';

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: Math.min(index * 0.03, 0.32) }}
      whileHover={{ y: -3 }}
    >
      <Link
        href={href}
        className="group flex flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-xl transition-colors hover:border-white/20 hover:bg-white/[0.08]"
      >
        <div
          className={`relative aspect-square w-full overflow-hidden bg-white/10 ${
            item.type === 'artist' ? 'rounded-full' : 'rounded-2xl'
          }`}
        >
          {item.thumbnail ? (
            <img
              src={upgradeThumbnail(item.thumbnail, 400)}
              alt={item.title}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-2xl text-white/30">
              ♪
            </div>
          )}
        </div>
        <div className="mt-3 px-0.5">
          <div className="truncate text-sm font-semibold text-white/95 group-hover:text-white">
            {item.title}
          </div>
          <div className="mt-0.5 truncate text-xs text-white/50">{subtitle}</div>
        </div>
      </Link>
    </motion.div>
  );
}

export function SectionShelf({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle?: string | null;
  items: YTItem[];
}) {
  const songsInSection = items.filter((i): i is SongItem => i.type === 'song');
  const playTrack = usePlayerStore((s) => s.playTrack);

  if (items.length === 0) return null;

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          {subtitle && (
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/45">
              {subtitle}
            </p>
          )}
          <h2 className="text-xl font-bold tracking-tight text-white">{title}</h2>
        </div>
        {songsInSection.length > 0 && (
          <button
            type="button"
            onClick={() => void playTrack(songsInSection[0], songsInSection, 0)}
            className="rounded-full border border-white/12 bg-white/[0.05] px-3.5 py-1 text-xs font-medium text-white/75 transition hover:bg-white/[0.12] hover:text-white"
          >
            Play All
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {items.slice(0, 12).map((item, idx) => (
          <MediaItemCard
            key={`${item.type}-${item.type === 'album' ? item.browseId : item.id}-${idx}`}
            item={item}
            index={idx}
            songQueue={songsInSection}
          />
        ))}
      </div>
    </section>
  );
}
