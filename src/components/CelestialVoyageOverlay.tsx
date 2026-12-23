import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Copy,
  Link2,
  List,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { QrCodeCanvas } from './QrCodeCanvas';
import {
  buildVoyageShareSummary,
  buildVoyageShareUrl,
  CELESTIAL_VOYAGE_STOPS,
  CelestialVoyageStop,
  VOYAGE_CHAPTERS,
  VoyageShareScope,
} from '../data/celestialVoyage';
import { useHudContainer } from './HudContainerContext';

interface CelestialVoyageOverlayProps {
  currentStopIndex: number;
  isAutoPlaying: boolean;
  /** 0..1 progress of current stop dwell timer */
  dwellProgress: number;
  onToggleAutoPlay: () => void;
  onPrevStop: () => void;
  onNextStop: () => void;
  onSelectStop: (index: number) => void;
  onRestartFromEarth: () => void;
  onOpenGlossaryTerm: (termId: string) => void;
  onExploreCurrentView: () => void;
  onClose: () => void;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when Clipboard API is restricted in sandboxed iframes
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const CelestialVoyageOverlay: React.FC<CelestialVoyageOverlayProps> = ({
  currentStopIndex,
  isAutoPlaying,
  dwellProgress,
  onToggleAutoPlay,
  onPrevStop,
  onNextStop,
  onSelectStop,
  onRestartFromEarth,
  onOpenGlossaryTerm,
  onExploreCurrentView,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  const [itineraryOpen, setItineraryOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [shareScope, setShareScope] = useState<VoyageShareScope>('stop');
  const [copiedMode, setCopiedMode] = useState<'link' | 'summary' | 'native' | null>(null);
  const copyFeedbackTimerRef = useRef<number | null>(null);

  const safeIndex = Math.max(0, Math.min(CELESTIAL_VOYAGE_STOPS.length - 1, currentStopIndex));
  const stop: CelestialVoyageStop = CELESTIAL_VOYAGE_STOPS[safeIndex];
  const totalStops = CELESTIAL_VOYAGE_STOPS.length;
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === totalStops - 1;
  const overallPercent = Math.round(((safeIndex + 1) / totalStops) * 100);

  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const shareUrl = useMemo(() => {
    const baseHref =
      typeof window !== 'undefined' ? window.location.href : 'https://celestial-orrery.local/';
    return buildVoyageShareUrl(baseHref, shareScope === 'stop' ? stop.id : null);
  }, [shareScope, stop.id]);

  const sharePayload = useMemo(
    () => buildVoyageShareSummary(stop, totalStops, shareUrl, shareScope),
    [shareScope, shareUrl, stop, totalStops]
  );

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  const flashCopiedState = (mode: 'link' | 'summary' | 'native') => {
    setCopiedMode(mode);
    if (copyFeedbackTimerRef.current !== null) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }
    copyFeedbackTimerRef.current = window.setTimeout(() => {
      setCopiedMode(null);
    }, 2400);
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(sharePayload.url);
    if (ok) flashCopiedState('link');
  };

  const handleCopySummary = async () => {
    const ok = await copyTextToClipboard(`${sharePayload.text}\n${sharePayload.url}`);
    if (ok) flashCopiedState('summary');
  };

  const handleNativeShare = async () => {
    if (!canUseNativeShare) {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: sharePayload.title,
        text: sharePayload.text,
        url: sharePayload.url,
      });
      flashCopiedState('native');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      await handleCopyLink();
    }
  };

