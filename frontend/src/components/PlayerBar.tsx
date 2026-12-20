'use client';

import {
  EyeOff,
  ListMusic,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Radio,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDuration, upgradeThumbnail } from '@/lib/types';
import { useDashboardStore } from '@/store/useDashboardStore';
import { createJamRoomId, useJamStore } from '@/store/useJamStore';
import { useLibraryStore } from '@/store/useLibraryStore';
import { usePlayerStore } from '@/store/usePlayerStore';
import { AmbientMixerControl } from './AmbientMixerControl';
import { HeartBurstButton } from './HeartBurstButton';
import { MoodPill } from './MoodPill';
import { OfflineDownloadButton } from './OfflineDownloadButton';
import { OneUiWaveSlider } from './OneUiWaveSlider';
import { PomodoroControl } from './PomodoroControl';
import { RepeatToggleButton } from './RepeatButton';
import { SleepTimerControl } from './SleepTimerControl';
import { SongActionMenu } from './SongActionMenu';
import { ActiveWaveBars } from './SongRow';

export function PlayerBar() {
  const router = useRouter();
  const jamRoomId = useJamStore((s) => s.roomId);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoading = usePlayerStore((s) => s.isLoading);
  const duration = usePlayerStore((s) => s.duration);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const rightDrawerTab = usePlayerStore((s) => s.rightDrawerTab);
  const abLoopA = usePlayerStore((s) => s.abLoopA);
  const abLoopB = usePlayerStore((s) => s.abLoopB);
  useDashboardStore((s) => s.moodTheme);
  const accentColor = usePlayerStore((s) => s.getAccentColor());

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const toggleRightDrawer = usePlayerStore((s) => s.toggleRightDrawer);
  const setFullscreen = usePlayerStore((s) => s.setFullscreen);
  const setGestureModeOpen = usePlayerStore((s) => s.setGestureModeOpen);

  const likedIds = useLibraryStore((s) => s.likedIds);
  const toggleLike = useLibraryStore((s) => s.toggleLike);

  const isLiked = currentTrack ? likedIds.has(currentTrack.id) : false;

  return (
    <footer className="relative z-30 hidden border-t border-white/10 bg-[#0b0b11]/75 px-4 py-2.5 backdrop-blur-2xl md:block">
      <div className="mx-auto flex items-center justify-between gap-4">
        {/* Left: Current Track */}
        <div className="flex min-w-0 w-[28%] items-center gap-3">
          {currentTrack ? (
            <>
              <button
                type="button"
                onClick={() => setFullscreen(true)}
                className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-white/10 shadow-md"
                title="Open Fullscreen Cinema Player (F)"
              >
                {currentTrack.thumbnail && (
                  <img
                    src={upgradeThumbnail(currentTrack.thumbnail, 160)}
                    alt={currentTrack.title}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFullscreen(true)}
                    className="truncate text-left text-sm font-semibold text-white hover:underline"
                  >
                    {currentTrack.title}
                  </button>
                  {isPlaying && <ActiveWaveBars accentColor={accentColor} />}
                </div>
                <div className="truncate text-xs text-white/55">
                  {currentTrack.artists.map((a, idx) => (
                    <span key={`${a.name}-${idx}`}>
                      {idx > 0 && ', '}
                      {a.id ? (
                        <Link
                          href={`/artist/${encodeURIComponent(a.id)}`}
                          className="hover:text-white hover:underline"
                        >
                          {a.name}
                        </Link>
                      ) : (
                        a.name
                      )}
                    </span>
                  ))}
                </div>
              </div>
              <HeartBurstButton
                liked={isLiked}
                accentColor={accentColor}
                size={17}
                onClick={() => void toggleLike(currentTrack)}
              />
            </>
          ) : (
            <div className="text-xs text-white/45">
              Select a track or press <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">Ctrl+K</kbd> to play
            </div>
          )}
        </div>

        {/* Center: Controls & One UI Wavy Seek Bar */}
        <div className="flex max-w-xl flex-1 flex-col items-center gap-1">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleShuffle}
              title="Shuffle"
              className="rounded-full p-1.5 transition hover:bg-white/10"
              style={{ color: shuffle ? accentColor : 'rgba(255,255,255,0.55)' }}
            >
              <Shuffle size={15} />
            </button>

            <button
              type="button"
              onClick={() => void prevTrack()}
              disabled={!currentTrack}
              title="Previous track"
              className="rounded-full p-1.5 text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-35"
            >
              <SkipBack size={18} fill="currentColor" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              disabled={!currentTrack}
              title="Play / Pause (Space)"
              className="flex h-9 w-9 items-center justify-center rounded-full text-black shadow-lg transition hover:scale-105 active:scale-95 disabled:opacity-40"
              style={{
                backgroundColor: currentTrack ? '#FFFFFF' : 'rgba(255,255,255,0.6)',
                boxShadow: currentTrack ? `0 0 20px ${accentColor}55` : undefined,
              }}
            >
              {isLoading ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-black/30 border-t-black" />
              ) : isPlaying ? (
                <Pause size={17} fill="currentColor" />
              ) : (
                <Play size={17} fill="currentColor" className="ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void nextTrack()}
              disabled={!currentTrack}
              title="Next track"
              className="rounded-full p-1.5 text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-35"
            >
              <SkipForward size={18} fill="currentColor" />
            </button>

            <RepeatToggleButton size={15} />
          </div>

          <div className="flex w-full items-center gap-2.5">
            <span className="w-9 text-right text-[11px] tabular-nums text-white/50">
              {formatDuration(currentTime)}
            </span>
            <OneUiWaveSlider
              value={currentTime}
              max={duration || currentTrack?.duration || 1}
              isPlaying={isPlaying && !isLoading}
              accentColor={accentColor}
              height={24}
              onSeek={seekTo}
              disabled={!currentTrack}
              markerA={abLoopA}
              markerB={abLoopB}
            />
            <span className="w-9 text-[11px] tabular-nums text-white/50">
              {formatDuration(duration || currentTrack?.duration)}
            </span>
          </div>
        </div>

        {/* Right: Mood Pill, Ambient Mixer, Pomodoro, Sleep Timer, Volume, Drawers, Cinema */}
        <div className="flex w-[32%] items-center justify-end gap-1">
          <MoodPill compact />
          <AmbientMixerControl size={15} />
          <div className="hidden xl:block">
            <PomodoroControl compact />
          </div>
          <SleepTimerControl size={15} />

          <button
            type="button"
            onClick={() => setGestureModeOpen(true)}
            disabled={!currentTrack}
            title="Eyes-Free Gesture Mode"
            className="hidden rounded-full p-2 text-white/55 transition hover:bg-white/10 hover:text-white disabled:opacity-35 xl:inline-flex"
          >
            <EyeOff size={15} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (jamRoomId) {
                router.push(`/jam/${encodeURIComponent(jamRoomId)}`);
              } else {
                router.push(`/jam/${encodeURIComponent(createJamRoomId())}?host=1`);
              }
            }}
            title={jamRoomId ? 'Open Active Jam' : 'Start Auralis Jam'}
            className={`hidden rounded-full p-2 transition lg:inline-flex ${
              jamRoomId
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-white/55 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Radio size={15} />
          </button>

          <button
            type="button"
            onClick={() => toggleRightDrawer('lyrics')}
            title="Lyrics drawer (L)"
            className={`hidden rounded-full p-2 transition lg:inline-flex ${
              rightDrawerTab === 'lyrics'
                ? 'bg-white/15 text-white'
                : 'text-white/55 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Mic2 size={16} />
          </button>

          <button
            type="button"
            onClick={() => toggleRightDrawer('queue')}
            title="Live Queue"
            className={`hidden rounded-full p-2 transition lg:inline-flex ${
              rightDrawerTab === 'queue'
                ? 'bg-white/15 text-white'
                : 'text-white/55 hover:bg-white/10 hover:text-white'
            }`}
          >
            <ListMusic size={16} />
          </button>

          <div className="hidden items-center gap-1.5 xl:flex">
            <button
              type="button"
              onClick={toggleMute}
              title={muted ? 'Unmute' : 'Mute'}
              className="rounded-full p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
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

          {currentTrack && (
            <div className="hidden items-center gap-0.5 sm:inline-flex">
              <OfflineDownloadButton song={currentTrack} size={15} />
              <SongActionMenu track={currentTrack} size={15} />
            </div>
          )}

          <button
            type="button"
            onClick={() => setFullscreen(true)}
            disabled={!currentTrack}
            title="Full-Screen Cinema Mode (F)"
            className="rounded-full p-2 text-white/60 transition hover:bg-white/10 hover:text-white disabled:opacity-35"
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </div>
    </footer>
  );
}
