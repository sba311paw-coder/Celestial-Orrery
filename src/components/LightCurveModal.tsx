import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  Activity,
  Crosshair,
  Eye,
  EyeOff,
  FastForward,
  Pause,
  Play,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { computeSpectralStarGlowPalette } from '../data/starGlow';
import { TransitSnrOverlay } from './TransitSnrOverlay';
import { CelestialBodyData, StarSystemData } from '../data/systems';
import {
  buildD3TransitLightCurveGeometry,
  computeSystemLightCurveWindow,
  evaluateSystemPhotometryAtEpoch,
  evaluateTransitFluxAtPhase,
  formatTransitDepth,
  formatTransitDepthPpm,
  formatTransitHourOffset,
  formatTransitPeriodCompact,
  getDefaultPhotometryWindowDays,
  SystemLightCurveSample,
} from '../data/transitLightCurve';
import {
  createInstrumentFromPreset,
  evaluatePlanetTransitProbability,
  formatProbabilityPct,
  InstrumentParameters,
  TransitProbabilityResult,
  TransitProbabilityTier,
} from '../data/transitSnr';

interface LightCurveModalProps {
  isOpen: boolean;
  system: StarSystemData;
  systems: StarSystemData[];
  focusedBodyId: string | null;
  simDaysRef: React.MutableRefObject<number>;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeekSimDays: (targetSimDays: number, autoPlay?: boolean) => void;
  onSelectSystem: (systemId: string) => void;
  onFocusBody: (systemId: string, bodyId: string) => void;
  onClose: () => void;
}

type LightCurveViewTab = 'timeseries' | 'folded';

const WINDOW_MULTIPLIERS = [
  { id: '0.5x', label: '0.5×', factor: 0.5 },
  { id: '1x', label: '1×', factor: 1.0 },
  { id: '2x', label: '2×', factor: 2.0 },
  { id: '4x', label: '4×', factor: 4.0 },
] as const;

const TS_WIDTH = 820;
const TS_HEIGHT = 276;
const TS_MARGIN = { top: 20, right: 20, bottom: 38, left: 66 };

const FOLDED_WIDTH = 590;
const FOLDED_HEIGHT = 276;
const FOLDED_MARGIN = { top: 20, right: 22, bottom: 38, left: 68 };

