'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  Globe,
  Loader2,
  Play,
  Plus,
  Search,
  Share2,
  Shuffle,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { SongRow } from '@/components/SongRow';
import { api } from '@/lib/api';
import { formatArtists, upgradeThumbnail, type SongItem } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';

type SharedTrackRow = {
  songs: {
    id: string;
    title: string;
    duration: number;
    thumbnail_url: string | null;
    album_id: string | null;
    album_name: string | null;
    explicit: boolean;
    song_artist_map?: Array<{
      position: number;
      artists: { id: string; name: string } | null;
    }>;
  } | null;
};

function mapStoredTracks(rows: SharedTrackRow[]): SongItem[] {
  return rows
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
}

export default function PlaylistDetailPage() {
  const params = useParams<{ playlistId: string }>();
  const playlistId = decodeURIComponent(params.playlistId);

  const user = useAuthStore((s) => s.user);
  const setAuthModalOpen = useAuthStore((s) => s.setAuthModalOpen);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [songs, setSongs] = useState<SongItem[]>([]);
  const [isLocal, setIsLocal] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [canCollaborate, setCanCollaborate] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [isCollaborative, setIsCollaborative] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  // Share modal state
  const [shareOpen, setShareOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [savingShare, setSavingShare] = useState(false);

  // Collaborative quick-add search
  const [collabQuery, setCollabQuery] = useState('');
  const [collabResults, setCollabResults] = useState<SongItem[]>([]);
  const [collabSearching, setCollabSearching] = useState(false);

  // Inline AI Modifier for personal playlists
  const [modifyPrompt, setModifyPrompt] = useState('');
  const [modifying, setModifying] = useState(false);
  const [modifyMsg, setModifyMsg] = useState<string | null>(null);

  const loadPlaylist = useCallback(async () => {
    setLoading(true);
    setAccessError(null);
    try {
      const looksLocal =
        playlistId.startsWith('LP_') ||
        playlistId.startsWith('local_taste_') ||
        playlistId.startsWith('SPOTIFY_PLAYLIST_');

      if (looksLocal) {
        if (user) {
          try {
            const local = await api.libraryPlaylistDetail(playlistId);
            setTitle(local.playlist.name);
            setSubtitle('Personal Library Playlist');
            setThumbnail(local.playlist.thumbnail_url);
            setIsLocal(true);
            setIsOwner(true);
            setIsPublic(Boolean(local.playlist.is_public));
            setIsCollaborative(Boolean(local.playlist.is_collaborative));
            setCanCollaborate(true);
            setSongs(mapStoredTracks(local.tracks));
            return;
          } catch {
            // Fall through to shared playlist lookup (owned by another user)
          }
        }

        const shared = await api.sharedPlaylistDetail(playlistId);
        setTitle(shared.playlist.name);
        setSubtitle(
          shared.playlist.is_collaborative ? 'Collaborative Playlist' : 'Shared Playlist',
        );
        setThumbnail(shared.playlist.thumbnail_url);
        setIsLocal(true);
        setIsOwner(shared.isOwner);
        setCanCollaborate(shared.canEdit);
        setIsPublic(Boolean(shared.playlist.is_public));
        setIsCollaborative(Boolean(shared.playlist.is_collaborative));
        setSongs(mapStoredTracks(shared.tracks));
        return;
      }

      const remote = await api.playlist(playlistId);
      setTitle(remote.playlist.title);
      setSubtitle(remote.playlist.author?.name || remote.playlist.songCountText || 'Playlist');
      setThumbnail(remote.playlist.thumbnail);
      setSongs(remote.songs);
      setIsLocal(false);
      setIsOwner(false);
      setCanCollaborate(false);
    } catch (err) {
      setSongs([]);
      setAccessError(
        err instanceof Error ? err.message : 'Unable to open this playlist right now.',
      );
    } finally {
      setLoading(false);
    }
  }, [playlistId, user]);

  useEffect(() => {
    void loadPlaylist();
  }, [loadPlaylist]);

  const handleToggleShareFlag = async (field: 'isPublic' | 'isCollaborative', nextVal: boolean) => {
    setSavingShare(true);
    try {
      const patch =
        field === 'isPublic'
          ? { isPublic: nextVal, ...(nextVal ? {} : { isCollaborative: false }) }
          : { isCollaborative: nextVal, ...(nextVal ? { isPublic: true } : {}) };
      const res = await api.updatePlaylist(playlistId, patch);
      setIsPublic(Boolean(res.playlist.is_public));
      setIsCollaborative(Boolean(res.playlist.is_collaborative));
      useUiStore.getState().showToast('Playlist sharing settings updated', 'success');
    } catch (err) {
      useUiStore
        .getState()
        .showToast(err instanceof Error ? err.message : 'Could not update share settings', 'error');
    } finally {
      setSavingShare(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined') return;
    if (isOwner && !isPublic) {
      await handleToggleShareFlag('isPublic', true);
    }
    const shareUrl = `${window.location.origin}/playlist/${encodeURIComponent(playlistId)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      useUiStore.getState().showToast('Public playlist link copied', 'success');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      useUiStore.getState().showToast(shareUrl);
    }
  };

  const handleCollabSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = collabQuery.trim();
    if (!q) return;
    setCollabSearching(true);
    try {
      const res = await api.search(q, 'songs');
      setCollabResults(
        res.items.filter((x): x is SongItem => x.type === 'song').slice(0, 6),
      );
    } catch {
      setCollabResults([]);
    } finally {
      setCollabSearching(false);
    }
  };

  const handleAddCollaboratorTrack = async (song: SongItem) => {
    try {
      if (isOwner) {
        await api.addSongToPlaylist(playlistId, song);
      } else {
        await api.addSongToSharedPlaylist(playlistId, song);
      }
      setSongs((prev) => [...prev, song]);
      useUiStore.getState().showToast(`Added "${song.title}"`, 'success');
    } catch (err) {
      useUiStore
        .getState()
        .showToast(err instanceof Error ? err.message : 'Could not add song', 'error');
    }
  };

  const handleAiModify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modifyPrompt.trim()) return;
    setModifying(true);
    setModifyMsg(null);
    try {
      const res = await api.aiModifyPlaylist({
        playlistId: isLocal && isOwner ? playlistId : undefined,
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
      if (isLocal && isOwner) {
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

  if (accessError && songs.length === 0 && !title) {
    return (
      <div className="mx-auto my-12 max-w-md rounded-3xl border border-white/12 bg-white/[0.04] p-8 text-center backdrop-blur-2xl">
        <Globe size={34} className="mx-auto mb-3 text-white/45" />
        <h2 className="text-lg font-bold text-white">Playlist Unavailable</h2>
        <p className="mt-2 text-xs text-white/60">{accessError}</p>
        {!user && (
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="mt-5 rounded-full bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-white/90"
          >
            Sign In
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      <div className="flex flex-col gap-6 rounded-[2rem] border border-white/12 bg-white/[0.045] p-7 backdrop-blur-2xl md:flex-row md:items-end">
        <img
          src={upgradeThumbnail(thumbnail || songs[0]?.thumbnail, 544)}
          alt={title}
          className="h-48 w-48 shrink-0 rounded-3xl bg-white/10 object-cover shadow-2xl"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-white/45">
              {isLocal ? (isOwner ? 'Saved Playlist' : 'Shared Playlist') : 'Playlist'}
            </span>
            {isPublic && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                <Globe size={10} />
                <span>Public</span>
              </span>
            )}
            {isCollaborative && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-sky-200">
                <Users size={10} />
                <span>Collaborative</span>
              </span>
            )}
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

            {isLocal && isOwner && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-medium text-white/85 transition hover:bg-white/[0.12]"
              >
                <Share2 size={14} style={{ color: accentColor }} />
                <span>Share</span>
              </button>
            )}

            {isLocal && !isOwner && (
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-medium text-white/85 transition hover:bg-white/[0.12]"
              >
                <Share2 size={14} style={{ color: accentColor }} />
                <span>Copy Link</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Collaborator Add-Track Search (Owner or Invited Logged-in Friend when Collaborative) */}
      {isLocal && isCollaborative && !user && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/12 bg-white/[0.04] px-5 py-3.5 text-xs text-white/75">
          <span>This is a collaborative playlist. Sign in to add songs with friends.</span>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="rounded-full bg-white px-4 py-1.5 font-semibold text-black hover:bg-white/90"
          >
            Sign In to Collaborate
          </button>
        </div>
      )}

      {canCollaborate && (
        <div className="space-y-2 rounded-3xl border border-white/12 bg-white/[0.04] p-4 backdrop-blur-xl">
          <form onSubmit={handleCollabSearch} className="flex gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-2xl border border-white/10 bg-black/25 px-3.5 py-2">
              <Search size={14} className="text-white/45" />
              <input
                type="text"
                value={collabQuery}
                onChange={(e) => setCollabQuery(e.target.value)}
                placeholder="Search any song to add to this playlist..."
                className="w-full bg-transparent text-xs text-white placeholder-white/40 outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={collabSearching || !collabQuery.trim()}
              className="rounded-2xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-white/90 disabled:opacity-45"
            >
              {collabSearching ? <Loader2 size={14} className="animate-spin" /> : 'Search'}
            </button>
          </form>

          {collabResults.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {collabResults.map((song) => (
                <div
                  key={song.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={upgradeThumbnail(song.thumbnail, 120)}
                      alt={song.title}
                      className="h-9 w-9 shrink-0 rounded-lg bg-white/10 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-white">{song.title}</div>
                      <div className="truncate text-[11px] text-white/50">
                        {formatArtists(song.artists)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAddCollaboratorTrack(song)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-black"
                    style={{ backgroundColor: accentColor }}
                  >
                    <Plus size={12} />
                    <span>Add</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inline AI Playlist Modifier */}
      {(!isLocal || isOwner) && (
        <>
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
        </>
      )}

      <div className="space-y-1.5 rounded-3xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
        {songs.map((song, idx) => (
          <div key={`${song.id}-${idx}`} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SongRow song={song} index={idx} queue={songs} />
            </div>
            {isLocal && isOwner && (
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
          <div className="p-10 text-center text-sm text-white/45">
            This playlist has no tracks yet.
          </div>
        )}
      </div>

      {/* Share & Collaborative Mode Modal */}
      <AnimatePresence>
        {shareOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShareOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md space-y-5 rounded-3xl border border-white/15 bg-[#12131c]/95 p-6 shadow-2xl backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Share2 size={18} style={{ color: accentColor }} />
                  <h3 className="text-base font-bold text-white">Share Playlist</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className="rounded-full p-1.5 text-white/45 hover:bg-white/10 hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3">
                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Public Share Link</div>
                    <div className="text-xs text-white/50">
                      Anyone with the link can open and play this playlist
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={isPublic}
                    disabled={savingShare}
                    onChange={(e) => void handleToggleShareFlag('isPublic', e.target.checked)}
                    className="h-4 w-4 accent-white"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-white">Collaborative Mode</div>
                    <div className="text-xs text-white/50">
                      Invited signed-in friends can add tracks to this playlist
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={isCollaborative}
                    disabled={savingShare}
                    onChange={(e) =>
                      void handleToggleShareFlag('isCollaborative', e.target.checked)
                    }
                    className="h-4 w-4 accent-white"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                disabled={savingShare}
                className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-xs font-semibold text-black shadow transition hover:brightness-110 disabled:opacity-50"
                style={{ backgroundColor: accentColor }}
              >
                {copiedLink ? <Check size={15} /> : <Copy size={15} />}
                <span>{copiedLink ? 'Public Link Copied' : 'Copy Public Link'}</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
