import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import { CelestialBodyData, StarSystemData } from '../data/systems';
import { detectSystemResonances, shortResonanceBodyName } from '../data/resonances';
import {
  computeTheoreticalTransitCurve,
  evaluateTransitFluxAtPhase,
} from '../data/transitLightCurve';
import { LiveBodyTelemetry } from './OrreryViewport';

interface TelemetryCardProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  liveTelemetry: Record<string, LiveBodyTelemetry>;
  onSelectBody: (bodyId: string | null) => void;
  onResetOverview: () => void;
  onOpenCompare?: () => void;
}

function formatPeriod(days: number): string {
  if (days <= 0) return '—';
  if (days < 2) return `${(days * 24).toFixed(2)} hr`;
  if (days > 730) return `${(days / 365.25).toFixed(2)} yr`;
  return `${days.toFixed(2)} d`;
}

function formatPeriodSecondary(days: number): string {
  if (days <= 0) return '';
  const degPerDay = 360 / days;
  const rateStr =
    degPerDay >= 10
      ? `${degPerDay.toFixed(1)}°/d`
      : degPerDay >= 0.1
        ? `${degPerDay.toFixed(2)}°/d`
        : `${degPerDay.toFixed(3)}°/d`;
  if (days > 730) {
    return `${Math.round(days).toLocaleString('en-US')} d · ${rateStr}`;
  }
  const earthYears = days / 365.256;
  return `${earthYears.toFixed(earthYears < 0.1 ? 3 : 2)} yr · ${rateStr}`;
}

function formatRadius(km: number): string {
  return `${km.toLocaleString('en-US', { maximumFractionDigits: 0 })} km`;
}

function formatMass(mEarth: number): string {
  if (mEarth >= 1000) return `${(mEarth / 332946).toFixed(3)} M☉`;
  if (mEarth >= 15) return `${mEarth.toFixed(1)} M⊕`;
  return `${mEarth.toFixed(3)} M⊕`;
}

function formatSolarMass(mSolar: number): string {
  return mSolar < 0.1 ? mSolar.toFixed(4) : mSolar.toFixed(3);
}

function formatDistanceAU(au: number): string {
  if (au < 0.1) return au.toFixed(5);
  if (au < 10) return au.toFixed(4);
  return au.toFixed(3);
}

const EARTH_RADIUS_KM = 6371.0;
const EARTH_SUN_TIDAL_MS2 = 5.05e-7;

function formatTidalMultiplier(rel: number): string {
  if (rel >= 100000) return `${(rel / 1000).toFixed(0)}k×`;
  if (rel >= 1000) return `${(rel / 1000).toFixed(1)}k×`;
  if (rel >= 100) return `${rel.toFixed(0)}×`;
  if (rel >= 10) return `${rel.toFixed(1)}×`;
  if (rel >= 0.1) return `${rel.toFixed(2)}×`;
  if (rel >= 0.001) return `${rel.toFixed(3)}×`;
  return `${rel.toExponential(1)}×`;
}

function formatTidalAccel(ms2: number): string {
  if (ms2 >= 0.01) return `${ms2.toFixed(3)} m/s²`;
  if (ms2 >= 1e-4) return `${(ms2 * 1000).toFixed(2)} mm/s²`;
  if (ms2 >= 1e-7) return `${(ms2 * 1e6).toFixed(2)} µm/s²`;
  return `${(ms2 * 1e9).toFixed(2)} nm/s²`;
}

type InclinationTier = 'coplanar' | 'elevated' | 'high' | 'polar';

interface InclinationAdvisory {
  tier: InclinationTier;
  title: string;
  description: string;
}

function classifyOrbitalInclination(inclinationDeg: number): InclinationAdvisory {
  const absInc = Math.abs(inclinationDeg) % 360;
  const effectiveInc = absInc > 180 ? 360 - absInc : absInc;
  if (effectiveInc >= 70 && effectiveInc <= 110) {
    return {
      tier: 'polar',
      title: 'Polar Orbit Orientation',
      description:
        'Orbits nearly perpendicular to the reference plane, driven by strong nodal precession or Kozai–Lidov dynamics.',
    };
  }
  if (effectiveInc >= 15) {
    return {
      tier: 'high',
      title: 'Highly Inclined Orbit',
      description:
        'Steep orbital tilt produces wide vertical excursions and points to gravitational scattering or past capture.',
    };
  }
  if (effectiveInc >= 5) {
    return {
      tier: 'elevated',
      title: 'Highly Inclined Orbit',
      description:
        'Notable inclination above the system reference plane (≥5°), indicating secular perturbations or close-in excitation.',
    };
  }
  return {
    tier: 'coplanar',
    title: 'Coplanar Orbit',
    description: '',
  };
}

