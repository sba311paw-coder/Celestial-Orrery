import React, { useMemo, useState } from 'react';
import { withKey } from '../native/keyHints';
import * as d3 from 'd3';
import { BarChart3, ChevronDown, ChevronUp, X } from 'lucide-react';
import {
  buildPeriodHistogramData,
  computeHarmonicReferenceLines,
  formatPeriodCompact,
  PeriodHarmonicLink,
  PeriodHistogramEntry,
  PeriodHistogramScale,
  PeriodHistogramScope,
} from '../data/periodHistogram';
import { StarSystemData } from '../data/systems';
import { useHudContainer } from './HudContainerContext';

interface PeriodHistogramOverlayProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  focusedMoonId: string | null;
  onSelectBody: (bodyId: string | null) => void;
  onSelectMoon: (bodyId: string, moonId: string) => void;
  onClose: () => void;
}

const CHART_WIDTH = 420;
const CHART_HEIGHT = 248;

export const PeriodHistogramOverlay: React.FC<PeriodHistogramOverlayProps> = ({
  system,
  focusedBodyId,
  focusedMoonId,
  onSelectBody,
  onSelectMoon,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [scaleMode, setScaleMode] = useState<PeriodHistogramScale>('log');
  const [scope, setScope] = useState<PeriodHistogramScope>('planets');
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const effectiveCollapsed = inSheet ? false : collapsed;
  const [hoveredEntryId, setHoveredEntryId] = useState<string | null>(null);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);

  const focusedEntryId = useMemo(() => {
    if (focusedBodyId && focusedMoonId) {
      return `${focusedBodyId}:${focusedMoonId}`;
    }
    return focusedBodyId;
  }, [focusedBodyId, focusedMoonId]);

  const effectiveScope: PeriodHistogramScope = useMemo(() => {
    const hasMoons = system.planets.some((p) => (p.moons?.length ?? 0) > 0);
    return hasMoons ? scope : 'planets';
  }, [system, scope]);

  const activeReferenceId = hoveredEntryId ?? focusedEntryId;

  const histogramData = useMemo(
    () => buildPeriodHistogramData(system, effectiveScope, activeReferenceId, 2.5),
    [system, effectiveScope, activeReferenceId]
  );

  const { entries, harmonicLinks, referenceEntry, minPeriodDays, maxPeriodDays, hasMoons } =
    histogramData;

  const denseLayout = entries.length > 10;
  const maxLane = harmonicLinks.reduce((acc, l) => Math.max(acc, l.lane), -1);
  const bracketAreaHeight = maxLane >= 0 ? Math.min(54, (maxLane + 1) * 16 + 10) : 14;

  const margin = useMemo(
    () => ({
      top: 10 + bracketAreaHeight,
      right: 44,
      bottom: denseLayout ? 48 : 42,
      left: 44,
    }),
    [bracketAreaHeight, denseLayout]
  );

  const innerWidth = CHART_WIDTH - margin.left - margin.right;
  const innerHeight = CHART_HEIGHT - margin.top - margin.bottom;

  const xScale = useMemo(
    () =>
      d3
        .scaleBand<string>()
        .domain(entries.map((e) => e.id))
        .range([0, innerWidth])
        .padding(denseLayout ? 0.2 : 0.28),
    [entries, innerWidth, denseLayout]
  );

  const yDomain = useMemo((): [number, number] => {
    if (entries.length === 0) return [1, 100];
    if (scaleMode === 'log') {
      const low = Math.max(0.1, minPeriodDays * 0.55);
      const high = Math.max(low * 4, maxPeriodDays * 1.45);
      return [low, high];
    }
    return [0, Math.max(1, maxPeriodDays * 1.12)];
  }, [entries.length, minPeriodDays, maxPeriodDays, scaleMode]);

  const yScale = useMemo(() => {
    if (scaleMode === 'log') {
      return d3.scaleLog().domain(yDomain).range([innerHeight, 0]);
    }
    return d3.scaleLinear().domain(yDomain).range([innerHeight, 0]);
  }, [scaleMode, yDomain, innerHeight]);

  const yTicks = useMemo(() => {
    if (scaleMode === 'log') {
      const [lo, hi] = yDomain;
      const candidates = [0.25, 0.5, 1, 2, 5, 10, 30, 100, 365.25, 1000, 3652.5, 10000, 36525, 100000];
      const inRange = candidates.filter((v) => v >= lo * 0.99 && v <= hi * 1.01);
      if (inRange.length >= 2) {
        // Thin out to at most 5 well-spaced ticks
        if (inRange.length <= 5) return inRange;
        const step = Math.ceil(inRange.length / 5);
        return inRange.filter((_, idx) => idx % step === 0 || idx === inRange.length - 1);
      }
      return yScale.ticks(4);
    }
    return yScale.ticks(4).filter((v) => v >= 0);
  }, [scaleMode, yDomain, yScale]);

  const harmonicRefLines = useMemo(() => {
    if (!referenceEntry) return [];
    const lines = computeHarmonicReferenceLines(
      referenceEntry.periodDays,
      Math.max(yDomain[0], 0.05),
      yDomain[1]
    );
    // Filter out lines that would visually collide within 11px vertically
    const placedY: number[] = [];
    const prioritized = [...lines].sort((a, b) => {
      if (a.isReference !== b.isReference) return a.isReference ? -1 : 1;
      const score = (m: number) => (m === 2 || m === 1.5 || m === 0.5 ? 0 : 1);
      return score(a.multiplier) - score(b.multiplier);
    });
    const accepted = prioritized.filter((line) => {
      const y = yScale(line.periodDays);
      if (!Number.isFinite(y) || y < 2 || y > innerHeight - 2) return false;
      if (placedY.some((py) => Math.abs(py - y) < 12)) return false;
      placedY.push(y);
      return true;
    });
    return accepted;
  }, [referenceEntry, yDomain, yScale, innerHeight]);

  const hoveredLink: PeriodHarmonicLink | null = useMemo(
    () => harmonicLinks.find((l) => l.id === hoveredLinkId) ?? null,
    [harmonicLinks, hoveredLinkId]
  );

  const inspectedEntry: PeriodHistogramEntry | null = useMemo(() => {
    if (hoveredEntryId) return entries.find((e) => e.id === hoveredEntryId) ?? null;
    if (focusedEntryId) return entries.find((e) => e.id === focusedEntryId) ?? null;
    return entries[0] ?? null;
  }, [entries, hoveredEntryId, focusedEntryId]);

  const handleSelectEntry = (entry: PeriodHistogramEntry) => {
    if (entry.kind === 'moon' && entry.moonId) {
      onSelectMoon(entry.bodyId, entry.moonId);
    } else {
      onSelectBody(entry.bodyId);
    }
  };

  return (
    <aside
      aria-label="Orbital Period Histogram"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(348px,100%)] sm:w-[440px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-slate-800/90 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/80 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Period Histogram
            </h2>
            <span className="font-mono-tabular text-caption-2 text-slate-400 whitespace-nowrap">
              · {entries.length} {entries.length === 1 ? 'body' : 'bodies'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">
            {system.shortLabel} relative orbital periods &amp; harmonic ratios
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Scale mode: Log / Linear */}
          <div
            role="group"
            aria-label="Histogram vertical scale"
            className="flex items-center gap-0.5 p-0.5 rounded-md border border-slate-800 bg-[#060912]"
          >
            <button
              type="button"
              onClick={() => setScaleMode('log')}
              aria-pressed={scaleMode === 'log'}
              title="Logarithmic scale — equal vertical steps represent equal harmonic period ratios"
              className={`px-1.5 py-0.5 rounded text-caption-2 font-medium transition-colors cursor-pointer ${
                scaleMode === 'log'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              Log
            </button>
            <button
              type="button"
              onClick={() => setScaleMode('linear')}
              aria-pressed={scaleMode === 'linear'}
              title="Linear orbital period scale"
              className={`px-1.5 py-0.5 rounded text-caption-2 font-medium transition-colors cursor-pointer ${
                scaleMode === 'linear'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              Lin
            </button>
          </div>

          {hasMoons && (
            <button
              type="button"
              onClick={() =>
                setScope((prev) => (prev === 'planets' ? 'all-bodies' : 'planets'))
              }
              aria-pressed={effectiveScope === 'all-bodies'}
              title="Include planetary moons to inspect satellite Laplace harmonics (e.g. Io–Europa–Ganymede 1:2:4)"
              className={`px-1.5 py-1 rounded-md text-caption-2 font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                effectiveScope === 'all-bodies'
                  ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                  : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              +Moons
            </button>
          )}

          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand Period Histogram' : 'Collapse Period Histogram'}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              {effectiveCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Period Histogram"
            title={withKey('Hide Period Histogram', 'Shift+P')}
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`p-3 space-y-2.5 ${inSheet ? '' : 'overflow-y-auto orrery-scroll min-h-0 flex-1'}`}>
          {entries.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No orbiting bodies available in this system.
            </p>
          ) : (
            <>
              {/* D3 SVG Period Histogram */}
              <div className="rounded-lg border border-slate-800/80 bg-[#060912] px-1.5 pt-1.5 pb-1">
                <svg
                  viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                  className="w-full h-auto block select-none"
                  role="img"
                  aria-label={`Orbital period histogram for ${system.name}`}
                >
                  <defs>
                    {entries.map((entry) => (
                      <linearGradient
                        key={`grad-${entry.id}`}
                        id={`ph-bar-${entry.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop offset="0%" stopColor={entry.swatchColor} stopOpacity={0.95} />
                        <stop offset="100%" stopColor={entry.swatchColor} stopOpacity={0.32} />
                      </linearGradient>
                    ))}
                  </defs>

                  <g transform={`translate(${margin.left}, ${margin.top})`}>
                    {/* Horizontal Y-axis period gridlines & tick labels */}
                    {yTicks.map((tickVal) => {
                      const y = yScale(tickVal);
                      if (!Number.isFinite(y) || y < -2 || y > innerHeight + 2) return null;
                      return (
                        <g key={`ytick-${tickVal}`} transform={`translate(0, ${y})`}>
                          <line
                            x1={0}
                            x2={innerWidth}
                            stroke="#1e293b"
                            strokeWidth={1}
                            strokeOpacity={0.7}
                          />
                          <text
                            x={-6}
                            y={3}
                            textAnchor="end"
                            fill="#94a3b8"
                            fontSize={11}
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            {tickVal === 0 ? '0' : formatPeriodCompact(tickVal)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Harmonic multiple reference lines relative to active reference body */}
                    {harmonicRefLines.map((line) => {
                      const y = yScale(line.periodDays);
                      return (
                        <g key={`href-${line.id}`} transform={`translate(0, ${y})`}>
                          <line
                            x1={0}
                            x2={innerWidth}
                            stroke={line.cssHex}
                            strokeWidth={line.isReference ? 1.15 : 0.9}
                            strokeDasharray={line.isReference ? '3,2' : '2,3'}
                            strokeOpacity={line.isReference ? 0.65 : 0.42}
                          />
                          <text
                            x={innerWidth + 4}
                            y={3}
                            textAnchor="start"
                            fill={line.cssHex}
                            fillOpacity={line.isReference ? 0.95 : 0.78}
                            fontSize={11}
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            {line.label}
                          </text>
                        </g>
                      );
                    })}

                    {/* Baseline axis */}
                    <line
                      x1={0}
                      x2={innerWidth}
                      y1={innerHeight}
                      y2={innerHeight}
                      stroke="#334155"
                      strokeWidth={1}
                    />

                    {/* Histogram bars */}
                    {entries.map((entry) => {
                      const x = xScale(entry.id) ?? 0;
                      const barW = Math.max(4, xScale.bandwidth());
                      const rawY = yScale(entry.periodDays);
                      const clampedY = Math.max(0, Math.min(innerHeight - 3, rawY));
                      const barH = Math.max(3, innerHeight - clampedY);

                      const isFocused = focusedEntryId === entry.id;
                      const isHovered = hoveredEntryId === entry.id;
                      const isLinkedHighlight =
                        hoveredLink !== null &&
                        (hoveredLink.innerId === entry.id || hoveredLink.outerId === entry.id);
                      const isDimmed =
                        (hoveredLink !== null && !isLinkedHighlight) ||
                        (hoveredEntryId !== null && !isHovered && !isFocused);

                      const gradId = `ph-bar-${entry.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

                      return (
                        <g
                          key={entry.id}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredEntryId(entry.id)}
                          onMouseLeave={() => setHoveredEntryId(null)}
                          onClick={() => handleSelectEntry(entry)}
                        >
                          {/* Invisible hit target covering full column height */}
                          <rect
                            x={x - 2}
                            y={0}
                            width={barW + 4}
                            height={innerHeight + 22}
                            fill="transparent"
                          />
                          {/* Bar fill */}
                          <rect
                            x={x}
                            y={clampedY}
                            width={barW}
                            height={barH}
                            rx={2}
                            fill={`url(#${gradId})`}
                            fillOpacity={isDimmed ? 0.35 : 1}
                            stroke={
                              isFocused || isHovered || isLinkedHighlight
                                ? '#ffffff'
                                : entry.isHabitableZone
                                  ? '#34d399'
                                  : entry.swatchColor
                            }
                            strokeWidth={
                              isFocused || isHovered || isLinkedHighlight ? 1.4 : 0.75
                            }
                            strokeOpacity={isDimmed ? 0.35 : 0.9}
                          />
                          {/* Bright specular cap */}
                          <line
                            x1={x + 1}
                            x2={x + barW - 1}
                            y1={clampedY + 0.75}
                            y2={clampedY + 0.75}
                            stroke="#ffffff"
                            strokeOpacity={isDimmed ? 0.2 : 0.65}
                            strokeWidth={1.2}
                          />
                          {/* Habitable zone emerald baseline pip */}
                          {entry.isHabitableZone && (
                            <rect
                              x={x + barW * 0.25}
                              y={innerHeight + 1.5}
                              width={barW * 0.5}
                              height={2}
                              rx={1}
                              fill="#34d399"
                            />
                          )}
                          {/* Body short name label */}
                          {denseLayout ? (
                            <text
                              x={x + barW / 2}
                              y={innerHeight + 12}
                              textAnchor="end"
                              transform={`rotate(-40, ${x + barW / 2}, ${innerHeight + 12})`}
                              fill={
                                isFocused || isHovered
                                  ? '#f8fafc'
                                  : entry.kind === 'moon'
                                    ? '#94a3b8'
                                    : '#cbd5e1'
                              }
                              fontSize={11}
                              fontWeight={isFocused ? 600 : 400}
                            >
                              {entry.shortName}
                            </text>
                          ) : (
                            <text
                              x={x + barW / 2}
                              y={innerHeight + 14}
                              textAnchor="middle"
                              fill={isFocused || isHovered ? '#f8fafc' : '#cbd5e1'}
                              fontSize={11}
                              fontWeight={isFocused ? 600 : 500}
                            >
                              {entry.shortName}
                            </text>
                          )}
                        </g>
                      );
                    })}

                    {/* Adjacent period ratio strip (compact systems) */}
                    {!denseLayout &&
                      entries.map((entry, idx) => {
                        if (idx === 0 || entry.adjacentRatioFromPrev === null) return null;
                        const prev = entries[idx - 1];
                        const x1 = (xScale(prev.id) ?? 0) + xScale.bandwidth() / 2;
                        const x2 = (xScale(entry.id) ?? 0) + xScale.bandwidth() / 2;
                        const midX = (x1 + x2) / 2;
                        const isHarmonic = entry.adjacentHarmonicLabel !== null;
                        return (
                          <text
                            key={`adj-${entry.id}`}
                            x={midX}
                            y={innerHeight + 29}
                            textAnchor="middle"
                            fill={isHarmonic ? entry.adjacentHarmonicColor ?? '#34d399' : '#64748b'}
                            fontSize={11}
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                            fontWeight={isHarmonic ? 600 : 400}
                          >
                            {isHarmonic
                              ? entry.adjacentHarmonicLabel
                              : `${entry.adjacentRatioFromPrev.toFixed(1)}×`}
                          </text>
                        );
                      })}

                    {/* Harmonic resonance bracket arches above the chart */}
                    {harmonicLinks.map((link) => {
                      const innerEntry = entries[link.innerIndex];
                      const outerEntry = entries[link.outerIndex];
                      if (!innerEntry || !outerEntry) return null;
                      const x1 = (xScale(innerEntry.id) ?? 0) + xScale.bandwidth() / 2;
                      const x2 = (xScale(outerEntry.id) ?? 0) + xScale.bandwidth() / 2;
                      const yLane = -10 - link.lane * 15;
                      const midX = (x1 + x2) / 2;
                      const isActive = hoveredLinkId === link.id;
                      const isDimmed = hoveredLinkId !== null && !isActive;

                      return (
                        <g
                          key={link.id}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredLinkId(link.id)}
                          onMouseLeave={() => setHoveredLinkId(null)}
                          onClick={() => handleSelectEntry(outerEntry)}
                        >
                          <path
                            d={`M ${x1} ${yLane + 5} L ${x1} ${yLane} L ${x2} ${yLane} L ${x2} ${yLane + 5}`}
                            fill="none"
                            stroke={link.cssHex}
                            strokeWidth={isActive ? 1.8 : 1.15}
                            strokeOpacity={isDimmed ? 0.22 : 0.9}
                          />
                          <rect
                            x={midX - 13}
                            y={yLane - 6}
                            width={26}
                            height={11}
                            rx={3}
                            fill="#060912"
                            fillOpacity={0.94}
                            stroke={link.cssHex}
                            strokeWidth={isActive ? 1.1 : 0.7}
                            strokeOpacity={isDimmed ? 0.25 : 0.85}
                          />
                          <text
                            x={midX}
                            y={yLane + 2.5}
                            textAnchor="middle"
                            fill={link.cssHex}
                            fillOpacity={isDimmed ? 0.3 : 1}
                            fontSize={11}
                            fontWeight={600}
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            {link.ratioLabel}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </div>

              {/* Active Inspector Strip (Hovered Harmonic Link OR Active/Focused Body) */}
              <div className="rounded-lg border border-slate-800/80 bg-slate-900/55 px-3 py-2 text-[11px]">
                {hoveredLink ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-medium text-white">
                        {hoveredLink.innerName} ↔ {hoveredLink.outerName}
                      </span>
                      <span className="text-slate-400 ml-1.5">
                        ({hoveredLink.kind === 'moon-pair' ? 'satellite lock' : 'orbital harmonic'})
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                      <span className="font-semibold" style={{ color: hoveredLink.cssHex }}>
                        {hoveredLink.ratioLabel}
                      </span>
                      <span className="text-slate-300">{hoveredLink.actualRatio.toFixed(3)}×</span>
                      <span className="text-slate-400">Δ{hoveredLink.deviationPct.toFixed(1)}%</span>
                    </div>
                  </div>
                ) : inspectedEntry ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: inspectedEntry.swatchColor }}
                      />
                      <span className="font-medium text-white truncate">
                        {inspectedEntry.name}
                      </span>
                      {inspectedEntry.parentName && (
                        <span className="text-caption-2 text-slate-400 truncate">
                          ({inspectedEntry.parentName}
                          {inspectedEntry.isRetrograde ? ' · Retrograde' : ''})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                      <span className="text-cyan-300 font-medium">
                        {formatPeriodCompact(inspectedEntry.periodDays)}
                      </span>
                      <span className="text-slate-400">
                        {inspectedEntry.relativeToMin.toFixed(2)}× P₁
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Detected Harmonic Ratios Ledger */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-caption-2 text-slate-400">
                  <span>Detected Harmonics (≤2.5% tolerance)</span>
                  <span className="font-mono-tabular text-slate-400">
                    Ref: {referenceEntry?.shortName ?? '—'}
                  </span>
                </div>
                {harmonicLinks.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    No tight low-order mean-motion ratios detected in this view. Hover any bar to
                    compare harmonic reference multiples.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {harmonicLinks.map((link) => {
                      const isActive = hoveredLinkId === link.id;
                      const outerEntry = entries[link.outerIndex];
                      return (
                        <button
                          key={`chip-${link.id}`}
                          type="button"
                          onMouseEnter={() => setHoveredLinkId(link.id)}
                          onMouseLeave={() => setHoveredLinkId(null)}
                          onClick={() => outerEntry && handleSelectEntry(outerEntry)}
                          title={`${link.innerName} to ${link.outerName}: actual ratio ${link.actualRatio.toFixed(3)}× (${link.deviationPct.toFixed(2)}% from ${link.ratioLabel})`}
                          className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-caption-2 font-mono-tabular transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-slate-800 border-slate-500 text-white'
                              : 'bg-slate-900/70 border-slate-800/90 text-slate-300 hover:border-slate-700 hover:text-white'
                          }`}
                        >
                          <span className="text-slate-300">
                            {link.innerName}:{link.outerName}
                          </span>
                          <span className="font-semibold" style={{ color: link.cssHex }}>
                            {link.ratioLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
