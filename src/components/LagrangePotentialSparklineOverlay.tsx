import React, { useEffect, useMemo, useState } from 'react';
import { withKey } from '../native/keyHints';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Mountain,
  RotateCcw,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  computeLagrangePotentialHistory,
  formatOrbitOffset,
  formatPotentialShiftPpm,
  LAGRANGE_HISTORY_ORBITS,
  LagrangePointSparklineSeries,
  SparklineSignalMode,
} from '../data/lagrangePotentialHistory';
import {
  LAGRANGE_TARGET_IDS,
  LagrangeTargetId,
  pickLagrangePathTargetPlanet,
} from '../data/lagrangePath';
import { StarSystemData } from '../data/systems';
import {
  clampLagrangeGlowIntensity,
  DEFAULT_LAGRANGE_GLOW_INTENSITY,
  LagrangeThresholdEntryEvent,
} from '../data/lagrangeNotifications';
import { useHudContainer } from './HudContainerContext';
import { SheetCloseButton } from './SheetFold';

export interface LagrangePotentialSparklineOverlayProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  currentSimDays: number;
  lagrangePointsVisible: boolean;
  activeLagrangeCrossings?: ReadonlyArray<LagrangeThresholdEntryEvent>;
  crossingGlowIntensity?: number;
  onSeekSimDays: (simDays: number, autoPlay?: boolean) => void;
  onSelectBody: (bodyId: string) => void;
  onEnableLagrangePoints: () => void;
  onOpenPotentialSurface: (pointId: LagrangeTargetId) => void;
  onClose: () => void;
}

const SPARK_W = 224;
const SPARK_H = 34;
const SPARK_PAD_Y = 4;

const DIAL_SIZE = 112;
const DIAL_CENTER = DIAL_SIZE / 2;
const DIAL_MAX_R = 46;

function shortPlanetLabel(name: string): string {
  const trappistMatch = /^TRAPPIST-1\s*([a-z])$/i.exec(name);
  if (trappistMatch) return `1${trappistMatch[1]}`;
  const keplerMatch = /^Kepler-186\s*([a-z])$/i.exec(name);
  if (keplerMatch) return `186${keplerMatch[1]}`;
  const cancriMatch = /^55 Cancri\s*([a-z])$/i.exec(name);
  if (cancriMatch) return `55${cancriMatch[1]}`;
  if (name.length > 8) return `${name.slice(0, 7)}…`;
  return name;
}

function buildSparklineGeometry(
  series: LagrangePointSparklineSeries,
  signalMode: SparklineSignalMode
): {
  linePoints: string;
  areaPath: string;
  zeroY: number;
  peakX: number;
  peakY: number;
  getSampleCoords: (idx: number) => { x: number; y: number };
} {
  const samples = series.samples;
  const count = samples.length;
  const minVal = signalMode === 'nbody' ? series.minNbodyDeltaU : series.minTotalDeltaU;
  const maxVal = signalMode === 'nbody' ? series.maxNbodyDeltaU : series.maxTotalDeltaU;

  // Symmetric-friendly domain that always includes zero baseline and avoids divide-by-zero on flat traces
  const maxAbs = Math.max(Math.abs(minVal), Math.abs(maxVal), 1e-12);
  const low = Math.min(minVal, -maxAbs * 0.12);
  const high = Math.max(maxVal, maxAbs * 0.12);
  const span = Math.max(1e-12, high - low);

  const usableH = SPARK_H - SPARK_PAD_Y * 2;
  const toX = (idx: number) => (count > 1 ? (idx / (count - 1)) * SPARK_W : SPARK_W);
  const toY = (val: number) => SPARK_PAD_Y + usableH * (1 - (val - low) / span);

  const zeroY = Math.max(SPARK_PAD_Y, Math.min(SPARK_H - SPARK_PAD_Y, toY(0)));

  const pts: string[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const val = signalMode === 'nbody' ? samples[i].nbodyDeltaU : samples[i].totalDeltaU;
    pts[i] = `${toX(i).toFixed(1)},${toY(val).toFixed(1)}`;
  }

  const linePoints = pts.join(' ');
  const areaPath =
    count > 1
      ? `M 0,${zeroY.toFixed(1)} L ${pts.join(' L ')} L ${SPARK_W},${zeroY.toFixed(1)} Z`
      : '';

  const peakIdx = signalMode === 'nbody' ? series.peakNbodyIndex : series.peakTotalIndex;
  const peakSample = samples[peakIdx] ?? samples[0];
  const peakVal = peakSample
    ? signalMode === 'nbody'
      ? peakSample.nbodyDeltaU
      : peakSample.totalDeltaU
    : 0;

  return {
    linePoints,
    areaPath,
    zeroY,
    peakX: toX(peakIdx),
    peakY: toY(peakVal),
    getSampleCoords: (idx: number) => {
      const clamped = Math.max(0, Math.min(count - 1, idx));
      const s = samples[clamped];
      const v = s ? (signalMode === 'nbody' ? s.nbodyDeltaU : s.totalDeltaU) : 0;
      return { x: toX(clamped), y: toY(v) };
    },
  };
}

