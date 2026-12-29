import React, { useState } from 'react';
import { withKey } from '../native/keyHints';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Network,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  DEFAULT_STAR_CLUSTER_FILTERS,
  formatDeclination,
  formatLightYears,
  formatRightAscension,
  StarClusterFilters,
  StarClusterLayerOptions,
  StarClusterNode,
  StarClusterShellFilter,
  StarClusterSpectralFilter,
} from '../data/starClusterCatalog';
import { StarClusterBubbleChart } from './StarClusterBubbleChart';
import { RealAstronomyPhotoCard } from './RealAstronomyPhotoCard';
import { useHudContainer } from './HudContainerContext';

interface StarClusterPanelProps {
  originSystemName: string;
  allNodes: StarClusterNode[];
  filteredNodes: StarClusterNode[];
  selectedStarId: string | null;
  filters: StarClusterFilters;
  layerOptions: StarClusterLayerOptions;
  onChangeFilters: (next: StarClusterFilters) => void;
  onChangeLayerOptions: (patch: Partial<StarClusterLayerOptions>) => void;
  onSelectStar: (starId: string | null) => void;
  onAimAtStar: (starId: string) => void;
  onJumpToSystem: (systemId: string) => void;
  onClose: () => void;
}

const SHELL_OPTIONS: Array<{ id: StarClusterShellFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'nearby-25', label: '≤ 25 ly' },
  { id: 'sector-60', label: '≤ 60 ly' },
  { id: 'simulated', label: 'Simulated' },
  { id: 'exoplanets', label: 'Exoplanets' },
];

const SPECTRAL_OPTIONS: Array<{ id: StarClusterSpectralFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'OBA', label: 'O/B/A' },
  { id: 'FG', label: 'F/G' },
  { id: 'K', label: 'K' },
  { id: 'M', label: 'M' },
];

