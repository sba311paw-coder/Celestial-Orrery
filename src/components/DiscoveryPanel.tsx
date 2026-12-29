import React, { useState } from 'react';
import { withKey } from '../native/keyHints';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
  Orbit,
  Radar,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_DISCOVERY_FILTERS,
  DiscoveryCatalog,
  DiscoveryFilters,
  DiscoveryPreset,
  formatInsolation,
  formatShortCandidateName,
  HabitabilityProfile,
  StarClassFilter,
} from '../data/habitability';
import {
  formatRelativeVisitTime,
  MAX_RECENT_SEARCHES,
  RecentSearchEntry,
} from '../data/recentSearches';
import { useHudContainer } from './HudContainerContext';

interface DiscoveryPanelProps {
  catalog: DiscoveryCatalog;
  filters: DiscoveryFilters;
  activeSystemId: string;
  focusedBodyId: string | null;
  recentSearches: RecentSearchEntry[];
  onChangeFilters: (next: DiscoveryFilters) => void;
  onSelectSystem: (systemId: string) => void;
  onSelectCandidate: (systemId: string, bodyId: string) => void;
  onSelectRecentSearch: (entry: RecentSearchEntry) => void;
  onRemoveRecentSearch: (entryId: string) => void;
  onClearRecentSearches: () => void;
  onClose: () => void;
}

const PRESET_OPTIONS: Array<{ id: DiscoveryPreset; label: string; title: string }> = [
  {
    id: 'earth-like',
    label: 'Earth-Like',
    title: 'Rocky terrestrial & super-Earth worlds inside the conservative habitable zone',
  },
  {
    id: 'all-hz',
    label: 'All HZ',
    title: 'All worlds orbiting in the habitable zone, including potential exomoon-hosting giants',
  },
  {
    id: 'optimistic',
    label: 'Optimistic',
    title: 'Includes rocky worlds near the inner and outer edges of the habitable zone',
  },
];

const STAR_CLASS_OPTIONS: Array<{ id: StarClassFilter; label: string }> = [
  { id: 'all', label: 'All Stars' },
  { id: 'G', label: 'G-Type' },
  { id: 'K', label: 'K-Type' },
  { id: 'M', label: 'M-Dwarf' },
];

function getTierTextClass(tier: HabitabilityProfile['tier']): string {
  switch (tier) {
    case 'earth-like':
      return 'text-emerald-400';
    case 'hz-exomoon':
      return 'text-sky-400';
    case 'hz-edge':
      return 'text-amber-300';
    default:
      return 'text-slate-400';
  }
}

