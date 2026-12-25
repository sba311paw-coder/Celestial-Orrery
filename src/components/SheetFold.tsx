import React, { createContext, useContext } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

/** The 26f21 card fold arrow, shared by every other phone sheet, upright and sideways. */
export function SheetFoldButton({ folded, onToggle }: { folded: boolean; onToggle: () => void }) {
  const Icon = folded ? ChevronUp : ChevronDown;
  return (
    <button
      type="button"
      onClick={onToggle}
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
