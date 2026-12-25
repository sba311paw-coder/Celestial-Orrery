import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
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
import { appSheetHeights, appSheetLiveHeight, appSideSheetTop, isAppPhone } from '../native/appPhone';
import { crumb } from '../native/crashBreadcrumbs';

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
  viewportHeightPx: number;
  hudTopPx: number;
  hudBottomPx: number;
  reducedMotion: boolean;
  chips: HudPanelChipItem[];
  onCloseActive?: () => void;
  closeLabel?: string;
  zenMode?: boolean;
  /** iPhone app in landscape: a right-hand sheet instead of the bottom sheet. */
  side?: boolean;
  sideWidthPx?: number;
  children: React.ReactNode;
}

const CHIP_BAR_HEIGHT_PX = 38;

function readTopRowBottomPx(): number {
  if (typeof document === 'undefined') return 0;
  return document.querySelector('[data-app-top-row]')?.getBoundingClientRect().bottom ?? 0;
}

function readBarHeightPx(fallback: number): number {
  if (typeof document === 'undefined') return fallback;
  const v = parseFloat(document.documentElement.style.getPropertyValue('--hud-ticker-height'));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
const TAP_THRESHOLD_PX = 6;

export const HudBottomSheet: React.FC<HudBottomSheetProps> = ({
  title,
  accentColor = '#22d3ee',
  snap,
  onChangeSnap,
  viewportHeightPx,
  hudTopPx,
  hudBottomPx,
  reducedMotion,
  chips,
  onCloseActive,
  closeLabel = 'Close panel',
  zenMode = false,
  side = false,
  sideWidthPx = 380,
  children,
}) => {
  const hasChips = chips.length > 0;
  const minFree = viewportHeightPx < 500 ? 96 : 140;
  const availableFreeHeight = Math.max(
    minFree,
    viewportHeightPx - hudTopPx - hudBottomPx - (hasChips ? CHIP_BAR_HEIGHT_PX : 0)
  );
  const appPhone = isAppPhone();
  const appPortrait = appPhone && !side;
  // App phone: the bar under the card is the slim Pause/Alerts bar, not the hidden controls dock.
  const barBottomPx = appPhone ? readBarHeightPx(hudBottomPx) : hudBottomPx;
  const bottomEdge = appPhone
    ? 'var(--hud-ticker-height, 36px)'
    : 'calc(var(--hud-bottom, 68px) + env(safe-area-inset-bottom, 0px))';
  const heights = appPortrait
    ? appSheetHeights(viewportHeightPx, hudTopPx, barBottomPx)
    : computeHudSheetHeights(availableFreeHeight + hudTopPx + hudBottomPx, hudTopPx, hudBottomPx);

  // App phone: the first card always opens as the 30% peek, never expanded. A card that mounts
  // already expanded is brought back to the peek before the first paint, so swipe-down works at once.
  const appPortraitRef = useRef(appPortrait);
  useLayoutEffect(() => {
    if (appPortraitRef.current && snap !== 'half') onChangeSnap('half');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const transitionMs = getHudPanelTransitionMs(reducedMotion);

  // Settle scrollable body height so scrollbars & bottom padding align with both half & full snaps
  const [settledBodyHeight, setSettledBodyHeight] = useState<number>(() =>
    Math.max(0, getSnapHeightPx(snap, heights) - HUD_SHEET_COLLAPSED_HEIGHT_PX)
  );

  const targetSheetHeight = getSnapHeightPx(snap, heights);
  // App phone portrait: the card is given its real height instead of a full-height card slid down
  // with a CSS transform, so what shows can never be taller than the snap says (peek = 'half').
  const appLiveHeight = appSheetLiveHeight(
    targetSheetHeight,
    dragState.active ? dragState.deltaY : 0,
    heights
  );
  const targetBodyHeight = Math.max(0, targetSheetHeight - HUD_SHEET_COLLAPSED_HEIGHT_PX);

  useEffect(() => {
    if (transitionMs === 0 || targetBodyHeight >= settledBodyHeight) {
      setSettledBodyHeight(targetBodyHeight);
      return;
    }
    const timer = window.setTimeout(() => {
      setSettledBodyHeight(targetBodyHeight);
    }, transitionMs);
    return () => window.clearTimeout(timer);
  }, [targetBodyHeight, settledBodyHeight, transitionMs]);

  // Reset scroll to top when switching active panel title
  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [title]);

  const translateYPx = appPortrait
    ? 0
    : computeHudSheetTranslateYPx(snap, heights, dragState.active ? dragState.deltaY : 0);

  // Evidence for the first card: what the sheet thinks, and what the browser actually laid out.
  useEffect(() => {
    if (!appPhone) return;
    const measure = (when: string) => {
      const section = document.querySelector('[data-testid="hud-bottom-sheet"]');
      crumb('sheet-layout', {
        when,
        snap,
        side,
        full: heights.full,
        half: heights.half,
        shownPx: Math.round(section?.getBoundingClientRect().height ?? -1),
        vh: viewportHeightPx,
      });
    };
    measure('mount');
    const id = window.setTimeout(() => measure('+400ms'), 400);
    return () => window.clearTimeout(id);
    // Once per card, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Do not hijack taps on the explicit close button
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-sheet-close="true"]')) return;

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
      onChangeSnap(nextSnapOnTap(p.startSnap));
      return;
    }

    const nextSnap = resolveNextSnapOnDrag(p.startSnap, totalDeltaY, p.velocityY, heights);
    onChangeSnap(nextSnap);
  };

  // App phone: the header toggles between the peek and the expanded card.
  const nextSnapOnTap = (current: HudSheetSnap): HudSheetSnap =>
    appPortrait ? (current === 'half' ? 'full' : 'half') : resolveNextSnapOnTitleTap(current);

  const snapLabel =
    snap === 'collapsed' ? 'Expand panel' : snap === 'half' ? 'Expand full height' : 'Collapse panel';

  if (side) {
    return (
      <div
        aria-hidden={zenMode}
        data-hud-side-sheet="true"
        style={{
          top: appPhone
            ? `${appSideSheetTop(readTopRowBottomPx(), hudTopPx)}px`
            : 'var(--hud-top, 128px)',
          bottom: bottomEdge,
          right: 'env(safe-area-inset-right, 0px)',
          width: `${sideWidthPx}px`,
        }}
        className={`pointer-events-none fixed z-20 flex flex-col zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-bottom' : 'zen-hud-visible'
        }`}
      >
        <section
          aria-label={`${title} side sheet`}
          className="@container pointer-events-auto flex flex-col min-h-0 h-full rounded-l-2xl border-y border-l border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-[-14px_0_36px_-10px_rgba(2,6,23,0.88)] overflow-hidden"
        >
          <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 bg-[#070b14]/98">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: accentColor }}
              />
              <span className="font-display text-xs font-semibold text-white truncate">{title}</span>
            </div>
            {onCloseActive && (
              <button
                type="button"
                onClick={onCloseActive}
                aria-label={closeLabel}
                className="hud-touch-target p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden orrery-scroll">
            {children}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div
      aria-hidden={zenMode}
      data-testid="hud-bottom-sheet-region"
      data-hud-sheet-snap={snap}
      style={{
        top: 'var(--hud-top, 128px)',
        bottom: bottomEdge,
        maxHeight: appPhone
          ? 'calc(100dvh - var(--hud-top, 128px) - var(--hud-ticker-height, 36px))'
          : 'calc(100dvh - var(--hud-top, 128px) - var(--hud-bottom, 68px) - env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)',
      }}
      className={`pointer-events-none fixed left-0 right-0 z-20 overflow-hidden flex flex-col justify-end zen-hud-layer ${
        zenMode ? 'zen-hud-hidden zen-hud-offset-bottom' : 'zen-hud-visible'
      }`}
    >
      <div
        style={{
          transform: `translate3d(0, ${translateYPx.toFixed(1)}px, 0)`,
        }}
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
                className="hud-panel-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-700/90 bg-[#0a0f1c]/98 hover:border-cyan-400/65 text-[11px] font-medium text-slate-100 shadow-lg whitespace-nowrap shrink-0 cursor-pointer"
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

        {/* Full-width rounded-top Bottom Sheet */}
        <section
          aria-label={`${title} mobile sheet`}
          data-testid="hud-bottom-sheet"
          style={{
            height: `${appPortrait ? appLiveHeight : heights.full}px`,
            maxHeight: hasChips ? `calc(100% - ${CHIP_BAR_HEIGHT_PX}px)` : '100%',
          }}
          className="@container pointer-events-auto w-full flex flex-col rounded-t-2xl border-t border-x border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-[0_-14px_36px_-10px_rgba(2,6,23,0.88)] overflow-hidden"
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
                onChangeSnap(nextSnapOnTap(snap));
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
                <span className="font-display text-xs font-semibold text-white truncate">
                  {title}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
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
            aria-hidden={snap === 'collapsed'}
            inert={snap === 'collapsed' ? true : undefined}
            style={{
              height: `${
                appPortrait
                  ? Math.max(0, appLiveHeight - HUD_SHEET_COLLAPSED_HEIGHT_PX)
                  : dragState.active
                    ? Math.max(0, heights.full - HUD_SHEET_COLLAPSED_HEIGHT_PX)
                    : settledBodyHeight
              }px`,
            }}
            className="w-full overflow-y-auto overflow-x-hidden orrery-scroll"
          >
            {children}
          </div>
        </section>
      </div>
    </div>
  );
};
