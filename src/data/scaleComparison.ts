import { computeEarthSimilarityIndex } from './habitability';
import { CelestialBodyData, STAR_SYSTEMS, StarSystemData } from './systems';

export const EARTH_RADIUS_KM = 6371;

export interface ScaleComparisonBody {
  key: string; // `${system.id}:${body.id}`
  system: StarSystemData;
  body: CelestialBodyData;
  shortLabel: string;
  radiusEarth: number;
  diameterKm: number;
  volumeEarth: number;
  periapsisAU: number;
  apoapsisAU: number;
  esi: number;
}

export interface ScaleComparisonPreset {
  id: string;
  label: string;
  leftKey: string;
  rightKey: string;
}

export interface PairwiseScaleMetrics {
  /** Radius of right body relative to left body (right / left) */
  radiusRatioBtoA: number;
  /** Cross-sectional silhouette area ratio (right / left) */
  areaRatioBtoA: number;
  /** Volume ratio (right / left) */
  volumeRatioBtoA: number;
  /** Mass ratio (right / left) */
  massRatioBtoA: number;
  /** Orbital semi-major axis ratio (right / left) */
  orbitRatioBtoA: number;
  /** Orbital period ratio (right / left) */
  periodRatioBtoA: number;
  /** Surface gravity ratio (right / left) */
  gravityRatioBtoA: number;
  /** Temperature difference in Kelvin (right - left) */
  tempDeltaK: number;
}

export const SCALE_COMPARISON_PRESETS: ScaleComparisonPreset[] = [
  {
    id: 'earth-trappist1e',
    label: 'Earth vs TRAPPIST-1 e',
    leftKey: 'solar:earth',
    rightKey: 'trappist1:trappist-e',
  },
  {
    id: 'earth-kepler186f',
    label: 'Earth vs Kepler-186 f',
    leftKey: 'solar:earth',
    rightKey: 'kepler186:kepler186-f',
  },
  {
    id: 'earth-cancri55e',
    label: 'Earth vs 55 Cancri e',
    leftKey: 'solar:earth',
    rightKey: 'cancri55:cancri-e',
  },
  {
    id: 'jupiter-hd189733b',
    label: 'Jupiter vs HD 189733 b',
    leftKey: 'solar:jupiter',
    rightKey: 'hd189733:hd189733-b',
  },
  {
    id: 'saturn-cancri55f',
    label: 'Saturn vs 55 Cancri f',
    leftKey: 'solar:saturn',
    rightKey: 'cancri55:cancri-f',
  },
  {
    id: 'earth-jupiter',
    label: 'Earth vs Jupiter',
    leftKey: 'solar:earth',
    rightKey: 'solar:jupiter',
  },
];

export function buildScaleComparisonBodies(
  systems: StarSystemData[] = STAR_SYSTEMS
): ScaleComparisonBody[] {
  const result: ScaleComparisonBody[] = [];

  for (const system of systems) {
    for (const body of system.planets) {
      const radiusEarth = body.radiusKm / EARTH_RADIUS_KM;
      const volumeEarth = Math.pow(radiusEarth, 3);
      const periapsisAU = body.semiMajorAxisAU * (1 - body.eccentricity);
      const apoapsisAU = body.semiMajorAxisAU * (1 + body.eccentricity);
      const { esi } = computeEarthSimilarityIndex(body);

      const shortLabel = body.name
        .replace('TRAPPIST-1 ', 'T1-')
        .replace('Kepler-186 ', 'K186-')
        .replace('55 Cancri ', '55 Cnc ');

      result.push({
        key: `${system.id}:${body.id}`,
        system,
        body,
        shortLabel,
        radiusEarth,
        diameterKm: body.radiusKm * 2,
        volumeEarth,
        periapsisAU,
        apoapsisAU,
        esi,
      });
    }
  }

  return result;
}

export function computePairwiseScaleMetrics(
  left: ScaleComparisonBody,
  right: ScaleComparisonBody
): PairwiseScaleMetrics {
  const safeRatio = (num: number, den: number) => (den > 0 ? num / den : 0);
  const radiusRatioBtoA = safeRatio(right.body.radiusKm, left.body.radiusKm);
  return {
    radiusRatioBtoA,
    areaRatioBtoA: radiusRatioBtoA * radiusRatioBtoA,
    volumeRatioBtoA: radiusRatioBtoA * radiusRatioBtoA * radiusRatioBtoA,
    massRatioBtoA: safeRatio(right.body.massEarth, left.body.massEarth),
    orbitRatioBtoA: safeRatio(right.body.semiMajorAxisAU, left.body.semiMajorAxisAU),
    periodRatioBtoA: safeRatio(right.body.orbitalPeriodDays, left.body.orbitalPeriodDays),
    gravityRatioBtoA: safeRatio(right.body.gravityG, left.body.gravityG),
    tempDeltaK: right.body.meanTempK - left.body.meanTempK,
  };
}

export function resolveDefaultComparisonPair(
  activeSystemId: string,
  focusedBodyId: string | null,
  catalog: ScaleComparisonBody[]
): { leftKey: string; rightKey: string } {
  const earthKey = 'solar:earth';
  const defaultRightKey = 'trappist1:trappist-e';

  if (focusedBodyId) {
    const focusedKey = `${activeSystemId}:${focusedBodyId}`;
    const found = catalog.find((b) => b.key === focusedKey);
    if (found) {
      if (found.key === earthKey) {
        return { leftKey: earthKey, rightKey: defaultRightKey };
      }
      return { leftKey: earthKey, rightKey: found.key };
    }
  }

  // If viewing a non-Solar star system in overview, pair Earth against that system's flagship HZ or first planet
  if (activeSystemId !== 'solar') {
    const sysBodies = catalog.filter((b) => b.system.id === activeSystemId);
    const flagship = sysBodies.find((b) => b.body.inHabitableZone) ?? sysBodies[0];
    if (flagship) {
      return { leftKey: earthKey, rightKey: flagship.key };
    }
  }

  return { leftKey: earthKey, rightKey: defaultRightKey };
}

export function formatScaleMultiplier(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '—';
  if (Math.abs(ratio - 1) < 0.015) return '1.00×';
  if (ratio >= 1000) return `${Math.round(ratio).toLocaleString('en-US')}×`;
  if (ratio >= 100) return `${ratio.toFixed(0)}×`;
  if (ratio >= 10) return `${ratio.toFixed(1)}×`;
  if (ratio >= 0.1) return `${ratio.toFixed(2)}×`;
  return `${ratio.toFixed(3)}×`;
}

export function formatOrbitalAu(au: number): string {
  if (au < 0.1) return `${au.toFixed(4)} AU`;
  if (au < 2) return `${au.toFixed(3)} AU`;
  return `${au.toFixed(2)} AU`;
}

export function formatOrbitalPeriodShort(days: number): string {
  if (days < 2) return `${(days * 24).toFixed(1)} hr`;
  if (days >= 730) return `${(days / 365.25).toFixed(2)} yr`;
  return `${days.toFixed(1)} d`;
}
