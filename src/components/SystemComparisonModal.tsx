import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Compass, X } from 'lucide-react';
import { CelestialBodyData, STAR_SYSTEMS, StarSystemData } from '../data/systems';

interface SystemComparisonModalProps {
  isOpen: boolean;
  initialSystemId: string;
  onClose: () => void;
  onInspectSystem: (systemId: string, bodyId?: string) => void;
}

interface SystemAggregateStats {
  planetCount: number;
  hzPlanetCount: number;
  minAU: number;
  maxAU: number;
  minPeriodDays: number;
  maxPeriodDays: number;
  meanEccentricity: number;
  maxInclinationDeg: number;
  maxVelocityKmS: number;
  minVelocityKmS: number;
  totalPlanetMassEarth: number;
  largestRadiusKm: number;
}

function computeOrbitalSpeedKmS(starMassSolar: number, semiMajorAxisAU: number): number {
  if (semiMajorAxisAU <= 0) return 0;
  return 29.7847 * Math.sqrt(starMassSolar / semiMajorAxisAU);
}

function computeAggregateStats(system: StarSystemData): SystemAggregateStats {
  const planets = system.planets;
  if (planets.length === 0) {
    return {
      planetCount: 0,
      hzPlanetCount: 0,
      minAU: 0,
      maxAU: 0,
      minPeriodDays: 0,
      maxPeriodDays: 0,
      meanEccentricity: 0,
      maxInclinationDeg: 0,
      maxVelocityKmS: 0,
      minVelocityKmS: 0,
      totalPlanetMassEarth: 0,
      largestRadiusKm: 0,
    };
  }

  let minAU = Infinity;
  let maxAU = -Infinity;
  let minPeriodDays = Infinity;
  let maxPeriodDays = -Infinity;
  let eccSum = 0;
  let maxInc = 0;
  let maxVel = -Infinity;
  let minVel = Infinity;
  let totalMass = 0;
  let largestR = 0;
  let hzCount = 0;

  for (const p of planets) {
    if (p.semiMajorAxisAU < minAU) minAU = p.semiMajorAxisAU;
    if (p.semiMajorAxisAU > maxAU) maxAU = p.semiMajorAxisAU;
    if (p.orbitalPeriodDays < minPeriodDays) minPeriodDays = p.orbitalPeriodDays;
    if (p.orbitalPeriodDays > maxPeriodDays) maxPeriodDays = p.orbitalPeriodDays;
    eccSum += p.eccentricity;
    if (p.inclinationDeg > maxInc) maxInc = p.inclinationDeg;
    const v = computeOrbitalSpeedKmS(system.starMassSolar, p.semiMajorAxisAU);
    if (v > maxVel) maxVel = v;
    if (v < minVel) minVel = v;
    totalMass += p.massEarth;
    if (p.radiusKm > largestR) largestR = p.radiusKm;
    if (p.inHabitableZone) hzCount++;
  }

  return {
    planetCount: planets.length,
    hzPlanetCount: hzCount,
    minAU,
    maxAU,
    minPeriodDays,
    maxPeriodDays,
    meanEccentricity: eccSum / planets.length,
    maxInclinationDeg: maxInc,
    maxVelocityKmS: maxVel,
    minVelocityKmS: minVel,
    totalPlanetMassEarth: totalMass,
    largestRadiusKm: largestR,
  };
}

function formatPeriodCompact(days: number): string {
  if (days <= 0) return '—';
  if (days < 2) return `${(days * 24).toFixed(1)} hr`;
  if (days >= 730) return `${(days / 365.25).toFixed(2)} yr`;
  return `${days.toFixed(2)} d`;
}

function formatMassCompact(mEarth: number): string {
  if (mEarth >= 100) return `${mEarth.toFixed(1)} M⊕`;
  if (mEarth >= 1) return `${mEarth.toFixed(2)} M⊕`;
  return `${mEarth.toFixed(3)} M⊕`;
}

function formatRatio(a: number, b: number): string {
  if (a <= 0 || b <= 0) return '—';
  const ratio = a / b;
  if (Math.abs(ratio - 1) < 0.02) return '1.00×';
  if (ratio >= 100) return `${ratio.toFixed(0)}×`;
  if (ratio >= 10) return `${ratio.toFixed(1)}×`;
  return `${ratio.toFixed(2)}×`;
}

// Log-AU projection helper for shared 0.008 AU -> 45 AU orbital ruler
const LOG_MIN = Math.log10(0.008);
const LOG_MAX = Math.log10(45);
function auToPct(au: number): number {
  const clamped = Math.max(0.008, Math.min(45, au));
  return ((Math.log10(clamped) - LOG_MIN) / (LOG_MAX - LOG_MIN)) * 100;
}

const LOG_TICKS = [0.01, 0.05, 0.1, 0.5, 1, 5, 10, 30];

