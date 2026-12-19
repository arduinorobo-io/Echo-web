'use client';

import { useEffect, useRef } from 'react';
import { MOOD_THEMES } from '@/lib/moodEngine';
import type { MoodType } from '@/lib/types';
import { DASHBOARD_MOOD_THEMES, useDashboardStore } from '@/store/useDashboardStore';
import { sampleAudioEnergy, usePlayerStore } from '@/store/usePlayerStore';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(c1: Rgb, c2: Rgb, t: number): Rgb {
  return {
    r: lerp(c1.r, c2.r, t),
    g: lerp(c1.g, c2.g, t),
    b: lerp(c1.b, c2.b, t),
  };
}

function rgbaStr(c: Rgb, alpha: number): string {
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${alpha})`;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  rotation: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

function createParticle(width: number, height: number, mood: MoodType, initial = false): Particle {
  const randomY = initial ? Math.random() * height : -24;
  switch (mood) {
    case 'romantic':
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : -20 - Math.random() * 60,
        vx: -0.35 + Math.random() * 0.7,
        vy: 0.45 + Math.random() * 0.75,
        size: 6 + Math.random() * 7,
        alpha: 0.25 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.03,
        life: 0,
        maxLife: 1,
      };
    case 'sad':
      return {
        x: Math.random() * (width + 180) - 90,
        y: initial ? Math.random() * height : -40 - Math.random() * 120,
        vx: 0.9,
        vy: 7.5 + Math.random() * 4.5,
        size: 14 + Math.random() * 20,
        alpha: 0.14 + Math.random() * 0.24,
        phase: Math.random() * Math.PI * 2,
        rotation: 0,
        rotSpeed: 0,
        life: 0,
        maxLife: 1,
      };
    case 'chill':
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.25 - 0.08,
        size: 2.2 + Math.random() * 3.2,
        alpha: 0.25 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        rotation: 0,
        rotSpeed: 0,
        life: 0,
        maxLife: 1,
      };
    case 'energetic':
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : height + 20,
        vx: (Math.random() - 0.5) * 1.1,
        vy: -(1.4 + Math.random() * 2.2),
        size: 2 + Math.random() * 3.5,
        alpha: 0.3 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        rotation: 0,
        rotSpeed: 0,
        life: 0,
        maxLife: 1,
      };
    case 'dreamy':
      return {
        x: Math.random() * width,
        y: randomY,
        vx: 0.15 + Math.random() * 0.35,
        vy: 0.1 + Math.random() * 0.25,
        size: 1.4 + Math.random() * 2.6,
        alpha: 0.25 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
        rotation: 0,
        rotSpeed: 0,
        life: 0,
        maxLife: 1,
      };
    case 'peaceful':
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : height + 40,
        vx: (Math.random() - 0.5) * 0.18,
        vy: -(0.22 + Math.random() * 0.35),
        size: 12 + Math.random() * 26,
        alpha: 0.05 + Math.random() * 0.09,
        phase: Math.random() * Math.PI * 2,
        rotation: 0,
        rotSpeed: 0,
        life: 0,
        maxLife: 1,
      };
    case 'adaptive':
    default:
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        size: 18 + Math.random() * 32,
        alpha: 0.04 + Math.random() * 0.06,
        phase: Math.random() * Math.PI * 2,
        rotation: 0,
        rotSpeed: 0,
        life: 0,
        maxLife: 1,
      };
  }
}

export function AmbientMoodCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const detectedMood = usePlayerStore((s) => s.detectedMood);
  const moodOverride = usePlayerStore((s) => s.moodOverride);
  const animationIntensity = usePlayerStore((s) => s.animationIntensity);
  const adaptivePalette = usePlayerStore((s) => s.adaptivePalette);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const dashTheme = useDashboardStore((s) => s.moodTheme);
  const ambientMeshEnabled = useDashboardStore((s) => s.ambientMeshEnabled);

  const effectiveMood: MoodType = moodOverride ?? detectedMood;

  const targetThemeRef = useRef({
    mood: effectiveMood,
    bg0: hexToRgb(MOOD_THEMES.adaptive.bgStops[0]),
    bg1: hexToRgb(MOOD_THEMES.adaptive.bgStops[1]),
    bg2: hexToRgb(MOOD_THEMES.adaptive.bgStops[2]),
    accent: hexToRgb(MOOD_THEMES.adaptive.accentHex),
    secondary: hexToRgb(MOOD_THEMES.adaptive.secondaryHex),
    particle: hexToRgb(MOOD_THEMES.adaptive.particleColor),
    intensity: animationIntensity,
    ambientStrength: 1,
    isPlaying,
  });

  useEffect(() => {
    const base = MOOD_THEMES[effectiveMood];
    const dashPreset = DASHBOARD_MOOD_THEMES[dashTheme];
    const overrideWithDash = dashTheme !== 'adaptive';
    const useAdaptive = !overrideWithDash && effectiveMood === 'adaptive' && adaptivePalette;
    const stops = overrideWithDash
      ? dashPreset.bgStops
      : useAdaptive
        ? adaptivePalette.bgStops
        : base.bgStops;
    const accent = overrideWithDash
      ? dashPreset.accentHex
      : useAdaptive
        ? adaptivePalette.accentHex
        : base.accentHex;
    const secondary = overrideWithDash
      ? dashPreset.secondaryHex
      : useAdaptive
        ? adaptivePalette.secondaryHex
        : base.secondaryHex;

    targetThemeRef.current = {
      mood: effectiveMood,
      bg0: hexToRgb(stops[0]),
      bg1: hexToRgb(stops[1]),
      bg2: hexToRgb(stops[2]),
      accent: hexToRgb(accent),
      secondary: hexToRgb(secondary),
      particle: hexToRgb(overrideWithDash ? dashPreset.accentHex : useAdaptive ? adaptivePalette.accentHex : base.particleColor),
      intensity: animationIntensity,
      ambientStrength: ambientMeshEnabled ? dashPreset.ambientStrength : 0,
      isPlaying,
    };
  }, [effectiveMood, adaptivePalette, animationIntensity, isPlaying, dashTheme, ambientMeshEnabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const curr = {
      bg0: { ...targetThemeRef.current.bg0 },
      bg1: { ...targetThemeRef.current.bg1 },
      bg2: { ...targetThemeRef.current.bg2 },
      accent: { ...targetThemeRef.current.accent },
      secondary: { ...targetThemeRef.current.secondary },
      particle: { ...targetThemeRef.current.particle },
    };

    let activeMood: MoodType = targetThemeRef.current.mood;
    let particles: Particle[] = [];
    let ripples: Ripple[] = [];

    const syncParticleCount = (mood: MoodType, intensity: string) => {
      const baseCount =
        mood === 'sad'
          ? 70
          : mood === 'romantic'
            ? 28
            : mood === 'dreamy'
              ? 55
              : mood === 'chill'
                ? 36
                : mood === 'energetic'
                  ? 44
                  : mood === 'peaceful'
                    ? 22
                    : 14;
      const factor = intensity === 'off' ? 0 : intensity === 'subtle' ? 0.45 : 1;
      const desired = Math.round(baseCount * factor);
      if (particles.length !== desired || mood !== activeMood) {
        activeMood = mood;
        particles = Array.from({ length: desired }, () => createParticle(width, height, mood, true));
        ripples = [];
      }
    };

    syncParticleCount(targetThemeRef.current.mood, targetThemeRef.current.intensity);

    let lastTime = performance.now();
    let rafId = 0;
    let smoothEnergy = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const target = targetThemeRef.current;
      // Smooth ~1.5s color crossfade
      const colorStep = Math.min(1, dt * 1.9);
      curr.bg0 = lerpRgb(curr.bg0, target.bg0, colorStep);
      curr.bg1 = lerpRgb(curr.bg1, target.bg1, colorStep);
      curr.bg2 = lerpRgb(curr.bg2, target.bg2, colorStep);
      curr.accent = lerpRgb(curr.accent, target.accent, colorStep);
      curr.secondary = lerpRgb(curr.secondary, target.secondary, colorStep);
      curr.particle = lerpRgb(curr.particle, target.particle, colorStep);

      if (target.mood !== activeMood || (target.intensity === 'off' && particles.length > 0)) {
        syncParticleCount(target.mood, target.intensity);
      } else {
        const expectedFactor =
          target.intensity === 'off' ? 0 : target.intensity === 'subtle' ? 0.45 : 1;
        const baseCount =
          activeMood === 'sad'
            ? 70
            : activeMood === 'romantic'
              ? 28
              : activeMood === 'dreamy'
                ? 55
                : activeMood === 'chill'
                  ? 36
                  : activeMood === 'energetic'
                    ? 44
                    : activeMood === 'peaceful'
                      ? 22
                      : 14;
        if (Math.abs(particles.length - Math.round(baseCount * expectedFactor)) > 2) {
          syncParticleCount(target.mood, target.intensity);
        }
      }

      const rawEnergy = target.isPlaying ? sampleAudioEnergy() : 0;
      smoothEnergy = lerp(smoothEnergy, rawEnergy, Math.min(1, dt * 8));

      // 1. Base gradient backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, width * 0.85, height);
      bgGrad.addColorStop(0, rgbaStr(curr.bg0, 1));
      bgGrad.addColorStop(0.5, rgbaStr(curr.bg1, 1));
      bgGrad.addColorStop(1, rgbaStr(curr.bg2, 1));
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Ambient breathing glow orbs
      const tSec = now * 0.001;
      const energyBoost =
        target.mood === 'energetic' ? smoothEnergy * 0.28 : smoothEnergy * 0.14;
      const intensityAlpha =
        (target.intensity === 'off' ? 0.55 : target.intensity === 'subtle' ? 0.78 : 1) *
        target.ambientStrength;

      const orb1X = width * (0.28 + Math.sin(tSec * 0.18) * 0.08);
      const orb1Y = height * (0.26 + Math.cos(tSec * 0.14) * 0.07);
      const orb1R = Math.max(width, height) * (0.44 + energyBoost * 0.25);
      const g1 = ctx.createRadialGradient(orb1X, orb1Y, 0, orb1X, orb1Y, orb1R);
      g1.addColorStop(0, rgbaStr(curr.accent, (0.20 + energyBoost * 0.4) * intensityAlpha));
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const orb2X = width * (0.76 + Math.cos(tSec * 0.15) * 0.08);
      const orb2Y = height * (0.72 + Math.sin(tSec * 0.19) * 0.08);
      const orb2R = Math.max(width, height) * 0.42;
      const g2 = ctx.createRadialGradient(orb2X, orb2Y, 0, orb2X, orb2Y, orb2R);
      g2.addColorStop(0, rgbaStr(curr.secondary, (0.16 + energyBoost * 0.25) * intensityAlpha));
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      // 3. Mood-specific particles
      if (target.intensity !== 'off') {
        const speedMul = (dt * 60) * (target.mood === 'energetic' ? 1 + smoothEnergy * 0.8 : 1);
        const subtleScale = target.intensity === 'subtle' ? 0.65 : 1;

        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];
          p.phase += dt * 1.8;

          if (activeMood === 'romantic') {
            p.x += (p.vx + Math.sin(p.phase) * 0.45) * speedMul;
            p.y += p.vy * speedMul;
            p.rotation += p.rotSpeed * speedMul;
            if (p.y > height + 30) {
              particles[i] = createParticle(width, height, 'romantic', false);
              continue;
            }
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rotation);
            ctx.scale(1, 0.65 + 0.35 * Math.sin(p.phase * 1.3));
            ctx.fillStyle = rgbaStr(curr.particle, p.alpha * subtleScale);
            ctx.beginPath();
            ctx.moveTo(0, -p.size * 0.6);
            ctx.bezierCurveTo(p.size * 0.8, -p.size * 0.5, p.size * 0.7, p.size * 0.5, 0, p.size * 0.65);
            ctx.bezierCurveTo(-p.size * 0.7, p.size * 0.5, -p.size * 0.8, -p.size * 0.5, 0, -p.size * 0.6);
            ctx.fill();
            ctx.restore();
          } else if (activeMood === 'sad') {
            p.x += p.vx * speedMul;
            p.y += p.vy * speedMul;
            if (p.y > height) {
              if (Math.random() < 0.22 && ripples.length < 18) {
                ripples.push({
                  x: p.x,
                  y: height - 8 - Math.random() * 140,
                  radius: 2,
                  maxRadius: 18 + Math.random() * 24,
                  alpha: 0.26 * subtleScale,
                });
              }
              particles[i] = createParticle(width, height, 'sad', false);
              continue;
            }
            ctx.strokeStyle = rgbaStr(curr.particle, p.alpha * subtleScale);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - 2.6, p.y - p.size);
            ctx.stroke();
          } else if (activeMood === 'chill') {
            p.x += (p.vx + Math.sin(p.phase * 0.7) * 0.22) * speedMul;
            p.y += (p.vy + Math.cos(p.phase * 0.6) * 0.18) * speedMul;
            if (p.x < -20) p.x = width + 20;
            if (p.x > width + 20) p.x = -20;
            if (p.y < -20) p.y = height + 20;
            if (p.y > height + 20) p.y = -20;
            const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(p.phase * 1.4));
            const glowR = p.size * 4.5;
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
            g.addColorStop(0, rgbaStr(curr.particle, p.alpha * pulse * subtleScale));
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
            ctx.fill();
          } else if (activeMood === 'energetic') {
            p.x += (p.vx + Math.sin(p.phase * 2) * 0.3) * speedMul;
            p.y += p.vy * speedMul;
            if (p.y < -20) {
              particles[i] = createParticle(width, height, 'energetic', false);
              continue;
            }
            const r = p.size * (1 + smoothEnergy * 0.75);
            ctx.fillStyle = rgbaStr(curr.particle, p.alpha * subtleScale);
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fill();
          } else if (activeMood === 'dreamy') {
            p.x += p.vx * speedMul;
            p.y += (p.vy + Math.sin(p.phase) * 0.08) * speedMul;
            if (p.x > width + 20) p.x = -10;
            if (p.y > height + 20) p.y = -10;
            const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.phase * 1.7));
            ctx.fillStyle = rgbaStr(curr.particle, p.alpha * twinkle * subtleScale);
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Peaceful or Adaptive bokeh orbs
            p.x += (p.vx + Math.sin(p.phase * 0.5) * 0.12) * speedMul;
            p.y += p.vy * speedMul;
            if (p.y < -50 || p.y > height + 50 || p.x < -50 || p.x > width + 50) {
              particles[i] = createParticle(width, height, activeMood, false);
              continue;
            }
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
            g.addColorStop(0, rgbaStr(curr.particle, p.alpha * subtleScale));
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Update rain ripple rings for sad mood
        if (activeMood === 'sad' && ripples.length > 0) {
          for (let j = ripples.length - 1; j >= 0; j -= 1) {
            const rp = ripples[j];
            rp.radius += dt * 28;
            rp.alpha -= dt * 0.24;
            if (rp.alpha <= 0 || rp.radius >= rp.maxRadius) {
              ripples.splice(j, 1);
              continue;
            }
            ctx.strokeStyle = rgbaStr(curr.particle, rp.alpha);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(rp.x, rp.y, rp.radius, rp.radius * 0.35, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none"
    />
  );
}
