import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as d3 from 'd3';
import { Compass, Sparkles, X } from 'lucide-react';
import { STAR_SYSTEMS, getSpectralClassFromTemp } from '../data/systems';

interface HabitableZoneChartModalProps {
  isOpen: boolean;
  activeSystemId: string;
  onClose: () => void;
  onInspectPlanet: (systemId: string, bodyId: string) => void;
}

type AxisMode = 'au' | 'hz-norm';
type FocusFilter = 'all' | 'hz-only';

interface ScatterPlanetDatum {
  id: string;
  name: string;
  shortName: string;
  systemId: string;
  systemName: string;
  systemShortLabel: string;
  starSpectralClass: string;
  starTempK: number;
  starLuminositySolar: number;
  semiMajorAxisAU: number;
  hzMidAU: number;
  hzNormalizedOrbit: number;
  hzRangeAU: [number, number];
  massEarth: number;
  radiusEarth: number;
  orbitalPeriodDays: number;
  meanTempK: number;
  kind: string;
  spectralOrClass: string;
  inHabitableZone: boolean;
  systemColor: string;
  planetSwatch: string;
}

interface SystemSummaryRow {
  id: string;
  shortLabel: string;
  systemName: string;
  spectralClass: string;
  hzCount: number;
  nonHzCount: number;
  totalCount: number;
  hzSpan: string;
}

const SYSTEM_SERIES_COLORS: Record<string, string> = {
  solar: '#38bdf8',
  trappist1: '#fb7185',
  kepler186: '#fbbf24',
  cancri55: '#a78bfa',
  hd189733: '#60a5fa',
};

const AU_TICKS = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30];
const HZ_NORM_TICKS = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 25];
const MASS_TICKS = [0.1, 0.5, 1, 5, 10, 50, 100, 500, 1000];

const AU_AXIS_DOMAIN: [number, number] = [0.008, 45];
const HZ_NORM_AXIS_DOMAIN: [number, number] = [0.03, 35];
const MASS_AXIS_DOMAIN: [number, number] = [0.04, 2400];

const SCATTER_VIEW_W = 720;
const SCATTER_VIEW_H = 400;
const SCATTER_PAD = { top: 22, right: 26, bottom: 48, left: 56 };

const BAR_VIEW_W = 288;
const BAR_VIEW_H = 172;
const BAR_PAD = { top: 10, right: 10, bottom: 28, left: 26 };

const formatAuAxisTick = (v: number): string => (v < 0.1 ? v.toFixed(2) : String(v));
const formatHzNormAxisTick = (v: number): string => `${v}×`;
const formatMassAxisTick = (v: number): string => (v >= 1000 ? `${v / 1000}k` : String(v));

function formatMassValue(mEarth: number): string {
  if (mEarth >= 100) return `${mEarth.toFixed(1)} M⊕`;
  if (mEarth >= 1) return `${mEarth.toFixed(2)} M⊕`;
  return `${mEarth.toFixed(3)} M⊕`;
}

function formatAuValue(au: number): string {
  if (au < 0.1) return `${au.toFixed(4)} AU`;
  if (au < 1) return `${au.toFixed(3)} AU`;
  return `${au.toFixed(2)} AU`;
}

function formatPeriod(days: number): string {
  if (days < 2) return `${(days * 24).toFixed(1)} hr`;
  if (days >= 730) return `${(days / 365.25).toFixed(2)} yr`;
  return `${days.toFixed(1)} d`;
}

function clampToDomain(value: number, domain: [number, number]): number {
  return Math.max(domain[0], Math.min(domain[1], value));
}

