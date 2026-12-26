import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  Layers,
  Scale,
  Sparkles,
} from 'lucide-react';
import { ModalFrame, useIsCompactModalViewport } from './ui/ModalFrame';
import {
  DIMENSIONAL_SCALE_LADDER,
  EMPIRICAL_VERIFICATION_VERDICT,
  EmpiricalStatusLevel,
  EXPERIMENTAL_CONSTRAINTS,
  PhysicsSchematicKind,
  THEORETICAL_FRAMEWORKS,
} from '../data/extraDimensionsAndStringTheory';

interface ExtraDimensionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenGlossaryTerm?: (termId: string) => void;
  onLaunchStringTheoryView?: () => void;
}

type ModalTabId = 'scale' | 'evidence' | 'frameworks';

function getStatusTextClass(status: EmpiricalStatusLevel): string {
  switch (status) {
    case 'established-physics':
      return 'text-emerald-400';
    case 'experimentally-constrained':
      return 'text-cyan-400';
    case 'mathematical-tool':
      return 'text-sky-300';
    case 'unverified-theory':
      return 'text-amber-400';
  }
}

function getStatusGlyph(status: EmpiricalStatusLevel): string {
  switch (status) {
    case 'established-physics':
      return '●';
    case 'experimentally-constrained':
      return '◆';
    case 'mathematical-tool':
      return '◇';
    case 'unverified-theory':
      return '▲';
  }
}

