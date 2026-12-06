import React, { useMemo, useState } from 'react';
import {
  ActiveEclipseTelemetry,
  OrbitalEvent,
  OrbitalEventCategory,
} from '../data/orbitalEvents';

interface OrbitalEventTickerProps {
  systemLabel: string;
  events: OrbitalEvent[];
  activeEclipses: ActiveEclipseTelemetry[];
  focusedBodyId?: string | null;
  currentSimDays: number;
  eclipseDilatedSpeed?: number | null;
  formatEpochDate: (simDays: number) => string;
  onJumpToEvent: (event: OrbitalEvent) => void;
  onSelectActiveEclipse?: (eclipse: ActiveEclipseTelemetry) => void;
}

type TickerFilter = 'all' | 'transits-eclipses';

function formatCountdown(deltaDays: number): string {
  const safe = Math.max(0, deltaDays);
  if (safe < 0.02) return 'Now';
  if (safe < 1) return `T-${(safe * 24).toFixed(1)}h`;
  if (safe < 100) return `T-${safe.toFixed(1)}d`;
  return `T-${Math.round(safe)}d`;
}

function formatRemainingDuration(days: number): string {
  const safe = Math.max(0, days);
  if (safe <= 1e-5) return '0m';
  const totalMins = Math.round(safe * 1440);
  if (totalMins < 60) return `${Math.max(1, totalMins)}m`;
  if (safe < 1.0) {
    const hrs = (safe * 24).toFixed(1);
    return `${hrs}h`;
  }
  return `${safe.toFixed(1)}d`;
}

function formatEclipsePhaseLabel(phase: ActiveEclipseTelemetry['phase']): string {
  switch (phase) {
    case 'total':
      return 'Total';
    case 'partial':
      return 'Partial';
    case 'penumbral':
      return 'Penumbral';
  }
}

