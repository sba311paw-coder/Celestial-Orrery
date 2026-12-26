import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  FlaskConical,
  X,
} from 'lucide-react';
import {
  BIOSIGNATURE_SPECTRAL_BANDS,
  BiosignatureRegime,
  buildCatalogBiosignatureProfiles,
  buildSyntheticTransmissionSpectrum,
  buildSystemBiosignatureProfiles,
  EARTH_GAS_BASELINES_PPM,
  ExoplanetBiosignatureProfile,
  formatPpm,
  formatRatioCompact,
} from '../data/biosignatures';
import { formatInsolation } from '../data/habitability';
import { StarSystemData } from '../data/systems';
import { useHudContainer } from './HudContainerContext';
import { SheetCloseButton } from './SheetFold';

export interface BiosignatureOverlayProps {
  system: StarSystemData;
  systems: readonly StarSystemData[];
  focusedBodyId: string | null;
  onSelectBody: (bodyId: string) => void;
  onJumpToPlanet: (systemId: string, bodyId: string) => void;
  onClose: () => void;
}

type OverlayTab = 'ratios' | 'spectrum' | 'compare';
type CompareScope = 'system' | 'catalog';

// Log-log CH4 vs O2 phase space chart dimensions
const MAP_W = 376;
const MAP_H = 160;
const MAP_PAD_L = 44;
const MAP_PAD_R = 14;
const MAP_PAD_T = 14;
const MAP_PAD_B = 26;
const MAP_PLOT_W = MAP_W - MAP_PAD_L - MAP_PAD_R;
const MAP_PLOT_H = MAP_H - MAP_PAD_T - MAP_PAD_B;

// X axis: log10(O2 ppm) from -4 (0.0001 ppm) to +6 (1,000,000 ppm)
const O2_LOG_MIN = -4;
const O2_LOG_MAX = 6;
// Y axis: log10(CH4 ppm) from -3 (0.001 ppm) to +5 (100,000 ppm)
const CH4_LOG_MIN = -3;
const CH4_LOG_MAX = 5;

// Synthetic transmission spectrum dimensions
const SPEC_W = 376;
const SPEC_H = 152;
const SPEC_PAD_L = 44;
const SPEC_PAD_R = 12;
const SPEC_PAD_T = 18;
const SPEC_PAD_B = 24;
const SPEC_PLOT_W = SPEC_W - SPEC_PAD_L - SPEC_PAD_R;
const SPEC_PLOT_H = SPEC_H - SPEC_PAD_T - SPEC_PAD_B;
const SPEC_WL_LOG_MIN = Math.log10(0.6);
const SPEC_WL_LOG_MAX = Math.log10(12.0);

function mapO2ToX(log10O2: number): number {
  const norm = Math.max(0, Math.min(1, (log10O2 - O2_LOG_MIN) / (O2_LOG_MAX - O2_LOG_MIN)));
  return MAP_PAD_L + norm * MAP_PLOT_W;
}

function mapCh4ToY(log10Ch4: number): number {
  const norm = Math.max(0, Math.min(1, (log10Ch4 - CH4_LOG_MIN) / (CH4_LOG_MAX - CH4_LOG_MIN)));
  return MAP_PAD_T + MAP_PLOT_H * (1 - norm);
}

function mapWlToX(wavelengthUm: number): number {
  const logW = Math.log10(Math.max(0.6, Math.min(12.0, wavelengthUm)));
  const norm = (logW - SPEC_WL_LOG_MIN) / (SPEC_WL_LOG_MAX - SPEC_WL_LOG_MIN);
  return SPEC_PAD_L + norm * SPEC_PLOT_W;
}

function getRegimeTone(regime: BiosignatureRegime): {
  textClass: string;
  barColor: string;
  shortTag: string;
} {
  switch (regime) {
    case 'strong-disequilibrium':
      return {
        textClass: 'text-emerald-300',
        barColor: '#34d399',
        shortTag: 'Strong O₂/CH₄',
      };
    case 'archean-methanogenic':
      return {
        textClass: 'text-cyan-300',
        barColor: '#22d3ee',
        shortTag: 'CO₂/CH₄ Pair',
      };
    case 'photochemical-caution':
      return {
        textClass: 'text-amber-300',
        barColor: '#f59e0b',
        shortTag: 'UV False-Pos Risk',
      };
    case 'reducing-envelope':
      return {
        textClass: 'text-sky-300',
        barColor: '#38bdf8',
        shortTag: 'H₂/He Envelope',
      };
    default:
      return {
        textClass: 'text-slate-400',
        barColor: '#64748b',
        shortTag: 'Abiotic',
      };
  }
}

