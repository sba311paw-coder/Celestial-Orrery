import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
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

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ScatterPlanetDatum }>;
}

const ScatterTooltipContent: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0]?.payload;
  if (!d) return null;

  return (
    <div className="w-[260px] rounded-lg border border-slate-700/90 bg-[#070b14]/96 px-3 py-2.5 text-slate-100 shadow-2xl">
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/90">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: d.planetSwatch }}
          />
          <span className="font-display text-xs font-semibold text-white truncate">
            {d.name}
          </span>
        </div>
        <span
          className="text-[10px] font-mono-tabular shrink-0"
          style={{ color: d.systemColor }}
        >
          {d.systemShortLabel}
        </span>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-400 truncate">{d.spectralOrClass}</span>
        <span
          className={`font-mono-tabular font-medium shrink-0 ${
            d.inHabitableZone ? 'text-emerald-400' : 'text-slate-400'
          }`}
        >
          {d.inHabitableZone ? '● Habitable Zone' : 'Outside HZ'}
        </span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <div>
          <div className="text-[10px] text-slate-500">Mass</div>
          <div className="font-mono-tabular font-semibold text-slate-100">
            {formatMassValue(d.massEarth)}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">Semi-Major Axis</div>
          <div className="font-mono-tabular font-semibold text-cyan-300">
            {formatAuValue(d.semiMajorAxisAU)}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">HZ Ratio (a / a_HZ)</div>
          <div className="font-mono-tabular text-emerald-300">
            {d.hzNormalizedOrbit.toFixed(2)}×
          </div>
        </div>
        <div>
          <div className="text-[10px] text-slate-500">Radius / Temp</div>
          <div className="font-mono-tabular text-slate-200">
            {d.radiusEarth.toFixed(2)} R⊕ · {d.meanTempK} K
          </div>
        </div>
      </div>

      <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400 font-mono-tabular">
        <span>Period {formatPeriod(d.orbitalPeriodDays)}</span>
        <span className="text-cyan-300">Click point to focus 3D</span>
      </div>
    </div>
  );
};

interface BarTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    payload?: {
      systemName: string;
      spectralClass: string;
      hzCount: number;
      nonHzCount: number;
      hzSpan: string;
    };
  }>;
}

const SystemBarTooltip: React.FC<BarTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-lg border border-slate-700/90 bg-[#070b14]/96 px-3 py-2 text-[11px] text-slate-200 shadow-xl">
      <div className="font-display font-semibold text-white">
        {row.systemName} ({row.spectralClass}-type)
      </div>
      <div className="mt-1 font-mono-tabular text-emerald-300">
        Habitable Zone: {row.hzCount} {row.hzCount === 1 ? 'world' : 'worlds'} ({row.hzSpan})
      </div>
      <div className="font-mono-tabular text-slate-400">
        Other Worlds: {row.nonHzCount}
      </div>
    </div>
  );
};

