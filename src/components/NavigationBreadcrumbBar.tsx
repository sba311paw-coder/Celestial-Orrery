import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, History, RotateCcw } from 'lucide-react';
import {
  canStepBack,
  canStepForward,
  NavigationHistoryState,
  NavigationLocationKind,
} from '../data/navigationHistory';

interface NavigationBreadcrumbBarProps {
  history: NavigationHistoryState;
  onStepBack: () => void;
  onStepForward: () => void;
  onJumpToIndex: (index: number) => void;
  onClearHistory: () => void;
  inline?: boolean;
  maxVisibleSteps?: number;
  collapseEarlierIntoDropdown?: boolean;
}

function getKindAccentClass(kind: NavigationLocationKind, isActive: boolean): string {
  if (isActive) {
    switch (kind) {
      case 'milky-way':
      case 'local-group':
        return 'text-violet-200 bg-violet-500/18 border-violet-400/50';
      case 'cosmic-web':
        return 'text-fuchsia-200 bg-fuchsia-500/18 border-fuchsia-400/50';
      case 'voyager':
        return 'text-amber-200 bg-amber-500/18 border-amber-400/50';
      case 'star-cluster':
        return 'text-indigo-200 bg-indigo-500/18 border-indigo-400/50';
      default:
        return 'text-cyan-200 bg-cyan-500/16 border-cyan-400/45';
    }
  }
  return 'text-slate-300 border-transparent hover:text-white hover:bg-slate-800/75';
}

function getKindShortTag(kind: NavigationLocationKind): string {
  switch (kind) {
    case 'milky-way':
      return 'Milky Way';
    case 'local-group':
      return 'Extragalactic';
    case 'cosmic-web':
      return 'Cosmic Web';
    case 'voyager':
      return 'Interstellar';
    case 'star-cluster':
      return 'Cluster';
    case 'body':
      return 'Body';
    default:
      return 'System';
  }
}

