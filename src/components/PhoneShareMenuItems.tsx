import React from 'react';
import { Camera, Check, QrCode, Share } from 'lucide-react';

const ROW =
  'hud-touch-target w-full min-h-[44px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer';

/** Screenshot, QR code, Voice and Share rows at the top of the upright phone Menu. */
export function PhoneShareMenuItems({
  onScreenshot,
  screenshotSaved = false,
  onShowQr,
  voice,
  onShare,
}: {
  onScreenshot: () => void;
  screenshotSaved?: boolean;
  onShowQr: () => void;
  /** The voice control's own menu row. */
  voice: React.ReactNode;
  onShare: () => void;
}) {
  return (
    <div data-testid="phone-menu-share-section" className="p-2.5 border-b border-slate-800/90 bg-[#070b14] space-y-1">
      <button type="button" role="menuitem" onClick={onScreenshot} className={ROW}>
        {screenshotSaved ? (
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
        ) : (
          <Camera className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
        )}
        <span>{screenshotSaved ? 'Saved' : 'Screenshot'}</span>
      </button>
      <button type="button" role="menuitem" onClick={onShowQr} className={ROW}>
        <QrCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
        <span>QR code</span>
      </button>
      {voice}
      <button type="button" role="menuitem" onClick={onShare} className={ROW}>
        <Share className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
        <span>Share</span>
      </button>
    </div>
  );
}