export const DiscoveryPanel: React.FC<DiscoveryPanelProps> = ({
  catalog,
  filters,
  activeSystemId,
  focusedBodyId,
  recentSearches,
  onChangeFilters,
  onSelectSystem,
  onSelectCandidate,
  onSelectRecentSearch,
  onRemoveRecentSearch,
  onClearRecentSearches,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;
  const [recentSidebarOpen, setRecentSidebarOpen] = useState(true);

  const highlightedSystemCount = catalog.systemSummaries.filter((s) => s.matchingCount > 0).length;
  const activeCandidateIdx = catalog.candidates.findIndex(
    (c) => c.systemId === activeSystemId && c.body.id === focusedBodyId
  );

  const isDefaultFilters =
    filters.preset === DEFAULT_DISCOVERY_FILTERS.preset &&
    Math.abs(filters.minEsi - DEFAULT_DISCOVERY_FILTERS.minEsi) < 0.001 &&
    filters.starClass === DEFAULT_DISCOVERY_FILTERS.starClass &&
    filters.currentSystemOnly === DEFAULT_DISCOVERY_FILTERS.currentSystemOnly;

  const handleStepCandidate = (dir: -1 | 1) => {
    if (catalog.candidates.length === 0) return;
    const nextIdx =
      activeCandidateIdx === -1
        ? dir > 0
          ? 0
          : catalog.candidates.length - 1
        : (activeCandidateIdx + dir + catalog.candidates.length) % catalog.candidates.length;
    const target = catalog.candidates[nextIdx];
    onSelectCandidate(target.systemId, target.body.id);
  };

  return (
    <aside
      aria-label="Habitable Zone Discovery Mode"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : `@container pointer-events-auto max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-emerald-500/40 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden transition-[width] duration-150 hud-shimmer-panel hud-shimmer-emerald ${
              !effectiveCollapsed && recentSidebarOpen
                ? 'w-[min(524px,100%)]'
                : 'w-[min(348px,100%)]'
            }`
      }
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/90 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Discovery Mode
            </h2>
          </div>
          <div className="text-[11px] text-slate-400 truncate mt-0.5 font-mono-tabular">
            <span className="text-emerald-300 font-medium">
              {catalog.candidates.length} candidate{catalog.candidates.length === 1 ? '' : 's'}
            </span>
            <span aria-hidden="true"> · </span>
            <span>
              {highlightedSystemCount} of {catalog.systemSummaries.length} systems in HZ
            </span>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {!effectiveCollapsed && (
            <button
              type="button"
              aria-pressed={recentSidebarOpen}
              onClick={() => setRecentSidebarOpen((open) => !open)}
              title={
                recentSidebarOpen
                  ? 'Hide recent searches sidebar'
                  : 'Show recent searches sidebar'
              }
              className={`inline-flex items-center gap-1 px-2 py-1 mr-0.5 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                recentSidebarOpen
                  ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <History className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Recent</span>
              <span className="font-mono-tabular text-caption-2 text-cyan-300/90">
                {recentSearches.length}
              </span>
            </button>
          )}
          {!isDefaultFilters && (
            <button
              type="button"
              onClick={() => onChangeFilters(DEFAULT_DISCOVERY_FILTERS)}
              title="Reset Discovery filters"
              aria-label="Reset Discovery filters"
              className="p-1.5 text-slate-400 hover:text-emerald-300 hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand Discovery Mode panel' : 'Collapse Discovery Mode panel'}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              {effectiveCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title={withKey('Exit Discovery Mode', '/')}
            aria-label="Exit Discovery Mode"
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className="flex flex-col @md:flex-row min-h-0 flex-1 overflow-hidden">
          {/* Recent Searches Sidebar */}
          {recentSidebarOpen && (
            <section
              aria-label="Recent searches"
              className="@md:w-[178px] shrink-0 border-b @md:border-b-0 @md:border-r border-slate-800/90 bg-[#070b14] flex flex-col min-h-0 max-h-[156px] @md:max-h-none"
            >
              <div className="flex items-center justify-between gap-1.5 px-3 py-2 border-b border-slate-800/80 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <History className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-semibold text-slate-200 truncate">
                    Recent
                  </span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                    {recentSearches.length}/{MAX_RECENT_SEARCHES}
                  </span>
                </div>
                {recentSearches.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearRecentSearches}
                    title="Clear recent history"
                    aria-label="Clear recent history"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-caption-2 text-slate-400 hover:text-rose-300 hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <div className="p-2 space-y-1.5 overflow-y-auto orrery-scroll flex-1">
                {recentSearches.length === 0 ? (
                  <div className="px-2 py-4 text-center space-y-1.5 rounded-lg border border-dashed border-slate-800/90 bg-[#0a0f1c]/50">
                    <Orbit
                      className="w-4 h-4 text-slate-500 mx-auto"
                      aria-hidden="true"
                    />
                    <p className="text-caption-2 text-slate-400 leading-relaxed">
                      Focus any exoplanet or star system to quickly revisit your last{' '}
                      {MAX_RECENT_SEARCHES} targets here.
                    </p>
                  </div>
                ) : (
                  <nav aria-label="Last 5 focused exoplanets and systems" className="space-y-1">
                    {recentSearches.map((entry) => {
                      const isActive =
                        entry.kind === 'planet'
                          ? entry.systemId === activeSystemId &&
                            entry.bodyId === focusedBodyId
                          : entry.systemId === activeSystemId && focusedBodyId === null;
                      return (
                        <div
                          key={entry.id}
                          className={`group relative rounded-lg border transition-colors ${
                            isActive
                              ? 'border-cyan-400/55 bg-cyan-500/12'
                              : 'border-slate-800/80 bg-[#0a0f1c]/80 hover:border-slate-700 hover:bg-slate-900/90'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectRecentSearch(entry)}
                            title={
                              entry.kind === 'planet'
                                ? `Revisit ${entry.label} in ${entry.systemShortLabel}`
                                : `Revisit ${entry.label} system overview`
                            }
                            className="w-full text-left px-2 py-1.5 pr-6 cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: entry.swatchColor }}
                              />
                              <span className="text-[11px] font-semibold text-slate-100 truncate">
                                {entry.label}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1 mt-1 text-caption-2 font-mono-tabular">
                              <span
                                className={`truncate ${
                                  entry.kind === 'system'
                                    ? 'text-cyan-300 font-medium'
                                    : 'text-emerald-300'
                                }`}
                              >
                                {entry.kind === 'system'
                                  ? 'SYSTEM'
                                  : typeof entry.esi === 'number'
                                    ? `ESI ${entry.esi.toFixed(2)}`
                                    : 'PLANET'}
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {formatRelativeVisitTime(entry.visitedAt)}
                              </span>
                            </div>
                            <div className="text-caption-2 text-slate-400 truncate mt-0.5">
                              {entry.subtitle}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveRecentSearch(entry.id);
                            }}
                            title={`Remove ${entry.label} from recent history`}
                            aria-label={`Remove ${entry.label} from recent history`}
                            className="absolute top-1.5 right-1 p-0.5 rounded text-slate-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 hover:text-rose-300 hover:bg-slate-800/80 transition-opacity cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </nav>
                )}
              </div>
            </section>
          )}

          {/* Main Discovery Controls & Candidate List Column */}
          <div className="flex flex-col min-h-0 flex-1 overflow-y-auto orrery-scroll">
          {/* Candidate Filter Controls */}
          <div className="p-3.5 space-y-3 border-b border-slate-800/80 shrink-0">
            {/* Habitability Preset Tabs */}
            <div
              role="group"
              aria-label="Candidate classification filter"
              className="grid grid-cols-3 gap-1 p-1 rounded-lg border border-slate-800 bg-[#070b14]"
            >
              {PRESET_OPTIONS.map((opt) => {
                const active = filters.preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.title}
                    aria-pressed={active}
                    onClick={() => onChangeFilters({ ...filters, preset: opt.id })}
                    className={`px-2 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/55'
                        : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Host Star Spectral Class & Scope */}
            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Host star spectral filter"
                className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14]"
              >
                {STAR_CLASS_OPTIONS.map((opt) => {
                  const active = filters.starClass === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeFilters({ ...filters, starClass: opt.id })}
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

              <button
                type="button"
                aria-pressed={filters.currentSystemOnly}
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    currentSystemOnly: !filters.currentSystemOnly,
                  })
                }
                title="Restrict candidate list to the active star system"
                className={`px-2 py-1 rounded-md text-[11px] font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                  filters.currentSystemOnly
                    ? 'bg-cyan-500/18 border-cyan-400/50 text-cyan-200'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {filters.currentSystemOnly ? 'Active Sys' : 'All Sys'}
              </button>
            </div>

            {/* Minimum Earth Similarity Index Slider */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="discovery-esi-slider" className="text-slate-400">
                  Min Earth Similarity Index (ESI)
                </label>
                <span className="font-mono-tabular font-medium text-emerald-300">
                  ≥ {filters.minEsi.toFixed(2)}
                </span>
              </div>
              <input
                id="discovery-esi-slider"
                type="range"
                min={0.4}
                max={0.95}
                step={0.05}
                value={filters.minEsi}
                onChange={(e) =>
                  onChangeFilters({ ...filters, minEsi: Number(e.target.value) })
                }
                className="orrery-slider w-full"
              />
            </div>

            {/* Highlighted Host Systems Quick Switch */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Host Systems</span>
                <span className="font-mono-tabular text-caption-2 text-slate-400">
                  HZ matches highlighted
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {catalog.systemSummaries.map((summary) => {
                  const isCurrent = summary.system.id === activeSystemId;
                  const hasMatches = summary.matchingCount > 0;
                  return (
                    <button
                      key={summary.system.id}
                      type="button"
                      onClick={() => onSelectSystem(summary.system.id)}
                      title={
                        hasMatches
                          ? `${summary.system.name}: ${summary.matchingCount} matching habitable-zone candidate${summary.matchingCount === 1 ? '' : 's'} (top ESI ${summary.bestEsi.toFixed(2)})`
                          : `${summary.system.name}: no candidates match current Discovery filter`
                      }
                      className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                        isCurrent
                          ? hasMatches
                            ? 'bg-emerald-500/22 border-emerald-400/75 text-emerald-100'
                            : 'bg-cyan-500/18 border-cyan-400/55 text-cyan-200'
                          : hasMatches
                            ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/18'
                            : 'bg-slate-900/50 border-slate-800/80 text-slate-400 opacity-55 hover:opacity-90 hover:text-slate-300'
                      }`}
                    >
                      <span>{summary.system.shortLabel}</span>
                      <span
                        className={`font-mono-tabular text-caption-2 ${
                          hasMatches ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        {summary.matchingCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Ranked Candidate Worlds List */}
          <div className="p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Ranked Habitable Candidates</span>
              <span className="font-mono-tabular text-caption-2 text-slate-400">
                Sorted by ESI
              </span>
            </div>

            {catalog.candidates.length === 0 ? (
              <div className="py-5 px-3 text-center space-y-2.5 border border-slate-800/80 rounded-lg bg-[#070b14]">
                <p className="text-xs text-slate-300">
                  No worlds match the current habitability filter criteria.
                </p>
                <button
                  type="button"
                  onClick={() => onChangeFilters(DEFAULT_DISCOVERY_FILTERS)}
                  className="px-3 py-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-medium text-emerald-200 transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {catalog.candidates.map((candidate) => {
                  const isFocused =
                    candidate.systemId === activeSystemId &&
                    candidate.body.id === focusedBodyId;
                  const tempC = Math.round(candidate.body.meanTempK - 273.15);
                  return (
                    <button
                      key={`${candidate.systemId}-${candidate.body.id}`}
                      type="button"
                      onClick={() => onSelectCandidate(candidate.systemId, candidate.body.id)}
                      className={`w-full py-2.5 px-2 text-left rounded-lg transition-colors cursor-pointer ${
                        isFocused
                          ? 'bg-emerald-500/15 text-white'
                          : 'hover:bg-slate-800/55 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: candidate.body.swatchColor }}
                          />
                          <span className="text-xs font-semibold text-white truncate">
                            {formatShortCandidateName(candidate.body.name)}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-xs font-semibold text-emerald-300 whitespace-nowrap shrink-0">
                          ESI {candidate.esi.toFixed(2)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-slate-400">
                        <span className="truncate">
                          {candidate.systemShortLabel}
                          <span aria-hidden="true"> · </span>
                          {candidate.starSpectralClass}-type
                        </span>
                        <span
                          className={`font-medium whitespace-nowrap shrink-0 ${getTierTextClass(candidate.tier)}`}
                        >
                          {candidate.tierLabel}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-1 text-caption-2 font-mono-tabular text-slate-400">
                        <span>{candidate.radiusEarth.toFixed(2)} R⊕</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {candidate.body.meanTempK} K ({tempC >= 0 ? `+${tempC}` : tempC}°C)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatInsolation(candidate.insolationEarth)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Candidate Tour Stepper Footer */}
          {catalog.candidates.length > 0 && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-t border-slate-800/80 bg-[#070b14]/80 shrink-0">
              <button
                type="button"
                onClick={() => handleStepCandidate(-1)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-800 bg-slate-900/90 hover:border-emerald-500/40 hover:text-emerald-200 text-xs font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>

              <span className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap">
                {activeCandidateIdx >= 0
                  ? `${activeCandidateIdx + 1} / ${catalog.candidates.length}`
                  : `${catalog.candidates.length} ready`}
              </span>

              <button
                type="button"
                onClick={() => handleStepCandidate(1)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-medium text-emerald-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          </div>
        </div>
      )}
    </aside>
  );
};
