import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Glasses,
  Headset,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Scan,
  Sun,
  X,
} from 'lucide-react';
import { StarSystemData } from '../data/systems';
import { SurfaceColorMode } from '../three/proceduralTextures';
import { XrCapabilities, XrSessionModeChoice } from '../three/xrSessionController';
import { CameraViewMode } from './OrreryViewport';

interface BottomControlDockProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  onSelectBody: (bodyId: string | null) => void;
  onResetOverview: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  timeScaleDaysPerSec: number;
  eclipseDilatedSpeed?: number | null;
  eclipseAutoSlow?: boolean;
  onToggleEclipseAutoSlow?: () => void;
  onChangeTimeScale: (val: number) => void;
  onResetEpoch: () => void;
  showOrbits: boolean;
  onToggleOrbits: () => void;
  showTrails: boolean;
  onToggleTrails: () => void;
  showLabels: boolean;
  onToggleLabels: () => void;
  showHabitableZone: boolean;
  onToggleHabitableZone: () => void;
  showOrreryDial: boolean;
  onToggleOrreryDial: () => void;
  showEclipticGrid: boolean;
  onToggleEclipticGrid: () => void;
  showGravityWell: boolean;
  onToggleGravityWell: () => void;
  showLagrangePoints: boolean;
  onToggleLagrangePoints: () => void;
  showL4L5Labels: boolean;
  onToggleL4L5Labels: () => void;
  showLagrangeContours: boolean;
  onToggleLagrangeContours: () => void;
  showHillSphere: boolean;
  onToggleHillSphere: () => void;
  showStabilityHeatmap: boolean;
  onToggleStabilityHeatmap: () => void;
  showHeliopause: boolean;
  onToggleHeliopause: () => void;
  parallaxView: boolean;
  onToggleParallaxView: () => void;
  sunIntensity: number;
  onChangeSunIntensity: (val: number) => void;
  ambientLightEnabled: boolean;
  onToggleAmbientLight: () => void;
  dynamicLighting: boolean;
  onToggleDynamicLighting: () => void;
  showVelocityVectors: boolean;
  onToggleVelocityVectors: () => void;
  showRings: boolean;
  onToggleRings: () => void;
  showConstellations: boolean;
  onToggleConstellations: () => void;
  showResonances: boolean;
  onToggleResonances: () => void;
  showSpectralClasses: boolean;
  onToggleSpectralClasses: () => void;
  showRotation: boolean;
  onToggleRotation: () => void;
  surfaceColorMode: SurfaceColorMode;
  onChangeSurfaceColorMode: (mode: SurfaceColorMode) => void;
  cameraViewMode: CameraViewMode;
  onChangeCameraViewMode: (mode: CameraViewMode) => void;
  orbitSnap: boolean;
  onToggleOrbitSnap: () => void;
  focusedMoonName?: string | null;
  xrCapabilities: XrCapabilities;
  xrActiveMode: XrSessionModeChoice | null;
  xrError: string | null;
  onEnterXr: (mode: XrSessionModeChoice) => void;
  onExitXr: () => void;
  onDismissXrError: () => void;
  dockCollapsed: boolean;
  onToggleDockCollapsed: () => void;
}

const CAMERA_VIEW_MODES: Array<{ id: CameraViewMode; label: string }> = [
  { id: 'top-down', label: 'Top-Down' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'system-follow', label: 'System Follow' },
];

const SPEED_PRESETS = [
  { label: '0.05 d/s', value: 0.05 },
  { label: '0.2 d/s', value: 0.2 },
  { label: '1 d/s', value: 1 },
  { label: '10 d/s', value: 10 },
  { label: '60 d/s', value: 60 },
  { label: '1 yr/s', value: 365.25 },
];

// Logarithmic slider mapping: slider [0..100] <-> [0.02 .. 730] days/sec
function speedToSlider(speed: number): number {
  const abs = Math.max(0.02, Math.min(730, Math.abs(speed)));
  return ((Math.log10(abs) - Math.log10(0.02)) / (Math.log10(730) - Math.log10(0.02))) * 100;
}

function sliderToSpeed(sliderVal: number): number {
  const t = Math.max(0, Math.min(100, sliderVal)) / 100;
  const minLog = Math.log10(0.02);
  const maxLog = Math.log10(730);
  return Math.pow(10, minLog + t * (maxLog - minLog));
}

