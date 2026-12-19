'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { INTRO_ENABLED_KEY, useDashboardStore } from '@/store/useDashboardStore';

const TOTAL_DURATION_MS = 3050;
const BAR_COUNT = 64;
const PARTICLE_COUNT = 42;

interface AudioDustParticle {
  angle: number;
  speed: number;
  size: number;
  color: string;
  phase: number;
  alpha: number;
}

const PALETTE_HEX = ['#06B6D4', '#7C3AED', '#EC4899', '#38BDF8'];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 4);
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
}

function createParticles(): AudioDustParticle[] {
  const list: AudioDustParticle[] = [];
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + ((i * 7) % 13) * 0.08;
    list.push({
      angle,
      speed: 75 + ((i * 37) % 145),
      size: 1.2 + ((i * 19) % 24) / 10,
      color: PALETTE_HEX[i % PALETTE_HEX.length],
      phase: (i * 1.37) % (Math.PI * 2),
      alpha: 0.4 + ((i * 11) % 60) / 100,
    });
  }
  return list;
}

function spectrumColorForFraction(frac: number): string {
  // Smooth blend across Cyan (#06B6D4) -> Violet (#7C3AED) -> Magenta (#EC4899) -> Cyan
  const phase = (frac % 1 + 1) % 1;
  if (phase < 0.333) {
    const k = phase / 0.333;
    const r = Math.round(6 + (124 - 6) * k);
    const g = Math.round(182 + (58 - 182) * k);
    const b = Math.round(212 + (237 - 212) * k);
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (phase < 0.666) {
    const k = (phase - 0.333) / 0.333;
    const r = Math.round(124 + (236 - 124) * k);
    const g = Math.round(58 + (72 - 58) * k);
    const b = Math.round(237 + (153 - 237) * k);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const k = (phase - 0.666) / 0.334;
  const r = Math.round(236 + (6 - 236) * k);
  const g = Math.round(72 + (182 - 72) * k);
  const b = Math.round(153 + (212 - 153) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

export function AuralisIntroSplash() {
  const introReplayToken = useDashboardStore((s) => s.introReplayToken);
  const [dismissed, setDismissed] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const emblemRef = useRef<HTMLDivElement | null>(null);
  const specRingRef = useRef<HTMLDivElement | null>(null);
  const wordmarkRef = useRef<HTMLDivElement | null>(null);
  const shimmerTextRef = useRef<HTMLSpanElement | null>(null);
  const microRef = useRef<HTMLDivElement | null>(null);
  const eqBarsRef = useRef<HTMLDivElement | null>(null);
  const skipHintRef = useRef<HTMLDivElement | null>(null);

  const skipRequestedAtRef = useRef<number | null>(null);
  const prevReplayTokenRef = useRef<number>(introReplayToken);

  const requestSkip = useCallback(() => {
    if (typeof performance === 'undefined') return;
    if (skipRequestedAtRef.current === null) {
      skipRequestedAtRef.current = performance.now();
    }
  }, []);

  // Re-open splash when user clicks Replay Intro
  useEffect(() => {
    if (introReplayToken !== prevReplayTokenRef.current) {
      prevReplayTokenRef.current = introReplayToken;
      if (introReplayToken > 0) {
        skipRequestedAtRef.current = null;
        setDismissed(false);
      }
    }
  }, [introReplayToken]);

  useEffect(() => {
    if (typeof window === 'undefined' || dismissed) return;

    // Respect persisted preference on fresh open (bypass if explicitly replaying)
    if (introReplayToken === 0) {
      try {
        const storedFlag = window.localStorage.getItem(INTRO_ENABLED_KEY);
        const storeFlag = useDashboardStore.getState().introEnabled;
        if (storedFlag === '0' || !storeFlag) {
          setDismissed(true);
          return;
        }
      } catch {
        // Proceed cleanly
      }
    }

    // Lock body scrolling strictly while intro is active
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const startTime = performance.now();
    let rafId = 0;

    // Keyboard skip shortcut (Escape / Space)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopImmediatePropagation();
        requestSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    if (reducedMotion) {
      // Sleek 700ms reduced-motion emblem + wordmark crossfade
      const tickReduced = (now: number) => {
        const t = now - startTime;
        const skipAt = skipRequestedAtRef.current;

        if (skipAt !== null) {
          const skipP = clamp01((now - skipAt) / 220);
          if (rootRef.current) rootRef.current.style.opacity = String(1 - skipP);
          if (skipP >= 1) {
            setDismissed(true);
            return;
          }
          rafId = window.requestAnimationFrame(tickReduced);
          return;
        }

        const inP = easeOutCubic(clamp01(t / 240));
        const outP = t > 700 ? easeOutQuart(clamp01((t - 700) / 300)) : 0;

        if (emblemRef.current) emblemRef.current.style.opacity = String(inP);
        if (wordmarkRef.current) {
          wordmarkRef.current.style.opacity = String(inP);
          wordmarkRef.current.style.filter = 'blur(0px)';
          wordmarkRef.current.style.letterSpacing = '0.24em';
          wordmarkRef.current.style.transform = 'translate3d(0, 0, 0)';
        }
        if (microRef.current) microRef.current.style.opacity = String(inP);
        if (rootRef.current) rootRef.current.style.opacity = String(1 - outP);

        if (t >= 1020) {
          setDismissed(true);
          return;
        }
        rafId = window.requestAnimationFrame(tickReduced);
      };

      rafId = window.requestAnimationFrame(tickReduced);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKeyDown, true);
        document.body.style.overflow = prevOverflow;
      };
    }

    // Full 3.0s kinetic animation setup
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const particles = createParticles();

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvas = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas && ctx) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const tick = (now: number) => {
      const t = now - startTime;
      const skipAt = skipRequestedAtRef.current;

      // ── Exit Fade (Auto curtain 2350ms–3000ms or Fast 260ms Skip) ─────────
      let curtainProgress = 0;
      if (skipAt !== null) {
        curtainProgress = easeOutQuart(clamp01((now - skipAt) / 260));
        if (now - skipAt >= 265) {
          setDismissed(true);
          return;
        }
      } else if (t >= 2350) {
        curtainProgress = easeOutQuart(clamp01((t - 2350) / 650));
      }

      if (t >= TOTAL_DURATION_MS && skipAt === null) {
        setDismissed(true);
        return;
      }

      if (rootRef.current) {
        rootRef.current.style.opacity = String(Math.max(0, 1 - curtainProgress));
      }
      if (stageRef.current) {
        const scaleVal = 1 + curtainProgress * 0.08;
        stageRef.current.style.transform = `scale3d(${scaleVal}, ${scaleVal}, 1)`;
        stageRef.current.style.filter =
          curtainProgress > 0.01 ? `blur(${(curtainProgress * 7).toFixed(2)}px)` : 'none';
      }

      // ── Bass Impulse Curve (~900ms trigger) ────────────────────────────────
      const bassElapsed = t - 900;
      const bassImpulse =
        bassElapsed >= 0
          ? Math.exp(-(bassElapsed / 1000) * 3.8) * (1 - Math.exp(-bassElapsed / 42))
          : 0;

      // ── 1. Emblem & Rotating Specular Ring (620ms+) ────────────────────────
      const emblemIn = easeOutCubic(clamp01((t - 580) / 340));
      if (emblemRef.current) {
        const pulseScale = 0.88 + emblemIn * 0.12 + bassImpulse * 0.1;
        emblemRef.current.style.opacity = String(emblemIn);
        emblemRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${pulseScale.toFixed(4)})`;
      }
      if (specRingRef.current) {
        specRingRef.current.style.transform = `rotate(${(t * 0.11) % 360}deg)`;
      }

      // ── 2. Kinetic Wordmark & Shimmer (1550ms–2350ms) ──────────────────────
      const wordP = easeOutQuart(clamp01((t - 1550) / 580));
      if (wordmarkRef.current) {
        const tracking = 0.55 - (0.55 - 0.24) * wordP;
        const blurPx = (1 - wordP) * 10;
        const yOffset = (1 - wordP) * 12;
        wordmarkRef.current.style.opacity = String(wordP);
        wordmarkRef.current.style.letterSpacing = `${tracking.toFixed(3)}em`;
        wordmarkRef.current.style.filter = `blur(${blurPx.toFixed(2)}px)`;
        wordmarkRef.current.style.transform = `translate3d(0, ${yOffset.toFixed(2)}px, 0)`;
      }
      if (shimmerTextRef.current) {
        const shimP = clamp01((t - 1750) / 600);
        const bgPos = 120 - shimP * 160;
        shimmerTextRef.current.style.backgroundPosition = `${bgPos.toFixed(1)}% 50%`;
      }

      // Micro label & 5 tiny dancing mini-equalizer bars (1720ms+)
      const microP = easeOutCubic(clamp01((t - 1720) / 380));
      if (microRef.current) {
        microRef.current.style.opacity = String(microP);
        microRef.current.style.transform = `translate3d(0, ${((1 - microP) * 6).toFixed(2)}px, 0)`;
      }
      if (eqBarsRef.current && microP > 0.02) {
        const children = eqBarsRef.current.children;
        for (let i = 0; i < children.length; i += 1) {
          const el = children[i] as HTMLElement;
          const h = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.0085 + i * 1.15));
          el.style.transform = `scaleY(${h.toFixed(3)})`;
        }
      }

      // Whisper-quiet skip hint after 800ms
      if (skipHintRef.current) {
        const hintP = easeOutCubic(clamp01((t - 800) / 350));
        skipHintRef.current.style.opacity = String(hintP * 0.35);
      }

      // ── 3. High-DPI Canvas Scene ───────────────────────────────────────────
      if (ctx) {
        ctx.clearRect(0, 0, width, height);

        const cx = width * 0.5;
        const cy = height * 0.43;
        const baseRadius = Math.max(52, Math.min(104, Math.min(width, height) * 0.145));

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Phase 1 (0ms - 650ms -> 920ms morph): 3 Layered Multi-Harmonic Sine Waves
        const waveFadeIn = easeInOutSine(clamp01(t / 480));
        const waveFadeOut = t > 620 ? 1 - easeInOutSine(clamp01((t - 620) / 320)) : 1;
        const waveMasterAlpha = waveFadeIn * waveFadeOut;

        if (waveMasterAlpha > 0.01) {
          const sweepExtent = easeOutCubic(clamp01(t / 580));
          const halfSpan = (width * 0.52) * sweepExtent;
          const waveSpecs = [
            { color: 'rgba(6, 182, 212, ', amp: 34, freq: 0.014, speed: 0.009, lw: 2.4 },
            { color: 'rgba(124, 58, 237, ', amp: 28, freq: 0.019, speed: -0.007, lw: 2.0 },
            { color: 'rgba(236, 72, 153, ', amp: 20, freq: 0.025, speed: 0.012, lw: 1.5 },
          ];

          for (const w of waveSpecs) {
            ctx.beginPath();
            ctx.strokeStyle = `${w.color}${(waveMasterAlpha * 0.85).toFixed(3)})`;
            ctx.lineWidth = w.lw;
            ctx.shadowColor = `${w.color}0.9)`;
            ctx.shadowBlur = 16;

            const steps = 96;
            for (let i = 0; i <= steps; i += 1) {
              const norm = (i / steps) * 2 - 1; // -1..1
              const x = cx + norm * halfSpan;
              const env = Math.cos(norm * Math.PI * 0.5);
              const harmonic =
                Math.sin(norm * 6.5 + t * w.speed) * 0.65 +
                Math.sin(norm * 13.0 - t * w.speed * 1.4) * 0.35;
              const y = cy + harmonic * w.amp * env * waveFadeIn;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
          ctx.shadowBlur = 0;
        }

        // Phase 1 Concentric Acoustic Shockwave Rings (120ms & 340ms)
        const ignitionRings = [
          { start: 120, dur: 640, maxR: baseRadius * 2.5, color: '6, 182, 212' },
          { start: 340, dur: 680, maxR: baseRadius * 3.0, color: '124, 58, 237' },
        ];
        for (const ring of ignitionRings) {
          if (t >= ring.start && t <= ring.start + ring.dur) {
            const p = easeOutQuart((t - ring.start) / ring.dur);
            const r = 10 + p * ring.maxR;
            const alpha = (1 - p) * 0.55;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${ring.color}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.6 * (1 - p * 0.5);
            ctx.stroke();
          }
        }

        // Phase 2 Bass Drop Shockwave Ring (900ms)
        if (t >= 900 && t <= 1720) {
          const p = easeOutQuart((t - 900) / 820);
          const r = baseRadius * 0.92 + p * baseRadius * 3.4;
          const alpha = (1 - p) * 0.72;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(236, 72, 153, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 2.4 * (1 - p * 0.6);
          ctx.shadowColor = 'rgba(236, 72, 153, 0.75)';
          ctx.shadowBlur = 18;
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Phase 2 (600ms+): Circular 64-Bar Radial Frequency Equaliser
        if (t >= 560) {
          const barIntro = easeOutCubic(clamp01((t - 560) / 340));
          const innerR = baseRadius + 8 + bassImpulse * 6;
          const maxBarLen = Math.min(72, baseRadius * 0.85);
          const rotation = t * 0.00028;

          ctx.lineCap = 'round';
          const barWidth = Math.max(2, Math.min(3.4, (baseRadius * 2 * Math.PI) / (BAR_COUNT * 2.4)));

          for (let i = 0; i < BAR_COUNT; i += 1) {
            const frac = i / BAR_COUNT;
            const theta = frac * Math.PI * 2 - Math.PI / 2 + rotation;

            // Organic symmetric + harmonic FFT curve
            const hWave =
              0.42 * Math.abs(Math.sin(frac * Math.PI * 6 + t * 0.0055)) +
              0.33 * Math.abs(Math.cos(frac * Math.PI * 10 - t * 0.0072)) +
              0.25 * Math.abs(Math.sin(frac * Math.PI * 16 + t * 0.009));

            const energy = 0.16 + hWave * (0.28 + bassImpulse * 1.95);
            const len = Math.max(4, maxBarLen * energy * barIntro);

            const x1 = cx + Math.cos(theta) * innerR;
            const y1 = cy + Math.sin(theta) * innerR;
            const x2 = cx + Math.cos(theta) * (innerR + len);
            const y2 = cy + Math.sin(theta) * (innerR + len);

            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.strokeStyle = spectrumColorForFraction(frac + t * 0.00018);
            ctx.globalAlpha = clamp01(barIntro * (0.65 + bassImpulse * 0.35));
            ctx.lineWidth = barWidth;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        // Phase 2 (~860ms+): Luminous Radial Audio Dust Particles
        if (t >= 860) {
          const pElapsed = (t - 860) / 1000;
          const pFade = clamp01(pElapsed / 0.25) * (1 - clamp01((t - 2300) / 600));
          for (const p of particles) {
            const dist = baseRadius * 0.95 + pElapsed * p.speed * (1 + bassImpulse * 0.55);
            const wobble = Math.sin(pElapsed * 3.5 + p.phase) * 5;
            const px = cx + Math.cos(p.angle) * dist + Math.cos(p.angle + 1.57) * wobble;
            const py = cy + Math.sin(p.angle) * dist + Math.sin(p.angle + 1.57) * wobble;

            ctx.beginPath();
            ctx.arc(px, py, p.size, 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.globalAlpha = clamp01(p.alpha * pFade);
            ctx.shadowColor = p.color;
            ctx.shadowBlur = 10;
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          ctx.shadowBlur = 0;
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [dismissed, introReplayToken, requestSkip]);

  if (dismissed) return null;

  return (
    <div
      ref={rootRef}
      onClick={requestSkip}
      role="presentation"
      aria-label="Auralis splash animation"
      className="fixed inset-0 z-[9999] cursor-pointer overflow-hidden select-none bg-[#04050A]"
    >
      {/* Breathing Cinema Aurora Backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute left-1/2 top-[43%] h-[62vmin] w-[62vmin] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-30 blur-[110px]"
          style={{
            background:
              'radial-gradient(circle, rgba(124,58,237,0.75) 0%, rgba(6,182,212,0.35) 50%, transparent 78%)',
          }}
        />
        <div
          className="absolute left-[38%] top-[36%] h-[42vmin] w-[42vmin] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-22 blur-[95px]"
          style={{ backgroundColor: '#06B6D4' }}
        />
        <div
          className="absolute left-[62%] top-[50%] h-[40vmin] w-[40vmin] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-20 blur-[95px]"
          style={{ backgroundColor: '#EC4899' }}
        />
      </div>

      {/* Ultra-Fine Hardware Film Grain Texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.04] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />

      {/* Scaled Stage (Canvas + Glassmorphic Emblem + Kinetic Wordmark) */}
      <div
        ref={stageRef}
        className="relative h-full w-full will-change-transform"
      >
        <canvas ref={canvasRef} className="pointer-events-none block h-full w-full" />

        {/* Central Glassmorphic Vinyl / Sound-Wave Emblem */}
        <div
          ref={emblemRef}
          style={{
            opacity: 0,
            left: '50%',
            top: '43%',
            transform: 'translate3d(-50%, -50%, 0)',
          }}
          className="pointer-events-none absolute flex items-center justify-center rounded-full border border-white/15 bg-white/[0.04] shadow-[0_0_55px_rgba(124,58,237,0.35)] backdrop-blur-md"
        >
          <div className="relative flex h-[clamp(86px,22vmin,148px)] w-[clamp(86px,22vmin,148px)] items-center justify-center rounded-full">
            {/* Rotating Specular Vinyl Highlight */}
            <div
              ref={specRingRef}
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  'conic-gradient(from 0deg, transparent 0deg, rgba(255,255,255,0.28) 38deg, transparent 84deg, rgba(6,182,212,0.26) 190deg, transparent 250deg)',
                WebkitMask:
                  'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px))',
                mask: 'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px))',
              }}
            />

            {/* Subtle Vinyl Disc Micro-Grooves */}
            <div
              className="absolute inset-[10%] rounded-full border border-white/[0.07]"
              aria-hidden="true"
            />
            <div
              className="absolute inset-[22%] rounded-full border border-white/[0.06]"
              aria-hidden="true"
            />

            {/* Crisp Central Auralis Soundwave Emblem */}
            <svg
              viewBox="0 0 64 64"
              className="relative z-10 h-[52%] w-[52%] drop-shadow-[0_0_16px_rgba(6,182,212,0.55)]"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="auralisIntroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#06B6D4" />
                  <stop offset="52%" stopColor="#7C3AED" />
                  <stop offset="100%" stopColor="#EC4899" />
                </linearGradient>
              </defs>
              <rect x="8" y="25" width="5.5" height="14" rx="2.75" fill="url(#auralisIntroGrad)" />
              <rect x="18" y="16" width="5.5" height="32" rx="2.75" fill="url(#auralisIntroGrad)" />
              <rect x="29" y="10" width="6" height="44" rx="3" fill="url(#auralisIntroGrad)" />
              <rect x="40" y="18" width="5.5" height="28" rx="2.75" fill="url(#auralisIntroGrad)" />
              <rect x="50" y="25" width="5.5" height="14" rx="2.75" fill="url(#auralisIntroGrad)" />
            </svg>
          </div>
        </div>

        {/* Kinetic Wordmark & Live Frequency Micro-Label */}
        <div
          className="pointer-events-none absolute inset-x-0 flex flex-col items-center px-4 text-center"
          style={{ top: 'calc(43% + clamp(72px, 16vmin, 128px))' }}
        >
          <div
            ref={wordmarkRef}
            style={{ opacity: 0, letterSpacing: '0.55em', filter: 'blur(10px)' }}
            className="text-[clamp(1.65rem,4.8vw,2.85rem)] font-black uppercase leading-none text-white"
          >
            <span
              ref={shimmerTextRef}
              className="inline-block bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  'linear-gradient(110deg, #E2E8F0 15%, #FFFFFF 38%, #67E8F9 48%, #FFFFFF 58%, #CBD5E1 85%)',
                backgroundSize: '240% 100%',
                backgroundPosition: '120% 50%',
              }}
            >
              AURALIS
            </span>
          </div>

          <div
            ref={microRef}
            style={{ opacity: 0 }}
            className="mt-3.5 inline-flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.28em] text-white/65 sm:text-[11px]"
          >
            <div ref={eqBarsRef} className="inline-flex h-3 items-end gap-[2.5px]" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((idx) => (
                <span
                  key={idx}
                  className="block h-full w-[2.5px] origin-bottom rounded-full"
                  style={{
                    background:
                      idx % 2 === 0
                        ? 'linear-gradient(to top, #06B6D4, #7C3AED)'
                        : 'linear-gradient(to top, #7C3AED, #EC4899)',
                  }}
                />
              ))}
            </div>
            <span>PURE SOUND • LIVE FREQUENCY</span>
          </div>
        </div>
      </div>

      {/* Whisper-Quiet Skip Hint */}
      <div
        ref={skipHintRef}
        style={{ opacity: 0 }}
        className="pointer-events-none fixed inset-x-0 bottom-6 text-center text-[11px] font-medium tracking-wide text-white sm:inset-x-auto sm:right-7 sm:text-right"
      >
        Tap anywhere to skip
      </div>
    </div>
  );
}
