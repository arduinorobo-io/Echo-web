'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc,
  Download,
  Flame,
  Music2,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { classifyTrackMood, extractAdaptivePalette, MOOD_THEMES } from '@/lib/moodEngine';
import { upgradeThumbnail, type SongItem, type StatsSummaryResult } from '@/lib/types';
import { usePlayerStore } from '@/store/usePlayerStore';
import { useUiStore } from '@/store/useUiStore';

interface AuralisWrappedModalProps {
  open: boolean;
  onClose: () => void;
  stats: StatsSummaryResult;
  userEmail?: string | null;
  accentColor: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadCorsImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function computeVibeProfile(stats: StatsSummaryResult, fallbackSong: SongItem | null) {
  const tally: Record<string, number> = {};
  for (const t of stats.topTracks.slice(0, 8)) {
    const mood = classifyTrackMood({
      type: 'song',
      id: t.video_id || t.track_key,
      title: t.title,
      artists: [{ id: null, name: t.artist }],
      duration: null,
      thumbnail: t.artwork_url ?? '',
      explicit: false,
    });
    tally[mood] = (tally[mood] ?? 0) + Math.max(1, t.play_count);
  }
  if (Object.keys(tally).length === 0 && fallbackSong) {
    const mood = classifyTrackMood(fallbackSong);
    tally[mood] = 1;
  }

  let bestMood: keyof typeof MOOD_THEMES = 'dreamy';
  let maxScore = -1;
  for (const [m, score] of Object.entries(tally)) {
    if (score > maxScore && m in MOOD_THEMES) {
      maxScore = score;
      bestMood = m as keyof typeof MOOD_THEMES;
    }
  }

  const vibeTitles: Record<string, string> = {
    romantic: 'Warm Rose Romantic',
    sad: 'Midnight Rain Soul',
    chill: 'Twilight Lo-Fi Drifter',
    energetic: 'Electric Pulse Kinetic',
    dreamy: 'Aurora Stardust Dreamer',
    peaceful: 'Golden Sanctuary Listener',
    adaptive: 'Spectrum Explorer',
  };

  return {
    mood: bestMood,
    vibeLabel: vibeTitles[bestMood] ?? 'Spectrum Explorer',
    moodMeta: MOOD_THEMES[bestMood],
  };
}

export function AuralisWrappedModal({
  open,
  onClose,
  stats,
  userEmail,
  accentColor,
}: AuralisWrappedModalProps) {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const [slide, setSlide] = useState(0);
  const [exporting, setExporting] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const summary = useMemo(() => {
    const totalMinutes = Math.max(
      1,
      Math.round((stats.totalPlayTimeMs || 0) / 60_000) || (currentTrack ? 12 : 0),
    );
    const totalSessions = Math.max(
      stats.totalCompletedPlays || 0,
      stats.recentEvents?.length || 0,
      currentTrack ? 1 : 0,
    );

    const topArtist = stats.topArtists[0] ?? {
      artist: currentTrack?.artists?.[0]?.name || 'Auralis Discovery',
      playCount: totalSessions,
      totalPlayTimeMs: totalMinutes * 60_000,
    };

    const topTrack = stats.topTracks[0] ?? {
      track_key: currentTrack?.id || 'starter',
      title: currentTrack?.title || 'Start Your Sonic Journey',
      artist: currentTrack?.artists?.[0]?.name || 'Play any track to personalize',
      video_id: currentTrack?.id || null,
      artwork_url: currentTrack?.thumbnail || '',
      total_play_time_ms: totalMinutes * 60_000,
      play_count: totalSessions,
      skip_count: 0,
      last_played_at_millis: Date.now(),
    };

    const isLightHistory =
      stats.totalCompletedPlays === 0 && stats.topTracks.length === 0;
    const vibe = computeVibeProfile(stats, currentTrack);
    const displayName = userEmail?.includes('@')
      ? userEmail.split('@')[0]
      : 'Listener';

    return {
      totalMinutes,
      totalSessions,
      uniqueTracks: Math.max(stats.uniqueTracksPlayed, stats.topTracks.length, currentTrack ? 1 : 0),
      topArtist,
      topTrack,
      topFiveTracks: stats.topTracks.slice(0, 5),
      isLightHistory,
      vibe,
      displayName,
    };
  }, [stats, currentTrack, userEmail]);

  const nextSlide = useCallback(() => setSlide((s) => Math.min(3, s + 1)), []);
  const prevSlide = useCallback(() => setSlide((s) => Math.max(0, s - 1)), []);

  const handleDownloadPoster = async () => {
    if (typeof document === 'undefined') return;
    setExporting(true);
    try {
      const W = 1080;
      const H = 1920;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const artUrl = upgradeThumbnail(summary.topTrack.artwork_url, 544);
      const extracted = await extractAdaptivePalette(artUrl);
      const palette = {
        primaryHex: extracted?.accentHex || summary.vibe.moodMeta.accentHex || accentColor,
        secondaryHex: extracted?.secondaryHex || summary.vibe.moodMeta.secondaryHex || '#a855f7',
      };
      const coverImg = await loadCorsImage(artUrl);

      // Background rich gradient
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#07080f');
      bg.addColorStop(0.45, '#101325');
      bg.addColorStop(1, '#090910');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const glow1 = ctx.createRadialGradient(180, 340, 20, 180, 340, 680);
      glow1.addColorStop(0, `${palette.primaryHex}68`);
      glow1.addColorStop(1, 'transparent');
      ctx.fillStyle = glow1;
      ctx.fillRect(0, 0, W, H);

      const glow2 = ctx.createRadialGradient(900, 1450, 20, 900, 1450, 720);
      glow2.addColorStop(0, `${palette.secondaryHex}60`);
      glow2.addColorStop(1, 'transparent');
      ctx.fillStyle = glow2;
      ctx.fillRect(0, 0, W, H);

      const pad = 82;
      // Top Pill Header
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '700 28px Inter, system-ui, sans-serif';
      ctx.fillText('AURALIS WRAPPED', pad, 140);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 66px Inter, system-ui, sans-serif';
      ctx.fillText(`${summary.displayName}'s Year`, pad, 224);
      ctx.fillText('in Sound.', pad, 298);

      // Artwork Centerpiece Card
      const cardY = 365;
      const cardW = W - pad * 2;
      const cardH = 1230;
      ctx.save();
      drawRoundedRect(ctx, pad, cardY, cardW, cardH, 52);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.stroke();
      ctx.restore();

      const innerX = pad + 56;
      const innerW = cardW - 112;

      // Top Track Art + Info
      const artSize = 230;
      ctx.save();
      drawRoundedRect(ctx, innerX, cardY + 58, artSize, artSize, 32);
      ctx.clip();
      if (coverImg) {
        ctx.drawImage(coverImg, innerX, cardY + 58, artSize, artSize);
      } else {
        const g = ctx.createLinearGradient(innerX, cardY + 58, innerX + artSize, cardY + 288);
        g.addColorStop(0, palette.primaryHex);
        g.addColorStop(1, palette.secondaryHex);
        ctx.fillStyle = g;
        ctx.fillRect(innerX, cardY + 58, artSize, artSize);
      }
      ctx.restore();

      const trackInfoX = innerX + artSize + 38;
      const trackInfoW = innerX + innerW - trackInfoX;
      ctx.fillStyle = summary.vibe.moodMeta.accentHex || '#38bdf8';
      ctx.font = '700 22px Inter, system-ui, sans-serif';
      ctx.fillText('TOP TRACK ON REPEAT', trackInfoX, cardY + 110);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 40px Inter, system-ui, sans-serif';
      let tTitle = summary.topTrack.title;
      while (ctx.measureText(tTitle).width > trackInfoW && tTitle.length > 4) {
        tTitle = `${tTitle.slice(0, -2)}…`;
      }
      ctx.fillText(tTitle, trackInfoX, cardY + 168);

      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = '500 28px Inter, system-ui, sans-serif';
      let tArtist = summary.topTrack.artist;
      while (ctx.measureText(tArtist).width > trackInfoW && tArtist.length > 4) {
        tArtist = `${tArtist.slice(0, -2)}…`;
      }
      ctx.fillText(tArtist, trackInfoX, cardY + 216);

      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '600 24px Inter, system-ui, sans-serif';
      ctx.fillText(`${summary.topTrack.play_count} plays`, trackInfoX, cardY + 266);

      // Metric Tiles
      const metricsY = cardY + 350;
      const tileW = (innerW - 28) / 2;
      const tileH = 195;

      const drawMetricTile = (x: number, y: number, label: string, val: string) => {
        ctx.save();
        drawRoundedRect(ctx, x, y, tileW, tileH, 30);
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = '600 22px Inter, system-ui, sans-serif';
        ctx.fillText(label.toUpperCase(), x + 32, y + 58);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 54px Inter, system-ui, sans-serif';
        ctx.fillText(val, x + 32, y + 142);
      };

      drawMetricTile(innerX, metricsY, 'Minutes Listened', `${summary.totalMinutes}m`);
      drawMetricTile(innerX + tileW + 28, metricsY, 'Sessions Logged', `${summary.totalSessions}`);

      // Top Artist + Vibe Banner
      const artistBoxY = metricsY + tileH + 34;
      ctx.save();
      drawRoundedRect(ctx, innerX, artistBoxY, innerW, 210, 32);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 22px Inter, system-ui, sans-serif';
      ctx.fillText('#1 TOP ARTIST', innerX + 34, artistBoxY + 56);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 46px Inter, system-ui, sans-serif';
      let aName = summary.topArtist.artist;
      while (ctx.measureText(aName).width > innerW - 68 && aName.length > 4) {
        aName = `${aName.slice(0, -2)}…`;
      }
      ctx.fillText(aName, innerX + 34, artistBoxY + 122);

      ctx.fillStyle = summary.vibe.moodMeta.accentHex || '#38bdf8';
      ctx.font = '600 26px Inter, system-ui, sans-serif';
      ctx.fillText(`Listening Vibe: ${summary.vibe.vibeLabel}`, innerX + 34, artistBoxY + 174);

      // Receipt Tracklist
      const recY = artistBoxY + 258;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.font = '700 22px Inter, system-ui, sans-serif';
      ctx.fillText('SESSION RECEIPT • TOP ROTATION', innerX, recY);

      const receiptRows =
        summary.topFiveTracks.length > 0
          ? summary.topFiveTracks
          : [summary.topTrack];

      receiptRows.slice(0, 5).forEach((row, idx) => {
        const y = recY + 56 + idx * 54;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '600 26px Inter, system-ui, sans-serif';
        let label = `${idx + 1}. ${row.title} — ${row.artist}`;
        while (ctx.measureText(label).width > innerW - 130 && label.length > 8) {
          label = `${label.slice(0, -2)}…`;
        }
        ctx.fillText(label, innerX, y);

        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        const cnt = `${row.play_count}x`;
        const cw = ctx.measureText(cnt).width;
        ctx.fillText(cnt, innerX + innerW - cw, y);
      });

      // Bottom Watermark
      const footY = H - 150;
      const bars = [20, 38, 52, 32, 44];
      const logoGrad = ctx.createLinearGradient(pad, footY - 40, pad + 72, footY);
      logoGrad.addColorStop(0, '#38bdf8');
      logoGrad.addColorStop(1, '#a855f7');
      ctx.fillStyle = logoGrad;
      bars.forEach((h, idx) => {
        drawRoundedRect(ctx, pad + idx * 14, footY - 24 - h / 2, 8, h, 4);
        ctx.fill();
      });

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 32px Inter, system-ui, sans-serif';
      ctx.fillText('AURALIS', pad + 88, footY - 14);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '500 24px Inter, system-ui, sans-serif';
      ctx.fillText('Sound & Emotion', pad + 88, footY + 20);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png', 1),
      );
      if (!blob) throw new Error('Failed to export PNG');

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'auralis-wrapped-poster.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      useUiStore.getState().showToast('Auralis Wrapped Poster downloaded!', 'success');
    } catch {
      useUiStore.getState().showToast('Unable to export Wrapped poster', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-xl"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
              const delta = endX - touchStartX.current;
              if (delta < -40) nextSlide();
              if (delta > 40) prevSlide();
              touchStartX.current = null;
            }}
            className="relative flex h-[min(86vh,680px)] w-full max-w-md flex-col justify-between overflow-hidden rounded-[2rem] border border-white/15 bg-gradient-to-br from-[#121424] via-[#0b0c14] to-[#171126] p-6 shadow-2xl"
          >
            {/* Ambient Slide Glow */}
            <div
              className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full opacity-35 blur-3xl transition-colors duration-500"
              style={{ backgroundColor: summary.vibe.moodMeta.accentHex || accentColor }}
            />

            {/* Story Progress Segments & Close */}
            <div className="relative z-10 space-y-4">
              <div className="grid grid-cols-4 gap-1.5">
                {[0, 1, 2, 3].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSlide(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className="h-1 overflow-hidden rounded-full bg-white/15"
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: idx <= slide ? '100%' : '0%',
                        backgroundColor:
                          idx <= slide ? summary.vibe.moodMeta.accentHex || accentColor : 'transparent',
                      }}
                    />
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-white/60">
                  <Sparkles size={13} style={{ color: accentColor }} />
                  <span>Auralis Wrapped</span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full p-1.5 text-white/55 hover:bg-white/10 hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Active Story Slide */}
            <div className="relative z-10 my-auto py-4">
              <AnimatePresence mode="wait">
                {slide === 0 && (
                  <motion.div
                    key="slide-0"
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -24 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-4 text-center"
                  >
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                      <Clock size={26} style={{ color: accentColor }} />
                    </div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-white/55">
                      Total Listening Rhythm
                    </p>
                    <div className="text-6xl font-black tracking-tight text-white">
                      {summary.totalMinutes}
                      <span className="ml-1 text-2xl font-bold text-white/60">min</span>
                    </div>
                    <p className="text-sm text-white/70">
                      Across <span className="font-semibold text-white">{summary.totalSessions}</span> sessions and{' '}
                      <span className="font-semibold text-white">{summary.uniqueTracks}</span> unique tracks.
                    </p>
                    {summary.isLightHistory && (
                      <p className="text-[11px] text-white/45">
                        Starter snapshot — keep playing songs to grow your Wrapped story.
                      </p>
                    )}
                  </motion.div>
                )}

