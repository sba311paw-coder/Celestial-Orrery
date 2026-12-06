import { CelestialBodyData, StarSystemData } from './systems';

export interface OrbitalResonance {
  id: string;
  innerBody: CelestialBodyData;
  outerBody: CelestialBodyData;
  ratioLabel: string;
  p: number;
  q: number;
  actualRatio: number;
  deviationPct: number;
  isAdjacent: boolean;
}

const CANDIDATE_RESONANCES: Array<[number, number]> = [
  // First-order mean-motion resonances (q+1 : q)
  [2, 1],
  [3, 2],
  [4, 3],
  [5, 4],
  [6, 5],
  // Second-order resonances
  [3, 1],
  [5, 3],
  [7, 5],
  // Third-order resonances
  [4, 1],
  [5, 2],
  [7, 4],
  [8, 5],
];

export function shortResonanceBodyName(name: string): string {
  return name
    .replace('TRAPPIST-1 ', 'T1-')
    .replace('Kepler-186 ', 'K186-')
    .replace('55 Cancri ', '55 Cnc ')
    .replace(/\s*\([^)]*\)/g, '');
}

/**
 * Detects low-order mean-motion orbital resonances (p:q) among planets
 * in a planetary system within a strict 2.0% period-ratio tolerance.
 */
export function detectSystemResonances(
  system: StarSystemData,
  maxDeviationPct = 2.0
): OrbitalResonance[] {
  const sorted = [...system.planets]
    .filter((p) => p.orbitalPeriodDays > 0)
    .sort((a, b) => a.orbitalPeriodDays - b.orbitalPeriodDays);

  if (sorted.length < 2) return [];

  const detected: OrbitalResonance[] = [];

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const innerBody = sorted[i];
      const outerBody = sorted[j];
      const actualRatio = outerBody.orbitalPeriodDays / innerBody.orbitalPeriodDays;

      let bestMatch: { p: number; q: number; devPct: number } | null = null;

      for (const [p, q] of CANDIDATE_RESONANCES) {
        const target = p / q;
        const devPct = (Math.abs(actualRatio - target) / target) * 100;
        if (devPct <= maxDeviationPct) {
          if (!bestMatch || devPct < bestMatch.devPct) {
            bestMatch = { p, q, devPct };
          }
        }
      }

      if (bestMatch) {
        detected.push({
          id: `${innerBody.id}-${outerBody.id}-${bestMatch.p}:${bestMatch.q}`,
          innerBody,
          outerBody,
          ratioLabel: `${bestMatch.p}:${bestMatch.q}`,
          p: bestMatch.p,
          q: bestMatch.q,
          actualRatio,
          deviationPct: bestMatch.devPct,
          isAdjacent: j === i + 1,
        });
      }
    }
  }

  // Sort adjacent resonances first, then by order (p - q), then by lowest deviation
  detected.sort((a, b) => {
    if (a.isAdjacent !== b.isAdjacent) return a.isAdjacent ? -1 : 1;
    const orderDiff = a.p - a.q - (b.p - b.q);
    if (orderDiff !== 0) return orderDiff;
    return a.deviationPct - b.deviationPct;
  });

  return detected;
}

export interface NeighborPeriodComparison {
  neighbor: CelestialBodyData;
  position: 'inner' | 'outer';
  actualRatio: number;
  nearestRatioLabel: string;
  deviationPct: number;
}

/**
 * Finds the immediate inner and outer neighboring planets for a body and
 * computes their period ratio and nearest simple integer resonance.
 */