export const StarClusterPanel: React.FC<StarClusterPanelProps> = ({
  originSystemName,
  allNodes,
  filteredNodes,
  selectedStarId,
  filters,
  layerOptions,
  onChangeFilters,
  onChangeLayerOptions,
  onSelectStar,
  onAimAtStar,
  onJumpToSystem,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;

  const selectedNode = selectedStarId
    ? allNodes.find((n) => n.star.id === selectedStarId && !n.isCurrentOrigin) ?? null
    : null;

  const isDefaultFilters =
    filters.shell === DEFAULT_STAR_CLUSTER_FILTERS.shell &&
    filters.spectral === DEFAULT_STAR_CLUSTER_FILTERS.spectral &&
    filters.query.trim() === '';

  const totalNeighbors = allNodes.filter((n) => !n.isCurrentOrigin).length;

  return (
    <aside
      aria-label="Star Cluster View Navigator"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(318px,100%)] sm:w-[356px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-indigo-400/45 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden hud-shimmer-panel hud-shimmer-indigo'
      }
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/90 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Network className="w-4 h-4 text-indigo-300 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Star Cluster View
            </h2>
          </div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5 font-mono-tabular">
            <span>Origin: {originSystemName}</span>
            <span aria-hidden="true"> · </span>
            <span className="text-indigo-300 font-medium">
              {filteredNodes.length}/{totalNeighbors} stars
            </span>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {!isDefaultFilters && (
            <button
              type="button"
              onClick={() => onChangeFilters(DEFAULT_STAR_CLUSTER_FILTERS)}
              title="Reset catalogue filters"
              aria-label="Reset catalogue filters"
              className="p-1.5 text-slate-400 hover:text-indigo-300 hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand Star Cluster panel' : 'Collapse Star Cluster panel'}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              {effectiveCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title={withKey('Exit Star Cluster View', '\\')}
            aria-label="Exit Star Cluster View"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`flex flex-col ${inSheet ? '' : 'min-h-0 flex-1 overflow-y-auto orrery-scroll'}`}>
          {/* Search, Filters & 3D Layer Sub-Toggles */}
          <div className="p-3.5 space-y-2.5 border-b border-slate-800/80 shrink-0">
            {/* Search Input */}
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={filters.query}
                onChange={(e) => onChangeFilters({ ...filters, query: e.target.value })}
                placeholder="Search star, HIP/GJ ID, constellation..."
                aria-label="Search neighboring star catalogue"
                className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-800 bg-[#070b14] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400/65"
              />
              {filters.query && (
                <button
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, query: '' })}
                  aria-label="Clear star search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Distance / Sector Filter */}
            <div
              role="group"
              aria-label="Distance shell filter"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] overflow-x-auto orrery-scroll"
            >
              {SHELL_OPTIONS.map((opt) => {
                const active = filters.shell === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeFilters({ ...filters, shell: opt.id })}
                    className={`flex-1 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-500/22 text-indigo-100 border border-indigo-400/55'
                        : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Spectral Class Filter + 3D Layer Aids */}
            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Spectral class filter"
                className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14]"
              >
                {SPECTRAL_OPTIONS.map((opt) => {
                  const active = filters.spectral === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeFilters({ ...filters, spectral: opt.id })}
                      className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <span className="font-mono-tabular text-caption-2 text-slate-400 whitespace-nowrap">
                Gaia / HIP
              </span>
            </div>

            {/* Navigational 3D Layer Sub-Toggles */}
            <div className="flex items-center gap-1.5 pt-0.5">
              {(
                [
                  { key: 'showNetworkLines', label: 'Nav Web' },
                  { key: 'showDropStems', label: 'Drop Stems' },
                  { key: 'showDistanceRings', label: 'Distance Rings' },
                ] as const
              ).map((opt) => {
                const active = layerOptions[opt.key];
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeLayerOptions({ [opt.key]: !active })}
                    className={`flex-1 px-2 py-1 rounded-md text-caption-2 font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                        : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* D3 Spectral Class & Luminosity Bubble Chart */}
          <StarClusterBubbleChart
            originSystemName={originSystemName}
            allNodes={allNodes}
            filteredNodes={filteredNodes}
            selectedStarId={selectedStarId}
            activeSpectralFilter={filters.spectral}
            onChangeSpectralFilter={(nextSpectral) =>
              onChangeFilters({ ...filters, spectral: nextSpectral })
            }
            onSelectStar={onSelectStar}
            onAimAtStar={onAimAtStar}
          />

          {/* Locked Target Bearing Readout */}
          {selectedNode && (
            <div className="p-3.5 border-b border-slate-800/85 bg-[#070b14]/85 space-y-2.5 shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: selectedNode.colorHex }}
                    />
                    <h3 className="font-display text-sm font-semibold text-white truncate">
                      {selectedNode.star.name}
                    </h3>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular truncate mt-0.5">
                    {selectedNode.star.catalogId}
                    <span aria-hidden="true"> · </span>
                    {selectedNode.star.constellation}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectStar(null)}
                  title="Clear locked bearing"
                  aria-label="Clear locked bearing"
                  className="p-1 text-slate-400 hover:text-slate-200 rounded cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-mono-tabular">
                <div>
                  <div className="text-caption-2 text-slate-400 font-sans">Distance</div>
                  <div className="text-sky-300 font-semibold">
                    {formatLightYears(selectedNode.distanceFromOriginLy)}
                    <span className="text-slate-400 font-normal ml-1">
                      ({selectedNode.distanceFromOriginPc.toFixed(2)} pc)
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-caption-2 text-slate-400 font-sans">Bearing (Az / El)</div>
                  <div className="text-slate-200">
                    {selectedNode.azimuthDeg.toFixed(1)}° /{' '}
                    {selectedNode.elevationDeg >= 0
                      ? `+${selectedNode.elevationDeg.toFixed(1)}°`
                      : `${selectedNode.elevationDeg.toFixed(1)}°`}
                  </div>
                </div>
                <div>
                  <div className="text-caption-2 text-slate-400 font-sans">J2000 RA / Dec</div>
                  <div className="text-slate-200">
                    {formatRightAscension(selectedNode.star.raHours)} ·{' '}
                    {formatDeclination(selectedNode.star.decDeg)}
                  </div>
                </div>
                <div>
                  <div className="text-caption-2 text-slate-400 font-sans">Spectral / Temp</div>
                  <div className="text-slate-200">
                    {selectedNode.star.spectralType} ·{' '}
                    {selectedNode.star.tempK.toLocaleString('en-US')} K
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 leading-relaxed">
                {selectedNode.star.notes}
                {selectedNode.star.knownExoplanets > 0 && (
                  <span className="text-emerald-300 font-mono-tabular ml-1">
                    ({selectedNode.star.knownExoplanets} confirmed planet
                    {selectedNode.star.knownExoplanets === 1 ? '' : 's'})
                  </span>
                )}
              </div>

              <RealAstronomyPhotoCard
                entityId={selectedNode.star.id}
                queryName={selectedNode.star.name}
                category="star"
                accent="indigo"
                compact
              />

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => onAimAtStar(selectedNode.star.id)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-sky-400/50 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-medium text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Aim Camera</span>
                </button>

                {selectedNode.star.linkedSystemId && (
                  <button
                    type="button"
                    onClick={() => onJumpToSystem(selectedNode.star.linkedSystemId!)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-emerald-400/55 bg-emerald-500/18 hover:bg-emerald-500/28 text-xs font-medium text-emerald-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Enter System</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Distance-Sorted Neighboring Star Catalogue */}
          <div className="p-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Neighboring Star Catalogue</span>
              <span className="font-mono-tabular text-caption-2 text-slate-400">
                Sorted by 3D distance
              </span>
            </div>

            {filteredNodes.length === 0 ? (
              <div className="py-5 px-3 text-center space-y-2 border border-slate-800/80 rounded-lg bg-[#070b14]">
                <p className="text-xs text-slate-300">
                  No catalogued stars match the active cluster filters.
                </p>
                <button
                  type="button"
                  onClick={() => onChangeFilters(DEFAULT_STAR_CLUSTER_FILTERS)}
                  className="px-3 py-1.5 rounded-md border border-indigo-400/50 bg-indigo-500/15 hover:bg-indigo-500/25 text-xs font-medium text-indigo-200 transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {filteredNodes.map((node) => {
                  const isSelected = node.star.id === selectedStarId;
                  return (
                    <button
                      key={node.star.id}
                      type="button"
                      onClick={() => {
                        onSelectStar(node.star.id);
                        onAimAtStar(node.star.id);
                      }}
                      className={`w-full py-2 px-2 text-left rounded-lg transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-500/18 text-white'
                          : 'hover:bg-slate-800/55 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: node.colorHex }}
                          />
                          <span className="text-xs font-semibold text-white truncate">
                            {node.star.name}
                          </span>
                          {node.star.linkedSystemId && (
                            <span className="text-caption-2 font-medium text-emerald-300 whitespace-nowrap shrink-0">
                              Sim
                            </span>
                          )}
                        </div>
                        <span className="font-mono-tabular text-xs font-medium text-sky-300 whitespace-nowrap shrink-0">
                          {formatLightYears(node.distanceFromOriginLy)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5 text-caption-2 text-slate-400 font-mono-tabular">
                        <span className="truncate">
                          {node.star.spectralType}
                          <span aria-hidden="true"> · </span>
                          {node.star.constellation}
                        </span>
                        <span className="whitespace-nowrap shrink-0">
                          Az {Math.round(node.azimuthDeg)}° · El{' '}
                          {node.elevationDeg >= 0
                            ? `+${Math.round(node.elevationDeg)}°`
                            : `${Math.round(node.elevationDeg)}°`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Legend Footer */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-t border-slate-800/80 bg-[#070b14]/80 text-caption-2 text-slate-400 shrink-0">
            <span className="flex items-center gap-1.5">
              <Compass className="w-3 h-3 text-indigo-300 shrink-0" aria-hidden="true" />
              <span>Rings: 10 / 25 / 50 / 100 ly</span>
            </span>
            <span className="font-mono-tabular text-slate-400">Click star to lock</span>
          </div>
        </div>
      )}
    </aside>
  );
};