                {slide === 1 && (
                  <motion.div
                    key="slide-1"
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -24 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-4 text-center"
                  >
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-white/10">
                      <Disc size={30} style={{ color: accentColor }} />
                    </div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-white/55">
                      Your #1 Top Artist
                    </p>
                    <h2 className="text-4xl font-black tracking-tight text-white">
                      {summary.topArtist.artist}
                    </h2>
                    <p className="text-sm text-white/70">
                      {summary.topArtist.playCount} plays •{' '}
                      {Math.max(1, Math.round(summary.topArtist.totalPlayTimeMs / 60_000))} minutes of pure resonance.
                    </p>
                  </motion.div>
                )}

                {slide === 2 && (
                  <motion.div
                    key="slide-2"
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -24 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-4 text-center"
                  >
                    <p className="text-xs font-semibold uppercase tracking-widest text-white/55">
                      Top Track on Repeat
                    </p>
                    <div className="mx-auto h-40 w-40 overflow-hidden rounded-3xl border border-white/20 bg-white/10 shadow-2xl">
                      {summary.topTrack.artwork_url ? (
                        <img
                          src={upgradeThumbnail(summary.topTrack.artwork_url, 320)}
                          alt={summary.topTrack.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Music2 size={44} className="text-white/40" />
                        </div>
                      )}
                    </div>
                    <div>
                      <h2 className="line-clamp-2 text-2xl font-extrabold text-white">
                        {summary.topTrack.title}
                      </h2>
                      <p className="mt-1 text-sm text-white/60">{summary.topTrack.artist}</p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-1.5 text-xs font-semibold text-white">
                      <Flame size={14} style={{ color: accentColor }} />
                      <span>Played {summary.topTrack.play_count} times</span>
                    </div>
                  </motion.div>
                )}

                {slide === 3 && (
                  <motion.div
                    key="slide-3"
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -24 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-4"
                  >
                    <div className="rounded-3xl border border-white/15 bg-black/45 p-5 shadow-inner backdrop-blur-xl">
                      <div className="flex items-center justify-between border-b border-dashed border-white/15 pb-3">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-widest text-white/45">
                            Auralis Receipt
                          </div>
                          <div className="text-lg font-extrabold text-white">
                            {summary.vibe.vibeLabel}
                          </div>
                        </div>
                        <span
                          className="rounded-full px-3 py-1 text-[11px] font-bold text-black"
                          style={{ backgroundColor: summary.vibe.moodMeta.accentHex }}
                        >
                          {summary.vibe.moodMeta.label}
                        </span>
                      </div>

                      <div className="my-3 space-y-2 text-xs">
                        <div className="flex justify-between text-white/75">
                          <span>Top Artist</span>
                          <span className="font-semibold text-white">{summary.topArtist.artist}</span>
                        </div>
                        <div className="flex justify-between text-white/75">
                          <span>On Repeat</span>
                          <span className="max-w-[180px] truncate font-semibold text-white">
                            {summary.topTrack.title}
                          </span>
                        </div>
                        <div className="flex justify-between text-white/75">
                          <span>Total Listen Time</span>
                          <span className="font-semibold text-white">{summary.totalMinutes} mins</span>
                        </div>
                      </div>

                      <div className="border-t border-dashed border-white/15 pt-3">
                        <button
                          type="button"
                          onClick={() => void handleDownloadPoster()}
                          disabled={exporting}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-bold text-black shadow transition hover:brightness-110 disabled:opacity-50"
                          style={{ backgroundColor: accentColor }}
                        >
                          <Download size={14} />
                          <span>
                            {exporting ? 'Generating Poster...' : 'Download Wrapped Poster'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Navigation Footer */}
            <div className="relative z-10 flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={prevSlide}
                disabled={slide === 0}
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/80 transition hover:bg-white/[0.14] disabled:opacity-30"
              >
                <ChevronLeft size={14} />
                <span>Prev</span>
              </button>

              <span className="text-[11px] font-medium text-white/45">{slide + 1} / 4</span>

              {slide < 3 ? (
                <button
                  type="button"
                  onClick={nextSlide}
                  className="inline-flex items-center gap-1 rounded-full px-4 py-2 text-xs font-semibold text-black shadow transition hover:brightness-110"
                  style={{ backgroundColor: accentColor }}
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleDownloadPoster()}
                  disabled={exporting}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-white/90"
                >
                  <Download size={13} />
                  <span>Poster</span>
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
