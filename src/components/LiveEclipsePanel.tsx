import React, { useMemo } from 'react';
import { ArrowRight, Eclipse, ScrollText, Timer, X } from 'lucide-react';
import {
  ActiveEclipseTelemetry,
  computeEclipseContactWindow,
  hasRealEclipseDimensions,
  OrbitalEvent,
} from '../data/orbitalEvents';
import { StarSystemData } from '../data/systems';
import { useHudContainer } from './HudContainerContext';

interface LiveEclipsePanelProps {
  system?: StarSystemData;
  systemLabel: string;
  activeEclipses: ActiveEclipseTelemetry[];
  upcomingEvents: OrbitalEvent[];
  currentSimDays: number;
  eclipseAutoSlow: boolean;
  formatEpochDate: (simDays: number) => string;
  onSelectActiveEclipse: (eclipse: ActiveEclipseTelemetry) => void;
  onJumpToEvent: (event: OrbitalEvent) => void;
  onToggleEclipseAutoSlow: () => void;
  onOpenTransitLog: () => void;
  onClose: () => void;
}

function formatEclipsePhase(phase: ActiveEclipseTelemetry['phase']): string {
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

function formatCountdown(deltaDays: number): string {
  const safe = Math.max(0, deltaDays);
  if (safe < 0.02) return 'Now';
  if (safe < 1) return `T-${(safe * 24).toFixed(1)}h`;
  if (safe < 100) return `T-${safe.toFixed(1)}d`;
  return `T-${Math.round(safe)}d`;
}

function formatRemaining(days: number): string {
  const safe = Math.max(0, days);
  const mins = Math.round(safe * 1440);
  if (mins < 60) return `${Math.max(1, mins)}m left`;
  const hrs = safe * 24;
  if (hrs < 24) return `${hrs.toFixed(1)}h left`;
  return `${safe.toFixed(1)}d left`;
}

export const LiveEclipsePanel: React.FC<LiveEclipsePanelProps> = ({
  system,
  systemLabel,
  activeEclipses,
  upcomingEvents,
  currentSimDays,
  eclipseAutoSlow,
  formatEpochDate,
  onSelectActiveEclipse,
  onJumpToEvent,
  onToggleEclipseAutoSlow,
  onOpenTransitLog,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const liveEclipses = useMemo(
    () => activeEclipses.filter((e) => e.status !== 'imminent'),
    [activeEclipses]
  );
  const imminentEclipses = useMemo(
    () => activeEclipses.filter((e) => e.status === 'imminent'),
    [activeEclipses]
  );
  const upcomingEclipses = useMemo(
    () =>
      upcomingEvents
        .filter(
          (ev) =>
            ev.category === 'solar-eclipse' ||
            ev.category === 'lunar-eclipse' ||
            ev.category === 'secondary-eclipse' ||
            ev.category === 'planetary-eclipse'
        )
        .slice(0, 6),
    [upcomingEvents]
  );

  return (
    <section
      aria-label="Live Eclipse Telemetry Monitor"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(340px,100%)] sm:w-[360px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-amber-400/45 bg-[#090e1c]/98 text-slate-100 shadow-2xl overflow-hidden hud-shimmer-panel hud-shimmer-amber'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
        <div className="flex items-center gap-2 min-w-0">
          <Eclipse className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-xs font-semibold text-white truncate">
              Live Eclipse Data
            </h2>
            <p className="text-caption-2 text-slate-400 truncate">
              {systemLabel} · {liveEclipses.length} active · {imminentEclipses.length} imminent
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Live Eclipse Data panel"
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/75 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Live & Imminent Eclipses */}
      <div className={`${inSheet ? '' : 'flex-1 min-h-0 overflow-y-auto orrery-scroll'} divide-y divide-slate-800/80`}>
        <div className="p-3 space-y-2">
          <div className="flex items-center justify-between text-caption-2 font-medium uppercase tracking-wider text-slate-400">
            <span>Active Now</span>
            <span className="font-mono-tabular text-amber-300">
              {liveEclipses.length + imminentEclipses.length}
            </span>
          </div>

          {liveEclipses.length === 0 && imminentEclipses.length === 0 ? (
            <p className="text-[11px] text-slate-400 leading-relaxed py-1">
              No solar or lunar eclipses are currently in progress in {systemLabel}. Jump to an
              upcoming alignment below to inspect one live.
            </p>
          ) : (
            <div className="space-y-1.5">
              {[...liveEclipses, ...imminentEclipses].map((eclipse) => {
                const isSolar = eclipse.kind === 'solar-eclipse';
                const isImminent = eclipse.status === 'imminent';
                const totalD = Math.max(1e-5, eclipse.totalDurationDays);
                const remD = Math.max(0, Math.min(totalD, eclipse.endSimDays - currentSimDays));
                const startsInD = Math.max(0, eclipse.startSimDays - currentSimDays);
                const statusText = isImminent
                  ? startsInD > 0
                    ? `Imminent · ${formatCountdown(startsInD)}`
                    : 'Imminent'
                  : `Live · ${formatRemaining(remD)}`;
                return (
                  <button
                    key={`${eclipse.kind}:${eclipse.planetId}:${eclipse.moonId}`}
                    type="button"
                    onClick={() => onSelectActiveEclipse(eclipse)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer group ${
                      isSolar
                        ? 'border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/18'
                        : 'border-rose-400/40 bg-rose-500/10 hover:bg-rose-500/18'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-[11px] font-semibold truncate ${
                            isSolar ? 'text-amber-300' : 'text-rose-300'
                          }`}
                        >
                          {eclipse.label}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono-tabular text-caption-2 text-slate-300 shrink-0">
                          {statusText}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-white truncate mt-0.5">
                        {eclipse.planetName} · {eclipse.moonName}
                      </div>
                      <div className="font-mono-tabular text-caption-2 text-slate-400 mt-0.5">
                        {formatEclipsePhase(eclipse.phase)} · b={eclipse.impactParam.toFixed(2)}
                      </div>
                    </div>
                    <ArrowRight
                      className="w-3.5 h-3.5 text-slate-400 group-hover:text-white transition-colors shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Upcoming Predicted Eclipses */}
        {upcomingEclipses.length > 0 && (
          <div className="p-3 space-y-1.5 bg-[#070c17]/75">
            <div className="flex items-center justify-between text-caption-2 font-medium uppercase tracking-wider text-slate-400">
              <span>Upcoming Eclipses</span>
              <span className="font-mono-tabular text-slate-400">{upcomingEclipses.length}</span>
            </div>
            <div className="space-y-1">
              {upcomingEclipses.map((ev) => {
                const isSolar = ev.category === 'solar-eclipse';
                let countdownLabel = formatCountdown(ev.simDays - currentSimDays);
                if (
                  system &&
                  ev.moonId &&
                  (ev.category === 'solar-eclipse' || ev.category === 'lunar-eclipse')
                ) {
                  const planet = system.planets.find((p) => p.id === ev.primaryBodyId);
                  const moon = planet?.moons?.find((m) => m.id === ev.moonId);
                  if (planet && moon && hasRealEclipseDimensions(planet, moon)) {
                    const win = computeEclipseContactWindow(
                      planet,
                      moon,
                      system.starMassSolar,
                      ev.simDays,
                      ev.category
                    );
                    if (currentSimDays >= win.startSimDays && currentSimDays <= win.endSimDays) {
                      const rem = Math.max(
                        0,
                        Math.min(win.totalDurationDays, win.endSimDays - currentSimDays)
                      );
                      countdownLabel = formatRemaining(rem);
                    } else if (currentSimDays < win.startSimDays) {
                      countdownLabel = formatCountdown(win.startSimDays - currentSimDays);
                    } else {
                      countdownLabel = 'Ended';
                    }
                  }
                }
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onJumpToEvent(ev)}
                    title={`Jump simulation to ${ev.label}: ${ev.title}`}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a1020] hover:border-cyan-400/50 text-left transition-colors cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                        <span
                          className={`font-medium shrink-0 ${
                            isSolar ? 'text-amber-300' : 'text-rose-300'
                          }`}
                        >
                          {ev.label}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-200 truncate">{ev.title}</span>
                      </div>
                      <div className="font-mono-tabular text-caption-2 text-slate-400">
                        {formatEpochDate(ev.simDays)}
                        {ev.detail ? ` · ${ev.detail}` : ''}
                      </div>
                    </div>
                    <span className="font-mono-tabular text-caption-2 text-cyan-300 shrink-0">
                      {countdownLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer Controls */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-800/90 bg-[#070b14]">
        <button
          type="button"
          role="switch"
          aria-checked={eclipseAutoSlow}
          onClick={onToggleEclipseAutoSlow}
          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-caption-2 font-medium transition-colors cursor-pointer ${
            eclipseAutoSlow
              ? 'border-amber-400/55 bg-amber-500/18 text-amber-100'
              : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Timer className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Auto-Slow: {eclipseAutoSlow ? 'On' : 'Off'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenTransitLog}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/22 text-caption-2 font-medium text-cyan-200 transition-colors cursor-pointer"
        >
          <ScrollText className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Full Event Log</span>
        </button>
      </div>
    </section>
  );
};