  return (
    <aside
      aria-label="A Celestial Voyage Guided Tour"
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(340px,100%)] sm:w-[376px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-slate-700/90 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden'
      }
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/90 bg-[#070b14]/98 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Compass className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-white tracking-tight truncate">
              A Celestial Voyage
            </h2>
            <p className="text-[11px] text-slate-400 font-mono-tabular truncate">
              Stop {stop.order} of {totalStops} · {stop.chapterLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShareOpen((o) => !o)}
            aria-expanded={shareOpen}
            title="Share this Celestial Voyage link"
            aria-label="Share Celestial Voyage"
            className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
              shareOpen || copiedMode !== null
                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:text-white hover:border-cyan-400/45'
            }`}
          >
            {copiedMode !== null ? (
              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
            ) : (
              <Share2 className="w-3 h-3 text-cyan-400 shrink-0" />
            )}
            <span>{copiedMode !== null ? 'Shared' : 'Share'}</span>
          </button>
          <button
            type="button"
            onClick={onRestartFromEarth}
            title="Restart voyage from Earth"
            aria-label="Restart voyage from Earth"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Exit Celestial Voyage"
            aria-label="Exit Celestial Voyage"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Dwell Auto-Advance Progress Line */}
      <div className="h-[2px] w-full bg-slate-900 overflow-hidden shrink-0" aria-hidden="true">
        <div
          className="h-full bg-cyan-400 transition-[width] duration-150 ease-linear"
          style={{
            width: `${isAutoPlaying && !isLast ? Math.min(100, Math.max(0, dwellProgress * 100)) : overallPercent}%`,
          }}
        />
      </div>

      <div className={inSheet ? 'flex flex-col' : 'flex-1 min-h-0 overflow-y-auto orrery-scroll'}>

      {/* Collapsible Share Voyage Drawer */}
      {shareOpen && (
        <div className="px-4 py-3 border-b border-slate-800/90 bg-[#060a13] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-300">Share Voyage Deep Link</span>
            <div className="inline-flex rounded-md border border-slate-800 bg-slate-950 p-0.5 text-caption-2">
              <button
                type="button"
                onClick={() => setShareScope('stop')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  shareScope === 'stop'
                    ? 'bg-cyan-500/20 text-cyan-200 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Stop #{stop.order}
              </button>
              <button
                type="button"
                onClick={() => setShareScope('full')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  shareScope === 'full'
                    ? 'bg-cyan-500/20 text-cyan-200 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                From Earth
              </button>
            </div>
          </div>

          <input
            type="text"
            readOnly
            aria-label="Shareable Celestial Voyage URL"
            value={sharePayload.url}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-md border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 font-mono-tabular text-[11px] text-slate-300 focus:outline-none focus:border-cyan-400/60"
          />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyLink}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                copiedMode === 'link'
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                  : 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
              }`}
            >
              {copiedMode === 'link' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Copy Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopySummary}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                copiedMode === 'summary'
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                  : 'border-slate-700/90 bg-slate-900/80 text-slate-200 hover:text-white hover:border-slate-600'
              }`}
            >
              {copiedMode === 'summary' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Summary Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy Note</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowQr((q) => !q)}
              aria-expanded={showQr}
              title={showQr ? 'Hide QR code' : 'Show scannable QR code'}
              aria-label={showQr ? 'Hide QR code' : 'Show scannable QR code'}
              className={`flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                showQr
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-700/90 bg-slate-900/80 text-slate-200 hover:text-white hover:border-cyan-400/50'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 text-cyan-300" />
              <span>QR</span>
            </button>

            {canUseNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                title="Share via system share sheet"
                aria-label="Share via system share sheet"
                className="flex items-center justify-center px-2.5 py-1.5 rounded-lg border border-slate-700/90 bg-slate-900/80 text-slate-200 hover:text-white hover:border-cyan-400/50 text-[11px] font-medium transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-cyan-300" />
              </button>
            )}
          </div>

          {showQr && (
            <div className="pt-2 border-t border-slate-800/80 flex flex-col items-center">
              <QrCodeCanvas
                value={sharePayload.url}
                size={152}
                compact
                label={`QR code for ${sharePayload.title}`}
                downloadFilename={`celestial-voyage-${shareScope === 'stop' ? stop.id : 'from-earth'}-qr.png`}
              />
            </div>
          )}
        </div>
      )}

      {/* Chapter Progress Rail */}
      <div className="px-4 pt-3 pb-2 border-b border-slate-800/80">
        <div className="grid grid-cols-5 gap-1">
          {VOYAGE_CHAPTERS.map((chapter) => {
            const chapterStops = CELESTIAL_VOYAGE_STOPS.filter((s) => s.chapter === chapter.id);
            const firstIdx = CELESTIAL_VOYAGE_STOPS.findIndex((s) => s.chapter === chapter.id);
            const isActiveChapter = stop.chapter === chapter.id;
            const isCompletedChapter =
              firstIdx >= 0 && safeIndex > firstIdx + chapterStops.length - 1;
            return (
              <button
                key={chapter.id}
                type="button"
                onClick={() => {
                  if (firstIdx >= 0) onSelectStop(firstIdx);
                }}
                title={`${chapter.label} (${chapter.scaleRange})`}
                className={`text-left px-1 py-1 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                  isActiveChapter
                    ? 'bg-cyan-500/15 text-cyan-200'
                    : isCompletedChapter
                      ? 'text-slate-300 hover:bg-slate-800/60'
                      : 'text-slate-400 hover:text-slate-300 hover:bg-slate-800/60'
                }`}
              >
                <div
                  className={`h-1 rounded-full mb-1 ${
                    isActiveChapter
                      ? 'bg-cyan-400'
                      : isCompletedChapter
                        ? 'bg-slate-400'
                        : 'bg-slate-800'
                  }`}
                />
                <div className="text-caption-2 font-medium truncate">{chapter.shortLabel}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Current Stop Briefing */}
      <div className="px-4 py-3.5 space-y-3">
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-white tracking-tight text-balance">
              {stop.title}
            </h3>
            <span className="font-mono-tabular text-[11px] text-cyan-300 shrink-0">
              {stop.distanceFromEarthLabel}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{stop.subtitle}</p>
        </div>

        <p className="text-[13px] leading-relaxed text-slate-200">{stop.brief}</p>

        <p className="text-xs leading-relaxed text-slate-400 border-t border-slate-800/80 pt-2.5">
          {stop.factHighlight}
        </p>

        {/* 3 Tabular Telemetry Metrics */}
        <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800/80">
          {stop.metrics.map((metric) => (
            <div key={metric.label} className="min-w-0">
              <div className="text-caption-2 text-slate-400 truncate">{metric.label}</div>
              <div className="font-mono-tabular text-xs font-semibold text-slate-100 mt-0.5 truncate">
                {metric.value}
              </div>
            </div>
          ))}
        </div>

        {/* Related Glossary Quick Jump */}
        {stop.glossaryTermIds.length > 0 && (
          <div className="flex items-center flex-wrap gap-x-2 gap-y-1 pt-1 text-[11px] text-slate-400">
            <BookOpen className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
            <span>Glossary:</span>
            {stop.glossaryTermIds.map((termId, idx) => (
              <React.Fragment key={termId}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <button
                  type="button"
                  onClick={() => onOpenGlossaryTerm(termId)}
                  className="text-cyan-300 hover:text-cyan-200 underline underline-offset-2 cursor-pointer transition-colors"
                >
                  {termId
                    .split('-')
                    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                    .join(' ')}
                </button>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>

      {/* Transport & Playback Controls */}
      <div className="px-4 py-3 border-t border-slate-800/90 bg-[#070b14] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onPrevStop}
            disabled={isFirst}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isFirst
                ? 'border-slate-800/70 text-slate-400 cursor-not-allowed'
                : 'border-slate-700/90 bg-slate-900/80 text-slate-200 hover:text-white hover:border-slate-600 cursor-pointer'
            }`}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={isLast ? onRestartFromEarth : onToggleAutoPlay}
            className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-cyan-400/60 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30 text-xs font-medium transition-colors cursor-pointer flex-1 whitespace-nowrap"
          >
            {isLast ? (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Replay Voyage</span>
              </>
            ) : isAutoPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Pause Tour</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Resume Tour</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNextStop}
            disabled={isLast}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isLast
                ? 'border-slate-800/70 text-slate-400 cursor-not-allowed'
                : 'border-slate-700/90 bg-slate-900/80 text-slate-200 hover:text-white hover:border-slate-600 cursor-pointer'
            }`}
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Footer Secondary Actions */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => setItineraryOpen((o) => !o)}
            aria-expanded={itineraryOpen}
            className="flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <List className="w-3.5 h-3.5 text-slate-400" />
            <span>All {totalStops} Stops</span>
            {itineraryOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={onExploreCurrentView}
            className="text-cyan-300 hover:text-cyan-200 transition-colors cursor-pointer font-medium"
          >
            Explore Freely Here
          </button>
        </div>
      </div>

      {/* Collapsible Full Stop Itinerary */}
      {itineraryOpen && (
        <div className="max-h-52 overflow-y-auto orrery-scroll border-t border-slate-800/90 bg-[#060911] divide-y divide-slate-800/60">
          {CELESTIAL_VOYAGE_STOPS.map((item, idx) => {
            const isActive = idx === safeIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStop(idx)}
                className={`w-full flex items-center justify-between gap-2 px-4 py-2 text-left transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-cyan-500/15 text-cyan-100'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono-tabular text-[11px] text-slate-400 w-4 shrink-0">
                    {String(item.order).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{item.title}</div>
                    <div className="text-caption-2 text-slate-400 truncate">
                      {item.chapterLabel}
                    </div>
                  </div>
                </div>
                <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                  {item.distanceFromEarthLabel}
                </span>
              </button>
            );
          })}
        </div>
      )}
      </div>
    </aside>
  );
};
