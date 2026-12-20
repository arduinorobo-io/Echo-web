'use client';

import { useEffect, useRef, useState } from 'react';
import { upsertRemotePlaybackSession } from '@/lib/deviceSession';
import { getOfflineTrack } from '@/lib/offlineStorage';
import { formatArtists, upgradeThumbnail } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import {
  registerAudioEnergySampler,
  registerIframeLoadHandler,
  registerPlaybackHandler,
  registerPlaybackRateHandler,
  registerSeekHandler,
  usePlayerStore,
} from '@/store/usePlayerStore';
import { usePomodoroStore } from '@/store/usePomodoroStore';
import { useUiStore } from '@/store/useUiStore';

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
            onError?: () => void;
          };
        },
      ) => YtPlayerInstance;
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
  setPlaybackRate?: (suggestedRate: number) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

const BUFFERING_SAFETY_TIMEOUT_MS = 2500;

export function AudioEngine() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YtPlayerInstance | null>(null);
  const ytPlayerReadyRef = useRef(false);
  const pendingVideoIdRef = useRef<string | null>(null);
  const lastLoadedVideoIdRef = useRef<string | null>(null);
  const isInitialTrackLoadRef = useRef(false);
  const loadingSafetyTimerRef = useRef<number | null>(null);

  const ytShellRef = useRef<HTMLDivElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const lastSponsorSkipRef = useRef<number>(-1);
  const lastTickTimeRef = useRef<number>(performance.now());
  const rampRafRef = useRef<number | null>(null);
  const rampActiveRef = useRef(false);
  const lastRampedTrackIdRef = useRef<string | null>(null);

  const [videoStageRect, setVideoStageRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const streamMode = usePlayerStore((s) => s.streamMode);
  const streamUrl = usePlayerStore((s) => s.streamUrl);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const playbackRate = usePlayerStore((s) => s.playbackRate);
  const sponsorSegments = usePlayerStore((s) => s.sponsorSegments);
  const sponsorBlockEnabled = usePlayerStore((s) => s.sponsorBlockEnabled);
  const isFullscreen = usePlayerStore((s) => s.isFullscreen);
  const cinemaViewMode = usePlayerStore((s) => s.cinemaViewMode);
  const sleepTimerPreset = usePlayerStore((s) => s.sleepTimerPreset);
  const softVolumeRamp = usePlayerStore((s) => s.softVolumeRamp);
  const pomodoroRunning = usePomodoroStore((s) => s.running);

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
  const setShortcutsModalOpen = useAuthStore((s) => s.setShortcutsModalOpen);
  const user = useAuthStore((s) => s.user);

  const clearLoadingSafetyTimer = () => {
    if (loadingSafetyTimerRef.current !== null) {
      window.clearTimeout(loadingSafetyTimerRef.current);
      loadingSafetyTimerRef.current = null;
    }
  };

  const armLoadingSafetyTimer = () => {
    clearLoadingSafetyTimer();
    loadingSafetyTimerRef.current = window.setTimeout(() => {
      loadingSafetyTimerRef.current = null;
      isInitialTrackLoadRef.current = false;
      usePlayerStore.setState({ isLoading: false });
    }, BUFFERING_SAFETY_TIMEOUT_MS);
  };

  const loadIntoYtPlayer = (videoId: string) => {
    if (!videoId) return;
    isInitialTrackLoadRef.current = true;
    lastSponsorSkipRef.current = -1;
    armLoadingSafetyTimer();

    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }

    if (ytPlayerRef.current && ytPlayerReadyRef.current) {
      if (lastLoadedVideoIdRef.current !== videoId) {
        lastLoadedVideoIdRef.current = videoId;
        ytPlayerRef.current.loadVideoById(videoId);
      } else {
        ytPlayerRef.current.seekTo(0, true);
        ytPlayerRef.current.playVideo();
      }
      const st = usePlayerStore.getState();
      ytPlayerRef.current.setVolume(Math.round(st.volume * 100));
      try {
        ytPlayerRef.current.setPlaybackRate?.(st.playbackRate);
      } catch {
        // Ignore rate adjustment timing errors
      }
    } else {
      pendingVideoIdRef.current = videoId;
    }
  };

  // Preload YouTube IFrame API & initialize hidden reusable YT.Player immediately on app mount
  useEffect(() => {
    const createReusablePlayer = () => {
      if (ytPlayerRef.current || !ytContainerRef.current || !window.YT?.Player) return;

      ytPlayerRef.current = new window.YT.Player(ytContainerRef.current, {
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          rel: 0,
          playsinline: 1,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
        events: {
          onReady: (e) => {
            ytPlayerReadyRef.current = true;
            const st = usePlayerStore.getState();
            e.target.setVolume(Math.round(st.volume * 100));
            if (st.muted) e.target.mute();
            else e.target.unMute();
            try {
              e.target.setPlaybackRate?.(st.playbackRate);
            } catch {
              // Ignore
            }

            const queuedId =
              pendingVideoIdRef.current ??
              (st.streamMode === 'iframe' && st.currentTrack ? st.currentTrack.id : null);
            if (queuedId) {
              pendingVideoIdRef.current = null;
              lastLoadedVideoIdRef.current = queuedId;
              isInitialTrackLoadRef.current = true;
              armLoadingSafetyTimer();
              e.target.loadVideoById(queuedId);
            }
          },
          onStateChange: (e) => {
            if (e.data === 0) {
              clearLoadingSafetyTimer();
              isInitialTrackLoadRef.current = false;
              usePlayerStore.setState({ isLoading: false });
              void usePlayerStore.getState().nextTrack({ auto: true });
            } else if (e.data === 1) {
              clearLoadingSafetyTimer();
              isInitialTrackLoadRef.current = false;
              const d = e.target.getDuration();
              if (d > 0) setDuration(d);
              try {
                e.target.setPlaybackRate?.(usePlayerStore.getState().playbackRate);
              } catch {
                // Ignore
              }
              usePlayerStore.setState({ isLoading: false, isPlaying: true });
            } else if (e.data === 2) {
              clearLoadingSafetyTimer();
              isInitialTrackLoadRef.current = false;
              usePlayerStore.setState({ isLoading: false, isPlaying: false });
            } else if (e.data === 3) {
              if (isInitialTrackLoadRef.current) {
                usePlayerStore.setState({ isLoading: true });
                armLoadingSafetyTimer();
              }
            }
          },
          onError: () => {
            clearLoadingSafetyTimer();
            isInitialTrackLoadRef.current = false;
            usePlayerStore.setState({ isLoading: false, isPlaying: false });
          },
        },
      });
    };

    if (window.YT?.Player) {
      createReusablePlayer();
    } else {
      const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        document.body.appendChild(tag);
      }
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevReady?.();
        createReusablePlayer();
      };
    }

    return () => {
      clearLoadingSafetyTimer();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Track #cinema-video-stage bounding rect so Song/Video toggle reveals the iframe with ZERO reload
  useEffect(() => {
    if (!isFullscreen || cinemaViewMode !== 'video' || streamMode !== 'iframe') {
      setVideoStageRect(null);
      return;
    }

    let ro: ResizeObserver | null = null;
    let rafId = 0;

    const updateRect = () => {
      const stage = document.getElementById('cinema-video-stage');
      if (!stage) {
        setVideoStageRect(null);
        return;
      }
      const r = stage.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) {
        setVideoStageRect({
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        });
      }
    };

    const attach = () => {
      const stage = document.getElementById('cinema-video-stage');
      if (stage) {
        updateRect();
        ro = new ResizeObserver(updateRect);
        ro.observe(stage);
      } else {
        rafId = window.requestAnimationFrame(attach);
      }
    };

    attach();
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [isFullscreen, cinemaViewMode, streamMode]);

  // Setup Web Audio AnalyserNode for beat-reactive canvas pulse
  useEffect(() => {
    registerAudioEnergySampler(() => {
      const analyser = analyserRef.current;
      const arr = dataArrayRef.current;
      if (analyser && arr && usePlayerStore.getState().isPlaying && streamMode === 'direct') {
        analyser.getByteFrequencyData(arr);
        let sum = 0;
        const bins = Math.min(24, arr.length);
        for (let i = 0; i < bins; i += 1) sum += arr[i];
        return sum / (bins * 255);
      }
      if (usePlayerStore.getState().isPlaying) {
        const t = performance.now() * 0.004;
        return 0.22 + 0.14 * Math.sin(t) * Math.sin(t * 1.7);
      }
      return 0;
    });

    return () => registerAudioEnergySampler(null);
  }, [streamMode]);

  // Register imperative seek, iframe load, rate, and play/pause handlers
  useEffect(() => {
    registerSeekHandler((seconds) => {
      if (usePlayerStore.getState().streamMode === 'iframe') {
        ytPlayerRef.current?.seekTo(seconds, true);
      } else if (audioRef.current) {
        audioRef.current.currentTime = seconds;
      }
    });

    registerIframeLoadHandler((videoId) => {
      loadIntoYtPlayer(videoId);
    });

    registerPlaybackRateHandler((rate) => {
      if (audioRef.current) {
        audioRef.current.playbackRate = rate;
      }
      if (ytPlayerRef.current && ytPlayerReadyRef.current) {
        try {
          ytPlayerRef.current.setPlaybackRate?.(rate);
        } catch {
          // Ignore
        }
      }
    });

    registerPlaybackHandler({
      play: () => {
        if (usePlayerStore.getState().streamMode === 'iframe') {
          if (ytPlayerRef.current && ytPlayerReadyRef.current) {
            ytPlayerRef.current.playVideo();
          }
        } else if (audioRef.current) {
          audioRef.current.play().catch(() => {});
        }
      },
      pause: () => {
        if (usePlayerStore.getState().streamMode === 'iframe') {
          ytPlayerRef.current?.pauseVideo();
        } else if (audioRef.current) {
          audioRef.current.pause();
        }
      },
    });

    return () => {
      registerSeekHandler(null);
      registerIframeLoadHandler(null);
      registerPlaybackHandler(null);
      registerPlaybackRateHandler(null);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep YouTube IFrame synced whenever currentTrack changes in iframe mode
  useEffect(() => {
    if (streamMode !== 'iframe' || !currentTrack) return;
    if (
      lastLoadedVideoIdRef.current !== currentTrack.id &&
      pendingVideoIdRef.current !== currentTrack.id
    ) {
      loadIntoYtPlayer(currentTrack.id);
    }
  }, [streamMode, currentTrack?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Flush listening stats reliably on tab hide / unload
  useEffect(() => {
    const flushNow = () => {
      void usePlayerStore.getState().flushCurrentStatsSnapshot({ skipped: false });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushNow);
    };
  }, []);

  // Sleep timer ticker (1s)
  useEffect(() => {
    if (sleepTimerPreset === 'off') return;
    const id = window.setInterval(() => {
      usePlayerStore.getState().tickSleepTimer();
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerPreset]);

  // Pomodoro Radio ticker (1s)
  useEffect(() => {
    if (!pomodoroRunning) return;
    const id = window.setInterval(() => {
      usePomodoroStore.getState().tick();
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomodoroRunning]);

  // Soft Volume Ramp (1200ms fade-in from 15% to target volume on new track start)
  const cancelVolumeRamp = () => {
    rampActiveRef.current = false;
    if (rampRafRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rampRafRef.current);
      rampRafRef.current = null;
    }
  };

  useEffect(() => {
    if (!currentTrack?.id || !isPlaying) return;
    if (lastRampedTrackIdRef.current === currentTrack.id) return;
    lastRampedTrackIdRef.current = currentTrack.id;

    const st = usePlayerStore.getState();
    if (!softVolumeRamp || st.muted || st.volume <= 0.16) return;

    cancelVolumeRamp();
    rampActiveRef.current = true;
    const startVol = st.volume * 0.15;
    const endVol = st.volume;
    const startAt = performance.now();
    const durationMs = 1200;

    const applyVol = (v: number) => {
      if (audioRef.current) {
        audioRef.current.volume = v;
      }
      if (ytPlayerRef.current && ytPlayerReadyRef.current) {
        ytPlayerRef.current.setVolume(Math.round(v * 100));
      }
    };

    applyVol(startVol);

    const step = (now: number) => {
      if (!rampActiveRef.current) return;
      const p = Math.min(1, Math.max(0, (now - startAt) / durationMs));
      const eased = 1 - Math.pow(1 - p, 2);
      const v = startVol + (endVol - startVol) * eased;
      applyVol(v);
      if (p < 1) {
        rampRafRef.current = window.requestAnimationFrame(step);
      } else {
        rampActiveRef.current = false;
        rampRafRef.current = null;
      }
    };

    rampRafRef.current = window.requestAnimationFrame(step);
    return () => cancelVolumeRamp();
  }, [currentTrack?.id, isPlaying, softVolumeRamp]);

  // Cross-device playback handoff session sync (every 15s while playing + on pause)
  useEffect(() => {
    if (!user || !currentTrack) return;

    const pushSession = () => {
      const st = usePlayerStore.getState();
      if (!st.currentTrack) return;
      void upsertRemotePlaybackSession({
        userId: user.id,
        currentTrack: st.currentTrack,
        currentTime: st.currentTime,
        queue: st.queue,
      });
    };

    if (!isPlaying) {
      pushSession();
      return;
    }

    pushSession();
    const id = window.setInterval(pushSession, 15_000);
    return () => window.clearInterval(id);
  }, [user?.id, currentTrack?.id, isPlaying]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load direct audio source when streamUrl changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || streamMode !== 'direct' || !streamUrl) return;

    ytPlayerRef.current?.pauseVideo();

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
      audio.playbackRate = usePlayerStore.getState().playbackRate;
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

  const ensureAudioAnalyser = () => {
    const audio = audioRef.current;
    if (!audio || audioCtxRef.current || streamMode !== 'direct') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

  useEffect(() => {
    // Cancel any active 1.2s fade-in ramp immediately if the user adjusts volume or mutes
    cancelVolumeRamp();
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
      audioRef.current.muted = muted;
      audioRef.current.playbackRate = playbackRate;
    }
    if (ytPlayerRef.current && ytPlayerReadyRef.current) {
      ytPlayerRef.current.setVolume(Math.round(volume * 100));
      if (muted) ytPlayerRef.current.mute();
      else ytPlayerRef.current.unMute();
      try {
        ytPlayerRef.current.setPlaybackRate?.(playbackRate);
      } catch {
        // Ignore
      }
    }
  }, [volume, muted, playbackRate]);

  const checkSponsorAndAbLoop = (timeSec: number) => {
    const st = usePlayerStore.getState();

    // A–B Loop enforcement
    if (st.abLoopA !== null && st.abLoopB !== null && timeSec >= st.abLoopB) {
      seekTo(st.abLoopA);
      return;
    }

    // SponsorBlock non-music intro/outro auto-skip
    if (!st.sponsorBlockEnabled || !st.sponsorSegments || st.sponsorSegments.length === 0) return;
    for (const seg of st.sponsorSegments) {
      if (
        timeSec >= seg.start &&
        timeSec < seg.end - 0.5 &&
        Math.abs(lastSponsorSkipRef.current - seg.start) > 1
      ) {
        lastSponsorSkipRef.current = seg.start;
        seekTo(seg.end);
        useUiStore.getState().showToast('Skipped non-music intro');
        break;
      }
    }
  };

  const syncMediaSessionPosition = (positionSec: number, durationSec: number) => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    if (!Number.isFinite(durationSec) || durationSec <= 0) return;
    const clampedPos = Math.max(0, Math.min(positionSec, durationSec));
    try {
      navigator.mediaSession.setPositionState({
        duration: durationSec,
        playbackRate: usePlayerStore.getState().playbackRate,
        position: clampedPos,
      });
    } catch {
      // Safely ignore unsupported position states
    }
  };

  // Poll YouTube IFrame progress every 500ms while playing
  useEffect(() => {
    if (streamMode !== 'iframe' || !isPlaying) return;
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || !ytPlayerReadyRef.current) return;
      const t = p.getCurrentTime();
      const d = p.getDuration();
      const storeDur = usePlayerStore.getState().duration;
      const effectiveDur = Number.isFinite(d) && d > 0 ? d : storeDur;
      if (Number.isFinite(d) && d > 0 && storeDur <= 0) {
        setDuration(d);
      }
      if (Number.isFinite(t)) {
        setTime(t, 500);
        checkSponsorAndAbLoop(t);
        syncMediaSessionPosition(t, effectiveDur);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [streamMode, isPlaying, sponsorSegments, sponsorBlockEnabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // Complete Browser Media Session API (lock screen, notifications, Bluetooth)
  useEffect(() => {
    if (!currentTrack || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const art = upgradeThumbnail(currentTrack.thumbnail, 512);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: formatArtists(currentTrack.artists),
        album: currentTrack.album?.name ?? 'Auralis',
        artwork: art
          ? [
              { src: upgradeThumbnail(currentTrack.thumbnail, 192), sizes: '192x192', type: 'image/jpeg' },
              { src: art, sizes: '512x512', type: 'image/jpeg' },
            ]
          : [],
      });
    } catch {
      // Ignore metadata error
    }

    const safeBind = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Browser doesn't support this media action
      }
    };

    safeBind('play', () => setPlaying(true));
    safeBind('pause', () => setPlaying(false));
    safeBind('previoustrack', () => void prevTrack());
    safeBind('nexttrack', () => void nextTrack());
    safeBind('seekto', (details) => {
      if (typeof details.seekTime === 'number') seekTo(details.seekTime);
    });
    safeBind('seekbackward', (details) => {
      const st = usePlayerStore.getState();
      seekTo(Math.max(0, st.currentTime - (details.seekOffset ?? 10)));
    });
    safeBind('seekforward', (details) => {
      const st = usePlayerStore.getState();
      seekTo(Math.min(st.duration || st.currentTime + 10, st.currentTime + (details.seekOffset ?? 10)));
    });
  }, [currentTrack, nextTrack, prevTrack, seekTo, setPlaying]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      } catch {
        // Ignore
      }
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
      const lowerKey = e.key.toLowerCase();

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsModalOpen(!useAuthStore.getState().shortcutsModalOpen);
        return;
      }

      if (e.code === 'Space') {
        if (!state.currentTrack) return;
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft' || (lowerKey === 'j' && !e.ctrlKey && !e.metaKey)) {
        if (!state.currentTrack) return;
        e.preventDefault();
        seekTo(Math.max(0, state.currentTime - 10));
      } else if (e.key === 'ArrowRight' || (lowerKey === 'l' && !e.ctrlKey && !e.metaKey && !e.shiftKey)) {
        if (!state.currentTrack) return;
        e.preventDefault();
        seekTo(Math.min(state.duration || state.currentTime + 10, state.currentTime + 10));
      } else if (e.shiftKey && lowerKey === 'n') {
        if (!state.currentTrack) return;
        e.preventDefault();
        void nextTrack();
      } else if (e.shiftKey && lowerKey === 'p') {
        if (!state.currentTrack) return;
        e.preventDefault();
        void prevTrack();
      } else if (lowerKey === 'm' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.toggleMute();
      } else if (lowerKey === 's' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.toggleShuffle();
      } else if (lowerKey === 'r' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.cycleRepeatMode();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume(state.volume + 0.08);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(state.volume - 0.08);
      } else if (e.shiftKey && lowerKey === 'l') {
        e.preventDefault();
        toggleRightDrawer('lyrics');
      } else if (lowerKey === 'f' && !e.ctrlKey && !e.metaKey) {
        if (!state.currentTrack) return;
        e.preventDefault();
        setFullscreen(!state.isFullscreen);
      } else if (e.key === 'Escape') {
        if (useAuthStore.getState().shortcutsModalOpen) {
          setShortcutsModalOpen(false);
        } else if (state.isFullscreen) {
          setFullscreen(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    nextTrack,
    prevTrack,
    seekTo,
    setCommandPaletteOpen,
    setFullscreen,
    setShortcutsModalOpen,
    setVolume,
    togglePlay,
    toggleRightDrawer,
  ]);

  const showCinemaVideo = Boolean(
    isFullscreen &&
      cinemaViewMode === 'video' &&
      streamMode === 'iframe' &&
      videoStageRect,
  );

  return (
    <>
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        preload="auto"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          e.currentTarget.playbackRate = usePlayerStore.getState().playbackRate;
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
          const d = e.currentTarget.duration;
          if (Number.isFinite(t)) {
            setTime(t, isPlaying ? delta : 0);
            checkSponsorAndAbLoop(t);
            syncMediaSessionPosition(t, Number.isFinite(d) && d > 0 ? d : usePlayerStore.getState().duration);
          }
        }}
        onEnded={(e) => {
          if (usePlayerStore.getState().repeatMode === 'one') {
            e.currentTarget.currentTime = 0;
            e.currentTarget.play().catch(() => {});
          }
          void nextTrack({ auto: true });
        }}
        onError={() => {
          usePlayerStore.setState({ isLoading: false });
        }}
        className="hidden"
      />
      {/* Permanent YouTube IFrame host: stays offscreen for audio, smoothly overlays cinema stage for video with zero reload */}
      <div
        ref={ytShellRef}
        aria-hidden={!showCinemaVideo}
        style={
          showCinemaVideo && videoStageRect
            ? {
                position: 'fixed',
                top: videoStageRect.top,
                left: videoStageRect.left,
                width: videoStageRect.width,
                height: videoStageRect.height,
                zIndex: 45,
                opacity: 1,
                pointerEvents: 'auto',
              }
            : undefined
        }
        className={
          showCinemaVideo
            ? 'overflow-hidden rounded-3xl shadow-2xl [&>iframe]:h-full [&>iframe]:w-full'
            : 'fixed -left-[9999px] -top-[9999px] h-[200px] w-[200px] opacity-0 pointer-events-none [&>iframe]:h-full [&>iframe]:w-full'
        }
      >
        <div ref={ytContainerRef} className="h-full w-full" />
      </div>
    </>
  );
}
