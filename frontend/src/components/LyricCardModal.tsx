'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Download, Loader2, Share2, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { extractAdaptivePalette } from '@/lib/moodEngine';
import { formatArtists, upgradeThumbnail, type SongItem } from '@/lib/types';
import { useUiStore } from '@/store/useUiStore';

type CardStyle = 'dark_glass' | 'vibrant_gradient' | 'minimal_paper';

interface LyricCardModalProps {
  open: boolean;
  onClose: () => void;
  track: SongItem;
  lines: string[];
  accentColor: string;
}

const STYLE_OPTIONS: Array<{ id: CardStyle; label: string }> = [
  { id: 'dark_glass', label: 'Dark Glass' },
  { id: 'vibrant_gradient', label: 'Vibrant Gradient' },
  { id: 'minimal_paper', label: 'Minimal Paper' },
];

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

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const rows: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) rows.push(current);
      current = word;
    }
  }
  if (current) rows.push(current);
  return rows;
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

export function LyricCardModal({
  open,
  onClose,
  track,
  lines,
  accentColor,
}: LyricCardModalProps) {
  const [style, setStyle] = useState<CardStyle>('dark_glass');
  const [rendering, setRendering] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const renderCanvas = useCallback(async () => {
    if (!open || typeof document === 'undefined') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setRendering(true);
    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    const extracted = await extractAdaptivePalette(
      upgradeThumbnail(track.thumbnail, 544),
    );
    const palette = {
      primaryHex: extracted?.accentHex || accentColor || '#38bdf8',
      secondaryHex: extracted?.secondaryHex || '#a855f7',
    };
    const coverImg = await loadCorsImage(upgradeThumbnail(track.thumbnail, 544));

    ctx.clearRect(0, 0, W, H);

    // 1. Background per style
    if (style === 'minimal_paper') {
      ctx.fillStyle = '#F5F2EB';
      ctx.fillRect(0, 0, W, H);

      const subtle = ctx.createRadialGradient(W * 0.85, H * 0.15, 20, W * 0.85, H * 0.15, 580);
      subtle.addColorStop(0, `${palette.primaryHex}28`);
      subtle.addColorStop(1, 'transparent');
      ctx.fillStyle = subtle;
      ctx.fillRect(0, 0, W, H);
    } else if (style === 'vibrant_gradient') {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, palette.primaryHex);
      grad.addColorStop(0.52, palette.secondaryHex);
      grad.addColorStop(1, '#12131f');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Soft dark vignette for legibility
      const vig = ctx.createRadialGradient(W * 0.5, H * 0.45, 160, W * 0.5, H * 0.45, 920);
      vig.addColorStop(0, 'rgba(0,0,0,0.16)');
      vig.addColorStop(1, 'rgba(0,0,0,0.58)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    } else {
      // Dark Glass
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#090a11');
      bg.addColorStop(1, '#121422');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const orb1 = ctx.createRadialGradient(220, 260, 10, 220, 260, 560);
      orb1.addColorStop(0, `${palette.primaryHex}66`);
      orb1.addColorStop(1, 'transparent');
      ctx.fillStyle = orb1;
      ctx.fillRect(0, 0, W, H);

      const orb2 = ctx.createRadialGradient(860, 1040, 10, 860, 1040, 620);
      orb2.addColorStop(0, `${palette.secondaryHex}55`);
      orb2.addColorStop(1, 'transparent');
      ctx.fillStyle = orb2;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Inner Card Surface
    const padX = 76;
    const cardY = 86;
    const cardW = W - padX * 2;
    const cardH = H - 172;

    ctx.save();
    drawRoundedRect(ctx, padX, cardY, cardW, cardH, 48);
    if (style === 'minimal_paper') {
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0,0,0,0.08)';
      ctx.shadowBlur = 45;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(18,18,24,0.08)';
      ctx.stroke();
    } else if (style === 'vibrant_gradient') {
      ctx.fillStyle = 'rgba(10, 11, 18, 0.36)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.stroke();
    }
    ctx.restore();

    const innerLeft = padX + 64;
    const innerRight = W - padX - 64;
    const contentWidth = innerRight - innerLeft;
    const isLight = style === 'minimal_paper';
    const textPrimary = isLight ? '#12131a' : '#FFFFFF';
    const textMuted = isLight ? 'rgba(18,19,26,0.58)' : 'rgba(255,255,255,0.68)';

    // 3. Header: Artwork + Song Title & Artist
    const artSize = 148;
    const artX = innerLeft;
    const artY = cardY + 64;

    ctx.save();
    drawRoundedRect(ctx, artX, artY, artSize, artSize, 26);
    ctx.clip();
    if (coverImg) {
      ctx.drawImage(coverImg, artX, artY, artSize, artSize);
    } else {
      const fbGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
      fbGrad.addColorStop(0, palette.primaryHex);
      fbGrad.addColorStop(1, palette.secondaryHex);
      ctx.fillStyle = fbGrad;
      ctx.fillRect(artX, artY, artSize, artSize);
    }
    ctx.restore();

    const metaX = artX + artSize + 34;
    const metaMaxW = innerRight - metaX;

    ctx.fillStyle = textPrimary;
    ctx.font = '700 36px Inter, system-ui, -apple-system, sans-serif';
    let titleText = track.title;
    while (ctx.measureText(titleText).width > metaMaxW && titleText.length > 4) {
      titleText = `${titleText.slice(0, -2)}…`;
    }
    ctx.fillText(titleText, metaX, artY + 62);

    ctx.fillStyle = textMuted;
    ctx.font = '500 26px Inter, system-ui, -apple-system, sans-serif';
    let artistText = formatArtists(track.artists);
    while (ctx.measureText(artistText).width > metaMaxW && artistText.length > 4) {
      artistText = `${artistText.slice(0, -2)}…`;
    }
    ctx.fillText(artistText, metaX, artY + 108);

    // Subtle divider
    ctx.fillStyle = isLight ? 'rgba(18,19,26,0.09)' : 'rgba(255,255,255,0.12)';
    ctx.fillRect(innerLeft, artY + artSize + 44, contentWidth, 2);

    // 4. Lyric Quote Body
    const quoteTop = artY + artSize + 115;
    const quoteBottomLimit = cardY + cardH - 180;
    const quoteFontSize = lines.length >= 4 ? 42 : lines.length === 3 ? 48 : 54;
    const lineHeight = Math.round(quoteFontSize * 1.42);
    ctx.font = `700 ${quoteFontSize}px Inter, system-ui, -apple-system, sans-serif`;

    const renderedRows: string[] = [];
    for (const rawLine of lines.slice(0, 4)) {
      const wrapped = wrapTextLines(ctx, rawLine.trim(), contentWidth);
      renderedRows.push(...wrapped, '');
    }
    while (renderedRows.length > 0 && renderedRows[renderedRows.length - 1] === '') {
      renderedRows.pop();
    }

    const totalTextHeight = renderedRows.reduce(
      (acc, row) => acc + (row === '' ? Math.round(lineHeight * 0.42) : lineHeight),
      0,
    );
    let cursorY = Math.max(
      quoteTop,
      quoteTop + Math.max(0, (quoteBottomLimit - quoteTop - totalTextHeight) * 0.35),
    );

    // Opening quotation accent mark
    ctx.fillStyle = isLight ? palette.primaryHex : accentColor;
    ctx.font = '800 84px Georgia, serif';
    ctx.fillText('“', innerLeft - 4, cursorY - 26);

    ctx.fillStyle = textPrimary;
    ctx.font = `700 ${quoteFontSize}px Inter, system-ui, -apple-system, sans-serif`;
    for (const row of renderedRows) {
      if (row === '') {
        cursorY += Math.round(lineHeight * 0.42);
        continue;
      }
      if (cursorY + lineHeight > quoteBottomLimit) break;
      ctx.fillText(row, innerLeft, cursorY + quoteFontSize * 0.85);
      cursorY += lineHeight;
    }

    // 5. Footer: Auralis Soundwave Emblem + Wordmark Watermark
    const footerY = cardY + cardH - 74;
    const waveHeights = [18, 34, 46, 28, 38];
    const barW = 7;
    const barGap = 6;
    const emblemGrad = ctx.createLinearGradient(
      innerLeft,
      footerY - 46,
      innerLeft + 65,
      footerY,
    );
    emblemGrad.addColorStop(0, '#38bdf8');
    emblemGrad.addColorStop(1, '#a855f7');
    ctx.fillStyle = emblemGrad;

    waveHeights.forEach((h, i) => {
      const bx = innerLeft + i * (barW + barGap);
      const by = footerY - 23 - h / 2;
      drawRoundedRect(ctx, bx, by, barW, h, 3.5);
      ctx.fill();
    });

    ctx.fillStyle = textPrimary;
    ctx.font = '800 26px Inter, system-ui, -apple-system, sans-serif';
    ctx.fillText('AURALIS', innerLeft + 74, footerY - 14);

    ctx.fillStyle = textMuted;
    ctx.font = '500 20px Inter, system-ui, -apple-system, sans-serif';
    const tag = 'Sound & Emotion';
    const tagW = ctx.measureText(tag).width;
    ctx.fillText(tag, innerRight - tagW, footerY - 14);

    setRendering(false);
  }, [open, track, lines, style, accentColor]);

  useEffect(() => {
    void renderCanvas();
  }, [renderCanvas]);

  const exportBlob = (): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const canvas = canvasRef.current;
      if (!canvas) return resolve(null);
      try {
        canvas.toBlob((blob) => resolve(blob), 'image/png', 1);
      } catch {
        resolve(null);
      }
    });
  };

  const handleDownload = async () => {
    const blob = await exportBlob();
    if (!blob) {
      useUiStore.getState().showToast('Could not export card image', 'error');
      return;
    }
    const url = URL.createObjectURL(blob);
    const slug = track.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auralis-lyric-${slug || 'card'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    useUiStore.getState().showToast('Lyric Card PNG downloaded', 'success');
  };

  const handleShare = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    const file = new File([blob], 'auralis-lyric-card.png', { type: 'image/png' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      (!navigator.canShare || navigator.canShare({ files: [file] }))
    ) {
      try {
        await navigator.share({
          title: `${track.title} — ${formatArtists(track.artists)}`,
          text: lines.join(' / '),
          files: [file],
        });
        return;
      } catch {
        // User cancelled or file share unsupported — fall back to PNG download
      }
    }
    await handleDownload();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-3xl border border-white/15 bg-[#12131d]/95 p-5 shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles size={16} style={{ color: accentColor }} />
                <h3 className="text-sm font-bold text-white">Share Lyric Card</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {/* Style Presets */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-white/[0.05] p-1">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStyle(opt.id)}
                  className={`rounded-xl py-1.5 text-xs font-semibold transition ${
                    style === opt.id
                      ? 'bg-white text-black shadow'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Live High-Res Canvas Preview */}
            <div className="relative flex justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/40 p-2">
              <canvas
                ref={canvasRef}
                className="h-auto max-h-[420px] w-full max-w-[336px] rounded-xl object-contain"
              />
              {rendering && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                  <Loader2 size={24} className="animate-spin text-white" />
                </div>
              )}
            </div>

            {/* Export Actions */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleDownload()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.07] py-2.5 text-xs font-semibold text-white transition hover:bg-white/[0.14]"
              >
                <Download size={15} />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl py-2.5 text-xs font-semibold text-black shadow-lg transition hover:brightness-110"
                style={{ backgroundColor: accentColor }}
              >
                <Share2 size={15} />
                <span>Share</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