export function getNeighborPeriodComparisons(
  system: StarSystemData,
  bodyId: string
): NeighborPeriodComparison[] {
  const sorted = [...system.planets]
    .filter((p) => p.orbitalPeriodDays > 0)
    .sort((a, b) => a.orbitalPeriodDays - b.orbitalPeriodDays);

  const idx = sorted.findIndex((p) => p.id === bodyId);
  if (idx === -1) return [];

  const targetBody = sorted[idx];
  const results: NeighborPeriodComparison[] = [];

  const compare = (neighbor: CelestialBodyData, position: 'inner' | 'outer') => {
    const actualRatio =
      position === 'outer'
        ? neighbor.orbitalPeriodDays / targetBody.orbitalPeriodDays
        : targetBody.orbitalPeriodDays / neighbor.orbitalPeriodDays;

    let bestLabel = '2:1';
    let bestDev = Infinity;
    for (const [p, q] of CANDIDATE_RESONANCES) {
      const target = p / q;
      const devPct = (Math.abs(actualRatio - target) / target) * 100;
      if (devPct < bestDev) {
        bestDev = devPct;
        bestLabel = `${p}:${q}`;
      }
    }

    results.push({
      neighbor,
      position,
      actualRatio,
      nearestRatioLabel: bestLabel,
      deviationPct: bestDev,
    });
  };

  if (idx > 0) compare(sorted[idx - 1], 'inner');
  if (idx < sorted.length - 1) compare(sorted[idx + 1], 'outer');

  return results;
}

export type ResonanceHarmonicFamily =
  | '2:1'
  | '3:2'
  | 'tight-first'
  | 'second-order'
  | 'higher-order';

export type ResonanceStabilityTier = 'locked' | 'strong' | 'near';

export interface ResonanceHarmonicStyle {
  family: ResonanceHarmonicFamily;
  familyLabel: string;
  colorHex: number;
  cssHex: string;
  accentHex: number;
  accentCssHex: string;
  badgeBorderClass: string;
  badgeTextClass: string;
  stabilityTier: ResonanceStabilityTier;
  stabilityLabel: string;
  order: number;
}

export const RESONANCE_MAP_LEGEND_ITEMS: ReadonlyArray<{
  family: ResonanceHarmonicFamily;
  label: string;
  cssHex: string;
}> = [
  { family: '2:1', label: '2:1', cssHex: '#34d399' },
  { family: '3:2', label: '3:2', cssHex: '#fbbf24' },
  { family: 'tight-first', label: '4:3 / 5:4', cssHex: '#38bdf8' },
  { family: 'second-order', label: '3:1 / 5:3', cssHex: '#a78bfa' },
  { family: 'higher-order', label: '5:2 / 8:5', cssHex: '#fb7185' },
];

/**
 * Maps an integer mean-motion resonance ratio (p:q) and period-ratio deviation
 * to a consistent color-coded harmonic palette and stability classification.
 */
