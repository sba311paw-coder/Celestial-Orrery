import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, X } from 'lucide-react';
import {
  computeHudSheetHeights,
  computeHudSheetTranslateYPx,
  getHudPanelTransitionMs,
  getSnapHeightPx,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
  HudSheetSnap,
  resolveNextSnapOnDrag,
  resolveNextSnapOnTitleTap,
} from '../data/hudLayout';
import {
  computeSheetHeightPx,
  computeSidePanelWidthPx,
  isLandscapePhone,
} from '../data/phoneLayout';

export interface HudPanelChipItem {
  id: string;
  label: string;
  accentColor?: string;
  onSelect: () => void;
}

interface HudBottomSheetProps {
  title: string;
  accentColor?: string;
  snap: HudSheetSnap;
  onChangeSnap: (next: HudSheetSnap) => void;
  viewportWidthPx?: number;
  viewportHeightPx: number;
  hudTopPx: number;
  hudBottomPx: number;
  reducedMotion: boolean;
  chips: HudPanelChipItem[];
  onCloseActive?: () => void;
  closeLabel?: string;
  zenMode?: boolean;
  isPlaying?: boolean;
  speedLabel?: string;
  onTogglePlay?: () => void;
  /** When true (phone bottom row is visible), hide the duplicate Pause/speed chip from the sheet header. */
  bottomRowVisible?: boolean;
  children: React.ReactNode;
}

export interface CompactPlaybackToggleProps {
  isPlaying: boolean;
  speedLabel?: string;
  onTogglePlay: () => void;
  testId?: string;
}

/**
 * Shared compact Play/Pause + speed control reused across HudBottomSheet's phone header
 * and NasaSpacecraftInspectorCard so every phone card shares one control style.
 */
export const CompactPlaybackToggle: React.FC<CompactPlaybackToggleProps> = ({
  isPlaying,
  speedLabel,
  onTogglePlay,
  testId = 'hud-sheet-play-toggle',
}) => (
  <button
    type="button"
    data-sheet-action="true"
    data-testid={testId}
    onClick={(e) => {
      e.stopPropagation();
      onTogglePlay();
    }}
    onPointerDown={(e) => {
      e.stopPropagation();
    }}
    aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
    className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-md border border-slate-700/90 bg-slate-900/90 hover:border-sky-400/60 text-[11px] font-medium text-slate-100 shrink-0 cursor-pointer touch-manipulation"
  >
    {isPlaying ? (
      <Pause className="w-3 h-3 shrink-0 text-sky-300" aria-hidden="true" />
    ) : (
      <Play className="w-3 h-3 shrink-0 text-emerald-300" aria-hidden="true" />
    )}
    <span className="tabular-nums">
      {isPlaying ? (speedLabel ?? 'Playing') : 'Paused'}
    </span>
  </button>
);

const CHIP_BAR_HEIGHT_PX = 38;
const TAP_THRESHOLD_PX = 6;