function formatTimeScale(daysPerSec: number): string {
  const sign = daysPerSec < 0 ? '-' : '';
  const abs = Math.abs(daysPerSec);
  if (abs < 1) return `${sign}${abs.toFixed(2)} d/s`;
  if (abs < 10) return `${sign}${abs.toFixed(1)} d/s`;
  if (abs >= 360 && abs <= 370) return `${sign}1.0 yr/s`;
  if (abs > 370) return `${sign}${(abs / 365.25).toFixed(1)} yr/s`;
  return `${sign}${Math.round(abs)} d/s`;
}

export const BottomControlDock: React.FC<BottomControlDockProps> = ({
  system,
  focusedBodyId,
  onSelectBody,
  onResetOverview,
  isPlaying,
  onTogglePlay,
  timeScaleDaysPerSec,
  eclipseDilatedSpeed = null,
  eclipseAutoSlow = true,
  onToggleEclipseAutoSlow,
  onChangeTimeScale,
  onResetEpoch,
  showOrbits,
  onToggleOrbits,
  showTrails,
  onToggleTrails,
  showLabels,
  onToggleLabels,
  showHabitableZone,
  onToggleHabitableZone,
  showOrreryDial,
  onToggleOrreryDial,
  showEclipticGrid,
  onToggleEclipticGrid,
  showGravityWell,
  onToggleGravityWell,
  showLagrangePoints,
  onToggleLagrangePoints,
  showL4L5Labels,
  onToggleL4L5Labels,
  showLagrangeContours,
  onToggleLagrangeContours,
  showHillSphere,
  onToggleHillSphere,
  showStabilityHeatmap,
  onToggleStabilityHeatmap,
  showHeliopause,
  onToggleHeliopause,
  parallaxView,
  onToggleParallaxView,
  sunIntensity,
  onChangeSunIntensity,
  ambientLightEnabled,
  onToggleAmbientLight,
  dynamicLighting,
  onToggleDynamicLighting,
  showVelocityVectors,
  onToggleVelocityVectors,
  showRings,
  onToggleRings,
  showConstellations,
  onToggleConstellations,
  showResonances,
  onToggleResonances,
  showSpectralClasses,
  onToggleSpectralClasses,
  showRotation,
  onToggleRotation,
  surfaceColorMode,
  onChangeSurfaceColorMode,
  cameraViewMode,
  onChangeCameraViewMode,
  orbitSnap,
  onToggleOrbitSnap,
  focusedMoonName = null,
  xrCapabilities,
  xrActiveMode,
  xrError,
  onEnterXr,
  onExitXr,
  onDismissXrError,
  dockCollapsed,
  onToggleDockCollapsed,
}) => {
  const [xrMenuOpen, setXrMenuOpen] = useState(false);

  useEffect(() => {
    if (xrActiveMode !== null || dockCollapsed) {
      setXrMenuOpen(false);
    }
  }, [xrActiveMode, dockCollapsed]);

  const direction = timeScaleDaysPerSec < 0 ? -1 : 1;
  const isSlowMoEngaged = isPlaying && eclipseDilatedSpeed !== null;
  const displayedSpeed = isSlowMoEngaged ? eclipseDilatedSpeed : timeScaleDaysPerSec;
  const absSpeed = Math.abs(timeScaleDaysPerSec);
  const sliderVal = speedToSlider(absSpeed);

  const handleFlipDirection = () => {
    onChangeTimeScale(-timeScaleDaysPerSec);
  };

  const bodies = [system.star, ...system.planets];
  const focusedBody = focusedBodyId ? bodies.find((b) => b.id === focusedBodyId) ?? null : null;
  const xrTargetLabel = focusedMoonName
    ? `${focusedMoonName} Orbit`
    : focusedBody
      ? `${focusedBody.name} Orbit`
      : `${system.shortLabel} Overview`;

  return (
    <div className="pointer-events-none fixed bottom-9 left-1/2 -translate-x-1/2 z-30 w-[min(1260px,96vw)]">
      {xrMenuOpen && !dockCollapsed && (
        <div
          role="dialog"
          aria-label="WebXR Immersive View"
          className="pointer-events-auto ml-auto mb-2 w-[360px] max-w-[92vw] rounded-xl border border-slate-700/90 bg-[#0a0f1c] p-3.5 shadow-2xl space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                <Headset className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>Immersive WebXR View</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Target:{' '}
                <span className="font-medium text-cyan-300">{xrTargetLabel}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setXrMenuOpen(false)}
              aria-label="Close WebXR launcher"
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!xrCapabilities.available}
              onClick={() => onEnterXr('immersive-vr')}
              className={`flex flex-col items-start gap-1 px-3 py-2 rounded-lg border text-left transition-colors whitespace-nowrap ${
                xrCapabilities.available
                  ? 'border-cyan-500/45 bg-cyan-500/12 hover:bg-cyan-500/20 text-slate-100 cursor-pointer'
                  : 'border-slate-800 bg-slate-900/50 text-slate-500 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Glasses className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span>Enter VR</span>
              </div>
              <span
                className={`text-[10px] font-mono-tabular ${
                  xrCapabilities.vrSupported ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                {xrCapabilities.vrSupported ? 'Ready' : 'No headset detected'}
              </span>
            </button>

            <button
              type="button"
              disabled={!xrCapabilities.available}
              onClick={() => onEnterXr('immersive-ar')}
              className={`flex flex-col items-start gap-1 px-3 py-2 rounded-lg border text-left transition-colors whitespace-nowrap ${
                xrCapabilities.available
                  ? 'border-sky-500/45 bg-sky-500/12 hover:bg-sky-500/20 text-slate-100 cursor-pointer'
                  : 'border-slate-800 bg-slate-900/50 text-slate-500 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Scan className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span>Enter AR</span>
              </div>
              <span
                className={`text-[10px] font-mono-tabular ${
                  xrCapabilities.arSupported ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                {xrCapabilities.arSupported ? 'Passthrough Ready' : 'Not detected'}
              </span>
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-400">
            Point controller rays and pull triggers to focus planets or moons; use thumbsticks to orbit, dolly, and pan.
          </p>

          {(xrError || (!xrCapabilities.vrSupported && !xrCapabilities.arSupported && xrCapabilities.reason)) && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              <span>{xrError ?? xrCapabilities.reason}</span>
              {xrError && (
                <button
                  type="button"
                  onClick={onDismissXrError}
                  aria-label="Dismiss WebXR message"
                  className="text-amber-300 hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="overflow-hidden">
      <div
        className={`pb-2 transition-transform duration-300 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
      {/* Collapse / Expand Tab */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onToggleDockCollapsed}
          className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-lg border border-b-0 border-slate-800/90 bg-[#0a0f1c]/95 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-cyan-400" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              <span>Hide Controls</span>
            </>
          )}
        </button>
      </div>

      {/* Main Dock Container */}
      <div className="pointer-events-auto rounded-xl border border-slate-800/90 bg-[#0a0f1c]/95 px-3.5 py-2.5 shadow-2xl space-y-2">
        {/* Row 1: Body Quick-Focus Strip + Camera View Selector */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto orrery-scroll pb-0.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={onResetOverview}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                focusedBodyId === null
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/50'
                  : 'bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-slate-700 hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Overview</span>
            </button>

            <div className="w-px h-4 bg-slate-800 shrink-0 mx-0.5" />

            {bodies.map((body) => {
              const active = focusedBodyId === body.id;
              return (
                <button
                  key={body.id}
                  type="button"
                  onClick={() => onSelectBody(body.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/60'
                      : 'bg-slate-900/70 text-slate-300 border border-slate-800/80 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: body.swatchColor }}
                  />
                  <span>{body.name.replace('TRAPPIST-1 ', 'T1-').replace('Kepler-186 ', 'K186-').replace('55 Cancri ', '55 Cnc ')}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden sm:block w-px h-5 bg-slate-800 shrink-0" />

          {/* Camera Perspective Selector & Orbit Snap Lock */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              role="group"
              aria-label="Camera perspective"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              {CAMERA_VIEW_MODES.map((mode) => {
                const active = cameraViewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onChangeCameraViewMode(mode.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                        : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleOrbitSnap}
              aria-pressed={orbitSnap}
              title="Lock camera distance relative to focused body's semi-major axis (.)"
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                orbitSnap
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : 'bg-[#070b14] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Lock className={`w-3 h-3 shrink-0 ${orbitSnap ? 'text-cyan-300' : 'text-slate-500'}`} />
              <span>Orbit Snap</span>
              <span className={`font-mono-tabular ${orbitSnap ? 'text-cyan-300' : 'text-slate-500'}`}>
                {orbitSnap ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (xrActiveMode) {
                  onExitXr();
                } else {
                  setXrMenuOpen((open) => !open);
                }
              }}
              aria-pressed={xrActiveMode !== null || xrMenuOpen}
              aria-expanded={xrActiveMode === null ? xrMenuOpen : undefined}
              title={
                xrActiveMode
                  ? `Exit ${xrActiveMode === 'immersive-ar' ? 'AR' : 'VR'} WebXR session`
                  : 'Launch immersive Three.js WebXR VR or AR session'
              }
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                xrActiveMode
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : xrMenuOpen
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                    : 'bg-[#070b14] border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <Headset
                className={`w-3.5 h-3.5 shrink-0 ${
                  xrActiveMode
                    ? 'text-emerald-300'
                    : xrMenuOpen || xrCapabilities.vrSupported || xrCapabilities.arSupported
                      ? 'text-cyan-300'
                      : 'text-slate-400'
                }`}
              />
              <span>
                {xrActiveMode === 'immersive-ar'
                  ? 'Exit AR'
                  : xrActiveMode === 'immersive-vr'
                    ? 'Exit VR'
                    : 'VR / AR'}
              </span>
            </button>
          </div>
        </div>

        {/* Row 2: Time-Scale Playback & Layer Visibility Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5 border-t border-slate-800/80">
          {/* Playback & Speed Group */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onTogglePlay}
              title={isPlaying ? 'Pause simulation (Space)' : 'Play simulation (Space)'}
              className="flex items-center justify-center w-8 h-8 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-medium transition-colors shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={handleFlipDirection}
              title="Reverse time direction (R)"
              className={`px-2 py-1 rounded-md text-[11px] font-mono-tabular border transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                direction < 0
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {direction < 0 ? 'REV' : 'FWD'}
            </button>

            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={sliderVal}
                aria-label="Simulation time scale"
                onChange={(e) => {
                  const nextMag = sliderToSpeed(Number(e.target.value));
                  onChangeTimeScale(nextMag * direction);
                }}
                className="orrery-slider w-24 sm:w-32"
              />
              <span
                title={
                  isSlowMoEngaged
                    ? `Eclipse Slow-Mo active (nominal rate ${formatTimeScale(timeScaleDaysPerSec)} resumes after egress)`
                    : undefined
                }
                className={`font-mono-tabular text-xs font-medium min-w-[68px] text-right whitespace-nowrap transition-colors ${
                  isSlowMoEngaged
                    ? 'text-amber-300'
                    : isPlaying && absSpeed > 500
                      ? 'text-fuchsia-300'
                      : 'text-cyan-300'
                }`}
              >
                {isPlaying ? formatTimeScale(displayedSpeed) : 'Paused'}
              </span>
              {isSlowMoEngaged && (
                <span className="font-mono-tabular text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 whitespace-nowrap shrink-0">
                  Slow-Mo
                </span>
              )}
            </div>

            <div className="hidden md:flex items-center gap-1 pl-1">
              {SPEED_PRESETS.map((preset) => {
                const isSelected = Math.abs(absSpeed - preset.value) / preset.value < 0.08;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangeTimeScale(preset.value * direction)}
                    className={`px-2 py-1 rounded text-[11px] font-mono-tabular transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onResetEpoch}
              title="Reset orbital epoch (0)"
              className="p-1.5 rounded-md border border-slate-800 bg-slate-900/90 text-slate-400 hover:text-white hover:border-slate-700 transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Layer Visibility Toggles */}
          <div className="flex flex-wrap items-center gap-1">
            {[
              { label: 'Orbits', shortcut: 'O', active: showOrbits, toggle: onToggleOrbits },
              { label: 'Trails', shortcut: 'T', active: showTrails, toggle: onToggleTrails },
              { label: 'Labels', shortcut: 'L', active: showLabels, toggle: onToggleLabels },
              { label: 'HZ Band', shortcut: 'Z', active: showHabitableZone, toggle: onToggleHabitableZone },
              { label: 'Dial', shortcut: 'D', active: showOrreryDial, toggle: onToggleOrreryDial },
              { label: 'Ecliptic Grid', shortcut: 'E', active: showEclipticGrid, toggle: onToggleEclipticGrid },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                aria-pressed={item.active}
                onClick={item.toggle}
                title={`Toggle ${item.label} (${item.shortcut})`}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  item.active
                    ? 'bg-slate-800 border-slate-600 text-slate-100'
                    : 'bg-slate-900/60 border-slate-800/80 text-slate-500 hover:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 3: Global Scene Lighting, Surface Albedo Mapping & Analytical Overlays */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <label
              htmlFor="sun-intensity-slider"
              className="flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap shrink-0"
            >
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>Sun</span>
              <input
                id="sun-intensity-slider"
                type="range"
                min={0}
                max={2.5}
                step={0.05}
                value={sunIntensity}
                aria-label="Sun light intensity"
                onChange={(e) => onChangeSunIntensity(Number(e.target.value))}
                className="orrery-slider w-14 sm:w-16"
              />
              <span className="font-mono-tabular text-xs font-medium text-amber-300 w-9 text-right whitespace-nowrap">
                {Math.round(sunIntensity * 100)}%
              </span>
            </label>

            <div className="hidden sm:block w-px h-3.5 bg-slate-800 shrink-0" />

            <div
              role="group"
              aria-label="Planetary surface color mode"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              <button
                type="button"
                onClick={() => onChangeSurfaceColorMode('true-color')}
                aria-pressed={surfaceColorMode === 'true-color'}
                title="Render planets in natural True Surface Color (M)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                  surfaceColorMode === 'true-color'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                True Surface Color
              </button>
              <button
                type="button"
                onClick={() => onChangeSurfaceColorMode('false-albedo')}
                aria-pressed={surfaceColorMode === 'false-albedo'}
                title="Switch to False Color Albedo Mapping to highlight geological surface features (M)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                  surfaceColorMode === 'false-albedo'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                False Color Albedo Mapping
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={onToggleGravityWell}
              aria-pressed={showGravityWell}
              title="Toggle 3D spacetime curvature gravity wells around massive bodies (F)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                showGravityWell
                  ? 'bg-violet-500/20 border-violet-400/60 text-violet-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Gravity Well</span>
              <span
                className={`font-mono-tabular ${
                  showGravityWell ? 'text-violet-300' : 'text-slate-500'
                }`}
              >
                {showGravityWell ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleHillSphere}
              aria-pressed={showHillSphere}
              title="Toggle Hill sphere, Roche lobe & SOI boundaries; hover any body to measure capacity & radii (K)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                showHillSphere
                  ? 'bg-indigo-500/20 border-indigo-400/55 text-indigo-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Hill Sphere</span>
              <span
                className={`font-mono-tabular ${
                  showHillSphere ? 'text-indigo-300' : 'text-slate-500'
                }`}
              >
                {showHillSphere ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleStabilityHeatmap}
              aria-pressed={showStabilityHeatmap}
              title="Toggle Hill sphere gravitational stability heatmap gradient (cool blue stable basin to pulsed-red Roche limit) (,)"
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                showStabilityHeatmap
                  ? showHillSphere
                    ? 'bg-sky-500/18 border-sky-400/60 text-sky-100'
                    : 'bg-sky-500/8 border-sky-500/35 text-sky-300/80'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span
                aria-hidden="true"
                className="w-2.5 h-1.5 rounded-sm shrink-0"
                style={{
                  background: 'linear-gradient(90deg, #2563eb 0%, #38bdf8 45%, #ef4444 100%)',
                }}
              />
              <span>Stability Heatmap</span>
              <span
                className={`font-mono-tabular ${
                  showStabilityHeatmap
                    ? showHillSphere
                      ? 'text-sky-300'
                      : 'text-sky-400/70'
                    : 'text-slate-500'
                }`}
              >
                {showStabilityHeatmap ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleHeliopause}
              aria-pressed={showHeliopause}
              title="Toggle heliopause & termination shock spherical boundary (B)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                showHeliopause
                  ? 'bg-sky-500/15 border-sky-400/55 text-sky-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Heliopause</span>
              <span
                className={`font-mono-tabular ${
                  showHeliopause ? 'text-sky-300' : 'text-slate-500'
                }`}
              >
                {showHeliopause ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleLagrangePoints}
              aria-pressed={showLagrangePoints}
              title="Toggle L1–L5 Lagrange gravitational stability points (G)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                showLagrangePoints
                  ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>L1–L5 Points</span>
              <span
                className={`font-mono-tabular ${
                  showLagrangePoints ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {showLagrangePoints ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleL4L5Labels}
              aria-pressed={showL4L5Labels}
              title="Independently toggle persistent camera-facing L4 & L5 Trojan labels"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                showL4L5Labels
                  ? showLagrangePoints
                    ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-200'
                    : 'bg-emerald-500/8 border-emerald-500/30 text-emerald-300/75'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>L4/L5 Labels</span>
              <span
                className={`font-mono-tabular ${
                  showL4L5Labels
                    ? showLagrangePoints
                      ? 'text-emerald-300'
                      : 'text-emerald-400/70'
                    : 'text-slate-500'
                }`}
              >
                {showL4L5Labels ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleLagrangeContours}
              aria-pressed={showLagrangeContours}
              title="Toggle dynamic L1–L5 Lagrange stability contour plots around gas giants & host star (J)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/60 ${
                showLagrangeContours
                  ? 'bg-teal-500/20 border-teal-400/60 text-teal-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>L1–L5 Contours</span>
              <span
                className={`font-mono-tabular ${
                  showLagrangeContours ? 'text-teal-300' : 'text-slate-500'
                }`}
              >
                {showLagrangeContours ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleParallaxView}
              aria-pressed={parallaxView}
              title="Toggle stellar parallax displacement visualization (P)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                parallaxView
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Parallax View</span>
              <span
                className={`font-mono-tabular ${
                  parallaxView ? 'text-cyan-300' : 'text-slate-500'
                }`}
              >
                {parallaxView ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleVelocityVectors}
              aria-pressed={showVelocityVectors}
              title="Toggle visible velocity vector arrow & trailing lines for the focused planetary body (W)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                showVelocityVectors
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Velocity Vectors</span>
              <span
                className={`font-mono-tabular ${
                  showVelocityVectors ? 'text-emerald-300' : 'text-slate-500'
                }`}
              >
                {showVelocityVectors ? 'On' : 'Off'}
              </span>
            </button>

            {onToggleEclipseAutoSlow && (
              <button
                type="button"
                onClick={onToggleEclipseAutoSlow}
                aria-pressed={eclipseAutoSlow}
                title="Automatically slow playback during live solar or lunar eclipses on the focused planet"
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                  eclipseAutoSlow
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                    : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Eclipse Slow-Mo</span>
                <span
                  className={`font-mono-tabular ${
                    eclipseAutoSlow ? 'text-amber-300' : 'text-slate-500'
                  }`}
                >
                  {eclipseAutoSlow ? 'On' : 'Off'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleDynamicLighting}
              aria-pressed={dynamicLighting}
              title="Toggle ray-traced planetary, ring & moon eclipse shadows (Y)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                dynamicLighting
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Dynamic Lighting</span>
              <span
                className={`font-mono-tabular ${
                  dynamicLighting ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {dynamicLighting ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleAmbientLight}
              aria-pressed={ambientLightEnabled}
              title="Toggle ambient starlight fill on planet night sides (A)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                ambientLightEnabled
                  ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Ambient Starlight</span>
              <span
                className={`font-mono-tabular ${
                  ambientLightEnabled ? 'text-cyan-300' : 'text-slate-500'
                }`}
              >
                {ambientLightEnabled ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleRings}
              aria-pressed={showRings}
              title="Toggle procedural 3D ring systems for gas & ice giants (I)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                showRings
                  ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Show Rings</span>
              <span
                className={`font-mono-tabular ${
                  showRings ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {showRings ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleConstellations}
              aria-pressed={showConstellations}
              title="Toggle celestial sphere zodiac constellations background mapping (U)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                showConstellations
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Show Constellations</span>
              <span
                className={`font-mono-tabular ${
                  showConstellations ? 'text-sky-300' : 'text-slate-500'
                }`}
              >
                {showConstellations ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleResonances}
              aria-pressed={showResonances}
              title="Toggle orbital resonance synchronization beams & conjunction indicators (X)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                showResonances
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Resonances</span>
              <span
                className={`font-mono-tabular ${
                  showResonances ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                {showResonances ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleSpectralClasses}
              aria-pressed={showSpectralClasses}
              title="Toggle color-coded spectral classification halos around stars (Q)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400/60 ${
                showSpectralClasses
                  ? 'bg-yellow-500/20 border-yellow-400/60 text-yellow-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Show Spectral Classes</span>
              <span
                className={`font-mono-tabular ${
                  showSpectralClasses ? 'text-yellow-300' : 'text-slate-500'
                }`}
              >
                {showSpectralClasses ? 'On' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleRotation}
              aria-pressed={showRotation}
              title="Toggle 3D sidereal rotation & day/night terminator cycle visualizer (;)"
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                showRotation
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : 'bg-slate-900/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Show Rotation</span>
              <span
                className={`font-mono-tabular ${
                  showRotation ? 'text-cyan-300' : 'text-slate-500'
                }`}
              >
                {showRotation ? 'On' : 'Off'}
              </span>
            </button>
          </div>
        </div>
      </div>
      </div>
      </div>
    </div>
  );
};
