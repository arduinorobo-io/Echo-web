'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { INTRO_ENABLED_KEY, useDashboardStore } from '@/store/useDashboardStore';

const TOTAL_DURATION_MS = 3200;
const SKIP_LOCKOUT_MS = 600;
const SKIP_FADE_MS = 300;
const BAR_COUNT = 64;
const SPARK_COUNT = 50;

interface RadialSpark {
  angle: number;
  speed: number;
  size: number;
  color: string;
  driftPhase: number;
  startAtMs: number;
  alpha: number;
}

const SPARK_COLORS = ['#22D3EE', '#8B5CF6', '#F43F5E', '#67E8F9', '#C084FC'];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function cubicBezierExit(t: number): number {
  // Approximates cubic-bezier(0.22, 1, 0.36, 1) cleanly on [0, 1]
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3.35);
}

function bassHitCurve(elapsedMs: number, triggerMs: number): number {
  const dt = elapsedMs - triggerMs;
  if (dt < 0) return 0;
  return Math.exp(-(dt / 1000) * 4.8) * (1 - Math.exp(-dt / 32));
}

function barSpectrumColor(fraction: number): string {
  const p = ((fraction % 1) + 1) % 1;
  // Blend Cyan (#22D3EE) -> Violet (#8B5CF6) -> Neon Rose (#F43F5E) -> Cyan
  if (p < 0.333) {
    const k = p / 0.333;
    const r = Math.round(34 + (139 - 34) * k);
    const g = Math.round(211 + (92 - 211) * k);
    const b = Math.round(238 + (246 - 238) * k);
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (p < 0.666) {
    const k = (p - 0.333) / 0.333;
    const r = Math.round(139 + (244 - 139) * k);
    const g = Math.round(92 + (63 - 92) * k);
    const b = Math.round(246 + (94 - 246) * k);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const k = (p - 0.666) / 0.334;
  const r = Math.round(244 + (34 - 244) * k);
  const g = Math.round(63 + (211 - 63) * k);
  const b = Math.round(94 + (238 - 94) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

function createSparks(): RadialSpark[] {
  const sparks: RadialSpark[] = [];
  for (let i = 0; i < SPARK_COUNT; i += 1) {
    const angle = (i / SPARK_COUNT) * Math.PI * 2 + ((i * 5) % 11) * 0.09;
    sparks.push({
      angle,
      speed: 95 + ((i * 41) % 165),
      size: 1.3 + ((i * 17) % 18) / 10,
      color: SPARK_COLORS[i % SPARK_COLORS.length],
      driftPhase: (i * 1.13) % (Math.PI * 2),
      startAtMs: i % 2 === 0 ? 930 : 1320,
      alpha: 0.55 + ((i * 13) % 45) / 100,
    });
  }
  return sparks;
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
  const shimmerSpanRef = useRef<HTMLSpanElement | null>(null);
  const subRowRef = useRef<HTMLDivElement | null>(null);
  const eqBarsRef = useRef<HTMLDivElement | null>(null);
  const skipHintRef = useRef<HTMLDivElement | null>(null);

  const elapsedRef = useRef<number>(0);
  const skipActiveRef = useRef<boolean>(false);
  const prevReplayTokenRef = useRef<number>(introReplayToken);

  const handleUserSkip = useCallback(() => {
    if (elapsedRef.current < SKIP_LOCKOUT_MS) return;
    skipActiveRef.current = true;
  }, []);

  useEffect(() => {
    if (introReplayToken !== prevReplayTokenRef.current) {
      prevReplayTokenRef.current = introReplayToken;
      if (introReplayToken > 0) {
        elapsedRef.current = 0;
        skipActiveRef.current = false;
        setDismissed(false);
      }
    }
  }, [introReplayToken]);

  useEffect(() => {
    if (typeof window === 'undefined' || dismissed) return;

    if (introReplayToken === 0) {
      try {
        const flag = window.localStorage.getItem(INTRO_ENABLED_KEY);
        const storeEnabled = useDashboardStore.getState().introEnabled;
        if (flag === '0' || !storeEnabled) {
          setDismissed(true);
          return;
        }
      } catch {
        // Proceed cleanly
      }
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const sparks = createSparks();

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvas = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (elapsedRef.current < SKIP_LOCKOUT_MS) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        skipActiveRef.current = true;
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    let rafId = 0;
    let warmupTicks = 0;
    let lastTime = 0;
    let elapsedMs = 0;
    let skipFadeElapsed = 0;
    elapsedRef.current = 0;
    skipActiveRef.current = false;

    const tick = (now: number) => {
      // Guard canvas dimensions if zero on early layout tick
      if (canvas && (canvas.width === 0 || canvas.height === 0 || width === 0 || height === 0)) {
        resizeCanvas();
      }

      // Wait 2 consecutive rAF ticks after mount so pitch-black overlay is painted cleanly first
      if (warmupTicks < 2) {
        warmupTicks += 1;
        lastTime = now;
        if (ctx) {
          ctx.clearRect(0, 0, width, height);
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const rawDelta = Math.max(0, now - lastTime);
      lastTime = now;
      const dt = Math.min(rawDelta, 33.3);

      elapsedMs += dt;
      elapsedRef.current = elapsedMs;

      // Handle fast 300ms user skip fade-out vs Stage 4 (2650ms - 3200ms) curtain fade
      let exitProgress = 0;
      if (skipActiveRef.current) {
        skipFadeElapsed += dt;
        exitProgress = cubicBezierExit(skipFadeElapsed / SKIP_FADE_MS);
        if (skipFadeElapsed >= SKIP_FADE_MS) {
          setDismissed(true);
          return;
        }
      } else if (elapsedMs >= 2650) {
        exitProgress = cubicBezierExit((elapsedMs - 2650) / 550);
      }

      if (elapsedMs >= TOTAL_DURATION_MS && !skipActiveRef.current) {
        setDismissed(true);
        return;
      }

      // Root & Stage opacity + scale (NO blur filters)
      if (rootRef.current) {
        rootRef.current.style.opacity = String(Math.max(0, 1 - exitProgress));
      }
      if (stageRef.current) {
        const s = 1 + exitProgress * 0.06;
        stageRef.current.style.transform = `scale3d(${s.toFixed(4)}, ${s.toFixed(4)}, 1)`;
      }

      // Bass impulses (~950ms and ~1350ms)
      const hit1 = bassHitCurve(elapsedMs, 950);
      const hit2 = bassHitCurve(elapsedMs, 1350);
      const combinedBass = Math.min(1.25, hit1 * 1.05 + hit2 * 1.12);

      // Stage 3 disc upward glide (1750ms - 2350ms)
      const glideProgress =
        elapsedMs >= 1750 ? easeInOutCubic((elapsedMs - 1750) / 600) : 0;
      const maxGlideUp = Math.min(68, Math.max(40, height * 0.08));
      const currentGlideY = -glideProgress * maxGlideUp;

      // ── DOM Synchronized Layers ───────────────────────────────────────────
      // Disc Emblem (fades in smoothly during 680ms - 920ms morph)
      const emblemFadeIn = easeOutCubic((elapsedMs - 660) / 260);
      if (emblemRef.current) {
        const discScale = 0.82 + emblemFadeIn * 0.18 + combinedBass * 0.09;
        emblemRef.current.style.opacity = String(emblemFadeIn);
        emblemRef.current.style.transform = `translate3d(-50%, calc(-50% + ${currentGlideY.toFixed(
          2,
        )}px), 0) scale(${discScale.toFixed(4)})`;
      }
      if (specRingRef.current) {
        specRingRef.current.style.transform = `rotate(${((elapsedMs * 0.12) % 360).toFixed(2)}deg)`;
      }

      // Stage 3 Wordmark Reveal (1750ms - 2650ms) — Crisp geometric slide, zero blur
      const wordP = easeOutCubic((elapsedMs - 1800) / 620);
      if (wordmarkRef.current) {
        const tracking = 0.48 - (0.48 - 0.22) * wordP;
        const slideY = (1 - wordP) * 14;
        wordmarkRef.current.style.opacity = String(wordP);
        wordmarkRef.current.style.letterSpacing = `${tracking.toFixed(3)}em`;
        wordmarkRef.current.style.transform = `translate3d(0, ${slideY.toFixed(2)}px, 0)`;
      }
      if (shimmerSpanRef.current) {
        const shimP = clamp01((elapsedMs - 2000) / 600);
        const bgX = 125 - shimP * 165;
        shimmerSpanRef.current.style.backgroundPosition = `${bgX.toFixed(1)}% 50%`;
      }

      // 7 live dancing mini-equalizer bars & STREAM WITHOUT LIMITS (1950ms+)
      const subP = easeOutCubic((elapsedMs - 1950) / 420);
      if (subRowRef.current) {
        subRowRef.current.style.opacity = String(subP);
        subRowRef.current.style.transform = `translate3d(0, ${((1 - subP) * 8).toFixed(2)}px, 0)`;
      }
      if (eqBarsRef.current && subP > 0.02) {
        const children = eqBarsRef.current.children;
        for (let i = 0; i < children.length; i += 1) {
          const barEl = children[i] as HTMLElement;
          const v = 0.28 + 0.72 * Math.abs(Math.sin(elapsedMs * 0.0095 + i * 0.92));
          barEl.style.transform = `scaleY(${v.toFixed(3)})`;
        }
      }

      // Subtle skip hint visible after 600ms lockout
      if (skipHintRef.current) {
        const hintP = easeOutCubic((elapsedMs - SKIP_LOCKOUT_MS) / 300);
        skipHintRef.current.style.opacity = String(hintP * 0.35);
      }

      // ── High-DPI Canvas Scene ─────────────────────────────────────────────
      if (ctx) {
        ctx.clearRect(0, 0, width, height);

        const cx = width * 0.5;
        const cy = height * 0.5 + currentGlideY;
        const discRadius = Math.max(48, Math.min(82, Math.min(width, height) * 0.125));

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Stage 1 (0ms - 750ms -> 900ms morph): 3 Luminous Multi-Harmonic Soundwaves
        const waveIn = easeOutCubic(elapsedMs / 320);
        const waveCollapse =
          elapsedMs >= 650 ? easeInOutCubic((elapsedMs - 650) / 260) : 0;
        const waveAlpha = waveIn * (1 - waveCollapse);

        if (waveAlpha > 0.01) {
          const sweepExtent = easeOutCubic(elapsedMs / 540);
          // Smoothly pull waves inward toward central disc radius as collapse progresses
          const halfWidth =
            (width * 0.52 * sweepExtent) * (1 - waveCollapse * 0.82) +
            discRadius * waveCollapse * 0.5;

          const waves = [
            { color: '#22D3EE', amp: 34, freq1: 5.5, freq2: 12, speed: 0.0085, lw: 2.4 },
            { color: '#8B5CF6', amp: 27, freq1: 7.2, freq2: 15, speed: -0.007, lw: 2.0 },
            { color: '#F43F5E', amp: 21, freq1: 9.0, freq2: 19, speed: 0.011, lw: 1.6 },
          ];

          for (const w of waves) {
            ctx.beginPath();
            ctx.strokeStyle = w.color;
            ctx.globalAlpha = clamp01(waveAlpha * 0.9);
            ctx.lineWidth = w.lw;
            ctx.shadowColor = w.color;
            ctx.shadowBlur = 14;

            const steps = 96;
            for (let i = 0; i <= steps; i += 1) {
              const norm = (i / steps) * 2 - 1;
              const x = cx + norm * halfWidth;
              const edgeEnvelope = Math.cos(norm * Math.PI * 0.5);
              const harmonic =
                Math.sin(norm * w.freq1 + elapsedMs * w.speed) * 0.65 +
                Math.sin(norm * w.freq2 - elapsedMs * w.speed * 1.35) * 0.35;
              const y = cy + harmonic * w.amp * edgeEnvelope * waveIn * (1 - waveCollapse * 0.65);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 1;
        }

        // Stage 1 Acoustic Rings (120ms & 360ms)
        const stage1Rings = [
          { start: 120, dur: 640, maxR: discRadius * 2.9, color: '34, 211, 238' },
          { start: 360, dur: 680, maxR: discRadius * 3.4, color: '139, 92, 246' },
        ];
        for (const rSpec of stage1Rings) {
          if (elapsedMs >= rSpec.start && elapsedMs <= rSpec.start + rSpec.dur) {
            const p = easeOutExpo((elapsedMs - rSpec.start) / rSpec.dur);
            const r = 8 + p * rSpec.maxR;
            const alpha = (1 - p) * 0.65;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rSpec.color}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.6 * (1 - p * 0.4);
            ctx.stroke();
          }
        }

        // Stage 2 Bass Hit Shockwaves (~950ms & ~1350ms)
        const bassRings = [
          { start: 950, dur: 760, maxR: discRadius * 3.8, color: '244, 63, 94' },
          { start: 1350, dur: 760, maxR: discRadius * 4.2, color: '34, 211, 238' },
        ];
        for (const br of bassRings) {
          if (elapsedMs >= br.start && elapsedMs <= br.start + br.dur) {
            const p = easeOutExpo((elapsedMs - br.start) / br.dur);
            const r = discRadius + p * br.maxR;
            const alpha = (1 - p) * 0.78;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${br.color}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 2.2 * (1 - p * 0.55);
            ctx.shadowColor = `rgba(${br.color}, 0.85)`;
            ctx.shadowBlur = 14;
            ctx.stroke();
          }
        }
        ctx.shadowBlur = 0;

        // Stage 2 -> 4 (700ms+): 64 Razor-Sharp Radial Equaliser Bars
        if (elapsedMs >= 680) {
          const barIntro = easeOutCubic((elapsedMs - 680) / 260);
          const innerR = discRadius + 7 + combinedBass * 5;
          const maxLen = Math.min(68, discRadius * 0.88);
          const rot = elapsedMs * 0.00032;

          ctx.lineCap = 'round';
          const barWidth = Math.max(
            2,
            Math.min(3.2, (discRadius * 2 * Math.PI) / (BAR_COUNT * 2.35)),
          );

          for (let i = 0; i < BAR_COUNT; i += 1) {
            const frac = i / BAR_COUNT;
            const theta = frac * Math.PI * 2 - Math.PI / 2 + rot;

            const hHarmonic =
              0.45 * Math.abs(Math.sin(frac * Math.PI * 6 + elapsedMs * 0.0062)) +
              0.32 * Math.abs(Math.cos(frac * Math.PI * 10 - elapsedMs * 0.0078)) +
              0.23 * Math.abs(Math.sin(frac * Math.PI * 16 + elapsedMs * 0.01));

            const energy = 0.14 + hHarmonic * (0.3 + combinedBass * 1.65);
            const len = Math.max(3.5, maxLen * energy * barIntro);

            const x1 = cx + Math.cos(theta) * innerR;
            const y1 = cy + Math.sin(theta) * innerR;
            const x2 = cx + Math.cos(theta) * (innerR + len);
            const y2 = cy + Math.sin(theta) * (innerR + len);

            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.strokeStyle = barSpectrumColor(frac + elapsedMs * 0.00022);
            ctx.globalAlpha = clamp01(barIntro * (0.72 + combinedBass * 0.25));
            ctx.lineWidth = barWidth;
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        // Stage 2 (~930ms+): ~50 Bright Radial Neon Sparks
        if (elapsedMs >= 930) {
          for (const sp of sparks) {
            if (elapsedMs < sp.startAtMs) continue;
            const spSec = (elapsedMs - sp.startAtMs) / 1000;
            const fade = clamp01(spSec / 0.16) * (1 - clamp01((elapsedMs - 2450) / 550));
            if (fade <= 0.01) continue;

            const dist = discRadius * 0.96 + spSec * sp.speed * (1 + combinedBass * 0.45);
            const curveDrift = Math.sin(spSec * 4.0 + sp.driftPhase) * 6;
            const px = cx + Math.cos(sp.angle) * dist + Math.cos(sp.angle + 1.57) * curveDrift;
            const py = cy + Math.sin(sp.angle) * dist + Math.sin(sp.angle + 1.57) * curveDrift;

            ctx.beginPath();
            ctx.arc(px, py, sp.size, 0, Math.PI * 2);
            ctx.fillStyle = sp.color;
            ctx.globalAlpha = clamp01(sp.alpha * fade);
            ctx.shadowColor = sp.color;
            ctx.shadowBlur = 9;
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
  }, [dismissed, introReplayToken]);

  if (dismissed) return null;

  return (
    <div
      ref={rootRef}
      onClick={handleUserSkip}
      role="presentation"
      aria-label="Auralis intro animation"
      className="fixed inset-0 z-[9999] cursor-pointer overflow-hidden select-none bg-[#030408]"
    >
      <div ref={stageRef} className="relative h-full w-full will-change-transform">
        <canvas ref={canvasRef} className="pointer-events-none block h-full w-full" />

        {/* Central Vinyl / Sound-Disc Emblem (synced pixel-for-pixel to canvas center & upward glide) */}
        <div
          ref={emblemRef}
          style={{
            opacity: 0,
            left: '50%',
            top: '50%',
            transform: 'translate3d(-50%, -50%, 0)',
          }}
          className="pointer-events-none absolute flex items-center justify-center rounded-full border border-white/20 bg-[#090B14] shadow-[0_0_48px_rgba(139,92,246,0.38)]"
        >
          <div className="relative flex h-[clamp(96px,25vmin,164px)] w-[clamp(96px,25vmin,164px)] items-center justify-center rounded-full">
            {/* Rotating Specular Metallic Vinyl Sheen */}
            <div
              ref={specRingRef}
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  'conic-gradient(from 0deg, transparent 0deg, rgba(255,255,255,0.42) 32deg, transparent 74deg, rgba(34,211,238,0.38) 185deg, transparent 235deg, rgba(244,63,94,0.32) 300deg, transparent 345deg)',
                WebkitMask:
                  'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
                mask: 'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 1.5px))',
              }}
            />

            {/* Crisp Vinyl Metallic Grooves */}
            <div
              aria-hidden="true"
              className="absolute inset-[10%] rounded-full border border-white/[0.1]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-[19%] rounded-full border border-white/[0.07]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-[28%] rounded-full border border-white/[0.05]"
            />

            {/* Central Neon Emblem Badge + Waveform / Play Glyph */}
            <div className="relative z-10 flex h-[44%] w-[44%] items-center justify-center rounded-full border border-white/15 bg-gradient-to-br from-[#121629] to-[#080A12] shadow-inner">
              <svg viewBox="0 0 64 64" className="h-[68%] w-[68%]" aria-hidden="true">
                <defs>
                  <linearGradient id="auralisDiscGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#22D3EE" />
                    <stop offset="52%" stopColor="#8B5CF6" />
                    <stop offset="100%" stopColor="#F43F5E" />
                  </linearGradient>
                </defs>
                {/* Crisp harmonic waveform + centered kinetic play core */}
                <rect x="8" y="25" width="4.5" height="14" rx="2.25" fill="url(#auralisDiscGrad)" />
                <rect x="16" y="17" width="4.5" height="30" rx="2.25" fill="url(#auralisDiscGrad)" />
                <path
                  d="M27.5 19.5C27.5 17.9 29.3 17 30.6 17.9L44.2 27.6C45.3 28.4 45.3 30 44.2 30.8L30.6 40.5C29.3 41.4 27.5 40.5 27.5 38.9V19.5Z"
                  transform="translate(-1 2.8)"
                  fill="url(#auralisDiscGrad)"
                />
                <rect x="48.5" y="18" width="4.5" height="28" rx="2.25" fill="url(#auralisDiscGrad)" />
                <rect x="56.5" y="25" width="4.5" height="14" rx="2.25" fill="url(#auralisDiscGrad)" />
              </svg>
            </div>
          </div>
        </div>

        {/* Stage 3 Typography Block Below Glided Disc */}
        <div
          className="pointer-events-none absolute inset-x-0 flex flex-col items-center px-4 text-center"
          style={{ top: 'calc(50% + clamp(54px, 11vmin, 92px))' }}
        >
          <div
            ref={wordmarkRef}
            style={{ opacity: 0, letterSpacing: '0.48em' }}
            className="text-[clamp(1.75rem,5vw,3rem)] font-black uppercase leading-none text-white"
          >
            <span
              ref={shimmerSpanRef}
              className="inline-block bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  'linear-gradient(112deg, #E2E8F0 16%, #FFFFFF 36%, #22D3EE 48%, #FFFFFF 60%, #CBD5E1 84%)',
                backgroundSize: '250% 100%',
                backgroundPosition: '125% 50%',
              }}
            >
              AURALIS
            </span>
          </div>

          <div
            ref={subRowRef}
            style={{ opacity: 0 }}
            className="mt-4 flex flex-col items-center gap-2.5"
          >
            {/* 7 Live Dancing Mini-Equaliser Bars */}
            <div ref={eqBarsRef} className="flex h-3.5 items-end gap-[3px]" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
                <span
                  key={idx}
                  className="block h-full w-[3px] origin-bottom rounded-full"
                  style={{
                    background:
                      idx < 2
                        ? '#22D3EE'
                        : idx < 5
                          ? '#8B5CF6'
                          : '#F43F5E',
                  }}
                />
              ))}
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-white/70 sm:text-[11px]">
              STREAM WITHOUT LIMITS
            </span>
          </div>
        </div>
      </div>

      {/* Whisper-Quiet Skip Hint (Appears after 600ms lockout) */}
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