function formatCountdown(days: number): string {
  if (!Number.isFinite(days) || days < 0) return '—';
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 24 * 60))} min`;
  if (days < 2) return `${(days * 24).toFixed(1)} hr`;
  if (days < 365) return `${days.toFixed(1)} d`;
  return `${(days / 365.25).toFixed(2)} yr`;
}

function formatOffsetDays(offsetDays: number, windowDays: number): string {
  if (Math.abs(offsetDays) < windowDays * 0.008) return 'Now';
  const sign = offsetDays > 0 ? '+' : '−';
  const abs = Math.abs(offsetDays);
  if (windowDays <= 3) {
    return `${sign}${(abs * 24).toFixed(1)}h`;
  }
  if (abs < 10) return `${sign}${abs.toFixed(1)}d`;
  return `${sign}${Math.round(abs)}d`;
}

function formatFluxTick(flux: number, maxDrop: number): string {
  if (maxDrop < 0.0005) return flux.toFixed(5);
  if (maxDrop < 0.005) return flux.toFixed(4);
  return flux.toFixed(3);
}

function getProbabilityTierVisual(tier: TransitProbabilityTier): {
  textClass: string;
  glyph: string;
  shortLabel: string;
} {
  switch (tier) {
    case 'high':
      return { textClass: 'text-emerald-400', glyph: '●', shortLabel: 'High' };
    case 'moderate':
      return { textClass: 'text-cyan-300', glyph: '●', shortLabel: 'Moderate' };
    case 'low':
      return { textClass: 'text-amber-300', glyph: '▲', shortLabel: 'Low' };
    default:
      return { textClass: 'text-rose-400', glyph: '✕', shortLabel: 'Unlikely' };
  }
}

export const LightCurveModal: React.FC<LightCurveModalProps> = ({
  isOpen,
  system,
  systems,
  focusedBodyId,
  simDaysRef,
  isPlaying,
  onTogglePlay,
  onSeekSimDays,
  onSelectSystem,
  onFocusBody,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LightCurveViewTab>('timeseries');
  const [windowMult, setWindowMult] = useState<number>(1.0);
  const [showScatter, setShowScatter] = useState<boolean>(true);
  const [liveSimDays, setLiveSimDays] = useState<number>(() => simDaysRef.current);
  const [anchorCenterDays, setAnchorCenterDays] = useState<number>(() => simDaysRef.current);
  const [selectedPlanetId, setSelectedPlanetId] = useState<string>(() => {
    const focused = system.planets.find((p) => p.id === focusedBodyId);
    return focused?.id ?? system.planets[0]?.id ?? '';
  });
  const [enabledPlanetIds, setEnabledPlanetIds] = useState<Set<string>>(
    () => new Set(system.planets.map((p) => p.id))
  );
  const [hoverTsIndex, setHoverTsIndex] = useState<number | null>(null);
  const [hoverFoldedHours, setHoverFoldedHours] = useState<number | null>(null);
  const [snrOverlayOpen, setSnrOverlayOpen] = useState<boolean>(false);
  const [instrument, setInstrument] = useState<InstrumentParameters>(() =>
    createInstrumentFromPreset('kepler', 1)
  );

  const tsSvgRef = useRef<SVGSVGElement | null>(null);
  const foldedSvgRef = useRef<SVGSVGElement | null>(null);

  // Sync defaults when active system changes or modal opens
  useEffect(() => {
    const focused = system.planets.find((p) => p.id === focusedBodyId);
    setSelectedPlanetId(focused?.id ?? system.planets[0]?.id ?? '');
    setEnabledPlanetIds(new Set(system.planets.map((p) => p.id)));
    setHoverTsIndex(null);
    setHoverFoldedHours(null);
    const nowDays = simDaysRef.current;
    setLiveSimDays(nowDays);
    setAnchorCenterDays(nowDays);
    if (!isOpen) {
      setSnrOverlayOpen(false);
    }
  }, [system, isOpen]);

  // Keep selected planet synced if user focuses a planet while modal is open
  useEffect(() => {
    if (!focusedBodyId) return;
    if (system.planets.some((p) => p.id === focusedBodyId)) {
      setSelectedPlanetId(focusedBodyId);
    }
  }, [focusedBodyId, system]);

  // Escape closes modal cleanly (deferred to SNR overlay when open)
  useEffect(() => {
    if (!isOpen || snrOverlayOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, snrOverlayOpen, onClose]);

  const baseWindowDays = useMemo(() => getDefaultPhotometryWindowDays(system), [system]);
  const windowDays = useMemo(() => Math.max(0.4, baseWindowDays * windowMult), [baseWindowDays, windowMult]);

  // Live simulation polling (~18fps while open; zero overhead when closed)
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    let lastPush = 0;
    const poll = (ts: number) => {
      if (ts - lastPush >= 55) {
        lastPush = ts;
        const cur = simDaysRef.current;
        setLiveSimDays((prev) => (Math.abs(cur - prev) > 1e-6 ? cur : prev));
        setAnchorCenterDays((prevCenter) => {
          const halfW = windowDays * 0.44;
          if (cur > prevCenter + halfW || cur < prevCenter - halfW) {
            return cur + windowDays * 0.22;
          }
          return prevCenter;
        });
      }
      rafId = requestAnimationFrame(poll);
    };
    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, simDaysRef, windowDays]);

  const starPalette = useMemo(
    () => computeSpectralStarGlowPalette(system.star.spectralOrClass, system.starTempK),
    [system.star.spectralOrClass, system.starTempK]
  );

  const selectedPlanet: CelestialBodyData | undefined = useMemo(
    () => system.planets.find((p) => p.id === selectedPlanetId) ?? system.planets[0],
    [system.planets, selectedPlanetId]
  );

  // Instantaneous live photometry at current simulation epoch
  const liveSnapshot = useMemo(
    () => (isOpen ? evaluateSystemPhotometryAtEpoch(system, liveSimDays, enabledPlanetIds) : null),
    [isOpen, system, liveSimDays, enabledPlanetIds]
  );

  const selectedPlanetLiveState = useMemo(
    () =>
      liveSnapshot?.planetStates.find((s) => s.planet.id === selectedPlanet?.id) ??
      liveSnapshot?.planetStates[0] ??
      null,
    [liveSnapshot, selectedPlanet]
  );

  // Per-planet Transit Probability scores driven by orbital inclination, stellar radius & instrument noise floor
  const planetProbabilities = useMemo(() => {
    const map = new Map<string, TransitProbabilityResult>();
    if (!isOpen) return map;
    for (const planet of system.planets) {
      map.set(planet.id, evaluatePlanetTransitProbability(system, planet, instrument));
    }
    return map;
  }, [isOpen, system, instrument]);

  const selectedPlanetProbability = selectedPlanet
    ? planetProbabilities.get(selectedPlanet.id) ?? null
    : null;

  // Multi-planet time-series window centered on anchorCenterDays
  const timeSeries = useMemo(() => {
    if (!isOpen) return null;
    return computeSystemLightCurveWindow(
      system,
      anchorCenterDays,
      windowDays,
      enabledPlanetIds,
      148
    );
  }, [isOpen, system, anchorCenterDays, windowDays, enabledPlanetIds]);

  // Build D3 scales & SVG paths for Live Time-Series chart
  const tsChart = useMemo(() => {
    if (!timeSeries) return null;
    const innerLeft = TS_MARGIN.left;
    const innerRight = TS_WIDTH - TS_MARGIN.right;
    const innerTop = TS_MARGIN.top;
    const innerBottom = TS_HEIGHT - TS_MARGIN.bottom;

    const xScale = d3
      .scaleLinear()
      .domain([timeSeries.startSimDays, timeSeries.endSimDays])
      .range([innerLeft, innerRight]);

    const maxDrop = Math.max(
      timeSeries.maxDropFraction,
      selectedPlanetLiveState?.depthFraction ?? 0.0005,
      0.0001
    );
    const yMin = Math.max(0.05, 1 - maxDrop * 1.24);
    const yMax = 1 + maxDrop * 0.16;

    const yScale = d3.scaleLinear().domain([yMin, yMax]).range([innerBottom, innerTop]);

    const baselineY = yScale(1);

    const lineGen = d3
      .line<SystemLightCurveSample>()
      .x((d) => xScale(d.simDays))
      .y((d) => yScale(d.flux))
      .curve(d3.curveMonotoneX);

    const areaGen = d3
      .area<SystemLightCurveSample>()
      .x((d) => xScale(d.simDays))
      .y0(baselineY)
      .y1((d) => yScale(d.flux))
      .curve(d3.curveMonotoneX);

    const xTicks = xScale.ticks(6).map((t) => ({
      simDays: t,
      x: xScale(t),
      label: formatOffsetDays(t - liveSimDays, timeSeries.windowDays),
    }));

    const yTickValues = [
      1,
      1 - maxDrop * 0.5,
      1 - maxDrop,
    ];
    const yTicks = yTickValues.map((v) => ({
      flux: v,
      y: yScale(v),
      label: formatFluxTick(v, maxDrop),
    }));

    return {
      innerLeft,
      innerRight,
      innerTop,
      innerBottom,
      xScale,
      yScale,
      baselineY,
      maxDrop,
      linePath: lineGen(timeSeries.samples) ?? '',
      areaPath: areaGen(timeSeries.samples) ?? '',
      xTicks,
      yTicks,
    };
  }, [timeSeries, selectedPlanetLiveState, liveSimDays]);

  // Build D3 phase-folded transit depth profile for selected planet
  const foldedChart = useMemo(() => {
    if (!isOpen || !selectedPlanet) return null;
    const geom = buildD3TransitLightCurveGeometry(
      selectedPlanet,
      system.star,
      FOLDED_WIDTH,
      FOLDED_HEIGHT,
      121
    );
    // Compute exact T2 and T3 inner contact times
    const k = geom.curve.radiusRatio;
    const b = geom.curve.impactParam;
    const outerSpan = Math.sqrt(Math.max(0.01, (1 + k) * (1 + k) - b * b));
    const innerSq = (1 - k) * (1 - k) - b * b;
    const innerPhaseNorm = innerSq > 0 ? Math.sqrt(innerSq) / outerSpan : 0;
    const halfDurHr = Math.max(0.125, geom.curve.durationHours * 0.5);
    const t2Hours = -innerPhaseNorm * halfDurHr;
    const t3Hours = innerPhaseNorm * halfDurHr;

    const yTicks = [
      { flux: 1, y: geom.fluxToY(1), label: formatFluxTick(1, geom.curve.depthFraction) },
      {
        flux: 1 - geom.curve.depthFraction * 0.5,
        y: geom.fluxToY(1 - geom.curve.depthFraction * 0.5),
        label: formatFluxTick(1 - geom.curve.depthFraction * 0.5, geom.curve.depthFraction),
      },
      {
        flux: geom.curve.minFlux,
        y: geom.fluxToY(geom.curve.minFlux),
        label: formatFluxTick(geom.curve.minFlux, geom.curve.depthFraction),
      },
    ];

    return {
      geom,
      halfDurHr,
      innerPhaseNorm,
      t2X: geom.hoursToX(t2Hours),
      t3X: geom.hoursToX(t3Hours),
      yTicks,
    };
  }, [isOpen, selectedPlanet, system.star]);

  const handleTogglePlanetVisibility = useCallback((planetId: string) => {
    setEnabledPlanetIds((prev) => {
      const next = new Set(prev);
      if (next.has(planetId)) {
        if (next.size > 1) next.delete(planetId);
      } else {
        next.add(planetId);
      }
      return next;
    });
  }, []);

  const handleJumpToPlanetTransit = useCallback(
    (planetId: string, transitEpochDays: number, durationDays: number) => {
      // Position simulation slightly before ingress so the user immediately watches the dip occur live
      const leadInDays = Math.max(durationDays * 0.65, 0.004);
      const targetDays = transitEpochDays - leadInDays;
      setSelectedPlanetId(planetId);
      setAnchorCenterDays(transitEpochDays);
      setLiveSimDays(targetDays);
      onSeekSimDays(targetDays, true);
    },
    [onSeekSimDays]
  );

  const handleTsMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (!tsSvgRef.current || !tsChart || !timeSeries || timeSeries.samples.length === 0) return;
      const rect = tsSvgRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const svgX = ((e.clientX - rect.left) / rect.width) * TS_WIDTH;
      const targetDays = tsChart.xScale.invert(
        Math.max(tsChart.innerLeft, Math.min(tsChart.innerRight, svgX))
      );
      let bestIdx = 0;
      let bestDist = Infinity;
      const samples = timeSeries.samples;
      for (let i = 0; i < samples.length; i++) {
        const d = Math.abs(samples[i].simDays - targetDays);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      setHoverTsIndex(bestIdx);
    },
    [tsChart, timeSeries]
  );

  const handleFoldedMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (!foldedSvgRef.current || !foldedChart) return;
      const rect = foldedSvgRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const svgX = ((e.clientX - rect.left) / rect.width) * FOLDED_WIDTH;
      setHoverFoldedHours(foldedChart.geom.invertXToHours(svgX));
    },
    [foldedChart]
  );

  if (!isOpen || !liveSnapshot) return null;

  const hoveredTsSample =
    hoverTsIndex !== null && timeSeries ? timeSeries.samples[hoverTsIndex] ?? null : null;

  const activeFoldedPhaseNorm = (() => {
    if (!foldedChart) return 0;
    if (hoverFoldedHours !== null) {
      return hoverFoldedHours / foldedChart.halfDurHr;
    }
    if (selectedPlanetLiveState?.phaseNorm !== null && selectedPlanetLiveState?.phaseNorm !== undefined) {
      return selectedPlanetLiveState.phaseNorm;
    }
    return 0;
  })();

  const activeFoldedFlux = foldedChart
    ? evaluateTransitFluxAtPhase(
        activeFoldedPhaseNorm,
        foldedChart.geom.curve.radiusRatio,
        foldedChart.geom.curve.impactParam
      )
    : 1;

  const activeFoldedHours = foldedChart ? activeFoldedPhaseNorm * foldedChart.halfDurHr : 0;

  const maxDepthAcrossSystem = Math.max(
    1e-6,
    ...liveSnapshot.planetStates.map((s) => s.depthFraction)
  );

  const isAnyTransitActive = liveSnapshot.activeTransits.length > 0;
  const playheadX =
    tsChart && timeSeries
      ? Math.max(
          tsChart.innerLeft,
          Math.min(tsChart.innerRight, tsChart.xScale(liveSimDays))
        )
      : TS_MARGIN.left;
  const playheadY = tsChart ? tsChart.yScale(liveSnapshot.combinedFlux) : TS_MARGIN.top;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="light-curve-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/85 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-xl border border-slate-800 bg-[#080c16] text-slate-100 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800 bg-[#0b101d] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Activity className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="light-curve-modal-title"
                className="font-display text-base font-semibold text-white leading-tight truncate"
              >
                Light Curve Photometry
              </h2>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate mt-0.5">
                <span className="text-slate-200 font-medium">{system.name}</span>
                <span aria-hidden="true">·</span>
                <span>{system.star.name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-slate-300">
                  {system.star.spectralOrClass}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* System switcher inside modal */}
            <label className="sr-only" htmlFor="light-curve-system-select">
              Observed star system
            </label>
            <select
              id="light-curve-system-select"
              value={system.id}
              onChange={(e) => onSelectSystem(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#070a12] text-xs font-medium text-slate-200 hover:border-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 cursor-pointer"
            >
              {systems.map((sys) => (
                <option key={sys.id} value={sys.id}>
                  {sys.name} ({sys.planets.length}p)
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSnrOverlayOpen((o) => !o)}
              aria-pressed={snrOverlayOpen}
              title="Open Signal-to-Noise Ratio (SNR) transit detectability calculator"
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                snrOverlayOpen
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-800 bg-[#070a12] text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>SNR Calculator</span>
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              title={isPlaying ? 'Pause simulation' : 'Resume simulation'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                isPlaying
                  ? 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/20'
                  : 'border-slate-800 bg-[#070a12] text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Running</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Paused</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close light curve modal"
              className="p-1.5 rounded-lg border border-slate-800 bg-[#070a12] text-slate-400 hover:text-white hover:border-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto orrery-scroll px-5 py-4 space-y-4">
          {/* 5-Column Live Scientific Telemetry Strip (Zero-Pill, Hairline Cells, Tabular Numerals) */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 border border-slate-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-800 bg-[#0a0f1c]">
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-400">
                Host Star Relative Flux
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`font-mono-tabular text-xl font-semibold ${
                    isAnyTransitActive ? 'text-cyan-300' : 'text-white'
                  }`}
                >
                  {liveSnapshot.combinedFlux.toFixed(5)}
                </span>
                <span
                  className={`text-xs font-medium ${
                    isAnyTransitActive ? 'text-cyan-300' : 'text-emerald-400'
                  }`}
                >
                  {isAnyTransitActive ? 'In Transit' : 'Baseline'}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400 truncate">
                {isAnyTransitActive
                  ? `${liveSnapshot.activeTransits.map((t) => t.planet.name).join(' + ')} · ${formatTransitDepth(liveSnapshot.totalDropFraction)}`
                  : 'No active occultation along +Z sightline'}
              </div>
            </div>

            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-400">
                Peak Transit Depth · {selectedPlanet?.name ?? '—'}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono-tabular text-xl font-semibold text-white">
                  {selectedPlanetLiveState?.depthLabel ?? '—'}
                </span>
                <span className="font-mono-tabular text-xs text-slate-400">
                  {selectedPlanetLiveState
                    ? formatTransitDepthPpm(selectedPlanetLiveState.depthFraction)
                    : ''}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400">
                Rₚ / R★ ={' '}
                {selectedPlanetLiveState ? selectedPlanetLiveState.radiusRatio.toFixed(4) : '—'}
              </div>
            </div>

            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-400">
                Transit Duration (T₁₄)
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono-tabular text-xl font-semibold text-white">
                  {selectedPlanetLiveState?.durationLabel ?? '—'}
                </span>
                <span className="font-mono-tabular text-xs text-slate-400">
                  b = {selectedPlanetLiveState ? selectedPlanetLiveState.impactParam.toFixed(2) : '—'}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400">
                Orbital Period{' '}
                {selectedPlanet ? formatTransitPeriodCompact(selectedPlanet.orbitalPeriodDays) : '—'}
              </div>
            </div>

            <div className="px-4 py-3 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  Next {selectedPlanet?.name ?? ''} Transit
                </span>
                {selectedPlanetLiveState && (
                  <button
                    type="button"
                    onClick={() =>
                      handleJumpToPlanetTransit(
                        selectedPlanetLiveState.planet.id,
                        selectedPlanetLiveState.nextTransitEpochDays,
                        selectedPlanetLiveState.durationDays
                      )
                    }
                    className="flex items-center gap-1 px-2 py-0.5 rounded border border-cyan-500/45 bg-cyan-500/15 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FastForward className="w-3 h-3" aria-hidden="true" />
                    <span>Jump</span>
                  </button>
                )}
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono-tabular text-xl font-semibold text-white">
                  {selectedPlanetLiveState
                    ? selectedPlanetLiveState.isTransiting
                      ? 'Active Now'
                      : formatCountdown(selectedPlanetLiveState.daysUntilNextTransit)
                    : '—'}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400">
                Epoch T+{liveSimDays.toFixed(2)} d
              </div>
            </div>

            {(() => {
              const prob = selectedPlanetProbability;
              const vis = prob ? getProbabilityTierVisual(prob.tier) : null;
              return (
                <div className="px-4 py-3 flex flex-col justify-between col-span-2 md:col-span-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-400">
                      Transit Probability
                    </span>
                    <button
                      type="button"
                      onClick={() => setSnrOverlayOpen(true)}
                      title="Tune inclination, stellar radius, and instrument noise floor"
                      className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Tune
                    </button>
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span
                      className={`font-mono-tabular text-xl font-semibold ${
                        vis ? vis.textClass : 'text-white'
                      }`}
                    >
                      {prob ? `${prob.score}` : '—'}
                      <span className="text-xs font-normal text-slate-400">/100</span>
                    </span>
                    {vis && (
                      <span className={`text-xs font-medium whitespace-nowrap ${vis.textClass}`}>
                        {vis.glyph} {vis.shortLabel}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono-tabular text-slate-400 truncate">
                    {prob && selectedPlanet
                      ? `P_geom ${formatProbabilityPct(prob.geometricProbPct)} · i ${selectedPlanet.inclinationDeg.toFixed(1)}° · ${instrument.systematicFloorPpm} ppm`
                      : '—'}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Chart Toolbar: Mode Switch + Time Window + Scatter Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Light curve view mode"
              className="flex items-center gap-1 p-1 rounded-lg border border-slate-800 bg-[#0b101d]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'timeseries'}
                onClick={() => setActiveTab('timeseries')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'timeseries'
                    ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Live Simulation Time-Series
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'folded'}
                onClick={() => setActiveTab('folded')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'folded'
                    ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Phase-Folded Transit Depth
              </button>
            </div>

            {activeTab === 'timeseries' ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#0b101d]">
                  <span className="px-2 text-[11px] text-slate-400">Span</span>
                  {WINDOW_MULTIPLIERS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setWindowMult(m.factor)}
                      className={`px-2 py-1 rounded text-[11px] font-mono-tabular transition-colors cursor-pointer ${
                        windowMult === m.factor
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowScatter((s) => !s)}
                  aria-pressed={showScatter}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    showScatter
                      ? 'border-amber-400/40 bg-amber-500/12 text-amber-200'
                      : 'border-slate-800 bg-[#0b101d] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  TESS Scatter
                </button>

                <button
                  type="button"
                  onClick={() => setAnchorCenterDays(liveSimDays)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#0b101d] text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Center on Now
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <label htmlFor="folded-planet-select" className="text-xs text-slate-400">
                  Target Planet
                </label>
                <select
                  id="folded-planet-select"
                  value={selectedPlanet?.id ?? ''}
                  onChange={(e) => setSelectedPlanetId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#0b101d] text-xs font-medium text-slate-200 hover:border-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 cursor-pointer"
                >
                  {system.planets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatTransitPeriodCompact(p.orbitalPeriodDays)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Primary Photometric Plot Stage */}
          {activeTab === 'timeseries' && tsChart && timeSeries ? (
            <div className="rounded-lg border border-slate-800 bg-[#060912] p-3">
              {/* Plot top readout line */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
                <div className="flex items-center gap-2 text-slate-400">
                  <span>Observed Flux Window:</span>
                  <span className="font-mono-tabular text-slate-200">
                    {windowDays < 5 ? `${(windowDays * 24).toFixed(0)} hr` : `${windowDays.toFixed(1)} d`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-slate-300">
                    {timeSeries.events.length} transit{timeSeries.events.length === 1 ? '' : 's'} in window
                  </span>
                </div>

                <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-slate-300">
                  <Crosshair className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  {hoveredTsSample ? (
                    <span>
                      {formatOffsetDays(hoveredTsSample.simDays - liveSimDays, windowDays)} · Flux{' '}
                      <strong className="text-white">{hoveredTsSample.flux.toFixed(5)}</strong>
                      {hoveredTsSample.dominantPlanetId && (
                        <span className="text-cyan-300">
                          {' '}
                          · {system.planets.find((p) => p.id === hoveredTsSample.dominantPlanetId)?.name} (
                          {formatTransitDepth(1 - hoveredTsSample.flux)})
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      Hover chart to inspect flux · Click any transit marker to jump live
                    </span>
                  )}
                </div>
              </div>

              <svg
                ref={tsSvgRef}
                viewBox={`0 0 ${TS_WIDTH} ${TS_HEIGHT}`}
                onMouseMove={handleTsMouseMove}
                onMouseLeave={() => setHoverTsIndex(null)}
                className="w-full h-auto cursor-crosshair select-none"
                role="img"
                aria-label={`Live multi-planet transit light curve for ${system.name}`}
              >
                <defs>
                  <linearGradient id="lc-dip-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.03" />
                  </linearGradient>
                </defs>

                {/* Horizontal Flux Gridlines */}
                {tsChart.yTicks.map((t, idx) => (
                  <g key={idx}>
                    <line
                      x1={tsChart.innerLeft}
                      x2={tsChart.innerRight}
                      y1={t.y}
                      y2={t.y}
                      stroke={idx === 0 ? '#334155' : '#1e293b'}
                      strokeDasharray={idx === 0 ? '4 4' : '2 4'}
                      strokeWidth={1}
                    />
                    <text
                      x={tsChart.innerLeft - 8}
                      y={t.y + 3.5}
                      textAnchor="end"
                      fill="#94a3b8"
                      fontSize={10}
                      className="font-mono-tabular"
                    >
                      {t.label}
                    </text>
                  </g>
                ))}

                {/* Y-axis unit label */}
                <text
                  x={14}
                  y={(tsChart.innerTop + tsChart.innerBottom) / 2}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize={10}
                  transform={`rotate(-90 14 ${(tsChart.innerTop + tsChart.innerBottom) / 2})`}
                >
                  Relative Flux (F / F₀)
                </text>

                {/* Vertical X-axis ticks */}
                {tsChart.xTicks.map((t, idx) => (
                  <g key={idx}>
                    <line
                      x1={t.x}
                      x2={t.x}
                      y1={tsChart.innerTop}
                      y2={tsChart.innerBottom}
                      stroke="#111827"
                      strokeWidth={1}
                    />
                    <text
                      x={t.x}
                      y={tsChart.innerBottom + 16}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize={10}
                      className="font-mono-tabular"
                    >
                      {t.label}
                    </text>
                  </g>
                ))}

                {/* Shaded dip area below 1.0 baseline */}
                <path d={tsChart.areaPath} fill="url(#lc-dip-fill)" />

                {/* Optional synthetic TESS-like photometric cadence scatter */}
                {showScatter &&
                  timeSeries.samples.map((s, idx) => {
                    if (idx % 2 !== 0 && !s.dominantPlanetId) return null;
                    return (
                      <circle
                        key={idx}
                        cx={tsChart.xScale(s.simDays)}
                        cy={tsChart.yScale(s.noisyFlux)}
                        r={1.45}
                        fill={s.dominantColor ?? '#94a3b8'}
                        fillOpacity={s.dominantPlanetId ? 0.72 : 0.34}
                      />
                    );
                  })}

                {/* Exact Limb-Darkened Transit Model Curve */}
                <path
                  d={tsChart.linePath}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />

                {/* Clickable Transit Event Annotations along bottom floor */}
                {timeSeries.events.slice(0, 14).map((ev) => {
                  const ex = tsChart.xScale(ev.simDays);
                  const ey = tsChart.yScale(1 - ev.depthFraction);
                  return (
                    <g
                      key={ev.id}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleJumpToPlanetTransit(ev.planetId, ev.simDays, ev.durationHours / 24);
                      }}
                    >
                      <title>{`Jump to ${ev.planetName} transit (${ev.depthLabel})`}</title>
                      <line
                        x1={ex}
                        x2={ex}
                        y1={ey + 3}
                        y2={tsChart.innerBottom}
                        stroke={ev.color}
                        strokeOpacity={0.45}
                        strokeDasharray="2 2"
                        strokeWidth={1}
                      />
                      <circle
                        cx={ex}
                        cy={ey}
                        r={3.5}
                        fill={ev.color}
                        stroke="#060912"
                        strokeWidth={1.2}
                      />
                    </g>
                  );
                })}

                {/* Live Simulation Playhead */}
                <line
                  x1={playheadX}
                  x2={playheadX}
                  y1={tsChart.innerTop}
                  y2={tsChart.innerBottom}
                  stroke="#fbbf24"
                  strokeWidth={1.5}
                  strokeOpacity={0.85}
                />
                <circle
                  cx={playheadX}
                  cy={playheadY}
                  r={4.2}
                  fill="#fbbf24"
                  stroke="#060912"
                  strokeWidth={1.5}
                />

                {/* Interactive Hover Crosshair */}
                {hoveredTsSample && (
                  <g pointerEvents="none">
                    <line
                      x1={tsChart.xScale(hoveredTsSample.simDays)}
                      x2={tsChart.xScale(hoveredTsSample.simDays)}
                      y1={tsChart.innerTop}
                      y2={tsChart.innerBottom}
                      stroke="#e2e8f0"
                      strokeOpacity={0.45}
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={tsChart.xScale(hoveredTsSample.simDays)}
                      cy={tsChart.yScale(hoveredTsSample.flux)}
                      r={4}
                      fill="#ffffff"
                      stroke="#22d3ee"
                      strokeWidth={2}
                    />
                  </g>
                )}

                {/* Bottom border line */}
                <line
                  x1={tsChart.innerLeft}
                  x2={tsChart.innerRight}
                  y1={tsChart.innerBottom}
                  y2={tsChart.innerBottom}
                  stroke="#334155"
                  strokeWidth={1}
                />
              </svg>
            </div>
          ) : foldedChart && selectedPlanet ? (
            /* Phase-Folded Transit Depth Profile + Synchronized Star-Planet Silhouette Cross-Section */
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-3">
              <div className="rounded-lg border border-slate-800 bg-[#060912] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-300">
                    <span className="font-medium text-white">{selectedPlanet.name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular text-cyan-300">
                      ΔF = {foldedChart.geom.curve.depthLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular text-slate-400">
                      Limb Darkening u₁=0.40, u₂=0.24
                    </span>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-slate-300">
                    Phase {formatTransitHourOffset(activeFoldedHours)} · Flux{' '}
                    <strong className="text-white">{activeFoldedFlux.toFixed(5)}</strong>
                  </div>
                </div>

                <svg
                  ref={foldedSvgRef}
                  viewBox={`0 0 ${FOLDED_WIDTH} ${FOLDED_HEIGHT}`}
                  onMouseMove={handleFoldedMouseMove}
                  onMouseLeave={() => setHoverFoldedHours(null)}
                  className="w-full h-auto cursor-crosshair select-none"
                  role="img"
                  aria-label={`Phase-folded transit depth profile for ${selectedPlanet.name}`}
                >
                  <defs>
                    <linearGradient id="lc-folded-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={selectedPlanet.swatchColor} stopOpacity="0.32" />
                      <stop offset="100%" stopColor={selectedPlanet.swatchColor} stopOpacity="0.04" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Y ticks */}
                  {foldedChart.yTicks.map((t, idx) => (
                    <g key={idx}>
                      <line
                        x1={FOLDED_MARGIN.left}
                        x2={FOLDED_WIDTH - FOLDED_MARGIN.right}
                        y1={t.y}
                        y2={t.y}
                        stroke={idx === 0 ? '#334155' : '#1e293b'}
                        strokeDasharray={idx === 0 ? '4 4' : '2 4'}
                      />
                      <text
                        x={FOLDED_MARGIN.left - 8}
                        y={t.y + 3.5}
                        textAnchor="end"
                        fill="#94a3b8"
                        fontSize={10}
                        className="font-mono-tabular"
                      >
                        {t.label}
                      </text>
                    </g>
                  ))}

                  {/* Contact guides T1, T2, Mid, T3, T4 */}
                  {[
                    { x: foldedChart.geom.ingressX, label: 'T₁' },
                    { x: foldedChart.t2X, label: 'T₂' },
                    { x: foldedChart.geom.midX, label: 'Mid' },
                    { x: foldedChart.t3X, label: 'T₃' },
                    { x: foldedChart.geom.egressX, label: 'T₄' },
                  ].map((c, idx) => (
                    <g key={idx}>
                      <line
                        x1={c.x}
                        x2={c.x}
                        y1={FOLDED_MARGIN.top}
                        y2={FOLDED_HEIGHT - FOLDED_MARGIN.bottom}
                        stroke={c.label === 'Mid' ? '#38bdf8' : '#334155'}
                        strokeOpacity={c.label === 'Mid' ? 0.5 : 0.6}
                        strokeDasharray="2 3"
                      />
                      <text
                        x={c.x}
                        y={FOLDED_MARGIN.top - 5}
                        textAnchor="middle"
                        fill={c.label === 'Mid' ? '#38bdf8' : '#94a3b8'}
                        fontSize={9.5}
                        className="font-mono-tabular"
                      >
                        {c.label}
                      </text>
                    </g>
                  ))}

                  {/* Transit dip fill + curve */}
                  <path d={foldedChart.geom.dipAreaPath} fill="url(#lc-folded-fill)" />
                  <path
                    d={foldedChart.geom.linePath}
                    fill="none"
                    stroke={selectedPlanet.swatchColor}
                    strokeWidth={2.25}
                  />

                  {/* Depth ruler bracket on right side */}
                  <line
                    x1={FOLDED_WIDTH - FOLDED_MARGIN.right - 6}
                    x2={FOLDED_WIDTH - FOLDED_MARGIN.right - 6}
                    y1={foldedChart.geom.baselineY}
                    y2={foldedChart.geom.dipFloorY}
                    stroke="#22d3ee"
                    strokeWidth={1.5}
                  />

                  {/* Active phase marker */}
                  <line
                    x1={foldedChart.geom.hoursToX(activeFoldedHours)}
                    x2={foldedChart.geom.hoursToX(activeFoldedHours)}
                    y1={FOLDED_MARGIN.top}
                    y2={FOLDED_HEIGHT - FOLDED_MARGIN.bottom}
                    stroke="#fbbf24"
                    strokeOpacity={0.75}
                    strokeWidth={1.25}
                  />
                  <circle
                    cx={foldedChart.geom.hoursToX(activeFoldedHours)}
                    cy={foldedChart.geom.fluxToY(activeFoldedFlux)}
                    r={4.2}
                    fill="#fbbf24"
                    stroke="#060912"
                    strokeWidth={1.5}
                  />

                  {/* X-axis ticks */}
                  {foldedChart.geom.xTicks.map((t, idx) => (
                    <text
                      key={idx}
                      x={t.x}
                      y={FOLDED_HEIGHT - FOLDED_MARGIN.bottom + 17}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize={10}
                      className="font-mono-tabular"
                    >
                      {t.label}
                    </text>
                  ))}

                  <line
                    x1={FOLDED_MARGIN.left}
                    x2={FOLDED_WIDTH - FOLDED_MARGIN.right}
                    y1={FOLDED_HEIGHT - FOLDED_MARGIN.bottom}
                    y2={FOLDED_HEIGHT - FOLDED_MARGIN.bottom}
                    stroke="#334155"
                  />
                </svg>
              </div>

              {/* Synchronized Star-Planet Transit Silhouette Diagram */}
              <div className="rounded-lg border border-slate-800 bg-[#060912] p-3 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-medium text-white">Transit Chord Geometry</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Scrub curve to preview occultation
                  </div>
                </div>

                {(() => {
                  const starR = 64;
                  const cx = 100;
                  const cy = 92;
                  const k = foldedChart.geom.curve.radiusRatio;
                  const b = foldedChart.geom.curve.impactParam;
                  // Keep tiny terrestrial worlds legible (>= 2.5px) while preserving relative scale
                  const planetR = Math.max(2.6, Math.min(starR * 0.45, k * starR));
                  const xSpan = Math.sqrt(Math.max(0.01, (1 + k) * (1 + k) - b * b));
                  const px = cx + activeFoldedPhaseNorm * xSpan * starR;
                  const py = cy + b * starR;
                  return (
                    <svg
                      viewBox="0 0 200 184"
                      className="w-full max-w-[210px] mx-auto my-2"
                      role="img"
                      aria-label={`${selectedPlanet.name} silhouette crossing ${system.star.name}`}
                    >
                      <defs>
                        <radialGradient id="lc-star-disc" cx="50%" cy="50%" r="50%">
                          <stop offset="0%" stopColor={starPalette.coreHex} />
                          <stop offset="68%" stopColor={starPalette.innerGlowHex} />
                          <stop offset="100%" stopColor={starPalette.outerGlowHex} />
                        </radialGradient>
                      </defs>
                      {/* Chord track line */}
                      <line
                        x1={10}
                        x2={190}
                        y1={py}
                        y2={py}
                        stroke="#334155"
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                      {/* Limb-darkened host star disc */}
                      <circle cx={cx} cy={cy} r={starR} fill="url(#lc-star-disc)" />
                      {/* Planet dark transit silhouette */}
                      <circle
                        cx={px}
                        cy={py}
                        r={planetR}
                        fill="#05070e"
                        stroke={selectedPlanet.swatchColor}
                        strokeWidth={1.2}
                      />
                    </svg>
                  );
                })()}

                <div className="space-y-1 border-t border-slate-800/90 pt-2 text-[11px] font-mono-tabular text-slate-300">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Impact b</span>
                    <span>{foldedChart.geom.curve.impactParam.toFixed(2)} R★</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Radius Ratio</span>
                    <span>{(foldedChart.geom.curve.radiusRatio * 100).toFixed(2)}% R★</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Duty Cycle</span>
                    <span>{foldedChart.geom.dutyCyclePercent.toFixed(3)}%</span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Planetary Transit Depth Comparison & Channel Table */}
          <div className="rounded-lg border border-slate-800 bg-[#0a0f1c] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800">
              <h3 className="text-xs font-semibold text-slate-200">
                Planetary Transit Depth Catalog ({system.planets.length} bodies)
              </h3>
              <span className="text-[11px] text-slate-400">
                Click row to inspect depth · Toggle eye to isolate signal
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800/90 text-[11px] text-slate-400 font-medium">
                    <th className="py-2 pl-4 pr-2 w-9">Plot</th>
                    <th className="py-2 px-2">Planet</th>
                    <th className="py-2 px-2 text-right">Rₚ / R★</th>
                    <th className="py-2 px-3">Transit Depth</th>
                    <th className="py-2 px-2 text-right">Transit Prob.</th>
                    <th className="py-2 px-2 text-right">Duration</th>
                    <th className="py-2 px-2 text-right">Period</th>
                    <th className="py-2 px-2 text-right">Next Transit</th>
                    <th className="py-2 pl-2 pr-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {liveSnapshot.planetStates.map((st) => {
                    const isSelected = st.planet.id === selectedPlanet?.id;
                    const isVisible = enabledPlanetIds.has(st.planet.id);
                    const barPct = Math.max(
                      3,
                      Math.min(100, (st.depthFraction / maxDepthAcrossSystem) * 100)
                    );
                    return (
                      <tr
                        key={st.planet.id}
                        onClick={() => {
                          setSelectedPlanetId(st.planet.id);
                          setHoverFoldedHours(null);
                        }}
                        className={`transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-500/10 text-white'
                            : 'hover:bg-slate-800/40 text-slate-300'
                        }`}
                      >
                        <td className="py-2 pl-4 pr-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePlanetVisibility(st.planet.id);
                            }}
                            aria-label={`${isVisible ? 'Hide' : 'Show'} ${st.planet.name} in combined light curve`}
                            className={`p-1 rounded transition-colors cursor-pointer ${
                              isVisible
                                ? 'text-cyan-300 hover:bg-slate-800'
                                : 'text-slate-600 hover:text-slate-400'
                            }`}
                          >
                            {isVisible ? (
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="py-2 px-2 font-medium whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: st.planet.swatchColor }}
                              aria-hidden="true"
                            />
                            <span className={!isVisible ? 'opacity-50' : ''}>{st.planet.name}</span>
                            {st.isTransiting && (
                              <span className="font-mono-tabular text-[10px] text-cyan-300">
                                · In Transit
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">
                          {st.radiusRatio.toFixed(4)}
                        </td>
                        <td className="py-2 px-3 min-w-[160px]">
                          <div className="flex items-center justify-between gap-2 font-mono-tabular text-[11px] mb-1">
                            <span className="text-white">{st.depthLabel}</span>
                            <span className="text-slate-400">{formatTransitDepthPpm(st.depthFraction)}</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${barPct}%`,
                                backgroundColor: st.planet.swatchColor,
                                opacity: isVisible ? 0.9 : 0.3,
                              }}
                            />
                          </div>
                        </td>
                        {(() => {
                          const pProb = planetProbabilities.get(st.planet.id);
                          const pVis = pProb ? getProbabilityTierVisual(pProb.tier) : null;
                          return (
                            <td className="py-2 px-2 text-right font-mono-tabular whitespace-nowrap">
                              {pProb && pVis ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className={`font-semibold ${pVis.textClass}`}>
                                    {pProb.score}/100
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    {formatProbabilityPct(pProb.geometricProbPct)}
                                  </span>
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                          );
                        })()}
                        <td className="py-2 px-2 text-right font-mono-tabular text-slate-300 whitespace-nowrap">
                          {st.durationLabel}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular text-slate-300 whitespace-nowrap">
                          {formatTransitPeriodCompact(st.planet.orbitalPeriodDays)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular text-slate-300 whitespace-nowrap">
                          {st.isTransiting ? (
                            <span className="text-cyan-300">Active</span>
                          ) : (
                            formatCountdown(st.daysUntilNextTransit)
                          )}
                        </td>
                        <td className="py-2 pl-2 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleJumpToPlanetTransit(
                                  st.planet.id,
                                  st.nextTransitEpochDays,
                                  st.durationDays
                                );
                              }}
                              title={`Jump simulation to ${st.planet.name}'s next transit ingress`}
                              className="px-2 py-1 rounded border border-slate-700 bg-[#070a12] text-[11px] text-cyan-300 hover:border-cyan-500/60 hover:text-cyan-200 transition-colors cursor-pointer"
                            >
                              Jump
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onFocusBody(system.id, st.planet.id);
                                onClose();
                              }}
                              title={`Inspect ${st.planet.name} in 3D viewport`}
                              className="px-2 py-1 rounded border border-slate-800 bg-[#070a12] text-[11px] text-slate-300 hover:border-slate-700 hover:text-white transition-colors cursor-pointer"
                            >
                              3D
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Signal-to-Noise Ratio (SNR) & Detectability Calculator Overlay */}
        {selectedPlanet && (
          <TransitSnrOverlay
            isOpen={snrOverlayOpen}
            system={system}
            selectedPlanet={selectedPlanet}
            instrument={instrument}
            onChangeInstrument={setInstrument}
            onSelectPlanet={(planetId) => {
              setSelectedPlanetId(planetId);
              setHoverFoldedHours(null);
            }}
            onClose={() => setSnrOverlayOpen(false)}
          />
        )}
      </div>
    </div>
  );
};
