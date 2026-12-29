import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { isTrueTapOutside } from '../utils/tapGesture';
import { isLandscapePhone, isPhoneViewport } from '../data/phoneLayout';
import { opensKeyboard, watchKeyboard } from '../data/keyboardSheet';
import { watchViewport } from '../data/viewportWatch';
import type { DockSheetId } from '../data/phoneSheets';
import {
  foldPhoneSheetsForSkyTap,
  isSheetFolded,
  setSheetFolded,
  subscribePhoneSheets,
} from '../data/phoneSheetStack';
import {
  FOLDED_SHEET_BOTTOM,
  PhoneSheetParents,
  SheetFoldContext,
  sideSheetPlacement,
  usePhoneSheetEntry,
} from './SheetFold';
import { TealScrollTrack } from './TealScrollTrack';

export const DOCK_SHEET_BREAKPOINT_PX = 640;

export interface DockMenuPanelProps {
  sheetId: DockSheetId;
  open: boolean;
  id?: string;
  role?: 'menu' | 'dialog';
  ariaLabel: string;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: (restoreFocus?: boolean) => void;
  panelRef?: React.RefObject<HTMLDivElement | null>;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  autoFocusFirstItem?: boolean;
  borderClassName?: string;
  popoverWidthPx?: number;
  popoverMaxHeightClassName?: string;
  popoverClassName?: string;
  ignoreOutsideSelector?: string;
  enableSheetDrag?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}

function readIsMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return isPhoneViewport(window.innerWidth, window.innerHeight);
}

function readIsLandscapeSideSheet(): boolean {
  if (typeof window === 'undefined') return false;
  return isLandscapePhone(window.innerWidth, window.innerHeight);
}

/**
 * Shared portal shell for dock pull-down menus ("Go to", "View") and sub-panels
 * ("Camera spring", "AR Spatial", "VR Office").
 * - Below 640 px: bottom sheet (max-h-[70dvh], grab handle, safe-area padding, dim scrim).
 * - At 640 px and up: viewport-clamped popover above its anchor button (w-[320px] max-h-[60dvh] by default).
 * - Dismisses on Escape, Tab (without stealing focus), or a true tap outside (never drags/pinches).
 */
