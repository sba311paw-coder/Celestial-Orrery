import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ModalFrame } from './ui/ModalFrame';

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
          <span className="font-mono-tabular text-caption-2 text-teal-300">PWA</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title={isIOS ? 'Add Celestial Orrery to Home Screen' : 'Install Celestial Orrery'}
          className="hud-touch-target flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-teal-400/45 bg-teal-500/15 text-xs font-medium text-teal-100 hover:bg-teal-500/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
          {!compact && <span className="hidden sm:inline">Install App</span>}
        </button>
      )}

      <ModalFrame

        sheetId="installGuide"
        isOpen={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        ariaLabel="Install Celestial Orrery on iOS"
        closeLabel="Close install instructions"
        zIndexClass="z-[90]"
        backdropClassName="pointer-events-auto bg-[#020409]/85"
        desktopWidthClass="max-w-sm"
        desktopHeightClass="max-h-[88dvh]"
        panelClassName="rounded-xl border border-slate-700/90 bg-[#0a0f1c] text-slate-100 shadow-2xl"
        headerClassName="px-5 py-3.5 border-b border-slate-800/80 bg-[#070b14]"
        title={<h3 className="font-display text-base font-semibold text-white">Add Orrery to Home Screen</h3>}
        bodyClassName="p-5"
      >
        <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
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
      </ModalFrame>
    </>
  );
};
