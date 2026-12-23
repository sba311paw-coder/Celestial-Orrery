import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GitCommitHorizontal,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  buildSystemResonanceChains,
  filterResonanceChainLinks,
  ResonanceChainFilterMode,
  ResonanceChainLink,
} from '../data/resonanceChains';
import { RESONANCE_MAP_LEGEND_ITEMS } from '../data/resonances';
import { StarSystemData } from '../data/systems';
import { useHudContainer } from './HudContainerContext';

interface ResonanceChainOverlayProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  filterMode: ResonanceChainFilterMode;
  selectedLinkId: string | null;
  hoveredLinkId: string | null;
  onChangeFilterMode: (mode: ResonanceChainFilterMode) => void;
  onSelectLink: (linkId: string | null) => void;
  onHoverLink: (linkId: string | null) => void;
  onSelectBody: (bodyId: string) => void;
  onSelectSystem?: (systemId: string) => void;
  onClose: () => void;
}

const FILTER_OPTIONS: Array<{ id: ResonanceChainFilterMode; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'chain-adjacent', label: 'Chains' },
  { id: 'first-order', label: '1st-Order' },
];

function formatSynodicPeriod(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return '—';
  if (days >= 730) return `${(days / 365.25).toFixed(2)} yr`;
  if (days >= 10) return `${days.toFixed(1)} d`;
  return `${days.toFixed(2)} d`;
}

