import {
  buildFastTravelSystemDestinations,
} from './fastTravel';
import {
  HabitabilityTier,
  isDistanceInHabitableZone,
} from './habitability';
import { StarSystemData } from './systems';

export type GoToMenuSectionId = 'this-system' | 'other-systems' | 'beyond';

export type GoToMenuItemKind = 'overview' | 'star' | 'planet' | 'system' | 'galaxy';

export interface GoToMenuItem {
  key: string;
  id: string;
  section: GoToMenuSectionId;
  kind: GoToMenuItemKind;
  role: 'menuitem' | 'menuitemradio';
  label: string;
  subtitle?: string;
  swatchColor?: string;
  systemId?: string;
  bodyId?: string;
  isCurrent: boolean;
  isHabitableZone?: boolean;
  matchTier?: HabitabilityTier;
  isDimmed?: boolean;
  distanceLy?: number;
  semiMajorAxisAU?: number;
  orbitalPeriodDays?: number;
}

export interface GoToMenuData {
  thisSystem: GoToMenuItem[];
  otherSystems: GoToMenuItem[];
  beyond: GoToMenuItem[];
  allItems: GoToMenuItem[];
  totalCount: number;
}

export interface BuildGoToMenuOptions {
  focusedBodyId?: string | null;
  galaxyView?: boolean;
  discoveryMode?: boolean;
  discoveryMatchIds?: Record<string, HabitabilityTier>;
}

/**
 * Width budget constants (px) for the fixed dock menu bar so tests and UI
 * share the same non-clipping geometry across 360 / 390 / 430 px phone docks.
 */
export const DOCK_MENU_BAR_SIZING = {
  minButtonSizePx: 44,
  playIconOnlyWidthPx: 44,
  playWithLabelWidthPx: 88,
  goToWidthPx: 136,
  goToTravelingWidthPx: 136,
  gapPx: 8,
  dockHorizontalPaddingPhonePx: 20, // px-2.5 (10px * 2)
  dockHorizontalPaddingSmPx: 28, // sm:px-3.5 (14px * 2)
  playLabelMinViewportPx: 390,
  filterThreshold: 8,
} as const;

export function estimateDockMenuBarWidthPx(params: {
  viewportWidthPx: number;
  isTraveling?: boolean;
}): number {
  const showPlayLabel = params.viewportWidthPx >= DOCK_MENU_BAR_SIZING.playLabelMinViewportPx;
  const playW = showPlayLabel
    ? DOCK_MENU_BAR_SIZING.playWithLabelWidthPx
    : DOCK_MENU_BAR_SIZING.playIconOnlyWidthPx;
  const goToW = params.isTraveling
    ? DOCK_MENU_BAR_SIZING.goToTravelingWidthPx
    : DOCK_MENU_BAR_SIZING.goToWidthPx;
  return playW + DOCK_MENU_BAR_SIZING.gapPx + goToW;
}

/**
 * Pure helper building the ordered sections and items for the dock "Go to" menu:
 * - This system: Overview, host star (full name), every planet in orbital order (full names)
 * - Other star systems: same order as Fast Travel "All systems" (excluding active system)
 * - Beyond: Galaxy & Local Group
 */
