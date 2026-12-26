import React, { useEffect, useState } from 'react';
import {
  Compass,
  Eye,
  ExternalLink,
  Layers,
  Sparkles,
  Telescope,
} from 'lucide-react';
import { ModalFrame, useIsCompactModalViewport } from './ui/ModalFrame';
import {
  BEYOND_GALAXIES_INTRO,
  BEYOND_GALAXIES_REFERENCES,
  BEYOND_GALAXIES_SHELLS,
  type CosmologyEpistemicStatus,
} from '../data/beyondGalaxiesCosmology';
import { RealAstronomyPhotoCard } from './RealAstronomyPhotoCard';

export interface BeyondGalaxiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialShellId?: string;
}

const STATUS_BADGE: Record<CosmologyEpistemicStatus, string> = {
  Observed: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200',
  'Strongly Inferred': 'border-cyan-400/35 bg-cyan-500/12 text-cyan-200',
  Theoretical: 'border-amber-400/35 bg-amber-500/12 text-amber-200',
};

export const BeyondGalaxiesModal: React.FC<BeyondGalaxiesModalProps> = ({
  isOpen,
  onClose,
  initialShellId,
}) => {
  const isCompact = useIsCompactModalViewport();
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!isOpen || !initialShellId) return;
    const idx = BEYOND_GALAXIES_SHELLS.findIndex((s) => s.id === initialShellId);
    if (idx >= 0) setActiveIndex(idx);
  }, [isOpen, initialShellId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        setActiveIndex((prev) =>
          Math.min(BEYOND_GALAXIES_SHELLS.length - 1, prev + 1),
        );
      } else if (event.key === 'ArrowLeft') {
        setActiveIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const shell = BEYOND_GALAXIES_SHELLS[activeIndex] ?? BEYOND_GALAXIES_SHELLS[0];

  return (
    <ModalFrame
      sheetId="beyondGalaxies"
      isOpen={isOpen}
      onClose={onClose}
      closeLabel="Close Beyond the Galaxies explorer"
      zIndexClass="z-[95]"
      backdropClassName="bg-black/80"
      desktopWidthClass="max-w-5xl"
      desktopHeightClass="max-h-[90dvh]"
      panelClassName="rounded-xl border border-violet-400/25 bg-[#070a12] text-slate-100 shadow-2xl hud-modal-dialog-enter hud-shimmer-panel hud-shimmer-violet"
      headerClassName="px-5 py-3.5 border-b border-white/[0.08] bg-[#0a0f1d]"
      title={
        <div className="space-y-0.5 min-w-0">
          <div className="hidden sm:flex flex-wrap items-center gap-2 text-caption-2 font-mono-tabular uppercase tracking-widest text-violet-300">
            <Compass className="w-3.5 h-3.5" />
            <span>Deep Cosmology Horizon · 2025–2026 Frontier</span>
            <span className="text-slate-400 hidden sm:inline">·</span>
            <span className="text-slate-400 hidden sm:inline">
              Observable Diameter ~{BEYOND_GALAXIES_INTRO.observableDiameterGly} Gly
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-semibold text-white tracking-tight truncate">
            {BEYOND_GALAXIES_INTRO.title}
          </h2>
        </div>
      }
      description={
        <p className="text-xs text-slate-400 leading-relaxed max-w-3xl">
          {BEYOND_GALAXIES_INTRO.subtitle}
        </p>
      }
      bodyScrollable={isCompact}
      bodyClassName="p-0 flex flex-col"
    >
        {/* Radial Shell Selector Rail */}
        <div
          className={
            isCompact
              ? 'border-b border-white/[0.07] bg-[#070b15] px-3.5 py-2.5 space-y-2'
              : 'border-b border-white/[0.07] bg-[#070b15] px-5 py-3 space-y-2.5 shrink-0'
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-caption-2 font-mono-tabular text-slate-400">
            <span className="uppercase tracking-wider text-slate-300">
              Outward Distance Shell ({shell.order} / {BEYOND_GALAXIES_SHELLS.length})
            </span>
            <span className="hidden sm:inline">
              Event Horizon ~{BEYOND_GALAXIES_INTRO.cosmicEventHorizonGly} Gly · Particle
              Horizon ~{BEYOND_GALAXIES_INTRO.particleHorizonRadiusGly} Gly ·{' '}
              {BEYOND_GALAXIES_INTRO.spatialFlatnessBound}
            </span>
          </div>

          <div
            className={
              isCompact
                ? 'flex flex-nowrap items-stretch gap-1.5 overflow-x-auto orrery-scroll pb-0.5'
                : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5'
            }
          >
            {BEYOND_GALAXIES_SHELLS.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    isCompact ? 'shrink-0 w-36' : ''
                  } ${
                    active
                      ? 'border-violet-400/55 bg-violet-500/18 text-white'
                      : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200 hover:border-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-caption-2 font-mono-tabular">
                    <span className={active ? 'text-violet-300' : 'text-slate-400'}>
                      0{item.order}
                    </span>
                    <span className="truncate opacity-80">{item.redshiftRange}</span>
                  </div>
                  <div className="text-[11px] font-medium leading-snug mt-0.5 line-clamp-2">
                    {item.title}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Detail Content */}
        <div
          className={
            isCompact
              ? 'px-3.5 py-3 space-y-4'
              : 'flex-1 overflow-y-auto px-5 py-4 space-y-4'
          }
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left Column: Narrative & Visual Reality Comparison */}
            <div className="lg:col-span-7 space-y-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded border px-2 py-0.5 text-caption-2 font-mono-tabular uppercase tracking-wider ${
                    STATUS_BADGE[shell.scientificStatus]
                  }`}
                >
                  {shell.scientificStatus}
                </span>
                <span className="text-[11px] font-mono-tabular text-cyan-300">
                  {shell.distanceScale}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {shell.lookbackOrEpoch}
                </span>
              </div>

              <div>
                <h3 className="text-base font-semibold text-white">{shell.title}</h3>
                <p className="text-xs text-violet-200/80 mt-0.5">{shell.subtitle}</p>
                <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed mt-2">
                  {shell.summary}
                </p>
              </div>

              {/* Side-by-Side: What It Actually Looks Like */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-amber-400/20 bg-amber-500/[0.04] p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                    <Eye className="w-3.5 h-3.5 text-amber-300" />
                    <span>What Your Naked Eyes Would See</span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-slate-300">
                    {shell.nakedEyeAppearance}
                  </p>
                </div>

                <div className="rounded-lg border border-cyan-400/20 bg-cyan-500/[0.04] p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200">
                    <Telescope className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Through Space Telescopes</span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-slate-300">
                    {shell.telescopeAppearance}
                  </p>
                </div>
              </div>

              {/* Latest 2025–2026 Frontier Discovery */}
              <div className="rounded-lg border border-violet-400/25 bg-violet-500/[0.06] p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-caption-2 font-mono-tabular uppercase tracking-wider text-violet-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Latest 2024–2026 Scientific Frontier</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-200">
                  {shell.latestDiscovery2025_2026}
                </p>
              </div>
            </div>

            {/* Right Column: Real NASA/JWST/Planck Photo + Key Measurements */}
            <div className="lg:col-span-5 space-y-3">
              <RealAstronomyPhotoCard
                entityId={shell.id}
                category={shell.order >= 5 ? 'cosmology' : 'deep-field'}
                accent="violet"
              />

              <div className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-caption-2 font-mono-tabular uppercase tracking-wider text-slate-300">
                  <Layers className="w-3.5 h-3.5 text-violet-300" />
                  <span>Key Observational Facts</span>
                </div>
                <ul className="space-y-1.5">
                  {shell.keyFacts.map((fact) => (
                    <li
                      key={fact}
                      className="text-[11.5px] leading-relaxed text-slate-300 pl-3 relative before:content-[''] before:absolute before:left-0 before:top-[7px] before:w-1.5 before:h-1.5 before:rounded-full before:bg-violet-400/70"
                    >
                      {fact}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Authoritative References Footer */}
          <div className="border-t border-white/[0.07] pt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-caption-2 font-mono-tabular uppercase tracking-wider text-slate-400">
              Primary Missions & Catalogs
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {BEYOND_GALAXIES_REFERENCES.map((ref) => (
                <a
                  key={ref.url}
                  href={ref.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.03] px-2 py-1 text-caption-2 text-slate-300 hover:border-violet-400/40 hover:text-violet-200 transition-colors"
                >
                  <span>{ref.institution}</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              ))}
            </div>
          </div>
        </div>
    </ModalFrame>
  );
};
