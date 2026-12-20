'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  EyeOff,
  Film,
  ListMusic,
  Mic2,
  Music,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  StickyNote,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatArtists, formatDuration, upgradeThumbnail } from '@/lib/types';
import { useDashboardStore } from '@/store/useDashboardStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { isValidYoutubeVideoId, usePlayerStore, type PlaybackRate } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';
import { AmbientMeshLayer } from './AmbientMeshLayer';
import { AmbientMixerControl } from './AmbientMixerControl';
import { HeartBurstButton } from './HeartBurstButton';
import { MoodPill } from './MoodPill';
import { OfflineDownloadButton } from './OfflineDownloadButton';
import { OneUiWaveSlider } from './OneUiWaveSlider';
import { RepeatToggleButton } from './RepeatButton';
import { SleepTimerControl } from './SleepTimerControl';
import { SongActionMenu } from './SongActionMenu';

const PLAYBACK_RATES: PlaybackRate[] = [0.75, 1, 1.25, 1.5];

export function NowPlayingCinema() {
  const isFullscreen = usePlayerStore((s) => s.isFullscreen);
  const setFullscreen = usePlayerStore((s) => s.setFullscreen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const streamMode = usePlayerStore((s) => s.streamMode);
  const cinemaViewMode = usePlayerStore((s) => s.cinemaViewMode);
  const setCinemaViewMode = usePlayerStore((s) => s.setCinemaViewMode);
  const setGestureModeOpen = usePlayerStore((s) => s.setGestureModeOpen);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoading = usePlayerStore((s) => s.isLoading);
  const duration = usePlayerStore((s) => s.duration);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const playbackRate = usePlayerStore((s) => s.playbackRate);
  const setPlaybackRate = usePlayerStore((s) => s.setPlaybackRate);
  const abLoopA = usePlayerStore((s) => s.abLoopA);
  const abLoopB = usePlayerStore((s) => s.abLoopB);
  const toggleAbLoop = usePlayerStore((s) => s.toggleAbLoop);
  const lyrics = usePlayerStore((s) => s.lyrics);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  useDashboardStore((s) => s.moodTheme);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const setRightDrawerTab = usePlayerStore((s) => s.setRightDrawerTab);

  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const [mobileShowLyrics, setMobileShowLyrics] = useState(false);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    const nowMs = currentTime * 1000;
    let active = -1;
    for (let i = 0; i < lyrics.lines.length; i += 1) {
      if (lyrics.lines[i].timeMs <= nowMs + 160) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (isFullscreen && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, isFullscreen, mobileShowLyrics]);

  useEffect(() => {
    if (!isFullscreen) setMobileShowLyrics(false);
  }, [isFullscreen]);

  const isLiked = currentTrack ? likedIds.has(currentTrack.id) : false;
  const videoSupported = Boolean(
    currentTrack && streamMode === 'iframe' && isValidYoutubeVideoId(currentTrack.id),
  );

  const abLabel =
    abLoopA === null
      ? 'A–B Loop'
      : abLoopB === null
        ? `A: ${formatDuration(abLoopA)} → B?`
        : `${formatDuration(abLoopA)} – ${formatDuration(abLoopB)}`;

  const lyricsContent = lyricsLoading ? (
    <div className="my-auto space-y-5">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="h-8 rounded-2xl bg-white/[0.06] animate-pulse"
          style={{ width: `${55 + ((i * 17) % 35)}%` }}
        />
      ))}
    </div>
  ) : lyrics?.synced && lyrics.lines.length > 0 ? (
    <div className="my-auto space-y-5 py-[20vh] lg:py-[28vh]">
      {lyrics.lines.map((line, idx) => {
        const isActive = idx === activeLyricIndex;
        const isPast = idx < activeLyricIndex;
        return (
          <motion.button
            key={`${line.timeMs}-${idx}`}
            ref={isActive ? activeLyricRef : undefined}
            type="button"
            onClick={() => seekTo(line.timeMs / 1000)}
            animate={{
              scale: isActive ? 1.03 : 1,
              opacity: isActive ? 1 : isPast ? 0.32 : 0.56,
            }}
            transition={{ duration: 0.28 }}
            className="block w-full origin-left text-left text-xl font-bold leading-snug tracking-tight transition hover:opacity-100 sm:text-2xl xl:text-3xl"
            style={
              isActive
                ? {
                    color: '#FFFFFF',
                    textShadow: `0 0 28px ${accentColor}99`,
                  }
                : { color: '#FFFFFF' }
            }
          >
            {line.text || '• • •'}
          </motion.button>
        );
      })}
    </div>
  ) : lyrics?.plainLyrics ? (
    <div className="my-auto space-y-4 py-8">
      <div className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1 text-[11px] text-white/60">
        <Mic2 size={12} style={{ color: accentColor }} />
        <span>Plain Lyrics • {lyrics.provider}</span>
      </div>
      <div className="space-y-2.5 text-lg font-medium leading-relaxed text-white/80 sm:text-xl">
        {lyrics.plainLyrics.split(/\r?\n/).map((line, i) => (
          <p key={i} className={line.trim() ? 'min-h-[1.2em]' : 'h-3'}>
            {line}
          </p>
        ))}
      </div>
    </div>
  ) : (
    <div className="m-auto flex flex-col items-center py-12 text-center text-white/45">
      <Mic2 size={40} className="mb-4 opacity-40" />
      <p className="text-base font-medium">No lyrics found for this song</p>
      <p className="mt-1 text-xs text-white/35">
        Sit back and enjoy the ambient mood backdrop
      </p>
    </div>
  );

  return (
    <AnimatePresence>
      {isFullscreen && currentTrack && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-40 flex flex-col bg-black/55 backdrop-blur-xl"
        >
          <AmbientMeshLayer variant="cinema" />
          {/* Top Bar */}
          <header className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 pt-5 pb-2 sm:px-8 sm:pt-6">
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/85 backdrop-blur-xl transition hover:bg-white/[0.12]"
            >
              <ChevronDown size={15} />
              <span>Minimize</span>
            </button>

            {/* Song | Video Segmented Toggle */}
            {videoSupported && (
              <div className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.06] p-1 backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => setCinemaViewMode('song')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                    cinemaViewMode === 'song'
                      ? 'bg-white text-black shadow'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Music size={12} />
                  <span>Song</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCinemaViewMode('video')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                    cinemaViewMode === 'video'
                      ? 'bg-white text-black shadow'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Film size={12} />
                  <span>Video</span>
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden sm:block">
                <MoodPill />
              </div>
              <AmbientMixerControl size={15} />
              <SleepTimerControl size={15} />
              <button
                type="button"
                onClick={() => setGestureModeOpen(true)}
                title="Eyes-Free Gesture Mode"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/85 backdrop-blur-xl transition hover:bg-white/[0.12]"
              >
                <EyeOff size={14} />
                <span className="hidden sm:inline">Gesture</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileShowLyrics((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-xl transition lg:hidden ${
                  mobileShowLyrics
                    ? 'border-white/30 bg-white/15 text-white'
                    : 'border-white/15 bg-white/[0.06] text-white/80'
                }`}
              >
                <Mic2 size={14} />
                <span>{mobileShowLyrics ? 'Artwork' : 'Lyrics'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFullscreen(false);
                  setRightDrawerTab('queue');
                }}
                className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-white/80 backdrop-blur-xl transition hover:bg-white/[0.12] lg:inline-flex"
              >
                <ListMusic size={14} />
                <span>Queue</span>
              </button>
              <button
                type="button"
                onClick={() => useUiStore.getState().openSongNoteModal(currentTrack)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/80 backdrop-blur-xl transition hover:bg-white/[0.12]"
                title="Add / Edit Song Memory Note"
              >
                <StickyNote size={14} />
                <span className="hidden sm:inline">Note</span>
              </button>
              <SongActionMenu track={currentTrack} size={17} />
            </div>
          </header>

          {/* Cinema Main Stage */}
          <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center gap-8 overflow-y-auto px-5 py-4 sm:px-8 lg:gap-12 lg:overflow-hidden lg:py-6">
            {/* Left / Center Stage */}
            <div className="mx-auto flex w-full max-w-md shrink-0 flex-col items-center lg:mx-0">
              {cinemaViewMode === 'video' && videoSupported ? (
                <div
                  id="cinema-video-stage"
                  className="aspect-video w-full rounded-3xl border border-white/20 bg-black/50 shadow-2xl"
                  style={{
                    boxShadow: `0 24px 80px -15px ${accentColor}55`,
                  }}
                />
              ) : mobileShowLyrics ? (
                <div className="h-[340px] w-full overflow-y-auto rounded-3xl border border-white/12 bg-white/[0.04] px-5 py-4 lg:hidden">
                  {lyricsContent}
                </div>
              ) : (
                <motion.div
                  animate={
                    isPlaying
                      ? { scale: [1, 1.028, 1] }
                      : { scale: 0.96 }
                  }
                  transition={
                    isPlaying
                      ? { duration: 4.5, repeat: Infinity, ease: 'easeInOut' }
                      : { duration: 0.35 }
                  }
                  className="relative aspect-square w-64 overflow-hidden rounded-[2.25rem] border border-white/20 bg-white/10 shadow-2xl sm:w-80 xl:w-[360px]"
                  style={{
                    boxShadow: `0 28px 90px -15px ${accentColor}66, 0 0 40px ${accentColor}25`,
                  }}
                >
                  {currentTrack.thumbnail ? (
                    <img
                      src={upgradeThumbnail(currentTrack.thumbnail, 800)}
                      alt={currentTrack.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-5xl text-white/25">
                      ♪
                    </div>
                  )}
                </motion.div>
              )}

              <div className="mt-6 flex w-full items-center justify-between gap-4 sm:mt-7">
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-bold tracking-tight text-white sm:text-2xl">
                    {currentTrack.title}
                  </h2>
                  <p className="mt-1 truncate text-sm text-white/65">
                    {formatArtists(currentTrack.artists)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <OfflineDownloadButton song={currentTrack} size={19} />
                  <HeartBurstButton
                    liked={isLiked}
                    accentColor={accentColor}
                    size={22}
                    onClick={() => void toggleLike(currentTrack)}
                  />
                </div>
              </div>

              <div className="mt-5 w-full sm:mt-6">
                <OneUiWaveSlider
                  value={currentTime}
                  max={duration || currentTrack.duration || 1}
                  isPlaying={isPlaying && !isLoading}
                  accentColor={accentColor}
                  height={34}
                  onSeek={seekTo}
                  markerA={abLoopA}
                  markerB={abLoopB}
                />
                <div className="mt-1 flex justify-between text-xs tabular-nums text-white/50">
                  <span>{formatDuration(currentTime)}</span>
                  <span>{formatDuration(duration || currentTrack.duration)}</span>
                </div>
              </div>

              {/* Transport */}
              <div className="mt-4 flex w-full items-center justify-between">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label="Toggle Shuffle"
                  className="rounded-full p-2.5 transition hover:bg-white/10"
                  style={{ color: shuffle ? accentColor : 'rgba(255,255,255,0.6)' }}
                >
                  <Shuffle size={18} />
                </button>

                <button
                  type="button"
                  onClick={() => void prevTrack()}
                  aria-label="Previous track"
                  className="rounded-full p-2.5 text-white/85 transition hover:bg-white/10"
                >
                  <SkipBack size={26} fill="currentColor" />
                </button>

                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label="Play / Pause"
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-black shadow-2xl transition hover:scale-105 active:scale-95"
                  style={{ boxShadow: `0 0 32px ${accentColor}66` }}
                >
                  {isPlaying ? (
                    <Pause size={24} fill="currentColor" />
                  ) : (
                    <Play size={24} fill="currentColor" className="ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void nextTrack()}
                  aria-label="Next track"
                  className="rounded-full p-2.5 text-white/85 transition hover:bg-white/10"
                >
                  <SkipForward size={26} fill="currentColor" />
                </button>

                <RepeatToggleButton size={18} className="p-2.5" />
              </div>

              {/* Playback Speed, A-B Loop & Quiet Volume Row */}
              <div className="mt-4 flex w-full flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center rounded-full border border-white/12 bg-white/[0.05] p-0.5">
                  {PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setPlaybackRate(rate)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        playbackRate === rate
                          ? 'bg-white text-black'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={toggleAbLoop}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                    abLoopA !== null
                      ? 'border-white/30 bg-white/15 text-white'
                      : 'border-white/12 bg-white/[0.05] text-white/70 hover:bg-white/12 hover:text-white'
                  }`}
                  style={abLoopB !== null ? { borderColor: accentColor, color: accentColor } : undefined}
                >
                  <Repeat size={12} />
                  <span>{abLabel}</span>
                </button>

                <div className="flex items-center gap-2 text-white/55">
                  <button type="button" onClick={toggleMute} className="hover:text-white">
                    {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={muted ? 0 : volume}
                    onChange={(e) => setVolume(Number.parseFloat(e.target.value))}
                    aria-label="Volume"
                    className="h-1 w-20 cursor-pointer accent-white"
                  />
                </div>
              </div>
            </div>

            {/* Right: Giant Glowing Synced Karaoke Lyrics (Desktop) */}
            <div className="hidden h-full flex-1 flex-col overflow-y-auto pr-4 lg:flex mask-gradient">
              {lyricsContent}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