export const ResonanceChainOverlay: React.FC<ResonanceChainOverlayProps> = ({
  system,
  focusedBodyId,
  filterMode,
  selectedLinkId,
  hoveredLinkId,
  onChangeFilterMode,
  onSelectLink,
  onHoverLink,
  onSelectBody,
  onSelectSystem,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;

  const analysis = useMemo(() => buildSystemResonanceChains(system, 2.2), [system]);
  const visibleLinks = useMemo(
    () => filterResonanceChainLinks(analysis, filterMode),
    [analysis, filterMode]
  );

  const visibleLinkIds = useMemo(
    () => new Set(visibleLinks.map((l) => l.id)),
    [visibleLinks]
  );

  const selectedLink: ResonanceChainLink | null = useMemo(() => {
    if (!selectedLinkId) return null;
    return analysis.allLinks.find((l) => l.id === selectedLinkId) ?? null;
  }, [analysis.allLinks, selectedLinkId]);

  const handleToggleLink = (linkId: string) => {
    onSelectLink(selectedLinkId === linkId ? null : linkId);
  };

  return (
    <aside
      aria-label="Orbital Resonance Chains interactive overlay"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(340px,100%)] sm:w-[368px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-emerald-500/45 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <GitCommitHorizontal className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-xs font-semibold text-white truncate">
                Resonance Chains
              </h2>
              {analysis.overallStabilityScore > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-400/45 bg-emerald-500/15 font-mono-tabular text-caption-2 font-medium text-emerald-200 shrink-0">
                  <ShieldCheck className="w-2.5 h-2.5 text-emerald-300" aria-hidden="true" />
                  {analysis.overallStabilityScore}% lock
                </span>
              )}
            </div>
            <p className="text-caption-2 text-slate-400 truncate mt-0.5">
              {system.shortLabel} · {visibleLinks.length} active dashed link
              {visibleLinks.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand resonance chains panel' : 'Collapse resonance chains panel'}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
            >
              {effectiveCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close resonance chains overlay"
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`p-3.5 space-y-3 ${inSheet ? '' : 'overflow-y-auto orrery-scroll min-h-0 flex-1'}`}>
          {/* Filter Row & Harmonic Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-950/80 p-0.5">
              {FILTER_OPTIONS.map((opt) => {
                const active = filterMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeFilterMode(opt.id)}
                    aria-pressed={active}
                    className={`px-2 py-0.5 rounded-md text-caption-2 font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/50'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {selectedLink && (
              <button
                type="button"
                onClick={() => onSelectLink(null)}
                className="text-caption-2 text-cyan-300 hover:text-cyan-200 underline underline-offset-2 cursor-pointer"
              >
                Show all links
              </button>
            )}
          </div>

          {/* Harmonic Color & Dash Key */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-2.5 py-1.5 rounded-lg border border-slate-800/80 bg-slate-950/60 text-caption-2">
            {RESONANCE_MAP_LEGEND_ITEMS.map((item) => (
              <span
                key={item.family}
                className="inline-flex items-center gap-1.5 text-slate-300 whitespace-nowrap"
              >
                <span
                  aria-hidden="true"
                  className="inline-block w-4 border-t-2 border-dashed"
                  style={{ borderColor: item.cssHex }}
                />
                <span className="font-mono-tabular">{item.label}</span>
              </span>
            ))}
          </div>

          {/* Empty State when no resonances exist in this system */}
          {analysis.allLinks.length === 0 ? (
            <div className="rounded-lg border border-slate-800/90 bg-slate-950/65 p-3 space-y-2.5">
              <p className="text-[11px] text-slate-300 leading-relaxed">{analysis.summaryText}</p>
              {onSelectSystem && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectSystem('trappist1')}
                    className="px-2.5 py-1 rounded-md border border-emerald-400/50 bg-emerald-500/18 hover:bg-emerald-500/28 text-[11px] font-medium text-emerald-100 transition-colors cursor-pointer"
                  >
                    Explore TRAPPIST-1 (7-Planet Chain)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSystem('solar')}
                    className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
                  >
                    Sol System
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Interactive Connected Chain Diagrams */}
              {analysis.chains.length > 0 && (
                <div className="space-y-2.5">
                  {analysis.chains.map((chain) => {
                    const anyChainLinkVisible = chain.links.some((l) => visibleLinkIds.has(l.id));
                    if (!anyChainLinkVisible && filterMode !== 'all') return null;

                    return (
                      <div
                        key={chain.id}
                        className="rounded-lg border border-slate-800/90 bg-slate-950/65 p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-100">
                            {chain.label}
                          </span>
                          <span className="font-mono-tabular text-caption-2 text-emerald-300">
                            {chain.stabilityScore}% stable
                          </span>
                        </div>

                        {/* Interactive Node — - - p:q - - — Node Diagram */}
                        <div className="flex flex-wrap items-center gap-y-1.5 gap-x-0.5">
                          {chain.bodyIds.map((bodyId, idx) => {
                            const isFocused = focusedBodyId === bodyId;
                            const outgoingLink = idx < chain.links.length ? chain.links[idx] : null;
                            const linkVisible = outgoingLink
                              ? visibleLinkIds.has(outgoingLink.id)
                              : false;
                            const isLinkSelected =
                              outgoingLink !== null && selectedLinkId === outgoingLink.id;
                            const isLinkHovered =
                              outgoingLink !== null && hoveredLinkId === outgoingLink.id;

                            return (
                              <React.Fragment key={`${chain.id}-${bodyId}`}>
                                <button
                                  type="button"
                                  onClick={() => onSelectBody(bodyId)}
                                  title={`Focus ${chain.bodyNames[idx]} in 3D orrery`}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-caption-2 font-medium transition-colors cursor-pointer ${
                                    isFocused
                                      ? 'border-cyan-400/75 bg-cyan-500/20 text-white'
                                      : 'border-slate-700/80 bg-[#070b15] text-slate-200 hover:border-slate-500 hover:text-white'
                                  }`}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: chain.bodyColors[idx] }}
                                  />
                                  <span>{chain.bodyNames[idx]}</span>
                                </button>

                                {outgoingLink && (
                                  <button
                                    type="button"
                                    disabled={!linkVisible}
                                    onClick={() => handleToggleLink(outgoingLink.id)}
                                    onMouseEnter={() => linkVisible && onHoverLink(outgoingLink.id)}
                                    onMouseLeave={() => onHoverLink(null)}
                                    title={`${outgoingLink.innerName}–${outgoingLink.outerName} ${outgoingLink.ratioLabel} (${outgoingLink.style.stabilityLabel}, Δ${outgoingLink.deviationPct.toFixed(2)}%) — click to inspect`}
                                    className={`inline-flex items-center gap-1 px-1 py-0.5 rounded transition-all ${
                                      !linkVisible
                                        ? 'opacity-30 cursor-not-allowed'
                                        : isLinkSelected
                                          ? 'bg-slate-800/95 ring-1 ring-white/60 cursor-pointer'
                                          : isLinkHovered
                                            ? 'bg-slate-800/80 cursor-pointer'
                                            : 'hover:bg-slate-800/60 cursor-pointer'
                                    }`}
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="w-2.5 border-t-2 border-dashed"
                                      style={{ borderColor: outgoingLink.style.cssHex }}
                                    />
                                    <span
                                      className={`font-mono-tabular text-caption-2 font-semibold ${outgoingLink.style.badgeTextClass}`}
                                    >
                                      {outgoingLink.ratioLabel}
                                    </span>
                                    <span
                                      aria-hidden="true"
                                      className="w-2.5 border-t-2 border-dashed"
                                      style={{ borderColor: outgoingLink.style.cssHex }}
                                    />
                                  </button>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>

                        <p className="text-caption-2 text-slate-400 leading-snug">
                          {chain.stabilitySummary}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Cross-Chain Non-Adjacent Links (when All or 1st-Order filter is active) */}
              {filterMode !== 'chain-adjacent' &&
                analysis.crossLinks.some((l) => visibleLinkIds.has(l.id)) && (
                  <div className="space-y-1.5">
                    <div className="text-caption-2 uppercase tracking-wider text-slate-400">
                      Non-Adjacent Harmonic Links
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.crossLinks
                        .filter((l) => visibleLinkIds.has(l.id))
                        .map((link) => {
                          const isSelected = selectedLinkId === link.id;
                          return (
                            <button
                              key={link.id}
                              type="button"
                              onClick={() => handleToggleLink(link.id)}
                              onMouseEnter={() => onHoverLink(link.id)}
                              onMouseLeave={() => onHoverLink(null)}
                              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-caption-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-white/70 bg-slate-800/95 text-white'
                                  : `${link.style.badgeBorderClass} bg-slate-950/75 text-slate-200 hover:bg-slate-900`
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className="w-3 border-t-2 border-dashed"
                                style={{ borderColor: link.style.cssHex }}
                              />
                              <span className={`font-mono-tabular font-semibold ${link.style.badgeTextClass}`}>
                                {link.ratioLabel}
                              </span>
                              <span>
                                {link.innerName}–{link.outerName}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

              {/* Selected Link Deep Stability Breakdown */}
              {selectedLink && (
                <div
                  className={`rounded-lg border bg-[#060a14] p-3 space-y-2 ${selectedLink.style.badgeBorderClass}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-4 border-t-2 border-dashed shrink-0"
                        style={{ borderColor: selectedLink.style.cssHex }}
                      />
                      <span className="font-display text-xs font-semibold text-white truncate">
                        {selectedLink.innerName} ↔ {selectedLink.outerName}
                      </span>
                    </div>
                    <span
                      className={`font-mono-tabular text-[11px] font-semibold shrink-0 ${selectedLink.style.badgeTextClass}`}
                    >
                      {selectedLink.ratioLabel} · {selectedLink.style.stabilityLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded border border-slate-800/90 bg-slate-950/80 px-2 py-1">
                      <div className="text-caption-2 uppercase text-slate-400">Period Ratio</div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-slate-100">
                        {selectedLink.actualRatio.toFixed(3)}×
                      </div>
                    </div>
                    <div className="rounded border border-slate-800/90 bg-slate-950/80 px-2 py-1">
                      <div className="text-caption-2 uppercase text-slate-400">Detuning Δ</div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-emerald-300">
                        {selectedLink.deviationPct.toFixed(2)}%
                      </div>
                    </div>
                    <div className="rounded border border-slate-800/90 bg-slate-950/80 px-2 py-1">
                      <div className="text-caption-2 uppercase text-slate-400">Conjunction</div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-cyan-300">
                        {formatSynodicPeriod(selectedLink.synodicPeriodDays)}
                      </div>
                    </div>
                  </div>

                  <p className="text-caption-2 text-slate-300 leading-relaxed">
                    {selectedLink.stabilityInsight}
                  </p>

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onSelectBody(selectedLink.innerId)}
                      className="flex-1 px-2 py-1 rounded border border-slate-700/90 bg-slate-900 hover:bg-slate-800 text-caption-2 font-medium text-slate-200 transition-colors cursor-pointer truncate"
                    >
                      Focus {selectedLink.innerName}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectBody(selectedLink.outerId)}
                      className="flex-1 px-2 py-1 rounded border border-slate-700/90 bg-slate-900 hover:bg-slate-800 text-caption-2 font-medium text-slate-200 transition-colors cursor-pointer truncate"
                    >
                      Focus {selectedLink.outerName}
                    </button>
                  </div>
                </div>
              )}

              {/* 3-Body Laplace Chain Relations (e.g. TRAPPIST-1) */}
              {analysis.laplaceTriplets.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-caption-2">
                    <span className="uppercase tracking-wider text-slate-400">
                      3-Body Laplace Locks ({analysis.laplaceTriplets.length})
                    </span>
                    <span className="text-slate-400">Phase-locked triplets</span>
                  </div>
                  <div className="space-y-1">
                    {analysis.laplaceTriplets.slice(0, 5).map((triplet) => (
                      <div
                        key={triplet.id}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-slate-800/80 bg-slate-950/60 text-caption-2"
                      >
                        <span className="font-mono-tabular text-slate-200 truncate">
                          {triplet.relationFormula}
                        </span>
                        <span className="font-mono-tabular text-emerald-300/90 shrink-0">
                          {triplet.ratiosLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
};
