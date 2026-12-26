import React, { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { watchKeyboard } from '../data/keyboardSheet';
import { isLandscapePhone, isPhoneViewport } from '../data/phoneLayout';
import { PHONE_SHEETS, type OwnSheetId } from '../data/phoneSheets';
import {
  anyPhoneSheetOpen,
  isSheetFolded,
  presentPhoneSheet,
  registerPhoneSheet,
  setSheetFolded,
  subscribePhoneSheets,
} from '../data/phoneSheetStack';

/** Every phone sheet, open or folded, ends here: just above the bottom row. */
export const FOLDED_SHEET_BOTTOM = 'var(--hud-bottom, 44px)';

/** Vertical placement of a sideways menu sheet: full height when open, bottom-anchored when folded. */
export function sideSheetPlacement(folded: boolean): React.CSSProperties {
  return { top: folded ? undefined : 'var(--hud-top, 52px)', bottom: FOLDED_SHEET_BOTTOM };
}

/** Position for a sheet that is a popover elsewhere: full width upright, bottom right sideways, on the row. */
export function phonePopoverPlacement(sideways: boolean): React.CSSProperties {
  return {
    position: 'fixed',
    top: sideways ? 'var(--hud-top, 44px)' : 'auto',
    bottom: FOLDED_SHEET_BOTTOM,
    right: 'max(12px, env(safe-area-inset-right, 0px))',
    left: sideways ? 'auto' : 'max(12px, env(safe-area-inset-left, 0px))',
    width: sideways ? 'min(50vw, 360px)' : 'auto',
    maxWidth: 'none',
    maxHeight: 'calc(100dvh - var(--hud-top, 44px) - var(--hud-bottom, 44px))',
    margin: 0,
    overflowY: 'auto',
    zIndex: 91,
  };
}

/** Events and the picked-star card sit elsewhere while open; folded sideways they join the bottom right. */
export function sidewaysFoldedCardStyle(folded: boolean, sideways: boolean): React.CSSProperties | undefined {
  if (!folded || !sideways) return undefined;
  return {
    left: 'auto',
    right: 'max(12px, env(safe-area-inset-right, 0px))',
    bottom: FOLDED_SHEET_BOTTOM,
    width: 'min(50vw, 360px)',
    margin: 0,
  };
}

/** The 26f21 card fold arrow, shared by every other phone sheet, upright and sideways. */
export function SheetFoldButton({ folded, onToggle }: { folded: boolean; onToggle: () => void }) {
  const Icon = folded ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label={folded ? 'Open card' : 'Fold card'}
      aria-expanded={!folded}
      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 cursor-pointer touch-manipulation shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70"
    >
      <Icon className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}

export const SheetFoldContext = createContext({
  canFold: false,
  folded: false,
  toggle: () => {},
});

/** Fold arrow for a DockMenuPanel header; renders nothing unless the panel is a phone sheet. */
export function DockSheetFoldButton() {
  const { canFold, folded, toggle } = useContext(SheetFoldContext);
  if (!canFold) return null;
  return (
    <span className="ml-auto inline-flex shrink-0">
      <SheetFoldButton folded={folded} onToggle={toggle} />
    </span>
  );
}

/** The sheets around this one, so opening a sheet from inside another leaves that one alone. */
export const PhoneSheetParents = createContext<readonly string[]>([]);

const readViewport = () =>
  // Server rendering has no viewport: treat it as desktop
  typeof window === 'undefined' ? '1280x800' : `${window.innerWidth}x${window.innerHeight}`;

function subscribeViewport(fn: () => void): () => void {
  window.addEventListener('resize', fn);
  return () => window.removeEventListener('resize', fn);
}

export function usePhoneViewportState(): { isPhone: boolean; sideways: boolean } {
  const [w, h] = useSyncExternalStore(subscribeViewport, readViewport, readViewport).split('x').map(Number);
  return { isPhone: isPhoneViewport(w, h), sideways: isLandscapePhone(w, h) };
}

export function useAnyPhoneSheetOpen(): boolean {
  return useSyncExternalStore(subscribePhoneSheets, anyPhoneSheetOpen, anyPhoneSheetOpen);
}

/** Lifts a sheet above the on-screen keyboard. */
export function usePhoneKeyboardStyle(active: boolean, sideways: boolean): React.CSSProperties | undefined {
  const [style, setStyle] = useState<React.CSSProperties | undefined>(undefined);
  useEffect(() => {
    if (!active) return;
    const stop = watchKeyboard(window, setStyle, sideways);
    return () => {
      stop();
      setStyle(undefined);
    };
  }, [active, sideways]);
  return style;
}

/** Registers an open sheet with the one-at-a-time, sky-tap rules. */
export function usePhoneSheetEntry(options: {
  id: string;
  active: boolean;
  keep?: boolean;
  folded: boolean;
  fold: () => void;
  close: () => void;
  /** Changing this re-presents an open sheet (a card showing something new). */
  presentKey?: string;
}): void {
  const { id, active, folded, presentKey } = options;
  const parents = useContext(PhoneSheetParents);
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    if (!active) return;
    return registerPhoneSheet(
      {
        id,
        parents,
        keep: latest.current.keep ?? false,
        fold: () => latest.current.fold(),
        close: () => latest.current.close(),
      },
      !latest.current.folded
    );
    // parents only changes if the sheet is moved, which remounts it
  }, [id, active]);

  // The card keeps its fold in App, so tell the stack about it
  useEffect(() => {
    if (active) setSheetFolded(id, folded);
  }, [id, active, folded]);

  useEffect(() => {
    if (active && !folded) presentPhoneSheet(id);
  }, [id, active, folded, presentKey]);
}

