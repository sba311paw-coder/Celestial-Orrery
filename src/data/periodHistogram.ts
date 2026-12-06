import {
  detectSystemResonances,
  getResonanceHarmonicStyle,
  shortResonanceBodyName,
} from './resonances';
import { CelestialBodyData, MoonSpec, StarSystemData } from './systems';

export type PeriodHistogramScope = 'planets' | 'all-bodies';
export type PeriodHistogramScale = 'log' | 'linear';

export interface PeriodHistogramEntry {
  id: string;
  bodyId: string;
  moonId?: string;
  name: string;
  shortName: string;
  kind: 'planet' | 'moon';
  parentName?: string;
  periodDays: number;
  isRetrograde: boolean;
  relativeToMin: number;
  relativeToRef: number;
  swatchColor: string;
  isHabitableZone: boolean;
  adjacentRatioFromPrev: number | null;
  adjacentHarmonicLabel: string | null;
  adjacentHarmonicDeviationPct: number | null;
  adjacentHarmonicColor: string | null;
}

export interface PeriodHarmonicLink {
  id: string;
  innerIndex: number;
  outerIndex: number;
  innerId: string;
  outerId: string;
  innerName: string;
  outerName: string;
  ratioLabel: string;
  p: number;
  q: number;
  actualRatio: number;
  deviationPct: number;
  cssHex: string;
  isAdjacent: boolean;
  kind: 'planet-pair' | 'moon-pair';
  lane: number;
}

export interface HarmonicReferenceLine {
  id: string;
  label: string;
  multiplier: number;
  periodDays: number;
  cssHex: string;
  isReference: boolean;
}

export interface PeriodHistogramData {
  systemId: string;
  systemName: string;
  scope: PeriodHistogramScope;
  entries: PeriodHistogramEntry[];
  harmonicLinks: PeriodHarmonicLink[];
  referenceEntry: PeriodHistogramEntry | null;
  minPeriodDays: number;
  maxPeriodDays: number;
  hasMoons: boolean;
  moonCount: number;
}

const HARMONIC_CANDIDATES: ReadonlyArray<readonly [number, number]> = [
  [2, 1],
  [3, 2],
  [4, 3],
  [5, 4],
  [3, 1],
  [5, 3],
  [4, 1],
  [5, 2],
  [8, 5],
];

const REFERENCE_HARMONIC_MULTIPLIERS: ReadonlyArray<{
  id: string;
  label: string;
  multiplier: number;
  cssHex: string;
  isReference?: boolean;
}> = [
  { id: '1:2', label: '½× (1:2)', multiplier: 0.5, cssHex: '#34d399' },
  { id: '2:3', label: '⅔× (2:3)', multiplier: 2 / 3, cssHex: '#fbbf24' },
  { id: '1:1', label: '1× Ref', multiplier: 1, cssHex: '#22d3ee', isReference: true },
  { id: '4:3', label: '4:3×', multiplier: 4 / 3, cssHex: '#38bdf8' },
  { id: '3:2', label: '3:2×', multiplier: 1.5, cssHex: '#fbbf24' },
  { id: '2:1', label: '2:1×', multiplier: 2, cssHex: '#34d399' },
  { id: '5:2', label: '5:2×', multiplier: 2.5, cssHex: '#fb7185' },
  { id: '3:1', label: '3:1×', multiplier: 3, cssHex: '#a78bfa' },
  { id: '4:1', label: '4:1×', multiplier: 4, cssHex: '#fb7185' },
];

export function compactHistogramLabel(name: string, kind: 'planet' | 'moon'): string {
  const short = shortResonanceBodyName(name).trim();
  if (kind === 'moon') {
    return short.length <= 6 ? short : short.slice(0, 5);
  }
  if (short.startsWith('T1-')) return short.slice(3);
  if (short.startsWith('K186-')) return short.slice(5);
  if (short.startsWith('55 Cnc ')) return short.slice(7);
  if (short.length <= 5) return short;
  // Standard 3-letter astronomy abbreviations for Solar System planets
  const abbrevMap: Record<string, string> = {
    Mercury: 'Mer',
    Venus: 'Ven',
    Earth: 'Ear',
    Mars: 'Mar',
    Jupiter: 'Jup',
    Saturn: 'Sat',
    Uranus: 'Ura',
    Neptune: 'Nep',
  };
  if (abbrevMap[short]) return abbrevMap[short];
  return short.slice(0, 5);
}

