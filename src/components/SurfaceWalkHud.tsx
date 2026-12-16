import React, { useRef, useState } from 'react';
import { ArrowUp, Compass, FastForward, Sparkles } from 'lucide-react';
import { SurfaceWalkTelemetry } from '../surface/surfaceTypes';

export interface SurfaceWalkHudProps {
  telemetry: SurfaceWalkTelemetry | null;
  onSkipToSurface: () => void;
  onBounce: () => void;
  onToggleStars: () => void;
  onBackToOrbit: () => void;
  onTouchMove: (x: number, y: number) => void;
}

function formatAltitudeLabel(altitudeM: number): string {
  if (altitudeM >= 1000) {
    return `${(altitudeM / 1000).toFixed(altitudeM >= 10_000 ? 1 : 2)} km`;
  }
  return `${Math.max(0, altitudeM).toFixed(1)} m`;
}

function formatSpeedLabel(speedMs: number): string {
  if (speedMs >= 1000) {
    return `${(speedMs / 1000).toFixed(2)} km/s`;
  }
  return `${Math.round(speedMs)} m/s`;
}

export const SurfaceWalkHud: React.FC<SurfaceWalkHudProps> = ({
  telemetry,
  onSkipToSurface,
  onBounce,
  onToggleStars,
  onBackToOrbit,
  onTouchMove,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const phase = telemetry?.phase ?? 'descending';
  const isDescending = phase === 'descending';
  const isAscending = phase === 'ascending';

  const maxRadiusPx = 38;

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadiusPx && dist > 1e-4) {
      const s = maxRadiusPx / dist;
      dx *= s;
      dy *= s;
    }
    setKnobOffset({ x: dx, y: dy });
    // +Y up on stick = forward (+1), +X right on stick = strafe right (+1)
    onTouchMove(dx / maxRadiusPx, -dy / maxRadiusPx);
  };

  const resetStick = () => {
    activePointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onTouchMove(0, 0);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-40 select-none flex flex-col justify-between p-3 sm:p-5">
      {/* Top HUD Bar */}
      <div className="flex flex-col items-center gap-2">
        {isDescending || isAscending ? (
          <div
            role="region"
            aria-label="Lunar powered descent telemetry"
            className="pointer-events-auto w-full max-w-xl rounded-xl border border-slate-700/90 bg-[#070d1b]/95 px-3.5 py-2.5 shadow-2xl text-slate-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Compass className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="font-display text-xs sm:text-sm font-semibold tracking-tight text-white truncate">
                  {isAscending ? 'Ascending to Lunar Orbit' : 'Apollo 11 Descent · Tranquility Base'}
                </span>
                <span className="hidden sm:inline font-mono-tabular text-[11px] text-slate-400">
                  {telemetry?.coordinatesLabel ?? '0.674°N, 23.473°E'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isDescending && (
                  <button
                    type="button"
                    onClick={onSkipToSurface}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 text-xs font-semibold text-amber-100 transition-colors cursor-pointer"
                  >
                    <FastForward className="w-3.5 h-3.5 text-amber-300" />
                    <span>Skip to surface</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onBackToOrbit}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-400/55 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-semibold text-sky-100 transition-colors cursor-pointer"
                >
                  <span>Back to orbit</span>
                </button>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono-tabular text-[11px] text-slate-300">
              <div>
                <span className="text-slate-400 mr-1.5">Altitude</span>
                <span className="text-white font-semibold">
                  {formatAltitudeLabel(telemetry?.altitudeM ?? 110_000)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 mr-1.5">Vertical Speed</span>
                <span className="text-amber-200 font-semibold">
                  {formatSpeedLabel(telemetry?.verticalSpeedMs ?? 0)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
                <span className="text-slate-400 shrink-0">Touchdown</span>
                <div className="flex-1 h-1.5 rounded bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-[width] duration-75"
                    style={{
                      width: `${Math.round((telemetry?.descentProgress ?? 0) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            role="region"
            aria-label="Lunar surface exploration telemetry"
            className="pointer-events-auto w-full max-w-4xl rounded-xl border border-slate-700/85 bg-[#070d1b]/92 px-3 py-2 shadow-2xl text-slate-100 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs font-mono-tabular">
              <span className="font-display font-semibold text-white">
                {telemetry?.siteLabel ?? 'Tranquility Base'} ({telemetry?.coordinatesLabel ?? '0.674°N, 23.473°E'})
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-amber-200">{telemetry?.landingDateLabel ?? '20 July 1969'}</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-200">
                Walked <span className="text-white font-semibold">{(telemetry?.distanceWalkedM ?? 0).toFixed(1)} m</span>
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-200">
                Sun{' '}
                <span className="text-white font-semibold">
                  {(telemetry?.sunElevationDeg ?? 0) >= 0
                    ? `${(telemetry?.sunElevationDeg ?? 0).toFixed(1)}°`
                    : `${(telemetry?.sunElevationDeg ?? 0).toFixed(1)}° (Earthshine)`}
                </span>
              </span>
              <span className="hidden md:inline text-slate-600">·</span>
              <span className="hidden md:inline text-sky-200">
                Earth {Math.round((telemetry?.earthLitFraction ?? 0.5) * 100)}% lit
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-pressed={Boolean(telemetry?.starsVisible)}
                onClick={onToggleStars}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  telemetry?.starsVisible
                    ? 'border-amber-300/70 bg-amber-500/20 text-amber-100'
                    : 'border-slate-700 bg-slate-900/90 hover:border-slate-500 text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{telemetry?.starsVisible ? 'Hide stars' : 'Show stars'}</span>
              </button>
              <button
                type="button"
                onClick={onBackToOrbit}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-sky-400/60 bg-sky-500/18 hover:bg-sky-500/28 text-xs font-semibold text-sky-100 transition-colors cursor-pointer"
              >
                <span>Back to orbit</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls & Attribution Line */}
      <div className="flex flex-col gap-2">
        {phase === 'surface' && (
          <div className="flex items-end justify-between gap-4">
            {/* Touch / On-screen Thumbstick (always interactive; prominent on touch/mobile viewports) */}
            <div className="flex items-center gap-3">
              <div
                ref={stickRef}
                role="application"
                aria-label="Walk thumbstick"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  activePointerIdRef.current = e.pointerId;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateStickFromPointer(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (activePointerIdRef.current !== e.pointerId) return;
                  e.stopPropagation();
                  updateStickFromPointer(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (activePointerIdRef.current === e.pointerId) {
                    e.stopPropagation();
                    resetStick();
                  }
                }}
                onPointerCancel={(e) => {
                  if (activePointerIdRef.current === e.pointerId) {
                    e.stopPropagation();
                    resetStick();
                  }
                }}
                className="pointer-events-auto md:hidden relative w-24 h-24 rounded-full border border-slate-500/70 bg-[#070d1b]/80 touch-none flex items-center justify-center shadow-lg"
              >
                <div
                  className="w-9 h-9 rounded-full border border-sky-300/80 bg-sky-400/35 pointer-events-none"
                  style={{
                    transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
                  }}
                />
              </div>

              <div className="hidden md:flex items-center gap-2 rounded-lg border border-slate-800/90 bg-[#070d1b]/88 px-3 py-1.5 text-[11px] text-slate-300 font-mono-tabular">
                <span>WASD / Arrows walk</span>
                <span className="text-slate-600">·</span>
                <span>Drag look</span>
                <span className="text-slate-600">·</span>
                <span>Space bounce</span>
                <span className="text-slate-600">·</span>
                <span>Esc orbit</span>
              </div>
            </div>

            {/* Apollo-style Lunar Bounce Button (1.62 m/s^2 hop) */}
            <button
              type="button"
              onClick={onBounce}
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-4 py-2.5 sm:px-3.5 sm:py-2 rounded-xl border border-amber-400/70 bg-[#070d1b]/92 hover:bg-amber-500/25 active:scale-95 text-xs sm:text-sm font-semibold text-amber-100 shadow-xl transition cursor-pointer"
            >
              <ArrowUp className="w-4 h-4 text-amber-300" />
              <span>Bounce</span>
            </button>
          </div>
        )}

        {/* Exact required historical & geological attribution info line */}
        <div className="flex justify-center">
          <p className="pointer-events-auto rounded-lg border border-slate-800/80 bg-[#050811]/90 px-3 py-1 text-[10px] sm:text-[11px] text-slate-300 text-center leading-snug">
            {telemetry?.attributionLine ??
              'Terrain shaped from measured crater statistics; Apollo 11 hardware placed from mission records.'}
          </p>
        </div>
      </div>
    </div>
  );
};
