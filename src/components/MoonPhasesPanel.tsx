import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Gauge, Moon, Pause, Play, Sun } from 'lucide-react';
import { MoonPhaseSnapshot, computePlanetMoonPhases } from '../data/moonPhases';
import {
  ActiveEclipseTelemetry,
  ECLIPSE_IMMINENT_WINDOW_DAYS,
} from '../data/orbitalEvents';
import { CelestialBodyData, StarSystemData } from '../data/systems';
import { MiniTransitLightCurve } from './MiniTransitLightCurve';
import { useHudContainer } from './HudContainerContext';

interface MoonPhasesPanelProps {
  system: StarSystemData;
  planet: CelestialBodyData;
  focusedMoonId: string | null;
  simDays: number;
  isPlaying: boolean;
  timeScaleDaysPerSec: number;
  activeEclipses: ActiveEclipseTelemetry[];
  onSelectMoon: (planetId: string, moonId: string) => void;
  onSelectPlanet: (planetId: string) => void;
  onSetTimeScale?: (daysPerSec: number) => void;
}

function buildLitPhasePath(
  cx: number,
  cy: number,
  r: number,
  illumination: number,
  isWaxing: boolean
): string {
  const f = Math.max(0, Math.min(1, illumination));
  if (f <= 0.005) return '';
  if (f >= 0.995) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`;
  }

  const rx = Math.abs(2 * f - 1) * r;
  const outerSweep = isWaxing ? 1 : 0;
  const innerSweep = isWaxing ? (f > 0.5 ? 1 : 0) : f > 0.5 ? 0 : 1;

  if (rx < 0.05) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${outerSweep} ${cx} ${cy + r} L ${cx} ${cy - r} Z`;
  }

  return `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${outerSweep} ${cx} ${cy + r} A ${rx.toFixed(3)} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`;
}

function formatOrbitalPeriod(periodDays: number): string {
  const absDays = Math.abs(periodDays);
  if (absDays < 1.0) {
    return `${(absDays * 24).toFixed(1)}h`;
  }
  return `${absDays.toFixed(absDays < 10 ? 2 : 1)}d`;
}

function formatEclipseDuration(days: number): string {
  const safe = Math.max(0, days);
  if (safe <= 1e-5) return '0m';
  const totalSeconds = Math.round(safe * 86400);
  if (totalSeconds < 60) {
    return `${Math.max(1, totalSeconds)}s`;
  }
  if (totalSeconds < 3600) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return safe <= ECLIPSE_IMMINENT_WINDOW_DAYS && secs > 0
      ? `${mins}m ${String(secs).padStart(2, '0')}s`
      : `${mins}m`;
  }
  const totalMinutes = Math.round(safe * 1440);
  if (safe < 1.0) {
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return mins > 0 ? `${hours}h ${String(mins).padStart(2, '0')}m` : `${hours}h`;
  }
  return `${safe.toFixed(safe < 10 ? 2 : 1)}d`;
}

