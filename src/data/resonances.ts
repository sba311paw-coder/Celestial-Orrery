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

