'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { formatDuration } from '@/lib/types';

interface OneUiWaveSliderProps {
  value: number; // current seconds
  max: number; // duration seconds
  isPlaying: boolean;
  accentColor?: string;
  height?: number;
  onSeek: (nextSeconds: number) => void;
  disabled?: boolean;
  markerA?: number | null;
  markerB?: number | null;
}

export function OneUiWaveSlider({
  value,
  max,
  isPlaying,
  accentColor = '#FB7185',
  height = 32,
  onSeek,
  disabled = false,
  markerA = null,
  markerB = null,
}: OneUiWaveSliderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const clipId = useId();

  const [width, setWidth] = useState(420);
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [phase, setPhase] = useState(0);
  const [ampFactor, setAmpFactor] = useState(isPlaying ? 1 : 0);

  const safeMax = max > 0 ? max : 1;
  const normalized = Math.max(0, Math.min(1, value / safeMax));
  const activeRatio = isDragging ? dragRatio : normalized;

  // Measure responsive SVG width
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Smooth amplitude damping: 1 while playing (and not dragging), 0 when paused
  const targetAmp = isPlaying && !isDragging ? 1 : 0;
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setAmpFactor((prev) => {
        const diff = targetAmp - prev;
        if (Math.abs(diff) < 0.01) return targetAmp;
        return prev + diff * Math.min(1, dt * 10);
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [targetAmp]);

  // Flowing horizontal wave phase animation while amplitude > 0
  useEffect(() => {
    if (!isPlaying && ampFactor <= 0.01) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setPhase((prev) => (prev + dt * 52) % 1000);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, ampFactor]);

  const computeRatioFromClientX = (clientX: number): number => {
    const el = containerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = computeRatioFromClientX(e.clientX);
    setIsDragging(true);
    setDragRatio(r);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = computeRatioFromClientX(e.clientX);
    setHoverRatio(r);
    if (isDragging) {
      setDragRatio(r);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const r = computeRatioFromClientX(e.clientX);
    setIsDragging(false);
    onSeek(r * safeMax);
  };

  // Build smooth SVG wave path
  const centerY = height / 2;
  const wavelength = 26;
  const maxAmplitude = Math.min(4.2, height * 0.16);
  const effectiveAmp = maxAmplitude * ampFactor;
  const progressX = activeRatio * width;

  // Taper wave smoothly right before the thumb so it meets cleanly
  const taperZone = 18;
  const points: string[] = [];
  const step = 3;
  const drawEndX = Math.max(2, progressX);

  for (let x = 0; x <= drawEndX; x += step) {
    const distFromThumb = Math.max(0, drawEndX - x);
    const taper = Math.min(1, distFromThumb / taperZone);
    const y =
      centerY +
      Math.sin(((x + phase) / wavelength) * Math.PI * 2) * effectiveAmp * taper;
    points.push(`${x === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(2)}`);
  }
  if (drawEndX > 0) {
    points.push(`L ${drawEndX.toFixed(1)} ${centerY.toFixed(2)}`);
  }
  const wavePathD = points.length > 0 ? points.join(' ') : `M 0 ${centerY} L 0 ${centerY}`;

  const hoverTime = hoverRatio !== null ? hoverRatio * safeMax : null;
  const markerAPct =
    markerA !== null && safeMax > 0 ? Math.max(0, Math.min(100, (markerA / safeMax) * 100)) : null;
  const markerBPct =
    markerB !== null && safeMax > 0 ? Math.max(0, Math.min(100, (markerB / safeMax) * 100)) : null;

  return (
    <div
      ref={containerRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Playback progress"
      aria-valuemin={0}
      aria-valuemax={Math.round(safeMax)}
      aria-valuenow={Math.round(activeRatio * safeMax)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => setIsDragging(false)}
      onPointerLeave={() => {
        if (!isDragging) setHoverRatio(null);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          onSeek(Math.min(safeMax, value + 5));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onSeek(Math.max(0, value - 5));
        }
      }}
      className="group relative w-full select-none touch-none cursor-pointer flex items-center"
      style={{ height }}
    >
      {/* A–B Loop span and pins */}
      {markerAPct !== null && markerBPct !== null && (
        <div
          className="pointer-events-none absolute top-1/2 -translate-y-1/2 h-2 rounded-full opacity-35"
          style={{
            left: `${Math.min(markerAPct, markerBPct)}%`,
            width: `${Math.abs(markerBPct - markerAPct)}%`,
            backgroundColor: accentColor,
          }}
        />
      )}
      {markerAPct !== null && (
        <span
          className="pointer-events-none absolute -top-3.5 -translate-x-1/2 rounded bg-white px-1 py-0.5 text-[8px] font-black leading-none text-black shadow"
          style={{ left: `${markerAPct}%` }}
        >
          A
        </span>
      )}
      {markerBPct !== null && (
        <span
          className="pointer-events-none absolute -top-3.5 -translate-x-1/2 rounded px-1 py-0.5 text-[8px] font-black leading-none text-black shadow"
          style={{ left: `${markerBPct}%`, backgroundColor: accentColor }}
        >
          B
        </span>
      )}

      {/* Floating hover / scrub timestamp tooltip */}
      {hoverTime !== null && hoverRatio !== null && (
        <div
          className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-full bg-black/80 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-white border border-white/15 backdrop-blur-md shadow-lg transition-opacity duration-150"
          style={{ left: `${Math.max(6, Math.min(94, (isDragging ? dragRatio : hoverRatio) * 100))}%` }}
        >
          {formatDuration(isDragging ? dragRatio * safeMax : hoverTime)}
        </div>
      )}

      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="overflow-visible block"
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={Math.max(0, progressX)} height={height} />
          </clipPath>
        </defs>

        {/* Unplayed straight track */}
        <line
          x1={Math.min(width, progressX + 5)}
          y1={centerY}
          x2={width}
          y2={centerY}
          stroke="rgba(255,255,255,0.20)"
          strokeWidth={3}
          strokeLinecap="round"
        />

        {/* Soft glow under played wave */}
        {progressX > 1 && (
          <path
            d={wavePathD}
            fill="none"
            stroke={accentColor}
            strokeOpacity={0.35}
            strokeWidth={7}
            strokeLinecap="round"
            clipPath={`url(#${clipId})`}
          />
        )}

        {/* Played sine wave */}
        {progressX > 1 && (
          <path
            d={wavePathD}
            fill="none"
            stroke={accentColor}
            strokeWidth={3.2}
            strokeLinecap="round"
            clipPath={`url(#${clipId})`}
          />
        )}

        {/* Glowing thumb */}
        <circle
          cx={progressX}
          cy={centerY}
          r={isDragging ? 7.5 : 5.5}
          fill={accentColor}
          className="transition-all duration-150 group-hover:scale-125"
          style={{
            transformOrigin: `${progressX}px ${centerY}px`,
            filter: `drop-shadow(0 0 8px ${accentColor})`,
          }}
        />
        <circle
          cx={progressX}
          cy={centerY}
          r={isDragging ? 3.2 : 2.2}
          fill="#FFFFFF"
          className="pointer-events-none"
        />
      </svg>
    </div>
  );
}
