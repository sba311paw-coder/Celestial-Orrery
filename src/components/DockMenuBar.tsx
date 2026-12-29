import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  Box,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Eye,
  Gauge,
  Glasses,
  Layers,
  Lock,
  MoreHorizontal,
  Navigation,
  Orbit,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Scan,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CAMERA_EASING_PRESETS,
  CameraEasingId,
  CameraEasingPreset,
  SpringDerivedMetrics,
  SpringPhysicsParams,
} from '../data/cameraEasing';
import {
  FastTravelTransitState,
  formatFastTravelDistanceAU,
  formatFastTravelPeriod,
} from '../data/fastTravel';
import {
  buildGoToMenuItems,
  DOCK_MENU_BAR_SIZING,
  filterGoToMenuItems,
  GoToMenuItem,
} from '../data/goToMenu';
import { HabitabilityTier } from '../data/habitability';
import {
  DEFAULT_LAGRANGE_GLOW_INTENSITY,
  MAX_LAGRANGE_GLOW_INTENSITY,
  MIN_LAGRANGE_GLOW_INTENSITY,
} from '../data/lagrangeNotifications';
import {
  countActiveLayers,
  filterLayerItems,
  getTurnAllOffPatch,
  isLayerItemActive,
  LAYER_MENU_ITEMS,
  LAYER_SECTIONS,
  LayerMenuItem,
} from '../data/layersMenu';
import { isAppPhone } from '../native/appPhone';
import { showKeyHints, withKey } from '../native/keyHints';
import {
  computeMenuBarLayout,
  MENU_BAR_BREAKPOINT_PX,
} from '../data/menuBarLayout';
import {
  INLINE_ORBIT_SPEED_PRESETS,
  OrbitSpeedPreset,
  REAL_TIME_DAYS_PER_SEC,
} from '../data/orbitSpeedPresets';
import { formatLightYears } from '../data/starClusterCatalog';
import { StarSystemData } from '../data/systems';
import {
  formatShortSpeedReadout,
  formatSpeedAriaValueText,
  formatSpeedForReadout,
  getQuickTimePresetLabel,
} from '../data/timeMenu';
import { sliderToSpeed, speedToSlider } from '../data/timeScaleEasing';
import { readClock } from '../data/clockState';
import { VrEnvironmentId, VrEnvironmentPreset } from '../data/vrEnvironments';
import {
  BooleanDisplaySettingKey,
  OrreryDisplaySettings,
} from '../types/displaySettings';
import { CameraViewMode } from './OrreryViewport';
import { WebXrStatusSnapshot } from '../three/webXrController';
import { hasCustomLookSettings } from '../data/lookMenu';
import { DockMenuPanel } from './DockMenuPanel';
import { DockSheetFoldButton } from './SheetFold';
import { GlassModeControl } from './GlassModeControl';
import { unfoldPhoneSheet } from '../data/phoneSheetStack';

const LazyLookMenuPanel = lazy(() =>
  import('./LookMenuPanel').then((mod) => ({ default: mod.LookMenuPanel }))
);

export const GO_TO_MENU_ID = 'dock-goto-menu';
export const TIME_MENU_ID = 'dock-time-menu';
export const VIEW_MENU_ID = 'dock-view-menu';
export const LAYERS_MENU_ID = 'dock-layers-menu';
export const LOOK_MENU_ID = 'dock-look-menu';

const VIEW_CAMERA_MODES: Array<{
  id: CameraViewMode;
  label: string;
  description: string;
}> = [
  {
    id: 'top-down',
    label: 'Top-Down',
    description: 'Flat overhead view of orbits',
  },
  {
    id: 'isometric',
    label: 'Isometric',
    description: 'Angled 3D overview of the system',
  },
  {
    id: 'system-follow',
    label: 'System Follow',
    description: 'Follow the active system as it moves',
  },
];

export type ActiveDockMenuId = 'goto' | 'time' | 'view' | 'layers' | 'look' | 'more' | null;

export interface DockMenuBarProps {
  system: StarSystemData;
  systems: StarSystemData[];
  focusedBodyId: string | null;
  galaxyView: boolean;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onResetOverview: () => void;
  onFocusSun?: () => void;
  onSelectBody: (bodyId: string) => void;
  onFastTravel: (systemId: string, planetId: string | null) => void;
  onToggleGalaxyView: () => void;
  fastTravelTransit: FastTravelTransitState | null;
  discoveryMode: boolean;
  discoveryMatchIds?: Record<string, HabitabilityTier>;
  dockCollapsed: boolean;
  // Time menu props
  timeScaleDaysPerSec: number;
  effectiveTimeScale?: number;
  isTimeScaleTransitioning?: boolean;
  onChangeTimeScale: (val: number) => void;
  onResetEpoch: () => void;
  formattedEpoch?: string;
  onJumpToDate?: (dateStr: string) => void;
  usingHorizonsPositions?: boolean;
  horizonsRangeLabel?: string;
  onOpenSpeedPresets: () => void;
  timeBtnRef?: React.RefObject<HTMLButtonElement | null>;
  // Camera & View menu props
  cameraViewMode: CameraViewMode;
  onChangeCameraViewMode: (mode: CameraViewMode) => void;
  orbitSnap?: boolean;
  onToggleOrbitSnap?: () => void;
  autoAnimateTransitions?: boolean;
  onToggleAutoAnimateTransitions?: () => void;
  webXrStatus: WebXrStatusSnapshot;
  onToggleVrMode: () => void;
  onToggleArMode: () => void;
  vrEnvironment: VrEnvironmentId;
  activeVrEnvPreset: VrEnvironmentPreset;
  eclipseDilatedSpeed?: number | null;
  onOpenArHub: () => void;
  onOpenVrEnv: () => void;
  viewBtnRef?: React.RefObject<HTMLButtonElement | null>;
  // Layers menu props
  displaySettings: OrreryDisplaySettings;
  onToggleSetting: (key: BooleanDisplaySettingKey) => void;
  onUpdateSettings: (patch: Partial<OrreryDisplaySettings>) => void;
  eclipseAutoSlow?: boolean;
  onToggleEclipseAutoSlow?: () => void;
  customBodiesOpen?: boolean;
  customBodiesCount?: number;
  onToggleCustomBodies?: () => void;
  customizedOrbitCount?: number;
  onOpenOrbitColors: () => void;
  layersBtnRef?: React.RefObject<HTMLButtonElement | null>;
  // Travel settings (inside collapsed disclosure at bottom of Go to menu)
  cameraEasingCurve: CameraEasingId;
  isCameraSpringCustomized: boolean;
  activeEasingPreset: CameraEasingPreset;
  effectiveCameraSpring: SpringPhysicsParams;
  activeEasingSpringMetrics: SpringDerivedMetrics;
  activeEasingSparklinePath: string;
  springRegimeLabel: string;
  showTrajectoryParticles: boolean;
  onToggleTrajectoryParticles: () => void;
  onSelectEasingPreset: (presetId: CameraEasingId) => void;
  onOpenCameraSpring: () => void;
  onOpenLightingFineTune?: () => void;
  isPhone?: boolean;
  isPhoneLandscape?: boolean;
  phoneCardOpen?: boolean;
  phoneEventsCount?: number;
  phoneEventsOpen?: boolean;
  onTogglePhoneEvents?: () => void;
  phoneNextEventText?: string | null;
  showInlineNextEvent?: boolean;
  onBeforeOpenMenu?: () => void;
  onMenuOpenChange?: (open: boolean) => void;
  onAnyDockMenuOpenChange?: (open: boolean) => void;
}

function readInitialBarWidth(): number {
  if (typeof window === 'undefined') return 640;
  return Math.max(280, window.innerWidth - 32);
}

