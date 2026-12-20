'use client';

import { X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Responsive, type Layout, type ResponsiveLayouts } from 'react-grid-layout';
import {
  DASHBOARD_WIDGET_CATALOG,
  useDashboardStore,
  type DashboardBreakpoint,
  type DashboardSectionId,
  type WidgetLayoutItem,
} from '@/store/useDashboardStore';

export type WidgetSizeTier = 'compact' | 'pill' | 'expanded';

export interface WidgetRenderSize {
  w: number;
  h: number;
  tier: WidgetSizeTier;
}

interface DashboardGridShellProps {
  accentColor: string;
  renderWidget: (id: DashboardSectionId, size: WidgetRenderSize) => React.ReactNode;
}

const BREAKPOINTS: Record<DashboardBreakpoint, number> = {
  lg: 1024,
  md: 768,
  sm: 480,
  xs: 0,
};

const COLS: Record<DashboardBreakpoint, number> = {
  lg: 12,
  md: 8,
  sm: 4,
  xs: 4,
};

function getBreakpointForWidth(w: number): DashboardBreakpoint {
  if (w >= BREAKPOINTS.lg) return 'lg';
  if (w >= BREAKPOINTS.md) return 'md';
  if (w >= BREAKPOINTS.sm) return 'sm';
  return 'xs';
}

export function classifyWidgetTier(w: number, h: number): WidgetSizeTier {
  if (w <= 3 && h <= 3) return 'compact';
  if (w >= 4 && h <= 2) return 'pill';
  return 'expanded';
}

