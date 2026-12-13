/**
 * Near-Earth Object (NEO) Close Approaches & Sentry Watchlist client loader and helpers.
 *
 * Reads the static JSON file precomputed offline by `scripts/build-close-approaches.mjs`
 * at `/data/neo/close-approaches.json`. Never calls NASA/JPL APIs from the browser.
 */

export const NEO_AU_KM = 149_597_870.7;
export const NEO_LUNAR_DISTANCE_KM = 384_400;
export const NEO_UNIX_EPOCH_JD = 2440587.5;
export const NEO_TDB_MINUS_UTC_SECONDS = 69.184;
export const NEO_J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
export const NEO_STALE_THRESHOLD_DAYS = 3;

export interface DistanceMeasurement {
  au: number;
  km: number;
  ld: number;
}

export interface CloseApproachKnownDiameter {
  km: number;
  sigmaKm?: number;
  estimated: false;
}

export interface CloseApproachEstimatedDiameter {
  minKm: number;
  maxKm: number;
  estimated: true;
}

export type CloseApproachDiameter =
  | CloseApproachKnownDiameter
  | CloseApproachEstimatedDiameter
  | null;

export interface CloseApproachSentrySummary {
  palermoCumulative: number;
  palermoMax: number | null;
  torinoMax: number | null;
  impactProbability: number | null;
  yearRange: string | null;
  potentialImpacts: number | null;
}

export interface CloseApproachRecord {
  designation: string;
  fullname: string;
  approachTimeUtc: string;
  approachTimeTdb: string;
  jdTdb: number;
  distance: {
    nominal: DistanceMeasurement;
    min: DistanceMeasurement;
    max: DistanceMeasurement;
  };
  relativeVelocityKmS: number;
  hMagnitude: number | null;
  diameter: CloseApproachDiameter;
  sentry: CloseApproachSentrySummary | null;
}

export interface SentryWatchlistEntry {
  designation: string;
  fullname: string;
  palermoCumulative: number;
  palermoMax: number | null;
  torinoMax: number | null;
  impactProbability: number | null;
  diameterKm: number | null;
  hMagnitude: number | null;
  potentialImpacts: number | null;
  yearRange: string | null;
  lastObservation: string | null;
  matchesCurrentApproach?: boolean;
}

export interface CloseApproachesDataset {
  schemaVersion: number;
  generatedAt: string;
  window: {
    dateMin: string | null;
    dateMax: string | null;
    distMaxAu: number;
  };
  apiVersions: {
    cad: string;
    sentry: string;
  };
  sources: {
    cad: string;
    sentry: string;
    cadApiDocs?: string;
    sentryApiDocs?: string;
  };
  counts: {
    approaches: number;
    approachesOnSentry: number;
    sentryWatchlist: number;
    sentryCatalogTotal: number;
  };
  approaches: CloseApproachRecord[];
  sentryWatchlist: SentryWatchlistEntry[];
}

export type CloseApproachSortKey = 'date' | 'distance';
export type CloseApproachTimeFilter = 'next-7' | 'next-60' | 'past-7';

export function auToKm(au: number): number {
  return au * NEO_AU_KM;
}

export function auToLunarDistances(au: number): number {
  return (au * NEO_AU_KM) / NEO_LUNAR_DISTANCE_KM;
}

export function convertAuDistance(au: number): DistanceMeasurement {
  const km = auToKm(au);
  const ld = km / NEO_LUNAR_DISTANCE_KM;
  return {
    au: Math.round(au * 1e7) / 1e7,
    km: Math.round(km),
    ld: Math.round(ld * 1e3) / 1e3,
  };
}

/**
 * Converts a TDB Julian Date into an ISO-8601 UTC string.
 */
