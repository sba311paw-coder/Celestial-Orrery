import { isDistanceInHabitableZone } from './habitability';
import { computeStarRelativeLayout } from './starClusterCatalog';
import { getStarColorFromTemperature, StarSystemData } from './systems';

export interface FastTravelDestination {
  key: string;
  systemId: string;
  systemName: string;
  systemShortLabel: string;
  planetId: string;
  planetName: string;
  planetType: string;
  swatchColor: string;
  semiMajorAxisAU: number;
  orbitalPeriodDays: number;
  moonCount: number;
  hasRings: boolean;
  isHabitableZone: boolean;
  isActiveSystem: boolean;
}

export interface FastTravelSystemDestination {
  systemId: string;
  systemName: string;
  systemShortLabel: string;
  spectralOrClass: string;
  starColorHex: string;
  planetCount: number;
  distanceFromActiveLy: number;
  isActiveSystem: boolean;
}

export interface FastTravelTransitState {
  systemId: string;
  planetId: string | null;
  planetName: string;
  systemShortLabel: string;
  fromSystemShortLabel?: string;
  distanceLy?: number;
  isInterstellar?: boolean;
  swatchColor: string;
  easingLabel?: string;
}

/**
 * Builds an ordered list of Fast Travel star-system destinations with true 3D
 * interstellar separation (in light-years) from the currently active star system.
 */
export function buildFastTravelSystemDestinations(
  systems: StarSystemData[],
  activeSystemId: string
): FastTravelSystemDestination[] {
  const relativeNodes = computeStarRelativeLayout(activeSystemId);
  const distBySystemId = new Map<string, number>();
  for (const node of relativeNodes) {
    if (node.star.linkedSystemId) {
      distBySystemId.set(node.star.linkedSystemId, node.distanceFromOriginLy);
    }
  }

  return systems
    .map((sys) => ({
      systemId: sys.id,
      systemName: sys.name,
      systemShortLabel: sys.shortLabel,
      spectralOrClass: sys.star.spectralOrClass,
      starColorHex: getStarColorFromTemperature(sys.starTempK).swatchHex,
      planetCount: sys.planets.length,
      distanceFromActiveLy: sys.id === activeSystemId ? 0 : (distBySystemId.get(sys.id) ?? 0),
      isActiveSystem: sys.id === activeSystemId,
    }))
    .sort((a, b) => {
      if (a.isActiveSystem !== b.isActiveSystem) return a.isActiveSystem ? -1 : 1;
      return a.distanceFromActiveLy - b.distanceFromActiveLy;
    });
}

/**
 * Builds an ordered list of Fast Travel planet destinations across the active system
 * (or all star systems), preserving orbital order from innermost to outermost planet.
 */
export function buildFastTravelDestinations(
  systems: StarSystemData[],
  activeSystemId: string,
  scope: 'current' | 'all' = 'current'
): FastTravelDestination[] {
  const orderedSystems =
    scope === 'current'
      ? systems.filter((s) => s.id === activeSystemId)
      : [
          ...systems.filter((s) => s.id === activeSystemId),
          ...systems.filter((s) => s.id !== activeSystemId),
        ];

  const list: FastTravelDestination[] = [];
  for (const sys of orderedSystems) {
    const isActiveSystem = sys.id === activeSystemId;
    for (const planet of sys.planets) {
      const isHabitableZone = isDistanceInHabitableZone(sys, planet.semiMajorAxisAU);
      list.push({
        key: `${sys.id}:${planet.id}`,
        systemId: sys.id,
        systemName: sys.name,
        systemShortLabel: sys.shortLabel,
        planetId: planet.id,
        planetName: planet.name,
        planetType: planet.designation,
        swatchColor: planet.swatchColor,
        semiMajorAxisAU: planet.semiMajorAxisAU,
        orbitalPeriodDays: planet.orbitalPeriodDays,
        moonCount: planet.moons?.length ?? 0,
        hasRings: Boolean(planet.rings),
        isHabitableZone,
        isActiveSystem,
      });
    }
  }
  return list;
}

/**
 * Filters Fast Travel planet destinations by planet name, type, or host star system name.
 */
export function filterFastTravelDestinations(
  destinations: FastTravelDestination[],
  query: string
): FastTravelDestination[] {
  const q = query.trim().toLowerCase();
  if (!q) return destinations;
  return destinations.filter((dest) => {
    const hay = `${dest.planetName} ${dest.planetType} ${dest.systemName} ${dest.systemShortLabel}`.toLowerCase();
    return hay.includes(q);
  });
}

export function formatFastTravelDistanceAU(au: number): string {
  if (au < 0.1) return `${au.toFixed(4)} AU`;
  if (au < 1) return `${au.toFixed(3)} AU`;
  if (au < 10) return `${au.toFixed(2)} AU`;
  return `${au.toFixed(1)} AU`;
}

export function formatFastTravelPeriod(days: number): string {
  if (days < 10) return `${days.toFixed(2)} d`;
  if (days < 730) return `${days.toFixed(1)} d`;
  return `${(days / 365.25).toFixed(1)} yr`;
}