/** The folded header, for sheets that cannot fold in place: title, ^ and X on the bottom row. */
export function FoldedSheetBar({
  id,
  title,
  onOpen,
  onClose,
}: {
  id: string;
  title: string;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { sideways } = usePhoneViewportState();
  const side = 'max(12px, env(safe-area-inset-left, 0px))';
  return createPortal(
    <div
      data-testid="sheet-folded-bar"
      data-sheet-id={id}
      data-label-keepout="true"
      style={{
        bottom: FOLDED_SHEET_BOTTOM,
        right: 'max(12px, env(safe-area-inset-right, 0px))',
        left: sideways ? 'auto' : side,
        width: sideways ? 'min(50vw, 360px)' : undefined,
      }}
      className="pointer-events-auto hud-sheet-backing fixed z-[92] flex items-center justify-between gap-2 h-[46px] px-3 rounded-xl border border-slate-700/90 text-slate-100 shadow-2xl"
    >
      <span className="font-display text-xs font-semibold text-white truncate">{title}</span>
      <span className="ml-auto inline-flex items-center gap-1 shrink-0">
        <SheetFoldButton folded={true} onToggle={onOpen} />
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${title}`}
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 cursor-pointer touch-manipulation"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </span>
    </div>,
    document.body
  );
}

/** A close button that is a plain X on phones; iPad and desktop get the button given here. */
export function SheetCloseButton({ className, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { isPhone } = usePhoneViewportState();
  return (
    <button
      type="button"
      {...props}
      className={
        isPhone
          ? 'min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70'
          : className
      }
    >
      {isPhone ? <X className="w-4 h-4 shrink-0" aria-hidden="true" /> : children}
    </button>
  );
}

/**
 * Everything a sheet that draws itself needs on a phone: put `rootProps` and `style` on its root,
 * `foldButton` next to its X, and `foldedBar` beside it. Does nothing on iPad and desktop.
 */
export function usePhoneSheet({ id, open, onClose }: { id: OwnSheetId; open: boolean; onClose: () => void }) {
  const { isPhone, sideways } = usePhoneViewportState();
  const active = open && isPhone;
  const title = PHONE_SHEETS.find((s) => s.id === id)!.label;
  const isFolded = () => isSheetFolded(id);
  const folded = useSyncExternalStore(subscribePhoneSheets, isFolded, isFolded) && active;
  const toggle = () => setSheetFolded(id, !folded);
  usePhoneSheetEntry({ id, active, folded, fold: () => setSheetFolded(id, true), close: onClose });
  const keyboard = usePhoneKeyboardStyle(active, sideways);

  return {
    isPhone,
    sideways,
    folded,
    toggle,
    rootProps: active ? { 'data-sheet-id': id, 'data-label-keepout': 'true' as const } : {},
    style: active ? (folded ? { display: 'none' } : keyboard) : undefined,
    foldButton: active ? (
      <span className="ml-auto inline-flex shrink-0">
        <SheetFoldButton folded={false} onToggle={toggle} />
      </span>
    ) : null,
    // A portal, so it shows even though the root it is declared in is hidden
    foldedBar: folded ? <FoldedSheetBar id={id} title={title} onOpen={toggle} onClose={onClose} /> : null,
  };
}