export function jdTdbToUtcIso(jdTdb: number): string {
  const utcMs = (jdTdb - NEO_UNIX_EPOCH_JD) * 86_400_000 - NEO_TDB_MINUS_UTC_SECONDS * 1000;
  const roundedMs = Math.round(utcMs / 1000) * 1000;
  return new Date(roundedMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Converts an ISO-8601 UTC timestamp to Orrery `simDays` (days since J2000.0 = 2000-01-01T12:00:00Z).
 */
export function utcIsoToSimDays(utcIso: string): number | null {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return null;
  return (ms - NEO_J2000_MS) / 86_400_000;
}

/**
 * Estimates diameter range in km from absolute magnitude H assuming geometric albedo 0.25 to 0.05.
 */
export function estimateDiameterKmFromH(
  hMag: number | null
): { minKm: number; maxKm: number } | null {
  if (hMag === null || !Number.isFinite(hMag)) return null;
  const scale = Math.pow(10, -0.2 * hMag);
  const minKm = (1329 / Math.sqrt(0.25)) * scale;
  const maxKm = (1329 / Math.sqrt(0.05)) * scale;
  return {
    minKm: Math.round(minKm * 1e5) / 1e5,
    maxKm: Math.round(maxKm * 1e5) / 1e5,
  };
}

/**
 * Returns true if the dataset's `generatedAt` timestamp is more than 3 days older than `now`.
 */
export function isCloseApproachesDataStale(
  generatedAtIso: string,
  now: Date = new Date()
): boolean {
  const genMs = Date.parse(generatedAtIso);
  if (!Number.isFinite(genMs)) return true;
  const ageDays = (now.getTime() - genMs) / 86_400_000;
  return ageDays > NEO_STALE_THRESHOLD_DAYS;
}

/**
 * Filters close approaches into "Next 7 days", "Next 60 days", or "Past 7 days" relative to `now`.
 */
export function filterCloseApproaches(
  approaches: ReadonlyArray<CloseApproachRecord>,
  filter: CloseApproachTimeFilter,
  now: Date = new Date()
): CloseApproachRecord[] {
  const nowMs = now.getTime();
  const dayMs = 86_400_000;
  return approaches.filter((item) => {
    const t = Date.parse(item.approachTimeUtc);
    if (!Number.isFinite(t)) return false;
    if (filter === 'next-7') {
      return t >= nowMs && t <= nowMs + 7 * dayMs;
    }
    if (filter === 'next-60') {
      return t >= nowMs && t <= nowMs + 60 * dayMs;
    }
    // 'past-7'
    return t >= nowMs - 7 * dayMs && t < nowMs;
  });
}

/**
 * Sorts close approaches by approach time ascending (default) or nominal distance ascending.
 */
export function sortCloseApproaches(
  approaches: ReadonlyArray<CloseApproachRecord>,
  sortBy: CloseApproachSortKey
): CloseApproachRecord[] {
  const copy = [...approaches];
  if (sortBy === 'distance') {
    copy.sort(
      (a, b) =>
        a.distance.nominal.au - b.distance.nominal.au ||
        Date.parse(a.approachTimeUtc) - Date.parse(b.approachTimeUtc)
    );
    return copy;
  }
  copy.sort(
    (a, b) =>
      Date.parse(a.approachTimeUtc) - Date.parse(b.approachTimeUtc) ||
      a.distance.nominal.au - b.distance.nominal.au
  );
  return copy;
}

export function formatDistanceKmReadable(km: number): string {
  if (!Number.isFinite(km)) return '—';
  if (km >= 1_000_000) {
    return `${(km / 1_000_000).toFixed(2)} million km`;
  }
  return `${Math.round(km).toLocaleString('en-US')} km`;
}

export function formatLunarDistanceLabel(ld: number): string {
  if (!Number.isFinite(ld)) return '—';
  const rounded = ld < 1 ? ld.toFixed(2) : ld < 10 ? ld.toFixed(1) : ld.toFixed(1);
  return `${rounded} lunar ${Number(rounded) === 1 ? 'distance' : 'distances'}`;
}

export function formatApproachDiameter(diameter: CloseApproachDiameter): string {
  if (!diameter) return 'Size unknown';
  if (!diameter.estimated) {
    if (diameter.km >= 1) {
      return `${diameter.km.toFixed(2)} km`;
    }
    const meters = Math.round(diameter.km * 1000);
    return `${meters.toLocaleString('en-US')} m`;
  }
  const { minKm, maxKm } = diameter;
  if (maxKm < 1) {
    const minM = Math.max(1, Math.round(minKm * 1000));
    const maxM = Math.max(minM, Math.round(maxKm * 1000));
    return `${minM.toLocaleString('en-US')} to ${maxM.toLocaleString('en-US')} m (estimated)`;
  }
  if (minKm < 1) {
    const minM = Math.max(1, Math.round(minKm * 1000));
    return `${minM.toLocaleString('en-US')} m to ${maxKm.toFixed(2)} km (estimated)`;
  }
  return `${minKm.toFixed(2)} to ${maxKm.toFixed(2)} km (estimated)`;
}

export function formatApproachLocalDateTime(utcIso: string): string {
  const date = new Date(utcIso);
  if (!Number.isFinite(date.getTime())) return utcIso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return utcIso.replace('T', ' ').replace('Z', ' UTC');
  }
}

export function formatDatasetUpdatedDate(utcIso: string): string {
  const date = new Date(utcIso);
  if (!Number.isFinite(date.getTime())) return utcIso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return utcIso.slice(0, 10);
  }
}

function getCloseApproachesAssetUrl(): string {
  const base =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL
      ? (import.meta as unknown as { env: { BASE_URL: string } }).env.BASE_URL
      : '/';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  return `${cleanBase}data/neo/close-approaches.json`;
}

let cachedDataset: CloseApproachesDataset | null = null;
let inflightLoad: Promise<CloseApproachesDataset | null> | null = null;

export function clearCloseApproachesCache(): void {
  cachedDataset = null;
  inflightLoad = null;
}

/**
 * Fetches `/data/neo/close-approaches.json` from static hosting.
 * Returns `null` gracefully if missing, offline, or invalid.
 */
export async function loadCloseApproachesDataset(
  forceReload = false
): Promise<CloseApproachesDataset | null> {
  if (!forceReload && cachedDataset) {
    return cachedDataset;
  }
  if (!forceReload && inflightLoad) {
    return inflightLoad;
  }

  inflightLoad = fetch(getCloseApproachesAssetUrl())
    .then(async (res) => {
      if (!res.ok) return null;
      const json = (await res.json()) as Partial<CloseApproachesDataset> | null;
      if (
        !json ||
        typeof json.generatedAt !== 'string' ||
        !Array.isArray(json.approaches) ||
        !Array.isArray(json.sentryWatchlist)
      ) {
        return null;
      }
      cachedDataset = json as CloseApproachesDataset;
      return cachedDataset;
    })
    .catch(() => null)
    .finally(() => {
      inflightLoad = null;
    });

  return inflightLoad;
}
