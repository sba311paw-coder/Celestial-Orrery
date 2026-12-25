import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, X } from 'lucide-react';
import {
  computeHudSheetHeights,
  computeHudSheetTranslateYPx,
  computeScrollStepPx,
  computeScrollThumbMetrics,
  getHudPanelTransitionMs,
  getScrollCue,
  getSnapHeightPx,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
  HudSheetSnap,
  resolveNextSnapOnDrag,
  resolveNextSnapOnTitleTap,
  SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX,
  SCROLL_CUE_MORE_BOTTOM_OFFSET_PX,
  SCROLL_CUE_MORE_BOTTOM_PAD_PX,
  SCROLL_CUE_MORE_BUTTON_HEIGHT_PX,
  SCROLL_CUE_MORE_RIGHT_OFFSET_PX,
  SCROLL_CUE_PEEK_DISTANCE_PX,
  SCROLL_CUE_PEEK_DURATION_MS,
  SCROLL_CUE_THRESHOLD_PX,
  SCROLL_CUE_TOP_FADE_HEIGHT_PX,
  SCROLL_CUE_TOP_PAD_PX,
  SCROLL_THUMB_COLOR,
  SCROLL_TRACK_COLOR,
  SCROLL_TRACK_RIGHT_OFFSET_PX,
  SCROLL_TRACK_WIDTH_PX,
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

const TAP_THRESHOLD_PX = 6;

let hasPeekedScrollThisSession = false;

export function hasScrollPeekPlayedThisSession(): boolean {
  return hasPeekedScrollThisSession;
}

export function resetScrollPeekSessionForTests(): void {
  hasPeekedScrollThisSession = false;
}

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
    viewportHeightPx - hudTopPx - hudBottomPx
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
  const peekCancelRef = useRef<(() => void) | null>(null);
  const isPeekingRef = useRef(false);
  const [measuredContentPx, setMeasuredContentPx] = useState<number>(0);
  const [hasUserScrolled, setHasUserScrolled] = useState<boolean>(false);
  const [scrollMetrics, setScrollMetrics] = useState<{
    scrollTop: number;
    clientHeight: number;
    scrollHeight: number;
  }>({ scrollTop: 0, clientHeight: 0, scrollHeight: 0 });

  const prevTitleRef = useRef<string>(title);

  const syncScrollMetrics = useCallback(() => {
    const el = scrollBodyRef.current;
    if (!el) return;
    const nextTop = Math.round(el.scrollTop || 0);
    const nextClient = Math.round(el.clientHeight || 0);
    const nextScroll = Math.round(el.scrollHeight || 0);
    setScrollMetrics((prev) =>
      prev.scrollTop === nextTop &&
      prev.clientHeight === nextClient &&
      prev.scrollHeight === nextScroll
        ? prev
        : { scrollTop: nextTop, clientHeight: nextClient, scrollHeight: nextScroll }
    );
  }, []);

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
      syncScrollMetrics();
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
    if (scrollBodyRef.current) {
      observer.observe(scrollBodyRef.current);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [title, children, isSidePanel, snap, viewportHeightPx, hudTopPx, hudBottomPx, syncScrollMetrics]);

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
  const sidePanelSheetHeightPx = Math.max(
    HUD_SHEET_COLLAPSED_HEIGHT_PX,
    Math.round(viewportHeightPx - hudTopPx - hudBottomPx)
  );
  const sidePanelBodyHeightPx = Math.max(
    0,
    sidePanelSheetHeightPx - HUD_SHEET_COLLAPSED_HEIGHT_PX
  );

  // Keep transitionMs referenced for parity with reduced-motion contract
  const _transitionMs = getHudPanelTransitionMs(reducedMotion);
  void _transitionMs;

  const cancelScrollPeek = useCallback(() => {
    if (peekCancelRef.current) {
      peekCancelRef.current();
      peekCancelRef.current = null;
    }
  }, []);

  // Reset scroll position and corner cue dismissal when opening another card
  useEffect(() => {
    cancelScrollPeek();
    setHasUserScrolled(false);
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
    syncScrollMetrics();
  }, [title, cancelScrollPeek, syncScrollMetrics]);

  // One-time gentle 24 px scroll peek on the first overflowing card open this session
  useEffect(() => {
    if (
      hasPeekedScrollThisSession ||
      reducedMotion ||
      snap === 'collapsed'
    ) {
      return;
    }
    const el = scrollBodyRef.current;
    if (!el) return;
    let rafId = 0;
    let startRafId = 0;
    let cancelled = false;

    const cleanup = () => {
      cancelled = true;
      isPeekingRef.current = false;
      if (startRafId) cancelAnimationFrame(startRafId);
      if (rafId) cancelAnimationFrame(rafId);
      el.removeEventListener('touchstart', cleanup);
      el.removeEventListener('pointerdown', cleanup);
      el.removeEventListener('wheel', cleanup);
    };

    startRafId = requestAnimationFrame(() => {
      if (cancelled) return;
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll <= SCROLL_CUE_THRESHOLD_PX || el.scrollTop > 1) {
        cleanup();
        return;
      }
      hasPeekedScrollThisSession = true;
      isPeekingRef.current = true;
      const peekPx = Math.min(SCROLL_CUE_PEEK_DISTANCE_PX, maxScroll);
      const startTime = performance.now();
      const halfMs = SCROLL_CUE_PEEK_DURATION_MS / 2;

      el.addEventListener('touchstart', cleanup, { passive: true });
      el.addEventListener('pointerdown', cleanup, { passive: true });
      el.addEventListener('wheel', cleanup, { passive: true });
      peekCancelRef.current = cleanup;

      const step = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startTime;
        if (elapsed >= SCROLL_CUE_PEEK_DURATION_MS) {
          el.scrollTop = 0;
          isPeekingRef.current = false;
          syncScrollMetrics();
          cleanup();
          peekCancelRef.current = null;
          return;
        }
        const phase =
          elapsed <= halfMs
            ? elapsed / halfMs
            : 1 - (elapsed - halfMs) / halfMs;
        const eased = 0.5 - 0.5 * Math.cos(phase * Math.PI);
        el.scrollTop = Math.round(peekPx * eased);
        syncScrollMetrics();
        rafId = requestAnimationFrame(step);
      };
      rafId = requestAnimationFrame(step);
    });

    return () => {
      cleanup();
      if (peekCancelRef.current === cleanup) {
        peekCancelRef.current = null;
      }
    };
  }, [title, snap, reducedMotion, measuredContentPx, syncScrollMetrics]);

  const scrollCue = getScrollCue({ ...scrollMetrics, hasUserScrolled });
  const thumbMetrics = computeScrollThumbMetrics(scrollMetrics);

  const handleBodyScroll = useCallback(() => {
    const el = scrollBodyRef.current;
    if (el && !isPeekingRef.current && el.scrollTop > 1) {
      setHasUserScrolled(true);
    }
    syncScrollMetrics();
  }, [syncScrollMetrics]);

  const handleMoreBelowClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      cancelScrollPeek();
      setHasUserScrolled(true);
      const el = scrollBodyRef.current;
      if (!el) return;
      const stepPx = computeScrollStepPx(el.clientHeight);
      if (typeof el.scrollBy === 'function') {
        el.scrollBy({ top: stepPx, behavior: reducedMotion ? 'auto' : 'smooth' });
      } else {
        el.scrollTop += stepPx;
      }
      syncScrollMetrics();
    },
    [cancelScrollPeek, reducedMotion, syncScrollMetrics]
  );

  const reachesScreenBottom = hudBottomPx <= 0;
  const moreBelowBottomCss = reachesScreenBottom
    ? `calc(${SCROLL_CUE_MORE_BOTTOM_OFFSET_PX}px + env(safe-area-inset-bottom, 0px))`
    : `${SCROLL_CUE_MORE_BOTTOM_OFFSET_PX}px`;
  const scrollBodyBottomPadCss = scrollCue.showMoreButton
    ? reachesScreenBottom
      ? `calc(${SCROLL_CUE_MORE_BOTTOM_PAD_PX}px + env(safe-area-inset-bottom, 0px))`
      : `${SCROLL_CUE_MORE_BOTTOM_PAD_PX}px`
    : reachesScreenBottom
      ? 'env(safe-area-inset-bottom, 0px)'
      : undefined;

  const renderChipRow = () =>
    hasChips ? (
      <div
        role="region"
        aria-label="Collapsed panels"
        className="flex items-center gap-1.5 px-3 pb-1.5 overflow-x-auto orrery-nav-scroll-hidden hud-sheet-chip-row border-b border-slate-800/70"
      >
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={chip.onSelect}
            className="glass-chip hud-panel-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-700/90 bg-[#0a0f1c]/98 hover:border-cyan-400/65 text-[11px] font-medium text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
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
    ) : null;

  const renderScrollOverlays = (visible: boolean) => {
    if (!visible) return null;
    return (
      <>
        {scrollCue.showTopFade && (
          <div
            data-testid="hud-sheet-scroll-fade-top"
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 z-10"
            style={{
              height: `${SCROLL_CUE_TOP_FADE_HEIGHT_PX}px`,
              background: 'linear-gradient(to bottom, rgba(10, 15, 28, 0.72), transparent)',
            }}
          />
        )}
        {scrollCue.showBottomFade && (
          <div
            data-testid="hud-sheet-scroll-fade-bottom"
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 inset-x-0 z-10"
            style={{
              height: reachesScreenBottom
                ? `calc(${SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX}px + env(safe-area-inset-bottom, 0px))`
                : `${SCROLL_CUE_BOTTOM_FADE_HEIGHT_PX}px`,
              background: 'linear-gradient(to top, rgba(10, 15, 28, 0.72), transparent)',
            }}
          />
        )}
        {scrollCue.showMoreButton && (
          <div
            data-testid="hud-sheet-more-below-wrap"
            className="pointer-events-none absolute z-20"
            style={{
              bottom: moreBelowBottomCss,
              right: `${SCROLL_CUE_MORE_RIGHT_OFFSET_PX}px`,
            }}
          >
            <button
              type="button"
              data-testid="hud-sheet-more-below"
              onClick={handleMoreBelowClick}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="More below"
              style={{
                width: `${SCROLL_CUE_MORE_BUTTON_HEIGHT_PX}px`,
                height: `${SCROLL_CUE_MORE_BUTTON_HEIGHT_PX}px`,
                backgroundColor: '#0a0f1c',
              }}
              className="pointer-events-auto inline-flex items-center justify-center w-[44px] h-[44px] min-h-[44px] min-w-[44px] rounded-full border border-teal-400/75 ring-1 ring-teal-400/30 text-teal-300 hover:text-teal-200 hover:border-teal-300 shadow-lg cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/80"
            >
              <ChevronDown className="w-5 h-5 text-teal-400 shrink-0" aria-hidden="true" />
            </button>
          </div>
        )}
        {thumbMetrics.visible && (
          <div
            data-testid="hud-sheet-scroll-track"
            aria-hidden="true"
            className="pointer-events-none absolute top-2 z-10 rounded-full overflow-hidden"
            style={{
              right: `${SCROLL_TRACK_RIGHT_OFFSET_PX}px`,
              bottom: reachesScreenBottom ? 'calc(8px + env(safe-area-inset-bottom, 0px))' : '8px',
              width: `${SCROLL_TRACK_WIDTH_PX}px`,
              backgroundColor: SCROLL_TRACK_COLOR,
            }}
          >
            <div
              data-testid="hud-sheet-scroll-thumb"
              className="absolute left-0 right-0 rounded-full"
              style={{
                top: `${thumbMetrics.thumbTopPct.toFixed(2)}%`,
                height: `${thumbMetrics.thumbHeightPct.toFixed(2)}%`,
                backgroundColor: SCROLL_THUMB_COLOR,
              }}
            />
          </div>
        )}
      </>
    );
  };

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
    const bottomCss = reachesScreenBottom ? '0px' : 'var(--hud-bottom, 44px)';
    return (
      <div
        ref={sideRegionRef}
        aria-hidden={zenMode}
        data-testid="hud-bottom-sheet-region"
        data-hud-sheet-layout="side-panel"
        data-hud-sheet-snap={snap}
        style={{
          top: 'var(--hud-top, 44px)',
          bottom: bottomCss,
          right: 'max(12px, env(safe-area-inset-right, 0px))',
          width: `${sidePanelWidthPx}px`,
          maxHeight: `calc(100dvh - var(--hud-top, 44px) - ${bottomCss})`,
        }}
        className={`pointer-events-none fixed z-[35] flex flex-col ${
          isCollapsed ? 'justify-end' : 'justify-start'
        } overflow-hidden zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-right' : 'zen-hud-visible'
        }`}
      >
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
                  maxHeight: '100%',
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

          {/* Scrollable Body (chips live inside right under the title so nothing floats above) */}
          {!isCollapsed && (
            <div className="relative flex-1 min-h-0 w-full">
              <div
                ref={scrollBodyRef}
                data-hud-sheet-body="true"
                onScroll={handleBodyScroll}
                style={{
                  height: `${sidePanelBodyHeightPx}px`,
                  maxHeight: '100%',
                  paddingTop: `${SCROLL_CUE_TOP_PAD_PX}px`,
                  paddingBottom: scrollBodyBottomPadCss,
                }}
                className="w-full overflow-y-auto overflow-x-hidden orrery-nav-scroll-hidden"
              >
                <div ref={contentMeasureRef} data-hud-sheet-content="true" className="w-full">
                  {renderChipRow()}
                  {children}
                </div>
              </div>
              {renderScrollOverlays(true)}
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
        {/* Full-width rounded-top Bottom Sheet (chips live inside under title so nothing floats over 26f17 pills) */}
        <section
          aria-label={`${title} mobile sheet`}
          data-testid="hud-bottom-sheet"
          data-label-keepout="true"
          style={{
            height: `${dragState.active ? heights.full : targetSheetHeight}px`,
            maxHeight: '100%',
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
                <button
                  type="button"
                  data-sheet-action="true"
                  data-testid="hud-sheet-fold-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onChangeSnap(snap === 'half' || snap === 'full' ? 'collapsed' : 'half');
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  aria-label={snap === 'half' || snap === 'full' ? 'Fold card' : 'Open card'}
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
                >
                  {snap === 'half' || snap === 'full' ? (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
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
            className={`relative flex-1 min-h-0 w-full ${
              dragState.active ? '' : 'hud-sheet-height-anim'
            }`}
          >
            <div
              ref={scrollBodyRef}
              data-hud-sheet-body="true"
              onScroll={handleBodyScroll}
              aria-hidden={snap === 'collapsed'}
              inert={snap === 'collapsed' ? true : undefined}
              style={{
                height: `${dragState.active ? Math.max(0, heights.full - HUD_SHEET_COLLAPSED_HEIGHT_PX) : targetBodyHeight}px`,
                maxHeight: '100%',
                paddingTop: `${SCROLL_CUE_TOP_PAD_PX}px`,
                paddingBottom: scrollBodyBottomPadCss,
              }}
              className={`w-full overflow-y-auto overflow-x-hidden orrery-nav-scroll-hidden ${
                dragState.active ? '' : 'hud-sheet-height-anim'
              }`}
            >
              <div ref={contentMeasureRef} data-hud-sheet-content="true" className="w-full">
                {renderChipRow()}
                {children}
              </div>
            </div>
            {renderScrollOverlays(snap !== 'collapsed')}
          </div>
        </section>
      </div>
    </div>
  );
};
