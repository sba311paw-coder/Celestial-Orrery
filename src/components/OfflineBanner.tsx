import React, { useEffect, useState } from 'react';
import { WifiOff, X } from 'lucide-react';
import { OFFLINE_NOTICE_MESSAGE, useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (isOnline) {
      setDismissed(false);
    }
  }, [isOnline]);

  if (isOnline || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto fixed bottom-[calc(var(--hud-bottom,68px)+12px)] left-1/2 -translate-x-1/2 z-[70] max-w-[calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] flex items-center gap-2.5 rounded-lg border border-amber-400/40 bg-[#0b1222]/96 px-3.5 py-2 text-xs text-slate-200 shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
      <span>{OFFLINE_NOTICE_MESSAGE}</span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss offline notice"
        className="ml-1 rounded p-0.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 transition-colors cursor-pointer"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};