export const HabitableZoneChartModal: React.FC<HabitableZoneChartModalProps> = ({
  isOpen,
  activeSystemId,
  onClose,
  onInspectPlanet,
}) => {
  const [selectedSystemId, setSelectedSystemId] = useState<string>('all');
  const [axisMode, setAxisMode] = useState<AxisMode>('au');
  const [focusFilter, setFocusFilter] = useState<FocusFilter>('all');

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

  const scatterBySystem = useMemo(() => {
    return STAR_SYSTEMS.map((sys) => ({
      system: sys,
      color: SYSTEM_SERIES_COLORS[sys.id] ?? '#38bdf8',
      points: filteredPlanets.filter((p) => p.systemId === sys.id),
    })).filter((entry) => entry.points.length > 0);
  }, [filteredPlanets]);

  const hzClusterWorlds = useMemo(
    () => allPlanets.filter((p) => p.inHabitableZone),
    [allPlanets]
  );

  const systemSummaryData = useMemo(() => {
    return STAR_SYSTEMS.map((sys) => {
      const hzCount = sys.planets.filter((p) => p.inHabitableZone).length;
      return {
        id: sys.id,
        shortLabel: sys.shortLabel.replace(' System', ''),
        systemName: sys.name,
        spectralClass: getSpectralClassFromTemp(sys.starTempK),
        hzCount,
        nonHzCount: sys.planets.length - hzCount,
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

  if (!isOpen) return null;

  const renderPlanetShape = (shapeProps: unknown) => {
    const sp = shapeProps as {
      cx?: number;
      cy?: number;
      payload?: ScatterPlanetDatum;
    };
    const cx = sp.cx ?? 0;
    const cy = sp.cy ?? 0;
    const datum = sp.payload;
    if (!datum || !Number.isFinite(cx) || !Number.isFinite(cy)) {
      return <g />;
    }
    const baseR = Math.max(4.5, Math.min(11.5, 4 + Math.log10(Math.max(0.3, datum.radiusEarth) * 3.5) * 3.6));
    const isHz = datum.inHabitableZone;
    const isActiveSys = datum.systemId === activeSystemId;

    return (
      <g
        onClick={() => onInspectPlanet(datum.systemId, datum.id)}
        className="cursor-pointer group"
      >
        {isHz && (
          <circle
            cx={cx}
            cy={cy}
            r={baseR + 4.5}
            fill="rgba(16, 185, 129, 0.16)"
            stroke="#34d399"
            strokeWidth={1.5}
          />
        )}
        <circle
          cx={cx}
          cy={cy}
          r={baseR}
          fill={datum.systemColor}
          fillOpacity={isHz ? 0.95 : 0.78}
          stroke={isActiveSys ? '#f8fafc' : '#0a0f1c'}
          strokeWidth={isActiveSys ? 1.3 : 1}
        />
        {(isHz || datum.massEarth >= 150 || datum.id === 'mercury') && (
          <text
            x={cx + baseR + 5}
            y={cy + 3}
            fill={isHz ? '#6ee7b7' : '#94a3b8'}
            fontSize={10}
            fontFamily="var(--font-mono)"
          >
            {datum.shortName}
          </text>
        )}
      </g>
    );
  };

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
              onClick={() => setSelectedSystemId('all')}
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
                  onClick={() => setSelectedSystemId(sys.id)}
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
                onClick={() => setAxisMode('au')}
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
                onClick={() => setAxisMode('hz-norm')}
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
                onClick={() => setFocusFilter('all')}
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
                onClick={() => setFocusFilter('hz-only')}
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
            {/* Primary Recharts ScatterChart */}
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

              <div className="w-full h-[400px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 18, right: 28, bottom: 28, left: 14 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.14)" />

                    {axisMode === 'au' ? (
                      <XAxis
                        type="number"
                        dataKey="semiMajorAxisAU"
                        name="Semi-Major Axis"
                        scale="log"
                        domain={[0.008, 45]}
                        ticks={AU_TICKS}
                        allowDataOverflow
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                        tickFormatter={(v: number) => (v < 0.1 ? v.toFixed(2) : String(v))}
                        label={{
                          value: 'Semi-Major Axis a (AU, log scale)',
                          position: 'bottom',
                          offset: 10,
                          fill: '#94a3b8',
                          fontSize: 11,
                        }}
                      />
                    ) : (
                      <XAxis
                        type="number"
                        dataKey="hzNormalizedOrbit"
                        name="HZ-Normalized Orbit"
                        scale="log"
                        domain={[0.03, 35]}
                        ticks={HZ_NORM_TICKS}
                        allowDataOverflow
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                        tickFormatter={(v: number) => `${v}×`}
                        label={{
                          value: 'Normalized Orbital Distance a / a_HZ (log scale)',
                          position: 'bottom',
                          offset: 10,
                          fill: '#94a3b8',
                          fontSize: 11,
                        }}
                      />
                    )}

                    <YAxis
                      type="number"
                      dataKey="massEarth"
                      name="Planetary Mass"
                      scale="log"
                      domain={[0.04, 2400]}
                      ticks={MASS_TICKS}
                      allowDataOverflow
                      stroke="#64748b"
                      tick={{ fill: '#94a3b8', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                      tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))}
                      label={{
                        value: 'Mass (M⊕, log)',
                        angle: -90,
                        position: 'insideLeft',
                        offset: 2,
                        fill: '#94a3b8',
                        fontSize: 11,
                      }}
                    />

                    <ZAxis type="number" dataKey="radiusEarth" range={[40, 260]} />

                    {/* Habitable Zone Terrestrial Clustering Corridor */}
                    {axisMode === 'au' ? (
                      <>
                        <ReferenceArea
                          x1={0.022}
                          x2={1.55}
                          y1={0.32}
                          y2={4.5}
                          fill="#10b981"
                          fillOpacity={0.09}
                          stroke="rgba(52, 211, 153, 0.45)"
                          strokeDasharray="4 4"
                          label={{
                            value: 'Habitable Zone Terrestrial Cluster (M–G Stars)',
                            position: 'insideTopRight',
                            fill: '#34d399',
                            fontSize: 10,
                          }}
                        />
                        {selectedSystem && (
                          <ReferenceArea
                            x1={selectedSystem.habitableZoneAU[0]}
                            x2={selectedSystem.habitableZoneAU[1]}
                            y1={0.04}
                            y2={2400}
                            fill="#34d399"
                            fillOpacity={0.1}
                            stroke="rgba(52, 211, 153, 0.65)"
                            label={{
                              value: `${selectedSystem.shortLabel} HZ`,
                              position: 'insideTopLeft',
                              fill: '#6ee7b7',
                              fontSize: 10,
                            }}
                          />
                        )}
                      </>
                    ) : (
                      <ReferenceArea
                        x1={0.72}
                        x2={1.28}
                        y1={0.32}
                        y2={4.5}
                        fill="#10b981"
                        fillOpacity={0.14}
                        stroke="rgba(52, 211, 153, 0.65)"
                        strokeDasharray="4 4"
                        label={{
                          value: 'Conservative HZ Cluster (0.72–1.28 a_HZ)',
                          position: 'insideTop',
                          fill: '#34d399',
                          fontSize: 10,
                        }}
                      />
                    )}

                    {/* Earth Mass (1 M⊕) & Earth Orbit / HZ Midpoint References */}
                    <ReferenceLine
                      y={1}
                      stroke="rgba(56, 189, 248, 0.35)"
                      strokeDasharray="3 3"
                      label={{
                        value: '1 M⊕ (Earth Mass)',
                        position: 'insideBottomRight',
                        fill: '#7dd3fc',
                        fontSize: 10,
                      }}
                    />
                    <ReferenceLine
                      x={1}
                      stroke="rgba(56, 189, 248, 0.3)"
                      strokeDasharray="3 3"
                    />

                    <Tooltip
                      cursor={{ strokeDasharray: '3 3', stroke: 'rgba(148, 163, 184, 0.45)' }}
                      content={<ScatterTooltipContent />}
                    />

                    {scatterBySystem.map((group) => (
                      <Scatter
                        key={group.system.id}
                        name={group.system.shortLabel}
                        data={group.points}
                        fill={group.color}
                        shape={renderPlanetShape}
                        isAnimationActive={false}
                      />
                    ))}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Right Column: Companion Recharts HZ Breakdown & Clickable HZ Worlds */}
            <aside className="flex flex-col gap-4">
              <section className="rounded-lg border border-slate-800/90 bg-[#070b14] p-4">
                <h3 className="text-xs font-display font-semibold text-white">
                  Habitable Zone Share by System
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5 mb-2.5">
                  HZ worlds (emerald) vs. inner/outer worlds
                </p>
                <div className="w-full h-[170px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={systemSummaryData}
                      margin={{ top: 4, right: 6, bottom: 4, left: -24 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                      <XAxis
                        dataKey="shortLabel"
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 10 }}
                      />
                      <YAxis
                        allowDecimals={false}
                        stroke="#64748b"
                        tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                      />
                      <Tooltip content={<SystemBarTooltip />} />
                      <Bar
                        dataKey="hzCount"
                        name="Habitable Zone"
                        stackId="worlds"
                        fill="#10b981"
                        radius={[0, 0, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="nonHzCount"
                        name="Other Worlds"
                        stackId="worlds"
                        fill="#334155"
                        radius={[3, 3, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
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
