/**
 * Auto-Animate Orbital Transitions planner for Celestial-Orrery.
 * Generates a curated sequence of orbital viewpoints across any star system
 * (overview, host star, inner terrestrial worlds, habitable zone, and outer giants)
 * with smooth camera perspective choreography and configurable dwell timing.
 */

import { StarSystemData } from './systems';

export type AutoTransitionCameraMode = 'system-follow' | 'isometric' | 'top-down';

export interface OrbitalTransitionWaypoint {
  id: string;
  systemId: string;
  bodyId: string | null;
  label: string;
  subtitle: string;
  cameraMode: AutoTransitionCameraMode;
  /** Relative dwell multiplier (1.0 = base dwell interval) */
  dwellFactor: number;
  swatchColor: string;
}

export const AUTO_TRANSITION_DWELL_PRESETS_SEC = [5, 8, 12] as const;

export type AutoTransitionDwellSec = (typeof AUTO_TRANSITION_DWELL_PRESETS_SEC)[number];

/**
 * Builds an ordered orbital tour sequence for the active star system:
 *   1. Full System Isometric Overview
 *   2. Host Star close-up
 *   3. Every planet in outward semi-major axis order
 *   4. Top-Down Orbital Plane Overview (showing resonance & phase geometry)
 */
export function buildOrbitalTransitionSequence(
  system: StarSystemData
): OrbitalTransitionWaypoint[] {
  const waypoints: OrbitalTransitionWaypoint[] = [
    {
      id: `${system.id}:overview-iso`,
      systemId: system.id,
      bodyId: null,
      label: `${system.shortLabel} Overview`,
      subtitle: `${system.planets.length} worlds · Isometric view`,
      cameraMode: 'isometric',
      dwellFactor: 1.0,
      swatchColor: system.star.swatchColor,
    },
    {
      id: `${system.id}:star:${system.star.id}`,
      systemId: system.id,
      bodyId: system.star.id,
      label: system.star.name,
      subtitle: `${system.star.spectralOrClass} · Host Star`,
      cameraMode: 'system-follow',
      dwellFactor: 0.85,
      swatchColor: system.star.swatchColor,
    },
  ];

  const sortedPlanets = [...system.planets].sort(
    (a, b) => a.semiMajorAxisAU - b.semiMajorAxisAU
  );

  for (const planet of sortedPlanets) {
    const distLabel =
      planet.semiMajorAxisAU >= 1
        ? `${planet.semiMajorAxisAU.toFixed(2)} AU`
        : `${planet.semiMajorAxisAU.toFixed(3)} AU`;
    const hzSuffix = planet.inHabitableZone ? ' · Habitable Zone' : '';
    waypoints.push({
      id: `${system.id}:planet:${planet.id}`,
      systemId: system.id,
      bodyId: planet.id,
      label: planet.name,
      subtitle: `${distLabel} · ${planet.orbitalPeriodDays < 10 ? planet.orbitalPeriodDays.toFixed(2) : Math.round(planet.orbitalPeriodDays)}d orbit${hzSuffix}`,
      cameraMode: 'system-follow',
      dwellFactor: planet.inHabitableZone ? 1.15 : 1.0,
      swatchColor: planet.swatchColor,
    });
  }

  waypoints.push({
    id: `${system.id}:overview-top`,
    systemId: system.id,
    bodyId: null,
    label: `${system.shortLabel} Ecliptic Map`,
    subtitle: 'Top-down orbital phase geometry',
    cameraMode: 'top-down',
    dwellFactor: 1.0,
    swatchColor: '#38bdf8',
  });

  return waypoints;
}

export function stepOrbitalTransitionIndex(
  currentIndex: number,
  sequenceLength: number,
  delta: 1 | -1
): number {
  if (sequenceLength <= 0) return 0;
  return ((currentIndex + delta) % sequenceLength + sequenceLength) % sequenceLength;
}

export function computeWaypointDwellMs(
  baseDwellSec: number,
  waypoint: OrbitalTransitionWaypoint
): number {
  const safeBase = Math.max(3, Math.min(30, baseDwellSec));
  return Math.round(safeBase * waypoint.dwellFactor * 1000);
}
