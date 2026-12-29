/**
 * Transit & Eclipse Event Log engine for Celestial-Orrery.
 * Produces structured predicted ephemeris logs (solar transits, secondary occultations,
 * planetary eclipses, and moon solar/lunar eclipses) alongside live-captured observations
 * with CSV export and safe localStorage persistence.
 */

import {
  ActiveEclipseTelemetry,
  computeEclipseContactWindow,
  computeUpcomingOrbitalEvents,
  evaluateSolarEclipsePhaseAndObscuration,
  hasRealEclipseDimensions,
  OrbitalEvent,
  OrbitalEventCategory,
} from './orbitalEvents';
import { CelestialBodyData, computeKeplerianState, StarSystemData } from './systems';

export type TransitLogSource = 'predicted' | 'observed';

export interface TransitLogEntry {
  id: string;
  source: TransitLogSource;
  systemId: string;
  systemName: string;
  kind: 'transit' | 'eclipse';
  category: OrbitalEventCategory;
  label: string;
  title: string;
  primaryBodyId: string;
  secondaryBodyId?: string;
  moonId?: string;
  simDays: number;
  impactParam?: number;
  depthOrPhase: string;
  durationLabel: string;
  detail: string;
  loggedAtIso?: string;
}

const STORAGE_KEY = 'celestial-orrery-observed-transit-log-v1';
const AU_KM = 149_597_870.7;

function formatDurationHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '—';
  if (hours < 1) {
    return `${Math.max(1, Math.round(hours * 60))}m`;
  }
  if (hours < 24) {
    return `${hours.toFixed(1)}h`;
  }
  return `${(hours / 24).toFixed(1)}d`;
}

/**
 * Estimates physical full transit duration T14 (hours) from Keplerian geometry:
 *   T14 ≈ (P / π) * ((R_star + R_planet) / a) * sqrt(1 - b^2)
 */
export function estimateTransitDurationHours(
  planet: CelestialBodyData,
  starRadiusKm: number,
  impactParam = 0.25
): number {
  const periodHours = Math.max(0.5, planet.orbitalPeriodDays * 24);
  const aKm = Math.max(1e5, planet.semiMajorAxisAU * AU_KM);
  const sumR = Math.max(1000, starRadiusKm + planet.radiusKm);
  const clampedB = Math.max(0, Math.min(0.96, impactParam));
  const chordFactor = Math.sqrt(Math.max(0.08, 1 - clampedB * clampedB));
  const rawHours = (periodHours / Math.PI) * (sumR / aKm) * chordFactor;
  return Math.max(0.15, Math.min(48, rawHours));
}

function formatTransitDepthLabel(planetRadiusKm: number, starRadiusKm: number): string {
  if (starRadiusKm <= 0 || planetRadiusKm <= 0) return '—';
  const ratio = planetRadiusKm / starRadiusKm;
  const depthPct = ratio * ratio * 100;
  if (depthPct >= 0.1) return `${depthPct.toFixed(2)}%`;
  const ppm = Math.round(depthPct * 10000);
  return `${ppm.toLocaleString('en-US')} ppm`;
}

function mapOrbitalEventToLogEntry(
  system: StarSystemData,
  ev: OrbitalEvent
): TransitLogEntry {
  const primaryPlanet =
    system.planets.find((p) => p.id === ev.primaryBodyId) ??
    system.planets.find((p) => p.id === ev.secondaryBodyId) ??
    null;

  let depthOrPhase = 'Alignment';
  let durationLabel = '—';

  if (ev.category === 'solar-transit') {
    const transitingPlanet =
      system.id === 'solar' && ev.secondaryBodyId
        ? system.planets.find((p) => p.id === ev.secondaryBodyId) ?? primaryPlanet
        : primaryPlanet;
    if (transitingPlanet) {
      depthOrPhase = formatTransitDepthLabel(transitingPlanet.radiusKm, system.star.radiusKm);
      durationLabel = formatDurationHours(
        estimateTransitDurationHours(
          transitingPlanet,
          system.star.radiusKm,
          ev.impactParam ?? 0.25
        )
      );
    } else {
      depthOrPhase = 'Transit';
    }
  } else if (ev.category === 'secondary-eclipse') {
    depthOrPhase = 'Occultation';
    if (primaryPlanet) {
      durationLabel = formatDurationHours(
        estimateTransitDurationHours(primaryPlanet, system.star.radiusKm, ev.impactParam ?? 0.25)
      );
    }
  } else if (ev.category === 'solar-eclipse' || ev.category === 'lunar-eclipse') {
    const b = ev.impactParam ?? 0.5;
    const moon = primaryPlanet?.moons?.find((m) => m.id === ev.moonId);
    if (ev.category === 'solar-eclipse' && primaryPlanet && moon) {
      const k = computeKeplerianState(primaryPlanet, ev.simDays, system.starMassSolar);
      const { phase } = evaluateSolarEclipsePhaseAndObscuration(
        b,
        primaryPlanet,
        moon,
        system.star.radiusKm,
        k.distanceAU
      );
      depthOrPhase =
        phase === 'total'
          ? 'Total'
          : phase === 'annular'
            ? 'Annular'
            : phase === 'partial'
              ? 'Partial'
              : 'Penumbral';
    } else {
      depthOrPhase = b <= 0.45 ? 'Total' : b <= 0.85 ? 'Partial' : 'Penumbral';
    }
    if (primaryPlanet && moon) {
      if (hasRealEclipseDimensions(primaryPlanet, moon)) {
        const win = computeEclipseContactWindow(
          primaryPlanet,
          moon,
          system.starMassSolar,
          ev.simDays,
          ev.category
        );
        durationLabel = formatDurationHours(win.totalDurationDays * 24);
      } else {
        const approxHours = Math.max(0.4, Math.min(6.5, Math.abs(moon.orbitalPeriodDays) * 0.18));
        durationLabel = formatDurationHours(approxHours);
      }
    }
  } else if (ev.category === 'planetary-eclipse') {
    depthOrPhase = 'Mutual Shadow';
    durationLabel = '1.8h';
  }

  return {
    id: `pred:${system.id}:${ev.id}`,
    source: 'predicted',
    systemId: system.id,
    systemName: system.name,
    kind: ev.kind === 'transit' ? 'transit' : 'eclipse',
    category: ev.category,
    label: ev.label,
    title: ev.title,
    primaryBodyId: ev.primaryBodyId,
    secondaryBodyId: ev.secondaryBodyId,
    moonId: ev.moonId,
    simDays: ev.simDays,
    impactParam: ev.impactParam,
    depthOrPhase,
    durationLabel,
    detail: ev.detail,
  };
}

