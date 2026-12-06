import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, FlaskConical, PieChart, X } from 'lucide-react';
import {
  AtmosphericGasKey,
  computeAtmospherePieChartLayout,
  getAtmosphericCompositionProfile,
} from '../data/atmosphericComposition';
import {
  ChemicalCategoryKey,
  computeCompositionBarChartLayout,
  formatCompositionPercent,
  getPlanetaryCompositionProfile,
} from '../data/planetaryComposition';
import { CelestialBodyData, StarSystemData } from '../data/systems';

interface ChemicalCompositionModalProps {
  isOpen: boolean;
  system: StarSystemData;
  body: CelestialBodyData | null;
  onSelectBodyInModal?: (body: CelestialBodyData) => void;
  onClose: () => void;
}

type CompositionModalTab = 'bulk' | 'atmosphere';

const CHART_WIDTH = 520;
const CHART_HEIGHT = 236;
const PIE_SIZE = 228;

export const ChemicalCompositionModal: React.FC<ChemicalCompositionModalProps> = ({
  isOpen,
  system,
  body,
  onSelectBodyInModal,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<CompositionModalTab>('bulk');
  const [hoveredBulkKey, setHoveredBulkKey] = useState<ChemicalCategoryKey | null>(null);
  const [hoveredGasKey, setHoveredGasKey] = useState<AtmosphericGasKey | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setHoveredBulkKey(null);
    setHoveredGasKey(null);
  }, [isOpen, body?.id, activeTab]);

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

  const targetBody = body ?? system.planets[0] ?? system.star;
  const selectableBodies = useMemo(() => [system.star, ...system.planets], [system]);

  const bulkProfile = useMemo(
    () => getPlanetaryCompositionProfile(targetBody, system),
    [targetBody, system]
  );

  const barLayout = useMemo(
    () => computeCompositionBarChartLayout(bulkProfile, CHART_WIDTH, CHART_HEIGHT),
    [bulkProfile]
  );

  const atmosphereProfile = useMemo(
    () => getAtmosphericCompositionProfile(targetBody, system),
    [targetBody, system]
  );

  const pieLayout = useMemo(
    () => computeAtmospherePieChartLayout(atmosphereProfile, PIE_SIZE),
    [atmosphereProfile]
  );

  if (!isOpen) return null;

  const activeBulkComponent =
    (hoveredBulkKey ? bulkProfile.components.find((c) => c.key === hoveredBulkKey) : null) ??
    bulkProfile.dominantComponent;

  const activeGas =
    (hoveredGasKey ? atmosphereProfile.gases.find((g) => g.key === hoveredGasKey) : null) ??
    atmosphereProfile.dominantGas;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="chemical-composition-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#020409]/85 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-xl border border-cyan-500/40 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FlaskConical className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/20"
                  style={{ backgroundColor: targetBody.swatchColor }}
                />
                <h2
                  id="chemical-composition-modal-title"
                  className="font-display text-sm sm:text-base font-semibold text-white truncate"
                >
                  {targetBody.name} — Chemical Composition
                </h2>
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5 font-mono-tabular">
                {system.name} · {targetBody.designation} ·{' '}
                {activeTab === 'bulk' ? bulkProfile.basis : atmosphereProfile.basis}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSelectBodyInModal && (
              <select
                aria-label="Select celestial body composition"
                value={targetBody.id}
                onChange={(e) => {
                  const found = selectableBodies.find((b) => b.id === e.target.value);
                  if (found) onSelectBodyInModal(found);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-700/90 bg-[#060a14] text-xs font-medium text-slate-200 focus:outline-none focus:border-cyan-400/60 max-w-[165px]"
              >
                {selectableBodies.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close chemical composition chart"
              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Segmented Modal Tab Bar: Bulk Interior vs. Atmosphere */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-b border-slate-800/80 bg-[#070b14] shrink-0">
          <div
            role="tablist"
            aria-label="Chemical composition views"
            className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#0a0f1c]"
          >
            <button
              type="button"
              role="tab"
              id="tab-bulk-composition"
              aria-selected={activeTab === 'bulk'}
              aria-controls="panel-bulk-composition"
              onClick={() => setActiveTab('bulk')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                activeTab === 'bulk'
                  ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/55'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Bulk Interior</span>
            </button>

            <button
              type="button"
              role="tab"
              id="tab-atmosphere-composition"
              aria-selected={activeTab === 'atmosphere'}
              aria-controls="panel-atmosphere-composition"
              onClick={() => setActiveTab('atmosphere')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                activeTab === 'atmosphere'
                  ? 'bg-sky-500/20 text-sky-100 border border-sky-400/55'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              <PieChart className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Atmosphere</span>
            </button>
          </div>

          <div className="font-mono-tabular text-[11px] text-slate-400 truncate">
            {activeTab === 'bulk' ? (
              <span>
                Dominant:{' '}
                <span className="text-cyan-300 font-medium">
                  {bulkProfile.dominantComponent.label} (
                  {formatCompositionPercent(bulkProfile.dominantComponent.percent)})
                </span>
              </span>
            ) : (
              <span>
                {atmosphereProfile.regimeLabel} ·{' '}
                <span className="text-sky-300 font-medium">
                  {atmosphereProfile.pressureEstimate}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto orrery-scroll p-4 sm:p-5 space-y-4">
          {activeTab === 'bulk' ? (
            <div
              id="panel-bulk-composition"
              role="tabpanel"
              aria-labelledby="tab-bulk-composition"
              className="space-y-4"
            >
              {/* D3 Simplified Bar Chart */}
              <div className="rounded-xl border border-slate-800/90 bg-[#060a14] p-3 sm:p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-slate-300">
                    Bulk Chemical Breakdown (% by Mass)
                  </span>
                  <span className="font-mono-tabular text-cyan-300">
                    Dominant: {bulkProfile.dominantComponent.label} (
                    {formatCompositionPercent(bulkProfile.dominantComponent.percent)})
                  </span>
                </div>

                <svg
                  viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                  className="w-full h-auto block select-none"
                  role="img"
                  aria-label={`D3 bar chart of ${targetBody.name} chemical composition: ${bulkProfile.components
                    .map((c) => `${c.label} ${formatCompositionPercent(c.percent)}`)
                    .join(', ')}`}
                  onMouseLeave={() => setHoveredBulkKey(null)}
                >
                  {/* Horizontal Percentage Gridlines & Y-Axis Ticks */}
                  {barLayout.yTicks.map((tick) => (
                    <g key={tick.value}>
                      <line
                        x1={barLayout.margin.left}
                        x2={CHART_WIDTH - barLayout.margin.right}
                        y1={tick.y}
                        y2={tick.y}
                        stroke={
                          tick.value === 0
                            ? 'rgba(148, 163, 184, 0.35)'
                            : 'rgba(148, 163, 184, 0.14)'
                        }
                        strokeDasharray={tick.value === 0 ? undefined : '3 3'}
                        strokeWidth={1}
                      />
                      <text
                        x={barLayout.margin.left - 8}
                        y={tick.y + 3.5}
                        textAnchor="end"
                        fill="#64748b"
                        fontSize={10}
                        className="font-mono-tabular"
                      >
                        {tick.label}
                      </text>
                    </g>
                  ))}

                  {/* D3 Chemical Composition Bars */}
                  {barLayout.bars.map((bar) => {
                    const { component } = bar;
                    const isHovered = hoveredBulkKey === component.key;
                    const isDimmed = hoveredBulkKey !== null && !isHovered;

                    return (
                      <g
                        key={component.key}
                        tabIndex={0}
                        role="button"
                        aria-label={`${component.label} (${component.formula}): ${formatCompositionPercent(component.percent)}. ${component.role}`}
                        onMouseEnter={() => setHoveredBulkKey(component.key)}
                        onFocus={() => setHoveredBulkKey(component.key)}
                        onBlur={() =>
                          setHoveredBulkKey((prev) => (prev === component.key ? null : prev))
                        }
                        onClick={() =>
                          setHoveredBulkKey((prev) =>
                            prev === component.key ? null : component.key
                          )
                        }
                        className="cursor-pointer focus:outline-none"
                      >
                        <rect
                          x={bar.x - 4}
                          y={barLayout.margin.top}
                          width={bar.width + 8}
                          height={barLayout.baselineY - barLayout.margin.top}
                          fill="transparent"
                        />

                        <rect
                          x={bar.x}
                          y={barLayout.margin.top}
                          width={bar.width}
                          height={barLayout.baselineY - barLayout.margin.top}
                          rx={4}
                          fill={
                            isHovered ? 'rgba(148, 163, 184, 0.07)' : 'rgba(15, 23, 42, 0.45)'
                          }
                        />

                        {bar.height > 0 && (
                          <rect
                            x={bar.x}
                            y={bar.y}
                            width={bar.width}
                            height={bar.height}
                            rx={4}
                            fill={component.colorHex}
                            fillOpacity={isDimmed ? 0.35 : isHovered ? 0.96 : 0.82}
                            stroke={isHovered ? '#ffffff' : component.colorHex}
                            strokeWidth={isHovered ? 1.4 : 0.8}
                            className="transition-all duration-200"
                          />
                        )}

                        <text
                          x={bar.centerX}
                          y={Math.max(barLayout.margin.top - 6, bar.y - 6)}
                          textAnchor="middle"
                          fill={
                            isDimmed
                              ? '#475569'
                              : component.percent > 0
                                ? '#f8fafc'
                                : '#475569'
                          }
                          fontSize={10.5}
                          fontWeight={
                            isHovered || component.key === bulkProfile.dominantComponent.key
                              ? 600
                              : 500
                          }
                          className="font-mono-tabular"
                        >
                          {formatCompositionPercent(component.percent)}
                        </text>

                        <text
                          x={bar.centerX}
                          y={barLayout.baselineY + 16}
                          textAnchor="middle"
                          fill={isHovered ? '#ffffff' : '#cbd5e1'}
                          fontSize={10.5}
                          fontWeight={isHovered ? 600 : 500}
                        >
                          {component.shortLabel}
                        </text>

                        <text
                          x={bar.centerX}
                          y={barLayout.baselineY + 30}
                          textAnchor="middle"
                          fill="#64748b"
                          fontSize={8.5}
                          className="font-mono-tabular"
                        >
                          {component.formula}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Active Bulk Constituent Detail Callout */}
              <div className="rounded-lg border border-slate-800/90 bg-[#060a14] px-3.5 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: activeBulkComponent.colorHex }}
                    />
                    <span className="text-xs font-semibold text-white">
                      {activeBulkComponent.label}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      ({activeBulkComponent.formula})
                    </span>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-cyan-300 shrink-0">
                    {formatCompositionPercent(activeBulkComponent.percent)}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {activeBulkComponent.role}
                </p>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">{bulkProfile.summary}</p>
            </div>
          ) : (
            <div
              id="panel-atmosphere-composition"
              role="tabpanel"
              aria-labelledby="tab-atmosphere-composition"
              className="space-y-4"
            >
              {/* D3 Pie Chart + Interactive Gas Breakdown Ledger */}
              <div className="rounded-xl border border-slate-800/90 bg-[#060a14] p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-slate-300">
                    Estimated Atmospheric Gas Breakdown (% Volume)
                  </span>
                  <span className="font-mono-tabular text-sky-300">
                    Primary: {atmosphereProfile.dominantGas.label} (
                    {formatCompositionPercent(atmosphereProfile.dominantGas.percent)})
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[232px_1fr] items-center gap-4">
                  {/* D3 Pie / Donut Chart SVG */}
                  <div className="flex justify-center">
                    <svg
                      viewBox={`0 0 ${pieLayout.width} ${pieLayout.height}`}
                      className="w-[216px] sm:w-[228px] h-auto block select-none"
                      role="img"
                      aria-label={`D3 pie chart of ${targetBody.name} estimated atmospheric gases: ${atmosphereProfile.gases
                        .map((g) => `${g.label} ${formatCompositionPercent(g.percent)}`)
                        .join(', ')}`}
                      onMouseLeave={() => setHoveredGasKey(null)}
                    >
                      <g transform={`translate(${pieLayout.centerX}, ${pieLayout.centerY})`}>
                        {/* Subtle outer calibration ring */}
                        <circle
                          r={pieLayout.outerRadius + 9}
                          fill="none"
                          stroke="rgba(148, 163, 184, 0.14)"
                          strokeDasharray="2 4"
                          strokeWidth={1}
                        />

                        {pieLayout.slices.map((slice) => {
                          const isHovered = hoveredGasKey === slice.gas.key;
                          const isDimmed = hoveredGasKey !== null && !isHovered;

                          return (
                            <g
                              key={slice.gas.key}
                              tabIndex={0}
                              role="button"
                              aria-label={`${slice.gas.label} (${slice.gas.formula}): ${formatCompositionPercent(slice.gas.percent)}. ${slice.gas.role}`}
                              onMouseEnter={() => setHoveredGasKey(slice.gas.key)}
                              onFocus={() => setHoveredGasKey(slice.gas.key)}
                              onBlur={() =>
                                setHoveredGasKey((prev) => (prev === slice.gas.key ? null : prev))
                              }
                              onClick={() =>
                                setHoveredGasKey((prev) =>
                                  prev === slice.gas.key ? null : slice.gas.key
                                )
                              }
                              className="cursor-pointer focus:outline-none"
                            >
                              <path
                                d={isHovered ? slice.hoverPath : slice.path}
                                fill={slice.gas.colorHex}
                                fillOpacity={isDimmed ? 0.34 : isHovered ? 0.96 : 0.84}
                                stroke={isHovered ? '#ffffff' : '#060a14'}
                                strokeWidth={isHovered ? 1.6 : 1.2}
                                className="transition-all duration-200"
                              />
                              {slice.showInlineLabel && (
                                <text
                                  x={slice.centroidX}
                                  y={slice.centroidY + 3}
                                  textAnchor="middle"
                                  fill="#020617"
                                  fontSize={10}
                                  fontWeight={700}
                                  className="font-mono-tabular pointer-events-none"
                                >
                                  {slice.gas.percent >= 10
                                    ? `${Math.round(slice.gas.percent)}%`
                                    : `${slice.gas.percent.toFixed(0)}%`}
                                </text>
                              )}
                            </g>
                          );
                        })}

                        {/* Center Calibration Readout */}
                        <circle
                          r={pieLayout.innerRadius - 3}
                          fill="#0a0f1c"
                          stroke="rgba(51, 65, 85, 0.7)"
                          strokeWidth={1}
                        />
                        <text
                          y={-9}
                          textAnchor="middle"
                          fill={activeGas.colorHex}
                          fontSize={13}
                          fontWeight={700}
                          className="font-mono-tabular"
                        >
                          {activeGas.formula}
                        </text>
                        <text
                          y={9}
                          textAnchor="middle"
                          fill="#f8fafc"
                          fontSize={12.5}
                          fontWeight={600}
                          className="font-mono-tabular"
                        >
                          {formatCompositionPercent(activeGas.percent)}
                        </text>
                        <text
                          y={23}
                          textAnchor="middle"
                          fill="#94a3b8"
                          fontSize={8.5}
                          className="font-medium"
                        >
                          {activeGas.label}
                        </text>
                      </g>
                    </svg>
                  </div>

                  {/* Interactive Gas Species Ledger */}
                  <div className="space-y-1.5 min-w-0">
                    {atmosphereProfile.gases.map((gas) => {
                      const isActive = activeGas.key === gas.key;
                      const isDimmed = hoveredGasKey !== null && hoveredGasKey !== gas.key;

                      return (
                        <button
                          key={gas.key}
                          type="button"
                          onMouseEnter={() => setHoveredGasKey(gas.key)}
                          onMouseLeave={() => setHoveredGasKey(null)}
                          onFocus={() => setHoveredGasKey(gas.key)}
                          onBlur={() =>
                            setHoveredGasKey((prev) => (prev === gas.key ? null : prev))
                          }
                          onClick={() =>
                            setHoveredGasKey((prev) => (prev === gas.key ? null : gas.key))
                          }
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                            isActive
                              ? 'border-slate-600/90 bg-slate-800/60'
                              : 'border-slate-800/70 bg-[#0a0f1c]/70 hover:border-slate-700/90'
                          } ${isDimmed ? 'opacity-60' : 'opacity-100'}`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: gas.colorHex }}
                              />
                              <span className="font-medium text-slate-100 truncate">
                                {gas.label}
                              </span>
                              <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                                {gas.formula}
                              </span>
                            </div>
                            <span className="font-mono-tabular font-semibold text-slate-100 shrink-0">
                              {formatCompositionPercent(gas.percent)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 w-full rounded-full bg-slate-800/90 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-200"
                              style={{
                                width: `${Math.max(1.5, Math.min(100, gas.percent))}%`,
                                backgroundColor: gas.colorHex,
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Active Atmospheric Gas Detail Callout */}
              <div className="rounded-lg border border-slate-800/90 bg-[#060a14] px-3.5 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: activeGas.colorHex }}
                    />
                    <span className="text-xs font-semibold text-white">{activeGas.label}</span>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      ({activeGas.formula})
                    </span>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-sky-300 shrink-0">
                    {formatCompositionPercent(activeGas.percent)}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{activeGas.role}</p>
              </div>

              {/* Atmospheric Summary */}
              <p className="text-xs text-slate-400 leading-relaxed">
                {atmosphereProfile.summary}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