export const TelemetryCard: React.FC<TelemetryCardProps> = ({
  system,
  focusedBodyId,
  liveTelemetry,
  onSelectBody,
  onResetOverview,
  onOpenCompare,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const systemResonances = useMemo(() => detectSystemResonances(system), [system]);

  const orderedBodies: CelestialBodyData[] = [system.star, ...system.planets];
  const activeBody = focusedBodyId
    ? orderedBodies.find((b) => b.id === focusedBodyId) ?? null
    : null;

  const transitCurve = useMemo(() => {
    if (!activeBody || activeBody.kind === 'star') return null;
    return computeTheoreticalTransitCurve(activeBody, system.star);
  }, [activeBody, system.star]);

  const activeIndex = activeBody ? orderedBodies.findIndex((b) => b.id === activeBody.id) : -1;

  const handleStep = (dir: -1 | 1) => {
    if (orderedBodies.length === 0) return;
    if (activeIndex === -1) {
      onSelectBody(orderedBodies[dir > 0 ? 1 % orderedBodies.length : orderedBodies.length - 1].id);
      return;
    }
    const nextIdx = (activeIndex + dir + orderedBodies.length) % orderedBodies.length;
    onSelectBody(orderedBodies[nextIdx].id);
  };

  // System Overview Telemetry Card when no individual body is focused
  if (!activeBody) {
    const periods = system.planets.map((p) => p.orbitalPeriodDays).filter((d) => d > 0);
    const minPeriod = periods.length > 0 ? Math.min(...periods) : 0;
    const maxPeriod = periods.length > 0 ? Math.max(...periods) : 0;
    const adjacentResonances = systemResonances.filter((r) => r.isAdjacent);
    const overviewResonances = (
      adjacentResonances.length >= 2 ? adjacentResonances : systemResonances
    ).slice(0, 6);

    return (
      <aside className="pointer-events-auto w-[310px] sm:w-[336px] max-h-[calc(100vh-250px)] flex flex-col rounded-xl border border-slate-800/90 bg-[#0a0f1c]/92 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: system.star.swatchColor }}
              />
              <h2 className="font-display text-sm font-semibold text-white truncate">
                {system.name}
              </h2>
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">
              {system.constellation} ·{' '}
              {system.distanceLightYears < 0.01
                ? 'Solar Reference'
                : `${system.distanceLightYears.toFixed(2)} ly`}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleStep(1)}
              title="Inspect first planet"
              className="px-2 py-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200 hover:bg-slate-800/70 rounded transition-colors whitespace-nowrap"
            >
              Inspect
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand system telemetry' : 'Collapse system telemetry'}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors"
            >
              {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="p-4 space-y-3 overflow-y-auto orrery-scroll">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div>
                <div className="text-[11px] text-slate-400">Host Spectral</div>
                <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                  {system.star.spectralOrClass.split(' ')[0]} · {system.starTempK} K
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Host Star Mass</div>
                <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                  {formatSolarMass(system.starMassSolar)} M☉
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Habitable Zone</div>
                <div className="font-mono-tabular font-medium text-emerald-300 mt-0.5">
                  {system.habitableZoneAU[0].toFixed(3)}–{system.habitableZoneAU[1].toFixed(3)} AU
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Orbital Period Span</div>
                <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                  {minPeriod === maxPeriod
                    ? formatPeriod(minPeriod)
                    : `${formatPeriod(minPeriod)} – ${formatPeriod(maxPeriod)}`}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Term. Shock</div>
                <div className="font-mono-tabular font-medium text-teal-300 mt-0.5">
                  ~{system.heliosphere.terminationShockAU} AU
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Heliopause</div>
                <div className="font-mono-tabular font-medium text-sky-300 mt-0.5">
                  ~{system.heliosphere.heliopauseAU} AU
                </div>
              </div>
            </div>

            {/* Planetary Orbital Periods Quick Table */}
            <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Orbital Periods ({system.planets.length} worlds)</span>
                <span className="font-mono-tabular text-[10px] text-slate-500">Period · a</span>
              </div>
              <div className="divide-y divide-slate-800/60">
                {system.planets.map((planet) => {
                  const incInfo = classifyOrbitalInclination(planet.inclinationDeg);
                  return (
                    <button
                      key={planet.id}
                      type="button"
                      onClick={() => onSelectBody(planet.id)}
                      className="w-full flex items-center justify-between gap-2 py-1.5 px-1 rounded hover:bg-slate-800/50 transition-colors text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: planet.swatchColor }}
                        />
                        <span className="text-xs text-slate-200 truncate">
                          {planet.name
                            .replace('TRAPPIST-1 ', 'T1-')
                            .replace('Kepler-186 ', 'K186-')
                            .replace('55 Cancri ', '55 Cnc ')
                            .replace(/\s*\([^)]*\)/g, '')}
                        </span>
                        {incInfo.tier !== 'coplanar' && (
                          <span
                            title={`${incInfo.title} (${planet.inclinationDeg.toFixed(2)}°)`}
                            className={`inline-flex items-center shrink-0 ${
                              incInfo.tier === 'polar' ? 'text-rose-400' : 'text-amber-400'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          </span>
                        )}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-cyan-300 whitespace-nowrap shrink-0">
                        {formatPeriod(planet.orbitalPeriodDays)}{' '}
                        <span className="text-slate-500">
                          · {planet.semiMajorAxisAU < 0.1 ? planet.semiMajorAxisAU.toFixed(3) : planet.semiMajorAxisAU.toFixed(2)} AU
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {overviewResonances.length > 0 && (
              <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Orbital Resonances</span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">
                    {systemResonances.length} detected
                  </span>
                </div>
                <div className="divide-y divide-slate-800/60">
                  {overviewResonances.map((res) => (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => onSelectBody(res.innerBody.id)}
                      title={`Focus ${res.innerBody.name} (${res.actualRatio.toFixed(3)}× period ratio)`}
                      className="w-full flex items-center justify-between gap-2 py-1.5 px-1 rounded hover:bg-slate-800/50 transition-colors text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0 text-xs text-slate-200 truncate">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: res.innerBody.swatchColor }}
                        />
                        <span className="truncate">{shortResonanceBodyName(res.innerBody.name)}</span>
                        <span className="text-slate-500 shrink-0">:</span>
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: res.outerBody.swatchColor }}
                        />
                        <span className="truncate">{shortResonanceBodyName(res.outerBody.name)}</span>
                      </span>
                      <span className="font-mono-tabular text-[11px] whitespace-nowrap shrink-0">
                        <span className="font-semibold text-amber-300">{res.ratioLabel}</span>
                        <span className="text-slate-500 ml-1.5">
                          Δ{res.deviationPct.toFixed(1)}%
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              {onOpenCompare && (
                <button
                  type="button"
                  onClick={onOpenCompare}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Compare Planetary Systems</span>
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    );
  }

  const isStar = activeBody.kind === 'star';
  const live = liveTelemetry[activeBody.id];
  const tempC = activeBody.meanTempK - 273.15;
  const currentDistanceAU = live ? live.distanceAU : activeBody.semiMajorAxisAU;
  const starShortName =
    system.id === 'solar' ? 'Sun' : system.star.name.replace(/\s*\([^)]*\)/g, '');
  const periapsisAU = activeBody.semiMajorAxisAU * (1 - activeBody.eccentricity);
  const apoapsisAU = activeBody.semiMajorAxisAU * (1 + activeBody.eccentricity);
  const radialSpanAU = apoapsisAU - periapsisAU;
  const radialProgress =
    radialSpanAU > 1e-6
      ? Math.max(0, Math.min(1, (currentDistanceAU - periapsisAU) / radialSpanAU))
      : 0.5;
  const deltaFromMeanPct =
    activeBody.semiMajorAxisAU > 0
      ? ((currentDistanceAU - activeBody.semiMajorAxisAU) / activeBody.semiMajorAxisAU) * 100
      : 0;

  const meanVelocityKmS =
    !isStar && activeBody.semiMajorAxisAU > 0
      ? 29.7847 * Math.sqrt(system.starMassSolar / activeBody.semiMajorAxisAU)
      : 0;
  const currentVelocityKmS = isStar
    ? 0
    : live
      ? live.velocityKmS
      : meanVelocityKmS;
  const minVelocityKmS =
    !isStar && apoapsisAU > 0 && activeBody.semiMajorAxisAU > 0
      ? 29.7847 *
        Math.sqrt(
          Math.max(0, system.starMassSolar * (2 / apoapsisAU - 1 / activeBody.semiMajorAxisAU))
        )
      : 0;
  const maxVelocityKmS =
    !isStar && periapsisAU > 0 && activeBody.semiMajorAxisAU > 0
      ? 29.7847 *
        Math.sqrt(
          Math.max(0, system.starMassSolar * (2 / periapsisAU - 1 / activeBody.semiMajorAxisAU))
        )
      : 0;
  const velocityDeltaPct =
    meanVelocityKmS > 0 ? ((currentVelocityKmS - meanVelocityKmS) / meanVelocityKmS) * 100 : 0;
  const velocityKmh = Math.round(currentVelocityKmS * 3600).toLocaleString('en-US');
  const bodyResonances = !isStar
    ? systemResonances.filter(
        (r) => r.innerBody.id === activeBody.id || r.outerBody.id === activeBody.id
      )
    : [];
  const isRetrogradeOrbit =
    !isStar &&
    (activeBody.orbitalPeriodDays < 0 ||
      (activeBody.inclinationDeg > 90 && activeBody.inclinationDeg < 270));
  const inclinationAdvisory = useMemo(
    () =>
      isStar
        ? { tier: 'coplanar' as const, title: 'Coplanar Orbit', description: '' }
        : classifyOrbitalInclination(activeBody.inclinationDeg),
    [activeBody.inclinationDeg, isStar]
  );

  return (
    <aside className="pointer-events-auto w-[316px] sm:w-[344px] max-h-[calc(100vh-250px)] flex flex-col rounded-xl border border-slate-800/90 bg-[#0a0f1c]/94 text-slate-100 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeBody.swatchColor }}
            />
            <h2 className="font-display text-base font-semibold text-white truncate">
              {activeBody.name}
            </h2>
          </div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5">
            <span>{activeBody.spectralOrClass}</span>
            {activeBody.inHabitableZone && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-emerald-400 font-medium">Habitable Zone</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => handleStep(-1)}
            title="Previous body"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleStep(1)}
            title="Next body"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? 'Expand telemetry' : 'Collapse telemetry'}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors"
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onResetOverview}
            title="Exit planet focus"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body Telemetry */}
      {!collapsed && (
        <div className="p-4 space-y-3.5 overflow-y-auto orrery-scroll">
          {/* Live Relative Distance to Sun / Host Star & Orbital State (for planets) */}
          {!isStar && (
            <div className="space-y-3 pb-3 border-b border-slate-800/80">
              <div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 tracking-wide">
                  <span>Distance to {starShortName}</span>
                  <span className="font-mono-tabular text-slate-400">
                    {deltaFromMeanPct >= 0 ? '+' : ''}
                    {deltaFromMeanPct.toFixed(2)}% vs mean
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <div className="font-mono-tabular text-xl font-semibold text-cyan-300">
                    {formatDistanceAU(currentDistanceAU)}
                    <span className="text-xs text-slate-400 ml-1.5 font-normal">AU</span>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-slate-400">
                    {(currentDistanceAU * 149.59787).toFixed(1)} M km
                  </div>
                </div>
                {activeBody.eccentricity > 0.002 && (
                  <div className="mt-2 space-y-1">
                    <div className="relative h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-cyan-400/75 transition-[width] duration-100"
                        style={{ width: `${Math.round(radialProgress * 100)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-500">
                      <span>
                        {system.id === 'solar' ? 'Perihelion' : 'Periapsis'}{' '}
                        {formatDistanceAU(periapsisAU)}
                      </span>
                      <span>
                        {system.id === 'solar' ? 'Aphelion' : 'Apoapsis'}{' '}
                        {formatDistanceAU(apoapsisAU)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t border-slate-800/60 space-y-2">
                <div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 tracking-wide">
                    <span>Orbital Velocity</span>
                    <span className="font-mono-tabular text-slate-400">
                      {activeBody.eccentricity > 0.002
                        ? `${velocityDeltaPct >= 0 ? '+' : ''}${velocityDeltaPct.toFixed(2)}% vs mean`
                        : `${velocityKmh} km/h`}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <div className="font-mono-tabular text-lg font-semibold text-white">
                      {currentVelocityKmS.toFixed(2)}
                      <span className="text-xs text-slate-400 ml-1.5 font-normal">km/s</span>
                    </div>
                    <div className="font-mono-tabular text-[11px] text-slate-400">
                      {activeBody.eccentricity > 0.002
                        ? `${velocityKmh} km/h`
                        : `Mean ${meanVelocityKmS.toFixed(2)} km/s`}
                    </div>
                  </div>
                  {activeBody.eccentricity > 0.002 && (
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-500 mt-1">
                      <span>Min {minVelocityKmS.toFixed(2)} km/s</span>
                      <span>Max {maxVelocityKmS.toFixed(2)} km/s</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/60 text-xs">
                  <span className="text-[11px] text-slate-400">True Anomaly ν</span>
                  <span className="font-mono-tabular font-semibold text-amber-300">
                    {live ? live.trueAnomalyDeg.toFixed(1) : '0.0'}°
                  </span>
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/60 text-xs"
                  title={`Orbital direction relative to ${starShortName} (viewed from ecliptic north)`}
                >
                  <span className="text-[11px] text-slate-400">Orbital Direction</span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono-tabular text-[11px] font-medium whitespace-nowrap ${
                      isRetrogradeOrbit ? 'text-rose-300' : 'text-emerald-300'
                    }`}
                  >
                    {isRetrogradeOrbit ? (
                      <RotateCw className="w-3 h-3 shrink-0" />
                    ) : (
                      <RotateCcw className="w-3 h-3 shrink-0" />
                    )}
                    <span>
                      {isRetrogradeOrbit
                        ? 'Retrograde (Clockwise)'
                        : 'Prograde (Counter-clockwise)'}
                    </span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/60 text-xs">
                  <button
                    type="button"
                    onClick={() => onSelectBody(system.star.id)}
                    title={`Focus host star ${system.star.name}`}
                    className="text-[11px] text-slate-400 hover:text-amber-300 transition-colors cursor-pointer text-left truncate"
                  >
                    Host Star Mass ({starShortName})
                  </button>
                  <span className="font-mono-tabular text-[11px] font-medium text-amber-200 whitespace-nowrap shrink-0">
                    {formatSolarMass(system.starMassSolar)} M☉
                    <span className="text-slate-500 ml-1">
                      · {system.star.spectralOrClass.split(' ')[0]}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Live Reference Velocity for Focused Host Star */}
          {isStar && (
            <div className="pb-3 border-b border-slate-800/80">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 tracking-wide">
                <span>Orbital Velocity</span>
                <span className="text-slate-500">System Reference Frame</span>
              </div>
              <div className="flex items-baseline justify-between gap-2 mt-1">
                <div className="font-mono-tabular text-lg font-semibold text-white">
                  0.00
                  <span className="text-xs text-slate-400 ml-1.5 font-normal">km/s</span>
                </div>
                <div className="font-mono-tabular text-[11px] text-slate-400">
                  {system.id === 'solar' ? '~220 km/s galactic' : 'Host Barycenter'}
                </div>
              </div>
            </div>
          )}

          {/* Orbital Elements & Physical Parameters */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
            {!isStar ? (
              <>
                <div>
                  <div className="text-[11px] text-slate-400">Semi-Major Axis</div>
                  <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                    {activeBody.semiMajorAxisAU} AU
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Orbital Period</div>
                  <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                    {formatPeriod(activeBody.orbitalPeriodDays)}
                  </div>
                  <div className="font-mono-tabular text-[10px] text-slate-400 mt-0.5">
                    {formatPeriodSecondary(activeBody.orbitalPeriodDays)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Eccentricity / Inc</div>
                  <div className="font-mono-tabular font-medium text-slate-100 mt-0.5 flex items-center gap-1.5">
                    <span>{activeBody.eccentricity.toFixed(4)} ·</span>
                    <span
                      className={
                        inclinationAdvisory.tier === 'polar'
                          ? 'text-rose-300'
                          : inclinationAdvisory.tier !== 'coplanar'
                            ? 'text-amber-300'
                            : 'text-slate-100'
                      }
                    >
                      {activeBody.inclinationDeg.toFixed(2)}°
                    </span>
                    {inclinationAdvisory.tier !== 'coplanar' && (
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          inclinationAdvisory.tier === 'polar' ? 'text-rose-400' : 'text-amber-400'
                        }`}
                        aria-label={inclinationAdvisory.title}
                      />
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Axial Tilt / Day</div>
                  <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                    {activeBody.axialTiltDeg.toFixed(1)}° ·{' '}
                    {Math.abs(activeBody.rotationPeriodHours).toFixed(1)}h
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="text-[11px] text-slate-400">Luminosity</div>
                  <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                    {system.starLuminositySolar} L☉
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Rotation Period</div>
                  <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                    {(activeBody.rotationPeriodHours / 24).toFixed(1)} d
                  </div>
                </div>
              </>
            )}

            <div>
              <div className="text-[11px] text-slate-400">Mean Radius</div>
              <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                {formatRadius(activeBody.radiusKm)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Mass / Gravity</div>
              <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                {isStar
                  ? `${formatSolarMass(system.starMassSolar)} M☉`
                  : formatMass(activeBody.massEarth)}{' '}
                · {activeBody.gravityG.toFixed(2)}g
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Equilibrium Temp</div>
              <div className="font-mono-tabular font-medium text-slate-100 mt-0.5">
                {activeBody.meanTempK} K ({tempC >= 0 ? `+${Math.round(tempC)}` : Math.round(tempC)}
                °C)
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Catalog Ref</div>
              <div className="font-mono-tabular font-medium text-slate-300 mt-0.5 truncate">
                {activeBody.designation}
              </div>
            </div>
          </div>

          {/* High Inclination / Polar Orientation Advisory */}
          {!isStar && inclinationAdvisory.tier !== 'coplanar' && (
            <div
              role="status"
              className={`rounded-lg border px-3 py-2 space-y-1 ${
                inclinationAdvisory.tier === 'polar'
                  ? 'border-rose-500/40 bg-rose-500/10'
                  : 'border-amber-500/35 bg-amber-500/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className={`flex items-center gap-1.5 font-medium ${
                    inclinationAdvisory.tier === 'polar' ? 'text-rose-200' : 'text-amber-200'
                  }`}
                >
                  <AlertTriangle
                    className={`w-3.5 h-3.5 shrink-0 ${
                      inclinationAdvisory.tier === 'polar' ? 'text-rose-400' : 'text-amber-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{inclinationAdvisory.title}</span>
                </span>
                <span
                  className={`font-mono-tabular text-[11px] font-semibold ${
                    inclinationAdvisory.tier === 'polar' ? 'text-rose-300' : 'text-amber-300'
                  }`}
                >
                  i = {activeBody.inclinationDeg.toFixed(2)}°
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                {inclinationAdvisory.description}
              </p>
            </div>
          )}

          {/* Theoretical Transit Light Curve Sparkline */}
          {!isStar &&
            transitCurve &&
            (() => {
              const svgW = 264;
              const svgH = 60;
              const padX = 4;
              const topY = 9;
              const dipBottomY = 47;
              const phaseHalf = 1.85;
              const depth = Math.max(1e-7, transitCurve.depthFraction);

              const toX = (phaseNorm: number) =>
                padX + ((phaseNorm + phaseHalf) / (phaseHalf * 2)) * (svgW - padX * 2);
              const toY = (flux: number) =>
                topY + ((1 - flux) / depth) * (dipBottomY - topY);

              const linePoints = transitCurve.samples
                .map((s) => `${toX(s.phaseNorm).toFixed(1)},${toY(s.flux).toFixed(1)}`)
                .join(' ');
              const areaPath = [
                `M ${toX(-phaseHalf).toFixed(1)} ${topY}`,
                ...transitCurve.samples.map(
                  (s) => `L ${toX(s.phaseNorm).toFixed(1)} ${toY(s.flux).toFixed(1)}`
                ),
                `L ${toX(phaseHalf).toFixed(1)} ${topY} Z`,
              ].join(' ');

              const livePhase = live?.transitPhaseNorm;
              const showLiveCursor = typeof livePhase === 'number';
              const liveFlux = showLiveCursor
                ? evaluateTransitFluxAtPhase(
                    livePhase,
                    transitCurve.radiusRatio,
                    transitCurve.impactParam
                  )
                : 1;
              const liveX = showLiveCursor ? toX(livePhase) : 0;
              const liveY = showLiveCursor ? toY(liveFlux) : 0;

              return (
                <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400 font-medium">Transit Light Curve</span>
                    <span className="font-mono-tabular whitespace-nowrap">
                      <span className="text-cyan-300 font-medium">{transitCurve.depthLabel}</span>
                      <span className="text-slate-500 ml-1.5">
                        · {transitCurve.durationLabel}
                      </span>
                    </span>
                  </div>

                  <div className="rounded-lg border border-slate-800/80 bg-[#060a14] px-2 pt-1.5 pb-1">
                    <svg
                      viewBox={`0 0 ${svgW} ${svgH}`}
                      className="w-full h-[60px] block overflow-visible"
                      role="img"
                      aria-label={`Theoretical transit light curve for ${activeBody.name}, depth ${transitCurve.depthLabel}, duration ${transitCurve.durationLabel}`}
                    >
                      <defs>
                        <linearGradient id="transit-dip-fill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.04" />
                          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.24" />
                        </linearGradient>
                      </defs>

                      {/* Baseline flux (1.000) & mid-transit axis */}
                      <line
                        x1={padX}
                        y1={topY}
                        x2={svgW - padX}
                        y2={topY}
                        stroke="#334155"
                        strokeWidth={0.75}
                        strokeDasharray="2 3"
                      />
                      <line
                        x1={svgW / 2}
                        y1={topY - 2}
                        x2={svgW / 2}
                        y2={dipBottomY + 4}
                        stroke="#1e293b"
                        strokeWidth={0.75}
                        strokeDasharray="2 2"
                      />

                      <path d={areaPath} fill="url(#transit-dip-fill)" />
                      <polyline
                        fill="none"
                        stroke="#22d3ee"
                        strokeWidth={1.75}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={linePoints}
                      />

                      {showLiveCursor && (
                        <g>
                          <circle cx={liveX} cy={liveY} r={5} fill="#fbbf24" fillOpacity={0.25} />
                          <circle
                            cx={liveX}
                            cy={liveY}
                            r={2.6}
                            fill="#fbbf24"
                            stroke="#060a14"
                            strokeWidth={0.8}
                          />
                        </g>
                      )}
                    </svg>

                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-500 mt-0.5">
                      <span>F₀ 1.000</span>
                      <span className={showLiveCursor ? 'text-amber-300' : 'text-slate-500'}>
                        {showLiveCursor
                          ? `Transiting · ${(liveFlux * 100).toFixed(3)}%`
                          : 'T₁ — Mid — T₄'}
                      </span>
                      <span>Rₚ/R★ {transitCurve.radiusRatio.toFixed(3)}</span>
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* Dynamic Stellar Tidal Force Visualization */}
          {!isStar &&
            activeBody.semiMajorAxisAU > 0 &&
            (() => {
              const radiusRatioEarth = activeBody.radiusKm / EARTH_RADIUS_KM;
              const evalTidalRel = (rAU: number) =>
                (system.starMassSolar * radiusRatioEarth) / Math.pow(Math.max(1e-5, rAU), 3);

              const meanTidalRel = evalTidalRel(activeBody.semiMajorAxisAU);
              const curTidalRel = evalTidalRel(currentDistanceAU);
              const curTidalMs2 = curTidalRel * EARTH_SUN_TIDAL_MS2;
              const deltaTidalPct =
                meanTidalRel > 0 ? ((curTidalRel - meanTidalRel) / meanTidalRel) * 100 : 0;

              const isEccentric = activeBody.eccentricity > 0.002;
              const rMin = isEccentric ? periapsisAU : activeBody.semiMajorAxisAU * 0.9;
              const rMax = isEccentric ? apoapsisAU : activeBody.semiMajorAxisAU * 1.1;
              const tidalPeak = evalTidalRel(rMin);
              const tidalTrough = evalTidalRel(rMax);

              const logFactor = Math.max(
                0,
                Math.min(1, (Math.log10(Math.max(1e-4, curTidalRel)) + 3) / 8.8)
              );
              const orbitalPulse = Math.max(
                0.7,
                Math.min(1.45, Math.pow(activeBody.semiMajorAxisAU / Math.max(1e-5, currentDistanceAU), 1.5))
              );
              const stretch = Math.min(0.44, (0.06 + logFactor * 0.28) * orbitalPulse);
              const baseR = 13;
              const bulgeRx = baseR * (1 + stretch);
              const bulgeRy = baseR / Math.sqrt(1 + stretch);

              const curveLeft = 122;
              const curveRight = 258;
              const curveTop = 10;
              const curveBottom = 46;
              const yMinVal = tidalTrough * 0.88;
              const ySpanVal = Math.max(1e-12, tidalPeak * 1.04 - yMinVal);

              const toCurveX = (r: number) =>
                curveLeft +
                ((r - rMin) / Math.max(1e-6, rMax - rMin)) * (curveRight - curveLeft);
              const toCurveY = (tVal: number) =>
                curveBottom - ((tVal - yMinVal) / ySpanVal) * (curveBottom - curveTop);

              const samplePts: string[] = [];
              const numPts = 28;
              for (let i = 0; i < numPts; i++) {
                const frac = i / (numPts - 1);
                const rSample = rMin + frac * (rMax - rMin);
                samplePts.push(
                  `${toCurveX(rSample).toFixed(1)},${toCurveY(evalTidalRel(rSample)).toFixed(1)}`
                );
              }
              const areaPath = [
                `M ${curveLeft} ${curveBottom}`,
                ...samplePts.map((pt) => `L ${pt}`),
                `L ${curveRight} ${curveBottom} Z`,
              ].join(' ');

              const liveDotX = Math.max(
                curveLeft,
                Math.min(curveRight, toCurveX(currentDistanceAU))
              );
              const liveDotY = Math.max(
                curveTop,
                Math.min(curveBottom, toCurveY(curTidalRel))
              );

              const regimeLabel =
                curTidalRel >= 1000
                  ? 'Extreme · Tidal Lock'
                  : curTidalRel >= 10
                    ? 'Strong Gradient'
                    : curTidalRel >= 0.4
                      ? 'Moderate'
                      : 'Weak';
              const accentHex = curTidalRel >= 100 ? '#fbbf24' : '#38bdf8';

              return (
                <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400 font-medium">Stellar Tidal Force (∝ 1/r³)</span>
                    <span className="font-mono-tabular whitespace-nowrap">
                      <span className={curTidalRel >= 100 ? 'text-amber-300 font-medium' : 'text-cyan-300 font-medium'}>
                        {formatTidalMultiplier(curTidalRel)} ⊕
                      </span>
                      <span className="text-slate-500 ml-1.5">
                        · {formatTidalAccel(curTidalMs2)}
                      </span>
                    </span>
                  </div>

                  <div className="rounded-lg border border-slate-800/80 bg-[#060a14] px-2 pt-1.5 pb-1">
                    <svg
                      viewBox="0 0 264 58"
                      className="w-full h-[58px] block overflow-visible"
                      role="img"
                      aria-label={`Theoretical stellar tidal force for ${activeBody.name}: ${formatTidalMultiplier(curTidalRel)} Earth-Sun baseline`}
                    >
                      <defs>
                        <linearGradient id="tidal-curve-fill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={accentHex} stopOpacity="0.24" />
                          <stop offset="100%" stopColor={accentHex} stopOpacity="0.02" />
                        </linearGradient>
                      </defs>

                      {/* Left side: Host Star -> Tidal Bulge Stretch Diagram */}
                      <line
                        x1={16}
                        y1={29}
                        x2={58 - bulgeRx - 4}
                        y2={29}
                        stroke="#475569"
                        strokeWidth={0.9}
                        strokeDasharray="2 2"
                      />
                      <circle cx={12} cy={29} r={4.5} fill={system.star.swatchColor} />
                      <circle
                        cx={12}
                        cy={29}
                        r={8}
                        fill={system.star.swatchColor}
                        fillOpacity={0.18}
                      />

                      {/* Undistorted sphere outline vs prolate tidal ellipsoid */}
                      <circle
                        cx={58}
                        cy={29}
                        r={baseR}
                        fill="none"
                        stroke="#334155"
                        strokeWidth={0.85}
                        strokeDasharray="2 2"
                      />
                      <ellipse
                        cx={58}
                        cy={29}
                        rx={bulgeRx}
                        ry={bulgeRy}
                        fill={activeBody.swatchColor}
                        fillOpacity={0.26}
                        stroke={accentHex}
                        strokeWidth={1.35}
                      />
                      <circle cx={58} cy={29} r={2.2} fill={activeBody.swatchColor} />

                      {/* Opposing tidal stretch vector ticks */}
                      <line
                        x1={58 - bulgeRx - 1}
                        y1={29}
                        x2={58 - bulgeRx - 7}
                        y2={29}
                        stroke={accentHex}
                        strokeWidth={1.3}
                        strokeLinecap="round"
                      />
                      <line
                        x1={58 + bulgeRx + 1}
                        y1={29}
                        x2={58 + bulgeRx + 7}
                        y2={29}
                        stroke={accentHex}
                        strokeWidth={1.3}
                        strokeLinecap="round"
                      />

                      {/* Divider */}
                      <line x1={108} y1={6} x2={108} y2={50} stroke="#1e293b" strokeWidth={0.8} />

                      {/* Right side: 1/r³ Orbital Tidal Profile */}
                      <path d={areaPath} fill="url(#tidal-curve-fill)" />
                      <polyline
                        fill="none"
                        stroke={accentHex}
                        strokeWidth={1.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={samplePts.join(' ')}
                      />

                      <line
                        x1={liveDotX}
                        y1={liveDotY}
                        x2={liveDotX}
                        y2={curveBottom}
                        stroke={accentHex}
                        strokeOpacity={0.45}
                        strokeWidth={0.85}
                        strokeDasharray="2 2"
                      />
                      <circle cx={liveDotX} cy={liveDotY} r={4.5} fill={accentHex} fillOpacity={0.24} />
                      <circle
                        cx={liveDotX}
                        cy={liveDotY}
                        r={2.5}
                        fill={accentHex}
                        stroke="#060a14"
                        strokeWidth={0.8}
                      />
                    </svg>

                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-500 mt-0.5">
                      <span className={deltaTidalPct >= 0 ? 'text-amber-300/90' : 'text-slate-400'}>
                        {deltaTidalPct >= 0 ? '+' : ''}
                        {deltaTidalPct.toFixed(1)}% vs mean
                      </span>
                      <span>{regimeLabel}</span>
                      <span>Peak {formatTidalMultiplier(tidalPeak)}</span>
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* Orbital Resonances */}
          {!isStar && bodyResonances.length > 0 && (
            <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Orbital Resonances</span>
                <span className="font-mono-tabular text-[10px] text-slate-500">P_out : P_in</span>
              </div>
              <div className="divide-y divide-slate-800/60">
                {bodyResonances.map((res) => {
                  const isInner = res.innerBody.id === activeBody.id;
                  const partner = isInner ? res.outerBody : res.innerBody;
                  return (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => onSelectBody(partner.id)}
                      title={`Focus ${partner.name} (${res.actualRatio.toFixed(3)}× period ratio)`}
                      className="w-full flex items-center justify-between gap-2 py-1.5 px-1 rounded hover:bg-slate-800/50 transition-colors text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0 text-xs text-slate-200">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: partner.swatchColor }}
                        />
                        <span className="truncate">
                          with {shortResonanceBodyName(partner.name)}
                        </span>
                        <span className="text-[10px] text-slate-500 shrink-0">
                          {isInner ? 'outer' : 'inner'}
                        </span>
                      </span>
                      <span className="font-mono-tabular text-[11px] whitespace-nowrap shrink-0">
                        <span className="font-semibold text-amber-300">{res.ratioLabel}</span>
                        <span className="text-slate-500 ml-1.5">
                          · {res.actualRatio.toFixed(2)}× (Δ{res.deviationPct.toFixed(1)}%)
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Natural Satellites Orbital Periods */}
          {!isStar && activeBody.moons && activeBody.moons.length > 0 && (
            <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400">
                Natural Satellites (Orbital Period)
              </div>
              <div className="divide-y divide-slate-800/60">
                {activeBody.moons.map((moon) => {
                  const moonInc = classifyOrbitalInclination(moon.inclinationDeg);
                  const isMoonExtreme = moonInc.tier === 'high' || moonInc.tier === 'polar';
                  return (
                    <div
                      key={moon.id}
                      className="flex items-center justify-between gap-2 py-1 text-xs"
                    >
                      <span className="flex items-center gap-1.5 text-slate-200 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: moon.color }}
                        />
                        <span className="truncate">{moon.name}</span>
                        {isMoonExtreme && (
                          <span
                            title={`${moonInc.title} (${moon.inclinationDeg.toFixed(1)}°)`}
                            className={`inline-flex items-center shrink-0 ${
                              moonInc.tier === 'polar' ? 'text-rose-400' : 'text-amber-400'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          </span>
                        )}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-300 whitespace-nowrap shrink-0">
                        {formatPeriod(Math.abs(moon.orbitalPeriodDays))}
                        {isMoonExtreme ? ` · ${moon.inclinationDeg.toFixed(1)}° inc` : ''}
                        {moon.orbitalPeriodDays < 0 ? ' · Retrograde (CW)' : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Discovery / Summary */}
          <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
            <div className="text-[11px] font-medium text-slate-400">{activeBody.discoveryInfo}</div>
            <p className="text-xs text-slate-300 leading-relaxed">{activeBody.summary}</p>
          </div>

          <button
            type="button"
            onClick={onResetOverview}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-cyan-400" />
            <span>Return to System Overview</span>
          </button>
        </div>
      )}
    </aside>
  );
};
