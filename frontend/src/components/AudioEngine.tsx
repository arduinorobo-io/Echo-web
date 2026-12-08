'use client';

import { useEffect, useRef } from 'react';
import { getOfflineTrack } from '@/lib/offlineStorage';
import { formatArtists, upgradeThumbnail } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import {
  registerAudioEnergySampler,
  registerSeekHandler,
  usePlayerStore,
} from '@/store/usePlayerStore';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: string | HTMLElement,
        opts: {
          videoId?: string;
          playerVars?: Record<string, unknown>;
          events?: {
            onReady?: (e: { target: YtPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YtPlayerInstance }) => void;
          };
        },
      ) => YtPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YtPlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

export function AudioEngine() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YtPlayerInstance | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const lastSponsorSkipRef = useRef<number>(-1);
  const lastTickTimeRef = useRef<number>(performance.now());

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const streamMode = usePlayerStore((s) => s.streamMode);
  const streamUrl = usePlayerStore((s) => s.streamUrl);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const sponsorSegments = usePlayerStore((s) => s.sponsorSegments);

  const setTime = usePlayerStore((s) => s.setTime);
  const setDuration = usePlayerStore((s) => s.setDuration);
  const setPlaying = usePlayerStore((s) => s.setPlaying);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const seekTo = usePlayerStore((s) => s.seekTo);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleRightDrawer = usePlayerStore((s) => s.toggleRightDrawer);
  const setFullscreen = usePlayerStore((s) => s.setFullscreen);

  const setCommandPaletteOpen = useAuthStore((s) => s.setCommandPaletteOpen);

  // Setup Web Audio AnalyserNode for beat-reactive canvas pulse in direct mode
  useEffect(() => {
    registerAudioEnergySampler(() => {
      const analyser = analyserRef.current;
      const arr = dataArrayRef.current;
      if (analyser && arr && usePlayerStore.getState().isPlaying && streamMode === 'direct') {
        analyser.getByteFrequencyData(arr);
        // Average low + mid bins (0..24) for smooth bass energy
        let sum = 0;
        const bins = Math.min(24, arr.length);
        for (let i = 0; i < bins; i += 1) sum += arr[i];
        return sum / (bins * 255);
      }
      if (usePlayerStore.getState().isPlaying) {
        // Organic synthetic pulse fallback when in iframe mode or before AudioContext resumes
        const t = performance.now() * 0.004;
        return 0.22 + 0.14 * Math.sin(t) * Math.sin(t * 1.7);
      }
      return 0;
    });

    return () => registerAudioEnergySampler(null);
  }, [streamMode]);

  // Register imperative seek handler
  useEffect(() => {
    registerSeekHandler((seconds) => {
      if (usePlayerStore.getState().streamMode === 'iframe') {
        ytPlayerRef.current?.seekTo(seconds, true);
      } else if (audioRef.current) {
        audioRef.current.currentTime = seconds;
      }
    });
    return () => registerSeekHandler(null);
  }, []);

  // Load direct audio source when streamUrl changes (prefers IndexedDB offline blob if cached)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || streamMode !== 'direct' || !streamUrl) return;

    let cancelled = false;
    let createdObjectUrl: string | null = streamUrl.startsWith('blob:') ? streamUrl : null;

    const startPlayback = async () => {
      let srcToPlay = streamUrl;
      if (!srcToPlay.startsWith('blob:') && currentTrack?.id) {
        const offline = await getOfflineTrack(currentTrack.id).catch(() => null);
        if (cancelled) return;
        if (offline) {
          createdObjectUrl = URL.createObjectURL(offline.blob);
          srcToPlay = createdObjectUrl;
        }
      }

      audio.src = srcToPlay;
      audio.load();
      lastSponsorSkipRef.current = -1;

      if (usePlayerStore.getState().isPlaying) {
        audio.play().catch(() => {
          setPlaying(false);
        });
      }
    };

    void startPlayback();

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [streamUrl, streamMode, currentTrack?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Connect AudioContext + AnalyserNode lazily on first play gesture
  const ensureAudioAnalyser = () => {
    const audio = audioRef.current;
    if (!audio || audioCtxRef.current || streamMode !== 'direct') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      dataArrayRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      // Ignore if MediaElementSource cannot attach
    }
  };

  // Sync play/pause in direct mode
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || streamMode !== 'direct' || !streamUrl) return;
    if (isPlaying) {
      ensureAudioAnalyser();
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [isPlaying, streamMode, streamUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync volume & mute
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
      audioRef.current.muted = muted;
    }
    if (ytPlayerRef.current) {
      ytPlayerRef.current.setVolume(Math.round(volume * 100));
      if (muted) ytPlayerRef.current.mute();
      else ytPlayerRef.current.unMute();
    }
  }, [volume, muted]);

  // YouTube IFrame Player fallback when streamMode === 'iframe'
  useEffect(() => {
    if (streamMode !== 'iframe' || !currentTrack) return;

    const initOrLoad = () => {
      if (ytPlayerRef.current) {
        ytPlayerRef.current.loadVideoById(currentTrack.id);
        return;
      }
      if (!ytContainerRef.current || !window.YT?.Player) return;
      ytPlayerRef.current = new window.YT.Player(ytContainerRef.current, {
        videoId: currentTrack.id,
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, rel: 0 },
        events: {
          onReady: (e) => {
            e.target.setVolume(Math.round(volume * 100));
            if (isPlaying) e.target.playVideo();
          },
          onStateChange: (e) => {
            if (e.data === 0) {
              void nextTrack({ auto: true });
            } else if (e.data === 1) {
              const d = e.target.getDuration();
              if (d > 0) setDuration(d);
              setPlaying(true);
            } else if (e.data === 2) {
              setPlaying(false);
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      initOrLoad();
    } else {
      const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.body.appendChild(tag);
      }
      window.onYouTubeIframeAPIReady = initOrLoad;
    }
  }, [streamMode, currentTrack?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll YouTube IFrame progress & check SponsorBlock
  useEffect(() => {
    if (streamMode !== 'iframe' || !isPlaying) return;
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p) return;
      const t = p.getCurrentTime();
      if (Number.isFinite(t)) {
        setTime(t, 500);
        checkSponsorSkip(t);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [streamMode, isPlaying, sponsorSegments]); // eslint-disable-line react-hooks/exhaustive-deps

  const checkSponsorSkip = (timeSec: number) => {
    if (!sponsorSegments || sponsorSegments.length === 0) return;
    for (const seg of sponsorSegments) {
      if (
        timeSec >= seg.start &&
        timeSec < seg.end - 0.5 &&
        Math.abs(lastSponsorSkipRef.current - seg.start) > 1
      ) {
        lastSponsorSkipRef.current = seg.start;
        seekTo(seg.end);
        break;
      }
    }
  };

  // Browser Media Session API (hardware media keys + OS lockscreen metadata)
  useEffect(() => {
    if (!currentTrack || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const art = upgradeThumbnail(currentTrack.thumbnail, 512);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: formatArtists(currentTrack.artists),
      album: currentTrack.album?.name ?? 'Echo Music',
      artwork: art ? [{ src: art, sizes: '512x512', type: 'image/jpeg' }] : [],
    });

    navigator.mediaSession.setActionHandler('play', () => setPlaying(true));
    navigator.mediaSession.setActionHandler('pause', () => setPlaying(false));
    navigator.mediaSession.setActionHandler('previoustrack', () => void prevTrack());
    navigator.mediaSession.setActionHandler('nexttrack', () => void nextTrack());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') seekTo(details.seekTime);
    });
  }, [currentTrack, nextTrack, prevTrack, seekTo, setPlaying]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    }
  }, [isPlaying]);

  // Global PC Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!useAuthStore.getState().commandPaletteOpen);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isInput) return;

      const state = usePlayerStore.getState();

      if (e.code === 'Space') {
        if (!state.currentTrack) return;
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        if (!state.currentTrack) return;
        e.preventDefault();
        seekTo(Math.max(0, state.currentTime - 5));
      } else if (e.key === 'ArrowRight') {
        if (!state.currentTrack) return;
        e.preventDefault();
        seekTo(Math.min(state.duration || state.currentTime + 5, state.currentTime + 5));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume(state.volume + 0.08);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(state.volume - 0.08);
      } else if (e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        toggleRightDrawer('lyrics');
      } else if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) {
        if (!state.currentTrack) return;
        e.preventDefault();
        setFullscreen(!state.isFullscreen);
      } else if (e.key === 'Escape' && state.isFullscreen) {
        setFullscreen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandPaletteOpen, setFullscreen, setVolume, seekTo, togglePlay, toggleRightDrawer]);

  return (
    <>
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        preload="auto"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          usePlayerStore.setState({ isLoading: false });
        }}
        onCanPlay={() => {
          usePlayerStore.setState({ isLoading: false });
        }}
        onTimeUpdate={(e) => {
          const now = performance.now();
          const delta = Math.min(1000, now - lastTickTimeRef.current);
          lastTickTimeRef.current = now;
          const t = e.currentTarget.currentTime;
          if (Number.isFinite(t)) {
            setTime(t, isPlaying ? delta : 0);
            checkSponsorSkip(t);
          }
        }}
        onEnded={() => {
          void nextTrack({ auto: true });
        }}
        onError={() => {
          usePlayerStore.setState({ isLoading: false });
        }}
        className="hidden"
      />
      {/* Hidden YouTube IFrame container used only when STREAM_MODE=iframe */}
      <div
        aria-hidden="true"
        className="fixed -left-[9999px] -top-[9999px] h-[200px] w-[200px] opacity-0 pointer-events-none"
      >
        <div ref={ytContainerRef} />
      </div>
    </>
  );
}
