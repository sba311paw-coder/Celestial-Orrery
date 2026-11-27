import React from 'react';
import { OrbitalEvent, OrbitalEventKind } from '../data/orbitalEvents';

interface OrbitalEventTickerProps {
  systemLabel: string;
  events: OrbitalEvent[];
  currentSimDays: number;
  formatEpochDate: (simDays: number) => string;
  onJumpToEvent: (event: OrbitalEvent) => void;
}

function formatCountdown(deltaDays: number): string {
  const safe = Math.max(0, deltaDays);
  if (safe < 0.02) return 'Now';
  if (safe < 1) return `T-${(safe * 24).toFixed(1)}h`;
  if (safe < 100) return `T-${safe.toFixed(1)}d`;
  return `T-${Math.round(safe)}d`;
}

function getKindColorClass(kind: OrbitalEventKind): string {
  switch (kind) {
    case 'transit':
      return 'text-cyan-300';
    case 'conjunction':
      return 'text-amber-300';
    case 'opposition':
      return 'text-emerald-300';
    case 'periapsis':
      return 'text-violet-300';
    case 'eclipse':
      return 'text-rose-300';
    default:
      return 'text-slate-300';
  }
}

export const OrbitalEventTicker: React.FC<OrbitalEventTickerProps> = ({
  systemLabel,
  events,
  currentSimDays,
  formatEpochDate,
  onJumpToEvent,
}) => {
  const renderEventItem = (ev: OrbitalEvent, keySuffix: string) => {
    const deltaDays = ev.simDays - currentSimDays;
    const dateLabel = formatEpochDate(ev.simDays);

    return (
      <button
        key={`${ev.id}-${keySuffix}`}
        type="button"
        onClick={() => onJumpToEvent(ev)}
        title={`Jump simulation to ${ev.label}: ${ev.title} (${ev.detail})`}
        className="flex items-center gap-2 px-3.5 h-9 border-r border-slate-800/75 text-xs whitespace-nowrap shrink-0 hover:bg-slate-800/55 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-cyan-400 transition-colors cursor-pointer"
      >
        <span className={`font-medium ${getKindColorClass(ev.kind)}`}>{ev.label}</span>
        <span className="text-slate-600" aria-hidden="true">
          ·
        </span>
        <span className="font-medium text-slate-100">{ev.title}</span>
        <span className="font-mono-tabular text-[11px] text-slate-400">
          {formatCountdown(deltaDays)}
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
      {/* Left Label Anchor */}
      <div className="flex items-center gap-2 px-3 sm:px-4 h-full border-r border-slate-800/90 bg-[#0a0f1c] shrink-0">
        <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
          Upcoming Events
        </span>
        <span className="hidden sm:inline text-slate-600" aria-hidden="true">
          ·
        </span>
        <span className="hidden sm:inline text-[11px] text-cyan-300 font-medium whitespace-nowrap">
          {systemLabel}
        </span>
      </div>

      {/* Continuous Timeline Ticker Track (pauses on hover/focus; scrollable on reduced motion) */}
      <div className="orrery-ticker-wrap flex-1 min-w-0 h-full overflow-hidden motion-reduce:overflow-x-auto orrery-scroll">
        {events.length === 0 ? (
          <div className="flex items-center h-full px-4 text-xs text-slate-500 whitespace-nowrap">
            No upcoming orbital alignments in lookahead window
          </div>
        ) : (
          <div className="orrery-ticker-track h-full">
            <div className="flex items-center h-full shrink-0">
              {events.map((ev) => renderEventItem(ev, 'a'))}
            </div>
            <div
              aria-hidden="true"
              className="flex items-center h-full shrink-0 motion-reduce:hidden"
            >
              {events.map((ev) => renderEventItem(ev, 'b'))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
