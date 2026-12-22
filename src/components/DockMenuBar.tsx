import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Compass,
  Navigation,
  Orbit,
  Pause,
  Play,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CAMERA_EASING_PRESETS,
  CameraEasingId,
  CameraEasingPreset,
  SpringDerivedMetrics,
  SpringPhysicsParams,
} from '../data/cameraEasing';
import {
  FastTravelTransitState,
  formatFastTravelDistanceAU,
  formatFastTravelPeriod,
} from '../data/fastTravel';
import {
  buildGoToMenuItems,
  DOCK_MENU_BAR_SIZING,
  filterGoToMenuItems,
  GoToMenuItem,
} from '../data/goToMenu';
import { HabitabilityTier } from '../data/habitability';
import { formatLightYears } from '../data/starClusterCatalog';
import { StarSystemData } from '../data/systems';
import { isTrueTapOutside } from '../utils/tapGesture';

export const GO_TO_MENU_ID = 'dock-goto-menu';

export interface DockMenuBarProps {
  system: StarSystemData;
  systems: StarSystemData[];
  focusedBodyId: string | null;
  galaxyView: boolean;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onResetOverview: () => void;
  onFocusSun?: () => void;
  onSelectBody: (bodyId: string) => void;
  onFastTravel: (systemId: string, planetId: string | null) => void;
  onToggleGalaxyView: () => void;
  fastTravelTransit: FastTravelTransitState | null;
  discoveryMode: boolean;
  discoveryMatchIds?: Record<string, HabitabilityTier>;
  dockCollapsed: boolean;
  // Travel settings (moved inside collapsed disclosure at bottom of Go to menu)
  cameraEasingCurve: CameraEasingId;
  isCameraSpringCustomized: boolean;
  activeEasingPreset: CameraEasingPreset;
  effectiveCameraSpring: SpringPhysicsParams;
  activeEasingSpringMetrics: SpringDerivedMetrics;
  activeEasingSparklinePath: string;
  springRegimeLabel: string;
  showTrajectoryParticles: boolean;
  onToggleTrajectoryParticles: () => void;
  onSelectEasingPreset: (presetId: CameraEasingId) => void;
  onOpenCameraSpring: () => void;
  onBeforeOpenMenu?: () => void;
  onMenuOpenChange?: (open: boolean) => void;
}

function readIsMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 640;
}

