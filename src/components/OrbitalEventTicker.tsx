import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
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
  isPlaying?: boolean;
  formatEpochDate: (simDays: number) => string;
  onJumpToEvent: (event: OrbitalEvent) => void;
  onSelectActiveEclipse?: (eclipse: ActiveEclipseTelemetry) => void;
}

type TickerFilter = 'all' | 'transits-eclipses';

const ECLIPSE_DWELL_MS = 3500;
const ECLIPSE_VALUE_REFRESH_MS = 850;
const COUNTDOWN_REFRESH_MS = 1000;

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

function getEclipseIdentity(ae: ActiveEclipseTelemetry): string {
  return `${ae.kind}:${ae.planetId}:${ae.moonId}`;
}

export const OrbitalEventTicker: React.FC<OrbitalEventTickerProps> = ({
  systemLabel,
  events,
  activeEclipses,
  focusedBodyId = null,
  currentSimDays,
  isPlaying = true,
  formatEpochDate,
  onJumpToEvent,
  onSelectActiveEclipse,
}) => {
  const [filter, setFilter] = useState<TickerFilter>('all');
  const [tickerPaused, setTickerPaused] = useState<boolean>(false);
  const [badgeHovered, setBadgeHovered] = useState<boolean>(false);

  // Calm 1Hz countdown readout clock (instant on pause, system switch, or manual epoch jump)
  const [displaySimDays, setDisplaySimDays] = useState<number>(currentSimDays);
  const lastCountdownMsRef = useRef<number>(0);
  const prevSimDaysRef = useRef<number>(currentSimDays);
  const prevSystemRef = useRef<string>(systemLabel);

  useEffect(() => {
    const now = performance.now();
    const systemChanged = prevSystemRef.current !== systemLabel;
    const prevDays = prevSimDaysRef.current;
    prevSimDaysRef.current = currentSimDays;

    const jumped = Math.abs(currentSimDays - prevDays) > 25;
    if (systemChanged || !isPlaying || jumped) {
      prevSystemRef.current = systemLabel;
      lastCountdownMsRef.current = now;
      setDisplaySimDays(currentSimDays);
      return;
    }

    if (now - lastCountdownMsRef.current >= COUNTDOWN_REFRESH_MS) {
      lastCountdownMsRef.current = now;
      setDisplaySimDays(currentSimDays);
    }
  }, [currentSimDays, isPlaying, systemLabel]);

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

  // Latch LIVE eclipse badge with a readable 3.5s minimum dwell so rapid moon transits never flash unreadably
  const [latchedEclipseState, setLatchedEclipseState] = useState<{
    primary: ActiveEclipseTelemetry | null;
    extraCount: number;
    all: ActiveEclipseTelemetry[];
  }>({
    primary: sortedActiveEclipses[0] ?? null,
    extraCount: Math.max(0, sortedActiveEclipses.length - 1),
    all: sortedActiveEclipses,
  });

  const latchMetaRef = useRef<{
    id: string;
    systemLabel: string;
    shownAtMs: number;
    lastValueUpdateMs: number;
  }>({
    id: sortedActiveEclipses[0] ? getEclipseIdentity(sortedActiveEclipses[0]) : '',
    systemLabel,
    shownAtMs: 0,
    lastValueUpdateMs: 0,
  });

  useEffect(() => {
    const now = performance.now();
    const incomingPrimary = sortedActiveEclipses[0] ?? null;
    const incomingId = incomingPrimary ? getEclipseIdentity(incomingPrimary) : '';
    const systemChanged = latchMetaRef.current.systemLabel !== systemLabel;

    // Immediate sync when switching star system or when simulation is paused
    if (systemChanged || !isPlaying) {
      latchMetaRef.current = {
        id: incomingId,
        systemLabel,
        shownAtMs: now,
        lastValueUpdateMs: now,
      };
      setLatchedEclipseState({
        primary: incomingPrimary,
        extraCount: Math.max(0, sortedActiveEclipses.length - 1),
        all: sortedActiveEclipses,
      });
      return;
    }

    // Never swap or clear the badge while the user is hovering to read or click it
    if (badgeHovered) {
      return;
    }

    const currentId = latchMetaRef.current.id;
    const elapsedSinceShown = now - latchMetaRef.current.shownAtMs;

    // No badge currently shown -> show incoming immediately
    if (!currentId && incomingPrimary) {
      latchMetaRef.current = {
        id: incomingId,
        systemLabel,
        shownAtMs: now,
        lastValueUpdateMs: now,
      };
      setLatchedEclipseState({
        primary: incomingPrimary,
        extraCount: Math.max(0, sortedActiveEclipses.length - 1),
        all: sortedActiveEclipses,
      });
      return;
    }

    // Same eclipse still active -> gently refresh b-value at calm 850ms cadence
    if (currentId && incomingPrimary && currentId === incomingId) {
      if (now - latchMetaRef.current.lastValueUpdateMs >= ECLIPSE_VALUE_REFRESH_MS) {
        latchMetaRef.current.lastValueUpdateMs = now;
        setLatchedEclipseState({
          primary: incomingPrimary,
          extraCount: Math.max(0, sortedActiveEclipses.length - 1),
          all: sortedActiveEclipses,
        });
      }
      return;
    }

    // Focused planet just entered an eclipse -> prioritize it after brief 1.2s guard
    const incomingMatchesFocus =
      Boolean(focusedBodyId) && incomingPrimary?.planetId === focusedBodyId;
    const requiredDwellMs = incomingMatchesFocus ? 1200 : ECLIPSE_DWELL_MS;

    const commitIncoming = () => {
      const ts = performance.now();
      latchMetaRef.current = {
        id: incomingId,
        systemLabel,
        shownAtMs: ts,
        lastValueUpdateMs: ts,
      };
      setLatchedEclipseState({
        primary: incomingPrimary,
        extraCount: Math.max(0, sortedActiveEclipses.length - 1),
        all: sortedActiveEclipses,
      });
    };

    if (elapsedSinceShown >= requiredDwellMs) {
      commitIncoming();
      return;
    }

    const remainingMs = Math.max(50, requiredDwellMs - elapsedSinceShown);
    const timer = window.setTimeout(commitIncoming, remainingMs);
    return () => window.clearTimeout(timer);
  }, [sortedActiveEclipses, systemLabel, isPlaying, focusedBodyId, badgeHovered]);

  const primaryEclipse = latchedEclipseState.primary;
  const displayedEvents = filter === 'transits-eclipses' ? transitEclipseEvents : events;

  // Dynamic relaxed scroll duration (~38-45 px/s) regardless of how many events are queued
  const tickerDurationSec = Math.max(85, Math.round(displayedEvents.length * 8.5));

  const renderEventItem = (ev: OrbitalEvent, keySuffix: string) => {
    const deltaDays = ev.simDays - displaySimDays;
    const dateLabel = formatEpochDate(ev.simDays);
    const isCurrentlyLive = latchedEclipseState.all.some(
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
      <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-4 h-full border-r border-slate-800/90 bg-[#0a0f1c] shrink-0">
        <span className="hidden sm:inline text-[11px] font-medium text-slate-300 whitespace-nowrap">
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
          className="flex items-center gap-0.5 sm:ml-1 p-0.5 rounded border border-slate-800 bg-[#060a14]"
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
            <span className="hidden sm:inline">Transits &amp; </span>Eclipses ({transitEclipseEvents.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setTickerPaused((p) => !p)}
          aria-pressed={tickerPaused}
          aria-label={tickerPaused ? 'Resume events ticker scroll' : 'Pause events ticker scroll'}
          title={tickerPaused ? 'Resume events ticker scroll' : 'Pause events ticker scroll to read'}
          className={`p-1 rounded border transition-colors cursor-pointer shrink-0 ${
            tickerPaused
              ? 'border-cyan-400/50 bg-cyan-500/18 text-cyan-200'
              : 'border-slate-800 bg-[#060a14] text-slate-400 hover:text-slate-200'
          }`}
        >
          {tickerPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
        </button>
      </div>

      {/* Live Telemetry Eclipse Detector Alert (3.5s minimum readable dwell + hover hold) */}
      <div role="status" aria-live="polite" className="contents">
        {primaryEclipse && (
          <button
            type="button"
            onPointerEnter={() => setBadgeHovered(true)}
            onPointerLeave={() => setBadgeHovered(false)}
            onClick={() => onSelectActiveEclipse?.(primaryEclipse)}
            title={latchedEclipseState.all
              .map(
                (ae) =>
                  `${ae.label}: ${ae.planetName} · ${ae.moonName} (${formatEclipsePhaseLabel(ae.phase)}, b=${ae.impactParam.toFixed(2)})`
              )
              .join(' | ')}
            className={`flex items-center gap-1.5 px-3 h-full border-r text-xs whitespace-nowrap shrink-0 max-w-[52vw] sm:max-w-none overflow-hidden transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset ${
              primaryEclipse.kind === 'solar-eclipse'
                ? 'bg-amber-500/12 border-amber-500/40 hover:bg-amber-500/20 focus-visible:ring-amber-400'
                : 'bg-rose-500/12 border-rose-500/40 hover:bg-rose-500/20 focus-visible:ring-rose-400'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                primaryEclipse.kind === 'solar-eclipse'
                  ? 'bg-amber-400'
                  : 'bg-rose-400'
              }`}
            />
            <span
              className={`font-mono-tabular text-[10px] font-semibold uppercase tracking-wider px-1 py-0.5 rounded border ${
                primaryEclipse.kind === 'solar-eclipse'
                  ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                  : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
              }`}
            >
              Live
            </span>
            <span
              className={`font-semibold ${
                primaryEclipse.kind === 'solar-eclipse' ? 'text-amber-300' : 'text-rose-300'
              }`}
            >
              {primaryEclipse.label}
            </span>
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-slate-100 truncate">
              {primaryEclipse.shortPlanetName} · {primaryEclipse.moonName}
            </span>
            <span className="hidden md:inline font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-slate-950/75 border border-slate-800 text-slate-200">
              {formatEclipsePhaseLabel(primaryEclipse.phase)} · b=
              {primaryEclipse.impactParam.toFixed(2)}
            </span>
            {latchedEclipseState.extraCount > 0 && (
              <span className="font-mono-tabular text-[10px] px-1 py-0.5 rounded bg-slate-900/90 border border-slate-700/80 text-slate-200">
                +{latchedEclipseState.extraCount}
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

      {/* Continuous Timeline Ticker Track (relaxed speed; pauses on hover/focus/toggle) */}
      <div className="orrery-ticker-wrap flex-1 min-w-0 h-full overflow-hidden motion-reduce:overflow-x-auto orrery-scroll">
        {displayedEvents.length === 0 ? (
          <div className="flex items-center h-full px-4 text-xs text-slate-500 whitespace-nowrap">
            {filter === 'transits-eclipses'
              ? 'No solar transits or eclipses predicted in current lookahead window'
              : 'No upcoming orbital alignments in lookahead window'}
          </div>
        ) : (
          <div
            className={`orrery-ticker-track h-full${tickerPaused ? ' orrery-ticker-paused' : ''}`}
            style={{ animationDuration: `${tickerDurationSec}s` }}
          >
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
