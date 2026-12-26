import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Crosshair,
  ExternalLink,
  Maximize2,
  Pause,
  Play,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  fetchLiveNasaAstronomyImage,
  getCuratedAstronomyImage,
  type AstronomyImageryCategory,
  type RealAstronomyImage,
} from '../data/realAstronomyImagery';
import { foldPhoneSheetsForSkyTap } from '../data/phoneSheetStack';
import { FOLDED_SHEET_BOTTOM, usePhoneSheet, SheetCloseButton } from './SheetFold';

export interface RealAstronomyPhotoCardProps {
  /** Catalog or entity ID (e.g. 'sol', 'cat-sirius', 'gal-andromeda', 'cw-mom-z14') */
  entityId: string;
  /** Human-readable name used for live NASA Archive lookup if entityId isn't curated */
  queryName?: string;
  /** Category for fallback matching and live query refinement */
  category?: AstronomyImageryCategory;
  /** Compact height option for side panels */
  compact?: boolean;
  /** Optional custom accent color class */
  accent?: 'cyan' | 'violet' | 'indigo' | 'amber';
  /** Optional explicit curated image override */
  explicitImage?: RealAstronomyImage;
}

const ACCENT_RING: Record<NonNullable<RealAstronomyPhotoCardProps['accent']>, string> = {
  cyan: 'border-cyan-400/20 hover:border-cyan-400/45',
  violet: 'border-violet-400/20 hover:border-violet-400/45',
  indigo: 'border-indigo-400/20 hover:border-indigo-400/45',
  amber: 'border-amber-400/20 hover:border-amber-400/45',
};

const ACCENT_LABEL: Record<NonNullable<RealAstronomyPhotoCardProps['accent']>, string> = {
  cyan: 'text-cyan-300',
  violet: 'text-violet-300',
  indigo: 'text-indigo-300',
  amber: 'text-amber-300',
};

