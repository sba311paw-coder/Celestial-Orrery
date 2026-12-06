/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Camera,
  Check,
  Eye,
  EyeOff,
  Keyboard,
  Pause,
  Play,
  ScatterChart,
  X,
} from 'lucide-react';
import { BottomControlDock } from './components/BottomControlDock';
import { HabitableZoneChartModal } from './components/HabitableZoneChartModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { MoonPhasesPanel } from './components/MoonPhasesPanel';
import { OrbitalEventTicker } from './components/OrbitalEventTicker';
import { CameraViewMode, LiveBodyTelemetry, OrreryViewport } from './components/OrreryViewport';
import { ParallaxPanel } from './components/ParallaxPanel';
import { SolarSystemNotesModal } from './components/SolarSystemNotesModal';
import { SystemComparisonModal } from './components/SystemComparisonModal';
import { TelemetryCard } from './components/TelemetryCard';
import {
  ActiveEclipseTelemetry,
  computeUpcomingOrbitalEvents,
  detectActiveEclipses,
  getEventLookaheadDays,
  OrbitalEvent,
} from './data/orbitalEvents';
import { PARALLAX_BENCHMARK_STARS, ParallaxLiveTelemetry } from './data/parallax';
import { STAR_SYSTEMS, StarSystemData } from './data/systems';
import { SurfaceColorMode } from './three/proceduralTextures';
import {
  XrCapabilities,
  XrSessionApi,
  XrSessionModeChoice,
} from './three/xrSessionController';

// J2000 reference epoch: Jan 1, 2000 12:00 UTC
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const INITIAL_SOLAR_OFFSET_DAYS = 9825; // ~Nov 2026 epoch offset from J2000

function formatSimEpoch(simDays: number): string {
  const date = new Date(J2000_MS + simDays * 86400000);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  if (y < 1 || y > 9999) {
    return '';
  }
  return `${String(y).padStart(4, '0')}-${m}-${d}`;
}

function parseEpochDateToSimDays(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const utcDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  utcDate.setUTCFullYear(year);
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }
  return (utcDate.getTime() - J2000_MS) / 86400000;
}

function getDefaultTimeScaleForSystem(systemId: string): number {
  switch (systemId) {
    case 'trappist1':
    case 'hd189733':
      return 0.5;
    case 'kepler186':
      return 2.0;
    case 'cancri55':
      return 1.5;
    case 'solar':
    default:
      return 14.0;
  }
}

