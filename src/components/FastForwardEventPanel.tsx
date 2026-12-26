import React, { useMemo } from 'react';
import { Crosshair, FastForward, SkipForward, X } from 'lucide-react';
import {
  ActiveFastForwardState,
  FAST_FORWARD_CATEGORIES,
  FAST_FORWARD_WARP_PRESETS,
  FastForwardEventCategory,
  FastForwardWarpSpeedId,
  filterFutureEventsForFastForward,
  findNextEventForFastForward,
  formatFastForwardCountdown,
  formatFastForwardRate,
} from '../data/fastForwardEvent';
import { OrbitalEvent, OrbitalEventCategory } from '../data/orbitalEvents';
import { usePhoneSheet } from './SheetFold';

function getCategoryAccent(category: OrbitalEventCategory): string {
  switch (category) {
    case 'solar-transit':
      return 'text-cyan-300';
    case 'solar-eclipse':
      return 'text-amber-300';
    case 'lunar-eclipse':
    case 'secondary-eclipse':
    case 'planetary-eclipse':
      return 'text-rose-300';
    case 'opposition':
      return 'text-emerald-300';
    case 'conjunction':
      return 'text-sky-300';
    case 'periapsis':
      return 'text-violet-300';
    default:
      return 'text-slate-300';
  }
}

export interface FastForwardEventPanelProps {
  isOpen: boolean;
  systemName: string;
  events: OrbitalEvent[];
  currentSimDays: number;
  focusedBodyId: string | null;
  category: FastForwardEventCategory;
  warpSpeedId: FastForwardWarpSpeedId;
  autoFocusBody: boolean;
  activeFastForward: ActiveFastForwardState | null;
  formatEpochDate: (simDays: number) => string;
  onChangeCategory: (category: FastForwardEventCategory) => void;
  onChangeWarpSpeed: (speedId: FastForwardWarpSpeedId) => void;
  onToggleAutoFocusBody: () => void;
  onStartFastForward: (event: OrbitalEvent) => void;
  onJumpToEvent: (event: OrbitalEvent) => void;
  onClose: () => void;
}

