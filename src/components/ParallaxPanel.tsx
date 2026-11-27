import React from 'react';
import { ArrowLeftRight, Sparkles, X } from 'lucide-react';
import { ParallaxLiveTelemetry } from '../data/parallax';

interface ParallaxPanelProps {
  telemetry: ParallaxLiveTelemetry | null;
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
  onHalfOrbitJump,
  onClose,
}) => {
  if (!telemetry) return null;

  const maxAnnual = telemetry.stars[0]?.annualParallaxArcsec || 1;

  return (
    <aside className="pointer-events-auto w-[280px] sm:w-[310px] max-h-[calc(100vh-250px)] flex flex-col rounded-xl border border-slate-800/90 bg-[#0a0f1c]/92 text-slate-100 shadow-2xl">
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
            title="Exit Parallax View (P)"
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-3.5 space-y-2.5 overflow-y-auto orrery-scroll">
        <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1.5 border-b border-slate-800/70">
          <span>d (pc) = baseline (AU) / p (&Prime;)</span>
          <span className="font-mono-tabular text-[10px] text-cyan-300">p · Δθ</span>
        </div>

        <div className="divide-y divide-slate-800/60">
          {telemetry.stars.map((star) => {
            const barPct = Math.max(
              2,
              Math.min(100, (star.instantShiftArcsec / Math.max(0.01, maxAnnual)) * 100)
            );
            return (
              <div key={star.id} className="py-1.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: star.color }}
                    />
                    <span className="text-slate-200 truncate">{star.name}</span>
                    <span className="font-mono-tabular text-[10px] text-slate-500 shrink-0">
                      {star.distancePc.toFixed(star.distancePc < 10 ? 2 : 1)} pc
                    </span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-cyan-300 whitespace-nowrap shrink-0">
                    {formatParallaxAngle(star.instantShiftArcsec)}
                  </span>
                </div>
                <div className="h-1 w-full rounded-full bg-slate-800/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-cyan-400/75 transition-[width] duration-100"
                    style={{ width: `${barPct.toFixed(1)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <p className="pt-1.5 border-t border-slate-800/80 text-[10px] text-slate-400 leading-relaxed">
          Grey rings mark true star positions; cyan vectors and ellipses show apparent displacement
          (angular shift magnified for sky legibility). Focus any planet to change the orbital
          baseline.
        </p>
      </div>
    </aside>
  );
};
