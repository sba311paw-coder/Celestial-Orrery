import React from 'react';
import { X } from 'lucide-react';
import {
  formatDeltaLambdaPm,
  formatDopplerZ,
  formatRadialVelocityKmS,
  formatStarReflexRvMS,
  H_ALPHA_REST_NM,
  SystemDopplerSummary,
} from '../data/dopplerShift';
import { usePhoneSheet } from './SheetFold';

interface DopplerSpectrographBarProps {
  summary: SystemDopplerSummary | null;
  starName: string;
  dockCollapsed: boolean;
  onClose: () => void;
}

/**
 * Compact live H-alpha (656.28 nm) Doppler spectrograph readout shown when
 * 3D Doppler Shift visuals are active. Displays approaching blueshift vs. receding
 * redshift along the observer camera line of sight plus host-star reflex RV (m/s).
 */
export const DopplerSpectrographBar: React.FC<DopplerSpectrographBarProps> = ({
  summary,
  starName,
  dockCollapsed,
  onClose,
}) => {
  const sheet = usePhoneSheet({ id: 'doppler', open: true, onClose });
  const featured = summary?.featured ?? null;
  const shiftNorm = featured?.normalizedShift ?? 0;
  // Map normalizedShift [-1, 1] -> [8%, 92%] along the spectrograph absorption strip
  const linePosPct = 50 + shiftNorm * 42;
  const directionLabel =
    featured?.direction === 'blueshift'
      ? 'Blueshift (Approaching)'
      : featured?.direction === 'redshift'
        ? 'Redshift (Receding)'
        : 'Transverse (Rest)';
  const directionColorClass =
    featured?.direction === 'blueshift'
      ? 'text-sky-300'
      : featured?.direction === 'redshift'
        ? 'text-rose-300'
        : 'text-slate-300';

  return (
    <aside
      {...sheet.rootProps}
      aria-label="Live Doppler Shift Spectrograph"
      style={{
        bottom: dockCollapsed
          ? 'calc(var(--hud-bottom, 48px) + 8px)'
          : 'calc(var(--hud-bottom, 68px) + 8px)',
        ...sheet.style,
      }}
      className="pointer-events-auto fixed left-[max(0.75rem,env(safe-area-inset-left,0px))] sm:left-[max(1rem,env(safe-area-inset-left,0px))] z-20 w-[min(320px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] rounded-xl border border-slate-700/85 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl px-3.5 py-2.5 transition-[bottom] duration-200"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold text-white truncate">
            Doppler Radial Velocity
          </span>
          {featured && (
            <>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="text-[11px] font-medium text-cyan-200 truncate">
                {featured.bodyName}
              </span>
            </>
          )}
        </div>
        {sheet.foldButton}
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide Doppler Shift overlay"
          className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Live H-alpha Spectrum Gauge */}
      <div className="mt-2">
        <div className="relative h-3.5 rounded overflow-hidden border border-slate-700/80 bg-gradient-to-r from-blue-600 via-slate-300 to-rose-600">
          {/* Rest wavelength reference Hairline (656.28 nm) */}
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-slate-950/65"
          />
          {/* Shifted H-alpha absorption line */}
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 w-[3px] -ml-[1.5px] bg-[#04070f] shadow-[0_0_6px_rgba(255,255,255,0.85)] transition-[left] duration-100"
            style={{ left: `${linePosPct.toFixed(1)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-caption-2 text-slate-400 mt-1">
          <span className="text-sky-300 font-medium">Blueshift (-v_r)</span>
          <span className="font-mono-tabular text-slate-400">H-α {H_ALPHA_REST_NM} nm</span>
          <span className="text-rose-300 font-medium">Redshift (+v_r)</span>
        </div>
      </div>

      {/* Live Telemetry Metrics */}
      {featured ? (
        <div className="mt-2 pt-2 border-t border-slate-800/80 space-y-1 text-caption-2">
          <div className="flex items-center justify-between gap-2">
            <span className={`font-medium ${directionColorClass}`}>{directionLabel}</span>
            <span className="font-mono-tabular font-semibold text-white">
              {formatRadialVelocityKmS(featured.radialVelocityKmS)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-slate-400 font-mono-tabular">
            <span>z = {formatDopplerZ(featured.dopplerZ)}</span>
            <span>Δλ = {formatDeltaLambdaPm(featured.deltaLambdaPm)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-slate-400 pt-0.5">
            <span className="truncate">{starName} reflex RV</span>
            <span className="font-mono-tabular text-amber-200 whitespace-nowrap">
              {formatStarReflexRvMS(summary?.starReflexRvMS ?? 0)}
            </span>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-caption-2 text-slate-400">
          Rotate camera to observe live line-of-sight blueshift and redshift.
        </p>
      )}
      {sheet.foldedBar}
    </aside>
  );
};