const HabitableZoneChartModalImpl: React.FC<HabitableZoneChartModalProps> = ({
  isOpen,
  activeSystemId,
  onClose,
  onInspectPlanet,
}) => {
  const [selectedSystemId, setSelectedSystemId] = useState<string>('all');
  const [axisMode, setAxisMode] = useState<AxisMode>('au');
  const [focusFilter, setFocusFilter] = useState<FocusFilter>('all');
  const [hoveredPlanet, setHoveredPlanet] = useState<{
    datum: ScatterPlanetDatum;
    cx: number;
    cy: number;
  } | null>(null);
  const [hoveredBar, setHoveredBar] = useState<{
    row: SystemSummaryRow;
    x: number;
    y: number;
  } | null>(null);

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

  const allPlanets: ScatterPlanetDatum[] = useMemo(() => {
    const out: ScatterPlanetDatum[] = [];
    for (const sys of STAR_SYSTEMS) {
      const hzMidAU = (sys.habitableZoneAU[0] + sys.habitableZoneAU[1]) * 0.5;
      const specClass = getSpectralClassFromTemp(sys.starTempK);
      const sysColor = SYSTEM_SERIES_COLORS[sys.id] ?? '#38bdf8';

      for (const p of sys.planets) {
        out.push({
          id: p.id,
          name: p.name,
          shortName: p.name
            .replace('TRAPPIST-1 ', 'T1-')
            .replace('Kepler-186 ', 'K186-')
            .replace('55 Cancri ', '55 Cnc '),
          systemId: sys.id,
          systemName: sys.name,
          systemShortLabel: sys.shortLabel,
          starSpectralClass: specClass,
          starTempK: sys.starTempK,
          starLuminositySolar: sys.starLuminositySolar,
          semiMajorAxisAU: p.semiMajorAxisAU,
          hzMidAU,
          hzNormalizedOrbit: p.semiMajorAxisAU / Math.max(1e-5, hzMidAU),
          hzRangeAU: sys.habitableZoneAU,
          massEarth: p.massEarth,
          radiusEarth: p.radiusKm / 6371,
          orbitalPeriodDays: p.orbitalPeriodDays,
          meanTempK: p.meanTempK,
          kind: p.kind,
          spectralOrClass: p.spectralOrClass,
          inHabitableZone: Boolean(p.inHabitableZone),
          systemColor: sysColor,
          planetSwatch: p.swatchColor,
        });
      }
    }
    return out;
  }, []);

  const filteredPlanets = useMemo(() => {
    return allPlanets.filter((p) => {
      if (selectedSystemId !== 'all' && p.systemId !== selectedSystemId) return false;
      if (focusFilter === 'hz-only' && !p.inHabitableZone) return false;
      return true;
    });
  }, [allPlanets, selectedSystemId, focusFilter]);

  const hzClusterWorlds = useMemo(
    () => allPlanets.filter((p) => p.inHabitableZone),
    [allPlanets]
  );

  const systemSummaryData: SystemSummaryRow[] = useMemo(() => {
    return STAR_SYSTEMS.map((sys) => {
      const hzCount = sys.planets.filter((p) => p.inHabitableZone).length;
      return {
        id: sys.id,
        shortLabel: sys.shortLabel.replace(' System', ''),
        systemName: sys.name,
        spectralClass: getSpectralClassFromTemp(sys.starTempK),
        hzCount,
        nonHzCount: sys.planets.length - hzCount,
        totalCount: sys.planets.length,
        hzSpan: `${sys.habitableZoneAU[0].toFixed(3)}–${sys.habitableZoneAU[1].toFixed(2)} AU`,
      };
    });
  }, []);

  const selectedSystem = useMemo(
    () =>
      selectedSystemId === 'all'
        ? null
        : STAR_SYSTEMS.find((s) => s.id === selectedSystemId) ?? null,
    [selectedSystemId]
  );

  const hzStats = useMemo(() => {
    const masses = hzClusterWorlds.map((w) => w.massEarth).sort((a, b) => a - b);
    const minMass = masses[0] ?? 0;
    const maxMass = masses[masses.length - 1] ?? 0;
    const medianMass =
      masses.length > 0 ? masses[Math.floor(masses.length / 2)] : 0;
    const minAU = Math.min(...hzClusterWorlds.map((w) => w.semiMajorAxisAU));
    const maxAU = Math.max(...hzClusterWorlds.map((w) => w.semiMajorAxisAU));
    return { minMass, maxMass, medianMass, minAU, maxAU };
  }, [hzClusterWorlds]);

  // Pure D3 log–log scatter plot geometry (zero external chart-store side effects)
  const scatterGeometry = useMemo(() => {
    const xDomain = axisMode === 'au' ? AU_AXIS_DOMAIN : HZ_NORM_AXIS_DOMAIN;
    const xTicks = axisMode === 'au' ? AU_TICKS : HZ_NORM_TICKS;
    const plotLeft = SCATTER_PAD.left;
    const plotRight = SCATTER_VIEW_W - SCATTER_PAD.right;
    const plotTop = SCATTER_PAD.top;
    const plotBottom = SCATTER_VIEW_H - SCATTER_PAD.bottom;

    const xScale = d3.scaleLog().domain(xDomain).range([plotLeft, plotRight]).clamp(true);
    const yScale = d3.scaleLog().domain(MASS_AXIS_DOMAIN).range([plotBottom, plotTop]).clamp(true);

    const hzCorridor =
      axisMode === 'au'
        ? {
            x: xScale(0.022),
            width: Math.max(0, xScale(1.55) - xScale(0.022)),
            y: yScale(4.5),
            height: Math.max(0, yScale(0.32) - yScale(4.5)),
            label: 'Habitable Zone Terrestrial Cluster (M–G Stars)',
            fillOpacity: 0.09,
            stroke: 'rgba(52, 211, 153, 0.45)',
          }
        : {
            x: xScale(0.72),
            width: Math.max(0, xScale(1.28) - xScale(0.72)),
            y: yScale(4.5),
            height: Math.max(0, yScale(0.32) - yScale(4.5)),
            label: 'Conservative HZ Cluster (0.72–1.28 a_HZ)',
            fillOpacity: 0.14,
            stroke: 'rgba(52, 211, 153, 0.65)',
          };

    const selectedSystemBand =
      axisMode === 'au' && selectedSystem
        ? (() => {
            const x1 = xScale(clampToDomain(selectedSystem.habitableZoneAU[0], xDomain));
            const x2 = xScale(clampToDomain(selectedSystem.habitableZoneAU[1], xDomain));
            return {
              x: Math.min(x1, x2),
              width: Math.max(2, Math.abs(x2 - x1)),
              y: plotTop,
              height: plotBottom - plotTop,
              label: `${selectedSystem.shortLabel} HZ`,
            };
          })()
        : null;

    const points = filteredPlanets.map((datum) => {
      const xVal = axisMode === 'au' ? datum.semiMajorAxisAU : datum.hzNormalizedOrbit;
      const cx = xScale(clampToDomain(Math.max(1e-5, xVal), xDomain));
      const cy = yScale(clampToDomain(Math.max(1e-4, datum.massEarth), MASS_AXIS_DOMAIN));
      const baseR = Math.max(
        4.5,
        Math.min(11.5, 4 + Math.log10(Math.max(0.3, datum.radiusEarth) * 3.5) * 3.6)
      );
      return { datum, cx, cy, baseR };
    });

    return {
      plotLeft,
      plotRight,
      plotTop,
      plotBottom,
      xTicks: xTicks.map((t) => ({
        value: t,
        x: xScale(t),
        label: axisMode === 'au' ? formatAuAxisTick(t) : formatHzNormAxisTick(t),
      })),
      yTicks: MASS_TICKS.map((t) => ({
        value: t,
        y: yScale(t),
        label: formatMassAxisTick(t),
      })),
      earthMassY: yScale(1),
      refOneX: xScale(1),
      hzCorridor,
      selectedSystemBand,
      points,
    };
  }, [axisMode, filteredPlanets, selectedSystem]);

  // Pure D3 stacked bar chart geometry
  const barGeometry = useMemo(() => {
    const plotLeft = BAR_PAD.left;
    const plotRight = BAR_VIEW_W - BAR_PAD.right;
    const plotTop = BAR_PAD.top;
    const plotBottom = BAR_VIEW_H - BAR_PAD.bottom;
    const maxWorlds = Math.max(1, ...systemSummaryData.map((r) => r.totalCount));
    const yMax = Math.ceil(maxWorlds / 2) * 2;

    const xBand = d3
      .scaleBand<string>()
      .domain(systemSummaryData.map((r) => r.id))
      .range([plotLeft, plotRight])
      .padding(0.32);

    const yScale = d3.scaleLinear().domain([0, yMax]).range([plotBottom, plotTop]);
    const yTickStep = yMax <= 6 ? 2 : Math.ceil(yMax / 4);
    const yTicks: number[] = [];
    for (let v = 0; v <= yMax; v += yTickStep) {
      yTicks.push(v);
    }

    const bars = systemSummaryData.map((row) => {
      const x = xBand(row.id) ?? plotLeft;
      const width = xBand.bandwidth();
      const hzTopY = yScale(row.hzCount);
      const hzHeight = Math.max(0, plotBottom - hzTopY);
      const totalTopY = yScale(row.totalCount);
      const nonHzHeight = Math.max(0, hzTopY - totalTopY);
      return {
        row,
        x,
        width,
        hzY: hzTopY,
        hzHeight,
        nonHzY: totalTopY,
        nonHzHeight,
        labelX: x + width / 2,
      };
    });

    return {
      plotLeft,
      plotRight,
      plotTop,
      plotBottom,
      yTicks: yTicks.map((v) => ({ value: v, y: yScale(v) })),
      bars,
    };
  }, [systemSummaryData]);

  const handleSelectSystemFilter = useCallback((id: string) => {
    setSelectedSystemId(id);
    setHoveredPlanet(null);
  }, []);

  const handleSelectAxisMode = useCallback((mode: AxisMode) => {
    setAxisMode(mode);
    setHoveredPlanet(null);
  }, []);

  const handleSelectFocusFilter = useCallback((filter: FocusFilter) => {
    setFocusFilter(filter);
    setHoveredPlanet(null);
  }, []);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-chart-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/85 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-xl border border-slate-800 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2
              id="hz-chart-modal-title"
              className="font-display text-lg font-semibold text-white truncate"
            >
              Mass–Orbit Distribution & Habitable Zone Clustering
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              Log–log scatter plot of planetary mass (M⊕) vs. semi-major axis across all {STAR_SYSTEMS.length} systems ({allPlanets.length} worlds)
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close habitable zone clustering chart"
            className="p-2 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Filter & Axis Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3 border-b border-slate-800/90 bg-[#070b14] shrink-0">
          {/* System Filter Tabs */}
          <div
            role="group"
            aria-label="Filter planets by star system"
            className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#0c1322]"
          >
            <button
              type="button"
              onClick={() => handleSelectSystemFilter('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedSystemId === 'all'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              All Systems ({allPlanets.length})
            </button>
            {STAR_SYSTEMS.map((sys) => {
              const active = selectedSystemId === sys.id;
              const col = SYSTEM_SERIES_COLORS[sys.id] ?? '#38bdf8';
              return (
                <button
                  key={sys.id}
                  type="button"
                  onClick={() => handleSelectSystemFilter(sys.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-800 text-white border border-slate-600'
                      : 'text-slate-400 border border-transparent hover:text-slate-200'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: col }}
                  />
                  <span>{sys.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Axis Mode + HZ Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Horizontal orbit axis scale"
              className="flex items-center gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#0c1322]"
            >
              <button
                type="button"
                onClick={() => handleSelectAxisMode('au')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  axisMode === 'au'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Semi-Major Axis (AU)
              </button>
              <button
                type="button"
                onClick={() => handleSelectAxisMode('hz-norm')}
                title="Normalize orbital radius by each star's habitable zone midpoint (a / a_HZ) to align M-dwarf and G-dwarf HZ clusters"
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  axisMode === 'hz-norm'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                HZ-Normalized (a / a_HZ)
              </button>
            </div>

            <div
              role="group"
              aria-label="Habitable zone cluster filter"
              className="flex items-center gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#0c1322]"
            >
              <button
                type="button"
                onClick={() => handleSelectFocusFilter('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  focusFilter === 'all'
                    ? 'bg-slate-800 text-white border border-slate-600'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                All Worlds
              </button>
              <button
                type="button"
                onClick={() => handleSelectFocusFilter('hz-only')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  focusFilter === 'hz-only'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                HZ Cluster Only ({hzClusterWorlds.length})
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto orrery-scroll p-5 space-y-5">
          {/* 4-Column Quantitative Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-800/90 bg-[#070b14] px-3.5 py-2.5">
              <div className="text-[11px] text-slate-400">Cataloged Exoplanets & Worlds</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono-tabular text-xl font-semibold text-white">
                  {filteredPlanets.length}
                </span>
                <span className="font-mono-tabular text-xs text-slate-400">
                  / {allPlanets.length} total
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-emerald-500/35 bg-[#070b14] px-3.5 py-2.5">
              <div className="text-[11px] text-emerald-300/90">Habitable Zone Cluster</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono-tabular text-xl font-semibold text-emerald-300">
                  {hzClusterWorlds.length}
                </span>
                <span className="font-mono-tabular text-xs text-slate-400">
                  ({((hzClusterWorlds.length / Math.max(1, allPlanets.length)) * 100).toFixed(1)}% terrestrial)
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800/90 bg-[#070b14] px-3.5 py-2.5">
              <div className="text-[11px] text-slate-400">HZ Cluster Mass Envelope</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono-tabular text-xl font-semibold text-cyan-300">
                  {hzStats.minMass.toFixed(2)}–{hzStats.maxMass.toFixed(2)}
                </span>
                <span className="font-mono-tabular text-xs text-slate-400">
                  M⊕ (med {hzStats.medianMass.toFixed(2)})
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800/90 bg-[#070b14] px-3.5 py-2.5">
              <div className="text-[11px] text-slate-400">HZ Semi-Major Axis Span</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-mono-tabular text-xl font-semibold text-amber-300">
                  {hzStats.minAU.toFixed(3)}–{hzStats.maxAU.toFixed(2)}
                </span>
                <span className="font-mono-tabular text-xs text-slate-400">AU (M–G stars)</span>
              </div>
            </div>
          </div>

          {/* Main Chart Grid: Log-Log Scatter + Companion System HZ Breakdown */}
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 items-stretch">
            {/* Primary D3 SVG Log-Log Scatter Plot */}
            <section className="rounded-lg border border-slate-800/90 bg-[#070b14] p-4 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-display font-semibold text-white">
                    {axisMode === 'au'
                      ? 'Planetary Mass (M⊕) vs. Semi-Major Axis (AU)'
                      : 'Planetary Mass (M⊕) vs. HZ-Normalized Orbit (a / a_HZ)'}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {axisMode === 'au'
                      ? 'Green band marks the M-dwarf to G-type rocky habitable zone regime (0.022–1.55 AU, 0.3–4.5 M⊕). Click any point to focus in 3D.'
                      : 'Normalizing by host star habitable-zone midpoint collapses TRAPPIST-1, Kepler-186, and Earth into one tight 0.75–1.25× cluster.'}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-slate-300 shrink-0">
                  <span className="flex items-center gap-1.5 text-emerald-300">
                    <span className="w-2.5 h-2.5 rounded-full border-2 border-emerald-400 bg-emerald-500/20 shrink-0" />
                    In Habitable Zone
                  </span>
                  <span className="text-slate-500">·</span>
                  <span>Marker Size ∝ Radius</span>
                </div>
              </div>

              <div
                className="relative w-full h-[400px] select-none"
                onMouseLeave={() => setHoveredPlanet(null)}
              >
                <svg
                  viewBox={`0 0 ${SCATTER_VIEW_W} ${SCATTER_VIEW_H}`}
                  className="w-full h-full overflow-visible"
                  role="img"
                  aria-label="Log-log scatter plot of planetary mass versus orbital semi-major axis"
                >
                  {/* Vertical Grid Lines */}
                  {scatterGeometry.xTicks.map((tick) => (
                    <line
                      key={`vx-${tick.value}`}
                      x1={tick.x}
                      x2={tick.x}
                      y1={scatterGeometry.plotTop}
                      y2={scatterGeometry.plotBottom}
                      stroke="rgba(148, 163, 184, 0.14)"
                      strokeDasharray="3 3"
                    />
                  ))}

                  {/* Horizontal Grid Lines */}
                  {scatterGeometry.yTicks.map((tick) => (
                    <line
                      key={`hy-${tick.value}`}
                      x1={scatterGeometry.plotLeft}
                      x2={scatterGeometry.plotRight}
                      y1={tick.y}
                      y2={tick.y}
                      stroke="rgba(148, 163, 184, 0.14)"
                      strokeDasharray="3 3"
                    />
                  ))}

                  {/* Selected System Vertical HZ Band */}
                  {scatterGeometry.selectedSystemBand && (
                    <g>
                      <rect
                        x={scatterGeometry.selectedSystemBand.x}
                        y={scatterGeometry.selectedSystemBand.y}
                        width={scatterGeometry.selectedSystemBand.width}
                        height={scatterGeometry.selectedSystemBand.height}
                        fill="#34d399"
                        fillOpacity={0.1}
                        stroke="rgba(52, 211, 153, 0.65)"
                        strokeWidth={1}
                      />
                      <text
                        x={scatterGeometry.selectedSystemBand.x + 6}
                        y={scatterGeometry.selectedSystemBand.y + 14}
                        fill="#6ee7b7"
                        fontSize={10}
                        fontFamily="var(--font-mono)"
                      >
                        {scatterGeometry.selectedSystemBand.label}
                      </text>
                    </g>
                  )}

                  {/* Habitable Zone Terrestrial Clustering Corridor */}
                  <g>
                    <rect
                      x={scatterGeometry.hzCorridor.x}
                      y={scatterGeometry.hzCorridor.y}
                      width={scatterGeometry.hzCorridor.width}
                      height={scatterGeometry.hzCorridor.height}
                      fill="#10b981"
                      fillOpacity={scatterGeometry.hzCorridor.fillOpacity}
                      stroke={scatterGeometry.hzCorridor.stroke}
                      strokeDasharray="4 4"
                    />
                    <text
                      x={
                        axisMode === 'au'
                          ? scatterGeometry.hzCorridor.x + scatterGeometry.hzCorridor.width - 6
                          : scatterGeometry.hzCorridor.x + scatterGeometry.hzCorridor.width / 2
                      }
                      y={scatterGeometry.hzCorridor.y + 13}
                      textAnchor={axisMode === 'au' ? 'end' : 'middle'}
                      fill="#34d399"
                      fontSize={10}
                    >
                      {scatterGeometry.hzCorridor.label}
                    </text>
                  </g>

                  {/* Earth Mass (1 M⊕) & 1 AU / 1× HZ Midpoint Reference Lines */}
                  <line
                    x1={scatterGeometry.plotLeft}
                    x2={scatterGeometry.plotRight}
                    y1={scatterGeometry.earthMassY}
                    y2={scatterGeometry.earthMassY}
                    stroke="rgba(56, 189, 248, 0.35)"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={scatterGeometry.plotRight - 4}
                    y={scatterGeometry.earthMassY - 5}
                    textAnchor="end"
                    fill="#7dd3fc"
                    fontSize={10}
                  >
                    1 M⊕ (Earth Mass)
                  </text>

                  <line
                    x1={scatterGeometry.refOneX}
                    x2={scatterGeometry.refOneX}
                    y1={scatterGeometry.plotTop}
                    y2={scatterGeometry.plotBottom}
                    stroke="rgba(56, 189, 248, 0.3)"
                    strokeDasharray="3 3"
                  />

                  {/* Axes Borders */}
                  <line
                    x1={scatterGeometry.plotLeft}
                    x2={scatterGeometry.plotRight}
                    y1={scatterGeometry.plotBottom}
                    y2={scatterGeometry.plotBottom}
                    stroke="#64748b"
                  />
                  <line
                    x1={scatterGeometry.plotLeft}
                    x2={scatterGeometry.plotLeft}
                    y1={scatterGeometry.plotTop}
                    y2={scatterGeometry.plotBottom}
                    stroke="#64748b"
                  />

                  {/* X Axis Ticks & Labels */}
                  {scatterGeometry.xTicks.map((tick) => (
                    <g key={`xt-${tick.value}`}>
                      <line
                        x1={tick.x}
                        x2={tick.x}
                        y1={scatterGeometry.plotBottom}
                        y2={scatterGeometry.plotBottom + 5}
                        stroke="#64748b"
                      />
                      <text
                        x={tick.x}
                        y={scatterGeometry.plotBottom + 18}
                        textAnchor="middle"
                        fill="#94a3b8"
                        fontSize={11}
                        fontFamily="var(--font-mono)"
                      >
                        {tick.label}
                      </text>
                    </g>
                  ))}
                  <text
                    x={(scatterGeometry.plotLeft + scatterGeometry.plotRight) / 2}
                    y={SCATTER_VIEW_H - 8}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize={11}
                  >
                    {axisMode === 'au'
                      ? 'Semi-Major Axis a (AU, log scale)'
                      : 'Normalized Orbital Distance a / a_HZ (log scale)'}
                  </text>

                  {/* Y Axis Ticks & Labels */}
                  {scatterGeometry.yTicks.map((tick) => (
                    <g key={`yt-${tick.value}`}>
                      <line
                        x1={scatterGeometry.plotLeft - 5}
                        x2={scatterGeometry.plotLeft}
                        y1={tick.y}
                        y2={tick.y}
                        stroke="#64748b"
                      />
                      <text
                        x={scatterGeometry.plotLeft - 9}
                        y={tick.y + 3.5}
                        textAnchor="end"
                        fill="#94a3b8"
                        fontSize={11}
                        fontFamily="var(--font-mono)"
                      >
                        {tick.label}
                      </text>
                    </g>
                  ))}
                  <text
                    transform={`translate(15, ${(scatterGeometry.plotTop + scatterGeometry.plotBottom) / 2}) rotate(-90)`}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize={11}
                  >
                    Mass (M⊕, log)
                  </text>

                  {/* Hover Crosshairs */}
                  {hoveredPlanet && (
                    <g pointerEvents="none">
                      <line
                        x1={hoveredPlanet.cx}
                        x2={hoveredPlanet.cx}
                        y1={scatterGeometry.plotTop}
                        y2={scatterGeometry.plotBottom}
                        stroke="rgba(148, 163, 184, 0.45)"
                        strokeDasharray="3 3"
                      />
                      <line
                        x1={scatterGeometry.plotLeft}
                        x2={scatterGeometry.plotRight}
                        y1={hoveredPlanet.cy}
                        y2={hoveredPlanet.cy}
                        stroke="rgba(148, 163, 184, 0.45)"
                        strokeDasharray="3 3"
                      />
                    </g>
                  )}

                  {/* Planet Scatter Markers */}
                  {scatterGeometry.points.map(({ datum, cx, cy, baseR }) => {
                    const isHz = datum.inHabitableZone;
                    const isActiveSys = datum.systemId === activeSystemId;
                    const isHovered =
                      hoveredPlanet?.datum.id === datum.id &&
                      hoveredPlanet?.datum.systemId === datum.systemId;
                    const labelLeft = cx > scatterGeometry.plotRight - 72;

                    return (
                      <g
                        key={`${datum.systemId}-${datum.id}`}
                        onClick={() => onInspectPlanet(datum.systemId, datum.id)}
                        onMouseEnter={() => setHoveredPlanet({ datum, cx, cy })}
                        onFocus={() => setHoveredPlanet({ datum, cx, cy })}
                        onBlur={() => setHoveredPlanet(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onInspectPlanet(datum.systemId, datum.id);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-label={`${datum.name} (${datum.systemShortLabel}), ${formatMassValue(datum.massEarth)}, ${formatAuValue(datum.semiMajorAxisAU)}. Click to focus in 3D.`}
                        className="cursor-pointer outline-none"
                      >
                        {isHz && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={baseR + (isHovered ? 6 : 4.5)}
                            fill="rgba(16, 185, 129, 0.16)"
                            stroke="#34d399"
                            strokeWidth={isHovered ? 2 : 1.5}
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isHovered ? baseR + 1.5 : baseR}
                          fill={datum.systemColor}
                          fillOpacity={isHz || isHovered ? 0.96 : 0.78}
                          stroke={isHovered ? '#ffffff' : isActiveSys ? '#f8fafc' : '#0a0f1c'}
                          strokeWidth={isHovered ? 2 : isActiveSys ? 1.3 : 1}
                        />
                        {(isHz || isHovered || datum.massEarth >= 150 || datum.id === 'mercury') && (
                          <text
                            x={labelLeft ? cx - baseR - 5 : cx + baseR + 5}
                            y={cy + 3}
                            textAnchor={labelLeft ? 'end' : 'start'}
                            fill={isHovered ? '#ffffff' : isHz ? '#6ee7b7' : '#94a3b8'}
                            fontSize={10}
                            fontFamily="var(--font-mono)"
                            pointerEvents="none"
                          >
                            {datum.shortName}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>

                {/* Interactive Floating Planet Tooltip */}
                {hoveredPlanet && (
                  <div
                    className="pointer-events-none absolute z-20 w-[260px] rounded-lg border border-slate-700/90 bg-[#070b14]/96 px-3 py-2.5 text-slate-100 shadow-2xl"
                    style={{
                      left:
                        hoveredPlanet.cx > SCATTER_VIEW_W * 0.56
                          ? `calc(${(hoveredPlanet.cx / SCATTER_VIEW_W) * 100}% - 274px)`
                          : `calc(${(hoveredPlanet.cx / SCATTER_VIEW_W) * 100}% + 14px)`,
                      top:
                        hoveredPlanet.cy > SCATTER_VIEW_H * 0.52
                          ? `calc(${(hoveredPlanet.cy / SCATTER_VIEW_H) * 100}% - 175px)`
                          : `calc(${(hoveredPlanet.cy / SCATTER_VIEW_H) * 100}% + 12px)`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/90">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: hoveredPlanet.datum.planetSwatch }}
                        />
                        <span className="font-display text-xs font-semibold text-white truncate">
                          {hoveredPlanet.datum.name}
                        </span>
                      </div>
                      <span
                        className="text-[10px] font-mono-tabular shrink-0"
                        style={{ color: hoveredPlanet.datum.systemColor }}
                      >
                        {hoveredPlanet.datum.systemShortLabel}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400 truncate">
                        {hoveredPlanet.datum.spectralOrClass}
                      </span>
                      <span
                        className={`font-mono-tabular font-medium shrink-0 ${
                          hoveredPlanet.datum.inHabitableZone
                            ? 'text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {hoveredPlanet.datum.inHabitableZone ? '● Habitable Zone' : 'Outside HZ'}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                      <div>
                        <div className="text-[10px] text-slate-500">Mass</div>
                        <div className="font-mono-tabular font-semibold text-slate-100">
                          {formatMassValue(hoveredPlanet.datum.massEarth)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Semi-Major Axis</div>
                        <div className="font-mono-tabular font-semibold text-cyan-300">
                          {formatAuValue(hoveredPlanet.datum.semiMajorAxisAU)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">HZ Ratio (a / a_HZ)</div>
                        <div className="font-mono-tabular text-emerald-300">
                          {hoveredPlanet.datum.hzNormalizedOrbit.toFixed(2)}×
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Radius / Temp</div>
                        <div className="font-mono-tabular text-slate-200">
                          {hoveredPlanet.datum.radiusEarth.toFixed(2)} R⊕ · {hoveredPlanet.datum.meanTempK} K
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular">
                      <span>Period {formatPeriod(hoveredPlanet.datum.orbitalPeriodDays)}</span>
                      <span className="text-cyan-300">Click point to focus 3D</span>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Right Column: Companion Stacked Bar Chart & Clickable HZ Worlds */}
            <aside className="flex flex-col gap-4">
              <section className="rounded-lg border border-slate-800/90 bg-[#070b14] p-4">
                <h3 className="text-xs font-display font-semibold text-white">
                  Habitable Zone Share by System
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5 mb-2.5">
                  HZ worlds (emerald) vs. inner/outer worlds
                </p>
                <div
                  className="relative w-full h-[172px] select-none"
                  onMouseLeave={() => setHoveredBar(null)}
                >
                  <svg
                    viewBox={`0 0 ${BAR_VIEW_W} ${BAR_VIEW_H}`}
                    className="w-full h-full overflow-visible"
                    role="img"
                    aria-label="Stacked bar chart of habitable zone worlds versus other worlds by star system"
                  >
                    {/* Horizontal Grid Lines & Y Ticks */}
                    {barGeometry.yTicks.map((t) => (
                      <g key={`by-${t.value}`}>
                        <line
                          x1={barGeometry.plotLeft}
                          x2={barGeometry.plotRight}
                          y1={t.y}
                          y2={t.y}
                          stroke="rgba(148,163,184,0.12)"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={barGeometry.plotLeft - 6}
                          y={t.y + 3}
                          textAnchor="end"
                          fill="#94a3b8"
                          fontSize={10}
                          fontFamily="var(--font-mono)"
                        >
                          {t.value}
                        </text>
                      </g>
                    ))}

                    {/* Axes */}
                    <line
                      x1={barGeometry.plotLeft}
                      x2={barGeometry.plotRight}
                      y1={barGeometry.plotBottom}
                      y2={barGeometry.plotBottom}
                      stroke="#64748b"
                    />
                    <line
                      x1={barGeometry.plotLeft}
                      x2={barGeometry.plotLeft}
                      y1={barGeometry.plotTop}
                      y2={barGeometry.plotBottom}
                      stroke="#64748b"
                    />

                    {/* Stacked Bars */}
                    {barGeometry.bars.map((bar) => {
                      const isHovered = hoveredBar?.row.id === bar.row.id;
                      const isSelected = selectedSystemId === bar.row.id;
                      return (
                        <g
                          key={bar.row.id}
                          onMouseEnter={() =>
                            setHoveredBar({ row: bar.row, x: bar.labelX, y: bar.nonHzY })
                          }
                          onClick={() =>
                            handleSelectSystemFilter(
                              selectedSystemId === bar.row.id ? 'all' : bar.row.id
                            )
                          }
                          className="cursor-pointer"
                        >
                          {isHovered && (
                            <rect
                              x={bar.x - 3}
                              y={barGeometry.plotTop}
                              width={bar.width + 6}
                              height={barGeometry.plotBottom - barGeometry.plotTop}
                              rx={3}
                              fill="rgba(148, 163, 184, 0.08)"
                            />
                          )}
                          {bar.nonHzHeight > 0 && (
                            <rect
                              x={bar.x}
                              y={bar.nonHzY}
                              width={bar.width}
                              height={bar.nonHzHeight}
                              rx={2.5}
                              fill={isHovered || isSelected ? '#475569' : '#334155'}
                            />
                          )}
                          {bar.hzHeight > 0 && (
                            <rect
                              x={bar.x}
                              y={bar.hzY}
                              width={bar.width}
                              height={bar.hzHeight}
                              rx={bar.nonHzHeight === 0 ? 2.5 : 0}
                              fill={isHovered || isSelected ? '#34d399' : '#10b981'}
                            />
                          )}
                          <text
                            x={bar.labelX}
                            y={barGeometry.plotBottom + 15}
                            textAnchor="middle"
                            fill={isHovered || isSelected ? '#f8fafc' : '#94a3b8'}
                            fontSize={9.5}
                          >
                            {bar.row.shortLabel.replace('TRAPPIST-1', 'T-1').replace('Kepler-186', 'K-186').replace('55 Cancri', '55 Cnc').replace('HD 189733', 'HD189')}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {hoveredBar && (
                    <div
                      className="pointer-events-none absolute z-20 rounded-lg border border-slate-700/90 bg-[#070b14]/96 px-3 py-2 text-[11px] text-slate-200 shadow-xl whitespace-nowrap"
                      style={{
                        left: hoveredBar.x > BAR_VIEW_W * 0.5 ? 'auto' : '6px',
                        right: hoveredBar.x > BAR_VIEW_W * 0.5 ? '6px' : 'auto',
                        top: '4px',
                      }}
                    >
                      <div className="font-display font-semibold text-white">
                        {hoveredBar.row.systemName} ({hoveredBar.row.spectralClass}-type)
                      </div>
                      <div className="mt-1 font-mono-tabular text-emerald-300">
                        Habitable Zone: {hoveredBar.row.hzCount}{' '}
                        {hoveredBar.row.hzCount === 1 ? 'world' : 'worlds'} ({hoveredBar.row.hzSpan})
                      </div>
                      <div className="font-mono-tabular text-slate-400">
                        Other Worlds: {hoveredBar.row.nonHzCount}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Clickable Habitable Zone Cluster Roster */}
              <section className="flex-1 rounded-lg border border-slate-800/90 bg-[#070b14] p-4 flex flex-col min-h-0">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <h3 className="text-xs font-display font-semibold text-white">
                      Clustered HZ Candidates
                    </h3>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-emerald-300">
                    {hzClusterWorlds.length} worlds
                  </span>
                </div>

                <div className="divide-y divide-slate-800/70 overflow-y-auto orrery-scroll">
                  {hzClusterWorlds.map((world) => (
                    <button
                      key={`${world.systemId}-${world.id}`}
                      type="button"
                      onClick={() => onInspectPlanet(world.systemId, world.id)}
                      className="w-full text-left py-2 px-1.5 -mx-1.5 rounded hover:bg-slate-800/55 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: world.planetSwatch }}
                          />
                          <span className="text-xs font-medium text-white truncate">
                            {world.name}
                          </span>
                        </div>
                        <span className="flex items-center gap-1 text-[10px] font-mono-tabular text-cyan-300 shrink-0">
                          <Compass className="w-3 h-3" />
                          3D
                        </span>
                      </div>
                      <div className="mt-0.5 pl-4 flex items-center justify-between text-[10.5px] font-mono-tabular text-slate-400">
                        <span>
                          {formatAuValue(world.semiMajorAxisAU)} · {formatMassValue(world.massEarth)}
                        </span>
                        <span className="text-emerald-300">{world.meanTempK} K</span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
};

export const HabitableZoneChartModal = React.memo(HabitableZoneChartModalImpl);