export const HudBottomSheet: React.FC<HudBottomSheetProps> = ({
  title,
  accentColor = '#22d3ee',
  snap,
  onChangeSnap,
  viewportWidthPx,
  viewportHeightPx,
  hudTopPx,
  hudBottomPx,
  reducedMotion,
  chips,
  onCloseActive,
  closeLabel = 'Close panel',
  zenMode = false,
  isPlaying,
  speedLabel,
  onTogglePlay,
  bottomRowVisible = false,
  children,
}) => {
  const effectiveViewportW =
    typeof viewportWidthPx === 'number' && Number.isFinite(viewportWidthPx) && viewportWidthPx > 0
      ? viewportWidthPx
      : typeof window !== 'undefined' && window.innerWidth > 0
        ? window.innerWidth
        : 390;
  const isSidePanel = isLandscapePhone(effectiveViewportW, viewportHeightPx);
  const sidePanelWidthPx = isSidePanel ? computeSidePanelWidthPx(effectiveViewportW) : 0;
  const showPlaybackControls = Boolean(
    onTogglePlay && typeof isPlaying === 'boolean' && !bottomRowVisible
  );
  const hasChips = chips.length > 0;
  const minFree = viewportHeightPx < 500 ? 96 : 140;
  const availableFreeHeight = Math.max(
    minFree,
    viewportHeightPx - hudTopPx - hudBottomPx - (hasChips ? CHIP_BAR_HEIGHT_PX : 0)
  );
  const rawHeights = computeHudSheetHeights(
    availableFreeHeight + hudTopPx + hudBottomPx,
    hudTopPx,
    hudBottomPx
  );

  const [dragState, setDragState] = useState<{
    active: boolean;
    deltaY: number;
    moved: boolean;
  }>({ active: false, deltaY: 0, moved: false });

  const pointerRef = useRef<{
    pointerId: number;
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    startSnap: HudSheetSnap;
  } | null>(null);

  const sideRegionRef = useRef<HTMLDivElement | null>(null);
  const sideSheetRef = useRef<HTMLElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const contentMeasureRef = useRef<HTMLDivElement | null>(null);
  const [measuredContentPx, setMeasuredContentPx] = useState<number>(0);
  const [measuredSideSheetPx, setMeasuredSideSheetPx] = useState<number>(0);

  const prevTitleRef = useRef<string>(title);

  useLayoutEffect(() => {
    const el = contentMeasureRef.current;
    if (!el) return;
    if (prevTitleRef.current !== title) {
      prevTitleRef.current = title;
      setMeasuredContentPx(0);
    }
    let rafId = 0;
    const syncContentHeight = () => {
      const next = Math.ceil(Math.max(el.getBoundingClientRect().height || 0, el.scrollHeight || 0));
      setMeasuredContentPx((prev) => (Math.abs(prev - next) <= 1 ? prev : next));
    };
    syncContentHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncContentHeight();
      });
    });
    observer.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [title, children]);

  useLayoutEffect(() => {
    if (!isSidePanel) return;
    const sheetEl = sideSheetRef.current;
    if (!sheetEl) return;
    let rafId = 0;
    const syncSheetHeight = () => {
      const next = Math.ceil(sheetEl.getBoundingClientRect().height || sheetEl.offsetHeight || 0);
      setMeasuredSideSheetPx((prev) => (Math.abs(prev - next) <= 1 ? prev : next));
    };
    syncSheetHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncSheetHeight();
      });
    });
    observer.observe(sheetEl);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isSidePanel, snap, hasChips, viewportHeightPx, hudTopPx, hudBottomPx]);

  const unmeasuredFallbackFull = Math.min(rawHeights.full, HUD_SHEET_COLLAPSED_HEIGHT_PX + 220);
  const fittedFullHeight =
    measuredContentPx > 0
      ? computeSheetHeightPx({
          contentPx: measuredContentPx,
          headerPx: HUD_SHEET_COLLAPSED_HEIGHT_PX,
          minPx: rawHeights.collapsed,
          maxPx: rawHeights.full,
        })
      : Math.max(rawHeights.collapsed, unmeasuredFallbackFull);

  const fittedHalfHeight =
    measuredContentPx > 0
      ? computeSheetHeightPx({
          contentPx: measuredContentPx,
          headerPx: HUD_SHEET_COLLAPSED_HEIGHT_PX,
          minPx: rawHeights.collapsed,
          maxPx: Math.min(rawHeights.half, fittedFullHeight),
        })
      : Math.min(rawHeights.half, fittedFullHeight);

  const heights = {
    freeHeight: fittedFullHeight,
    collapsed: Math.min(rawHeights.collapsed, fittedFullHeight),
    peek: Math.min(rawHeights.peek, fittedFullHeight),
    half: fittedHalfHeight,
    full: fittedFullHeight,
  };

  // Synchronous visible sheet & body heights
  const targetSheetHeight = getSnapHeightPx(snap, heights);
  const targetBodyHeight = Math.max(0, targetSheetHeight - HUD_SHEET_COLLAPSED_HEIGHT_PX);
  const sidePanelExpectedSheetHeight = Math.max(
    HUD_SHEET_COLLAPSED_HEIGHT_PX,
    Math.round(viewportHeightPx - hudTopPx - hudBottomPx - (hasChips ? CHIP_BAR_HEIGHT_PX : 0))
  );
  const sidePanelSheetHeightPx =
    measuredSideSheetPx >= HUD_SHEET_COLLAPSED_HEIGHT_PX
      ? measuredSideSheetPx
      : sidePanelExpectedSheetHeight;
  const sidePanelBodyHeightPx = Math.max(
    0,
    sidePanelSheetHeightPx - HUD_SHEET_COLLAPSED_HEIGHT_PX
  );

  // Keep transitionMs referenced for parity with reduced-motion contract
  const _transitionMs = getHudPanelTransitionMs(reducedMotion);
  void _transitionMs;

  // Reset scroll to top when switching active panel title
  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [title]);

  const dragTranslateYPx = computeHudSheetTranslateYPx(
    snap,
    heights,
    dragState.active ? dragState.deltaY : 0
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Do not hijack taps on the explicit close or playback buttons
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('[data-sheet-close="true"]') ||
      target?.closest('[data-sheet-action="true"]')
    ) {
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events in tests may not support pointer capture
    }
    pointerRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      startSnap: snap,
    };
    setDragState({ active: true, deltaY: 0, moved: false });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pointerRef.current;
    if (!p || p.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - p.lastTime);
    const dySinceLast = e.clientY - p.lastY;
    p.velocityY = dySinceLast / dt;
    p.lastY = e.clientY;
    p.lastTime = now;

    const totalDeltaY = e.clientY - p.startY;
    const moved = Math.abs(totalDeltaY) >= TAP_THRESHOLD_PX;
    setDragState({ active: true, deltaY: totalDeltaY, moved });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const p = pointerRef.current;
    if (!p || p.pointerId !== e.pointerId) return;
    pointerRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const totalDeltaY = e.clientY - p.startY;
    const wasTap = !cancelled && Math.abs(totalDeltaY) < TAP_THRESHOLD_PX;
    setDragState({ active: false, deltaY: 0, moved: false });

    if (cancelled) return;

    if (wasTap) {
      onChangeSnap(resolveNextSnapOnTitleTap(p.startSnap));
      return;
    }

    const nextSnap = resolveNextSnapOnDrag(p.startSnap, totalDeltaY, p.velocityY, heights);
    onChangeSnap(nextSnap);
  };

  const snapLabel =
    snap === 'collapsed'
      ? 'Expand panel'
      : isSidePanel
        ? 'Collapse panel'
        : snap === 'peek'
          ? 'Expand panel'
          : snap === 'half'
            ? 'Expand full height'
            : 'Collapse panel';

  if (isSidePanel) {
    const isCollapsed = snap === 'collapsed';
    const toggleSidePanelSnap = () => onChangeSnap(isCollapsed ? 'full' : 'collapsed');
    return (
      <div
        ref={sideRegionRef}
        aria-hidden={zenMode}
        data-testid="hud-bottom-sheet-region"
        data-hud-sheet-layout="side-panel"
        data-hud-sheet-snap={snap}
        style={{
          top: 'var(--hud-top, 44px)',
          bottom: 'var(--hud-bottom, 44px)',
          right: 'max(12px, env(safe-area-inset-right, 0px))',
          width: `${sidePanelWidthPx}px`,
          maxHeight: 'calc(100dvh - var(--hud-top, 44px) - var(--hud-bottom, 44px))',
        }}
        className={`pointer-events-none fixed z-[35] flex flex-col justify-end overflow-hidden zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-right' : 'zen-hud-visible'
        }`}
      >
        {hasChips && !isCollapsed && (
          <div
            role="region"
            aria-label="Collapsed panels"
            className="pointer-events-auto flex items-center gap-1.5 pb-1.5 overflow-x-auto orrery-nav-scroll-hidden hud-sheet-chip-row shrink-0"
          >
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onSelect}
                className="glass-chip hud-panel-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-700/90 bg-[#0a0f1c]/98 hover:border-cyan-400/65 text-[11px] font-medium text-slate-100 shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: chip.accentColor ?? '#22d3ee' }}
                />
                <span className="truncate max-w-[140px]">{chip.label}</span>
              </button>
            ))}
          </div>
        )}

        <section
          ref={sideSheetRef}
          aria-label={`${title} side panel`}
          data-testid="hud-bottom-sheet"
          data-label-keepout="true"
          style={
            isCollapsed
              ? { height: `${HUD_SHEET_COLLAPSED_HEIGHT_PX}px` }
              : {
                  height: `${sidePanelSheetHeightPx}px`,
                  maxHeight: hasChips ? `calc(100% - ${CHIP_BAR_HEIGHT_PX}px)` : '100%',
                }
          }
          className="hud-sheet-backing hud-sheet-height-anim @container pointer-events-auto w-full flex flex-col rounded-xl border border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-[-12px_0_32px_-8px_rgba(2,6,23,0.88)] overflow-hidden"
        >
          {/* Fixed 1-line Header */}
          <div
            role="button"
            tabIndex={0}
            aria-label={`${title} — ${snapLabel} (tap)`}
            aria-expanded={!isCollapsed}
            onClick={toggleSidePanelSnap}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleSidePanelSnap();
              }
            }}
            style={{ height: `${HUD_SHEET_COLLAPSED_HEIGHT_PX}px` }}
            className="select-none shrink-0 flex items-center justify-between gap-2 px-3 border-b border-slate-800/90 bg-[#070b14]/98 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/60"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: accentColor }}
              />
              <span className="font-display text-xs font-semibold text-white leading-snug truncate">
                {title}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {showPlaybackControls && onTogglePlay && typeof isPlaying === 'boolean' && (
                <CompactPlaybackToggle
                  isPlaying={isPlaying}
                  speedLabel={speedLabel}
                  onTogglePlay={onTogglePlay}
                  testId="hud-sheet-play-toggle"
                />
              )}
              <button
                type="button"
                data-sheet-action="true"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSidePanelSnap();
                }}
                aria-label={isCollapsed ? `Expand ${title}` : `Collapse ${title}`}
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 cursor-pointer"
              >
                {isCollapsed ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              {onCloseActive && (
                <button
                  type="button"
                  data-sheet-close="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseActive();
                  }}
                  aria-label={closeLabel}
                  className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Body */}
          {!isCollapsed && (
            <div
              ref={scrollBodyRef}
              data-hud-sheet-body="true"
              style={{ height: `${sidePanelBodyHeightPx}px` }}
              className="w-full shrink-0 overflow-y-auto overflow-x-hidden orrery-scroll"
            >
              <div ref={contentMeasureRef} data-hud-sheet-content="true" className="w-full">
                {children}
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div
      aria-hidden={zenMode}
      data-testid="hud-bottom-sheet-region"
      data-hud-sheet-layout="bottom-sheet"
      data-hud-sheet-snap={snap}
      style={{
        top: 'var(--hud-top, 128px)',
        bottom: 'var(--hud-bottom, 68px)',
        maxHeight: 'calc(100dvh - var(--hud-top, 128px) - var(--hud-bottom, 68px))',
        paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(12px, env(safe-area-inset-right, 0px))',
      }}
      className={`pointer-events-none fixed left-0 right-0 z-[35] overflow-hidden flex flex-col justify-end zen-hud-layer ${
        zenMode ? 'zen-hud-hidden zen-hud-offset-bottom' : 'zen-hud-visible'
      }`}
    >
      <div
        style={
          dragState.active
            ? { transform: `translate3d(0, ${dragTranslateYPx.toFixed(1)}px, 0)` }
            : undefined
        }
        className={`w-full flex flex-col justify-end hud-sheet-surface ${
          dragState.active ? 'hud-sheet-surface-dragging' : ''
        }`}
      >
        {/* Title chips row directly above the sheet for shrunk panels */}
        {hasChips && (
          <div
            role="region"
            aria-label="Collapsed panels"
            className="pointer-events-auto flex items-center gap-1.5 px-2.5 pb-1.5 overflow-x-auto orrery-nav-scroll-hidden hud-sheet-chip-row"
          >
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onSelect}
                className="glass-chip hud-panel-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-700/90 bg-[#0a0f1c]/98 hover:border-cyan-400/65 text-[11px] font-medium text-slate-100 shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: chip.accentColor ?? '#22d3ee' }}
                />
                <span className="truncate max-w-[160px]">{chip.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Full-width rounded-top Bottom Sheet (height-positioned at rest; translate3d only during drag) */}
        <section
          aria-label={`${title} mobile sheet`}
          data-testid="hud-bottom-sheet"
          data-label-keepout="true"
          style={{
            height: `${dragState.active ? heights.full : targetSheetHeight}px`,
            maxHeight: hasChips ? `calc(100% - ${CHIP_BAR_HEIGHT_PX}px)` : '100%',
          }}
          className={`hud-sheet-backing ${
            dragState.active ? '' : 'hud-sheet-height-anim'
          } @container pointer-events-auto w-full flex flex-col rounded-t-2xl border-t border-x border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-[0_-14px_36px_-10px_rgba(2,6,23,0.88)] overflow-hidden`}
        >
          {/* Drag Handle & 1-line Title Bar */}
          <div
            role="button"
            tabIndex={0}
            aria-label={`${title} — ${snapLabel} (tap or drag)`}
            aria-expanded={snap !== 'collapsed'}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishDrag(e, false)}
            onPointerCancel={(e) => finishDrag(e, true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onChangeSnap(resolveNextSnapOnTitleTap(snap));
              }
            }}
            style={{ height: `${HUD_SHEET_COLLAPSED_HEIGHT_PX}px` }}
            className="touch-none select-none shrink-0 flex flex-col justify-center px-3.5 border-b border-slate-800/90 bg-[#070b14]/98 cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/60"
          >
            <div className="flex justify-center pt-1 pb-0.5">
              <span
                aria-hidden="true"
                className="w-9 h-1 rounded-full bg-slate-500/80"
              />
            </div>
            <div className="flex items-center justify-between gap-2 min-w-0 pb-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: accentColor }}
                />
                <span className="font-display text-xs font-semibold text-white leading-snug truncate">
                  {title}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {showPlaybackControls && onTogglePlay && typeof isPlaying === 'boolean' && (
                  <CompactPlaybackToggle
                    isPlaying={isPlaying}
                    speedLabel={speedLabel}
                    onTogglePlay={onTogglePlay}
                    testId="hud-sheet-play-toggle"
                  />
                )}
                <span className="inline-flex items-center text-slate-400">
                  {snap === 'full' ? (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </span>
                {onCloseActive && (
                  <button
                    type="button"
                    data-sheet-close="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseActive();
                    }}
                    aria-label={closeLabel}
                    className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Scrollable Body */}
          <div
            ref={scrollBodyRef}
            data-hud-sheet-body="true"
            aria-hidden={snap === 'collapsed'}
            inert={snap === 'collapsed' ? true : undefined}
            style={{
              height: `${dragState.active ? Math.max(0, heights.full - HUD_SHEET_COLLAPSED_HEIGHT_PX) : targetBodyHeight}px`,
            }}
            className={`w-full shrink-0 overflow-y-auto overflow-x-hidden orrery-scroll ${
              dragState.active ? '' : 'hud-sheet-height-anim'
            }`}
          >
            <div ref={contentMeasureRef} data-hud-sheet-content="true" className="w-full">
              {children}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