const EMPTY_LAGRANGE_CROSSINGS: LagrangeThresholdEntryEvent[] = [];

export const LagrangePotentialSparklineOverlay: React.FC<
  LagrangePotentialSparklineOverlayProps
> = ({
  system,
  focusedBodyId,
  currentSimDays,
  lagrangePointsVisible,
  activeLagrangeCrossings = EMPTY_LAGRANGE_CROSSINGS,
  crossingGlowIntensity = DEFAULT_LAGRANGE_GLOW_INTENSITY,
  onSeekSimDays,
  onSelectBody,
  onEnableLagrangePoints,
  onOpenPotentialSurface,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const clampedGlow = clampLagrangeGlowIntensity(crossingGlowIntensity);
  const glowOpacity = Math.min(1.25, Math.pow(clampedGlow, 0.72));
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;
  const [selectedPlanetId, setSelectedPlanetId] = useState<string>('');
  const [selectedPointId, setSelectedPointId] = useState<LagrangeTargetId>('L2');
  const [signalMode, setSignalMode] = useState<SparklineSignalMode>('nbody');
  const [hoveredSampleIdx, setHoveredSampleIdx] = useState<number | null>(null);
  const [pinnedSampleIdx, setPinnedSampleIdx] = useState<number | null>(null);
  const [returnEpochDays, setReturnEpochDays] = useState<number | null>(null);

  // Sync default planet when system changes or when focused body changes to a valid planet
  useEffect(() => {
    const defaultPlanet = pickLagrangePathTargetPlanet(system, focusedBodyId);
    if (!defaultPlanet) return;
    setSelectedPlanetId((prev) => {
      if (focusedBodyId && system.planets.some((p) => p.id === focusedBodyId)) {
        return focusedBodyId;
      }
      if (system.planets.some((p) => p.id === prev)) {
        return prev;
      }
      return defaultPlanet.id;
    });
  }, [system, focusedBodyId]);

  // Reset hover/pin and pick appropriate signal mode when system changes
  useEffect(() => {
    setHoveredSampleIdx(null);
    setPinnedSampleIdx(null);
    setReturnEpochDays(null);
    setSignalMode(system.planets.length >= 2 ? 'nbody' : 'total');
  }, [system.id, system.planets.length]);

  const activePlanet = useMemo(() => {
    return (
      system.planets.find((p) => p.id === selectedPlanetId) ??
      pickLagrangePathTargetPlanet(system, focusedBodyId) ??
      system.planets[0] ??
      null
    );
  }, [system, selectedPlanetId, focusedBodyId]);

  // Quantize rolling anchor epoch to 5% of an orbit so playback stays buttery smooth without thrashing.
  // While the user is seeking historical dips inside the 100-orbit window, hold the anchor fixed to
  // returnEpochDays so clicking different peaks does not jump/shift the sparkline timeline.
  const quantizedAnchorDays = useMemo(() => {
    const baseEpoch = returnEpochDays !== null ? returnEpochDays : currentSimDays;
    if (!activePlanet) return baseEpoch;
    const stepDays = Math.max(0.02, activePlanet.orbitalPeriodDays * 0.05);
    return Math.round(baseEpoch / stepDays) * stepDays;
  }, [activePlanet, currentSimDays, returnEpochDays]);

  const history = useMemo(() => {
    if (!activePlanet) return null;
    return computeLagrangePotentialHistory(
      system,
      activePlanet,
      quantizedAnchorDays,
      LAGRANGE_HISTORY_ORBITS
    );
  }, [system, activePlanet, quantizedAnchorDays]);

  const effectiveSignalMode: SparklineSignalMode =
    history && history.perturberCount === 0 ? 'total' : signalMode;

  const sparkGeometries = useMemo(() => {
    if (!history) return null;
    const map = {} as Record<LagrangeTargetId, ReturnType<typeof buildSparklineGeometry>>;
    for (const id of LAGRANGE_TARGET_IDS) {
      map[id] = buildSparklineGeometry(history.seriesByPoint[id], effectiveSignalMode);
    }
    return map;
  }, [history, effectiveSignalMode]);

  const activeCrossingByPoint = useMemo(() => {
    const map: Partial<Record<LagrangeTargetId, LagrangeThresholdEntryEvent>> = {};
    if (!activePlanet) return map;
    for (const c of activeLagrangeCrossings) {
      if (c.systemId !== system.id || c.secondaryBodyId !== activePlanet.id) continue;
      const existing = map[c.pointId];
      if (!existing || c.penetration01 > existing.penetration01) {
        map[c.pointId] = c;
      }
    }
    return map;
  }, [activeLagrangeCrossings, system.id, activePlanet]);

  if (!history || !activePlanet || !sparkGeometries) return null;

  const lastIdx = history.sampleCount - 1;
  const activeSampleIdx =
    hoveredSampleIdx !== null
      ? hoveredSampleIdx
      : pinnedSampleIdx !== null
        ? Math.min(lastIdx, pinnedSampleIdx)
        : lastIdx;

  const activeSeries = history.seriesByPoint[selectedPointId];
  const activeSample = activeSeries.samples[activeSampleIdx] ?? activeSeries.samples[lastIdx];
  const activeSnapshot = history.snapshots[activeSampleIdx] ?? history.snapshots[lastIdx];

  const handleSparkPointerMove = (
    e: React.PointerEvent<SVGSVGElement>,
    pointId: LagrangeTargetId
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(normX * lastIdx);
    setHoveredSampleIdx(idx);
    if (pointId !== selectedPointId) {
      setSelectedPointId(pointId);
    }
  };

  const handleSparkClick = (
    e: React.MouseEvent<SVGSVGElement>,
    pointId: LagrangeTargetId
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(normX * lastIdx);
    const sample = history.seriesByPoint[pointId].samples[idx];
    if (!sample) return;
    if (returnEpochDays === null) {
      setReturnEpochDays(currentSimDays);
    }
    setSelectedPointId(pointId);
    setPinnedSampleIdx(idx);
    onSeekSimDays(sample.simDays, false);
  };

  const handleSeekPeakDip = () => {
    const peakIdx =
      effectiveSignalMode === 'nbody'
        ? activeSeries.peakNbodyIndex
        : activeSeries.peakTotalIndex;
    const sample = activeSeries.samples[peakIdx];
    if (!sample) return;
    if (returnEpochDays === null) {
      setReturnEpochDays(currentSimDays);
    }
    setPinnedSampleIdx(peakIdx);
    onSeekSimDays(sample.simDays, false);
  };

  const handleReturnLive = () => {
    if (returnEpochDays !== null) {
      onSeekSimDays(returnEpochDays, true);
      setReturnEpochDays(null);
    }
    setPinnedSampleIdx(null);
    setHoveredSampleIdx(null);
  };

  const activeDeltaPpm =
    effectiveSignalMode === 'nbody' ? activeSample.nbodyDeltaPpm : activeSample.totalDeltaPpm;

  // Polar mini-orrery coordinate helper (screen Y down, longitude 0° -> +X right)
  const polarToXY = (lonDeg: number, dialRadius: number) => {
    const rad = (lonDeg * Math.PI) / 180;
    const rPx = dialRadius * DIAL_MAX_R;
    return {
      x: DIAL_CENTER + Math.cos(rad) * rPx,
      y: DIAL_CENTER + Math.sin(rad) * rPx,
    };
  };

  const selectedLCoord = activeSnapshot.lagrangeCoords[selectedPointId];
  const selectedLPx = polarToXY(selectedLCoord.longitudeDeg, selectedLCoord.dialRadius);
  const domPerturberSnap = activeSample.dominantPerturberId
    ? activeSnapshot.planets.find((p) => p.id === activeSample.dominantPerturberId) ?? null
    : null;
  const domPerturberPx = domPerturberSnap
    ? polarToXY(domPerturberSnap.longitudeDeg, domPerturberSnap.dialRadius)
    : null;

  return (
    <aside
      aria-label="L1 to L5 Lagrange potential 100-orbit time evolution sparklines"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(348px,100%)] sm:w-[396px] max-w-full rounded-xl border border-slate-800/95 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))]'
      }
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <TrendingUp className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-xs @xs:text-[13px] font-semibold text-white truncate leading-tight">
              L1–L5 Potential History
            </h2>
            <p className="font-mono-tabular text-caption-2 text-slate-400 truncate leading-tight mt-0.5">
              <span>Last {history.orbitSpan} orbits</span>
              <span className="mx-1 text-slate-400" aria-hidden="true">
                ·
              </span>
              <span>{history.targetPlanetName}</span>
              <span className="mx-1 text-slate-400" aria-hidden="true">
                ·
              </span>
              <span>{history.perturberCount} perturbers</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand L1–L5 potential history' : 'Collapse L1–L5 potential history'}
              title={effectiveCollapsed ? 'Expand' : 'Collapse'}
              className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70"
            >
              {effectiveCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          )}
          <SheetCloseButton
            type="button"
            onClick={onClose}
            aria-label="Close L1–L5 potential history overlay"
            title={withKey('Close', 'Shift+K')}
            className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70"
          >
            <X className="w-3.5 h-3.5" />
          </SheetCloseButton>
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={inSheet ? '' : 'overflow-y-auto orrery-scroll min-h-0 flex-1'}>
          {/* Controls Strip: Target Planet + Signal Isolation Toggle */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/80 bg-slate-950/60">
            <div className="flex items-center gap-1.5 min-w-0">
              <label
                htmlFor="lagrange-sparkline-planet"
                className="text-[11px] text-slate-400 whitespace-nowrap shrink-0"
              >
                Body
              </label>
              <select
                id="lagrange-sparkline-planet"
                value={activePlanet.id}
                onChange={(e) => {
                  setSelectedPlanetId(e.target.value);
                  setPinnedSampleIdx(null);
                  setHoveredSampleIdx(null);
                }}
                className="rounded-md border border-slate-700/90 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 cursor-pointer max-w-[132px] truncate"
              >
                {system.planets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div
              role="group"
              aria-label="Potential signal component"
              className="flex items-center rounded-md border border-slate-800 bg-slate-950/90 p-0.5 text-caption-2 shrink-0"
            >
              <button
                type="button"
                disabled={history.perturberCount === 0}
                aria-pressed={effectiveSignalMode === 'nbody'}
                onClick={() => setSignalMode('nbody')}
                title="Isolate N-body planetary conjunction perturbations across 100 orbits"
                className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                  history.perturberCount === 0
                    ? 'text-slate-400 cursor-not-allowed'
                    : effectiveSignalMode === 'nbody'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45 cursor-pointer'
                      : 'text-slate-400 border border-transparent hover:text-slate-200 cursor-pointer'
                }`}
              >
                N-Body ΔU
              </button>
              <button
                type="button"
                aria-pressed={effectiveSignalMode === 'total'}
                onClick={() => setSignalMode('total')}
                title="Show full effective potential including orbital eccentricity breathing and N-body perturbations"
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  effectiveSignalMode === 'total'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Total ΔU
              </button>
            </div>
          </div>

          {/* Synchronized 5-Row L1–L5 Sparkline Matrix */}
          <div
            className="px-3.5 pt-2 pb-1.5 border-b border-slate-800/80 space-y-1"
            onPointerLeave={() => setHoveredSampleIdx(null)}
          >
            {history.seriesList.map((series) => {
              const geom = sparkGeometries[series.pointId];
              const isSelected = selectedPointId === series.pointId;
              const sample = series.samples[activeSampleIdx] ?? series.samples[lastIdx];
              const deltaPpm =
                effectiveSignalMode === 'nbody' ? sample.nbodyDeltaPpm : sample.totalDeltaPpm;
              const cursorPt = geom.getSampleCoords(activeSampleIdx);
              const gradientId = `spark-grad-${history.systemId}-${series.pointId}`;
              const stabilityGlyph = series.isStable ? '●' : '◆';
              const liveCrossing = activeCrossingByPoint[series.pointId];

              return (
                <div
                  key={series.pointId}
                  onClick={() => setSelectedPointId(series.pointId)}
                  className={`grid grid-cols-[54px_1fr_64px] items-center gap-2 px-1.5 py-1 rounded-md transition-colors ${
                    liveCrossing
                      ? 'bg-slate-900/95 ring-1 ring-cyan-400/50'
                      : isSelected
                        ? 'bg-slate-900/95 ring-1 ring-slate-700/90'
                        : 'hover:bg-slate-900/55'
                  }`}
                >
                  {/* Left: L_k Identifier + Stability Glyph + Live Crossing Pulse */}
                  <button
                    type="button"
                    onClick={() => setSelectedPointId(series.pointId)}
                    className="text-left focus-visible:outline-none cursor-pointer"
                  >
                    <div className="flex items-center gap-1 leading-none">
                      <span
                        className="font-mono-tabular text-[11px] font-semibold"
                        style={{ color: series.color }}
                      >
                        {series.pointId}
                      </span>
                      {liveCrossing ? (
                        <span
                          className="relative inline-flex items-center justify-center w-2.5 h-2.5 shrink-0"
                          title={`${liveCrossing.entityName} crossing ${series.pointId} threshold`}
                          aria-hidden="true"
                          style={
                            {
                              '--lagrange-glow-intensity': String(clampedGlow),
                              '--lagrange-glow-opacity': String(glowOpacity),
                            } as React.CSSProperties
                          }
                        >
                          <span
                            className="absolute inset-0 rounded-full border lagrange-threshold-ring-pulse"
                            style={{
                              borderColor: liveCrossing.accentHex,
                              boxShadow: `0 0 ${Math.round(3 + clampedGlow * 4.5)}px ${liveCrossing.accentHex}`,
                            }}
                          />
                          <span
                            className="absolute inset-0 rounded-full border lagrange-threshold-ring-pulse-delayed"
                            style={{ borderColor: liveCrossing.accentHex }}
                          />
                          <span
                            className="w-1.5 h-1.5 rounded-full lagrange-core-breathe"
                            style={{
                              backgroundColor: liveCrossing.accentHex,
                              boxShadow: `0 0 ${Math.round(2 + clampedGlow * 3.5)}px ${liveCrossing.accentHex}`,
                            }}
                          />
                        </span>
                      ) : (
                        <span
                          className="text-caption-2"
                          style={{ color: series.isStable ? '#34d399' : '#94a3b8' }}
                          title={series.stabilityLabel}
                        >
                          {stabilityGlyph}
                        </span>
                      )}
                    </div>
                    <div
                      className={`font-mono-tabular text-caption-2 mt-0.5 truncate ${
                        liveCrossing
                          ? 'text-cyan-300 font-semibold lagrange-crossing-banner-enter'
                          : 'text-slate-400'
                      }`}
                    >
                      {liveCrossing
                        ? liveCrossing.phase === 'captured'
                          ? 'Captured'
                          : 'Crossing'
                        : series.isStable
                          ? 'Stable'
                          : 'Saddle'}
                    </div>
                  </button>

                  {/* Center: Interactive 100-Orbit Sparkline SVG */}
                  <svg
                    viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
                    className="w-full h-[34px] block select-none cursor-crosshair overflow-visible"
                    role="img"
                    aria-label={`${series.pointId} potential evolution over last ${history.orbitSpan} orbits`}
                    onPointerMove={(e) => handleSparkPointerMove(e, series.pointId)}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSparkClick(e, series.pointId);
                    }}
                  >
                    <defs>
                      <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={series.color} stopOpacity="0.24" />
                        <stop offset="100%" stopColor={series.color} stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {/* Baseline reference (deltaU = 0) */}
                    <line
                      x1={0}
                      y1={geom.zeroY}
                      x2={SPARK_W}
                      y2={geom.zeroY}
                      stroke="#334155"
                      strokeWidth={0.75}
                      strokeDasharray="2,2"
                    />

                    {/* Subtle translucent area envelope */}
                    {geom.areaPath && <path d={geom.areaPath} fill={`url(#${gradientId})`} />}

                    {/* 100-orbit potential polyline */}
                    <polyline
                      points={geom.linePoints}
                      fill="none"
                      stroke={series.color}
                      strokeWidth={isSelected ? 1.55 : 1.15}
                      strokeOpacity={isSelected ? 1 : 0.78}
                      strokeLinejoin="round"
                    />

                    {/* Peak perturbation event diamond marker */}
                    <polygon
                      points={`${geom.peakX},${geom.peakY - 3} ${geom.peakX + 2.8},${geom.peakY} ${geom.peakX},${geom.peakY + 3} ${geom.peakX - 2.8},${geom.peakY}`}
                      fill="#0a0f1c"
                      stroke={series.color}
                      strokeWidth={1.1}
                    />

                    {/* Synchronized vertical scrubber hairline */}
                    <line
                      x1={cursorPt.x}
                      y1={0}
                      x2={cursorPt.x}
                      y2={SPARK_H}
                      stroke={hoveredSampleIdx !== null || pinnedSampleIdx !== null ? '#e2e8f0' : '#475569'}
                      strokeWidth={hoveredSampleIdx !== null || pinnedSampleIdx !== null ? 0.95 : 0.65}
                      strokeDasharray={hoveredSampleIdx !== null || pinnedSampleIdx !== null ? undefined : '2,2'}
                    />

                    {/* Active point dot on the sparkline */}
                    <circle
                      cx={cursorPt.x}
                      cy={cursorPt.y}
                      r={isSelected ? 2.7 : 2.1}
                      fill={series.color}
                      stroke="#0a0f1c"
                      strokeWidth={0.9}
                    />
                  </svg>

                  {/* Right: Instantaneous Perturbation & Potential Readout */}
                  <div className="text-right font-mono-tabular leading-tight">
                    <div
                      className="text-caption-2 font-semibold"
                      style={{ color: isSelected ? series.color : '#e2e8f0' }}
                    >
                      {formatPotentialShiftPpm(deltaPpm)}
                    </div>
                    <div className="text-caption-2 text-slate-400 mt-0.5">
                      U {sample.totalPotential.toFixed(4)}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Shared 100-Orbit Horizontal Time Axis */}
            <div className="grid grid-cols-[54px_1fr_64px] items-center gap-2 px-1.5 pt-0.5">
              <span className="text-caption-2 font-mono-tabular text-slate-400">Orbits</span>
              <div className="flex items-center justify-between font-mono-tabular text-caption-2 text-slate-400">
                <span>−{history.orbitSpan}</span>
                <span>−{Math.round(history.orbitSpan * 0.75)}</span>
                <span>−{Math.round(history.orbitSpan * 0.5)}</span>
                <span>−{Math.round(history.orbitSpan * 0.25)}</span>
                <span className="text-slate-300">Now</span>
              </div>
              <span className="text-right text-caption-2 font-mono-tabular text-slate-400">
                Click to seek
              </span>
            </div>
          </div>

          {/* Planetary Position Correlation Inspector */}
          <div className="px-3.5 py-2.5 flex items-center gap-3">
            {/* Synchronized Polar Planetary Configuration Dial */}
            <div className="shrink-0">
              <svg
                width={DIAL_SIZE}
                height={DIAL_SIZE}
                viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
                style={
                  {
                    '--lagrange-glow-intensity': String(clampedGlow),
                    '--lagrange-glow-opacity': String(glowOpacity),
                  } as React.CSSProperties
                }
                className="block rounded-lg border border-slate-800/90 bg-[#060a14]"
                role="img"
                aria-label={`Planetary positions at ${formatOrbitOffset(activeSnapshot.orbitOffset)} correlated with ${selectedPointId}`}
              >
                <defs>
                  <filter
                    id="lagrange-dial-crossing-glow"
                    x="-90%"
                    y="-90%"
                    width="280%"
                    height="280%"
                  >
                    <feGaussianBlur
                      in="SourceGraphic"
                      stdDeviation={(1.4 * clampedGlow).toFixed(2)}
                      result="blur"
                    />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                {/* Faint orbit rings */}
                {activeSnapshot.planets.map((p) => (
                  <circle
                    key={`ring-${p.id}`}
                    cx={DIAL_CENTER}
                    cy={DIAL_CENTER}
                    r={p.dialRadius * DIAL_MAX_R}
                    fill="none"
                    stroke={p.isTarget ? 'rgba(56, 189, 248, 0.35)' : 'rgba(51, 65, 85, 0.42)'}
                    strokeWidth={p.isTarget ? 1.05 : 0.65}
                    strokeDasharray={p.isTarget ? undefined : '2,2'}
                  />
                ))}

                {/* Dashed correlation vector from selected L_k to dominant perturbing planet */}
                {domPerturberPx && (
                  <line
                    x1={selectedLPx.x}
                    y1={selectedLPx.y}
                    x2={domPerturberPx.x}
                    y2={domPerturberPx.y}
                    stroke={activeSeries.color}
                    strokeWidth={1.15}
                    strokeDasharray="3,2"
                    strokeOpacity={0.85}
                  />
                )}

                {/* Host star at center */}
                <circle
                  cx={DIAL_CENTER}
                  cy={DIAL_CENTER}
                  r={3.8}
                  fill={history.starColor}
                />

                {/* L1–L5 equilibrium markers (with dual staggered pulsing rings & custom glow when crossed) */}
                {LAGRANGE_TARGET_IDS.map((lId) => {
                  const coord = activeSnapshot.lagrangeCoords[lId];
                  const pt = polarToXY(coord.longitudeDeg, coord.dialRadius);
                  const isActiveL = lId === selectedPointId;
                  const isCrossedL = Boolean(activeCrossingByPoint[lId]);
                  return (
                    <g key={`dial-${lId}`}>
                      {isCrossedL && (
                        <>
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={6.2}
                            fill="none"
                            stroke={history.seriesByPoint[lId].color}
                            strokeWidth={1.1 + 0.3 * clampedGlow}
                            filter="url(#lagrange-dial-crossing-glow)"
                            className="lagrange-svg-ring-pulse"
                          />
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={6.2}
                            fill="none"
                            stroke={history.seriesByPoint[lId].color}
                            strokeWidth={0.85 + 0.2 * clampedGlow}
                            filter="url(#lagrange-dial-crossing-glow)"
                            className="lagrange-svg-ring-pulse-delayed"
                          />
                        </>
                      )}
                      {isActiveL && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={4.8}
                          fill="none"
                          stroke={history.seriesByPoint[lId].color}
                          strokeWidth={1.1}
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActiveL || isCrossedL ? 2.2 : 1.3}
                        fill={history.seriesByPoint[lId].color}
                        fillOpacity={isActiveL || isCrossedL ? 1 : 0.55}
                        filter={isCrossedL ? 'url(#lagrange-dial-crossing-glow)' : undefined}
                      />
                    </g>
                  );
                })}

                {/* Planetary positions at inspected epoch */}
                {activeSnapshot.planets.map((p) => {
                  const pt = polarToXY(p.longitudeDeg, p.dialRadius);
                  const isDom = p.id === activeSample.dominantPerturberId;
                  return (
                    <g key={`planet-${p.id}`}>
                      {isDom && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={5.2}
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth={1}
                          strokeDasharray="2,1.5"
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={p.isTarget ? 3.5 : isDom ? 3.1 : 2.1}
                        fill={p.color}
                        stroke={p.isTarget || isDom ? '#ffffff' : '#0a0f1c'}
                        strokeWidth={p.isTarget || isDom ? 0.9 : 0.6}
                      />
                    </g>
                  );
                })}

                {/* Corner epoch label inside dial */}
                <text
                  x={5}
                  y={11}
                  fill="#94a3b8"
                  fontSize={11}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {selectedPointId}
                </text>
              </svg>
            </div>

            {/* Right: Correlated Planetary Alignment Telemetry */}
            <div className="min-w-0 flex-1 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono-tabular font-semibold text-white whitespace-nowrap">
                  {formatOrbitOffset(activeSnapshot.orbitOffset)}
                </span>
                <span className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  {activeSnapshot.orbitalPhaseLabel} · {activeSnapshot.targetRadiusAU.toFixed(3)} AU
                </span>
              </div>

              <div className="font-mono-tabular text-caption-2 text-slate-300 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">
                    {selectedPointId} Shift ({effectiveSignalMode === 'nbody' ? 'N-Body' : 'Total'})
                  </span>
                  <span style={{ color: activeSeries.color }} className="font-semibold">
                    {formatPotentialShiftPpm(activeDeltaPpm)}
                  </span>
                </div>

                {activeSample.dominantPerturberName && activeSample.dominantPerturberId ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Top Perturber</span>
                    <button
                      type="button"
                      onClick={() => onSelectBody(activeSample.dominantPerturberId!)}
                      title={`Focus ${activeSample.dominantPerturberName} in 3D orrery`}
                      className="text-amber-200 hover:text-amber-100 underline underline-offset-2 truncate cursor-pointer"
                    >
                      {shortPlanetLabel(activeSample.dominantPerturberName)} ·{' '}
                      {activeSample.dominantPerturberDistAU?.toFixed(2)} AU (Δλ{' '}
                      {activeSample.dominantPerturberAngleDeg !== null
                        ? `${activeSample.dominantPerturberAngleDeg >= 0 ? '+' : '−'}${Math.abs(activeSample.dominantPerturberAngleDeg).toFixed(0)}°`
                        : '—'}
                      )
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Driver</span>
                    <span className="text-slate-300">
                      Eccentricity (e = {history.targetEccentricity.toFixed(3)})
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">100-Orb RMS</span>
                  <span className="text-slate-300">
                    {formatPotentialShiftPpm(
                      effectiveSignalMode === 'nbody'
                        ? activeSeries.rmsNbodyPpm
                        : activeSeries.rmsTotalPpm
                    ).replace(/^\+/, '±')}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={handleSeekPeakDip}
                  title={`Jump 3D simulation to the strongest ${selectedPointId} stability perturbation in the last ${history.orbitSpan} orbits`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-400/50 bg-cyan-500/15 hover:bg-cyan-500/25 text-caption-2 font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crosshair className="w-3 h-3" aria-hidden="true" />
                  <span>Seek Peak Dip</span>
                </button>

                {returnEpochDays !== null ? (
                  <button
                    type="button"
                    onClick={handleReturnLive}
                    title="Return simulation clock to live epoch before inspection"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-caption-2 font-medium text-amber-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Return Live</span>
                  </button>
                ) : !lagrangePointsVisible ? (
                  <button
                    type="button"
                    onClick={onEnableLagrangePoints}
                    title="Display 3D L1–L5 markers in the orrery"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-caption-2 font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Show 3D L1–L5</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenPotentialSurface(selectedPointId)}
                    title={`Open D3 3D potential well surface for ${selectedPointId}`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-caption-2 font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Mountain className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    <span>Well Surface</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
