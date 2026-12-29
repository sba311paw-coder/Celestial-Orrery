import React from 'react';

export const RECOVERED_MESSAGE = 'That view had a problem, so we opened the Solar System.';

/** Shown once after crash recovery gave up on a view. Tap to dismiss. */
export const RecoveredNotice: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <button
    type="button"
    role="status"
    onClick={onClose}
    className="fixed left-1/2 -translate-x-1/2 z-[130] w-max max-w-[calc(100vw-1.5rem)] min-h-[44px] px-4 py-2 rounded-xl border border-slate-600 bg-[#0a0f1c]/95 text-sm text-slate-100 cursor-pointer"
    style={{ top: 'calc(var(--hud-top, 56px) + 8px)' }}
  >
    {RECOVERED_MESSAGE}
  </button>
);

/** The 3D view has stopped. Only the card takes taps, so the menus around it still work. */
export const ViewStoppedCard: React.FC<{ onReload: () => void }> = ({ onReload }) => (
  <div className="pointer-events-none fixed inset-0 z-[120] flex items-center justify-center p-4">
    <div
      role="alert"
      className="pointer-events-auto max-w-xs rounded-xl border border-slate-700 bg-[#0c1220] p-4 text-center shadow-2xl"
    >
      <h2 className="font-display text-base font-semibold text-slate-100">3D view paused</h2>
      <p className="mt-1 text-sm text-slate-400">The picture has stopped updating.</p>
      <button
        type="button"
        onClick={onReload}
        className="mt-3 min-h-[44px] px-6 rounded-lg bg-sky-500 hover:bg-sky-400 text-black font-semibold text-base cursor-pointer"
      >
        Reload view
      </button>
    </div>
  </div>
);