const PhysicsSchematicSvg: React.FC<{ kind: PhysicsSchematicKind }> = ({ kind }) => {
  if (kind === 'spacetime-4d') {
    return (
      <svg
        viewBox="0 0 320 156"
        className="w-full h-36 sm:h-40 select-none"
        role="img"
        aria-label="4D spacetime gravitational curvature grid diagram"
      >
        <rect x="0" y="0" width="320" height="156" fill="#060a14" rx="6" />
        {/* 4D Curved Geodesic Grid */}
        {[34, 58, 82, 106, 130].map((y, idx) => {
          const dip = idx === 2 ? 26 : idx === 1 || idx === 3 ? 16 : 6;
          return (
            <path
              key={`h-${y}`}
              d={`M 22 ${y} Q 160 ${y + dip} 298 ${y}`}
              fill="none"
              stroke="rgba(6, 182, 212, 0.34)"
              strokeWidth="1"
            />
          );
        })}
        {[52, 96, 140, 180, 224, 268].map((x) => {
          const pull = (160 - x) * 0.14;
          return (
            <path
              key={`v-${x}`}
              d={`M ${x} 22 Q ${x + pull} 82 ${x} 138`}
              fill="none"
              stroke="rgba(148, 163, 184, 0.22)"
              strokeWidth="1"
            />
          );
        })}
        {/* Central Mass Well */}
        <circle cx="160" cy="78" r="14" fill="rgba(16, 185, 129, 0.18)" stroke="#34d399" strokeWidth="1.5" />
        <circle cx="160" cy="78" r="4.5" fill="#34d399" />
        <text x="16" y="18" fill="#94a3b8" fontSize="11" fontFamily="monospace">
          4D SPACETIME · g_μν CURVATURE
        </text>
        <text x="16" y="148" fill="#34d399" fontSize="11" fontFamily="monospace">
          ● EMPIRICALLY CONFIRMED (GR + LIGO GW170817)
        </text>
      </svg>
    );
  }

  if (kind === 'string-brane') {
    return (
      <svg
        viewBox="0 0 320 156"
        className="w-full h-36 sm:h-40 select-none"
        role="img"
        aria-label="Theoretical open string anchored to 3-brane and closed graviton string loop in higher-dimensional bulk"
      >
        <rect x="0" y="0" width="320" height="156" fill="#060a14" rx="6" />
        {/* 3-Brane Plane */}
        <polygon
          points="26,112 92,76 294,76 228,112"
          fill="rgba(6, 182, 212, 0.10)"
          stroke="rgba(6, 182, 212, 0.55)"
          strokeWidth="1"
        />
        {/* Open String Anchored to Brane */}
        <path
          d="M 102 98 C 110 64, 134 58, 148 96"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="2"
          strokeLinecap="round"
          className="hud-svg-pulse-stroke"
        />
        <circle cx="102" cy="98" r="2.8" fill="#fbbf24" />
        <circle cx="148" cy="96" r="2.8" fill="#fbbf24" />
        {/* Closed Graviton Loop in Bulk */}
        <ellipse
          cx="224"
          cy="46"
          rx="22"
          ry="11"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1.8"
          strokeDasharray="3 2"
          className="hud-svg-drift"
        />
        <text x="16" y="18" fill="#94a3b8" fontSize="11" fontFamily="monospace">
          10D / 11D BRANE-BULK SCHEMATIC (THEORETICAL)
        </text>
        <text x="86" y="128" fill="#fbbf24" fontSize="11" fontFamily="monospace">
          OPEN STRING (GAUGE)
        </text>
        <text x="190" y="28" fill="#38bdf8" fontSize="11" fontFamily="monospace">
          CLOSED LOOP (GRAVITON)
        </text>
        <text x="16" y="148" fill="#f59e0b" fontSize="11" fontFamily="monospace">
          ▲ UNVERIFIED THEORY · NO DIRECT DETECTION
        </text>
      </svg>
    );
  }

  if (kind === 'calabi-yau') {
    return (
      <svg
        viewBox="0 0 320 156"
        className="w-full h-36 sm:h-40 select-none"
        role="img"
        aria-label="Conceptual 2D projection of a 6-dimensional Calabi-Yau compactified manifold at microscopic scale"
      >
        <rect x="0" y="0" width="320" height="156" fill="#060a14" rx="6" />
        {/* Macroscopic 3D coordinate line */}
        <line x1="22" y1="84" x2="298" y2="84" stroke="rgba(148,163,184,0.28)" strokeWidth="1" />
        {/* Microscopic Compactified Fiber Projections */}
        {[80, 160, 240].map((cx, idx) => (
          <g key={cx} transform={`translate(${cx}, 84)`}>
            <circle
              r={idx === 1 ? 34 : 18}
              fill="rgba(245, 158, 11, 0.06)"
              stroke="rgba(245, 158, 11, 0.45)"
              strokeWidth="1"
            />
            <ellipse
              rx={idx === 1 ? 30 : 15}
              ry={idx === 1 ? 12 : 6}
              transform="rotate(30)"
              fill="none"
              stroke="rgba(56, 189, 248, 0.65)"
              strokeWidth="1"
            />
            <ellipse
              rx={idx === 1 ? 30 : 15}
              ry={idx === 1 ? 12 : 6}
              transform="rotate(-30)"
              fill="none"
              stroke="rgba(245, 158, 11, 0.72)"
              strokeWidth="1"
            />
            <ellipse
              rx={idx === 1 ? 13 : 6}
              ry={idx === 1 ? 28 : 14}
              fill="none"
              stroke="rgba(148, 163, 184, 0.45)"
              strokeWidth="1"
            />
          </g>
        ))}
        <text x="16" y="18" fill="#94a3b8" fontSize="11" fontFamily="monospace">
          6D CALABI–YAU COMPACTIFICATION (CONCEPTUAL)
        </text>
        <text x="16" y="148" fill="#f59e0b" fontSize="11" fontFamily="monospace">
          ▲ CURLED AT ~10⁻³⁴ m · UNTESTED BY COLLIDERS
        </text>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 320 156"
      className="w-full h-36 sm:h-40 select-none"
      role="img"
      aria-label="AdS/CFT holographic bulk-to-boundary duality diagram"
    >
      <rect x="0" y="0" width="320" height="156" fill="#060a14" rx="6" />
      {/* Poincaré Disk / AdS Bulk */}
      <circle
        cx="160"
        cy="80"
        r="46"
        fill="rgba(56, 189, 248, 0.08)"
        stroke="#38bdf8"
        strokeWidth="1.5"
      />
      {/* Hyperbolic Geodesics Connecting Boundary Points */}
      <path d="M 119 60 Q 160 74 201 60" fill="none" stroke="rgba(6, 182, 212, 0.5)" strokeWidth="1" />
      <path d="M 119 100 Q 160 86 201 100" fill="none" stroke="rgba(6, 182, 212, 0.5)" strokeWidth="1" />
      <path d="M 140 39 Q 154 80 140 121" fill="none" stroke="rgba(6, 182, 212, 0.5)" strokeWidth="1" />
      <path d="M 180 39 Q 166 80 180 121" fill="none" stroke="rgba(6, 182, 212, 0.5)" strokeWidth="1" />
      <text x="16" y="18" fill="#94a3b8" fontSize="11" fontFamily="monospace">
        AdS/CFT HOLOGRAPHIC DUALITY ((d+1)D ↔ dD)
      </text>
      <text x="218" y="68" fill="#38bdf8" fontSize="11" fontFamily="monospace">
        dD BOUNDARY QFT
      </text>
      <text x="218" y="88" fill="#94a3b8" fontSize="11" fontFamily="monospace">
        (d+1)D AdS BULK
      </text>
      <text x="16" y="148" fill="#38bdf8" fontSize="11" fontFamily="monospace">
        ◇ VALIDATED MATH TOOL · REAL COSMOS IS dS, NOT AdS
      </text>
    </svg>
  );
};

export const ExtraDimensionsModal: React.FC<ExtraDimensionsModalProps> = ({
  isOpen,
  onClose,
  onOpenGlossaryTerm,
  onLaunchStringTheoryView,
}) => {
  const isCompact = useIsCompactModalViewport();
  const [activeTab, setActiveTab] = useState<ModalTabId>('scale');
  const [selectedScaleId, setSelectedScaleId] = useState<string>(DIMENSIONAL_SCALE_LADDER[2].id);
  const [selectedFrameworkId, setSelectedFrameworkId] = useState<string>(
    THEORETICAL_FRAMEWORKS[1].id
  );

  if (!isOpen) return null;

  const activeScale =
    DIMENSIONAL_SCALE_LADDER.find((s) => s.id === selectedScaleId) ?? DIMENSIONAL_SCALE_LADDER[0];
  const activeFramework =
    THEORETICAL_FRAMEWORKS.find((f) => f.id === selectedFrameworkId) ?? THEORETICAL_FRAMEWORKS[0];

  const scaleSchematic: PhysicsSchematicKind =
    activeScale.id === 'calabi-yau-compact'
      ? 'calabi-yau'
      : activeScale.id === 'planck-scale'
        ? 'string-brane'
        : 'spacetime-4d';

  return (
    <ModalFrame
      sheetId="extraDimensions"
      isOpen={isOpen}
      onClose={onClose}
      closeLabel="Close Extra Dimensions and String Theory dossier"
      zIndexClass="z-50"
      backdropClassName="bg-[#020409]/85"
      desktopWidthClass="max-w-5xl"
      desktopHeightClass="lg:h-[88dvh] lg:max-h-[800px]"
      panelClassName="rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl hud-modal-dialog-enter hud-shimmer-panel hud-shimmer-violet"
      headerClassName="px-5 py-3.5 border-b border-slate-800/90 bg-[#070b14]"
      icon={<Layers className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />}
      title={
        <h2 className="text-base sm:text-lg font-semibold text-white tracking-tight truncate">
          Extra Dimensions &amp; String Theory Dossier
        </h2>
      }
      description={
        <p className="text-xs text-slate-400 truncate">
          Verified {EMPIRICAL_VERIFICATION_VERDICT.asOfYear} Scientific Status · Empirical Bounds
          vs. Quantum Gravity Theory
        </p>
      }
      headerActions={
        onLaunchStringTheoryView ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onLaunchStringTheoryView();
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-400/50 bg-violet-500/18 hover:bg-violet-500/28 text-xs font-medium text-violet-100 transition-colors cursor-pointer hud-btn-interactive shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-300" />
            <span className="hidden sm:inline">Launch 3D String View</span>
            <span className="sm:hidden">3D View</span>
          </button>
        ) : undefined
      }
      bodyScrollable={isCompact}
      bodyClassName="p-0 flex flex-col"
    >
        {/* Empirical Verification Verdict Banner (Flat, Hairline Border, Honest Text-First Status) */}
        <div
          className={
            isCompact
              ? 'px-3.5 py-2.5 border-b border-slate-800/90 bg-[#080d18]'
              : 'px-5 py-3 border-b border-slate-800/90 bg-[#080d18] shrink-0'
          }
        >
          <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
            <AlertTriangle
              className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                <span className="font-mono-tabular uppercase tracking-wider font-semibold text-amber-300">
                  ▲ Empirical Status ({EMPIRICAL_VERIFICATION_VERDICT.asOfYear}):
                </span>
                <span className="font-semibold text-slate-100">
                  {EMPIRICAL_VERIFICATION_VERDICT.headline}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {EMPIRICAL_VERIFICATION_VERDICT.shortSummary}
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Extra dimensions dossier sections"
          className={
            isCompact
              ? 'flex items-center gap-1 px-3.5 py-2 border-b border-slate-800/90 bg-[#070b14] overflow-x-auto orrery-scroll'
              : 'flex items-center gap-1 px-5 py-2.5 border-b border-slate-800/90 bg-[#070b14] overflow-x-auto orrery-scroll shrink-0'
          }
        >
          {(
            [
              { id: 'scale', label: 'Spacetime Scale Ladder', icon: Scale },
              { id: 'evidence', label: 'Experimental Constraints', icon: FlaskConical },
              { id: 'frameworks', label: '10D / 11D Theory Frameworks', icon: Layers },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer hud-btn-interactive ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/55'
                    : 'text-slate-300 border border-transparent hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Content Pane */}
        <div className={isCompact ? '' : 'flex-1 min-h-0 overflow-y-auto orrery-scroll'}>
          {activeTab === 'scale' && (
            <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-800/90 min-h-full">
              {/* Left Scale Selector */}
              <div className="bg-[#070b14] divide-y divide-slate-800/60">
                <div className="px-4 py-2.5 text-[11px] font-mono-tabular uppercase tracking-wider text-slate-400">
                  Logarithmic Distance Scale (10²⁶ m → 10⁻³⁵ m)
                </div>
                {DIMENSIONAL_SCALE_LADDER.map((stop) => {
                  const selected = stop.id === activeScale.id;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      onClick={() => setSelectedScaleId(stop.id)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/14 text-white'
                          : 'text-slate-300 hover:bg-slate-800/45 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">{stop.label}</span>
                        <span className="font-mono-tabular text-[11px] text-cyan-300 shrink-0">
                          {stop.scaleDisplay}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-400">
                        <span className={`font-medium ${getStatusTextClass(stop.status)}`}>
                          {getStatusGlyph(stop.status)} {stop.statusLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular truncate">{stop.dimensionsObserved}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Scale Inspector */}
              <div className="p-5 sm:p-6 space-y-5">
                <div className="space-y-2 border-b border-slate-800/90 pb-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                    <span className={`font-medium ${getStatusTextClass(activeScale.status)}`}>
                      {getStatusGlyph(activeScale.status)} {activeScale.statusLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular text-slate-300">
                      {activeScale.probeInstrument}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
                    {activeScale.label}
                  </h3>
                  <div className="grid grid-cols-3 gap-3 pt-2">
                    <div className="border border-slate-800 bg-[#070b14] rounded-lg px-3 py-2">
                      <div className="text-caption-2 font-mono-tabular uppercase tracking-wider text-slate-400">
                        Length Scale
                      </div>
                      <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-cyan-200 mt-0.5">
                        {activeScale.scaleDisplay}
                      </div>
                    </div>
                    <div className="border border-slate-800 bg-[#070b14] rounded-lg px-3 py-2">
                      <div className="text-caption-2 font-mono-tabular uppercase tracking-wider text-slate-400">
                        Energy Regime
                      </div>
                      <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-slate-100 mt-0.5">
                        {activeScale.energyDisplay}
                      </div>
                    </div>
                    <div className="border border-slate-800 bg-[#070b14] rounded-lg px-3 py-2">
                      <div className="text-caption-2 font-mono-tabular uppercase tracking-wider text-slate-400">
                        Dimensions
                      </div>
                      <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-slate-100 mt-0.5">
                        {activeScale.dimensionsObserved}
                      </div>
                    </div>
                  </div>
                </div>

                <PhysicsSchematicSvg kind={scaleSchematic} />

                <div className="space-y-2.5">
                  <p className="text-sm text-slate-200 leading-relaxed">{activeScale.summary}</p>
                  <p className="text-sm text-slate-400 leading-7">{activeScale.detail}</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'evidence' && (
            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-800/90 pb-3.5">
                <div>
                  <h3 className="text-base sm:text-lg font-semibold text-white tracking-tight">
                    Empirical Tests of Extra Spatial Dimensions
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Every published tabletop, collider, astrophysical, and neutrino search through{' '}
                    {EMPIRICAL_VERIFICATION_VERDICT.asOfYear} aligns with 4D spacetime.
                  </p>
                </div>
                <span className="font-mono-tabular text-xs text-emerald-400 shrink-0">
                  ● 4D Confirmed · 0 Extra-Dimension Detections
                </span>
              </div>

              <div className="divide-y divide-slate-800/90 border border-slate-800/90 rounded-lg bg-[#070b14]">
                {EXPERIMENTAL_CONSTRAINTS.map((record) => (
                  <div key={record.id} className="p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white">{record.experiment}</div>
                        <div className="text-xs text-slate-400">
                          {record.institution} · {record.method}
                        </div>
                      </div>
                      <span
                        className={`font-mono-tabular text-xs font-medium whitespace-nowrap shrink-0 ${getStatusTextClass(record.status)}`}
                      >
                        {getStatusGlyph(record.status)} {record.statusLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="text-slate-300">
                        <span className="text-slate-400 font-mono-tabular uppercase text-caption-2">
                          Probed Scale:{' '}
                        </span>
                        <span className="font-mono-tabular text-cyan-200">
                          {record.probedScale}
                        </span>
                      </div>
                      <div className="text-slate-300">
                        <span className="text-slate-400 font-mono-tabular uppercase text-caption-2">
                          Models Tested:{' '}
                        </span>
                        <span>{record.targetModels}</span>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {record.empiricalFinding}
                    </p>

                    <div className="pt-1">
                      <a
                        href={record.reference.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-200 underline underline-offset-4 transition-colors"
                      >
                        <span>
                          {record.reference.organization}: {record.reference.label}
                        </span>
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'frameworks' && (
            <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-800/90 min-h-full">
              {/* Left Framework Directory */}
              <div className="bg-[#070b14] divide-y divide-slate-800/60">
                {THEORETICAL_FRAMEWORKS.map((fw) => {
                  const selected = fw.id === activeFramework.id;
                  return (
                    <button
                      key={fw.id}
                      type="button"
                      onClick={() => setSelectedFrameworkId(fw.id)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/14 text-white'
                          : 'text-slate-300 hover:bg-slate-800/45 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold leading-snug">{fw.name}</span>
                        <span className="font-mono-tabular text-[11px] text-cyan-300 shrink-0">
                          {fw.spacetimeDimensions}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-400">
                        <span className={getStatusTextClass(fw.status)}>
                          {getStatusGlyph(fw.status)} {fw.statusLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Framework Detail */}
              <div className="p-5 sm:p-6 space-y-5">
                <header className="space-y-2 border-b border-slate-800/90 pb-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className={`font-medium ${getStatusTextClass(activeFramework.status)}`}>
                      {getStatusGlyph(activeFramework.status)} {activeFramework.statusLabel}
                    </span>
                    <span className="text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono-tabular text-slate-300">
                      {activeFramework.spatialPlusTime}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
                    {activeFramework.name}
                  </h3>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {activeFramework.shortSummary}
                  </p>
                </header>

                <PhysicsSchematicSvg kind={activeFramework.schematic} />

                <div className="space-y-4">
                  <section className="space-y-1">
                    <h4 className="text-xs font-mono-tabular uppercase tracking-wider text-slate-400">
                      Core Theoretical Mechanism
                    </h4>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {activeFramework.coreMechanism}
                    </p>
                  </section>

                  <section className="space-y-1 border-t border-slate-800/80 pt-3.5">
                    <h4 className="text-xs font-mono-tabular uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                      <span>Empirical Reality</span>
                    </h4>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {activeFramework.empiricalReality}
                    </p>
                  </section>

                  <section className="space-y-1 border-t border-slate-800/80 pt-3.5">
                    <h4 className="text-xs font-mono-tabular uppercase tracking-wider text-slate-400">
                      Open Scientific Challenge
                    </h4>
                    <p className="text-sm text-slate-300 leading-relaxed">
                      {activeFramework.openChallenge}
                    </p>
                  </section>

                  <div className="font-mono-tabular text-xs text-cyan-200 bg-slate-950/90 border border-slate-800 rounded-lg px-3.5 py-2.5">
                    {activeFramework.keyBenchmark}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3.5">
                    <div className="flex flex-wrap items-center gap-3">
                      {activeFramework.references.map((ref) => (
                        <a
                          key={ref.url}
                          href={ref.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-cyan-300 hover:text-cyan-200 underline underline-offset-4 transition-colors"
                        >
                          <span>
                            {ref.organization}: {ref.label}
                          </span>
                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                        </a>
                      ))}
                    </div>

                    {onOpenGlossaryTerm && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenGlossaryTerm(activeFramework.glossaryTermId);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700/90 bg-slate-900/80 hover:border-cyan-400/60 hover:text-white text-xs font-medium text-cyan-200 transition-colors cursor-pointer whitespace-nowrap hud-btn-interactive"
                      >
                        <BookMarked className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                        <span>Open in Glossary</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
    </ModalFrame>
  );
};