export function DashboardGridShell({ accentColor, renderWidget }: DashboardGridShellProps) {
  const activeWidgets = useDashboardStore((s) => s.activeWidgets);
  const layouts = useDashboardStore((s) => s.layouts);
  const editMode = useDashboardStore((s) => s.editMode);
  const selectedWidgetId = useDashboardStore((s) => s.selectedWidgetId);

  const toggleEditMode = useDashboardStore((s) => s.toggleEditMode);
  const setSelectedWidgetId = useDashboardStore((s) => s.setSelectedWidgetId);
  const setLayouts = useDashboardStore((s) => s.setLayouts);
  const removeWidget = useDashboardStore((s) => s.removeWidget);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(0);
  const [currentBp, setCurrentBp] = useState<DashboardBreakpoint>('lg');

  // Touch long-press tracking (600ms hold enters Edit Mode)
  const longPressTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerStartRef.current = null;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const el = containerRef.current;
    if (!el) return;

    const updateSize = (nextW: number) => {
      if (nextW > 0) {
        setWidth(Math.round(nextW));
        setCurrentBp(getBreakpointForWidth(nextW));
      }
    };

    updateSize(el.getBoundingClientRect().width);

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          updateSize(entry.contentRect.width);
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }

    const onWinResize = () => updateSize(el.getBoundingClientRect().width);
    window.addEventListener('resize', onWinResize);
    return () => window.removeEventListener('resize', onWinResize);
  }, []);

  const activeSet = useMemo(() => new Set(activeWidgets), [activeWidgets]);

  const filteredLayouts = useMemo(() => {
    const pick = (bp: DashboardBreakpoint) =>
      (layouts[bp] ?? []).filter((item) => activeSet.has(item.i));
    return {
      lg: pick('lg'),
      md: pick('md'),
      sm: pick('sm'),
      xs: pick('xs'),
    } satisfies ResponsiveLayouts<DashboardBreakpoint>;
  }, [layouts, activeSet]);

  const labelById = useMemo(
    () => new Map(DASHBOARD_WIDGET_CATALOG.map((w) => [w.id, w.label])),
    [],
  );

  const activeLayoutMap = useMemo(() => {
    const map = new Map<DashboardSectionId, WidgetLayoutItem>();
    for (const item of filteredLayouts[currentBp] ?? []) {
      map.set(item.i as DashboardSectionId, item);
    }
    return map;
  }, [filteredLayouts, currentBp]);

  const handleLayoutChange = useCallback(
    (_currentLayout: Layout, allLayouts: ResponsiveLayouts<string>) => {
      if (!editMode) return;
      const toPartial: Partial<Record<DashboardBreakpoint, WidgetLayoutItem[]>> = {};
      (['lg', 'md', 'sm', 'xs'] as DashboardBreakpoint[]).forEach((bp) => {
        const list = allLayouts[bp];
        if (!Array.isArray(list)) return;
        const existingHidden = (layouts[bp] ?? []).filter((it) => !activeSet.has(it.i));
        const mapped = list.map((it) => ({
          i: it.i as DashboardSectionId,
          x: it.x,
          y: it.y,
          w: it.w,
          h: it.h,
          minW: it.minW,
          minH: it.minH,
          maxW: it.maxW,
          maxH: it.maxH,
        }));
        toPartial[bp] = [...mapped, ...existingHidden];
      });
      setLayouts(toPartial);
    },
    [editMode, layouts, activeSet, setLayouts],
  );

  return (
    <div
      ref={containerRef}
      className={`relative w-full transition-colors duration-200 ${
        editMode
          ? 'auralis-edit-canvas auralis-grid-editing p-2 ring-1 ring-white/15 sm:p-3'
          : ''
      }`}
    >
      {width > 0 && (
        <Responsive
          width={width}
          layouts={filteredLayouts}
          breakpoints={BREAKPOINTS}
          cols={COLS}
          rowHeight={64}
          margin={[14, 14]}
          containerPadding={[0, 0]}
          dragConfig={{
            enabled: editMode,
            cancel: '.auralis-no-drag,.react-resizable-handle,button,input,a,select,textarea',
            allowMobileScroll: !editMode,
          }}
          resizeConfig={{
            enabled: editMode,
            handles: ['se', 'e', 's'],
          }}
          onBreakpointChange={(bp) => {
            if (bp === 'lg' || bp === 'md' || bp === 'sm' || bp === 'xs') {
              setCurrentBp(bp);
            }
          }}
          onLayoutChange={handleLayoutChange}
        >
          {activeWidgets.map((widgetId) => {
            const layoutItem = activeLayoutMap.get(widgetId);
            const w = layoutItem?.w ?? 4;
            const h = layoutItem?.h ?? 3;
            const sizeInfo: WidgetRenderSize = {
              w,
              h,
              tier: classifyWidgetTier(w, h),
            };
            const isSelected = editMode && selectedWidgetId === widgetId;

            return (
              <div
                key={widgetId}
                onPointerDown={(e) => {
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('button, a, input, select, textarea, .react-resizable-handle')) {
                    return;
                  }
                  if (editMode) {
                    setSelectedWidgetId(widgetId);
                    return;
                  }
                  if (typeof window === 'undefined') return;
                  pointerStartRef.current = { x: e.clientX, y: e.clientY };
                  longPressTimerRef.current = window.setTimeout(() => {
                    toggleEditMode(true);
                    setSelectedWidgetId(widgetId);
                  }, 600);
                }}
                onPointerMove={(e) => {
                  if (!pointerStartRef.current) return;
                  const dx = Math.abs(e.clientX - pointerStartRef.current.x);
                  const dy = Math.abs(e.clientY - pointerStartRef.current.y);
                  if (dx > 8 || dy > 8) {
                    clearLongPress();
                  }
                }}
                onPointerUp={clearLongPress}
                onPointerCancel={clearLongPress}
                className={`group relative h-full w-full rounded-[1.75rem] transition-shadow ${
                  editMode ? 'cursor-grab active:cursor-grabbing' : ''
                } ${
                  isSelected
                    ? 'ring-2 ring-white/80 shadow-[0_0_28px_rgba(56,189,248,0.28)]'
                    : editMode
                      ? 'ring-1 ring-dashed ring-white/25 hover:ring-white/50'
                      : ''
                }`}
                style={
                  isSelected
                    ? { boxShadow: `0 0 0 1px ${accentColor}88, 0 0 28px ${accentColor}44` }
                    : undefined
                }
              >
                {/* Edit Mode Floating Label & Remove Badge */}
                {editMode && (
                  <>
                    <div className="pointer-events-none absolute top-2 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white/90 backdrop-blur-md">
                      <span>{labelById.get(widgetId) ?? widgetId}</span>
                      <span className="text-white/45">
                        {w}×{h}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeWidget(widgetId);
                      }}
                      aria-label={`Remove ${labelById.get(widgetId) ?? widgetId} widget`}
                      title="Remove widget"
                      className="auralis-no-drag absolute -top-2 -right-2 z-30 flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-[#12131c] text-white/85 shadow-lg transition hover:scale-110 hover:bg-rose-500 hover:text-white"
                    >
                      <X size={13} />
                    </button>
                  </>
                )}

                {/* Adaptive Widget Body */}
                <div
                  className={`h-full w-full overflow-hidden rounded-[1.75rem] ${
                    editMode ? 'pointer-events-auto' : ''
                  }`}
                >
                  {renderWidget(widgetId, sizeInfo)}
                </div>
              </div>
            );
          })}
        </Responsive>
      )}
    </div>
  );
}