/**
 * Generates a chronological ephemeris log of predicted transits & eclipses
 * for the active star system starting at `startSimDays`.
 */
export function buildPredictedTransitLog(
  system: StarSystemData,
  startSimDays: number,
  maxEntries = 48
): TransitLogEntry[] {
  const upcoming = computeUpcomingOrbitalEvents(system, startSimDays, Math.max(48, maxEntries * 2));
  const transitAndEclipse = upcoming.filter(
    (ev) => ev.kind === 'transit' || ev.kind === 'eclipse'
  );

  return transitAndEclipse
    .slice(0, maxEntries)
    .map((ev) => mapOrbitalEventToLogEntry(system, ev));
}

/**
 * Converts a live-detected ActiveEclipseTelemetry into an observed TransitLogEntry.
 */
export function createObservedTransitEntry(
  system: StarSystemData,
  eclipse: ActiveEclipseTelemetry
): TransitLogEntry {
  const phaseLabel =
    eclipse.phase === 'total'
      ? 'Total'
      : eclipse.phase === 'annular'
        ? 'Annular'
        : eclipse.phase === 'partial'
          ? 'Partial'
          : 'Penumbral';

  return {
    id: `obs:${system.id}:${eclipse.kind}:${eclipse.planetId}:${eclipse.moonId}:${Math.round(eclipse.simDays * 10)}`,
    source: 'observed',
    systemId: system.id,
    systemName: system.name,
    kind: 'eclipse',
    category: eclipse.kind,
    label: eclipse.label,
    title: `${eclipse.shortPlanetName} · ${eclipse.moonName}`,
    primaryBodyId: eclipse.planetId,
    moonId: eclipse.moonId,
    simDays: eclipse.simDays,
    impactParam: eclipse.impactParam,
    depthOrPhase: `${phaseLabel} (${Math.round(eclipse.obscuration * 100)}%)`,
    durationLabel: formatDurationHours(eclipse.totalDurationDays * 24),
    detail: `${phaseLabel} · b=${eclipse.impactParam.toFixed(2)}`,
    loggedAtIso: new Date().toISOString(),
  };
}

/**
 * Deduplicates and appends an observed event into the persistent log
 * (prevents spamming identical entries while the same eclipse remains active).
 */
export function appendObservedTransitEntry(
  existing: TransitLogEntry[],
  incoming: TransitLogEntry,
  maxStored = 60
): TransitLogEntry[] {
  const duplicateIdx = existing.findIndex(
    (item) =>
      item.systemId === incoming.systemId &&
      item.category === incoming.category &&
      item.primaryBodyId === incoming.primaryBodyId &&
      (item.moonId ?? '') === (incoming.moonId ?? '') &&
      Math.abs(item.simDays - incoming.simDays) < 0.25
  );

  if (duplicateIdx >= 0) {
    // Keep the deeper (smaller impact parameter) reading if already logged in this pass
    const prev = existing[duplicateIdx];
    const prevB = prev.impactParam ?? 99;
    const nextB = incoming.impactParam ?? 99;
    if (nextB < prevB) {
      const updated = [...existing];
      updated[duplicateIdx] = incoming;
      return updated;
    }
    return existing;
  }

  return [incoming, ...existing].slice(0, maxStored);
}

export function loadObservedTransitLog(): TransitLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TransitLogEntry =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.systemId === 'string' &&
        typeof item.simDays === 'number'
    );
  } catch {
    return [];
  }
}

export function saveObservedTransitLog(entries: TransitLogEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, 60)));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Exports transit & eclipse log entries as RFC-4180 CSV text.
 */
export function buildTransitEventLogCsv(
  entries: TransitLogEntry[],
  formatEpochDate: (simDays: number) => string
): string {
  const header = [
    'Source',
    'System',
    'Event Type',
    'Bodies',
    'Epoch Date (local)',
    'Sim Days (J2000)',
    'Impact Parameter (b)',
    'Depth / Phase',
    'Duration',
    'Details',
  ].join(',');

  const rows = entries.map((e) =>
    [
      e.source,
      e.systemName,
      e.label,
      e.title,
      formatEpochDate(e.simDays) || `Day ${e.simDays.toFixed(2)}`,
      e.simDays.toFixed(4),
      e.impactParam !== undefined ? e.impactParam.toFixed(3) : '',
      e.depthOrPhase,
      e.durationLabel,
      e.detail,
    ]
      .map(csvEscape)
      .join(',')
  );

  return [header, ...rows].join('\n');
}
