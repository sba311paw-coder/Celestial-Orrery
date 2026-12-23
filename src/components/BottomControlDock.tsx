import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Gauge,
  Glasses,
  Link2,
  Navigation,
  Palette,
  Pause,
  QrCode,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { FastTravelTransitState } from '../data/fastTravel';
import { DockMenuBar } from './DockMenuBar';
import { DockMenuPanel } from './DockMenuPanel';
import {
  CAMERA_EASING_PRESETS,
  computeCriticalSpringDamping,
  computeSpringDerivedMetrics,
  getCameraEasingPreset,
  MAX_CAMERA_SPRING_DAMPING,
  MAX_CAMERA_SPRING_STIFFNESS,
  MIN_CAMERA_SPRING_DAMPING,
  MIN_CAMERA_SPRING_STIFFNESS,
  resolveCameraSpringParams,
  sampleCameraEasingSparkline,
} from '../data/cameraEasing';
import {
  computeDockVisualTransform,
  createDockSpringState,
  DockSpringState,
  stepDockSpring,
} from '../data/dockSpring';
import { prefersReducedMotionMedia } from '../data/overlayTransition';
import { formatLightYears } from '../data/starClusterCatalog';
import { HabitabilityTier } from '../data/habitability';
import {
  clearSystemOrbitColors,
  countCustomizedOrbitsInSystem,
  generateHighContrastSystemOrbitColors,
  hasCustomOrbitColor,
  ORBIT_COLOR_SWATCHES,
  ORBIT_TRAIL_FADE_PRESETS,
  resolveOrbitColorHex,
} from '../data/orbitAppearance';
import {
  computeSpectralStarGlowPalette,
  DEFAULT_STAR_GLOW_INTENSITY,
  MAX_STAR_GLOW_INTENSITY,
  MIN_STAR_GLOW_INTENSITY,
} from '../data/starGlow';
import {
  DEFAULT_AMBIENT_LIGHT_INTENSITY,
  DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY,
  LIGHTING_ENVIRONMENT_PRESETS,
  MAX_AMBIENT_LIGHT_INTENSITY,
  MAX_DIRECTIONAL_SUNLIGHT_INTENSITY,
  MIN_AMBIENT_LIGHT_INTENSITY,
  MIN_DIRECTIONAL_SUNLIGHT_INTENSITY,
} from '../data/lightingEnvironment';
import { computeLuminosityClassOpticalProfile } from '../data/stellarBloomOptics';
import { StarSystemData } from '../data/systems';
import {
  AR_SCALE_PRESETS,
  getArScalePreset,
  getXrPlatformLabel,
  WebXrStatusSnapshot,
} from '../three/webXrController';
import {
  getVrEnvironmentPreset,
  VR_ENVIRONMENT_PRESETS,
  VrEnvironmentId,
} from '../data/vrEnvironments';
import {
  buildActivePlanetOrbitColorTooltipSpec,
  buildLightingPresetTooltipSpec,
  buildOrbitSwatchTooltipSpec,
  buildStarGlowTooltipSpec,
} from '../data/colorTooltips';
import {
  buildSystemOrbitSpeedPresets,
  findMatchingOrbitSpeedPreset,
  ORBIT_SPEED_PRESETS,
  OrbitSpeedPreset,
} from '../data/orbitSpeedPresets';
import {
  BooleanDisplaySettingKey,
  OrreryDisplaySettings,
} from '../types/displaySettings';
import { ColorTooltip } from './ColorTooltip';
import { CameraViewMode } from './OrreryViewport';
import {
  formatSpacecraftSlowChipText,
  type SpacecraftSpeedOverride,
} from '../three/spacecraftPicking';

interface BottomControlDockProps {
  system: StarSystemData;
  systems: StarSystemData[];
  focusedBodyId: string | null;
  onSelectBody: (bodyId: string | null) => void;
  onFastTravel: (systemId: string, planetId: string | null) => void;
  fastTravelTransit: FastTravelTransitState | null;
  onResetOverview: () => void;
  onFocusSun?: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  timeScaleDaysPerSec: number;
  effectiveTimeScale?: number;
  isTimeScaleTransitioning?: boolean;
  onChangeTimeScale: (val: number) => void;
  onResetEpoch: () => void;
  formattedEpoch?: string;
  onJumpToDate?: (dateStr: string) => void;
  displaySettings: OrreryDisplaySettings;
  onToggleSetting: (key: BooleanDisplaySettingKey) => void;
  onUpdateSettings: (patch: Partial<OrreryDisplaySettings>) => void;
  cameraViewMode: CameraViewMode;
  onChangeCameraViewMode: (mode: CameraViewMode) => void;
  orbitSnap?: boolean;
  onToggleOrbitSnap?: () => void;
  autoAnimateTransitions?: boolean;
  onToggleAutoAnimateTransitions?: () => void;
  eclipseAutoSlow?: boolean;
  onToggleEclipseAutoSlow?: () => void;
  eclipseDilatedSpeed?: number | null;
  spacecraftSpeedOverride?: SpacecraftSpeedOverride | null;
  onRestoreSpacecraftSpeed?: () => void;
  discoveryMode?: boolean;
  discoveryMatchIds?: Record<string, HabitabilityTier>;
  dockCollapsed: boolean;
  onToggleDockCollapsed: () => void;
  webXrStatus: WebXrStatusSnapshot;
  onToggleVrMode: () => void;
  onToggleArMode: () => void;
  onLaunchUsdzAr: () => void;
  usdzExporting?: boolean;
  onDismissVrNotice: () => void;
  onOpenXrGuide?: () => void;
  onCopyOrbitPathUrl?: () => Promise<boolean>;
  onOpenOrbitPathShareQr?: () => void;
  customBodiesOpen?: boolean;
  customBodiesCount?: number;
  onToggleCustomBodies?: () => void;
  usingHorizonsPositions?: boolean;
  horizonsRangeLabel?: string;
  menuBarOnly?: boolean;
  isPhone?: boolean;
  dockWrapMeasureRef?: React.RefObject<HTMLDivElement | null>;
  dockTabMeasureRef?: React.RefObject<HTMLDivElement | null>;
}


