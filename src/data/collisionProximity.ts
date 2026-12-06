import { CelestialBodyData, StarSystemData } from './systems';
import { SOLAR_MASS_IN_EARTH } from './telemetryFormatters';

export type ProximitySeverity = 'advisory' | 'caution' | 'critical';

export interface ProximitySeverityStyle {
  severity: ProximitySeverity;
  label: string;
  colorHex: number;
  cssHex: string;
  accentHex: number;
  badgeBorderClass: string;
  badgeTextClass: string;
}

export interface ProximityPairConfig {
  id: string;
  bodyA: CelestialBodyData;
  bodyB: CelestialBodyData;
  indexA: number; // -1 for host star, >= 0 for system.planets index
  indexB: number;
  isStarPair: boolean;
  mutualHillAU: number;
  minExpectedGapAU: number;
  thresholdAU: number;
}

export interface ProximityEvaluation {
  isWithinThreshold: boolean;
  distanceAU: number;
  distanceMillionKm: number;
  hillRatio: number;
  normalizedCloseness: number; // 0 at threshold, 1 at minimum expected separation
  severity: ProximitySeverity;
  style: ProximitySeverityStyle;
}

export const PROXIMITY_LEGEND_ITEMS: ReadonlyArray<{
  severity: ProximitySeverity;
  label: string;
  cssHex: string;
}> = [
  { severity: 'critical', label: 'Critical (≤10.5 R_H)', cssHex: '#f43f5e' },
  { severity: 'caution', label: 'Caution', cssHex: '#f59e0b' },
  { severity: 'advisory', label: 'Close Pass', cssHex: '#22d3ee' },
];

export function getProximitySeverityStyle(severity: ProximitySeverity): ProximitySeverityStyle {
  switch (severity) {
    case 'critical':
      return {
        severity: 'critical',
        label: 'Critical',
        colorHex: 0xf43f5e,
        cssHex: '#f43f5e',
        accentHex: 0xfda4af,
        badgeBorderClass: 'border-rose-500/75',
        badgeTextClass: 'text-rose-200',
      };
    case 'caution':
      return {
        severity: 'caution',
        label: 'Caution',
        colorHex: 0xf59e0b,
        cssHex: '#f59e0b',
        accentHex: 0xfde68a,
        badgeBorderClass: 'border-amber-400/70',
        badgeTextClass: 'text-amber-200',
      };
    case 'advisory':
    default:
      return {
        severity: 'advisory',
        label: 'Close Pass',
        colorHex: 0x22d3ee,
        cssHex: '#22d3ee',
        accentHex: 0xa5f3fc,
        badgeBorderClass: 'border-cyan-400/65',
        badgeTextClass: 'text-cyan-200',
      };
  }
}

/**
 * Computes the Mutual Hill Radius (in AU) for two orbiting planets around a host star:
 * R_{H,m} = ((m_1 + m_2) / (3 * M_star))^(1/3) * (a_1 + a_2) / 2
 */
export function computeMutualHillRadiusAU(
  bodyA: CelestialBodyData,
  bodyB: CelestialBodyData,
  starMassSolar: number
): number {
  const safeStarSolar = Math.max(0.01, starMassSolar);
  const combinedPlanetSolar =
    Math.max(1e-6, bodyA.massEarth + bodyB.massEarth) / SOLAR_MASS_IN_EARTH;
  const meanA = Math.max(1e-4, (bodyA.semiMajorAxisAU + bodyB.semiMajorAxisAU) * 0.5);
  return Math.cbrt(combinedPlanetSolar / (3 * safeStarSolar)) * meanA;
}

/**
 * Dynamically calculates candidate body pairs and their close-approach detection
 * thresholds based on orbital spacing, eccentricities, and mutual Hill radii.
 */
