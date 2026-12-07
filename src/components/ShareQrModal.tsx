import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Link2, QrCode, Share2, Smartphone, X } from 'lucide-react';
import {
  buildViewShareUrl,
  describeSharedView,
  ShareableViewSnapshot,
} from '../data/shareView';
import { QrCodeCanvas } from './QrCodeCanvas';

interface ShareQrModalProps {
  isOpen: boolean;
  snapshot: ShareableViewSnapshot;
  onClose: () => void;
}

async function copyShareText(text: string): Promise<boolean> {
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

export const ShareQrModal: React.FC<ShareQrModalProps> = ({ isOpen, snapshot, onClose }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  const descriptor = useMemo(() => describeSharedView(snapshot), [snapshot]);

  const shareUrl = useMemo(() => {
    const baseHref =
      typeof window !== 'undefined' ? window.location.href : 'https://celestial-orrery.local/';
    return buildViewShareUrl(baseHref, snapshot);
  }, [snapshot]);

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

  const safeFilename = `celestial-orrery-qr-${descriptor.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}.png`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-qr-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden"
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
                Share via QR Code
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

          <div className="flex flex-col items-center py-1">
            <QrCodeCanvas
              value={shareUrl}
              size={200}
              label={`QR code for ${descriptor.title}`}
              downloadFilename={safeFilename}
            />
            <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-400 text-center">
              <Smartphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
              <span>Scan with a phone, tablet, or Apple Vision Pro to open this exact view.</span>
            </p>
          </div>

          <div className="space-y-2 pt-1 border-t border-slate-800/80">
            <label
              htmlFor="share-qr-url-input"
              className="block text-[11px] font-medium text-slate-400"
            >
              Direct View Link
            </label>
            <input
              id="share-qr-url-input"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-lg border border-slate-800 bg-slate-950/90 px-3 py-2 font-mono-tabular text-xs text-slate-200 focus:outline-none focus:border-cyan-400/60"
            />

            <div className="flex items-center gap-2 pt-0.5">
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
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              {canUseNativeShare && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700/90 bg-slate-900/80 text-slate-200 hover:text-white hover:border-cyan-400/50 text-xs font-medium transition-colors cursor-pointer"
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