function getCategoryColorClass(category: OrbitalEventCategory): string {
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

export const OrbitalEventTicker: React.FC<OrbitalEventTickerProps> = ({
  systemLabel,
  events,
  activeEclipses,
  focusedBodyId = null,
  currentSimDays,
  eclipseDilatedSpeed = null,
  formatEpochDate,
  onJumpToEvent,
  onSelectActiveEclipse,
}) => {
  const [filter, setFilter] = useState<TickerFilter>('all');

  const transitEclipseEvents = useMemo(
    () => events.filter((ev) => ev.kind === 'transit' || ev.kind === 'eclipse'),
    [events]
  );

  const sortedActiveEclipses = useMemo(() => {
    const liveOnly = activeEclipses.filter((ae) => ae.status !== 'imminent');
    if (liveOnly.length <= 1) return liveOnly;
    return [...liveOnly].sort((a, b) => {
      const aFocused = focusedBodyId === a.planetId ? 0 : 1;
      const bFocused = focusedBodyId === b.planetId ? 0 : 1;
      if (aFocused !== bFocused) return aFocused - bFocused;
      return a.impactParam - b.impactParam;
    });
  }, [activeEclipses, focusedBodyId]);

  const primaryEclipse = sortedActiveEclipses[0] ?? null;

  const displayedEvents = filter === 'transits-eclipses' ? transitEclipseEvents : events;

  const renderEventItem = (ev: OrbitalEvent, keySuffix: string) => {
    const deltaDays = ev.simDays - currentSimDays;
    const dateLabel = formatEpochDate(ev.simDays);
    const isCurrentlyLive = sortedActiveEclipses.some(
      (ae) =>
        ae.kind === ev.category &&
        ae.planetId === ev.primaryBodyId &&
        ae.moonId === ev.moonId &&
        Math.abs(deltaDays) < 1.5
    );

    return (
      <button
        key={`${ev.id}-${keySuffix}`}
        type="button"
        onClick={() => onJumpToEvent(ev)}
        title={`Jump simulation to ${ev.label}: ${ev.title} (${ev.detail})`}
        className="flex items-center gap-2 px-3.5 h-9 border-r border-slate-800/75 text-xs whitespace-nowrap shrink-0 hover:bg-slate-800/55 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-cyan-400 transition-colors cursor-pointer"
      >
        <span className={`font-medium ${getCategoryColorClass(ev.category)}`}>{ev.label}</span>
        <span className="text-slate-600" aria-hidden="true">
          ·
        </span>
        <span className="font-medium text-slate-100">{ev.title}</span>
        {ev.detail && (
          <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300">
            {ev.detail}
          </span>
        )}
        <span
          className={`font-mono-tabular text-[11px] ${
            isCurrentlyLive
              ? ev.category === 'solar-eclipse'
                ? 'text-amber-300 font-semibold'
                : 'text-rose-300 font-semibold'
              : 'text-slate-400'
          }`}
        >
          {isCurrentlyLive ? 'Live' : formatCountdown(deltaDays)}
        </span>
        {dateLabel && (
          <span className="font-mono-tabular text-[11px] text-slate-500">
            {dateLabel}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      aria-label="Upcoming orbital events timeline"
      className="fixed bottom-0 left-0 right-0 z-40 h-9 flex items-center border-t border-slate-800/90 bg-[#070b14]/96 text-slate-200 select-none"
    >
      {/* Left Label Anchor & Transit/Eclipse Geometry Filter */}
      <div className="relative z-10 flex items-center gap-2 px-3 sm:px-4 h-full border-r border-slate-800/90 bg-[#0a0f1c] shrink-0">
        <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
          Upcoming Events
        </span>
        <span className="hidden sm:inline text-slate-600" aria-hidden="true">
          ·
        </span>
        <span className="hidden sm:inline text-[11px] text-cyan-300 font-medium whitespace-nowrap">
          {systemLabel}
        </span>

        <div
          role="group"
          aria-label="Filter orbital events"
          className="flex items-center gap-0.5 ml-1 p-0.5 rounded border border-slate-800 bg-[#060a14]"
        >
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'all'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({events.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('transits-eclipses')}
            aria-pressed={filter === 'transits-eclipses'}
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'transits-eclipses'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-400 border border-transparent hover:text-slate-200'
            }`}
          >
            Transits &amp; Eclipses ({transitEclipseEvents.length})
          </button>
        </div>
      </div>

      {/* Live Telemetry Eclipse Detector Alert */}
      <div role="status" aria-live="polite" className="contents">
        {primaryEclipse && (() => {
          const isSolar = primaryEclipse.kind === 'solar-eclipse';
          const remainingDays = Math.max(0, primaryEclipse.endSimDays - currentSimDays);
          const obscurationPct = Math.round(primaryEclipse.obscuration * 100);
          return (
            <button
              type="button"
              onClick={() => onSelectActiveEclipse?.(primaryEclipse)}
              title={`Click to Focus & Slow-Mo inspect · ${sortedActiveEclipses
                .map(
                  (ae) =>
                    `${ae.label}: ${ae.planetName} · ${ae.moonName} (${formatEclipsePhaseLabel(ae.phase)}, ${Math.round(ae.obscuration * 100)}%, b=${ae.impactParam.toFixed(2)})`
                )
                .join(' | ')}`}
              className={`relative z-10 flex items-center gap-1.5 px-3 h-full border-r text-xs whitespace-nowrap shrink-0 max-w-[58vw] sm:max-w-none overflow-hidden shadow-[6px_0_14px_rgba(5,7,13,0.95)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset ${
                isSolar
                  ? 'bg-[#1a1207] border-amber-400/60 hover:bg-[#241908] focus-visible:ring-amber-400'
                  : 'bg-[#1b0b13] border-rose-400/60 hover:bg-[#270e1a] focus-visible:ring-rose-400'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full animate-pulse shrink-0 ${
                  isSolar
                    ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                    : 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]'
                }`}
              />
              <span
                className={`font-mono-tabular text-[10px] font-semibold uppercase tracking-wider px-1 py-0.5 rounded border ${
                  isSolar
                    ? 'bg-amber-500/25 border-amber-400/55 text-amber-200'
                    : 'bg-rose-500/25 border-rose-400/55 text-rose-200'
                }`}
              >
                Live
              </span>
              <span className={`font-semibold ${isSolar ? 'text-amber-300' : 'text-rose-300'}`}>
                {primaryEclipse.label}
              </span>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="font-medium text-slate-100 truncate">
                {primaryEclipse.shortPlanetName} · {primaryEclipse.moonName}
              </span>
              <span className="hidden sm:inline font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700/80 text-slate-200">
                {formatEclipsePhaseLabel(primaryEclipse.phase)} · {obscurationPct}% · T-
                {formatRemainingDuration(remainingDays)}
              </span>
              {eclipseDilatedSpeed !== null && (
                <span className="hidden lg:inline font-mono-tabular text-[9.5px] font-semibold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-amber-200">
                  Slow-Mo
                </span>
              )}
              {sortedActiveEclipses.length > 1 && (
                <span className="font-mono-tabular text-[10px] px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                  +{sortedActiveEclipses.length - 1}
                </span>
              )}
            </button>
          );
        })()}
      </div>

      {/* Continuous Timeline Ticker Track (pauses on hover/focus; scrollable on reduced motion) */}
      <div className="orrery-ticker-wrap flex-1 min-w-0 h-full overflow-hidden motion-reduce:overflow-x-auto orrery-scroll">
        {displayedEvents.length === 0 ? (
          <div className="flex items-center h-full px-4 text-xs text-slate-500 whitespace-nowrap">
            {filter === 'transits-eclipses'
              ? 'No solar transits or eclipses predicted in current lookahead window'
              : 'No upcoming orbital alignments in lookahead window'}
          </div>
        ) : (
          <div className="orrery-ticker-track h-full">
            <div className="flex items-center h-full shrink-0">
              {displayedEvents.map((ev) => renderEventItem(ev, 'a'))}
            </div>
            <div
              aria-hidden="true"
              className="flex items-center h-full shrink-0 motion-reduce:hidden"
            >
              {displayedEvents.map((ev) => renderEventItem(ev, 'b'))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