export function buildCollisionProximityPairs(system: StarSystemData): ProximityPairConfig[] {
  const pairs: ProximityPairConfig[] = [];

  if (system.planets.length === 0) return pairs;

  const indexedPlanets = system.planets
    .map((planet, index) => ({ planet, index }))
    .filter((entry) => entry.planet.semiMajorAxisAU > 0)
    .sort((a, b) => a.planet.semiMajorAxisAU - b.planet.semiMajorAxisAU);

  // Single-planet ultra-close Hot Jupiter systems (e.g. HD 189733 b):
  // track star-planet tidal close-approach proximity instead of returning empty.
  if (indexedPlanets.length === 1) {
    const only = indexedPlanets[0];
    const p = only.planet;
    const periAU = p.semiMajorAxisAU * (1 - p.eccentricity);
    const planetHillAU = computeMutualHillRadiusAU(p, p, system.starMassSolar) * 0.7937; // single-body R_H
    const thresholdAU = Math.max(periAU * 1.18, p.semiMajorAxisAU * 1.08);
    pairs.push({
      id: `prox-star-${p.id}`,
      bodyA: system.star,
      bodyB: p,
      indexA: -1,
      indexB: only.index,
      isStarPair: true,
      mutualHillAU: Math.max(1e-5, planetHillAU),
      minExpectedGapAU: Math.max(1e-4, periAU * 0.92),
      thresholdAU,
    });
    return pairs;
  }

  for (let i = 0; i < indexedPlanets.length; i++) {
    for (let j = i + 1; j < indexedPlanets.length; j++) {
      const a = indexedPlanets[i];
      const b = indexedPlanets[j];
      const isAdjacent = j === i + 1;
      const aIn = a.planet.semiMajorAxisAU;
      const aOut = b.planet.semiMajorAxisAU;
      const orbitRatio = aOut / Math.max(1e-5, aIn);

      // Evaluate all adjacent orbital neighbors plus next-nearest tightly packed pairs
      if (!isAdjacent && (j - i > 2 || orbitRatio > 2.2)) {
        continue;
      }

      const mutualHillAU = computeMutualHillRadiusAU(
        a.planet,
        b.planet,
        system.starMassSolar
      );
      const nominalGapAU = Math.max(1e-4, aOut - aIn);
      const apoIn = aIn * (1 + a.planet.eccentricity);
      const periOut = aOut * (1 - b.planet.eccentricity);
      const minExpectedGapAU = Math.max(nominalGapAU * 0.25, periOut - apoIn);

      // Dynamic close-approach radius: combines mutual Hill stability zone (14 R_H)
      // with orbital conjunction corridor (1.42x radial spacing), capped so markers
      // cleanly activate only during genuine close passes.
      const hillWindowAU = mutualHillAU * (isAdjacent ? 14.0 : 11.5);
      const geometricWindowAU = nominalGapAU * (isAdjacent ? 1.46 : 1.18);
      const maxWindowCapAU = (aIn + aOut) * (isAdjacent ? 0.56 : 0.42);
      const thresholdAU = Math.min(
        maxWindowCapAU,
        Math.max(hillWindowAU, geometricWindowAU)
      );

      if (thresholdAU <= minExpectedGapAU * 0.95) continue;

      pairs.push({
        id: `prox-${a.planet.id}-${b.planet.id}`,
        bodyA: a.planet,
        bodyB: b.planet,
        indexA: a.index,
        indexB: b.index,
        isStarPair: false,
        mutualHillAU,
        minExpectedGapAU,
        thresholdAU,
      });
    }
  }

  return pairs;
}

/**
 * Evaluates instantaneous proximity severity and instability metrics for a candidate pair
 * given its live physical 3D separation in AU.
 */
export function evaluatePairProximity(
  pair: ProximityPairConfig,
  distanceAU: number
): ProximityEvaluation {
  const safeDistAU = Math.max(0, Number.isFinite(distanceAU) ? distanceAU : Infinity);
  const isWithinThreshold = safeDistAU <= pair.thresholdAU;
  const hillRatio = safeDistAU / Math.max(1e-6, pair.mutualHillAU);

  const span = Math.max(1e-5, pair.thresholdAU - pair.minExpectedGapAU);
  const normalizedCloseness = Math.max(
    0,
    Math.min(1, 1 - (safeDistAU - pair.minExpectedGapAU) / span)
  );

  let severity: ProximitySeverity = 'advisory';
  if (isWithinThreshold) {
    if (hillRatio <= 10.5 || normalizedCloseness >= 0.78) {
      severity = 'critical';
    } else if (hillRatio <= 18.0 || normalizedCloseness >= 0.42) {
      severity = 'caution';
    }
  }

  return {
    isWithinThreshold,
    distanceAU: safeDistAU,
    distanceMillionKm: safeDistAU * 149.59787,
    hillRatio,
    normalizedCloseness,
    severity,
    style: getProximitySeverityStyle(severity),
  };
}

export function formatProximityDistanceAU(distanceAU: number): string {
  if (!Number.isFinite(distanceAU)) return '—';
  if (distanceAU < 0.01) return `${distanceAU.toFixed(4)} AU`;
  if (distanceAU < 0.1) return `${distanceAU.toFixed(3)} AU`;
  if (distanceAU < 10) return `${distanceAU.toFixed(2)} AU`;
  return `${distanceAU.toFixed(1)} AU`;
}

export function shortProximityBodyName(name: string): string {
  return name
    .replace('TRAPPIST-1 ', 'T1-')
    .replace('Kepler-186 ', 'K186-')
    .replace('55 Cancri ', '55C-')
    .replace('HD 189733 ', 'HD-')
    .replace(/\s*\([^)]*\)/g, '');
}
