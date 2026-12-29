import React, { useEffect, useRef, useState } from 'react';
import { showKeyHints } from '../native/keyHints';
import { ArrowUp, ChevronDown, ChevronUp, Compass, FastForward, Sparkles, Sun } from 'lucide-react';
import {
  NASA_MOON_MAP_ATTRIBUTION,
  TRANQUILITY_BASE_ATTRIBUTION,
  TRANQUILITY_BASE_CRATERS_ATTRIBUTION,
} from '../surface/surfaceSites';
import { SurfaceWalkTelemetry } from '../surface/surfaceTypes';

export interface SurfaceWalkHudProps {
  telemetry: SurfaceWalkTelemetry | null;
  onSkipToSurface: () => void;
  onBounce: () => void;
  onToggleStars: () => void;
  onToggleApollo11Light: () => void;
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
  onToggleApollo11Light,
  onBackToOrbit,
  onTouchMove,
}) => {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [hintVisible, setHintVisible] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const phase = telemetry?.phase ?? 'descending';
  const isDescending = phase === 'descending';
  const isAscending = phase === 'ascending';

  // Show fade-out walk hint right on landing; dismiss after ~5 s or first move/look
  useEffect(() => {
    if (phase !== 'surface') {
      setHintVisible(false);
      return;
    }
    setHintVisible(true);
    const hideTimer = window.setTimeout(() => setHintVisible(false), 5500);
    const dismissOnMove = (ev: Event) => {
      if (ev.type === 'keydown') {
        const k = (ev as KeyboardEvent).code;
        if (
          k === 'KeyW' ||
          k === 'KeyA' ||
          k === 'KeyS' ||
          k === 'KeyD' ||
          k === 'KeyQ' ||
          k === 'KeyE' ||
          k === 'ArrowUp' ||
          k === 'ArrowDown' ||
          k === 'ArrowLeft' ||
          k === 'ArrowRight' ||
          k === 'Space'
        ) {
          setHintVisible(false);
        }
      } else {
        setHintVisible(false);
      }
    };
    window.addEventListener('keydown', dismissOnMove, { capture: true, passive: true });
    return () => {
      window.clearTimeout(hideTimer);
      window.removeEventListener('keydown', dismissOnMove, true);
    };
  }, [phase]);

  useEffect(() => {
    if (
      hintVisible &&
      ((telemetry?.distanceWalkedM ?? 0) > 0.05 || Boolean(telemetry?.isAirborne))
    ) {
      setHintVisible(false);
    }
  }, [hintVisible, telemetry?.distanceWalkedM, telemetry?.isAirborne]);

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
    onTouchMove(dx / maxRadiusPx, -dy / maxRadiusPx);
    setHintVisible(false);
  };

  const resetStick = () => {
    activePointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onTouchMove(0, 0);
  };

  const blurAndCall = (fn: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    fn();
  };

  const isMars = telemetry?.siteId === 'mars';
  const isVenus = telemetry?.siteId === 'venus';
  const isTitan = telemetry?.siteId === 'titan';
  const isAtmospheric = isMars || isVenus || isTitan;
  const isNightMode =
    !isAtmospheric && Boolean(telemetry?.isLunarNight) && !Boolean(telemetry?.apollo11LightActive);
  const showLightOverride = telemetry?.hasLightOverride ?? !isAtmospheric;
  const showStarsToggle = telemetry?.hasStarsToggle ?? !isAtmospheric;
  const showEarthPhase = !(telemetry?.hideEarthPhase ?? isAtmospheric);
  const showSunElevation = !telemetry?.hideSunElevation;
  const hardwareLabel = telemetry?.hardwareLabel ?? 'Lander';
  const baseAttr = telemetry?.attributionLine ?? TRANQUILITY_BASE_ATTRIBUTION;
  const craterAttr = isAtmospheric
    ? telemetry?.craterAttributionLine ?? ''
    : telemetry?.craterAttributionLine ?? TRANQUILITY_BASE_CRATERS_ATTRIBUTION;
  const mapAttr = isAtmospheric
    ? telemetry?.mapAttributionLine ?? ''
    : telemetry?.mapAttributionLine ?? NASA_MOON_MAP_ATTRIBUTION;
  const descentTitle =
    telemetry?.descentTitle ?? 'Apollo 11 Descent · Tranquility Base';
  const ascentTitle =
    telemetry?.ascentTitle ?? 'Ascending to Lunar Orbit';

  return (
    <div className="pointer-events-none fixed inset-0 z-40 select-none flex flex-col justify-between pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:pt-[max(1.25rem,env(safe-area-inset-top,0px))] sm:pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:pl-[max(1.25rem,env(safe-area-inset-left,0px))] sm:pr-[max(1.25rem,env(safe-area-inset-right,0px))]">
      {/* Top HUD Bar */}
      <div className="flex flex-col items-center gap-2">
        {isDescending || isAscending ? (
          <div
            role="region"
            aria-label={
              isTitan
                ? 'Titan entry and descent telemetry'
                : isVenus
                ? 'Venus entry and descent telemetry'
                : isMars
                ? 'Mars entry and descent telemetry'
                : 'Lunar powered descent telemetry'
            }
            className="pointer-events-auto w-full max-w-2xl rounded-xl border border-slate-700/90 bg-[#070d1b]/95 px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-2xl text-slate-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Compass className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="font-display text-xs sm:text-sm font-semibold tracking-tight text-white truncate">
                  {isAscending ? ascentTitle : descentTitle}
                </span>
                <span className="surface-compact-only font-mono-tabular text-[11px] text-amber-200 font-semibold shrink-0">
                  {formatAltitudeLabel(telemetry?.altitudeM ?? 110_000)}
                </span>
                <span className="hidden sm:inline surface-compact-extra font-mono-tabular text-[11px] text-slate-400" data-expanded={moreOpen ? 'true' : 'false'}>
                  {telemetry?.coordinatesLabel ?? '0.674°N, 23.473°E'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 max-w-full">
                {isDescending && showLightOverride && (
                  <button
                    type="button"
                    aria-pressed={Boolean(telemetry?.apollo11LightActive)}
                    onClick={blurAndCall(onToggleApollo11Light)}
                    className={`hud-touch-target inline-flex items-center gap-1 px-2 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      telemetry?.apollo11LightActive
                        ? 'border-amber-300/80 bg-amber-500/25 text-amber-100'
                        : isNightMode
                        ? 'border-amber-400/75 bg-amber-500/18 hover:bg-amber-500/28 text-amber-100'
                        : 'border-slate-700 bg-slate-900/90 hover:border-slate-500 text-slate-200'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-300" />
                    <span>Apollo 11 light</span>
                  </button>
                )}
                {isDescending && (
                  <button
                    type="button"
                    onClick={blurAndCall(onSkipToSurface)}
                    className="hud-touch-target inline-flex items-center gap-1 px-2 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-amber-400/60 bg-amber-500/20 hover:bg-amber-500/30 text-xs font-semibold text-amber-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FastForward className="w-3.5 h-3.5 text-amber-300" />
                    <span>Skip to surface</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={blurAndCall(onBackToOrbit)}
                  className="hud-touch-target inline-flex items-center gap-1 px-2 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-sky-400/55 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-semibold text-sky-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Back to orbit</span>
                </button>
                <button
                  type="button"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((v) => !v)}
                  className="surface-compact-only hud-touch-target items-center gap-1 px-2 py-1 sm:py-1.5 rounded-lg border border-slate-700 bg-slate-900/90 hover:border-slate-500 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <span>More</span>
                  {moreOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div
              data-expanded={moreOpen ? 'true' : 'false'}
              className={`surface-compact-extra mt-2 grid grid-cols-2 ${
                telemetry?.descentStageLabel ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
              } gap-2 font-mono-tabular text-[11px] text-slate-300`}
            >
              {telemetry?.descentStageLabel && (
                <div>
                  <span className="text-slate-400 mr-1.5">Stage</span>
                  <span className="text-orange-200 font-semibold">
                    {telemetry.descentStageLabel}
                  </span>
                </div>
              )}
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
                {isDescending && (
                  <span className="ml-1.5 text-caption-2 text-slate-400">(time sped up)</span>
                )}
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
            aria-label={
              isTitan
                ? 'Titan surface exploration telemetry'
                : isVenus
                ? 'Venus surface exploration telemetry'
                : isMars
                ? 'Mars surface exploration telemetry'
                : 'Lunar surface exploration telemetry'
            }
            className="pointer-events-auto w-full max-w-5xl rounded-xl border border-slate-700/85 bg-[#070d1b]/92 px-3 py-2 shadow-2xl text-slate-100 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs font-mono-tabular min-w-0">
              <span className="font-display font-semibold text-white">
                {telemetry?.siteLabel ?? 'Tranquility Base'}
                <span
                  data-expanded={moreOpen ? 'true' : 'false'}
                  className="surface-compact-extra ml-1 font-normal text-slate-300"
                >
                  ({telemetry?.coordinatesLabel ?? '0.674°N, 23.473°E'})
                </span>
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-200">
                {isAtmospheric ? `${hardwareLabel}:` : 'Lander:'}{' '}
                <span className="text-white font-semibold">
                  {(telemetry?.landerDistanceM ?? 9.2).toFixed(1)} m
                </span>
              </span>
              <span
                data-expanded={moreOpen ? 'true' : 'false'}
                className="surface-compact-extra contents"
              >
                <span className="text-slate-400">·</span>
                <span className="text-amber-200">
                  {telemetry?.landingDateLabel ?? (telemetry?.apollo11LightActive ? '20 July 1969' : 'Live sky')}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-200">
                  Walked <span className="text-white font-semibold">{(telemetry?.distanceWalkedM ?? 0).toFixed(1)} m</span>
                </span>
                {showSunElevation ? (
                  <>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-200">
                      Sun{' '}
                      <span className="text-white font-semibold">
                        {!isAtmospheric && telemetry?.apollo11LightActive
                          ? `${(telemetry.sunElevationDeg ?? 10).toFixed(1)}° E (Apollo 11)`
                          : !isNightMode
                          ? `${(telemetry?.sunElevationDeg ?? 0).toFixed(1)}°`
                          : `${(telemetry?.sunElevationDeg ?? 0).toFixed(1)}° (Lunar night · Earthshine)`}
                      </span>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-slate-400">·</span>
                    <span className="text-amber-200/85">Overcast · no Sun visible</span>
                  </>
                )}
                {showEarthPhase && (
                  <>
                    <span className="hidden md:inline text-slate-400">·</span>
                    <span className="hidden md:inline text-sky-200">
                      Earth {Math.round((telemetry?.earthLitFraction ?? 0.5) * 100)}% lit
                    </span>
                  </>
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 max-w-full">
              {showLightOverride && (
                <button
                  type="button"
                  aria-pressed={Boolean(telemetry?.apollo11LightActive)}
                  onClick={blurAndCall(onToggleApollo11Light)}
                  className={`hud-touch-target inline-flex items-center gap-1 px-2 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    telemetry?.apollo11LightActive
                      ? 'border-amber-300/80 bg-amber-500/25 text-amber-100'
                      : isNightMode
                      ? 'border-amber-400/75 bg-amber-500/18 hover:bg-amber-500/28 text-amber-100'
                      : 'border-slate-700 bg-slate-900/90 hover:border-slate-500 text-slate-200'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-amber-300" />
                  <span>Apollo 11 light</span>
                </button>
              )}
              {showStarsToggle && (
                <button
                  type="button"
                  aria-pressed={Boolean(telemetry?.starsVisible)}
                  onClick={blurAndCall(onToggleStars)}
                  className={`hud-touch-target inline-flex items-center gap-1 px-2 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    telemetry?.starsVisible
                      ? 'border-amber-300/70 bg-amber-500/20 text-amber-100'
                      : 'border-slate-700 bg-slate-900/90 hover:border-slate-500 text-slate-200'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{telemetry?.starsVisible ? 'Hide stars' : 'Show stars'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={blurAndCall(onBackToOrbit)}
                className="hud-touch-target inline-flex items-center gap-1 px-2 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-sky-400/60 bg-sky-500/18 hover:bg-sky-500/28 text-xs font-semibold text-sky-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Back to orbit</span>
              </button>
              <button
                type="button"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((v) => !v)}
                className="surface-compact-only hud-touch-target items-center gap-1 px-2 py-1 sm:py-1.5 rounded-lg border border-slate-700 bg-slate-900/90 hover:border-slate-500 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <span>More</span>
                {moreOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Transient On-Landing Walk Hint (fades automatically or on first move) */}
      {phase === 'surface' && (
        <div
          aria-live="polite"
          className={`flex justify-center transition-opacity duration-500 motion-reduce:transition-none ${
            hintVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="rounded-lg border border-amber-300/45 bg-[#070d1b]/90 px-3.5 py-1.5 text-xs font-medium text-amber-100 shadow-lg text-center max-w-[calc(100vw-1.5rem)]">
            <span className="hud-fine-pointer-only">
              W A S D or arrows to walk, drag to look, Space to hop · Q / E or Left / Right to turn · R / F to look up and down
            </span>
            <span className="hud-coarse-pointer-only">
              Use the thumbstick to walk, drag to look, Bounce to hop
            </span>
          </div>
        </div>
      )}

      {/* Bottom Controls & Attribution Line */}
      <div className="flex flex-col gap-2">
        {phase === 'surface' && (
          <div className="flex items-end justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0 flex-1">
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
                className="pointer-events-auto surface-thumbstick relative w-24 h-24 shrink-0 rounded-full border border-slate-500/70 bg-[#070d1b]/80 touch-none items-center justify-center shadow-lg"
              >
                <div
                  className="w-9 h-9 rounded-full border border-sky-300/80 bg-sky-400/35 pointer-events-none"
                  style={{
                    transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
                  }}
                />
              </div>

              {showKeyHints() && (
                <div className="hud-fine-pointer-only hud-hint-flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 max-w-full rounded-lg border border-slate-800/90 bg-[#070d1b]/88 px-3 py-1.5 text-[11px] text-slate-300 font-mono-tabular">
                  <span className="whitespace-nowrap">WASD / Up-Down walk</span>
                  <span className="text-slate-400">·</span>
                  <span className="whitespace-nowrap">Q E / Left-Right turn</span>
                  <span className="text-slate-400">·</span>
                  <span className="whitespace-nowrap">Drag / R-F look</span>
                  <span className="text-slate-400">·</span>
                  <span className="whitespace-nowrap">Space bounce</span>
                  <span className="text-slate-400">·</span>
                  <span className="whitespace-nowrap">Esc orbit</span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={blurAndCall(onBounce)}
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto shrink-0 hud-touch-target inline-flex items-center gap-1.5 px-4 py-2.5 sm:px-3.5 sm:py-2 rounded-xl border border-amber-400/70 bg-[#070d1b]/92 hover:bg-amber-500/25 active:scale-95 text-xs sm:text-sm font-semibold text-amber-100 shadow-xl transition cursor-pointer"
            >
              <ArrowUp className="w-4 h-4 text-amber-300" />
              <span>Bounce</span>
            </button>
          </div>
        )}

        {/* Provenance & Lunar Night Notice Line */}
        <div
          data-expanded={moreOpen ? 'true' : 'false'}
          className="surface-compact-extra flex justify-center"
        >
          <p className="pointer-events-auto rounded-lg border border-slate-800/80 bg-[#050811]/90 px-3 py-1 text-caption-2 sm:text-[11px] text-slate-300 text-center leading-snug">
            {isNightMode ? (
              <span className="text-sky-200 mr-1.5">
                Lunar night here: lit by Earthshine — press Apollo 11 light for morning sun.
              </span>
            ) : null}
            {[telemetry?.surfaceNotice ?? baseAttr, craterAttr, mapAttr].filter(Boolean).join(' ')}
          </p>
        </div>
      </div>
    </div>
  );
};
