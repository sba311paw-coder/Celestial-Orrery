import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export interface PWAInstallButtonProps {
  variant?: 'menu' | 'header';
  compact?: boolean;
  onAfterAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'menu',
  compact = false,
  onAfterAction,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onAfterAction?.();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          role="menuitem"
          onClick={handleClick}
          className="hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Download className="w-3.5 h-3.5 text-teal-300" aria-hidden="true" />
            <span>{isIOS ? 'Install Orrery on iOS' : 'Install App'}</span>
          </span>
          <span className="font-mono-tabular text-[10px] text-teal-300">PWA</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title={isIOS ? 'Add Celestial Orrery to Home Screen' : 'Install Celestial Orrery'}
          className="hud-touch-target flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-teal-400/45 bg-teal-500/15 text-xs font-medium text-teal-100 hover:bg-teal-500/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
          {!compact && <span className="hidden sm:inline">Install App</span>}
        </button>
      )}

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Celestial Orrery on iOS"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowIOSGuide(false);
          }}
          className="pointer-events-auto fixed inset-0 z-[90] flex items-center justify-center bg-[#020409]/85 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-700/90 bg-[#0a0f1c] p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-white">
                Add Orrery to Home Screen
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="rounded p-1 text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <ol className="mt-3 space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
              <li>
                Tap the{' '}
                <span className="inline-flex items-center gap-1 font-medium text-white">
                  <Share className="w-3.5 h-3.5 text-cyan-300 inline" aria-hidden="true" />
                  Share
                </span>{' '}
                button in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and choose <strong className="text-white">Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong className="text-white">Add</strong> to launch Celestial Orrery in full-screen standalone mode.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => {
                setShowIOSGuide(false);
                onAfterAction?.();
              }}
              className="mt-4 w-full rounded-lg border border-slate-700 bg-slate-800/80 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700/80 transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
