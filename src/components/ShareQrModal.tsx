import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Link2,
  Orbit,
  QrCode,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import {
  buildOrbitPathShareJson,
  summarizeOrbitPathShare,
} from '../data/orbitPathShare';
import {
  buildViewShareUrl,
  describeSharedView,
  ShareableViewSnapshot,
} from '../data/shareView';
import { STAR_SYSTEMS } from '../data/systems';
import { hasCustomOrbitColor, resolveOrbitColorHex } from '../data/orbitAppearance';
import { QrCodeCanvas } from './QrCodeCanvas';

interface ShareQrModalProps {
  isOpen: boolean;
  snapshot: ShareableViewSnapshot;
  formattedEpoch?: string;
  initialIncludeOrbitPath?: boolean;
  onClose: () => void;
}

export async function copyShareText(text: string): Promise<boolean> {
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

export const ShareQrModal: React.FC<ShareQrModalProps> = ({
  isOpen,
  snapshot,
  formattedEpoch = '',
  initialIncludeOrbitPath = true,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [jsonExported, setJsonExported] = useState(false);
  const [includeOrbitPath, setIncludeOrbitPath] = useState(initialIncludeOrbitPath);
  const timerRef = useRef<number | null>(null);
  const jsonTimerRef = useRef<number | null>(null);

  const supportsOrbitPathShare = Boolean(
    snapshot.orbitPathState &&
      !snapshot.celestialVoyageActive &&
      !snapshot.galaxyView &&
      !snapshot.showVoyagerTrajectories &&
      !snapshot.starClusterView
  );

  useEffect(() => {
    if (isOpen) {
      setIncludeOrbitPath(initialIncludeOrbitPath);
    }
  }, [isOpen, initialIncludeOrbitPath]);

  const descriptor = useMemo(() => describeSharedView(snapshot), [snapshot]);

  const shareUrl = useMemo(() => {
    const baseHref =
      typeof window !== 'undefined' ? window.location.href : 'https://celestial-orrery.local/';
    return buildViewShareUrl(baseHref, snapshot, {
      includeOrbitPath: supportsOrbitPathShare && includeOrbitPath,
    });
  }, [snapshot, supportsOrbitPathShare, includeOrbitPath]);

  const orbitSummary = useMemo(() => {
    if (!supportsOrbitPathShare || !snapshot.orbitPathState) return null;
    return summarizeOrbitPathShare(snapshot.orbitPathState, formattedEpoch);
  }, [supportsOrbitPathShare, snapshot.orbitPathState, formattedEpoch]);

  const customColorSwatches = useMemo(() => {
    if (!supportsOrbitPathShare || !snapshot.orbitPathState) return [];
    const sys =
      STAR_SYSTEMS.find((s) => s.id === snapshot.orbitPathState?.systemId) ?? STAR_SYSTEMS[0];
    return sys.planets
      .filter((p) => hasCustomOrbitColor(p, snapshot.orbitPathState!.orbitColors))
      .map((p) => ({
        id: p.id,
        name: p.name,
        hex: resolveOrbitColorHex(p, snapshot.orbitPathState!.orbitColors),
      }));
  }, [supportsOrbitPathShare, snapshot.orbitPathState]);

  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (jsonTimerRef.current !== null) window.clearTimeout(jsonTimerRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const triggerCopied = () => {
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 2400);
  };

  const handleCopyLink = async () => {
    const ok = await copyShareText(shareUrl);
    if (ok) triggerCopied();
  };

  const handleNativeShare = async () => {
    if (!canUseNativeShare) {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: `Celestial-Orrery — ${descriptor.title}`,
        text: `${descriptor.title} (${descriptor.subtitle})`,
        url: shareUrl,
      });
      triggerCopied();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      await handleCopyLink();
    }
  };

  const handleDownloadOrbitJson = () => {
    if (!snapshot.orbitPathState || typeof document === 'undefined') return;
    const json = buildOrbitPathShareJson(
      snapshot.orbitPathState,
      shareUrl,
      formattedEpoch || orbitSummary?.epochLabel || ''
    );
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `celestial-orrery-orbit-path-${snapshot.orbitPathState.systemId}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setJsonExported(true);
    if (jsonTimerRef.current !== null) window.clearTimeout(jsonTimerRef.current);
    jsonTimerRef.current = window.setTimeout(() => setJsonExported(false), 2400);
  };

  const safeFilename = `celestial-orrery-qr-${descriptor.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.png`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-qr-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto orrery-scroll rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800/90 bg-[#070b14]">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="share-qr-modal-title"
                className="text-sm font-semibold text-white tracking-tight truncate"
              >
                {supportsOrbitPathShare && includeOrbitPath
                  ? 'Share Orbit Path & QR Code'
                  : 'Share via QR Code'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">{descriptor.badge}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Share QR dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="rounded-lg border border-slate-800/90 bg-[#070b14] px-3.5 py-2.5">
            <div className="text-sm font-semibold text-white truncate">{descriptor.title}</div>
            <div className="text-xs text-slate-400 mt-0.5 truncate">{descriptor.subtitle}</div>
          </div>

          {/* Orbit Path Sharing Configuration */}
          {supportsOrbitPathShare && orbitSummary && (
            <div className="rounded-lg border border-cyan-500/30 bg-[#070d1a] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Orbit className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      Include Orbit Path, Epoch &amp; Colors
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      Restores exact orbital epoch, layers, camera &amp; path palette
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={includeOrbitPath}
                  aria-label="Include orbit path, epoch, and custom colors in shared link"
                  onClick={() => setIncludeOrbitPath((prev) => !prev)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    includeOrbitPath
                      ? 'bg-cyan-500/80 border-cyan-300/70'
                      : 'bg-slate-800 border-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                      includeOrbitPath ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {includeOrbitPath && (
                <div className="pt-2 border-t border-slate-800/90 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Epoch</span>
                    <span className="font-mono-tabular text-cyan-200 truncate">
                      {orbitSummary.epochLabel}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-400 shrink-0">Active Layers</span>
                    <span className="text-right text-slate-200 leading-snug">
                      {orbitSummary.activeLayers.length > 0
                        ? orbitSummary.activeLayers.join(' · ')
                        : 'Minimal (Orbits hidden)'}
                    </span>
                  </div>
                  {customColorSwatches.length > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 shrink-0">Custom Orbit Colors</span>
                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        {customColorSwatches.map((sw) => (
                          <span
                            key={sw.id}
                            title={`${sw.name}: ${sw.hex.toUpperCase()}`}
                            className="inline-block w-3 h-3 rounded-sm ring-1 ring-white/25"
                            style={{ backgroundColor: sw.hex }}
                          />
                        ))}
                        <span className="font-mono-tabular text-[10px] text-slate-300 ml-0.5">
                          ({customColorSwatches.length})
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col items-center py-1">
            <QrCodeCanvas
              value={shareUrl}
              size={196}
              label={`QR code for ${descriptor.title}`}
              downloadFilename={safeFilename}
            />
            <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-400 text-center">
              <Smartphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
              <span>
                {supportsOrbitPathShare && includeOrbitPath
                  ? 'Scan to open this exact orbit path, epoch & visual layers on any device.'
                  : 'Scan with a phone, tablet, or Apple Vision Pro to open this exact view.'}
              </span>
            </p>
          </div>

          <div className="space-y-2 pt-1 border-t border-slate-800/80">
            <label
              htmlFor="share-qr-url-input"
              className="block text-[11px] font-medium text-slate-400"
            >
              {supportsOrbitPathShare && includeOrbitPath
                ? 'Orbit Path Share Link'
                : 'Direct View Link'}
            </label>
            <input
              id="share-qr-url-input"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-lg border border-slate-800 bg-slate-950/90 px-3 py-2 font-mono-tabular text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
            />

            <div className="flex items-center gap-2 pt-0.5 flex-wrap">
              <button
                type="button"
                onClick={handleCopyLink}
                className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  copied
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                    : 'border-cyan-400/55 bg-cyan-500/18 text-cyan-100 hover:bg-cyan-500/28'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 text-cyan-300" />
                    <span>
                      {supportsOrbitPathShare && includeOrbitPath
                        ? 'Copy Orbit Link'
                        : 'Copy Link'}
                    </span>
                  </>
                )}
              </button>

              {supportsOrbitPathShare && includeOrbitPath && (
                <button
                  type="button"
                  onClick={handleDownloadOrbitJson}
                  title="Download portable Orbit Path JSON snapshot with orbital elements and colors"
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    jsonExported
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                      : 'border-slate-700/90 bg-slate-900/80 text-slate-200 hover:text-white hover:border-cyan-400/50'
                  }`}
                >
                  {jsonExported ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Saved JSON</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Orbit JSON</span>
                    </>
                  )}
                </button>
              )}

              {canUseNativeShare && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700/90 bg-slate-900/80 text-slate-200 hover:text-white hover:border-cyan-400/50 text-xs font-medium transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Share</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
