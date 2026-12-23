import React, { useEffect, useState } from 'react';
import {
  applyGlassModeToRoot,
  getInitialGlassMode,
  GLASS_MODE_CONFIG,
  GLASS_MODES,
  isGlassMode,
  saveGlassMode,
  type GlassMode,
} from '../data/glassSetting';

const GLASS_SYNC_EVENT = 'celestial-glass-mode-change';

interface GlassModeControlProps {
  /** Compact heading style matching Look menu or View menu */
  variant?: 'view-menu' | 'look-menu';
}

export const GlassModeControl: React.FC<GlassModeControlProps> = ({
  variant = 'view-menu',
}) => {
  const [glassMode, setGlassMode] = useState<GlassMode>(() => getInitialGlassMode());

  useEffect(() => {
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<GlassMode>).detail;
      if (isGlassMode(detail)) {
        setGlassMode(detail);
      }
    };
    window.addEventListener(GLASS_SYNC_EVENT, onSync);
    return () => window.removeEventListener(GLASS_SYNC_EVENT, onSync);
  }, []);

  const handleSelect = (next: GlassMode) => {
    setGlassMode(next);
    saveGlassMode(next);
    applyGlassModeToRoot(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent<GlassMode>(GLASS_SYNC_EVENT, { detail: next }));
    }
  };

  return (
    <div
      data-testid="glass-mode-control"
      className={variant === 'look-menu' ? 'space-y-1.5 px-2 py-1.5' : 'space-y-1.5 px-3 py-1'}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-footnote font-medium text-slate-100">Glass</span>
        <span className="text-caption-2 text-slate-400 truncate">
          {GLASS_MODE_CONFIG[glassMode].label}
        </span>
      </div>
      <div
        role="group"
        aria-label="Glass"
        className="grid grid-cols-3 gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#070b14]"
      >
        {GLASS_MODES.map((mode) => {
          const cfg = GLASS_MODE_CONFIG[mode];
          const isSelected = glassMode === mode;
          return (
            <button
              key={mode}
              type="button"
              data-testid={`glass-mode-${mode}`}
              aria-pressed={isSelected}
              title={cfg.description}
              onClick={() => handleSelect(mode)}
              className={`hud-touch-target min-h-[44px] flex items-center justify-center px-2 py-1.5 rounded-md text-caption-2 font-medium leading-tight text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                isSelected
                  ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/55'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              {cfg.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