export const NavigationBreadcrumbBar: React.FC<NavigationBreadcrumbBarProps> = ({
  history,
  onStepBack,
  onStepForward,
  onJumpToIndex,
  onClearHistory,
  inline = false,
  maxVisibleSteps,
  collapseEarlierIntoDropdown = false,
}) => {
  const scrollContainerRef = useRef<HTMLOListElement | null>(null);
  const activeCrumbRef = useRef<HTMLButtonElement | null>(null);
  const parentBtnRef = useRef<HTMLButtonElement | null>(null);
  const parentMenuRef = useRef<HTMLDivElement | null>(null);
  const [parentMenuOpen, setParentMenuOpen] = useState(false);
  const [parentMenuPos, setParentMenuPos] = useState<{ top: number; left: number } | null>(null);

  const backEnabled = canStepBack(history);
  const forwardEnabled = canStepForward(history);
  const hasTrail = history.entries.length > 1;
  const effectiveMaxSteps =
    typeof maxVisibleSteps === 'number' && maxVisibleSteps > 0 ? maxVisibleSteps : null;
  const useCollapsedParent = inline && collapseEarlierIntoDropdown && history.entries.length >= 2;
  const currentIdx = Math.max(0, Math.min(history.entries.length - 1, history.cursor));
  const currentEntry = history.entries[currentIdx];
  const earlierEntries = useCollapsedParent
    ? history.entries
        .map((entry, idx) => ({ entry, idx }))
        .filter(({ idx }) => idx !== currentIdx)
    : [];
  const parentEntry =
    useCollapsedParent && earlierEntries.length > 0
      ? history.entries[Math.max(0, currentIdx - 1)] ?? earlierEntries[earlierEntries.length - 1].entry
      : null;

  const isTrimmedInline =
    !useCollapsedParent && effectiveMaxSteps !== null && history.entries.length > effectiveMaxSteps;
  const visibleEntries = isTrimmedInline
    ? history.entries
        .map((entry, idx) => ({ entry, idx }))
        .slice(history.entries.length - effectiveMaxSteps)
    : history.entries.map((entry, idx) => ({ entry, idx }));

  useEffect(() => {
    if (activeCrumbRef.current && scrollContainerRef.current) {
      activeCrumbRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
  }, [history.cursor, history.entries.length]);

  useEffect(() => {
    if (!parentMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        !target ||
        parentBtnRef.current?.contains(target) ||
        parentMenuRef.current?.contains(target)
      ) {
        return;
      }
      setParentMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setParentMenuOpen(false);
        parentBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [parentMenuOpen]);

  if (inline && history.entries.length < 2) {
    return null;
  }

  return (
    <nav
      data-label-keepout="true"
      aria-label="Navigation History"
      className={
        inline
          ? 'pointer-events-auto flex items-center gap-1 px-1.5 py-0.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-slate-800/80 bg-[#0a0f1c]/90 w-fit max-w-full shrink min-w-0 overflow-hidden'
          : 'pointer-events-auto flex items-center gap-1.5 px-2 py-0.5 sm:py-1 min-h-[44px] max-h-[44px] sm:min-h-0 sm:max-h-none phone:min-h-[44px]! phone:max-h-[44px]! rounded-lg border border-slate-800/90 bg-[#0a0f1c]/97 max-w-full shadow-lg hud-mount-bar hud-shimmer-panel overflow-hidden'
      }
    >
      {/* Back / Forward Controls */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onStepBack}
          disabled={!backEnabled}
          title={
            backEnabled
              ? `Back to ${history.entries[history.cursor - 1]?.label ?? 'previous view'}`
              : 'No previous location in history'
          }
          aria-label="Navigate back to previous location"
          className={`hud-touch-target flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 hud-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
            backEnabled
              ? 'text-slate-200 hover:text-white hover:bg-slate-800/80 cursor-pointer'
              : 'text-slate-400 cursor-not-allowed'
          }`}
        >
          <ArrowLeft className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className={inline ? 'hidden lg:inline' : 'hidden sm:inline'}>Back</span>
        </button>

        {forwardEnabled && (
          <button
            type="button"
            onClick={onStepForward}
            title={`Forward to ${history.entries[history.cursor + 1]?.label ?? 'next view'}`}
            aria-label="Navigate forward to next location"
            className="hud-touch-target p-1 rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
          >
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="h-3.5 w-px bg-slate-800 shrink-0" aria-hidden="true" />

      {/* Quiet Section Label */}
      {!inline && (
        <span className="hidden md:flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap shrink-0 select-none">
          <History className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
          <span>Path</span>
        </span>
      )}

      {useCollapsedParent && parentEntry && currentEntry ? (
        <div
          data-testid="path-collapsed-parent"
          className="flex items-center gap-0.5 min-w-0 shrink"
        >
          <button
            ref={parentBtnRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={parentMenuOpen}
            aria-label={`Earlier path levels (${parentEntry.label})`}
            title={`Jump to ${earlierEntries.length === 1 ? parentEntry.label : 'an earlier level in path'}`}
            onClick={() => {
              if (!parentMenuOpen && parentBtnRef.current) {
                const rect = parentBtnRef.current.getBoundingClientRect();
                setParentMenuPos({
                  top: Math.round(rect.bottom + 6),
                  left: Math.round(Math.max(12, Math.min(rect.left, window.innerWidth - 220))),
                });
              }
              setParentMenuOpen((o) => !o);
            }}
            className="hud-touch-target flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-700/80 bg-[#070b14] text-[11px] font-medium text-slate-200 hover:text-white hover:border-cyan-400/50 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
          >
            <span>{parentEntry.label}</span>
            <ChevronDown
              className={`w-3 h-3 text-slate-400 shrink-0 transition-transform ${
                parentMenuOpen ? 'rotate-180 text-cyan-300' : ''
              }`}
              aria-hidden="true"
            />
          </button>
          <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" aria-hidden="true" />
          <button
            type="button"
            aria-current="location"
            title={
              currentEntry.contextLabel
                ? `${currentEntry.label} · ${currentEntry.contextLabel} (${getKindShortTag(currentEntry.kind)})`
                : `${currentEntry.label} (${getKindShortTag(currentEntry.kind)})`
            }
            className={`hud-touch-target flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-default ${getKindAccentClass(
              currentEntry.kind,
              true
            )}`}
          >
            <span>{currentEntry.label}</span>
          </button>

          {parentMenuOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={parentMenuRef}
                role="menu"
                aria-label="Earlier path locations"
                style={
                  parentMenuPos
                    ? { top: `${parentMenuPos.top}px`, left: `${parentMenuPos.left}px` }
                    : undefined
                }
                className="fixed z-[95] min-w-[180px] max-w-[260px] rounded-xl border border-slate-700/90 bg-[#0a0f1c]/98 p-1.5 shadow-2xl space-y-0.5 hud-popover-enter"
              >
                {earlierEntries.map(({ entry, idx }) => (
                  <button
                    key={`${entry.key}-${idx}`}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onJumpToIndex(idx);
                      setParentMenuOpen(false);
                    }}
                    className="hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800/85 cursor-pointer transition-colors"
                  >
                    <span className="truncate">{entry.label}</span>
                    <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                      {getKindShortTag(entry.kind)}
                    </span>
                  </button>
                ))}
              </div>,
              document.body
            )}
        </div>
      ) : (
        /* Scrollable Breadcrumb Trail */
        <ol
          ref={scrollContainerRef}
          className={`flex flex-nowrap items-center gap-0.5 overflow-x-auto orrery-scroll min-w-0 ${
            inline ? '' : 'flex-1'
          }`}
        >
          {!inline && history.entries.length > 2 && (
            <li className="flex sm:hidden phone:flex! items-center shrink-0 text-slate-400" aria-hidden="true">
              <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
            </li>
          )}
          {isTrimmedInline && (
            <li className="flex items-center shrink-0 text-slate-400" aria-hidden="true">
              <ChevronLeft className="w-3 h-3 shrink-0" />
            </li>
          )}
          {visibleEntries.map(({ entry, idx }, visiblePos: number) => {
            const isCurrent = idx === history.cursor;
            const isFuture = idx > history.cursor;
            const hideOnPhone =
              !inline && history.entries.length > 2 && idx < history.entries.length - 2;
            const showChevron = inline ? visiblePos > 0 : idx > 0;
            return (
              <li
                key={`${entry.key}-${idx}`}
                className={`${hideOnPhone ? 'hidden sm:flex phone:hidden!' : 'flex'} items-center gap-0.5 shrink-0 hud-crumb-enter`}
              >
                {showChevron && (
                  <ChevronRight
                    className={`${
                      !inline && history.entries.length > 2 && idx === history.entries.length - 2
                        ? 'hidden sm:block phone:hidden!'
                        : ''
                    } w-3 h-3 shrink-0 ${
                      isFuture ? 'text-slate-700' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <button
                  ref={isCurrent ? activeCrumbRef : null}
                  type="button"
                  aria-current={isCurrent ? 'location' : undefined}
                  onClick={() => {
                    if (!isCurrent) onJumpToIndex(idx);
                  }}
                  title={
                    entry.contextLabel
                      ? `${entry.label} · ${entry.contextLabel} (${getKindShortTag(entry.kind)})`
                      : `${entry.label} (${getKindShortTag(entry.kind)})`
                  }
                  className={`hud-touch-target flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 hud-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                    isCurrent
                      ? `${getKindAccentClass(entry.kind, true)} cursor-default`
                      : isFuture
                        ? 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/60 cursor-pointer'
                        : `${getKindAccentClass(entry.kind, false)} cursor-pointer`
                  }`}
                >
                  <span>{entry.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {/* Step Counter & Clear */}
      {hasTrail && !inline && (
        <>
          <div className="h-3.5 w-px bg-slate-800 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline font-mono-tabular text-caption-2 text-slate-400 whitespace-nowrap shrink-0 select-none">
            {history.cursor + 1}/{history.entries.length}
          </span>
          <button
            type="button"
            onClick={onClearHistory}
            title="Clear navigation trail"
            aria-label="Clear navigation history"
            className="hud-touch-target p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
          </button>
        </>
      )}
    </nav>
  );
};