export function buildGoToMenuItems(
  systems: StarSystemData[],
  activeSystemId: string,
  options: BuildGoToMenuOptions = {}
): GoToMenuData {
  const {
    focusedBodyId = null,
    galaxyView = false,
    discoveryMode = false,
    discoveryMatchIds,
  } = options;

  const activeSystem =
    systems.find((s) => s.id === activeSystemId) ?? systems[0];

  if (!activeSystem) {
    return {
      thisSystem: [],
      otherSystems: [],
      beyond: [],
      allItems: [],
      totalCount: 0,
    };
  }

  const thisSystem: GoToMenuItem[] = [
    {
      key: 'overview',
      id: 'overview',
      section: 'this-system',
      kind: 'overview',
      role: 'menuitem',
      label: 'Overview',
      subtitle: `${activeSystem.shortLabel} full view`,
      systemId: activeSystem.id,
      isCurrent: !galaxyView && focusedBodyId === null,
    },
    {
      key: `star:${activeSystem.id}:${activeSystem.star.id}`,
      id: activeSystem.star.id,
      section: 'this-system',
      kind: 'star',
      role: 'menuitemradio',
      label: activeSystem.star.name,
      subtitle: activeSystem.star.designation,
      swatchColor: activeSystem.star.swatchColor,
      systemId: activeSystem.id,
      bodyId: activeSystem.star.id,
      isCurrent: !galaxyView && focusedBodyId === activeSystem.star.id,
      isHabitableZone: false,
      isDimmed: false,
    },
  ];

  for (const planet of activeSystem.planets) {
    const matchTier = discoveryMode ? discoveryMatchIds?.[planet.id] : undefined;
    const isCurrent = !galaxyView && focusedBodyId === planet.id;
    const isDimmed = Boolean(discoveryMode && !matchTier && focusedBodyId !== planet.id);
    const isHabitableZone = isDistanceInHabitableZone(activeSystem, planet.semiMajorAxisAU);

    thisSystem.push({
      key: `planet:${activeSystem.id}:${planet.id}`,
      id: planet.id,
      section: 'this-system',
      kind: 'planet',
      role: 'menuitemradio',
      label: planet.name,
      subtitle: planet.designation,
      swatchColor: planet.swatchColor,
      systemId: activeSystem.id,
      bodyId: planet.id,
      isCurrent,
      isHabitableZone,
      matchTier,
      isDimmed,
      semiMajorAxisAU: planet.semiMajorAxisAU,
      orbitalPeriodDays: planet.orbitalPeriodDays,
    });
  }

  const otherSystems: GoToMenuItem[] = buildFastTravelSystemDestinations(
    systems,
    activeSystem.id
  )
    .filter((sysDest) => !sysDest.isActiveSystem)
    .map((sysDest) => ({
      key: `system:${sysDest.systemId}`,
      id: sysDest.systemId,
      section: 'other-systems',
      kind: 'system',
      role: 'menuitemradio',
      label: sysDest.systemName,
      subtitle: `${sysDest.spectralOrClass} · ${sysDest.planetCount} planets`,
      swatchColor: sysDest.starColorHex,
      systemId: sysDest.systemId,
      isCurrent: false,
      distanceLy: sysDest.distanceFromActiveLy,
    }));

  const beyond: GoToMenuItem[] = [
    {
      key: 'beyond:galaxy-local-group',
      id: 'galaxy-local-group',
      section: 'beyond',
      kind: 'galaxy',
      role: 'menuitem',
      label: 'Galaxy & Local Group',
      subtitle: 'Milky Way & nearby galaxies',
      swatchColor: '#a78bfa',
      isCurrent: Boolean(galaxyView),
    },
  ];

  const allItems = [...thisSystem, ...otherSystems, ...beyond];

  return {
    thisSystem,
    otherSystems,
    beyond,
    allItems,
    totalCount: allItems.length,
  };
}

/**
 * Filters Go to menu items across all sections while keeping section order intact.
 */
export function filterGoToMenuItems(data: GoToMenuData, query: string): GoToMenuData {
  const q = query.trim().toLowerCase();
  if (!q) return data;

  const matches = (item: GoToMenuItem): boolean => {
    const hay = `${item.label} ${item.subtitle ?? ''} ${item.id} ${item.systemId ?? ''}`.toLowerCase();
    return hay.includes(q);
  };

  const thisSystem = data.thisSystem.filter(matches);
  const otherSystems = data.otherSystems.filter(matches);
  const beyond = data.beyond.filter(matches);
  const allItems = [...thisSystem, ...otherSystems, ...beyond];

  return {
    thisSystem,
    otherSystems,
    beyond,
    allItems,
    totalCount: allItems.length,
  };
}
