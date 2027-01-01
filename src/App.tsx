/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type {
  SurfaceBodyId,
  SurfaceWalkCommandBridge,
  SurfaceWalkTelemetry,
} from './surface/surfaceTypes';
import { isGlobalShortcutPausedDuringSurfaceWalk } from './surface/surfaceWalkKeys';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  BookMarked,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Compass,
  Database,
  Eclipse,
  Eye,
  EyeOff,
  FastForward,
  FileJson,
  FileText,
  Glasses,
  Keyboard,
  Layers,
  LifeBuoy,
  Mountain,
  Network,
  Orbit,
  Pause,
  Play,
  Plus,
  QrCode,
  Radar,
  RotateCcw,
  Rocket,
  Ruler,
  ScrollText,
  Search,
  Share,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Waves,
  X,
} from 'lucide-react';

import { NavigationBreadcrumbBar } from './components/NavigationBreadcrumbBar';
import { OrbitalEventTicker } from './components/OrbitalEventTicker';
import {
  CameraViewMode,
  GalaxyZoomCommand,
  LiveBodyTelemetry,
  OrreryViewport,
} from './components/OrreryViewport';
import {
  getJourneyLayersSurfaceToCore,
  hasInteriorProfileForMoon,
  hasInteriorProfileForPlanet,
} from './data/planetaryInteriorIds';
import type { ResolvedInteriorTarget } from './data/planetaryInteriors';
import { formatRealSizeBannerText } from './data/realSizeHelpers';
import { VOYAGER_MISSIONS, VoyagerId } from './data/voyagerMissions';
import { isSolChipLeavingVoyager, stepVoyagerViewLayers, VOYAGER_LAYER_MEMORY_START } from './data/voyagerView';
import { copyShareText } from './utils/shareClipboard';
import { shouldCloseOverviewChipOnPointerDown } from './utils/overviewChipDismiss';
import { LazyOverlayFallback } from './components/ui/LazyOverlayFallback';
import { BeltAsteroidProfile } from './data/asteroidBeltCatalog';
import {
  getActiveHorizonsTable,
  HorizonsEphemerisTable,
  isSimDaysInHorizonsRange,
  subscribeHorizonsTable,
} from './data/horizonsEphemeris';
import {
  computeTopBarOverflowIds,
  MoreSystemsDropdown,
  TopBarOverflowItem,
} from './components/MoreSystemsDropdown';
import {
  formatBlackHoleInfoCard,
  formatCosmicWebInfoCard,
  formatGalaxyCatalogInfoCard,
  formatInteriorLayerInfoCard,
  formatMilkyWayLandmarkInfoCard,
  formatMoonInfoCard,
  formatPlanetInfoCard,
  formatSpacecraftInfoCard,
  FormattedInfoCard,
} from './data/infoCardFormatter';
import type { XrInfoPanelActionResult } from './three/xrInfoPanel';
import {
  computeSpacecraftFocusTimeScale,
  earthOrbiterDisplayLapSec,
  evaluateSpacecraftFollowState,
  focusSpacecraftAction,
  formatShownSlowedNote,
  formatSpacecraftSlowChipText,  shouldShowSpacecraftParentFollowChip,
  shouldShowSpacecraftSlowChip,
  type SpacecraftFocusSource,
  type SpacecraftSpeedOverride,
} from './three/spacecraftPicking';
import { formatTimeScale } from './data/timeScaleEasing';
import { slowPlanetForFocus, stepPlanetFocusSpeed, type PlanetFocusHold } from './data/planetFocusSpeed';
import { OfflineBanner } from './components/OfflineBanner';
import {
  canShareFilesInApp,
  isNativeApp,
  PUBLIC_SITE_URL,
  publishView,
  shareBaseHref,
  shareFileInApp,
} from './native/viewEvent';
import { showKeyHints, withKey } from './native/keyHints';
import { menuCoversView } from './three/menuFrameRate';
import { NativeVrMenuItem } from './native/NativeVrMenuItem';
import { isAppPhone } from './native/appPhone';
import { crumb } from './native/crashBreadcrumbs';
import { currentSolarSimDays } from './data/solarNow';
import { followSlowdownOnTick, OPENING_DAYS_PER_SEC, restoreFollowSpeed, speedChoiceStartsClock } from './data/clockState';
import { formatSimEpoch, parseEpochDateToSimDays, resumedSimDays } from './data/simDate';
import { markRunning, viewKeyFromShareUrl, wasSentToDefaultView } from './native/crashRecovery';
import { reloadView } from './native/viewRestart';
import { RecoveredNotice } from './components/ViewRecovery';
import { NasaSpacecraftInspectorCard } from './components/NasaSpacecraftInspectorCard';

const SurfaceWalkHud = lazy(() =>
  import('./components/SurfaceWalkHud').then((m) => ({ default: m.SurfaceWalkHud }))
);
const CustomBodiesPanel = lazy(() =>
  import('./components/CustomBodiesPanel').then((m) => ({ default: m.CustomBodiesPanel }))
);
const ExoplanetArchiveModal = lazy(() =>
  import('./components/ExoplanetArchiveModal').then((m) => ({ default: m.ExoplanetArchiveModal }))
);
const ExoplanetSurfaceModal = lazy(() =>
  import('./components/ExoplanetSurfaceModal').then((m) => ({ default: m.ExoplanetSurfaceModal }))
);
const ExtraDimensionsModal = lazy(() =>
  import('./components/ExtraDimensionsModal').then((m) => ({ default: m.ExtraDimensionsModal }))
);
const StringTheoryView = lazy(() =>
  import('./components/StringTheoryView').then((m) => ({ default: m.StringTheoryView }))
);
const BeyondGalaxiesModal = lazy(() =>
  import('./components/BeyondGalaxiesModal').then((m) => ({ default: m.BeyondGalaxiesModal }))
);
const GlossaryModal = lazy(() =>
  import('./components/GlossaryModal').then((m) => ({ default: m.GlossaryModal }))
);
const HabitableZoneChartModal = lazy(() =>
  import('./components/HabitableZoneChartModal').then((m) => ({ default: m.HabitableZoneChartModal }))
);
const KeyboardShortcutsModal = lazy(() =>
  import('./components/KeyboardShortcutsModal').then((m) => ({ default: m.KeyboardShortcutsModal }))
);
const LightCurveModal = lazy(() =>
  import('./components/LightCurveModal').then((m) => ({ default: m.LightCurveModal }))
);
const OrbitalExportModal = lazy(() =>
  import('./components/OrbitalExportModal').then((m) => ({ default: m.OrbitalExportModal }))
);
const ParallaxPanel = lazy(() =>
  import('./components/ParallaxPanel').then((m) => ({ default: m.ParallaxPanel }))
);
const PeriodHistogramOverlay = lazy(() =>
  import('./components/PeriodHistogramOverlay').then((m) => ({ default: m.PeriodHistogramOverlay }))
);
const ScaleComparisonOverlay = lazy(() =>
  import('./components/ScaleComparisonOverlay').then((m) => ({ default: m.ScaleComparisonOverlay }))
);
const ShareQrModal = lazy(() =>
  import('./components/ShareQrModal').then((m) => ({ default: m.ShareQrModal }))
);
const LagrangePotentialOverlay = lazy(() =>
  import('./components/LagrangePotentialOverlay').then((m) => ({ default: m.LagrangePotentialOverlay }))
);
const SolarSystemNotesModal = lazy(() =>
  import('./components/SolarSystemNotesModal').then((m) => ({ default: m.SolarSystemNotesModal }))
);
const StarClusterPanel = lazy(() =>
  import('./components/StarClusterPanel').then((m) => ({ default: m.StarClusterPanel }))
);
const GalaxyExplorerPanel = lazy(() =>
  import('./components/GalaxyExplorerPanel').then((m) => ({ default: m.GalaxyExplorerPanel }))
);
const SystemComparisonModal = lazy(() =>
  import('./components/SystemComparisonModal').then((m) => ({ default: m.SystemComparisonModal }))
);
const TransitEventLogModal = lazy(() =>
  import('./components/TransitEventLogModal').then((m) => ({ default: m.TransitEventLogModal }))
);
const XrSetupGuideModal = lazy(() =>
  import('./components/XrSetupGuideModal').then((m) => ({ default: m.XrSetupGuideModal }))
);
const TelemetryCard = lazy(() =>
  import('./components/TelemetryCard').then((m) => ({ default: m.TelemetryCard }))
);
const BiosignatureOverlay = lazy(() =>
  import('./components/BiosignatureOverlay').then((m) => ({ default: m.BiosignatureOverlay }))
);
const CelestialVoyageOverlay = lazy(() =>
  import('./components/CelestialVoyageOverlay').then((m) => ({ default: m.CelestialVoyageOverlay }))
);
const DiscoveryPanel = lazy(() =>
  import('./components/DiscoveryPanel').then((m) => ({ default: m.DiscoveryPanel }))
);
const DopplerSpectrographBar = lazy(() =>
  import('./components/DopplerSpectrographBar').then((m) => ({ default: m.DopplerSpectrographBar }))
);
const MoonPhasesPanel = lazy(() =>
  import('./components/MoonPhasesPanel').then((m) => ({ default: m.MoonPhasesPanel }))
);
const OrbitalPerturbationOverlay = lazy(() =>
  import('./components/OrbitalPerturbationOverlay').then((m) => ({ default: m.OrbitalPerturbationOverlay }))
);
const PlanetInteriorOverlay = lazy(() =>
  import('./components/PlanetInteriorOverlay').then((m) => ({ default: m.PlanetInteriorOverlay }))
);
const ResonanceChainOverlay = lazy(() =>
  import('./components/ResonanceChainOverlay').then((m) => ({ default: m.ResonanceChainOverlay }))
);
const VoyagerMissionPanel = lazy(() =>
  import('./components/VoyagerMissionPanel').then((m) => ({ default: m.VoyagerMissionPanel }))
);
const LagrangePotentialSparklineOverlay = lazy(() =>
  import('./components/LagrangePotentialSparklineOverlay').then((m) => ({ default: m.LagrangePotentialSparklineOverlay }))
);
const LiveEclipsePanel = lazy(() =>
  import('./components/LiveEclipsePanel').then((m) => ({ default: m.LiveEclipsePanel }))
);
const CloseApproachesPanel = lazy(() =>
  import('./components/CloseApproachesPanel').then((m) => ({ default: m.CloseApproachesPanel }))
);
const BeltAsteroidInspectorCard = lazy(() =>
  import('./components/BeltAsteroidInspectorCard').then((m) => ({ default: m.BeltAsteroidInspectorCard }))
);
const StarDetailsCard = lazy(() =>
  import('./components/StarDetailsCard').then((m) => ({ default: m.StarDetailsCard }))
);
const BottomControlDock = lazy(() =>
  import('./components/BottomControlDock').then((m) => ({ default: m.BottomControlDock }))
);
const FastForwardEventPanel = lazy(() =>
  import('./components/FastForwardEventPanel').then((m) => ({ default: m.FastForwardEventPanel }))
);
const FastForwardWarpHud = lazy(() =>
  import('./components/FastForwardEventPanel').then((m) => ({ default: m.FastForwardWarpHud }))
);
const ResonanceNotificationPanel = lazy(() =>
  import('./components/ResonanceNotificationPanel').then((m) => ({ default: m.ResonanceNotificationPanel }))
);
const FirstVisitWalkthrough = lazy(() =>
  loadOrFallBack<{ default: React.ComponentType<React.ComponentProps<typeof import('./components/FirstVisitWalkthrough').FirstVisitWalkthrough>> }>(
    () => import('./components/FirstVisitWalkthrough').then((m) => ({ default: m.FirstVisitWalkthrough })),
    { default: () => null }
  )
);
// Offline with the viewer's code not cached yet: show the precached guide page itself.
function OpenGuidePage(_props: { onClose: () => void }) {
  useEffect(() => window.location.assign('/guide.html'), []);
  return null;
}
const GuideViewer = lazy(() =>
  loadOrFallBack<{ default: React.ComponentType<{ onClose: () => void }> }>(
    () => import('./components/GuideViewer').then((m) => ({ default: m.GuideViewer })),
    { default: OpenGuidePage }
  )
);
// Not lazy: it is a Menu row, and rows must not appear late
import { SoundscapeControl } from './components/SoundscapeControl';
import { SelectedHygStar } from './data/hygStars';
import { PWAInstallButton } from './components/PWAInstallButton';
// Not lazy: tapping Voice must show its panel at once
import { VoiceCommandControl } from './components/VoiceCommandControl';
import type { VoiceCommandHandle } from './components/VoiceCommandControl';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  computeRow1Layout,
  computeTopBarLayout,
  filterDesktopSystemsMenuActions,
  type TopBarMeasuredWidths,
  type TopBarOverviewChipMode,
  type TopBarPathMode,
  type TopBarQuickButtonsMode,
} from './data/topBarResponsive';
import { markAppBooted } from './utils/bootRecovery';
import {
  hasSeenWalkthrough,
  loadOrFallBack,
  markWalkthroughSeen,
  whenBootLoaderHidden,
} from './data/walkthrough';
import { scheduleIdleMenuPrefetch } from './utils/idlePrefetch';
import {
  dedupeAlertsByKeyAndSignature,
  loadAlertPopupsEnabled,
  saveAlertPopupsEnabled,
  selectVisibleAlertPopups,
  shouldHoldAlertPopups,
} from './data/alertPopupVisibility';
import { countActiveSoundscapeLayers } from './data/soundscapeEngine';
import {
  getMoreSystemsList,
  loadDockCollapsedPreference,
  loadHeadsetQualityPreference,
  loadSkyBackgroundPreference,
  loadStarsModePreference,
  saveDockCollapsedPreference,
  saveHeadsetQualityPreference,
  saveSkyBackgroundPreference,
  saveStarsModePreference,
} from './utils/uiPreferences';

import {
  buildCelestialSearchItems,
  CelestialSearchItem,
  filterCelestialSearchItems,
} from './data/celestialSearch';
import {
  NASA_LAGRANGE_SPACECRAFT_IDS,
  NASA_ORBITING_FLEET_IDS,
  NASA_SPACECRAFT_ASSETS,
  NasaSpacecraftId,
} from './data/nasa3dResources';
import {
  clampLightingIntensity,
  DEFAULT_AMBIENT_LIGHT_INTENSITY,
  DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY,
} from './data/lightingEnvironment';
import { HudBottomSheet } from './components/HudBottomSheet';
import { PhoneShareMenuItems } from './components/PhoneShareMenuItems';
import { HudContainerProvider } from './components/HudContainerContext';
import { OverlayPresence } from './components/OverlayPresence';
import {
  HudSheetSnap,
  resolveNextActivePanelId,
} from './data/hudLayout';
import {
  computePhoneLayout,
  computeSidePanelWidthPx,
  PHONE_CARD_PEEK_HEIGHT_PX,
  resolvePhoneBrandLabel,
} from './data/phoneLayout';
import {
  getPhoneTopRowUtilityIds,
  shouldShowNextEventInPhoneBottomRow,
} from './data/phoneControlsMap';
import { useHudBarMetrics } from './hooks/useHudBarMetrics';
import { useIsPhoneViewport } from './hooks/useIsPhoneViewport';
import { otherPhoneSheetOpen, unfoldPhoneSheet } from './data/phoneSheetStack';
import { phonePopoverPlacement, PhoneSheetParents, useAnyPhoneSheetOpen, usePhoneSheet } from './components/SheetFold';
import { useControlsFold } from './hooks/useControlsFold';
import {
  getInitialKeepControlsVisible,
  KEEP_CONTROLS_VISIBLE_EVENT,
} from './data/controlsFold';
import { BLACK_HOLES_CATALOG } from './data/blackHoles';
import {
  CELESTIAL_VOYAGE_STOPS,
  CelestialVoyageStop,
} from './data/celestialVoyage';
import {
  createCustomBodyFromDraft,
  CustomSmallBody,
  CustomSmallBodyDraft,
  CustomSmallBodyType,
  getPresetsForSystem,
  loadCustomSmallBodies,
  saveCustomSmallBodies,
} from './data/customSmallBodies';
import {
  buildOrbitPathShareUrl,
  OrbitPathShareState,
} from './data/orbitPathShare';
import {
  buildViewShareUrl,
  parseSharedViewParams,
  ShareableViewSnapshot,
} from './data/shareView';
import {
  DEFAULT_SOUNDSCAPE_SETTINGS,
  SoundscapeLayerKey,
  SoundscapeSettings,
  SpaceSoundscapeEngine,
} from './data/soundscapeEngine';
import {
  AUTO_TRANSITION_DWELL_PRESETS_SEC,
  AutoTransitionDwellSec,
  buildOrbitalTransitionSequence,
  computeWaypointDwellMs,
  OrbitalTransitionWaypoint,
  stepOrbitalTransitionIndex,
} from './data/orbitalAutoTransition';

import { SystemDopplerSummary } from './data/dopplerShift';
import {
  ActiveFastForwardState,
  evaluateFastForwardProgress,
  FastForwardEventCategory,
  FastForwardWarpSpeedId,
  findNextEventForFastForward,
  getWarpPresetById,
} from './data/fastForwardEvent';
import { VoiceCommandAction } from './data/voiceCommands';
import {
  canStepBack,
  clearNavigationHistory,
  createInitialNavigationHistory,
  jumpToNavigationIndex,
  NavigationHistoryEntry,
  NavigationHistoryState,
  pushNavigationHistory,
  stepBackNavigation,
  stepForwardNavigation,
} from './data/navigationHistory';
import { ResonanceChainFilterMode } from './data/resonanceChains';
import { FastTravelTransitState } from './data/fastTravel';
import {
  buildDiscoveryCatalog,
  DEFAULT_DISCOVERY_FILTERS,
  DiscoveryFilters,
} from './data/habitability';
import {
  computeStarRelativeLayout,
  DEFAULT_STAR_CLUSTER_FILTERS,
  DEFAULT_STAR_CLUSTER_OPTIONS,
  filterStarClusterNodes,
  StarClusterFilters,
  StarClusterLayerOptions,
} from './data/starClusterCatalog';
import {
  buildCosmicWebSceneNodes,
  buildGalaxySceneNodes,
  COSMIC_WEB_NODES,
  CosmicScaleMode,
  CosmicWebFilters,
  DEFAULT_COSMIC_WEB_FILTERS,
  DEFAULT_GALAXY_FILTERS,
  DEFAULT_GALAXY_LAYER_OPTIONS,
  filterCosmicWebNodes,
  filterGalaxyNodes,
  GalaxyFilters,
  GalaxyLayerOptions,
  MILKY_WAY_LANDMARKS,
  NEIGHBOR_GALAXIES_CATALOG,
} from './data/galacticCatalog';
import {
  ActiveEclipseKind,
  ActiveEclipseTelemetry,
  computeUpcomingOrbitalEvents,
  detectActiveEclipses,
  getEventLookaheadDays,
  OrbitalEvent,
} from './data/orbitalEvents';
import {
  appendObservedTransitEntry,
  createObservedTransitEntry,
  loadObservedTransitLog,
  saveObservedTransitLog,
  TransitLogEntry,
} from './data/transitEventLog';
import { ParallaxLiveTelemetry } from './data/parallax';
import {
  createRecentSearchEntry,
  loadRecentSearches,
  RecentSearchEntry,
  recordRecentSearch,
  removeRecentSearch,
  saveRecentSearches,
} from './data/recentSearches';
import { getStarColorFromTemperature, STAR_SYSTEMS, StarSystemData } from './data/systems';
import {
  buildStarSystemFromExoplanetSummary,
  ExoplanetSystemSummary,
  loadImportedSystems,
  saveImportedSystems,
} from './data/liveAstronomy';
import {
  computeInterstellarTrajectory,
  InterstellarFastTravelRequest,
} from './three/interstellarTransition';
import {
  clampCameraSpringDamping,
  clampCameraSpringStiffness,
  getCameraEasingPreset,
} from './data/cameraEasing';
import { fetchBriefingEnabled } from './data/astronomyBriefing';
import { getNextVrEnvironmentPreset } from './data/vrEnvironments';
import { detectSystemResonances } from './data/resonances';
import {
  ActiveResonanceNotification,
  createResonanceNotificationTracker,
  evaluateResonanceApproaches,
  MAX_VISIBLE_RESONANCE_NOTIFICATIONS,
  selectNewResonanceNotifications,
} from './data/resonanceNotifications';
import { ORBIT_TRAIL_FADE_PRESETS } from './data/orbitAppearance';
import {
  ActiveTransitOrbitAlert,
  createTransitAlertTracker,
  DEFAULT_TRANSIT_ALERT_SETTINGS,
  evaluateTransitOrbitAlerts,
  findNextAlertableTransitEvent,
  MAX_VISIBLE_TRANSIT_ALERTS,
  selectNewTransitOrbitAlerts,
  TransitAlertSettings,
} from './data/transitOrbitAlerts';
import {
  ActiveLagrangeNotification,
  createLagrangeNotificationTracker,
  evaluateSystemLagrangeThresholdEntries,
  LagrangeThresholdEntryEvent,
  MAX_VISIBLE_LAGRANGE_NOTIFICATIONS,
  selectNewLagrangeNotifications,
} from './data/lagrangeNotifications';
import { LagrangeTargetId } from './data/lagrangePath';
import {
  extractStarSpectralCode,
  extractStarSpectralLetter,
  filterStarSystems,
  getSpectralCodeTextClass,
} from './data/systemSearch';
import { pickDefaultTidalFocusPlanet } from './data/tidalForces';
import { getNextLightingEnvironmentPreset } from './data/lightingEnvironment';
import {
  DEFAULT_WEBXR_STATUS,
  exportGalaxyMapToUsdzBlob,
  exportSystemToUsdzBlob,
  formatVisionOsQuickLookUrl,
  getArScalePreset,
  WebXrStatusSnapshot,
} from './three/webXrController';
import {
  BooleanDisplaySettingKey,
  DEFAULT_DISPLAY_SETTINGS,
  OrreryDisplaySettings,
} from './types/displaySettings';

// J2000 reference epoch: Jan 1, 2000 12:00 UTC
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

function getDefaultTimeScaleForSystem(systemId: string, system?: StarSystemData): number {
  switch (systemId) {
    case 'trappist1':
    case 'hd189733':
    case 'barnard':
      return 0.5;
    case 'kepler186':
      return 2.0;
    case 'cancri55':
      return 1.5;
    case 'solar':
      return OPENING_DAYS_PER_SEC;
    default: {
      if (system && system.planets.length > 0) {
        const minPeriod = Math.min(...system.planets.map((p) => p.orbitalPeriodDays));
        if (minPeriod < 10) return 0.5;
        if (minPeriod < 45) return 1.5;
        if (minPeriod < 180) return 3.0;
        if (minPeriod > 2000) return 25.0;
      }
      return 5.0;
    }
  }
}

const MENU_SHEET_PARENTS = ['menu'];
// The sm: class ignores the bottom row, and a sideways phone is wider than sm
const PHONE_MENU_MAX_HEIGHT = 'calc(100dvh - var(--hud-top, 44px) - var(--hud-bottom, 44px) - 0.75rem)';

export default function App() {
  const [activeSystemId, setActiveSystemId] = useState<string>('solar');
  const [systemSearchQuery, setSystemSearchQuery] = useState<string>('');
  const [focusedBodyId, setFocusedBodyId] = useState<string | null>(null);
  const [focusedMoonId, setFocusedMoonId] = useState<string | null>(null);
  const [focusedParallaxStarId, setFocusedParallaxStarId] = useState<string | null>(null);
  const [openedEclipseCardTarget, setOpenedEclipseCardTarget] = useState<{
    planetId: string;
    moonId?: string;
    kind?: ActiveEclipseKind;
  } | null>(null);
  const openedEclipseSeenActiveRef = useRef<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [timeScaleDaysPerSec, setTimeScaleDaysPerSec] = useState<number>(OPENING_DAYS_PER_SEC);
  const [effectiveTimeScaleState, setEffectiveTimeScaleState] = useState<{
    speed: number;
    isTransitioning: boolean;
  }>({ speed: OPENING_DAYS_PER_SEC, isTransitioning: false });
  const handleEffectiveTimeScaleChange = useCallback(
    (speed: number, isTransitioning: boolean) => {
      setEffectiveTimeScaleState((prev) =>
        prev.speed === speed && prev.isTransitioning === isTransitioning
          ? prev
          : { speed, isTransitioning }
      );
    },
    []
  );
  const [importedSystems, setImportedSystems] = useState<StarSystemData[]>(() =>
    loadImportedSystems()
  );
  const [exoplanetArchiveOpen, setExoplanetArchiveOpen] = useState<boolean>(false);
  const allStarSystems = useMemo(
    () => [...STAR_SYSTEMS, ...importedSystems],
    [importedSystems]
  );
  const existingSystemIds = useMemo(
    () => new Set(allStarSystems.map((s) => s.id)),
    [allStarSystems]
  );
  const filteredStarSystems = useMemo(
    () => filterStarSystems(allStarSystems, systemSearchQuery),
    [allStarSystems, systemSearchQuery]
  );
  const celestialSearchItems = useMemo(
    () => buildCelestialSearchItems(allStarSystems),
    [allStarSystems]
  );
  const celestialSearchResults = useMemo(
    () => filterCelestialSearchItems(celestialSearchItems, systemSearchQuery, 12),
    [celestialSearchItems, systemSearchQuery]
  );
  const [searchDropdownOpen, setSearchDropdownOpen] = useState<boolean>(false);
  const [phoneSearchOpen, setPhoneSearchOpen] = useState<boolean>(false);
  const [searchActiveIndex, setSearchActiveIndex] = useState<number>(0);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const phoneSearchBoxRef = useRef<HTMLDivElement | null>(null);
  const phoneSearchInputRef = useRef<HTMLInputElement | null>(null);
  const searchDropdownRef = useRef<HTMLDivElement | null>(null);
  const lastFullDockHeightRef = useRef<number>(200);
  const [searchDropdownRect, setSearchDropdownRect] = useState<{
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const [displaySettings, setDisplaySettings] = useState<OrreryDisplaySettings>(() => {
    if (typeof window === 'undefined') return DEFAULT_DISPLAY_SETTINGS;
    let next = DEFAULT_DISPLAY_SETTINGS;
    try {
      const saved = window.localStorage.getItem('orrery.lightingFineTune.v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<{
          ambientLightIntensity: number;
          directionalSunlightIntensity: number;
        }>;
        next = {
          ...next,
          ambientLightIntensity: clampLightingIntensity(
            Number(parsed.ambientLightIntensity),
            0,
            2.5,
            DEFAULT_AMBIENT_LIGHT_INTENSITY
          ),
          directionalSunlightIntensity: clampLightingIntensity(
            Number(parsed.directionalSunlightIntensity),
            0,
            2.5,
            DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY
          ),
        };
      }
    } catch {
      // Ignore invalid stored lighting preferences
    }
    try {
      const savedSpring = window.localStorage.getItem('orrery.cameraSpring.v1');
      if (savedSpring) {
        const parsed = JSON.parse(savedSpring) as Partial<{
          stiffness: number | null;
          damping: number | null;
        }>;
        next = {
          ...next,
          cameraSpringStiffness:
            typeof parsed.stiffness === 'number' && Number.isFinite(parsed.stiffness)
              ? clampCameraSpringStiffness(parsed.stiffness)
              : null,
          cameraSpringDamping:
            typeof parsed.damping === 'number' && Number.isFinite(parsed.damping)
              ? clampCameraSpringDamping(parsed.damping)
              : null,
        };
      }
    } catch {
      // Ignore invalid stored camera spring preferences
    }
    next = {
      ...next,
      skyBackgroundMode: loadSkyBackgroundPreference(),
      starsMode: loadStarsModePreference(),
      headsetQuality: loadHeadsetQualityPreference(),
    };
    return next;
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        'orrery.lightingFineTune.v1',
        JSON.stringify({
          ambientLightIntensity: displaySettings.ambientLightIntensity,
          directionalSunlightIntensity: displaySettings.directionalSunlightIntensity,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    displaySettings.ambientLightIntensity,
    displaySettings.directionalSunlightIntensity,
  ]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (
        displaySettings.cameraSpringStiffness === null &&
        displaySettings.cameraSpringDamping === null
      ) {
        window.localStorage.removeItem('orrery.cameraSpring.v1');
      } else {
        window.localStorage.setItem(
          'orrery.cameraSpring.v1',
          JSON.stringify({
            stiffness: displaySettings.cameraSpringStiffness,
            damping: displaySettings.cameraSpringDamping,
          })
        );
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [
    displaySettings.cameraSpringStiffness,
    displaySettings.cameraSpringDamping,
  ]);
  useEffect(() => {
    saveSkyBackgroundPreference(displaySettings.skyBackgroundMode);
  }, [displaySettings.skyBackgroundMode]);
  useEffect(() => {
    saveStarsModePreference(displaySettings.starsMode);
    if (displaySettings.starsMode === 'off') {
      setSelectedHygStar(null);
    }
  }, [displaySettings.starsMode]);
  useEffect(() => {
    saveHeadsetQualityPreference(displaySettings.headsetQuality);
  }, [displaySettings.headsetQuality]);
  const [selectedHygStar, setSelectedHygStar] = useState<SelectedHygStar | null>(null);
  const [liveEclipsePanelOpen, setLiveEclipsePanelOpen] = useState<boolean>(false);
  const [selectedNasaSpacecraftId, setSelectedNasaSpacecraftId] =
    useState<NasaSpacecraftId | null>(null);
  const [spacecraftDisplaySlowedState, setSpacecraftDisplaySlowedState] = useState<{
    id: NasaSpacecraftId | null;
    slowed: boolean;
  }>({ id: null, slowed: false });
  const handleSpacecraftDisplaySlowedChange = useCallback(
    (spacecraftId: NasaSpacecraftId, slowed: boolean) => {
      setSpacecraftDisplaySlowedState((prev) =>
        prev.id === spacecraftId && prev.slowed === slowed
          ? prev
          : { id: spacecraftId, slowed }
      );
    },
    []
  );
  const [craftChaseViewEnabled, setCraftChaseViewEnabled] = useState<boolean>(true);
  const [realSizeSpacecraftId, setRealSizeSpacecraftId] =
    useState<NasaSpacecraftId | null>(null);
  const [nasaSpacecraftFocusSignal, setNasaSpacecraftFocusSignal] = useState<number>(0);
  const [spacecraftRestoreSignal, setSpacecraftRestoreSignal] = useState<number>(0);
  const [spacecraftSpeedOverride, setSpacecraftSpeedOverride] =
    useState<SpacecraftSpeedOverride | null>(null);
  const spacecraftSpeedOverrideRef = useRef<SpacecraftSpeedOverride | null>(null);
  spacecraftSpeedOverrideRef.current = spacecraftSpeedOverride;

  // Craft whose slowdown the user undid with Restore speed; it is not slowed again until re-picked
  const releasedCraftRef = useRef<NasaSpacecraftId | null>(null);

  const clearSpacecraftSpeedOverride = useCallback(() => {
    releasedCraftRef.current = null;
    spacecraftSpeedOverrideRef.current = null;
    setSpacecraftSpeedOverride(null);
  }, []);

  const restoreSpacecraftSpeedIfNeeded = useCallback(() => {
    const active = spacecraftSpeedOverrideRef.current;
    const restored = restoreFollowSpeed(active);
    if (!restored) return;
    releasedCraftRef.current = restored.releasedCraftId;
    spacecraftSpeedOverrideRef.current = null;
    setSpacecraftSpeedOverride(null);
    setSpacecraftRestoreSignal((n) => n + 1);
    setTimeScaleDaysPerSec(restored.speed);
  }, []);

  const handleManualTimeScaleChange = useCallback(
    (nextSpeed: number) => {
      if (speedChoiceStartsClock(nextSpeed, timeScaleDaysPerSecRef.current)) setIsPlaying(true);
      releasedCraftRef.current = null;
      if (selectedNasaSpacecraftId && isPlaying) {
        const followEval = evaluateSpacecraftFollowState({
          craftId: selectedNasaSpacecraftId,
          timeScaleDaysPerSec: nextSpeed,
          isPlaying: true,
        });
        if (followEval?.tooFastToFollow) {
          const plan = computeSpacecraftFocusTimeScale(selectedNasaSpacecraftId, nextSpeed);
          if (plan.shouldSlow) {
            const nextOverride: SpacecraftSpeedOverride = {
              craftId: selectedNasaSpacecraftId,
              craftName: plan.craftName,
              orbitPeriodLabel: plan.orbitPeriodLabel,
              previousTimeScaleDaysPerSec: nextSpeed,
              slowedTimeScaleDaysPerSec: plan.targetTimeScaleDaysPerSec,
            };
            spacecraftSpeedOverrideRef.current = nextOverride;
            setSpacecraftSpeedOverride(nextOverride);
            setTimeScaleDaysPerSec(plan.targetTimeScaleDaysPerSec);
            return;
          }
        }
      }
      clearSpacecraftSpeedOverride();
      setTimeScaleDaysPerSec(nextSpeed);
    },
    [clearSpacecraftSpeedOverride, isPlaying, selectedNasaSpacecraftId]
  );

  useEffect(() => {
    if (!selectedNasaSpacecraftId) {
      setRealSizeSpacecraftId(null);
      if (spacecraftSpeedOverrideRef.current) {
        restoreSpacecraftSpeedIfNeeded();
      }
      return;
    }
    if (realSizeSpacecraftId !== selectedNasaSpacecraftId) {
      setRealSizeSpacecraftId(null);
    }
    const slowdown = followSlowdownOnTick({
      craftId: selectedNasaSpacecraftId,
      speed: timeScaleDaysPerSec,
      isPlaying,
      override: spacecraftSpeedOverrideRef.current,
      releasedCraftId: releasedCraftRef.current,
    });
    if (slowdown) {
      spacecraftSpeedOverrideRef.current = slowdown;
      setSpacecraftSpeedOverride(slowdown);
      setTimeScaleDaysPerSec(slowdown.slowedTimeScaleDaysPerSec);
    }
  }, [
    selectedNasaSpacecraftId,
    realSizeSpacecraftId,
    isPlaying,
    timeScaleDaysPerSec,
    restoreSpacecraftSpeedIfNeeded,
  ]);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(() =>
    loadDockCollapsedPreference()
  );
  useEffect(() => {
    saveDockCollapsedPreference(dockCollapsed);
  }, [dockCollapsed]);
  const { isPhone, isPhoneLandscape } = useIsPhoneViewport();
  const [overviewChipExpanded, setOverviewChipExpanded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem('celestial-orrery-overview-chip-expanded') === 'true';
    } catch {
      return false;
    }
  });
  const overviewChipBtnRef = useRef<HTMLButtonElement | null>(null);
  const overviewPopoverRef = useRef<HTMLDivElement | null>(null);
  const [overviewPopoverLeftPx, setOverviewPopoverLeftPx] = useState<number | null>(null);
  const handleToggleOverviewChipExpanded = useCallback(() => {
    setOverviewChipExpanded((prev) => {
      const next = !prev;
      try {
        window.sessionStorage.setItem('celestial-orrery-overview-chip-expanded', String(next));
      } catch {
        // Ignore sessionStorage restrictions
      }
      return next;
    });
  }, []);
  const handleCloseOverviewChip = useCallback(() => {
    setOverviewChipExpanded(false);
    try {
      window.sessionStorage.setItem('celestial-orrery-overview-chip-expanded', 'false');
    } catch {
      // Ignore sessionStorage restrictions
    }
  }, []);
  useEffect(() => {
    if (!overviewChipExpanded || typeof window === 'undefined') return;
    const syncPosition = () => {
      const btn = overviewChipBtnRef.current;
      if (!btn) {
        setOverviewPopoverLeftPx(null);
        return;
      }
      const rect = btn.getBoundingClientRect();
      const maxLeft = Math.max(16, window.innerWidth - 352);
      setOverviewPopoverLeftPx(Math.max(16, Math.min(Math.round(rect.left), maxLeft)));
    };
    syncPosition();
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        shouldCloseOverviewChipOnPointerDown({
          target: e.target as Node | null,
          cardEl: overviewPopoverRef.current,
          chipButtonEl: overviewChipBtnRef.current,
        })
      ) {
        handleCloseOverviewChip();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseOverviewChip();
      }
    };
    window.addEventListener('resize', syncPosition);
    if (!isPhone) {
      document.addEventListener('mousedown', onPointerDown);
      document.addEventListener('touchstart', onPointerDown, { passive: true });
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', syncPosition);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [overviewChipExpanded, handleCloseOverviewChip, isPhone]);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [comparisonOpen, setComparisonOpen] = useState<boolean>(false);
  const [scaleComparisonOpen, setScaleComparisonOpen] = useState<boolean>(false);
  const [lagrangePotentialOpen, setLagrangePotentialOpen] = useState<boolean>(false);
  const [lagrangePotentialPointId, setLagrangePotentialPointId] =
    useState<LagrangeTargetId>('L2');
  const [lightCurveOpen, setLightCurveOpen] = useState<boolean>(false);
  const [surfaceViewerOpen, setSurfaceViewerOpen] = useState<boolean>(false);
  const [hzChartOpen, setHzChartOpen] = useState<boolean>(false);
  const [orbitSnap, setOrbitSnap] = useState<boolean>(false);
  const [eclipseDilatedSpeed, setEclipseDilatedSpeed] = useState<number | null>(null);
  const [notesOpen, setNotesOpen] = useState<boolean>(false);
  const [briefingEnabled, setBriefingEnabled] = useState<boolean>(false);
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    void fetchBriefingEnabled(controller.signal).then((enabled) => {
      if (!cancelled) {
        setBriefingEnabled(enabled);
      }
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);
  const [glossaryOpen, setGlossaryOpen] = useState<boolean>(false);
  const [glossaryInitialTermId, setGlossaryInitialTermId] = useState<string | null>(null);
  const [xrGuideOpen, setXrGuideOpen] = useState<boolean>(false);
  const [shareQrOpen, setShareQrOpen] = useState<boolean>(false);
  const [shareQrIncludeOrbitPath, setShareQrIncludeOrbitPath] = useState<boolean>(true);
  const [soundscapeSettings, setSoundscapeSettings] = useState<SoundscapeSettings>(
    DEFAULT_SOUNDSCAPE_SETTINGS
  );
  const soundscapeEngineRef = useRef<SpaceSoundscapeEngine | null>(null);
  const [transitLogOpen, setTransitLogOpen] = useState<boolean>(false);
  const [observedTransitLog, setObservedTransitLog] = useState<TransitLogEntry[]>(() =>
    loadObservedTransitLog()
  );
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [autoAnimateTransitions, setAutoAnimateTransitions] = useState<boolean>(false);
  const [autoTransitionIndex, setAutoTransitionIndex] = useState<number>(0);
  const [autoTransitionDwellSec, setAutoTransitionDwellSec] = useState<AutoTransitionDwellSec>(8);
  const [autoTransitionProgress, setAutoTransitionProgress] = useState<number>(0);
  const [dopplerSummary, setDopplerSummary] = useState<SystemDopplerSummary | null>(null);
  const [customSmallBodies, setCustomSmallBodies] = useState<CustomSmallBody[]>(() =>
    loadCustomSmallBodies()
  );
  const [customBodiesOpen, setCustomBodiesOpen] = useState<boolean>(false);
  const [closeApproachesOpen, setCloseApproachesOpen] = useState<boolean>(false);
  const [customBodyInitialType, setCustomBodyInitialType] =
    useState<CustomSmallBodyType>('comet');
  const [selectedCustomBodyId, setSelectedCustomBodyId] = useState<string | null>(null);
  const [customBodyFocusSignal, setCustomBodyFocusSignal] = useState<number>(0);
  const [customBodyDraftPreview, setCustomBodyDraftPreview] =
    useState<CustomSmallBodyDraft | null>(null);
  const [fastForwardOpen, setFastForwardOpen] = useState<boolean>(false);
  const [fastForwardCategory, setFastForwardCategory] =
    useState<FastForwardEventCategory>('any');
  const [fastForwardWarpSpeed, setFastForwardWarpSpeed] =
    useState<FastForwardWarpSpeedId>('rapid');
  const [fastForwardAutoFocus, setFastForwardAutoFocus] = useState<boolean>(true);
  const [activeFastForward, setActiveFastForward] = useState<ActiveFastForwardState | null>(null);
  const [fastForwardHud, setFastForwardHud] = useState<{
    progress: number;
    remainingDays: number;
    rate: number;
  }>({ progress: 0, remainingDays: 0, rate: 0 });
  const wasPlayingBeforeWarpRef = useRef<boolean>(true);
  const [celestialVoyageActive, setCelestialVoyageActive] = useState<boolean>(false);
  const [voyageStopIndex, setVoyageStopIndex] = useState<number>(0);
  const [voyageAutoPlaying, setVoyageAutoPlaying] = useState<boolean>(true);
  const [voyageDwellProgress, setVoyageDwellProgress] = useState<number>(0);
  const voyageFocusTimerRef = useRef<number | null>(null);
  const [toolsMenuOpen, setToolsMenuOpen] = useState<boolean>(false);
  const [walkthroughWanted, setWalkthroughWanted] = useState<boolean>(() => !hasSeenWalkthrough());
  const [bootLoaderHidden, setBootLoaderHidden] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  useEffect(() => whenBootLoaderHidden(document, () => setBootLoaderHidden(true)), []);
  const closeWalkthrough = useCallback(() => {
    markWalkthroughSeen();
    setWalkthroughWanted(false);
  }, []);
  const voiceHostRef = useRef<VoiceCommandHandle>(null);
  // Menu first, then Voice, so the two never stack
  const openVoiceFromMenu = useCallback(() => {
    setToolsMenuOpen(false);
    voiceHostRef.current?.open();
  }, []);
  const [moreSystemsMenuOpen, setMoreSystemsMenuOpen] = useState<boolean>(false);
  const [tickerAlertsPopoverOpen, setTickerAlertsPopoverOpen] = useState<boolean>(false);
  const [tickerFilterMenuOpen, setTickerFilterMenuOpen] = useState<boolean>(false);
  const [extraDimensionsOpen, setExtraDimensionsOpen] = useState<boolean>(false);
  const [stringTheoryViewOpen, setStringTheoryViewOpen] = useState<boolean>(false);
  const [beyondGalaxiesOpen, setBeyondGalaxiesOpen] = useState<boolean>(false);
  const [beyondGalaxiesInitialShellId, setBeyondGalaxiesInitialShellId] = useState<
    string | undefined
  >(undefined);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);
  const toolsBtnRef = useRef<HTMLButtonElement | null>(null);
  const topBarsRef = useRef<HTMLDivElement | null>(null);
  const topHeaderRef = useRef<HTMLElement | null>(null);
  const topRow1Ref = useRef<HTMLDivElement | null>(null);
  const topBrandRef = useRef<HTMLDivElement | null>(null);
  const topSearchWrapRef = useRef<HTMLDivElement | null>(null);
  const topSystemsWrapRef = useRef<HTMLDivElement | null>(null);
  const topQuickButtonsRef = useRef<HTMLDivElement | null>(null);
  const topUtilityIconsRef = useRef<HTMLDivElement | null>(null);
  const topPathWrapRef = useRef<HTMLDivElement | null>(null);
  const topRightZoneRef = useRef<HTMLDivElement | null>(null);
  const [topRow1Width, setTopRow1Width] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const [topBarMeasured, setTopBarMeasured] = useState<TopBarMeasuredWidths>({});
  const topBarWidthCacheRef = useRef<{
    chipKey: string;
    trailKey: string;
    utilityIconsWidthPx?: number;
    quickLabeledWidthPx?: number;
    quickIconsWidthPx?: number;
    overviewChipFullWidthPx?: number;
    overviewChipNameOnlyWidthPx?: number;
    pathFullWidthPx?: number;
    pathCollapsedWidthPx?: number;
  }>({ chipKey: '', trailKey: '' });
  const topBarLiveContextRef = useRef<{
    overviewChipVisible: boolean;
    chipKey: string;
    trailKey: string;
    quickMode: TopBarQuickButtonsMode;
    chipMode: TopBarOverviewChipMode;
    pathMode: TopBarPathMode;
  }>({
    overviewChipVisible: true,
    chipKey: '',
    trailKey: '',
    quickMode: 'labeled',
    chipMode: 'full',
    pathMode: 'full',
  });
  const [isCoarsePointer, setIsCoarsePointer] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const syncPointerType = () => setIsCoarsePointer(mq.matches);
    syncPointerType();
    mq.addEventListener('change', syncPointerType);
    return () => mq.removeEventListener('change', syncPointerType);
  }, []);
  const dockWrapMeasureRef = useRef<HTMLDivElement | null>(null);
  const dockTabMeasureRef = useRef<HTMLDivElement | null>(null);
  const tickerMeasureRef = useRef<HTMLElement | null>(null);
  const [hudSheetSnap, setHudSheetSnap] = useState<HudSheetSnap>('collapsed');
  const userCollapsedSidePanelRef = useRef<boolean>(false);
  const [phoneEventsOpen, setPhoneEventsOpen] = useState<boolean>(false);
  const [phoneNextEventText, setPhoneNextEventText] = useState<string | null>(null);
  const [keepControlsVisible, setKeepControlsVisible] = useState<boolean>(() =>
    getInitialKeepControlsVisible()
  );
  const [dockAnyMenuOpen, setDockAnyMenuOpen] = useState<boolean>(false);
  useEffect(() => {
    const onSync = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      if (typeof detail === 'boolean') {
        setKeepControlsVisible(detail);
      }
    };
    window.addEventListener(KEEP_CONTROLS_VISIBLE_EVENT, onSync);
    return () => window.removeEventListener(KEEP_CONTROLS_VISIBLE_EVENT, onSync);
  }, []);
  const [activeBelowLgPanelId, setActiveBelowLgPanelId] = useState<string>('telemetry');
  const [telemetryForceExpandSignal, setTelemetryForceExpandSignal] = useState<number>(0);
  const navBarRef = useRef<HTMLElement | null>(null);
  const navDividerRef = useRef<HTMLDivElement | null>(null);
  const navStripRef = useRef<HTMLDivElement | null>(null);
  const navMoreWrapRef = useRef<HTMLDivElement | null>(null);
  const navItemElRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const navItemWidthCacheRef = useRef<Record<string, number>>({
    galaxy: 74,
    solar: 122,
    voyager: 118,
    voyage: 146,
    archive: 80,
  });
  const [overflowNavIds, setOverflowNavIds] = useState<string[]>([]);
  const { isInstallable: pwaIsInstallable, isInstalled: pwaIsInstalled, isIOS: pwaIsIOS } =
    usePWAInstall();
  const hasHeaderInstallButton = !pwaIsInstalled && (pwaIsInstallable || pwaIsIOS);

  const registerNavItemRef = useCallback(
    (id: string) => (el: HTMLButtonElement | null) => {
      navItemElRefs.current[id] = el;
      if (el && el.offsetWidth > 0) {
        navItemWidthCacheRef.current[id] = el.offsetWidth;
      }
    },
    []
  );

  // Phones fold the Menu on a sky tap instead (phoneSheetStack)
  useEffect(() => {
    if (!toolsMenuOpen || isPhone) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !toolsMenuRef.current?.contains(target) &&
        !toolsBtnRef.current?.contains(target)
      ) {
        setToolsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setToolsMenuOpen(false);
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
  }, [toolsMenuOpen, isPhone]);

  useEffect(() => {
    if (zenMode) setToolsMenuOpen(false);
  }, [zenMode]);

  const handleSetSlowMoSpeed = useCallback(
    (absDaysPerSec: number) => {
      clearSpacecraftSpeedOverride();
      setTimeScaleDaysPerSec((prev) =>
        prev < 0 ? -Math.abs(absDaysPerSec) : Math.abs(absDaysPerSec)
      );
      setIsPlaying(true);
    },
    [clearSpacecraftSpeedOverride]
  );
  const [resonanceChainFilterMode, setResonanceChainFilterMode] =
    useState<ResonanceChainFilterMode>('all');
  const [selectedResonanceChainLinkId, setSelectedResonanceChainLinkId] = useState<string | null>(
    null
  );
  const [hoveredResonanceChainLinkId, setHoveredResonanceChainLinkId] = useState<string | null>(
    null
  );
  const [highlightedInteriorLayerId, setHighlightedInteriorLayerId] = useState<string | null>(
    null
  );
  const [interiorJourneyStep, setInteriorJourneyStep] = useState<number | null>(null);
  const [surfaceWalkBodyId, setSurfaceWalkBodyId] = useState<SurfaceBodyId | null>(null);
  const menuSheet = usePhoneSheet({
    id: 'menu',
    open: toolsMenuOpen && !zenMode,
    onClose: () => setToolsMenuOpen(false),
  });
  // Open is not the same as on screen, so look for the Menu itself after every render
  const [menuMounted, setMenuMounted] = useState(false);
  useLayoutEffect(() => {
    setMenuMounted(toolsMenuRef.current !== null);
  });
  // Breadcrumb for the iOS crash log: how long the phone Menu list is (no-op on the web).
  const phoneMenuOpen = isPhone && toolsMenuOpen && !zenMode;
  useEffect(() => {
    if (!phoneMenuOpen) return;
    const list = toolsMenuRef.current;
    crumb('menu-open', {
      rows: list?.querySelectorAll('[role^="menuitem"]').length ?? 0,
      scrollHeight: list?.scrollHeight ?? 0,
      clientHeight: list?.clientHeight ?? 0,
    });
    return () => crumb('menu-close');
  }, [phoneMenuOpen]);
  const searchSheet = usePhoneSheet({
    id: 'search',
    open: phoneSearchOpen && !zenMode,
    onClose: () => {
      setSearchDropdownOpen(false);
      setPhoneSearchOpen(false);
    },
  });
  const sheetOpen = useAnyPhoneSheetOpen();
  // Folded, the search box is out of the way and the top row is back
  const searchFieldShown = phoneSearchOpen && !searchSheet.folded;
  const hudMetrics = useHudBarMetrics({
    topBarsRef,
    dockWrapRef: dockWrapMeasureRef,
    dockTabRef: dockTabMeasureRef,
    tickerRef: tickerMeasureRef,
    dockCollapsed,
    surfaceWalkActive: Boolean(surfaceWalkBodyId),
  });
  const brandLabel = resolvePhoneBrandLabel(hudMetrics.viewportWidth, isPhone);
  const [surfaceWalkTelemetry, setSurfaceWalkTelemetry] = useState<SurfaceWalkTelemetry | null>(
    null
  );
  const [surfaceWalkLoadError, setSurfaceWalkLoadError] = useState<string | null>(null);
  const surfaceWalkErrorTimerRef = useRef<number | null>(null);
  const clearSurfaceWalkLoadError = useCallback(() => {
    if (surfaceWalkErrorTimerRef.current !== null) {
      window.clearTimeout(surfaceWalkErrorTimerRef.current);
      surfaceWalkErrorTimerRef.current = null;
    }
    setSurfaceWalkLoadError(null);
  }, []);
  const handleSurfaceWalkLoadError = useCallback(() => {
    if (surfaceWalkErrorTimerRef.current !== null) {
      window.clearTimeout(surfaceWalkErrorTimerRef.current);
    }
    setSurfaceWalkLoadError("Couldn't open the landing. Please try again.");
    surfaceWalkErrorTimerRef.current = window.setTimeout(() => {
      surfaceWalkErrorTimerRef.current = null;
      setSurfaceWalkLoadError(null);
    }, 5000);
  }, []);
  useEffect(() => {
    return () => {
      if (surfaceWalkErrorTimerRef.current !== null) {
        window.clearTimeout(surfaceWalkErrorTimerRef.current);
      }
    };
  }, []);
  const surfaceWalkCommandRef = useRef<SurfaceWalkCommandBridge | null>(null);
  const handleStartSurfaceWalk = useCallback(
    (siteId?: SurfaceBodyId) => {
      clearSurfaceWalkLoadError();
      setInteriorJourneyStep(null);
      setHighlightedInteriorLayerId(null);
      setSurfaceWalkTelemetry(null);
      setSurfaceWalkBodyId(siteId ?? 'moon');
    },
    [clearSurfaceWalkLoadError]
  );
  const handleExitSurfaceWalk = useCallback(() => {
    setSurfaceWalkBodyId(null);
    setSurfaceWalkTelemetry(null);
  }, []);
  useEffect(() => {
    setInteriorJourneyStep(null);
    setHighlightedInteriorLayerId(null);
    setSurfaceWalkBodyId(null);
    setSurfaceWalkTelemetry(null);
    setDisplaySettings((prev) =>
      prev.showPlanetInterior ? { ...prev, showPlanetInterior: false } : prev
    );
  }, [focusedBodyId, focusedMoonId, activeSystemId]);
  const [discoveryMode, setDiscoveryMode] = useState<boolean>(false);
  const activeToolsCount =
    (displaySettings.starClusterView ? 1 : 0) +
    (stringTheoryViewOpen ? 1 : 0) +
    (discoveryMode ? 1 : 0) +
    (scaleComparisonOpen ? 1 : 0) +
    (lagrangePotentialOpen ? 1 : 0) +
    (lightCurveOpen ? 1 : 0) +
    (surfaceViewerOpen ? 1 : 0) +
    (hzChartOpen ? 1 : 0) +
    (comparisonOpen ? 1 : 0) +
    (liveEclipsePanelOpen ? 1 : 0) +
    (transitLogOpen ? 1 : 0) +
    (fastForwardOpen ? 1 : 0) +
    (customBodiesOpen ? 1 : 0) +
    (closeApproachesOpen ? 1 : 0) +
    (displaySettings.showDopplerShift ? 1 : 0) +
    (notesOpen ? 1 : 0) +
    (glossaryOpen ? 1 : 0) +
    (exportModalOpen ? 1 : 0);

  const recomputeTopNavOverflow = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const headerEl = topHeaderRef.current;
    const row1El = topRow1Ref.current;
    const measuredRow1Width =
      row1El && row1El.clientWidth > 0
        ? row1El.clientWidth
        : headerEl && headerEl.clientWidth > 0
          ? headerEl.clientWidth
          : vw;
    setTopRow1Width((prev) => (Math.abs(prev - measuredRow1Width) <= 1 ? prev : measuredRow1Width));

    if (row1El && row1El.clientWidth > 0) {
      const rowStyle = window.getComputedStyle(row1El);
      const measuredGapPx = parseFloat(rowStyle.columnGap || rowStyle.gap) || 8;
      const ctx = topBarLiveContextRef.current;
      const cache = topBarWidthCacheRef.current;

      if (cache.chipKey !== ctx.chipKey) {
        cache.chipKey = ctx.chipKey;
        delete cache.overviewChipFullWidthPx;
        delete cache.overviewChipNameOnlyWidthPx;
      }
      if (cache.trailKey !== ctx.trailKey) {
        cache.trailKey = ctx.trailKey;
        delete cache.pathFullWidthPx;
        delete cache.pathCollapsedWidthPx;
      }

      const brandW = topBrandRef.current?.offsetWidth ?? 0;
      const searchW =
        topSearchWrapRef.current?.offsetWidth || searchBoxRef.current?.offsetWidth || 0;
      const systemsW = topSystemsWrapRef.current?.offsetWidth ?? 0;
      const rightW = topRightZoneRef.current?.offsetWidth ?? 0;

      const utilEl = topUtilityIconsRef.current;
      if (utilEl && utilEl.offsetWidth > 0) {
        cache.utilityIconsWidthPx = utilEl.offsetWidth;
      }
      const quickEl = topQuickButtonsRef.current;
      if (quickEl && quickEl.offsetWidth > 0) {
        if (ctx.quickMode === 'labeled') {
          cache.quickLabeledWidthPx = quickEl.offsetWidth;
        } else if (ctx.quickMode === 'icons') {
          cache.quickIconsWidthPx = quickEl.offsetWidth;
        }
      }
      const chipEl = overviewChipBtnRef.current;
      if (chipEl && chipEl.offsetWidth > 0) {
        if (ctx.chipMode === 'full') {
          cache.overviewChipFullWidthPx = chipEl.offsetWidth;
        } else if (ctx.chipMode === 'name-only') {
          cache.overviewChipNameOnlyWidthPx = chipEl.offsetWidth;
        }
      }
      const pathWrapEl = topPathWrapRef.current;
      if (pathWrapEl) {
        const navInnerEl = pathWrapEl.querySelector('nav');
        const unclippedPathW = Math.max(
          navInnerEl ? navInnerEl.scrollWidth : 0,
          pathWrapEl.offsetWidth
        );
        if (unclippedPathW > 0) {
          if (pathWrapEl.querySelector('[data-testid="path-collapsed-parent"]')) {
            cache.pathCollapsedWidthPx = unclippedPathW;
          } else {
            cache.pathFullWidthPx = unclippedPathW;
          }
        }
      }

      const nextMeasured: TopBarMeasuredWidths = {
        rowWidthPx: row1El.clientWidth,
        gapPx: measuredGapPx,
        brandWidthPx: brandW > 0 ? brandW : undefined,
        searchWidthPx: searchW > 0 ? searchW : undefined,
        systemsWidthPx: systemsW > 0 ? systemsW : undefined,
        rightZoneWidthPx: rightW > 0 ? rightW : undefined,
        utilityIconsWidthPx: cache.utilityIconsWidthPx,
        quickLabeledWidthPx: cache.quickLabeledWidthPx,
        quickIconsWidthPx: cache.quickIconsWidthPx,
        overviewChipFullWidthPx: cache.overviewChipFullWidthPx,
        overviewChipNameOnlyWidthPx: cache.overviewChipNameOnlyWidthPx,
        pathFullWidthPx: cache.pathFullWidthPx,
        pathCollapsedWidthPx: cache.pathCollapsedWidthPx,
        overviewChipVisible: ctx.overviewChipVisible,
      };

      const numSame = (a: number | undefined, b: number | undefined): boolean => {
        if (a === undefined && b === undefined) return true;
        if (a === undefined || b === undefined) return false;
        return Math.abs(a - b) <= 1;
      };

      setTopBarMeasured((prev) => {
        if (
          prev.overviewChipVisible === nextMeasured.overviewChipVisible &&
          numSame(prev.rowWidthPx, nextMeasured.rowWidthPx) &&
          numSame(prev.gapPx, nextMeasured.gapPx) &&
          numSame(prev.brandWidthPx, nextMeasured.brandWidthPx) &&
          numSame(prev.searchWidthPx, nextMeasured.searchWidthPx) &&
          numSame(prev.systemsWidthPx, nextMeasured.systemsWidthPx) &&
          numSame(prev.rightZoneWidthPx, nextMeasured.rightZoneWidthPx) &&
          numSame(prev.utilityIconsWidthPx, nextMeasured.utilityIconsWidthPx) &&
          numSame(prev.quickLabeledWidthPx, nextMeasured.quickLabeledWidthPx) &&
          numSame(prev.quickIconsWidthPx, nextMeasured.quickIconsWidthPx) &&
          numSame(prev.overviewChipFullWidthPx, nextMeasured.overviewChipFullWidthPx) &&
          numSame(prev.overviewChipNameOnlyWidthPx, nextMeasured.overviewChipNameOnlyWidthPx) &&
          numSame(prev.pathFullWidthPx, nextMeasured.pathFullWidthPx) &&
          numSame(prev.pathCollapsedWidthPx, nextMeasured.pathCollapsedWidthPx)
        ) {
          return prev;
        }
        return nextMeasured;
      });
    }

    const navOrderedIds = ['galaxy', 'solar', 'voyager', 'voyage'] as const;
    for (const id of [...navOrderedIds, 'archive'] as const) {
      const el = navItemElRefs.current[id];
      if (el && el.offsetWidth > 0) {
        navItemWidthCacheRef.current[id] = el.offsetWidth;
      }
    }

    const navEl = navBarRef.current;
    if (!headerEl || !navEl) return;

    const headerStyle = window.getComputedStyle(headerEl);
    const headerPadX =
      (parseFloat(headerStyle.paddingLeft) || 0) + (parseFloat(headerStyle.paddingRight) || 0);
    const headerGap = parseFloat(headerStyle.columnGap || headerStyle.gap) || 8;
    const isSingleRow = vw >= 1420;
    const brandW = topBrandRef.current?.offsetWidth ?? 112;
    const rightW = topRightZoneRef.current?.offsetWidth ?? 400;

    const maxNavWidth = isSingleRow
      ? Math.max(0, headerEl.clientWidth - headerPadX - brandW - rightW - headerGap * 2)
      : Math.max(0, headerEl.clientWidth - headerPadX);

    const navStyle = window.getComputedStyle(navEl);
    const navChrome =
      (parseFloat(navStyle.paddingLeft) || 0) +
      (parseFloat(navStyle.paddingRight) || 0) +
      (parseFloat(navStyle.borderLeftWidth) || 0) +
      (parseFloat(navStyle.borderRightWidth) || 0);
    const navGap = parseFloat(navStyle.columnGap || navStyle.gap) || 6;
    let defaultSearchW = 132;
    if (vw < 640) {
      defaultSearchW = 96;
    }
    const searchW = searchBoxRef.current?.offsetWidth ?? defaultSearchW;
    const dividerW = navDividerRef.current?.offsetWidth ?? 1;
    const stripAvailableWidth = Math.max(
      0,
      maxNavWidth - navChrome - searchW - dividerW - navGap * 2 - 2
    );

    const stripGap = navStripRef.current
      ? parseFloat(window.getComputedStyle(navStripRef.current).columnGap || '2') || 2
      : 2;
    const moreSystemsWidth = navMoreWrapRef.current?.offsetWidth ?? 112;
    const archiveWidth = navItemWidthCacheRef.current.archive ?? 76;

    const next = computeTopBarOverflowIds({
      stripAvailableWidth,
      itemWidths: navOrderedIds.map((id) => ({
        id,
        width: navItemWidthCacheRef.current[id] ?? 100,
      })),
      moreSystemsWidth: moreSystemsWidth + archiveWidth + stripGap,
      gapPx: stripGap,
    });

    setOverflowNavIds((prev) =>
      prev.length === next.length && prev.every((id, idx) => id === next[idx]) ? prev : next
    );
  }, []);

  useEffect(() => {
    saveCustomSmallBodies(customSmallBodies);
  }, [customSmallBodies]);

  const activeSystemCustomBodyCount = useMemo(
    () => customSmallBodies.filter((b) => b.systemId === activeSystemId).length,
    [customSmallBodies, activeSystemId]
  );

  const handleSelectAndFocusCustomBody = useCallback((bodyId: string | null) => {
    setSelectedCustomBodyId(bodyId);
    if (bodyId) {
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setSelectedVoyagerId(null);
      setCustomBodyFocusSignal((n) => n + 1);
    }
  }, []);

  const handleAddCustomBody = useCallback((body: CustomSmallBody) => {
    setCustomSmallBodies((prev) => [...prev, body]);
  }, []);

  const handleUpdateCustomBody = useCallback((updated: CustomSmallBody) => {
    setCustomSmallBodies((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);

  const handleDeleteCustomBody = useCallback((id: string) => {
    setCustomSmallBodies((prev) => prev.filter((b) => b.id !== id));
    setSelectedCustomBodyId((cur) => (cur === id ? null : cur));
  }, []);

  const handleToggleCustomBodyVisibility = useCallback((id: string) => {
    setCustomSmallBodies((prev) =>
      prev.map((b) => (b.id === id ? { ...b, visible: !b.visible } : b))
    );
  }, []);

  const handleClearSystemCustomBodies = useCallback(() => {
    setCustomSmallBodies((prev) => prev.filter((b) => b.systemId !== activeSystemId));
    setSelectedCustomBodyId(null);
  }, [activeSystemId]);
  const [discoveryFilters, setDiscoveryFilters] = useState<DiscoveryFilters>(
    DEFAULT_DISCOVERY_FILTERS
  );
  const [recentSearches, setRecentSearches] = useState<RecentSearchEntry[]>(() =>
    loadRecentSearches([...STAR_SYSTEMS, ...loadImportedSystems()])
  );
  const hasTrackedInitialFocusRef = useRef<boolean>(false);
  const [selectedClusterStarId, setSelectedClusterStarId] = useState<string | null>(null);
  const [clusterFilters, setClusterFilters] = useState<StarClusterFilters>(
    DEFAULT_STAR_CLUSTER_FILTERS
  );
  const [clusterLayerOptions, setClusterLayerOptions] = useState<StarClusterLayerOptions>(
    DEFAULT_STAR_CLUSTER_OPTIONS
  );
  const [aimClusterStarSignal, setAimClusterStarSignal] = useState<number>(0);
  const [galaxyScaleMode, setGalaxyScaleMode] = useState<CosmicScaleMode>('milky-way');
  const [selectedGalaxyId, setSelectedGalaxyId] = useState<string | null>('gal-andromeda');
  const [enteredGalaxyId, setEnteredGalaxyId] = useState<string | null>(null);
  const [selectedInteriorObjectId, setSelectedInteriorObjectId] = useState<string | null>(null);
  const [interiorObjectDeepMode, setInteriorObjectDeepMode] = useState<boolean>(false);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>('mw-solar-system');
  const [selectedMilkyWayStructureId, setSelectedMilkyWayStructureId] = useState<string | null>(null);
  const [selectedBlackHoleId, setSelectedBlackHoleId] = useState<string | null>(null);
  const [selectedCosmicWebId, setSelectedCosmicWebId] = useState<string | null>(null);
  const [selectedBeltAsteroid, setSelectedBeltAsteroid] = useState<BeltAsteroidProfile | null>(null);
  const [beltAsteroidCloseUp, setBeltAsteroidCloseUp] = useState<boolean>(false);
  const [beltAsteroidFocusSignal, setBeltAsteroidFocusSignal] = useState<number>(0);
  const [selectedVoyagerId, setSelectedVoyagerId] = useState<VoyagerId | null>('voyager-1');
  const [voyagerFocusSignal, setVoyagerFocusSignal] = useState<number>(0);
  const [galaxyFilters, setGalaxyFilters] = useState<GalaxyFilters>(DEFAULT_GALAXY_FILTERS);
  const [cosmicWebFilters, setCosmicWebFilters] = useState<CosmicWebFilters>(
    DEFAULT_COSMIC_WEB_FILTERS
  );
  const [galaxyLayerOptions, setGalaxyLayerOptions] = useState<GalaxyLayerOptions>(
    DEFAULT_GALAXY_LAYER_OPTIONS
  );
  const [galaxyFocusSignal, setGalaxyFocusSignal] = useState<number>(0);
  const [galaxyZoomCommand, setGalaxyZoomCommand] = useState<GalaxyZoomCommand | null>(null);
  const galaxyZoomIdRef = useRef<number>(0);
  const [galaxyCameraDistance, setGalaxyCameraDistance] = useState<number>(712);
  const [galaxyScreenPos, setGalaxyScreenPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [galaxyPositionMode, setGalaxyPositionMode] = useState<boolean>(false);
  const [cameraViewMode, setCameraViewMode] = useState<CameraViewMode>('system-follow');
  const [eclipseAutoSlow, setEclipseAutoSlow] = useState<boolean>(false);
  const [cameraViewSignal, setCameraViewSignal] = useState<number>(0);
  const [overviewSignal, setOverviewSignal] = useState<number>(0);
  const [focusSignal, setFocusSignal] = useState<number>(0);
  const [fastTravelSignal, setFastTravelSignal] = useState<number>(0);
  const [fastTravelTransit, setFastTravelTransit] = useState<FastTravelTransitState | null>(null);
  const [interstellarTravelRequest, setInterstellarTravelRequest] =
    useState<InterstellarFastTravelRequest | null>(null);
  const interstellarReqIdRef = useRef<number>(0);
  const [resetTrailsSignal, setResetTrailsSignal] = useState<number>(0);

  const [webXrStatus, setWebXrStatus] = useState<WebXrStatusSnapshot>(DEFAULT_WEBXR_STATUS);
  const [usdzExporting, setUsdzExporting] = useState<boolean>(false);

  const simDaysRef = useRef<number>(currentSolarSimDays());
  const screenshotCaptureRef = useRef<((filename?: string) => boolean) | null>(null);
  const snapshotDataUrlRef = useRef<
    (() => { dataUrl: string; aspectRatio: number } | null) | null
  >(null);
  const toggleVrSessionRef = useRef<(() => Promise<void>) | null>(null);
  const toggleArSessionRef = useRef<(() => Promise<void>) | null>(null);
  const screenshotTimerRef = useRef<number | null>(null);
  const eclipseHoldRef = useRef<{
    eclipses: ActiveEclipseTelemetry[];
    expiresAtMs: number;
  } | null>(null);
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const [displayDays, setDisplayDays] = useState<number>(currentSolarSimDays());
  const [horizonsTable, setHorizonsTable] = useState<HorizonsEphemerisTable | null>(() =>
    getActiveHorizonsTable()
  );
  useEffect(() => subscribeHorizonsTable(setHorizonsTable), []);
  const [eventAnchorDays, setEventAnchorDays] = useState<number>(currentSolarSimDays());
  const [liveTelemetry, setLiveTelemetry] = useState<Record<string, LiveBodyTelemetry>>({});
  const [activeEclipses, setActiveEclipses] = useState<ActiveEclipseTelemetry[]>(() =>
    detectActiveEclipses(STAR_SYSTEMS[0], currentSolarSimDays())
  );
  const [parallaxTelemetry, setParallaxTelemetry] = useState<ParallaxLiveTelemetry | null>(null);
  const [isEditingDate, setIsEditingDate] = useState<boolean>(false);
  const [draftDate, setDraftDate] = useState<string>('');
  const [screenshotSaved, setScreenshotSaved] = useState<boolean>(false);
  const [resonanceNotifications, setResonanceNotifications] = useState<
    ActiveResonanceNotification[]
  >([]);
  const resonanceTrackerRef = useRef(createResonanceNotificationTracker());
  const prevResonanceDaysRef = useRef<number | null>(null);
  const [lagrangeNotifications, setLagrangeNotifications] = useState<
    ActiveLagrangeNotification[]
  >([]);
  const [activeLagrangeCrossings, setActiveLagrangeCrossings] = useState<
    LagrangeThresholdEntryEvent[]
  >([]);
  const lastLagrangeCrossingSigRef = useRef('');
  const lagrangeTrackerRef = useRef(createLagrangeNotificationTracker());
  const [transitAlertSettings, setTransitAlertSettings] = useState<TransitAlertSettings>(
    DEFAULT_TRANSIT_ALERT_SETTINGS
  );
  const [transitAlerts, setTransitAlerts] = useState<ActiveTransitOrbitAlert[]>([]);
  const [recentTransitAlerts, setRecentTransitAlerts] = useState<ActiveTransitOrbitAlert[]>([]);
  const [recentResonanceAlerts, setRecentResonanceAlerts] = useState<
    ActiveResonanceNotification[]
  >([]);
  const [recentLagrangeAlerts, setRecentLagrangeAlerts] = useState<ActiveLagrangeNotification[]>(
    []
  );
  const [showAlertPopups, setShowAlertPopups] = useState<boolean>(() =>
    loadAlertPopupsEnabled()
  );
  const transitAlertTrackerRef = useRef(createTransitAlertTracker());
  const zenModeRef = useRef(zenMode);
  zenModeRef.current = zenMode;

  const activeSystem: StarSystemData = useMemo(
    () => allStarSystems.find((s) => s.id === activeSystemId) ?? STAR_SYSTEMS[0],
    [activeSystemId, allStarSystems]
  );

  useLayoutEffect(() => {
    recomputeTopNavOverflow();
  }, [
    recomputeTopNavOverflow,
    activeSystem.id,
    discoveryMode,
    displaySettings.galaxyView,
    celestialVoyageActive,
    activeToolsCount,
    screenshotSaved,
    zenMode,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const onResize = () => recomputeTopNavOverflow();
    window.addEventListener('resize', onResize);

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => recomputeTopNavOverflow())
        : null;
    if (observer) {
      for (const el of [
        topHeaderRef.current,
        topRow1Ref.current,
        topBrandRef.current,
        topSearchWrapRef.current,
        topSystemsWrapRef.current,
        topQuickButtonsRef.current,
        overviewChipBtnRef.current,
        topUtilityIconsRef.current,
        topPathWrapRef.current,
        topRightZoneRef.current,
        navMoreWrapRef.current,
      ]) {
        if (el) observer.observe(el);
      }
    }

    const onFontsLoaded = () => {
      if (!cancelled) recomputeTopNavOverflow();
    };
    if (typeof document !== 'undefined' && document.fonts) {
      if (document.fonts.ready) {
        document.fonts.ready.then(onFontsLoaded).catch(() => undefined);
      }
      document.fonts.addEventListener?.('loadingdone', onFontsLoaded);
    }

    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      if (typeof document !== 'undefined' && document.fonts) {
        document.fonts.removeEventListener?.('loadingdone', onFontsLoaded);
      }
      observer?.disconnect();
    };
  }, [recomputeTopNavOverflow]);

  const [activeInteriorTarget, setActiveInteriorTarget] =
    useState<ResolvedInteriorTarget | null>(null);
  useEffect(() => {
    if (!focusedBodyId && !focusedMoonId) {
      setActiveInteriorTarget(null);
      return;
    }
    let cancelled = false;
    import('./data/planetaryInteriors')
      .then((mod) => {
        if (cancelled) return;
        setActiveInteriorTarget(
          mod.resolveInteriorTarget(activeSystem, focusedBodyId, focusedMoonId)
        );
      })
      .catch(() => {
        if (!cancelled) setActiveInteriorTarget(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSystem, focusedBodyId, focusedMoonId]);

  const openingHudRefs = useMemo(
    () => ({
      topBarsRef,
      dockTabRef: dockTabMeasureRef,
      tickerRef: tickerMeasureRef,
    }),
    [topBarsRef, dockTabMeasureRef, tickerMeasureRef]
  );

  const focusedPlanetForInterior = activeInteriorTarget?.bodyData ?? null;
  const activeInteriorProfile = activeInteriorTarget?.profile ?? null;

  const activeJourneyLayer = useMemo(() => {
    if (!activeInteriorProfile || interiorJourneyStep === null) return null;
    const layers = getJourneyLayersSurfaceToCore(activeInteriorProfile);
    if (interiorJourneyStep < 0 || interiorJourneyStep >= layers.length) return null;
    return layers[interiorJourneyStep];
  }, [activeInteriorProfile, interiorJourneyStep]);

  const effectiveHighlightedInteriorLayerId = activeJourneyLayer
    ? activeJourneyLayer.id
    : highlightedInteriorLayerId;

  const interiorJourneyDepthFrac = activeJourneyLayer
    ? (activeJourneyLayer.innerFrac + activeJourneyLayer.outerFrac) * 0.5
    : null;

  const handleStartInteriorJourney = useCallback(() => {
    if (!activeInteriorTarget) return;
    setRealSizeSpacecraftId(null);
    setSelectedNasaSpacecraftId(null);
    setSelectedBeltAsteroid(null);
    setBeltAsteroidCloseUp(false);
    setSelectedCustomBodyId(null);
    setSelectedHygStar(null);
    // Keep showPlanetInterior false so the outside cutaway and its camera flight never trigger;
    // the true 3D interior dive is driven solely by interiorJourneyStep !== null.
    setDisplaySettings((prev) =>
      prev.showPlanetInterior ? { ...prev, showPlanetInterior: false } : prev
    );
    setInteriorJourneyStep(0);
  }, [activeInteriorTarget]);

  const handleExitInteriorJourney = useCallback(() => {
    setInteriorJourneyStep(null);
    setHighlightedInteriorLayerId(null);
    setDisplaySettings((prev) =>
      prev.showPlanetInterior ? { ...prev, showPlanetInterior: false } : prev
    );
  }, []);

  const activeXrInfoCard: FormattedInfoCard | null = useMemo(() => {
    if (interiorJourneyStep !== null && activeInteriorProfile && activeJourneyLayer) {
      const totalSteps = getJourneyLayersSurfaceToCore(activeInteriorProfile).length;
      return formatInteriorLayerInfoCard(
        activeInteriorProfile,
        activeJourneyLayer,
        interiorJourneyStep,
        totalSteps
      );
    }
    if (
      selectedNasaSpacecraftId &&
      activeSystem.id === 'solar' &&
      !displaySettings.galaxyView &&
      !displaySettings.starClusterView &&
      NASA_SPACECRAFT_ASSETS[selectedNasaSpacecraftId]
    ) {
      const activeSlowNotice =
        spacecraftSpeedOverride && spacecraftSpeedOverride.craftId === selectedNasaSpacecraftId
          ? formatSpacecraftSlowChipText(spacecraftSpeedOverride)
          : null;
      const xrFollowEval = evaluateSpacecraftFollowState({
        craftId: selectedNasaSpacecraftId,
        timeScaleDaysPerSec,
        isPlaying,
      });
      return formatSpacecraftInfoCard(NASA_SPACECRAFT_ASSETS[selectedNasaSpacecraftId], {
        inRealSize: realSizeSpacecraftId === selectedNasaSpacecraftId,
        timeSlowedNotice: activeSlowNotice,
        followNotice:
          !activeSlowNotice && releasedCraftRef.current !== selectedNasaSpacecraftId
            ? (xrFollowEval?.noteText ?? null)
            : null,
      });
    }
    if (displaySettings.galaxyView) {
      if (selectedBlackHoleId) {
        const bh = BLACK_HOLES_CATALOG.find((b) => b.id === selectedBlackHoleId);
        if (bh) return formatBlackHoleInfoCard(bh);
      }
      if (selectedLandmarkId) {
        const lm = MILKY_WAY_LANDMARKS.find((l) => l.id === selectedLandmarkId);
        if (lm) return formatMilkyWayLandmarkInfoCard(lm);
      }
      if (selectedGalaxyId) {
        const gal = NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === selectedGalaxyId);
        if (gal) return formatGalaxyCatalogInfoCard(gal);
      }
      if (selectedCosmicWebId) {
        const cw = COSMIC_WEB_NODES.find((n) => n.id === selectedCosmicWebId);
        if (cw) return formatCosmicWebInfoCard(cw);
      }
      return null;
    }
    if (focusedBodyId) {
      const parentBody =
        focusedBodyId === activeSystem.star.id
          ? activeSystem.star
          : activeSystem.planets.find((p) => p.id === focusedBodyId) ?? null;
      if (parentBody) {
        if (focusedMoonId && parentBody.moons) {
          const moonSpec = parentBody.moons.find((m) => m.id === focusedMoonId);
          if (moonSpec) {
            return formatMoonInfoCard(moonSpec, parentBody, {
              canGoInside: hasInteriorProfileForMoon(moonSpec.id),
            });
          }
        }
        return formatPlanetInfoCard(parentBody, {
          canGoInside: hasInteriorProfileForPlanet(parentBody),
        });
      }
    }
    return null;
  }, [
    interiorJourneyStep,
    activeInteriorProfile,
    activeJourneyLayer,
    selectedNasaSpacecraftId,
    realSizeSpacecraftId,
    spacecraftSpeedOverride,
    activeSystem,
    displaySettings.galaxyView,
    displaySettings.starClusterView,
    selectedBlackHoleId,
    selectedLandmarkId,
    selectedGalaxyId,
    selectedCosmicWebId,
    focusedBodyId,
    focusedMoonId,
    timeScaleDaysPerSec,
    isPlaying,
  ]);

  const handleXrInfoPanelAction = useCallback(
    (action: XrInfoPanelActionResult) => {
      if (action.type === 'handled-internally') return;
      if (action.type === 'close') {
        if (realSizeSpacecraftId) {
          setRealSizeSpacecraftId(null);
        }
        if (interiorJourneyStep !== null) {
          handleExitInteriorJourney();
        }
        setSelectedNasaSpacecraftId(null);
        setFocusedBodyId(null);
        setFocusedMoonId(null);
        setSelectedBlackHoleId(null);
        setSelectedLandmarkId(null);
        setSelectedGalaxyId(null);
        setSelectedCosmicWebId(null);
        return;
      }
      if (action.type === 'go-inside') {
        handleStartInteriorJourney();
        return;
      }
      if (action.type === 'exit-inside') {
        handleExitInteriorJourney();
        return;
      }
      if (action.type === 'prev-layer') {
        setInteriorJourneyStep((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
        return;
      }
      if (action.type === 'next-layer') {
        if (!activeInteriorProfile) return;
        const maxStep = Math.max(0, getJourneyLayersSurfaceToCore(activeInteriorProfile).length - 1);
        setInteriorJourneyStep((prev) => (prev !== null ? Math.min(maxStep, prev + 1) : null));
        return;
      }
      if (action.type === 'real-size') {
        if (selectedNasaSpacecraftId) {
          setRealSizeSpacecraftId(selectedNasaSpacecraftId);
        }
        return;
      }
      if (action.type === 'exit-real-size') {
        setRealSizeSpacecraftId(null);
        return;
      }
      if (action.type === 'restore-speed') {
        restoreSpacecraftSpeedIfNeeded();
      }
    },
    [
      realSizeSpacecraftId,
      interiorJourneyStep,
      handleExitInteriorJourney,
      handleStartInteriorJourney,
      activeInteriorProfile,
      selectedNasaSpacecraftId,
      restoreSpacecraftSpeedIfNeeded,
    ]
  );

  const activeSystemResonances = useMemo(
    () => detectSystemResonances(activeSystem, 2.5),
    [activeSystem]
  );

  const discoveryCatalog = useMemo(
    () => buildDiscoveryCatalog(allStarSystems, discoveryFilters, activeSystem.id),
    [allStarSystems, discoveryFilters, activeSystem.id]
  );

  const activeDiscoveryMatchIds = discoveryCatalog.matchingIdsBySystem[activeSystem.id];
  const activeDiscoveryEsiMap = discoveryCatalog.esiBySystem[activeSystem.id];
  const usingHorizonsPositions = useMemo(
    () => activeSystem.id === 'solar' && isSimDaysInHorizonsRange(horizonsTable, displayDays),
    [activeSystem.id, horizonsTable, displayDays]
  );
  const horizonsRangeLabel = horizonsTable?.rangeLabel ?? '2026-01-01 – 2029-01-01';

  const starClusterNodes = useMemo(
    () => computeStarRelativeLayout(activeSystem.id),
    [activeSystem.id]
  );

  const filteredStarClusterNodes = useMemo(
    () => filterStarClusterNodes(starClusterNodes, clusterFilters),
    [starClusterNodes, clusterFilters]
  );

  const visibleClusterStarIds = useMemo(
    () => new Set(filteredStarClusterNodes.map((n) => n.star.id)),
    [filteredStarClusterNodes]
  );

  const allGalaxyNodes = useMemo(() => buildGalaxySceneNodes(), []);

  const filteredGalaxyNodes = useMemo(
    () => filterGalaxyNodes(allGalaxyNodes, galaxyFilters),
    [allGalaxyNodes, galaxyFilters]
  );

  const visibleGalaxyIds = useMemo(
    () => new Set(filteredGalaxyNodes.map((n) => n.galaxy.id)),
    [filteredGalaxyNodes]
  );

  const allCosmicWebNodes = useMemo(() => buildCosmicWebSceneNodes(), []);

  const filteredCosmicWebNodes = useMemo(
    () => filterCosmicWebNodes(allCosmicWebNodes, cosmicWebFilters),
    [allCosmicWebNodes, cosmicWebFilters]
  );

  const visibleCosmicWebIds = useMemo(
    () => new Set(filteredCosmicWebNodes.map((n) => n.record.id)),
    [filteredCosmicWebNodes]
  );

  const focusedPlanetWithMoons = useMemo(() => {
    if (!focusedBodyId) return null;
    const found = activeSystem.planets.find((p) => p.id === focusedBodyId);
    return found && found.moons && found.moons.length > 0 ? found : null;
  }, [activeSystem, focusedBodyId]);

  const formattedEpoch = useMemo(() => formatSimEpoch(displayDays), [displayDays]);
  const currentEpochDate = useMemo(
    () => new Date(J2000_MS + displayDays * 86400000),
    [displayDays]
  );

  const lookaheadDays = useMemo(() => getEventLookaheadDays(activeSystem), [activeSystem]);

  const upcomingEvents = useMemo(
    () => computeUpcomingOrbitalEvents(activeSystem, eventAnchorDays, 24),
    [activeSystem, eventAnchorDays]
  );

  const visibleUpcomingEvents = useMemo(
    () => upcomingEvents.filter((ev) => ev.simDays >= displayDays - 0.02),
    [upcomingEvents, displayDays]
  );

  // Refs mirroring latest state so telemetry callbacks process epoch-driven alerts/logs
  // in the same React batch instead of scheduling cascading setState calls inside useEffect.
  // Phones: moons stay readable because time slows while their planet is focused. Every way of
  // leaving changes the focus or the view, so this one effect covers them all.
  const inSkyView = displaySettings.galaxyView || displaySettings.starClusterView || displaySettings.parallaxView;
  const slowPlanetId = slowPlanetForFocus(activeSystem, focusedBodyId, isPhone && !inSkyView);
  const planetFocusHoldRef = useRef<PlanetFocusHold | null>(null);
  useEffect(() => {
    // A followed spacecraft sets its own speed; act once it has put the speed back.
    if (selectedNasaSpacecraftId || spacecraftSpeedOverride) return;
    const step = stepPlanetFocusSpeed(planetFocusHoldRef.current, {
      planetId: slowPlanetId,
      systemId: activeSystem.id,
      speed: timeScaleDaysPerSec,
      isPlaying,
    });
    planetFocusHoldRef.current = step.hold;
    if (step.speed !== null) setTimeScaleDaysPerSec(step.speed);
  }, [slowPlanetId, activeSystem.id, timeScaleDaysPerSec, isPlaying, selectedNasaSpacecraftId, spacecraftSpeedOverride]);
  // During an eclipse, time runs slower than the chosen speed; a phone shows the real one.
  const phoneEclipseSpeed = isPhone && isPlaying ? eclipseDilatedSpeed : null;

  const activeSystemRef = useRef<StarSystemData>(activeSystem);
  activeSystemRef.current = activeSystem;
  const activeSystemResonancesRef = useRef(activeSystemResonances);
  activeSystemResonancesRef.current = activeSystemResonances;
  const upcomingEventsRef = useRef(upcomingEvents);
  upcomingEventsRef.current = upcomingEvents;
  const eventAnchorDaysRef = useRef<number>(eventAnchorDays);
  eventAnchorDaysRef.current = eventAnchorDays;
  const lookaheadDaysRef = useRef<number>(lookaheadDays);
  lookaheadDaysRef.current = lookaheadDays;
  const transitAlertSettingsRef = useRef<TransitAlertSettings>(transitAlertSettings);
  transitAlertSettingsRef.current = transitAlertSettings;
  const timeScaleDaysPerSecRef = useRef<number>(timeScaleDaysPerSec);
  timeScaleDaysPerSecRef.current = timeScaleDaysPerSec;
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null) {
        simDaysRef.current = resumedSimDays(
          simDaysRef.current,
          Date.now() - hiddenAt,
          timeScaleDaysPerSecRef.current,
          isPlayingRef.current
        );
        setDisplayDays(simDaysRef.current);
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  const focusedBodyIdRef = useRef<string | null>(focusedBodyId);
  focusedBodyIdRef.current = focusedBodyId;
  const showLagrangePathRef = useRef<boolean>(displaySettings.showLagrangePath);
  showLagrangePathRef.current = displaySettings.showLagrangePath;
  const observedTransitLogRef = useRef<TransitLogEntry[]>(observedTransitLog);
  observedTransitLogRef.current = observedTransitLog;
  const activeEclipsesSigRef = useRef<string>('');

  const buildEclipsesSignature = (list: ActiveEclipseTelemetry[]): string =>
    list.length === 0
      ? ''
      : list
          .map((e) => `${e.id}:${e.status}:${e.phase}:${Math.round(e.impactParam * 100)}`)
          .join('|');

  const commitActiveEclipsesIfChanged = useCallback((nextList: ActiveEclipseTelemetry[]) => {
    const nextSig = buildEclipsesSignature(nextList);
    if (nextSig === activeEclipsesSigRef.current) return;
    activeEclipsesSigRef.current = nextSig;
    setActiveEclipses((prev) =>
      prev.length === 0 && nextList.length === 0 ? prev : nextList
    );
  }, []);

  const handleLagrangeThresholdEntries = useCallback(
    (entries: LagrangeThresholdEntryEvent[]) => {
      const sig = entries
        .map((e) => `${e.key}:${e.phase}:${Math.round(e.potentialCrossingPct / 5)}`)
        .join('|');
      if (sig !== lastLagrangeCrossingSigRef.current) {
        lastLagrangeCrossingSigRef.current = sig;
        setActiveLagrangeCrossings(entries);
      }

      const newlyTriggered = selectNewLagrangeNotifications(
        entries,
        lagrangeTrackerRef.current,
        performance.now()
      );
      if (newlyTriggered.length > 0 && !zenModeRef.current) {
        setLagrangeNotifications((prev) => {
          const incomingKeys = new Set(newlyTriggered.map((n) => n.key));
          const kept = prev.filter((item) => !incomingKeys.has(item.key));
          return [...kept, ...newlyTriggered].slice(-MAX_VISIBLE_LAGRANGE_NOTIFICATIONS);
        });
        setRecentLagrangeAlerts((prev) => {
          const incomingKeys = new Set(newlyTriggered.map((n) => n.key));
          const kept = prev.filter((item) => !incomingKeys.has(item.key));
          return [...newlyTriggered, ...kept].slice(0, 6);
        });
      }
    },
    []
  );

  // Batch epoch-driven updates (event anchor, transit log, alerts, resonances, Lagrange)
  // directly inside telemetry & epoch handlers rather than cascading passive useEffects.
  const processEpochTelemetryEffects = useCallback(
    (
      system: StarSystemData,
      simDays: number,
      resolvedEclipses: ActiveEclipseTelemetry[],
      options?: { isSystemSwitch?: boolean }
    ) => {
      if (!Number.isFinite(simDays)) return;

      // 1. Keep upcoming-events lookahead window anchored near current epoch
      if (
        simDays < eventAnchorDaysRef.current - 0.05 ||
        simDays > eventAnchorDaysRef.current + lookaheadDaysRef.current * 0.35
      ) {
        eventAnchorDaysRef.current = simDays;
        setEventAnchorDays(simDays);
      }

      // 2. Record live-detected eclipses into the persistent Transit & Eclipse Event Log
      const liveEclipses = resolvedEclipses.filter((ae) => ae.status !== 'imminent');
      if (liveEclipses.length > 0) {
        const prevLog = observedTransitLogRef.current;
        let nextLog = prevLog;
        for (const eclipse of liveEclipses) {
          const entry = createObservedTransitEntry(system, eclipse);
          nextLog = appendObservedTransitEntry(nextLog, entry);
        }
        if (nextLog !== prevLog) {
          observedTransitLogRef.current = nextLog;
          saveObservedTransitLog(nextLog);
          setObservedTransitLog(nextLog);
        }
      }

      // 3. Monitor live & approaching Transit Orbit Alerts
      const alertSettings = transitAlertSettingsRef.current;
      if (alertSettings.enabled && !zenModeRef.current) {
        const candidates = evaluateTransitOrbitAlerts(
          system,
          simDays,
          resolvedEclipses,
          upcomingEventsRef.current,
          alertSettings
        );
        const newlyTriggered = selectNewTransitOrbitAlerts(
          candidates,
          transitAlertTrackerRef.current,
          performance.now()
        );
        if (newlyTriggered.length > 0) {
          setTransitAlerts((prev) =>
            dedupeAlertsByKeyAndSignature(
              [...prev, ...newlyTriggered],
              (a) => a.key,
              (a) => `${a.badgeLabel}|${a.title}`
            ).slice(-MAX_VISIBLE_TRANSIT_ALERTS)
          );
          setRecentTransitAlerts((prev) =>
            dedupeAlertsByKeyAndSignature(
              [...newlyTriggered, ...prev],
              (a) => a.key,
              (a) => `${a.badgeLabel}|${a.title}`
            ).slice(0, 6)
          );
        }
      }

      // 4. Monitor approaching orbital resonance points in the currently viewed system
      const resonances =
        system.id === activeSystemRef.current.id ? activeSystemResonancesRef.current : [];
      if (resonances.length === 0) {
        prevResonanceDaysRef.current = simDays;
      } else {
        const prevDays = options?.isSystemSwitch ? null : prevResonanceDaysRef.current;
        prevResonanceDaysRef.current = simDays;
        const speed = timeScaleDaysPerSecRef.current;
        const jumped =
          prevDays !== null && Math.abs(simDays - prevDays) > Math.max(45, Math.abs(speed) * 2.5);
        const approaches = evaluateResonanceApproaches(system, simDays, {
          prevSimDays: prevDays !== null && !jumped ? prevDays : undefined,
          timeDirection: speed < 0 ? -1 : 1,
          resonances,
        });
        const newlyTriggered = selectNewResonanceNotifications(
          approaches,
          resonanceTrackerRef.current,
          performance.now()
        );
        if (newlyTriggered.length > 0 && !zenModeRef.current) {
          setResonanceNotifications((prev) => {
            const incomingKeys = new Set(newlyTriggered.map((n) => n.key));
            const kept = prev.filter((item) => !incomingKeys.has(item.key));
            return [...kept, ...newlyTriggered].slice(-MAX_VISIBLE_RESONANCE_NOTIFICATIONS);
          });
          setRecentResonanceAlerts((prev) => {
            const incomingKeys = new Set(newlyTriggered.map((n) => n.key));
            const kept = prev.filter((item) => !incomingKeys.has(item.key));
            return [...newlyTriggered, ...kept].slice(0, 6);
          });
        }
      }

      // 5. Fallback automated Lagrange stability-threshold monitor when 3D Lagrange Path is off
      if (!showLagrangePathRef.current) {
        const entries = evaluateSystemLagrangeThresholdEntries(
          system,
          focusedBodyIdRef.current,
          simDays
        );
        handleLagrangeThresholdEntries(entries);
      }
    },
    [handleLagrangeThresholdEntries]
  );

  useEffect(() => {
    if (!isPlaying) {
      eclipseHoldRef.current = null;
      const detected = detectActiveEclipses(activeSystem, simDaysRef.current);
      commitActiveEclipsesIfChanged(detected);
    }
  }, [isPlaying, activeSystem, commitActiveEclipsesIfChanged]);

  const syncEclipsesForEpoch = useCallback(
    (system: StarSystemData, simDays: number) => {
      eclipseHoldRef.current = null;
      const detected = detectActiveEclipses(system, simDays);
      commitActiveEclipsesIfChanged(detected);
      processEpochTelemetryEffects(system, simDays, detected);
    },
    [commitActiveEclipsesIfChanged, processEpochTelemetryEffects]
  );

  // Clear active transit alert toasts immediately when the user disables Transit Orbit Alerts
  useEffect(() => {
    if (!transitAlertSettings.enabled) {
      setTransitAlerts((prev) => (prev.length === 0 ? prev : []));
    }
  }, [transitAlertSettings.enabled]);

  // Turn off direct galaxy drag-to-position mode when leaving Galaxy View
  useEffect(() => {
    if (!displaySettings.galaxyView && galaxyPositionMode) {
      setGalaxyPositionMode(false);
    }
  }, [displaySettings.galaxyView, galaxyPositionMode]);

  // Reset resonance, Lagrange & transit orbit alert state cleanly when switching star systems
  useEffect(() => {
    resonanceTrackerRef.current = createResonanceNotificationTracker();
    prevResonanceDaysRef.current = null;
    setResonanceNotifications((prev) => (prev.length === 0 ? prev : []));
    lagrangeTrackerRef.current = createLagrangeNotificationTracker();
    setLagrangeNotifications((prev) => (prev.length === 0 ? prev : []));
    lastLagrangeCrossingSigRef.current = '';
    setActiveLagrangeCrossings((prev) => (prev.length === 0 ? prev : []));
    transitAlertTrackerRef.current = createTransitAlertTracker();
    setTransitAlerts((prev) => (prev.length === 0 ? prev : []));
    setRecentTransitAlerts((prev) => (prev.length === 0 ? prev : []));
    setRecentResonanceAlerts((prev) => (prev.length === 0 ? prev : []));
    setRecentLagrangeAlerts((prev) => (prev.length === 0 ? prev : []));
    setSelectedResonanceChainLinkId(null);
    setHoveredResonanceChainLinkId(null);
  }, [activeSystem.id]);

  // Refresh fallback Lagrange stability-threshold monitor on discrete focus/system/overlay toggles
  useEffect(() => {
    if (displaySettings.showLagrangePath) return;
    const entries = evaluateSystemLagrangeThresholdEntries(
      activeSystem,
      focusedBodyId,
      simDaysRef.current
    );
    handleLagrangeThresholdEntries(entries);
  }, [
    activeSystem,
    focusedBodyId,
    displaySettings.showLagrangePath,
    handleLagrangeThresholdEntries,
  ]);

  const handleDismissResonanceNotification = useCallback((toastId: string) => {
    setResonanceNotifications((prev) => prev.filter((n) => n.toastId !== toastId));
  }, []);

  const handleDismissLagrangeNotification = useCallback((toastId: string) => {
    setLagrangeNotifications((prev) => prev.filter((n) => n.toastId !== toastId));
  }, []);

  const handleUpdateTransitAlertSettings = useCallback(
    (patch: Partial<TransitAlertSettings>) => {
      setTransitAlertSettings((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleDismissTransitAlert = useCallback((toastId: string) => {
    setTransitAlerts((prev) => prev.filter((a) => a.toastId !== toastId));
  }, []);

  const handleToggleShowAlertPopups = useCallback((enabled: boolean) => {
    setShowAlertPopups(enabled);
    saveAlertPopupsEnabled(enabled);
  }, []);

  const handleSelectSystem = useCallback(
    (systemId: string, options?: { instant?: boolean }) => {
      const startDays = systemId === 'solar' ? currentSolarSimDays() : 0;
      const targetSys = allStarSystems.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];

      // Launch smooth interstellar camera transition + trajectory particles when switching
      // between star systems directly in the 3D viewport (outside Galaxy View / XR / instant jumps).
      const shouldAnimateInterstellar =
        !options?.instant &&
        systemId !== activeSystemId &&
        !displaySettings.galaxyView &&
        !webXrStatus.isPresenting &&
        !celestialVoyageActive;

      if (shouldAnimateInterstellar) {
        const originSys = allStarSystems.find((s) => s.id === activeSystemId) ?? STAR_SYSTEMS[0];
        const originStarColor = getStarColorFromTemperature(originSys.starTempK).swatchHex;
        const targetStarColor = getStarColorFromTemperature(targetSys.starTempK).swatchHex;
        const trajectory = computeInterstellarTrajectory(originSys.id, targetSys.id);
        const easingPreset = getCameraEasingPreset(displaySettings.cameraEasingCurve);

        interstellarReqIdRef.current += 1;
        setFocusedParallaxStarId(null);
        setSelectedCustomBodyId(null);
        setSelectedBeltAsteroid(null);
        setBeltAsteroidCloseUp(false);
        setFastTravelTransit({
          systemId: targetSys.id,
          planetId: null,
          planetName: targetSys.name,
          systemShortLabel: targetSys.shortLabel,
          fromSystemShortLabel: originSys.shortLabel,
          distanceLy: trajectory.distanceLy,
          isInterstellar: true,
          swatchColor: targetStarColor,
          easingLabel: easingPreset.shortLabel,
        });
        setInterstellarTravelRequest({
          id: interstellarReqIdRef.current,
          fromSystemId: originSys.id,
          toSystemId: targetSys.id,
          targetPlanetId: null,
          distanceLy: trajectory.distanceLy,
          travelDir: trajectory.travelDir,
          fromStarColorHex: originStarColor,
          toStarColorHex: targetStarColor,
          easingCurve: displaySettings.cameraEasingCurve,
        });
        return;
      }

      setInterstellarTravelRequest(null);
      setActiveSystemId(systemId);
      setFastTravelTransit(null);
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setSelectedCustomBodyId(null);
      setRealSizeSpacecraftId(null);
      setInteriorJourneyStep(null);
      setHighlightedInteriorLayerId(null);
      setSelectedVoyagerId(null);
      if (
        displaySettings.galaxyView ||
        displaySettings.starClusterView ||
        displaySettings.parallaxView ||
        displaySettings.showPlanetInterior ||
        displaySettings.showVoyagerTrajectories
      ) {
        setDisplaySettings((prev) =>
          prev.galaxyView ||
          prev.starClusterView ||
          prev.parallaxView ||
          prev.showPlanetInterior ||
          prev.showVoyagerTrajectories
            ? {
                ...prev,
                galaxyView: false,
                starClusterView: false,
                parallaxView: false,
                showPlanetInterior: false,
                showVoyagerTrajectories: false,
              }
            : prev
        );
        setOverviewSignal((n) => n + 1);
      }
      setSelectedClusterStarId((prev) => {
        if (!prev) return null;
        const matched = computeStarRelativeLayout(systemId).find(
          (n) => n.star.id === prev && !n.isCurrentOrigin
        );
        return matched ? prev : null;
      });
      clearSpacecraftSpeedOverride();
      setSelectedNasaSpacecraftId(null);
      setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId, targetSys));
      simDaysRef.current = startDays;
      setDisplayDays(startDays);
      setEventAnchorDays(startDays);
      setIsEditingDate(false);
      syncEclipsesForEpoch(targetSys, startDays);
    },
    [
      activeSystemId,
      allStarSystems,
      celestialVoyageActive,
      displaySettings.cameraEasingCurve,
      displaySettings.galaxyView,
      displaySettings.parallaxView,
      displaySettings.showPlanetInterior,
      displaySettings.showVoyagerTrajectories,
      displaySettings.starClusterView,
      syncEclipsesForEpoch,
      webXrStatus.isPresenting,
    ]
  );

  const handleImportExoplanetSystem = useCallback(
    (summary: ExoplanetSystemSummary) => {
      const built = buildStarSystemFromExoplanetSummary(summary);
      setImportedSystems((prev) => {
        const next = [built, ...prev.filter((s) => s.id !== built.id)].slice(0, 12);
        saveImportedSystems(next);
        return next;
      });
      setExoplanetArchiveOpen(false);
      setCelestialVoyageActive(false);
      setInterstellarTravelRequest(null);
      setActiveSystemId(built.id);
      setFastTravelTransit(null);
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setSelectedCustomBodyId(null);
      setDisplaySettings((prev) => ({
        ...prev,
        galaxyView: false,
        starClusterView: false,
        parallaxView: false,
        showVoyagerTrajectories: false,
      }));
      clearSpacecraftSpeedOverride();
      setSelectedNasaSpacecraftId(null);
      setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(built.id, built));
      simDaysRef.current = 0;
      setDisplayDays(0);
      setEventAnchorDays(0);
      setIsEditingDate(false);
      setOverviewSignal((n) => n + 1);
      syncEclipsesForEpoch(built, 0);
    },
    [syncEclipsesForEpoch]
  );

  const handleRemoveImportedSystem = useCallback(
    (systemId: string) => {
      setImportedSystems((prev) => {
        const next = prev.filter((s) => s.id !== systemId);
        saveImportedSystems(next);
        return next;
      });
      if (activeSystemId === systemId) {
        handleSelectSystem('solar', { instant: true });
      }
    },
    [activeSystemId, handleSelectSystem]
  );

  const handleSelectBody = useCallback((bodyId: string | null) => {
    setOpenedEclipseCardTarget((prev) =>
      prev && bodyId !== null && prev.planetId === bodyId ? prev : null
    );
    setInterstellarTravelRequest(null);
    setFastTravelTransit(null);
    setFocusedBodyId(bodyId);
    setFocusedMoonId(null);
    setFocusedParallaxStarId(null);
    setSelectedCustomBodyId(null);
    setSelectedNasaSpacecraftId(null);
    setRealSizeSpacecraftId(null);
    setSelectedBeltAsteroid(null);
    setSelectedHygStar(null);
    setBeltAsteroidCloseUp(false);
    setInteriorJourneyStep(null);
    setHighlightedInteriorLayerId(null);
    setDisplaySettings((prev) =>
      prev.showPlanetInterior ? { ...prev, showPlanetInterior: false } : prev
    );
    setFocusSignal((n) => n + 1);
  }, []);

  const handleSelectPlanetInSurfaceViewer = useCallback(
    (systemId: string, bodyId: string) => {
      if (systemId !== activeSystemId) {
        handleSelectSystem(systemId, { instant: true });
      }
      setInterstellarTravelRequest(null);
      setFastTravelTransit(null);
      setFocusedBodyId(bodyId);
      setFocusedMoonId(null);
      setFocusSignal((n) => n + 1);
    },
    [activeSystemId, handleSelectSystem]
  );

  const handleCommitInterstellarSystem = useCallback(
    (systemId: string, planetId: string | null) => {
      const targetSys = allStarSystems.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
      const startDays = systemId === 'solar' ? currentSolarSimDays() : 0;
      setActiveSystemId(systemId);
      setFocusedBodyId(planetId);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setHighlightedInteriorLayerId(null);
      setSelectedClusterStarId((prev) => {
        if (!prev) return null;
        const matched = computeStarRelativeLayout(systemId).find(
          (n) => n.star.id === prev && !n.isCurrentOrigin
        );
        return matched ? prev : null;
      });
      setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId, targetSys));
      simDaysRef.current = startDays;
      setDisplayDays(startDays);
      setEventAnchorDays(startDays);
      setIsEditingDate(false);
      syncEclipsesForEpoch(targetSys, startDays);
    },
    [allStarSystems, syncEclipsesForEpoch]
  );

  const handleFastTravel = useCallback(
    (systemId: string, planetId: string | null) => {
      const targetSys = allStarSystems.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
      const targetPlanet = planetId
        ? targetSys.planets.find((p) => p.id === planetId) ?? null
        : null;
      if (planetId && !targetPlanet) return;

      const targetStarColor = getStarColorFromTemperature(targetSys.starTempK).swatchHex;
      const easingPreset = getCameraEasingPreset(displaySettings.cameraEasingCurve);

      if (systemId !== activeSystemId) {
        const originSys = allStarSystems.find((s) => s.id === activeSystemId) ?? STAR_SYSTEMS[0];
        const originStarColor = getStarColorFromTemperature(originSys.starTempK).swatchHex;
        const trajectory = computeInterstellarTrajectory(originSys.id, targetSys.id);

        interstellarReqIdRef.current += 1;
        setFocusedParallaxStarId(null);
        setFastTravelTransit({
          systemId: targetSys.id,
          planetId: targetPlanet ? targetPlanet.id : null,
          planetName: targetPlanet ? targetPlanet.name : targetSys.name,
          systemShortLabel: targetSys.shortLabel,
          fromSystemShortLabel: originSys.shortLabel,
          distanceLy: trajectory.distanceLy,
          isInterstellar: true,
          swatchColor: targetPlanet ? targetPlanet.swatchColor : targetStarColor,
          easingLabel: easingPreset.shortLabel,
        });
        setInterstellarTravelRequest({
          id: interstellarReqIdRef.current,
          fromSystemId: originSys.id,
          toSystemId: targetSys.id,
          targetPlanetId: targetPlanet ? targetPlanet.id : null,
          distanceLy: trajectory.distanceLy,
          travelDir: trajectory.travelDir,
          fromStarColorHex: originStarColor,
          toStarColorHex: targetStarColor,
          easingCurve: displaySettings.cameraEasingCurve,
        });
        return;
      }

      setInterstellarTravelRequest(null);
      setCelestialVoyageActive(false);
      setDisplaySettings((prev) =>
        prev.galaxyView ||
        prev.starClusterView ||
        prev.parallaxView ||
        prev.showPlanetInterior
          ? {
              ...prev,
              galaxyView: false,
              starClusterView: false,
              parallaxView: false,
              showPlanetInterior: false,
            }
          : prev
      );
      setFocusedBodyId(targetPlanet ? targetPlanet.id : null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setFastTravelTransit({
        systemId: targetSys.id,
        planetId: targetPlanet ? targetPlanet.id : null,
        planetName: targetPlanet ? targetPlanet.name : `${targetSys.shortLabel} Overview`,
        systemShortLabel: targetSys.shortLabel,
        isInterstellar: false,
        swatchColor: targetPlanet ? targetPlanet.swatchColor : targetStarColor,
        easingLabel: easingPreset.shortLabel,
      });
      setFastTravelSignal((n) => n + 1);
    },
    [activeSystemId, allStarSystems, displaySettings.cameraEasingCurve]
  );

  const handleFastTravelComplete = useCallback(() => {
    setFastTravelTransit(null);
    setInterstellarTravelRequest(null);
  }, []);

  const handleToggleDisplaySetting = useCallback(
    (key: BooleanDisplaySettingKey) => {
      const nextVal = !displaySettings[key];
      if (key === 'showStabilityHeatmap' && nextVal) {
        setDisplaySettings((prev) => ({
          ...prev,
          showStabilityHeatmap: true,
          showHillSphere: true,
        }));
        return;
      }
      if (key === 'starClusterView' && nextVal) {
        setSelectedClusterStarId((cur) => {
          if (cur) return cur;
          const nearest = starClusterNodes.find((n) => !n.isCurrentOrigin);
          return nearest ? nearest.star.id : null;
        });
        setDisplaySettings((prev) => ({ ...prev, starClusterView: true, galaxyView: false }));
        return;
      }
      if (key === 'galaxyView' && nextVal) {
        setFocusedBodyId(null);
        setFocusedMoonId(null);
        setFocusedParallaxStarId(null);
        setDisplaySettings((prev) => ({
          ...prev,
          galaxyView: true,
          starClusterView: false,
          parallaxView: false,
        }));
        return;
      }
      if (key === 'parallaxView' && nextVal) {
        setDisplaySettings((prev) => ({ ...prev, parallaxView: true, galaxyView: false }));
        return;
      }
      if (key === 'showTidalForces' && nextVal) {
        const isStarOrOverview = !focusedBodyId || focusedBodyId === activeSystem.star.id;
        if (isStarOrOverview) {
          const defaultPlanet = pickDefaultTidalFocusPlanet(activeSystem);
          if (defaultPlanet) {
            setFocusedBodyId(defaultPlanet.id);
            setFocusedMoonId(null);
            setFocusSignal((n) => n + 1);
          }
        }
      }
      if (key === 'showPlanetInterior') {
        if (nextVal && activeInteriorTarget?.isMoon) {
          handleStartInteriorJourney();
          return;
        }
        if (!nextVal && interiorJourneyStep !== null) {
          handleExitInteriorJourney();
          return;
        }
      }
      setDisplaySettings((prev) => ({ ...prev, [key]: nextVal }));
    },
    [
      activeInteriorTarget,
      activeSystem,
      displaySettings,
      focusedBodyId,
      handleExitInteriorJourney,
      handleStartInteriorJourney,
      interiorJourneyStep,
      starClusterNodes,
    ]
  );

  const handleUpdateDisplaySettings = useCallback((patch: Partial<OrreryDisplaySettings>) => {
    setDisplaySettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleDiscoveryMode = useCallback(() => {
    const next = !discoveryMode;
    setDiscoveryMode(next);
    if (next) {
      setDisplaySettings((ds) => (ds.showHabitableZone ? ds : { ...ds, showHabitableZone: true }));
    }
  }, [discoveryMode]);

  const handleToggleStarClusterView = useCallback(() => {
    const next = !displaySettings.starClusterView;
    if (next) {
      setSelectedClusterStarId((cur) => {
        if (cur) return cur;
        const nearest = starClusterNodes.find((n) => !n.isCurrentOrigin);
        return nearest ? nearest.star.id : null;
      });
    }
    setDisplaySettings((prev) => ({
      ...prev,
      starClusterView: next,
      galaxyView: next ? false : prev.galaxyView,
    }));
  }, [displaySettings.starClusterView, starClusterNodes]);

  const handleToggleGalaxyView = useCallback(() => {
    const next = !displaySettings.galaxyView;
    if (next) {
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setSelectedBeltAsteroid(null);
      setBeltAsteroidCloseUp(false);
      setSelectedGalaxyId(null);
      setEnteredGalaxyId(null);
      setSelectedInteriorObjectId(null);
      setInteriorObjectDeepMode(false);
      setSelectedLandmarkId(null);
      setSelectedMilkyWayStructureId(null);
      setSelectedBlackHoleId(null);
      setSelectedCosmicWebId(null);
      setGalaxyScaleMode('local-group');
      setDisplaySettings((prev) => ({
        ...prev,
        galaxyView: true,
        starClusterView: false,
        parallaxView: false,
      }));
      return;
    }
    setEnteredGalaxyId(null);
    setSelectedInteriorObjectId(null);
    setInteriorObjectDeepMode(false);
    setDisplaySettings((prev) => ({ ...prev, galaxyView: false }));
    setOverviewSignal((n) => n + 1);
  }, [displaySettings.galaxyView]);

  const handleZoomOutGalaxyOverview = useCallback(() => {
    if (enteredGalaxyId) {
      setSelectedInteriorObjectId(null);
      setInteriorObjectDeepMode(false);
      setGalaxyScreenPos({ x: 0, y: 0 });
      setGalaxyFocusSignal((n) => n + 1);
      return;
    }
    setSelectedGalaxyId(null);
    setSelectedLandmarkId(null);
    setSelectedMilkyWayStructureId(null);
    setSelectedBlackHoleId(null);
    setSelectedCosmicWebId(null);
    setGalaxyScreenPos({ x: 0, y: 0 });
    setGalaxyFocusSignal((n) => n + 1);
  }, [enteredGalaxyId]);

  const handleChangeGalaxyScreenPos = useCallback((pos: { x: number; y: number }) => {
    setGalaxyScreenPos({
      x: Math.max(-1, Math.min(1, pos.x)),
      y: Math.max(-1, Math.min(1, pos.y)),
    });
  }, []);

  const handleToggleGalaxyPositionMode = useCallback((enabled?: boolean) => {
    setGalaxyPositionMode((prev) => (typeof enabled === 'boolean' ? enabled : !prev));
  }, []);

  const handleGalaxyZoomStep = useCallback((factor: number) => {
    galaxyZoomIdRef.current += 1;
    setGalaxyZoomCommand({
      id: galaxyZoomIdRef.current,
      mode: 'step',
      factor,
    });
  }, []);

  const handleGalaxyZoomSetDistance = useCallback((distance: number) => {
    galaxyZoomIdRef.current += 1;
    setGalaxyCameraDistance(Math.round(distance));
    setGalaxyZoomCommand({
      id: galaxyZoomIdRef.current,
      mode: 'distance',
      distance,
    });
  }, []);

  const handleUpdateGalaxyLayerOptions = useCallback(
    (patch: Partial<GalaxyLayerOptions>) => {
      setGalaxyLayerOptions((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleChangeGalaxyScaleMode = useCallback((mode: CosmicScaleMode) => {
    setEnteredGalaxyId(null);
    setSelectedInteriorObjectId(null);
    setInteriorObjectDeepMode(false);
    setSelectedMilkyWayStructureId(null);
    setGalaxyScaleMode(mode);
  }, []);

  const handleSelectGalaxy = useCallback((galaxyId: string | null) => {
    setSelectedGalaxyId(galaxyId);
    setSelectedHygStar(null);
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleEnterGalaxy = useCallback((galaxyId: string | null) => {
    if (galaxyId === 'gal-milky-way') {
      setEnteredGalaxyId(null);
      setSelectedInteriorObjectId(null);
      setInteriorObjectDeepMode(false);
      setGalaxyScaleMode('milky-way');
      setGalaxyFocusSignal((n) => n + 1);
      return;
    }
    setEnteredGalaxyId(galaxyId);
    setSelectedInteriorObjectId(null);
    setInteriorObjectDeepMode(false);
    if (galaxyId) {
      setSelectedGalaxyId(galaxyId);
    }
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleSelectInteriorObject = useCallback((objectId: string | null, goInside?: boolean) => {
    setSelectedInteriorObjectId(objectId);
    setInteriorObjectDeepMode(Boolean(objectId && goInside));
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleToggleInteriorObjectDeepMode = useCallback(() => {
    setInteriorObjectDeepMode((prev) => !prev);
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleSelectLandmark = useCallback((landmarkId: string | null) => {
    setSelectedBlackHoleId(null);
    setSelectedMilkyWayStructureId(null);
    setSelectedLandmarkId(landmarkId);
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleSelectMilkyWayStructure = useCallback((structureId: string | null) => {
    setSelectedLandmarkId(null);
    setSelectedBlackHoleId(null);
    setSelectedMilkyWayStructureId(structureId);
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleSelectBlackHole = useCallback((blackHoleId: string | null) => {
    setSelectedLandmarkId(null);
    setSelectedMilkyWayStructureId(null);
    setSelectedBlackHoleId(blackHoleId);
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleSelectCosmicWeb = useCallback((nodeId: string | null) => {
    setSelectedCosmicWebId(nodeId);
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleSelectBeltAsteroid = useCallback((profile: BeltAsteroidProfile | null) => {
    if (profile) {
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setSelectedCustomBodyId(null);
      setSelectedBeltAsteroid(profile);
      setBeltAsteroidCloseUp(false);
      setBeltAsteroidFocusSignal((n) => n + 1);
    } else {
      setSelectedBeltAsteroid(null);
      setBeltAsteroidCloseUp(false);
      setOverviewSignal((n) => n + 1);
    }
  }, []);

  const handleToggleBeltAsteroidCloseUp = useCallback(() => {
    setBeltAsteroidCloseUp((prev) => !prev);
    setBeltAsteroidFocusSignal((n) => n + 1);
  }, []);

  const handleRecenterBeltAsteroid = useCallback(() => {
    setBeltAsteroidFocusSignal((n) => n + 1);
  }, []);

  const handleOpenBlackHolesView = useCallback(() => {
    setFocusedBodyId(null);
    setFocusedMoonId(null);
    setFocusedParallaxStarId(null);
    setGalaxyScaleMode('milky-way');
    setGalaxyLayerOptions((prev) => ({ ...prev, showBlackHoles: true }));
    setSelectedLandmarkId(null);
    setSelectedBlackHoleId('bh-gaia-bh21');
    setDisplaySettings((prev) => ({
      ...prev,
      galaxyView: true,
      starClusterView: false,
      parallaxView: false,
    }));
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  // Whichever way the Voyager view is closed, put back the layers it was opened over.
  const voyagerLayerMemoryRef = useRef(VOYAGER_LAYER_MEMORY_START);
  useEffect(() => {
    const { memory, restore } = stepVoyagerViewLayers(voyagerLayerMemoryRef.current, displaySettings);
    voyagerLayerMemoryRef.current = memory;
    if (restore) setDisplaySettings((prev) => ({ ...prev, ...restore }));
  }, [displaySettings]);

  const handleToggleVoyagerTracker = useCallback(() => {
    const next = !displaySettings.showVoyagerTrajectories;
    if (next) {
      if (activeSystemId !== 'solar') {
        setActiveSystemId('solar');
        simDaysRef.current = currentSolarSimDays();
        setDisplayDays(currentSolarSimDays());
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem('solar'));
      }
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setDisplaySettings((prev) => ({
        ...prev,
        showVoyagerTrajectories: true,
        showHeliopause: true,
        galaxyView: false,
        starClusterView: false,
      }));
      return;
    }
    setDisplaySettings((prev) => ({ ...prev, showVoyagerTrajectories: false }));
  }, [activeSystemId, displaySettings.showVoyagerTrajectories]);

  const handleFocusVoyager = useCallback((id: VoyagerId) => {
    setSelectedVoyagerId(id);
    setSelectedNasaSpacecraftId(null);
    setFocusedBodyId(null);
    setFocusedMoonId(null);
    setVoyagerFocusSignal((n) => n + 1);
  }, []);

  const handleSelectNasaSpacecraft = useCallback(
    (
      craftId: NasaSpacecraftId | null,
      options?: { focusCamera?: boolean; source?: SpacecraftFocusSource }
    ) => {
      if (!craftId) {
        setRealSizeSpacecraftId(null);
        setSelectedNasaSpacecraftId(null);
        restoreSpacecraftSpeedIfNeeded();
        return;
      }
      const source: SpacecraftFocusSource =
        options?.source ?? (webXrStatus.isPresenting ? 'xr' : 'click');
      setCelestialVoyageActive(false);
      focusSpacecraftAction({
        craftId,
        source,
        activeSystemId,
        currentTimeScaleDaysPerSec: timeScaleDaysPerSecRef.current,
        defaultSolarTimeScaleDaysPerSec: getDefaultTimeScaleForSystem('solar'),
        existingOverride: spacecraftSpeedOverrideRef.current,
        isXrPresenting: webXrStatus.isPresenting,
        focusCamera: options?.focusCamera,
        handlers: {
          onSwitchToSolarSystem: () => {
            setActiveSystemId('solar');
            simDaysRef.current = currentSolarSimDays();
            setDisplayDays(currentSolarSimDays());
          },
          onEnableLagrangeOverlay: () => {
            setDisplaySettings((prev) => ({
              ...prev,
              showSunEarthLagrange: true,
              showLagrangePoints: true,
            }));
          },
          onClearOtherSelections: () => {
            setFocusedBodyId(null);
            setFocusedMoonId(null);
            setFocusedParallaxStarId(null);
            setSelectedBeltAsteroid(null);
            setBeltAsteroidCloseUp(false);
            setSelectedCustomBodyId(null);
            setDisplaySettings((prev) => ({
              ...prev,
              galaxyView: false,
              starClusterView: false,
              parallaxView: false,
            }));
          },
          onSelectCraft: (id) => {
            releasedCraftRef.current = null;
            setSelectedNasaSpacecraftId(id);
          },
          onTriggerCameraFocus: () => {
            setNasaSpacecraftFocusSignal((n) => n + 1);
          },
          onSetTimeScale: (daysPerSec) => {
            setTimeScaleDaysPerSec(daysPerSec);
          },
          onSetSpeedOverride: (override) => {
            spacecraftSpeedOverrideRef.current = override;
            setSpacecraftSpeedOverride(override);
          },
        },
      });
    },
    [activeSystemId, restoreSpacecraftSpeedIfNeeded, webXrStatus.isPresenting]
  );

  const handleSelectCelestialSearchItem = useCallback(
    (item: CelestialSearchItem) => {
      setSearchDropdownOpen(false);
      setSystemSearchQuery('');
      setSearchActiveIndex(0);
      setCelestialVoyageActive(false);
      setInteriorJourneyStep(null);
      setHighlightedInteriorLayerId(null);
      setRealSizeSpacecraftId(null);
      setDisplaySettings((prev) =>
        prev.showPlanetInterior ? { ...prev, showPlanetInterior: false } : prev
      );

      if (item.kind === 'spacecraft' && item.spacecraftId) {
        if (item.spacecraftId === 'voyager-1' || item.spacecraftId === 'voyager-2') {
          if (activeSystemId !== 'solar') {
            setActiveSystemId('solar');
            simDaysRef.current = currentSolarSimDays();
            setDisplayDays(currentSolarSimDays());
            setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem('solar'));
          }
          setDisplaySettings((prev) => ({
            ...prev,
            showVoyagerTrajectories: true,
            showHeliopause: true,
            galaxyView: false,
            starClusterView: false,
            parallaxView: false,
          }));
          handleFocusVoyager(item.spacecraftId);
          return;
        }
        handleSelectNasaSpacecraft(item.spacecraftId, {
          focusCamera: true,
          source: 'search',
        });
        return;
      }

      if (item.kind === 'system' && item.systemId) {
        setSelectedNasaSpacecraftId(null);
        handleSelectSystem(item.systemId);
        return;
      }

      if ((item.kind === 'planet' || item.kind === 'star') && item.systemId && item.bodyId) {
        setSelectedNasaSpacecraftId(null);
        if (item.systemId !== activeSystemId) {
          handleSelectSystem(item.systemId, { instant: true });
        } else {
          setDisplaySettings((prev) =>
            prev.galaxyView || prev.starClusterView || prev.parallaxView || prev.showPlanetInterior
              ? {
                  ...prev,
                  galaxyView: false,
                  starClusterView: false,
                  parallaxView: false,
                  showPlanetInterior: false,
                }
              : prev
          );
        }
        if (item.kind === 'star' && item.systemId === 'solar') {
          setDisplaySettings((prev) => ({ ...prev, showVoyagerTrajectories: false }));
        }
        handleSelectBody(item.bodyId);
        return;
      }

      if (item.kind === 'moon' && item.systemId && item.bodyId && item.moonId) {
        setSelectedNasaSpacecraftId(null);
        if (item.systemId !== activeSystemId) {
          handleSelectSystem(item.systemId, { instant: true });
        } else {
          setDisplaySettings((prev) =>
            prev.galaxyView || prev.starClusterView || prev.parallaxView || prev.showPlanetInterior
              ? {
                  ...prev,
                  galaxyView: false,
                  starClusterView: false,
                  parallaxView: false,
                  showPlanetInterior: false,
                }
              : prev
          );
        }
        handleSelectMoon(item.bodyId, item.moonId);
        return;
      }

      if (item.kind === 'galaxy' && item.galaxyId) {
        setSelectedNasaSpacecraftId(null);
        setFocusedBodyId(null);
        setFocusedMoonId(null);
        setGalaxyScaleMode('local-group');
        setSelectedGalaxyId(item.galaxyId);
        setEnteredGalaxyId(null);
        setDisplaySettings((prev) => ({
          ...prev,
          galaxyView: true,
          starClusterView: false,
          parallaxView: false,
        }));
        setGalaxyFocusSignal((n) => n + 1);
        return;
      }

      if (item.kind === 'landmark' && item.landmarkId) {
        setSelectedNasaSpacecraftId(null);
        setFocusedBodyId(null);
        setFocusedMoonId(null);
        setGalaxyScaleMode('milky-way');
        setSelectedLandmarkId(item.landmarkId);
        setSelectedBlackHoleId(null);
        setDisplaySettings((prev) => ({
          ...prev,
          galaxyView: true,
          starClusterView: false,
          parallaxView: false,
        }));
        setGalaxyFocusSignal((n) => n + 1);
      }
    },
    [
      activeSystemId,
      handleFocusVoyager,
      handleSelectBody,
      handleSelectNasaSpacecraft,
      handleSelectSystem,
    ]
  );

  useEffect(() => {
    setSearchActiveIndex(0);
  }, [systemSearchQuery]);

  useEffect(() => {
    if (!phoneSearchOpen || isPhone) return;
    const id = window.setTimeout(() => phoneSearchInputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [phoneSearchOpen, isPhone]);

  useEffect(() => {
    if (!searchDropdownOpen) return;
    const syncRect = () => {
      const box =
        phoneSearchOpen && phoneSearchBoxRef.current
          ? phoneSearchBoxRef.current
          : searchBoxRef.current;
      if (!box) return;
      const r = box.getBoundingClientRect();
      const desiredWidth = phoneSearchOpen
        ? Math.max(200, window.innerWidth - 24)
        : Math.min(372, window.innerWidth - 24);
      const clampedLeft = Math.max(12, Math.min(r.left, window.innerWidth - desiredWidth - 12));
      setSearchDropdownRect({
        left: clampedLeft,
        top: r.bottom + 6,
        width: desiredWidth,
      });
    };
    syncRect();
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !searchBoxRef.current?.contains(target) &&
        !phoneSearchBoxRef.current?.contains(target) &&
        !searchDropdownRef.current?.contains(target)
      ) {
        setSearchDropdownOpen(false);
      }
    };
    window.addEventListener('resize', syncRect);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    return () => {
      window.removeEventListener('resize', syncRect);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [searchDropdownOpen, phoneSearchOpen, systemSearchQuery]);

  const handleFlyToGalaxyTarget = useCallback(() => {
    setGalaxyFocusSignal((n) => n + 1);
  }, []);

  const handleReturnToSolarSystem = useCallback(() => {
    setCelestialVoyageActive(false);
    setEnteredGalaxyId(null);
    setSelectedInteriorObjectId(null);
    setInteriorObjectDeepMode(false);
    setSelectedMilkyWayStructureId(null);
    setSelectedBeltAsteroid(null);
    setBeltAsteroidCloseUp(false);
    setDisplaySettings((prev) => ({ ...prev, galaxyView: false }));
    if (activeSystemId !== 'solar') {
      setActiveSystemId('solar');
      simDaysRef.current = currentSolarSimDays();
      setDisplayDays(currentSolarSimDays());
      setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem('solar'));
    }
    setFocusedBodyId(null);
    setFocusedMoonId(null);
    setFocusedParallaxStarId(null);
    setOverviewSignal((n) => n + 1);
  }, [activeSystemId]);

  const handleFocusSun = useCallback(() => {
    if (voyageFocusTimerRef.current !== null) {
      window.clearTimeout(voyageFocusTimerRef.current);
      voyageFocusTimerRef.current = null;
    }
    const needsSceneSwitch =
      activeSystemId !== 'solar' ||
      displaySettings.galaxyView ||
      displaySettings.starClusterView ||
      displaySettings.parallaxView;

    setCelestialVoyageActive(false);
    setInterstellarTravelRequest(null);
    setFastTravelTransit(null);
    setDisplaySettings((prev) => ({
      ...prev,
      galaxyView: false,
      starClusterView: false,
      parallaxView: false,
      showVoyagerTrajectories: false,
    }));

    if (activeSystemId !== 'solar') {
      setActiveSystemId('solar');
      simDaysRef.current = currentSolarSimDays();
      setDisplayDays(currentSolarSimDays());
      setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem('solar'));
    }

    setFocusedMoonId(null);
    setFocusedParallaxStarId(null);
    setFocusedBodyId('sol');

    if (needsSceneSwitch) {
      voyageFocusTimerRef.current = window.setTimeout(() => {
        setFocusSignal((n) => n + 1);
      }, 90);
    } else {
      setFocusSignal((n) => n + 1);
    }
  }, [
    activeSystemId,
    displaySettings.galaxyView,
    displaySettings.parallaxView,
    displaySettings.starClusterView,
  ]);

  // ── Guided "A Celestial Voyage" Tour Controller ────────────────────────────
  const applyVoyageStop = useCallback(
    (stop: CelestialVoyageStop) => {
      if (voyageFocusTimerRef.current !== null) {
        window.clearTimeout(voyageFocusTimerRef.current);
        voyageFocusTimerRef.current = null;
      }
      setVoyageDwellProgress(0);
      const target = stop.target;

      if (target.kind === 'body') {
        const wasInGalaxy = displaySettings.galaxyView;
        setFocusedMoonId(null);
        setFocusedParallaxStarId(null);

        if (wasInGalaxy) {
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: false,
            starClusterView: false,
            parallaxView: false,
            showVoyagerTrajectories: false,
          }));
          if (activeSystemId !== target.systemId) {
            handleCommitInterstellarSystem(target.systemId, target.bodyId);
          } else {
            setFocusedBodyId(target.bodyId);
          }
          voyageFocusTimerRef.current = window.setTimeout(() => {
            setFocusSignal((n) => n + 1);
          }, 90);
          return;
        }

        setDisplaySettings((prev) => ({
          ...prev,
          starClusterView: false,
          parallaxView: false,
          showVoyagerTrajectories: false,
        }));

        if (activeSystemId !== target.systemId) {
          handleFastTravel(target.systemId, target.bodyId);
        } else {
          setInterstellarTravelRequest(null);
          setFastTravelTransit(null);
          setFocusedBodyId(target.bodyId);
          setFastTravelSignal((n) => n + 1);
        }
        return;
      }

      if (target.kind === 'voyager') {
        if (activeSystemId !== 'solar') {
          handleCommitInterstellarSystem('solar', null);
        }
        setInterstellarTravelRequest(null);
        setFastTravelTransit(null);
        setFocusedBodyId(null);
        setFocusedMoonId(null);
        setFocusedParallaxStarId(null);
        setSelectedVoyagerId(target.voyagerId);
        setDisplaySettings((prev) => ({
          ...prev,
          galaxyView: false,
          starClusterView: false,
          parallaxView: false,
          showVoyagerTrajectories: true,
          showHeliopause: true,
        }));
        voyageFocusTimerRef.current = window.setTimeout(() => {
          setVoyagerFocusSignal((n) => n + 1);
        }, 120);
        return;
      }

      const alreadyInGalaxy = displaySettings.galaxyView;
      const sameScale = alreadyInGalaxy && galaxyScaleMode === target.scaleMode;

      setInterstellarTravelRequest(null);
      setFastTravelTransit(null);
      setFocusedBodyId(null);
      setFocusedMoonId(null);
      setFocusedParallaxStarId(null);
      setGalaxyScaleMode(target.scaleMode);

      if (target.kind === 'mw-landmark') {
        setSelectedBlackHoleId(null);
        setSelectedLandmarkId(target.landmarkId);
      } else if (target.kind === 'mw-black-hole') {
        setGalaxyLayerOptions((prev) => ({ ...prev, showBlackHoles: true }));
        setSelectedLandmarkId(null);
        setSelectedBlackHoleId(target.blackHoleId);
      } else if (target.kind === 'galaxy') {
        setSelectedGalaxyId(target.galaxyId);
      } else if (target.kind === 'galaxy-overview') {
        setSelectedGalaxyId(null);
        setSelectedLandmarkId(null);
        setSelectedBlackHoleId(null);
      }

      setDisplaySettings((prev) => ({
        ...prev,
        galaxyView: true,
        starClusterView: false,
        parallaxView: false,
        showVoyagerTrajectories: false,
      }));

      if (sameScale || target.kind === 'galaxy-overview') {
        setGalaxyFocusSignal((n) => n + 1);
      } else {
        // Allow brief establishing panorama when entering a new cosmic scale, then glide to target
        voyageFocusTimerRef.current = window.setTimeout(() => {
          setGalaxyFocusSignal((n) => n + 1);
        }, 900);
      }
    },
    [
      activeSystemId,
      displaySettings.galaxyView,
      galaxyScaleMode,
      handleCommitInterstellarSystem,
      handleFastTravel,
    ]
  );

  const handleToggleCelestialVoyage = useCallback(() => {
    if (celestialVoyageActive) {
      if (voyageFocusTimerRef.current !== null) {
        window.clearTimeout(voyageFocusTimerRef.current);
        voyageFocusTimerRef.current = null;
      }
      setCelestialVoyageActive(false);
      return;
    }
    setZenMode(false);
    setDiscoveryMode(false);
    setToolsMenuOpen(false);
    setCelestialVoyageActive(true);
    setVoyageAutoPlaying(true);
    setVoyageStopIndex(0);
    setVoyageDwellProgress(0);
    applyVoyageStop(CELESTIAL_VOYAGE_STOPS[0]);
  }, [applyVoyageStop, celestialVoyageActive]);

  const handleSelectVoyageStop = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(CELESTIAL_VOYAGE_STOPS.length - 1, index));
      setVoyageStopIndex(clamped);
      applyVoyageStop(CELESTIAL_VOYAGE_STOPS[clamped]);
    },
    [applyVoyageStop]
  );

  const handlePrevVoyageStop = useCallback(() => {
    handleSelectVoyageStop(voyageStopIndex - 1);
  }, [handleSelectVoyageStop, voyageStopIndex]);

  const handleNextVoyageStop = useCallback(() => {
    handleSelectVoyageStop(voyageStopIndex + 1);
  }, [handleSelectVoyageStop, voyageStopIndex]);

  const handleRestartVoyageFromEarth = useCallback(() => {
    setVoyageAutoPlaying(true);
    handleSelectVoyageStop(0);
  }, [handleSelectVoyageStop]);

  const handleOpenGlossaryTerm = useCallback((termId?: string) => {
    setGlossaryInitialTermId(termId ?? null);
    setGlossaryOpen(true);
  }, []);

  const voyageDeepLinkHydratedRef = useRef(false);

  // Hydrate shared deep links (Celestial Voyage, Galaxy View, Voyager, Cluster, or System/Body) on load
  useEffect(() => {
    if (voyageDeepLinkHydratedRef.current || typeof window === 'undefined') return;
    voyageDeepLinkHydratedRef.current = true;
    const parsed = parseSharedViewParams(window.location.search);
    if (parsed.kind === 'none') return;

    setZenMode(false);
    setDiscoveryMode(false);
    setToolsMenuOpen(false);

    if (parsed.kind === 'voyage') {
      setCelestialVoyageActive(true);
      setVoyageAutoPlaying(true);
      setVoyageStopIndex(parsed.stopIndex);
      setVoyageDwellProgress(0);
      applyVoyageStop(CELESTIAL_VOYAGE_STOPS[parsed.stopIndex]);
      return;
    }

    if (parsed.kind === 'galaxy') {
      setGalaxyScaleMode(parsed.scaleMode);
      if (parsed.cosmicWebId) {
        setSelectedCosmicWebId(parsed.cosmicWebId);
      } else if (parsed.blackHoleId) {
        setGalaxyLayerOptions((prev) => ({ ...prev, showBlackHoles: true }));
        setSelectedLandmarkId(null);
        setSelectedBlackHoleId(parsed.blackHoleId);
      } else if (parsed.landmarkId) {
        setSelectedBlackHoleId(null);
        setSelectedLandmarkId(parsed.landmarkId);
      } else {
        setSelectedGalaxyId(parsed.galaxyId);
      }
      setDisplaySettings((prev) => ({
        ...prev,
        galaxyView: true,
        starClusterView: false,
        parallaxView: false,
        showVoyagerTrajectories: false,
      }));
      voyageFocusTimerRef.current = window.setTimeout(() => {
        setGalaxyFocusSignal((n) => n + 1);
      }, 220);
      return;
    }

    if (parsed.kind === 'voyager') {
      setActiveSystemId('solar');
      setSelectedVoyagerId(parsed.voyagerId);
      setDisplaySettings((prev) => ({
        ...prev,
        galaxyView: false,
        starClusterView: false,
        showVoyagerTrajectories: true,
        showHeliopause: true,
      }));
      voyageFocusTimerRef.current = window.setTimeout(() => {
        setVoyagerFocusSignal((n) => n + 1);
      }, 150);
      return;
    }

    if (parsed.kind === 'cluster') {
      setActiveSystemId(parsed.systemId);
      setDisplaySettings((prev) => ({
        ...prev,
        galaxyView: false,
        starClusterView: true,
      }));
      return;
    }

    if (parsed.kind === 'system') {
      setActiveSystemId(parsed.systemId);
      setFocusedBodyId(parsed.bodyId);
      const orbitOverlay = parsed.orbitPath;
      if (orbitOverlay?.hasOrbitShareData) {
        if (typeof orbitOverlay.simDays === 'number') {
          simDaysRef.current = orbitOverlay.simDays;
          setDisplayDays(orbitOverlay.simDays);
          setEventAnchorDays(orbitOverlay.simDays);
        }
        setTimeScaleDaysPerSec(
          typeof orbitOverlay.timeScaleDaysPerSec === 'number'
            ? orbitOverlay.timeScaleDaysPerSec
            : getDefaultTimeScaleForSystem(parsed.systemId)
        );
        if (orbitOverlay.cameraViewMode) {
          setCameraViewMode(orbitOverlay.cameraViewMode);
        }
        if (Object.keys(orbitOverlay.displayPatch).length > 0) {
          setDisplaySettings((prev) => ({
            ...prev,
            ...orbitOverlay.displayPatch,
            orbitColors: {
              ...prev.orbitColors,
              ...orbitOverlay.orbitColors,
            },
          }));
        }
      } else {
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(parsed.systemId));
      }
      if (parsed.bodyId) {
        voyageFocusTimerRef.current = window.setTimeout(() => {
          setFocusSignal((n) => n + 1);
        }, 120);
      }
    }
  }, [applyVoyageStop]);

  // Natural Spacecraft Audio Soundscape lifecycle & live target sync
  useEffect(() => {
    return () => {
      soundscapeEngineRef.current?.dispose();
      soundscapeEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!soundscapeSettings.enabled && !soundscapeEngineRef.current) return;
    if (!soundscapeEngineRef.current) {
      soundscapeEngineRef.current = new SpaceSoundscapeEngine();
    }
    soundscapeEngineRef.current.applyState(soundscapeSettings, focusedBodyId, focusedMoonId);
  }, [soundscapeSettings, focusedBodyId, focusedMoonId]);

  const handleToggleSoundscapeMaster = useCallback(() => {
    setSoundscapeSettings((prev) => ({ ...prev, enabled: !prev.enabled }));
  }, []);

  const handleChangeSoundscapeVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    setSoundscapeSettings((prev) => ({ ...prev, masterVolume: clamped }));
  }, []);

  const handleToggleSoundscapeLayer = useCallback((layer: SoundscapeLayerKey) => {
    setSoundscapeSettings((prev) => ({ ...prev, [layer]: !prev[layer] }));
  }, []);

  const handleEnableAllSoundscapeLayers = useCallback(() => {
    setSoundscapeSettings((prev) => ({
      ...prev,
      enabled: true,
      martianWind: true,
      planetaryChorus: true,
      solarRadio: true,
      saturnAuroras: true,
    }));
  }, []);

  const handleMuteSoundscape = useCallback(() => {
    setSoundscapeSettings((prev) => ({ ...prev, enabled: false }));
  }, []);

  const prevVoyageActiveRef = useRef(false);

  // Clear voyage share query params from URL only when exiting an active voyage
  useEffect(() => {
    const wasActive = prevVoyageActiveRef.current;
    prevVoyageActiveRef.current = celestialVoyageActive;
    if (!wasActive || celestialVoyageActive || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('voyage') && !params.has('stop')) return;
    params.delete('voyage');
    params.delete('stop');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', nextUrl);
  }, [celestialVoyageActive]);

  const orbitPathShareState = useMemo<OrbitPathShareState>(
    () => ({
      systemId: activeSystemId,
      focusedBodyId,
      simDays: displayDays,
      timeScaleDaysPerSec,
      cameraViewMode,
      showOrbits: displaySettings.showOrbits,
      showTrails: displaySettings.showTrails,
      fadeOrbit: displaySettings.fadeOrbit,
      depthFadeTrails: displaySettings.depthFadeTrails,
      showCircularOrbits: displaySettings.showCircularOrbits,
      showHabitableZone: displaySettings.showHabitableZone,
      showDopplerShift: displaySettings.showDopplerShift,
      showGravityAssist: displaySettings.showGravityAssist,
      showSolarEjecta: displaySettings.showSolarEjecta,
      orbitColors: displaySettings.orbitColors,
    }),
    [
      activeSystemId,
      cameraViewMode,
      displayDays,
      displaySettings.depthFadeTrails,
      displaySettings.fadeOrbit,
      displaySettings.orbitColors,
      displaySettings.showCircularOrbits,
      displaySettings.showDopplerShift,
      displaySettings.showGravityAssist,
      displaySettings.showHabitableZone,
      displaySettings.showOrbits,
      displaySettings.showSolarEjecta,
      displaySettings.showTrails,
      focusedBodyId,
      timeScaleDaysPerSec,
    ]
  );

  const handleCopyOrbitPathUrl = useCallback(async () => {
    const url = buildOrbitPathShareUrl(shareBaseHref(), orbitPathShareState);
    return copyShareText(url);
  }, [orbitPathShareState]);

  const handleOpenOrbitPathShareQr = useCallback(() => {
    setShareQrIncludeOrbitPath(true);
    setShareQrOpen(true);
  }, []);

  const shareViewSnapshot = useMemo<ShareableViewSnapshot>(
    () => ({
      celestialVoyageActive,
      voyageStopIndex,
      activeSystemId,
      focusedBodyId,
      galaxyView: displaySettings.galaxyView,
      galaxyScaleMode,
      selectedGalaxyId,
      selectedLandmarkId,
      selectedBlackHoleId,
      selectedCosmicWebId,
      showVoyagerTrajectories: displaySettings.showVoyagerTrajectories,
      selectedVoyagerId,
      starClusterView: displaySettings.starClusterView,
      orbitPathState: orbitPathShareState,
    }),
    [
      activeSystemId,
      celestialVoyageActive,
      displaySettings.galaxyView,
      displaySettings.showVoyagerTrajectories,
      displaySettings.starClusterView,
      focusedBodyId,
      galaxyScaleMode,
      orbitPathShareState,
      selectedBlackHoleId,
      selectedCosmicWebId,
      selectedGalaxyId,
      selectedLandmarkId,
      selectedVoyagerId,
      voyageStopIndex,
    ]
  );

  const telemetryShareUrl = useMemo(() => {
    return buildViewShareUrl(shareBaseHref(), shareViewSnapshot, { includeOrbitPath: true });
  }, [shareViewSnapshot]);

  // A new key throws the 3D view away and builds it again; the rest of the app stays as it is.
  const [viewportKey, setViewportKey] = useState(0);
  const handleReloadView = useCallback(() => {
    reloadView({
      doc: document,
      remount: () => setViewportKey((k) => k + 1),
      reloadPage: () => {
        // A reload the user asked for is not a crash.
        markRunning(window.localStorage, false);
        const view = viewKeyFromShareUrl(telemetryShareUrl);
        window.history.replaceState(null, '', `${window.location.pathname}${view}`);
        window.location.reload();
      },
    });
  }, [telemetryShareUrl]);
  const [showRecoveredNotice, setShowRecoveredNotice] = useState(wasSentToDefaultView);

  // Lets the iOS app share this view and tap haptics on selection.
  useEffect(() => {
    publishView({
      shareUrl: telemetryShareUrl,
      planetId: focusedBodyId,
      craftId: selectedNasaSpacecraftId,
    });
  }, [telemetryShareUrl, focusedBodyId, selectedNasaSpacecraftId]);

  // Breadcrumb for the iOS crash log: which body's card was opened (no-op on the web).
  useEffect(() => {
    if (focusedBodyId !== null || focusedMoonId !== null) {
      crumb('sheet-open', { body: focusedBodyId, moon: focusedMoonId });
    }
  }, [focusedBodyId, focusedMoonId]);

  // Phones: the open Menu covers names on screen, so close it before a picture is taken.
  const closePhoneMenuForCapture = useCallback(() => {
    if (isPhone) flushSync(() => setToolsMenuOpen(false));
  }, [isPhone]);

  // The share buttons in the bar open the native share sheet in the app and the QR window on the web.
  const handleShareButton = useCallback(() => {
    if (isNativeApp() && window.__orreryShare) {
      closePhoneMenuForCapture();
      window.__orreryShare(snapshotDataUrlRef.current?.()?.dataUrl);
      return;
    }
    setShareQrOpen(true);
  }, [closePhoneMenuForCapture]);

  useEffect(() => {
    return () => {
      if (voyageFocusTimerRef.current !== null) {
        window.clearTimeout(voyageFocusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (
      !celestialVoyageActive ||
      !voyageAutoPlaying ||
      glossaryOpen ||
      voyageStopIndex >= CELESTIAL_VOYAGE_STOPS.length - 1
    ) {
      return;
    }
    const stop = CELESTIAL_VOYAGE_STOPS[voyageStopIndex];
    const durationMs = Math.max(4000, stop.dwellSeconds * 1000);
    const startMs = Date.now();
    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - startMs;
      const ratio = Math.min(1, elapsed / durationMs);
      setVoyageDwellProgress(ratio);
      if (ratio >= 1) {
        window.clearInterval(intervalId);
        const nextIdx = Math.min(CELESTIAL_VOYAGE_STOPS.length - 1, voyageStopIndex + 1);
        setVoyageStopIndex(nextIdx);
        applyVoyageStop(CELESTIAL_VOYAGE_STOPS[nextIdx]);
      }
    }, 120);
    return () => window.clearInterval(intervalId);
  }, [applyVoyageStop, celestialVoyageActive, glossaryOpen, voyageAutoPlaying, voyageStopIndex]);

  // ── Navigation History Breadcrumb Tracker ──────────────────────────────────
  const currentNavigationEntry = useMemo<NavigationHistoryEntry>(() => {
    const baseState = {
      systemId: activeSystem.id,
      bodyId: focusedBodyId,
      galaxyView: displaySettings.galaxyView,
      galaxyScaleMode,
      selectedGalaxyId,
      selectedLandmarkId,
      selectedBlackHoleId,
      selectedCosmicWebId,
      showVoyagerTrajectories: displaySettings.showVoyagerTrajectories,
      selectedVoyagerId: selectedVoyagerId ?? 'voyager-1',
      starClusterView: displaySettings.starClusterView,
    };

    if (displaySettings.galaxyView) {
      if (galaxyScaleMode === 'cosmic-web') {
        const cw = selectedCosmicWebId
          ? COSMIC_WEB_NODES.find((n) => n.id === selectedCosmicWebId)
          : null;
        return {
          ...baseState,
          key: `cosmic-web:${cw?.id ?? 'overview'}`,
          kind: 'cosmic-web',
          label: cw ? cw.name : 'Cosmic Web',
          contextLabel: cw
            ? `${cw.categoryLabel} · ${cw.distanceLabel}`
            : 'Laniakea & Cosmic Web',
        };
      }
      if (galaxyScaleMode === 'local-group') {
        const gal = selectedGalaxyId
          ? NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === selectedGalaxyId)
          : null;
        return {
          ...baseState,
          key: `local-group:${gal?.id ?? 'overview'}`,
          kind: 'local-group',
          label: gal ? gal.name : 'Local Group',
          contextLabel: gal ? `${gal.groupName} · ${gal.distanceMly.toFixed(2)} Mly` : 'Extragalactic',
        };
      }
      if (selectedBlackHoleId) {
        const bh = BLACK_HOLES_CATALOG.find((b) => b.id === selectedBlackHoleId);
        return {
          ...baseState,
          key: `mw-bh:${selectedBlackHoleId}`,
          kind: 'milky-way',
          label: bh ? bh.name : 'Milky Way Black Hole',
          contextLabel: bh ? `Milky Way · ${bh.distanceLabel}` : 'Milky Way',
        };
      }
      const lm = selectedLandmarkId
        ? MILKY_WAY_LANDMARKS.find((l) => l.id === selectedLandmarkId)
        : null;
      return {
        ...baseState,
        key: `milky-way:${lm?.id ?? 'overview'}`,
        kind: 'milky-way',
        label: lm ? lm.name : 'Milky Way',
        contextLabel: 'Milky Way Galaxy',
      };
    }

    if (displaySettings.starClusterView) {
      return {
        ...baseState,
        key: `cluster:${activeSystem.id}`,
        kind: 'star-cluster',
        label: 'Star Cluster',
        contextLabel: `Centered on ${activeSystem.shortLabel}`,
      };
    }

    if (displaySettings.showVoyagerTrajectories && activeSystem.id === 'solar' && !focusedBodyId) {
      const probe = VOYAGER_MISSIONS.find((p) => p.id === (selectedVoyagerId ?? 'voyager-1'));
      return {
        ...baseState,
        key: `voyager:${selectedVoyagerId ?? 'voyager-1'}`,
        kind: 'voyager',
        label: probe ? probe.name : 'Voyager 1 & 2',
        contextLabel: 'Interstellar Mission · Sol System',
      };
    }

    if (focusedBodyId) {
      const body =
        activeSystem.star.id === focusedBodyId
          ? activeSystem.star
          : activeSystem.planets.find((p) => p.id === focusedBodyId) ?? null;
      if (body) {
        if (focusedMoonId && body.moons) {
          const moon = body.moons.find((m) => m.id === focusedMoonId);
          if (moon) {
            return {
              ...baseState,
              moonId: moon.id,
              key: `moon:${activeSystem.id}:${body.id}:${moon.id}`,
              kind: 'body',
              label: moon.name,
              contextLabel: `${body.name} · ${activeSystem.shortLabel}`,
            };
          }
        }
        return {
          ...baseState,
          moonId: null,
          key: `body:${activeSystem.id}:${body.id}`,
          kind: 'body',
          label: body.name,
          contextLabel: activeSystem.shortLabel,
        };
      }
    }

    return {
      ...baseState,
      moonId: null,
      key: `system:${activeSystem.id}`,
      kind: 'system',
      label: activeSystem.shortLabel,
      contextLabel: activeSystem.star.spectralOrClass,
    };
  }, [
    activeSystem,
    displaySettings.galaxyView,
    displaySettings.showVoyagerTrajectories,
    displaySettings.starClusterView,
    focusedBodyId,
    focusedMoonId,
    galaxyScaleMode,
    selectedBlackHoleId,
    selectedCosmicWebId,
    selectedGalaxyId,
    selectedLandmarkId,
    selectedVoyagerId,
  ]);

  const [navigationHistory, setNavigationHistory] = useState<NavigationHistoryState>(() =>
    createInitialNavigationHistory(currentNavigationEntry)
  );
  const suppressNextHistoryPushRef = useRef<boolean>(false);

  useEffect(() => {
    if (suppressNextHistoryPushRef.current) {
      suppressNextHistoryPushRef.current = false;
      return;
    }
    setNavigationHistory((prev) => pushNavigationHistory(prev, currentNavigationEntry));
  }, [currentNavigationEntry]);

  const applyNavigationHistoryEntry = useCallback(
    (entry: NavigationHistoryEntry) => {
      suppressNextHistoryPushRef.current = true;
      setCelestialVoyageActive(false);
      setInterstellarTravelRequest(null);
      setFastTravelTransit(null);
      setFocusedMoonId(entry.moonId ?? null);
      setFocusedParallaxStarId(null);

      if (entry.galaxyView) {
        const sameScale = displaySettings.galaxyView && galaxyScaleMode === entry.galaxyScaleMode;
        setFocusedBodyId(null);
        setFocusedMoonId(null);
        setGalaxyScaleMode(entry.galaxyScaleMode);
        setSelectedGalaxyId(entry.selectedGalaxyId);
        setSelectedLandmarkId(entry.selectedLandmarkId);
        setSelectedBlackHoleId(entry.selectedBlackHoleId);
        setSelectedCosmicWebId(entry.selectedCosmicWebId ?? null);
        if (entry.selectedBlackHoleId) {
          setGalaxyLayerOptions((prev) => ({ ...prev, showBlackHoles: true }));
        }
        setDisplaySettings((prev) => ({
          ...prev,
          galaxyView: true,
          starClusterView: false,
          parallaxView: false,
          showVoyagerTrajectories: false,
        }));
        if (sameScale) {
          setGalaxyFocusSignal((n) => n + 1);
        } else {
          window.setTimeout(() => setGalaxyFocusSignal((n) => n + 1), 160);
        }
        return;
      }

      const leavingGalaxy = displaySettings.galaxyView;
      if (entry.systemId !== activeSystemId) {
        const startDays = entry.systemId === 'solar' ? currentSolarSimDays() : 0;
        const targetSys = allStarSystems.find((s) => s.id === entry.systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(entry.systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(entry.systemId, targetSys));
        simDaysRef.current = startDays;
        setDisplayDays(startDays);
        setEventAnchorDays(startDays);
        syncEclipsesForEpoch(targetSys, startDays);
      }

      setSelectedVoyagerId(entry.selectedVoyagerId);
      setFocusedBodyId(entry.bodyId);
      setFocusedMoonId(entry.moonId ?? null);
      setDisplaySettings((prev) => ({
        ...prev,
        galaxyView: false,
        starClusterView: entry.starClusterView,
        showVoyagerTrajectories: entry.showVoyagerTrajectories,
        showHeliopause: entry.showVoyagerTrajectories ? true : prev.showHeliopause,
      }));

      const triggerFocus = () => {
        if (entry.showVoyagerTrajectories && !entry.bodyId) {
          setVoyagerFocusSignal((n) => n + 1);
        } else if (entry.bodyId) {
          setFocusSignal((n) => n + 1);
        } else {
          setOverviewSignal((n) => n + 1);
        }
      };

      if (leavingGalaxy) {
        window.setTimeout(triggerFocus, 90);
      } else {
        triggerFocus();
      }
    },
    [activeSystemId, allStarSystems, displaySettings.galaxyView, galaxyScaleMode, syncEclipsesForEpoch]
  );

  const handleHistoryBack = useCallback(() => {
    const { nextState, target } = stepBackNavigation(navigationHistory);
    if (nextState !== navigationHistory) {
      setNavigationHistory(nextState);
    }
    if (target) {
      applyNavigationHistoryEntry(target);
    }
  }, [applyNavigationHistoryEntry, navigationHistory]);

  const handleHistoryForward = useCallback(() => {
    const { nextState, target } = stepForwardNavigation(navigationHistory);
    if (nextState !== navigationHistory) {
      setNavigationHistory(nextState);
    }
    if (target) {
      applyNavigationHistoryEntry(target);
    }
  }, [applyNavigationHistoryEntry, navigationHistory]);

  const handleHistoryJumpToIndex = useCallback(
    (index: number) => {
      const { nextState, target } = jumpToNavigationIndex(navigationHistory, index);
      if (nextState !== navigationHistory) {
        setNavigationHistory(nextState);
      }
      if (target) {
        applyNavigationHistoryEntry(target);
      }
    },
    [applyNavigationHistoryEntry, navigationHistory]
  );

  const handleClearNavigationHistory = useCallback(() => {
    setNavigationHistory((prev) => clearNavigationHistory(prev));
  }, []);

  const handleUpdateClusterLayerOptions = useCallback(
    (patch: Partial<StarClusterLayerOptions>) => {
      setClusterLayerOptions((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleAimAtClusterStar = useCallback((starId: string) => {
    setSelectedClusterStarId(starId);
    setFocusedBodyId(null);
    setFocusedMoonId(null);
    setAimClusterStarSignal((n) => n + 1);
  }, []);

  const handleSelectMoon = useCallback((bodyId: string, moonId: string) => {
    setOpenedEclipseCardTarget((prev) =>
      prev && prev.planetId === bodyId && (!prev.moonId || prev.moonId === moonId)
        ? prev
        : null
    );
    setFocusedBodyId(bodyId);
    setFocusedMoonId(moonId);
    setFocusedParallaxStarId(null);
    setSelectedNasaSpacecraftId(null);
    setRealSizeSpacecraftId(null);
    setSelectedCustomBodyId(null);
    setSelectedHygStar(null);
    setSelectedVoyagerId(null);
    setSelectedBeltAsteroid(null);
    setBeltAsteroidCloseUp(false);
    setInteriorJourneyStep(null);
    setHighlightedInteriorLayerId(null);
    setDisplaySettings((prev) =>
      prev.showPlanetInterior ? { ...prev, showPlanetInterior: false } : prev
    );
    setFocusSignal((n) => n + 1);
  }, []);

  const handleFocusLagrangeAlert = useCallback(
    (item: ActiveLagrangeNotification) => {
      setDisplaySettings((prev) =>
        prev.showLagrangePath ? prev : { ...prev, showLagrangePath: true }
      );
      if (item.entityKind === 'moon' && item.parentPlanetId) {
        const moonId = item.entityId.includes(':')
          ? item.entityId.split(':')[1]
          : item.entityId;
        handleSelectMoon(item.parentPlanetId, moonId);
      } else if (item.entityKind === 'planet') {
        handleSelectBody(item.entityId);
      } else if (item.entityKind === 'asteroid' || item.entityKind === 'comet') {
        handleSelectAndFocusCustomBody(item.entityId);
      } else {
        handleSelectBody(item.secondaryBodyId);
      }
    },
    [handleSelectAndFocusCustomBody, handleSelectBody, handleSelectMoon]
  );

  const handleSelectParallaxStar = useCallback((starId: string | null) => {
    setFocusedParallaxStarId(starId);
    if (starId) {
      setFocusedMoonId(null);
    }
    setFocusSignal((n) => n + 1);
  }, []);

  const handleResetOverview = useCallback(() => {
    setOpenedEclipseCardTarget(null);
    setInterstellarTravelRequest(null);
    setFastTravelTransit(null);
    setFocusedBodyId(null);
    setFocusedMoonId(null);
    setFocusedParallaxStarId(null);
    setSelectedNasaSpacecraftId(null);
    setRealSizeSpacecraftId(null);
    setSelectedCustomBodyId(null);
    setSelectedBeltAsteroid(null);
    setBeltAsteroidCloseUp(false);
    setInteriorJourneyStep(null);
    setHighlightedInteriorLayerId(null);
    setDisplaySettings((prev) =>
      prev.showPlanetInterior ? { ...prev, showPlanetInterior: false } : prev
    );
    setOverviewSignal((n) => n + 1);
  }, []);

  /** Go to > Overview is "Sol System, full view", so it also leaves the Voyager view. */
  const handleGoToOverview = useCallback(() => {
    setDisplaySettings((prev) =>
      prev.showVoyagerTrajectories ? { ...prev, showVoyagerTrajectories: false } : prev
    );
    handleResetOverview();
  }, [handleResetOverview]);

  const handleResetEpoch = useCallback(() => {
    const resetDays = currentSolarSimDays();
    simDaysRef.current = resetDays;
    setDisplayDays(resetDays);
    setEventAnchorDays(resetDays);
    setIsEditingDate(false);
    setResetTrailsSignal((n) => n + 1);
    syncEclipsesForEpoch(activeSystem, resetDays);
  }, [activeSystem, syncEclipsesForEpoch]);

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
      setActiveFastForward(null);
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
        openedEclipseSeenActiveRef.current = false;
        setOpenedEclipseCardTarget({
          planetId: ev.primaryBodyId,
          moonId: ev.moonId,
          kind: ev.category,
        });
        setTimeScaleDaysPerSec((prev) => {
          const dir = prev < 0 ? -1 : 1;
          return Math.abs(prev) > 0.2 ? dir * 0.08 : prev;
        });
      } else {
        setOpenedEclipseCardTarget(null);
        if (ev.category === 'solar-transit') {
          setTimeScaleDaysPerSec((prev) => {
            const dir = prev < 0 ? -1 : 1;
            return Math.abs(prev) > 0.5 ? dir * 0.25 : prev;
          });
        }
      }
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleStartFastForward = useCallback(
    (ev: OrbitalEvent) => {
      const startDays = simDaysRef.current;
      const deltaDays = ev.simDays - startDays;
      if (!Number.isFinite(deltaDays) || deltaDays <= 0.02) {
        handleJumpToEvent(ev);
        setFastForwardOpen(false);
        return;
      }

      setCelestialVoyageActive(false);
      setAutoAnimateTransitions(false);
      setAutoTransitionProgress(0);
      setIsEditingDate(false);
      setDisplaySettings((prev) =>
        prev.galaxyView || prev.starClusterView || prev.parallaxView
          ? { ...prev, galaxyView: false, starClusterView: false, parallaxView: false }
          : prev
      );

      if (!activeFastForward) {
        wasPlayingBeforeWarpRef.current = isPlayingRef.current;
      }
      setIsPlaying(false);

      if (fastForwardAutoFocus) {
        const focusTargetId =
          ev.category === 'solar-transit'
            ? ev.secondaryBodyId ?? ev.primaryBodyId
            : ev.primaryBodyId;
        if (focusTargetId) {
          setFocusedBodyId(focusTargetId);
          setFocusedMoonId(null);
          setFocusedParallaxStarId(null);
          setFastTravelSignal((n) => n + 1);
        }
      }

      const preset = getWarpPresetById(fastForwardWarpSpeed);
      const scaleFactor = Math.max(0.55, Math.min(1.45, Math.log10(Math.max(1.5, deltaDays)) * 0.55));
      const durationMs = Math.round(preset.targetDurationSec * 1000 * scaleFactor);

      setFastForwardOpen(false);
      setFastForwardHud({ progress: 0, remainingDays: deltaDays, rate: 0 });
      setActiveFastForward({
        event: ev,
        startSimDays: startDays,
        targetSimDays: ev.simDays,
        totalDeltaDays: deltaDays,
        warpPresetId: fastForwardWarpSpeed,
        startedAtMs: performance.now(),
        durationMs,
        autoFocusBody: fastForwardAutoFocus,
      });
    },
    [activeFastForward, fastForwardAutoFocus, fastForwardWarpSpeed, handleJumpToEvent]
  );

  const handleSnapFastForward = useCallback(() => {
    if (!activeFastForward) return;
    const targetEvent = activeFastForward.event;
    setActiveFastForward(null);
    simDaysRef.current = targetEvent.simDays;
    setDisplayDays(targetEvent.simDays);
    setEventAnchorDays(targetEvent.simDays);
    syncEclipsesForEpoch(activeSystem, targetEvent.simDays);
    if (
      targetEvent.category === 'solar-eclipse' ||
      targetEvent.category === 'lunar-eclipse'
    ) {
      setTimeScaleDaysPerSec((prev) => {
        const dir = prev < 0 ? -1 : 1;
        return Math.abs(prev) > 0.2 ? dir * 0.08 : prev;
      });
    } else if (targetEvent.category === 'solar-transit') {
      setTimeScaleDaysPerSec((prev) => {
        const dir = prev < 0 ? -1 : 1;
        return Math.abs(prev) > 0.5 ? dir * 0.25 : prev;
      });
    }
    setIsPlaying(wasPlayingBeforeWarpRef.current);
  }, [activeFastForward, activeSystem, syncEclipsesForEpoch]);

  const handleCancelFastForward = useCallback(() => {
    if (!activeFastForward) return;
    setActiveFastForward(null);
    setDisplayDays(simDaysRef.current);
    setEventAnchorDays(simDaysRef.current);
    syncEclipsesForEpoch(activeSystem, simDaysRef.current);
    setIsPlaying(wasPlayingBeforeWarpRef.current);
  }, [activeFastForward, activeSystem, syncEclipsesForEpoch]);

  // Cancel fast-forward warp cleanly if system changes or user enters Galaxy / Star Cluster / Voyage view
  useEffect(() => {
    if (!activeFastForward) return;
    if (
      celestialVoyageActive ||
      displaySettings.galaxyView ||
      displaySettings.starClusterView
    ) {
      setActiveFastForward(null);
    }
  }, [
    activeFastForward,
    celestialVoyageActive,
    displaySettings.galaxyView,
    displaySettings.starClusterView,
  ]);

  useEffect(() => {
    setActiveFastForward(null);
    setDopplerSummary(null);
  }, [activeSystem.id]);

  // Smooth quintic ease-in-out time-warp loop driving simDaysRef toward the selected orbital event
  useEffect(() => {
    if (!activeFastForward) return;
    let rafId = 0;
    let lastHudSyncMs = 0;

    const step = (now: number) => {
      const evalRes = evaluateFastForwardProgress(
        now - activeFastForward.startedAtMs,
        activeFastForward.durationMs,
        activeFastForward.startSimDays,
        activeFastForward.targetSimDays
      );
      simDaysRef.current = evalRes.simDays;

      if (evalRes.completed) {
        const targetEvent = activeFastForward.event;
        setDisplayDays(targetEvent.simDays);
        setEventAnchorDays(targetEvent.simDays);
        syncEclipsesForEpoch(activeSystem, targetEvent.simDays);
        if (
          targetEvent.category === 'solar-eclipse' ||
          targetEvent.category === 'lunar-eclipse'
        ) {
          setTimeScaleDaysPerSec((prev) => {
            const dir = prev < 0 ? -1 : 1;
            return Math.abs(prev) > 0.2 ? dir * 0.08 : prev;
          });
        } else if (targetEvent.category === 'solar-transit') {
          setTimeScaleDaysPerSec((prev) => {
            const dir = prev < 0 ? -1 : 1;
            return Math.abs(prev) > 0.5 ? dir * 0.25 : prev;
          });
        }
        setActiveFastForward(null);
        setIsPlaying(wasPlayingBeforeWarpRef.current);
        return;
      }

      if (now - lastHudSyncMs >= 40) {
        lastHudSyncMs = now;
        setDisplayDays(evalRes.simDays);
        setFastForwardHud({
          progress: evalRes.progress,
          remainingDays: evalRes.remainingDays,
          rate: evalRes.instantaneousRateDaysPerSec,
        });
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeFastForward, activeSystem, syncEclipsesForEpoch]);

  const handleSeekSimDays = useCallback(
    (targetSimDays: number, autoPlay?: boolean) => {
      if (!Number.isFinite(targetSimDays)) return;
      simDaysRef.current = targetSimDays;
      setDisplayDays(targetSimDays);
      setEventAnchorDays(targetSimDays);
      setIsEditingDate(false);
      setResetTrailsSignal((n) => n + 1);
      syncEclipsesForEpoch(activeSystem, targetSimDays);
      if (typeof autoPlay === 'boolean') {
        setIsPlaying(autoPlay);
      }
    },
    [activeSystem, syncEclipsesForEpoch]
  );

  const handleGoToApproachDate = useCallback(
    (targetSimDays: number, existingBodyId: string | null) => {
      handleSeekSimDays(targetSimDays, false);
      if (existingBodyId) {
        handleSelectAndFocusCustomBody(existingBodyId);
      } else {
        setSelectedCustomBodyId(null);
        setFocusedBodyId('earth');
        setFocusedMoonId(null);
        setFocusedParallaxStarId(null);
        setFocusSignal((n) => n + 1);
      }
    },
    [handleSeekSimDays, handleSelectAndFocusCustomBody]
  );

  const handleSelectActiveEclipse = useCallback((eclipse: ActiveEclipseTelemetry) => {
    openedEclipseSeenActiveRef.current = true;
    setOpenedEclipseCardTarget({
      planetId: eclipse.planetId,
      moonId: eclipse.moonId,
      kind: eclipse.kind,
    });
    setFocusedBodyId(eclipse.planetId);
    setFocusedMoonId(null);
    setFocusSignal((n) => n + 1);
  }, []);

  // Automatically clear the opened-eclipse banner once the user switches body or the eclipse ends
  const focusedLiveEclipse = focusedBodyId
    ? (liveTelemetry[focusedBodyId]?.activeEclipse ?? null)
    : null;
  const showEclipseBanner = Boolean(
    openedEclipseCardTarget &&
      focusedBodyId === openedEclipseCardTarget.planetId &&
      focusedLiveEclipse &&
      (!openedEclipseCardTarget.moonId ||
        focusedLiveEclipse.moonId === openedEclipseCardTarget.moonId) &&
      (!openedEclipseCardTarget.kind ||
        focusedLiveEclipse.kind === openedEclipseCardTarget.kind)
  );
  useEffect(() => {
    if (!openedEclipseCardTarget) {
      openedEclipseSeenActiveRef.current = false;
      return;
    }
    if (focusedBodyId !== openedEclipseCardTarget.planetId) {
      openedEclipseSeenActiveRef.current = false;
      setOpenedEclipseCardTarget(null);
      return;
    }
    if (showEclipseBanner) {
      openedEclipseSeenActiveRef.current = true;
      return;
    }
    if (openedEclipseSeenActiveRef.current && !focusedLiveEclipse) {
      openedEclipseSeenActiveRef.current = false;
      setOpenedEclipseCardTarget(null);
    }
  }, [openedEclipseCardTarget, focusedBodyId, focusedLiveEclipse, showEclipseBanner]);

  const handleJumpToTransitLogEntry = useCallback(
    (entry: TransitLogEntry) => {
      if (entry.systemId !== activeSystem.id) {
        handleSelectSystem(entry.systemId);
      }
      handleJumpToEvent({
        id: entry.id,
        kind: entry.kind,
        category: entry.category,
        label: entry.label,
        title: entry.title,
        detail: entry.detail,
        primaryBodyId: entry.primaryBodyId,
        secondaryBodyId: entry.secondaryBodyId,
        moonId: entry.moonId,
        simDays: entry.simDays,
        impactParam: entry.impactParam,
      });
    },
    [activeSystem.id, handleJumpToEvent, handleSelectSystem]
  );

  const handleClearObservedTransitLog = useCallback(() => {
    setObservedTransitLog((prev) => {
      const remaining = prev.filter((item) => item.systemId !== activeSystem.id);
      observedTransitLogRef.current = remaining;
      saveObservedTransitLog(remaining);
      return remaining;
    });
  }, [activeSystem.id]);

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
      let resolvedEclipses: ActiveEclipseTelemetry[];
      if (detectedEclipses.length > 0) {
        eclipseHoldRef.current = {
          eclipses: detectedEclipses,
          expiresAtMs: now + 2400,
        };
        resolvedEclipses = detectedEclipses;
      } else if (
        isPlayingRef.current &&
        eclipseHoldRef.current &&
        now < eclipseHoldRef.current.expiresAtMs
      ) {
        resolvedEclipses = eclipseHoldRef.current.eclipses;
      } else {
        eclipseHoldRef.current = null;
        resolvedEclipses = [];
      }
      commitActiveEclipsesIfChanged(resolvedEclipses);
      processEpochTelemetryEffects(activeSystemRef.current, simDays, resolvedEclipses);
    },
    [commitActiveEclipsesIfChanged, processEpochTelemetryEffects]
  );

  const handleChangeCameraViewMode = useCallback((mode: CameraViewMode) => {
    setCameraViewMode(mode);
    setCameraViewSignal((n) => n + 1);
  }, []);

  const autoTransitionSequence = useMemo(
    () => buildOrbitalTransitionSequence(activeSystem),
    [activeSystem]
  );

  const applyAutoTransitionWaypoint = useCallback((waypoint: OrbitalTransitionWaypoint) => {
    setFocusedMoonId(null);
    setFocusedParallaxStarId(null);
    setDisplaySettings((prev) =>
      prev.galaxyView || prev.starClusterView || prev.parallaxView
        ? { ...prev, galaxyView: false, starClusterView: false, parallaxView: false }
        : prev
    );
    setCameraViewMode(waypoint.cameraMode);
    if (waypoint.bodyId === null) {
      setFocusedBodyId(null);
      setOverviewSignal((n) => n + 1);
      setCameraViewSignal((n) => n + 1);
    } else {
      setFocusedBodyId(waypoint.bodyId);
      setFastTravelSignal((n) => n + 1);
    }
  }, []);

  const handleToggleAutoAnimateTransitions = useCallback(
    (explicitEnabled?: boolean) => {
      const nextEnabled =
        typeof explicitEnabled === 'boolean' ? explicitEnabled : !autoAnimateTransitions;
      if (!nextEnabled) {
        setAutoAnimateTransitions(false);
        setAutoTransitionProgress(0);
        return;
      }
      setCelestialVoyageActive(false);
      setIsPlaying(true);
      const seq = buildOrbitalTransitionSequence(activeSystem);
      if (seq.length === 0) return;
      // If a body is already focused, glide smoothly to the next body in sequence; otherwise start at index 1 (host star / first planet) or 0
      const currentMatchIdx = focusedBodyId
        ? seq.findIndex((wp) => wp.bodyId === focusedBodyId)
        : -1;
      const startIdx =
        currentMatchIdx >= 0
          ? stepOrbitalTransitionIndex(currentMatchIdx, seq.length, 1)
          : seq.length > 2
            ? 2
            : 0;
      setAutoTransitionIndex(startIdx);
      setAutoTransitionProgress(0);
      setAutoAnimateTransitions(true);
      applyAutoTransitionWaypoint(seq[startIdx]);
    },
    [activeSystem, applyAutoTransitionWaypoint, autoAnimateTransitions, focusedBodyId]
  );

  const handleStepAutoTransition = useCallback(
    (delta: 1 | -1) => {
      if (autoTransitionSequence.length === 0) return;
      const nextIdx = stepOrbitalTransitionIndex(
        autoTransitionIndex,
        autoTransitionSequence.length,
        delta
      );
      setAutoTransitionIndex(nextIdx);
      setAutoTransitionProgress(0);
      applyAutoTransitionWaypoint(autoTransitionSequence[nextIdx]);
    },
    [applyAutoTransitionWaypoint, autoTransitionIndex, autoTransitionSequence]
  );

  // Stop auto orbital transitions if user switches into Celestial Voyage, Galaxy View, or Star Cluster View
  useEffect(() => {
    if (
      autoAnimateTransitions &&
      (celestialVoyageActive || displaySettings.galaxyView || displaySettings.starClusterView)
    ) {
      setAutoAnimateTransitions(false);
      setAutoTransitionProgress(0);
    }
  }, [
    autoAnimateTransitions,
    celestialVoyageActive,
    displaySettings.galaxyView,
    displaySettings.starClusterView,
  ]);

  // Reset waypoint index cleanly if the user switches star systems while Auto Orbit is running
  useEffect(() => {
    if (!autoAnimateTransitions) return;
    const seq = buildOrbitalTransitionSequence(activeSystem);
    if (seq.length === 0) return;
    setAutoTransitionIndex(0);
    setAutoTransitionProgress(0);
    applyAutoTransitionWaypoint(seq[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSystem.id]);

  // Auto-advance orbital transition timer with smooth progress feedback
  useEffect(() => {
    if (
      !autoAnimateTransitions ||
      autoTransitionSequence.length === 0 ||
      exportModalOpen ||
      transitLogOpen ||
      glossaryOpen ||
      comparisonOpen ||
      notesOpen ||
      shareQrOpen ||
      xrGuideOpen
    ) {
      return;
    }
    const safeIdx = Math.min(autoTransitionIndex, autoTransitionSequence.length - 1);
    const currentWp = autoTransitionSequence[safeIdx];
    const dwellMs = computeWaypointDwellMs(autoTransitionDwellSec, currentWp);
    const startedAt = performance.now();

    const intervalId = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const ratio = Math.min(1, elapsed / dwellMs);
      setAutoTransitionProgress(ratio);
      if (elapsed >= dwellMs) {
        window.clearInterval(intervalId);
        const nextIdx = stepOrbitalTransitionIndex(
          safeIdx,
          autoTransitionSequence.length,
          1
        );
        setAutoTransitionIndex(nextIdx);
        setAutoTransitionProgress(0);
        applyAutoTransitionWaypoint(autoTransitionSequence[nextIdx]);
      }
    }, 100);

    return () => window.clearInterval(intervalId);
  }, [
    applyAutoTransitionWaypoint,
    autoAnimateTransitions,
    autoTransitionDwellSec,
    autoTransitionIndex,
    autoTransitionSequence,
    comparisonOpen,
    exportModalOpen,
    glossaryOpen,
    notesOpen,
    shareQrOpen,
    transitLogOpen,
    xrGuideOpen,
  ]);

  const handleExportScreenshot = useCallback(() => {
    const capture = screenshotCaptureRef.current;
    if (!capture) return;
    const epochPart = formattedEpoch || 'snapshot';
    const scopeSlug = displaySettings.galaxyView
      ? galaxyScaleMode === 'cosmic-web'
        ? 'cosmic-web'
        : galaxyScaleMode === 'local-group'
          ? '36-galaxies'
          : 'milky-way'
      : displaySettings.starClusterView
        ? 'star-cluster'
        : activeSystem.id;
    const filename = `celestial-orrery-${scopeSlug}-${epochPart}.png`;
    closePhoneMenuForCapture();
    if (capture(filename) && !canShareFilesInApp()) {
      setScreenshotSaved(true);
      if (screenshotTimerRef.current !== null) {
        window.clearTimeout(screenshotTimerRef.current);
      }
      screenshotTimerRef.current = window.setTimeout(() => {
        setScreenshotSaved(false);
        screenshotTimerRef.current = null;
      }, 1500);
    }
  }, [
    activeSystem.id,
    displaySettings.galaxyView,
    displaySettings.starClusterView,
    formattedEpoch,
    galaxyScaleMode,
    closePhoneMenuForCapture,
  ]);

  const handleQuickExportPdf = useCallback(() => {
    const simDaysSnapshot = simDaysRef.current;
    const snap = snapshotDataUrlRef.current?.() ?? null;
    const sysTransits = observedTransitLog.filter((item) => item.systemId === activeSystem.id);
    void Promise.all([
      import('./data/orbitalExport'),
      import('./data/orbitalPdfExport'),
    ]).then(([exportMod, pdfMod]) => {
      const payload = exportMod.buildOrbitalSystemExportPayload({
        system: activeSystem,
        simDays: simDaysSnapshot,
        isPlaying,
        targetTimeScaleDaysPerSec: timeScaleDaysPerSec,
        effectiveTimeScaleDaysPerSec: effectiveTimeScaleState.speed,
        focusedBodyId,
        focusedMoonId,
        liveTelemetry,
      });
      const epochLabel = formattedEpoch || 'snapshot';
      const pdfFilename = exportMod.buildOrbitalPdfFilename(
        activeSystem.id,
        epochLabel,
        null,
        'system'
      );
      pdfMod.triggerOrbitalPdfDownload(payload, pdfFilename, {
        snapshotDataUrl: snap?.dataUrl ?? null,
        snapshotAspectRatio: snap?.aspectRatio,
        transitEntries: sysTransits,
        formatEpochDate: formatSimEpoch,
      });
    });
  }, [
    activeSystem,
    effectiveTimeScaleState.speed,
    focusedBodyId,
    focusedMoonId,
    formattedEpoch,
    isPlaying,
    liveTelemetry,
    observedTransitLog,
    timeScaleDaysPerSec,
  ]);

  const handleExecuteVoiceCommand = useCallback(
    (action: VoiceCommandAction) => {
      switch (action.type) {
        case 'focus-sun':
          handleFocusSun();
          return;
        case 'reset-overview':
          handleResetOverview();
          return;
        case 'select-system':
          setCelestialVoyageActive(false);
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: false,
            starClusterView: false,
          }));
          handleSelectSystem(action.systemId);
          return;
        case 'focus-body':
          setCelestialVoyageActive(false);
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: false,
            starClusterView: false,
          }));
          if (activeSystemId !== action.systemId) {
            handleFastTravel(action.systemId, action.bodyId);
          } else {
            handleSelectBody(action.bodyId);
          }
          return;
        case 'focus-moon':
          setCelestialVoyageActive(false);
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: false,
            starClusterView: false,
            parallaxView: false,
          }));
          if (activeSystemId !== action.systemId) {
            handleSelectSystem(action.systemId, { instant: true });
          }
          handleSelectMoon(action.bodyId, action.moonId);
          return;
        case 'open-galaxy-view':
          setCelestialVoyageActive(false);
          setGalaxyScaleMode(action.scaleMode);
          if (action.zoomOutAll) {
            setSelectedGalaxyId(null);
            setSelectedLandmarkId(null);
            setSelectedBlackHoleId(null);
            setSelectedCosmicWebId(null);
          }
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: true,
            starClusterView: false,
            parallaxView: false,
            showVoyagerTrajectories: false,
          }));
          setGalaxyFocusSignal((n) => n + 1);
          return;
        case 'focus-galaxy':
          setCelestialVoyageActive(false);
          setGalaxyScaleMode('local-group');
          setSelectedLandmarkId(null);
          setSelectedBlackHoleId(null);
          setSelectedGalaxyId(action.galaxyId);
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: true,
            starClusterView: false,
            parallaxView: false,
          }));
          voyageFocusTimerRef.current = window.setTimeout(() => {
            setGalaxyFocusSignal((n) => n + 1);
          }, 120);
          return;
        case 'focus-landmark':
          setCelestialVoyageActive(false);
          setGalaxyScaleMode('milky-way');
          setSelectedBlackHoleId(null);
          setSelectedLandmarkId(action.landmarkId);
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: true,
            starClusterView: false,
            parallaxView: false,
          }));
          voyageFocusTimerRef.current = window.setTimeout(() => {
            setGalaxyFocusSignal((n) => n + 1);
          }, 120);
          return;
        case 'focus-black-hole':
          setCelestialVoyageActive(false);
          setGalaxyScaleMode('milky-way');
          setGalaxyLayerOptions((prev) => ({ ...prev, showBlackHoles: true }));
          setSelectedLandmarkId(null);
          setSelectedBlackHoleId(action.blackHoleId);
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: true,
            starClusterView: false,
            parallaxView: false,
          }));
          voyageFocusTimerRef.current = window.setTimeout(() => {
            setGalaxyFocusSignal((n) => n + 1);
          }, 120);
          return;
        case 'set-galaxy-rotation':
          setGalaxyLayerOptions((prev) => ({ ...prev, rotateGalaxies: action.rotating }));
          return;
        case 'galaxy-zoom':
          if (displaySettings.galaxyView) {
            handleGalaxyZoomStep(action.direction === 'in' ? 0.65 : 1.5);
          } else if (action.direction === 'out') {
            handleResetOverview();
          }
          return;
        case 'focus-spacecraft':
          handleSelectNasaSpacecraft(action.spacecraftId, {
            focusCamera: true,
            source: 'voice',
          });
          return;
        case 'focus-voyager':
          setCelestialVoyageActive(false);
          if (activeSystemId !== 'solar') {
            setActiveSystemId('solar');
            simDaysRef.current = currentSolarSimDays();
            setDisplayDays(currentSolarSimDays());
            setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem('solar'));
          }
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: false,
            starClusterView: false,
            showVoyagerTrajectories: true,
            showHeliopause: true,
          }));
          handleFocusVoyager(action.voyagerId);
          return;
        case 'toggle-star-cluster':
          if (typeof action.enabled === 'boolean') {
            setDisplaySettings((prev) => ({
              ...prev,
              starClusterView: action.enabled ?? !prev.starClusterView,
              galaxyView: action.enabled ? false : prev.galaxyView,
            }));
          } else {
            handleToggleStarClusterView();
          }
          return;
        case 'voyage-start':
          if (!celestialVoyageActive) handleToggleCelestialVoyage();
          return;
        case 'voyage-stop':
          setCelestialVoyageActive(false);
          return;
        case 'voyage-next':
          if (celestialVoyageActive) handleNextVoyageStop();
          return;
        case 'voyage-prev':
          if (celestialVoyageActive) handlePrevVoyageStop();
          return;
        case 'voyage-restart':
          if (!celestialVoyageActive) {
            handleToggleCelestialVoyage();
          } else {
            handleRestartVoyageFromEarth();
          }
          return;
        case 'voyage-pause':
          setVoyageAutoPlaying(false);
          return;
        case 'voyage-resume':
          if (!celestialVoyageActive) {
            handleToggleCelestialVoyage();
          } else {
            setVoyageAutoPlaying(true);
          }
          return;
        case 'playback-set':
          setIsPlaying(action.playing);
          return;
        case 'playback-speed':
          clearSpacecraftSpeedOverride();
          setTimeScaleDaysPerSec((prev) => {
            if (action.direction === 'reverse') return -Math.abs(prev || 1);
            if (action.direction === 'forward') return Math.abs(prev || 1);
            const sign = prev < 0 ? -1 : 1;
            const mag = Math.max(0.05, Math.abs(prev || 1));
            const nextMag =
              action.direction === 'faster'
                ? Math.min(730, mag * 2.5)
                : Math.max(0.05, mag / 2.5);
            return sign * nextMag;
          });
          return;
        case 'set-orbit-speed':
          clearSpacecraftSpeedOverride();
          setTimeScaleDaysPerSec((prev) => (prev < 0 ? -action.daysPerSec : action.daysPerSec));
          setIsPlaying(true);
          return;
        case 'reset-epoch':
          handleResetEpoch();
          return;
        case 'toggle-overlay':
          if (typeof action.enabled === 'boolean') {
            handleUpdateDisplaySettings({ [action.key]: action.enabled });
          } else {
            handleToggleDisplaySetting(action.key);
          }
          return;
        case 'open-share-qr':
          setShareQrIncludeOrbitPath(true);
          setShareQrOpen(true);
          return;
        case 'share-orbit-path':
          setShareQrIncludeOrbitPath(true);
          setShareQrOpen(true);
          return;
        case 'soundscape-toggle':
          setSoundscapeSettings((prev) => {
            if (action.layer) {
              const nextLayerVal =
                typeof action.enabled === 'boolean' ? action.enabled : !prev[action.layer];
              return {
                ...prev,
                enabled: nextLayerVal ? true : prev.enabled,
                [action.layer]: nextLayerVal,
              };
            }
            return {
              ...prev,
              enabled: typeof action.enabled === 'boolean' ? action.enabled : !prev.enabled,
            };
          });
          return;
        case 'transit-alerts-toggle':
          setTransitAlertSettings((prev) => ({
            ...prev,
            enabled: typeof action.enabled === 'boolean' ? action.enabled : !prev.enabled,
          }));
          return;
        case 'trail-fade-preset': {
          const preset = ORBIT_TRAIL_FADE_PRESETS.find((p) => p.id === action.preset);
          if (preset) {
            handleUpdateDisplaySettings({
              showTrails: true,
              fadeOrbit: preset.fadeOrbit,
              trailFadeStrength: preset.fadeStrength,
              trailLengthFraction: preset.lengthFraction,
            });
          }
          return;
        }
        case 'open-custom-orbits': {
          setCelestialVoyageActive(false);
          setDisplaySettings((prev) => ({
            ...prev,
            galaxyView: false,
            starClusterView: false,
            parallaxView: false,
          }));
          if (action.bodyType) {
            setCustomBodyInitialType(action.bodyType);
          }
          if (action.presetId) {
            const preset = getPresetsForSystem(activeSystem).find(
              (p) => p.id === action.presetId
            );
            if (preset) {
              const created = createCustomBodyFromDraft(activeSystem.id, {
                ...preset.draft,
                epochSimDays: simDaysRef.current,
              });
              setCustomSmallBodies((prev) => [...prev, created]);
              handleSelectAndFocusCustomBody(created.id);
            }
          }
          setCustomBodiesOpen(true);
          return;
        }
        case 'open-transit-log':
          setTransitLogOpen(true);
          return;
        case 'toggle-galaxy-position-mode':
          if (!displaySettings.galaxyView) {
            setDisplaySettings((prev) => ({
              ...prev,
              galaxyView: true,
              starClusterView: false,
              parallaxView: false,
              showVoyagerTrajectories: false,
            }));
          }
          handleToggleGalaxyPositionMode(action.enabled);
          return;
        case 'center-galaxy-position':
          setGalaxyScreenPos({ x: 0, y: 0 });
          setGalaxyPositionMode(false);
          return;
        case 'open-glossary':
          handleOpenGlossaryTerm();
          return;
        case 'open-xr-guide':
          if (!isAppPhone()) setXrGuideOpen(true);
          return;
        case 'export-screenshot':
          handleExportScreenshot();
          return;
        case 'export-pdf':
          handleQuickExportPdf();
          return;
        case 'toggle-auto-transitions':
          handleToggleAutoAnimateTransitions(action.enabled);
          return;
        case 'fast-forward-event': {
          setFastForwardCategory(action.category);
          const nextEv = findNextEventForFastForward(
            visibleUpcomingEvents,
            simDaysRef.current,
            action.category,
            focusedBodyId
          );
          if (nextEv) {
            handleStartFastForward(nextEv);
          } else {
            setFastForwardOpen(true);
          }
          return;
        }
        case 'cancel-fast-forward':
          handleCancelFastForward();
          return;
        case 'set-zen-mode':
          setZenMode(action.enabled);
          return;
      }
    },
    [
      activeSystemId,
      celestialVoyageActive,
      displaySettings.galaxyView,
      focusedBodyId,
      handleCancelFastForward,
      handleExportScreenshot,
      handleFastTravel,
      handleFocusSun,
      handleFocusVoyager,
      handleGalaxyZoomStep,
      handleNextVoyageStop,
      handleOpenGlossaryTerm,
      handlePrevVoyageStop,
      handleQuickExportPdf,
      handleResetEpoch,
      handleResetOverview,
      handleRestartVoyageFromEarth,
      handleSelectBody,
      handleSelectSystem,
      handleStartFastForward,
      handleToggleAutoAnimateTransitions,
      handleToggleCelestialVoyage,
      handleToggleDisplaySetting,
      handleToggleGalaxyPositionMode,
      handleToggleStarClusterView,
      handleUpdateDisplaySettings,
      visibleUpcomingEvents,
    ]
  );

  useEffect(() => {
    return () => {
      if (screenshotTimerRef.current !== null) {
        window.clearTimeout(screenshotTimerRef.current);
      }
    };
  }, []);

  const handleToggleVrMode = useCallback(() => {
    // WebXR is unavailable in the app: iPhone has no VR, iPad and Vision Pro open the site instead.
    if (isAppPhone()) return;
    if (window.__orreryOpenVr) return window.__orreryOpenVr();
    const toggle = toggleVrSessionRef.current;
    if (!toggle) return;
    void toggle();
  }, []);

  const handleToggleArMode = useCallback(() => {
    // iPhone has no AR in the app, so nothing asks for it and no "no AR device" banner appears.
    if (isAppPhone()) return;
    const toggle = toggleArSessionRef.current;
    if (!toggle) return;
    void toggle();
  }, []);

  const handleLaunchUsdzAr = useCallback(async () => {
    if (usdzExporting) return;
    setUsdzExporting(true);
    try {
      const preset = getArScalePreset(displaySettings.arScalePreset);
      const isGalaxy = displaySettings.galaxyView;
      const blob = isGalaxy
        ? await exportGalaxyMapToUsdzBlob(
            galaxyScaleMode,
            allGalaxyNodes,
            preset.diameterMeters
          )
        : await exportSystemToUsdzBlob(
            activeSystem,
            simDaysRef.current,
            preset.diameterMeters
          );
      const usdzName = isGalaxy
        ? galaxyScaleMode === 'milky-way'
          ? 'milky-way-spatial-map.usdz'
          : galaxyScaleMode === 'cosmic-web'
            ? 'laniakea-cosmic-web-spatial-map.usdz'
            : 'local-group-36-galaxies-spatial-map.usdz'
        : `${activeSystem.id}-spatial-orrery.usdz`;
      if (shareFileInApp(blob, usdzName)) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.rel = 'ar';
      anchor.href = formatVisionOsQuickLookUrl(url, true);
      anchor.download = usdzName;
      // Apple visionOS / iOS Safari requires an <img> child inside <a rel="ar"> to launch native AR Quick Look
      const previewImg = document.createElement('img');
      previewImg.alt = isGalaxy
        ? galaxyScaleMode === 'milky-way'
          ? 'Milky Way Spatial AR Quick Look'
          : galaxyScaleMode === 'cosmic-web'
            ? 'Laniakea Cosmic Web Spatial AR Quick Look'
            : '36-Galaxy Cosmic Map Spatial AR Quick Look'
        : `${activeSystem.name} Spatial AR Quick Look`;
      previewImg.src =
        'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      previewImg.style.width = '1px';
      previewImg.style.height = '1px';
      anchor.appendChild(previewImg);
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setWebXrStatus((prev) => ({
        ...prev,
        errorMessage:
          err instanceof Error
            ? `Unable to export Apple visionOS USDZ: ${err.message}`
            : 'Unable to package Spatial AR (.usdz) scene.',
      }));
    } finally {
      setUsdzExporting(false);
    }
  }, [
    activeSystem,
    allGalaxyNodes,
    displaySettings.arScalePreset,
    displaySettings.galaxyView,
    galaxyScaleMode,
    usdzExporting,
  ]);

  const handleDismissVrNotice = useCallback(() => {
    setWebXrStatus((prev) =>
      prev.errorMessage || prev.noticeMessage
        ? { ...prev, errorMessage: null, noticeMessage: null }
        : prev
    );
  }, []);

  const handleXrMenuAction = useCallback(
    (
      action:
        | 'prev-system'
        | 'next-system'
        | 'slower'
        | 'toggle-play'
        | 'faster'
        | 'toggle-labels'
    ) => {
      if (action === 'prev-system' || action === 'next-system') {
        const idx = allStarSystems.findIndex((s) => s.id === activeSystemId);
        const safeIdx = idx >= 0 ? idx : 0;
        const delta = action === 'next-system' ? 1 : -1;
        const nextIdx = (safeIdx + delta + allStarSystems.length) % allStarSystems.length;
        const target = allStarSystems[nextIdx];
        if (target) {
          handleSelectSystem(target.id, { instant: true });
        }
        return;
      }
      if (action === 'toggle-play') {
        setIsPlaying((prev) => !prev);
        return;
      }
      if (action === 'slower') {
        setTimeScaleDaysPerSec((prev) => {
          const sign = prev < 0 ? -1 : 1;
          const nextMag = Math.max(0.05, Math.abs(prev) * 0.5);
          return Number((sign * nextMag).toFixed(3));
        });
        return;
      }
      if (action === 'faster') {
        setTimeScaleDaysPerSec((prev) => {
          const sign = prev < 0 ? -1 : 1;
          const nextMag = Math.min(365, Math.abs(prev) * 2.0);
          return Number((sign * nextMag).toFixed(3));
        });
        return;
      }
      if (action === 'toggle-labels') {
        setDisplaySettings((prev) => ({
          ...prev,
          showLabels: !prev.showLabels,
        }));
      }
    },
    [activeSystemId, allStarSystems, handleSelectSystem]
  );

  const handleInspectFromModal = useCallback(
    (systemId: string, bodyId?: string) => {
      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? currentSolarSimDays() : 0;
        const targetSys = allStarSystems.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId, targetSys));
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
      setLightCurveOpen(false);
    },
    [activeSystemId, allStarSystems, syncEclipsesForEpoch]
  );

  const handleCloseHzChart = useCallback(() => {
    setHzChartOpen(false);
  }, []);

  const handleInspectPlanetFromHzChart = useCallback(
    (sysId: string, bodyId: string) => {
      setHzChartOpen(false);
      handleInspectFromModal(sysId, bodyId);
    },
    [handleInspectFromModal]
  );

  const handleInspectFromScaleOverlay = useCallback(
    (systemId: string, bodyId: string) => {
      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? currentSolarSimDays() : 0;
        const targetSys = allStarSystems.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId, targetSys));
        simDaysRef.current = startDays;
        setDisplayDays(startDays);
        setEventAnchorDays(startDays);
        syncEclipsesForEpoch(targetSys, startDays);
      }
      setFocusedBodyId(bodyId);
      setFocusedMoonId(null);
      setFocusSignal((n) => n + 1);
    },
    [activeSystemId, allStarSystems, syncEclipsesForEpoch]
  );

  const handleInspectMoonFromModal = useCallback(
    (systemId: string, bodyId: string, moonId: string) => {
      if (systemId !== activeSystemId) {
        const startDays = systemId === 'solar' ? currentSolarSimDays() : 0;
        const targetSys = allStarSystems.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];
        setActiveSystemId(systemId);
        setTimeScaleDaysPerSec(getDefaultTimeScaleForSystem(systemId, targetSys));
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
      setLightCurveOpen(false);
    },
    [activeSystemId, allStarSystems, syncEclipsesForEpoch]
  );

  const pushRecentFocus = useCallback(
    (systemId: string, bodyId: string | null) => {
      const entry = createRecentSearchEntry(allStarSystems, systemId, bodyId);
      if (!entry) return;
      setRecentSearches((prev) => {
        const next = recordRecentSearch(prev, entry);
        saveRecentSearches(next);
        return next;
      });
    },
    [allStarSystems]
  );

  useEffect(() => {
    if (!hasTrackedInitialFocusRef.current) {
      hasTrackedInitialFocusRef.current = true;
      return;
    }
    pushRecentFocus(activeSystemId, focusedBodyId);
  }, [activeSystemId, focusedBodyId, pushRecentFocus]);

  const handleSelectRecentSearch = useCallback(
    (entry: RecentSearchEntry) => {
      if (entry.kind === 'planet' && entry.bodyId) {
        handleInspectFromModal(entry.systemId, entry.bodyId);
        pushRecentFocus(entry.systemId, entry.bodyId);
      } else {
        if (entry.systemId === activeSystemId) {
          handleResetOverview();
        } else {
          handleSelectSystem(entry.systemId);
        }
        pushRecentFocus(entry.systemId, null);
      }
    },
    [
      activeSystemId,
      handleInspectFromModal,
      handleResetOverview,
      handleSelectSystem,
      pushRecentFocus,
    ]
  );

  const handleRemoveRecentSearch = useCallback((entryId: string) => {
    setRecentSearches((prev) => {
      const next = removeRecentSearch(prev, entryId);
      saveRecentSearches(next);
      return next;
    });
  }, []);

  const handleClearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    saveRecentSearches([]);
  }, []);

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
        if (exportModalOpen) {
          setExportModalOpen(false);
        } else if (surfaceViewerOpen) {
          setSurfaceViewerOpen(false);
        } else if (hzChartOpen) {
          setHzChartOpen(false);
        } else if (shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (lightCurveOpen) {
          setLightCurveOpen(false);
        } else if (notesOpen) {
          setNotesOpen(false);
        } else if (transitLogOpen) {
          setTransitLogOpen(false);
        } else if (comparisonOpen) {
          setComparisonOpen(false);
        } else if (scaleComparisonOpen) {
          setScaleComparisonOpen(false);
        } else if (lagrangePotentialOpen) {
          setLagrangePotentialOpen(false);
        } else if (surfaceWalkBodyId) {
          if (surfaceWalkCommandRef.current) {
            surfaceWalkCommandRef.current.requestBackToOrbit();
          } else {
            handleExitSurfaceWalk();
          }
        } else if (realSizeSpacecraftId) {
          setRealSizeSpacecraftId(null);
        } else if (interiorJourneyStep !== null) {
          handleExitInteriorJourney();
        } else if (focusedParallaxStarId) {
          setFocusedParallaxStarId(null);
        } else {
          handleResetOverview();
        }
        return;
      }

      if (isGlobalShortcutPausedDuringSurfaceWalk(surfaceWalkBodyId, e.key)) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setExportModalOpen(false);
        setSurfaceViewerOpen(false);
        setComparisonOpen(false);
        setHzChartOpen(false);
        setNotesOpen(false);
        setLightCurveOpen(false);
        setShortcutsOpen((o) => !o);
        return;
      }

      if ((e.key === 'c' || e.key === 'C') && !e.shiftKey) {
        setExportModalOpen(false);
        setSurfaceViewerOpen(false);
        setShortcutsOpen(false);
        setHzChartOpen(false);
        setNotesOpen(false);
        setLightCurveOpen(false);
        setComparisonOpen((o) => !o);
        return;
      }

      if ((e.key === 'n' || e.key === 'N') && !e.shiftKey) {
        setExportModalOpen(false);
        setSurfaceViewerOpen(false);
        setShortcutsOpen(false);
        setHzChartOpen(false);
        setComparisonOpen(false);
        setLightCurveOpen(false);
        setNotesOpen((o) => !o);
        return;
      }

      if (e.key === 'F' && e.shiftKey) {
        e.preventDefault();
        setExportModalOpen(false);
        setSurfaceViewerOpen(false);
        setShortcutsOpen(false);
        setComparisonOpen(false);
        setNotesOpen(false);
        setLightCurveOpen((o) => !o);
        return;
      }

      if (e.key === 'I' && e.shiftKey) {
        e.preventDefault();
        setExportModalOpen(false);
        setShortcutsOpen(false);
        setComparisonOpen(false);
        setNotesOpen(false);
        setLightCurveOpen(false);
        setSurfaceViewerOpen((o) => !o);
        return;
      }

      if (e.key === 'S' && e.shiftKey) {
        e.preventDefault();
        setSurfaceViewerOpen(false);
        setShortcutsOpen(false);
        setComparisonOpen(false);
        setNotesOpen(false);
        setLightCurveOpen(false);
        setExportModalOpen((o) => !o);
        return;
      }

      if (e.key === 'H' && e.shiftKey) {
        e.preventDefault();
        setExportModalOpen(false);
        setSurfaceViewerOpen(false);
        setShortcutsOpen(false);
        setComparisonOpen(false);
        setNotesOpen(false);
        setLightCurveOpen(false);
        setHzChartOpen((o) => !o);
        return;
      }

      if (e.key === 'M' && e.shiftKey) {
        e.preventDefault();
        setOrbitSnap((v) => !v);
        return;
      }

      if (
        comparisonOpen ||
        transitLogOpen ||
        shortcutsOpen ||
        notesOpen ||
        glossaryOpen ||
        lightCurveOpen ||
        surfaceViewerOpen ||
        hzChartOpen ||
        exportModalOpen
      )
        return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'H' && e.shiftKey) {
        handleToggleDisplaySetting('showHaloOrbits');
      } else if (e.key === 'h' || e.key === 'H') {
        setZenMode((z) => !z);
      } else if (e.key === 'R' && e.shiftKey) {
        handleToggleDisplaySetting('showResonanceChains');
      } else if ((e.key === 'r' || e.key === 'R') && !e.shiftKey) {
        clearSpacecraftSpeedOverride();
        setTimeScaleDaysPerSec((s) => -s);
      } else if (e.key === '[') {
        clearSpacecraftSpeedOverride();
        setTimeScaleDaysPerSec((s) => {
          const sign = s < 0 ? -1 : 1;
          return sign * Math.max(0.05, Math.abs(s) * 0.5);
        });
      } else if (e.key === ']') {
        clearSpacecraftSpeedOverride();
        setTimeScaleDaysPerSec((s) => {
          const sign = s < 0 ? -1 : 1;
          return sign * Math.min(730, Math.abs(s) * 2);
        });
      } else if (e.key === '0') {
        handleResetEpoch();
      } else if (e.key >= '1' && e.key <= '9') {
        const target = allStarSystems[Number(e.key) - 1];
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
      } else if (e.key === 'V' && e.shiftKey) {
        setDisplaySettings((prev) => ({
          ...prev,
          vrEnvironment: getNextVrEnvironmentPreset(prev.vrEnvironment).id,
        }));
      } else if ((e.key === 'v' || e.key === 'V') && !e.shiftKey) {
        const nextMode = viewOrder[(viewOrder.indexOf(cameraViewMode) + 1) % viewOrder.length];
        handleChangeCameraViewMode(nextMode);
      } else if (e.key === 'O' && e.shiftKey) {
        handleToggleDisplaySetting('fadeOrbit');
      } else if ((e.key === 'o' || e.key === 'O') && !e.shiftKey) {
        handleToggleDisplaySetting('showOrbits');
      } else if (e.key === 'T' && e.shiftKey) {
        handleToggleDisplaySetting('showTidalForces');
      } else if ((e.key === 't' || e.key === 'T') && !e.shiftKey) {
        handleToggleDisplaySetting('showTrails');
      } else if (e.key === 'L' && e.shiftKey) {
        setDisplaySettings((prev) => ({
          ...prev,
          lightingEnvironment: getNextLightingEnvironmentPreset(prev.lightingEnvironment),
        }));
      } else if ((e.key === 'l' || e.key === 'L') && !e.shiftKey) {
        handleToggleDisplaySetting('showLabels');
      } else if (e.key === 'Z' && e.shiftKey) {
        handleToggleDisplaySetting('showBiosignatures');
      } else if ((e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
        handleToggleDisplaySetting('showHabitableZone');
      } else if (e.key === 'D' && e.shiftKey) {
        handleToggleDisplaySetting('depthFadeTrails');
      } else if ((e.key === 'd' || e.key === 'D') && !e.shiftKey) {
        handleToggleDisplaySetting('showOrreryDial');
      } else if (e.key === 'E' && e.shiftKey) {
        handleToggleDisplaySetting('showCircularOrbits');
      } else if ((e.key === 'e' || e.key === 'E') && !e.shiftKey) {
        handleToggleDisplaySetting('showEclipticGrid');
      } else if ((e.key === 'f' || e.key === 'F') && !e.shiftKey) {
        handleToggleDisplaySetting('showGravityWell');
      } else if (e.key === 'B' && e.shiftKey) {
        handleToggleDisplaySetting('showBloomLensFlares');
      } else if ((e.key === 'b' || e.key === 'B') && !e.shiftKey) {
        handleToggleDisplaySetting('showHeliopause');
      } else if (e.key === 'K' && e.shiftKey) {
        handleToggleDisplaySetting('showLagrangeSparklines');
      } else if ((e.key === 'k' || e.key === 'K') && !e.shiftKey) {
        handleToggleDisplaySetting('showHillSphere');
      } else if (e.key === ',') {
        handleToggleDisplaySetting('showStabilityHeatmap');
      } else if (e.key === 'G' && e.shiftKey) {
        handleToggleDisplaySetting('showSunEarthLagrange');
      } else if ((e.key === 'g' || e.key === 'G') && !e.shiftKey) {
        handleToggleDisplaySetting('showLagrangePoints');
      } else if (e.key === 'J' && e.shiftKey) {
        handleToggleDisplaySetting('showLagrangePath');
      } else if ((e.key === 'j' || e.key === 'J') && !e.shiftKey) {
        handleToggleDisplaySetting('showLagrangeContours');
      } else if (e.key === 'N' && e.shiftKey) {
        handleToggleDisplaySetting('showPerturbationAnalysis');
      } else if (e.key === 'P' && e.shiftKey) {
        handleToggleDisplaySetting('showPeriodHistogram');
      } else if ((e.key === 'p' || e.key === 'P') && !e.shiftKey) {
        handleToggleDisplaySetting('parallaxView');
      } else if (e.key === 'W' && e.shiftKey) {
        handleToggleDisplaySetting('showAllVelocityVectors');
      } else if ((e.key === 'w' || e.key === 'W') && !e.shiftKey) {
        handleToggleDisplaySetting('showVelocityVectors');
      } else if (e.key === 'y' || e.key === 'Y') {
        handleToggleDisplaySetting('dynamicLighting');
      } else if (e.key === 'M' && e.shiftKey) {
        setDisplaySettings((prev) => {
          const nextSource =
            prev.surfaceMaterialSource === 'procedural' ? 'albedo-map' : 'procedural';
          return {
            ...prev,
            surfaceMaterialSource: nextSource,
            ...(nextSource === 'albedo-map' ? { surfaceColorMode: 'true-color' } : {}),
          };
        });
      } else if ((e.key === 'm' || e.key === 'M') && !e.shiftKey) {
        setDisplaySettings((prev) => ({
          ...prev,
          surfaceColorMode:
            prev.surfaceColorMode === 'true-color' ? 'false-albedo' : 'true-color',
        }));
      } else if (e.key === 'A' && e.shiftKey) {
        handleToggleDisplaySetting('showCelestialSphere');
      } else if ((e.key === 'a' || e.key === 'A') && !e.shiftKey) {
        handleToggleDisplaySetting('ambientLightEnabled');
      } else if ((e.key === 'i' || e.key === 'I') && !e.shiftKey) {
        handleToggleDisplaySetting('showRings');
      } else if (e.key === 'U' && e.shiftKey) {
        e.preventDefault();
        setScaleComparisonOpen(false);
        setLagrangePotentialOpen((o) => !o);
      } else if (e.key === 'u' || e.key === 'U') {
        handleToggleDisplaySetting('showConstellations');
      } else if (e.key === 'C' && e.shiftKey) {
        handleToggleDisplaySetting('showCollisionProximity');
      } else if (e.key === 'X' && e.shiftKey) {
        handleToggleDisplaySetting('showResonanceMap');
      } else if (e.key === 'x' || e.key === 'X') {
        handleToggleDisplaySetting('showResonances');
      } else if (e.key === 'Q' && e.shiftKey) {
        handleToggleDisplaySetting('showPlanetInterior');
      } else if ((e.key === 'q' || e.key === 'Q') && !e.shiftKey) {
        handleToggleDisplaySetting('showSpectralClasses');
      } else if (e.key === ';') {
        handleToggleDisplaySetting('showRotation');
      } else if (e.key === '/') {
        e.preventDefault();
        handleToggleDiscoveryMode();
      } else if (e.key === '|') {
        e.preventDefault();
        handleToggleGalaxyView();
      } else if (e.key === '\\') {
        e.preventDefault();
        handleToggleStarClusterView();
      } else if (e.key === '=') {
        e.preventDefault();
        setLagrangePotentialOpen(false);
        setScaleComparisonOpen((o) => !o);
      } else if (e.key === '.') {
        handleToggleDisplaySetting('lightTravelDelay');
      } else if ((e.key === 's' || e.key === 'S') && !e.shiftKey) {
        handleExportScreenshot();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSystem,
    cameraViewMode,
    comparisonOpen,
    exportModalOpen,
    focusedBodyId,
    focusedParallaxStarId,
    handleChangeCameraViewMode,
    handleExportScreenshot,
    handleResetEpoch,
    handleResetOverview,
    handleSelectSystem,
    handleToggleDiscoveryMode,
    handleToggleDisplaySetting,
    handleToggleGalaxyView,
    handleToggleStarClusterView,
    lagrangePotentialOpen,
    lightCurveOpen,
    notesOpen,
    glossaryOpen,
    scaleComparisonOpen,
    shortcutsOpen,
    surfaceViewerOpen,
    transitLogOpen,
    hzChartOpen,
    allStarSystems,
    realSizeSpacecraftId,
    interiorJourneyStep,
    surfaceWalkBodyId,
    handleExitSurfaceWalk,
    handleExitInteriorJourney,
  ]);

  // Responsive HUD panel coordination (< 640px phone bottom sheet, 640–1023px single expanded panel + chips, >= 1024px desktop)
  const showTelemetryCard = !realSizeSpacecraftId && !surfaceWalkBodyId;
  const navigationTrailSignature = useMemo(
    () => navigationHistory.entries.map((entry) => entry.label).join('>'),
    [navigationHistory.entries]
  );

  useEffect(() => {
    markAppBooted();
    return scheduleIdleMenuPrefetch();
  }, []);

  useLayoutEffect(() => {
    recomputeTopNavOverflow();
  }, [
    recomputeTopNavOverflow,
    focusedBodyId,
    focusedMoonId,
    navigationTrailSignature,
    navigationHistory.cursor,
    showTelemetryCard,
    isPhone,
    activeSystem.name,
    hudMetrics.viewportWidth,
    topBarMeasured.rowWidthPx,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => recomputeTopNavOverflow());
    for (const el of [
      topRow1Ref.current,
      topBrandRef.current,
      topSearchWrapRef.current,
      topSystemsWrapRef.current,
      topQuickButtonsRef.current,
      overviewChipBtnRef.current,
      topUtilityIconsRef.current,
      topPathWrapRef.current,
      topRightZoneRef.current,
    ]) {
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [
    recomputeTopNavOverflow,
    focusedBodyId,
    focusedMoonId,
    navigationTrailSignature,
    navigationHistory.cursor,
    showTelemetryCard,
    isPhone,
    zenMode,
    activeSystem.id,
  ]);
  const inInteriorDive = interiorJourneyStep !== null && !realSizeSpacecraftId;
  const focusedPlanetData = focusedPlanetForInterior;
  const showPlanetInterior =
    !celestialVoyageActive &&
    !realSizeSpacecraftId &&
    Boolean(focusedPlanetData) &&
    (displaySettings.showPlanetInterior || interiorJourneyStep !== null);
  const showVoyagerPanel =
    !inInteriorDive &&
    !celestialVoyageActive &&
    displaySettings.showVoyagerTrajectories &&
    !displaySettings.galaxyView &&
    !displaySettings.starClusterView;
  const showGalaxyPanel = !inInteriorDive && !celestialVoyageActive && displaySettings.galaxyView;
  const showBeltAsteroidCard =
    !inInteriorDive &&
    !celestialVoyageActive &&
    !displaySettings.galaxyView &&
    !displaySettings.starClusterView &&
    Boolean(selectedBeltAsteroid);
  const activeNasaCraftAsset =
    selectedNasaSpacecraftId &&
    (NASA_ORBITING_FLEET_IDS.includes(selectedNasaSpacecraftId) ||
      NASA_LAGRANGE_SPACECRAFT_IDS.includes(selectedNasaSpacecraftId))
      ? NASA_SPACECRAFT_ASSETS[selectedNasaSpacecraftId]
      : null;
  const showNasaCraftCard =
    !inInteriorDive &&
    !celestialVoyageActive &&
    !displaySettings.galaxyView &&
    !displaySettings.starClusterView &&
    activeSystem.id === 'solar' &&
    Boolean(activeNasaCraftAsset);
  const showLiveEclipseCard =
    !inInteriorDive &&
    liveEclipsePanelOpen &&
    !celestialVoyageActive &&
    !displaySettings.galaxyView &&
    !displaySettings.starClusterView;
  const showCelestialVoyageCard = celestialVoyageActive && !inInteriorDive;
  const showBiosignaturesCard = !inInteriorDive && displaySettings.showBiosignatures;
  const showPerturbationCard = !inInteriorDive && displaySettings.showPerturbationAnalysis;
  const showLagrangeSparklinesCard = !inInteriorDive && displaySettings.showLagrangeSparklines;
  const showResonanceChainsCard = !inInteriorDive && displaySettings.showResonanceChains;
  const showPeriodHistogramCard = !inInteriorDive && displaySettings.showPeriodHistogram;
  const showStarClusterCard = !inInteriorDive && displaySettings.starClusterView;
  const showDiscoveryCard = !inInteriorDive && discoveryMode;
  const showParallaxCard = !inInteriorDive && displaySettings.parallaxView;
  const showMoonPhasesCard =
    Boolean(focusedPlanetWithMoons) &&
    interiorJourneyStep === null &&
    !realSizeSpacecraftId &&
    !surfaceWalkBodyId;

  const focusedTelemetryBody = focusedBodyId
    ? [activeSystem.star, ...activeSystem.planets].find((b) => b.id === focusedBodyId) ?? null
    : null;
  const focusedTelemetryMoon =
    focusedTelemetryBody && focusedMoonId && focusedTelemetryBody.moons
      ? focusedTelemetryBody.moons.find((m) => m.id === focusedMoonId) ?? null
      : null;
  const telemetryPanelLabel = focusedTelemetryMoon
    ? focusedTelemetryMoon.name
    : focusedTelemetryBody
      ? focusedTelemetryBody.name
      : activeSystem.shortLabel;
  const telemetryPanelAccent = focusedTelemetryMoon
    ? focusedTelemetryMoon.color
    : focusedTelemetryBody
      ? focusedTelemetryBody.swatchColor
      : activeSystem.star.swatchColor;

  interface OpenHudPanelMeta {
    id: string;
    label: string;
    accentColor: string;
    onClose?: () => void;
    closeLabel?: string;
  }

  const openHudPanelsMeta: OpenHudPanelMeta[] = [];
  if (showTelemetryCard) {
    openHudPanelsMeta.push({
      id: 'telemetry',
      label: telemetryPanelLabel,
      accentColor: telemetryPanelAccent,
    });
  }
  if (showCelestialVoyageCard) {
    openHudPanelsMeta.push({
      id: 'voyage',
      label: 'A Celestial Voyage',
      accentColor: '#22d3ee',
      onClose: () => setCelestialVoyageActive(false),
      closeLabel: 'Close A Celestial Voyage',
    });
  }
  if (showPlanetInterior && focusedPlanetData) {
    openHudPanelsMeta.push({
      id: 'interior',
      label: `${focusedPlanetData.name} Interior`,
      accentColor: focusedPlanetData.swatchColor,
      onClose: handleExitInteriorJourney,
      closeLabel: `Close ${focusedPlanetData.name} Interior`,
    });
  }
  if (showBiosignaturesCard) {
    openHudPanelsMeta.push({
      id: 'biosignatures',
      label: 'Exoplanet Bio-Signatures',
      accentColor: '#34d399',
      onClose: () => handleUpdateDisplaySettings({ showBiosignatures: false }),
      closeLabel: 'Close Exoplanet Bio-Signatures',
    });
  }
  if (showPerturbationCard) {
    openHudPanelsMeta.push({
      id: 'perturbation',
      label: 'Orbital Perturbations',
      accentColor: '#38bdf8',
      onClose: () => handleUpdateDisplaySettings({ showPerturbationAnalysis: false }),
      closeLabel: 'Close Orbital Perturbations',
    });
  }
  if (showLagrangeSparklinesCard) {
    openHudPanelsMeta.push({
      id: 'lagrangeSparklines',
      label: 'L1–L5 Potential',
      accentColor: '#38bdf8',
      onClose: () => handleUpdateDisplaySettings({ showLagrangeSparklines: false }),
      closeLabel: 'Close L1–L5 Potential Sparklines',
    });
  }
  if (showResonanceChainsCard) {
    openHudPanelsMeta.push({
      id: 'resonanceChains',
      label: 'Resonance Chains',
      accentColor: '#a78bfa',
      onClose: () => handleUpdateDisplaySettings({ showResonanceChains: false }),
      closeLabel: 'Close Resonance Chains',
    });
  }
  if (showPeriodHistogramCard) {
    openHudPanelsMeta.push({
      id: 'periodHistogram',
      label: 'Period Histogram',
      accentColor: '#38bdf8',
      onClose: () => handleUpdateDisplaySettings({ showPeriodHistogram: false }),
      closeLabel: 'Close Period Histogram',
    });
  }
  if (showStarClusterCard) {
    openHudPanelsMeta.push({
      id: 'starCluster',
      label: 'Star Cluster',
      accentColor: '#818cf8',
      onClose: () => handleUpdateDisplaySettings({ starClusterView: false }),
      closeLabel: 'Close Star Cluster View',
    });
  }
  if (showVoyagerPanel) {
    openHudPanelsMeta.push({
      id: 'voyager',
      label: 'Voyager 1 & 2',
      accentColor: '#fbbf24',
      onClose: () => handleUpdateDisplaySettings({ showVoyagerTrajectories: false }),
      closeLabel: 'Close Voyager 1 & 2',
    });
  }
  if (showLiveEclipseCard) {
    openHudPanelsMeta.push({
      id: 'liveEclipse',
      label: 'Live Eclipse Data',
      accentColor: '#fbbf24',
      onClose: () => setLiveEclipsePanelOpen(false),
      closeLabel: 'Close Live Eclipse Data',
    });
  }
  if (showNasaCraftCard && activeNasaCraftAsset) {
    openHudPanelsMeta.push({
      id: 'nasaCraft',
      label: activeNasaCraftAsset.name,
      accentColor: '#38bdf8',
      onClose: () => handleSelectNasaSpacecraft(null),
      closeLabel: `Close ${activeNasaCraftAsset.name}`,
    });
  }
  if (showBeltAsteroidCard && selectedBeltAsteroid) {
    openHudPanelsMeta.push({
      id: 'beltAsteroid',
      label: selectedBeltAsteroid.name,
      accentColor: '#fbbf24',
      onClose: () => handleSelectBeltAsteroid(null),
      closeLabel: `Close ${selectedBeltAsteroid.name}`,
    });
  }
  if (showGalaxyPanel) {
    openHudPanelsMeta.push({
      id: 'galaxy',
      label: 'Galaxy Explorer',
      accentColor: '#a78bfa',
      onClose: handleReturnToSolarSystem,
      closeLabel: 'Close Galaxy Explorer',
    });
  }
  if (showDiscoveryCard) {
    openHudPanelsMeta.push({
      id: 'discovery',
      label: 'Discovery Mode',
      accentColor: '#22d3ee',
      onClose: () => setDiscoveryMode(false),
      closeLabel: 'Close Discovery Mode',
    });
  }
  if (showParallaxCard) {
    openHudPanelsMeta.push({
      id: 'parallax',
      label: 'Parallax View',
      accentColor: '#38bdf8',
      onClose: () => {
        setFocusedParallaxStarId(null);
        handleUpdateDisplaySettings({ parallaxView: false });
      },
      closeLabel: 'Close Parallax View',
    });
  }
  if (showMoonPhasesCard && focusedPlanetWithMoons) {
    openHudPanelsMeta.push({
      id: 'moonPhases',
      label: `${focusedPlanetWithMoons.name} Moons`,
      accentColor: focusedPlanetWithMoons.swatchColor,
    });
  }

  const openPanelIds = openHudPanelsMeta.map((p) => p.id);
  const hasPhoneSheetShown =
    hudMetrics.layoutMode === 'phone-sheet' &&
    (focusedBodyId !== null ||
      focusedMoonId !== null ||
      overviewChipExpanded ||
      openHudPanelsMeta.some((p) => p.id !== 'telemetry'));
  const isSidewaysCardOpen = isPhone && isPhoneLandscape && hasPhoneSheetShown;
  const sidePanelWidthPx =
    hasPhoneSheetShown && isPhoneLandscape && hudSheetSnap !== 'collapsed'
      ? computeSidePanelWidthPx(hudMetrics.viewportWidth)
      : 0;
  const {
    isFolded: controlsFolded,
    onCanvasGesture,
    unfoldNow: unfoldControlsNow,
    onControlsFocusCapture,
  } = useControlsFold({
    isPhone,
    keepControlsVisible,
    menuOpen: toolsMenuOpen || moreSystemsMenuOpen || dockAnyMenuOpen,
    cardOpen: hasPhoneSheetShown || sheetOpen,
    sidePanelOpen: sidePanelWidthPx > 0,
    eventsOpen: phoneEventsOpen,
    searchOpen: phoneSearchOpen || searchDropdownOpen,
    surfaceWalkActive: Boolean(surfaceWalkBodyId),
    landingActive: Boolean(fastTravelTransit),
    celestialVoyageActive,
    xrActive: webXrStatus.isPresenting || webXrStatus.isTransitioning,
  });
  const phoneFoldBreadcrumbLabel =
    navigationHistory.entries[navigationHistory.cursor]?.label ?? activeSystem.shortLabel;
  const openPanelIdsKey = openPanelIds.join('|');
  const prevOpenPanelIdsRef = useRef<string[]>(openPanelIds);
  const prevFocusKeyRef = useRef<string>(
    `${activeSystem.id}:${focusedBodyId ?? ''}:${focusedMoonId ?? ''}`
  );
  const prevIsPhoneLandscapeRef = useRef<boolean>(isPhoneLandscape);
  const prevOverviewChipExpandedRef = useRef<boolean>(overviewChipExpanded);

  useEffect(() => {
    const prevIds = prevOpenPanelIdsRef.current;
    const focusKey = `${activeSystem.id}:${focusedBodyId ?? ''}:${focusedMoonId ?? ''}`;
    const focusChanged = focusKey !== prevFocusKeyRef.current;
    prevOpenPanelIdsRef.current = openPanelIds;
    prevFocusKeyRef.current = focusKey;

    const prevSet = new Set(prevIds);
    const newlyOpened = openPanelIds.filter((id) => !prevSet.has(id));
    const explicitNewlyOpened = newlyOpened.filter((id) => id !== 'telemetry' && id !== 'moonPhases');

    let nextActive: string | null = activeBelowLgPanelId;
    if (explicitNewlyOpened.length > 0) {
      nextActive = explicitNewlyOpened[explicitNewlyOpened.length - 1];
    } else if (
      focusChanged &&
      openPanelIds.includes('telemetry') &&
      interiorJourneyStep === null &&
      !displaySettings.showPlanetInterior
    ) {
      nextActive = 'telemetry';
    } else {
      nextActive = resolveNextActivePanelId({
        openIds: openPanelIds,
        prevOpenIds: prevIds,
        currentActiveId: activeBelowLgPanelId,
      });
    }

    if (nextActive && nextActive !== activeBelowLgPanelId) {
      setActiveBelowLgPanelId(nextActive);
    }

    const rotatedToSideways = isPhoneLandscape && !prevIsPhoneLandscapeRef.current;
    prevIsPhoneLandscapeRef.current = isPhoneLandscape;
    const overviewOpenedNow = overviewChipExpanded && !prevOverviewChipExpandedRef.current;
    prevOverviewChipExpandedRef.current = overviewChipExpanded;

    if (hudMetrics.layoutMode === 'phone-sheet') {
      if (rotatedToSideways && hasPhoneSheetShown && !otherPhoneSheetOpen('card')) {
        userCollapsedSidePanelRef.current = false;
        setHudSheetSnap('full');
      } else if (overviewOpenedNow) {
        userCollapsedSidePanelRef.current = false;
        setActiveBelowLgPanelId('telemetry');
        setHudSheetSnap(hudMetrics.viewportHeight < 500 ? 'full' : 'half');
      } else if (explicitNewlyOpened.includes('voyager') && !isPhoneLandscape) {
        // Upright: stays folded so the heliosphere and both probes are not covered
        setHudSheetSnap('collapsed');
      } else if (explicitNewlyOpened.includes('nasaCraft')) {
        // Open spacecraft cards wide enough to show summary, facts, and buttons immediately
        userCollapsedSidePanelRef.current = false;
        setHudSheetSnap(hudMetrics.viewportHeight < 500 ? 'full' : 'half');
      } else if (explicitNewlyOpened.length > 0) {
        userCollapsedSidePanelRef.current = false;
        setHudSheetSnap((prev) =>
          isPhoneLandscape || prev === 'collapsed'
            ? (hudMetrics.viewportHeight < 500 ? 'full' : 'half')
            : prev
        );
      } else if (focusChanged && (focusedBodyId !== null || focusedMoonId !== null)) {
        // Open newly picked body cards at half height upright (or full side panel sideways)
        userCollapsedSidePanelRef.current = false;
        setHudSheetSnap(hudMetrics.viewportHeight < 500 ? 'full' : 'half');
      }
    }
  }, [
    openPanelIdsKey,
    activeSystem.id,
    focusedBodyId,
    focusedMoonId,
    overviewChipExpanded,
    interiorJourneyStep,
    displaySettings.showPlanetInterior,
    hudMetrics.layoutMode,
    hudMetrics.viewportHeight,
    isPhoneLandscape,
    hasPhoneSheetShown,
  ]);

  // Sideways panel never opens collapsed to its header alone unless the user explicitly collapsed it
  useEffect(() => {
    if (
      hudMetrics.layoutMode === 'phone-sheet' &&
      isPhoneLandscape &&
      hasPhoneSheetShown &&
      hudSheetSnap === 'collapsed' &&
      !userCollapsedSidePanelRef.current &&
      !otherPhoneSheetOpen('card')
    ) {
      setHudSheetSnap('full');
    }
  }, [hudMetrics.layoutMode, isPhoneLandscape, hasPhoneSheetShown, hudSheetSnap]);

  const handleSelectHudChip = useCallback(
    (panelId: string) => {
      if (
        isSolChipLeavingVoyager({
          panelId,
          phoneSheet: hudMetrics.layoutMode === 'phone-sheet',
          voyagerShown: showVoyagerPanel,
          hasBodySelection: focusedBodyId !== null || focusedMoonId !== null,
        })
      ) {
        handleSelectSystem('solar');
        setOverviewChipExpanded(true);
      }
      setActiveBelowLgPanelId(panelId);
      if (panelId === 'telemetry') {
        setTelemetryForceExpandSignal((n) => n + 1);
      }
      if (hudMetrics.layoutMode === 'phone-sheet') {
        setHudSheetSnap((prev) =>
          prev === 'collapsed' ? (hudMetrics.viewportHeight < 500 ? 'full' : 'half') : prev
        );
      }
    },
    [
      hudMetrics.layoutMode,
      hudMetrics.viewportHeight,
      showVoyagerPanel,
      focusedBodyId,
      focusedMoonId,
      handleSelectSystem,
    ]
  );

  // The walkthrough waits while something else fills the screen.
  const walkthroughBlocked =
    Boolean(surfaceWalkBodyId) ||
    interiorJourneyStep !== null ||
    webXrStatus.isPresenting ||
    webXrStatus.isTransitioning ||
    fastTravelTransit !== null ||
    [
      guideOpen,
      celestialVoyageActive,
      surfaceViewerOpen,
      comparisonOpen,
      scaleComparisonOpen,
      lagrangePotentialOpen,
      hzChartOpen,
      notesOpen,
      lightCurveOpen,
      shortcutsOpen,
      exportModalOpen,
      glossaryOpen,
      extraDimensionsOpen,
      stringTheoryViewOpen,
      beyondGalaxiesOpen,
      xrGuideOpen,
      shareQrOpen,
      transitLogOpen,
      exoplanetArchiveOpen,
    ].some(Boolean);

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#05070d] text-slate-100">
      {/* Full-Bleed Interactive 3D Three.js Orrery */}
      <OrreryViewport
        key={viewportKey}
        onReloadView={handleReloadView}
        menuCoversView={menuCoversView({
          isPhone,
          open: toolsMenuOpen && !zenMode,
          mounted: menuMounted,
          sheetFolded: menuSheet.folded,
          controlsFolded,
        })}
        system={activeSystem}
        openingHudRefs={openingHudRefs}
        allStarSystems={allStarSystems}
        focusedBodyId={focusedBodyId}
        focusedMoonId={focusedMoonId}
        focusedParallaxStarId={focusedParallaxStarId}
        onSelectBody={handleSelectBody}
        onSelectMoon={handleSelectMoon}
        onSelectParallaxStar={handleSelectParallaxStar}
        onSelectHygStar={(star) => {
          // On phones an empty-sky tap folds the star card instead of closing it
          if (star || !isPhone) setSelectedHygStar(star);
        }}
        isPlaying={isPlaying}
        timeScaleDaysPerSec={timeScaleDaysPerSec}
        simDaysRef={simDaysRef}
        displaySettings={displaySettings}
        zenMode={zenMode}
        phoneCardOpen={hasPhoneSheetShown}
        sidePanelWidthPx={sidePanelWidthPx}
        discoveryMode={discoveryMode}
        discoveryMatchIds={activeDiscoveryMatchIds}
        discoveryEsiMap={activeDiscoveryEsiMap}
        starClusterNodes={starClusterNodes}
        starClusterVisibleIds={visibleClusterStarIds}
        selectedClusterStarId={selectedClusterStarId}
        starClusterOptions={clusterLayerOptions}
        aimClusterStarSignal={aimClusterStarSignal}
        onSelectClusterStar={setSelectedClusterStarId}
        onJumpToSystem={(sysId) => handleFastTravel(sysId, null)}
        galaxyScaleMode={galaxyScaleMode}
        galaxyNodes={allGalaxyNodes}
        galaxyVisibleIds={visibleGalaxyIds}
        selectedGalaxyId={selectedGalaxyId}
        enteredGalaxyId={enteredGalaxyId}
        selectedInteriorObjectId={selectedInteriorObjectId}
        interiorObjectDeepMode={interiorObjectDeepMode}
        selectedLandmarkId={selectedLandmarkId}
        selectedMilkyWayStructureId={selectedMilkyWayStructureId}
        selectedBlackHoleId={selectedBlackHoleId}
        cosmicWebNodes={allCosmicWebNodes}
        cosmicWebVisibleIds={visibleCosmicWebIds}
        selectedCosmicWebId={selectedCosmicWebId}
        galaxyLayerOptions={galaxyLayerOptions}
        galaxyFocusSignal={galaxyFocusSignal}
        galaxyZoomCommand={galaxyZoomCommand}
        galaxyScreenPos={galaxyScreenPos}
        galaxyPositionMode={galaxyPositionMode}
        onChangeGalaxyScreenPos={handleChangeGalaxyScreenPos}
        onToggleGalaxyPositionMode={handleToggleGalaxyPositionMode}
        onGalaxyCameraDistanceChange={setGalaxyCameraDistance}
        onSelectGalaxy={handleSelectGalaxy}
        onEnterGalaxy={handleEnterGalaxy}
        onSelectInteriorObject={handleSelectInteriorObject}
        onSelectLandmark={handleSelectLandmark}
        onSelectMilkyWayStructure={handleSelectMilkyWayStructure}
        onSelectBlackHole={handleSelectBlackHole}
        onSelectCosmicWeb={handleSelectCosmicWeb}
        onChangeGalaxyScaleMode={handleChangeGalaxyScaleMode}
        onReturnToSolarSystem={handleReturnToSolarSystem}
        selectedBeltAsteroidId={selectedBeltAsteroid?.instanceId ?? null}
        beltAsteroidCloseUp={beltAsteroidCloseUp}
        beltAsteroidFocusSignal={beltAsteroidFocusSignal}
        onSelectBeltAsteroid={handleSelectBeltAsteroid}
        selectedVoyagerId={selectedVoyagerId}
        voyagerFocusSignal={voyagerFocusSignal}
        onSelectVoyager={setSelectedVoyagerId}
        selectedNasaSpacecraftId={selectedNasaSpacecraftId}
        craftChaseViewEnabled={craftChaseViewEnabled}
        realSizeSpacecraftId={realSizeSpacecraftId}
        nasaSpacecraftFocusSignal={nasaSpacecraftFocusSignal}
        spacecraftRestoreSignal={spacecraftRestoreSignal}
        fastForwardActive={Boolean(activeFastForward)}
        onSelectNasaSpacecraft={handleSelectNasaSpacecraft}
        onSpacecraftDisplaySlowedChange={handleSpacecraftDisplaySlowedChange}
        customSmallBodies={customSmallBodies}
        customBodyDraftPreview={customBodiesOpen ? customBodyDraftPreview : null}
        selectedCustomBodyId={selectedCustomBodyId}
        customBodyFocusSignal={customBodyFocusSignal}
        onSelectCustomBody={handleSelectAndFocusCustomBody}
        cameraViewMode={cameraViewMode}
        orbitSnap={orbitSnap}
        cameraViewSignal={cameraViewSignal}
        overviewSignal={overviewSignal}
        focusSignal={focusSignal}
        onEclipseDilationChange={setEclipseDilatedSpeed}
        fastTravelSignal={fastTravelSignal}
        onCanvasGesture={isPhone ? onCanvasGesture : undefined}
        interstellarTravelRequest={interstellarTravelRequest}
        onCommitInterstellarSystem={handleCommitInterstellarSystem}
        resetTrailsSignal={resetTrailsSignal}
        captureScreenshotRef={screenshotCaptureRef}
        captureSnapshotDataUrlRef={snapshotDataUrlRef}
        toggleVrSessionRef={toggleVrSessionRef}
        toggleArSessionRef={toggleArSessionRef}
        onTelemetryUpdate={handleTelemetryUpdate}
        onParallaxUpdate={setParallaxTelemetry}
        onDopplerUpdate={setDopplerSummary}
        onWebXrStatusChange={setWebXrStatus}
        onFastTravelComplete={handleFastTravelComplete}
        highlightedInteriorLayerId={effectiveHighlightedInteriorLayerId}
        interiorJourneyStep={interiorJourneyStep}
        interiorJourneyDepthFrac={interiorJourneyDepthFrac}
        xrInfoCard={activeXrInfoCard}
        surfaceWalkBodyId={surfaceWalkBodyId}
        surfaceWalkCommandRef={surfaceWalkCommandRef}
        onSurfaceWalkTelemetry={setSurfaceWalkTelemetry}
        onExitSurfaceWalk={handleExitSurfaceWalk}
        onSurfaceWalkLoadError={handleSurfaceWalkLoadError}
        onXrInfoPanelAction={handleXrInfoPanelAction}
        onLagrangeThresholdEntries={handleLagrangeThresholdEntries}
        onOpenLagrangePotentialSurface={(pointId) => {
          setLagrangePotentialPointId(pointId);
          setScaleComparisonOpen(false);
          setLagrangePotentialOpen(true);
        }}
        onSetSurfaceMaterialSource={(source) =>
          setDisplaySettings((prev) => ({
            ...prev,
            surfaceMaterialSource: source,
            ...(source === 'albedo-map' ? { surfaceColorMode: 'true-color' } : {}),
          }))
        }
        onSetBodyMaterialOverride={(bodyId, source) =>
          setDisplaySettings((prev) => {
            const nextOverrides = { ...prev.bodyMaterialOverrides };
            if (source === null) {
              delete nextOverrides[bodyId];
            } else {
              nextOverrides[bodyId] = source;
            }
            return {
              ...prev,
              bodyMaterialOverrides: nextOverrides,
              ...(source === 'albedo-map' ? { surfaceColorMode: 'true-color' } : {}),
            };
          })
        }
        onClearBodyMaterialOverrides={() =>
          setDisplaySettings((prev) => ({
            ...prev,
            bodyMaterialOverrides: {},
          }))
        }
        onEffectiveTimeScaleChange={handleEffectiveTimeScaleChange}
        resonanceChainFilterMode={resonanceChainFilterMode}
        selectedResonanceChainLinkId={selectedResonanceChainLinkId}
        hoveredResonanceChainLinkId={hoveredResonanceChainLinkId}
        onSelectResonanceChainLink={setSelectedResonanceChainLinkId}
        onHoverResonanceChainLink={setHoveredResonanceChainLinkId}
        onXrMenuAction={handleXrMenuAction}
      />

      {/* WebXR AR DOM Overlay HUD (active during immersive-ar passthrough) */}
      <div
        id="webxr-ar-dom-overlay"
        className={
          webXrStatus.isPresenting && webXrStatus.activeMode === 'ar'
            ? 'fixed inset-x-0 top-[max(1rem,env(safe-area-inset-top))] z-50 flex justify-center px-4 pointer-events-none'
            : 'hidden'
        }
      >
        <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-cyan-500/45 bg-[#0a0f1c]/92 px-3.5 py-2 shadow-2xl">
          <span className="text-xs font-medium text-cyan-200 whitespace-nowrap">
            AR ·{' '}
            {displaySettings.galaxyView
              ? galaxyScaleMode === 'milky-way'
                ? 'Milky Way (105.7 kly)'
                : galaxyScaleMode === 'cosmic-web'
                  ? 'Laniakea & Cosmic Web'
                  : `All ${allGalaxyNodes.length} Galaxies (140 Mly)`
              : focusedBodyId
                ? activeSystem.planets.find((p) => p.id === focusedBodyId)?.name ??
                  activeSystem.star.name
                : activeSystem.shortLabel}
          </span>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="flex items-center gap-1 min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          {(focusedBodyId !== null || focusedParallaxStarId !== null) && (
            <button
              type="button"
              onClick={handleResetOverview}
              className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Overview
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleArMode}
            className="flex items-center gap-1 min-h-[34px] rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/30 cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit AR</span>
          </button>
        </div>
      </div>

      {/* Top Navigation, System Switcher Ribbon & Breadcrumb Bar (measured together for --hud-top) */}
      {!surfaceWalkBodyId && (() => {
        const isWideHeaderRow = hudMetrics.viewportWidth >= 1420;
        const longestSystemLabel = allStarSystems.reduce(
          (longest, s) => (s.shortLabel.length > longest.length ? s.shortLabel : longest),
          "Barnard's Star"
        );
        const overviewRetrogradeCount =
          !focusedBodyId && !focusedMoonId
            ? activeSystem.planets.filter(
                (p) => liveTelemetry[p.id]?.apparentMotion?.state === 'retrograde'
              ).length
            : 0;
        const overviewChipVisibleNow =
          !isPhone && showTelemetryCard && !focusedBodyId && !focusedMoonId;
        const chipKeyNow = `${activeSystem.id}|${activeSystem.name}|${overviewRetrogradeCount}`;
        const topBarLayoutOptions = {
          hasPath: navigationHistory.entries.length >= 2,
          pathSteps: navigationHistory.entries.length,
          longestSystemLabel,
          measured: {
            ...topBarMeasured,
            overviewChipVisible: overviewChipVisibleNow,
          },
        };
        const topBarLayout = computeTopBarLayout(
          hudMetrics.viewportWidth,
          topBarLayoutOptions
        );
        topBarLiveContextRef.current = {
          overviewChipVisible: overviewChipVisibleNow,
          chipKey: chipKeyNow,
          trailKey: navigationTrailSignature,
          quickMode: topBarLayout.quickButtonsMode,
          chipMode: topBarLayout.overviewChipMode,
          pathMode: topBarLayout.pathMode,
        };
        const soundscapeAudibleForRow1 =
          soundscapeSettings.enabled &&
          countActiveSoundscapeLayers(soundscapeSettings) > 0 &&
          soundscapeSettings.masterVolume > 0;
        const row1Layout = computeRow1Layout({
          rowWidthPx: topRow1Width,
          isWideDesktop: isWideHeaderRow,
          isPhone,
          hasInstallButton: hasHeaderInstallButton,
          activeToolsCount,
          zenMode,
          soundscapeAudible: soundscapeAudibleForRow1,
          screenshotSaved,
          isCoarsePointer,
        });
        const movedRow1Set = new Set(row1Layout.movedToToolsIds);
        const phoneTopUtilitySet = new Set(
          isPhone ? getPhoneTopRowUtilityIds(hudMetrics.viewportWidth, isPhoneLandscape) : []
        );

        const navSolarSystem =
          allStarSystems.find((s) => s.id === 'solar') ?? STAR_SYSTEMS[0];
        const navIsSolarSelected =
          navSolarSystem.id === activeSystem.id &&
          !displaySettings.galaxyView &&
          !celestialVoyageActive &&
          !(displaySettings.showVoyagerTrajectories && !focusedBodyId);
        const navSolarSpectralCode = extractStarSpectralCode(navSolarSystem);
        const navDiscoveryMatchCounts = new Map<string, number>();
        for (const item of discoveryCatalog.systemSummaries) {
          navDiscoveryMatchCounts.set(item.system.id, item.matchingCount);
        }
        const navMoreSystems = getMoreSystemsList(
          systemSearchQuery.trim().length > 0 ? filteredStarSystems : allStarSystems
        );
        const navIsActiveInMoreMenu =
          activeSystem.id !== 'solar' &&
          !displaySettings.galaxyView &&
          !celestialVoyageActive;
        const navImportedIdSet = new Set(importedSystems.map((s) => s.id));
        const sharedSystemsOverflowActions: TopBarOverflowItem[] = [
          {
            id: 'galaxy',
            label: 'Galaxy',
            title: withKey('Expand to Milky Way Galaxy & Neighboring Galaxies', 'Shift+\\'),
            active: displaySettings.galaxyView && !celestialVoyageActive,
            activeClass: 'bg-violet-500/25 text-violet-100 border border-violet-400/70',
            icon: (
              <Orbit className="w-3.5 h-3.5 text-violet-300 shrink-0" aria-hidden="true" />
            ),
            onSelect: () => {
              setCelestialVoyageActive(false);
              handleToggleGalaxyView();
            },
          },
          {
            id: 'solar',
            label: navSolarSystem.shortLabel,
            title: `${navSolarSystem.name} · ${navSolarSystem.star.spectralOrClass}`,
            active: navIsSolarSelected,
            badge: navSolarSpectralCode,
            onSelect: () => {
              setCelestialVoyageActive(false);
              handleSelectSystem(navSolarSystem.id);
            },
          },
          {
            id: 'voyager',
            label: 'Voyager 1 & 2',
            title: 'Live NASA/JPL Voyager 1 & 2 Interstellar Trajectories & Telemetry',
            active: displaySettings.showVoyagerTrajectories && !celestialVoyageActive,
            activeClass: 'bg-amber-500/22 text-amber-100 border border-amber-400/65',
            icon: (
              <Rocket className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            ),
            onSelect: () => {
              setCelestialVoyageActive(false);
              handleToggleVoyagerTracker();
            },
          },
          {
            id: 'voyage',
            label: 'A Celestial Voyage',
            title:
              'Start a guided journey from Earth across the Milky Way and neighboring galaxies',
            active: celestialVoyageActive,
            activeClass: 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/75',
            icon: (
              <Compass className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
            ),
            onSelect: handleToggleCelestialVoyage,
          },
          {
            id: 'archive',
            label: 'Archive',
            title:
              'Search and import any confirmed planetary system from the live NASA Exoplanet Archive (TAP)',
            icon: (
              <Plus className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
            ),
            onSelect: () => setExoplanetArchiveOpen(true),
          },
        ];
        const overviewChipOverflowAction: TopBarOverflowItem | null =
          showTelemetryCard && !focusedBodyId && !focusedMoonId
            ? {
                id: 'system-overview',
                label:
                  overviewRetrogradeCount > 0
                    ? `${activeSystem.name} · ${overviewRetrogradeCount} retro`
                    : activeSystem.name,
                title: `Open ${activeSystem.name} overview card`,
                active: overviewChipExpanded,
                onSelect: () => {
                  setOverviewChipExpanded(true);
                  try {
                    window.sessionStorage.setItem('celestial-orrery-overview-chip-expanded', 'true');
                  } catch {
                    // Ignore sessionStorage restrictions
                  }
                },
              }
            : null;
        const desktopSystemsOverflowActions = filterDesktopSystemsMenuActions(
          sharedSystemsOverflowActions,
          hudMetrics.viewportWidth,
          overviewChipOverflowAction,
          topBarLayoutOptions
        );
        const desktopCurrentSystemLabel = celestialVoyageActive
          ? 'Voyage'
          : displaySettings.galaxyView
            ? 'Galaxy'
            : displaySettings.showVoyagerTrajectories && !focusedBodyId
              ? 'Voyager'
              : activeSystem.shortLabel;
        const desktopSystemsTriggerLabel = `Systems: ${desktopCurrentSystemLabel}`;

        const showPhoneShareRows = isPhone && !isPhoneLandscape;
        const showUtilitiesInTools =
          isPhone || topBarLayout.topRowUtilitiesMode === 'tools';

        // Top of the menu: inside Quick actions on iPad and desktop, above Systems on phones
        const renderHelpRows = () => (
          <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setWalkthroughWanted(true);
                  setToolsMenuOpen(false);
                }}
                className="hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                  <span>Replay walkthrough</span>
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setGuideOpen(true);
                  setToolsMenuOpen(false);
                }}
                className="hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span>User guide</span>
                </span>
              </button>
          </>
        );

        const renderQuickActionsItems = () => (
          <>
            {showUtilitiesInTools && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleExportScreenshot();
                    setToolsMenuOpen(false);
                  }}
                  title={withKey('Export PNG screenshot', 'S')}
                  className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    screenshotSaved
                      ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/50'
                      : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {screenshotSaved ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <Camera className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    )}
                    <span>{screenshotSaved ? 'Saved' : 'Screenshot'}</span>
                  </span>
                  {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">S</span>}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleShareButton();
                    setToolsMenuOpen(false);
                  }}
                  title="Share current view via scannable QR code (QR)"
                  className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    shareQrOpen
                      ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                      : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <QrCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span>Share QR</span>
                  </span>
                  <span className="font-mono-tabular text-caption-2 text-slate-400">QR</span>
                </button>

                <Suspense fallback={null}>
                  <VoiceCommandControl
                    variant="menu"
                    onExecuteAction={handleExecuteVoiceCommand}
                    onMenuTap={openVoiceFromMenu}
                  />
                </Suspense>
              </>
            )}

            <Suspense fallback={null}>
              <SoundscapeControl
                variant="menu"
                settings={soundscapeSettings}
                focusedBodyId={focusedBodyId}
                focusedMoonId={focusedMoonId}
                onToggleMaster={handleToggleSoundscapeMaster}
                onChangeVolume={handleChangeSoundscapeVolume}
                onToggleLayer={handleToggleSoundscapeLayer}
                onEnableAllLayers={handleEnableAllSoundscapeLayers}
                onMuteAll={handleMuteSoundscape}
              />
            </Suspense>

            {renderHelpRows()}

            <PWAInstallButton
              variant="menu"
              onAfterAction={() => setToolsMenuOpen(false)}
            />
          </>
        );

        return (
      <>
      {isPhone && !zenMode && (
        <button
          type="button"
          data-testid="phone-top-folded-capsule"
          data-controls-folded={controlsFolded ? 'true' : 'false'}
          aria-hidden={!controlsFolded || undefined}
          inert={!controlsFolded ? true : undefined}
          aria-label={`${phoneFoldBreadcrumbLabel}. Tap to open Menu and show controls`}
          onClick={() => {
            unfoldControlsNow();
            setPhoneEventsOpen(false);
            setToolsMenuOpen(true);
          }}
          style={{
            top: 'max(6px, env(safe-area-inset-top, 0px))',
          }}
          className={`controls-fold-capsule-top fixed left-1/2 -translate-x-1/2 z-[31] inline-flex items-center gap-1.5 h-[44px] min-h-[44px] min-w-[44px] max-w-[calc(100vw-24px)] px-4 rounded-full border border-slate-700/90 glass-panel hud-sheet-backing text-xs font-semibold text-white hover:text-cyan-200 shadow-xl whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
            controlsFolded ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <span className="truncate">{phoneFoldBreadcrumbLabel}</span>
          <ChevronDown className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
        </button>
      )}
      <div
        ref={topBarsRef}
        onFocusCapture={isPhone ? onControlsFocusCapture : undefined}
        style={{
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
        }}
        className="pointer-events-none fixed top-0 left-0 right-0 z-30 flex flex-col"
      >
      <header
        ref={topHeaderRef}
        data-label-keepout="true"
        data-testid={isPhone ? 'phone-top-row' : 'desktop-one-row-top-bar'}
        data-controls-folded={isPhone ? (controlsFolded ? 'true' : 'false') : undefined}
        aria-hidden={isPhone && controlsFolded ? true : undefined}
        inert={isPhone && controlsFolded ? true : undefined}
        className={`pointer-events-none relative z-30 w-full flex flex-col hud-mount-top ${
          isPhone
            ? 'controls-fold-row-top h-[calc(44px+env(safe-area-inset-top))] justify-center px-2 py-0 pt-[env(safe-area-inset-top)] border-b border-slate-800/80 bg-[#070b14]/92'
            : 'gap-1.5 px-3 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5 sm:py-2 sm:pt-[max(0.5rem,env(safe-area-inset-top))]'
        }`}
      >
        {/* Expandable search field — replaces row 1 cleanly on phones and on iPad portrait icon mode */}
        {searchSheet.foldedBar}
        {phoneSearchOpen && !zenMode && (
          <div
            ref={phoneSearchBoxRef}
            {...searchSheet.rootProps}
            style={searchSheet.folded ? searchSheet.style : undefined}
            className={`${
              isPhone ? 'sm:hidden phone:flex!' : 'flex'
            } pointer-events-auto items-center gap-2 min-h-[44px] w-full px-2.5 py-1 rounded-lg border border-cyan-400/65 bg-[#0a0f1c]/98 shadow-xl`}
          >
            <Search className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
            <input
              ref={phoneSearchInputRef}
              type="text"
              role="combobox"
              aria-expanded={searchDropdownOpen && systemSearchQuery.trim().length > 0}
              aria-controls="celestial-search-results"
              aria-autocomplete="list"
              value={systemSearchQuery}
              onFocus={() => setSearchDropdownOpen(true)}
              onChange={(e) => {
                setSystemSearchQuery(e.target.value);
                setSearchDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setSearchDropdownOpen(false);
                  setPhoneSearchOpen(false);
                } else if (e.key === 'ArrowDown' && celestialSearchResults.length > 0) {
                  e.preventDefault();
                  setSearchDropdownOpen(true);
                  setSearchActiveIndex((idx) => (idx + 1) % celestialSearchResults.length);
                } else if (e.key === 'ArrowUp' && celestialSearchResults.length > 0) {
                  e.preventDefault();
                  setSearchDropdownOpen(true);
                  setSearchActiveIndex(
                    (idx) => (idx - 1 + celestialSearchResults.length) % celestialSearchResults.length
                  );
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const targetItem =
                    celestialSearchResults[searchActiveIndex] ?? celestialSearchResults[0];
                  if (targetItem) {
                    handleSelectCelestialSearchItem(targetItem);
                    setPhoneSearchOpen(false);
                  } else if (filteredStarSystems.length > 0) {
                    handleSelectSystem(filteredStarSystems[0].id);
                    setSearchDropdownOpen(false);
                    setPhoneSearchOpen(false);
                  }
                }
              }}
              autoComplete="off"
              spellCheck={false}
              placeholder="Search worlds, Hubble…"
              aria-label="Search planets, moons, NASA spacecraft like Hubble, star systems, and galaxies"
              className="bg-transparent text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none min-w-0 flex-1"
            />
            {systemSearchQuery.trim().length > 0 && (
              <span
                aria-live="polite"
                className="font-mono-tabular text-[11px] text-cyan-300 shrink-0 select-none"
              >
                {celestialSearchResults.length}
              </span>
            )}
            {searchSheet.foldButton}
            <button
              type="button"
              onClick={() => {
                setSearchDropdownOpen(false);
                setPhoneSearchOpen(false);
              }}
              aria-label="Close search"
              className="hud-touch-target inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-md text-slate-300 hover:text-white hover:bg-slate-800/80 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Unified Top Row (single row on iPad & desktop; Row 1 on phone) */}
        <div
          ref={topRow1Ref}
          className={`${
            searchFieldShown ? (isPhone ? 'hidden sm:flex' : 'hidden') : 'flex'
          } ${
            searchFieldShown ? 'phone:hidden!' : ''
          } @container flex items-center justify-between gap-1.5 sm:gap-2 min-w-0 w-full`}
        >
          {/* Slot 1: Brand Wordmark */}
          <div
            ref={topBrandRef}
            className="pointer-events-auto flex items-center shrink-0"
          >
            <button
              type="button"
              onClick={handleResetOverview}
              aria-label={isPhone ? 'Celestial Orrery' : brandLabel.ariaLabel}
              title={isPhone ? 'Celestial Orrery' : brandLabel.ariaLabel}
              className={`hud-touch-target font-display font-semibold tracking-[-0.01em] text-white hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer hud-btn-interactive ${
                isPhone ? 'min-h-[44px] text-[13px] px-1' : 'text-[13px] sm:text-[19px] sm:mr-2.5'
              }`}
            >
              {isPhone ? 'Orrery' : brandLabel.text}
            </button>
          </div>

          {/* iPad & Desktop inline slots: Search -> Systems dropdown -> inline Path */}
          {!isPhone && !zenMode && (
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
              <div ref={topSearchWrapRef} className="shrink-0">
              {topBarLayout.searchMode === 'icon' ? (
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setPhoneSearchOpen(true);
                    setSearchDropdownOpen(true);
                  }}
                  aria-label="Open search"
                  title="Search planets, moons, spacecraft, star systems, or galaxies"
                  className="hud-touch-target inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-800/90 bg-[#0a0f1c]/95 text-slate-200 hover:text-white hover:border-cyan-500/45 transition-colors cursor-pointer shrink-0"
                >
                  <Search className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
                </button>
              ) : (
                <div
                  ref={searchBoxRef}
                  className="hud-touch-target flex items-center gap-1.5 px-2.5 py-1 min-h-[44px] sm:min-h-[36px] rounded-lg border border-slate-800/90 bg-[#0a0f1c]/95 focus-within:border-cyan-400/65 focus-within:ring-1 focus-within:ring-cyan-400/25 w-[144px] xl:w-[184px] 2xl:w-[224px] shrink-0 transition-colors"
                >
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <input
                    type="text"
                    role="combobox"
                    aria-expanded={searchDropdownOpen && systemSearchQuery.trim().length > 0}
                    aria-controls="celestial-search-results"
                    aria-autocomplete="list"
                    value={systemSearchQuery}
                    onFocus={() => setSearchDropdownOpen(true)}
                    onChange={(e) => {
                      setSystemSearchQuery(e.target.value);
                      setSearchDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        if (searchDropdownOpen) {
                          setSearchDropdownOpen(false);
                        } else if (systemSearchQuery) {
                          setSystemSearchQuery('');
                        } else {
                          e.currentTarget.blur();
                        }
                      } else if (e.key === 'ArrowDown' && celestialSearchResults.length > 0) {
                        e.preventDefault();
                        setSearchDropdownOpen(true);
                        setSearchActiveIndex((idx) => (idx + 1) % celestialSearchResults.length);
                      } else if (e.key === 'ArrowUp' && celestialSearchResults.length > 0) {
                        e.preventDefault();
                        setSearchDropdownOpen(true);
                        setSearchActiveIndex(
                          (idx) =>
                            (idx - 1 + celestialSearchResults.length) %
                            celestialSearchResults.length
                        );
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        const targetItem =
                          celestialSearchResults[searchActiveIndex] ?? celestialSearchResults[0];
                        if (targetItem) {
                          handleSelectCelestialSearchItem(targetItem);
                          e.currentTarget.blur();
                        } else if (filteredStarSystems.length > 0) {
                          handleSelectSystem(filteredStarSystems[0].id);
                          setSearchDropdownOpen(false);
                          e.currentTarget.blur();
                        }
                      }
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Search worlds, Hubble…"
                    aria-label="Search planets, moons, NASA spacecraft like Hubble, star systems, and galaxies"
                    title="Search planets, moons, Hubble & NASA spacecraft, star systems, or galaxies"
                    className="bg-transparent text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none min-w-0 flex-1"
                  />
                  {systemSearchQuery.trim().length > 0 && (
                    <>
                      <span
                        aria-live="polite"
                        className="font-mono-tabular text-caption-2 text-cyan-300 shrink-0 select-none"
                      >
                        {celestialSearchResults.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSystemSearchQuery('');
                          setSearchDropdownOpen(false);
                        }}
                        aria-label="Clear search query"
                        title="Clear search"
                        className="inline-flex items-center justify-center p-0.5 rounded text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              )}

              </div>

              <div ref={topSystemsWrapRef} className="shrink-0">
                <MoreSystemsDropdown
                  systems={navMoreSystems}
                  activeSystemId={activeSystem.id}
                  isActiveInMenu={navIsActiveInMoreMenu}
                  activeSystem={navIsActiveInMoreMenu ? activeSystem : null}
                  importedSystemIds={navImportedIdSet}
                  searchQuery={systemSearchQuery}
                  discoveryMode={discoveryMode}
                  discoveryMatchCounts={navDiscoveryMatchCounts}
                  overflowActions={desktopSystemsOverflowActions}
                  triggerLabelOverride={desktopSystemsTriggerLabel}
                  listboxId="desktop-systems-listbox"
                  compactTriggerClassName="hud-touch-target inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/95 text-[13px] font-medium text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  onOpenChange={setMoreSystemsMenuOpen}
                  onSelectSystem={(sysId) => {
                    setCelestialVoyageActive(false);
                    handleSelectSystem(sysId);
                  }}
                />
              </div>

              {topBarLayout.quickButtonsMode !== 'menu' && (
                <div
                  ref={topQuickButtonsRef}
                  data-testid="top-bar-quick-buttons"
                  className="flex items-center gap-1 shrink-0"
                >
                  <button
                    type="button"
                    aria-pressed={displaySettings.galaxyView && !celestialVoyageActive}
                    onClick={() => {
                      setCelestialVoyageActive(false);
                      handleToggleGalaxyView();
                    }}
                    title={withKey('Expand to Milky Way Galaxy & Neighboring Galaxies', 'Shift+\\')}
                    aria-label="Galaxy"
                    className={`hud-touch-target inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[36px] px-2 rounded-lg border text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60 ${
                      displaySettings.galaxyView && !celestialVoyageActive
                        ? 'bg-violet-500/25 text-violet-100 border-violet-400/70'
                        : 'text-violet-300/90 border-transparent hover:text-violet-100 hover:bg-violet-500/15 hover:border-violet-500/40'
                    }`}
                  >
                    <Orbit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {topBarLayout.quickButtonsMode === 'labeled' && <span>Galaxy</span>}
                  </button>

                  <button
                    type="button"
                    aria-pressed={displaySettings.showVoyagerTrajectories && !celestialVoyageActive}
                    onClick={() => {
                      setCelestialVoyageActive(false);
                      handleToggleVoyagerTracker();
                    }}
                    title="Live NASA/JPL Voyager 1 & 2 Interstellar Trajectories & Telemetry"
                    aria-label="Voyager 1 & 2"
                    className={`hud-touch-target inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[36px] px-2 rounded-lg border text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                      displaySettings.showVoyagerTrajectories && !celestialVoyageActive
                        ? 'bg-amber-500/22 text-amber-100 border-amber-400/65'
                        : 'text-amber-300/90 border-transparent hover:text-amber-100 hover:bg-amber-500/15 hover:border-amber-500/40'
                    }`}
                  >
                    <Rocket className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {topBarLayout.quickButtonsMode === 'labeled' && <span>Voyager 1 &amp; 2</span>}
                  </button>

                  <button
                    type="button"
                    aria-pressed={celestialVoyageActive}
                    onClick={handleToggleCelestialVoyage}
                    title="Start a guided journey from Earth across the Milky Way and neighboring galaxies"
                    aria-label="A Celestial Voyage"
                    className={`hud-touch-target inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[36px] px-2 rounded-lg border text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                      celestialVoyageActive
                        ? 'bg-cyan-500/25 text-cyan-100 border-cyan-400/75'
                        : 'text-cyan-300/90 border-transparent hover:text-cyan-100 hover:bg-cyan-500/15 hover:border-cyan-500/40'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {topBarLayout.quickButtonsMode === 'labeled' && <span>A Celestial Voyage</span>}
                  </button>
                </div>
              )}

              {showTelemetryCard &&
                !focusedBodyId &&
                !focusedMoonId &&
                topBarLayout.overviewChipMode !== 'menu' && (
                  <button
                    ref={overviewChipBtnRef}
                    type="button"
                    data-testid="system-overview-chip"
                    data-collapsed={overviewChipExpanded ? 'false' : 'true'}
                    aria-expanded={overviewChipExpanded}
                    aria-controls="system-overview-popover"
                    aria-label={
                      overviewChipExpanded
                        ? `Close ${activeSystem.name} overview`
                        : `Open ${activeSystem.name} overview`
                    }
                    onClick={handleToggleOverviewChipExpanded}
                    className={`hud-touch-target inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                      overviewChipExpanded
                        ? 'border-cyan-400/65 bg-cyan-500/18 text-white'
                        : 'border-slate-800/90 bg-[#0a0f1c]/95 hover:border-cyan-400/55 text-slate-300 hover:text-slate-100'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeSystem.star.swatchColor }}
                    />
                    <span className="font-display font-medium">{activeSystem.name}</span>
                    {topBarLayout.overviewChipMode === 'full' && overviewRetrogradeCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-caption-2 font-mono-tabular font-semibold uppercase tracking-wide text-rose-300">
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span>{overviewRetrogradeCount} retro</span>
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                        overviewChipExpanded ? 'rotate-180 text-cyan-300' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                )}

              {topBarLayout.topRowUtilitiesMode === 'icons' && (
                <div
                  ref={topUtilityIconsRef}
                  data-testid="top-bar-utility-icons"
                  className="flex items-center gap-1 shrink-0"
                >
                  <button
                    type="button"
                    onClick={handleExportScreenshot}
                    title={withKey('Screenshot', 'S')}
                    aria-label={screenshotSaved ? 'Screenshot saved' : withKey('Export PNG screenshot', 'S')}
                    className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] p-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                      screenshotSaved
                        ? 'border-emerald-400/65 bg-emerald-500/20 text-emerald-100'
                        : 'border-slate-800/90 bg-[#0a0f1c]/95 text-cyan-300 hover:text-cyan-100 hover:border-cyan-500/45'
                    }`}
                  >
                    {screenshotSaved ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <Camera className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleShareButton}
                    title="Share QR (QR)"
                    aria-label="Share current view via QR code (QR)"
                    className={`hud-touch-target inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] p-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                      shareQrOpen
                        ? 'border-cyan-400/65 bg-cyan-500/20 text-cyan-100'
                        : 'border-slate-800/90 bg-[#0a0f1c]/95 text-cyan-300 hover:text-cyan-100 hover:border-cyan-500/45'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
                  </button>

                  <Suspense fallback={<span aria-hidden="true" className="inline-block h-7 w-7 shrink-0" />}>
                    <VoiceCommandControl
                      compact
                      onExecuteAction={handleExecuteVoiceCommand}
                    />
                  </Suspense>
                </div>
              )}

              {navigationHistory.entries.length >= 2 && (
                <div ref={topPathWrapRef} className="min-w-0 shrink overflow-hidden">
                  <NavigationBreadcrumbBar
                    inline
                    maxVisibleSteps={topBarLayout.pathMaxSteps === 'all' ? undefined : topBarLayout.pathMaxSteps}
                    collapseEarlierIntoDropdown={topBarLayout.pathMode === 'collapsed-parent'}
                    history={navigationHistory}
                    onStepBack={handleHistoryBack}
                    onStepForward={handleHistoryForward}
                    onJumpToIndex={handleHistoryJumpToIndex}
                    onClearHistory={handleClearNavigationHistory}
                  />
                </div>
              )}
            </div>
          )}

          {/* Phone compact inline back + current step so top stays strictly 1 row both sideways & upright */}
          {isPhone && !zenMode && (() => {
            const currentEntry = navigationHistory.entries[navigationHistory.cursor];
            const backEnabled = canStepBack(navigationHistory);
            if (!currentEntry && !backEnabled) return null;
            // What the camera flew to, when it is not a place in the history
            const phoneTitleTarget =
                  showNasaCraftCard && activeNasaCraftAsset
                    ? activeNasaCraftAsset.shortLabel
                    : showBeltAsteroidCard
                      ? selectedBeltAsteroid?.name
                      : undefined;
            return (
              <div
                aria-label="Current location"
                className="pointer-events-auto flex items-center gap-0.5 min-w-0 flex-1 overflow-hidden px-1 h-[36px] rounded-lg border border-slate-800/80 bg-[#0a0f1c]/90"
              >
                <button
                  type="button"
                  onClick={handleHistoryBack}
                  disabled={!backEnabled}
                  aria-label="Navigate back to previous location"
                  title={
                    backEnabled
                      ? `Back to ${navigationHistory.entries[navigationHistory.cursor - 1]?.label ?? 'previous view'}`
                      : 'No previous location in history'
                  }
                  className={`hud-touch-target inline-flex items-center justify-center min-w-[32px] min-h-[36px] rounded-md shrink-0 transition-colors ${
                    backEnabled
                      ? 'text-slate-200 hover:text-white hover:bg-slate-800/80 cursor-pointer'
                      : 'text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                {currentEntry && (
                  <span className="text-[11px] font-medium text-cyan-200 whitespace-nowrap truncate min-w-0 leading-snug">
                    {phoneTitleTarget ?? currentEntry.label}
                  </span>
                )}
              </div>
            );
          })()}

          {/* Zone 3: Right actions (Phone Search/Systems + optional overflow; iPad/Desktop Tools & Hide HUD only) */}
          <div
            ref={topRightZoneRef}
            className="pointer-events-auto relative flex items-center gap-1 sm:gap-1.5 shrink-0"
          >
            <div
              aria-hidden={zenMode}
              className={`flex items-center gap-1 sm:gap-1.5 shrink-0 zen-hud-layer ${
                zenMode ? 'zen-hud-hidden zen-hud-offset-top' : 'zen-hud-visible'
              }`}
            >
              {/* Phone Search Icon Button (< 640 px) */}
              {isPhone && (
              <button
                type="button"
                onClick={() => {
                  setToolsMenuOpen(false);
                  setPhoneEventsOpen(false);
                  setPhoneSearchOpen(true);
                  setSearchDropdownOpen(true);
                  unfoldPhoneSheet('search');
                }}
                aria-label="Open search"
                title="Search planets, moons, spacecraft, star systems, or galaxies"
                className="sm:hidden phone:inline-flex! hud-touch-target inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-800/90 bg-[#0a0f1c]/95 text-slate-200 hover:text-white hover:border-cyan-500/45 transition-colors cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
              </button>
              )}

              {/* Phone sideways utility icons shown only when there is room (also always inside Menu) */}
              {isPhone && phoneTopUtilitySet.has('screenshot') && (
              <button
                type="button"
                data-testid="phone-top-screenshot"
                onClick={handleExportScreenshot}
                title={withKey('Export PNG screenshot', 'S')}
                aria-label={screenshotSaved ? 'Screenshot saved' : 'Export PNG screenshot'}
                className={`hud-touch-target inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                  screenshotSaved
                    ? 'border-emerald-400/65 bg-emerald-500/20 text-emerald-100'
                    : 'border-slate-800/90 bg-[#0a0f1c]/95 text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/45'
                }`}
              >
                {screenshotSaved ? (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <Camera className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
                )}
              </button>
              )}

              {isPhone && phoneTopUtilitySet.has('shareQr') && (
              <button
                type="button"
                data-testid="phone-top-share-qr"
                onClick={() => setShareQrOpen(true)}
                title="Share current view via scannable QR code"
                aria-label="Share current view via QR code"
                className={`hud-touch-target inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                  shareQrOpen
                    ? 'border-cyan-400/65 bg-cyan-500/20 text-cyan-100'
                    : 'border-slate-800/90 bg-[#0a0f1c]/95 text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/45'
                }`}
              >
                <QrCode className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
              </button>
              )}

              {isPhone && phoneTopUtilitySet.has('voice') && (
              <Suspense fallback={null}>
                <VoiceCommandControl
                  compact
                  onExecuteAction={handleExecuteVoiceCommand}
                />
              </Suspense>
              )}

              {isPhone && phoneTopUtilitySet.has('shareQr') && (
              <button
                type="button"
                data-testid="phone-top-share"
                onClick={handleShareButton}
                title="Share"
                aria-label="Share"
                className="hud-touch-target inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-slate-800/90 bg-[#0a0f1c]/95 text-cyan-300 hover:text-cyan-200 hover:border-cyan-500/45 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
              >
                <Share className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
              </button>
              )}

              {/* Phone Menu / Desktop Observatory Tools Dropdown Trigger */}
              <button
                ref={toolsBtnRef}
                type="button"
                data-testid={isPhone ? 'phone-menu-button' : undefined}
                data-menu-button
                aria-expanded={toolsMenuOpen}
                aria-haspopup="menu"
                aria-label={isPhone ? 'Menu' : undefined}
                onClick={() => {
                  if (unfoldPhoneSheet('menu')) return;
                  setPhoneEventsOpen(false);
                  setToolsMenuOpen((o) => !o);
                }}
                title={
                  isPhone
                    ? 'Systems, tools, charts, Discovery Mode, and export options'
                    : 'Analysis tools, charts, Discovery Mode, and export options'
                }
                className={`hud-touch-target flex items-center gap-1.5 ${
                  isPhone ? 'min-h-[44px] px-2.5' : 'px-2.5 py-1.5'
                } rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 hud-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
                  toolsMenuOpen || activeToolsCount > 0
                    ? 'border-cyan-400/60 bg-cyan-500/18 text-cyan-100'
                    : 'border-slate-800/90 bg-[#0a0f1c]/95 text-slate-200 hover:text-white hover:border-slate-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{isPhone ? 'Menu' : 'Tools'}</span>
                {activeToolsCount > 0 && (
                  <span className="font-mono-tabular text-[11px] text-cyan-300">
                    · {activeToolsCount}
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform shrink-0 ${
                    toolsMenuOpen ? 'rotate-180 text-cyan-300' : ''
                  }`}
                />
              </button>
            </div>

            {!isPhone && (
              <button
                type="button"
                onClick={() => setZenMode((z) => !z)}
                title={withKey(zenMode ? 'Show HUD' : 'Hide HUD for clean view', 'H')}
                aria-label={zenMode ? 'Show HUD' : 'Hide HUD'}
                className="hud-touch-target flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border border-slate-800/90 bg-[#0a0f1c]/95 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 hud-btn-interactive"
              >
                {zenMode ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="hidden sm:inline">Show HUD</span>
                  </>
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </button>
            )}

            {/* Observatory Tools / Phone Merged Menu Popover */}
            {menuSheet.foldedBar}
            {toolsMenuOpen && !zenMode && (
              <div
                ref={toolsMenuRef}
                {...menuSheet.rootProps}
                style={{ ...(isPhone ? { maxHeight: PHONE_MENU_MAX_HEIGHT } : {}), ...menuSheet.style }}
                role="menu"
                data-testid={isPhone ? 'phone-merged-menu' : undefined}
                data-label-keepout={isPhone ? 'true' : undefined}
                aria-label={isPhone ? 'Systems, tools, and utilities' : 'Observatory tools and utilities'}
                className={`absolute right-0 top-full mt-1.5 w-[min(312px,calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] sm:w-[320px] max-w-[calc(100vw-1.5rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] max-h-[calc(100dvh-var(--hud-top,44px)-var(--hud-bottom,44px)-0.75rem)] sm:max-h-[calc(100dvh-var(--hud-top,90px)-var(--hud-bottom,44px)-1rem)] overscroll-contain hud-menu-scroll overflow-y-auto orrery-scroll rounded-xl border border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl z-50 hud-popover-enter ${
                  isPhone ? 'hud-sheet-backing' : ''
                }`}
              >
                <PhoneSheetParents.Provider value={MENU_SHEET_PARENTS}>
                {isPhone && (
                  <div
                    data-sheet-header
                    className="sticky top-0 z-10 flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/90 bg-[#0a0f1c]"
                  >
                    <span className="font-display text-xs font-semibold text-white">Menu</span>
                    {menuSheet.foldButton}
                    <button
                      type="button"
                      onClick={() => setToolsMenuOpen(false)}
                      aria-label="Close Menu"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 cursor-pointer touch-manipulation shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
                {showPhoneShareRows && (
                  <PhoneShareMenuItems
                    onScreenshot={() => {
                      handleExportScreenshot();
                      setToolsMenuOpen(false);
                    }}
                    screenshotSaved={screenshotSaved}
                    onShowQr={() => {
                      setShareQrOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    voice={
                      <Suspense fallback={null}>
                        <VoiceCommandControl
                          variant="menu"
                          onExecuteAction={handleExecuteVoiceCommand}
                          onMenuTap={openVoiceFromMenu}
                        />
                      </Suspense>
                    }
                    onShare={() => {
                      handleShareButton();
                      setToolsMenuOpen(false);
                    }}
                  />
                )}

                {isPhone && (
                  <div className="p-2.5 border-b border-slate-800/90 bg-[#070b14] space-y-1">{renderHelpRows()}</div>
                )}

                {/* Phone Systems section (merged from standalone Systems button) */}
                {isPhone && (
                  <div
                    data-testid="phone-menu-systems-section"
                    className="p-2.5 border-b border-slate-800/90 bg-[#070b14] space-y-1"
                  >
                    <div className="hud-menu-label">
                      Systems
                    </div>
                    {sharedSystemsOverflowActions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          item.onSelect();
                          setToolsMenuOpen(false);
                        }}
                        title={item.title}
                        className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                          item.active
                            ? item.activeClass ?? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                            : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {item.icon}
                          <span className="sm:truncate text-left">{item.label}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {item.badge && (
                            <span className="font-mono-tabular text-caption-2 text-slate-400">
                              {item.badge}
                            </span>
                          )}
                          {item.active && (
                            <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                          )}
                        </span>
                      </button>
                    ))}
                    {navMoreSystems.length > 0 && (
                      <div className="pt-1 mt-1 border-t border-slate-800/80 space-y-0.5">
                        {navMoreSystems.map((sys) => {
                          const isCurrent =
                            sys.id === activeSystem.id &&
                            !displaySettings.galaxyView &&
                            !celestialVoyageActive;
                          const matchCount = navDiscoveryMatchCounts.get(sys.id) ?? 0;
                          const spectral = extractStarSpectralCode(sys);
                          return (
                            <button
                              key={sys.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setCelestialVoyageActive(false);
                                handleSelectSystem(sys.id);
                                setToolsMenuOpen(false);
                              }}
                              title={`${sys.name} · ${sys.star.spectralOrClass}`}
                              className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                                  : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                              }`}
                            >
                              <span className="sm:truncate text-left">{sys.shortLabel}</span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                {discoveryMode && matchCount > 0 && (
                                  <span className="font-mono-tabular text-[11px] text-amber-300">
                                    {matchCount}
                                  </span>
                                )}
                                {spectral && (
                                  <span className="font-mono-tabular text-caption-2 text-slate-400">
                                    {spectral}
                                  </span>
                                )}
                                {isCurrent && (
                                  <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Quick actions (iPad & desktop top bar utilities moved into Tools menu) */}
                {!isPhone && (
                  <div className="p-2.5 border-b border-slate-800/90 bg-[#070b14] space-y-1">
                    <div className="px-1.5 pb-0.5 text-[11px] font-medium text-slate-400">
                      Quick actions
                    </div>
                    {renderQuickActionsItems()}
                  </div>
                )}

                {/* Simulation Epoch Picker */}
                <div className="px-3 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
                  <label
                    htmlFor="epoch-date-picker"
                    className="flex items-center justify-between gap-2 text-xs text-slate-300"
                  >
                    <span className="text-slate-400 font-medium">Epoch</span>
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
                      onBlur={() => setIsEditingDate(false)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                      }}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setDraftDate(nextVal);
                        handleJumpToDate(nextVal);
                      }}
                      className="orrery-date-input bg-slate-900 border border-slate-700/90 rounded px-2 py-1 font-mono-tabular font-medium text-slate-100 text-xs focus:outline-none focus:border-teal-400/70 cursor-pointer"
                    />
                  </label>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-caption-2">
                    <span className={usingHorizonsPositions ? 'text-teal-300' : 'text-slate-400'}>
                      {usingHorizonsPositions
                        ? 'Positions: NASA JPL Horizons'
                        : 'Positions: orbit model'}
                    </span>
                    {activeSystem.id === 'solar' && (
                      <span className="font-mono-tabular text-caption-2 text-slate-400">
                        {horizonsRangeLabel}
                      </span>
                    )}
                  </div>
                </div>

                {/* Section 1: Science & Analysis */}
                <div className="p-2.5 border-b border-slate-800/80 space-y-1.5">
                  <div className="hud-menu-label">
                    Analysis &amp; Visualizations
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={discoveryMode}
                      onClick={() => {
                        handleToggleDiscoveryMode();
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        discoveryMode
                          ? 'border-emerald-400/65 bg-emerald-500/20 text-emerald-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-emerald-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Radar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="sm:truncate text-left">Discovery</span>
                      </span>
                      {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">/</span>}
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={scaleComparisonOpen}
                      onClick={() => {
                        setLagrangePotentialOpen(false);
                        setScaleComparisonOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        scaleComparisonOpen
                          ? 'border-sky-400/65 bg-sky-500/22 text-sky-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-sky-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Ruler className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span className="sm:truncate text-left">Scale</span>
                      </span>
                      {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">=</span>}
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={lagrangePotentialOpen}
                      onClick={() => {
                        setScaleComparisonOpen(false);
                        setLagrangePotentialOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        lagrangePotentialOpen
                          ? 'border-emerald-400/65 bg-emerald-500/22 text-emerald-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-emerald-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Mountain className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="sm:truncate text-left">Potential Well</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={lightCurveOpen}
                      onClick={() => {
                        setLightCurveOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        lightCurveOpen
                          ? 'border-cyan-400/65 bg-cyan-500/22 text-cyan-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-cyan-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="sm:truncate text-left">Light Curve</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={surfaceViewerOpen}
                      onClick={() => {
                        setSurfaceViewerOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        surfaceViewerOpen
                          ? 'border-cyan-400/65 bg-cyan-500/22 text-cyan-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-cyan-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Mountain className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="sm:truncate text-left">Surface 3D</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={hzChartOpen}
                      onClick={() => {
                        setHzChartOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        hzChartOpen
                          ? 'border-emerald-400/65 bg-emerald-500/22 text-emerald-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-emerald-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <BarChart3 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="sm:truncate text-left">HZ Chart</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        handleOpenBlackHolesView();
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        displaySettings.galaxyView && selectedBlackHoleId
                          ? 'border-amber-400/65 bg-amber-500/20 text-amber-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-amber-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <CircleDot className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="sm:truncate text-left">Black Holes</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setComparisonOpen(true);
                        setToolsMenuOpen(false);
                      }}
                      className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-medium text-cyan-200 hover:border-cyan-500/45 hover:text-white transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="sm:truncate text-left">Compare</span>
                      </span>
                      {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">C</span>}
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={displaySettings.showDopplerShift}
                      onClick={() => {
                        handleToggleDisplaySetting('showDopplerShift');
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        displaySettings.showDopplerShift
                          ? 'border-sky-400/65 bg-sky-500/20 text-sky-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-sky-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Waves className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span className="sm:truncate text-left">Doppler Shift</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={fastForwardOpen || Boolean(activeFastForward)}
                      onClick={() => {
                        setFastForwardOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        fastForwardOpen || activeFastForward
                          ? 'border-cyan-400/65 bg-cyan-500/22 text-cyan-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-cyan-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <FastForward className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="sm:truncate text-left">Fast Forward</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={customBodiesOpen}
                      onClick={() => {
                        setCustomBodiesOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`sm:col-span-2 flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        customBodiesOpen || activeSystemCustomBodyCount > 0
                          ? 'border-cyan-400/65 bg-cyan-500/22 text-cyan-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-cyan-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Orbit className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="sm:truncate text-left">Custom Asteroids &amp; Comets</span>
                      </span>
                      <span className="font-mono-tabular text-caption-2 text-cyan-300/90 shrink-0">
                        {activeSystemCustomBodyCount > 0
                          ? `${activeSystemCustomBodyCount} active`
                          : 'Keplerian'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={closeApproachesOpen}
                      onClick={() => {
                        setCloseApproachesOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`sm:col-span-2 flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        closeApproachesOpen
                          ? 'border-teal-400/65 bg-teal-500/20 text-teal-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-teal-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Radar className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                        <span className="sm:truncate text-left">Earth Close Approaches</span>
                      </span>
                      <span className="font-mono-tabular text-caption-2 text-teal-300/90 shrink-0">
                        NASA CNEOS
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={liveEclipsePanelOpen}
                      onClick={() => {
                        setLiveEclipsePanelOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`sm:col-span-2 flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        liveEclipsePanelOpen
                          ? 'border-amber-400/65 bg-amber-500/20 text-amber-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-amber-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Eclipse className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="sm:truncate text-left">Live Eclipse Data</span>
                      </span>
                      <span className="font-mono-tabular text-caption-2 text-amber-300/90 shrink-0">
                        {activeEclipses.filter((e) => e.status !== 'imminent').length > 0
                          ? `${activeEclipses.filter((e) => e.status !== 'imminent').length} live`
                          : 'Monitor'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={transitLogOpen}
                      onClick={() => {
                        setTransitLogOpen((o) => !o);
                        setToolsMenuOpen(false);
                      }}
                      className={`sm:col-span-2 flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        transitLogOpen
                          ? 'border-cyan-400/65 bg-cyan-500/22 text-cyan-100'
                          : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-cyan-500/45 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ScrollText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="sm:truncate text-left">Transit &amp; Eclipse Event Log</span>
                      </span>
                      <span className="font-mono-tabular text-caption-2 text-cyan-300/90 shrink-0">
                        CSV
                      </span>
                    </button>
                  </div>
                </div>

                {/* Section 2: Export & Reference */}
                <div className="p-2.5 space-y-1 bg-[#070b14]">
                  <div className="hud-menu-label">
                    Export &amp; Reference
                  </div>

                  <NativeVrMenuItem onSelect={() => setToolsMenuOpen(false)} />

                  {!isAppPhone() && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setXrGuideOpen(true);
                        setToolsMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Glasses className="w-3.5 h-3.5 text-violet-400" />
                        <span>VR, AR &amp; visionOS Setup Guide</span>
                      </span>
                      <span className="font-mono-tabular text-caption-2 text-slate-400">XR</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleOpenGlossaryTerm();
                      setToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <BookMarked className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Astronomy Glossary &amp; Resources</span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-slate-400">Ref</span>
                  </button>

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={displaySettings.starClusterView}
                    onClick={() => {
                      handleToggleStarClusterView();
                      setToolsMenuOpen(false);
                    }}
                    title={withKey('Toggle Star Cluster View navigational neighboring stars', '\\')}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                      displaySettings.starClusterView
                        ? 'bg-indigo-500/20 text-indigo-100 border border-indigo-400/50'
                        : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Network className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Star Cluster</span>
                    </span>
                    {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-indigo-300/90">\</span>}
                  </button>

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={stringTheoryViewOpen}
                    onClick={() => {
                      setStringTheoryViewOpen((o) => !o);
                      setToolsMenuOpen(false);
                    }}
                    title="Open interactive 3D String Theory & Calabi–Yau visualization"
                    className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                      stringTheoryViewOpen
                        ? 'bg-violet-500/20 text-violet-100 border border-violet-400/50'
                        : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Layers className="w-3.5 h-3.5 text-violet-400" />
                      <span>String Theory</span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-violet-300/90">3D</span>
                  </button>

                  {isPhone && movedRow1Set.has('screenshot') && isPhoneLandscape && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        handleExportScreenshot();
                        setToolsMenuOpen(false);
                      }}
                      title={withKey('Export PNG screenshot', 'S')}
                      className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                        screenshotSaved
                          ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/50'
                          : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {screenshotSaved ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Camera className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        )}
                        <span>{screenshotSaved ? 'Saved' : 'Screenshot'}</span>
                      </span>
                      {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">S</span>}
                    </button>
                  )}

                  {isPhone && movedRow1Set.has('shareQr') && isPhoneLandscape && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShareQrOpen(true);
                        setToolsMenuOpen(false);
                      }}
                      title="Share current view via scannable QR code"
                      className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                        shareQrOpen
                          ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                          : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <QrCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span>Share QR</span>
                      </span>
                      <span className="font-mono-tabular text-caption-2 text-slate-400">QR</span>
                    </button>
                  )}

                  {isPhone && movedRow1Set.has('soundscape') && (
                    <Suspense fallback={null}>
                      <SoundscapeControl
                        variant="menu"
                        settings={soundscapeSettings}
                        focusedBodyId={focusedBodyId}
                        focusedMoonId={focusedMoonId}
                        onToggleMaster={handleToggleSoundscapeMaster}
                        onChangeVolume={handleChangeSoundscapeVolume}
                        onToggleLayer={handleToggleSoundscapeLayer}
                        onEnableAllLayers={handleEnableAllSoundscapeLayers}
                        onMuteAll={handleMuteSoundscape}
                      />
                    </Suspense>
                  )}

                  {isPhone && movedRow1Set.has('voice') && isPhoneLandscape && (
                    <Suspense fallback={null}>
                      <VoiceCommandControl
                        variant="menu"
                        onExecuteAction={handleExecuteVoiceCommand}
                        onMenuTap={openVoiceFromMenu}
                      />
                    </Suspense>
                  )}

                  {isPhone && movedRow1Set.has('installApp') && (
                    <PWAInstallButton
                      variant="menu"
                      onAfterAction={() => setToolsMenuOpen(false)}
                    />
                  )}

                  {isPhone && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setZenMode(true);
                      }}
                      title={withKey('Hide HUD for clean view', 'H')}
                      className="hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span>Hide HUD</span>
                      </span>
                      {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">H</span>}
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setBeyondGalaxiesInitialShellId(undefined);
                      setBeyondGalaxiesOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Compass className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Beyond the Galaxies &amp; Horizon</span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-cyan-300/90">Cosmo</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShareQrIncludeOrbitPath(true);
                      setShareQrOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <QrCode className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Share Orbit Path &amp; QR Code</span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-slate-400">QR</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleToggleAutoAnimateTransitions();
                      setToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                      <span>
                        {autoAnimateTransitions
                          ? 'Stop Auto-Animate Orbit'
                          : 'Auto-Animate Orbital Transitions'}
                      </span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-slate-400">
                      {autoAnimateTransitions ? 'On' : 'Auto'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportModalOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <FileJson className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Export Orbital Data (JSON / PDF)</span>
                    </span>
                    {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">Shift+S</span>}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleQuickExportPdf();
                      setToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-amber-400" />
                      <span>Download PDF Data Report</span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-slate-400">PDF</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNotesOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                      <span>Review &amp; Reference Notes</span>
                    </span>
                    {showKeyHints() && <span className="font-mono-tabular text-caption-2 text-slate-400">N</span>}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExoplanetArchiveOpen(true);
                      setToolsMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Database className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Live NASA Exoplanet Archive</span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-cyan-300">TAP</span>
                  </button>

                  {!movedRow1Set.has('installApp') && (
                    <PWAInstallButton
                      variant="menu"
                      onAfterAction={() => setToolsMenuOpen(false)}
                    />
                  )}

                  {showKeyHints() && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShortcutsOpen(true);
                        setToolsMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Keyboard className="w-3.5 h-3.5 text-slate-400" />
                        <span>Keyboard Shortcuts</span>
                      </span>
                      <span className="font-mono-tabular text-caption-2 text-slate-400">?</span>
                    </button>
                  )}

                  <a
                    href="/privacy.html"
                    target="_blank"
                    rel="noopener"
                    role="menuitem"
                    onClick={() => setToolsMenuOpen(false)}
                    className="hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>Privacy</span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-slate-400">Policy</span>
                  </a>

                  <a
                    href={isNativeApp() ? `${PUBLIC_SITE_URL}/support` : '/support'}
                    target="_blank"
                    rel="noopener"
                    role="menuitem"
                    onClick={() => setToolsMenuOpen(false)}
                    className="hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <LifeBuoy className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                      <span>Help &amp; Support</span>
                    </span>
                    <span className="font-mono-tabular text-caption-2 text-slate-400">Email</span>
                  </a>
                </div>
                </PhoneSheetParents.Provider>
              </div>
            )}
          </div>
        </div>

      {/* Separate portrait breadcrumb bar removed on phones (folded into row 1 on all phones, iPad, and desktop) */}
      </header>
      </div>
      </>
        );
      })()}

      {/* The panel the Menu's Voice row opens; outside the Menu, so closing that keeps it */}
      <VoiceCommandControl ref={voiceHostRef} variant="host" onExecuteAction={handleExecuteVoiceCommand} />

      {/* Quiet notice if a landing scene fails to load */}
      {surfaceWalkLoadError && !zenMode && (
        <div
          role="status"
          aria-live="polite"
          data-testid="surface-walk-load-error"
          style={{ top: 'var(--hud-top, 128px)' }}
          className="pointer-events-auto fixed left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-1.5rem)] flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-amber-400/55 bg-[#070d1b]/97 text-xs font-medium text-amber-100 shadow-2xl"
        >
          <span>{surfaceWalkLoadError}</span>
        </div>
      )}

      {/* Real size Spacecraft Showcase Top-Center Banner */}
      {realSizeSpacecraftId &&
        NASA_SPACECRAFT_ASSETS[realSizeSpacecraftId] &&
        !zenMode && (() => {
          const rsAsset = NASA_SPACECRAFT_ASSETS[realSizeSpacecraftId];
          const bannerLabel = formatRealSizeBannerText(rsAsset);
          return (
            <div
              role="status"
              aria-label={bannerLabel}
              style={{ top: 'var(--hud-top, 128px)' }}
              className="pointer-events-auto fixed left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-1.5rem)] flex flex-wrap items-center justify-center gap-2.5 px-3.5 py-2 rounded-xl border border-cyan-400/55 bg-[#070d1b]/97 text-slate-100 shadow-2xl"
            >
              <span className="text-xs font-semibold text-cyan-100 tracking-wide">
                {bannerLabel}
              </span>
              <button
                type="button"
                onClick={() => setRealSizeSpacecraftId(null)}
                className="px-2.5 py-1 min-h-[36px] rounded-md border border-amber-300/85 bg-amber-500/30 hover:bg-amber-500/40 text-xs font-semibold text-amber-50 cursor-pointer whitespace-nowrap"
              >
                Exit Real size
              </button>
            </div>
          );
        })()}

      {/* Slow-down and parent-follow notices both render inline inside NasaSpacecraftInspectorCard (never floating over cards). */}

      {/* Auto-Animate Orbital Transitions Floating Control Pill */}
      {!surfaceWalkBodyId &&
        !hasPhoneSheetShown &&
        autoAnimateTransitions &&
        !activeFastForward &&
        !celestialVoyageActive &&
        !zenMode &&
        autoTransitionSequence.length > 0 && (() => {
        const safeIdx = Math.min(autoTransitionIndex, autoTransitionSequence.length - 1);
        const activeWp = autoTransitionSequence[safeIdx];
        return (
          <div
            role="status"
            aria-label="Auto-Animate Orbital Transitions active"
            style={{ top: 'var(--hud-top, 128px)' }}
            className="pointer-events-auto fixed left-1/2 -translate-x-1/2 z-20 max-w-[94vw] rounded-xl border border-indigo-400/55 bg-[#0a0f1c]/97 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-2 px-3 py-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeWp.swatchColor }}
                aria-hidden="true"
              />
              <span className="text-caption-2 uppercase tracking-wider font-semibold text-indigo-300 whitespace-nowrap">
                Auto Orbit
              </span>
              <span className="font-mono-tabular text-caption-2 text-slate-400 whitespace-nowrap">
                {safeIdx + 1}/{autoTransitionSequence.length}
              </span>
              <span className="text-xs font-semibold text-white whitespace-nowrap truncate max-w-[140px] sm:max-w-[200px]">
                {activeWp.label}
              </span>
              <span className="hidden md:inline text-[11px] text-slate-400 whitespace-nowrap truncate max-w-[220px]">
                · {activeWp.subtitle}
              </span>

              <div className="w-px h-4 bg-slate-800 mx-0.5 shrink-0" />

              <div
                role="group"
                aria-label="Transition dwell interval"
                className="hidden sm:flex items-center gap-0.5 rounded-md border border-slate-800 bg-[#070b14] p-0.5 shrink-0"
              >
                {AUTO_TRANSITION_DWELL_PRESETS_SEC.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setAutoTransitionDwellSec(sec);
                      setAutoTransitionProgress(0);
                    }}
                    aria-pressed={autoTransitionDwellSec === sec}
                    className={`px-1.5 py-0.5 rounded text-caption-2 font-mono-tabular transition-colors cursor-pointer ${
                      autoTransitionDwellSec === sec
                        ? 'bg-indigo-500/30 text-indigo-100'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleStepAutoTransition(-1)}
                title="Previous orbital waypoint"
                aria-label="Previous orbital waypoint"
                className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleStepAutoTransition(1)}
                title="Next orbital waypoint"
                aria-label="Next orbital waypoint"
                className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleToggleAutoAnimateTransitions(false)}
                title="Stop Auto-Animate Orbital Transitions"
                aria-label="Stop Auto-Animate Orbital Transitions"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-500/45 bg-rose-500/14 hover:bg-rose-500/24 text-caption-2 font-medium text-rose-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <X className="w-3 h-3" />
                <span>Stop</span>
              </button>
            </div>
            <div className="h-[2px] w-full bg-slate-800/90">
              <div
                className="h-full bg-indigo-400 transition-[width] duration-100 ease-linear"
                style={{ width: `${Math.round(autoTransitionProgress * 100)}%` }}
              />
            </div>
          </div>
        );
      })()}

      {/* Fast Forward Event Active Time-Warp HUD */}
      {!surfaceWalkBodyId && activeFastForward && !zenMode && (
        <Suspense fallback={null}>
          <FastForwardWarpHud
            activeFastForward={activeFastForward}
            progress={fastForwardHud.progress}
            remainingDays={fastForwardHud.remainingDays}
            instantaneousRateDaysPerSec={fastForwardHud.rate}
            onSnapNow={handleSnapFastForward}
            onCancel={handleCancelFastForward}
          />
        </Suspense>
      )}

      {/* Responsive HUD Info Panels: Phone (<640px) Bottom Sheet | Tablet (640-1023px) Single Panel + Chips | Desktop (>=1024px) Left + Right Columns */}
      {!surfaceWalkBodyId && (() => {
        const telemetryEl = (
          <Suspense fallback={<LazyOverlayFallback label="Loading inspector…" />}>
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
              lightTravelDelay={displaySettings.lightTravelDelay}
              lightDelayScale={displaySettings.lightDelayScale}
              onChangeLightDelayScale={(scale) =>
                handleUpdateDisplaySettings({ lightDelayScale: scale })
              }
              surfaceMaterialSource={displaySettings.surfaceMaterialSource}
              bodyMaterialOverrides={displaySettings.bodyMaterialOverrides}
              onSetBodyMaterialOverride={(bodyId, source) =>
                setDisplaySettings((prev) => {
                  const nextOverrides = { ...prev.bodyMaterialOverrides };
                  if (source === null) {
                    delete nextOverrides[bodyId];
                  } else {
                    nextOverrides[bodyId] = source;
                  }
                  return {
                    ...prev,
                    bodyMaterialOverrides: nextOverrides,
                    ...(source === 'albedo-map' ? { surfaceColorMode: 'true-color' } : {}),
                  };
                })
              }
              venusShowMagellanSurface={displaySettings.venusShowMagellanSurface}
              onToggleVenusMagellanSurface={() =>
                setDisplaySettings((prev) => ({
                  ...prev,
                  venusShowMagellanSurface: !prev.venusShowMagellanSurface,
                }))
              }
              onSelectBody={handleSelectBody}
              onSelectMoon={handleSelectMoon}
              onSelectSpacecraft={(craftId) =>
                handleSelectNasaSpacecraft(craftId, { focusCamera: true, source: 'list' })
              }
              onResetOverview={handleResetOverview}
              onOpenCompare={() => setComparisonOpen(true)}
              onOpenNotes={() => setNotesOpen(true)}
              onOpenExport={() => setExportModalOpen(true)}
              onOpenSurfaceViewer={() => setSurfaceViewerOpen(true)}
              onStartInteriorJourney={handleStartInteriorJourney}
              onExitInteriorJourney={handleExitInteriorJourney}
              isInteriorJourneyActive={interiorJourneyStep !== null}
              onStartSurfaceWalk={handleStartSurfaceWalk}
              shareUrl={telemetryShareUrl}
              onOpenShareQr={handleOpenOrbitPathShareQr}
              usingHorizonsPositions={usingHorizonsPositions}
              horizonsRangeLabel={horizonsRangeLabel}
              onUserExpand={() => setActiveBelowLgPanelId('telemetry')}
              forceExpandSignal={telemetryForceExpandSignal}
              showEclipseBanner={showEclipseBanner}
              overviewChipMode={!isPhone}
              overviewExpanded={overviewChipExpanded}
              onToggleOverviewExpanded={handleToggleOverviewChipExpanded}
            />
          </Suspense>
        );

        const renderRightPanelById = (panelId: string): React.ReactNode => {
          switch (panelId) {
            case 'voyage':
              return (
                <CelestialVoyageOverlay
                  currentStopIndex={voyageStopIndex}
                  isAutoPlaying={voyageAutoPlaying}
                  dwellProgress={voyageDwellProgress}
                  onToggleAutoPlay={() => setVoyageAutoPlaying((p) => !p)}
                  onPrevStop={handlePrevVoyageStop}
                  onNextStop={handleNextVoyageStop}
                  onSelectStop={handleSelectVoyageStop}
                  onRestartFromEarth={handleRestartVoyageFromEarth}
                  onOpenGlossaryTerm={(termId) => handleOpenGlossaryTerm(termId)}
                  onExploreCurrentView={() => setCelestialVoyageActive(false)}
                  onClose={() => setCelestialVoyageActive(false)}
                />
              );
            case 'interior':
              return focusedPlanetData ? (
                <PlanetInteriorOverlay
                  planet={focusedPlanetData}
                  showInterior={displaySettings.showPlanetInterior}
                  highlightedLayerId={effectiveHighlightedInteriorLayerId}
                  onHighlightLayer={setHighlightedInteriorLayerId}
                  onToggleInterior={() => {
                    if (displaySettings.showPlanetInterior || interiorJourneyStep !== null) {
                      handleExitInteriorJourney();
                    } else {
                      handleToggleDisplaySetting('showPlanetInterior');
                    }
                  }}
                  journeyStep={interiorJourneyStep}
                  onStartJourney={handleStartInteriorJourney}
                  onChangeJourneyStep={(step) => {
                    if (step === null) {
                      handleExitInteriorJourney();
                      return;
                    }
                    setInteriorJourneyStep(step);
                  }}
                />
              ) : null;
            case 'biosignatures':
              return (
                <BiosignatureOverlay
                  system={activeSystem}
                  systems={allStarSystems}
                  focusedBodyId={focusedBodyId}
                  onSelectBody={handleSelectBody}
                  onJumpToPlanet={handleInspectFromModal}
                  onClose={() => handleUpdateDisplaySettings({ showBiosignatures: false })}
                />
              );
            case 'perturbation':
              return (
                <OrbitalPerturbationOverlay
                  system={activeSystem}
                  focusedBodyId={focusedBodyId}
                  currentSimDays={displayDays}
                  onSeekSimDays={handleSeekSimDays}
                  onSelectBody={handleSelectBody}
                  onClose={() => handleUpdateDisplaySettings({ showPerturbationAnalysis: false })}
                />
              );
            case 'lagrangeSparklines':
              return (
                <LagrangePotentialSparklineOverlay
                  system={activeSystem}
                  focusedBodyId={focusedBodyId}
                  currentSimDays={displayDays}
                  lagrangePointsVisible={displaySettings.showLagrangePoints}
                  activeLagrangeCrossings={activeLagrangeCrossings}
                  crossingGlowIntensity={displaySettings.lagrangeCrossingGlowIntensity}
                  onSeekSimDays={handleSeekSimDays}
                  onSelectBody={handleSelectBody}
                  onEnableLagrangePoints={() =>
                    handleUpdateDisplaySettings({ showLagrangePoints: true })
                  }
                  onOpenPotentialSurface={(pointId) => {
                    setLagrangePotentialPointId(pointId);
                    setScaleComparisonOpen(false);
                    setLagrangePotentialOpen(true);
                  }}
                  onClose={() => handleUpdateDisplaySettings({ showLagrangeSparklines: false })}
                />
              );
            case 'resonanceChains':
              return (
                <ResonanceChainOverlay
                  system={activeSystem}
                  focusedBodyId={focusedBodyId}
                  filterMode={resonanceChainFilterMode}
                  selectedLinkId={selectedResonanceChainLinkId}
                  hoveredLinkId={hoveredResonanceChainLinkId}
                  onChangeFilterMode={setResonanceChainFilterMode}
                  onSelectLink={setSelectedResonanceChainLinkId}
                  onHoverLink={setHoveredResonanceChainLinkId}
                  onSelectBody={handleSelectBody}
                  onSelectSystem={handleSelectSystem}
                  onClose={() => handleUpdateDisplaySettings({ showResonanceChains: false })}
                />
              );
            case 'periodHistogram':
              return (
                <Suspense fallback={<LazyOverlayFallback label="Loading period histogram…" />}>
                  <PeriodHistogramOverlay
                    system={activeSystem}
                    focusedBodyId={focusedBodyId}
                    focusedMoonId={focusedMoonId}
                    onSelectBody={handleSelectBody}
                    onSelectMoon={handleSelectMoon}
                    onClose={() => handleUpdateDisplaySettings({ showPeriodHistogram: false })}
                  />
                </Suspense>
              );
            case 'starCluster':
              return (
                <Suspense fallback={<LazyOverlayFallback label="Loading star cluster…" />}>
                  <StarClusterPanel
                    originSystemName={activeSystem.shortLabel}
                    allNodes={starClusterNodes}
                    filteredNodes={filteredStarClusterNodes}
                    selectedStarId={selectedClusterStarId}
                    filters={clusterFilters}
                    layerOptions={clusterLayerOptions}
                    onChangeFilters={setClusterFilters}
                    onChangeLayerOptions={handleUpdateClusterLayerOptions}
                    onSelectStar={setSelectedClusterStarId}
                    onAimAtStar={handleAimAtClusterStar}
                    onJumpToSystem={(sysId) => handleFastTravel(sysId, null)}
                    onClose={() => handleUpdateDisplaySettings({ starClusterView: false })}
                  />
                </Suspense>
              );
            case 'voyager':
              return (
                <VoyagerMissionPanel
                  epochDate={currentEpochDate}
                  activeSystemId={activeSystem.id}
                  selectedVoyagerId={selectedVoyagerId}
                  showHeliopause={displaySettings.showHeliopause}
                  onSelectVoyager={setSelectedVoyagerId}
                  onFocusVoyager={handleFocusVoyager}
                  onToggleHeliopause={() => handleToggleDisplaySetting('showHeliopause')}
                  onSwitchToSolarSystem={handleReturnToSolarSystem}
                  onClose={() => handleUpdateDisplaySettings({ showVoyagerTrajectories: false })}
                />
              );
            case 'liveEclipse':
              return (
                <LiveEclipsePanel
                  system={activeSystem}
                  systemLabel={activeSystem.shortLabel}
                  activeEclipses={activeEclipses}
                  upcomingEvents={visibleUpcomingEvents}
                  currentSimDays={displayDays}
                  eclipseAutoSlow={eclipseAutoSlow}
                  formatEpochDate={formatSimEpoch}
                  onSelectActiveEclipse={handleSelectActiveEclipse}
                  onJumpToEvent={handleJumpToEvent}
                  onToggleEclipseAutoSlow={() => setEclipseAutoSlow((v) => !v)}
                  onOpenTransitLog={() => setTransitLogOpen(true)}
                  onClose={() => setLiveEclipsePanelOpen(false)}
                />
              );
            case 'nasaCraft': {
              if (!activeNasaCraftAsset) return null;
              const showCardSlowNotice =
                shouldShowSpacecraftSlowChip({
                  override: spacecraftSpeedOverride,
                  selectedSpacecraftId: selectedNasaSpacecraftId,
                  inRealSize: Boolean(realSizeSpacecraftId),
                  zenMode,
                  dockCollapsed,
                }) &&
                Boolean(spacecraftSpeedOverride) &&
                spacecraftSpeedOverride?.craftId === activeNasaCraftAsset.id;
              const followEval = evaluateSpacecraftFollowState({
                craftId: selectedNasaSpacecraftId,
                timeScaleDaysPerSec,
                isPlaying,
              });
              const showParentFollowNotice =
                shouldShowSpacecraftParentFollowChip({
                  override: spacecraftSpeedOverride,
                  followEval,
                  selectedSpacecraftId: selectedNasaSpacecraftId,
                  inRealSize: Boolean(realSizeSpacecraftId),
                  zenMode,
                  releasedByRestore: releasedCraftRef.current === selectedNasaSpacecraftId,
                }) && Boolean(followEval?.noteText);
              const inlineCraftNotice =
                showCardSlowNotice && spacecraftSpeedOverride
                  ? formatSpacecraftSlowChipText(spacecraftSpeedOverride)
                  : showParentFollowNotice && followEval?.noteText
                    ? followEval.noteText
                    : null;
              const isPhoneSheetMode = hudMetrics.layoutMode === 'phone-sheet';
              const isEarthOrbiterAsset =
                activeNasaCraftAsset.hostType === 'planet' &&
                activeNasaCraftAsset.hostId === 'earth';
              const realCraftLapSec =
                isPlaying &&
                activeNasaCraftAsset.orbitalPeriodDays &&
                Math.abs(timeScaleDaysPerSec) > 1e-6
                  ? activeNasaCraftAsset.orbitalPeriodDays / Math.abs(timeScaleDaysPerSec)
                  : Infinity;
              const fallbackDisplayLapSec = isEarthOrbiterAsset
                ? earthOrbiterDisplayLapSec({
                    simSpeedDaysPerSec: isPlaying ? timeScaleDaysPerSec : 0,
                    orbitalPeriodDays: activeNasaCraftAsset.orbitalPeriodDays,
                    earthFocused: focusedBodyId === 'earth',
                    cameraDistanceEarthRadii: 0,
                    reducedMotion: hudMetrics.reducedMotion,
                  })
                : realCraftLapSec;
              const isCraftShownSlowed =
                isEarthOrbiterAsset &&
                ((spacecraftDisplaySlowedState.id === activeNasaCraftAsset.id &&
                  spacecraftDisplaySlowedState.slowed) ||
                  (spacecraftDisplaySlowedState.id !== activeNasaCraftAsset.id &&
                    Number.isFinite(fallbackDisplayLapSec) &&
                    Number.isFinite(realCraftLapSec) &&
                    fallbackDisplayLapSec > realCraftLapSec + 1e-2));
              const shownSlowedNote = isCraftShownSlowed
                ? formatShownSlowedNote(activeNasaCraftAsset.orbitalPeriodDays)
                : null;
              return (
                <NasaSpacecraftInspectorCard
                  asset={activeNasaCraftAsset}
                  inRealSize={realSizeSpacecraftId === activeNasaCraftAsset.id}
                  chaseViewEnabled={craftChaseViewEnabled}
                  timeSlowedNotice={inlineCraftNotice}
                  shownSlowedNote={shownSlowedNote}
                  onRestoreSpeed={
                    showCardSlowNotice ? restoreSpacecraftSpeedIfNeeded : undefined
                  }
                  isPlaying={isPhoneSheetMode ? undefined : isPlaying}
                  speedLabel={isPhoneSheetMode ? undefined : formatTimeScale(timeScaleDaysPerSec)}
                  onTogglePlay={isPhoneSheetMode ? undefined : () => setIsPlaying((p) => !p)}
                  onToggleChaseView={() => setCraftChaseViewEnabled((prev) => !prev)}
                  onToggleRealSize={() =>
                    setRealSizeSpacecraftId((prev) =>
                      prev === activeNasaCraftAsset.id ? null : activeNasaCraftAsset.id
                    )
                  }
                  onRecenter={() => {
                    setRealSizeSpacecraftId(null);
                    setNasaSpacecraftFocusSignal((n) => n + 1);
                  }}
                  onFocusHost={() => {
                    const hostId =
                      activeNasaCraftAsset.hostType === 'lagrange'
                        ? 'earth'
                        : activeNasaCraftAsset.hostId;
                    handleSelectNasaSpacecraft(null);
                    handleSelectBody(hostId);
                  }}
                  onClose={() => {
                    handleSelectNasaSpacecraft(null);
                  }}
                />
              );
            }
            case 'beltAsteroid':
              return selectedBeltAsteroid ? (
                <BeltAsteroidInspectorCard
                  asteroid={selectedBeltAsteroid}
                  closeUp={beltAsteroidCloseUp}
                  onToggleCloseUp={handleToggleBeltAsteroidCloseUp}
                  onRecenter={handleRecenterBeltAsteroid}
                  onClose={() => handleSelectBeltAsteroid(null)}
                />
              ) : null;
            case 'galaxy':
              return (
                <Suspense fallback={<LazyOverlayFallback label="Loading galaxy explorer…" />}>
                  <GalaxyExplorerPanel
                    scaleMode={galaxyScaleMode}
                    onChangeScaleMode={handleChangeGalaxyScaleMode}
                    allGalaxyNodes={allGalaxyNodes}
                    filteredGalaxyNodes={filteredGalaxyNodes}
                    selectedGalaxyId={selectedGalaxyId}
                    enteredGalaxyId={enteredGalaxyId}
                    selectedInteriorObjectId={selectedInteriorObjectId}
                    interiorObjectDeepMode={interiorObjectDeepMode}
                    selectedLandmarkId={selectedLandmarkId}
                    selectedMilkyWayStructureId={selectedMilkyWayStructureId}
                    selectedBlackHoleId={selectedBlackHoleId}
                    allCosmicWebNodes={allCosmicWebNodes}
                    filteredCosmicWebNodes={filteredCosmicWebNodes}
                    selectedCosmicWebId={selectedCosmicWebId}
                    cosmicWebFilters={cosmicWebFilters}
                    filters={galaxyFilters}
                    layerOptions={galaxyLayerOptions}
                    onChangeFilters={setGalaxyFilters}
                    onChangeCosmicWebFilters={setCosmicWebFilters}
                    onChangeLayerOptions={handleUpdateGalaxyLayerOptions}
                    onSelectGalaxy={handleSelectGalaxy}
                    onEnterGalaxy={handleEnterGalaxy}
                    onSelectInteriorObject={handleSelectInteriorObject}
                    onToggleInteriorObjectDeepMode={handleToggleInteriorObjectDeepMode}
                    onSelectLandmark={handleSelectLandmark}
                    onSelectMilkyWayStructure={handleSelectMilkyWayStructure}
                    onSelectBlackHole={handleSelectBlackHole}
                    onSelectCosmicWeb={handleSelectCosmicWeb}
                    onFlyToTarget={handleFlyToGalaxyTarget}
                    onZoomOutOverview={handleZoomOutGalaxyOverview}
                    galaxyCameraDistance={galaxyCameraDistance}
                    onGalaxyZoomStep={handleGalaxyZoomStep}
                    onGalaxyZoomSetDistance={handleGalaxyZoomSetDistance}
                    galaxyScreenPos={galaxyScreenPos}
                    galaxyPositionMode={galaxyPositionMode}
                    onChangeGalaxyScreenPos={handleChangeGalaxyScreenPos}
                    onToggleGalaxyPositionMode={handleToggleGalaxyPositionMode}
                    onReturnToSolarSystem={handleReturnToSolarSystem}
                    onJumpToSystem={handleSelectSystem}
                    onOpenBeyondGalaxies={(shellId) => {
                      setBeyondGalaxiesInitialShellId(shellId);
                      setBeyondGalaxiesOpen(true);
                    }}
                    onClose={handleReturnToSolarSystem}
                  />
                </Suspense>
              );
            case 'discovery':
              return (
                <DiscoveryPanel
                  catalog={discoveryCatalog}
                  filters={discoveryFilters}
                  activeSystemId={activeSystem.id}
                  focusedBodyId={focusedBodyId}
                  recentSearches={recentSearches}
                  onChangeFilters={setDiscoveryFilters}
                  onSelectSystem={handleSelectSystem}
                  onSelectCandidate={(sysId, bodyId) => handleInspectFromModal(sysId, bodyId)}
                  onSelectRecentSearch={handleSelectRecentSearch}
                  onRemoveRecentSearch={handleRemoveRecentSearch}
                  onClearRecentSearches={handleClearRecentSearches}
                  onClose={() => setDiscoveryMode(false)}
                />
              );
            case 'parallax':
              return (
                <Suspense fallback={<LazyOverlayFallback label="Loading parallax…" />}>
                  <ParallaxPanel
                    telemetry={parallaxTelemetry}
                    focusedParallaxStarId={focusedParallaxStarId}
                    onSelectParallaxStar={handleSelectParallaxStar}
                    onHalfOrbitJump={handleHalfOrbitJump}
                    onClose={() => {
                      setFocusedParallaxStarId(null);
                      handleUpdateDisplaySettings({ parallaxView: false });
                    }}
                  />
                </Suspense>
              );
            case 'moonPhases':
              return focusedPlanetWithMoons ? (
                <MoonPhasesPanel
                  system={activeSystem}
                  planet={focusedPlanetWithMoons}
                  focusedMoonId={focusedMoonId}
                  simDays={displayDays}
                  isPlaying={isPlaying}
                  timeScaleDaysPerSec={timeScaleDaysPerSec}
                  activeEclipses={activeEclipses}
                  onSelectMoon={handleSelectMoon}
                  onSelectPlanet={(planetId) => handleSelectBody(planetId)}
                  onSetTimeScale={handleManualTimeScaleChange}
                />
              ) : null;
            default:
              return null;
          }
        };

        if (hudMetrics.layoutMode === 'phone-sheet') {
          const hasPhoneBodySelection = focusedBodyId !== null || focusedMoonId !== null;
          const onlyDefaultTelemetryOpen =
            openHudPanelsMeta.length === 1 && openHudPanelsMeta[0]?.id === 'telemetry';
          // Stop drawing an empty dark band between the top bars and dock on phones when nothing is selected
          if (!hasPhoneBodySelection && !overviewChipExpanded && onlyDefaultTelemetryOpen) {
            return null;
          }
          const activePanel =
            openHudPanelsMeta.find((p) => p.id === activeBelowLgPanelId) ??
            openHudPanelsMeta[0] ??
            null;
          if (!activePanel) return null;
          const chips = openHudPanelsMeta
            .filter((p) => p.id !== activePanel.id)
            .map((p) => ({
              id: p.id,
              label: p.label,
              accentColor: p.accentColor,
              onSelect: () => handleSelectHudChip(p.id),
            }));
          const resolvedOnClose =
            activePanel.onClose ??
            (activePanel.id === 'telemetry' && hasPhoneBodySelection
              ? () => {
                  handleSelectBody(null);
                  setFocusedMoonId(null);
                }
              : activePanel.id === 'telemetry' && overviewChipExpanded
                ? handleCloseOverviewChip
                : undefined);
          const resolvedCloseLabel =
            activePanel.closeLabel ??
            `Close ${activePanel.label}`;
          const closeSelectionCard = () => {
            if (hasPhoneBodySelection) {
              handleSelectBody(null);
              setFocusedMoonId(null);
            } else if (chips[0]) {
              handleSelectHudChip(chips[0].id);
            }
          };
          return (
            <HudContainerProvider value={{ inSheet: true, layoutMode: 'phone-sheet' }}>
              <HudBottomSheet
                title={activePanel.label}
                accentColor={activePanel.accentColor}
                snap={hudSheetSnap}
                onChangeSnap={(next) => {
                  userCollapsedSidePanelRef.current = isSidewaysCardOpen && next === 'collapsed';
                  setHudSheetSnap(next);
                }}
                viewportWidthPx={hudMetrics.viewportWidth}
                viewportHeightPx={hudMetrics.viewportHeight}
                hudTopPx={hudMetrics.hudTopPx}
                hudBottomPx={hudMetrics.hudBottomPx}
                reducedMotion={hudMetrics.reducedMotion}
                chips={chips}
                onCloseActive={resolvedOnClose ?? closeSelectionCard}
                closeLabel={resolvedCloseLabel}
                zenMode={zenMode}
                isPlaying={isPlaying}
                speedLabel={formatTimeScale(phoneEclipseSpeed ?? timeScaleDaysPerSec)}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                bottomRowVisible={isPhone && !controlsFolded}
              >
                <Suspense
                  fallback={
                    <div
                      role="status"
                      className="flex items-center justify-center gap-2 px-4 py-6 text-xs text-slate-300"
                    >
                      <span
                        aria-hidden="true"
                        className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-cyan-400/30 border-t-cyan-300"
                      />
                      <span>Loading panel…</span>
                    </div>
                  }
                >
                  {activePanel.id === 'telemetry'
                    ? telemetryEl
                    : renderRightPanelById(activePanel.id)}
                </Suspense>
              </HudBottomSheet>
            </HudContainerProvider>
          );
        }

        const isTabletSingle = hudMetrics.layoutMode === 'tablet-single';
        const rightPanelsMeta = openHudPanelsMeta.filter((p) => p.id !== 'telemetry');
        const effectiveActiveId =
          openPanelIds.includes(activeBelowLgPanelId)
            ? activeBelowLgPanelId
            : (openPanelIds[0] ?? 'telemetry');
        const telemetryShrunkToChip =
          isTabletSingle && showTelemetryCard && effectiveActiveId !== 'telemetry' && rightPanelsMeta.length > 0;
        const inactiveRightChips = isTabletSingle
          ? rightPanelsMeta.filter((p) => p.id !== effectiveActiveId)
          : [];
        const isRightVisible = (id: string, isOpen: boolean) =>
          isTabletSingle ? isOpen && effectiveActiveId === id : isOpen;

        return (
          <HudContainerProvider value={{ inSheet: false, layoutMode: hudMetrics.layoutMode }}>
            {/* Top-Left Telemetry Card (body card always here; overview card opens as anchored popover below top-row chip) */}
            {showTelemetryCard &&
              (Boolean(focusedBodyId || focusedMoonId) || overviewChipExpanded) && (() => {
              const isOverviewPopover = !focusedBodyId && !focusedMoonId;
              return (
              <div
                ref={overviewPopoverRef}
                id={isOverviewPopover ? 'system-overview-popover' : undefined}
                data-testid={isOverviewPopover ? 'system-overview-popover' : undefined}
                data-hud-card="telemetry"
                data-label-keepout="true"
                aria-hidden={zenMode}
                style={
                  isOverviewPopover && overviewPopoverLeftPx !== null
                    ? { top: 'var(--hud-top, 128px)', left: `${overviewPopoverLeftPx}px` }
                    : {
                        top: 'var(--hud-top, 128px)',
                        left: 'max(0.75rem, env(safe-area-inset-left, 0px))',
                      }
                }
                className={`pointer-events-none fixed ${
                  isOverviewPopover && overviewPopoverLeftPx !== null
                    ? ''
                    : 'sm:!left-[max(1rem,env(safe-area-inset-left,0px))]'
                } z-30 zen-hud-layer ${
                  zenMode ? 'zen-hud-hidden zen-hud-offset-left' : 'zen-hud-visible'
                }`}
              >
                {telemetryShrunkToChip ? (
                  <button
                    type="button"
                    data-testid="hud-chip-telemetry"
                    onClick={() => handleSelectHudChip('telemetry')}
                    aria-label={`Expand ${telemetryPanelLabel} panel`}
                    className="hud-panel-chip pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-slate-700/90 bg-[#0a0f1c]/98 hover:border-cyan-400/65 text-xs font-medium text-slate-100 shadow-lg cursor-pointer max-w-[220px]"
                  >
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: telemetryPanelAccent }}
                    />
                    <span className="truncate">{telemetryPanelLabel}</span>
                  </button>
                ) : (
                  telemetryEl
                )}
              </div>
              );
            })()}

            {/* Top-Right Telemetry Stack (Measured --hud-top / --hud-bottom bounds; never simultaneous with left card on <1024px) */}
            <div
              data-hud-right-stack="true"
              aria-hidden={zenMode}
              style={{
                top: 'var(--hud-top, 128px)',
                right: 'max(0.75rem, env(safe-area-inset-right, 0px))',
                maxHeight:
                  'calc(100dvh - var(--hud-top, 128px) - var(--hud-bottom, 68px) - env(safe-area-inset-bottom, 0px))',
              }}
              className={`pointer-events-none fixed sm:!right-[max(1.5rem,env(safe-area-inset-right,0px))] z-20 flex flex-col items-end gap-2.5 overflow-y-auto overflow-x-hidden orrery-scroll zen-hud-layer ${
                zenMode ? 'zen-hud-hidden zen-hud-offset-right' : 'zen-hud-visible'
              }`}
            >
              {isTabletSingle && inactiveRightChips.length > 0 && (
                <div
                  role="region"
                  aria-label="Collapsed right panels"
                  className={`pointer-events-auto flex flex-wrap justify-end gap-1.5 ${
                    !telemetryShrunkToChip && showTelemetryCard
                      ? 'max-w-[calc(100vw-24.5rem)]'
                      : 'max-w-full'
                  }`}
                >
                  {inactiveRightChips.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      data-testid={`hud-chip-${chip.id}`}
                      onClick={() => handleSelectHudChip(chip.id)}
                      aria-label={`Expand ${chip.label} panel`}
                      className="hud-panel-chip inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-700/90 bg-[#0a0f1c]/98 hover:border-cyan-400/65 text-[11px] font-medium text-slate-100 shadow-lg cursor-pointer max-w-[200px]"
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: chip.accentColor }}
                      />
                      <span className="truncate">{chip.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <Suspense fallback={<LazyOverlayFallback label="Loading panel…" />}>
              <OverlayPresence show={isRightVisible('voyage', showCelestialVoyageCard)} direction="right" collapseOnExit>
                {renderRightPanelById('voyage')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('interior', showPlanetInterior)} direction="right" collapseOnExit>
                {renderRightPanelById('interior')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('biosignatures', showBiosignaturesCard)} direction="right" collapseOnExit>
                {renderRightPanelById('biosignatures')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('perturbation', showPerturbationCard)} direction="right" collapseOnExit>
                {renderRightPanelById('perturbation')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('lagrangeSparklines', showLagrangeSparklinesCard)} direction="right" collapseOnExit>
                {renderRightPanelById('lagrangeSparklines')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('resonanceChains', showResonanceChainsCard)} direction="right" collapseOnExit>
                {renderRightPanelById('resonanceChains')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('periodHistogram', showPeriodHistogramCard)} direction="right" collapseOnExit>
                {renderRightPanelById('periodHistogram')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('starCluster', showStarClusterCard)} direction="right" collapseOnExit>
                {renderRightPanelById('starCluster')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('voyager', showVoyagerPanel)} direction="right" collapseOnExit>
                {renderRightPanelById('voyager')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('liveEclipse', showLiveEclipseCard)} direction="right" collapseOnExit>
                {renderRightPanelById('liveEclipse')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('nasaCraft', showNasaCraftCard)} direction="right" collapseOnExit>
                {renderRightPanelById('nasaCraft')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('beltAsteroid', showBeltAsteroidCard)} direction="right" collapseOnExit>
                {renderRightPanelById('beltAsteroid')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('galaxy', showGalaxyPanel)} direction="right" collapseOnExit>
                {renderRightPanelById('galaxy')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('discovery', showDiscoveryCard)} direction="right" collapseOnExit>
                {renderRightPanelById('discovery')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('parallax', showParallaxCard)} direction="right" collapseOnExit>
                {renderRightPanelById('parallax')}
              </OverlayPresence>
              <OverlayPresence show={isRightVisible('moonPhases', showMoonPhasesCard)} direction="right" collapseOnExit>
                {renderRightPanelById('moonPhases')}
              </OverlayPresence>
              </Suspense>
            </div>
          </HudContainerProvider>
        );
      })()}

      {/* Unified Collapsible Bottom Control Dock */}
      {!surfaceWalkBodyId && (() => {
        const measuredDockH = dockWrapMeasureRef.current?.offsetHeight ?? 0;
        const measuredTickerH = tickerMeasureRef.current?.offsetHeight ?? 40;
        const rawPhoneLayout = computePhoneLayout({
          viewportW: hudMetrics.viewportWidth,
          viewportH: hudMetrics.viewportHeight,
          hudTopPx: hudMetrics.hudTopPx,
          dockHeightPx: Math.max(lastFullDockHeightRef.current, 160),
          tickerHeightPx: Math.max(36, Math.ceil(measuredTickerH)),
          cardPeekPx: PHONE_CARD_PEEK_HEIGHT_PX,
        });
        const collapseDockToMenuBarOnly =
          (isPhoneLandscape && !dockCollapsed) ||
          (hasPhoneSheetShown && !dockCollapsed && rawPhoneLayout.collapseDockToMenuBarOnly);
        if (!collapseDockToMenuBarOnly && !dockCollapsed && measuredDockH > 110) {
          lastFullDockHeightRef.current = Math.ceil(measuredDockH);
        }
        return (
      <div
        aria-hidden={zenMode}
        className={`pointer-events-none fixed inset-0 z-30 zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-bottom' : 'zen-hud-visible'
        }`}
      >
        <Suspense fallback={null}>
        <BottomControlDock
          system={activeSystem}
          systems={allStarSystems}
          focusedBodyId={focusedBodyId}
          onSelectBody={handleSelectBody}
          onFastTravel={handleFastTravel}
          fastTravelTransit={fastTravelTransit}
          onResetOverview={handleGoToOverview}
          onFocusSun={handleFocusSun}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          timeScaleDaysPerSec={timeScaleDaysPerSec}
          effectiveTimeScale={effectiveTimeScaleState.speed}
          isTimeScaleTransitioning={effectiveTimeScaleState.isTransitioning}
          onChangeTimeScale={handleManualTimeScaleChange}
          onResetEpoch={handleResetEpoch}
          formattedEpoch={formattedEpoch}
          onJumpToDate={handleJumpToDate}
          displaySettings={displaySettings}
          onToggleSetting={handleToggleDisplaySetting}
          onUpdateSettings={handleUpdateDisplaySettings}
          cameraViewMode={cameraViewMode}
          onChangeCameraViewMode={handleChangeCameraViewMode}
          orbitSnap={orbitSnap}
          onToggleOrbitSnap={() => setOrbitSnap((v) => !v)}
          autoAnimateTransitions={autoAnimateTransitions}
          onToggleAutoAnimateTransitions={() => handleToggleAutoAnimateTransitions()}
          eclipseAutoSlow={eclipseAutoSlow}
          onToggleEclipseAutoSlow={() => setEclipseAutoSlow((v) => !v)}
          eclipseDilatedSpeed={eclipseDilatedSpeed}
          spacecraftSpeedOverride={spacecraftSpeedOverride}
          onRestoreSpacecraftSpeed={restoreSpacecraftSpeedIfNeeded}
          discoveryMode={discoveryMode}
          discoveryMatchIds={activeDiscoveryMatchIds}
          dockCollapsed={dockCollapsed}
          onToggleDockCollapsed={() => setDockCollapsed((c) => !c)}
          webXrStatus={webXrStatus}
          onToggleVrMode={handleToggleVrMode}
          onToggleArMode={handleToggleArMode}
          onLaunchUsdzAr={handleLaunchUsdzAr}
          usdzExporting={usdzExporting}
          onDismissVrNotice={handleDismissVrNotice}
          onOpenXrGuide={isAppPhone() ? undefined : () => setXrGuideOpen(true)}
          onCopyOrbitPathUrl={handleCopyOrbitPathUrl}
          onOpenOrbitPathShareQr={handleOpenOrbitPathShareQr}
          customBodiesOpen={customBodiesOpen}
          customBodiesCount={activeSystemCustomBodyCount}
          onToggleCustomBodies={() => {
            setCustomBodiesOpen((o) => !o);
          }}
          usingHorizonsPositions={usingHorizonsPositions}
          horizonsRangeLabel={horizonsRangeLabel}
          menuBarOnly={collapseDockToMenuBarOnly}
          isPhone={isPhone}
          isPhoneLandscape={isPhone && isPhoneLandscape}
          phoneCardOpen={hasPhoneSheetShown}
          phoneEventsCount={
            (liveEclipsePanelOpen
              ? transitAlerts.length
              : transitAlerts.filter(
                  (a) =>
                    a.kind !== 'solar-eclipse' &&
                    a.kind !== 'lunar-eclipse' &&
                    a.kind !== 'secondary-eclipse'
                ).length) +
            resonanceNotifications.length +
            lagrangeNotifications.length
          }
          phoneEventsOpen={phoneEventsOpen}
          onTogglePhoneEvents={() => {
            setToolsMenuOpen(false);
            if (unfoldPhoneSheet('events')) return;
            setPhoneEventsOpen((o) => !o);
          }}
          phoneNextEventText={phoneNextEventText}
          showInlineNextEvent={shouldShowNextEventInPhoneBottomRow(
            hudMetrics.viewportWidth,
            isPhone && isPhoneLandscape
          )}
          controlsFolded={isPhone && controlsFolded}
          onUnfoldControls={unfoldControlsNow}
          onControlsFocusCapture={onControlsFocusCapture}
          onAnyDockMenuOpenChange={setDockAnyMenuOpen}
          dockWrapMeasureRef={dockWrapMeasureRef}
          dockTabMeasureRef={dockTabMeasureRef}
        />
        </Suspense>
      </div>
        );
      })()}

      {/* Persistent Bottom Orbital Events Timeline Ticker */}
      {!surfaceWalkBodyId && (
      <div
        aria-hidden={zenMode}
        className={`pointer-events-none fixed inset-0 z-40 zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-bottom' : 'zen-hud-visible'
        }`}
      >
        <OrbitalEventTicker
          systemLabel={activeSystem.shortLabel}
          events={visibleUpcomingEvents}
          activeEclipses={activeEclipses}
          showLiveEclipseBadge={liveEclipsePanelOpen}
          focusedBodyId={focusedBodyId}
          currentSimDays={displayDays}
          isPlaying={isPlaying}
          observedTransitCount={
            observedTransitLog.filter((item) => item.systemId === activeSystem.id).length
          }
          fastForwardOpen={fastForwardOpen}
          fastForwardActive={Boolean(activeFastForward)}
          transitAlertSettings={transitAlertSettings}
          activeTransitAlertCount={transitAlerts.length}
          activeAlertCount={
            (liveEclipsePanelOpen
              ? transitAlerts.length
              : transitAlerts.filter(
                  (a) =>
                    a.kind !== 'solar-eclipse' &&
                    a.kind !== 'lunar-eclipse' &&
                    a.kind !== 'secondary-eclipse'
                ).length) +
            resonanceNotifications.length +
            lagrangeNotifications.length
          }
          recentTransitAlerts={recentTransitAlerts}
          recentResonanceAlerts={recentResonanceAlerts}
          recentLagrangeAlerts={recentLagrangeAlerts}
          showAlertPopups={showAlertPopups}
          formatEpochDate={formatSimEpoch}
          onJumpToEvent={handleJumpToEvent}
          onSelectActiveEclipse={handleSelectActiveEclipse}
          onOpenTransitLog={() => setTransitLogOpen(true)}
          onToggleFastForwardPanel={() => setFastForwardOpen((o) => !o)}
          onUpdateTransitAlertSettings={handleUpdateTransitAlertSettings}
          onToggleShowAlertPopups={handleToggleShowAlertPopups}
          onJumpToNextTransit={() => {
            const nextEv = findNextAlertableTransitEvent(
              visibleUpcomingEvents,
              simDaysRef.current,
              transitAlertSettings.includeSecondaryEclipses
            );
            if (nextEv) {
              if (!transitAlertSettings.enabled) {
                setTransitAlertSettings((prev) => ({ ...prev, enabled: true }));
              }
              setCelestialVoyageActive(false);
              setDisplaySettings((prev) =>
                prev.galaxyView ||
                prev.starClusterView ||
                prev.parallaxView ||
                prev.showPlanetInterior
                  ? {
                      ...prev,
                      galaxyView: false,
                      starClusterView: false,
                      parallaxView: false,
                      showPlanetInterior: false,
                    }
                  : prev
              );
              handleJumpToEvent(nextEv);
            }
          }}
          onSelectTransitAlert={(alert) => {
            if (alert.kind === 'solar-eclipse' || alert.kind === 'lunar-eclipse') {
              openedEclipseSeenActiveRef.current = false;
              setOpenedEclipseCardTarget({
                planetId: alert.primaryBodyId,
                moonId: alert.moonId,
                kind: alert.kind,
              });
            } else {
              setOpenedEclipseCardTarget(null);
            }
            if (alert.moonId) {
              handleSelectMoon(alert.primaryBodyId, alert.moonId);
            } else {
              handleSelectBody(alert.primaryBodyId);
            }
          }}
          onSelectResonanceAlert={(alert) => handleSelectBody(alert.focusBodyId)}
          onSelectLagrangeAlert={handleFocusLagrangeAlert}
          onAlertsPopoverOpenChange={setTickerAlertsPopoverOpen}
          onFilterMenuOpenChange={setTickerFilterMenuOpen}
          tickerMeasureRef={tickerMeasureRef}
          isPhone={isPhone}
          phoneEventsOpen={phoneEventsOpen}
          onClosePhoneEvents={() => setPhoneEventsOpen(false)}
          onPhoneNextEventChange={setPhoneNextEventText}
        />
      </div>
      )}

      {/* Lazy-Loaded Lunar Descent & Surface Walk HUD */}
      <Suspense fallback={null}>
        {surfaceWalkBodyId && (
          <SurfaceWalkHud
            telemetry={surfaceWalkTelemetry}
            onSkipToSurface={() => surfaceWalkCommandRef.current?.skipToSurface()}
            onBounce={() => surfaceWalkCommandRef.current?.triggerBounce()}
            onToggleStars={() => {
              const next = surfaceWalkCommandRef.current?.toggleStars();
              if (typeof next === 'boolean') {
                setSurfaceWalkTelemetry((prev) =>
                  prev ? { ...prev, starsVisible: next } : prev
                );
              }
            }}
            onToggleApollo11Light={() => {
              const next = surfaceWalkCommandRef.current?.toggleApollo11Light();
              if (typeof next === 'boolean') {
                setSurfaceWalkTelemetry((prev) =>
                  prev ? { ...prev, apollo11LightActive: next } : prev
                );
              }
            }}
            onBackToOrbit={() => {
              if (surfaceWalkCommandRef.current) {
                surfaceWalkCommandRef.current.requestBackToOrbit();
              } else {
                handleExitSurfaceWalk();
              }
            }}
            onTouchMove={(x, y) => surfaceWalkCommandRef.current?.setTouchMoveVector(x, y)}
          />
        )}
      </Suspense>

      {/* Fast Forward Event Floating Planner Panel */}
      {fastForwardOpen && !surfaceWalkBodyId && !zenMode && (
        <Suspense fallback={<LazyOverlayFallback label="Loading event planner…" />}>
          <FastForwardEventPanel
            isOpen={fastForwardOpen}
            systemName={activeSystem.shortLabel}
            events={visibleUpcomingEvents}
            currentSimDays={displayDays}
            focusedBodyId={focusedBodyId}
            category={fastForwardCategory}
            warpSpeedId={fastForwardWarpSpeed}
            autoFocusBody={fastForwardAutoFocus}
            activeFastForward={activeFastForward}
            formatEpochDate={formatSimEpoch}
            onChangeCategory={setFastForwardCategory}
            onChangeWarpSpeed={setFastForwardWarpSpeed}
            onToggleAutoFocusBody={() => setFastForwardAutoFocus((v) => !v)}
            onStartFastForward={handleStartFastForward}
            onJumpToEvent={handleJumpToEvent}
            onClose={() => setFastForwardOpen(false)}
          />
        </Suspense>
      )}

      {/* Custom Keplerian Asteroid & Comet Orbit Builder Drawer */}
      {customBodiesOpen &&
        !surfaceWalkBodyId &&
        !zenMode &&
        !displaySettings.galaxyView &&
        !displaySettings.starClusterView &&
        !displaySettings.parallaxView && (
          <Suspense fallback={<LazyOverlayFallback label="Loading custom orbits…" />}>
            <CustomBodiesPanel
              isOpen={customBodiesOpen}
              system={activeSystem}
              currentSimDays={displayDays}
              bodies={customSmallBodies}
              selectedBodyId={selectedCustomBodyId}
              initialBodyType={customBodyInitialType}
              onAddBody={handleAddCustomBody}
              onUpdateBody={handleUpdateCustomBody}
              onDeleteBody={handleDeleteCustomBody}
              onToggleVisibility={handleToggleCustomBodyVisibility}
              onClearSystemBodies={handleClearSystemCustomBodies}
              onSelectAndFocusBody={(id) => handleSelectAndFocusCustomBody(id)}
              onDraftPreviewChange={setCustomBodyDraftPreview}
              onClose={() => {
                setCustomBodiesOpen(false);
                setCustomBodyDraftPreview(null);
              }}
            />
          </Suspense>
        )}

      {/* NASA/JPL CNEOS Earth Close Approaches & Sentry Watch List Panel */}
      {closeApproachesOpen && !surfaceWalkBodyId && !zenMode && (
        <Suspense fallback={<LazyOverlayFallback label="Loading close approaches…" />}>
          <CloseApproachesPanel
            isOpen={closeApproachesOpen}
            activeSystemId={activeSystem.id}
            currentSimDays={displayDays}
            customBodies={customSmallBodies}
            onSwitchToSolarSystem={handleReturnToSolarSystem}
            onAddCustomBody={handleAddCustomBody}
            onSelectAndFocusCustomBody={(id) => handleSelectAndFocusCustomBody(id)}
            onGoToApproachDate={handleGoToApproachDate}
            onClose={() => setCloseApproachesOpen(false)}
          />
        </Suspense>
      )}

      {/* Live Doppler Shift H-alpha Spectrograph HUD Bar */}
      {!surfaceWalkBodyId &&
        displaySettings.showDopplerShift &&
        !displaySettings.galaxyView &&
        !displaySettings.starClusterView &&
        !zenMode &&
        !fastForwardOpen && (
          <Suspense fallback={<LazyOverlayFallback label="Loading spectrograph…" />}>
            <DopplerSpectrographBar
              summary={dopplerSummary}
              starName={activeSystem.star.name}
              dockCollapsed={dockCollapsed}
              onClose={() => handleUpdateDisplaySettings({ showDopplerShift: false })}
            />
          </Suspense>
        )}

      {/* Unclipped Universal Search Results Dropdown */}
      {!surfaceWalkBodyId &&
        !zenMode &&
        searchDropdownOpen &&
        !searchSheet.folded &&
        systemSearchQuery.trim().length > 0 &&
        searchDropdownRect && (
          <div
            ref={searchDropdownRef}
            data-label-keepout={isPhone ? 'true' : undefined}
            id="celestial-search-results"
            role="listbox"
            aria-label="Search results"
            style={{
              left: `${searchDropdownRect.left}px`,
              top: `${searchDropdownRect.top}px`,
              width: `${searchDropdownRect.width}px`,
            }}
            className="fixed z-[80] rounded-xl border border-cyan-400/45 bg-[#080d1a] text-slate-100 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800/90 bg-[#060a14] text-caption-2 text-slate-400">
              <span>
                {celestialSearchResults.length > 0 ? (
                  <>
                    {celestialSearchResults.length} match
                    {celestialSearchResults.length === 1 ? '' : 'es'}
                    <span className="hud-fine-pointer-only hud-hint-inline">
                      {' '}
                      · Enter to fly directly
                    </span>
                    <span className="hud-coarse-pointer-only"> · Tap a result to fly</span>
                  </>
                ) : (
                  'No celestial objects found'
                )}
              </span>
              <span className="hud-fine-pointer-only hud-hint-inline font-mono-tabular text-slate-400">
                ↑↓ · ↵
              </span>
            </div>
            {celestialSearchResults.length === 0 ? (
              <div className="px-3.5 py-4 text-xs text-slate-400">
                Try searching for <span className="text-slate-200">Hubble</span>,{' '}
                <span className="text-slate-200">JWST</span>,{' '}
                <span className="text-slate-200">Mars</span>,{' '}
                <span className="text-slate-200">Europa</span>,{' '}
                <span className="text-slate-200">TRAPPIST-1</span>, or{' '}
                <span className="text-slate-200">Andromeda</span>.
              </div>
            ) : (
              <div className="max-h-[340px] overflow-y-auto orrery-scroll divide-y divide-slate-800/70">
                {celestialSearchResults.map((item, idx) => {
                  const isActive = idx === searchActiveIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectCelestialSearchItem(item);
                        if (isPhone) setPhoneSearchOpen(false);
                      }}
                      onMouseEnter={() => setSearchActiveIndex(idx)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-cyan-500/18 text-white'
                          : 'hover:bg-slate-800/70 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/25"
                          style={{ backgroundColor: item.colorHex }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {item.name}
                          </div>
                          <div className="text-caption-2 text-slate-400 truncate">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-tabular text-caption-2 text-cyan-300 shrink-0">
                        {item.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

      {/* Bottom-Right Transit Orbit Alerts, Orbital Resonance & Lagrange Stability Stack */}
      {!surfaceWalkBodyId && (() => {
        const blockedByMenu = shouldHoldAlertPopups({
          toolsMenuOpen: toolsMenuOpen && !zenMode,
          moreSystemsMenuOpen,
          alertsPopoverOpen: tickerAlertsPopoverOpen,
          tickerFilterMenuOpen,
          archiveModalOpen: exoplanetArchiveOpen,
          searchResultsOpen:
            !zenMode && searchDropdownOpen && systemSearchQuery.trim().length > 0,
          phoneSheetExpanded:
            hudMetrics.layoutMode === 'phone-sheet' &&
            openHudPanelsMeta.length > 0 &&
            hudSheetSnap !== 'collapsed',
        });
        const filteredTransitAlerts = liveEclipsePanelOpen
          ? transitAlerts
          : transitAlerts.filter(
              (a) =>
                a.kind !== 'solar-eclipse' &&
                a.kind !== 'lunar-eclipse' &&
                a.kind !== 'secondary-eclipse'
            );
        const visiblePopups = selectVisibleAlertPopups({
          resonanceNotifications,
          lagrangeNotifications,
          transitAlerts: filteredTransitAlerts,
          showAlertPopups,
          focusedBodyId,
          focusedMoonId,
          isXrPresenting: webXrStatus.isPresenting,
          blockedByMenu,
        });
        return (
        <Suspense fallback={null}>
        <ResonanceNotificationPanel
          notifications={visiblePopups.resonanceNotifications}
          lagrangeNotifications={visiblePopups.lagrangeNotifications}
          lagrangeCrossingGlowIntensity={displaySettings.lagrangeCrossingGlowIntensity}
          transitAlerts={visiblePopups.transitAlerts}
          dockCollapsed={dockCollapsed}
          zenMode={zenMode}
          blockedByPhoneSheet={
            hudMetrics.layoutMode === 'phone-sheet' &&
            openHudPanelsMeta.length > 0 &&
            hudSheetSnap !== 'collapsed'
          }
          blockedByMenu={blockedByMenu}
          collapsedSheetOffsetPx={
            hudMetrics.layoutMode === 'phone-sheet' &&
            openHudPanelsMeta.length > 0 &&
            hudSheetSnap === 'collapsed'
              ? 52
              : 0
          }
          onDismiss={handleDismissResonanceNotification}
          onFocusBody={handleSelectBody}
          onDismissLagrange={handleDismissLagrangeNotification}
          onFocusLagrangeNotification={handleFocusLagrangeAlert}
          onDismissTransitAlert={handleDismissTransitAlert}
          onFocusTransitAlert={(alert) => {
            if (alert.moonId) {
              handleSelectMoon(alert.primaryBodyId, alert.moonId);
            } else {
              handleSelectBody(alert.primaryBodyId);
            }
          }}
          onOpenTransitLightCurve={(alert) => {
            handleSelectBody(alert.primaryBodyId);
            setLightCurveOpen(true);
          }}
        />
        </Suspense>
        );
      })()}

      {/* D3 Planetary Scale Comparison Floating Overlay */}
      <div
        aria-hidden={zenMode}
        className={`pointer-events-none fixed inset-0 z-30 zen-hud-layer ${
          zenMode ? 'zen-hud-hidden zen-hud-offset-top' : 'zen-hud-visible'
        }`}
      >
        {scaleComparisonOpen && (
          <Suspense fallback={<LazyOverlayFallback label="Loading scale comparison…" />}>
            <ScaleComparisonOverlay
              isOpen={scaleComparisonOpen}
              activeSystemId={activeSystem.id}
              focusedBodyId={focusedBodyId}
              onInspectBody={handleInspectFromScaleOverlay}
              onClose={() => setScaleComparisonOpen(false)}
            />
          </Suspense>
        )}
        {lagrangePotentialOpen && (
          <Suspense fallback={<LazyOverlayFallback label="Loading Lagrange contours…" />}>
            <LagrangePotentialOverlay
              isOpen={lagrangePotentialOpen}
              system={activeSystem}
              focusedBodyId={focusedBodyId}
              initialPointId={lagrangePotentialPointId}
              activeLagrangeCrossings={activeLagrangeCrossings}
              crossingGlowIntensity={displaySettings.lagrangeCrossingGlowIntensity}
              onChangeCrossingGlowIntensity={(value) =>
                handleUpdateDisplaySettings({ lagrangeCrossingGlowIntensity: value })
              }
              onInspectInOrrery={(bodyId, enableLagrangePath) => {
                if (enableLagrangePath) {
                  setDisplaySettings((prev) =>
                    prev.showLagrangePath ? prev : { ...prev, showLagrangePath: true }
                  );
                }
                handleSelectBody(bodyId);
                setLagrangePotentialOpen(false);
              }}
              onClose={() => setLagrangePotentialOpen(false)}
            />
          </Suspense>
        )}
      </div>

      {/* Side-by-Side Planetary System Comparison Modal */}
      {comparisonOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading comparison…" />}>
          <SystemComparisonModal
            isOpen={comparisonOpen}
            initialSystemId={activeSystem.id}
            onClose={() => setComparisonOpen(false)}
            onInspectSystem={handleInspectFromModal}
          />
        </Suspense>
      )}

      {/* Planetary Visualization & Reference Notes Modal */}
      {notesOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading notes…" />}>
          <SolarSystemNotesModal
            isOpen={notesOpen}
            activeSystem={activeSystem}
            focusedBodyId={focusedBodyId}
            briefingEnabled={briefingEnabled}
            onBriefingDisabled={() => setBriefingEnabled(false)}
            onClose={() => setNotesOpen(false)}
            onFocusBody={handleInspectFromModal}
            onFocusMoon={handleInspectMoonFromModal}
          />
        </Suspense>
      )}

      {/* Live Exoplanet Transit Photometry Light Curve Modal */}
      {lightCurveOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading light curve…" />}>
          <LightCurveModal
            isOpen={lightCurveOpen}
            system={activeSystem}
            systems={allStarSystems}
            focusedBodyId={focusedBodyId}
            simDaysRef={simDaysRef}
            isPlaying={isPlaying}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSeekSimDays={handleSeekSimDays}
            onSelectSystem={handleSelectSystem}
            onFocusBody={handleInspectFromModal}
            onClose={() => setLightCurveOpen(false)}
          />
        </Suspense>
      )}

      {/* Keplerian Orbital Paths & Telemetry JSON / PDF Export Modal */}
      {exportModalOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading export tools…" />}>
          <OrbitalExportModal
            isOpen={exportModalOpen}
            system={activeSystem}
            simDaysRef={simDaysRef}
            displayDays={displayDays}
            formattedEpoch={formattedEpoch}
            isPlaying={isPlaying}
            targetTimeScaleDaysPerSec={timeScaleDaysPerSec}
            effectiveTimeScaleDaysPerSec={effectiveTimeScaleState.speed}
            focusedBodyId={focusedBodyId}
            focusedMoonId={focusedMoonId}
            liveTelemetry={liveTelemetry}
            onCaptureViewportSnapshot={() => snapshotDataUrlRef.current?.() ?? null}
            transitEntries={observedTransitLog.filter((item) => item.systemId === activeSystem.id)}
            formatEpochDate={formatSimEpoch}
            onClose={() => setExportModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Exoplanet Surface Viewer 3D Procedural Topography Modal */}
      {surfaceViewerOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading surface viewer…" />}>
          <ExoplanetSurfaceModal
            isOpen={surfaceViewerOpen}
            system={activeSystem}
            systems={allStarSystems}
            focusedBodyId={focusedBodyId}
            cameraEasingCurve={displaySettings.cameraEasingCurve}
            cameraSpringStiffness={displaySettings.cameraSpringStiffness}
            cameraSpringDamping={displaySettings.cameraSpringDamping}
            onSelectPlanet={handleSelectPlanetInSurfaceViewer}
            onClose={() => setSurfaceViewerOpen(false)}
          />
        </Suspense>
      )}

      {/* Mass–Orbit Habitable Zone Clustering Chart Modal */}
      {hzChartOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading habitable zone chart…" />}>
          <HabitableZoneChartModal
            isOpen={hzChartOpen}
            activeSystemId={activeSystem.id}
            onClose={handleCloseHzChart}
            onInspectPlanet={handleInspectPlanetFromHzChart}
          />
        </Suspense>
      )}

      {/* Astronomy & Astrophysics Glossary Modal */}
      {glossaryOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading glossary…" />}>
          <GlossaryModal
            isOpen={glossaryOpen}
            initialTermId={glossaryInitialTermId}
            onClose={() => setGlossaryOpen(false)}
          />
        </Suspense>
      )}

      {/* Extra Dimensions & String Theory Verified Scientific Dossier Modal */}
      {extraDimensionsOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading extra dimensions…" />}>
          <ExtraDimensionsModal
            isOpen={extraDimensionsOpen}
            onClose={() => setExtraDimensionsOpen(false)}
            onOpenGlossaryTerm={(termId) => handleOpenGlossaryTerm(termId)}
            onLaunchStringTheoryView={() => setStringTheoryViewOpen(true)}
          />
        </Suspense>
      )}

      {/* Interactive 3D String Theory & Calabi–Yau Visualization */}
      {stringTheoryViewOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading 3D string view…" />}>
          <StringTheoryView
            isOpen={stringTheoryViewOpen}
            onClose={() => setStringTheoryViewOpen(false)}
            onOpenScientificDossier={() => {
              setStringTheoryViewOpen(false);
              setExtraDimensionsOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* Beyond the Galaxies — Latest 2025–2026 Cosmology & Visual Frontier Modal */}
      {beyondGalaxiesOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading cosmology view…" />}>
          <BeyondGalaxiesModal
            isOpen={beyondGalaxiesOpen}
            initialShellId={beyondGalaxiesInitialShellId}
            onClose={() => setBeyondGalaxiesOpen(false)}
          />
        </Suspense>
      )}

      {/* WebXR VR, AR & Apple visionOS Setup Guide Modal */}
      {xrGuideOpen && !isAppPhone() && (
        <Suspense fallback={<LazyOverlayFallback label="Loading headset guide…" />}>
          <XrSetupGuideModal
            isOpen={xrGuideOpen}
            webXrStatus={webXrStatus}
            isGalaxyView={displaySettings.galaxyView}
            usdzExporting={usdzExporting}
            onToggleVrMode={handleToggleVrMode}
            onToggleArMode={handleToggleArMode}
            onLaunchUsdzAr={handleLaunchUsdzAr}
            onClose={() => setXrGuideOpen(false)}
          />
        </Suspense>
      )}

      {/* Share View & Orbit Path via QR Code Modal */}
      {shareQrOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading QR share…" />}>
          <ShareQrModal
            isOpen={shareQrOpen}
            snapshot={shareViewSnapshot}
            formattedEpoch={formattedEpoch}
            initialIncludeOrbitPath={shareQrIncludeOrbitPath}
            onCaptureViewportSnapshot={() => snapshotDataUrlRef.current?.() ?? null}
            onClose={() => setShareQrOpen(false)}
          />
        </Suspense>
      )}

      {/* Transit & Eclipse Event Log Modal */}
      {transitLogOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading transit log…" />}>
          <TransitEventLogModal
            isOpen={transitLogOpen}
            system={activeSystem}
            currentSimDays={displayDays}
            observedEntries={observedTransitLog}
            formatEpochDate={formatSimEpoch}
            onCaptureViewportSnapshot={() => snapshotDataUrlRef.current?.() ?? null}
            onJumpToEntry={handleJumpToTransitLogEntry}
            onClearObserved={handleClearObservedTransitLog}
            onClose={() => setTransitLogOpen(false)}
          />
        </Suspense>
      )}

      {/* Live NASA Exoplanet Archive TAP System Importer Modal */}
      {exoplanetArchiveOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading exoplanet archive…" />}>
          <ExoplanetArchiveModal
            isOpen={exoplanetArchiveOpen}
            onClose={() => setExoplanetArchiveOpen(false)}
            existingSystemIds={existingSystemIds}
            importedSystems={importedSystems}
            onImportSystem={handleImportExoplanetSystem}
            onSelectSystem={(sysId) => {
              setCelestialVoyageActive(false);
              handleSelectSystem(sysId);
            }}
            onRemoveImportedSystem={handleRemoveImportedSystem}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts Reference Modal */}
      {shortcutsOpen && (
        <Suspense fallback={<LazyOverlayFallback label="Loading shortcuts…" />}>
          <KeyboardShortcutsModal
            isOpen={shortcutsOpen}
            onClose={() => setShortcutsOpen(false)}
          />
        </Suspense>
      )}

      {/* Picked Real HYG Background Star Details Card */}
      {!zenMode && selectedHygStar && (
        <Suspense fallback={<LazyOverlayFallback label="Loading star details…" />}>
          <StarDetailsCard
            star={selectedHygStar}
            foldable={isPhone}
            onClose={() => setSelectedHygStar(null)}
          />
        </Suspense>
      )}

      {walkthroughWanted && bootLoaderHidden && !walkthroughBlocked && (
        <Suspense fallback={null}>
          <FirstVisitWalkthrough
            isPhone={isPhone}
            onClose={closeWalkthrough}
            onOpenGuide={() => {
              closeWalkthrough();
              setGuideOpen(true);
            }}
          />
        </Suspense>
      )}

      {guideOpen && (
        <Suspense fallback={null}>
          <GuideViewer onClose={() => setGuideOpen(false)} />
        </Suspense>
      )}

      {showRecoveredNotice && <RecoveredNotice onClose={() => setShowRecoveredNotice(false)} />}

      {/* Calm Offline Notice Banner */}
      <OfflineBanner />
    </main>
  );
}