const DockScrollRow: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [fadeState, setFadeState] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });

  const syncFade = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const overflow = el.scrollWidth - el.clientWidth > 2;
    const left = overflow && el.scrollLeft > 4;
    const right = overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setFadeState((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useLayoutEffect(() => {
    syncFade();
    const el = rowRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncFade());
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncFade, children]);

  const maskImage =
    fadeState.left && fadeState.right
      ? 'linear-gradient(to right, transparent 0, #000 18px, #000 calc(100% - 18px), transparent 100%)'
      : fadeState.right
        ? 'linear-gradient(to right, #000 0, #000 calc(100% - 18px), transparent 100%)'
        : fadeState.left
          ? 'linear-gradient(to right, transparent 0, #000 18px, #000 100%)'
          : undefined;

  const scrollByPage = (direction: -1 | 1) => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction * Math.max(120, el.clientWidth),
      behavior: 'smooth',
    });
  };

  return (
    <div className="relative flex items-center min-w-0 w-full sm:w-auto">
      {fadeState.left && (
        <button
          type="button"
          onClick={() => scrollByPage(-1)}
          aria-label="Scroll left"
          className="hud-touch-target hidden phone:inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 rounded-md border border-slate-700/80 bg-[#070b14]/95 text-cyan-300 hover:text-white hover:border-cyan-400/60 transition-colors cursor-pointer mr-1"
        >
          <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
      )}
      <div
        ref={rowRef}
        onScroll={syncFade}
        style={maskImage ? { maskImage, WebkitMaskImage: maskImage } : undefined}
        className={`${className} orrery-scroll-visible min-w-0 flex-1 sm:flex-initial`}
      >
        {children}
      </div>
      {fadeState.right && (
        <button
          type="button"
          onClick={() => scrollByPage(1)}
          aria-label="Scroll right"
          className="hud-touch-target hidden phone:inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 rounded-md border border-slate-700/80 bg-[#070b14]/95 text-cyan-300 hover:text-white hover:border-cyan-400/60 transition-colors cursor-pointer ml-1"
        >
          <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export const BottomControlDock: React.FC<BottomControlDockProps> = ({
  system,
  systems,
  focusedBodyId,
  onSelectBody,
  onFastTravel,
  fastTravelTransit,
  onResetOverview,
  onFocusSun,
  isPlaying,
  onTogglePlay,
  timeScaleDaysPerSec,
  effectiveTimeScale,
  isTimeScaleTransitioning = false,
  onChangeTimeScale,
  onResetEpoch,
  formattedEpoch = '',
  onJumpToDate,
  displaySettings,
  onToggleSetting,
  onUpdateSettings,
  cameraViewMode,
  onChangeCameraViewMode,
  orbitSnap = false,
  onToggleOrbitSnap,
  autoAnimateTransitions = false,
  onToggleAutoAnimateTransitions,
  eclipseAutoSlow = false,
  onToggleEclipseAutoSlow,
  eclipseDilatedSpeed = null,
  spacecraftSpeedOverride = null,
  onRestoreSpacecraftSpeed,
  discoveryMode = false,
  discoveryMatchIds,
  dockCollapsed,
  onToggleDockCollapsed,
  webXrStatus,
  onToggleVrMode,
  onToggleArMode,
  onLaunchUsdzAr,
  usdzExporting = false,
  onDismissVrNotice,
  onOpenXrGuide,
  onCopyOrbitPathUrl,
  onOpenOrbitPathShareQr,
  customBodiesOpen = false,
  customBodiesCount = 0,
  onToggleCustomBodies,
  usingHorizonsPositions = false,
  horizonsRangeLabel = '2026-01-01 – 2029-01-01',
  menuBarOnly = false,
  isPhone = false,
  dockWrapMeasureRef,
  dockTabMeasureRef,
}) => {
  const [goToMenuOpen, setGoToMenuOpen] = useState(false);
  const timeBtnRef = useRef<HTMLButtonElement | null>(null);
  const viewBtnRef = useRef<HTMLButtonElement | null>(null);
  const layersBtnRef = useRef<HTMLButtonElement | null>(null);

  const [orbitColorsOpen, setOrbitColorsOpen] = useState(false);
  const [orbitPathCopied, setOrbitPathCopied] = useState(false);
  const orbitPathCopyTimerRef = useRef<number | null>(null);

  const [vrEnvOpen, setVrEnvOpen] = useState(false);
  const vrEnvPopoverRef = useRef<HTMLDivElement | null>(null);

  const [arHubOpen, setArHubOpen] = useState(false);
  const arHubPopoverRef = useRef<HTMLDivElement | null>(null);

  const [speedPresetsOpen, setSpeedPresetsOpen] = useState(false);
  const speedPresetsPopoverRef = useRef<HTMLDivElement | null>(null);

  const [lightingFineTuneOpen, setLightingFineTuneOpen] = useState(false);
  const lightingFineTunePopoverRef = useRef<HTMLDivElement | null>(null);
  const lightingFineTuneBtnRef = useRef<HTMLButtonElement | null>(null);

  const [cameraSpringOpen, setCameraSpringOpen] = useState(false);
  const cameraSpringPopoverRef = useRef<HTMLDivElement | null>(null);

  const closeTimeSubPanel = useCallback(
    (setter: React.Dispatch<React.SetStateAction<boolean>>, restoreFocus = true) => {
      setter(false);
      if (restoreFocus && typeof window !== 'undefined') {
        window.requestAnimationFrame(() => timeBtnRef.current?.focus());
      }
    },
    []
  );

  const closeViewSubPanel = useCallback(
    (setter: React.Dispatch<React.SetStateAction<boolean>>, restoreFocus = true) => {
      setter(false);
      if (restoreFocus && typeof window !== 'undefined') {
        window.requestAnimationFrame(() => viewBtnRef.current?.focus());
      }
    },
    []
  );

  const closeLayersSubPanel = useCallback(
    (setter: React.Dispatch<React.SetStateAction<boolean>>, restoreFocus = true) => {
      setter(false);
      if (restoreFocus && typeof window !== 'undefined') {
        window.requestAnimationFrame(() => layersBtnRef.current?.focus());
      }
    },
    []
  );

  const dockClipRef = useRef<HTMLDivElement | null>(null);
  const dockSpringWrapRef = useRef<HTMLDivElement | null>(null);
  const dockTabRowRef = useRef<HTMLDivElement | null>(null);
  const dockPanelRef = useRef<HTMLDivElement | null>(null);
  const dockChevronRef = useRef<SVGSVGElement | null>(null);
  const dockSpringStateRef = useRef<DockSpringState>(createDockSpringState(dockCollapsed));
  const dockCollapsedRef = useRef<boolean>(dockCollapsed);
  const dockReducedMotionRef = useRef<boolean>(prefersReducedMotionMedia());
  dockCollapsedRef.current = dockCollapsed;

  // Keep Headset (Smooth / Full) at the end of dock line 1 whenever the open dock fits
  // in two clean lines (>= 1180 px panel width); fall back to the end of line 2 on narrow widths.
  const [headsetFitsLine1, setHeadsetFitsLine1] = useState(true);
  useLayoutEffect(() => {
    if (isPhone || menuBarOnly) return;
    const panelEl = dockPanelRef.current;
    const update = (width: number) => {
      if (width > 0) {
        setHeadsetFitsLine1(width >= 1180);
      }
    };
    update(panelEl?.clientWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1440));
    if (!panelEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? panelEl.clientWidth;
      update(w);
    });
    ro.observe(panelEl);
    return () => ro.disconnect();
  }, [isPhone, menuBarOnly, dockCollapsed]);

  const headsetQualityControl = (
    <div
      role="group"
      aria-label="Headset quality setting"
      className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
    >
      <span className="px-1 text-[10px] font-medium text-slate-500 whitespace-nowrap select-none">
        Headset:
      </span>
      <button
        type="button"
        onClick={() => onUpdateSettings({ headsetQuality: 'smooth' })}
        aria-pressed={displaySettings.headsetQuality === 'smooth'}
        title="Smooth headset mode: hides heavy optional overlays and caps planet & sky textures to 2048 px while in VR/AR"
        className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
          displaySettings.headsetQuality === 'smooth'
            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/55'
            : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
        }`}
      >
        Smooth
      </button>
      <button
        type="button"
        onClick={() => onUpdateSettings({ headsetQuality: 'full' })}
        aria-pressed={displaySettings.headsetQuality === 'full'}
        title="Full headset mode: keeps all overlays and full desktop texture resolution in VR/AR"
        className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
          displaySettings.headsetQuality === 'full'
            ? 'bg-violet-500/20 text-violet-200 border border-violet-400/55'
            : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
        }`}
      >
        Full
      </button>
    </div>
  );

  const applyDockSpringVisuals = useCallback((state: DockSpringState) => {
    const springEl = dockSpringWrapRef.current;
    const tabEl = dockTabRowRef.current;
    const panelEl = dockPanelRef.current;
    const clipEl = dockClipRef.current;
    const chevronEl = dockChevronRef.current;
    if (!springEl || !tabEl || !panelEl || !clipEl) return;
    const tabHeight = tabEl.offsetHeight;

    // Once fully collapsed and settled, remove the panel from layout so the tab sits
    // flush above the events bar even if Reduce Motion disables transforms.
    if (state.settled && state.position <= 0.005) {
      panelEl.style.display = 'none';
      panelEl.style.visibility = 'hidden';
      panelEl.style.opacity = '0';
      springEl.style.transform = 'translate3d(0, 0px, 0)';
      clipEl.style.clipPath = '';
      if (chevronEl) {
        chevronEl.style.transform = 'rotate(0deg)';
      }
      return;
    }

    // Ensure panel is in layout before measuring total expanded height
    if (panelEl.style.display === 'none') {
      panelEl.style.display = '';
    }

    const totalHeight = springEl.offsetHeight;
    const collapsedOffsetPx = Math.max(0, totalHeight - tabHeight);

    if (collapsedOffsetPx <= 0) {
      if (chevronEl) {
        chevronEl.style.transform = `rotate(${state.position >= 0.5 ? 180 : 0}deg)`;
      }
      return;
    }

    const visual = computeDockVisualTransform(
      state.position,
      collapsedOffsetPx,
      state.settled
    );

    springEl.style.transform = `translate3d(0, ${visual.translateYPx.toFixed(2)}px, 0)`;
    panelEl.style.transform = `scale(${visual.panelScale.toFixed(4)})`;
    panelEl.style.opacity = visual.panelOpacity.toFixed(3);
    panelEl.style.visibility = visual.panelHidden ? 'hidden' : 'visible';
    clipEl.style.clipPath = visual.clipActive ? 'inset(-28px -32px 0px -32px)' : '';

    if (chevronEl) {
      chevronEl.style.transform = `rotate(${visual.chevronDeg.toFixed(1)}deg)`;
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotionPref = () => {
      dockReducedMotionRef.current = mq.matches;
      if (mq.matches) {
        dockSpringStateRef.current = stepDockSpring(
          dockSpringStateRef.current,
          dockCollapsedRef.current,
          0,
          true
        );
        applyDockSpringVisuals(dockSpringStateRef.current);
      }
    };
    syncMotionPref();
    mq.addEventListener('change', syncMotionPref);
    return () => mq.removeEventListener('change', syncMotionPref);
  }, [applyDockSpringVisuals]);

  useLayoutEffect(() => {
    applyDockSpringVisuals(dockSpringStateRef.current);
  }, [applyDockSpringVisuals]);

  useEffect(() => {
    const springEl = dockSpringWrapRef.current;
    const tabEl = dockTabRowRef.current;
    const panelEl = dockPanelRef.current;
    const reapply = () => applyDockSpringVisuals(dockSpringStateRef.current);

    let observer: ResizeObserver | null = null;
    if (springEl && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(reapply);
      observer.observe(springEl);
      if (tabEl) observer.observe(tabEl);
      if (panelEl) observer.observe(panelEl);
    }

    let orientRaf = 0;
    const onOrientationChange = () => {
      reapply();
      if (orientRaf) window.cancelAnimationFrame(orientRaf);
      orientRaf = window.requestAnimationFrame(() => {
        reapply();
        orientRaf = 0;
      });
    };
    window.addEventListener('orientationchange', onOrientationChange);
    return () => {
      observer?.disconnect();
      window.removeEventListener('orientationchange', onOrientationChange);
      if (orientRaf) window.cancelAnimationFrame(orientRaf);
    };
  }, [applyDockSpringVisuals]);

  useEffect(() => {
    if (dockReducedMotionRef.current) {
      dockSpringStateRef.current = stepDockSpring(
        dockSpringStateRef.current,
        dockCollapsed,
        0,
        true
      );
      applyDockSpringVisuals(dockSpringStateRef.current);
      return;
    }

    const target: 0 | 1 = dockCollapsed ? 0 : 1;
    if (dockSpringStateRef.current.settled && dockSpringStateRef.current.target === target) {
      applyDockSpringVisuals(dockSpringStateRef.current);
      return;
    }

    if (dockSpringStateRef.current.settled) {
      dockSpringStateRef.current = {
        ...dockSpringStateRef.current,
        target,
        settled: false,
      };
      applyDockSpringVisuals(dockSpringStateRef.current);
    }

    let rafId = 0;
    let lastTime = performance.now();
    const tick = (now: number) => {
      const dtSec = Math.max(0, (now - lastTime) / 1000);
      lastTime = now;
      const next = stepDockSpring(
        dockSpringStateRef.current,
        dockCollapsedRef.current,
        dtSec,
        dockReducedMotionRef.current
      );
      dockSpringStateRef.current = next;
      applyDockSpringVisuals(next);
      if (!next.settled) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [dockCollapsed, applyDockSpringVisuals]);

  useEffect(() => {
    if (dockCollapsed) {
      setOrbitColorsOpen(false);
      setVrEnvOpen(false);
      setArHubOpen(false);
      setSpeedPresetsOpen(false);
      setLightingFineTuneOpen(false);
      setCameraSpringOpen(false);
    }
  }, [dockCollapsed]);

  useEffect(() => {
    if (!lightingFineTuneOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !lightingFineTunePopoverRef.current?.contains(target) &&
        !lightingFineTuneBtnRef.current?.contains(target)
      ) {
        setLightingFineTuneOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightingFineTuneOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [lightingFineTuneOpen]);

  const {
    fadeOrbit,
    trailFadeStrength,
    trailLengthFraction,
    depthFadeTrails,
    orbitColors,
    sunIntensity,
    ambientLightIntensity,
    directionalSunlightIntensity,
    starGlowIntensity,
    showBloomLensFlares,
    lightingEnvironment,
    ambientLightEnabled,
    dynamicLighting,
    galaxyView,
    surfaceColorMode,
    surfaceMaterialSource,
    vrEnvironment,
    vrEnvironmentDesktopPreview,
    arScalePreset,
    arHitTestPlacement,
    cameraEasingCurve,
    cameraSpringStiffness,
    cameraSpringDamping,
    showTrajectoryParticles,
    skyBackgroundMode,
    starsMode,
    headsetQuality,
  } = displaySettings;

  const activeEasingPreset = getCameraEasingPreset(cameraEasingCurve);
  const isCameraSpringCustomized =
    cameraSpringStiffness !== null || cameraSpringDamping !== null;
  const effectiveCameraSpring = useMemo(
    () =>
      resolveCameraSpringParams(
        cameraEasingCurve,
        cameraSpringStiffness,
        cameraSpringDamping
      ),
    [cameraEasingCurve, cameraSpringStiffness, cameraSpringDamping]
  );
  const activeEasingSpringMetrics = useMemo(
    () => computeSpringDerivedMetrics(effectiveCameraSpring),
    [effectiveCameraSpring]
  );
  const activeEasingSparklinePath = useMemo(() => {
    const samples = sampleCameraEasingSparkline(
      cameraEasingCurve,
      30,
      isCameraSpringCustomized ? effectiveCameraSpring : null
    );
    return samples
      .map((y, idx) => {
        const px = 2 + (idx / (samples.length - 1)) * 44;
        // Target y=1 sits at py=5 so subtle underdamped spring overshoot (y > 1) renders cleanly inside the 20px box
        const py = Math.max(1.5, Math.min(18.5, 18 - y * 13));
        return `${idx === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');
  }, [cameraEasingCurve, isCameraSpringCustomized, effectiveCameraSpring]);

  const springPreviewCurvePath = useMemo(() => {
    const samples = sampleCameraEasingSparkline(
      cameraEasingCurve,
      44,
      effectiveCameraSpring
    );
    return samples
      .map((y, idx) => {
        const px = 4 + (idx / (samples.length - 1)) * 152;
        // Target y=1 sits at py=12 inside a 48px-tall preview so underdamped overshoot shows clearly
        const py = Math.max(2, Math.min(45, 44 - y * 32));
        return `${idx === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');
  }, [cameraEasingCurve, effectiveCameraSpring]);

  const springRegimeMeta = useMemo(() => {
    if (activeEasingSpringMetrics.regime === 'underdamped') {
      return {
        label: 'Underdamped',
        badgeClass: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
      };
    }
    if (activeEasingSpringMetrics.regime === 'overdamped') {
      return {
        label: 'Overdamped',
        badgeClass: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200',
      };
    }
    return {
      label: 'Critically Damped',
      badgeClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
    };
  }, [activeEasingSpringMetrics.regime]);

  const activeVrEnvPreset = getVrEnvironmentPreset(vrEnvironment);
  const activeArScalePreset = getArScalePreset(arScalePreset);
  const isVrActive = webXrStatus.isPresenting && webXrStatus.activeMode === 'vr';
  const isArActive = webXrStatus.isPresenting && webXrStatus.activeMode === 'ar';

  const direction = timeScaleDaysPerSec < 0 ? -1 : 1;
  const absSpeed = Math.abs(timeScaleDaysPerSec);

  const handleFlipDirection = () => {
    onChangeTimeScale(-timeScaleDaysPerSec);
  };


  const activeStarGlow = useMemo(
    () => computeSpectralStarGlowPalette(system.star.spectralOrClass, system.starTempK),
    [system.star.spectralOrClass, system.starTempK]
  );
  const activeStarOptics = useMemo(
    () =>
      computeLuminosityClassOpticalProfile(
        system.star.spectralOrClass,
        system.starLuminositySolar
      ),
    [system.star.spectralOrClass, system.starLuminositySolar]
  );

  const systemSyncedSpeedPresets = useMemo(
    () => buildSystemOrbitSpeedPresets(system, focusedBodyId),
    [system, focusedBodyId]
  );

  const allSpeedPresets = useMemo(
    () => [...ORBIT_SPEED_PRESETS, ...systemSyncedSpeedPresets],
    [systemSyncedSpeedPresets]
  );

  const activeSpeedPreset = useMemo(
    () => findMatchingOrbitSpeedPreset(absSpeed, allSpeedPresets),
    [absSpeed, allSpeedPresets]
  );

  const starGlowTooltipSpec = useMemo(
    () => buildStarGlowTooltipSpec(system.star.name, system.starTempK, activeStarGlow),
    [system.star.name, system.starTempK, activeStarGlow]
  );

  const customizedOrbitCount = useMemo(
    () => countCustomizedOrbitsInSystem(system, orbitColors),
    [system, orbitColors]
  );

  const handleSetPlanetOrbitColor = (planetId: string, hex: string) => {
    onUpdateSettings({
      orbitColors: {
        ...orbitColors,
        [planetId]: hex.toLowerCase(),
      },
    });
  };

  const handleResetPlanetOrbitColor = (planetId: string) => {
    const next = { ...orbitColors };
    delete next[planetId];
    onUpdateSettings({ orbitColors: next });
  };

  const handleAutoContrastOrbitColors = () => {
    onUpdateSettings({
      orbitColors: generateHighContrastSystemOrbitColors(system, orbitColors),
    });
  };

  const handleResetSystemOrbitColors = () => {
    onUpdateSettings({
      orbitColors: clearSystemOrbitColors(system, orbitColors),
    });
  };

  const isLightingCustomized =
    Math.abs(ambientLightIntensity - DEFAULT_AMBIENT_LIGHT_INTENSITY) > 0.01 ||
    Math.abs(directionalSunlightIntensity - DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY) > 0.01 ||
    !ambientLightEnabled;

  return (
    <div
      style={{
        bottom: 'var(--hud-ticker-height, calc(36px + env(safe-area-inset-bottom, 0px)))',
        paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(12px, env(safe-area-inset-right, 0px))',
      }}
      className="pointer-events-none fixed left-0 right-0 z-30 mx-auto w-full max-w-[1440px] hud-mount-bottom"
    >
      {/* Camera Spring Physics Panel (sheet < 640px, popover above View button >= 640px) */}
      <DockMenuPanel
        open={cameraSpringOpen && !dockCollapsed}
        role="dialog"
        ariaLabel="Camera spring physics controls"
        anchorRef={viewBtnRef}
        panelRef={cameraSpringPopoverRef}
        onClose={() => setCameraSpringOpen(false)}
        borderClassName="border-emerald-400/45"
        popoverWidthPx={372}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="font-display text-xs font-semibold text-white truncate">
                Camera Spring Physics
              </h3>
              <p className="text-[10px] text-slate-400 truncate">
                Tune focus transition stiffness &amp; deceleration damping
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  cameraSpringStiffness: null,
                  cameraSpringDamping: null,
                })
              }
              title="Reset spring stiffness and damping to preset defaults"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700/90 bg-slate-900/90 text-[10px] font-medium text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => closeViewSubPanel(setCameraSpringOpen)}
              aria-label="Close camera spring physics panel"
              className="hud-touch-target inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll p-3.5 space-y-3">
              {/* Live Response Curve & Spring Telemetry */}
              <div className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-800/90 bg-[#060913]">
                <svg
                  width="160"
                  height="48"
                  viewBox="0 0 160 48"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <line
                    x1="4"
                    y1="12"
                    x2="156"
                    y2="12"
                    stroke="rgba(148,163,184,0.22)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1="4"
                    y1="44"
                    x2="156"
                    y2="44"
                    stroke="rgba(148,163,184,0.14)"
                    strokeWidth="1"
                  />
                  <path
                    d={springPreviewCurvePath}
                    fill="none"
                    stroke={activeEasingPreset.accentHex}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <div className="min-w-0 flex-1 space-y-1">
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded border text-[9.5px] font-medium ${springRegimeMeta.badgeClass}`}
                  >
                    {springRegimeMeta.label}
                  </span>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono-tabular text-[10px]">
                    <span className="text-slate-400">
                      ζ{' '}
                      <strong className="text-slate-100 font-medium">
                        {activeEasingSpringMetrics.dampingRatio.toFixed(2)}
                      </strong>
                    </span>
                    <span className="text-slate-400">
                      ω₀{' '}
                      <strong className="text-slate-100 font-medium">
                        {activeEasingSpringMetrics.omega0.toFixed(1)}
                      </strong>
                    </span>
                    <span className="text-slate-400 col-span-2">
                      Settle{' '}
                      <strong className="text-emerald-300 font-medium">
                        {activeEasingSpringMetrics.settlingTimeSec.toFixed(2)}s
                      </strong>
                      {activeEasingSpringMetrics.peakOvershoot > 0.004 && (
                        <span className="text-sky-300">
                          {' '}
                          · +{(activeEasingSpringMetrics.peakOvershoot * 100).toFixed(1)}%
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Stiffness (k) Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label
                    htmlFor="camera-spring-stiffness-slider"
                    className="font-medium text-slate-200"
                  >
                    Spring Stiffness (k)
                  </label>
                  <span className="font-mono-tabular text-xs font-medium text-emerald-300">
                    {Math.round(effectiveCameraSpring.stiffness)}
                  </span>
                </div>
                <input
                  id="camera-spring-stiffness-slider"
                  type="range"
                  min={MIN_CAMERA_SPRING_STIFFNESS}
                  max={MAX_CAMERA_SPRING_STIFFNESS}
                  step={1}
                  value={Math.round(effectiveCameraSpring.stiffness)}
                  aria-label="Camera spring stiffness"
                  onChange={(e) => {
                    const nextK = Number(e.target.value);
                    onUpdateSettings({
                      cameraSpringStiffness: nextK,
                      cameraSpringDamping:
                        cameraSpringDamping ??
                        Math.round(effectiveCameraSpring.damping * 10) / 10,
                    });
                  }}
                  className="orrery-slider w-full"
                />
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>Gentle orbital float</span>
                  <span>Snappy focus lock</span>
                </div>
              </div>

              {/* Damping (c) Slider */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label
                    htmlFor="camera-spring-damping-slider"
                    className="font-medium text-slate-200"
                  >
                    Deceleration Damping (c)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-tabular text-xs font-medium text-cyan-300">
                      {effectiveCameraSpring.damping.toFixed(1)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const criticalC =
                          Math.round(
                            computeCriticalSpringDamping(
                              effectiveCameraSpring.stiffness,
                              effectiveCameraSpring.mass
                            ) * 10
                          ) / 10;
                        onUpdateSettings({
                          cameraSpringStiffness: Math.round(effectiveCameraSpring.stiffness),
                          cameraSpringDamping: criticalC,
                        });
                      }}
                      title="Set damping to exact critical damping (ζ = 1.00) for fastest zero-overshoot deceleration"
                      className="px-1.5 py-0.5 rounded border border-emerald-400/45 bg-emerald-500/15 text-[9.5px] font-medium text-emerald-200 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                    >
                      Critical ζ=1
                    </button>
                  </div>
                </div>
                <input
                  id="camera-spring-damping-slider"
                  type="range"
                  min={MIN_CAMERA_SPRING_DAMPING}
                  max={MAX_CAMERA_SPRING_DAMPING}
                  step={0.2}
                  value={Number(effectiveCameraSpring.damping.toFixed(1))}
                  aria-label="Camera spring damping"
                  onChange={(e) => {
                    const nextC = Number(e.target.value);
                    onUpdateSettings({
                      cameraSpringStiffness:
                        cameraSpringStiffness ?? Math.round(effectiveCameraSpring.stiffness),
                      cameraSpringDamping: nextC,
                    });
                  }}
                  className="orrery-slider w-full"
                />
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>Elastic cushion (overshoot)</span>
                  <span>Viscous glide (no bounce)</span>
                </div>
              </div>

              {/* Curve Presets + Trajectory Particles */}
              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Easing Curve Preset
                  </span>
                  <button
                    type="button"
                    aria-pressed={showTrajectoryParticles}
                    onClick={() => onToggleSetting('showTrajectoryParticles')}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                      showTrajectoryParticles
                        ? 'border-sky-400/55 bg-sky-500/18 text-sky-100'
                        : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Particles: {showTrajectoryParticles ? 'On' : 'Off'}</span>
                  </button>
                </div>
                <div
                  role="group"
                  aria-label="Camera spring presets"
                  className="grid grid-cols-3 gap-1"
                >
                  {CAMERA_EASING_PRESETS.map((preset) => {
                    const active = preset.id === cameraEasingCurve && !isCameraSpringCustomized;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateSettings({
                            cameraEasingCurve: preset.id,
                            cameraSpringStiffness: null,
                            cameraSpringDamping: null,
                          })
                        }
                        title={`${preset.label}: ${preset.description}`}
                        className={`px-1.5 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer truncate border ${
                          active
                            ? 'bg-emerald-500/20 text-white border-emerald-400/60'
                            : 'bg-[#070b14] text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                        }`}
                      >
                        {preset.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
        </div>
      </DockMenuPanel>

      {/* Lighting Fine-Tune Popover (unclipped above the dock) */}
      {lightingFineTuneOpen && !dockCollapsed && (
        <div className="flex justify-center sm:justify-start mb-2 px-0.5">
          <div
            ref={lightingFineTunePopoverRef}
            role="dialog"
            aria-label="Scene lighting fine-tuning controls"
            className="pointer-events-auto w-[min(368px,calc(100vw-1.5rem))] rounded-xl border border-amber-400/45 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl overflow-hidden hud-popover-up-enter"
          >
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
              <div className="flex items-center gap-2 min-w-0">
                <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="font-display text-xs font-semibold text-white truncate">
                    Lighting Fine-Tune
                  </h3>
                  <p className="text-[10px] text-slate-400 truncate">
                    Calibrate ambient fill &amp; directional sunlight intensity
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ambientLightIntensity: DEFAULT_AMBIENT_LIGHT_INTENSITY,
                      directionalSunlightIntensity: DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY,
                      sunIntensity: 1.0,
                      ambientLightEnabled: true,
                    })
                  }
                  title="Reset ambient lighting and directional sunlight to 100%"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700/90 bg-slate-900/90 text-[10px] font-medium text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightingFineTuneOpen(false)}
                  aria-label="Close lighting fine-tune panel"
                  className="inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="p-3.5 space-y-3.5">
              {/* Ambient Lighting Intensity */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label
                    htmlFor="ambient-lighting-intensity-slider"
                    className="font-medium text-slate-200"
                  >
                    Ambient Lighting
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-xs font-medium text-cyan-300">
                      {ambientLightEnabled ? `${Math.round(ambientLightIntensity * 100)}%` : 'Muted'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={ambientLightEnabled}
                      onClick={() => onToggleSetting('ambientLightEnabled')}
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                        ambientLightEnabled
                          ? 'border-cyan-400/55 bg-cyan-500/18 text-cyan-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {ambientLightEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>
                <input
                  id="ambient-lighting-intensity-slider"
                  type="range"
                  min={MIN_AMBIENT_LIGHT_INTENSITY}
                  max={MAX_AMBIENT_LIGHT_INTENSITY}
                  step={0.05}
                  value={ambientLightEnabled ? ambientLightIntensity : 0}
                  aria-label="Ambient lighting intensity"
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    onUpdateSettings({
                      ambientLightIntensity: nextVal,
                      ambientLightEnabled: nextVal > 0,
                    });
                  }}
                  className="orrery-slider w-full"
                />
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>Deep vacuum night sides</span>
                  <span>Bright observatory fill</span>
                </div>
              </div>

              {/* Directional Sunlight Intensity */}
              <div className="space-y-1.5 pt-2.5 border-t border-slate-800/80">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label
                    htmlFor="directional-sunlight-intensity-slider"
                    className="font-medium text-slate-200"
                  >
                    Directional Sunlight
                  </label>
                  <span className="font-mono-tabular text-xs font-medium text-amber-300">
                    {Math.round(directionalSunlightIntensity * 100)}%
                  </span>
                </div>
                <input
                  id="directional-sunlight-intensity-slider"
                  type="range"
                  min={MIN_DIRECTIONAL_SUNLIGHT_INTENSITY}
                  max={MAX_DIRECTIONAL_SUNLIGHT_INTENSITY}
                  step={0.05}
                  value={directionalSunlightIntensity}
                  aria-label="Directional sunlight intensity"
                  onChange={(e) =>
                    onUpdateSettings({ directionalSunlightIntensity: Number(e.target.value) })
                  }
                  className="orrery-slider w-full"
                />
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>Soft diffuse rays</span>
                  <span>Crisp high-key solar beam</span>
                </div>
              </div>

              {/* Quick Environment Preset Selector & Shadows */}
              <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Environment Base
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dynamicLighting}
                    onClick={() => onToggleSetting('dynamicLighting')}
                    className={`px-2 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                      dynamicLighting
                        ? 'border-amber-400/55 bg-amber-500/18 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Dynamic Shadows: {dynamicLighting ? 'On' : 'Off'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {LIGHTING_ENVIRONMENT_PRESETS.map((preset) => {
                    const active = lightingEnvironment === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateSettings({ lightingEnvironment: preset.id })}
                        className={`px-2 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer truncate ${
                          active
                            ? preset.activeButtonClass
                            : 'border border-slate-800 bg-[#070b14] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Planetary Orbital Path Color Picker Panel (sheet on phones, popover above Layers button elsewhere) */}
      <DockMenuPanel
        open={orbitColorsOpen && !dockCollapsed}
        role="dialog"
        ariaLabel="Planetary orbital path color customization"
        anchorRef={layersBtnRef}
        onClose={(restore) => closeLayersSubPanel(setOrbitColorsOpen, restore)}
        borderClassName="border-cyan-400/45"
        popoverWidthPx={430}
        popoverMaxHeightClassName="max-h-[75dvh]"
      >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Palette className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="font-display text-xs font-semibold text-white truncate">
                    Orbital Path Colors
                  </h3>
                  <p className="text-[10px] text-slate-400 truncate">
                    {system.shortLabel} · Customize orbit ellipses &amp; swept trails
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => closeLayersSubPanel(setOrbitColorsOpen, true)}
                aria-label="Close orbital path color picker"
                className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll-visible">

            {/* Quick System Actions */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/80 bg-slate-900/50">
              <span className="text-[10px] font-mono-tabular text-slate-400">
                {customizedOrbitCount > 0
                  ? `${customizedOrbitCount} of ${system.planets.length} customized`
                  : `${system.planets.length} planetary orbits`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAutoContrastOrbitColors}
                  title="Assign distinct high-contrast orbit colors to every planet in this system"
                  className="flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-500/40 bg-cyan-500/12 hover:bg-cyan-500/22 text-[10px] font-medium text-cyan-200 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>Auto-Contrast</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetSystemOrbitColors}
                  disabled={customizedOrbitCount === 0}
                  title="Reset all orbit colors in this system to default"
                  className={`flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-medium transition-colors ${
                    customizedOrbitCount > 0
                      ? 'border-slate-700 bg-slate-900/90 text-slate-200 hover:text-white hover:border-slate-600 cursor-pointer'
                      : 'border-slate-800/70 bg-slate-900/40 text-slate-600 cursor-not-allowed'
                  }`}
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Per-Planet Color Controls */}
            <div className="max-h-[256px] overflow-y-auto orrery-scroll divide-y divide-slate-800/70">
              {system.planets.map((planet) => {
                const activeHex = resolveOrbitColorHex(planet, orbitColors);
                const isCustom = hasCustomOrbitColor(planet, orbitColors);
                const activeColorTooltip = buildActivePlanetOrbitColorTooltipSpec(
                  planet,
                  activeHex,
                  isCustom
                );
                return (
                  <div
                    key={planet.id}
                    className="flex items-center justify-between gap-2.5 px-3.5 py-2 hover:bg-slate-800/35 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ColorTooltip spec={activeColorTooltip} placement="top" delayMs={80}>
                        <label
                          className="relative w-6 h-6 rounded-md border border-slate-600/80 overflow-hidden shrink-0 cursor-pointer ring-1 ring-white/10 hover:ring-cyan-400/60 transition-shadow"
                          style={{ backgroundColor: activeHex }}
                        >
                          <input
                            type="color"
                            value={activeHex}
                            aria-label={`${planet.name} orbital path color`}
                            onChange={(e) => handleSetPlanetOrbitColor(planet.id, e.target.value)}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                          />
                        </label>
                      </ColorTooltip>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-medium text-slate-100 truncate">
                            {planet.name}
                          </span>
                          {planet.inHabitableZone && (
                            <span className="font-mono-tabular text-[9px] font-semibold text-emerald-300 shrink-0">
                              HZ
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tabular text-[10px] text-slate-400 uppercase">
                          {activeHex}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {ORBIT_COLOR_SWATCHES.slice(0, 8).map((swatch) => {
                        const selected = activeHex === swatch.hex;
                        const swatchTooltip = buildOrbitSwatchTooltipSpec(
                          swatch,
                          planet.name,
                          selected
                        );
                        return (
                          <ColorTooltip
                            key={swatch.hex}
                            spec={swatchTooltip}
                            placement="top"
                            delayMs={70}
                          >
                            <button
                              type="button"
                              onClick={() => handleSetPlanetOrbitColor(planet.id, swatch.hex)}
                              aria-label={`Set ${planet.name} orbit color to ${swatch.label} (${swatch.hex})`}
                              className={`w-4 h-4 rounded-sm transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                                selected
                                  ? 'ring-2 ring-white scale-110'
                                  : 'ring-1 ring-white/15 hover:scale-110'
                              }`}
                              style={{ backgroundColor: swatch.hex }}
                            />
                          </ColorTooltip>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => handleResetPlanetOrbitColor(planet.id)}
                        disabled={!isCustom}
                        aria-label={`Reset ${planet.name} orbit color to default`}
                        title={isCustom ? 'Reset to default color' : 'Using default color'}
                        className={`ml-1 p-1 rounded border transition-colors ${
                          isCustom
                            ? 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-500 cursor-pointer'
                            : 'border-transparent text-slate-700 cursor-default'
                        }`}
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer: Orbit Trail Fading, Depth Fade & Share Orbit Path */}
            <div className="divide-y divide-slate-800/80 border-t border-slate-800/90 bg-slate-950/70">
              <div className="px-3.5 py-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-slate-200">
                        Orbit Trail Fading
                      </span>
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-16 rounded-full bg-slate-900 overflow-hidden flex items-center justify-end"
                      >
                        <span
                          className="h-full rounded-full block"
                          style={{
                            width: `${Math.round(trailLengthFraction * 100)}%`,
                            background: fadeOrbit
                              ? `linear-gradient(90deg, rgba(56,189,248,${(1 - trailFadeStrength) * 0.25}) 0%, rgba(56,189,248,0.95) 100%)`
                              : 'rgba(148,163,184,0.45)',
                          }}
                        />
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 truncate">
                      Taper older swept trail &amp; orbit segments smoothly (Shift+O)
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={fadeOrbit}
                    onClick={() => onToggleSetting('fadeOrbit')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer shrink-0 ${
                      fadeOrbit
                        ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fadeOrbit ? 'On' : 'Off'}
                  </button>
                </div>

                {/* Trail Fading Presets */}
                <div className="grid grid-cols-4 gap-1" role="group" aria-label="Orbit trail fading presets">
                  {ORBIT_TRAIL_FADE_PRESETS.map((preset) => {
                    const isActive =
                      fadeOrbit === preset.fadeOrbit &&
                      Math.abs(trailFadeStrength - preset.fadeStrength) < 0.04 &&
                      Math.abs(trailLengthFraction - preset.lengthFraction) < 0.04;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={isActive}
                        title={preset.description}
                        onClick={() =>
                          onUpdateSettings({
                            showTrails: true,
                            fadeOrbit: preset.fadeOrbit,
                            trailFadeStrength: preset.fadeStrength,
                            trailLengthFraction: preset.lengthFraction,
                          })
                        }
                        className={`px-2 py-1 rounded-md border text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'border-cyan-400/65 bg-cyan-500/20 text-cyan-100'
                            : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {/* Fade Decay & Trail Length Sliders */}
                <div className="grid grid-cols-2 gap-3 pt-0.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <label htmlFor="orbit-trail-fade-strength" className="text-slate-400">
                        Fade Decay
                      </label>
                      <span className="font-mono-tabular text-cyan-300">
                        {Math.round(trailFadeStrength * 100)}%
                      </span>
                    </div>
                    <input
                      id="orbit-trail-fade-strength"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(trailFadeStrength * 100)}
                      onChange={(e) => {
                        const nextVal = Number(e.target.value) / 100;
                        onUpdateSettings({
                          showTrails: true,
                          fadeOrbit: nextVal > 0.02,
                          trailFadeStrength: nextVal,
                        });
                      }}
                      className="w-full h-1 accent-cyan-400 bg-slate-800 rounded cursor-pointer"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <label htmlFor="orbit-trail-length-fraction" className="text-slate-400">
                        Trail Length
                      </label>
                      <span className="font-mono-tabular text-cyan-300">
                        {Math.round(trailLengthFraction * 100)}%
                      </span>
                    </div>
                    <input
                      id="orbit-trail-length-fraction"
                      type="range"
                      min={25}
                      max={100}
                      step={1}
                      value={Math.round(trailLengthFraction * 100)}
                      onChange={(e) => {
                        onUpdateSettings({
                          showTrails: true,
                          trailLengthFraction: Number(e.target.value) / 100,
                        });
                      }}
                      className="w-full h-1 accent-cyan-400 bg-slate-800 rounded cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-200">Depth Fade</span>
                    <span
                      aria-hidden="true"
                      className="h-1 w-14 rounded-full"
                      style={{
                        background: depthFadeTrails
                          ? 'linear-gradient(90deg, rgba(14,165,233,0.95) 0%, rgba(14,165,233,0.16) 100%)'
                          : 'rgba(148,163,184,0.35)',
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 truncate">
                    Attenuate distant 3D trail &amp; orbit portions by camera depth (Shift+D)
                  </p>
                </div>
                <button
                  type="button"
                  aria-pressed={depthFadeTrails}
                  onClick={() => onToggleSetting('depthFadeTrails')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer shrink-0 ${
                    depthFadeTrails
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {depthFadeTrails ? 'On' : 'Off'}
                </button>
              </div>

              {(onCopyOrbitPathUrl || onOpenOrbitPathShareQr) && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#070c18]">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-cyan-200">Share Orbit Path</div>
                    <p className="text-[10px] text-slate-400 truncate">
                      Copy deep-link with epoch, visual layers &amp; orbit colors
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onCopyOrbitPathUrl && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await onCopyOrbitPathUrl();
                          if (ok) {
                            setOrbitPathCopied(true);
                            if (orbitPathCopyTimerRef.current !== null) {
                              window.clearTimeout(orbitPathCopyTimerRef.current);
                            }
                            orbitPathCopyTimerRef.current = window.setTimeout(
                              () => setOrbitPathCopied(false),
                              2200
                            );
                          }
                        }}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                          orbitPathCopied
                            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                            : 'bg-cyan-500/18 border-cyan-400/55 text-cyan-100 hover:bg-cyan-500/28'
                        }`}
                      >
                        {orbitPathCopied ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-300" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                    )}
                    {onOpenOrbitPathShareQr && (
                      <button
                        type="button"
                        onClick={() => {
                          setOrbitColorsOpen(false);
                          onOpenOrbitPathShareQr();
                        }}
                        title="Share Orbit Path via QR Code & JSON"
                        aria-label="Share Orbit Path via QR Code"
                        className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-700 bg-slate-900 text-slate-200 hover:text-white hover:border-cyan-400/50 transition-colors cursor-pointer"
                      >
                        <QrCode className="w-3 h-3 text-cyan-300" aria-hidden="true" />
                        <span>QR</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            </div>
      </DockMenuPanel>

      {/* Orbit Speed Presets Panel (sheet on phones, popover above Time button elsewhere) */}
      <DockMenuPanel
        open={speedPresetsOpen && !dockCollapsed}
        role="dialog"
        ariaLabel="Orbit speed presets"
        anchorRef={timeBtnRef}
        panelRef={speedPresetsPopoverRef}
        onClose={() => setSpeedPresetsOpen(false)}
        borderClassName="border-cyan-400/50"
        popoverWidthPx={420}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Gauge className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="font-display text-xs font-semibold text-white truncate">
                Orbit Speed Presets
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                {system.shortLabel} · Curated &amp; period-synced orbital rates
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleFlipDirection}
              aria-label="Toggle orbital direction forward or reverse"
              className={`hud-touch-target min-h-[44px] px-2.5 py-1 rounded-md text-[11px] font-mono-tabular border transition-colors cursor-pointer ${
                direction < 0
                  ? 'bg-amber-500/18 border-amber-400/55 text-amber-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              {direction < 0 ? 'Backward' : 'Forward'}
            </button>
            <button
              type="button"
              onClick={() => closeTimeSubPanel(setSpeedPresetsOpen)}
              aria-label="Close orbit speed presets"
              className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll p-3 space-y-3">
          {/* System-Synchronized Orbit Loops */}
          {systemSyncedSpeedPresets.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-cyan-300">
                System-Synced Orbits
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {systemSyncedSpeedPresets.map((preset) => {
                  const isSelected = activeSpeedPreset?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        onChangeTimeScale(preset.daysPerSec * direction);
                        closeTimeSubPanel(setSpeedPresetsOpen);
                      }}
                      className={`hud-touch-target min-h-[44px] text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-800 bg-[#070b14] text-slate-200 hover:border-cyan-500/45 hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-semibold truncate">
                          {preset.label}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-cyan-300 shrink-0">
                          {preset.cadenceLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Grouped Standard Orbital Speed Presets */}
          {(
            [
              { id: 'precision', title: 'Precision & Eclipses' },
              { id: 'planetary', title: 'Inner & Planetary Orbits' },
              { id: 'deep-time', title: 'Outer Giants & Deep Time' },
            ] as Array<{ id: OrbitSpeedPreset['group']; title: string }>
          ).map((group) => {
            const items = ORBIT_SPEED_PRESETS.filter((p) => p.group === group.id);
            return (
              <div key={group.id} className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">{group.title}</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {items.map((preset) => {
                    const isSelected = activeSpeedPreset?.id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={isSelected}
                        title={`${preset.label} — ${preset.description}`}
                        onClick={() => {
                          onChangeTimeScale(preset.daysPerSec * direction);
                          closeTimeSubPanel(setSpeedPresetsOpen);
                        }}
                        className={`hud-touch-target min-h-[44px] text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-cyan-400/70 bg-cyan-500/20 text-white'
                            : 'border-slate-800 bg-[#070b14] text-slate-200 hover:border-slate-600 hover:bg-slate-900'
                        }`}
                      >
                        <div className="text-[11px] font-semibold truncate">
                          {preset.label}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-cyan-300/90 mt-0.5">
                          {preset.cadenceLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </DockMenuPanel>

      {/* Hoisted AR Spatial & VR Celestial Office Panels (sheet < 640px, popover above View button >= 640px) */}
      <DockMenuPanel
        open={arHubOpen && !dockCollapsed}
        role="dialog"
        ariaLabel="Augmented Reality Spatial Platforms and Tabletop Settings"
        anchorRef={viewBtnRef}
        panelRef={arHubPopoverRef}
        onClose={() => setArHubOpen(false)}
        borderClassName="border-slate-800"
        popoverWidthPx={396}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-xs font-semibold text-white">
              Spatial AR Passthrough
            </h3>
            <p className="text-[10px] text-slate-400 truncate">
              Detected: {getXrPlatformLabel(webXrStatus.platform)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono-tabular text-[10px] text-emerald-300 shrink-0">
              {isArActive
                ? webXrStatus.arSurfacePlaced
                  ? 'Anchored'
                  : 'Passthrough Live'
                : webXrStatus.arSupport === 'supported'
                  ? 'WebXR Ready'
                  : 'Standby'}
            </span>
            <button
              type="button"
              onClick={() => closeViewSubPanel(setArHubOpen)}
              aria-label="Close AR Spatial panel"
              className="hud-touch-target inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll">
            <div className="px-3.5 py-2.5 border-b border-slate-800/80 space-y-2">
              <div className="text-[10px] font-medium text-slate-400">
                Spatial Platform Support
              </div>
              <div className="divide-y divide-slate-800/70 text-[10.5px]">
                <div className="flex items-center justify-between gap-2 py-1.5">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100">Google Android XR</div>
                    <div className="text-[9.5px] text-slate-400">
                      WebXR Passthrough · Hit-Test Anchors · Hand Tracking
                    </div>
                  </div>
                  <span
                    className={`font-mono-tabular text-[10px] shrink-0 ${
                      webXrStatus.platform === 'google-xr'
                        ? 'text-emerald-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {webXrStatus.platform === 'google-xr' ? 'Detected' : 'Ready'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-1.5">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100">Meta Quest</div>
                    <div className="text-[9.5px] text-slate-400">
                      Full-Color Passthrough · Plane Detection · Controllers
                    </div>
                  </div>
                  <span
                    className={`font-mono-tabular text-[10px] shrink-0 ${
                      webXrStatus.platform === 'meta-quest'
                        ? 'text-emerald-300'
                        : 'text-slate-400'
                    }`}
                  >
                    {webXrStatus.platform === 'meta-quest' ? 'Detected' : 'Ready'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-1.5">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100">Apple visionOS</div>
                    <div className="text-[9.5px] text-slate-400">
                      WebXR Gaze-Pinch + Native Quick Look (.USDZ)
                    </div>
                  </div>
                  <span
                    className={`font-mono-tabular text-[10px] shrink-0 ${
                      webXrStatus.platform === 'apple-vision-os'
                        ? 'text-emerald-300'
                        : 'text-cyan-300'
                    }`}
                  >
                    {webXrStatus.platform === 'apple-vision-os' ? 'Detected' : 'XR + USDZ'}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-3.5 py-2.5 border-b border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-medium text-slate-300">Physical Orrery Scale</span>
                <span className="font-mono-tabular text-emerald-300">
                  {activeArScalePreset.diameterMeters.toFixed(2)} m
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {AR_SCALE_PRESETS.map((preset) => {
                  const active = arScalePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onUpdateSettings({ arScalePreset: preset.id })}
                      aria-pressed={active}
                      className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-100'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {preset.id === 'tabletop'
                        ? 'Tabletop'
                        : preset.id === 'studio'
                          ? 'Studio'
                          : 'Room-Scale'}
                    </button>
                  );
                })}
              </div>
              <p className="text-[9.5px] text-slate-400 leading-snug">
                {activeArScalePreset.description}
              </p>
            </div>

            <div className="px-3.5 py-2 border-b border-slate-800/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-200">Headset Quality</div>
                <div className="text-[9.5px] text-slate-400">
                  Smooth hides heavy overlays &amp; caps textures at 2048 px in VR/AR
                </div>
              </div>
              <div role="group" aria-label="Headset quality mode" className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ headsetQuality: 'smooth' })}
                  aria-pressed={headsetQuality === 'smooth'}
                  className={`px-2 py-1 rounded-md border text-[10px] font-medium transition-colors cursor-pointer ${
                    headsetQuality === 'smooth'
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Smooth
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ headsetQuality: 'full' })}
                  aria-pressed={headsetQuality === 'full'}
                  className={`px-2 py-1 rounded-md border text-[10px] font-medium transition-colors cursor-pointer ${
                    headsetQuality === 'full'
                      ? 'bg-violet-500/20 border-violet-400/60 text-violet-200'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Full
                </button>
              </div>
            </div>

            <div className="px-3.5 py-2 border-b border-slate-800/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-200">
                  Surface Hit-Test Reticle
                </div>
                <div className="text-[9.5px] text-slate-400">
                  Tap or pinch detected tabletop/floor planes to anchor system
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleSetting('arHitTestPlacement')}
                aria-pressed={arHitTestPlacement}
                className={`px-2.5 py-1 rounded-md border text-[10px] font-mono-tabular font-medium shrink-0 transition-colors cursor-pointer ${
                  arHitTestPlacement
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {arHitTestPlacement ? 'On' : 'Off'}
              </button>
            </div>

            <div className="p-3 bg-[#070b14]/80 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setArHubOpen(false);
                  onToggleArMode();
                }}
                disabled={webXrStatus.isTransitioning}
                className={`w-full min-h-[38px] flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                  isArActive
                    ? 'bg-rose-500/18 border-rose-400/60 text-rose-100 hover:bg-rose-500/25'
                    : 'bg-emerald-500/20 border-emerald-400/70 text-emerald-100 hover:bg-emerald-500/30'
                }`}
              >
                <Scan className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isArActive
                    ? 'Exit AR Passthrough Session'
                    : displaySettings.galaxyView
                      ? 'Enter WebXR AR (Galaxy Map)'
                      : `Enter WebXR AR (${system.shortLabel})`}
                </span>
              </button>

              <button
                type="button"
                onClick={onLaunchUsdzAr}
                disabled={usdzExporting}
                title="Export and open an Apple visionOS / iOS Spatial AR Quick Look (.usdz) package of the active star system or galaxy map"
                className="w-full min-h-[36px] flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/18 text-[11px] font-medium text-cyan-200 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {usdzExporting
                    ? 'Packaging Apple visionOS .USDZ...'
                    : displaySettings.galaxyView
                      ? 'Open Galaxy Map in visionOS (.USDZ)'
                      : 'Open Apple visionOS Quick Look (.USDZ)'}
                </span>
              </button>

              {onOpenXrGuide && (
                <button
                  type="button"
                  onClick={() => {
                    setArHubOpen(false);
                    onOpenXrGuide();
                  }}
                  className="w-full min-h-[34px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900/80 hover:border-slate-700 hover:text-white text-[11px] font-medium text-slate-300 transition-colors cursor-pointer"
                >
                  <Glasses className="w-3.5 h-3.5 text-violet-300 shrink-0" aria-hidden="true" />
                  <span>VR, AR &amp; visionOS Setup Guide</span>
                </button>
              )}
            </div>
        </div>
      </DockMenuPanel>

      <DockMenuPanel
        open={vrEnvOpen && !dockCollapsed}
        role="dialog"
        ariaLabel="VR Celestial Office background environments"
        anchorRef={viewBtnRef}
        panelRef={vrEnvPopoverRef}
        onClose={() => setVrEnvOpen(false)}
        borderClassName="border-slate-800"
        popoverWidthPx={388}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-xs font-semibold text-white">
              VR Celestial Office
            </h3>
            <p className="text-[10px] text-slate-400 truncate">
              360° high-resolution background environments
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleSetting('vrEnvironmentDesktopPreview')}
              aria-pressed={vrEnvironmentDesktopPreview}
              title="Preview the selected Celestial Office environment in desktop 3D view (always active in VR)"
              className={`px-2 py-1 rounded-md text-[10px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                vrEnvironmentDesktopPreview
                  ? 'bg-violet-500/20 border-violet-400/60 text-violet-200'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {vrEnvironmentDesktopPreview ? '3D Preview: On' : 'VR Headset Only'}
            </button>
            <button
              type="button"
              onClick={() => closeViewSubPanel(setVrEnvOpen)}
              aria-label="Close VR Office panel"
              className="hud-touch-target inline-flex items-center justify-center p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll">

            <div className="p-3 grid grid-cols-2 gap-2.5">
              {VR_ENVIRONMENT_PRESETS.map((preset) => {
                const isActive = vrEnvironment === preset.id;
                const handleSelectPreset = (id: VrEnvironmentId) => {
                  onUpdateSettings({
                    vrEnvironment: id,
                    ...(id !== 'deep-space' && !vrEnvironmentDesktopPreview
                      ? { vrEnvironmentDesktopPreview: true }
                      : {}),
                  });
                };
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    aria-pressed={isActive}
                    className={`group text-left rounded-lg border overflow-hidden transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70 ${
                      isActive
                        ? 'border-violet-400/80 bg-violet-500/12'
                        : 'border-slate-800/90 bg-slate-900/50 hover:border-slate-700 hover:bg-slate-900/90'
                    }`}
                  >
                    <div
                      className="relative aspect-[16/9] w-full overflow-hidden border-b border-slate-800/80"
                      style={{ background: preset.fallbackGradientCss }}
                    >
                      {preset.textureUrl ? (
                        <img
                          src={preset.textureUrl}
                          alt={`${preset.name} panoramic environment preview`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-mono-tabular text-sky-300/80">
                          360° Starfield
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-[#070b14]/90 to-transparent" />
                      <span className="absolute bottom-1 left-1.5 text-[9px] font-mono-tabular text-slate-300">
                        {preset.category}
                      </span>
                      {isActive && (
                        <span className="absolute top-1.5 right-1.5 text-[9px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded bg-[#070b14]/85 text-violet-200 border border-violet-400/60">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="px-2.5 py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[11px] font-semibold truncate ${
                            isActive ? 'text-violet-100' : 'text-slate-200'
                          }`}
                        >
                          {preset.name}
                        </span>
                      </div>
                      <p className="text-[9.5px] leading-snug text-slate-400 line-clamp-2">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="px-3.5 py-2 border-t border-slate-800/80 bg-[#070b14]/70 flex items-center justify-between gap-2 text-[10px] text-slate-400">
              <span>Applied automatically in WebXR VR</span>
              <span className="font-mono-tabular text-slate-500">Shift+V cycle</span>
            </div>
        </div>
      </DockMenuPanel>

      {/* Active Fast Travel Camera Transit Indicator */}
      {fastTravelTransit && !goToMenuOpen && (
        <div className="flex justify-center mb-1.5 px-2">
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex items-center gap-2 px-3 py-1 rounded-lg border border-sky-400/50 bg-[#0a0f1c]/95 text-xs text-slate-100 shadow-lg hud-status-pill-enter"
          >
            <Navigation className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: fastTravelTransit.swatchColor }}
            />
            <span className="font-medium whitespace-nowrap">
              {fastTravelTransit.isInterstellar && fastTravelTransit.fromSystemShortLabel
                ? `Interstellar transit: ${fastTravelTransit.fromSystemShortLabel} → ${fastTravelTransit.planetName}`
                : `Fast traveling to ${fastTravelTransit.planetName}`}
            </span>
            <span className="hidden sm:inline text-[11px] text-slate-400 font-mono-tabular">
              {fastTravelTransit.isInterstellar &&
              typeof fastTravelTransit.distanceLy === 'number' &&
              fastTravelTransit.distanceLy > 0
                ? `· ${formatLightYears(fastTravelTransit.distanceLy)}`
                : `· ${fastTravelTransit.systemShortLabel}`}
              {fastTravelTransit.easingLabel ? ` · ${fastTravelTransit.easingLabel}` : ''}
            </span>
          </div>
        </div>
      )}

      {(webXrStatus.errorMessage || webXrStatus.noticeMessage) && (
        <div className="flex justify-center mb-1.5 px-2">
          <div
            role="status"
            className="pointer-events-auto flex items-center gap-2 max-w-xl px-3 py-1.5 rounded-lg border border-violet-500/45 bg-[#0a0f1c]/95 text-xs text-slate-200 shadow-lg"
          >
            <Glasses className="w-3.5 h-3.5 text-violet-300 shrink-0" aria-hidden="true" />
            <span className="leading-snug">
              {webXrStatus.errorMessage ?? webXrStatus.noticeMessage}
            </span>
            {onOpenXrGuide && (
              <button
                type="button"
                onClick={() => {
                  onDismissVrNotice();
                  onOpenXrGuide();
                }}
                className="px-2 py-1 rounded-md border border-cyan-500/45 bg-cyan-500/12 hover:bg-cyan-500/22 text-[11px] font-medium text-cyan-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Setup Guide
              </button>
            )}
            <button
              type="button"
              onClick={onDismissVrNotice}
              aria-label="Dismiss XR status message"
              className="p-0.5 rounded text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div
        ref={dockClipRef}
        style={dockCollapsed ? { clipPath: 'inset(-28px -32px 0px -32px)' } : undefined}
      >
      <div
        ref={(node) => {
          dockSpringWrapRef.current = node;
          if (dockWrapMeasureRef) dockWrapMeasureRef.current = node;
        }}
        data-dock-state={dockCollapsed ? 'collapsed' : 'expanded'}
        className={`${dockCollapsed ? 'pb-0' : 'pb-1.5 sm:pb-2'} hud-dock-spring`}
      >
      {/* Collapse / Expand Tab */}
      <div
        ref={(node) => {
          dockTabRowRef.current = node;
          if (dockTabMeasureRef) dockTabMeasureRef.current = node;
        }}
        className="flex justify-center"
      >
        <button
          type="button"
          onClick={onToggleDockCollapsed}
          aria-expanded={!dockCollapsed}
          aria-controls="bottom-control-dock-panel"
          className="hud-touch-target pointer-events-auto flex items-center justify-center gap-1.5 px-3 py-1 rounded-t-lg border border-b-0 border-slate-800/90 bg-[#0a0f1c]/95 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap hud-btn-interactive"
        >
          <ChevronUp
            ref={dockChevronRef}
            aria-hidden="true"
            style={{ transform: dockCollapsed ? 'rotate(0deg)' : 'rotate(180deg)' }}
            className={`w-3.5 h-3.5 transition-colors duration-200 ${
              dockCollapsed ? 'text-cyan-400' : 'text-slate-400'
            }`}
          />
          <span>{dockCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>
      </div>

      {/* Main Dock Container */}
      <div
        ref={dockPanelRef}
        id="bottom-control-dock-panel"
        aria-hidden={dockCollapsed || undefined}
        inert={dockCollapsed ? true : undefined}
        className={`${
          dockCollapsed ? 'pointer-events-none' : 'pointer-events-auto'
        } origin-bottom will-change-[transform,opacity] rounded-xl border border-slate-800/90 bg-[#0a0f1c]/95 px-2.5 sm:px-3.5 py-2 sm:py-2.5 shadow-2xl space-y-2 max-h-[44dvh] sm:max-h-[52dvh] lg:max-h-none overflow-y-auto lg:overflow-visible orrery-scroll hud-shimmer-panel`}
      >
        {/* Row 1: Fixed Menu Bar (Play/Pause + Go to + Time + View + Layers) + desktop/iPad Sun/Star Glow/Bloom & Flares */}
        <div
          data-testid="dock-line-1"
          className="flex flex-wrap items-center gap-x-2.5 gap-y-2 min-w-0"
        >
        <DockMenuBar
          system={system}
          systems={systems}
          focusedBodyId={focusedBodyId}
          galaxyView={galaxyView}
          isPlaying={isPlaying}
          onTogglePlay={onTogglePlay}
          onResetOverview={onResetOverview}
          onFocusSun={onFocusSun}
          onSelectBody={onSelectBody}
          onFastTravel={onFastTravel}
          onToggleGalaxyView={() => onToggleSetting('galaxyView')}
          fastTravelTransit={fastTravelTransit}
          discoveryMode={discoveryMode}
          discoveryMatchIds={discoveryMatchIds}
          dockCollapsed={dockCollapsed}
          timeScaleDaysPerSec={timeScaleDaysPerSec}
          effectiveTimeScale={effectiveTimeScale}
          isTimeScaleTransitioning={isTimeScaleTransitioning}
          onChangeTimeScale={onChangeTimeScale}
          activeSpeedPreset={activeSpeedPreset}
          onResetEpoch={onResetEpoch}
          formattedEpoch={formattedEpoch}
          onJumpToDate={onJumpToDate}
          usingHorizonsPositions={usingHorizonsPositions}
          horizonsRangeLabel={horizonsRangeLabel}
          onOpenSpeedPresets={() => {
            setOrbitColorsOpen(false);
            setLightingFineTuneOpen(false);
            setVrEnvOpen(false);
            setArHubOpen(false);
            setCameraSpringOpen(false);
            setSpeedPresetsOpen(true);
          }}
          timeBtnRef={timeBtnRef}
          cameraViewMode={cameraViewMode}
          onChangeCameraViewMode={onChangeCameraViewMode}
          orbitSnap={orbitSnap}
          onToggleOrbitSnap={onToggleOrbitSnap}
          autoAnimateTransitions={autoAnimateTransitions}
          onToggleAutoAnimateTransitions={onToggleAutoAnimateTransitions}
          webXrStatus={webXrStatus}
          onToggleVrMode={onToggleVrMode}
          onToggleArMode={onToggleArMode}
          vrEnvironment={vrEnvironment}
          activeVrEnvPreset={activeVrEnvPreset}
          eclipseDilatedSpeed={eclipseDilatedSpeed}
          onOpenArHub={() => {
            setOrbitColorsOpen(false);
            setVrEnvOpen(false);
            setCameraSpringOpen(false);
            setSpeedPresetsOpen(false);
            setArHubOpen(true);
          }}
          onOpenVrEnv={() => {
            setOrbitColorsOpen(false);
            setArHubOpen(false);
            setCameraSpringOpen(false);
            setSpeedPresetsOpen(false);
            setVrEnvOpen(true);
          }}
          viewBtnRef={viewBtnRef}
          displaySettings={displaySettings}
          onToggleSetting={onToggleSetting}
          onUpdateSettings={onUpdateSettings}
          eclipseAutoSlow={eclipseAutoSlow}
          onToggleEclipseAutoSlow={onToggleEclipseAutoSlow}
          customBodiesOpen={customBodiesOpen}
          customBodiesCount={customBodiesCount}
          onToggleCustomBodies={onToggleCustomBodies}
          customizedOrbitCount={customizedOrbitCount}
          onOpenOrbitColors={() => {
            setCameraSpringOpen(false);
            setVrEnvOpen(false);
            setArHubOpen(false);
            setSpeedPresetsOpen(false);
            setLightingFineTuneOpen(false);
            setOrbitColorsOpen(true);
          }}
          layersBtnRef={layersBtnRef}
          cameraEasingCurve={cameraEasingCurve}
          isCameraSpringCustomized={isCameraSpringCustomized}
          activeEasingPreset={activeEasingPreset}
          effectiveCameraSpring={effectiveCameraSpring}
          activeEasingSpringMetrics={activeEasingSpringMetrics}
          activeEasingSparklinePath={activeEasingSparklinePath}
          springRegimeLabel={springRegimeMeta.label}
          showTrajectoryParticles={showTrajectoryParticles}
          onToggleTrajectoryParticles={() => onToggleSetting('showTrajectoryParticles')}
          onSelectEasingPreset={(presetId) =>
            onUpdateSettings({
              cameraEasingCurve: presetId,
              cameraSpringStiffness: null,
              cameraSpringDamping: null,
            })
          }
          onOpenCameraSpring={() => {
            setOrbitColorsOpen(false);
            setLightingFineTuneOpen(false);
            setVrEnvOpen(false);
            setArHubOpen(false);
            setCameraSpringOpen(true);
          }}
          onBeforeOpenMenu={() => {
            setOrbitColorsOpen(false);
            setCameraSpringOpen(false);
            setVrEnvOpen(false);
            setArHubOpen(false);
            setSpeedPresetsOpen(false);
            setLightingFineTuneOpen(false);
          }}
          onMenuOpenChange={setGoToMenuOpen}
        />

        {!menuBarOnly && !isPhone && (
          <div
            data-testid="dock-sun-glow-bloom-group"
            className="flex items-center gap-2 shrink-0"
          >
            <div className="w-px h-5 bg-slate-800 shrink-0 mr-0.5" aria-hidden="true" />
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
                onChange={(e) => onUpdateSettings({ sunIntensity: Number(e.target.value) })}
                className="orrery-slider w-14 sm:w-16"
              />
              <span className="font-mono-tabular text-xs font-medium text-amber-300 w-9 text-right whitespace-nowrap">
                {Math.round(sunIntensity * 100)}%
              </span>
            </label>

            <div className="w-px h-4 bg-slate-800 shrink-0" aria-hidden="true" />

            <label
              htmlFor="star-glow-intensity-slider"
              className="flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap shrink-0"
            >
              <ColorTooltip spec={starGlowTooltipSpec} placement="top" delayMs={80}>
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20 cursor-help"
                  style={{
                    background: `radial-gradient(circle at 42% 42%, ${activeStarGlow.coreHex} 0%, ${activeStarGlow.innerGlowHex} 52%, ${activeStarGlow.outerGlowHex} 100%)`,
                    opacity: Math.max(0.32, Math.min(1, 0.35 + starGlowIntensity * 0.45)),
                    boxShadow:
                      starGlowIntensity > 0.05
                        ? `0 0 ${Math.round(3 + starGlowIntensity * 4)}px ${activeStarGlow.innerGlowHex}`
                        : 'none',
                  }}
                />
              </ColorTooltip>
              <span>Star Glow</span>
              <input
                id="star-glow-intensity-slider"
                type="range"
                min={MIN_STAR_GLOW_INTENSITY}
                max={MAX_STAR_GLOW_INTENSITY}
                step={0.05}
                value={starGlowIntensity}
                aria-label="Star glow intensity"
                onChange={(e) => onUpdateSettings({ starGlowIntensity: Number(e.target.value) })}
                className="orrery-slider w-14 sm:w-16"
              />
              <button
                type="button"
                onDoubleClick={() =>
                  onUpdateSettings({ starGlowIntensity: DEFAULT_STAR_GLOW_INTENSITY })
                }
                title="Double-click to reset star glow to 100%"
                className="font-mono-tabular text-xs font-medium w-9 text-right whitespace-nowrap cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 rounded"
                style={{ color: activeStarGlow.innerGlowHex }}
              >
                {Math.round(starGlowIntensity * 100)}%
              </button>
              <span className="font-mono-tabular text-[10px] text-slate-400 whitespace-nowrap">
                {activeStarGlow.mkCode}
              </span>
            </label>

            <button
              type="button"
              onClick={() => onToggleSetting('showBloomLensFlares')}
              aria-pressed={showBloomLensFlares}
              title={`Toggle HDR post-processing bloom & dynamic camera-angle lens flares · ${activeStarOptics.shortLabel} (Shift+B)`}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                showBloomLensFlares
                  ? 'bg-amber-500/15 text-amber-200 border border-amber-400/40'
                  : 'bg-[#070b14] text-slate-400 border border-slate-800 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Bloom &amp; Flares</span>
              <span className="hidden lg:inline font-mono-tabular text-[10px] opacity-80">
                {activeStarOptics.luminosityClass}
              </span>
            </button>

            {headsetFitsLine1 && (
              <>
                <div className="w-px h-4 bg-slate-800 shrink-0" aria-hidden="true" />
                {headsetQualityControl}
              </>
            )}
          </div>
        )}
        </div>

        {!menuBarOnly && !isPhone && (
        /* Row 2 (iPad landscape & desktop): 7 controls in order (+ Headset fallback when narrow) */
        <div
          data-testid="dock-line-2"
          className="flex flex-wrap hud-short-dock-strip items-center gap-1.5 pt-1.5 border-t border-slate-800/80 min-w-0"
        >
          {/* 1. Lighting environment */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="min-[1600px]:hidden text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
              Lighting
            </span>
            <span className="hidden min-[1600px]:inline text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
              Lighting Environment
            </span>
            <div
              role="group"
              aria-label="Lighting environment presets"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              {LIGHTING_ENVIRONMENT_PRESETS.map((preset) => {
                const isActive = lightingEnvironment === preset.id;
                return (
                  <ColorTooltip
                    key={preset.id}
                    spec={buildLightingPresetTooltipSpec(preset)}
                    placement="top"
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ lightingEnvironment: preset.id })}
                      aria-pressed={isActive}
                      className={`flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                        isActive
                          ? preset.activeButtonClass
                          : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full shrink-0 border border-white/25"
                        style={{
                          background: `linear-gradient(135deg, ${preset.swatchColors[0]} 0%, ${preset.swatchColors[0]} 48%, ${preset.swatchColors[1]} 52%, ${preset.swatchColors[1]} 100%)`,
                        }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  </ColorTooltip>
                );
              })}
            </div>
          </div>

          {/* 2. Dynamic Lighting */}
          <button
            type="button"
            onClick={() => onToggleSetting('dynamicLighting')}
            aria-pressed={dynamicLighting}
            title="Toggle ray-traced planetary, ring & moon eclipse shadows (Y)"
            className={`flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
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

          {/* 3. Ambient Starlight */}
          <button
            type="button"
            onClick={() => onToggleSetting('ambientLightEnabled')}
            aria-pressed={ambientLightEnabled}
            title="Toggle ambient starlight fill on planet night sides (A)"
            className={`flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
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

          {/* 4. Fine-Tune */}
          <button
            ref={lightingFineTuneBtnRef}
            type="button"
            aria-expanded={lightingFineTuneOpen}
            aria-haspopup="dialog"
            onClick={() => {
              setOrbitColorsOpen(false);
              setVrEnvOpen(false);
              setArHubOpen(false);
              setSpeedPresetsOpen(false);
              setCameraSpringOpen(false);
              setLightingFineTuneOpen((o) => !o);
            }}
            title="Fine-tune ambient lighting and directional sunlight intensity"
            className={`flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
              lightingFineTuneOpen || isLightingCustomized
                ? 'bg-amber-500/18 text-amber-100 border-amber-400/55'
                : 'bg-[#070b14] text-slate-300 border-slate-800 hover:text-white hover:border-slate-700'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
            <span>Fine-Tune</span>
            {isLightingCustomized && (
              <span className="font-mono-tabular text-[10px] text-amber-300">
                · {Math.round(ambientLightIntensity * 100)}/{Math.round(directionalSunlightIntensity * 100)}
              </span>
            )}
          </button>

          {/* 5. Procedural / Real Albedo Maps */}
          <div
            role="group"
            aria-label="Planetary surface material source"
            className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
          >
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  surfaceMaterialSource: 'procedural',
                  ...(surfaceColorMode === 'false-albedo' ? { surfaceColorMode: 'true-color' } : {}),
                })
              }
              aria-pressed={surfaceMaterialSource === 'procedural'}
              title="Use real-time procedural planetary surface textures (Shift+M)"
              className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                surfaceMaterialSource === 'procedural'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              Procedural
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  surfaceMaterialSource: 'albedo-map',
                  surfaceColorMode: 'true-color',
                })
              }
              aria-pressed={surfaceMaterialSource === 'albedo-map'}
              title="Switch major Solar System planets and moons to real-world planetary albedo maps (Shift+M)"
              className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                surfaceMaterialSource === 'albedo-map'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/55'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              Real Albedo Maps
            </button>
          </div>

          {/* 6. Sky */}
          <div
            role="group"
            aria-label="Sky background mode"
            className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
          >
            <span className="px-1 text-[10px] font-medium text-slate-500 whitespace-nowrap select-none">
              Sky:
            </span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ skyBackgroundMode: 'real-photo' })}
              aria-pressed={skyBackgroundMode === 'real-photo'}
              title="Real ESO Milky Way all-sky panorama (Credit: ESO/S. Brunier, CC BY 4.0)"
              className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 ${
                skyBackgroundMode === 'real-photo'
                  ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/55'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              Real photo
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ skyBackgroundMode: 'simple-stars' })}
              aria-pressed={skyBackgroundMode === 'simple-stars'}
              title="Lightweight procedural starfield backdrop"
              className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/60 ${
                skyBackgroundMode === 'simple-stars'
                  ? 'bg-slate-700/50 text-slate-100 border border-slate-500/60'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              Simple stars
            </button>
          </div>

          {/* 7. Stars */}
          <div
            role="group"
            aria-label="Real stars catalogue density"
            className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
          >
            <span className="px-1 text-[10px] font-medium text-slate-500 whitespace-nowrap select-none">
              Stars:
            </span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ starsMode: 'off' })}
              aria-pressed={starsMode === 'off'}
              title="Hide background stars"
              className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/60 ${
                starsMode === 'off'
                  ? 'bg-slate-700/50 text-slate-100 border border-slate-500/60'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              Off
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ starsMode: 'bright' })}
              aria-pressed={starsMode === 'bright'}
              title="Real naked-eye stars from HYG v4.4 (magnitude ≤ 6.5, ~8,900 stars)"
              className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 ${
                starsMode === 'bright'
                  ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/55'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              Bright
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ starsMode: 'all' })}
              aria-pressed={starsMode === 'all'}
              title="Full HYG v4.4 catalogue (~120,000 real stars; capped at Bright in headset Smooth mode)"
              className={`px-1.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                starsMode === 'all'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/55'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              All
            </button>
          </div>

          {/* Fallback when line 1 is too narrow to hold Headset */}
          {!headsetFitsLine1 && headsetQualityControl}
        </div>
        )}

        {!menuBarOnly && isPhone && (
          <>
        {/* Phone Row 2: Global Scene Lighting & Surface Albedo Controls (kept until 26f Look menu) */}
        <div className="flex flex-col gap-1.5 pt-1.5 border-t border-slate-800/80">
          <DockScrollRow className="flex flex-nowrap items-center gap-2 overflow-x-auto orrery-scroll w-full min-w-0 pb-0.5">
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
                onChange={(e) => onUpdateSettings({ sunIntensity: Number(e.target.value) })}
                className="orrery-slider w-14"
              />
              <span className="font-mono-tabular text-xs font-medium text-amber-300 w-9 text-right whitespace-nowrap">
                {Math.round(sunIntensity * 100)}%
              </span>
            </label>

            <label
              htmlFor="star-glow-intensity-slider"
              className="flex items-center gap-1.5 text-xs text-slate-300 whitespace-nowrap shrink-0"
            >
              <ColorTooltip spec={starGlowTooltipSpec} placement="top" delayMs={80}>
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20 cursor-help"
                  style={{
                    background: `radial-gradient(circle at 42% 42%, ${activeStarGlow.coreHex} 0%, ${activeStarGlow.innerGlowHex} 52%, ${activeStarGlow.outerGlowHex} 100%)`,
                    opacity: Math.max(0.32, Math.min(1, 0.35 + starGlowIntensity * 0.45)),
                    boxShadow:
                      starGlowIntensity > 0.05
                        ? `0 0 ${Math.round(3 + starGlowIntensity * 4)}px ${activeStarGlow.innerGlowHex}`
                        : 'none',
                  }}
                />
              </ColorTooltip>
              <span>Star Glow</span>
              <input
                id="star-glow-intensity-slider"
                type="range"
                min={MIN_STAR_GLOW_INTENSITY}
                max={MAX_STAR_GLOW_INTENSITY}
                step={0.05}
                value={starGlowIntensity}
                aria-label="Star glow intensity"
                onChange={(e) => onUpdateSettings({ starGlowIntensity: Number(e.target.value) })}
                className="orrery-slider w-14"
              />
              <button
                type="button"
                onDoubleClick={() =>
                  onUpdateSettings({ starGlowIntensity: DEFAULT_STAR_GLOW_INTENSITY })
                }
                title="Double-click to reset star glow to 100%"
                className="font-mono-tabular text-xs font-medium w-9 text-right whitespace-nowrap cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 rounded"
                style={{ color: activeStarGlow.innerGlowHex }}
              >
                {Math.round(starGlowIntensity * 100)}%
              </button>
            </label>

            <button
              type="button"
              onClick={() => onToggleSetting('showBloomLensFlares')}
              aria-pressed={showBloomLensFlares}
              title={`Toggle HDR post-processing bloom & dynamic camera-angle lens flares · ${activeStarOptics.shortLabel} (Shift+B)`}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                showBloomLensFlares
                  ? 'bg-amber-500/15 text-amber-200 border border-amber-400/40'
                  : 'bg-[#070b14] text-slate-400 border border-slate-800 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Bloom &amp; Flares</span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                Lighting Environment
              </span>
              <div
                role="group"
                aria-label="Lighting environment presets"
                className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
              >
                {LIGHTING_ENVIRONMENT_PRESETS.map((preset) => {
                  const isActive = lightingEnvironment === preset.id;
                  return (
                    <ColorTooltip
                      key={preset.id}
                      spec={buildLightingPresetTooltipSpec(preset)}
                      placement="top"
                    >
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ lightingEnvironment: preset.id })}
                        aria-pressed={isActive}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                          isActive
                            ? preset.activeButtonClass
                            : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
                          style={{
                            background: `linear-gradient(135deg, ${preset.swatchColors[0]} 0%, ${preset.swatchColors[0]} 48%, ${preset.swatchColors[1]} 52%, ${preset.swatchColors[1]} 100%)`,
                          }}
                        />
                        <span>{preset.label}</span>
                      </button>
                    </ColorTooltip>
                  );
                })}
              </div>
              <button
                ref={lightingFineTuneBtnRef}
                type="button"
                aria-expanded={lightingFineTuneOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setOrbitColorsOpen(false);
                  setVrEnvOpen(false);
                  setArHubOpen(false);
                  setSpeedPresetsOpen(false);
                  setCameraSpringOpen(false);
                  setLightingFineTuneOpen((o) => !o);
                }}
                title="Fine-tune ambient lighting and directional sunlight intensity"
                className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                  lightingFineTuneOpen || isLightingCustomized
                    ? 'bg-amber-500/18 text-amber-100 border-amber-400/55'
                    : 'bg-[#070b14] text-slate-300 border-slate-800 hover:text-white hover:border-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
                <span>Fine-Tune</span>
              </button>
            </div>

            <div
              role="group"
              aria-label="Planetary surface material source"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    surfaceMaterialSource: 'procedural',
                    ...(surfaceColorMode === 'false-albedo' ? { surfaceColorMode: 'true-color' } : {}),
                  })
                }
                aria-pressed={surfaceMaterialSource === 'procedural'}
                title="Use real-time procedural planetary surface textures (Shift+M)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                  surfaceMaterialSource === 'procedural'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                Procedural
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    surfaceMaterialSource: 'albedo-map',
                    surfaceColorMode: 'true-color',
                  })
                }
                aria-pressed={surfaceMaterialSource === 'albedo-map'}
                title="Switch major Solar System planets and moons to real-world planetary albedo maps (Shift+M)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                  surfaceMaterialSource === 'albedo-map'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                Real Albedo Maps
              </button>
            </div>

            <div
              role="group"
              aria-label="Sky background mode"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              <span className="px-1.5 text-[10px] font-medium text-slate-500 whitespace-nowrap select-none">
                Sky:
              </span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ skyBackgroundMode: 'real-photo' })}
                aria-pressed={skyBackgroundMode === 'real-photo'}
                title="Real ESO Milky Way all-sky panorama (Credit: ESO/S. Brunier, CC BY 4.0)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 ${
                  skyBackgroundMode === 'real-photo'
                    ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                Real photo
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ skyBackgroundMode: 'simple-stars' })}
                aria-pressed={skyBackgroundMode === 'simple-stars'}
                title="Lightweight procedural starfield backdrop"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/60 ${
                  skyBackgroundMode === 'simple-stars'
                    ? 'bg-slate-700/50 text-slate-100 border border-slate-500/60'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                Simple stars
              </button>
            </div>

            <div
              role="group"
              aria-label="Real stars catalogue density"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              <span className="px-1.5 text-[10px] font-medium text-slate-500 whitespace-nowrap select-none">
                Stars:
              </span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ starsMode: 'off' })}
                aria-pressed={starsMode === 'off'}
                title="Hide background stars"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/60 ${
                  starsMode === 'off'
                    ? 'bg-slate-700/50 text-slate-100 border border-slate-500/60'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                Off
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ starsMode: 'bright' })}
                aria-pressed={starsMode === 'bright'}
                title="Real naked-eye stars from HYG v4.4 (magnitude ≤ 6.5, ~8,900 stars)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 ${
                  starsMode === 'bright'
                    ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                Bright
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ starsMode: 'all' })}
                aria-pressed={starsMode === 'all'}
                title="Full HYG v4.4 catalogue (~120,000 real stars; capped at Bright in headset Smooth mode)"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                  starsMode === 'all'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                All
              </button>
            </div>

            <div
              role="group"
              aria-label="Headset quality setting"
              className="flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-800 bg-[#070b14] shrink-0"
            >
              <span className="px-1.5 text-[10px] font-medium text-slate-500 whitespace-nowrap select-none">
                Headset:
              </span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ headsetQuality: 'smooth' })}
                aria-pressed={headsetQuality === 'smooth'}
                title="Smooth headset mode: hides heavy optional overlays and caps planet & sky textures to 2048 px while in VR/AR"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
                  headsetQuality === 'smooth'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                Smooth
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ headsetQuality: 'full' })}
                aria-pressed={headsetQuality === 'full'}
                title="Full headset mode: keeps all overlays and full desktop texture resolution in VR/AR"
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                  headsetQuality === 'full'
                    ? 'bg-violet-500/20 text-violet-200 border border-violet-400/55'
                    : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                Full
              </button>
            </div>
          </DockScrollRow>

          {/* Lighting toggles kept in the dock for the Look menu (prompt 26f) */}
          <div className="flex flex-wrap items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleSetting('dynamicLighting')}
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
              onClick={() => onToggleSetting('ambientLightEnabled')}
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
          </div>
        </div>
          </>
        )}
      </div>
      </div>
      </div>
    </div>
  );
};