export const RealAstronomyPhotoCard: React.FC<RealAstronomyPhotoCardProps> = ({
  entityId,
  queryName,
  category = 'galaxy',
  compact = false,
  accent = 'cyan',
  explicitImage,
}) => {
  const curated = getCuratedAstronomyImage(entityId, category);
  const initialImage = explicitImage ?? curated.image;

  const [resolvedImage, setResolvedImage] = useState<RealAstronomyImage>(initialImage);
  const [imageError, setImageError] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [driftActive, setDriftActive] = useState(true);
  const [reticleVisible, setReticleVisible] = useState(true);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const nextCurated = getCuratedAstronomyImage(entityId, category);
    const base = explicitImage ?? nextCurated.image;
    setResolvedImage(base);
    setImageError(false);

    if (explicitImage || nextCurated.isExactMatch || !queryName) return;

    const controller = new AbortController();
    void fetchLiveNasaAstronomyImage(queryName, category, controller.signal).then(
      (liveResult) => {
        if (!controller.signal.aborted && liveResult) {
          setResolvedImage(liveResult);
          setImageError(false);
        }
      },
    );

    return () => controller.abort();
  }, [entityId, queryName, category, explicitImage]);

  const sheet = usePhoneSheet({ id: 'photoViewer', open: lightboxOpen, onClose: () => setLightboxOpen(false) });

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxOpen(false);
      } else if (event.key === '+' || event.key === '=') {
        setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))));
      } else if (event.key === '-') {
        setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const openLightbox = () => {
    setZoom(1);
    setLightboxOpen(true);
  };

  return (
    <>
      <div
        className={`rounded-lg border bg-[#060911] overflow-hidden transition-colors ${ACCENT_RING[accent]}`}
      >
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-white/[0.06] bg-white/[0.02]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Camera className={`w-3 h-3 shrink-0 ${ACCENT_LABEL[accent]}`} />
            <span className="text-caption-2 font-semibold uppercase tracking-wider text-slate-300 truncate">
              Real Observatory Photo
            </span>
          </div>
          <span className="text-caption-2 font-mono-tabular text-slate-400 shrink-0">
            {resolvedImage.nasaId}
          </span>
        </div>

        <button
          type="button"
          onClick={openLightbox}
          aria-label={`Open full-screen observatory view of ${resolvedImage.title}`}
          className={`group relative block w-full overflow-hidden bg-black text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 ${
            compact ? 'h-28' : 'h-36'
          }`}
        >
          {!imageError ? (
            <img
              src={resolvedImage.imageUrl}
              alt={`${resolvedImage.title} — ${resolvedImage.telescope}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-slate-950 text-slate-400 px-3 text-center">
              <Camera className="w-4 h-4 text-slate-500" />
              <span className="text-caption-2">
                NASA archive image unavailable offline
              </span>
            </div>
          )}

          {/* Subtle vignette + expand overlay */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
          <div className="absolute top-2 right-2 flex items-center gap-1 rounded border border-white/20 bg-black/75 px-1.5 py-0.5 text-caption-2 font-medium text-slate-200 transition-colors group-hover:border-cyan-300/60 group-hover:text-cyan-200">
            <Maximize2 className="w-2.5 h-2.5" />
            <span>Immerse</span>
          </div>
          <div className="absolute inset-x-2.5 bottom-2">
            <div className="text-[11px] font-semibold text-white leading-tight line-clamp-1">
              {resolvedImage.title}
            </div>
            <div className="text-caption-2 font-mono-tabular text-slate-300/90 leading-tight truncate mt-0.5">
              {resolvedImage.telescope}
            </div>
          </div>
        </button>

        <div className="px-2.5 py-2 space-y-1">
          <div className="flex items-center justify-between gap-2 text-caption-2 font-mono-tabular text-slate-400">
            <span className="truncate">{resolvedImage.wavelength}</span>
            <a
              href={resolvedImage.nasaArchiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300 transition-colors shrink-0"
              title="Open original public NASA archive record"
            >
              <span>Archive</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>
          {!compact && (
            <p className="text-caption-2 leading-relaxed text-slate-400 line-clamp-2">
              {resolvedImage.caption}
            </p>
          )}
        </div>
      </div>

      {lightboxOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            {...sheet.rootProps}
            style={sheet.isPhone ? { bottom: FOLDED_SHEET_BOTTOM, paddingBottom: 0, ...sheet.style } : undefined}
            role="dialog"
            aria-modal="true"
            aria-label={`Immersive Observatory View: ${resolvedImage.title}`}
            className="fixed inset-0 z-[120] flex flex-col bg-[#03050a]/96 text-slate-100 hud-modal-backdrop-enter pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              if (sheet.isPhone) foldPhoneSheetsForSkyTap();
              else setLightboxOpen(false);
            }}
          >
            {/* Top Observatory Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-[#060911]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-caption-2 font-mono-tabular uppercase tracking-widest text-cyan-300">
                  <span>Immersive Observatory Plate</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-400">{resolvedImage.nasaId}</span>
                </div>
                <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                  {resolvedImage.title}
                </h2>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDriftActive((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    driftActive
                      ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white'
                  }`}
                  title="Toggle slow deep-space drift"
                >
                  {driftActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>Drift</span>
                </button>

                <button
                  type="button"
                  onClick={() => setReticleVisible((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    reticleVisible
                      ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white'
                  }`}
                  title="Toggle optical telescope crosshair reticle"
                >
                  <Crosshair className="w-3 h-3" />
                  <span className="hidden sm:inline">Reticle</span>
                </button>

                <div className="flex items-center rounded-md border border-white/10 bg-white/[0.04]">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                    disabled={zoom <= 1}
                    aria-label="Zoom out"
                    className="p-1.5 text-slate-300 hover:text-white disabled:opacity-35"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1.5 text-[11px] font-mono-tabular text-slate-300">
                    {zoom.toFixed(2)}×
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                    disabled={zoom >= 2.5}
                    aria-label="Zoom in"
                    className="p-1.5 text-slate-300 hover:text-white disabled:opacity-35"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>

                {sheet.foldButton}
                <SheetCloseButton
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label="Close observatory view"
                  className="ml-1 min-w-[40px] min-h-[40px] inline-flex items-center justify-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.12] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Close</span>
                </SheetCloseButton>
              </div>
            </div>

            {/* Viewport Stage */}
            <div className="relative flex-1 overflow-hidden bg-black flex items-center justify-center">
              <div
                className="w-full h-full flex items-center justify-center transition-transform duration-300 ease-out"
                style={{ transform: `scale(${zoom})` }}
              >
                <img
                  src={resolvedImage.imageUrl}
                  alt={resolvedImage.title}
                  referrerPolicy="no-referrer"
                  className={`max-h-full max-w-full object-contain select-none ${
                    driftActive ? 'telescope-photo-drift' : ''
                  }`}
                />
              </div>

              {/* Optional Optical Telescope Reticle */}
              {reticleVisible && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative w-56 h-56 sm:w-72 sm:h-72 rounded-full border border-cyan-300/20">
                    <div className="absolute left-1/2 top-0 -translate-x-1/2 h-4 w-px bg-cyan-300/40" />
                    <div className="absolute left-1/2 bottom-0 -translate-x-1/2 h-4 w-px bg-cyan-300/40" />
                    <div className="absolute top-1/2 left-0 -translate-y-1/2 w-4 h-px bg-cyan-300/40" />
                    <div className="absolute top-1/2 right-0 -translate-y-1/2 w-4 h-px bg-cyan-300/40" />
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full border border-cyan-300/45" />
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Observatory Metadata & Scientific Note */}
            <div className="border-t border-white/10 bg-[#060911] px-4 py-3">
              <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono-tabular text-slate-400">
                    <span className="text-cyan-300">{resolvedImage.telescope}</span>
                    <span>·</span>
                    <span>{resolvedImage.wavelength}</span>
                    <span>·</span>
                    <span>Credit: {resolvedImage.credit}</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {resolvedImage.caption}
                  </p>
                  {resolvedImage.visualNote && (
                    <p className="text-[11px] text-amber-200/85 leading-relaxed">
                      Visual perception note: {resolvedImage.visualNote}
                    </p>
                  )}
                </div>

                <a
                  href={resolvedImage.nasaArchiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20 transition-colors"
                >
                  <span>Open NASA Archive</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {sheet.foldedBar}
    </>
  );
};