export const SystemComparisonModal: React.FC<SystemComparisonModalProps> = ({
  isOpen,
  initialSystemId,
  onClose,
  onInspectSystem,
}) => {
  const [leftId, setLeftId] = useState<string>(initialSystemId);
  const [rightId, setRightId] = useState<string>(() =>
    initialSystemId === 'trappist1' ? 'solar' : 'trappist1'
  );

  // Sync left system when modal opens from a different active system
  useEffect(() => {
    if (isOpen) {
      setLeftId(initialSystemId);
      setRightId((prev) =>
        prev === initialSystemId
          ? initialSystemId === 'trappist1'
            ? 'solar'
            : 'trappist1'
          : prev
      );
    }
  }, [isOpen, initialSystemId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const systemA = useMemo(
    () => STAR_SYSTEMS.find((s) => s.id === leftId) ?? STAR_SYSTEMS[0],
    [leftId]
  );
  const systemB = useMemo(
    () => STAR_SYSTEMS.find((s) => s.id === rightId) ?? STAR_SYSTEMS[1],
    [rightId]
  );

  const statsA = useMemo(() => computeAggregateStats(systemA), [systemA]);
  const statsB = useMemo(() => computeAggregateStats(systemB), [systemB]);

  if (!isOpen) return null;

  const handleSwap = () => {
    setLeftId(systemB.id);
    setRightId(systemA.id);
  };

  const comparisonRows: Array<{
    label: string;
    valA: string;
    valB: string;
    ratio?: string;
    subA?: string;
    subB?: string;
  }> = [
    {
      label: 'Host Star Class',
      valA: systemA.star.spectralOrClass,
      valB: systemB.star.spectralOrClass,
      subA: `${systemA.constellation} · ${systemA.distanceLightYears < 0.01 ? '0.00 ly' : `${systemA.distanceLightYears.toFixed(2)} ly`}`,
      subB: `${systemB.constellation} · ${systemB.distanceLightYears < 0.01 ? '0.00 ly' : `${systemB.distanceLightYears.toFixed(2)} ly`}`,
    },
    {
      label: 'Stellar Mass / Radius',
      valA: `${systemA.starMassSolar.toFixed(3)} M☉`,
      valB: `${systemB.starMassSolar.toFixed(3)} M☉`,
      ratio: formatRatio(systemA.starMassSolar, systemB.starMassSolar),
      subA: `${systemA.star.radiusKm.toLocaleString('en-US')} km`,
      subB: `${systemB.star.radiusKm.toLocaleString('en-US')} km`,
    },
    {
      label: 'Luminosity / Temp',
      valA: `${systemA.starLuminositySolar} L☉ · ${systemA.starTempK} K`,
      valB: `${systemB.starLuminositySolar} L☉ · ${systemB.starTempK} K`,
      ratio: formatRatio(systemA.starLuminositySolar, systemB.starLuminositySolar),
    },
    {
      label: 'Habitable Zone Span',
      valA: `${systemA.habitableZoneAU[0].toFixed(3)}–${systemA.habitableZoneAU[1].toFixed(3)} AU`,
      valB: `${systemB.habitableZoneAU[0].toFixed(3)}–${systemB.habitableZoneAU[1].toFixed(3)} AU`,
      subA: `${statsA.hzPlanetCount} HZ ${statsA.hzPlanetCount === 1 ? 'planet' : 'planets'}`,
      subB: `${statsB.hzPlanetCount} HZ ${statsB.hzPlanetCount === 1 ? 'planet' : 'planets'}`,
    },
    {
      label: 'Orbital Radial Span',
      valA: `${statsA.minAU.toFixed(4)}–${statsA.maxAU.toFixed(2)} AU`,
      valB: `${statsB.minAU.toFixed(4)}–${statsB.maxAU.toFixed(2)} AU`,
      ratio: formatRatio(statsA.maxAU, statsB.maxAU),
      subA: `Periods ${formatPeriodCompact(statsA.minPeriodDays)} – ${formatPeriodCompact(statsA.maxPeriodDays)}`,
      subB: `Periods ${formatPeriodCompact(statsB.minPeriodDays)} – ${formatPeriodCompact(statsB.maxPeriodDays)}`,
    },
    {
      label: 'Mean Orbital Speed Range',
      valA: `${statsA.minVelocityKmS.toFixed(1)}–${statsA.maxVelocityKmS.toFixed(1)} km/s`,
      valB: `${statsB.minVelocityKmS.toFixed(1)}–${statsB.maxVelocityKmS.toFixed(1)} km/s`,
      ratio: formatRatio(statsA.maxVelocityKmS, statsB.maxVelocityKmS),
    },
    {
      label: 'Eccentricity / Inclination',
      valA: `ē = ${statsA.meanEccentricity.toFixed(4)} · max ${statsA.maxInclinationDeg.toFixed(1)}°`,
      valB: `ē = ${statsB.meanEccentricity.toFixed(4)} · max ${statsB.maxInclinationDeg.toFixed(1)}°`,
    },
    {
      label: 'Total Planetary Mass',
      valA: formatMassCompact(statsA.totalPlanetMassEarth),
      valB: formatMassCompact(statsB.totalPlanetMassEarth),
      ratio: formatRatio(statsA.totalPlanetMassEarth, statsB.totalPlanetMassEarth),
      subA: `${statsA.planetCount} worlds · max R ${statsA.largestRadiusKm.toLocaleString('en-US')} km`,
      subB: `${statsB.planetCount} worlds · max R ${statsB.largestRadiusKm.toLocaleString('en-US')} km`,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="comparison-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/85 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-800 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2
              id="comparison-modal-title"
              className="font-display text-lg font-semibold text-white truncate"
            >
              Planetary System Comparison
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              Side-by-side orbital mechanics, habitable zones, and physical telemetry
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSwap}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-400" />
              <span>Swap</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close comparison modal"
              className="p-2 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* System Selectors Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 px-5 py-3.5 border-b border-slate-800/90 bg-[#070b14] shrink-0">
          {[
            { label: 'System A', sys: systemA, setId: setLeftId, accent: 'text-cyan-300' },
            { label: 'System B', sys: systemB, setId: setRightId, accent: 'text-amber-300' },
          ].map(({ label, sys, setId, accent }) => (
            <div
              key={label}
              className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-800 bg-[#0c1322] px-3 py-2"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: sys.star.swatchColor }}
                />
                <span className={`text-[11px] font-mono-tabular font-medium shrink-0 ${accent}`}>
                  {label}
                </span>
                <select
                  aria-label={`Select ${label}`}
                  value={sys.id}
                  onChange={(e) => setId(e.target.value)}
                  className="flex-1 min-w-0 bg-transparent text-sm font-display font-semibold text-white focus:outline-none cursor-pointer"
                >
                  {STAR_SYSTEMS.map((option) => (
                    <option
                      key={option.id}
                      value={option.id}
                      className="bg-[#0c1322] text-slate-100"
                    >
                      {option.name} ({option.planets.length} planets)
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => onInspectSystem(sys.id)}
                className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-700/80 bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Compass className="w-3 h-3 text-cyan-400" />
                <span>View 3D</span>
              </button>
            </div>
          ))}
        </div>

        {/* Scrollable Comparison Body */}
        <div className="flex-1 overflow-y-auto orrery-scroll p-5 space-y-6">
          {/* 1. Shared Logarithmic Orbital Architecture Ruler */}
          <section className="rounded-lg border border-slate-800/90 bg-[#070b14] p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-medium text-slate-200">
                Logarithmic Orbital Architecture & Habitable Zone (AU)
              </h3>
              <span className="text-[11px] font-mono-tabular text-emerald-400">
                Shaded Band = Conservative Habitable Zone
              </span>
            </div>

            <div className="space-y-3">
              {[
                { label: systemA.shortLabel, sys: systemA, accentColor: '#22d3ee' },
                { label: systemB.shortLabel, sys: systemB, accentColor: '#fbbf24' },
              ].map(({ label, sys, accentColor }) => {
                const hzStart = auToPct(sys.habitableZoneAU[0]);
                const hzEnd = auToPct(sys.habitableZoneAU[1]);
                return (
                  <div key={sys.id} className="flex items-center gap-3">
                    <div className="w-24 shrink-0 text-xs font-medium text-slate-300 truncate">
                      {label}
                    </div>
                    <div className="relative flex-1 h-8 rounded bg-slate-900/90 border border-slate-800/80 overflow-hidden">
                      {/* Habitable Zone Band */}
                      <div
                        className="absolute top-0 bottom-0 bg-emerald-500/20 border-x border-emerald-400/40"
                        style={{
                          left: `${hzStart}%`,
                          width: `${Math.max(1.2, hzEnd - hzStart)}%`,
                        }}
                        title={`Habitable Zone: ${sys.habitableZoneAU[0]}–${sys.habitableZoneAU[1]} AU`}
                      />
                      {/* Center axis line */}
                      <div className="absolute left-0 right-0 top-1/2 h-px bg-slate-800" />
                      {/* Planet markers */}
                      {sys.planets.map((p) => {
                        const leftPct = auToPct(p.semiMajorAxisAU);
                        const dotSize = Math.max(7, Math.min(16, p.visualRadius * 5.2));
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onInspectSystem(sys.id, p.id)}
                            title={`${p.name} · ${p.semiMajorAxisAU} AU · ${formatPeriodCompact(p.orbitalPeriodDays)}`}
                            style={{
                              left: `${leftPct}%`,
                              width: `${dotSize}px`,
                              height: `${dotSize}px`,
                              backgroundColor: p.swatchColor,
                              boxShadow: p.inHabitableZone
                                ? '0 0 0 2px rgba(52, 211, 153, 0.85)'
                                : `0 0 0 1px ${accentColor}55`,
                            }}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform hover:scale-125 cursor-pointer"
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Log AU Scale Ticks */}
              <div className="flex items-center gap-3">
                <div className="w-24 shrink-0 text-[10px] font-mono-tabular text-slate-500">
                  Scale (AU)
                </div>
                <div className="relative flex-1 h-4">
                  {LOG_TICKS.map((tick) => (
                    <div
                      key={tick}
                      style={{ left: `${auToPct(tick)}%` }}
                      className="absolute top-0 -translate-x-1/2 flex flex-col items-center"
                    >
                      <span className="text-[10px] font-mono-tabular text-slate-400">
                        {tick}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 2. Side-by-Side System Orbital & Stellar Telemetry Matrix */}
          <section className="rounded-lg border border-slate-800/90 overflow-hidden">
            <div className="grid grid-cols-[1.2fr_1.3fr_0.5fr_1.3fr] items-center gap-2 px-4 py-2.5 bg-[#070b14] border-b border-slate-800 text-[11px] font-medium text-slate-400">
              <div>Orbital / Stellar Metric</div>
              <div className="text-cyan-300 truncate">{systemA.name}</div>
              <div className="text-center">A / B</div>
              <div className="text-amber-300 truncate text-right">{systemB.name}</div>
            </div>

            <div className="divide-y divide-slate-800/70">
              {comparisonRows.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-[1.2fr_1.3fr_0.5fr_1.3fr] items-center gap-2 px-4 py-2.5 text-xs hover:bg-slate-900/40 transition-colors"
                >
                  <div className="text-slate-300 font-medium">{row.label}</div>
                  <div>
                    <div className="font-mono-tabular font-medium text-slate-100">{row.valA}</div>
                    {row.subA && (
                      <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                        {row.subA}
                      </div>
                    )}
                  </div>
                  <div className="text-center font-mono-tabular text-[11px] text-slate-400">
                    {row.ratio ?? '—'}
                  </div>
                  <div className="text-right">
                    <div className="font-mono-tabular font-medium text-slate-100">{row.valB}</div>
                    {row.subB && (
                      <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                        {row.subB}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 3. Side-by-Side Planetary Catalogs */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { sys: systemA, accent: 'text-cyan-300' },
              { sys: systemB, accent: 'text-amber-300' },
            ].map(({ sys, accent }) => (
              <div
                key={sys.id}
                className="rounded-lg border border-slate-800/90 bg-[#070b14] overflow-hidden"
              >
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: sys.star.swatchColor }}
                    />
                    <h3 className={`font-display text-sm font-semibold truncate ${accent}`}>
                      {sys.name} Worlds
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                    {sys.planets.length} cataloged
                  </span>
                </div>

                <div className="divide-y divide-slate-800/70">
                  {sys.planets.map((planet: CelestialBodyData) => {
                    const meanVel = computeOrbitalSpeedKmS(
                      sys.starMassSolar,
                      planet.semiMajorAxisAU
                    );
                    const rEarth = planet.radiusKm / 6371;
                    return (
                      <button
                        key={planet.id}
                        type="button"
                        onClick={() => onInspectSystem(sys.id, planet.id)}
                        className="w-full text-left px-4 py-3 hover:bg-slate-900/70 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: planet.swatchColor }}
                            />
                            <span className="font-display text-xs font-semibold text-white truncate">
                              {planet.name}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate">
                              · {planet.spectralOrClass}
                            </span>
                          </div>
                          {planet.inHabitableZone && (
                            <span className="text-[11px] font-mono-tabular font-medium text-emerald-400 shrink-0">
                              Habitable Zone
                            </span>
                          )}
                        </div>

                        <div className="mt-2 grid grid-cols-4 gap-2 text-[11px]">
                          <div>
                            <div className="text-slate-500">Orbit a / e</div>
                            <div className="font-mono-tabular text-slate-200 mt-0.5">
                              {planet.semiMajorAxisAU} AU · {planet.eccentricity.toFixed(3)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Period / Speed</div>
                            <div className="font-mono-tabular text-slate-200 mt-0.5">
                              {formatPeriodCompact(planet.orbitalPeriodDays)} · {meanVel.toFixed(1)} km/s
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Radius / Mass</div>
                            <div className="font-mono-tabular text-slate-200 mt-0.5">
                              {rEarth.toFixed(2)} R⊕ · {formatMassCompact(planet.massEarth)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Temp / Grav</div>
                            <div className="font-mono-tabular text-slate-200 mt-0.5">
                              {planet.meanTempK} K · {planet.gravityG.toFixed(2)}g
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
};
