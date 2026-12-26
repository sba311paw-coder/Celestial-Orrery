import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  FastForward,
  Filter,
  Pause,
  Play,
  ScrollText,
  X,
} from 'lucide-react';
import { usePhoneSheet, SheetFoldButton, sidewaysFoldedCardStyle } from './SheetFold';
import { TealScrollTrack } from './TealScrollTrack';
import {
  ActiveEclipseTelemetry,
  OrbitalEvent,
  OrbitalEventCategory,
} from '../data/orbitalEvents';
import {
  ActiveTransitOrbitAlert,
  formatTransitAlertTiming,
  TransitAlertSettings,
} from '../data/transitOrbitAlerts';
import type { ActiveResonanceNotification } from '../data/resonanceNotifications';
import type { ActiveLagrangeNotification } from '../data/lagrangeNotifications';
import { fitPhoneNextEvent } from '../utils/fitPhoneNextEvent';

export { fitPhoneNextEvent };

interface OrbitalEventTickerProps {
  systemLabel: string;
  events: OrbitalEvent[];
  activeEclipses: ActiveEclipseTelemetry[];
  showLiveEclipseBadge?: boolean;
  focusedBodyId?: string | null;
  currentSimDays: number;
  isPlaying?: boolean;
  observedTransitCount?: number;
  fastForwardOpen?: boolean;
  fastForwardActive?: boolean;
  transitAlertSettings?: TransitAlertSettings;
  activeTransitAlertCount?: number;
  activeAlertCount?: number;
  recentTransitAlerts?: ActiveTransitOrbitAlert[];
  recentResonanceAlerts?: ActiveResonanceNotification[];
  recentLagrangeAlerts?: ActiveLagrangeNotification[];
  showAlertPopups?: boolean;
  formatEpochDate: (simDays: number) => string;
  onJumpToEvent: (event: OrbitalEvent) => void;
  onSelectActiveEclipse?: (eclipse: ActiveEclipseTelemetry) => void;
  onOpenTransitLog?: () => void;
  onToggleFastForwardPanel?: () => void;
  onUpdateTransitAlertSettings?: (patch: Partial<TransitAlertSettings>) => void;
  onToggleShowAlertPopups?: (enabled: boolean) => void;
  onJumpToNextTransit?: () => void;
  onSelectTransitAlert?: (alert: ActiveTransitOrbitAlert) => void;
  onSelectResonanceAlert?: (alert: ActiveResonanceNotification) => void;
  onSelectLagrangeAlert?: (alert: ActiveLagrangeNotification) => void;
  onAlertsPopoverOpenChange?: (open: boolean) => void;
  onFilterMenuOpenChange?: (open: boolean) => void;
  tickerMeasureRef?: React.RefObject<HTMLElement | null>;
  isPhone?: boolean;
  phoneEventsOpen?: boolean;
  onClosePhoneEvents?: () => void;
  onPhoneNextEventChange?: (text: string | null) => void;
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

function formatPhoneCountdown(deltaDays: number): string {
  const safe = Math.max(0, deltaDays);
  if (safe < 0.02) return 'now';
  const totalMinutes = safe * 24 * 60;
  if (totalMinutes < 60) return `in ${Math.max(1, Math.round(totalMinutes))} m`;
  if (safe < 1) return `in ${Math.max(1, Math.round(safe * 24))} h`;
  return `in ${Math.max(1, Math.round(safe))} d`;
}

function formatEclipsePhaseLabel(phase: ActiveEclipseTelemetry['phase']): string {
  switch (phase) {
    case 'total':
      return 'Total';
    case 'annular':
      return 'Annular';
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

const EMPTY_RECENT_TRANSIT_ALERTS: ActiveTransitOrbitAlert[] = [];
const EMPTY_RECENT_RESONANCE_ALERTS: ActiveResonanceNotification[] = [];
const EMPTY_RECENT_LAGRANGE_ALERTS: ActiveLagrangeNotification[] = [];

export const OrbitalEventTicker: React.FC<OrbitalEventTickerProps> = ({
  systemLabel,
  events,
  activeEclipses,
  showLiveEclipseBadge = false,
  focusedBodyId = null,
  currentSimDays,
  isPlaying = true,
  observedTransitCount = 0,
  fastForwardOpen = false,
  fastForwardActive = false,
  transitAlertSettings,
  activeTransitAlertCount = 0,
  activeAlertCount,
  recentTransitAlerts = EMPTY_RECENT_TRANSIT_ALERTS,
  recentResonanceAlerts = EMPTY_RECENT_RESONANCE_ALERTS,
  recentLagrangeAlerts = EMPTY_RECENT_LAGRANGE_ALERTS,
  showAlertPopups = false,
  formatEpochDate,
  onJumpToEvent,
  onSelectActiveEclipse,
  onOpenTransitLog,
  onToggleFastForwardPanel,
  onUpdateTransitAlertSettings,
  onToggleShowAlertPopups,
  onJumpToNextTransit,
  onSelectTransitAlert,
  onSelectResonanceAlert,
  onSelectLagrangeAlert,
  onAlertsPopoverOpenChange,
  onFilterMenuOpenChange,
  tickerMeasureRef,
  isPhone = false,
  phoneEventsOpen = false,
  onClosePhoneEvents,
  onPhoneNextEventChange,
}) => {
  const displayedAlertCount = activeAlertCount ?? activeTransitAlertCount;
  const combinedRecentCount =
    recentTransitAlerts.length +
    recentResonanceAlerts.length +
    recentLagrangeAlerts.length;
  const [filter, setFilter] = useState<TickerFilter>('all');
  const eventsSheet = usePhoneSheet({
    id: 'events',
    open: isPhone && phoneEventsOpen,
    onClose: () => onClosePhoneEvents?.(),
  });
  const eventsFolded = eventsSheet.folded;
  const phoneEventsRef = useRef<HTMLDivElement | null>(null);
  const [tickerPaused, setTickerPaused] = useState<boolean>(false);
  const [badgeHovered, setBadgeHovered] = useState<boolean>(false);
  const [alertsPopoverOpen, setAlertsPopoverOpen] = useState<boolean>(false);
  const [filterMenuOpen, setFilterMenuOpen] = useState<boolean>(false);
  const alertsContainerRef = useRef<HTMLDivElement | null>(null);
  const filterContainerRef = useRef<HTMLDivElement | null>(null);
  const phoneTrackRef = useRef<HTMLDivElement | null>(null);
  const [phoneMaxChars, setPhoneMaxChars] = useState<number>(28);

  useEffect(() => {
    const el = phoneTrackRef.current;
    if (!el || typeof window === 'undefined') return;
    const measure = () => {
      const widthPx = el.clientWidth;
      if (widthPx > 0) {
        // Reserve ~16px horizontal padding; ~6.2px average glyph width at 11px font-medium
        const nextChars = Math.max(12, Math.floor((widthPx - 16) / 6.2));
        setPhoneMaxChars((prev) => (prev === nextChars ? prev : nextChars));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    onAlertsPopoverOpenChange?.(alertsPopoverOpen);
  }, [alertsPopoverOpen, onAlertsPopoverOpenChange]);

  useEffect(() => {
    onFilterMenuOpenChange?.(filterMenuOpen);
  }, [filterMenuOpen, onFilterMenuOpenChange]);

  useEffect(() => {
    return () => {
      onAlertsPopoverOpenChange?.(false);
      onFilterMenuOpenChange?.(false);
    };
  }, [onAlertsPopoverOpenChange, onFilterMenuOpenChange]);

  useEffect(() => {
    if (!alertsPopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (alertsContainerRef.current && !alertsContainerRef.current.contains(e.target as Node)) {
        setAlertsPopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAlertsPopoverOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [alertsPopoverOpen]);

  useEffect(() => {
    if (!filterMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (filterContainerRef.current && !filterContainerRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [filterMenuOpen]);

  // Calm 1Hz countdown readout clock (instant on pause, system switch, or manual epoch jump)
  // Computed via a ref throttle during render so 10Hz telemetry updates never trigger extra passive-effect re-renders.
  const countdownClockRef = useRef<{
    displaySimDays: number;
    lastCountdownMs: number;
    prevSimDays: number;
    prevSystem: string;
  }>({
    displaySimDays: currentSimDays,
    lastCountdownMs: 0,
    prevSimDays: currentSimDays,
    prevSystem: systemLabel,
  });
  const nowClockMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const clockMeta = countdownClockRef.current;
  const clockSystemChanged = clockMeta.prevSystem !== systemLabel;
  const clockJumped = Math.abs(currentSimDays - clockMeta.prevSimDays) > 25;
  clockMeta.prevSimDays = currentSimDays;
  if (
    clockSystemChanged ||
    !isPlaying ||
    clockJumped ||
    nowClockMs - clockMeta.lastCountdownMs >= COUNTDOWN_REFRESH_MS
  ) {
    clockMeta.prevSystem = systemLabel;
    clockMeta.lastCountdownMs = nowClockMs;
    clockMeta.displaySimDays = currentSimDays;
  }
  const displaySimDays = clockMeta.displaySimDays;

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
    sig: string;
    systemLabel: string;
    shownAtMs: number;
    lastValueUpdateMs: number;
  }>({
    id: sortedActiveEclipses[0] ? getEclipseIdentity(sortedActiveEclipses[0]) : '',
    sig: sortedActiveEclipses
      .map((e) => `${getEclipseIdentity(e)}:${e.phase}:${e.impactParam.toFixed(2)}`)
      .join('|'),
    systemLabel,
    shownAtMs: 0,
    lastValueUpdateMs: 0,
  });

  useEffect(() => {
    const now = performance.now();
    const incomingPrimary = sortedActiveEclipses[0] ?? null;
    const incomingId = incomingPrimary ? getEclipseIdentity(incomingPrimary) : '';
    const incomingSig = sortedActiveEclipses
      .map((e) => `${getEclipseIdentity(e)}:${e.phase}:${e.impactParam.toFixed(2)}`)
      .join('|');
    const systemChanged = latchMetaRef.current.systemLabel !== systemLabel;

    // Immediate sync when switching star system or when simulation is paused
    if (systemChanged || !isPlaying) {
      const unchanged = !systemChanged && incomingSig === latchMetaRef.current.sig;
      latchMetaRef.current = {
        id: incomingId,
        sig: incomingSig,
        systemLabel,
        shownAtMs: now,
        lastValueUpdateMs: now,
      };
      if (!unchanged) {
        setLatchedEclipseState({
          primary: incomingPrimary,
          extraCount: Math.max(0, sortedActiveEclipses.length - 1),
          all: sortedActiveEclipses,
        });
      }
      return;
    }

    // Never swap or clear the badge while the user is hovering to read or click it
    if (badgeHovered) {
      return;
    }

    const currentId = latchMetaRef.current.id;
    const elapsedSinceShown = now - latchMetaRef.current.shownAtMs;

    // Neither active nor incoming eclipse -> nothing to update
    if (!currentId && !incomingPrimary) {
      return;
    }

    // No badge currently shown -> show incoming immediately
    if (!currentId && incomingPrimary) {
      latchMetaRef.current = {
        id: incomingId,
        sig: incomingSig,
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

    // Same eclipse still active -> gently refresh b-value at calm 850ms cadence when signature changed
    if (currentId && incomingPrimary && currentId === incomingId) {
      if (
        incomingSig !== latchMetaRef.current.sig &&
        now - latchMetaRef.current.lastValueUpdateMs >= ECLIPSE_VALUE_REFRESH_MS
      ) {
        latchMetaRef.current.sig = incomingSig;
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
        sig: incomingSig,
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

  const phoneNextEvent = useMemo(() => {
    if (displayedEvents.length === 0) return null;
    const sorted = [...displayedEvents].sort((a, b) => {
      const da = a.simDays - displaySimDays;
      const db = b.simDays - displaySimDays;
      const aUpcoming = da >= -0.02 ? 0 : 1;
      const bUpcoming = db >= -0.02 ? 0 : 1;
      if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
      return Math.abs(da) - Math.abs(db);
    });
    const next = sorted[0];
    if (!next) return null;
    const deltaDays = next.simDays - displaySimDays;
    const timing = formatPhoneCountdown(deltaDays);
    const labelText = next.title || next.label;
    const kindText = next.label && !labelText.toLowerCase().includes(next.label.toLowerCase())
      ? ` ${next.label.toLowerCase()}`
      : '';
    const fullLine = `Next: ${labelText}${kindText} ${timing}`.replace(/\s+/g, ' ').trim();
    const shortText = fitPhoneNextEvent(
      { title: next.title, label: next.label, countdown: timing },
      phoneMaxChars
    );
    const dateLabel = formatEpochDate(next.simDays);
    const fullText = [
      fullLine,
      next.detail ? `(${next.detail})` : '',
      dateLabel ? `on ${dateLabel}` : '',
      '— Tap to open all alerts',
    ]
      .filter(Boolean)
      .join(' ');
    return { event: next, shortText, fullText, isLive: Math.abs(deltaDays) < 0.02 };
  }, [displayedEvents, displaySimDays, formatEpochDate, phoneMaxChars]);

  useEffect(() => {
    if (!isPhone || !onPhoneNextEventChange) return;
    onPhoneNextEventChange(phoneNextEvent?.shortText ?? null);
  }, [isPhone, phoneNextEvent?.shortText, onPhoneNextEventChange]);

  useEffect(() => {
    if (!isPhone || !phoneEventsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClosePhoneEvents?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPhone, phoneEventsOpen, onClosePhoneEvents]);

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
        <span className="text-slate-400" aria-hidden="true">
          ·
        </span>
        <span className="font-medium text-slate-100">{ev.title}</span>
        {ev.detail && (
          <span className="font-mono-tabular text-caption-2 px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300">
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
          <span className="font-mono-tabular text-[11px] text-slate-400">
            {dateLabel}
          </span>
        )}
      </button>
    );
  };

  const isSideways =
    typeof window !== 'undefined' && window.innerWidth > window.innerHeight;

  if (isPhone) {
    if (!phoneEventsOpen) return null;
    return (
      <div
        ref={phoneEventsRef}
        {...eventsSheet.rootProps}
        role="dialog"
        aria-label="Events"
        data-testid="phone-events-panel"
        data-label-keepout="true"
        style={{
          bottom: 'var(--hud-bottom, 54px)',
          right: 'max(12px, env(safe-area-inset-right, 0px))',
          left: 'max(12px, env(safe-area-inset-left, 0px))',
          maxHeight: 'calc(100dvh - var(--hud-top, 44px) - var(--hud-bottom, 54px) - 16px)',
          ...sidewaysFoldedCardStyle(eventsFolded, isSideways),
        }}
        className="pointer-events-auto hud-sheet-backing glass-panel fixed z-50 mx-auto max-w-md flex flex-col rounded-xl border border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl overflow-hidden hud-popover-up-enter"
      >
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 bg-[#070b14]/98">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white">Events</h2>
            {displayedAlertCount > 0 && (
              <span className="font-mono-tabular text-[11px] font-medium text-amber-300">
                · {displayedAlertCount}
              </span>
            )}
          </div>
          <span className="ml-auto inline-flex shrink-0">
            <SheetFoldButton folded={eventsFolded} onToggle={eventsSheet.toggle} />
          </span>
          <button
            type="button"
            onClick={() => onClosePhoneEvents?.()}
            aria-label="Close Events panel"
            className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div
          hidden={eventsFolded}
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll divide-y divide-slate-800/80 ${
            eventsFolded ? 'hidden' : ''
          }`}
        >
          {/* Next upcoming event */}
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-slate-400 mb-1">Next event</div>
            {phoneNextEvent ? (
              <button
                type="button"
                onClick={() => {
                  onJumpToEvent(phoneNextEvent.event);
                  onClosePhoneEvents?.();
                }}
                className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-700/80 bg-slate-900/70 text-left text-xs text-slate-100 hover:border-cyan-400/60 transition-colors cursor-pointer"
              >
                <span className="leading-snug min-w-0 flex-1">{phoneNextEvent.shortText}</span>
                <ArrowRight className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
              </button>
            ) : (
              <div className="text-xs text-slate-400">
                {filter === 'transits-eclipses' ? 'No upcoming eclipses' : 'No upcoming events'}
              </div>
            )}
          </div>

          {/* Filter, Log, Fast Forward */}
          <div className="px-3.5 py-2.5 space-y-2">
            <div role="group" aria-label="Filter orbital events" className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setFilter('all')}
                aria-pressed={filter === 'all'}
                className={`hud-touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  filter === 'all'
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                    : 'border-slate-700/80 bg-[#070b14] text-slate-300 hover:text-white'
                }`}
              >
                <Filter className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>All ({events.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilter('transits-eclipses')}
                aria-pressed={filter === 'transits-eclipses'}
                className={`hud-touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  filter === 'transits-eclipses'
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                    : 'border-slate-700/80 bg-[#070b14] text-slate-300 hover:text-white'
                }`}
              >
                <span>Eclipses ({transitEclipseEvents.length})</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {onOpenTransitLog && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenTransitLog();
                    onClosePhoneEvents?.();
                  }}
                  className="hud-touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg border border-cyan-500/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-xs font-medium text-cyan-100 transition-colors cursor-pointer"
                >
                  <ScrollText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Log{observedTransitCount > 0 ? ` · ${observedTransitCount}` : ''}</span>
                </button>
              )}
              {onToggleFastForwardPanel && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleFastForwardPanel();
                    onClosePhoneEvents?.();
                  }}
                  aria-pressed={fastForwardOpen || fastForwardActive}
                  className={`hud-touch-target min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    fastForwardOpen || fastForwardActive
                      ? 'border-cyan-400/70 bg-cyan-500/24 text-cyan-100'
                      : 'border-indigo-400/45 bg-indigo-500/14 hover:bg-indigo-500/25 text-indigo-100'
                  }`}
                >
                  <FastForward className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{fastForwardActive ? 'Warping' : 'Fast Forward'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Alerts controls & recent feed */}
          {transitAlertSettings && onUpdateTransitAlertSettings && (
            <div className="px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-white">Alerts</div>
                  <div className="text-[11px] text-slate-400">{systemLabel} · Live &amp; approaching</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={transitAlertSettings.enabled}
                  onClick={() =>
                    onUpdateTransitAlertSettings({ enabled: !transitAlertSettings.enabled })
                  }
                  className={`hud-touch-target min-h-[44px] px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                    transitAlertSettings.enabled
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  {transitAlertSettings.enabled ? 'On' : 'Muted'}
                </button>
              </div>

              {(
                [
                  { key: 'includeApproaching', label: 'Approaching Warnings' },
                  { key: 'includeSecondaryEclipses', label: 'Secondary Eclipses' },
                ] as const
              ).map((row) => {
                const checked = transitAlertSettings[row.key];
                return (
                  <button
                    key={row.key}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => onUpdateTransitAlertSettings({ [row.key]: !checked })}
                    className={`hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2 px-2.5 rounded-lg border text-xs text-left transition-colors cursor-pointer ${
                      checked
                        ? 'border-slate-700/90 bg-slate-900/75 text-slate-100'
                        : 'border-slate-800/80 bg-[#070b14] text-slate-400'
                    }`}
                  >
                    <span>{row.label}</span>
                    <span className="font-mono-tabular text-[11px] font-semibold">
                      {checked ? 'On' : 'Off'}
                    </span>
                  </button>
                );
              })}

              {onToggleShowAlertPopups && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={showAlertPopups}
                  data-testid="toggle-show-alert-popups"
                  onClick={() => onToggleShowAlertPopups(!showAlertPopups)}
                  className={`hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2 px-2.5 rounded-lg border text-xs text-left transition-colors cursor-pointer ${
                    showAlertPopups
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
                      : 'border-slate-800/80 bg-[#070b14] text-slate-300'
                  }`}
                >
                  <span>Show alert pop-ups</span>
                  <span className="font-mono-tabular text-[11px] font-semibold">
                    {showAlertPopups ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              {combinedRecentCount === 0 ? (
                <p className="text-[11px] text-slate-400 leading-snug">
                  Monitoring orbits for transits, eclipses, resonances, and Lagrange crossings.
                </p>
              ) : (
                <div className="space-y-1">
                  {recentTransitAlerts.slice(0, 4).map((alert) => (
                    <button
                      key={alert.toastId}
                      type="button"
                      onClick={() => {
                        onSelectTransitAlert?.(alert);
                        onClosePhoneEvents?.();
                      }}
                      className="hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2 px-2.5 rounded-lg border border-slate-800/90 bg-[#070b14] hover:border-cyan-500/45 text-left text-xs text-slate-200 cursor-pointer"
                    >
                      <span className="truncate">
                        <span style={{ color: alert.accentHex }} className="font-semibold">
                          {alert.badgeLabel}
                        </span>{' '}
                        · {alert.title}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                        {formatTransitAlertTiming(alert)}
                      </span>
                    </button>
                  ))}
                  {recentResonanceAlerts.slice(0, 4).map((res) => (
                    <button
                      key={res.toastId}
                      type="button"
                      onClick={() => {
                        onSelectResonanceAlert?.(res);
                        onClosePhoneEvents?.();
                      }}
                      className="hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2 px-2.5 rounded-lg border border-slate-800/90 bg-[#070b14] hover:border-cyan-500/45 text-left text-xs text-slate-200 cursor-pointer"
                    >
                      <span className="truncate">
                        <span style={{ color: res.accentHex }} className="font-semibold">
                          {res.ratioLabel}
                        </span>{' '}
                        · {res.bodies.map((b) => b.shortName).join(' · ')}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                        {res.phase === 'exact' ? 'Exact' : 'Approach'}
                      </span>
                    </button>
                  ))}
                  {recentLagrangeAlerts.slice(0, 4).map((lag) => (
                    <button
                      key={lag.toastId}
                      type="button"
                      onClick={() => {
                        onSelectLagrangeAlert?.(lag);
                        onClosePhoneEvents?.();
                      }}
                      className="hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2 px-2.5 rounded-lg border border-slate-800/90 bg-[#070b14] hover:border-cyan-500/45 text-left text-xs text-slate-200 cursor-pointer"
                    >
                      <span className="truncate">
                        <span style={{ color: lag.accentHex }} className="font-semibold">
                          {lag.pointId}
                        </span>{' '}
                        · {lag.entityName}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                        {lag.phase === 'captured' ? 'Captured' : 'Crossing'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {onJumpToNextTransit && (
                <button
                  type="button"
                  onClick={() => {
                    onJumpToNextTransit();
                    onClosePhoneEvents?.();
                  }}
                  className="hud-touch-target min-h-[44px] w-full flex items-center justify-center gap-1.5 px-3 rounded-lg border border-cyan-500/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-xs font-medium text-cyan-100 cursor-pointer"
                >
                  <span>Jump to Next Transit</span>
                  <ArrowRight className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
        {isSideways && !eventsFolded && <TealScrollTrack rootRef={phoneEventsRef} />}
      </div>
    );
  }

  return (
    <aside
      ref={tickerMeasureRef}
      aria-label="Upcoming orbital events timeline"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(12px, env(safe-area-inset-right, 0px))',
      }}
      className="pointer-events-auto fixed bottom-0 left-0 right-0 z-40 min-h-9 max-w-full overflow-x-clip flex items-center border-t border-slate-800/90 bg-[#070b14]/96 text-slate-200 select-none hud-mount-ticker hud-shimmer-panel"
    >
      {/* Left Label Anchor & Transit/Eclipse Geometry Filter */}
      <div className="relative z-10 flex items-center gap-1 sm:gap-2 px-1.5 sm:px-4 min-h-9 border-r border-slate-800/90 bg-[#0a0f1c] shrink-0 max-w-full">
        <span className="hidden sm:inline hud-short-hide text-[11px] font-medium text-slate-300 whitespace-nowrap">
          Upcoming Events
        </span>
        <span className="hidden sm:inline hud-short-hide text-slate-400" aria-hidden="true">
          ·
        </span>
        <span className="hidden sm:inline hud-short-hide text-[11px] text-cyan-300 font-medium whitespace-nowrap">
          {systemLabel}
        </span>

        {/* Compact Phone Filter Button & Menu (phone viewport: short side < 500 px) */}
        <div ref={filterContainerRef} className="relative sm:hidden shrink-0 phone:block!">
          <button
            type="button"
            onClick={() => {
              setAlertsPopoverOpen(false);
              setFilterMenuOpen((prev) => !prev);
            }}
            aria-expanded={filterMenuOpen}
            aria-haspopup="menu"
            aria-label={`Filter orbital events (${filter === 'all' ? 'All' : 'Eclipses'})`}
            title="Filter orbital events"
            className={`hud-touch-target inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              filter === 'transits-eclipses'
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                : filterMenuOpen
                  ? 'border-slate-600 bg-slate-800 text-white'
                  : 'border-slate-800 bg-[#060a14] text-slate-200 hover:text-white'
            }`}
          >
            <Filter className="w-3 h-3 shrink-0 text-cyan-300" aria-hidden="true" />
            <span className="hidden min-[400px]:inline">
              {filter === 'all' ? 'All' : 'Eclipses'}
            </span>
            <ChevronDown
              className="w-2.5 h-2.5 shrink-0 opacity-75 hidden min-[400px]:block"
              aria-hidden="true"
            />
          </button>

          {filterMenuOpen && (
            <div
              role="menu"
              aria-label="Filter orbital events"
              className="pointer-events-auto fixed left-2 bottom-[calc(var(--hud-ticker-height,40px)+8px)] w-[min(15rem,calc(100vw-1rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] rounded-xl border border-slate-700/90 bg-[#0a0f1c] p-1.5 text-slate-100 shadow-2xl z-50 hud-popover-up-enter space-y-1"
            >
              <button
                type="button"
                role="menuitemradio"
                aria-checked={filter === 'all'}
                onClick={() => {
                  setFilter('all');
                  setFilterMenuOpen(false);
                }}
                className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  filter === 'all'
                    ? 'bg-slate-800 text-white border border-slate-600/80'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {filter === 'all' && <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />}
                  <span>All Events</span>
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  {events.length}
                </span>
              </button>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={filter === 'transits-eclipses'}
                onClick={() => {
                  setFilter('transits-eclipses');
                  setFilterMenuOpen(false);
                }}
                className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  filter === 'transits-eclipses'
                    ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {filter === 'transits-eclipses' && (
                    <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  )}
                  <span>Transits &amp; Eclipses</span>
                </span>
                <span className="font-mono-tabular text-[11px] text-cyan-300">
                  {transitEclipseEvents.length}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Tablet & Desktop Filter Pill Group (>= 640 px & >= 500 px tall) */}
        <div
          role="group"
          aria-label="Filter orbital events"
          className="hidden sm:flex items-center gap-0.5 sm:ml-1 p-0.5 rounded-md border border-slate-800 bg-[#060a14] phone:hidden!"
        >
          <button
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={`hud-touch-target px-1.5 py-0.5 rounded-md text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'all'
                ? 'bg-slate-800 text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All<span className="hidden sm:inline"> ({events.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('transits-eclipses')}
            aria-pressed={filter === 'transits-eclipses'}
            className={`hud-touch-target px-1.5 py-0.5 rounded-md text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
              filter === 'transits-eclipses'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-400 border border-transparent hover:text-slate-200'
            }`}
          >
            <span className="hidden sm:inline">Transits &amp; </span>Eclipses
            <span className="hidden sm:inline"> ({transitEclipseEvents.length})</span>
          </button>
        </div>

        {onToggleFastForwardPanel && (
          <button
            type="button"
            onClick={onToggleFastForwardPanel}
            aria-pressed={fastForwardOpen || fastForwardActive}
            aria-label={fastForwardActive ? 'Warping to orbital event' : 'Fast forward orbital events'}
            title="Fast forward smoothly to the next transit, eclipse, conjunction, opposition, or periapsis"
            className={`hud-touch-target inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md border text-[11px] sm:text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              fastForwardOpen || fastForwardActive
                ? 'border-cyan-400/70 bg-cyan-500/24 text-cyan-100'
                : 'border-indigo-400/45 bg-indigo-500/14 hover:bg-indigo-500/25 text-indigo-100'
            }`}
          >
            <FastForward className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline phone:hidden!">{fastForwardActive ? 'Warping' : 'Fast Forward'}</span>
          </button>
        )}

        {onOpenTransitLog && (
          <button
            type="button"
            onClick={onOpenTransitLog}
            title="Open full Transit & Eclipse Event Log (predicted ephemerides, live detections & CSV/PDF export)"
            className="hud-touch-target inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md border border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/22 text-[11px] sm:text-caption-2 font-medium text-cyan-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ScrollText className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>Log</span>
            {observedTransitCount > 0 && (
              <span className="font-mono-tabular text-[11px] sm:text-caption-2 phone:text-[11px]! text-emerald-300">
                · {observedTransitCount}
              </span>
            )}
          </button>
        )}

        {transitAlertSettings && onUpdateTransitAlertSettings && (
          <div ref={alertsContainerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setFilterMenuOpen(false);
                setAlertsPopoverOpen((prev) => !prev);
              }}
              aria-expanded={alertsPopoverOpen}
              aria-haspopup="dialog"
              title={
                transitAlertSettings.enabled
                  ? 'Transit Orbit Alerts active — click to configure approaching and live transit alerts'
                  : 'Alerts are off, tap to turn on'
              }
              className={`hud-touch-target inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md border text-[11px] sm:text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                transitAlertSettings.enabled
                  ? displayedAlertCount > 0 || alertsPopoverOpen
                    ? 'border-amber-400/85 bg-amber-950/95 text-amber-100 hover:bg-amber-900/90'
                    : 'border-amber-400/70 bg-amber-950/95 text-amber-100 hover:bg-amber-900/85'
                  : 'border-slate-400/90 bg-slate-900/95 text-slate-100 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {transitAlertSettings.enabled ? (
                <Bell className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : (
                <BellOff className="w-3 h-3 shrink-0 text-slate-200" aria-hidden="true" />
              )}
              <span>{transitAlertSettings.enabled ? 'Alerts' : 'Alerts off'}</span>
              {transitAlertSettings.enabled && displayedAlertCount > 0 && (
                <span className="font-mono-tabular text-[11px] sm:text-caption-2 phone:text-[11px]! text-amber-300">
                  · {displayedAlertCount}
                </span>
              )}
            </button>

            {alertsPopoverOpen && (
              <div
                role="dialog"
                aria-label="Transit Orbit Alerts Settings"
                className="pointer-events-auto fixed left-1/2 -translate-x-1/2 bottom-[calc(var(--hud-ticker-height,40px)+8px)] sm:absolute sm:left-0 sm:translate-x-0 sm:bottom-full sm:mb-2 w-[min(18rem,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] sm:w-72 max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-ticker-height,40px)-16px)] overflow-y-auto orrery-scroll rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl z-50 hud-popover-up-enter"
              >
                <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      Transit Orbit Alerts
                    </div>
                    <div className="text-caption-2 text-slate-400 truncate">
                      {systemLabel} · Live &amp; approaching occultations
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={transitAlertSettings.enabled}
                      onClick={() =>
                        onUpdateTransitAlertSettings({ enabled: !transitAlertSettings.enabled })
                      }
                      className={`px-2 py-0.5 rounded-md border text-caption-2 font-semibold transition-colors cursor-pointer shrink-0 ${
                        transitAlertSettings.enabled
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                          : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {transitAlertSettings.enabled ? 'On' : 'Muted'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAlertsPopoverOpen(false)}
                      aria-label="Close alerts"
                      title="Close alerts"
                      className="hud-touch-target inline-flex items-center justify-center p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="p-2.5 space-y-1.5">
                  {(
                    [
                      {
                        key: 'includeApproaching',
                        label: 'Approaching Warnings',
                        desc: 'Alert shortly before transit ingress',
                      },
                      {
                        key: 'includeSecondaryEclipses',
                        label: 'Secondary Eclipses',
                        desc: 'Alert when worlds pass behind the host star',
                      },
                    ] as const
                  ).map((row) => {
                    const checked = transitAlertSettings[row.key];
                    return (
                      <button
                        key={row.key}
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() => onUpdateTransitAlertSettings({ [row.key]: !checked })}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          checked
                            ? 'border-slate-700/90 bg-slate-900/75 text-slate-100 hover:border-slate-600'
                            : 'border-slate-800/80 bg-[#070b14] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium leading-tight">{row.label}</div>
                          <div className="text-caption-2 text-slate-400 leading-snug">{row.desc}</div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors ${
                            checked
                              ? 'bg-amber-500/80 border-amber-300/70'
                              : 'bg-slate-800 border-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-full bg-white transition-transform ${
                              checked ? 'translate-x-3.5' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                  {onToggleShowAlertPopups && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showAlertPopups}
                      data-testid="toggle-show-alert-popups"
                      onClick={() => onToggleShowAlertPopups(!showAlertPopups)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        showAlertPopups
                          ? 'border-amber-400/50 bg-amber-500/15 text-amber-100 hover:border-amber-400/70'
                          : 'border-slate-800/80 bg-[#070b14] text-slate-300 hover:text-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium leading-tight">
                          Show alert pop-ups
                        </div>
                        <div className="text-caption-2 text-slate-400 leading-snug">
                          {showAlertPopups
                            ? 'On · Pop-ups show for new alerts'
                            : 'Off · Focused body only (quiet)'}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 shrink-0 text-caption-2 font-semibold ${
                          showAlertPopups ? 'text-amber-200' : 'text-slate-400'
                        }`}
                      >
                        <span>{showAlertPopups ? 'On' : 'Off'}</span>
                        <span
                          aria-hidden="true"
                          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors ${
                            showAlertPopups
                              ? 'bg-amber-500/80 border-amber-300/70'
                              : 'bg-slate-800 border-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-full bg-white transition-transform ${
                              showAlertPopups ? 'translate-x-3.5' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                      </span>
                    </button>
                  )}
                </div>

                {/* Recent Alerts Feed */}
                <div className="px-3 py-2 border-t border-slate-800/80 bg-[#080d19] space-y-1.5">
                  <div className="text-caption-2 font-medium text-slate-400">Recent Alerts</div>
                  {combinedRecentCount === 0 ? (
                    <p className="text-caption-2 text-slate-400">
                      Monitoring orbits for transits, eclipses, resonances, and Lagrange crossings.
                    </p>
                  ) : (
                    <div className="space-y-1 max-h-36 overflow-y-auto orrery-scroll">
                      {recentTransitAlerts.slice(0, 4).map((alert) => (
                        <button
                          key={alert.toastId}
                          type="button"
                          onClick={() => {
                            onSelectTransitAlert?.(alert);
                            setAlertsPopoverOpen(false);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded border border-slate-800/90 bg-[#070b14] hover:border-cyan-500/45 text-left transition-colors cursor-pointer"
                        >
                          <span className="text-caption-2 text-slate-200 truncate">
                            <span style={{ color: alert.accentHex }} className="font-semibold">
                              {alert.badgeLabel}
                            </span>{' '}
                            · {alert.title}
                          </span>
                          <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                            {formatTransitAlertTiming(alert)}
                          </span>
                        </button>
                      ))}
                      {recentResonanceAlerts.slice(0, 4).map((res) => (
                        <button
                          key={res.toastId}
                          type="button"
                          onClick={() => {
                            onSelectResonanceAlert?.(res);
                            setAlertsPopoverOpen(false);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded border border-slate-800/90 bg-[#070b14] hover:border-cyan-500/45 text-left transition-colors cursor-pointer"
                        >
                          <span className="text-caption-2 text-slate-200 truncate">
                            <span style={{ color: res.accentHex }} className="font-semibold">
                              {res.ratioLabel}
                            </span>{' '}
                            · {res.bodies.map((b) => b.shortName).join(' · ')}
                          </span>
                          <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                            {res.phase === 'exact' ? 'Exact' : 'Approach'}
                          </span>
                        </button>
                      ))}
                      {recentLagrangeAlerts.slice(0, 4).map((lag) => (
                        <button
                          key={lag.toastId}
                          type="button"
                          onClick={() => {
                            onSelectLagrangeAlert?.(lag);
                            setAlertsPopoverOpen(false);
                          }}
                          className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded border border-slate-800/90 bg-[#070b14] hover:border-cyan-500/45 text-left transition-colors cursor-pointer"
                        >
                          <span className="text-caption-2 text-slate-200 truncate">
                            <span style={{ color: lag.accentHex }} className="font-semibold">
                              {lag.pointId}
                            </span>{' '}
                            · {lag.entityName}
                          </span>
                          <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                            {lag.phase === 'captured' ? 'Captured' : 'Crossing'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {onJumpToNextTransit && (
                  <div className="px-3 py-2 border-t border-slate-800/90 bg-[#070b14]">
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToNextTransit();
                        setAlertsPopoverOpen(false);
                      }}
                      className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-cyan-500/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-[11px] font-medium text-cyan-100 transition-colors cursor-pointer"
                    >
                      <span>Jump to Next Transit</span>
                      <ArrowRight className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setTickerPaused((p) => !p)}
          aria-pressed={tickerPaused}
          aria-label={tickerPaused ? 'Play events' : 'Pause events'}
          title={tickerPaused ? 'Play events ticker' : 'Pause events ticker'}
          className={`hud-touch-target phone:hidden! inline-flex items-center justify-center min-h-[28px] min-w-[28px] p-1.5 sm:p-1 rounded-md border transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
            tickerPaused
              ? 'border-cyan-300/80 bg-cyan-500/32 text-cyan-50 hover:bg-cyan-500/40'
              : 'border-cyan-400/55 bg-cyan-500/18 text-cyan-200 hover:bg-cyan-500/26 hover:text-cyan-100'
          }`}
        >
          {tickerPaused ? <Play className="w-3.5 h-3.5" aria-hidden="true" /> : <Pause className="w-3.5 h-3.5" aria-hidden="true" />}
        </button>
      </div>

      {/* Live Telemetry Eclipse Detector Alert (shown when Live Eclipse tool is enabled) */}
      <div role="status" aria-live="polite" className="contents">
        {showLiveEclipseBadge && primaryEclipse && (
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
            className={`flex items-center gap-1.5 px-2 sm:px-3 h-full border-r text-xs whitespace-nowrap min-w-0 shrink max-w-[36vw] sm:shrink-0 sm:max-w-none overflow-hidden transition-colors cursor-pointer hud-status-pill-enter focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset ${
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
              className={`font-mono-tabular text-caption-2 font-semibold uppercase tracking-wider px-1 py-0.5 rounded border ${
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
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-slate-100 truncate">
              {primaryEclipse.shortPlanetName} · {primaryEclipse.moonName}
            </span>
            <span className="hidden md:inline font-mono-tabular text-caption-2 px-1.5 py-0.5 rounded bg-slate-950/75 border border-slate-800 text-slate-200">
              {formatEclipsePhaseLabel(primaryEclipse.phase)} · b=
              {primaryEclipse.impactParam.toFixed(2)}
            </span>
            {latchedEclipseState.extraCount > 0 && (
              <span className="font-mono-tabular text-caption-2 px-1 py-0.5 rounded bg-slate-900/90 border border-slate-700/80 text-slate-200">
                +{latchedEclipseState.extraCount}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Continuous Timeline Ticker Track (relaxed speed; pauses on hover/focus/toggle) */}
      <div className="orrery-ticker-wrap flex-1 min-w-0 h-full overflow-hidden motion-reduce:overflow-x-auto orrery-scroll">
        {/* Phone single-line next event summary (portrait & landscape phones) — whole words + countdown, full text in aria-label & Alerts on tap */}
        <div
          ref={phoneTrackRef}
          className="flex sm:hidden items-center h-full min-w-0 w-full overflow-hidden phone:flex!"
        >
          {phoneNextEvent ? (
            <button
              type="button"
              onClick={() => {
                setFilterMenuOpen(false);
                if (transitAlertSettings && onUpdateTransitAlertSettings) {
                  setAlertsPopoverOpen((prev) => !prev);
                } else {
                  onJumpToEvent(phoneNextEvent.event);
                }
              }}
              aria-label={phoneNextEvent.fullText}
              title={phoneNextEvent.fullText}
              className="w-full h-full min-w-0 px-2 flex items-center text-left text-[11px] font-medium text-slate-100 hover:bg-slate-800/55 transition-colors cursor-pointer overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-cyan-400"
            >
              <span className="block min-w-0 whitespace-nowrap">{phoneNextEvent.shortText}</span>
            </button>
          ) : (
            <span className="px-2 text-[11px] text-slate-400 truncate min-w-0 flex-1">
              {filter === 'transits-eclipses'
                ? 'No upcoming eclipses'
                : 'No upcoming events'}
            </span>
          )}
        </div>

        {/* Tablet & Desktop Continuous Marquee Track (>= 640 px & >= 500 px tall) */}
        <div className="hidden sm:block h-full overflow-hidden phone:hidden!">
          {displayedEvents.length === 0 ? (
            <div className="flex items-center h-full px-4 text-xs text-slate-400 whitespace-nowrap">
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
      </div>
    </aside>
  );
};
