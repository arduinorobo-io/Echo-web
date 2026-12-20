'use client';

import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  ChevronDown,
  GripVertical,
  Image as ImageIcon,
  Languages,
  ListMusic,
  Loader2,
  Mic2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { formatArtists, type LyricsTranslationResult, upgradeThumbnail } from '@/lib/types';
import { usePersonalVaultStore } from '@/store/usePersonalVaultStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';
import { LyricCardModal } from './LyricCardModal';
import { SongActionMenu } from './SongActionMenu';
import { ActiveWaveBars } from './SongRow';

type LyricsLangMode = 'Original' | 'English' | 'Hinglish';

export function RightDrawer() {
  const rightDrawerTab = usePlayerStore((s) => s.rightDrawerTab);
  const setRightDrawerTab = usePlayerStore((s) => s.setRightDrawerTab);
  const queue = usePlayerStore((s) => s.queue);
  const currentIndex = usePlayerStore((s) => s.currentIndex);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const playTrack = usePlayerStore((s) => s.playTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue);
  const clearQueue = usePlayerStore((s) => s.clearQueue);
  const reorderQueue = usePlayerStore((s) => s.reorderQueue);

  const highlights = usePersonalVaultStore((s) => s.highlights);
  const toggleHighlight = usePersonalVaultStore((s) => s.toggleHighlight);
  const showToast = useUiStore((s) => s.showToast);

  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const [targetLang, setTargetLang] = useState<LyricsLangMode>('Original');
  const [translationCache, setTranslationCache] = useState<Record<string, LyricsTranslationResult>>({});
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [meaningOpen, setMeaningOpen] = useState(false);

  // Share Lyric Card mode (select 2-4 lyric lines)
  const [cardSelectMode, setCardSelectMode] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [cardModalOpen, setCardModalOpen] = useState(false);

  const activeTranslation =
    targetLang !== 'Original' && currentTrack
      ? translationCache[`${currentTrack.id}:${targetLang}`] ?? null
      : null;
  const latestMeaning =
    (currentTrack &&
      (translationCache[`${currentTrack.id}:English`]?.meaning ||
        translationCache[`${currentTrack.id}:Hinglish`]?.meaning)) ||
    null;

  useEffect(() => {
    setTargetLang('Original');
    setMeaningOpen(false);
    setTranslateError(null);
    setCardSelectMode(false);
    setSelectedIndices([]);
    setCardModalOpen(false);
  }, [currentTrack?.id]);

  const rawLines = useMemo(() => {
    if (!lyrics) return [];
    if (lyrics.synced && lyrics.lines.length > 0) {
      return lyrics.lines.map((l) => l.text || '');
    }
    if (lyrics.plainLyrics) {
      return lyrics.plainLyrics.split(/\r?\n/);
    }
    return [];
  }, [lyrics]);

  const requestTranslation = async (lang: 'English' | 'Hinglish', openMeaning = false) => {
    if (!currentTrack || rawLines.length === 0) return;
    const key = `${currentTrack.id}:${lang}`;
    if (translationCache[key]) {
      if (openMeaning) setMeaningOpen((v) => !v);
      return;
    }
    setTranslating(true);
    setTranslateError(null);
    try {
      const res = await api.translateLyrics({
        videoId: currentTrack.id,
        lyrics: rawLines,
        title: currentTrack.title,
        artist: formatArtists(currentTrack.artists),
        targetLanguage: lang,
      });
      setTranslationCache((prev) => ({ ...prev, [key]: res }));
      if (openMeaning) setMeaningOpen(true);
    } catch (err) {
      setTranslateError(
        err instanceof Error ? err.message : 'Translation temporarily unavailable'
      );
    } finally {
      setTranslating(false);
    }
  };

  const handleSelectLanguage = (mode: LyricsLangMode) => {
    setTargetLang(mode);
    setTranslateError(null);
    if (mode !== 'Original') {
      void requestTranslation(mode);
    }
  };

  const handleToggleMeaning = () => {
    if (latestMeaning) {
      setMeaningOpen((v) => !v);
      return;
    }
    const preferred = targetLang === 'Original' ? 'English' : targetLang;
    void requestTranslation(preferred, true);
  };

  const toggleLineSelection = (idx: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(idx)) {
        return prev.filter((i) => i !== idx);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), idx].sort((a, b) => a - b);
      }
      return [...prev, idx].sort((a, b) => a - b);
    });
  };

  const displayLinesForCard = useMemo(() => {
    if (selectedIndices.length === 0) return [];
    const sorted = [...selectedIndices].sort((a, b) => a - b);
    return sorted
      .map((i) => {
        if (targetLang !== 'Original' && activeTranslation?.translatedLines?.[i]) {
          return activeTranslation.translatedLines[i];
        }
        return rawLines[i] ?? '';
      })
      .filter((l) => l.trim().length > 0);
  }, [selectedIndices, targetLang, activeTranslation, rawLines]);

  const renderAiLyricsBar = () => (
    <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 text-[11px] font-medium text-white/65">
          <Languages size={13} style={{ color: accentColor }} />
          <span>Translate</span>
        </div>
        <div className="inline-flex rounded-full bg-white/[0.06] p-0.5 text-[11px]">
          {(['Original', 'English', 'Hinglish'] as LyricsLangMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => handleSelectLanguage(mode)}
              className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                targetLang === mode
                  ? 'bg-white text-black'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-1.5">
        <button
          type="button"
          onClick={handleToggleMeaning}
          disabled={translating}
          className="flex flex-1 items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-white/80 transition hover:bg-white/[0.08] disabled:opacity-60"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles size={12} style={{ color: accentColor }} />
            <span>Song Meaning</span>
          </span>
          {translating ? (
            <Loader2 size={12} className="animate-spin text-white/60" />
          ) : (
            <ChevronDown
              size={13}
              className={`text-white/50 transition-transform ${meaningOpen ? 'rotate-180' : ''}`}
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setCardSelectMode((v) => !v);
            setSelectedIndices([]);
          }}
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
            cardSelectMode
              ? 'border-white/35 bg-white text-black'
              : 'border-white/10 bg-white/[0.04] text-white/80 hover:bg-white/[0.08]'
          }`}
          title="Select 2-4 lines to create a shareable Lyric Card PNG"
        >
          <ImageIcon size={12} />
          <span>{cardSelectMode ? 'Cancel' : 'Share Lyric Card'}</span>
        </button>
      </div>

      {cardSelectMode && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-black/35 px-2.5 py-2 text-[11px]">
          <span className="text-white/75">
            Tap 2–4 lines ({selectedIndices.length}/4 selected)
          </span>
          <button
            type="button"
            disabled={selectedIndices.length < 1}
            onClick={() => setCardModalOpen(true)}
            className="rounded-full px-3 py-1 text-[11px] font-semibold text-black disabled:opacity-40"
            style={{ backgroundColor: accentColor }}
          >
            Create Card
          </button>
        </div>
      )}

      {meaningOpen && latestMeaning && (
        <div className="rounded-xl bg-black/30 px-2.5 py-2 text-xs leading-relaxed text-white/80">
          {latestMeaning}
        </div>
      )}
      {translateError && <p className="text-[11px] text-rose-300">{translateError}</p>}
    </div>
  );

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    const nowMs = currentTime * 1000;
    let active = -1;
    for (let i = 0; i < lyrics.lines.length; i += 1) {
      if (lyrics.lines[i].timeMs <= nowMs + 150) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (rightDrawerTab === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, rightDrawerTab]);

  const upcomingEntries = useMemo(() => {
    return queue
      .map((song, idx) => ({ song, idx }))
      .filter(({ idx }) => idx > currentIndex);
  }, [queue, currentIndex]);

  return (
    <>
      <AnimatePresence>
        {rightDrawerTab !== null && (
        <motion.aside
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 340, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className="hidden h-full shrink-0 overflow-hidden border-l border-white/10 bg-black/30 backdrop-blur-2xl lg:flex lg:flex-col"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
            <div className="flex items-center gap-1 rounded-2xl bg-white/[0.06] p-1">
              <button
                type="button"
                onClick={() => setRightDrawerTab('lyrics')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  rightDrawerTab === 'lyrics'
                    ? 'bg-white/15 text-white'
                    : 'text-white/55 hover:text-white/85'
                }`}
              >
                <Mic2 size={13} />
                <span>Lyrics</span>
              </button>
              <button
                type="button"
                onClick={() => setRightDrawerTab('queue')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  rightDrawerTab === 'queue'
                    ? 'bg-white/15 text-white'
                    : 'text-white/55 hover:text-white/85'
                }`}
              >
                <ListMusic size={13} />
                <span>Queue ({queue.length})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRightDrawerTab(null)}
              className="rounded-full p-1.5 text-white/50 transition hover:bg-white/10 hover:text-white"
              aria-label="Close panel"
            >
              <X size={16} />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            {rightDrawerTab === 'lyrics' ? (
              !currentTrack ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-white/45">
                  <Mic2 size={28} className="mb-3 opacity-40" />
                  <p>Play any song to see live synced lyrics.</p>
                </div>
              ) : lyricsLoading ? (
                <div className="space-y-3 py-6">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-5 rounded-full bg-white/[0.06] animate-pulse"
                      style={{ width: `${62 + ((i * 19) % 32)}%` }}
                    />
                  ))}
                </div>
              ) : lyrics && lyrics.synced && lyrics.lines.length > 0 ? (
                <div className="space-y-3 pb-16">
                  {renderAiLyricsBar()}

                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-white/35">
                    Synced Lyrics • {lyrics.provider}
                    {targetLang !== 'Original' ? ` • ${targetLang}` : ''}
                  </div>
                  {lyrics.lines.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    const isPast = idx < activeLyricIndex;
                    const isSelected = selectedIndices.includes(idx);
                    const translatedLine =
                      activeTranslation?.translatedLines?.[idx] ?? '';
                    const cleanOriginal = line.text.trim();
                    const isBookmarked =
                      cleanOriginal.length > 0 &&
                      highlights.some(
                        (h) =>
                          h.video_id === currentTrack.id &&
                          h.lyric_line.trim().toLowerCase() === cleanOriginal.toLowerCase(),
                      );
                    return (
                      <div key={`${line.timeMs}-${idx}`} className="group flex items-start gap-1">
                        <button
                          ref={isActive && !cardSelectMode ? activeLineRef : undefined}
                          type="button"
                          onClick={() =>
                            cardSelectMode
                              ? toggleLineSelection(idx)
                              : seekTo(line.timeMs / 1000)
                          }
                          className={`flex min-w-0 flex-1 items-start gap-2 rounded-xl px-2.5 py-1.5 text-left transition-all duration-300 ${
                            isSelected
                              ? 'bg-white/20 text-white ring-1 ring-white/40'
                              : isActive
                                ? 'bg-white/[0.07] text-lg font-semibold leading-snug text-white'
                                : isPast
                                  ? 'text-sm font-medium text-white/35 hover:text-white/75'
                                  : 'text-sm font-medium text-white/60 hover:text-white/95'
                          }`}
                          style={
                            isActive && !cardSelectMode
                              ? {
                                  textShadow: `0 0 22px ${accentColor}88`,
                                  borderLeft: `2px solid ${accentColor}`,
                                }
                              : undefined
                          }
                        >
                          {cardSelectMode && (
                            <span
                              className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                isSelected
                                  ? 'border-white bg-white text-black'
                                  : 'border-white/30'
                              }`}
                            >
                              {isSelected && <Check size={11} />}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div>
                              {targetLang !== 'Original' && translatedLine
                                ? translatedLine
                                : line.text || '• • •'}
                            </div>
                            {targetLang !== 'Original' && translatedLine && line.text && (
                              <div className="mt-0.5 text-[11px] font-normal text-white/40">
                                {line.text}
                              </div>
                            )}
                          </div>
                        </button>
                        {!cardSelectMode && cleanOriginal.length > 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              const status = await toggleHighlight({
                                videoId: currentTrack.id,
                                trackTitle: currentTrack.title,
                                artist: formatArtists(currentTrack.artists),
                                thumbnail: currentTrack.thumbnail,
                                lyricLine: cleanOriginal,
                              });
                              showToast(
                                status === 'added'
                                  ? 'Saved line to Lyric Vault'
                                  : 'Removed from Lyric Vault',
                                status === 'added' ? 'success' : 'default',
                              );
                            }}
                            title={isBookmarked ? 'Remove from Lyric Vault' : 'Save line to Lyric Vault'}
                            aria-label={isBookmarked ? 'Remove from Lyric Vault' : 'Save line to Lyric Vault'}
                            className={`mt-1.5 shrink-0 rounded-lg p-1.5 transition ${
                              isBookmarked
                                ? 'opacity-100 hover:bg-white/10'
                                : 'text-white/45 opacity-60 hover:bg-white/10 hover:text-white md:opacity-0 md:group-hover:opacity-100'
                            }`}
                            style={isBookmarked ? { color: accentColor } : undefined}
                          >
                            <Bookmark size={13} fill={isBookmarked ? 'currentColor' : 'none'} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : lyrics?.plainLyrics ? (
                <div className="space-y-3 pb-16">
                  {renderAiLyricsBar()}

                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-white/35">
                    Plain Lyrics • {lyrics.provider}
                    {targetLang !== 'Original' ? ` • ${targetLang}` : ''}
                  </div>
                  <div className="space-y-1.5 text-sm leading-relaxed text-white/80">
                    {(targetLang !== 'Original' && activeTranslation?.translatedText
                      ? activeTranslation.translatedText
                      : lyrics.plainLyrics
                    )
                      .split(/\r?\n/)
                      .map((line, idx) => {
                        const isSelected = selectedIndices.includes(idx);
                        const originalPlainLines = (lyrics.plainLyrics ?? '').split(/\r?\n/);
                        const rawOriginalLine = (originalPlainLines[idx] ?? line).trim();
                        if (cardSelectMode && line.trim()) {
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => toggleLineSelection(idx)}
                              className={`flex w-full items-start gap-2 rounded-xl px-2.5 py-1.5 text-left transition ${
                                isSelected
                                  ? 'bg-white/20 text-white ring-1 ring-white/40'
                                  : 'hover:bg-white/[0.06]'
                              }`}
                            >
                              <span
                                className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                  isSelected
                                    ? 'border-white bg-white text-black'
                                    : 'border-white/30'
                                }`}
                              >
                                {isSelected && <Check size={11} />}
                              </span>
                              <span>{line}</span>
                            </button>
                          );
                        }
                        if (!line.trim()) {
                          return <div key={idx} className="h-2.5" />;
                        }
                        const isBookmarked =
                          rawOriginalLine.length > 0 &&
                          highlights.some(
                            (h) =>
                              h.video_id === currentTrack.id &&
                              h.lyric_line.trim().toLowerCase() === rawOriginalLine.toLowerCase(),
                          );
                        return (
                          <div
                            key={idx}
                            className="group flex items-start justify-between gap-2 rounded-xl px-1.5 py-0.5 hover:bg-white/[0.04]"
                          >
                            <p className="min-w-0 flex-1">{line}</p>
                            {rawOriginalLine.length > 0 && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const status = await toggleHighlight({
                                    videoId: currentTrack.id,
                                    trackTitle: currentTrack.title,
                                    artist: formatArtists(currentTrack.artists),
                                    thumbnail: currentTrack.thumbnail,
                                    lyricLine: rawOriginalLine,
                                  });
                                  showToast(
                                    status === 'added'
                                      ? 'Saved line to Lyric Vault'
                                      : 'Removed from Lyric Vault',
                                    status === 'added' ? 'success' : 'default',
                                  );
                                }}
                                title={
                                  isBookmarked ? 'Remove from Lyric Vault' : 'Save line to Lyric Vault'
                                }
                                aria-label={
                                  isBookmarked ? 'Remove from Lyric Vault' : 'Save line to Lyric Vault'
                                }
                                className={`mt-0.5 shrink-0 rounded-lg p-1 transition ${
                                  isBookmarked
                                    ? 'opacity-100 hover:bg-white/10'
                                    : 'text-white/45 opacity-60 hover:bg-white/10 hover:text-white md:opacity-0 md:group-hover:opacity-100'
                                }`}
                                style={isBookmarked ? { color: accentColor } : undefined}
                              >
                                <Bookmark size={12} fill={isBookmarked ? 'currentColor' : 'none'} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-white/45">
                  <Mic2 size={28} className="mb-3 opacity-40" />
                  <p>No lyrics available for this track yet.</p>
                </div>
              )
            ) : queue.length === 0 && !currentTrack ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-sm text-white/45">
                <ListMusic size={28} className="mb-3 opacity-40" />
                <p>Your queue is empty.</p>
              </div>
            ) : (
              <div className="space-y-5 pb-12">
                {/* Active Track */}
                {currentTrack && (
                  <div className="space-y-2">
                    <div className="px-1 text-[10px] font-semibold uppercase tracking-widest text-white/40">
                      Now Playing
                    </div>
                    <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 p-2.5">
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white/10">
                        {currentTrack.thumbnail && (
                          <img
                            src={upgradeThumbnail(currentTrack.thumbnail, 120)}
                            alt={currentTrack.title}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-xs font-semibold"
                          style={{ color: accentColor }}
                        >
                          {currentTrack.title}
                        </div>
                        <div className="truncate text-[11px] text-white/55">
                          {formatArtists(currentTrack.artists)}
                        </div>
                      </div>
                      {isPlaying && <ActiveWaveBars accentColor={accentColor} />}
                      <SongActionMenu track={currentTrack} size={14} />
                    </div>
                  </div>
                )}

                {/* Up Next */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-white/40">
                      Up Next ({upcomingEntries.length})
                    </span>
                    {upcomingEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={clearQueue}
                        className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-white/60 transition hover:bg-white/15 hover:text-white"
                      >
                        Clear Queue
                      </button>
                    )}
                  </div>

                  {upcomingEntries.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                      No upcoming tracks queued. Use any song&apos;s 3-dot menu to add tracks!
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {upcomingEntries.map(({ song: item, idx }) => (
                        <div
                          key={`${item.id}-${idx}`}
                          draggable
                          onDragStart={() => setDragIdx(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIdx !== null && dragIdx !== idx) {
                              reorderQueue(dragIdx, idx);
                            }
                            setDragIdx(null);
                          }}
                          className="group flex items-center gap-1.5 rounded-2xl border border-transparent p-2 transition hover:bg-white/[0.06]"
                        >
                          <span className="cursor-grab text-white/30 group-hover:text-white/65">
                            <GripVertical size={13} />
                          </span>
                          <button
                            type="button"
                            onClick={() => void playTrack(item, queue, idx)}
                            className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/10"
                          >
                            {item.thumbnail && (
                              <img
                                src={upgradeThumbnail(item.thumbnail, 120)}
                                alt={item.title}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void playTrack(item, queue, idx)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate text-xs font-semibold text-white/90">
                              {item.title}
                            </div>
                            <div className="truncate text-[11px] text-white/50">
                              {formatArtists(item.artists)}
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                            {idx > currentIndex + 1 && (
                              <button
                                type="button"
                                onClick={() => reorderQueue(idx, idx - 1)}
                                className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
                                title="Move up"
                              >
                                <ArrowUp size={12} />
                              </button>
                            )}
                            {idx < queue.length - 1 && (
                              <button
                                type="button"
                                onClick={() => reorderQueue(idx, idx + 1)}
                                className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
                                title="Move down"
                              >
                                <ArrowDown size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => removeFromQueue(idx)}
                              className="rounded p-1 text-white/50 hover:bg-red-500/20 hover:text-red-300"
                              title="Remove from queue"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                          <SongActionMenu track={item} size={13} alwaysVisible={false} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>

    {currentTrack && (
      <LyricCardModal
        open={cardModalOpen}
        onClose={() => {
          setCardModalOpen(false);
          setCardSelectMode(false);
          setSelectedIndices([]);
        }}
        track={currentTrack}
        lines={displayLinesForCard}
        accentColor={accentColor}
      />
    )}
    </>
  );
}
