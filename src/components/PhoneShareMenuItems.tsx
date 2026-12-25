import React from 'react';
import { QrCode, Share } from 'lucide-react';

const ROW =
  'hud-touch-target w-full min-h-[44px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer';

/** Share and QR code rows at the top of the upright phone Menu. */
export function PhoneShareMenuItems({
  onShare,
  onShowQr,
}: {
  onShare: () => void;
  onShowQr: () => void;
}) {
  return (
    <div data-testid="phone-menu-share-section" className="p-2.5 border-b border-slate-800/90 bg-[#070b14] space-y-1">
      <button type="button" role="menuitem" onClick={onShare} className={ROW}>
        <Share className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
        <span>Share</span>
      </button>
      <button type="button" role="menuitem" onClick={onShowQr} className={ROW}>
        <QrCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
        <span>QR code</span>
      </button>
    </div>
  );
}
