'use client';

import { useEffect } from 'react';
import {
  useDashboardStore,
  type CardScalePreset,
  type TabSizePreset,
} from '@/store/useDashboardStore';

const TAB_METRICS: Record<
  TabSizePreset,
  { height: string; py: string; px: string; font: string; gap: string }
> = {
  sm: { height: '34px', py: '6px', px: '10px', font: '12px', gap: '8px' },
  md: { height: '42px', py: '9px', px: '12px', font: '14px', gap: '12px' },
  lg: { height: '50px', py: '12px', px: '14px', font: '15px', gap: '14px' },
  xl: { height: '58px', py: '14px', px: '16px', font: '16px', gap: '16px' },
};

const CARD_METRICS: Record<
  CardScalePreset,
  { width: string; pad: string; title: string; sub: string; rowPad: string; thumb: string }
> = {
  sm: {
    width: '136px',
    pad: '8px',
    title: '12px',
    sub: '11px',
    rowPad: '6px 10px',
    thumb: '38px',
  },
  md: {
    width: '172px',
    pad: '12px',
    title: '14px',
    sub: '12px',
    rowPad: '8px 12px',
    thumb: '44px',
  },
  lg: {
    width: '216px',
    pad: '16px',
    title: '15px',
    sub: '13px',
    rowPad: '11px 14px',
    thumb: '54px',
  },
};

export function DashboardThemeSync() {
  const iconScale = useDashboardStore((s) => s.iconScale);
  const tabSize = useDashboardStore((s) => s.tabSize);
  const cardScale = useDashboardStore((s) => s.cardScale);
  const hydrateFromStorage = useDashboardStore((s) => s.hydrateFromStorage);

  useEffect(() => {
    hydrateFromStorage();
  }, [hydrateFromStorage]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const tab = TAB_METRICS[tabSize] ?? TAB_METRICS.md;
    const card = CARD_METRICS[cardScale] ?? CARD_METRICS.md;

    root.style.setProperty('--auralis-icon-scale', String(iconScale));
    root.style.setProperty('--auralis-tab-height', tab.height);
    root.style.setProperty('--auralis-tab-py', tab.py);
    root.style.setProperty('--auralis-tab-px', tab.px);
    root.style.setProperty('--auralis-tab-font', tab.font);
    root.style.setProperty('--auralis-tab-gap', tab.gap);

    root.style.setProperty('--auralis-card-width', card.width);
    root.style.setProperty('--auralis-card-pad', card.pad);
    root.style.setProperty('--auralis-card-title', card.title);
    root.style.setProperty('--auralis-card-sub', card.sub);
    root.style.setProperty('--auralis-row-pad', card.rowPad);
    root.style.setProperty('--auralis-row-thumb', card.thumb);
  }, [iconScale, tabSize, cardScale]);

  return null;
}
