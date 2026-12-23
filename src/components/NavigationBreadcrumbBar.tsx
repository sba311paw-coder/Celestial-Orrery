import React, { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, History, RotateCcw } from 'lucide-react';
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
}) => {
  const scrollContainerRef = useRef<HTMLOListElement | null>(null);
  const activeCrumbRef = useRef<HTMLButtonElement | null>(null);

  const backEnabled = canStepBack(history);
  const forwardEnabled = canStepForward(history);
  const hasTrail = history.entries.length > 1;
  const effectiveMaxSteps =
    typeof maxVisibleSteps === 'number' && maxVisibleSteps > 0 ? maxVisibleSteps : null;
  const isTrimmedInline =
    effectiveMaxSteps !== null && history.entries.length > effectiveMaxSteps;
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
              : 'text-slate-600 cursor-not-allowed'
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

      {/* Scrollable Breadcrumb Trail */}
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
                    isFuture ? 'text-slate-700' : 'text-slate-600'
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
                      ? 'text-slate-500 border-transparent hover:text-slate-200 hover:bg-slate-800/60 cursor-pointer'
                      : `${getKindAccentClass(entry.kind, false)} cursor-pointer`
                }`}
              >
                <span>{entry.label}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {/* Step Counter & Clear */}
      {hasTrail && !inline && (
        <>
          <div className="h-3.5 w-px bg-slate-800 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline font-mono-tabular text-[10px] text-slate-500 whitespace-nowrap shrink-0 select-none">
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
