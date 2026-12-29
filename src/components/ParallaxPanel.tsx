import React from 'react';
import { withKey } from '../native/keyHints';
import { ArrowLeftRight, Crosshair, RotateCcw, Sparkles, X } from 'lucide-react';
import { ParallaxLiveTelemetry } from '../data/parallax';
import { useHudContainer } from './HudContainerContext';

interface ParallaxPanelProps {
  telemetry: ParallaxLiveTelemetry | null;
  focusedParallaxStarId?: string | null;
  onSelectParallaxStar?: (starId: string | null) => void;
  onHalfOrbitJump: (halfPeriodDays: number) => void;
  onClose: () => void;
}

function formatParallaxAngle(arcsec: number): string {
  if (arcsec >= 1) return `${arcsec.toFixed(2)}"`;
  if (arcsec >= 0.05) return `${arcsec.toFixed(3)}"`;
  return `${(arcsec * 1000).toFixed(1)} mas`;
}

export const ParallaxPanel: React.FC<ParallaxPanelProps> = ({
  telemetry,
  focusedParallaxStarId = null,
  onSelectParallaxStar,
  onHalfOrbitJump,
  onClose,
}) => {
  const { inSheet } = useHudContainer();
  if (!telemetry) return null;

  const maxAnnual = telemetry.stars[0]?.annualParallaxArcsec || 1;

  return (
    <aside
      className={
        inSheet
          ? '@container pointer-events-auto w-full flex flex-col text-slate-100'
          : '@container pointer-events-auto w-[min(280px,100%)] sm:w-[310px] max-w-full max-h-[calc(100dvh-var(--hud-top,128px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-slate-800/90 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden hud-shimmer-panel'
      }
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/80 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Parallax View
            </h2>
          </div>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">
            Observer: <span className="text-amber-300 font-medium">{telemetry.observerName}</span>{' '}
            <span className="font-mono-tabular text-slate-300">
              ({telemetry.observerDistanceAU < 0.1
                ? telemetry.observerDistanceAU.toFixed(4)
                : telemetry.observerDistanceAU.toFixed(3)}{' '}
              AU)
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {focusedParallaxStarId && onSelectParallaxStar && (
            <button
              type="button"
              onClick={() => onSelectParallaxStar(null)}
              title="Zoom back out to orbital system"
              className="flex items-center gap-1 px-2 py-1 rounded border border-cyan-500/50 bg-cyan-500/15 hover:bg-cyan-500/25 text-[11px] font-medium text-cyan-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset View</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onHalfOrbitJump(telemetry.orbitalPeriodDays * 0.5)}
            title="Jump +½ orbit (opposite baseline side)"
            className="flex items-center gap-1 px-2 py-1 rounded border border-slate-700/80 bg-slate-900/90 hover:bg-slate-800 text-[11px] font-mono-tabular text-cyan-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3 h-3" />
            <span>+½ Orbit</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Disable Parallax View"
            title={withKey('Exit Parallax View', 'P')}
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className={`p-3.5 space-y-2.5 ${inSheet ? '' : 'overflow-y-auto orrery-scroll min-h-0 flex-1'}`}>
        <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1.5 border-b border-slate-800/70">
          <span>d (pc) = baseline (AU) / p (&Prime;)</span>
          <span className="font-mono-tabular text-caption-2 text-cyan-300">Click star to zoom</span>
        </div>

        <div className="divide-y divide-slate-800/60">
          {telemetry.stars.map((star) => {
            const barPct = Math.max(
              2,
              Math.min(100, (star.instantShiftArcsec / Math.max(0.01, maxAnnual)) * 100)
            );
            const isFocused = focusedParallaxStarId === star.id;
            return (
              <button
                key={star.id}
                type="button"
                aria-pressed={isFocused}
                onClick={() => onSelectParallaxStar?.(isFocused ? null : star.id)}
                title={
                  isFocused
                    ? `Zoom out from ${star.name}`
                    : `Zoom in on ${star.name} parallax ellipse`
                }
                className={`group w-full text-left py-1.5 px-1.5 -mx-1.5 rounded-md space-y-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 ${
                  isFocused
                    ? 'bg-cyan-500/15 ring-1 ring-inset ring-cyan-400/50'
                    : 'hover:bg-slate-800/65'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: star.color }}
                    />
                    <span
                      className={`truncate ${
                        isFocused
                          ? 'text-cyan-200 font-medium'
                          : 'text-slate-200 group-hover:text-white'
                      }`}
                    >
                      {star.name}
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-slate-400 shrink-0">
                      {star.distancePc.toFixed(star.distancePc < 10 ? 2 : 1)} pc
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <Crosshair
                      className={`w-3 h-3 transition-opacity ${
                        isFocused
                          ? 'opacity-100 text-cyan-300'
                          : 'opacity-0 group-hover:opacity-75 text-slate-400'
                      }`}
                    />
                    <span className="font-mono-tabular text-[11px] text-cyan-300 whitespace-nowrap">
                      {formatParallaxAngle(star.instantShiftArcsec)}
                    </span>
                  </span>
                </div>
                <div className="h-1 w-full rounded-full bg-slate-800/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-100 ${
                      isFocused ? 'bg-cyan-300' : 'bg-cyan-400/75'
                    }`}
                    style={{ width: `${barPct.toFixed(1)}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        <p className="pt-1.5 border-t border-slate-800/80 text-caption-2 text-slate-400 leading-relaxed">
          Grey rings mark true star positions; cyan vectors and ellipses show apparent displacement.
          Click any star above to zoom in on its parallax ellipse; focus any planet to change the
          orbital baseline.
        </p>
      </div>
    </aside>
  );
};