const MoonDiscSvg: React.FC<{
  snapshot: MoonPhaseSnapshot;
  size?: number;
}> = ({ snapshot, size = 34 }) => {
  const { moon, illumination, isWaxing, activeEclipse } = snapshot;
  const cx = 18;
  const cy = 18;
  const r = 13.5;
  const litPath = buildLitPhasePath(cx, cy, r, illumination, isWaxing);
  const clipId = `moon-clip-${moon.id}`;

  const isLunarEclipse = activeEclipse?.kind === 'lunar-eclipse';
  const isSolarEclipse = activeEclipse?.kind === 'solar-eclipse';

  const litFill = isLunarEclipse ? '#dc6b3b' : moon.color;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>

      {/* Subtle solar corona halo when causing an active or imminent solar eclipse */}
      {isSolarEclipse && (
        <circle
          cx={cx}
          cy={cy}
          r={r + 2.2}
          fill="none"
          stroke="#fbbf24"
          strokeWidth="1.2"
          strokeOpacity="0.85"
          className={activeEclipse?.status === 'imminent' ? 'eclipse-imminent-pulse' : undefined}
        />
      )}

      {/* Unlit nightside hemisphere */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="#0b1325"
        stroke="rgba(148, 163, 184, 0.25)"
        strokeWidth="0.9"
      />

      {/* Illuminated surface segment */}
      {litPath && (
        <g clipPath={`url(#${clipId})`}>
          <path d={litPath} fill={litFill} fillOpacity={isLunarEclipse ? 0.85 : 0.94} />
          {/* Subtle maria/crater surface depth */}
          <circle cx={cx - 4} cy={cy - 3.5} r={2.6} fill="#020617" fillOpacity="0.14" />
          <circle cx={cx + 4.2} cy={cy + 2.8} r={3.2} fill="#020617" fillOpacity="0.12" />
          <circle cx={cx + 1.2} cy={cy - 6} r={1.8} fill="#020617" fillOpacity="0.1" />
        </g>
      )}

      {/* Crisp lunar limb outline */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={
          isLunarEclipse
            ? 'rgba(251, 146, 60, 0.65)'
            : isSolarEclipse
              ? 'rgba(251, 191, 36, 0.7)'
              : 'rgba(226, 232, 240, 0.3)'
        }
        strokeWidth="0.9"
      />
    </svg>
  );
};

export const MoonPhasesPanel: React.FC<MoonPhasesPanelProps> = ({
  system,
  planet,
  focusedMoonId,
  simDays,
  isPlaying,
  timeScaleDaysPerSec,
  activeEclipses,
  onSelectMoon,
  onSelectPlanet,
  onSetTimeScale,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;
  const [readoutHeld, setReadoutHeld] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const fastestMoonPeriodDays = useMemo(() => {
    const moons = planet.moons ?? [];
    if (moons.length === 0) return 27.3;
    return moons.reduce((minP, m) => Math.min(minP, Math.max(0.08, Math.abs(m.orbitalPeriodDays))), Infinity);
  }, [planet.moons]);

  const absSpeed = Math.abs(timeScaleDaysPerSec);
  const maxCyclesPerSec = isPlaying ? absSpeed / fastestMoonPeriodDays : 0;
  // Adaptive calm display cadence so fast moons (e.g. Titania/Io at high d/s) never strobe unreadable numbers
  const sampleIntervalMs =
    maxCyclesPerSec > 0.35 ? 1800 : maxCyclesPerSec > 0.12 ? 950 : 350;
  const recommendedMoonPace = fastestMoonPeriodDays < 2.5 ? 0.2 : 0.5;
  const isHighMoonSpeed = isPlaying && maxCyclesPerSec > 0.25;

  const sampleCacheRef = useRef<{
    simDays: number;
    eclipses: ActiveEclipseTelemetry[];
    lastSampleMs: number;
    prevSimDays: number;
    prevContextKey: string;
  }>({
    simDays,
    eclipses: activeEclipses,
    lastSampleMs: 0,
    prevSimDays: simDays,
    prevContextKey: `${system.id}:${planet.id}`,
  });

  const contextKey = `${system.id}:${planet.id}`;
  const sampleCache = sampleCacheRef.current;
  const contextChanged = contextKey !== sampleCache.prevContextKey;
  const jumpedEpoch = Math.abs(simDays - sampleCache.prevSimDays) > Math.max(0.8, absSpeed * 0.7);
  sampleCache.prevSimDays = simDays;
  const nowSampleMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (contextChanged || !isPlaying || jumpedEpoch) {
    sampleCache.prevContextKey = contextKey;
    sampleCache.lastSampleMs = nowSampleMs;
    sampleCache.simDays = simDays;
    sampleCache.eclipses = activeEclipses;
  } else if (!readoutHeld && !isHovered && nowSampleMs - sampleCache.lastSampleMs >= sampleIntervalMs) {
    sampleCache.lastSampleMs = nowSampleMs;
    sampleCache.simDays = simDays;
    sampleCache.eclipses = activeEclipses;
  }

  const sampledSimDays = sampleCache.simDays;
  const sampledEclipses = sampleCache.eclipses;

  const summary = useMemo(
    () => computePlanetMoonPhases(system, planet, sampledSimDays, sampledEclipses),
    [system, planet, sampledSimDays, sampledEclipses]
  );

  if (!summary || summary.moons.length === 0) return null;

  const moonCount = summary.moons.length;

  return (
    <aside
      data-label-keepout="true"
      aria-label={`${planet.name} Moon Phases`}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(280px,100%)] sm:w-[316px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-slate-800/90 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden min-h-0 hud-shimmer-panel'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/80 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Moon Phases
            </h2>
            <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
              · {planet.name}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">
            {moonCount} {moonCount === 1 ? 'satellite' : 'satellites'} ·{' '}
            <span className="font-mono-tabular text-slate-300">
              {summary.planetDistanceAU < 0.1
                ? summary.planetDistanceAU.toFixed(4)
                : summary.planetDistanceAU.toFixed(3)}{' '}
              AU
            </span>{' '}
            from {summary.starName}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!effectiveCollapsed && isPlaying && (
            <button
              type="button"
              onClick={() => setReadoutHeld((h) => !h)}
              aria-pressed={readoutHeld}
              title={
                readoutHeld
                  ? 'Resume live moon phase updates'
                  : 'Hold current moon phase values for easier reading'
              }
              className={`flex items-center gap-1 px-1.5 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer ${
                readoutHeld
                  ? 'border-amber-400/55 bg-amber-500/18 text-amber-200'
                  : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              {readoutHeld ? <Play className="w-2.5 h-2.5" /> : <Pause className="w-2.5 h-2.5" />}
              <span>{readoutHeld ? 'Live' : 'Hold'}</span>
            </button>
          )}

          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand Moon Phases panel' : 'Collapse Moon Phases panel'}
              title={effectiveCollapsed ? 'Expand Moon Phases' : 'Collapse Moon Phases'}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer shrink-0"
            >
              {effectiveCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`p-3.5 space-y-3 ${inSheet ? '' : 'overflow-y-auto orrery-scroll min-h-0 flex-1'}`}>
          {(isHighMoonSpeed || readoutHeld || isHovered) && isPlaying && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-800/85 bg-[#060a14]/90 text-caption-2 text-slate-300">
              <span className="truncate">
                {readoutHeld
                  ? 'Readout held — click Live to resume'
                  : isHovered
                    ? 'Paused while inspecting'
                    : `Calm snapshot (${(sampleIntervalMs / 1000).toFixed(1)}s cadence)`}
              </span>
              {isHighMoonSpeed && onSetTimeScale && (
                <button
                  type="button"
                  onClick={() => {
                    const sign = timeScaleDaysPerSec < 0 ? -1 : 1;
                    onSetTimeScale(recommendedMoonPace * sign);
                    setReadoutHeld(false);
                  }}
                  title={`Slow simulation to ${recommendedMoonPace} d/s to watch moon phases glide smoothly`}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-cyan-500/40 bg-cyan-500/12 text-cyan-200 hover:bg-cyan-500/22 font-mono-tabular whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <Gauge className="w-2.5 h-2.5" />
                  <span>{recommendedMoonPace} d/s</span>
                </button>
              )}
            </div>
          )}
          {/* Top-down Sun-relative Orbital Geometry Compass */}
          <div className="rounded-lg border border-slate-800/80 bg-[#060a14]/90 px-2.5 py-2">
            <div className="flex items-center justify-between text-caption-2 uppercase tracking-wider text-slate-400 mb-1">
              <span className="flex items-center gap-1 text-amber-300 font-medium">
                <Sun className="w-3 h-3" />
                Sunward Geometry
              </span>
              <span className="font-mono-tabular text-slate-400">Top-Down Polar</span>
            </div>

            <svg
              viewBox="0 0 240 128"
              className="w-full h-[116px] block select-none"
              role="img"
              aria-label={`Top-down orbital phase diagram for ${planet.name}'s moons relative to ${summary.starName}`}
            >
              {/* Sunward direction guide line */}
              <line
                x1={120}
                y1={14}
                x2={120}
                y2={114}
                stroke="rgba(148, 163, 184, 0.18)"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              <line
                x1={66}
                y1={64}
                x2={174}
                y2={64}
                stroke="rgba(148, 163, 184, 0.14)"
                strokeWidth="1"
                strokeDasharray="2 3"
              />

              {/* Sunlight rays from top */}
              <path
                d="M108 11 L120 18 L132 11"
                fill="none"
                stroke="rgba(251, 191, 36, 0.45)"
                strokeWidth="1"
              />
              <text
                x={120}
                y={9}
                textAnchor="middle"
                fill="#fbbf24"
                fontSize="11"
                fontFamily="monospace"
                letterSpacing="0.06em"
              >
                SUN (NEW)
              </text>
              <text
                x={120}
                y={125}
                textAnchor="middle"
                fill="#64748b"
                fontSize="11"
                fontFamily="monospace"
              >
                FULL
              </text>
              <text
                x={56}
                y={67}
                textAnchor="end"
                fill="#64748b"
                fontSize="11"
                fontFamily="monospace"
              >
                1Q
              </text>
              <text
                x={184}
                y={67}
                textAnchor="start"
                fill="#64748b"
                fontSize="11"
                fontFamily="monospace"
              >
                3Q
              </text>

              {/* Concentric moon orbit rings + phase-lit moon markers */}
              {summary.moons.map((snap, idx) => {
                const ringR =
                  moonCount === 1
                    ? 36
                    : 22 + (idx / Math.max(1, moonCount - 1)) * 26;
                // sunRelativeAzimuthRad: 0 -> 12 o'clock (top), +PI/2 -> 9 o'clock (1Q), PI -> 6 o'clock (Full)
                const mx = 120 - ringR * Math.sin(snap.sunRelativeAzimuthRad);
                const my = 64 - ringR * Math.cos(snap.sunRelativeAzimuthRad);
                const isSelected = focusedMoonId === snap.moon.id;

                return (
                  <g key={snap.moon.id}>
                    <circle
                      cx={120}
                      cy={64}
                      r={ringR}
                      fill="none"
                      stroke={
                        isSelected
                          ? 'rgba(34, 211, 238, 0.48)'
                          : 'rgba(148, 163, 184, 0.16)'
                      }
                      strokeWidth={isSelected ? 1.15 : 0.8}
                    />
                    <g
                      onClick={() => onSelectMoon(planet.id, snap.moon.id)}
                      className="cursor-pointer"
                    >
                      <title>
                        {`${snap.moon.name}: ${snap.phaseName} (${Math.round(snap.illumination * 100)}%)`}
                      </title>
                      {isSelected && (
                        <circle
                          cx={mx}
                          cy={my}
                          r={6.5}
                          fill="none"
                          stroke="#22d3ee"
                          strokeWidth="1.2"
                        />
                      )}
                      {/* Unlit side of orbiting moon marker */}
                      <circle
                        cx={mx}
                        cy={my}
                        r={3.8}
                        fill="#0f172a"
                        stroke="rgba(226, 232, 240, 0.35)"
                        strokeWidth="0.7"
                      />
                      {/* Top (sunward) half lit */}
                      <path
                        d={`M ${mx - 3.8} ${my} A 3.8 3.8 0 0 1 ${mx + 3.8} ${my} Z`}
                        fill={
                          snap.activeEclipse?.kind === 'lunar-eclipse'
                            ? '#fb923c'
                            : snap.moon.color
                        }
                      />
                    </g>
                  </g>
                );
              })}

              {/* Parent planet at center with sunlit top hemisphere & dark nightside */}
              <g
                onClick={() => onSelectPlanet(planet.id)}
                className="cursor-pointer"
              >
                <title>{`Focus ${planet.name}`}</title>
                <circle cx={120} cy={64} r={7.5} fill="#0f172a" />
                <path
                  d="M 112.5 64 A 7.5 7.5 0 0 1 127.5 64 Z"
                  fill={planet.swatchColor}
                />
                <circle
                  cx={120}
                  cy={64}
                  r={7.5}
                  fill="none"
                  stroke="rgba(226, 232, 240, 0.45)"
                  strokeWidth="0.9"
                />
              </g>
            </svg>
          </div>

          {/* Individual Moon Phase Readouts */}
          <div className="divide-y divide-slate-800/70">
            {summary.moons.map((snap) => {
              const isSelected = focusedMoonId === snap.moon.id;
              const illumPct = (snap.illumination * 100).toFixed(1);
              const isRetrograde = snap.moon.orbitalPeriodDays < 0;
              const eclipse = snap.activeEclipse;
              const startsInDays = eclipse ? Math.max(0, eclipse.startSimDays - sampledSimDays) : 0;
              const isImminent =
                Boolean(eclipse) &&
                (eclipse?.status === 'imminent' ||
                  (startsInDays > 0 && startsInDays <= ECLIPSE_IMMINENT_WINDOW_DAYS));
              const totalEclipseDays = eclipse ? Math.max(1e-5, eclipse.totalDurationDays) : 0;
              const remainingEclipseDays = eclipse
                ? isImminent
                  ? totalEclipseDays
                  : Math.max(0, Math.min(totalEclipseDays, eclipse.endSimDays - sampledSimDays))
                : 0;
              const barPct = eclipse
                ? isImminent
                  ? Math.max(
                      6,
                      Math.min(
                        100,
                        ((ECLIPSE_IMMINENT_WINDOW_DAYS - startsInDays) /
                          ECLIPSE_IMMINENT_WINDOW_DAYS) *
                          100
                      )
                    )
                  : Math.max(0, Math.min(100, (remainingEclipseDays / totalEclipseDays) * 100))
                : 0;

              return (
                <button
                  key={snap.moon.id}
                  type="button"
                  onClick={() => onSelectMoon(planet.id, snap.moon.id)}
                  className={`w-full text-left py-2 px-2 -mx-1 rounded-lg flex flex-col gap-1.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500/10 ring-1 ring-inset ring-cyan-400/40'
                      : 'hover:bg-slate-800/45'
                  }`}
                >
                  <div className="w-full flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MoonDiscSvg snapshot={snap} size={34} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-white truncate">
                            {snap.moon.name}
                          </span>
                          {isRetrograde && (
                            <span className="text-caption-2 font-mono-tabular text-amber-300/90 shrink-0">
                              RETRO
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-300 truncate">
                          {snap.phaseName}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-tabular text-xs font-semibold text-cyan-300">
                        {illumPct}%
                      </div>
                      <div className="font-mono-tabular text-caption-2 text-slate-400">
                        {Math.round(snap.phaseCycleDeg)}° ·{' '}
                        {formatOrbitalPeriod(snap.synodicPeriodDays)}
                      </div>
                    </div>
                  </div>

                  {eclipse && (
                    <div className="w-full pl-[44px]">
                      <div
                        className={`space-y-1 ${
                          isImminent
                            ? `rounded-md px-2 py-1.5 border eclipse-imminent-pulse ${
                                eclipse.kind === 'solar-eclipse'
                                  ? 'border-amber-400/45 bg-amber-500/8'
                                  : 'border-orange-400/45 bg-orange-500/8'
                              }`
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-caption-2">
                        <span
                          className={`font-medium truncate ${
                            eclipse.kind === 'solar-eclipse'
                              ? 'text-amber-300'
                              : 'text-orange-300'
                          }`}
                        >
                          ● {eclipse.label} ({isImminent ? 'Imminent' : eclipse.phase})
                        </span>
                        <span className="font-mono-tabular text-slate-200 shrink-0">
                          {isImminent
                            ? `In ${formatEclipseDuration(startsInDays)}`
                            : `T−${formatEclipseDuration(remainingEclipseDays)}`}
                        </span>
                      </div>
                      <div
                        className="h-1.5 w-full rounded-full bg-slate-800/95 overflow-hidden"
                        role="progressbar"
                        aria-label={
                          isImminent
                            ? `${eclipse.label} approach countdown`
                            : `${eclipse.label} remaining duration`
                        }
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(barPct)}
                      >
                        <div
                          className={`h-full rounded-full transition-[width] duration-100 ${
                            eclipse.kind === 'solar-eclipse'
                              ? 'bg-amber-400'
                              : 'bg-orange-400'
                          }`}
                          style={{ width: `${barPct.toFixed(1)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-caption-2 font-mono-tabular text-slate-400">
                        <span>Total {formatEclipseDuration(totalEclipseDays)}</span>
                          <span>
                            {isImminent
                              ? `Starts < 5m (${eclipse.phase})`
                              : `${Math.round(barPct)}% remaining`}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Mini D3 Transit Light-Curve Chart */}
          <MiniTransitLightCurve planet={planet} star={system.star} />
        </div>
      )}
    </aside>
  );
};
