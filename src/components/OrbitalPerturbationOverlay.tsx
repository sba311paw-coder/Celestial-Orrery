import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Crosshair,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  computeOrbitalPerturbationSeries,
  DEFAULT_PERTURBATION_CONFIG,
  formatAccelMS2,
  formatDeviationKm,
  formatPrecessionRate,
  PerturbationModelConfig,
  PerturbationSample,
} from '../data/orbitalPerturbations';
import { StarSystemData } from '../data/systems';
import { useHudContainer } from './HudContainerContext';
import { SheetCloseButton } from './SheetFold';

export interface OrbitalPerturbationOverlayProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  currentSimDays: number;
  onSeekSimDays: (simDays: number, autoPlay?: boolean) => void;
  onSelectBody: (bodyId: string) => void;
  onClose: () => void;
}

type ChartViewMode = 'variance' | 'ric' | 'accel';

const WINDOW_ORBIT_OPTIONS = [0.5, 1, 2, 5] as const;

const CHART_W = 368;
const CHART_H = 148;
const PAD_L = 52;
const PAD_R = 12;
const PAD_T = 12;
const PAD_B = 22;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

function pickDefaultPlanetId(system: StarSystemData, focusedBodyId: string | null): string {
  if (focusedBodyId && system.planets.some((p) => p.id === focusedBodyId)) {
    return focusedBodyId;
  }
  if (system.id === 'solar') {
    const mercury = system.planets.find((p) => p.id === 'mercury');
    if (mercury) return mercury.id;
  }
  return system.planets[0]?.id ?? '';
}

