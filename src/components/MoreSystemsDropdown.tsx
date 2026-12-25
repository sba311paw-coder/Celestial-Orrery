import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { StarSystemData } from '../data/systems';
import {
  extractStarSpectralCode,
  extractStarSpectralLetter,
  getSpectralCodeTextClass,
} from '../data/systemSearch';

export type MoreSystemsKeyResult =
  | { type: 'noop' }
  | { type: 'open'; nextIndex: number }
  | { type: 'highlight'; nextIndex: number }
  | { type: 'select'; index: number }
  | { type: 'close'; restoreFocus: boolean };

export interface MoreSystemsMenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

export interface TopBarOverflowItem {
  id: string;
  label: string;
  title?: string;
  active?: boolean;
  activeClass?: string;
  badge?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

export const DEFAULT_TOP_BAR_OVERFLOW_ORDER = [
  'archive',
  'voyage',
  'voyager',
  'solar',
  'galaxy',
] as const;

/**
 * Determines which top-bar navigation items do not fit alongside "More systems"
 * at non-phone widths so they can move cleanly into the "More systems" menu
 * instead of clipping mid-label.
 */
export function computeTopBarOverflowIds({
  stripAvailableWidth,
  itemWidths,
  moreSystemsWidth,
  gapPx = 4,
  overflowOrder = DEFAULT_TOP_BAR_OVERFLOW_ORDER,
}: {
  stripAvailableWidth: number;
  itemWidths: ReadonlyArray<{ id: string; width: number }>;
  moreSystemsWidth: number;
  gapPx?: number;
  overflowOrder?: readonly string[];
}): string[] {
  if (!Number.isFinite(stripAvailableWidth) || stripAvailableWidth <= 0) {
    return [];
  }

  const widthMap = new Map<string, number>();
  for (const item of itemWidths) {
    widthMap.set(item.id, Math.max(0, item.width));
  }

  const visibleIds = new Set(itemWidths.map((item) => item.id));
  const computeUsedWidth = () => {
    let total = Math.max(0, moreSystemsWidth);
    let visibleCount = 0;
    for (const item of itemWidths) {
      if (visibleIds.has(item.id)) {
        total += widthMap.get(item.id) ?? 0;
        visibleCount += 1;
      }
    }
    total += visibleCount * Math.max(0, gapPx);
    return total;
  };

  if (computeUsedWidth() <= stripAvailableWidth + 0.5) {
    return [];
  }

  const candidateOrder = [
    ...overflowOrder.filter((id) => visibleIds.has(id)),
    ...itemWidths
      .map((item) => item.id)
      .reverse()
      .filter((id) => !overflowOrder.includes(id)),
  ];

  for (const id of candidateOrder) {
    if (computeUsedWidth() <= stripAvailableWidth + 0.5) {
      break;
    }
    visibleIds.delete(id);
  }

  return itemWidths.filter((item) => !visibleIds.has(item.id)).map((item) => item.id);
}

/**
 * Computes fixed viewport coordinates for the portaled "More systems" menu directly below
 * its trigger button while clamping width, horizontal bounds, and vertical height inside the viewport.
 */
export function computeMoreSystemsMenuPosition(
  triggerRect: { top: number; bottom: number; left: number; right: number; width: number },
  viewport: { width: number; height: number }
): MoreSystemsMenuPosition {
  const margin = 12;
  const gap = 6;
  const safeViewportWidth = Math.max(200, viewport.width);
  const safeViewportHeight = Math.max(200, viewport.height);
  const width = Math.max(200, Math.min(312, safeViewportWidth - margin * 2));
  const maxLeft = Math.max(margin, safeViewportWidth - width - margin);
  const left = Math.max(margin, Math.min(triggerRect.left, maxLeft));
  const top = Math.max(
    margin,
    Math.min(triggerRect.bottom + gap, Math.max(margin, safeViewportHeight - 140))
  );
  const availableBelow = Math.max(120, safeViewportHeight - top - margin);
  const maxHeight = Math.min(320, availableBelow);
  return { top, left, width, maxHeight };
}

export function resolveMoreSystemsKeyAction(
  key: string,
  state: {
    open: boolean;
    highlightedIndex: number;
    itemCount: number;
    activeIndex: number;
  }
): MoreSystemsKeyResult {
  if (!state.open) {
    if (key === 'ArrowDown' || key === 'Enter' || key === ' ') {
      const nextIndex = state.activeIndex >= 0 ? state.activeIndex : 0;
      return { type: 'open', nextIndex };
    }
    if (key === 'ArrowUp') {
      return { type: 'open', nextIndex: Math.max(0, state.itemCount - 1) };
    }
    return { type: 'noop' };
  }

  if (key === 'ArrowDown') {
    return state.itemCount > 0
      ? { type: 'highlight', nextIndex: (state.highlightedIndex + 1) % state.itemCount }
      : { type: 'noop' };
  }
  if (key === 'ArrowUp') {
    return state.itemCount > 0
      ? {
          type: 'highlight',
          nextIndex: (state.highlightedIndex - 1 + state.itemCount) % state.itemCount,
        }
      : { type: 'noop' };
  }
  if (key === 'Home') {
    return { type: 'highlight', nextIndex: 0 };
  }
  if (key === 'End') {
    return { type: 'highlight', nextIndex: Math.max(0, state.itemCount - 1) };
  }
  if (key === 'Enter' || key === ' ') {
    return state.itemCount > 0 && state.highlightedIndex >= 0 && state.highlightedIndex < state.itemCount
      ? { type: 'select', index: state.highlightedIndex }
      : { type: 'noop' };
  }
  if (key === 'Escape') {
    return { type: 'close', restoreFocus: true };
  }
  if (key === 'Tab') {
    return { type: 'close', restoreFocus: false };
  }
  return { type: 'noop' };
}

export interface MoreSystemsDropdownProps {
  systems: StarSystemData[];
  activeSystemId: string;
  isActiveInMenu: boolean;
  activeSystem: StarSystemData | null;
  importedSystemIds?: ReadonlySet<string>;
  searchQuery: string;
  discoveryMode: boolean;
  discoveryMatchCounts: ReadonlyMap<string, number>;
  onSelectSystem: (systemId: string) => void;
  overflowActions?: TopBarOverflowItem[];
  initialOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  triggerLabelOverride?: string;
  compactTriggerClassName?: string;
  listboxId?: string;
}

export const MoreSystemsDropdown: React.FC<MoreSystemsDropdownProps> = ({
  systems,
  activeSystemId,
  isActiveInMenu,
  activeSystem,
  importedSystemIds,
  searchQuery,
  discoveryMode,
  discoveryMatchCounts,
  onSelectSystem,
  overflowActions = [],
  initialOpen = false,
  onOpenChange,
  triggerLabelOverride,
  compactTriggerClassName,
  listboxId = 'more-systems-listbox',
}) => {
  const [open, setOpen] = useState(initialOpen);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuPos, setMenuPos] = useState<MoreSystemsMenuPosition | null>(null);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    return () => {
      onOpenChange?.(false);
    };
  }, [onOpenChange]);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updateMenuPosition = useCallback((closeIfTriggerOffscreen = false) => {
    const btn = triggerRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    if (
      closeIfTriggerOffscreen &&
      (rect.right < 8 ||
        rect.left > window.innerWidth - 8 ||
        rect.bottom < 0 ||
        rect.top > window.innerHeight)
    ) {
      setOpen(false);
      return;
    }
    setMenuPos(
      computeMoreSystemsMenuPosition(rect, {
        width: window.innerWidth,
        height: window.innerHeight,
      })
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition(false);
  }, [open, systems.length, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => updateMenuPosition(false);
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      // Allow scrolling inside the dropdown's own system list without closing/jumping
      if (target && menuRef.current && menuRef.current.contains(target)) {
        return;
      }
      updateMenuPosition(true);
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, updateMenuPosition]);

  // Clamp highlight index whenever the filtered systems list changes
  useEffect(() => {
    if (systems.length === 0) {
      setHighlightedIndex(0);
      return;
    }
    setHighlightedIndex((prev) => Math.min(prev, systems.length - 1));
  }, [systems.length]);

  const openMenuAt = useCallback(
    (preferEnd = false) => {
      const activeIdx = systems.findIndex((s) => s.id === activeSystemId);
      const initialIdx = preferEnd
        ? Math.max(0, systems.length - 1)
        : activeIdx >= 0
          ? activeIdx
          : 0;
      setHighlightedIndex(initialIdx);
      updateMenuPosition(false);
      setOpen(true);
    },
    [activeSystemId, systems, updateMenuPosition]
  );

  const commitSelection = useCallback(
    (systemId: string) => {
      onSelectSystem(systemId);
      setOpen(false);
      triggerRef.current?.focus();
    },
    [onSelectSystem]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const activeIdx = systems.findIndex((s) => s.id === activeSystemId);
    const result = resolveMoreSystemsKeyAction(e.key, {
      open,
      highlightedIndex,
      itemCount: systems.length,
      activeIndex: activeIdx,
    });
    if (result.type === 'noop') return;
    if (result.type === 'open') {
      e.preventDefault();
      setHighlightedIndex(result.nextIndex);
      updateMenuPosition(false);
      setOpen(true);
    } else if (result.type === 'highlight') {
      e.preventDefault();
      setHighlightedIndex(result.nextIndex);
    } else if (result.type === 'select') {
      e.preventDefault();
      const chosen = systems[result.index];
      if (chosen) {
        commitSelection(chosen.id);
      }
    } else if (result.type === 'close') {
      if (result.restoreFocus) {
        e.preventDefault();
        e.stopPropagation();
      }
      setOpen(false);
      if (result.restoreFocus) {
        triggerRef.current?.focus();
      }
    }
  };

  const activeSpectralCode = activeSystem ? extractStarSpectralCode(activeSystem) : null;
  const activeSpectralLetter = activeSystem ? extractStarSpectralLetter(activeSystem) : null;
  const activeSpectralClass = activeSpectralLetter
    ? getSpectralCodeTextClass(activeSpectralLetter)
    : 'text-cyan-300';
  const activeMatches = activeSystem ? discoveryMatchCounts.get(activeSystem.id) ?? 0 : 0;

  const triggerLabel =
    triggerLabelOverride ??
    (isActiveInMenu && activeSystem ? activeSystem.shortLabel : 'More systems');
  const hasSearchFilter = searchQuery.trim().length > 0;
  const hasActiveOverflow = overflowActions.some((item) => Boolean(item.active));

  const triggerClass = isActiveInMenu
    ? discoveryMode && activeMatches > 0
      ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/75'
      : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
    : hasActiveOverflow
      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
      : open
        ? 'bg-slate-800/85 text-white border border-slate-600/80'
        : 'text-slate-300 border border-transparent hover:text-white hover:bg-slate-800/70';

  const menuElement = open ? (
    <div
      ref={menuRef}
      id={listboxId}
      role="listbox"
      aria-label="More star systems"
      onKeyDown={handleKeyDown}
      style={
        menuPos
          ? {
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
            }
          : undefined
      }
      className="fixed z-[90] rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden hud-popover-enter"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/90 bg-[#070b14]">
        <span className="text-[11px] font-medium text-slate-300">Exoplanet &amp; Archive Systems</span>
        <span className="font-mono-tabular text-caption-2 text-slate-400">
          {systems.length} {systems.length === 1 ? 'system' : 'systems'}
        </span>
      </div>

      <div
        style={menuPos ? { maxHeight: `${Math.max(100, menuPos.maxHeight - 36)}px` } : undefined}
        className="max-h-72 overflow-y-auto orrery-scroll p-1.5 space-y-0.5"
      >
        {overflowActions.length > 0 && (
          <div
            role="group"
            aria-label="Additional navigation views"
            className="mb-1.5 pb-1.5 border-b border-slate-800/90 space-y-0.5"
          >
            <div className="px-2.5 py-1 text-caption-2 font-semibold uppercase tracking-wider text-slate-400">
              Views &amp; Navigation
            </div>
            {overflowActions.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  item.onSelect();
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                title={item.title ?? item.label}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors cursor-pointer ${
                  item.active
                    ? item.activeClass ??
                      'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                    : 'text-slate-200 border border-transparent hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {item.badge && (
                    <span className="font-mono-tabular text-caption-2 text-slate-400">
                      {item.badge}
                    </span>
                  )}
                  {item.active && (
                    <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  )}
                </span>
              </button>
            ))}
          </div>
        )}

        {systems.length === 0 ? (
          <div className="px-2.5 py-4 text-center text-xs text-slate-400">
            No systems match “{searchQuery.trim()}”.
          </div>
        ) : (
          systems.map((sys, idx) => {
            const isSelected = sys.id === activeSystemId && isActiveInMenu;
            const isHighlighted = idx === highlightedIndex;
            const spectralCode = extractStarSpectralCode(sys);
            const spectralLetter = extractStarSpectralLetter(sys);
            const spectralColorClass = getSpectralCodeTextClass(spectralLetter);
            const matchCount = discoveryMatchCounts.get(sys.id) ?? 0;
            const hasMatches = matchCount > 0;

            return (
              <button
                key={sys.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onClick={() => commitSelection(sys.id)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                    : isHighlighted
                      ? 'bg-slate-800/90 text-white border border-slate-700/80'
                      : 'text-slate-200 border border-transparent hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-medium truncate">{sys.shortLabel}</span>
                    {importedSystemIds?.has(sys.id) && (
                      <span className="font-mono-tabular text-caption-2 uppercase tracking-wider px-1 py-0.5 rounded border border-cyan-500/40 bg-cyan-500/12 text-cyan-300 shrink-0">
                        Archive
                      </span>
                    )}
                  </div>
                  <div className="text-caption-2 text-slate-400 truncate mt-0.5">
                    {sys.star.spectralOrClass}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {discoveryMode && (
                    <span
                      className={`font-mono-tabular text-caption-2 ${
                        hasMatches ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      · {matchCount}
                    </span>
                  )}
                  <span
                    className={`font-mono-tabular text-[11px] font-medium ${
                      isSelected ? 'text-cyan-200' : spectralColorClass
                    }`}
                  >
                    {spectralCode}
                  </span>
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  ) : null;

  const canPortal = typeof document !== 'undefined' && Boolean(document.body);

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            openMenuAt(false);
          }
        }}
        onKeyDown={handleKeyDown}
        title={
          isActiveInMenu && activeSystem
            ? `${activeSystem.name} · ${activeSystem.star.spectralOrClass} — click to switch star system`
            : 'Switch to TRAPPIST-1, exoplanet systems, and imported archive systems'
        }
        className={
          compactTriggerClassName ??
          `hud-touch-target flex items-center gap-1 px-1.5 xl:px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer hud-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${triggerClass}`
        }
      >
        <span
          className={
            triggerLabelOverride
              ? 'whitespace-nowrap'
              : 'max-w-[94px] sm:max-w-[128px] truncate'
          }
        >
          {triggerLabel}
        </span>
        {!triggerLabelOverride && isActiveInMenu && activeSpectralCode ? (
          <span
            className={`font-mono-tabular text-caption-2 font-normal ${
              isActiveInMenu ? 'text-cyan-300/90' : activeSpectralClass
            }`}
          >
            {activeSpectralCode}
          </span>
        ) : !triggerLabelOverride && hasSearchFilter ? (
          <span className="font-mono-tabular text-caption-2 text-cyan-300">{systems.length}</span>
        ) : null}
        <ChevronDown
          className={`w-3 h-3 shrink-0 transition-transform ${
            open ? 'rotate-180 text-cyan-300' : 'text-slate-400'
          }`}
          aria-hidden="true"
        />
      </button>

      {menuElement && (canPortal ? createPortal(menuElement, document.body) : menuElement)}
    </div>
  );
};
