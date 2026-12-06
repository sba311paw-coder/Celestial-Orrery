import { computeEarthSimilarityIndex, formatShortCandidateName } from './habitability';
import { StarSystemData } from './systems';

export const MAX_RECENT_SEARCHES = 5;
export const RECENT_SEARCHES_STORAGE_KEY = 'celestial-orrery-recent-searches-v1';

export type RecentSearchKind = 'planet' | 'system';

export interface RecentSearchEntry {
  /** Stable deduplication key: `planet:${systemId}:${bodyId}` or `system:${systemId}` */
  id: string;
  kind: RecentSearchKind;
  systemId: string;
  systemShortLabel: string;
  bodyId?: string;
  label: string;
  subtitle: string;
  swatchColor: string;
  isExoplanet: boolean;
  esi?: number;
  visitedAt: number;
}

/**
 * Builds a normalized recent-search record for either a focused planet/exoplanet
 * or a star system overview. Focusing a host star maps cleanly to its system entry.
 */
export function createRecentSearchEntry(
  systems: StarSystemData[],
  systemId: string,
  bodyId: string | null,
  visitedAt: number = Date.now()
): RecentSearchEntry | null {
  const system = systems.find((s) => s.id === systemId);
  if (!system) return null;

  const isExoplanet = system.id !== 'solar';

  if (bodyId) {
    const planet = system.planets.find((p) => p.id === bodyId);
    if (planet) {
      const { esi } = computeEarthSimilarityIndex(planet);
      const classLabel = planet.spectralOrClass.split('/')[0].trim();
      return {
        id: `planet:${system.id}:${planet.id}`,
        kind: 'planet',
        systemId: system.id,
        systemShortLabel: system.shortLabel,
        bodyId: planet.id,
        label: formatShortCandidateName(planet.name),
        subtitle: `${system.shortLabel} · ${classLabel}`,
        swatchColor: planet.swatchColor,
        isExoplanet,
        esi,
        visitedAt,
      };
    }
    // If bodyId refers to the host star (or unknown body), fall through to system record
    if (bodyId !== system.star.id) {
      return null;
    }
  }

  const starSpectral = system.star.spectralOrClass.split(' ')[0];
  const worldCountLabel = `${system.planets.length} world${system.planets.length === 1 ? '' : 's'}`;
  const distanceLabel =
    system.distanceLightYears < 0.01 ? 'Ref' : `${system.distanceLightYears.toFixed(1)} ly`;

  return {
    id: `system:${system.id}`,
    kind: 'system',
    systemId: system.id,
    systemShortLabel: system.shortLabel,
    label: system.shortLabel,
    subtitle: `${starSpectral} · ${worldCountLabel} · ${distanceLabel}`,
    swatchColor: system.star.swatchColor,
    isExoplanet,
    visitedAt,
  };
}

/**
 * Inserts or promotes a search entry to the front of the history list, deduplicating
 * by `entry.id` and clamping to `maxItems` (default 5).
 */
export function recordRecentSearch(
  entries: RecentSearchEntry[],
  next: RecentSearchEntry,
  maxItems: number = MAX_RECENT_SEARCHES
): RecentSearchEntry[] {
  const limit = Math.max(1, Math.floor(maxItems));
  const filtered = entries.filter((item) => item.id !== next.id);
  return [next, ...filtered].slice(0, limit);
}

/** Removes a single entry by ID from the recent search history. */
export function removeRecentSearch(
  entries: RecentSearchEntry[],
  entryId: string
): RecentSearchEntry[] {
  return entries.filter((item) => item.id !== entryId);
}

/** Validates and hydrates saved recent searches against the current system catalog. */
export function loadRecentSearches(systems: StarSystemData[]): RecentSearchEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const hydrated: RecentSearchEntry[] = [];
    const seenIds = new Set<string>();

    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<RecentSearchEntry>;
      if (typeof rec.systemId !== 'string') continue;
      const visitedAt =
        typeof rec.visitedAt === 'number' && Number.isFinite(rec.visitedAt)
          ? rec.visitedAt
          : Date.now();
      const bodyId = rec.kind === 'planet' && typeof rec.bodyId === 'string' ? rec.bodyId : null;
      const entry = createRecentSearchEntry(systems, rec.systemId, bodyId, visitedAt);
      if (!entry || seenIds.has(entry.id)) continue;
      seenIds.add(entry.id);
      hydrated.push(entry);
      if (hydrated.length >= MAX_RECENT_SEARCHES) break;
    }

    return hydrated;
  } catch {
    return [];
  }
}

export function saveRecentSearches(entries: RecentSearchEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      RECENT_SEARCHES_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENT_SEARCHES))
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function formatRelativeVisitTime(visitedAt: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - visitedAt) / 1000));
  if (diffSec < 45) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d`;
}