export function getResonanceHarmonicStyle(
  p: number,
  q: number,
  deviationPct = 0
): ResonanceHarmonicStyle {
  const order = Math.max(1, Math.abs(p - q));
  const absDev = Math.abs(deviationPct);
  const stabilityTier: ResonanceStabilityTier =
    absDev <= 0.6 ? 'locked' : absDev <= 1.3 ? 'strong' : 'near';
  const stabilityLabel =
    stabilityTier === 'locked'
      ? 'Tight Lock'
      : stabilityTier === 'strong'
        ? 'Stable Harmonic'
        : 'Near-Resonant';

  if (p === 2 && q === 1) {
    return {
      family: '2:1',
      familyLabel: '2:1 Harmonic',
      colorHex: 0x34d399,
      cssHex: '#34d399',
      accentHex: 0xa7f3d0,
      accentCssHex: '#a7f3d0',
      badgeBorderClass: 'border-emerald-400/70',
      badgeTextClass: 'text-emerald-200',
      stabilityTier,
      stabilityLabel,
      order,
    };
  }
  if (p === 3 && q === 2) {
    return {
      family: '3:2',
      familyLabel: '3:2 Harmonic',
      colorHex: 0xfbbf24,
      cssHex: '#fbbf24',
      accentHex: 0xfef08a,
      accentCssHex: '#fef08a',
      badgeBorderClass: 'border-amber-400/70',
      badgeTextClass: 'text-amber-200',
      stabilityTier,
      stabilityLabel,
      order,
    };
  }
  if (order === 1) {
    return {
      family: 'tight-first',
      familyLabel: '1st-Order Chain',
      colorHex: 0x38bdf8,
      cssHex: '#38bdf8',
      accentHex: 0xbae6fd,
      accentCssHex: '#bae6fd',
      badgeBorderClass: 'border-sky-400/70',
      badgeTextClass: 'text-sky-200',
      stabilityTier,
      stabilityLabel,
      order,
    };
  }
  if (order === 2) {
    return {
      family: 'second-order',
      familyLabel: '2nd-Order Harmonic',
      colorHex: 0xa78bfa,
      cssHex: '#a78bfa',
      accentHex: 0xddd6fe,
      accentCssHex: '#ddd6fe',
      badgeBorderClass: 'border-violet-400/70',
      badgeTextClass: 'text-violet-200',
      stabilityTier,
      stabilityLabel,
      order,
    };
  }
  return {
    family: 'higher-order',
    familyLabel: 'Higher-Order Lock',
    colorHex: 0xfb7185,
    cssHex: '#fb7185',
    accentHex: 0xfecdd3,
    accentCssHex: '#fecdd3',
    badgeBorderClass: 'border-rose-400/70',
    badgeTextClass: 'text-rose-200',
    stabilityTier,
    stabilityLabel,
    order,
  };
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Computes a smooth, star-avoiding quadratic Bézier control point for a 3D harmonic
 * arc linking two orbiting planets. Writes directly into `out` for zero GC in render loops.
 */
export function computeResonanceArcControlPoint(
  innerPos: Vec3Like,
  outerPos: Vec3Like,
  pairIndex: number,
  out: Vec3Like
): Vec3Like {
  const rIn = Math.hypot(innerPos.x, innerPos.z);
  const rOut = Math.hypot(outerPos.x, outerPos.z);
  const safeRIn = Math.max(0.001, rIn);
  const safeROut = Math.max(0.001, rOut);

  const uInX = innerPos.x / safeRIn;
  const uInZ = innerPos.z / safeRIn;
  const uOutX = outerPos.x / safeROut;
  const uOutZ = outerPos.z / safeROut;

  let bisX = uInX + uOutX;
  let bisZ = uInZ + uOutZ;
  const bisLen = Math.hypot(bisX, bisZ);

  if (bisLen < 0.14) {
    // Planets are nearly opposite across the host star: bow gracefully around the star
    const sideSign = pairIndex % 2 === 0 ? 1 : -1;
    bisX = -uInZ * sideSign;
    bisZ = uInX * sideSign;
  } else {
    bisX /= bisLen;
    bisZ /= bisLen;
  }

  const midR = (rIn + rOut) * 0.5;
  const chordDist = Math.hypot(outerPos.x - innerPos.x, outerPos.z - innerPos.z);
  const rawMidX = (innerPos.x + outerPos.x) * 0.5;
  const rawMidZ = (innerPos.z + outerPos.z) * 0.5;
  const rawMidR = Math.hypot(rawMidX, rawMidZ);

  // Pull the control point radially outward when planets are separated by a wide angle
  // so the harmonic arc curves cleanly around the host star rather than piercing through it.
  const targetR = Math.max(rawMidR, midR * 1.04);
  const ctrlX = bisX * targetR;
  const ctrlZ = bisZ * targetR;

  // Elevate gracefully above the ecliptic with subtle per-pair stagger to prevent collisions
  const baseLift = Math.max(1.8, Math.min(18.0, chordDist * 0.24 + Math.abs(rOut - rIn) * 0.14));
  const staggerLift = (pairIndex % 4) * Math.max(0.55, midR * 0.032);
  const ctrlY = (innerPos.y + outerPos.y) * 0.5 + baseLift + staggerLift;

  out.x = ctrlX;
  out.y = ctrlY;
  out.z = ctrlZ;
  return out;
}