function pickDefaultBiosignaturePlanetId(
  profiles: readonly ExoplanetBiosignatureProfile[],
  focusedBodyId: string | null
): string {
  if (focusedBodyId && profiles.some((p) => p.planet.id === focusedBodyId)) {
    return focusedBodyId;
  }
  const sorted = [...profiles].sort((a, b) => {
    if (b.disequilibriumIndex !== a.disequilibriumIndex) {
      return b.disequilibriumIndex - a.disequilibriumIndex;
    }
    return b.habitability.esi - a.habitability.esi;
  });
  return sorted[0]?.planet.id ?? '';
}

export const BiosignatureOverlay: React.FC<BiosignatureOverlayProps> = ({
  system,
  systems,
  focusedBodyId,
  onSelectBody,
  onJumpToPlanet,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [collapsed, setCollapsed] = useState(false);
  const effectiveCollapsed = inSheet ? false : collapsed;
  const [activeTab, setActiveTab] = useState<OverlayTab>('ratios');
  const [compareScope, setCompareScope] = useState<CompareScope>('catalog');
  const [hoveredSpecIdx, setHoveredSpecIdx] = useState<number | null>(null);
  const [hoveredMapPlanetId, setHoveredMapPlanetId] = useState<string | null>(null);

  const systemProfiles = useMemo(
    () => buildSystemBiosignatureProfiles(system),
    [system]
  );

  const catalogProfiles = useMemo(
    () => buildCatalogBiosignatureProfiles(systems),
    [systems]
  );

  const [selectedPlanetId, setSelectedPlanetId] = useState<string>(() =>
    pickDefaultBiosignaturePlanetId(systemProfiles, focusedBodyId)
  );

  // Sync smoothly with 3D viewport focus or system changes
  useEffect(() => {
    setSelectedPlanetId((prev) => {
      if (focusedBodyId && systemProfiles.some((p) => p.planet.id === focusedBodyId)) {
        return focusedBodyId;
      }
      if (systemProfiles.some((p) => p.planet.id === prev)) {
        return prev;
      }
      return pickDefaultBiosignaturePlanetId(systemProfiles, focusedBodyId);
    });
    setHoveredSpecIdx(null);
    setHoveredMapPlanetId(null);
  }, [systemProfiles, focusedBodyId]);

  const activeProfile = useMemo(() => {
    return (
      systemProfiles.find((p) => p.planet.id === selectedPlanetId) ??
      systemProfiles[0] ??
      null
    );
  }, [systemProfiles, selectedPlanetId]);

  const spectrumPoints = useMemo(() => {
    if (!activeProfile) return [];
    return buildSyntheticTransmissionSpectrum(activeProfile, 96);
  }, [activeProfile]);

  const spectrumGeometry = useMemo(() => {
    if (spectrumPoints.length === 0) return null;
    let maxPpm = 5;
    for (let i = 0; i < spectrumPoints.length; i++) {
      if (spectrumPoints[i].depthPpm > maxPpm) maxPpm = spectrumPoints[i].depthPpm;
    }
    const yMax = maxPpm * 1.16;
    const pts: string[] = new Array(spectrumPoints.length);
    for (let i = 0; i < spectrumPoints.length; i++) {
      const p = spectrumPoints[i];
      const x = mapWlToX(p.wavelengthUm);
      const y = SPEC_PAD_T + SPEC_PLOT_H * (1 - p.depthPpm / yMax);
      pts[i] = `${x.toFixed(1)},${y.toFixed(1)}`;
    }
    const polyline = pts.join(' ');
    const baseY = SPEC_PAD_T + SPEC_PLOT_H;
    const areaPath = `M ${SPEC_PAD_L},${baseY} L ${polyline.replace(/ /g, ' L ')} L ${SPEC_PAD_L + SPEC_PLOT_W},${baseY} Z`;
    return { yMax, polyline, areaPath };
  }, [spectrumPoints]);

  if (!activeProfile) return null;

  const tone = getRegimeTone(activeProfile.regime);
  const earthX = mapO2ToX(Math.log10(EARTH_GAS_BASELINES_PPM.O2));
  const earthY = mapCh4ToY(Math.log10(EARTH_GAS_BASELINES_PPM.CH4));
  // Archean Earth reference (~1 ppm O2, ~1000 ppm CH4)
  const archeanX = mapO2ToX(0);
  const archeanY = mapCh4ToY(3);

  // Biogenic disequilibrium shaded box: O2 >= 1000 ppm (log >= 3) and CH4 >= 0.5 ppm (log >= -0.3)
  const bioBoxX1 = mapO2ToX(3);
  const bioBoxX2 = mapO2ToX(5.7);
  const bioBoxY1 = mapCh4ToY(3.4);
  const bioBoxY2 = mapCh4ToY(-0.3);

  // Hovered or active spectrum point
  const activeSpecIdx =
    hoveredSpecIdx !== null
      ? Math.max(0, Math.min(spectrumPoints.length - 1, hoveredSpecIdx))
      : null;
  const activeSpecPt = activeSpecIdx !== null ? spectrumPoints[activeSpecIdx] : null;

  const handleSpectrumPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (spectrumPoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * SPEC_W;
    const norm = Math.max(0, Math.min(1, (svgX - SPEC_PAD_L) / SPEC_PLOT_W));
    setHoveredSpecIdx(Math.round(norm * (spectrumPoints.length - 1)));
  };

  const compareRows = useMemo(() => {
    if (compareScope === 'system') {
      return [...systemProfiles].sort(
        (a, b) => b.disequilibriumIndex - a.disequilibriumIndex
      );
    }
    return catalogProfiles.slice(0, 12);
  }, [compareScope, systemProfiles, catalogProfiles]);

  const hoveredMapProfile = hoveredMapPlanetId
    ? systemProfiles.find((p) => p.planet.id === hoveredMapPlanetId) ?? null
    : null;
  const mapReadoutProfile = hoveredMapProfile ?? activeProfile;

  return (
    <section
      aria-label="Exoplanet atmospheric bio-signature indicators overlay"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(348px,100%)] sm:w-[412px] max-w-full rounded-xl border border-slate-800/90 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))]'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FlaskConical className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-display text-xs font-semibold text-white truncate">
              Atmospheric Bio-Signatures
            </h2>
            <p className="text-caption-2 text-slate-400 truncate">
              CH₄ / O₂ Disequilibrium · Habitability-Derived
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!inSheet && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={effectiveCollapsed ? 'Expand bio-signature panel' : 'Collapse bio-signature panel'}
              className="p-1.5 rounded-md border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-100 hover:border-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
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
            aria-label="Close atmospheric bio-signatures panel"
            className="p-1.5 rounded-md border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-100 hover:border-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </SheetCloseButton>
        </div>
      </div>

      {!effectiveCollapsed && (
        <div className={`${inSheet ? '' : 'overflow-y-auto orrery-scroll min-h-0 flex-1 '}px-3.5 py-3 space-y-3`}>
          {/* Planet Selector + Visualization Mode Tabs */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <label htmlFor="biosig-planet-select" className="sr-only">
                  Selected planet for atmospheric bio-signature analysis
                </label>
                <select
                  id="biosig-planet-select"
                  value={activeProfile.planet.id}
                  onChange={(e) => setSelectedPlanetId(e.target.value)}
                  className="min-w-0 flex-1 bg-slate-900/90 border border-slate-800 rounded-md px-2 py-1 text-xs font-medium text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-400/60 cursor-pointer"
                >
                  {systemProfiles.map((p) => (
                    <option key={p.planet.id} value={p.planet.id}>
                      {p.planet.name} (ESI {p.habitability.esi.toFixed(2)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onSelectBody(activeProfile.planet.id)}
                  title={`Focus ${activeProfile.planet.name} in 3D viewport`}
                  aria-label={`Focus ${activeProfile.planet.name} in 3D viewport`}
                  className="p-1.5 rounded-md border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-emerald-300 hover:border-emerald-500/50 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                >
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Bio-signature view mode"
                className="flex items-center rounded-md border border-slate-800 bg-slate-900/80 p-0.5 shrink-0"
              >
                {(
                  [
                    { id: 'ratios', label: 'CH₄/O₂' },
                    { id: 'spectrum', label: 'Spectrum' },
                    { id: 'compare', label: 'Rank' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-2 py-0.5 rounded text-caption-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'bg-emerald-500/20 text-emerald-100 font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Clean unboxed Habitability Metadata line (Zero-Pill discipline) */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption-2 font-mono-tabular text-slate-400">
              <span className="text-slate-200 font-medium">
                ESI {activeProfile.habitability.esi.toFixed(2)}
              </span>
              <span aria-hidden="true">·</span>
              <span className={tone.textClass}>{activeProfile.habitability.tierLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{activeProfile.planet.meanTempK} K</span>
              <span aria-hidden="true">·</span>
              <span>{formatInsolation(activeProfile.habitability.insolationEarth)}</span>
              <span aria-hidden="true">·</span>
              <span>Class {activeProfile.habitability.starSpectralClass}</span>
            </div>
          </div>

          {/* 3-Column Unboxed Summary Metrics separated by hairline dividers */}
          <div className="grid grid-cols-3 divide-x divide-slate-800/90 border-t border-b border-slate-800/90 py-2">
            <div className="pr-2">
              <div className="text-caption-2 text-slate-400">CH₄ / O₂ Ratio</div>
              <div className="font-mono-tabular text-xs font-semibold text-emerald-200 mt-0.5 truncate">
                {formatRatioCompact(activeProfile.ch4ToO2Ratio)}
              </div>
              <div className="font-mono-tabular text-caption-2 text-slate-400">
                log₁₀ {activeProfile.log10Ch4ToO2 >= 0 ? '+' : ''}
                {activeProfile.log10Ch4ToO2.toFixed(1)}
              </div>
            </div>
            <div className="px-2.5">
              <div className="text-caption-2 text-slate-400">Disequilibrium</div>
              <div className={`font-mono-tabular text-xs font-semibold mt-0.5 ${tone.textClass}`}>
                {activeProfile.disequilibriumIndex} / 100
              </div>
              <div className="text-caption-2 text-slate-400 truncate">{tone.shortTag}</div>
            </div>
            <div className="pl-2.5">
              <div className="text-caption-2 text-slate-400">False-Positive</div>
              <div
                className={`font-mono-tabular text-xs font-semibold mt-0.5 ${
                  activeProfile.abioticFalsePositivePct >= 55
                    ? 'text-rose-300'
                    : activeProfile.abioticFalsePositivePct >= 28
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }`}
              >
                {activeProfile.abioticFalsePositivePct}%
              </div>
              <div className="font-mono-tabular text-caption-2 text-slate-400">
                Retain {activeProfile.retentionPct}%
              </div>
            </div>
          </div>

          {/* TAB 1: CH4 / O2 Phase Map + Mixing Ratio Bars */}
          {activeTab === 'ratios' && (
            <div className="space-y-3">
              {/* Log-Log O2 vs CH4 Thermodynamic Disequilibrium Phase Plot */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-caption-2 text-slate-400">
                  <span>O₂ vs. CH₄ Disequilibrium Space (ppm)</span>
                  <span className="font-mono-tabular text-slate-400">
                    Click point to inspect
                  </span>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-[#060912]">
                  <svg
                    viewBox={`0 0 ${MAP_W} ${MAP_H}`}
                    role="img"
                    aria-label={`O2 versus CH4 atmospheric bio-signature phase map for ${system.name}`}
                    className="w-full h-[160px] block select-none"
                  >
                    {/* Shaded Biogenic Disequilibrium Zone */}
                    <rect
                      x={bioBoxX1}
                      y={bioBoxY1}
                      width={Math.max(4, bioBoxX2 - bioBoxX1)}
                      height={Math.max(4, bioBoxY2 - bioBoxY1)}
                      fill="#10b981"
                      fillOpacity="0.11"
                      stroke="#34d399"
                      strokeOpacity="0.38"
                      strokeDasharray="3 2.5"
                      strokeWidth="1"
                    />
                    <text
                      x={bioBoxX2 - 4}
                      y={bioBoxY1 + 10}
                      textAnchor="end"
                      fill="#6ee7b7"
                      fontSize="11"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      Biogenic O₂+CH₄ Zone
                    </text>

                    {/* Gridlines (log O2 on X, log CH4 on Y) */}
                    {[-4, -2, 0, 2, 4, 6].map((exp) => {
                      const x = mapO2ToX(exp);
                      return (
                        <g key={`x-${exp}`}>
                          <line
                            x1={x}
                            y1={MAP_PAD_T}
                            x2={x}
                            y2={MAP_PAD_T + MAP_PLOT_H}
                            stroke="#1e293b"
                            strokeWidth="0.75"
                          />
                          <text
                            x={x}
                            y={MAP_H - 8}
                            textAnchor="middle"
                            fill="#64748b"
                            fontSize="11"
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            10^{exp}
                          </text>
                        </g>
                      );
                    })}

                    {[-2, 0, 2, 4].map((exp) => {
                      const y = mapCh4ToY(exp);
                      return (
                        <g key={`y-${exp}`}>
                          <line
                            x1={MAP_PAD_L}
                            y1={y}
                            x2={MAP_PAD_L + MAP_PLOT_W}
                            y2={y}
                            stroke="#1e293b"
                            strokeWidth="0.75"
                          />
                          <text
                            x={MAP_PAD_L - 5}
                            y={y + 3}
                            textAnchor="end"
                            fill="#64748b"
                            fontSize="11"
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            10^{exp}
                          </text>
                        </g>
                      );
                    })}

                    {/* Axis titles */}
                    <text
                      x={MAP_PAD_L + 2}
                      y={MAP_PAD_T + 9}
                      fill="#64748b"
                      fontSize="11"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      CH₄
                    </text>
                    <text
                      x={MAP_PAD_L + MAP_PLOT_W}
                      y={MAP_PAD_T + MAP_PLOT_H - 4}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="11"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      O₂ (ppm)
                    </text>

                    {/* Reference Benchmarks: Modern Earth (⊕) & Archean Earth */}
                    <g opacity="0.8">
                      <line
                        x1={earthX - 4.5}
                        y1={earthY}
                        x2={earthX + 4.5}
                        y2={earthY}
                        stroke="#38bdf8"
                        strokeWidth="1"
                      />
                      <line
                        x1={earthX}
                        y1={earthY - 4.5}
                        x2={earthX}
                        y2={earthY + 4.5}
                        stroke="#38bdf8"
                        strokeWidth="1"
                      />
                      <text
                        x={earthX - 6}
                        y={earthY + 11}
                        textAnchor="end"
                        fill="#7dd3fc"
                        fontSize="11"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        Earth⊕
                      </text>

                      <circle
                        cx={archeanX}
                        cy={archeanY}
                        r="2.4"
                        fill="none"
                        stroke="#22d3ee"
                        strokeWidth="1"
                        strokeDasharray="1.5 1.5"
                      />
                      <text
                        x={archeanX + 5}
                        y={archeanY + 3}
                        fill="#67e8f9"
                        fontSize="11"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        Archean
                      </text>
                    </g>

                    {/* System Planet Markers */}
                    {systemProfiles.map((p) => {
                      const cx = mapO2ToX(p.gasById.O2.log10Ppm);
                      const cy = mapCh4ToY(p.gasById.CH4.log10Ppm);
                      const isSel = p.planet.id === activeProfile.planet.id;
                      const isHov = p.planet.id === hoveredMapPlanetId;
                      return (
                        <g
                          key={p.planet.id}
                          onMouseEnter={() => setHoveredMapPlanetId(p.planet.id)}
                          onMouseLeave={() => setHoveredMapPlanetId(null)}
                          onClick={() => setSelectedPlanetId(p.planet.id)}
                          className="cursor-pointer"
                        >
                          {isSel && (
                            <circle
                              cx={cx}
                              cy={cy}
                              r="7"
                              fill="none"
                              stroke="#34d399"
                              strokeWidth="1.2"
                              strokeOpacity="0.85"
                            />
                          )}
                          <circle
                            cx={cx}
                            cy={cy}
                            r={isSel ? 4.2 : isHov ? 3.8 : 3.0}
                            fill={p.planet.swatchColor}
                            stroke={isSel ? '#ecfdf5' : '#060912'}
                            strokeWidth={isSel ? 1.3 : 1}
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Live Probe Readout under Phase Map */}
                <div className="flex items-center justify-between gap-2 text-caption-2 font-mono-tabular text-slate-300">
                  <span className="truncate font-medium text-white">
                    {mapReadoutProfile.planet.name}
                  </span>
                  <span className="shrink-0 text-slate-400">
                    O₂ <span className="text-sky-300">{formatPpm(mapReadoutProfile.gasById.O2.mixingRatioPpm)}</span>
                    {' · '}
                    CH₄ <span className="text-emerald-300">{formatPpm(mapReadoutProfile.gasById.CH4.mixingRatioPpm)}</span>
                  </span>
                </div>
              </div>

              {/* Atmospheric Species Mixing Ratios */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-caption-2 text-slate-400">
                  <span>Atmospheric Species (Log Abundance)</span>
                  <span className="font-mono-tabular text-slate-400">Tick = Earth⊕</span>
                </div>
                <div className="space-y-1.5">
                  {activeProfile.gases.map((gas) => {
                    // Map log10(ppm) from -4..6 to 0..100%
                    const pct = Math.max(
                      2,
                      Math.min(100, ((gas.log10Ppm - -4) / 10) * 100)
                    );
                    const earthPct = Math.max(
                      1,
                      Math.min(
                        99,
                        ((Math.log10(Math.max(1e-4, gas.earthBaselinePpm)) - -4) / 10) * 100
                      )
                    );
                    return (
                      <div key={gas.id} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-caption-2">
                          <span className="flex items-center gap-1.5 min-w-0 truncate">
                            <span
                              className="font-mono-tabular font-semibold w-7 shrink-0"
                              style={{ color: gas.colorHex }}
                            >
                              {gas.formula}
                            </span>
                            <span className="text-slate-300 truncate text-caption-2">
                              {gas.name}
                            </span>
                          </span>
                          <span className="font-mono-tabular text-caption-2 text-slate-200 shrink-0">
                            {formatPpm(gas.mixingRatioPpm)}
                          </span>
                        </div>
                        <div className="relative h-1.5 w-full rounded-sm bg-slate-900 overflow-hidden">
                          <div
                            className="h-full rounded-sm transition-all duration-200"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: gas.colorHex,
                              opacity: 0.82,
                            }}
                          />
                          <div
                            title={`Earth baseline: ${formatPpm(gas.earthBaselinePpm)}`}
                            className="absolute top-0 bottom-0 w-px bg-white/75"
                            style={{ left: `${earthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Empirical Astrobiological Note */}
              <div className="pt-2 border-t border-slate-800/80 space-y-1 text-caption-2">
                <div className="flex items-center justify-between text-caption-2">
                  <span className={`font-medium ${tone.textClass}`}>
                    {activeProfile.regimeLabel}
                  </span>
                  <span className="font-mono-tabular text-slate-400">
                    CH₄ τ ×{activeProfile.ch4LifetimeFactor.toFixed(1)}
                  </span>
                </div>
                <p className="text-slate-300 leading-snug text-caption-2">
                  {activeProfile.interpretation}
                </p>
                <div className="text-caption-2 text-slate-400">
                  False-positive driver: {activeProfile.falsePositiveDriver}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Synthetic Transmission Spectrum (0.6 - 12 um) */}
          {activeTab === 'spectrum' && spectrumGeometry && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-caption-2 text-slate-400">
                  <span>Transmission Absorption (0.6 – 12.0 μm)</span>
                  <span className="font-mono-tabular text-slate-400">
                    Peak ~{activeProfile.peakTransitSignalPpm.toFixed(1)} ppm
                  </span>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-[#060912]">
                  <svg
                    viewBox={`0 0 ${SPEC_W} ${SPEC_H}`}
                    role="img"
                    aria-label={`Synthetic transmission spectrum for ${activeProfile.planet.name}`}
                    onPointerMove={handleSpectrumPointerMove}
                    onPointerLeave={() => setHoveredSpecIdx(null)}
                    className="w-full h-[152px] block cursor-crosshair select-none"
                  >
                    <defs>
                      <linearGradient id="biosig-spec-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#34d399" stopOpacity="0.25" />
                        <stop offset="100%" stopColor="#34d399" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {/* Molecular Band Guide Markers */}
                    {BIOSIGNATURE_SPECTRAL_BANDS.map((band, idx) => {
                      const bx = mapWlToX(band.wavelengthUm);
                      return (
                        <g key={`${band.species}-${idx}`}>
                          <line
                            x1={bx}
                            y1={SPEC_PAD_T}
                            x2={bx}
                            y2={SPEC_PAD_T + SPEC_PLOT_H}
                            stroke={band.colorHex}
                            strokeOpacity="0.24"
                            strokeDasharray="2 2.5"
                            strokeWidth="1"
                          />
                          <text
                            x={bx}
                            y={SPEC_PAD_T - 4}
                            textAnchor="middle"
                            fill={band.colorHex}
                            fontSize="11"
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            {band.formula}
                          </text>
                        </g>
                      );
                    })}

                    {/* Horizontal Y ticks */}
                    {[spectrumGeometry.yMax, spectrumGeometry.yMax * 0.5, 0].map((val, i) => {
                      const y = SPEC_PAD_T + SPEC_PLOT_H * (1 - val / spectrumGeometry.yMax);
                      return (
                        <g key={i}>
                          <line
                            x1={SPEC_PAD_L}
                            y1={y}
                            x2={SPEC_PAD_L + SPEC_PLOT_W}
                            y2={y}
                            stroke="#1e293b"
                            strokeWidth="0.75"
                          />
                          <text
                            x={SPEC_PAD_L - 5}
                            y={y + 3}
                            textAnchor="end"
                            fill="#64748b"
                            fontSize="11"
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            {val >= 100 ? val.toFixed(0) : val.toFixed(1)}
                          </text>
                        </g>
                      );
                    })}

                    <path d={spectrumGeometry.areaPath} fill="url(#biosig-spec-grad)" />
                    <polyline
                      points={spectrumGeometry.polyline}
                      fill="none"
                      stroke="#34d399"
                      strokeWidth="1.65"
                      strokeLinejoin="round"
                    />

                    {/* Crosshair probe */}
                    {activeSpecPt && (
                      <>
                        <line
                          x1={mapWlToX(activeSpecPt.wavelengthUm)}
                          y1={SPEC_PAD_T}
                          x2={mapWlToX(activeSpecPt.wavelengthUm)}
                          y2={SPEC_PAD_T + SPEC_PLOT_H}
                          stroke="#e2e8f0"
                          strokeOpacity="0.55"
                          strokeWidth="1"
                          strokeDasharray="2 2"
                        />
                        <circle
                          cx={mapWlToX(activeSpecPt.wavelengthUm)}
                          cy={
                            SPEC_PAD_T +
                            SPEC_PLOT_H * (1 - activeSpecPt.depthPpm / spectrumGeometry.yMax)
                          }
                          r="3.2"
                          fill="#34d399"
                          stroke="#060912"
                          strokeWidth="1.2"
                        />
                      </>
                    )}

                    {/* X-axis log wavelength ticks */}
                    {[0.7, 1.5, 3.0, 6.0, 10.0].map((wl) => (
                      <text
                        key={wl}
                        x={mapWlToX(wl)}
                        y={SPEC_H - 7}
                        textAnchor="middle"
                        fill="#64748b"
                        fontSize="11"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {wl}μm
                      </text>
                    ))}
                  </svg>
                </div>

                {/* Spectrum Crosshair Readout */}
                <div className="flex items-center justify-between gap-2 text-caption-2 font-mono-tabular text-slate-300">
                  {activeSpecPt ? (
                    <>
                      <span>
                        λ <strong className="text-white">{activeSpecPt.wavelengthUm.toFixed(2)} μm</strong>
                        {' · '}
                        ΔD <strong className="text-emerald-300">{activeSpecPt.depthPpm.toFixed(1)} ppm</strong>
                      </span>
                      <span className="text-slate-400">
                        Dominant:{' '}
                        <span className="text-slate-100">
                          {activeSpecPt.dominantSpecies === 'continuum'
                            ? 'Continuum / Rayleigh'
                            : activeProfile.gasById[activeSpecPt.dominantSpecies].formula}
                        </span>
                      </span>
                    </>
                  ) : (
                    <>
                      <span>Hover spectrum to inspect absorption bands</span>
                      <span className="text-slate-400">NIRSpec · MIRI range</span>
                    </>
                  )}
                </div>
              </div>

              {/* Atmospheric Scale Height & Detectability Context */}
              <div className="grid grid-cols-3 divide-x divide-slate-800/90 border-t border-slate-800/90 pt-2.5 text-caption-2">
                <div className="pr-2">
                  <div className="text-slate-400">Scale Height H</div>
                  <div className="font-mono-tabular text-xs font-semibold text-slate-100 mt-0.5">
                    {activeProfile.scaleHeightKm.toFixed(1)} km
                  </div>
                </div>
                <div className="px-2.5">
                  <div className="text-slate-400">Mean Weight μ</div>
                  <div className="font-mono-tabular text-xs font-semibold text-slate-100 mt-0.5">
                    {activeProfile.meanMolecularWeightAmu.toFixed(1)} amu
                  </div>
                </div>
                <div className="pl-2.5">
                  <div className="text-slate-400">5H Transit ΔD</div>
                  <div className="font-mono-tabular text-xs font-semibold text-emerald-200 mt-0.5">
                    {activeProfile.peakTransitSignalPpm.toFixed(1)} ppm
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Ranked Exoplanet Bio-Signature Comparison */}
          {activeTab === 'compare' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption-2 text-slate-400">
                  Ranked by O₂/CH₄ Thermodynamic Disequilibrium
                </span>
                <div
                  role="group"
                  aria-label="Comparison scope"
                  className="flex items-center rounded-md border border-slate-800 bg-slate-900/80 p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setCompareScope('system')}
                    aria-pressed={compareScope === 'system'}
                    className={`px-1.5 py-0.5 rounded text-caption-2 font-medium cursor-pointer transition-colors ${
                      compareScope === 'system'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    System
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareScope('catalog')}
                    aria-pressed={compareScope === 'catalog'}
                    className={`px-1.5 py-0.5 rounded text-caption-2 font-medium cursor-pointer transition-colors ${
                      compareScope === 'catalog'
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All Worlds
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-800/70">
                {compareRows.map((row) => {
                  const rowTone = getRegimeTone(row.regime);
                  const isCurrent =
                    row.systemId === system.id && row.planet.id === activeProfile.planet.id;
                  return (
                    <button
                      key={`${row.systemId}-${row.planet.id}`}
                      type="button"
                      onClick={() => {
                        if (row.systemId === system.id) {
                          setSelectedPlanetId(row.planet.id);
                          onSelectBody(row.planet.id);
                        } else {
                          onJumpToPlanet(row.systemId, row.planet.id);
                        }
                        setActiveTab('ratios');
                      }}
                      className={`w-full text-left py-2 px-1.5 rounded transition-colors cursor-pointer ${
                        isCurrent ? 'bg-emerald-500/10' : 'hover:bg-slate-900/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="flex items-center gap-1.5 min-w-0 truncate">
                          <span
                            className="w-2 h-2 rounded-sm shrink-0"
                            style={{ backgroundColor: row.planet.swatchColor }}
                            aria-hidden="true"
                          />
                          <span className="font-medium text-slate-100 truncate">
                            {row.planet.name}
                          </span>
                          {compareScope === 'catalog' && (
                            <span className="text-caption-2 text-slate-400 shrink-0">
                              {row.systemShortLabel}
                            </span>
                          )}
                        </span>
                        <span className={`font-mono-tabular text-caption-2 font-semibold shrink-0 ${rowTone.textClass}`}>
                          {row.disequilibriumIndex}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-caption-2 font-mono-tabular text-slate-400 mt-0.5">
                        <span>
                          CH₄/O₂ {formatRatioCompact(row.ch4ToO2Ratio)} · ESI{' '}
                          {row.habitability.esi.toFixed(2)}
                        </span>
                        <span className="text-slate-400 truncate">{rowTone.shortTag}</span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-slate-900 overflow-hidden mt-1">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(2, row.disequilibriumIndex)}%`,
                            backgroundColor: rowTone.barColor,
                            opacity: 0.82,
                          }}
                        />
                      </div>
                    </button>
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