export const FastForwardEventPanel: React.FC<FastForwardEventPanelProps> = ({
  isOpen,
  systemName,
  events,
  currentSimDays,
  focusedBodyId,
  category,
  warpSpeedId,
  autoFocusBody,
  activeFastForward,
  formatEpochDate,
  onChangeCategory,
  onChangeWarpSpeed,
  onToggleAutoFocusBody,
  onStartFastForward,
  onJumpToEvent,
  onClose,
}) => {
  const sheet = usePhoneSheet({ id: 'fastForward', open: isOpen, onClose });
  const matchingEvents = useMemo(
    () => filterFutureEventsForFastForward(events, currentSimDays, category),
    [events, currentSimDays, category]
  );

  const recommendedNext = useMemo(
    () => findNextEventForFastForward(events, currentSimDays, category, focusedBodyId),
    [events, currentSimDays, category, focusedBodyId]
  );

  if (!isOpen) return null;

  return (
    <section
      {...sheet.rootProps}
      role="dialog"
      aria-label="Fast Forward to Orbital Event"
      style={{
        bottom: 'calc(var(--hud-bottom, 68px) + 8px)',
        ...sheet.style,
      }}
      className="pointer-events-auto fixed left-[max(0.75rem,env(safe-area-inset-left,0px))] sm:left-[max(1rem,env(safe-area-inset-left,0px))] z-40 w-[min(430px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-16px)] flex flex-col rounded-xl border border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl overflow-hidden hud-shimmer-panel"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
        <div className="flex items-center gap-2 min-w-0">
          <FastForward className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-xs font-semibold text-white truncate">
              Fast Forward to Event
            </h2>
            <p className="text-caption-2 text-slate-400 truncate">
              {systemName} · Smooth orbital time-warp to alignment
            </p>
          </div>
        </div>
        {sheet.foldButton}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Fast Forward Event panel"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Category Filter & Warp Speed Controls */}
      <div className="px-3.5 py-2.5 space-y-2.5 border-b border-slate-800/80">
        <div
          role="group"
          aria-label="Event category filter"
          className="flex items-center gap-1 overflow-x-auto orrery-scroll pb-0.5"
        >
          {FAST_FORWARD_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onChangeCategory(cat.id)}
                aria-pressed={active}
                className={`px-2 py-1 rounded-md text-caption-2 font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                    : 'border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                {cat.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-caption-2 text-slate-400 whitespace-nowrap">Warp Speed</span>
            <div
              role="group"
              aria-label="Fast forward warp speed"
              className="flex items-center gap-0.5 p-0.5 rounded-md border border-slate-800 bg-[#070b14]"
            >
              {FAST_FORWARD_WARP_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeWarpSpeed(preset.id)}
                  aria-pressed={warpSpeedId === preset.id}
                  title={preset.label}
                  className={`px-2 py-0.5 rounded text-caption-2 font-mono-tabular transition-colors cursor-pointer whitespace-nowrap ${
                    warpSpeedId === preset.id
                      ? 'bg-cyan-500/25 text-cyan-100'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex items-center gap-1.5 text-caption-2 text-slate-300 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoFocusBody}
              onChange={onToggleAutoFocusBody}
              className="accent-cyan-400 cursor-pointer"
            />
            <span>Focus body</span>
          </label>
        </div>

        {/* One-Click Primary Fast Forward CTA */}
        {recommendedNext ? (
          <button
            type="button"
            onClick={() => onStartFastForward(recommendedNext)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-cyan-400/65 bg-cyan-500/20 hover:bg-cyan-500/30 text-left transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-cyan-100 truncate">
                Fast Forward to {recommendedNext.label}: {recommendedNext.title}
              </div>
              <div className="text-caption-2 font-mono-tabular text-cyan-200/80 truncate mt-0.5">
                {formatFastForwardCountdown(recommendedNext.simDays - currentSimDays)} ·{' '}
                {formatEpochDate(recommendedNext.simDays)}
                {recommendedNext.detail ? ` · ${recommendedNext.detail}` : ''}
              </div>
            </div>
            <FastForward className="w-4 h-4 text-cyan-200 shrink-0" aria-hidden="true" />
          </button>
        ) : (
          <div className="px-3 py-2 rounded-lg border border-slate-800 bg-slate-950/60 text-[11px] text-slate-400">
            No upcoming events match this category in the current lookahead window.
          </div>
        )}
      </div>

      {/* Upcoming Matching Event Queue */}
      <div className="max-h-56 overflow-y-auto orrery-scroll divide-y divide-slate-800/70">
        {matchingEvents.slice(0, 8).map((ev) => {
          const isCurrentTarget = activeFastForward?.event.id === ev.id;
          const deltaDays = ev.simDays - currentSimDays;
          return (
            <div
              key={ev.id}
              className={`flex items-center justify-between gap-2 px-3.5 py-2 transition-colors ${
                isCurrentTarget ? 'bg-cyan-500/12' : 'hover:bg-slate-800/40'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className={`font-medium whitespace-nowrap ${getCategoryAccent(ev.category)}`}>
                    {ev.label}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-medium text-slate-100 truncate">{ev.title}</span>
                </div>
                <div className="flex items-center gap-1.5 text-caption-2 font-mono-tabular text-slate-400 mt-0.5">
                  <span className="text-slate-300">{formatFastForwardCountdown(deltaDays)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatEpochDate(ev.simDays)}</span>
                  {ev.detail && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-400 truncate">{ev.detail}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onStartFastForward(ev)}
                  title={`Smoothly fast forward to ${ev.label}: ${ev.title}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-500/45 bg-cyan-500/14 hover:bg-cyan-500/26 text-caption-2 font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FastForward className="w-3 h-3" aria-hidden="true" />
                  <span>Warp</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onJumpToEvent(ev);
                    onClose();
                  }}
                  title={`Instantly jump to ${ev.label}: ${ev.title}`}
                  className="p-1 rounded-md border border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <Crosshair className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {sheet.foldedBar}
    </section>
  );
};

export interface FastForwardWarpHudProps {
  activeFastForward: ActiveFastForwardState;
  progress: number;
  remainingDays: number;
  instantaneousRateDaysPerSec: number;
  onSnapNow: () => void;
  onCancel: () => void;
}

export const FastForwardWarpHud: React.FC<FastForwardWarpHudProps> = ({
  activeFastForward,
  progress,
  remainingDays,
  instantaneousRateDaysPerSec,
  onSnapNow,
  onCancel,
}) => {
  return (
    <div
      role="status"
      aria-label="Fast forwarding to orbital event"
      className="pointer-events-auto fixed top-[var(--hud-top,128px)] left-1/2 -translate-x-1/2 z-30 max-w-[94vw] rounded-xl border border-cyan-400/60 bg-[#0a0f1c]/97 shadow-2xl overflow-hidden"
    >
      <div className="flex items-center gap-2.5 px-3.5 py-2">
        <FastForward className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
        <span className="text-[11px] font-semibold text-cyan-200 whitespace-nowrap">
          Fast Forward
        </span>
        <span className="text-slate-400" aria-hidden="true">
          ·
        </span>
        <span className="text-xs font-medium text-white truncate max-w-[170px] sm:max-w-[240px]">
          {activeFastForward.event.label}: {activeFastForward.event.title}
        </span>
        <span className="font-mono-tabular text-[11px] text-amber-200 whitespace-nowrap">
          {formatFastForwardCountdown(remainingDays)}
        </span>
        <span className="hidden sm:inline font-mono-tabular text-caption-2 text-slate-400 whitespace-nowrap">
          +{formatFastForwardRate(instantaneousRateDaysPerSec)}
        </span>

        <div className="w-px h-4 bg-slate-800 shrink-0" />

        <button
          type="button"
          onClick={onSnapNow}
          title="Snap immediately to event epoch"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-400/50 bg-cyan-500/18 hover:bg-cyan-500/28 text-caption-2 font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
        >
          <SkipForward className="w-3 h-3" aria-hidden="true" />
          <span>Snap</span>
        </button>
        <button
          type="button"
          onClick={onCancel}
          title="Cancel fast forward"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/45 bg-rose-500/14 hover:bg-rose-500/24 text-caption-2 font-medium text-rose-100 transition-colors cursor-pointer whitespace-nowrap"
        >
          <X className="w-3 h-3" aria-hidden="true" />
          <span>Stop</span>
        </button>
      </div>
      <div className="h-[2.5px] w-full bg-slate-800/90">
        <div
          className="h-full bg-cyan-400 transition-[width] duration-75 ease-linear"
          style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }}
        />
      </div>
    </div>
  );
};
