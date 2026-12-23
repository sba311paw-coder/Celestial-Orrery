import React, { useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { CelestialBodyData } from '../data/systems';
import {
  buildD3TransitLightCurveGeometry,
  evaluateTransitFluxAtPhase,
  formatTransitDepth,
  formatTransitHourOffset,
  formatTransitPeriodCompact,
} from '../data/transitLightCurve';

interface MiniTransitLightCurveProps {
  planet: CelestialBodyData;
  star: CelestialBodyData;
}

const CHART_WIDTH = 264;
const CHART_HEIGHT = 104;

export const MiniTransitLightCurve: React.FC<MiniTransitLightCurveProps> = ({
  planet,
  star,
}) => {
  const [scrubHours, setScrubHours] = useState<number | null>(null);

  const geom = useMemo(
    () => buildD3TransitLightCurveGeometry(planet, star, CHART_WIDTH, CHART_HEIGHT),
    [planet, star]
  );

  const gradientId = `moon-panel-transit-grad-${planet.id}`;
  const halfDurationHr = Math.max(0.125, geom.curve.durationHours / 2);

  const scrubPoint = useMemo(() => {
    if (scrubHours === null) return null;
    const phaseNorm = scrubHours / halfDurationHr;
    const flux = evaluateTransitFluxAtPhase(
      phaseNorm,
      geom.curve.radiusRatio,
      geom.curve.impactParam
    );
    const dip = Math.max(0, 1 - flux);
    return {
      offsetHours: scrubHours,
      flux,
      dip,
      x: geom.hoursToX(scrubHours),
      y: geom.fluxToY(flux),
    };
  }, [geom, halfDurationHr, scrubHours]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * CHART_WIDTH;
    setScrubHours(geom.invertXToHours(svgX));
  };

  const formattedMinFlux =
    geom.curve.depthFraction >= 0.001
      ? geom.curve.minFlux.toFixed(4)
      : geom.curve.minFlux.toFixed(5);

  return (
    <div className="rounded-lg border border-slate-800/80 bg-[#060a14]/90 px-2.5 py-2 space-y-1.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 text-caption-2">
        <span className="flex items-center gap-1 text-sky-300 font-medium uppercase tracking-wider truncate">
          <Activity className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Transit Light Curve</span>
        </span>
        <span className="font-mono-tabular text-amber-300 font-semibold whitespace-nowrap shrink-0">
          {scrubPoint
            ? scrubPoint.dip > 1e-7
              ? `${formatTransitHourOffset(scrubPoint.offsetHours)} · ${formatTransitDepth(scrubPoint.dip)}`
              : `${formatTransitHourOffset(scrubPoint.offsetHours)} · Baseline`
            : geom.curve.depthLabel}
        </span>
      </div>

      {/* D3 Mini Photometry SVG */}
      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        className="w-full h-auto block select-none cursor-crosshair"
        role="img"
        aria-label={`Predicted transit light curve for ${planet.name} crossing ${star.name}: peak brightness dip ${geom.curve.depthLabel}, transit duration ${geom.curve.durationLabel}, orbital period ${formatTransitPeriodCompact(geom.orbitalPeriodDays)}`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setScrubHours(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.06" />
          </linearGradient>
        </defs>

        {/* T1..T4 Transit Duration Band */}
        <rect
          x={geom.ingressX}
          y={geom.margin.top}
          width={Math.max(1, geom.egressX - geom.ingressX)}
          height={CHART_HEIGHT - geom.margin.top - geom.margin.bottom}
          fill="rgba(56, 189, 248, 0.06)"
        />

        {/* T1 / Mid / T4 Vertical Contact Guides */}
        {[geom.ingressX, geom.midX, geom.egressX].map((vx, i) => (
          <line
            key={`guide-${i}`}
            x1={vx}
            x2={vx}
            y1={geom.margin.top}
            y2={CHART_HEIGHT - geom.margin.bottom}
            stroke={i === 1 ? 'rgba(251, 191, 36, 0.22)' : 'rgba(148, 163, 184, 0.18)'}
            strokeDasharray="2 2.5"
            strokeWidth={0.9}
          />
        ))}

        {/* Baseline 1.000 & Minimum Dip Horizontal Reference Lines */}
        <line
          x1={geom.margin.left}
          x2={CHART_WIDTH - geom.margin.right}
          y1={geom.baselineY}
          y2={geom.baselineY}
          stroke="rgba(148, 163, 184, 0.26)"
          strokeDasharray="2 3"
          strokeWidth={0.9}
        />
        <line
          x1={geom.margin.left}
          x2={CHART_WIDTH - geom.margin.right}
          y1={geom.dipFloorY}
          y2={geom.dipFloorY}
          stroke="rgba(251, 191, 36, 0.2)"
          strokeDasharray="2 3"
          strokeWidth={0.85}
        />

        {/* Y-Axis Flux Labels */}
        <text
          x={geom.margin.left - 4}
          y={geom.baselineY + 3}
          textAnchor="end"
          fill="#94a3b8"
          fontSize={11}
          className="font-mono-tabular"
        >
          1.00
        </text>
        <text
          x={geom.margin.left - 4}
          y={geom.dipFloorY + 3}
          textAnchor="end"
          fill="#fbbf24"
          fontSize={11}
          className="font-mono-tabular"
        >
          {formattedMinFlux}
        </text>

        {/* D3 Shaded Dip Area */}
        <path d={geom.dipAreaPath} fill={`url(#${gradientId})`} />

        {/* D3 Limb-Darkened Photometric Curve */}
        <path
          d={geom.linePath}
          fill="none"
          stroke="#38bdf8"
          strokeWidth={1.65}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Mid-Transit Peak Dip Marker (when not scrubbing) */}
        {!scrubPoint && (
          <circle
            cx={geom.midX}
            cy={geom.dipFloorY}
            r={2.5}
            fill="#fbbf24"
            stroke="#060a14"
            strokeWidth={1}
          />
        )}

        {/* Interactive Scrub Crosshair & Flux Dot */}
        {scrubPoint && (
          <g className="pointer-events-none">
            <line
              x1={scrubPoint.x}
              x2={scrubPoint.x}
              y1={geom.margin.top}
              y2={CHART_HEIGHT - geom.margin.bottom}
              stroke="rgba(226, 232, 240, 0.45)"
              strokeWidth={1}
            />
            <circle
              cx={scrubPoint.x}
              cy={scrubPoint.y}
              r={3}
              fill={scrubPoint.dip > 1e-7 ? '#fbbf24' : '#38bdf8'}
              stroke="#ffffff"
              strokeWidth={1}
            />
          </g>
        )}

        {/* X-Axis Time Offset Ticks (T1, Mid, T4) */}
        {geom.xTicks.map((tick) => (
          <text
            key={tick.label}
            x={tick.x}
            y={CHART_HEIGHT - 5}
            textAnchor="middle"
            fill={tick.offsetHours === 0 ? '#cbd5e1' : '#64748b'}
            fontSize={11}
            className="font-mono-tabular"
          >
            {tick.label}
          </text>
        ))}
      </svg>

      {/* Period, Duration & Duty Cycle Strip */}
      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-800/75 text-caption-2 font-mono-tabular">
        <div>
          <div className="text-caption-2 font-sans text-slate-400">Period</div>
          <div className="text-slate-200 font-medium">
            {formatTransitPeriodCompact(geom.orbitalPeriodDays)}
          </div>
        </div>
        <div className="text-center">
          <div className="text-caption-2 font-sans text-slate-400">Duration T₁₄</div>
          <div className="text-sky-300 font-medium">{geom.curve.durationLabel}</div>
        </div>
        <div className="text-right">
          <div className="text-caption-2 font-sans text-slate-400">Transit %</div>
          <div className="text-slate-300">
            {geom.dutyCyclePercent < 0.01
              ? `${(geom.dutyCyclePercent * 100).toFixed(2)}‱`
              : `${geom.dutyCyclePercent.toFixed(2)}%`}
          </div>
        </div>
      </div>
    </div>
  );
};