export function formatPeriodCompact(periodDays: number): string {
  const abs = Math.abs(periodDays);
  if (!Number.isFinite(abs) || abs <= 0) return '—';
  if (abs < 1) return `${abs.toFixed(2)} d`;
  if (abs < 10) return `${abs.toFixed(2)} d`;
  if (abs < 100) return `${abs.toFixed(1)} d`;
  if (abs < 730) return `${Math.round(abs)} d`;
  const years = abs / 365.25;
  if (years < 10) return `${years.toFixed(2)} yr`;
  if (years < 100) return `${years.toFixed(1)} yr`;
  return `${Math.round(years)} yr`;
}

export function matchNearestHarmonicRatio(
  ratio: number,
  maxDeviationPct = 2.5
): { p: number; q: number; ratioLabel: string; deviationPct: number; cssHex: string } | null {
  if (!Number.isFinite(ratio) || ratio <= 1.05) return null;
  let best: { p: number; q: number; deviationPct: number } | null = null;
  for (const [p, q] of HARMONIC_CANDIDATES) {
    const target = p / q;
    const devPct = (Math.abs(ratio - target) / target) * 100;
    if (devPct <= maxDeviationPct && (!best || devPct < best.deviationPct)) {
      best = { p, q, deviationPct: devPct };
    }
  }
  if (!best) return null;
  const style = getResonanceHarmonicStyle(best.p, best.q, best.deviationPct);
  return {
    p: best.p,
    q: best.q,
    ratioLabel: `${best.p}:${best.q}`,
    deviationPct: best.deviationPct,
    cssHex: style.cssHex,
  };
}

/**
 * Assign non-overlapping horizontal lane indices to bracket intervals [innerIndex, outerIndex]
 * using greedy interval coloring so harmonic arches stay clean and legible.
 */
function assignBracketLanes(links: Omit<PeriodHarmonicLink, 'lane'>[]): PeriodHarmonicLink[] {
  const laneEnds: number[] = [];
  const sorted = [...links].sort((a, b) => {
    const spanA = a.outerIndex - a.innerIndex;
    const spanB = b.outerIndex - b.innerIndex;
    if (spanA !== spanB) return spanA - spanB;
    return a.innerIndex - b.innerIndex;
  });

  return sorted.map((link) => {
    let assigned = -1;
    for (let lane = 0; lane < laneEnds.length; lane++) {
      if (link.innerIndex >= laneEnds[lane]) {
        assigned = lane;
        laneEnds[lane] = link.outerIndex;
        break;
      }
    }
    if (assigned === -1) {
      assigned = laneEnds.length;
      laneEnds.push(link.outerIndex);
    }
    return { ...link, lane: assigned };
  });
}

