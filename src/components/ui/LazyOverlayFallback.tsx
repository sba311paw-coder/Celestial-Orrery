import React from 'react';

interface LazyOverlayFallbackProps {
  label?: string;
}

export const LazyOverlayFallback: React.FC<LazyOverlayFallbackProps> = ({
  label = 'Loading…',
}) => (
  <div
    role="status"
    aria-live="polite"
    data-testid="lazy-overlay-loading"
    className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-[2px]"
  >
    <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/70 bg-slate-950/90 px-4 py-2.5 text-xs font-medium text-slate-200 shadow-2xl">
      <span
        aria-hidden="true"
        className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-cyan-400/30 border-t-cyan-300"
      />
      <span>{label}</span>
    </div>
  </div>
);
