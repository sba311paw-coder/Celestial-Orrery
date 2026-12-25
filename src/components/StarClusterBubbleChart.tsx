import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import {
  formatLightYears,
  SpectralClassKey,
  StarClusterNode,
  StarClusterSpectralFilter,
} from '../data/starClusterCatalog';
import {
  buildStarClusterChartDataset,
  computeClassPackLayout,
  computeHRBubbleLayout,
  formatSolarLuminosity,
  SPECTRAL_CLASS_META,
  SPECTRAL_CLASS_SEQUENCE,
} from '../data/starClusterChart';

type BubbleChartMode = 'hr' | 'pack';

interface StarClusterBubbleChartProps {
  originSystemName: string;
  allNodes: StarClusterNode[];
  filteredNodes: StarClusterNode[];
  selectedStarId: string | null;
  activeSpectralFilter: StarClusterSpectralFilter;
  onChangeSpectralFilter: (next: StarClusterSpectralFilter) => void;
  onSelectStar: (starId: string | null) => void;
  onAimAtStar: (starId: string) => void;
}

const CHART_WIDTH = 328;
const CHART_HEIGHT = 178;

export const StarClusterBubbleChart: React.FC<StarClusterBubbleChartProps> = ({
  originSystemName,
  allNodes,
  filteredNodes,
  selectedStarId,
  activeSpectralFilter,
  onChangeSpectralFilter,
  onSelectStar,
  onAimAtStar,
}) => {
  const [mode, setMode] = useState<BubbleChartMode>('hr');
  const [collapsed, setCollapsed] = useState(false);
  const [hoveredStarId, setHoveredStarId] = useState<string | null>(null);

  const dataset = useMemo(
    () => buildStarClusterChartDataset(allNodes, filteredNodes),
    [allNodes, filteredNodes]
  );

  const hrLayout = useMemo(
    () => computeHRBubbleLayout(dataset, CHART_WIDTH, CHART_HEIGHT),
    [dataset]
  );

  const packLayout = useMemo(
    () => (mode === 'pack' ? computeClassPackLayout(dataset, CHART_WIDTH, CHART_HEIGHT) : null),
    [dataset, mode]
  );

  const inspectedNode = useMemo(() => {
    if (hoveredStarId) {
      const hovered = dataset.nodes.find((n) => n.star.id === hoveredStarId);
      if (hovered) return hovered;
    }
    if (selectedStarId) {
      const selected = dataset.nodes.find((n) => n.star.id === selectedStarId);
      if (selected) return selected;
    }
    return dataset.originNode ?? dataset.nodes[0] ?? null;
  }, [dataset.nodes, dataset.originNode, hoveredStarId, selectedStarId]);

  const handleBubbleActivate = (node: StarClusterNode) => {
    if (node.isCurrentOrigin) {
      onSelectStar(null);
      return;
    }
    onSelectStar(node.star.id);
    onAimAtStar(node.star.id);
  };

  const handleClassClick = (spectralClass: SpectralClassKey) => {
    const group = SPECTRAL_CLASS_META[spectralClass].filterGroup;
    onChangeSpectralFilter(activeSpectralFilter === group ? 'all' : group);
  };

  return (
    <section
      aria-label="Star spectral class and luminosity bubble chart"
      className="px-3.5 py-2.5 border-b border-slate-800/85 bg-[#060a14] shrink-0"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-100 group-hover:text-white truncate">
              Spectral &amp; Luminosity
            </div>
            <div className="text-caption-2 text-slate-400 font-mono-tabular truncate">
              {originSystemName} · {dataset.nodes.length} stars
            </div>
          </div>
          {collapsed ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 shrink-0" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 shrink-0" />
          )}
        </button>

        {!collapsed && (
          <div
            role="group"
            aria-label="Bubble chart view mode"
            className="flex items-center gap-0.5 p-0.5 rounded-md border border-slate-800 bg-[#0a0f1c] shrink-0"
          >
            <button
              type="button"
              aria-pressed={mode === 'hr'}
              onClick={() => setMode('hr')}
              className={`px-2 py-0.5 rounded text-caption-2 font-medium transition-colors cursor-pointer ${
                mode === 'hr'
                  ? 'bg-indigo-500/25 text-indigo-100 border border-indigo-400/50'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              H-R Plot
            </button>
            <button
              type="button"
              aria-pressed={mode === 'pack'}
              onClick={() => setMode('pack')}
              className={`px-2 py-0.5 rounded text-caption-2 font-medium transition-colors cursor-pointer ${
                mode === 'pack'
                  ? 'bg-indigo-500/25 text-indigo-100 border border-indigo-400/50'
                  : 'text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              Class Pack
            </button>
          </div>
        )}
      </div>

      {!collapsed && (
        <div className="mt-2 space-y-2">
          {/* D3 Bubble Chart Canvas */}
          <div className="rounded-lg border border-slate-800/90 bg-[#040711] overflow-hidden">
            <svg
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label={
                mode === 'hr'
                  ? `D3 Hertzsprung-Russell bubble chart showing spectral class and luminosity distribution for ${originSystemName}`
                  : `D3 packed bubble chart grouping stars by spectral class and luminosity for ${originSystemName}`
              }
              onMouseLeave={() => setHoveredStarId(null)}
            >
              {mode === 'hr' ? (
                <g>
                  {/* Vertical Spectral Class Guide Lines */}
                  {SPECTRAL_CLASS_SEQUENCE.map((key) => {
                    const x = hrLayout.xPositions[key];
                    const bucket = dataset.buckets.find((b) => b.spectralClass === key);
                    const hasStars = (bucket?.count ?? 0) > 0;
                    return (
                      <g key={`col-${key}`}>
                        <line
                          x1={x}
                          x2={x}
                          y1={hrLayout.margin.top}
                          y2={CHART_HEIGHT - hrLayout.margin.bottom}
                          stroke={hasStars ? 'rgba(148,163,184,0.14)' : 'rgba(51,65,85,0.22)'}
                          strokeDasharray="2 3"
                          strokeWidth={1}
                        />
                        <text
                          x={x}
                          y={CHART_HEIGHT - 8}
                          textAnchor="middle"
                          fill={hasStars ? SPECTRAL_CLASS_META[key].colorHex : '#475569'}
                          fontSize={11}
                          fontWeight={hasStars ? 600 : 400}
                          className="font-mono-tabular"
                        >
                          {key}
                        </text>
                      </g>
                    );
                  })}

                  {/* Horizontal Log Luminosity Grid Lines & Ticks */}
                  {hrLayout.yTicks.map((tick) => (
                    <g key={`tick-${tick.value}`}>
                      <line
                        x1={hrLayout.margin.left}
                        x2={CHART_WIDTH - hrLayout.margin.right}
                        y1={tick.y}
                        y2={tick.y}
                        stroke={
                          Math.abs(tick.value - 1) < 1e-6
                            ? 'rgba(56,189,248,0.24)'
                            : 'rgba(148,163,184,0.12)'
                        }
                        strokeDasharray={Math.abs(tick.value - 1) < 1e-6 ? '3 2' : '2 3'}
                        strokeWidth={1}
                      />
                      <text
                        x={hrLayout.margin.left - 5}
                        y={tick.y + 3}
                        textAnchor="end"
                        fill={Math.abs(tick.value - 1) < 1e-6 ? '#7dd3fc' : '#64748b'}
                        fontSize={11}
                        className="font-mono-tabular"
                      >
                        {tick.label}
                      </text>
                    </g>
                  ))}

                  {/* Axis unit labels */}
                  <text
                    x={6}
                    y={10}
                    fill="#64748b"
                    fontSize={11}
                    className="font-mono-tabular"
                  >
                    L/L☉
                  </text>
                  <text
                    x={CHART_WIDTH - hrLayout.margin.right}
                    y={10}
                    textAnchor="end"
                    fill="#475569"
                    fontSize={11}
                    className="font-mono-tabular"
                  >
                    Hot → Cool
                  </text>

                  {/* H-R Star Bubbles */}
                  {hrLayout.bubbles.map((b) => {
                    const isOrigin = b.node.isCurrentOrigin;
                    const isSelected = b.node.star.id === selectedStarId;
                    const isHovered = b.node.star.id === hoveredStarId;
                    const isSim = Boolean(b.node.star.linkedSystemId) && !isOrigin;

                    return (
                      <g
                        key={b.node.star.id}
                        transform={`translate(${b.x.toFixed(2)}, ${b.y.toFixed(2)})`}
                        role="button"
                        tabIndex={0}
                        aria-label={`${b.node.star.name}, spectral type ${b.node.star.spectralType}, luminosity ${formatSolarLuminosity(b.node.star.luminositySolar)}`}
                        onMouseEnter={() => setHoveredStarId(b.node.star.id)}
                        onFocus={() => setHoveredStarId(b.node.star.id)}
                        onBlur={() => setHoveredStarId((prev) => (prev === b.node.star.id ? null : prev))}
                        onClick={() => handleBubbleActivate(b.node)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleBubbleActivate(b.node);
                          }
                        }}
                        className="cursor-pointer focus:outline-none"
                      >
                        {/* Origin targeting ring */}
                        {isOrigin && (
                          <circle
                            r={b.r + 3.4}
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth={1.35}
                            strokeDasharray="3 2"
                          />
                        )}
                        {/* Selected or Hovered focus halo */}
                        {(isSelected || isHovered) && !isOrigin && (
                          <circle
                            r={b.r + 3}
                            fill="none"
                            stroke={isSelected ? '#a5b4fc' : '#e2e8f0'}
                            strokeWidth={1.3}
                          />
                        )}
                        {/* Core star bubble */}
                        <circle
                          r={b.r}
                          fill={b.node.colorHex}
                          fillOpacity={isOrigin || isSelected || isHovered ? 0.92 : 0.72}
                          stroke={isOrigin ? '#ffffff' : isSim ? '#34d399' : b.node.colorHex}
                          strokeWidth={isOrigin ? 1.5 : isSim ? 1.2 : 0.9}
                        />
                        {/* Compact origin badge when clear */}
                        {isOrigin && (
                          <text
                            y={-b.r - 5}
                            textAnchor="middle"
                            fill="#7dd3fc"
                            fontSize={11}
                            fontWeight={600}
                            className="font-mono-tabular pointer-events-none"
                          >
                            ORIGIN
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              ) : (
                <g>
                  {/* D3 Packed Spectral Class Enclosures */}
                  {packLayout?.clusters.map((cluster) => (
                    <g
                      key={`pack-cluster-${cluster.spectralClass}`}
                      transform={`translate(${cluster.x.toFixed(2)}, ${cluster.y.toFixed(2)})`}
                    >
                      <circle
                        r={cluster.r}
                        fill={cluster.colorHex}
                        fillOpacity={0.055}
                        stroke={cluster.colorHex}
                        strokeOpacity={0.32}
                        strokeWidth={1}
                        strokeDasharray="2 2"
                      />
                      {cluster.r >= 16 && (
                        <text
                          y={-cluster.r + 9}
                          textAnchor="middle"
                          fill={cluster.colorHex}
                          fillOpacity={0.85}
                          fontSize={11}
                          fontWeight={600}
                          className="font-mono-tabular pointer-events-none"
                        >
                          {cluster.spectralClass} ({cluster.count})
                        </text>
                      )}
                    </g>
                  ))}

                  {/* D3 Packed Star Bubbles */}
                  {packLayout?.bubbles.map((b) => {
                    const isOrigin = b.node.isCurrentOrigin;
                    const isSelected = b.node.star.id === selectedStarId;
                    const isHovered = b.node.star.id === hoveredStarId;
                    const isSim = Boolean(b.node.star.linkedSystemId) && !isOrigin;

                    return (
                      <g
                        key={`pack-${b.node.star.id}`}
                        transform={`translate(${b.x.toFixed(2)}, ${b.y.toFixed(2)})`}
                        role="button"
                        tabIndex={0}
                        aria-label={`${b.node.star.name}, spectral type ${b.node.star.spectralType}, luminosity ${formatSolarLuminosity(b.node.star.luminositySolar)}`}
                        onMouseEnter={() => setHoveredStarId(b.node.star.id)}
                        onFocus={() => setHoveredStarId(b.node.star.id)}
                        onBlur={() => setHoveredStarId((prev) => (prev === b.node.star.id ? null : prev))}
                        onClick={() => handleBubbleActivate(b.node)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleBubbleActivate(b.node);
                          }
                        }}
                        className="cursor-pointer focus:outline-none"
                      >
                        {isOrigin && (
                          <circle
                            r={b.r + 2.4}
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth={1.35}
                            strokeDasharray="3 2"
                          />
                        )}
                        {(isSelected || isHovered) && !isOrigin && (
                          <circle
                            r={b.r + 2.2}
                            fill="none"
                            stroke={isSelected ? '#a5b4fc' : '#e2e8f0'}
                            strokeWidth={1.25}
                          />
                        )}
                        <circle
                          r={b.r}
                          fill={b.node.colorHex}
                          fillOpacity={isOrigin || isSelected || isHovered ? 0.92 : 0.74}
                          stroke={isOrigin ? '#ffffff' : isSim ? '#34d399' : b.node.colorHex}
                          strokeWidth={isOrigin ? 1.4 : isSim ? 1.15 : 0.85}
                        />
                        {b.r >= 12 && (
                          <text
                            y={3}
                            textAnchor="middle"
                            fill="#040711"
                            fontSize={11}
                            fontWeight={700}
                            className="font-mono-tabular pointer-events-none"
                          >
                            {b.node.star.spectralClass}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              )}
            </svg>
          </div>

          {/* Live Inspected Bubble Readout */}
          {inspectedNode && (
            <div className="rounded-md border border-slate-800/85 bg-[#0a0f1c] px-2.5 py-1.5 text-caption-2 font-mono-tabular">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: inspectedNode.colorHex }}
                  />
                  <span className="text-slate-100 font-semibold truncate font-sans text-[11px]">
                    {inspectedNode.star.name}
                  </span>
                  {inspectedNode.isCurrentOrigin && (
                    <span className="text-caption-2 text-sky-300 font-semibold uppercase tracking-wide shrink-0">
                      Origin
                    </span>
                  )}
                </div>
                <span className="text-sky-300 font-semibold whitespace-nowrap shrink-0">
                  {formatSolarLuminosity(inspectedNode.star.luminositySolar)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-400 mt-0.5">
                <span className="truncate">
                  {inspectedNode.star.spectralType} ·{' '}
                  {inspectedNode.star.tempK.toLocaleString('en-US')} K
                </span>
                <span className="whitespace-nowrap shrink-0">
                  {inspectedNode.isCurrentOrigin
                    ? 'Active Host'
                    : formatLightYears(inspectedNode.distanceFromOriginLy)}
                </span>
              </div>
            </div>
          )}

          {/* Interactive Spectral Class Distribution Strip */}
          <div
            role="group"
            aria-label="Spectral class distribution counts"
            className="grid grid-cols-7 gap-1"
          >
            {dataset.buckets.map((bucket) => {
              const isGroupActive =
                activeSpectralFilter !== 'all' &&
                activeSpectralFilter === bucket.meta.filterGroup;
              const isEmpty = bucket.count === 0;
              return (
                <button
                  key={bucket.spectralClass}
                  type="button"
                  onClick={() => handleClassClick(bucket.spectralClass)}
                  title={`${bucket.meta.label} (${bucket.meta.tempHint}): ${bucket.count} star${bucket.count === 1 ? '' : 's'}${bucket.count > 0 ? `, ΣL = ${formatSolarLuminosity(bucket.totalLuminositySolar)}` : ''}`}
                  className={`flex flex-col items-center py-1 rounded border text-caption-2 font-mono-tabular transition-colors cursor-pointer ${
                    isGroupActive
                      ? 'border-indigo-400/60 bg-indigo-500/20 text-white'
                      : isEmpty
                        ? 'border-slate-800/50 bg-[#050811] text-slate-400 hover:text-slate-400'
                        : 'border-slate-800/80 bg-[#0a0f1c] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span
                    className="font-semibold leading-none"
                    style={{ color: isEmpty ? undefined : bucket.meta.colorHex }}
                  >
                    {bucket.spectralClass}
                  </span>
                  <span className="text-caption-2 leading-tight mt-0.5">{bucket.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
