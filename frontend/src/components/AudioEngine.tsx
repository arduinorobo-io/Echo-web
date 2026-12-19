'use client';

import { useEffect, useRef } from 'react';
import { getOfflineTrack } from '@/lib/offlineStorage';
import { formatArtists, upgradeThumbnail } from '@/lib/types';
import { useAuthStore } from '@/store/useAuthStore';
import {
  registerAudioEnergySampler,
  registerIframeLoadHandler,
  registerPlaybackHandler,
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
            onError?: () => void;
          };
        },
      ) => YtPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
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

const BUFFERING_SAFETY_TIMEOUT_MS = 2500;

export function AudioEngine() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YtPlayerInstance | null>(null);
  const ytPlayerReadyRef = useRef(false);
  const pendingVideoIdRef = useRef<string | null>(null);
  const lastLoadedVideoIdRef = useRef<string | null>(null);
  const isInitialTrackLoadRef = useRef(false);
  const loadingSafetyTimerRef = useRef<number | null>(null);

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

    // Pause HTML5 <audio> if switching from an offline direct track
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
      ytPlayerRef.current.setVolume(Math.round(usePlayerStore.getState().volume * 100));
    } else {
      pendingVideoIdRef.current = videoId;
    }
  };

  // Preload YouTube IFrame API & create hidden reusable YT.Player immediately on app mount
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

  // Register imperative seek, iframe load, and play/pause handlers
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

  // Load direct audio source when streamUrl changes (IndexedDB offline blobs or non-YT streams)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || streamMode !== 'direct' || !streamUrl) return;

    // Pause reusable YouTube IFrame when playing local direct audio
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
    if (ytPlayerRef.current && ytPlayerReadyRef.current) {
      ytPlayerRef.current.setVolume(Math.round(volume * 100));
      if (muted) ytPlayerRef.current.mute();
      else ytPlayerRef.current.unMute();
    }
  }, [volume, muted]);

  // Poll YouTube IFrame progress every 500ms while playing & check SponsorBlock
  useEffect(() => {
    if (streamMode !== 'iframe' || !isPlaying) return;
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || !ytPlayerReadyRef.current) return;
      const t = p.getCurrentTime();
      if (Number.isFinite(t)) {
        setTime(t, 500);
        checkSponsorSkip(t);
      }
      const d = p.getDuration();
      if (Number.isFinite(d) && d > 0 && usePlayerStore.getState().duration <= 0) {
        setDuration(d);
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
      album: currentTrack.album?.name ?? 'Auralis',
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
      {/* Pre-mounted hidden reusable YouTube IFrame container */}
      <div
        aria-hidden="true"
        className="fixed -left-[9999px] -top-[9999px] h-[200px] w-[200px] opacity-0 pointer-events-none"
      >
        <div ref={ytContainerRef} />
      </div>
    </>
  );
}
