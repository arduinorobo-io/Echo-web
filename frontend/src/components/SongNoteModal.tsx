'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Clock, StickyNote, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatArtists, formatDuration } from '@/lib/types';
import { usePersonalVaultStore } from '@/store/usePersonalVaultStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';

export function SongNoteModal() {
  const target = useUiStore((s) => s.songNoteTarget);
  const close = useUiStore((s) => s.closeSongNoteModal);
  const showToast = useUiStore((s) => s.showToast);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const getNoteForTrack = usePersonalVaultStore((s) => s.getNoteForTrack);
  const upsertNote = usePersonalVaultStore((s) => s.upsertNote);
  const deleteNote = usePersonalVaultStore((s) => s.deleteNote);

  const [noteText, setNoteText] = useState('');
  const [tagCurrentTime, setTagCurrentTime] = useState(false);
  const [existingId, setExistingId] = useState<string | null>(null);
  const [existingTimestamp, setExistingTimestamp] = useState<number | null>(null);

  useEffect(() => {
    if (!target) return;
    const existing = getNoteForTrack(target.id);
    if (existing) {
      setExistingId(existing.id);
      setNoteText(existing.note_text);
      setExistingTimestamp(existing.timestamp_sec);
      setTagCurrentTime(existing.timestamp_sec !== null);
    } else {
      setExistingId(null);
      setNoteText('');
      setExistingTimestamp(null);
      setTagCurrentTime(false);
    }
  }, [target, getNoteForTrack]);

  if (!target) return null;

  const isPlayingTarget = currentTrack?.id === target.id;
  const liveSec = Math.max(0, Math.round(currentTime));
  const resolvedTagSec = tagCurrentTime
    ? isPlayingTarget
      ? liveSec
      : (existingTimestamp ?? 0)
    : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) {
      if (existingId) {
        await deleteNote(existingId);
        showToast('Memory note removed');
      }
      close();
      return;
    }

    await upsertNote({
      videoId: target.id,
      trackTitle: target.title,
      artist: formatArtists(target.artists),
      noteText: noteText.trim(),
      timestampSec: resolvedTagSec,
    });
    showToast('Memory note saved', 'success');
    close();
  };

  const handleDelete = async () => {
    if (!existingId) return;
    await deleteNote(existingId);
    showToast('Memory note removed');
    close();
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={close}
        className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 8 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-3xl border border-white/15 bg-[#12131c]/95 p-5 shadow-2xl backdrop-blur-2xl"
        >
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10"
                style={{ color: accentColor }}
              >
                <StickyNote size={16} />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">Song Memory Note</h3>
                <p className="truncate text-[11px] text-white/55">
                  {target.title} • {formatArtists(target.artists)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={close}
              className="rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>

          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-white/65">
                Private 1-line memory (surfaces softly when this song plays)
              </label>
              <input
                type="text"
                maxLength={200}
                autoFocus
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="e.g. Late night drive back from the coast..."
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-white/35 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setTagCurrentTime((v) => !v)}
              className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-xs transition ${
                tagCurrentTime
                  ? 'border-white/25 bg-white/12 text-white'
                  : 'border-white/10 bg-white/[0.04] text-white/65 hover:bg-white/[0.08]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Clock size={14} style={tagCurrentTime ? { color: accentColor } : undefined} />
                <span>
                  {isPlayingTarget
                    ? `Pin to current timestamp (${formatDuration(liveSec)})`
                    : existingTimestamp !== null
                      ? `Pinned at ${formatDuration(existingTimestamp)}`
                      : 'Pin to timestamp (0:00 if queued)'}
                </span>
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  tagCurrentTime ? 'bg-white text-black' : 'bg-white/10 text-white/60'
                }`}
              >
                {tagCurrentTime ? 'Tagged' : 'Whole Song'}
              </span>
            </button>

            <div className="flex items-center justify-between gap-2 pt-1">
              {existingId ? (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/25 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={close}
                  className="rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-white/75 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full px-5 py-2 text-xs font-semibold text-black shadow-lg"
                  style={{ backgroundColor: accentColor }}
                >
                  Save Note
                </button>
              </div>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

export function SongMemoryPill() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const accentColor = usePlayerStore((s) => s.getAccentColor());
  const notes = usePersonalVaultStore((s) => s.notes);
  const openSongNoteModal = useUiStore((s) => s.openSongNoteModal);

  const [visibleNote, setVisibleNote] = useState<{
    text: string;
    dateLabel: string;
    timestampLabel: string | null;
  } | null>(null);

  const shownKeyRef = useRef<string | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const activeNote = currentTrack
    ? notes.find((n) => n.video_id === currentTrack.id) ?? null
    : null;

  useEffect(() => {
    shownKeyRef.current = null;
    setVisibleNote(null);
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, [currentTrack?.id]);

  useEffect(() => {
    if (!currentTrack || !activeNote) return;

    const triggerKey =
      activeNote.timestamp_sec !== null
        ? `${activeNote.id}@${activeNote.timestamp_sec}`
        : `${activeNote.id}@start`;

    if (shownKeyRef.current === triggerKey) return;

    const shouldTrigger =
      activeNote.timestamp_sec === null ||
      (currentTime >= activeNote.timestamp_sec && currentTime <= activeNote.timestamp_sec + 3.5);

    if (!shouldTrigger) return;

    shownKeyRef.current = triggerKey;
    const formattedDate = (() => {
      const d = new Date(activeNote.created_at);
      return Number.isNaN(d.getTime())
        ? ''
        : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    })();

    setVisibleNote({
      text: activeNote.note_text,
      dateLabel: formattedDate,
      timestampLabel:
        activeNote.timestamp_sec !== null ? formatDuration(activeNote.timestamp_sec) : null,
    });

    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setVisibleNote(null);
      hideTimerRef.current = null;
    }, 7000);
  }, [currentTrack, activeNote, currentTime]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  if (!visibleNote || !currentTrack) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.96 }}
        className="pointer-events-auto fixed bottom-[132px] left-1/2 z-[45] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/18 bg-[#12141e]/85 px-3.5 py-2.5 shadow-2xl backdrop-blur-2xl md:bottom-[92px]"
      >
        <button
          type="button"
          onClick={() => openSongNoteModal(currentTrack)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 transition hover:bg-white/20"
          style={{ color: accentColor }}
          title="Edit memory note"
        >
          <StickyNote size={15} />
        </button>
        <button
          type="button"
          onClick={() => openSongNoteModal(currentTrack)}
          className="min-w-0 flex-1 text-left"
        >
          <div className="line-clamp-2 text-xs font-medium text-white">“{visibleNote.text}”</div>
          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-white/50">
            <span>Memory Note</span>
            {visibleNote.timestampLabel && <span>• {visibleNote.timestampLabel}</span>}
            {visibleNote.dateLabel && <span>• {visibleNote.dateLabel}</span>}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setVisibleNote(null)}
          className="rounded-full p-1 text-white/45 hover:bg-white/10 hover:text-white"
          aria-label="Dismiss memory note"
        >
          <X size={14} />
        </button>
      </motion.div>
    </AnimatePresence>
  );
}