function collectSiblingMoonResonances(
  planets: CelestialBodyData[],
  indexById: Map<string, number>,
  maxDeviationPct: number
): Omit<PeriodHarmonicLink, 'lane'>[] {
  const links: Omit<PeriodHarmonicLink, 'lane'>[] = [];
  for (const planet of planets) {
    const moons: MoonSpec[] = (planet.moons ?? []).filter(
      (m) => Math.abs(m.orbitalPeriodDays) > 0
    );
    if (moons.length < 2) continue;
    const sortedMoons = [...moons].sort(
      (a, b) => Math.abs(a.orbitalPeriodDays) - Math.abs(b.orbitalPeriodDays)
    );
    for (let i = 0; i < sortedMoons.length; i++) {
      for (let j = i + 1; j < sortedMoons.length; j++) {
        const inner = sortedMoons[i];
        const outer = sortedMoons[j];
        const ratio = Math.abs(outer.orbitalPeriodDays) / Math.abs(inner.orbitalPeriodDays);
        const match = matchNearestHarmonicRatio(ratio, maxDeviationPct);
        if (!match) continue;
        const innerId = `${planet.id}:${inner.id}`;
        const outerId = `${planet.id}:${outer.id}`;
        const innerIndex = indexById.get(innerId);
        const outerIndex = indexById.get(outerId);
        if (innerIndex === undefined || outerIndex === undefined) continue;
        links.push({
          id: `moon-${innerId}-${outerId}-${match.ratioLabel}`,
          innerIndex,
          outerIndex,
          innerId,
          outerId,
          innerName: inner.name,
          outerName: outer.name,
          ratioLabel: match.ratioLabel,
          p: match.p,
          q: match.q,
          actualRatio: ratio,
          deviationPct: match.deviationPct,
          cssHex: match.cssHex,
          isAdjacent: j === i + 1,
          kind: 'moon-pair',
        });
      }
    }
  }
  return links;
}

/**
 * Builds the sorted orbital period histogram dataset and harmonic resonance links
 * for the currently viewed star system.
 */