export const DockMenuPanel: React.FC<DockMenuPanelProps> = ({
  sheetId,
  open,
  id,
  role = 'menu',
  ariaLabel,
  anchorRef,
  onClose,
  panelRef,
  initialFocusRef,
  autoFocusFirstItem,
  borderClassName = 'border-sky-400/45',
  popoverWidthPx = 320,
  popoverMaxHeightClassName = 'max-h-[60dvh]',
  popoverClassName = '',
  ignoreOutsideSelector,
  enableSheetDrag = false,
  onKeyDown,
  children,
}) => {
  const [isMobileSheet, setIsMobileSheet] = useState<boolean>(readIsMobileViewport);
  const [isLandscapeSideSheet, setIsLandscapeSideSheet] = useState<boolean>(
    readIsLandscapeSideSheet
  );
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties | undefined>(undefined);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [keyboardStyle, setKeyboardStyle] = useState<React.CSSProperties | undefined>(undefined);
  const readFolded = () => isSheetFolded(sheetId);
  const folded = useSyncExternalStore(subscribePhoneSheets, readFolded, readFolded);
  const canFold = isMobileSheet;
  const isFolded = canFold && folded;
  const parents = useContext(PhoneSheetParents);

  const internalPanelRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRestoreRef = useRef(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);
  const shouldAutoFocusFirst = autoFocusFirstItem ?? role === 'menu';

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

  const setMergedRef = useCallback(
    (node: HTMLDivElement | null) => {
      internalPanelRef.current = node;
      if (panelRef) {
        (panelRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
      }
    },
    [panelRef]
  );

  const closeWithIntent = useCallback(
    (restoreFocus: boolean) => {
      pendingFocusRestoreRef.current = restoreFocus;
      onClose(restoreFocus);
    },
    [onClose]
  );

  usePhoneSheetEntry({
    id: sheetId,
    active: open && isMobileSheet,
    folded: isFolded,
    fold: () => setSheetFolded(sheetId, true),
    close: () => closeWithIntent(false),
  });

  // Restore focus to anchor button after Escape / outside tap dismissal
  useEffect(() => {
    if (!open) {
      setSheetExpanded(false);
    }
    if (!open && pendingFocusRestoreRef.current) {
      pendingFocusRestoreRef.current = false;
      anchorRef.current?.focus();
    }
  }, [open, anchorRef]);

  // Keeps the same object while the popover has not moved, so nothing re-renders
  const place = useCallback((leftPx: number, bottomPx: number, widthPx: number) => {
    const left = `${Math.round(leftPx)}px`;
    const bottom = `${Math.round(bottomPx)}px`;
    const width = `${Math.round(widthPx)}px`;
    setPopoverStyle((prev) =>
      prev?.left === left && prev.bottom === bottom && prev.width === width ? prev : { left, bottom, width }
    );
  }, []);

  // Switch between bottom sheet (<640px) and anchored popover (>=640px)
  const updatePopoverPosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const mobile = isPhoneViewport(window.innerWidth, window.innerHeight);
    const landscapeSide = isLandscapePhone(window.innerWidth, window.innerHeight);
    setIsMobileSheet(mobile);
    setIsLandscapeSideSheet(landscapeSide);
    if (mobile) {
      setPopoverStyle(undefined);
      return;
    }
    const clampedWidth = Math.min(popoverWidthPx, window.innerWidth - 24);
    const btn = anchorRef.current;
    if (!btn) {
      place(Math.max(12, (window.innerWidth - clampedWidth) / 2), 12, clampedWidth);
      return;
    }
    const rect = btn.getBoundingClientRect();
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - clampedWidth - 12);
    const bottom = Math.max(12, window.innerHeight - rect.top + 8);
    place(left, bottom, clampedWidth);
  }, [anchorRef, popoverWidthPx, place]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    // Resize and rotation commit at once, so the old side or bottom layout is never painted
    const stopWatching = watchViewport(window, updatePopoverPosition);
    // Scrolling the panel's own list cannot move the panel
    const onScroll = (e: Event) => {
      if (internalPanelRef.current?.contains(e.target as Node)) return;
      updatePopoverPosition();
    };
    window.addEventListener('scroll', onScroll, true);
    return () => {
      stopWatching();
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, updatePopoverPosition]);

  // Phone sheets ride above the on-screen keyboard and drop back when it closes
  useEffect(() => {
    if (!open || !isMobileSheet) return;
    const stop = watchKeyboard(window, setKeyboardStyle, isLandscapeSideSheet);
    return () => {
      stop();
      setKeyboardStyle(undefined);
    };
  }, [open, isMobileSheet, isLandscapeSideSheet]);

  const getFocusableMenuItems = useCallback((): HTMLElement[] => {
    const root = internalPanelRef.current;
    if (!root) return [];
    return Array.from(
      root.querySelectorAll<HTMLElement>(
        '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]'
      )
    ).filter(
      (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true'
    );
  }, []);

  // Focus initialFocusRef (e.g. filter input) or first enabled menu item on open
  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      const wanted = initialFocusRef?.current;
      // Phones: the keyboard waits until a box is tapped
      if (wanted && !(isMobileSheet && opensKeyboard(wanted as HTMLInputElement))) {
        wanted.focus();
      } else if (shouldAutoFocusFirst) {
        const items = getFocusableMenuItems();
        items[0]?.focus();
      } else if (role === 'dialog') {
        const closeBtn = internalPanelRef.current?.querySelector<HTMLElement>(
          'button:not([disabled]), [href]'
        );
        closeBtn?.focus();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, initialFocusRef, isMobileSheet, shouldAutoFocusFirst, role, getFocusableMenuItems]);

  // Outside dismissal using isTrueTapOutside so orbiting/pinching the 3D scene doesn't close.
  // Phone sheets fold on a sky tap instead (phoneSheetStack).
  useEffect(() => {
    if (!open || isMobileSheet) return;
    const state = tapStateRef.current;
    state.active = false;
    state.pointerId = null;
    state.activeTouches.clear();
    state.hadMultiTouch = false;

    const isInsidePanelOrTrigger = (target: EventTarget | null): boolean => {
      const node = target as Node | null;
      if (!node) return false;
      if (internalPanelRef.current?.contains(node) || anchorRef.current?.contains(node)) {
        return true;
      }
      if (
        ignoreOutsideSelector &&
        node instanceof Element &&
        node.closest(ignoreOutsideSelector)
      ) {
        return true;
      }
      return false;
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
      if (isInsidePanelOrTrigger(e.target)) {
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
        !isInsidePanelOrTrigger(e.target) &&
        isTrueTapOutside({
          movePx,
          durationMs,
          activeTouchCount: state.activeTouches.size,
          hadMultiTouch: wasMulti,
          msSincePinchEnd,
        })
      ) {
        closeWithIntent(true);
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
  }, [open, isMobileSheet, anchorRef, closeWithIntent, ignoreOutsideSelector]);

  // Global Escape handler while panel is open
  useEffect(() => {
    if (!open) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        closeWithIntent(true);
      }
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => window.removeEventListener('keydown', onWindowKeyDown, true);
  }, [open, closeWithIntent]);

  const handlePanelKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;

      if (e.key === 'Tab') {
        closeWithIntent(false);
        return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        closeWithIntent(true);
        return;
      }
      if (role === 'menu' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        const items = getFocusableMenuItems();
        if (items.length === 0) return;
        const activeEl = document.activeElement as HTMLElement | null;
        const inInitialInput = Boolean(
          initialFocusRef?.current && activeEl === initialFocusRef.current
        );
        const currentIndex = items.indexOf(activeEl as HTMLElement);

        e.preventDefault();
        if (e.key === 'ArrowDown') {
          if (inInitialInput || currentIndex === -1) {
            items[0].focus();
          } else {
            items[(currentIndex + 1) % items.length].focus();
          }
        } else {
          if (currentIndex <= 0 && initialFocusRef?.current) {
            initialFocusRef.current.focus();
          } else if (inInitialInput || currentIndex === -1) {
            items[items.length - 1].focus();
          } else {
            items[(currentIndex - 1 + items.length) % items.length].focus();
          }
        }
      }
    },
    [onKeyDown, role, getFocusableMenuItems, initialFocusRef, closeWithIntent]
  );

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <PhoneSheetParents.Provider value={[...parents, sheetId]}>
    <SheetFoldContext.Provider
      value={{ canFold, folded: isFolded, toggle: () => setSheetFolded(sheetId, !isFolded) }}
    >
      {isMobileSheet && !isFolded && (
        <div
          aria-hidden="true"
          onClick={foldPhoneSheetsForSkyTap}
          style={{ bottom: FOLDED_SHEET_BOTTOM }}
          className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-[2px] hud-scrim-enter"
        />
      )}
      <div
        ref={setMergedRef}
        id={id}
        role={role}
        aria-label={ariaLabel}
        data-label-keepout={isMobileSheet ? 'true' : undefined}
        data-sheet-mode={
          isLandscapeSideSheet ? 'side' : isMobileSheet ? 'bottom' : 'popover'
        }
        onKeyDown={handlePanelKeyDown}
        data-sheet-folded={isFolded ? 'true' : undefined}
        style={
          isLandscapeSideSheet
            ? {
                ...sideSheetPlacement(isFolded),
                paddingRight: 'env(safe-area-inset-right, 0px)',
                ...keyboardStyle,
              }
            : isMobileSheet
              ? {
                  // Open or folded, the sheet ends on the bottom row instead of covering it.
                  bottom: FOLDED_SHEET_BOTTOM,
                  paddingBottom: 0,
                  ...(enableSheetDrag
                    ? { maxHeight: sheetExpanded ? '78dvh' : '52dvh' }
                    : {}),
                  ...keyboardStyle,
                }
              : popoverStyle
        }
        className={
          isLandscapeSideSheet
            ? `glass-panel hud-sheet-backing fixed right-0 z-[91] w-[min(50vw,420px)] max-w-[50vw] rounded-l-2xl border-l border-y ${borderClassName} bg-[#0a0f1c]/98 text-slate-100 shadow-2xl flex flex-col overflow-hidden hud-popover-enter ${popoverClassName}`
            : isMobileSheet
              ? `glass-panel hud-sheet-backing fixed inset-x-0 bottom-0 z-[91] ${
                  enableSheetDrag
                    ? 'transition-[max-height] duration-200 ease-out motion-reduce:transition-none'
                    : 'max-h-[70dvh]'
                } rounded-t-2xl border-t border-x ${borderClassName} bg-[#0a0f1c]/98 text-slate-100 shadow-2xl flex flex-col overflow-hidden hud-sheet-enter ${popoverClassName}`
              : `glass-panel fixed z-[91] w-[320px] ${popoverMaxHeightClassName} rounded-xl border ${borderClassName} bg-[#0a0f1c]/98 text-slate-100 shadow-2xl flex flex-col overflow-hidden hud-popover-up-enter ${popoverClassName}`
        }
      >
        {isMobileSheet && !isLandscapeSideSheet && (
          enableSheetDrag ? (
            <button
              type="button"
              aria-label={sheetExpanded ? 'Shrink panel to peek height' : 'Expand panel for more controls'}
              aria-expanded={sheetExpanded}
              onPointerDown={(e) => {
                dragPointerIdRef.current = e.pointerId;
                dragStartYRef.current = e.clientY;
                dragMovedRef.current = false;
                e.currentTarget.setPointerCapture?.(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (dragPointerIdRef.current !== e.pointerId || dragStartYRef.current === null) {
                  return;
                }
                if (Math.abs(e.clientY - dragStartYRef.current) > 8) {
                  dragMovedRef.current = true;
                }
              }}
              onPointerUp={(e) => {
                if (dragPointerIdRef.current !== e.pointerId || dragStartYRef.current === null) {
                  return;
                }
                const deltaY = e.clientY - dragStartYRef.current;
                dragPointerIdRef.current = null;
                dragStartYRef.current = null;
                if (deltaY < -36) {
                  setSheetExpanded(true);
                } else if (deltaY > 90 && !sheetExpanded) {
                  closeWithIntent(true);
                } else if (deltaY > 36 && sheetExpanded) {
                  setSheetExpanded(false);
                } else if (!dragMovedRef.current) {
                  setSheetExpanded((prev) => !prev);
                }
                dragMovedRef.current = false;
              }}
              onPointerCancel={() => {
                dragPointerIdRef.current = null;
                dragStartYRef.current = null;
                dragMovedRef.current = false;
              }}
              className="w-full flex items-center justify-center py-2 shrink-0 touch-none cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/60"
            >
              <span aria-hidden="true" className="w-10 h-1 rounded-full bg-slate-500/90" />
            </button>
          ) : (
            <div
              aria-hidden="true"
              className="w-10 h-1 rounded-full bg-slate-600/80 mx-auto mt-2 mb-1 shrink-0"
            />
          )
        )}
        {children}
        {isLandscapeSideSheet && !isFolded && <TealScrollTrack rootRef={internalPanelRef} />}
      </div>
    </SheetFoldContext.Provider>
    </PhoneSheetParents.Provider>,
    document.body
  );
};
