'use client';

import { Play, Shuffle, Sparkles, Trash2 } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { formatArtists, upgradeThumbnail, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlayerStore } from '@/store/usePlayerStore';

export default function PlaylistDetailPage() {
  const params = useParams<{ playlistId: string }>();
  const playlistId = decodeURIComponent(params.playlistId);

  const user = useAuthStore((s) => s.user);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [songs, setSongs] = useState<SongItem[]>([]);
  const [isLocal, setIsLocal] = useState(false);
  const [loading, setLoading] = useState(true);

  // Inline AI Modifier for local playlists
  const [modifyPrompt, setModifyPrompt] = useState('');
  const [modifying, setModifying] = useState(false);
  const [modifyMsg, setModifyMsg] = useState<string | null>(null);

  const loadPlaylist = async () => {
    setLoading(true);
    try {
      const looksLocal =
        playlistId.startsWith('LP_') ||
        playlistId.startsWith('local_taste_') ||
        playlistId.startsWith('SPOTIFY_PLAYLIST_');

      if (looksLocal && user) {
        const local = await api.libraryPlaylistDetail(playlistId);
        setTitle(local.playlist.name);
        setSubtitle('Personal Library Playlist');
        setThumbnail(local.playlist.thumbnail_url);
        setIsLocal(true);
        const mapped: SongItem[] = local.tracks
          .map((t) => {
            const s = t.songs;
            if (!s) return null;
            return {
              type: 'song',
              id: s.id,
              title: s.title,
              artists: (s.song_artist_map ?? [])
                .slice()
                .sort((a, b) => a.position - b.position)
                .map((m) => ({
                  id: m.artists?.id ?? null,
                  name: m.artists?.name ?? 'Unknown Artist',
                })),
              album: s.album_id && s.album_name ? { id: s.album_id, name: s.album_name } : null,
              duration: s.duration > 0 ? s.duration : null,
              thumbnail: s.thumbnail_url ?? '',
              explicit: s.explicit,
            } as SongItem;
          })
          .filter((x): x is SongItem => x !== null);
        setSongs(mapped);
        setLoading(false);
        return;
      }

      const remote = await api.playlist(playlistId);
      setTitle(remote.playlist.title);
      setSubtitle(remote.playlist.author?.name || remote.playlist.songCountText || 'Playlist');
      setThumbnail(remote.playlist.thumbnail);
      setSongs(remote.songs);
      setIsLocal(false);
    } catch {
      setSongs([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPlaylist();
  }, [playlistId, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAiModify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modifyPrompt.trim()) return;
    setModifying(true);
    setModifyMsg(null);
    try {
      const res = await api.aiModifyPlaylist({
        playlistId: isLocal ? playlistId : undefined,
        currentSongs: songs.map((s, idx) => ({
          id: idx,
          title: s.title,
          artist: formatArtists(s.artists),
        })),
        prompt: modifyPrompt.trim(),
      });
      setModifyMsg(
        `Removed ${res.removedIds.length} & added ${res.addedSongs.length} tracks.`,
      );
      setModifyPrompt('');
      if (isLocal) {
        await loadPlaylist();
      } else {
        const removeIdxSet = new Set(res.removedIds.map((x) => Number(x)));
        setSongs((prev) => [
          ...prev.filter((_, i) => !removeIdxSet.has(i)),
          ...res.addedSongs,
        ]);
      }
    } catch (err) {
      setModifyMsg(err instanceof Error ? err.message : 'AI modification failed');
    } finally {
      setModifying(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="h-52 rounded-3xl bg-white/[0.05] animate-pulse" />
        <div className="h-64 rounded-3xl bg-white/[0.05] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      <div className="flex flex-col gap-6 rounded-[2rem] border border-white/12 bg-white/[0.045] p-7 backdrop-blur-2xl md:flex-row md:items-end">
        <img
          src={upgradeThumbnail(thumbnail || songs[0]?.thumbnail, 544)}
          alt={title}
          className="h-48 w-48 shrink-0 rounded-3xl object-cover shadow-2xl bg-white/10"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-widest text-white/45">
            {isLocal ? 'Saved Playlist' : 'Playlist'}
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            {title || 'Untitled Playlist'}
          </h1>
          <p className="text-sm text-white/60">
            {subtitle} • {songs.length} tracks
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {songs.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void playTrack(songs[0], songs, 0)}
                  className="inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold text-black shadow-lg"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play size={14} fill="currentColor" />
                  <span>Play All</span>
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
          </div>
        </div>
      </div>

      {/* Inline AI Playlist Modifier */}
      <form
        onSubmit={handleAiModify}
        className="flex flex-col gap-2 rounded-3xl border border-white/12 bg-white/[0.04] p-4 backdrop-blur-xl sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-2.5 px-2">
          <Sparkles size={16} style={{ color: accentColor }} />
          <input
            type="text"
            value={modifyPrompt}
            onChange={(e) => setModifyPrompt(e.target.value)}
            placeholder="Ask AI to refine this playlist (e.g. 'Add 5 late-night acoustic songs, remove upbeat pop')..."
            className="w-full bg-transparent text-sm text-white placeholder-white/40 outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={modifying || !modifyPrompt.trim()}
          className="rounded-full bg-white px-5 py-2 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-45"
        >
          {modifying ? 'Refining...' : 'Modify with AI'}
        </button>
      </form>
      {modifyMsg && <div className="px-2 text-xs text-white/75">{modifyMsg}</div>}

      <div className="space-y-1.5 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
        {songs.map((song, idx) => (
          <div key={`${song.id}-${idx}`} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SongRow song={song} index={idx} queue={songs} />
            </div>
            {isLocal && (
              <button
                type="button"
                onClick={async () => {
                  await api.removeSongFromPlaylist(playlistId, song.id).catch(() => {});
                  setSongs((prev) => prev.filter((s) => s.id !== song.id));
                }}
                title="Remove from playlist"
                className="mr-2 rounded-full p-2 text-white/40 transition hover:bg-red-500/20 hover:text-red-300"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
        {songs.length === 0 && (
          <div className="p-10 text-center text-sm text-white/45">This playlist has no tracks yet.</div>
        )}
      </div>
    </div>
  );
}