export function buildPeriodHistogramData(
  system: StarSystemData,
  scope: PeriodHistogramScope = 'planets',
  referenceEntryId: string | null = null,
  maxDeviationPct = 2.5
): PeriodHistogramData {
  let moonCount = 0;
  for (const planet of system.planets) {
    if (planet.moons) {
      moonCount += planet.moons.filter((m) => Math.abs(m.orbitalPeriodDays) > 0).length;
    }
  }

  const rawEntries: Array<{
    id: string;
    bodyId: string;
    moonId?: string;
    name: string;
    shortName: string;
    kind: 'planet' | 'moon';
    parentName?: string;
    periodDays: number;
    isRetrograde: boolean;
    swatchColor: string;
    isHabitableZone: boolean;
  }> = [];

  for (const planet of system.planets) {
    if (planet.orbitalPeriodDays > 0) {
      rawEntries.push({
        id: planet.id,
        bodyId: planet.id,
        name: planet.name,
        shortName: compactHistogramLabel(planet.name, 'planet'),
        kind: 'planet',
        periodDays: planet.orbitalPeriodDays,
        isRetrograde: false,
        swatchColor: planet.swatchColor,
        isHabitableZone: Boolean(planet.inHabitableZone),
      });
    }
    if (scope === 'all-bodies' && planet.moons) {
      for (const moon of planet.moons) {
        const absPeriod = Math.abs(moon.orbitalPeriodDays);
        if (absPeriod <= 0) continue;
        rawEntries.push({
          id: `${planet.id}:${moon.id}`,
          bodyId: planet.id,
          moonId: moon.id,
          name: moon.name,
          shortName: compactHistogramLabel(moon.name, 'moon'),
          kind: 'moon',
          parentName: planet.name,
          periodDays: absPeriod,
          isRetrograde: moon.orbitalPeriodDays < 0,
          swatchColor: moon.color,
          isHabitableZone: false,
        });
      }
    }
  }

  rawEntries.sort((a, b) => a.periodDays - b.periodDays);

  if (rawEntries.length === 0) {
    return {
      systemId: system.id,
      systemName: system.name,
      scope,
      entries: [],
      harmonicLinks: [],
      referenceEntry: null,
      minPeriodDays: 1,
      maxPeriodDays: 1,
      hasMoons: moonCount > 0,
      moonCount,
    };
  }

  const minPeriodDays = rawEntries[0].periodDays;
  const maxPeriodDays = rawEntries[rawEntries.length - 1].periodDays;
  const refRaw =
    (referenceEntryId ? rawEntries.find((e) => e.id === referenceEntryId) : null) ?? rawEntries[0];
  const refPeriodDays = refRaw.periodDays;

  const entries: PeriodHistogramEntry[] = rawEntries.map((item, idx) => {
    const prev = idx > 0 ? rawEntries[idx - 1] : null;
    const sameCategoryAdjacent =
      prev &&
      prev.kind === item.kind &&
      (item.kind === 'planet' || prev.bodyId === item.bodyId);
    const adjacentRatioFromPrev = prev ? item.periodDays / prev.periodDays : null;
    const adjacentMatch =
      sameCategoryAdjacent && adjacentRatioFromPrev !== null
        ? matchNearestHarmonicRatio(adjacentRatioFromPrev, maxDeviationPct)
        : null;

    return {
      ...item,
      relativeToMin: item.periodDays / minPeriodDays,
      relativeToRef: item.periodDays / refPeriodDays,
      adjacentRatioFromPrev,
      adjacentHarmonicLabel: adjacentMatch?.ratioLabel ?? null,
      adjacentHarmonicDeviationPct: adjacentMatch?.deviationPct ?? null,
      adjacentHarmonicColor: adjacentMatch?.cssHex ?? null,
    };
  });

  const indexById = new Map<string, number>();
  entries.forEach((entry, idx) => {
    indexById.set(entry.id, idx);
  });

  const planetResonances = detectSystemResonances(system, maxDeviationPct);
  const rawLinks: Omit<PeriodHarmonicLink, 'lane'>[] = [];
  for (const res of planetResonances) {
    const innerIndex = indexById.get(res.innerBody.id);
    const outerIndex = indexById.get(res.outerBody.id);
    if (innerIndex === undefined || outerIndex === undefined) continue;
    const style = getResonanceHarmonicStyle(res.p, res.q, res.deviationPct);
    rawLinks.push({
      id: res.id,
      innerIndex,
      outerIndex,
      innerId: res.innerBody.id,
      outerId: res.outerBody.id,
      innerName: shortResonanceBodyName(res.innerBody.name),
      outerName: shortResonanceBodyName(res.outerBody.name),
      ratioLabel: res.ratioLabel,
      p: res.p,
      q: res.q,
      actualRatio: res.actualRatio,
      deviationPct: res.deviationPct,
      cssHex: style.cssHex,
      isAdjacent: res.isAdjacent,
      kind: 'planet-pair',
    });
  }

  if (scope === 'all-bodies') {
    rawLinks.push(...collectSiblingMoonResonances(system.planets, indexById, maxDeviationPct));
  }

  // Prioritize adjacent locks and lowest deviation, capping to top 7 to keep chart brackets crisp
  rawLinks.sort((a, b) => {
    if (a.isAdjacent !== b.isAdjacent) return a.isAdjacent ? -1 : 1;
    const orderDiff = a.p - a.q - (b.p - b.q);
    if (orderDiff !== 0) return orderDiff;
    return a.deviationPct - b.deviationPct;
  });

  const harmonicLinks = assignBracketLanes(rawLinks.slice(0, 7));
  const referenceEntry = entries.find((e) => e.id === refRaw.id) ?? entries[0];

  return {
    systemId: system.id,
    systemName: system.name,
    scope,
    entries,
    harmonicLinks,
    referenceEntry,
    minPeriodDays,
    maxPeriodDays,
    hasMoons: moonCount > 0,
    moonCount,
  };
}

/**
 * Compute harmonic multiple guide lines relative to a reference orbital period
 * that fall inside the active Y-axis domain [domainMin, domainMax].
 */
export function computeHarmonicReferenceLines(
  referencePeriodDays: number,
  domainMin: number,
  domainMax: number
): HarmonicReferenceLine[] {
  if (
    !Number.isFinite(referencePeriodDays) ||
    referencePeriodDays <= 0 ||
    domainMax <= domainMin
  ) {
    return [];
  }

  const lines: HarmonicReferenceLine[] = [];
  for (const item of REFERENCE_HARMONIC_MULTIPLIERS) {
    const periodDays = referencePeriodDays * item.multiplier;
    if (periodDays >= domainMin * 1.02 && periodDays <= domainMax * 0.99) {
      lines.push({
        id: item.id,
        label: item.label,
        multiplier: item.multiplier,
        periodDays,
        cssHex: item.cssHex,
        isReference: Boolean(item.isReference),
      });
    }
  }
  return lines;
}