export default function App() {
  const [activeSystemId, setActiveSystemId] = useState<string>('solar');
  const [focusedBodyId, setFocusedBodyId] = useState<string | null>(null);
  const [focusedMoonId, setFocusedMoonId] = useState<string | null>(null);
  const [focusedParallaxStarId, setFocusedParallaxStarId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [timeScaleDaysPerSec, setTimeScaleDaysPerSec] = useState<number>(14.0);
  const [showOrbits, setShowOrbits] = useState<boolean>(true);
  const [showTrails, setShowTrails] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [showHabitableZone, setShowHabitableZone] = useState<boolean>(true);
  const [showOrreryDial, setShowOrreryDial] = useState<boolean>(true);
  const [showEclipticGrid, setShowEclipticGrid] = useState<boolean>(false);
  const [showGravityWell, setShowGravityWell] = useState<boolean>(false);
  const [showLagrangePoints, setShowLagrangePoints] = useState<boolean>(false);
  const [showL4L5Labels, setShowL4L5Labels] = useState<boolean>(true);
  const [showLagrangeContours, setShowLagrangeContours] = useState<boolean>(false);
  const [showHillSphere, setShowHillSphere] = useState<boolean>(false);
  const [showStabilityHeatmap, setShowStabilityHeatmap] = useState<boolean>(false);
  const [showHeliopause, setShowHeliopause] = useState<boolean>(false);
  const [parallaxView, setParallaxView] = useState<boolean>(false);
  const [sunIntensity, setSunIntensity] = useState<number>(1.0);
  const [ambientLightEnabled, setAmbientLightEnabled] = useState<boolean>(true);
  const [dynamicLighting, setDynamicLighting] = useState<boolean>(true);
  const [showVelocityVectors, setShowVelocityVectors] = useState<boolean>(false);
  const [showRings, setShowRings] = useState<boolean>(true);
  const [showConstellations, setShowConstellations] = useState<boolean>(false);
  const [showResonances, setShowResonances] = useState<boolean>(true);
  const [showSpectralClasses, setShowSpectralClasses] = useState<boolean>(false);
  const [showRotation, setShowRotation] = useState<boolean>(false);
  const [surfaceColorMode, setSurfaceColorMode] = useState<SurfaceColorMode>('true-color');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [comparisonOpen, setComparisonOpen] = useState<boolean>(false);
  const [hzChartOpen, setHzChartOpen] = useState<boolean>(false);
  const [notesOpen, setNotesOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [cameraViewMode, setCameraViewMode] = useState<CameraViewMode>('system-follow');
  const [orbitSnap, setOrbitSnap] = useState<boolean>(false);
  const [eclipseAutoSlow, setEclipseAutoSlow] = useState<boolean>(true);
  const [eclipseDilatedSpeed, setEclipseDilatedSpeed] = useState<number | null>(null);
  const [cameraViewSignal, setCameraViewSignal] = useState<number>(0);
  const [overviewSignal, setOverviewSignal] = useState<number>(0);
  const [focusSignal, setFocusSignal] = useState<number>(0);
  const [resetTrailsSignal, setResetTrailsSignal] = useState<number>(0);

  const simDaysRef = useRef<number>(INITIAL_SOLAR_OFFSET_DAYS);
  const screenshotCaptureRef = useRef<((filename?: string) => boolean) | null>(null);
  const screenshotTimerRef = useRef<number | null>(null);
  const eclipseHoldRef = useRef<{
    eclipses: ActiveEclipseTelemetry[];
    expiresAtMs: number;
  } | null>(null);
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const [displayDays, setDisplayDays] = useState<number>(INITIAL_SOLAR_OFFSET_DAYS);
  const [eventAnchorDays, setEventAnchorDays] = useState<number>(INITIAL_SOLAR_OFFSET_DAYS);
  const [liveTelemetry, setLiveTelemetry] = useState<Record<string, LiveBodyTelemetry>>({});
  const [activeEclipses, setActiveEclipses] = useState<ActiveEclipseTelemetry[]>(() =>
    detectActiveEclipses(STAR_SYSTEMS[0], INITIAL_SOLAR_OFFSET_DAYS)
  );
  const [parallaxTelemetry, setParallaxTelemetry] = useState<ParallaxLiveTelemetry | null>(null);
  const [isEditingDate, setIsEditingDate] = useState<boolean>(false);
  const [draftDate, setDraftDate] = useState<string>('');
  const [screenshotSaved, setScreenshotSaved] = useState<boolean>(false);
  const [xrCapabilities, setXrCapabilities] = useState<XrCapabilities>({
    checked: false,
    available: false,
    vrSupported: false,
    arSupported: false,
  });
  const [xrActiveMode, setXrActiveMode] = useState<XrSessionModeChoice | null>(null);
  const [xrError, setXrError] = useState<string | null>(null);
  const xrControlRef = useRef<XrSessionApi | null>(null);
  const xrDomOverlayRef = useRef<HTMLDivElement | null>(null);

  const activeSystem: StarSystemData = useMemo(
    () => STAR_SYSTEMS.find((s) => s.id === activeSystemId) ?? STAR_SYSTEMS[0],
    [activeSystemId]
  );

  const focusedPlanetWithMoons = useMemo(() => {
    if (!focusedBodyId) return null;
    const found = activeSystem.planets.find((p) => p.id === focusedBodyId);
    return found && found.moons && found.moons.length > 0 ? found : null;
  }, [activeSystem, focusedBodyId]);

  const focusedMoonName = useMemo(() => {
    if (!focusedBodyId || !focusedMoonId) return null;
    const planet = activeSystem.planets.find((p) => p.id === focusedBodyId);
    return planet?.moons?.find((m) => m.id === focusedMoonId)?.name ?? null;
  }, [activeSystem, focusedBodyId, focusedMoonId]);

  const focusedTargetLabel = useMemo(() => {
    if (focusedParallaxStarId && parallaxView) {
      const pStar = PARALLAX_BENCHMARK_STARS.find((s) => s.id === focusedParallaxStarId);
      if (pStar) return `${pStar.name} Parallax`;
    }
    if (focusedMoonName) return `${focusedMoonName} Orbit`;
    if (focusedBodyId) {
      if (focusedBodyId === activeSystem.star.id) return `${activeSystem.star.name} Orbit`;
      const planet = activeSystem.planets.find((p) => p.id === focusedBodyId);
      if (planet) return `${planet.name} Orbit`;
    }
    return `${activeSystem.shortLabel} Overview`;
  }, [activeSystem, focusedBodyId, focusedMoonName, focusedParallaxStarId, parallaxView]);

  const handleXrSessionChange = useCallback(
    (mode: XrSessionModeChoice | null, error?: string | null) => {
      setXrActiveMode(mode);
      if (error !== undefined) {
        setXrError(error);
      } else if (mode !== null) {
        setXrError(null);
      }
    },
    []
  );

  const formattedEpoch = useMemo(() => formatSimEpoch(displayDays), [displayDays]);

  const lookaheadDays = useMemo(() => getEventLookaheadDays(activeSystem), [activeSystem]);

  useEffect(() => {
    if (
      displayDays < eventAnchorDays - 0.05 ||
      displayDays > eventAnchorDays + lookaheadDays * 0.35
    ) {
      setEventAnchorDays(displayDays);
    }
  }, [displayDays, eventAnchorDays, lookaheadDays]);

  const upcomingEvents = useMemo(
    () => computeUpcomingOrbitalEvents(activeSystem, eventAnchorDays, 24),
    [activeSystem, eventAnchorDays]
  );

  const visibleUpcomingEvents = useMemo(
    () => upcomingEvents.filter((ev) => ev.simDays >= displayDays - 0.02),
    [upcomingEvents, displayDays]
  );

  useEffect(() => {
    if (!isPlaying) {
      eclipseHoldRef.current = null;
      setActiveEclipses(detectActiveEclipses(activeSystem, simDaysRef.current));
    }
  }, [isPlaying, activeSystem]);

  const syncEclipsesForEpoch = useCallback((system: StarSystemData, simDays: number) => {
    eclipseHoldRef.current = null;
    setActiveEclipses(detectActiveEclipses(system, simDays));
  }, []);

  const handleSelectSystem = useCallback(
    (systemId: string) => {
      const startDays = systemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
      const targetSys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
      setActiveSystemId(systemId);
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId));
      simDaysRef.current = startDays;
      setDisplayDays(startDays);
      setEventAnchorDays(startDays);
      setIsEditingDate(false);
      syncEclipsesForEpoch(targetSys, startDays);
    },
    [syncEclipsesForEpoch]
  );

  const handleSelectBody = useCallback((bodyId: string | null) => {
    setFocusedBodyId(bodyId);
    setFocusedMoonId(null);
    setFocusedParallaxStarId(null);
    setFocusSignal((n) => n + 1);
  }, []);

  const handleSelectParallaxStar = useCallback((starId: string | null) => {
    setFocusedParallaxStarId(starId);
    setFocusSignal((n) => n + 1);
  }, []);

  const handleToggleParallaxView = useCallback(() => {
    setParallaxView((prev) => {
      const next = !prev;
      if (!next) {
        setFocusedParallaxStarId(null);
      }
      return next;
    });
  }, []);

  const handleToggleStabilityHeatmap = useCallback(() => {
    setShowStabilityHeatmap((prev) => {
      const next = !prev;
      if (next) {
        setShowHillSphere(true);
      }
      return next;
    });
  }, []);

  const handleSelectMoon = useCallback((bodyId: string, moonId: string) => {
    setFocusedBodyId(bodyId);
    setFocusedMoonId(moonId);
    setFocusedParallaxStarId(null);
    setFocusSignal((n) => n + 1);
  }, []);

  const handleResetOverview = useCallback(() => {
    setFocusedBodyId(null);
    setFocusedMoonId(null);
    setFocusedParallaxStarId(null);
    setOverviewSignal((n) => n + 1);
  }, []);

  const handleResetEpoch = useCallback(() => {
    const resetDays = activeSystemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
    simDaysRef.current = resetDays;
    setDisplayDays(resetDays);
    setEventAnchorDays(resetDays);
    setIsEditingDate(false);
    setResetTrailsSignal((n) => n + 1);
    syncEclipsesForEpoch(activeSystem, resetDays);
  }, [activeSystem, activeSystemId, syncEclipsesForEpoch]);

  const handleJumpToDate = useCallback(
    (dateStr: string) => {
      const targetDays = parseEpochDateToSimDays(dateStr);
      if (targetDays === null) return;
      simDaysRef.current = targetDays;
      setDisplayDays(targetDays);
      setEventAnchorDays(targetDays);
      setResetTrailsSignal((n) => n + 1);
      syncEclipsesForEpoch(activeSystem, targetDays);
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleJumpToEvent = useCallback(
    (ev: OrbitalEvent) => {
      simDaysRef.current = ev.simDays;
      setDisplayDays(ev.simDays);
      setEventAnchorDays(ev.simDays);
      setIsEditingDate(false);
      setResetTrailsSignal((n) => n + 1);
      syncEclipsesForEpoch(activeSystem, ev.simDays);
      if (ev.moonId) {
        setFocusedBodyId(ev.primaryBodyId);
        setFocusedMoonId(null);
        setFocusedParallaxStarId(null);
        setFocusSignal((n) => n + 1);
      } else if (ev.category === 'solar-transit') {
        setFocusedBodyId(ev.secondaryBodyId ?? ev.primaryBodyId);
        setFocusedMoonId(null);
        setFocusedParallaxStarId(null);
        setFocusSignal((n) => n + 1);
      }
      if (ev.category === 'solar-eclipse' || ev.category === 'lunar-eclipse') {
        setTimeScaleDaysPerSec((prev) => {
          const dir = prev < 0 ? -1 : 1;
          return Math.abs(prev) > 0.2 ? dir * 0.08 : prev;
        });
      } else if (ev.category === 'solar-transit') {
        setTimeScaleDaysPerSec((prev) => {
          const dir = prev < 0 ? -1 : 1;
          return Math.abs(prev) > 0.5 ? dir * 0.25 : prev;
        });
      }
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleSelectActiveEclipse = useCallback(
    (eclipse: ActiveEclipseTelemetry) => {
      setFocusedBodyId(eclipse.planetId);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setFocusSignal((n) => n + 1);

      const curDays = simDaysRef.current;
      const outsideActiveWindow =
        eclipse.status === 'imminent' ||
        curDays < eclipse.startSimDays ||
        curDays > eclipse.endSimDays;
      if (outsideActiveWindow) {
        const targetDays =
          eclipse.startSimDays + Math.max(0.002, eclipse.totalDurationDays * 0.28);
        simDaysRef.current = targetDays;
        setDisplayDays(targetDays);
        setEventAnchorDays(targetDays);
        setIsEditingDate(false);
        setResetTrailsSignal((n) => n + 1);
        syncEclipsesForEpoch(activeSystem, targetDays);
      }

      const idealInspectSpeed = Math.max(
        0.02,
        Math.min(0.2, eclipse.totalDurationDays / 10)
      );
      setTimeScaleDaysPerSec((prev) => {
        const dir = prev < 0 ? -1 : 1;
        return Math.abs(prev) > idealInspectSpeed * 1.35
          ? dir * Number(idealInspectSpeed.toFixed(3))
          : prev;
      });
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleSetSlowMoSpeed = useCallback((absDaysPerSec: number) => {
    setTimeScaleDaysPerSec((prev) => {
      const dir = prev < 0 ? -1 : 1;
      return dir * absDaysPerSec;
    });
    setIsPlaying(true);
  }, []);

  const handleHalfOrbitJump = useCallback(
    (halfPeriodDays: number) => {
      if (!Number.isFinite(halfPeriodDays) || halfPeriodDays <= 0) return;
      const nextDays = simDaysRef.current + halfPeriodDays;
      simDaysRef.current = nextDays;
      setDisplayDays(nextDays);
      setEventAnchorDays(nextDays);
      setIsEditingDate(false);
      setResetTrailsSignal((n) => n + 1);
      syncEclipsesForEpoch(activeSystem, nextDays);
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleTelemetryUpdate = useCallback(
    (
      simDays: number,
      telemetry: Record<string, LiveBodyTelemetry>,
      detectedEclipses: ActiveEclipseTelemetry[]
    ) => {
      setDisplayDays(simDays);
      setLiveTelemetry(telemetry);
      const now = performance.now();
      if (detectedEclipses.length > 0) {
        eclipseHoldRef.current = {
          eclipses: detectedEclipses,
          expiresAtMs: now + 2400,
        };
        setActiveEclipses(detectedEclipses);
      } else if (
        isPlayingRef.current &&
        eclipseHoldRef.current &&
        now < eclipseHoldRef.current.expiresAtMs
      ) {
        setActiveEclipses(eclipseHoldRef.current.eclipses);
      } else {
        eclipseHoldRef.current = null;
        setActiveEclipses((prev) => (prev.length === 0 ? prev : []));
      }
    },
    []
  );

  const handleChangeCameraViewMode = useCallback((mode: CameraViewMode) => {
    setCameraViewMode(mode);
    setCameraViewSignal((n) => n + 1);
  }, []);

  const handleExportScreenshot = useCallback(() => {
    const capture = screenshotCaptureRef.current;
    if (!capture) return;
    const epochPart = formattedEpoch || 'snapshot';
    const filename = `celestial-orrery-${activeSystem.id}-${epochPart}.png`;
    if (capture(filename)) {
      setScreenshotSaved(true);
      if (screenshotTimerRef.current !== null) {
        window.clearTimeout(screenshotTimerRef.current);
      }
      screenshotTimerRef.current = window.setTimeout(() => {
        setScreenshotSaved(false);
        screenshotTimerRef.current = null;
      }, 1500);
    }
  }, [activeSystem.id, formattedEpoch]);

  useEffect(() => {
    return () => {
      if (screenshotTimerRef.current !== null) {
        window.clearTimeout(screenshotTimerRef.current);
      }
    };
  }, []);

  const handleInspectFromModal = useCallback(
    (systemId: string, bodyId?: string) => {
      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
        const targetSys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId));
        simDaysRef.current = startDays;
        setDisplayDays(startDays);
        setEventAnchorDays(startDays);
        syncEclipsesForEpoch(targetSys, startDays);
      }
      setFocusedBodyId(bodyId ?? null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      if (bodyId) {
        setFocusSignal((n) => n + 1);
      } else {
        setOverviewSignal((n) => n + 1);
      }
      setComparisonOpen(false);
      setHzChartOpen(false);
      setNotesOpen(false);
    },
    [activeSystemId, syncEclipsesForEpoch]
  );

  const handleInspectMoonFromModal = useCallback(
    (systemId: string, bodyId: string, moonId: string) => {
      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? INITIAL_SOLAR_OFFSET_DAYS : 0;
        const targetSys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId));
        simDaysRef.current = startDays;
        setDisplayDays(startDays);
        setEventAnchorDays(startDays);
        syncEclipsesForEpoch(targetSys, startDays);
      }
      setFocusedBodyId(bodyId);
      setFocusedMoonId(moonId);
      setFocusedParallaxStarId(null);
      setFocusSignal((n) => n + 1);
      setComparisonOpen(false);
      setHzChartOpen(false);
      setNotesOpen(false);
    },
    [activeSystemId, syncEclipsesForEpoch]
  );

  // Global Keyboard Shortcuts
  useEffect(() => {
    const viewOrder: CameraViewMode[] = ['system-follow', 'top-down', 'isometric'];
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (hzChartOpen) {
          setHzChartOpen(false);
        } else if (notesOpen) {
          setNotesOpen(false);
        } else if (comparisonOpen) {
          setComparisonOpen(false);
        } else if (focusedParallaxStarId) {
          setFocusedParallaxStarId(null);
        } else {
          handleResetOverview();
        }
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setComparisonOpen(false);
        setHzChartOpen(false);
        setNotesOpen(false);
        setShortcutsOpen((o) => !o);
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        setShortcutsOpen(false);
        setComparisonOpen(false);
        setNotesOpen(false);
        setHzChartOpen((o) => !o);
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        setShortcutsOpen(false);
        setHzChartOpen(false);
        setNotesOpen(false);
        setComparisonOpen((o) => !o);
        return;
      }

      if (e.key === 'n' || e.key === 'N') {
        setShortcutsOpen(false);
        setHzChartOpen(false);
        setComparisonOpen(false);
        setNotesOpen((o) => !o);
        return;
      }

      if (comparisonOpen || shortcutsOpen || notesOpen || hzChartOpen) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'h' || e.key === 'H') {
        setZenMode((z) => !z);
      } else if (e.key === 'r' || e.key === 'R') {
        setTimeScaleDaysPerSec((s) => -s);
      } else if (e.key === '[') {
        setTimeScaleDaysPerSec((s) => {
          const sign = s < 0 ? -1 : 1;
          return sign * Math.max(0.05, Math.abs(s) * 0.5);
        });
      } else if (e.key === ']') {
        setTimeScaleDaysPerSec((s) => {
          const sign = s < 0 ? -1 : 1;
          return sign * Math.min(730, Math.abs(s) * 2);
        });
      } else if (e.key === '0') {
        handleResetEpoch();
      } else if (e.key >= '1' && e.key <= '5') {
        const target = STAR_SYSTEMS[Number(e.key) - 1];
        if (target) handleSelectSystem(target.id);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const bodies = [activeSystem.star, ...activeSystem.planets];
        if (bodies.length === 0) return;
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const curIdx = focusedBodyId ? bodies.findIndex((b) => b.id === focusedBodyId) : -1;
        const nextIdx =
          curIdx === -1
            ? dir > 0
              ? 1 % bodies.length
              : bodies.length - 1
            : (curIdx + dir + bodies.length) % bodies.length;
        setFocusedBodyId(bodies[nextIdx].id);
        setFocusedMoonId(null);
        setFocusedParallaxStarId(null);
        setFocusSignal((n) => n + 1);
      } else if (e.key === 'v' || e.key === 'V') {
        const nextMode = viewOrder[(viewOrder.indexOf(cameraViewMode) + 1) % viewOrder.length];
        handleChangeCameraViewMode(nextMode);
      } else if (e.key === 'o' || e.key === 'O') {
        setShowOrbits((v) => !v);
      } else if (e.key === 't' || e.key === 'T') {
        setShowTrails((v) => !v);
      } else if (e.key === 'l' || e.key === 'L') {
        setShowLabels((v) => !v);
      } else if (e.key === 'z' || e.key === 'Z') {
        setShowHabitableZone((v) => !v);
      } else if (e.key === 'd' || e.key === 'D') {
        setShowOrreryDial((v) => !v);
      } else if (e.key === 'e' || e.key === 'E') {
        setShowEclipticGrid((v) => !v);
      } else if (e.key === 'f' || e.key === 'F') {
        setShowGravityWell((v) => !v);
      } else if (e.key === 'b' || e.key === 'B') {
        setShowHeliopause((v) => !v);
      } else if (e.key === 'k' || e.key === 'K') {
        setShowHillSphere((v) => !v);
      } else if (e.key === ',') {
        handleToggleStabilityHeatmap();
      } else if (e.key === 'g' || e.key === 'G') {
        setShowLagrangePoints((v) => !v);
      } else if (e.key === 'j' || e.key === 'J') {
        setShowLagrangeContours((v) => !v);
      } else if (e.key === 'p' || e.key === 'P') {
        handleToggleParallaxView();
      } else if (e.key === 'w' || e.key === 'W') {
        setShowVelocityVectors((v) => !v);
      } else if (e.key === 'y' || e.key === 'Y') {
        setDynamicLighting((v) => !v);
      } else if (e.key === 'm' || e.key === 'M') {
        setSurfaceColorMode((m) => (m === 'true-color' ? 'false-albedo' : 'true-color'));
      } else if (e.key === 'a' || e.key === 'A') {
        setAmbientLightEnabled((v) => !v);
      } else if (e.key === 'i' || e.key === 'I') {
        setShowRings((v) => !v);
      } else if (e.key === 'u' || e.key === 'U') {
        setShowConstellations((v) => !v);
      } else if (e.key === 'x' || e.key === 'X') {
        setShowResonances((v) => !v);
      } else if (e.key === 'q' || e.key === 'Q') {
        setShowSpectralClasses((v) => !v);
      } else if (e.key === ';') {
        setShowRotation((v) => !v);
      } else if (e.key === '.') {
        setOrbitSnap((v) => !v);
      } else if (e.key === 's' || e.key === 'S') {
        handleExportScreenshot();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSystem,
    cameraViewMode,
    comparisonOpen,
    focusedBodyId,
    focusedParallaxStarId,
    handleChangeCameraViewMode,
    handleExportScreenshot,
    handleResetEpoch,
    handleResetOverview,
    handleSelectSystem,
    handleToggleParallaxView,
    handleToggleStabilityHeatmap,
    hzChartOpen,
    notesOpen,
    shortcutsOpen,
  ]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#05070d] text-slate-100">
      {/* Full-Bleed Interactive 3D Three.js Orrery */}
      <OrreryViewport
        system={activeSystem}
        focusedBodyId={focusedBodyId}
        focusedMoonId={focusedMoonId}
        focusedParallaxStarId={focusedParallaxStarId}
        onSelectBody={handleSelectBody}
        onSelectMoon={handleSelectMoon}
        onSelectParallaxStar={handleSelectParallaxStar}
        isPlaying={isPlaying}
        timeScaleDaysPerSec={timeScaleDaysPerSec}
        simDaysRef={simDaysRef}
        showOrbits={showOrbits}
        showTrails={showTrails}
        showLabels={showLabels && !zenMode}
        showHabitableZone={showHabitableZone}
        showOrreryDial={showOrreryDial}
        showEclipticGrid={showEclipticGrid}
        showGravityWell={showGravityWell}
        showLagrangePoints={showLagrangePoints}
        showLagrangeContours={showLagrangeContours}
        showLagrangeLabels={showLagrangePoints && !zenMode}
        showL4L5Labels={showL4L5Labels}
        showHillSphere={showHillSphere}
        showStabilityHeatmap={showStabilityHeatmap}
        showHillSphereLabels={showHillSphere && showLabels && !zenMode}
        showStabilityLegend={showHillSphere && showStabilityHeatmap && !zenMode}
        showHeliopause={showHeliopause}
        showHeliopauseLabels={showHeliopause && showLabels && !zenMode}
        parallaxView={parallaxView}
        showParallaxLabels={parallaxView && !zenMode}
        sunIntensity={sunIntensity}
        ambientLightEnabled={ambientLightEnabled}
        dynamicLighting={dynamicLighting}
        showVelocityVectors={showVelocityVectors}
        showRings={showRings}
        showConstellations={showConstellations}
        showConstellationLabels={showConstellations && !zenMode}
        showResonances={showResonances}
        showResonanceLabels={showResonances && !zenMode}
        showSpectralClasses={showSpectralClasses}
        showSpectralLabels={showSpectralClasses && !zenMode}
        showRotation={showRotation}
        showRotationLabels={showRotation && !zenMode}
        surfaceColorMode={surfaceColorMode}
        cameraViewMode={cameraViewMode}
        orbitSnap={orbitSnap}
        showOrbitSnapBadge={orbitSnap && !zenMode}
        eclipseAutoSlow={eclipseAutoSlow}
        cameraViewSignal={cameraViewSignal}
        overviewSignal={overviewSignal}
        focusSignal={focusSignal}
        resetTrailsSignal={resetTrailsSignal}
        captureScreenshotRef={screenshotCaptureRef}
        xrControlRef={xrControlRef}
        xrDomOverlayRef={xrDomOverlayRef}
        onXrCapabilitiesChange={setXrCapabilities}
        onXrSessionChange={handleXrSessionChange}
        onTelemetryUpdate={handleTelemetryUpdate}
        onEclipseDilationChange={setEclipseDilatedSpeed}
        onParallaxUpdate={setParallaxTelemetry}
      />

      {/* WebXR AR DOM Overlay HUD (active during immersive-ar passthrough) */}
      <div
        ref={xrDomOverlayRef}
        className={
          xrActiveMode === 'immersive-ar'
            ? 'fixed inset-x-0 top-4 z-50 flex justify-center px-4 pointer-events-none'
            : 'hidden'
        }
      >
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-cyan-500/45 bg-[#0a0f1c]/92 px-3 py-2 shadow-2xl">
          <span className="text-xs font-medium text-cyan-200 whitespace-nowrap">
            AR · {focusedTargetLabel}
          </span>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          {(focusedBodyId !== null || focusedParallaxStarId !== null) && (
            <button
              type="button"
              onClick={handleResetOverview}
              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Overview
            </button>
          )}
          <button
            type="button"
            onClick={() => xrControlRef.current?.exitXr()}
            className="flex items-center gap-1 rounded-md border border-rose-500/50 bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/30 cursor-pointer whitespace-nowrap"
          >
            <X className="w-3 h-3" />
            <span>Exit AR</span>
          </button>
        </div>
      </div>

      {/* Top Navigation & System Switcher Ribbon */}
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-30 flex items-center justify-between gap-4 px-4 sm:px-6 py-3">
        {/* Zone 1: Brand Wordmark */}
        <div className="pointer-events-auto flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={handleResetOverview}
            className="font-display text-base sm:text-lg font-semibold tracking-tight text-white hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Celestial Orrery
          </button>
        </div>

        {/* Zone 2: Star System Switcher */}
        {!zenMode && (
          <nav
            aria-label="Star Systems"
            className="pointer-events-auto flex items-center gap-1 p-1 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 overflow-x-auto orrery-scroll max-w-[32vw] lg:max-w-[40vw]"
          >
            {STAR_SYSTEMS.map((sys) => {
              const isSelected = sys.id === activeSystem.id;
              return (
                <button
                  key={sys.id}
                  type="button"
                  onClick={() => handleSelectSystem(sys.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                      : 'text-slate-300 border border-transparent hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {sys.shortLabel}
                </button>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Epoch Clock, Compare & HUD Visibility Toggle */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {!zenMode && (
            <>
              <label
                htmlFor="epoch-date-picker"
                title="Jump to a specific calendar date (UTC)"
                className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 hover:border-slate-700 focus-within:border-cyan-400/70 focus-within:ring-1 focus-within:ring-cyan-400/30 text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="text-slate-400 select-none">Epoch</span>
                <input
                  id="epoch-date-picker"
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  aria-label="Jump to simulation epoch date"
                  value={isEditingDate ? draftDate : formattedEpoch}
                  onFocus={() => {
                    setIsEditingDate(true);
                    setDraftDate(formattedEpoch);
                  }}
                  onBlur={() => {
                    setIsEditingDate(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setDraftDate(nextVal);
                    handleJumpToDate(nextVal);
                  }}
                  className="orrery-date-input bg-transparent font-mono-tabular font-medium text-slate-100 text-xs focus:outline-none cursor-pointer"
                />
              </label>

              <button
                type="button"
                onClick={() => setComparisonOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Compare</span>
              </button>

              <button
                type="button"
                onClick={() => setHzChartOpen(true)}
                title="Open Mass vs. Semi-Major Axis Habitable Zone clustering chart (/)"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-emerald-300 hover:text-emerald-200 hover:border-emerald-500/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ScatterChart className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">HZ Clustering</span>
              </button>

              <button
                type="button"
                onClick={() => setNotesOpen(true)}
                title="Open Solar System visualization & reference notes (N)"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-amber-300 hover:text-amber-200 hover:border-amber-500/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Review Notes</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleExportScreenshot}
            title="Export current 3D view as PNG screenshot"
            aria-label="Export current 3D view as PNG screenshot"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border bg-[#0a0f1c]/92 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
              screenshotSaved
                ? 'border-emerald-400/60 text-emerald-300'
                : 'border-slate-800/90 text-slate-300 hover:text-white hover:border-slate-700'
            }`}
          >
            {screenshotSaved ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Saved</span>
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Screenshot</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            title="Keyboard shortcuts (?)"
            aria-label="Open keyboard shortcuts"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
          >
            <Keyboard className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden xl:inline">Shortcuts</span>
          </button>

          <button
            type="button"
            onClick={() => setZenMode((z) => !z)}
            title={zenMode ? 'Show HUD (H)' : 'Hide HUD for clean view (H)'}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/92 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {zenMode ? (
              <>
                <Eye className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Show HUD</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden sm:inline">Zen</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Orbital Telemetry Card (Top-Left, Collapsible) */}
      {!zenMode && (
        <div className="pointer-events-none fixed top-[60px] left-4 sm:left-6 z-20">
          <TelemetryCard
            system={activeSystem}
            focusedBodyId={focusedBodyId}
            focusedMoonId={focusedMoonId}
            liveTelemetry={liveTelemetry}
            currentSimDays={displayDays}
            isPlaying={isPlaying}
            timeScaleDaysPerSec={timeScaleDaysPerSec}
            eclipseDilatedSpeed={eclipseDilatedSpeed}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSetSlowMoSpeed={handleSetSlowMoSpeed}
            onSelectBody={handleSelectBody}
            onSelectMoon={handleSelectMoon}
            onResetOverview={handleResetOverview}
            onOpenCompare={() => setComparisonOpen(true)}
            onOpenNotes={() => setNotesOpen(true)}
          />
        </div>
      )}

      {/* Top-Right Telemetry Stack: Parallax Measurement & Moon Phases */}
      {!zenMode && (parallaxView || focusedPlanetWithMoons) && (
        <div className="pointer-events-none fixed top-[60px] right-4 sm:right-6 z-20 flex flex-col items-end gap-2.5 max-h-[calc(100vh-235px)]">
          {parallaxView && (
            <ParallaxPanel
              telemetry={parallaxTelemetry}
              focusedParallaxStarId={focusedParallaxStarId}
              onSelectParallaxStar={handleSelectParallaxStar}
              onHalfOrbitJump={handleHalfOrbitJump}
              onClose={() => {
                setParallaxView(false);
                setFocusedParallaxStarId(null);
              }}
            />
          )}
          {focusedPlanetWithMoons && (
            <MoonPhasesPanel
              system={activeSystem}
              planet={focusedPlanetWithMoons}
              focusedMoonId={focusedMoonId}
              simDays={displayDays}
              activeEclipses={activeEclipses}
              isPlaying={isPlaying}
              timeScaleDaysPerSec={timeScaleDaysPerSec}
              onTogglePlay={() => setIsPlaying((p) => !p)}
              onSetSlowMoSpeed={handleSetSlowMoSpeed}
              onSelectMoon={handleSelectMoon}
              onSelectPlanet={(planetId) => handleSelectBody(planetId)}
            />
          )}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      {!zenMode && (
        <BottomControlDock
          system={activeSystem}
          focusedBodyId={focusedBodyId}
          onSelectBody={handleSelectBody}
          onResetOverview={handleResetOverview}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          timeScaleDaysPerSec={timeScaleDaysPerSec}
          eclipseDilatedSpeed={eclipseDilatedSpeed}
          eclipseAutoSlow={eclipseAutoSlow}
          onToggleEclipseAutoSlow={() => setEclipseAutoSlow((v) => !v)}
          onChangeTimeScale={setTimeScaleDaysPerSec}
          onResetEpoch={handleResetEpoch}
          showOrbits={showOrbits}
          onToggleOrbits={() => setShowOrbits((v) => !v)}
          showTrails={showTrails}
          onToggleTrails={() => setShowTrails((v) => !v)}
          showLabels={showLabels}
          onToggleLabels={() => setShowLabels((v) => !v)}
          showHabitableZone={showHabitableZone}
          onToggleHabitableZone={() => setShowHabitableZone((v) => !v)}
          showOrreryDial={showOrreryDial}
          onToggleOrreryDial={() => setShowOrreryDial((v) => !v)}
          showEclipticGrid={showEclipticGrid}
          onToggleEclipticGrid={() => setShowEclipticGrid((v) => !v)}
          showGravityWell={showGravityWell}
          onToggleGravityWell={() => setShowGravityWell((v) => !v)}
          showLagrangePoints={showLagrangePoints}
          onToggleLagrangePoints={() => setShowLagrangePoints((v) => !v)}
          showL4L5Labels={showL4L5Labels}
          onToggleL4L5Labels={() => setShowL4L5Labels((v) => !v)}
          showLagrangeContours={showLagrangeContours}
          onToggleLagrangeContours={() => setShowLagrangeContours((v) => !v)}
          showHillSphere={showHillSphere}
          onToggleHillSphere={() => setShowHillSphere((v) => !v)}
          showStabilityHeatmap={showStabilityHeatmap}
          onToggleStabilityHeatmap={handleToggleStabilityHeatmap}
          showHeliopause={showHeliopause}
          onToggleHeliopause={() => setShowHeliopause((v) => !v)}
          parallaxView={parallaxView}
          onToggleParallaxView={handleToggleParallaxView}
          sunIntensity={sunIntensity}
          onChangeSunIntensity={setSunIntensity}
          ambientLightEnabled={ambientLightEnabled}
          onToggleAmbientLight={() => setAmbientLightEnabled((v) => !v)}
          dynamicLighting={dynamicLighting}
          onToggleDynamicLighting={() => setDynamicLighting((v) => !v)}
          showVelocityVectors={showVelocityVectors}
          onToggleVelocityVectors={() => setShowVelocityVectors((v) => !v)}
          showRings={showRings}
          onToggleRings={() => setShowRings((v) => !v)}
          showConstellations={showConstellations}
          onToggleConstellations={() => setShowConstellations((v) => !v)}
          showResonances={showResonances}
          onToggleResonances={() => setShowResonances((v) => !v)}
          showSpectralClasses={showSpectralClasses}
          onToggleSpectralClasses={() => setShowSpectralClasses((v) => !v)}
          showRotation={showRotation}
          onToggleRotation={() => setShowRotation((v) => !v)}
          surfaceColorMode={surfaceColorMode}
          onChangeSurfaceColorMode={setSurfaceColorMode}
          cameraViewMode={cameraViewMode}
          onChangeCameraViewMode={handleChangeCameraViewMode}
          orbitSnap={orbitSnap}
          onToggleOrbitSnap={() => setOrbitSnap((v) => !v)}
          focusedMoonName={focusedMoonName}
          xrCapabilities={xrCapabilities}
          xrActiveMode={xrActiveMode}
          xrError={xrError}
          onEnterXr={(mode) => xrControlRef.current?.enterXr(mode)}
          onExitXr={() => xrControlRef.current?.exitXr()}
          onDismissXrError={() => setXrError(null)}
          dockCollapsed={dockCollapsed}
          onToggleDockCollapsed={() => setDockCollapsed((c) => !c)}
        />
      )}

      {/* Persistent Bottom Orbital Events Timeline Ticker */}
      {!zenMode && (
        <OrbitalEventTicker
          systemLabel={activeSystem.shortLabel}
          events={visibleUpcomingEvents}
          activeEclipses={activeEclipses}
          focusedBodyId={focusedBodyId}
          currentSimDays={displayDays}
          eclipseDilatedSpeed={eclipseDilatedSpeed}
          formatEpochDate={formatSimEpoch}
          onJumpToEvent={handleJumpToEvent}
          onSelectActiveEclipse={handleSelectActiveEclipse}
        />
      )}

      {/* Side-by-Side Planetary System Comparison Modal */}
      <SystemComparisonModal
        isOpen={comparisonOpen}
        initialSystemId={activeSystem.id}
        onClose={() => setComparisonOpen(false)}
        onInspectSystem={handleInspectFromModal}
      />

      {/* Planetary Visualization & Reference Notes Modal */}
      <SolarSystemNotesModal
        isOpen={notesOpen}
        activeSystem={activeSystem}
        onClose={() => setNotesOpen(false)}
        onFocusBody={handleInspectFromModal}
        onFocusMoon={handleInspectMoonFromModal}
      />

      {/* Mass vs. Semi-Major Axis Habitable Zone Clustering Chart Modal */}
      <HabitableZoneChartModal
        isOpen={hzChartOpen}
        activeSystemId={activeSystem.id}
        onClose={() => setHzChartOpen(false)}
        onInspectPlanet={(sysId, bodyId) => {
          setHzChartOpen(false);
          handleInspectFromModal(sysId, bodyId);
        }}
      />

      {/* Keyboard Shortcuts Reference Modal */}
      <KeyboardShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </main>
  );
}