export const DockMenuBar: React.FC<DockMenuBarProps> = ({
  system,
  systems,
  focusedBodyId,
  galaxyView,
  isPlaying,
  onTogglePlay,
  onResetOverview,
  onFocusSun,
  onSelectBody,
  onFastTravel,
  onToggleGalaxyView,
  fastTravelTransit,
  discoveryMode,
  discoveryMatchIds,
  dockCollapsed,
  cameraEasingCurve,
  isCameraSpringCustomized,
  activeEasingPreset,
  effectiveCameraSpring,
  activeEasingSpringMetrics,
  activeEasingSparklinePath,
  springRegimeLabel,
  showTrajectoryParticles,
  onToggleTrajectoryParticles,
  onSelectEasingPreset,
  onOpenCameraSpring,
  onBeforeOpenMenu,
  onMenuOpenChange,
}) => {
  const [open, setOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [travelSettingsOpen, setTravelSettingsOpen] = useState(false);
  const [isMobileSheet, setIsMobileSheet] = useState<boolean>(readIsMobileViewport);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties | undefined>(undefined);

  const goToBtnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRestoreRef = useRef(false);

  // Outside tap gesture state (reusing isTrueTapOutside so drags/pinches don't close)
  const tapStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    downX: number;
    downY: number;
    downTimeMs: number;
    maxMovePx: number;
    activeTouches: Set<number>;
    hadMultiTouch: boolean;
    lastPinchEndMs: number;
  }>({
    active: false,
    pointerId: null,
    downX: 0,
    downY: 0,
    downTimeMs: 0,
    maxMovePx: 0,
    activeTouches: new Set<number>(),
    hadMultiTouch: false,
    lastPinchEndMs: -Infinity,
  });

  const fullMenuData = useMemo(
    () =>
      buildGoToMenuItems(systems, system.id, {
        focusedBodyId,
        galaxyView,
        discoveryMode,
        discoveryMatchIds,
      }),
    [systems, system.id, focusedBodyId, galaxyView, discoveryMode, discoveryMatchIds]
  );

  const showFilter = fullMenuData.totalCount > DOCK_MENU_BAR_SIZING.filterThreshold;

  const visibleMenuData = useMemo(
    () => (showFilter ? filterGoToMenuItems(fullMenuData, filterQuery) : fullMenuData),
    [fullMenuData, filterQuery, showFilter]
  );

  const setMenuOpen = useCallback(
    (next: boolean, restoreFocus = false) => {
      pendingFocusRestoreRef.current = restoreFocus;
      setOpen(next);
      onMenuOpenChange?.(next);
      if (!next) {
        setFilterQuery('');
        setTravelSettingsOpen(false);
      }
    },
    [onMenuOpenChange]
  );

  const openMenu = useCallback(() => {
    onBeforeOpenMenu?.();
    setIsMobileSheet(readIsMobileViewport());
    setMenuOpen(true, false);
  }, [onBeforeOpenMenu, setMenuOpen]);

  const closeMenu = useCallback(
    (restoreFocus = true) => {
      setMenuOpen(false, restoreFocus);
    },
    [setMenuOpen]
  );

  // Restore focus to Go to button after explicit close / selection
  useEffect(() => {
    if (!open && pendingFocusRestoreRef.current) {
      pendingFocusRestoreRef.current = false;
      goToBtnRef.current?.focus();
    }
  }, [open]);

  // Close menu if the dock collapses
  useEffect(() => {
    if (dockCollapsed && open) {
      setMenuOpen(false, false);
    }
  }, [dockCollapsed, open, setMenuOpen]);

  // Track viewport width to switch between bottom sheet (<640px) and popover (>=640px)
  const updatePopoverPosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const mobile = window.innerWidth < 640;
    setIsMobileSheet(mobile);
    if (mobile) {
      setPopoverStyle(undefined);
      return;
    }
    const btn = goToBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 320;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - menuWidth - 12);
    const bottom = Math.max(12, window.innerHeight - rect.top + 8);
    setPopoverStyle({
      left: `${Math.round(left)}px`,
      bottom: `${Math.round(bottom)}px`,
      width: `${menuWidth}px`,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [open, updatePopoverPosition]);

  const getFocusableMenuItems = useCallback((): HTMLElement[] => {
    const root = menuRef.current;
    if (!root) return [];
    return Array.from(
      root.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')
    ).filter((el) => !el.hasAttribute('disabled'));
  }, []);

  // Focus filter input (if shown) or first item on open
  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      if (showFilter && filterInputRef.current) {
        filterInputRef.current.focus();
      } else {
        const items = getFocusableMenuItems();
        items[0]?.focus();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, showFilter, getFocusableMenuItems]);

  // Outside dismissal using isTrueTapOutside so orbiting/pinching the 3D scene doesn't close
  useEffect(() => {
    if (!open) return;
    const state = tapStateRef.current;
    state.active = false;
    state.pointerId = null;
    state.activeTouches.clear();
    state.hadMultiTouch = false;

    const isInsideMenuOrTrigger = (target: EventTarget | null): boolean => {
      const node = target as Node | null;
      if (!node) return false;
      return Boolean(
        menuRef.current?.contains(node) || goToBtnRef.current?.contains(node)
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        state.activeTouches.add(e.pointerId);
        if (state.activeTouches.size > 1) {
          state.hadMultiTouch = true;
          state.lastPinchEndMs = performance.now();
          state.active = false;
          return;
        }
      }
      if (isInsideMenuOrTrigger(e.target)) {
        state.active = false;
        return;
      }
      state.active = true;
      state.pointerId = e.pointerId;
      state.downX = e.clientX;
      state.downY = e.clientY;
      state.downTimeMs = performance.now();
      state.maxMovePx = 0;
      state.hadMultiTouch = state.activeTouches.size > 1;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!state.active || state.pointerId !== e.pointerId) return;
      const dist = Math.hypot(e.clientX - state.downX, e.clientY - state.downY);
      if (dist > state.maxMovePx) {
        state.maxMovePx = dist;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasMulti = state.hadMultiTouch || state.activeTouches.size > 1;
      state.activeTouches.delete(e.pointerId);
      if (wasMulti) {
        state.lastPinchEndMs = performance.now();
        if (state.activeTouches.size === 0) {
          state.hadMultiTouch = false;
        }
        state.active = false;
        return;
      }
      if (!state.active || state.pointerId !== e.pointerId) return;
      const nowMs = performance.now();
      const dist = Math.hypot(e.clientX - state.downX, e.clientY - state.downY);
      const movePx = Math.max(state.maxMovePx, dist);
      const durationMs = nowMs - state.downTimeMs;
      const msSincePinchEnd = nowMs - state.lastPinchEndMs;
      state.active = false;
      state.pointerId = null;

      if (
        !isInsideMenuOrTrigger(e.target) &&
        isTrueTapOutside({
          movePx,
          durationMs,
          activeTouchCount: state.activeTouches.size,
          hadMultiTouch: wasMulti,
          msSincePinchEnd,
        })
      ) {
        closeMenu(true);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      state.activeTouches.delete(e.pointerId);
      if (state.pointerId === e.pointerId) {
        state.active = false;
        state.pointerId = null;
      }
      if (state.activeTouches.size === 0) {
        state.hadMultiTouch = false;
      }
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', onPointerCancel, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', onPointerCancel, true);
    };
  }, [open, closeMenu]);

  // Global Escape handler while menu is open
  useEffect(() => {
    if (!open) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        closeMenu(true);
      }
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => window.removeEventListener('keydown', onWindowKeyDown, true);
  }, [open, closeMenu]);

  const handleSelectItem = useCallback(
    (item: GoToMenuItem) => {
      closeMenu(true);
      switch (item.kind) {
        case 'overview':
          onResetOverview();
          break;
        case 'star':
          if (system.id === 'solar' && onFocusSun) {
            onFocusSun();
          } else if (item.bodyId) {
            onSelectBody(item.bodyId);
          }
          break;
        case 'planet':
          if (item.systemId && item.bodyId) {
            onFastTravel(item.systemId, item.bodyId);
          }
          break;
        case 'system':
          if (item.systemId) {
            onFastTravel(item.systemId, null);
          }
          break;
        case 'galaxy':
          onToggleGalaxyView();
          break;
      }
    },
    [
      system.id,
      onResetOverview,
      onFocusSun,
      onSelectBody,
      onFastTravel,
      onToggleGalaxyView,
      closeMenu,
    ]
  );

  const handleMenuKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Tab') {
        // Tab leaves and closes naturally
        setMenuOpen(false, false);
        return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        closeMenu(true);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = getFocusableMenuItems();
        if (items.length === 0) return;
        const activeEl = document.activeElement as HTMLElement | null;
        const inFilter = activeEl === filterInputRef.current;
        const currentIndex = items.indexOf(activeEl as HTMLElement);

        e.preventDefault();
        if (e.key === 'ArrowDown') {
          if (inFilter || currentIndex === -1) {
            items[0].focus();
          } else {
            items[(currentIndex + 1) % items.length].focus();
          }
        } else {
          if (currentIndex <= 0 && showFilter && filterInputRef.current) {
            filterInputRef.current.focus();
          } else if (inFilter) {
            items[items.length - 1].focus();
          } else if (currentIndex === -1) {
            items[items.length - 1].focus();
          } else {
            items[(currentIndex - 1 + items.length) % items.length].focus();
          }
        }
        return;
      }
      if (e.key === 'Enter' && document.activeElement === filterInputRef.current) {
        const firstItem = visibleMenuData.allItems[0];
        if (firstItem) {
          e.preventDefault();
          handleSelectItem(firstItem);
        }
      }
    },
    [getFocusableMenuItems, showFilter, visibleMenuData.allItems, handleSelectItem, closeMenu, setMenuOpen]
  );

  const renderThisSystemRow = (item: GoToMenuItem) => {
    const isOverview = item.kind === 'overview';
    const matchTier = item.matchTier;
    const isDimmed = Boolean(item.isDimmed);

    const rowToneClass = item.isCurrent
      ? 'bg-sky-500/18 text-white'
      : matchTier === 'earth-like'
        ? 'bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20'
        : matchTier === 'hz-exomoon'
          ? 'bg-sky-500/10 text-sky-100 hover:bg-sky-500/20'
          : matchTier === 'hz-edge'
            ? 'bg-amber-500/10 text-amber-100 hover:bg-amber-500/20'
            : isDimmed
              ? 'text-slate-400 opacity-45 hover:opacity-90 hover:bg-slate-800/60 hover:text-white'
              : 'text-slate-100 hover:bg-slate-800/70 hover:text-white';

    return (
      <button
        key={item.key}
        type="button"
        role={item.role}
        aria-checked={item.role === 'menuitemradio' ? item.isCurrent : undefined}
        onClick={() => handleSelectItem(item)}
        className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70 ${rowToneClass}`}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {isOverview ? (
            <Compass
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                item.isCurrent ? 'text-cyan-300' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
          ) : (
            <span
              className="w-2.5 h-2.5 mt-1.5 rounded-full shrink-0 ring-1 ring-white/25"
              style={{ backgroundColor: item.swatchColor ?? '#94a3b8' }}
              aria-hidden="true"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="text-[13px] font-medium leading-snug whitespace-normal break-words">
                {item.label}
              </span>
              {matchTier && (
                <span
                  className={`font-mono-tabular text-[10px] font-semibold shrink-0 ${
                    matchTier === 'earth-like'
                      ? 'text-emerald-300'
                      : matchTier === 'hz-exomoon'
                        ? 'text-sky-300'
                        : 'text-amber-300'
                  }`}
                >
                  HZ
                </span>
              )}
            </div>
            {item.kind === 'planet' &&
              typeof item.semiMajorAxisAU === 'number' &&
              typeof item.orbitalPeriodDays === 'number' && (
                <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words font-mono-tabular">
                  {formatFastTravelDistanceAU(item.semiMajorAxisAU)} ·{' '}
                  {formatFastTravelPeriod(item.orbitalPeriodDays)}
                </div>
              )}
            {item.kind !== 'planet' && item.subtitle && (
              <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words">
                {item.subtitle}
              </div>
            )}
          </div>
        </div>
        {item.isCurrent && (
          <Check className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
        )}
      </button>
    );
  };

  const renderOtherSystemRow = (item: GoToMenuItem) => (
    <button
      key={item.key}
      type="button"
      role="menuitemradio"
      aria-checked={false}
      onClick={() => handleSelectItem(item)}
      className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left text-slate-100 hover:bg-slate-800/70 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <span
          className="w-2.5 h-2.5 mt-1.5 rounded-full shrink-0 ring-1 ring-white/25"
          style={{ backgroundColor: item.swatchColor ?? '#94a3b8' }}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium leading-snug whitespace-normal break-words">
            {item.label}
          </div>
          {item.subtitle && (
            <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words">
              {item.subtitle}
            </div>
          )}
        </div>
      </div>
      {typeof item.distanceLy === 'number' && (
        <span className="font-mono-tabular text-[11px] text-sky-300 shrink-0">
          {formatLightYears(item.distanceLy)}
        </span>
      )}
    </button>
  );

  const renderBeyondRow = (item: GoToMenuItem) => (
    <button
      key={item.key}
      type="button"
      role="menuitem"
      onClick={() => handleSelectItem(item)}
      className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400/70 ${
        item.isCurrent
          ? 'bg-violet-500/20 text-violet-100'
          : 'text-slate-100 hover:bg-slate-800/70 hover:text-white'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <Orbit
          className={`w-4 h-4 mt-0.5 shrink-0 ${
            item.isCurrent ? 'text-violet-300' : 'text-violet-400/85'
          }`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium leading-snug whitespace-normal break-words">
            {item.label}
          </div>
          {item.subtitle && (
            <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words">
              {item.subtitle}
            </div>
          )}
        </div>
      </div>
      {item.isCurrent && (
        <Check className="w-4 h-4 text-violet-300 shrink-0" aria-hidden="true" />
      )}
    </button>
  );

  const hasVisibleItems = visibleMenuData.allItems.length > 0;

  const menuPortal =
    open && !dockCollapsed && typeof document !== 'undefined'
      ? createPortal(
          <>
            {isMobileSheet && (
              <div
                aria-hidden="true"
                className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-[2px] hud-scrim-enter"
              />
            )}
            <div
              ref={menuRef}
              id={GO_TO_MENU_ID}
              role="menu"
              aria-label="Go to destination"
              onKeyDown={handleMenuKeyDown}
              style={
                isMobileSheet
                  ? { paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }
                  : popoverStyle
              }
              className={
                isMobileSheet
                  ? 'fixed inset-x-0 bottom-0 z-[91] max-h-[70dvh] rounded-t-2xl border-t border-x border-sky-400/40 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl flex flex-col overflow-hidden hud-sheet-enter'
                  : 'fixed z-[91] w-[320px] max-h-[60dvh] rounded-xl border border-sky-400/45 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl flex flex-col overflow-hidden hud-popover-up-enter'
              }
            >
              {isMobileSheet && (
                <div
                  aria-hidden="true"
                  className="w-10 h-1 rounded-full bg-slate-600/80 mx-auto mt-2 mb-1 shrink-0"
                />
              )}

              {/* Header */}
              <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Navigation className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                  <h2 className="font-display text-sm font-semibold text-white">Go to</h2>
                  {fastTravelTransit && (
                    <span className="text-[11px] font-medium text-sky-300 whitespace-nowrap">
                      · Traveling...
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => closeMenu(true)}
                  aria-label="Close Go to menu"
                  className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Filter box when more than 8 items */}
              {showFilter && (
                <div className="px-3 py-2 border-b border-slate-800/80 bg-[#070b14] shrink-0">
                  <div className="relative flex items-center">
                    <Search
                      className="w-3.5 h-3.5 text-slate-500 absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      ref={filterInputRef}
                      type="text"
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      placeholder="Filter planets, stars, or systems..."
                      aria-label="Filter destinations"
                      className="w-full min-h-[44px] pl-9 pr-11 py-1.5 rounded-lg border border-slate-800 bg-[#0a0f1c] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/70"
                    />
                    {filterQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilterQuery('');
                          filterInputRef.current?.focus();
                        }}
                        aria-label="Clear destination filter"
                        className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] absolute right-0 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Scrollable Destination Sections */}
              <div
                ref={listScrollRef}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll px-2 py-2 space-y-3"
              >
                {!hasVisibleItems ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-400">
                    No destinations match &ldquo;{filterQuery}&rdquo;.
                  </div>
                ) : (
                  <>
                    {visibleMenuData.thisSystem.length > 0 && (
                      <div role="group" aria-label="This system" className="space-y-0.5">
                        <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          This system
                        </div>
                        {visibleMenuData.thisSystem.map(renderThisSystemRow)}
                      </div>
                    )}

                    {visibleMenuData.otherSystems.length > 0 && (
                      <div
                        role="group"
                        aria-label="Other star systems"
                        className="space-y-0.5 pt-2 border-t border-slate-800/70"
                      >
                        <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Other star systems
                        </div>
                        {visibleMenuData.otherSystems.map(renderOtherSystemRow)}
                      </div>
                    )}

                    {visibleMenuData.beyond.length > 0 && (
                      <div
                        role="group"
                        aria-label="Beyond"
                        className="space-y-0.5 pt-2 border-t border-slate-800/70"
                      >
                        <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Beyond
                        </div>
                        {visibleMenuData.beyond.map(renderBeyondRow)}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Collapsed Travel settings disclosure at bottom */}
              <div className="border-t border-slate-800/90 bg-[#070b14] shrink-0">
                <button
                  type="button"
                  aria-expanded={travelSettingsOpen}
                  onClick={() => setTravelSettingsOpen((v) => !v)}
                  className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/50 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>Travel settings</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0 text-[11px] text-slate-400">
                    <span className="whitespace-nowrap">
                      {isCameraSpringCustomized ? 'Custom Spring' : activeEasingPreset.shortLabel}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        travelSettingsOpen ? 'rotate-180 text-sky-300' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                {travelSettingsOpen && (
                  <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-slate-800/60">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <svg
                          width="48"
                          height="20"
                          viewBox="0 0 48 20"
                          aria-hidden="true"
                          className="shrink-0 rounded border border-slate-800/90 bg-[#050811]"
                        >
                          <line
                            x1="2"
                            y1="5"
                            x2="46"
                            y2="5"
                            stroke="rgba(148,163,184,0.18)"
                            strokeWidth="0.8"
                            strokeDasharray="1.5 2"
                          />
                          <line
                            x1="2"
                            y1="18"
                            x2="46"
                            y2="5"
                            stroke="rgba(148,163,184,0.22)"
                            strokeWidth="1"
                            strokeDasharray="2 2"
                          />
                          <path
                            d={activeEasingSparklinePath}
                            fill="none"
                            stroke={activeEasingPreset.accentHex}
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[11px] font-medium text-slate-200 whitespace-normal break-words">
                              {isCameraSpringCustomized
                                ? 'Custom Spring'
                                : activeEasingPreset.label}
                            </span>
                            {effectiveCameraSpring.usePhysicsIntegrator && (
                              <span className="font-mono-tabular text-[10px] text-emerald-300/90 shrink-0">
                                ζ {activeEasingSpringMetrics.dampingRatio.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 whitespace-normal break-words">
                            {isCameraSpringCustomized
                              ? `k ${Math.round(effectiveCameraSpring.stiffness)} · c ${effectiveCameraSpring.damping.toFixed(1)} · ${springRegimeLabel}`
                              : activeEasingPreset.description}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            closeMenu(false);
                            onOpenCameraSpring();
                          }}
                          title="Open spring stiffness and damping sliders"
                          className={`hud-touch-target inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            isCameraSpringCustomized
                              ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-100'
                              : 'border-slate-800 bg-[#0a0f1c] text-slate-300 hover:text-white hover:border-slate-600'
                          }`}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Tune</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={showTrajectoryParticles}
                          onClick={onToggleTrajectoryParticles}
                          title="Toggle camera trajectory stardust & velocity filaments during flights"
                          className={`hud-touch-target inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            showTrajectoryParticles
                              ? 'border-sky-400/55 bg-sky-500/18 text-sky-100'
                              : 'border-slate-800 bg-[#0a0f1c] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{showTrajectoryParticles ? 'On' : 'Off'}</span>
                        </button>
                      </div>
                    </div>

                    <div
                      role="group"
                      aria-label="Camera transition easing curve"
                      className="grid grid-cols-3 gap-1.5"
                    >
                      {CAMERA_EASING_PRESETS.map((preset) => {
                        const active =
                          preset.id === cameraEasingCurve && !isCameraSpringCustomized;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onSelectEasingPreset(preset.id)}
                            title={`${preset.label}: ${preset.description}`}
                            className={`hud-touch-target min-h-[44px] px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer border ${
                              active
                                ? 'bg-sky-500/20 text-white border-sky-400/60'
                                : 'bg-[#0a0f1c] text-slate-400 border-slate-800/90 hover:text-slate-200 hover:border-slate-700'
                            }`}
                          >
                            {preset.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  return (
    <>
      <div
        data-testid="dock-menu-bar"
        className="flex items-center flex-nowrap gap-2 w-full min-w-0 shrink-0"
      >
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
          title={isPlaying ? 'Pause simulation (Space)' : 'Play simulation (Space)'}
          className="hud-touch-target inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] min-[390px]:min-w-[88px] px-2.5 min-[390px]:px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span className="hidden min-[390px]:inline">{isPlaying ? 'Pause' : 'Play'}</span>
        </button>

        <button
          ref={goToBtnRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={GO_TO_MENU_ID}
          onClick={() => (open ? closeMenu(false) : openMenu())}
          title="Jump to Overview, any body in this system, another star system, or Galaxy & Local Group"
          className={`hud-touch-target inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[136px] px-2.5 min-[390px]:px-3 rounded-lg border text-xs font-medium transition-colors shrink-0 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
            open || fastTravelTransit
              ? 'bg-sky-500/22 text-sky-100 border-sky-400/60'
              : 'bg-sky-500/10 text-sky-200 border-sky-500/35 hover:bg-sky-500/20 hover:border-sky-400/55'
          }`}
        >
          <Navigation className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
          <span className="inline-block min-w-[66px] text-center">
            {fastTravelTransit ? 'Traveling...' : 'Go to'}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-sky-300/80 shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      </div>
      {menuPortal}
    </>
  );
};