function buildPolyline(
  samples: readonly PerturbationSample[],
  accessor: (s: PerturbationSample) => number,
  yMin: number,
  yMax: number
): string {
  const count = samples.length;
  if (count === 0) return '';
  const span = Math.max(1e-18, yMax - yMin);
  const pts: string[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const x = PAD_L + (count > 1 ? (i / (count - 1)) * PLOT_W : PLOT_W);
    const val = accessor(samples[i]);
    const norm = Math.max(0, Math.min(1, (val - yMin) / span));
    const y = PAD_T + PLOT_H * (1 - norm);
    pts[i] = `${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return pts.join(' ');
}

function formatAxisDistance(km: number): string {
  const abs = Math.abs(km);
  const sign = km < -1e-9 ? '−' : '';
  if (abs < 1e-6) return '0';
  if (abs < 0.01) return `${sign}${(abs * 1000).toFixed(1)}m`;
  if (abs < 1) return `${sign}${(abs * 1000).toFixed(0)}m`;
  if (abs < 1000) return `${sign}${abs.toFixed(0)}km`;
  if (abs < 1e6) return `${sign}${(abs / 1000).toFixed(1)}k`;
  return `${sign}${(abs / 1e6).toFixed(2)}M`;
}

function formatAxisAccel(ms2: number): string {
  const abs = Math.abs(ms2);
  if (abs < 1e-18) return '0';
  if (abs >= 1e-3) return `${(abs * 1e3).toFixed(1)}m`;
  if (abs >= 1e-6) return `${(abs * 1e6).toFixed(1)}μ`;
  if (abs >= 1e-9) return `${(abs * 1e9).toFixed(1)}n`;
  return abs.toExponential(0);
}

export const OrbitalPerturbationOverlay: React.FC<OrbitalPerturbationOverlayProps> = ({
  system,
  focusedBodyId,
  currentSimDays,
  onSeekSimDays,
  onSelectBody,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;
  const [selectedPlanetId, setSelectedPlanetId] = useState<string>(() =>
    pickDefaultPlanetId(system, focusedBodyId)
  );
  const [windowOrbits, setWindowOrbits] = useState<number>(1);
  const [chartMode, setChartMode] = useState<ChartViewMode>('variance');
  const [config, setConfig] = useState<PerturbationModelConfig>(DEFAULT_PERTURBATION_CONFIG);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const [returnEpochDays, setReturnEpochDays] = useState<number | null>(null);

  // Follow focused planet in 3D or reset smoothly on system switch
  useEffect(() => {
    setSelectedPlanetId((prev) => {
      if (focusedBodyId && system.planets.some((p) => p.id === focusedBodyId)) {
        return focusedBodyId;
      }
      if (system.planets.some((p) => p.id === prev)) {
        return prev;
      }
      return pickDefaultPlanetId(system, focusedBodyId);
    });
  }, [system, focusedBodyId]);

  useEffect(() => {
    setHoveredIdx(null);
    setPinnedIdx(null);
    setReturnEpochDays(null);
  }, [system.id, selectedPlanetId, windowOrbits]);

  const activePlanet = useMemo(() => {
    return (
      system.planets.find((p) => p.id === selectedPlanetId) ??
      system.planets[0] ??
      null
    );
  }, [system, selectedPlanetId]);

  // Smooth real-time quantization (0.5% of an orbit) so live playback streams cleanly
  // without thrashing, while pinning the anchor when the user scrubs a historical sample.
  const quantizedAnchorDays = useMemo(() => {
    const baseEpoch = returnEpochDays !== null ? returnEpochDays : currentSimDays;
    if (!activePlanet) return baseEpoch;
    const stepDays = Math.max(0.005, activePlanet.orbitalPeriodDays * 0.005);
    return Math.round(baseEpoch / stepDays) * stepDays;
  }, [activePlanet, currentSimDays, returnEpochDays]);

  const series = useMemo(() => {
    if (!activePlanet) return null;
    return computeOrbitalPerturbationSeries(
      system,
      activePlanet,
      quantizedAnchorDays,
      windowOrbits,
      88,
      config
    );
  }, [system, activePlanet, quantizedAnchorDays, windowOrbits, config]);

  const chartGeometry = useMemo(() => {
    if (!series) return null;
    const samples = series.samples;
    const count = samples.length;

    if (chartMode === 'variance') {
      const yMin = 0;
      const yMax = Math.max(series.maxTotalDeviationKm * 1.12, 1e-4);
      const totalPts = buildPolyline(samples, (s) => s.totalDeviationKm, yMin, yMax);
      const radialAbsPts = buildPolyline(samples, (s) => Math.abs(s.radialKm), yMin, yMax);
      const alongAbsPts = buildPolyline(samples, (s) => Math.abs(s.alongTrackKm), yMin, yMax);
      const baseY = PAD_T + PLOT_H;
      const areaPath =
        count > 1
          ? `M ${PAD_L},${baseY} L ${totalPts.replace(/ /g, ' L ')} L ${PAD_L + PLOT_W},${baseY} Z`
          : '';
      return {
        yMin,
        yMax,
        zeroY: baseY,
        yTicks: [yMax, yMax * 0.5, 0],
        lines: [
          { id: 'total', points: totalPts, color: '#22d3ee', strokeWidth: 1.8, dash: undefined },
          { id: 'along', points: alongAbsPts, color: '#f59e0b', strokeWidth: 1.15, dash: '3 2.5' },
          { id: 'radial', points: radialAbsPts, color: '#34d399', strokeWidth: 1.15, dash: '5 3' },
        ],
        areaPath,
        primaryAccessor: (s: PerturbationSample) => s.totalDeviationKm,
        formatTick: formatAxisDistance,
      };
    }

    if (chartMode === 'ric') {
      const absMax = Math.max(series.maxAbsRicKm * 1.15, 1e-4);
      const yMin = -absMax;
      const yMax = absMax;
      const zeroY = PAD_T + PLOT_H * 0.5;
      return {
        yMin,
        yMax,
        zeroY,
        yTicks: [absMax, 0, -absMax],
        lines: [
          {
            id: 'along',
            points: buildPolyline(samples, (s) => s.alongTrackKm, yMin, yMax),
            color: '#22d3ee',
            strokeWidth: 1.7,
            dash: undefined,
          },
          {
            id: 'radial',
            points: buildPolyline(samples, (s) => s.radialKm, yMin, yMax),
            color: '#34d399',
            strokeWidth: 1.3,
            dash: '4 2.5',
          },
          {
            id: 'cross',
            points: buildPolyline(samples, (s) => s.crossTrackKm, yMin, yMax),
            color: '#a78bfa',
            strokeWidth: 1.2,
            dash: '2 2',
          },
        ],
        areaPath: '',
        primaryAccessor: (s: PerturbationSample) => s.alongTrackKm,
        formatTick: formatAxisDistance,
      };
    }

    // Accel mode (m/s^2)
    const yMin = 0;
    const yMax = Math.max(series.maxAccelMS2 * 1.15, 1e-14);
    const baseY = PAD_T + PLOT_H;
    const nbodyPts = buildPolyline(samples, (s) => s.accelNBodyMS2, yMin, yMax);
    const areaPath =
      count > 1 && config.includeNBody
        ? `M ${PAD_L},${baseY} L ${nbodyPts.replace(/ /g, ' L ')} L ${PAD_L + PLOT_W},${baseY} Z`
        : '';
    return {
      yMin,
      yMax,
      zeroY: baseY,
      yTicks: [yMax, yMax * 0.5, 0],
      lines: [
        { id: 'nbody', points: nbodyPts, color: '#22d3ee', strokeWidth: 1.7, dash: undefined },
        {
          id: 'j2',
          points: buildPolyline(samples, (s) => s.accelJ2MS2, yMin, yMax),
          color: '#f59e0b',
          strokeWidth: 1.35,
          dash: '4 2.5',
        },
        {
          id: 'gr',
          points: buildPolyline(samples, (s) => s.accelGRMS2, yMin, yMax),
          color: '#a78bfa',
          strokeWidth: 1.25,
          dash: '2 2',
        },
      ],
      areaPath,
      primaryAccessor: (s: PerturbationSample) => s.accelTotalMS2,
      formatTick: formatAxisAccel,
    };
  }, [series, chartMode, config.includeNBody]);

  if (!series || !activePlanet || !chartGeometry) return null;

  const lastIdx = series.samples.length - 1;
  const activeIdx =
    hoveredIdx !== null
      ? hoveredIdx
      : pinnedIdx !== null
        ? Math.min(lastIdx, pinnedIdx)
        : lastIdx;
  const activeSample = series.samples[activeIdx] ?? series.samples[lastIdx];
  const liveSample = series.samples[lastIdx];

  const getSampleXY = (idx: number) => {
    const clamped = Math.max(0, Math.min(lastIdx, idx));
    const s = series.samples[clamped];
    const x = PAD_L + (lastIdx > 0 ? (clamped / lastIdx) * PLOT_W : PLOT_W);
    const val = chartGeometry.primaryAccessor(s);
    const span = Math.max(1e-18, chartGeometry.yMax - chartGeometry.yMin);
    const norm = Math.max(0, Math.min(1, (val - chartGeometry.yMin) / span));
    const y = PAD_T + PLOT_H * (1 - norm);
    return { x, y };
  };

  const activeXY = getSampleXY(activeIdx);
  const liveXY = getSampleXY(lastIdx);

  const handleChartPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const norm = Math.max(0, Math.min(1, (svgX - PAD_L) / PLOT_W));
    setHoveredIdx(Math.round(norm * lastIdx));
  };

  const handleChartClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const norm = Math.max(0, Math.min(1, (svgX - PAD_L) / PLOT_W));
    const idx = Math.round(norm * lastIdx);
    const sample = series.samples[idx];
    if (!sample) return;
    if (returnEpochDays === null) {
      setReturnEpochDays(currentSimDays);
    }
    setPinnedIdx(idx);
    onSeekSimDays(sample.simDays, false);
  };

  const handleReturnLive = () => {
    if (returnEpochDays !== null) {
      onSeekSimDays(returnEpochDays, true);
    }
    setReturnEpochDays(null);
    setPinnedIdx(null);
    setHoveredIdx(null);
  };

  const toggleTerm = (key: keyof Pick<PerturbationModelConfig, 'includeNBody' | 'includeJ2' | 'includeGR'>) => {
    setConfig((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const allTermsDisabled = !config.includeNBody && !config.includeJ2 && !config.includeGR;
  const topContributors = series.contributors.slice(0, 4);

  return (
    <section
      aria-label="N-body and J2 orbital perturbation variance panel"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(348px,100%)] sm:w-[404px] max-w-full rounded-xl border border-slate-800/90 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))]'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-xs font-semibold text-white truncate">
              Orbital Perturbations
            </h2>
            <p className="text-caption-2 text-slate-400 truncate">
              N-Body · J₂ · 1PN GR vs. Pure Keplerian
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand perturbation panel' : 'Collapse perturbation panel'}
              className="p-1.5 rounded-md border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-100 hover:border-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
            >
              {effectiveCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
          <SheetCloseButton
            type="button"
            onClick={onClose}
            aria-label="Close orbital perturbations panel"
            className="p-1.5 rounded-md border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-100 hover:border-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </SheetCloseButton>
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`${inSheet ? '' : 'overflow-y-auto orrery-scroll min-h-0 flex-1 '}px-3.5 py-3 space-y-3`}>
          {/* Planet selector + Rolling orbit window */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <label htmlFor="perturbation-planet-select" className="sr-only">
                Selected planet for perturbation analysis
              </label>
              <select
                id="perturbation-planet-select"
                value={activePlanet.id}
                onChange={(e) => setSelectedPlanetId(e.target.value)}
                className="min-w-0 flex-1 bg-slate-900/90 border border-slate-800 rounded-md px-2 py-1 text-xs font-medium text-slate-100 focus:outline-none focus:ring-1 focus:ring-cyan-400/60 cursor-pointer"
              >
                {system.planets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectBody(activePlanet.id)}
                title={`Focus ${activePlanet.name} in 3D viewport`}
                aria-label={`Focus ${activePlanet.name} in 3D viewport`}
                className="p-1.5 rounded-md border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-cyan-300 hover:border-cyan-500/50 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div
              role="group"
              aria-label="Orbital integration window"
              className="flex items-center rounded-md border border-slate-800 bg-slate-900/80 p-0.5 shrink-0"
            >
              {WINDOW_ORBIT_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setWindowOrbits(opt)}
                  aria-pressed={windowOrbits === opt}
                  className={`px-1.5 py-0.5 rounded text-caption-2 font-mono-tabular transition-colors cursor-pointer whitespace-nowrap ${
                    windowOrbits === opt
                      ? 'bg-cyan-500/20 text-cyan-200 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt}×
                </button>
              ))}
            </div>
          </div>

          {/* Perturbation force-term toggles + Chart mode tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Active perturbation force terms" className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => toggleTerm('includeNBody')}
                aria-pressed={config.includeNBody}
                className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  config.includeNBody
                    ? 'bg-cyan-500/18 border-cyan-400/50 text-cyan-200'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-300'
                }`}
              >
                N-Body
              </button>
              <button
                type="button"
                onClick={() => toggleTerm('includeJ2')}
                aria-pressed={config.includeJ2}
                className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  config.includeJ2
                    ? 'bg-amber-500/18 border-amber-400/50 text-amber-200'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-300'
                }`}
              >
                J₂
              </button>
              <button
                type="button"
                onClick={() => toggleTerm('includeGR')}
                aria-pressed={config.includeGR}
                className={`px-2 py-1 rounded text-caption-2 font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  config.includeGR
                    ? 'bg-violet-500/18 border-violet-400/50 text-violet-200'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-300'
                }`}
              >
                1PN GR
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Perturbation chart mode"
              className="flex items-center rounded-md border border-slate-800 bg-slate-900/80 p-0.5"
            >
              {(
                [
                  { id: 'variance', label: 'Δr' },
                  { id: 'ric', label: 'RIC' },
                  { id: 'accel', label: 'Accel' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={chartMode === tab.id}
                  onClick={() => setChartMode(tab.id)}
                  className={`px-2 py-0.5 rounded text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    chartMode === tab.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Real-time SVG Line Chart */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-caption-2 text-slate-400">
              <div className="flex items-center gap-2.5">
                {chartMode === 'variance' && (
                  <>
                    <span className="flex items-center gap-1 text-cyan-300">
                      <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" />
                      Total Δr
                    </span>
                    <span className="flex items-center gap-1 text-amber-300">
                      <span className="w-2.5 h-0 border-t border-dashed border-amber-400 inline-block" />
                      |Along|
                    </span>
                    <span className="flex items-center gap-1 text-emerald-300">
                      <span className="w-2.5 h-0 border-t border-dashed border-emerald-400 inline-block" />
                      |Radial|
                    </span>
                  </>
                )}
                {chartMode === 'ric' && (
                  <>
                    <span className="flex items-center gap-1 text-cyan-300">
                      <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" />
                      Along (I)
                    </span>
                    <span className="flex items-center gap-1 text-emerald-300">
                      <span className="w-2.5 h-0 border-t border-dashed border-emerald-400 inline-block" />
                      Radial (R)
                    </span>
                    <span className="flex items-center gap-1 text-violet-300">
                      <span className="w-2.5 h-0 border-t border-dotted border-violet-400 inline-block" />
                      Cross (C)
                    </span>
                  </>
                )}
                {chartMode === 'accel' && (
                  <>
                    <span className="flex items-center gap-1 text-cyan-300">
                      <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" />
                      N-Body
                    </span>
                    <span className="flex items-center gap-1 text-amber-300">
                      <span className="w-2.5 h-0 border-t border-dashed border-amber-400 inline-block" />
                      J₂
                    </span>
                    <span className="flex items-center gap-1 text-violet-300">
                      <span className="w-2.5 h-0 border-t border-dotted border-violet-400 inline-block" />
                      1PN GR
                    </span>
                  </>
                )}
              </div>

              {returnEpochDays !== null ? (
                <button
                  type="button"
                  onClick={handleReturnLive}
                  className="flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-medium cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                  Live
                </button>
              ) : (
                <span className="font-mono-tabular text-slate-400">
                  {chartMode === 'accel' ? 'm/s²' : 'vs. Keplerian'}
                </span>
              )}
            </div>

            <div className="relative rounded-lg border border-slate-800/90 bg-[#060912]">
              <svg
                viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                role="img"
                aria-label={`Real-time ${activePlanet.name} orbital perturbation variance line chart`}
                onPointerMove={handleChartPointerMove}
                onPointerLeave={() => setHoveredIdx(null)}
                onClick={handleChartClick}
                className="w-full h-[148px] block cursor-crosshair select-none"
              >
                <defs>
                  <linearGradient id="perturbation-area-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {/* Horizontal Y-axis gridlines & labels */}
                {chartGeometry.yTicks.map((tickVal, idx) => {
                  const span = Math.max(1e-18, chartGeometry.yMax - chartGeometry.yMin);
                  const norm = Math.max(0, Math.min(1, (tickVal - chartGeometry.yMin) / span));
                  const y = PAD_T + PLOT_H * (1 - norm);
                  const isZero = Math.abs(tickVal) < 1e-15;
                  return (
                    <g key={idx}>
                      <line
                        x1={PAD_L}
                        y1={y}
                        x2={PAD_L + PLOT_W}
                        y2={y}
                        stroke={isZero ? '#334155' : '#1e293b'}
                        strokeWidth={isZero ? 1 : 0.75}
                        strokeDasharray={isZero ? '3 3' : undefined}
                      />
                      <text
                        x={PAD_L - 6}
                        y={y + 3}
                        textAnchor="end"
                        fill={isZero ? '#94a3b8' : '#64748b'}
                        fontSize="11"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {chartGeometry.formatTick(tickVal)}
                      </text>
                    </g>
                  );
                })}

                {/* Pure Keplerian (0) reference annotation */}
                <text
                  x={PAD_L + 4}
                  y={Math.max(PAD_T + 10, chartGeometry.zeroY - 4)}
                  fill="#64748b"
                  fontSize="11"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  Pure Keplerian (0)
                </text>

                {/* Subtle area fill under primary curve */}
                {chartGeometry.areaPath && (
                  <path d={chartGeometry.areaPath} fill="url(#perturbation-area-grad)" />
                )}

                {/* Perturbation curves */}
                {chartGeometry.lines.map((line) => (
                  <polyline
                    key={line.id}
                    points={line.points}
                    fill="none"
                    stroke={line.color}
                    strokeWidth={line.strokeWidth}
                    strokeDasharray={line.dash}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ))}

                {/* Interactive hairline crosshair */}
                <line
                  x1={activeXY.x}
                  y1={PAD_T}
                  x2={activeXY.x}
                  y2={PAD_T + PLOT_H}
                  stroke="#94a3b8"
                  strokeOpacity={hoveredIdx !== null || pinnedIdx !== null ? 0.65 : 0.25}
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <circle
                  cx={activeXY.x}
                  cy={activeXY.y}
                  r="3.2"
                  fill="#22d3ee"
                  stroke="#060912"
                  strokeWidth="1.2"
                />

                {/* Live right-edge stream terminus marker */}
                {activeIdx !== lastIdx && (
                  <circle
                    cx={liveXY.x}
                    cy={liveXY.y}
                    r="2.4"
                    fill="#38bdf8"
                    fillOpacity="0.8"
                  />
                )}

                {/* X-axis orbit offset ticks */}
                <text
                  x={PAD_L}
                  y={CHART_H - 6}
                  textAnchor="start"
                  fill="#64748b"
                  fontSize="11"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  −{windowOrbits.toFixed(windowOrbits < 1 ? 1 : 0)} orb
                </text>
                <text
                  x={PAD_L + PLOT_W * 0.5}
                  y={CHART_H - 6}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="11"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  −{(windowOrbits * 0.5).toFixed(2).replace(/\.00$/, '')} orb
                </text>
                <text
                  x={PAD_L + PLOT_W}
                  y={CHART_H - 6}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="11"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  Live
                </text>
              </svg>

              {allTermsDisabled && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#060912]/70 text-[11px] text-slate-400">
                  All perturbation terms disabled — exact Keplerian orbit (Δr = 0)
                </div>
              )}
            </div>

            {/* Active crosshair probe readout (unboxed tabular metadata) */}
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-caption-2 font-mono-tabular text-slate-300">
              <span>
                {activeIdx === lastIdx
                  ? 'Live epoch'
                  : `${activeSample.orbitOffset.toFixed(2)} orb`}
                {' · '}
                <strong className="text-cyan-200 font-semibold">
                  Δr {formatDeviationKm(activeSample.totalDeviationKm)}
                </strong>
              </span>
              <span className="text-slate-400">
                R {formatDeviationKm(activeSample.radialKm, true)} · I{' '}
                {formatDeviationKm(activeSample.alongTrackKm, true)} · C{' '}
                {formatDeviationKm(activeSample.crossTrackKm, true)}
              </span>
            </div>
          </div>

          {/* 3-Column Unboxed Summary Metrics separated by hairline dividers */}
          <div className="grid grid-cols-3 divide-x divide-slate-800/90 border-t border-b border-slate-800/90 py-2">
            <div className="pr-2">
              <div className="text-caption-2 text-slate-400">Live Variance</div>
              <div className="font-mono-tabular text-xs font-semibold text-cyan-200 mt-0.5">
                {formatDeviationKm(liveSample.totalDeviationKm)}
              </div>
              <div className="font-mono-tabular text-caption-2 text-slate-400">
                a {formatAccelMS2(liveSample.accelTotalMS2)}
              </div>
            </div>
            <div className="px-2.5">
              <div className="text-caption-2 text-slate-400">Window RMS</div>
              <div className="font-mono-tabular text-xs font-semibold text-slate-100 mt-0.5">
                {formatDeviationKm(series.rmsDeviationKm)}
              </div>
              <div className="font-mono-tabular text-caption-2 text-slate-400">
                Peak {formatDeviationKm(series.maxTotalDeviationKm)}
              </div>
            </div>
            <div className="pl-2.5">
              <div className="text-caption-2 text-slate-400">Apsidal Drift</div>
              <div className="font-mono-tabular text-xs font-semibold text-violet-200 mt-0.5">
                GR {formatPrecessionRate(series.grPrecessionArcsecPerCentury)}
              </div>
              <div className="font-mono-tabular text-caption-2 text-amber-300/80">
                J₂ {formatPrecessionRate(series.j2PrecessionArcsecPerCentury)}
              </div>
            </div>
          </div>

          {/* Dominant Perturbation Contributors Breakdown */}
          {topContributors.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-caption-2 text-slate-400">
                <span>Dominant Perturbing Forces</span>
                <span className="font-mono-tabular text-slate-400">Mean |a_p| · Share</span>
              </div>
              <div className="space-y-1.5">
                {topContributors.map((c) => {
                  const isPlanet = c.kind === 'planet';
                  const rowBody = (
                    <>
                      <div className="flex items-center justify-between gap-2 text-caption-2">
                        <span className="flex items-center gap-1.5 min-w-0 truncate text-slate-200">
                          <span
                            className="w-2 h-2 rounded-sm shrink-0"
                            style={{ backgroundColor: c.swatchColor }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{c.name}</span>
                        </span>
                        <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                          {formatAccelMS2(c.meanAccelMS2)} ·{' '}
                          <span className="text-slate-200">{c.sharePct.toFixed(1)}%</span>
                        </span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-slate-900 overflow-hidden mt-1">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(2, Math.min(100, c.sharePct))}%`,
                            backgroundColor: c.swatchColor,
                            opacity: 0.85,
                          }}
                        />
                      </div>
                    </>
                  );

                  if (isPlanet) {
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSelectBody(c.id)}
                        title={`Focus perturbing planet ${c.name}`}
                        className="w-full text-left py-0.5 rounded hover:bg-slate-900/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/60"
                      >
                        {rowBody}
                      </button>
                    );
                  }
                  return (
                    <div key={c.id} className="py-0.5">
                      {rowBody}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