export const DockMenuBar: React.FC<DockMenuBarProps> = ({
  system,
  systems,
  focusedBodyId,
  galaxyView,
  isPlaying,
  onTogglePlay,
  onResetOverview,
  onFocusSun,
  onSelectBody,
  onFastTravel,
  onToggleGalaxyView,
  fastTravelTransit,
  discoveryMode,
  discoveryMatchIds,
  dockCollapsed,
  timeScaleDaysPerSec,
  effectiveTimeScale,
  isTimeScaleTransitioning = false,
  onChangeTimeScale,
  onResetEpoch,
  formattedEpoch = '',
  onJumpToDate,
  usingHorizonsPositions = false,
  horizonsRangeLabel = '2026-01-01 – 2029-01-01',
  onOpenSpeedPresets,
  timeBtnRef: externalTimeBtnRef,
  cameraViewMode,
  onChangeCameraViewMode,
  orbitSnap = false,
  onToggleOrbitSnap,
  autoAnimateTransitions = false,
  onToggleAutoAnimateTransitions,
  webXrStatus,
  onToggleVrMode,
  onToggleArMode,
  vrEnvironment,
  activeVrEnvPreset,
  eclipseDilatedSpeed = null,
  onOpenArHub,
  onOpenVrEnv,
  viewBtnRef: externalViewBtnRef,
  displaySettings,
  onToggleSetting,
  onUpdateSettings,
  eclipseAutoSlow = false,
  onToggleEclipseAutoSlow,
  customBodiesOpen = false,
  customBodiesCount = 0,
  onToggleCustomBodies,
  customizedOrbitCount = 0,
  onOpenOrbitColors,
  layersBtnRef: externalLayersBtnRef,
  cameraEasingCurve,
  isCameraSpringCustomized,
  activeEasingPreset,
  effectiveCameraSpring,
  activeEasingSpringMetrics,
  activeEasingSparklinePath,
  springRegimeLabel,
  showTrajectoryParticles,
  onToggleTrajectoryParticles,
  onSelectEasingPreset,
  onOpenCameraSpring,
  onOpenLightingFineTune,
  isPhone = false,
  isPhoneLandscape = false,
  phoneCardOpen = false,
  phoneEventsCount = 0,
  phoneEventsOpen = false,
  onTogglePhoneEvents,
  phoneNextEventText = null,
  showInlineNextEvent = false,
  onBeforeOpenMenu,
  onMenuOpenChange,
  onAnyDockMenuOpenChange,
}) => {
  const [openMenu, setOpenMenu] = useState<ActiveDockMenuId>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [layersFilterQuery, setLayersFilterQuery] = useState('');
  const [travelSettingsOpen, setTravelSettingsOpen] = useState(false);
  const [isEditingDate, setIsEditingDate] = useState(false);
  const [draftDate, setDraftDate] = useState(formattedEpoch);
  const [barWidthPx, setBarWidthPx] = useState<number>(readInitialBarWidth);

  const barRef = useRef<HTMLDivElement | null>(null);
  const goToBtnRef = useRef<HTMLButtonElement | null>(null);
  const internalTimeBtnRef = useRef<HTMLButtonElement | null>(null);
  const internalViewBtnRef = useRef<HTMLButtonElement | null>(null);
  const internalLayersBtnRef = useRef<HTMLButtonElement | null>(null);
  const lookBtnRef = useRef<HTMLButtonElement | null>(null);
  const speedSliderRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const layersSearchInputRef = useRef<HTMLInputElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRestoreRef = useRef<'goto' | 'time' | 'view' | 'layers' | 'look' | null>(null);

  const setTimeBtnRef = useCallback(
    (node: HTMLButtonElement | null) => {
      internalTimeBtnRef.current = node;
      if (externalTimeBtnRef) {
        (externalTimeBtnRef as React.MutableRefObject<HTMLButtonElement | null>).current = node;
      }
    },
    [externalTimeBtnRef]
  );

  const setViewBtnRef = useCallback(
    (node: HTMLButtonElement | null) => {
      internalViewBtnRef.current = node;
      if (externalViewBtnRef) {
        (externalViewBtnRef as React.MutableRefObject<HTMLButtonElement | null>).current = node;
      }
    },
    [externalViewBtnRef]
  );

  const setLayersBtnRef = useCallback(
    (node: HTMLButtonElement | null) => {
      internalLayersBtnRef.current = node;
      if (externalLayersBtnRef) {
        (externalLayersBtnRef as React.MutableRefObject<HTMLButtonElement | null>).current = node;
      }
    },
    [externalLayersBtnRef]
  );

  // Measure dock bar width so we switch stacked (<480px) vs inline (>=480px) accurately
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const measure = () => {
      const next = el.clientWidth;
      if (next > 0) setBarWidthPx(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const barLayout = useMemo(
    () => computeMenuBarLayout(barWidthPx, isPhone ? 6 : 5),
    [barWidthPx, isPhone]
  );
  const isPortraitPhone = isPhone && !isPhoneLandscape;
  const isStacked = isPortraitPhone || (!isPhoneLandscape && barLayout.mode === 'stacked');
  const isCompactPhoneBar = isStacked || isPhoneLandscape;

  const isGoToOpen = openMenu === 'goto';
  const isTimeOpen = openMenu === 'time';
  const isViewOpen = openMenu === 'view';
  const isLayersOpen = openMenu === 'layers';
  const isLookOpen = openMenu === 'look';
  const isMoreOpen = openMenu === 'more';
  const hasCustomLook = useMemo(
    () => hasCustomLookSettings(displaySettings),
    [displaySettings]
  );
  const isVrActive = webXrStatus.isPresenting && webXrStatus.activeMode === 'vr';
  const isArActive = webXrStatus.isPresenting && webXrStatus.activeMode === 'ar';
  const isVrUnsupported = webXrStatus.support !== 'supported' && !isVrActive;
  const isArUnsupported = webXrStatus.arSupport !== 'supported' && !isArActive;

  const direction = timeScaleDaysPerSec < 0 ? -1 : 1;
  const absSpeed = Math.abs(timeScaleDaysPerSec);
  const handleFlipDirection = useCallback(() => {
    onChangeTimeScale(-timeScaleDaysPerSec);
  }, [onChangeTimeScale, timeScaleDaysPerSec]);

  // A phone shows the speed time really runs at, including eclipse slow motion.
  const clock = readClock({
    isPlaying,
    speed: timeScaleDaysPerSec,
    eclipseSpeed: isPhone ? eclipseDilatedSpeed : null,
  });
  const speedReadoutLabel = clock.label;
  const speedAriaValueText = formatSpeedAriaValueText(clock.shownSpeed, isPlaying);
  const sliderVal = clock.sliderValue;
  const isRealtimeSelected = clock.isRealtime;
  const shortSpeedReadout = formatShortSpeedReadout(speedReadoutLabel);

  // iPhone keeps the date field focused after a button tap, so drop its draft by hand.
  const handleResetToToday = () => {
    setIsEditingDate(false);
    dateInputRef.current?.blur();
    onResetEpoch();
  };

  const fullMenuData = useMemo(
    () =>
      buildGoToMenuItems(systems, system.id, {
        focusedBodyId,
        galaxyView,
        discoveryMode,
        discoveryMatchIds,
      }),
    [systems, system.id, focusedBodyId, galaxyView, discoveryMode, discoveryMatchIds]
  );

  const showFilter = fullMenuData.totalCount > DOCK_MENU_BAR_SIZING.filterThreshold;

  const visibleMenuData = useMemo(
    () => (showFilter ? filterGoToMenuItems(fullMenuData, filterQuery) : fullMenuData),
    [fullMenuData, filterQuery, showFilter]
  );

  const availableLayerItems = useMemo(
    () =>
      LAYER_MENU_ITEMS.filter((item) => {
        if (item.actionId === 'custom-orbits' && !onToggleCustomBodies) return false;
        if (item.callbackId === 'eclipseAutoSlow' && !onToggleEclipseAutoSlow) return false;
        return true;
      }),
    [onToggleCustomBodies, onToggleEclipseAutoSlow]
  );

  const activeLayerCount = useMemo(
    () =>
      countActiveLayers(displaySettings, {
        eclipseAutoSlow,
        hasEclipseAutoSlow: Boolean(onToggleEclipseAutoSlow),
      }),
    [displaySettings, eclipseAutoSlow, onToggleEclipseAutoSlow]
  );

  const filteredLayerItems = useMemo(
    () => filterLayerItems(availableLayerItems, layersFilterQuery),
    [availableLayerItems, layersFilterQuery]
  );

  const activeLayerItemsNow = useMemo(
    () =>
      filteredLayerItems.filter((item) =>
        isLayerItemActive(item, displaySettings, eclipseAutoSlow)
      ),
    [filteredLayerItems, displaySettings, eclipseAutoSlow]
  );

  const hasOptionalLayerOn = useMemo(
    () =>
      availableLayerItems.some(
        (item) =>
          (item.kind === 'toggle' || item.kind === 'segmented') &&
          !item.preserveOnTurnAllOff &&
          isLayerItemActive(item, displaySettings, eclipseAutoSlow)
      ),
    [availableLayerItems, displaySettings, eclipseAutoSlow]
  );

  const handleTurnAllLayersOff = useCallback(() => {
    const patch = getTurnAllOffPatch();
    onUpdateSettings(patch);
    if (eclipseAutoSlow && onToggleEclipseAutoSlow) {
      onToggleEclipseAutoSlow();
    }
  }, [onUpdateSettings, eclipseAutoSlow, onToggleEclipseAutoSlow]);

  const setActiveMenu = useCallback(
    (
      next: ActiveDockMenuId,
      restoreTarget: 'goto' | 'time' | 'view' | 'layers' | 'look' | 'more' | null = null
    ) => {
      pendingFocusRestoreRef.current = restoreTarget === 'more' ? null : restoreTarget;
      setOpenMenu(next);
      onMenuOpenChange?.(next === 'goto');
      onAnyDockMenuOpenChange?.(next !== null);
      if (next !== 'goto') {
        setFilterQuery('');
        setTravelSettingsOpen(false);
      }
      if (next !== 'time') {
        setIsEditingDate(false);
      }
      if (next !== 'layers') {
        setLayersFilterQuery('');
      }
    },
    [onMenuOpenChange, onAnyDockMenuOpenChange]
  );

  const openSpecificMenu = useCallback(
    (target: 'goto' | 'time' | 'view' | 'layers' | 'look' | 'more') => {
      onBeforeOpenMenu?.();
      setActiveMenu(target, null);
    },
    [onBeforeOpenMenu, setActiveMenu]
  );

  const closeActiveMenu = useCallback(
    (target: 'goto' | 'time' | 'view' | 'layers' | 'look', restoreFocus = true) => {
      setActiveMenu(null, restoreFocus ? target : null);
    },
    [setActiveMenu]
  );

  // Restore focus to anchor button when parent-triggered close requests it
  useEffect(() => {
    if (openMenu === null && pendingFocusRestoreRef.current) {
      const target = pendingFocusRestoreRef.current;
      pendingFocusRestoreRef.current = null;
      if (target === 'goto') {
        goToBtnRef.current?.focus();
      } else if (target === 'time') {
        internalTimeBtnRef.current?.focus();
      } else if (target === 'view') {
        internalViewBtnRef.current?.focus();
      } else if (target === 'look') {
        lookBtnRef.current?.focus();
      } else {
        internalLayersBtnRef.current?.focus();
      }
    }
  }, [openMenu]);

  // Close menus if the dock collapses
  useEffect(() => {
    if (dockCollapsed && openMenu !== null) {
      setActiveMenu(null, null);
    }
  }, [dockCollapsed, openMenu, setActiveMenu]);

  const handleSelectGoToItem = useCallback(
    (item: GoToMenuItem) => {
      closeActiveMenu('goto', true);
      switch (item.kind) {
        case 'overview':
          onResetOverview();
          break;
        case 'star':
          if (system.id === 'solar' && onFocusSun) {
            onFocusSun();
          } else if (item.bodyId) {
            onSelectBody(item.bodyId);
          }
          break;
        case 'planet':
          if (item.systemId && item.bodyId) {
            onFastTravel(item.systemId, item.bodyId);
          }
          break;
        case 'system':
          if (item.systemId) {
            onFastTravel(item.systemId, null);
          }
          break;
        case 'galaxy':
          onToggleGalaxyView();
          break;
      }
    },
    [
      system.id,
      onResetOverview,
      onFocusSun,
      onSelectBody,
      onFastTravel,
      onToggleGalaxyView,
      closeActiveMenu,
    ]
  );

  const handleGoToPanelKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' && document.activeElement === filterInputRef.current) {
        const firstItem = visibleMenuData.allItems[0];
        if (firstItem) {
          e.preventDefault();
          handleSelectGoToItem(firstItem);
        }
      }
    },
    [visibleMenuData.allItems, handleSelectGoToItem]
  );

  const handleLayersPanelKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (e.key === ' ' || e.code === 'Space') {
        // Never let global Space (Play/Pause) hijack search typing or checkbox toggles
        e.nativeEvent.stopPropagation();
        if (activeEl === layersSearchInputRef.current) {
          return;
        }
        if (activeEl?.getAttribute('role') === 'menuitemcheckbox') {
          e.preventDefault();
          activeEl.click();
        }
      }
    },
    []
  );

  const handleToggleLayerItem = useCallback(
    (item: LayerMenuItem) => {
      if (item.settingKey) {
        onToggleSetting(item.settingKey);
      } else if (item.callbackId === 'eclipseAutoSlow' && onToggleEclipseAutoSlow) {
        onToggleEclipseAutoSlow();
      }
    },
    [onToggleSetting, onToggleEclipseAutoSlow]
  );

  const renderLayerRow = (item: LayerMenuItem, keyPrefix = '') => {
    if (item.kind === 'slider') {
      const glowValue = displaySettings.lagrangeCrossingGlowIntensity;
      return (
        <div
          key={`${keyPrefix}${item.id}`}
          className="px-3 py-2 rounded-lg bg-slate-900/50 border border-slate-800/70 space-y-1.5 mx-1 my-1"
        >
          <label
            htmlFor="lagrange-crossing-glow-slider"
            className="flex items-center justify-between gap-2 min-h-[20px]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-amber-300/70"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(254, 240, 138, 0.95) 0%, rgba(251, 191, 36, 0.85) 55%, rgba(56, 189, 248, 0.5) 100%)',
                    opacity: Math.max(0.35, Math.min(1, 0.35 + glowValue * 0.4)),
                    boxShadow: `0 0 ${Math.round(3 + glowValue * 5)}px rgba(251, 191, 36, ${Math.min(0.95, 0.32 + glowValue * 0.32)})`,
                  }}
                />
                <span className="text-[13px] font-medium text-slate-100 leading-snug">
                  {item.label}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 leading-tight mt-0.5">
                {item.description}
              </div>
            </div>
            <button
              type="button"
              onDoubleClick={() =>
                onUpdateSettings({
                  lagrangeCrossingGlowIntensity: DEFAULT_LAGRANGE_GLOW_INTENSITY,
                })
              }
              title="Double-click to reset Lagrange crossing glow intensity to 100%"
              className="font-mono-tabular text-[11px] font-medium text-amber-300 min-w-[44px] min-h-[32px] text-right whitespace-nowrap cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 rounded shrink-0"
            >
              {Math.round(glowValue * 100)}%
            </button>
          </label>
          <div className="flex items-center min-h-[44px]">
            <input
              id="lagrange-crossing-glow-slider"
              type="range"
              min={MIN_LAGRANGE_GLOW_INTENSITY}
              max={MAX_LAGRANGE_GLOW_INTENSITY}
              step={0.05}
              value={glowValue}
              aria-label="Lagrange crossing glow intensity"
              onChange={(e) =>
                onUpdateSettings({ lagrangeCrossingGlowIntensity: Number(e.target.value) })
              }
              className="orrery-slider w-full cursor-pointer"
            />
          </div>
        </div>
      );
    }

    if (item.kind === 'segmented' && item.id === 'surface-color-mode') {
      const mode = displaySettings.surfaceColorMode;
      return (
        <div
          key={`${keyPrefix}${item.id}`}
          data-testid="layers-surface-color-row"
          className="px-3 py-2 rounded-lg bg-slate-900/50 border border-slate-800/70 space-y-2 mx-1 my-1"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-medium text-slate-100 leading-snug">
                Surface colours
              </span>
              {item.shortcut && showKeyHints() && (
                <kbd className="font-mono-tabular text-caption-2 leading-none px-1.5 py-0.5 rounded border border-slate-700/80 bg-slate-900/90 text-slate-300 shrink-0">
                  {item.shortcut}
                </kbd>
              )}
            </div>
            <div className="text-[11px] text-slate-400 leading-tight mt-0.5">
              {item.description}
            </div>
          </div>
          <div
            role="group"
            aria-label="Surface colours"
            className="grid grid-cols-2 gap-1 p-0.5 rounded-lg border border-slate-800 bg-[#070b14]"
          >
            <button
              type="button"
              onClick={() => onUpdateSettings({ surfaceColorMode: 'true-color' })}
              aria-pressed={mode === 'true-color'}
              title={withKey('Natural true surface colour rendering', 'M')}
              className={`hud-touch-target min-h-[44px] px-2 py-1.5 rounded-md text-xs font-medium leading-tight text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                mode === 'true-color'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              True colour
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ surfaceColorMode: 'false-albedo' })}
              aria-pressed={mode === 'false-albedo'}
              title={withKey('False colour albedo reflectivity mapping', 'M')}
              className={`hud-touch-target min-h-[44px] px-2 py-1.5 rounded-md text-xs font-medium leading-tight text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                mode === 'false-albedo'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/55'
                  : 'text-slate-400 border border-transparent hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              False colour albedo
            </button>
          </div>
        </div>
      );
    }

    if (item.kind === 'action') {
      const isOrbitColors = item.actionId === 'orbit-colors';
      const badgeCount = isOrbitColors ? customizedOrbitCount : customBodiesCount;
      const isOpen = isOrbitColors ? false : customBodiesOpen;
      return (
        <button
          key={`${keyPrefix}${item.id}`}
          type="button"
          role="menuitem"
          onClick={() => {
            closeActiveMenu('layers', false);
            if (isOrbitColors) {
              onOpenOrbitColors();
            } else if (onToggleCustomBodies) {
              onToggleCustomBodies();
            }
          }}
          className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/70 ${
            isOpen
              ? 'bg-cyan-500/18 text-cyan-100'
              : 'text-slate-100 hover:bg-slate-800/70 hover:text-white'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {isOrbitColors ? (
              <Palette className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
            ) : (
              <Orbit className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium leading-snug">{item.label}</div>
              <div className="text-[11px] text-slate-400 leading-tight">{item.description}</div>
            </div>
          </div>
          {badgeCount > 0 && (
            <span className="font-mono-tabular text-[11px] text-cyan-300 shrink-0">
              {badgeCount}
            </span>
          )}
        </button>
      );
    }

    const active = isLayerItemActive(item, displaySettings, eclipseAutoSlow);
    const showLightScaleSubToggle =
      item.settingKey === 'lightTravelDelay' && active && keyPrefix === '';

    return (
      <div key={`${keyPrefix}${item.id}`} className="space-y-1">
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={active}
          onClick={() => handleToggleLayerItem(item)}
          className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/70 ${
            active
              ? 'bg-cyan-500/14 text-white'
              : 'text-slate-100 hover:bg-slate-800/70 hover:text-white'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-medium leading-snug whitespace-normal break-words">
                {item.label}
              </span>
              {item.shortcut && showKeyHints() && (
                <kbd className="font-mono-tabular text-caption-2 leading-none px-1.5 py-0.5 rounded border border-slate-700/80 bg-slate-900/90 text-slate-300 shrink-0">
                  {item.shortcut}
                </kbd>
              )}
            </div>
            <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words mt-0.5">
              {item.description}
            </div>
          </div>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
              active
                ? 'border-cyan-400/80 bg-cyan-500/75'
                : 'border-slate-600/80 bg-slate-800/90'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                active ? 'translate-x-[18px]' : 'translate-x-[2px]'
              }`}
            />
          </span>
        </button>

        {showLightScaleSubToggle && (
          <div className="pl-3 pr-2 pb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] text-amber-200/90">Light delay speed scale</span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  lightDelayScale:
                    displaySettings.lightDelayScale === 'visual' ? 'exact' : 'visual',
                })
              }
              title={
                displaySettings.lightDelayScale === 'visual'
                  ? 'Currently exaggerating light delay (c/1500) so orbital lag is clearly visible. Click to switch to exact 1c speed of light.'
                  : 'Currently simulating exact 1c speed of light. Click to switch to exaggerated visual scale (c/1500).'
              }
              className="hud-touch-target min-h-[44px] inline-flex items-center justify-center px-3 rounded-lg text-[11px] font-mono-tabular font-medium border border-amber-400/45 bg-amber-500/12 text-amber-200 hover:bg-amber-500/22 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
            >
              {displaySettings.lightDelayScale === 'visual' ? 'c/1500' : '1c Exact'}
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderThisSystemRow = (item: GoToMenuItem) => {
    const isOverview = item.kind === 'overview';
    const matchTier = item.matchTier;
    const isDimmed = Boolean(item.isDimmed);

    const rowToneClass = item.isCurrent
      ? 'bg-sky-500/18 text-white'
      : matchTier === 'earth-like'
        ? 'bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20'
        : matchTier === 'hz-exomoon'
          ? 'bg-sky-500/10 text-sky-100 hover:bg-sky-500/20'
          : matchTier === 'hz-edge'
            ? 'bg-amber-500/10 text-amber-100 hover:bg-amber-500/20'
            : isDimmed
              ? 'text-slate-400 opacity-45 hover:opacity-90 hover:bg-slate-800/60 hover:text-white'
              : 'text-slate-100 hover:bg-slate-800/70 hover:text-white';

    return (
      <button
        key={item.key}
        type="button"
        role={item.role}
        aria-checked={item.role === 'menuitemradio' ? item.isCurrent : undefined}
        onClick={() => handleSelectGoToItem(item)}
        className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70 ${rowToneClass}`}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {isOverview ? (
            <Compass
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                item.isCurrent ? 'text-cyan-300' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
          ) : (
            <span
              className="w-2.5 h-2.5 mt-1.5 rounded-full shrink-0 ring-1 ring-white/25"
              style={{ backgroundColor: item.swatchColor ?? '#94a3b8' }}
              aria-hidden="true"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="text-[13px] font-medium leading-snug whitespace-normal break-words">
                {item.label}
              </span>
              {matchTier && (
                <span
                  className={`font-mono-tabular text-caption-2 font-semibold shrink-0 ${
                    matchTier === 'earth-like'
                      ? 'text-emerald-300'
                      : matchTier === 'hz-exomoon'
                        ? 'text-sky-300'
                        : 'text-amber-300'
                  }`}
                >
                  HZ
                </span>
              )}
            </div>
            {item.kind === 'planet' &&
              typeof item.semiMajorAxisAU === 'number' &&
              typeof item.orbitalPeriodDays === 'number' && (
                <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words font-mono-tabular">
                  {formatFastTravelDistanceAU(item.semiMajorAxisAU)} ·{' '}
                  {formatFastTravelPeriod(item.orbitalPeriodDays)}
                </div>
              )}
            {item.kind !== 'planet' && item.subtitle && (
              <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words">
                {item.subtitle}
              </div>
            )}
          </div>
        </div>
        {item.isCurrent && (
          <Check className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
        )}
      </button>
    );
  };

  const renderOtherSystemRow = (item: GoToMenuItem) => (
    <button
      key={item.key}
      type="button"
      role="menuitemradio"
      aria-checked={false}
      onClick={() => handleSelectGoToItem(item)}
      className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left text-slate-100 hover:bg-slate-800/70 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <span
          className="w-2.5 h-2.5 mt-1.5 rounded-full shrink-0 ring-1 ring-white/25"
          style={{ backgroundColor: item.swatchColor ?? '#94a3b8' }}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium leading-snug whitespace-normal break-words">
            {item.label}
          </div>
          {item.subtitle && (
            <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words">
              {item.subtitle}
            </div>
          )}
        </div>
      </div>
      {typeof item.distanceLy === 'number' && (
        <span className="font-mono-tabular text-[11px] text-sky-300 shrink-0">
          {formatLightYears(item.distanceLy)}
        </span>
      )}
    </button>
  );

  const renderBeyondRow = (item: GoToMenuItem) => (
    <button
      key={item.key}
      type="button"
      role="menuitem"
      onClick={() => handleSelectGoToItem(item)}
      className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400/70 ${
        item.isCurrent
          ? 'bg-violet-500/20 text-violet-100'
          : 'text-slate-100 hover:bg-slate-800/70 hover:text-white'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <Orbit
          className={`w-4 h-4 mt-0.5 shrink-0 ${
            item.isCurrent ? 'text-violet-300' : 'text-violet-400/85'
          }`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium leading-snug whitespace-normal break-words">
            {item.label}
          </div>
          {item.subtitle && (
            <div className="text-[11px] text-slate-400 leading-tight whitespace-normal break-words">
              {item.subtitle}
            </div>
          )}
        </div>
      </div>
      {item.isCurrent && (
        <Check className="w-4 h-4 text-violet-300 shrink-0" aria-hidden="true" />
      )}
    </button>
  );

  const hasVisibleGoToItems = visibleMenuData.allItems.length > 0;

  const buttonDirectionClass = isStacked
    ? 'flex-1 flex-col gap-0.5 px-1 py-1'
    : isPhoneLandscape
      ? 'flex-1 flex-row gap-1.5 px-2.5 h-[44px]'
      : 'flex-row gap-1.5 px-3';

  const labelSizeClass = isStacked ? 'text-[11px] leading-snug' : 'text-xs';

  return (
    <>
      <div
        className={`relative min-w-0 ${
          isPhoneLandscape ? 'flex-1' : 'w-full not-phone:w-auto shrink-0'
        }`}
      >
        {/* Non-pushing slim notice when an eclipse slows playback (hidden on phones while a card is open) */}
        {eclipseDilatedSpeed !== null && isPlaying && !phoneCardOpen && (
          <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 z-10">
            <span
              data-testid="eclipse-slowdown-notice"
              title="Playback automatically slowed for live eclipse viewing"
              className="inline-flex items-center px-2 py-0.5 rounded-full border border-amber-400/50 bg-[#0a0f1c]/95 text-[11px] leading-snug font-mono-tabular text-amber-200 whitespace-nowrap shadow"
            >
              Eclipse {Math.abs(eclipseDilatedSpeed).toFixed(2)} d/s
            </span>
          </div>
        )}

        <div
          ref={barRef}
          data-testid="dock-menu-bar"
          data-bar-layout={barLayout.mode}
          data-bar-breakpoint={MENU_BAR_BREAKPOINT_PX}
          className={`flex items-center flex-nowrap ${isPhone ? 'gap-0.5 h-[44px]' : 'gap-2'} w-full not-phone:w-auto min-w-0 shrink-0`}
        >
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
            title={withKey(isPlaying ? 'Pause simulation' : 'Play simulation', 'Space')}
            className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
              isPhone
                ? isPhoneLandscape
                  ? 'flex-1 flex-row gap-1.5 px-2 h-[44px] rounded-md border-0 bg-transparent hover:bg-slate-800/45 text-cyan-300 font-medium'
                  : 'flex-1 flex-col gap-0.5 px-0.5 h-[44px] rounded-md border-0 bg-transparent hover:bg-slate-800/45 text-cyan-300 font-medium'
                : isStacked
                  ? `${buttonDirectionClass} rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold`
                  : `${buttonDirectionClass} min-w-[88px] rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold`
            } transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300`}
          >
            {isPlaying ? (
              <Pause className={`${isPhone ? 'w-[18px] h-[18px]' : 'w-4 h-4'} shrink-0`} aria-hidden="true" />
            ) : (
              <Play className={`${isPhone ? 'w-[18px] h-[18px]' : 'w-4 h-4'} shrink-0`} aria-hidden="true" />
            )}
            <span className={`${isPhone ? (isPhoneLandscape ? 'text-[12px] leading-none' : 'text-[10px] leading-none') : `${labelSizeClass} dock-bar-label-narrow-hide`}`}>
              {isPlaying ? 'Pause' : 'Play'}
            </span>
          </button>

          {isPhone ? (
            <>
              <button
                ref={setTimeBtnRef}
                type="button"
                aria-label={`Time, ${speedReadoutLabel}`}
                aria-haspopup="menu"
                aria-expanded={isTimeOpen}
                aria-controls={TIME_MENU_ID}
                onClick={() => {
                  if (unfoldPhoneSheet('time')) return;
                  if (isTimeOpen) closeActiveMenu('time', false);
                  else openSpecificMenu('time');
                }}
                title={`Time (${speedReadoutLabel}) — Simulation speed, direction, date, and positions source`}
                className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
                  isPhoneLandscape
                    ? `flex-1 flex-row gap-1.5 px-2 h-[44px] rounded-md border-0 font-medium ${
                        isTimeOpen
                          ? 'bg-cyan-500/12 text-cyan-200'
                          : 'bg-transparent text-slate-200 hover:bg-slate-800/45 hover:text-white'
                      }`
                    : `flex-1 flex-col gap-0.5 px-0.5 h-[44px] rounded-md border-0 font-medium ${
                        isTimeOpen
                          ? 'bg-cyan-500/12 text-cyan-200'
                          : 'bg-transparent text-slate-200 hover:bg-slate-800/45 hover:text-white'
                      }`
                } transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`}
              >
                <Clock className="w-[18px] h-[18px] text-cyan-300 shrink-0" aria-hidden="true" />
                <span className={`${isPhoneLandscape ? 'text-[12px] leading-none' : 'text-[10px] leading-none'} font-mono-tabular`}>{shortSpeedReadout}</span>
              </button>

              <button
                ref={goToBtnRef}
                type="button"
                aria-label="Go to"
                aria-haspopup="menu"
                aria-expanded={isGoToOpen}
                aria-controls={GO_TO_MENU_ID}
                onClick={() => {
                  if (unfoldPhoneSheet('goto')) return;
                  if (isGoToOpen) closeActiveMenu('goto', false);
                  else openSpecificMenu('goto');
                }}
                title="Jump to Overview, any body in this system, another star system, or Galaxy & Local Group"
                className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
                  isPhoneLandscape
                    ? `flex-1 flex-row gap-1.5 px-2 h-[44px] rounded-md border-0 font-medium ${
                        isGoToOpen || fastTravelTransit
                          ? 'bg-sky-500/12 text-sky-200'
                          : 'bg-transparent text-slate-200 hover:bg-slate-800/45 hover:text-white'
                      }`
                    : `flex-1 flex-col gap-0.5 px-0.5 h-[44px] rounded-md border-0 font-medium ${
                        isGoToOpen || fastTravelTransit
                          ? 'bg-sky-500/12 text-sky-200'
                          : 'bg-transparent text-slate-200 hover:bg-slate-800/45 hover:text-white'
                      }`
                } transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70`}
              >
                <Navigation
                  className={`w-[18px] h-[18px] text-sky-300 shrink-0 ${
                    fastTravelTransit ? 'animate-pulse motion-reduce:animate-none' : ''
                  }`}
                  aria-hidden="true"
                />
                <span className={isPhoneLandscape ? 'text-[12px] leading-none' : 'text-[10px] leading-none'}>Go to</span>
              </button>

              <button
                type="button"
                data-testid="phone-events-button"
                aria-label={
                  phoneEventsCount > 0
                    ? `Events, ${phoneEventsCount} alerts`
                    : 'Events'
                }
                aria-haspopup="dialog"
                aria-expanded={phoneEventsOpen}
                onClick={() => {
                  setActiveMenu(null, null);
                  onTogglePhoneEvents?.();
                }}
                title="Alerts, Log, filter, Fast Forward, and next event"
                className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
                  isPhoneLandscape
                    ? `flex-1 flex-row gap-1.5 px-2 h-[44px] rounded-md border-0 font-medium ${
                        phoneEventsOpen || phoneEventsCount > 0
                          ? 'bg-amber-500/10 text-amber-200'
                          : 'bg-transparent text-slate-200 hover:bg-slate-800/45 hover:text-white'
                      }`
                    : `flex-1 flex-col gap-0.5 px-0.5 h-[44px] rounded-md border-0 font-medium ${
                        phoneEventsOpen || phoneEventsCount > 0
                          ? 'bg-amber-500/10 text-amber-200'
                          : 'bg-transparent text-slate-200 hover:bg-slate-800/45 hover:text-white'
                      }`
                } transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70`}
              >
                <Bell
                  className={`w-[18px] h-[18px] ${
                    phoneEventsOpen || phoneEventsCount > 0 ? 'text-amber-300' : 'text-slate-300'
                  } shrink-0`}
                  aria-hidden="true"
                />
                <span className={isPhoneLandscape ? 'text-[12px] leading-none' : 'text-[10px] leading-none'}>
                  Events
                  {phoneEventsCount > 0 && (
                    <span className="font-mono-tabular text-amber-300"> · {phoneEventsCount}</span>
                  )}
                </span>
              </button>

              <button
                ref={moreBtnRef}
                type="button"
                data-testid="phone-more-button"
                aria-label="More: View, Layers, and Look"
                aria-haspopup="menu"
                aria-expanded={isMoreOpen || isViewOpen || isLayersOpen || isLookOpen}
                onClick={() => {
                  if (['more', 'view', 'layers', 'look'].some(unfoldPhoneSheet)) return;
                  if (isMoreOpen || isViewOpen || isLayersOpen || isLookOpen) setActiveMenu(null, null);
                  else openSpecificMenu('more');
                }}
                title="View, Layers, and Look settings"
                className={`relative hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
                  isPhoneLandscape
                    ? `flex-1 flex-row gap-1.5 px-2 h-[44px] rounded-md border-0 font-medium ${
                        isMoreOpen || isViewOpen || isLayersOpen || isLookOpen
                          ? 'bg-cyan-500/12 text-cyan-200'
                          : 'bg-transparent text-slate-200 hover:bg-slate-800/45 hover:text-white'
                      }`
                    : `flex-1 flex-col gap-0.5 px-0.5 h-[44px] rounded-md border-0 font-medium ${
                        isMoreOpen || isViewOpen || isLayersOpen || isLookOpen
                          ? 'bg-cyan-500/12 text-cyan-200'
                          : 'bg-transparent text-slate-200 hover:bg-slate-800/45 hover:text-white'
                      }`
                } transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70`}
              >
                <MoreHorizontal className="w-[18px] h-[18px] text-cyan-300 shrink-0" aria-hidden="true" />
                <span className={isPhoneLandscape ? 'text-[12px] leading-none' : 'text-[10px] leading-none'}>More</span>
                {hasCustomLook && (
                  <span
                    data-testid="look-custom-dot"
                    aria-hidden="true"
                    className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-400"
                  />
                )}
              </button>

              {isPhoneLandscape && showInlineNextEvent && phoneNextEventText && (
                <button
                  type="button"
                  data-testid="phone-bottom-next-event"
                  onClick={() => {
                    setActiveMenu(null, null);
                    onTogglePhoneEvents?.();
                  }}
                  title={phoneNextEventText}
                  className="hud-touch-target shrink min-w-[96px] max-w-[180px] min-h-[44px] h-[44px] px-2 rounded-md border-0 bg-transparent text-left text-[11px] leading-snug font-medium text-slate-300 hover:text-white hover:bg-slate-800/45 transition-colors cursor-pointer overflow-hidden"
                >
                  <span className="block truncate whitespace-nowrap">{phoneNextEventText}</span>
                </button>
              )}
            </>
          ) : (
            <>
              <button
                ref={goToBtnRef}
                type="button"
                aria-label="Go to"
                aria-haspopup="menu"
                aria-expanded={isGoToOpen}
                aria-controls={GO_TO_MENU_ID}
                onClick={() => {
                  if (unfoldPhoneSheet('goto')) return;
                  if (isGoToOpen) closeActiveMenu('goto', false);
                  else openSpecificMenu('goto');
                }}
                title="Jump to Overview, any body in this system, another star system, or Galaxy & Local Group"
                className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
                  isStacked ? buttonDirectionClass : `${buttonDirectionClass} min-w-[100px]`
                } rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                  isGoToOpen || fastTravelTransit
                    ? 'bg-sky-500/22 text-sky-100 border-sky-400/60'
                    : 'bg-sky-500/10 text-sky-200 border-sky-500/35 hover:bg-sky-500/20 hover:border-sky-400/55'
                }`}
              >
                <Navigation
                  className={`w-4 h-4 text-sky-300 shrink-0 ${
                    fastTravelTransit ? 'animate-pulse motion-reduce:animate-none' : ''
                  }`}
                  aria-hidden="true"
                />
                <span className={`${labelSizeClass} dock-bar-label-narrow-hide`}>Go to</span>
                {!isCompactPhoneBar && (
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-sky-300/80 shrink-0 transition-transform duration-150 ${
                      isGoToOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                ref={setTimeBtnRef}
                type="button"
                aria-label={`Time, ${speedReadoutLabel}`}
                aria-haspopup="menu"
                aria-expanded={isTimeOpen}
                aria-controls={TIME_MENU_ID}
                onClick={() => {
                  if (unfoldPhoneSheet('time')) return;
                  if (isTimeOpen) closeActiveMenu('time', false);
                  else openSpecificMenu('time');
                }}
                title={`Time (${speedReadoutLabel}) — Simulation speed, direction, date, and positions source`}
                className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
                  isStacked ? buttonDirectionClass : `${buttonDirectionClass} min-w-[96px]`
                } rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                  isTimeOpen
                    ? 'bg-cyan-500/22 text-cyan-100 border-cyan-400/60'
                    : 'bg-slate-900/90 text-slate-200 border-slate-700/90 hover:bg-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                <Clock className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
                <span className={`${labelSizeClass} dock-bar-label-narrow-hide`}>
                  {isCompactPhoneBar ? shortSpeedReadout : `Time · ${speedReadoutLabel}`}
                </span>
                {!isCompactPhoneBar && (
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                      isTimeOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                ref={setViewBtnRef}
                type="button"
                aria-label="View"
                aria-haspopup="menu"
                aria-expanded={isViewOpen}
                aria-controls={VIEW_MENU_ID}
                onClick={() => {
                  if (unfoldPhoneSheet('view')) return;
                  if (isViewOpen) closeActiveMenu('view', false);
                  else openSpecificMenu('view');
                }}
                title="Camera perspective, spring physics, and VR/AR controls"
                className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
                  isStacked ? buttonDirectionClass : `${buttonDirectionClass} min-w-[96px]`
                } rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                  isViewOpen || isVrActive || isArActive
                    ? 'bg-cyan-500/22 text-cyan-100 border-cyan-400/60'
                    : 'bg-slate-900/90 text-slate-200 border-slate-700/90 hover:bg-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                <Eye className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
                <span className={`${labelSizeClass} dock-bar-label-narrow-hide`}>View</span>
                {!isCompactPhoneBar && (
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                      isViewOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                ref={setLayersBtnRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={isLayersOpen}
                aria-controls={LAYERS_MENU_ID}
                aria-label={`Layers, ${activeLayerCount} on`}
                onClick={() =>
                  isLayersOpen ? closeActiveMenu('layers', false) : openSpecificMenu('layers')
                }
                title="Search and toggle orbits, labels, gravity, Lagrange points, and science layers"
                className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] ${
                  isStacked ? buttonDirectionClass : `${buttonDirectionClass} w-[128px]`
                } rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                  isLayersOpen
                    ? 'bg-cyan-500/22 text-cyan-100 border-cyan-400/60'
                    : 'bg-slate-900/90 text-slate-200 border-slate-700/90 hover:bg-slate-800 hover:border-slate-600 hover:text-white'
                }`}
              >
                <Layers className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
                <span className={`${labelSizeClass} dock-bar-label-narrow-hide`}>
                  {isCompactPhoneBar ? (
                    'Layers'
                  ) : (
                    <>
                      Layers <span className="font-mono-tabular text-cyan-300">· {activeLayerCount}</span>
                    </>
                  )}
                </span>
                {!isCompactPhoneBar && (
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                      isLayersOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            </>
          )}
        </div>

        {/* Visually hidden live announcement for active fast-travel transit */}
        <span className="sr-only" aria-live="polite">
          {fastTravelTransit ? `Traveling to ${fastTravelTransit.planetName}` : ''}
        </span>
      </div>

      {/* Go to menu */}
      <DockMenuPanel
        sheetId="goto"
        open={isGoToOpen && !dockCollapsed}
        id={GO_TO_MENU_ID}
        role="menu"
        ariaLabel="Go to destination"
        anchorRef={goToBtnRef}
        initialFocusRef={showFilter && !(isPhone && isPhoneLandscape) ? filterInputRef : undefined}
        onClose={(restore) => setActiveMenu(null, restore ? 'goto' : null)}
        onKeyDown={handleGoToPanelKeyDown}
        borderClassName="border-sky-400/45"
      >
        <div data-sheet-header className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Navigation className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white">Go to</h2>
            {fastTravelTransit && (
              <span className="text-[11px] font-medium text-sky-300 whitespace-nowrap">
                · Traveling...
              </span>
            )}
          </div>
          <DockSheetFoldButton />
          <button
            type="button"
            onClick={() => closeActiveMenu('goto', true)}
            aria-label="Close Go to menu"
            className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {showFilter && (
          <div className="px-3 py-2 border-b border-slate-800/80 bg-[#070b14] shrink-0">
            <div className="relative flex items-center">
              <Search
                className="w-3.5 h-3.5 text-slate-500 absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={filterInputRef}
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter planets, stars, or systems..."
                aria-label="Filter destinations"
                className="w-full min-h-[44px] pl-9 pr-11 py-1.5 rounded-lg border border-slate-800 bg-[#0a0f1c] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-400/70"
              />
              {filterQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterQuery('');
                    filterInputRef.current?.focus();
                  }}
                  aria-label="Clear destination filter"
                  className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] absolute right-0 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        <div
          ref={listScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll px-2 py-2 space-y-3"
        >
          {!hasVisibleGoToItems ? (
            <div className="px-4 py-6 text-center text-xs text-slate-400">
              No destinations match &ldquo;{filterQuery}&rdquo;.
            </div>
          ) : (
            <>
              {visibleMenuData.thisSystem.length > 0 && (
                <div role="group" aria-label="This system" className="space-y-0.5">
                  <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    This system
                  </div>
                  {visibleMenuData.thisSystem.map(renderThisSystemRow)}
                </div>
              )}

              {visibleMenuData.otherSystems.length > 0 && (
                <div
                  role="group"
                  aria-label="Other star systems"
                  className="space-y-0.5 pt-2 border-t border-slate-800/70"
                >
                  <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Other star systems
                  </div>
                  {visibleMenuData.otherSystems.map(renderOtherSystemRow)}
                </div>
              )}

              {visibleMenuData.beyond.length > 0 && (
                <div
                  role="group"
                  aria-label="Beyond"
                  className="space-y-0.5 pt-2 border-t border-slate-800/70"
                >
                  <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Beyond
                  </div>
                  {visibleMenuData.beyond.map(renderBeyondRow)}
                </div>
              )}
            </>
          )}
        </div>

        <div className="border-t border-slate-800/90 bg-[#070b14] shrink-0">
          <button
            type="button"
            aria-expanded={travelSettingsOpen}
            onClick={() => setTravelSettingsOpen((v) => !v)}
            className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/50 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>Travel settings</span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0 text-[11px] text-slate-400">
              <span className="whitespace-nowrap">
                {isCameraSpringCustomized ? 'Custom Spring' : activeEasingPreset.shortLabel}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  travelSettingsOpen ? 'rotate-180 text-sky-300' : ''
                }`}
                aria-hidden="true"
              />
            </span>
          </button>

          {travelSettingsOpen && (
            <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-slate-800/60">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <svg
                    width="48"
                    height="20"
                    viewBox="0 0 48 20"
                    aria-hidden="true"
                    className="shrink-0 rounded border border-slate-800/90 bg-[#050811]"
                  >
                    <line
                      x1="2"
                      y1="5"
                      x2="46"
                      y2="5"
                      stroke="rgba(148,163,184,0.18)"
                      strokeWidth="0.8"
                      strokeDasharray="1.5 2"
                    />
                    <line
                      x1="2"
                      y1="18"
                      x2="46"
                      y2="5"
                      stroke="rgba(148,163,184,0.22)"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                    <path
                      d={activeEasingSparklinePath}
                      fill="none"
                      stroke={activeEasingPreset.accentHex}
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[11px] font-medium text-slate-200 whitespace-normal break-words">
                        {isCameraSpringCustomized ? 'Custom Spring' : activeEasingPreset.label}
                      </span>
                      {effectiveCameraSpring.usePhysicsIntegrator && (
                        <span className="font-mono-tabular text-caption-2 text-emerald-300/90 shrink-0">
                          ζ {activeEasingSpringMetrics.dampingRatio.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <div className="text-caption-2 text-slate-400 whitespace-normal break-words">
                      {isCameraSpringCustomized
                        ? `k ${Math.round(effectiveCameraSpring.stiffness)} · c ${effectiveCameraSpring.damping.toFixed(1)} · ${springRegimeLabel}`
                        : activeEasingPreset.description}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      closeActiveMenu('goto', false);
                      onOpenCameraSpring();
                    }}
                    title="Open spring stiffness and damping sliders"
                    className={`hud-touch-target inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                      isCameraSpringCustomized
                        ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-100'
                        : 'border-slate-800 bg-[#0a0f1c] text-slate-300 hover:text-white hover:border-slate-600'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Tune</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={showTrajectoryParticles}
                    onClick={onToggleTrajectoryParticles}
                    title="Toggle camera trajectory stardust & velocity filaments during flights"
                    className={`hud-touch-target inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                      showTrajectoryParticles
                        ? 'border-sky-400/55 bg-sky-500/18 text-sky-100'
                        : 'border-slate-800 bg-[#0a0f1c] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{showTrajectoryParticles ? 'On' : 'Off'}</span>
                  </button>
                </div>
              </div>

              <div
                role="group"
                aria-label="Camera transition easing curve"
                className="grid grid-cols-3 gap-1.5"
              >
                {CAMERA_EASING_PRESETS.map((preset) => {
                  const active =
                    preset.id === cameraEasingCurve && !isCameraSpringCustomized;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectEasingPreset(preset.id)}
                      title={`${preset.label}: ${preset.description}`}
                      className={`hud-touch-target min-h-[44px] px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer border ${
                        active
                          ? 'bg-sky-500/20 text-white border-sky-400/60'
                          : 'bg-[#0a0f1c] text-slate-400 border-slate-800/90 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </DockMenuPanel>

      {/* Time menu */}
      <DockMenuPanel
        sheetId="time"
        open={isTimeOpen && !dockCollapsed}
        id={TIME_MENU_ID}
        role="menu"
        ariaLabel="Time controls"
        anchorRef={internalTimeBtnRef}
        initialFocusRef={speedSliderRef}
        autoFocusFirstItem={false}
        onClose={(restore) => setActiveMenu(null, restore ? 'time' : null)}
        borderClassName="border-cyan-400/45"
        popoverWidthPx={344}
      >
        <div data-sheet-header className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white">Time</h2>
          </div>
          <DockSheetFoldButton />
          <button
            type="button"
            onClick={() => closeActiveMenu('time', true)}
            aria-label="Close Time menu"
            className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll px-2 py-2 space-y-3">
          {/* Section 1: Speed */}
          <div role="group" aria-label="Speed" className="space-y-2 px-1">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={isRealtimeSelected}
              title="Set simulation to real physical time (1 second per second)"
              onClick={() => {
                onChangeTimeScale(REAL_TIME_DAYS_PER_SEC * direction);
                closeActiveMenu('time', true);
              }}
              className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                isRealtimeSelected
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-800 bg-[#070b14] text-slate-100 hover:border-slate-600 hover:bg-slate-900'
              }`}
            >
              <span className="flex items-center gap-2 text-[13px] font-semibold leading-tight">
                {isRealtimeSelected && (
                  <Check className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
                )}
                Real time (1×)
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap">
                1 sec/s
              </span>
            </button>

            <div className="flex items-center justify-between gap-2 px-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Speed
                </div>
                <div className="text-[11px] text-slate-400 leading-tight">
                  Adjust how fast orbits move
                </div>
              </div>
              <span
                data-testid="time-menu-speed-readout"
                title={
                  isTimeScaleTransitioning
                    ? `Easing time scale toward ${formatSpeedForReadout(timeScaleDaysPerSec, isPlaying)}`
                    : `Simulation speed: ${speedReadoutLabel}`
                }
                className={`font-mono-tabular text-sm font-semibold whitespace-nowrap transition-colors ${
                  isTimeScaleTransitioning
                    ? 'text-sky-200'
                    : isPlaying && absSpeed > 500
                      ? 'text-fuchsia-300'
                      : 'text-cyan-300'
                }`}
              >
                {speedReadoutLabel}
              </span>
            </div>

            <div className="px-2 pt-1 pb-2">
              <div className="relative flex flex-col justify-center min-h-[44px]">
                <input
                  ref={speedSliderRef}
                  type="range"
                  min={0}
                  max={100}
                  step={0.5}
                  value={sliderVal}
                  aria-label="Simulation speed"
                  aria-valuetext={speedAriaValueText}
                  onChange={(e) => {
                    const nextMag = sliderToSpeed(Number(e.target.value));
                    onChangeTimeScale(nextMag * direction);
                  }}
                  className="orrery-slider w-full h-8 cursor-pointer"
                />
                {isTimeScaleTransitioning && typeof effectiveTimeScale === 'number' && (() => {
                  const easedAbs = Math.abs(effectiveTimeScale);
                  const easedPct = easedAbs < 0.05 ? 0 : speedToSlider(easedAbs);
                  const targetPct = isPlaying ? sliderVal : 0;
                  const barLeft = Math.min(easedPct, targetPct);
                  const barWidth = Math.max(1.5, Math.abs(targetPct - easedPct));
                  return (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-1 left-0 right-0 h-[2px] rounded-full bg-slate-800/90 overflow-hidden"
                    >
                      <div
                        className="absolute inset-y-0 rounded-full bg-cyan-400/80"
                        style={{ left: `${barLeft}%`, width: `${barWidth}%` }}
                      />
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 px-1">
              {INLINE_ORBIT_SPEED_PRESETS.filter((preset) => preset.id !== 'realtime').map((preset) => {
                const isSelected = clock.presetId === preset.id;
                const pillLabel = getQuickTimePresetLabel(preset.id, preset.shortLabel);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    title={`${preset.label} (${preset.cadenceLabel}) — ${preset.description}`}
                    onClick={() => {
                      onChangeTimeScale(preset.daysPerSec * direction);
                      closeActiveMenu('time', true);
                    }}
                    className={`hud-touch-target min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 rounded-lg border text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                      isSelected
                        ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                        : 'border-slate-800 bg-[#070b14] text-slate-200 hover:border-slate-600 hover:bg-slate-900'
                    }`}
                  >
                    <span className="text-[11px] font-semibold leading-tight whitespace-nowrap">
                      {pillLabel}
                    </span>
                    <span className="font-mono-tabular text-[11px] leading-tight text-slate-400 whitespace-nowrap">
                      {preset.cadenceLabel.replace(' / s', '/s')}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeActiveMenu('time', false);
                onOpenSpeedPresets();
              }}
              className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left text-slate-100 hover:bg-slate-800/70 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/70"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <Gauge className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium leading-snug">More speed presets...</div>
                  <div className="text-[11px] text-slate-400 leading-tight">
                    Deep-time rates and planet-synced loops
                  </div>
                </div>
              </div>
            </button>
          </div>

          {/* Section 2: Direction */}
          <div
            role="group"
            aria-label="Direction"
            className="space-y-0.5 pt-2 border-t border-slate-800/70"
          >
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Direction
            </div>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={direction < 0}
              onClick={handleFlipDirection}
              className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400/70 ${
                direction < 0
                  ? 'bg-amber-500/18 text-amber-100'
                  : 'text-slate-100 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <ArrowLeftRight
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    direction < 0 ? 'text-amber-300' : 'text-cyan-300'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-medium leading-snug">Reverse time</span>
                    {showKeyHints() && <span className="font-mono-tabular text-[11px] text-slate-400">R</span>}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-tight">
                    Play orbits backward or forward in time
                  </div>
                </div>
              </div>
              <span
                className={`font-mono-tabular text-[11px] shrink-0 ${
                  direction < 0 ? 'text-amber-300' : 'text-slate-300'
                }`}
              >
                {direction < 0 ? 'Backward' : 'Forward'}
              </span>
            </button>
          </div>

          {/* Section 3: Date */}
          <div
            role="group"
            aria-label="Date"
            className="space-y-1 pt-2 border-t border-slate-800/70"
          >
            <div className="px-3 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Date
            </div>

            {onJumpToDate && (
              <div className="px-3 py-1.5">
                <label
                  htmlFor="dock-time-date-picker"
                  className="flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium leading-snug text-slate-100">
                      Date
                    </div>
                    <div className="text-[11px] text-slate-400 leading-tight">
                      Jump straight to any calendar date
                    </div>
                  </div>
                  <input
                    ref={dateInputRef}
                    id="dock-time-date-picker"
                    type="date"
                    min="0001-01-01"
                    max="9999-12-31"
                    aria-label="Jump to simulation date"
                    value={isEditingDate ? draftDate : formattedEpoch}
                    onFocus={() => {
                      setIsEditingDate(true);
                      setDraftDate(formattedEpoch);
                    }}
                    onBlur={() => setIsEditingDate(false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setDraftDate(nextVal);
                      onJumpToDate(nextVal);
                    }}
                    className="orrery-date-input min-h-[44px] bg-slate-900 border border-slate-700/90 rounded-lg px-2.5 py-1.5 font-mono-tabular font-medium text-slate-100 text-xs focus:outline-none focus:border-cyan-400/70 cursor-pointer shrink-0"
                  />
                </label>
              </div>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={handleResetToToday}
              className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left text-slate-100 hover:bg-slate-800/70 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/70"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <RotateCcw className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-medium leading-snug">Reset to today</span>
                    {showKeyHints() && <span className="font-mono-tabular text-[11px] text-slate-400">0</span>}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-tight">
                    Set the date back to today
                  </div>
                </div>
              </div>
            </button>

            <div className="px-3 pt-1.5 pb-1">
              <div
                data-testid="time-menu-positions-source"
                className={`rounded-lg border px-2.5 py-2 text-[11px] leading-snug ${
                  usingHorizonsPositions
                    ? 'border-teal-500/35 bg-teal-950/30 text-teal-200'
                    : 'border-slate-800 bg-[#070b14] text-slate-300'
                }`}
              >
                <div className="font-medium">
                  {usingHorizonsPositions
                    ? `Positions: NASA JPL Horizons (${horizonsRangeLabel})`
                    : 'Positions: orbit model'}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {usingHorizonsPositions
                    ? 'Precomputed ephemeris table for this date'
                    : system.id === 'solar'
                      ? `Horizons table covers ${horizonsRangeLabel}`
                      : 'Calculated from exoplanet orbital elements'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </DockMenuPanel>

      {/* View menu */}
      <DockMenuPanel
        sheetId="view"
        open={isViewOpen && !dockCollapsed}
        id={VIEW_MENU_ID}
        role="menu"
        ariaLabel="View options"
        anchorRef={internalViewBtnRef}
        onClose={(restore) => setActiveMenu(null, restore ? 'view' : null)}
        borderClassName="border-cyan-400/45"
      >
        <div data-sheet-header className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white">View</h2>
          </div>
          <DockSheetFoldButton />
          <button
            type="button"
            onClick={() => closeActiveMenu('view', true)}
            aria-label="Close View menu"
            className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll px-2 py-2 space-y-3">
          {/* Section 1: Camera */}
          <div role="group" aria-label="Camera" className="space-y-0.5">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Camera
            </div>
            {VIEW_CAMERA_MODES.map((mode) => {
              const active = cameraViewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    closeActiveMenu('view', true);
                    onChangeCameraViewMode(mode.id);
                  }}
                  className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/70 ${
                    active
                      ? 'bg-cyan-500/18 text-white'
                      : 'text-slate-100 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium leading-snug">{mode.label}</div>
                    <div className="text-[11px] text-slate-400 leading-tight">
                      {mode.description}
                    </div>
                  </div>
                  {active && (
                    <Check className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Section 2: Camera options */}
          <div
            role="group"
            aria-label="Camera options"
            className="space-y-0.5 pt-2 border-t border-slate-800/70"
          >
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Camera options
            </div>

            {onToggleOrbitSnap && (
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={orbitSnap}
                onClick={() => {
                  closeActiveMenu('view', true);
                  onToggleOrbitSnap();
                }}
                className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/70 ${
                  orbitSnap
                    ? 'bg-cyan-500/18 text-cyan-100'
                    : 'text-slate-100 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <Lock className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-medium leading-snug">Lock distance</span>
                      {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">Shift+M</span>}
                    </div>
                    <div className="text-[11px] text-slate-400 leading-tight">
                      Keep distance locked to the orbit size
                    </div>
                  </div>
                </div>
                <span className="font-mono-tabular text-[11px] text-cyan-300 shrink-0">
                  {orbitSnap ? 'On' : 'Off'}
                </span>
              </button>
            )}

            {onToggleAutoAnimateTransitions && (
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={autoAnimateTransitions}
                onClick={() => {
                  closeActiveMenu('view', true);
                  onToggleAutoAnimateTransitions();
                }}
                className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400/70 ${
                  autoAnimateTransitions
                    ? 'bg-indigo-500/20 text-indigo-100'
                    : 'text-slate-100 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {autoAnimateTransitions ? (
                    <Pause className="w-4 h-4 mt-0.5 text-indigo-300 shrink-0" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-4 h-4 mt-0.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium leading-snug">Auto Orbit</div>
                    <div className="text-[11px] text-slate-400 leading-tight">
                      Tour every body in this system automatically
                    </div>
                  </div>
                </div>
                <span className="font-mono-tabular text-[11px] text-indigo-300 shrink-0">
                  {autoAnimateTransitions ? 'On' : 'Off'}
                </span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeActiveMenu('view', false);
                onOpenCameraSpring();
              }}
              className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left text-slate-100 hover:bg-slate-800/70 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <SlidersHorizontal
                  className="w-4 h-4 mt-0.5 text-emerald-300 shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium leading-snug">Camera spring...</div>
                  <div className="text-[11px] text-slate-400 leading-tight">
                    Tune focus stiffness and damping
                  </div>
                </div>
              </div>
              {isCameraSpringCustomized && (
                <span className="font-mono-tabular text-[11px] text-emerald-300 shrink-0">
                  ζ{activeEasingSpringMetrics.dampingRatio.toFixed(1)}
                </span>
              )}
            </button>
          </div>

          {/* Section 2b: Glass (Clear / Tinted / Solid) */}
          <div
            role="group"
            aria-label="Appearance"
            className="space-y-0.5 pt-2 border-t border-slate-800/70"
          >
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Appearance
            </div>
            <GlassModeControl variant="view-menu" />
          </div>

          {/* Section 3: VR & AR */}
          <div
            role="group"
            aria-label={isAppPhone() ? 'VR' : 'VR & AR'}
            className="space-y-0.5 pt-2 border-t border-slate-800/70"
          >
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {isAppPhone() ? 'VR' : 'VR & AR'}
            </div>

            {!isAppPhone() && (
              <button
                type="button"
                role="menuitem"
                disabled={webXrStatus.isTransitioning || isVrUnsupported}
                aria-disabled={webXrStatus.isTransitioning || isVrUnsupported}
                onClick={() => {
                  closeActiveMenu('view', true);
                  onToggleVrMode();
                }}
                className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400/70 ${
                  isVrUnsupported
                    ? 'opacity-60 text-slate-400 cursor-not-allowed'
                    : isVrActive
                      ? 'bg-violet-500/20 text-violet-100 cursor-pointer'
                      : 'text-slate-100 hover:bg-slate-800/70 hover:text-white cursor-pointer'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <Glasses className="w-4 h-4 mt-0.5 text-violet-300 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium leading-snug">VR Mode</div>
                    <div className="text-[11px] text-slate-400 leading-tight">
                      {isVrUnsupported
                        ? 'Needs a VR headset'
                        : isVrActive
                          ? `Exit immersive view of ${system.name}`
                          : `Enter immersive view of ${system.name}`}
                    </div>
                  </div>
                </div>
                <span
                  className={`font-mono-tabular text-[11px] shrink-0 ${
                    isVrActive ? 'text-violet-200' : 'text-slate-400'
                  }`}
                >
                  {webXrStatus.isTransitioning && isVrActive ? 'VR...' : isVrActive ? 'On' : 'Off'}
                </span>
              </button>
            )}

            {!isAppPhone() && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={webXrStatus.isTransitioning || isArUnsupported}
                  aria-disabled={webXrStatus.isTransitioning || isArUnsupported}
                  onClick={() => {
                    closeActiveMenu('view', true);
                    onToggleArMode();
                  }}
                  className={`hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70 ${
                    isArUnsupported
                      ? 'opacity-60 text-slate-400 cursor-not-allowed'
                      : isArActive
                        ? 'bg-emerald-500/20 text-emerald-100 cursor-pointer'
                        : 'text-slate-100 hover:bg-slate-800/70 hover:text-white cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <Scan className="w-4 h-4 mt-0.5 text-emerald-300 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium leading-snug">AR Mode</div>
                      <div className="text-[11px] text-slate-400 leading-tight">
                        {isArUnsupported
                          ? 'Needs an AR device'
                          : isArActive
                            ? `Exit room passthrough view`
                            : `Place ${system.name} in your room`}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`font-mono-tabular text-[11px] shrink-0 ${
                      isArActive ? 'text-emerald-200' : 'text-slate-400'
                    }`}
                  >
                    {webXrStatus.isTransitioning && isArActive ? 'AR...' : isArActive ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeActiveMenu('view', false);
                    onOpenArHub();
                  }}
                  className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left text-slate-100 hover:bg-slate-800/70 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400/70"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <Box className="w-4 h-4 mt-0.5 text-emerald-300 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium leading-snug">AR Spatial...</div>
                      <div className="text-[11px] text-slate-400 leading-tight">
                        Scale, platforms, and visionOS export
                      </div>
                    </div>
                  </div>
                </button>
              </>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeActiveMenu('view', false);
                onOpenVrEnv();
              }}
              className="hud-touch-target w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left text-slate-100 hover:bg-slate-800/70 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400/70"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <span
                  className="w-3 h-3 mt-1 rounded-sm shrink-0"
                  style={{ backgroundColor: activeVrEnvPreset.accentHex }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium leading-snug">VR Office...</div>
                  <div className="text-[11px] text-slate-400 leading-tight">
                    Choose 360° background environment
                  </div>
                </div>
              </div>
              {vrEnvironment !== 'deep-space' && (
                <span className="font-mono-tabular text-[11px] text-violet-200/90 shrink-0">
                  {activeVrEnvPreset.shortLabel}
                </span>
              )}
            </button>
          </div>
        </div>
      </DockMenuPanel>

      {/* Layers menu */}
      <DockMenuPanel
        sheetId="layers"
        open={isLayersOpen && !dockCollapsed}
        id={LAYERS_MENU_ID}
        role="menu"
        ariaLabel="Layers"
        anchorRef={internalLayersBtnRef}
        initialFocusRef={layersSearchInputRef}
        autoFocusFirstItem={false}
        onClose={(restore) => setActiveMenu(null, restore ? 'layers' : null)}
        onKeyDown={handleLayersPanelKeyDown}
        borderClassName="border-cyan-400/45"
        popoverWidthPx={368}
        popoverMaxHeightClassName="max-h-[70dvh]"
      >
        <div data-sheet-header className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white">Layers</h2>
            <span className="font-mono-tabular text-[11px] text-cyan-300 whitespace-nowrap">
              · {activeLayerCount} on
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!hasOptionalLayerOn}
              onClick={handleTurnAllLayersOff}
              title="Turn off all optional overlays while keeping Orbits and Labels on"
              className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] px-2.5 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap ${
                hasOptionalLayerOn
                  ? 'border-slate-700 bg-slate-900/90 text-slate-200 hover:text-white hover:border-cyan-400/60 cursor-pointer'
                  : 'border-slate-800/80 bg-slate-900/40 text-slate-400 cursor-not-allowed'
              }`}
            >
              Turn all off
            </button>
            <DockSheetFoldButton />
            <button
              type="button"
              onClick={() => closeActiveMenu('layers', true)}
              aria-label="Close Layers menu"
              className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="px-3 py-2 border-b border-slate-800/80 bg-[#070b14] shrink-0">
          <div className="relative flex items-center">
            <Search
              className="w-3.5 h-3.5 text-slate-500 absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={layersSearchInputRef}
              type="text"
              value={layersFilterQuery}
              onChange={(e) => setLayersFilterQuery(e.target.value)}
              placeholder="Search layers"
              aria-label="Search layers"
              className="w-full min-h-[44px] pl-9 pr-11 py-1.5 rounded-lg border border-slate-800 bg-[#0a0f1c] text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400/70"
            />
            {layersFilterQuery && (
              <button
                type="button"
                onClick={() => {
                  setLayersFilterQuery('');
                  layersSearchInputRef.current?.focus();
                }}
                aria-label="Clear layer search"
                className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] absolute right-0 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain orrery-scroll-visible px-2 py-2 space-y-3">
          {isPortraitPhone && !layersFilterQuery && (
            <button
              type="button"
              role="menuitem"
              data-testid="layers-orbital-phasing"
              onClick={() => {
                window.dispatchEvent(new Event('orrery:show-phasing'));
                closeActiveMenu('layers', true);
              }}
              className="hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 hover:border-cyan-400/60 text-left text-xs text-slate-100 cursor-pointer"
            >
              <span className="font-semibold">Orbital Phasing</span>
              <span className="text-[11px] text-slate-400">Show readout</span>
            </button>
          )}
          {filteredLayerItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              No layers match &ldquo;{layersFilterQuery}&rdquo;.
            </div>
          ) : (
            <>
              {activeLayerItemsNow.length > 0 && (
                <div role="group" aria-label="On now" className="space-y-0.5">
                  <div className="sticky top-0 z-10 px-3 py-1 bg-[#0a0f1c]/95 backdrop-blur-xs text-[11px] font-semibold uppercase tracking-wider text-cyan-300 border-b border-slate-800/60">
                    On now ({activeLayerItemsNow.length})
                  </div>
                  {activeLayerItemsNow.map((item) => renderLayerRow(item, 'on-now-'))}
                </div>
              )}

              {LAYER_SECTIONS.map((section) => {
                const sectionItems = filteredLayerItems.filter(
                  (item) => item.section === section.id
                );
                if (sectionItems.length === 0) return null;
                return (
                  <div
                    key={section.id}
                    role="group"
                    aria-label={section.title}
                    className="space-y-0.5 pt-1"
                  >
                    <div className="sticky top-0 z-10 px-3 py-1 bg-[#0a0f1c]/95 backdrop-blur-xs text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800/60">
                      {section.title}
                    </div>
                    {sectionItems.map((item) => renderLayerRow(item))}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </DockMenuPanel>

      {/* Phone More menu: View, Layers, and Look in one tap */}
      <DockMenuPanel
        sheetId="more"
        open={isPhone && isMoreOpen && !dockCollapsed}
        id="dock-more-menu"
        role="menu"
        ariaLabel="More controls: View, Layers, and Look"
        anchorRef={moreBtnRef}
        onClose={() => setActiveMenu(null, null)}
        borderClassName="border-cyan-400/45"
        popoverWidthPx={320}
      >
        <div data-sheet-header className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/90 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MoreHorizontal className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-white">More</h2>
          </div>
          <DockSheetFoldButton />
          <button
            type="button"
            onClick={() => setActiveMenu(null, null)}
            aria-label="Close More menu"
            className="hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-2.5 space-y-1.5">
          <button
            type="button"
            role="menuitem"
            onClick={() => openSpecificMenu('view')}
            className="hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 hover:border-cyan-400/60 text-left text-slate-100 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Eye className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-xs font-semibold leading-snug">View</span>
                <span className="block text-[11px] text-slate-400 leading-snug">
                  Camera perspective, spring physics &amp; VR/AR
                </span>
              </span>
            </span>
            <ChevronDown className="w-4 h-4 -rotate-90 text-slate-400 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => openSpecificMenu('layers')}
            className="hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 hover:border-cyan-400/60 text-left text-slate-100 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Layers className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-xs font-semibold leading-snug">
                  Layers <span className="font-mono-tabular text-cyan-300">· {activeLayerCount}</span>
                </span>
                <span className="block text-[11px] text-slate-400 leading-snug">
                  Orbits, labels, gravity &amp; science overlays
                </span>
              </span>
            </span>
            <ChevronDown className="w-4 h-4 -rotate-90 text-slate-400 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="dock-look-button"
            aria-label="Look settings"
            aria-haspopup="dialog"
            aria-expanded={isLookOpen}
            onClick={() => openSpecificMenu('look')}
            className="hud-touch-target min-h-[44px] w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 hover:border-amber-400/60 text-left text-slate-100 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <SlidersHorizontal className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-xs font-semibold leading-snug">
                  Look{hasCustomLook ? ' · Custom' : ''}
                </span>
                <span className="block text-[11px] text-slate-400 leading-snug">
                  Lighting, surface maps, sky, stars &amp; glass
                </span>
              </span>
            </span>
            <ChevronDown className="w-4 h-4 -rotate-90 text-slate-400 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </DockMenuPanel>

      {/* Lazy-loaded phone Look menu */}
      {isLookOpen && !dockCollapsed && (
        <Suspense fallback={null}>
          <LazyLookMenuPanel
            open={true}
            id={LOOK_MENU_ID}
            system={system}
            displaySettings={displaySettings}
            anchorRef={moreBtnRef}
            onClose={(restore) => setActiveMenu(null, restore ? 'more' : null)}
            onToggleSetting={onToggleSetting}
            onUpdateSettings={onUpdateSettings}
            onOpenLightingFineTune={onOpenLightingFineTune}
          />
        </Suspense>
      )}
    </>
  );
};
