/**
 * Real-time & Approaching Transit Orbit Alerts engine for Celestial-Orrery.
 * Evaluates live solar/lunar eclipses and Keplerian planetary/exoplanet transit
 * crossings, applying hysteresis and cooldown tracking to produce clean,
 * non-spammy alert notifications with photometric depth and timing readouts.
 */

import {
  ActiveEclipseTelemetry,
  computeEclipseContactWindow,
  hasRealEclipseDimensions,
  OrbitalEvent,
  shortEventBodyName,
} from './orbitalEvents';
import { StarSystemData } from './systems';

export type TransitAlertPhase = 'in-transit' | 'imminent';

export type TransitAlertKind =
  | 'exoplanet-transit'
  | 'solar-transit'
  | 'solar-eclipse'
  | 'lunar-eclipse'
  | 'secondary-eclipse';

export interface TransitAlertSettings {
  enabled: boolean;
  includeApproaching: boolean;
  includeSecondaryEclipses: boolean;
  playChimeOnAlert: boolean;
}

export const DEFAULT_TRANSIT_ALERT_SETTINGS: TransitAlertSettings = {
  enabled: true,
  includeApproaching: true,
  includeSecondaryEclipses: true,
  playChimeOnAlert: true,
};

export interface TransitOrbitAlertEvent {
  /** Stable deduplication key for hysteresis & cooldown */
  key: string;
  systemId: string;
  kind: TransitAlertKind;
  phase: TransitAlertPhase;
  badgeLabel: string;
  title: string;
  detail: string;
  primaryBodyId: string;
  moonId?: string;
  accentHex: string;
  simDays: number;
  /** Days until ingress (0 when currently in-transit) */
  deltaDays: number;
  /** Remaining duration until egress in simulation days (when live) */
  remainingDays?: number;
  depthLabel?: string;
}

export interface ActiveTransitOrbitAlert extends TransitOrbitAlertEvent {
  toastId: string;
  triggeredAtMs: number;
  durationMs: number;
}

export interface TransitAlertTracker {
  lastTriggeredAtMs: Map<string, number>;
  activeKeys: Set<string>;
}

export const TRANSIT_ALERT_DURATION_MS = 6400;
export const TRANSIT_ALERT_COOLDOWN_MS = 16000;
export const MAX_VISIBLE_TRANSIT_ALERTS = 3;

export function createTransitAlertTracker(): TransitAlertTracker {
  return {
    lastTriggeredAtMs: new Map<string, number>(),
    activeKeys: new Set<string>(),
  };
}

function formatTransitDepthPctOrPpm(planetRadiusKm: number, starRadiusKm: number): string | undefined {
  if (starRadiusKm <= 0 || planetRadiusKm <= 0) return undefined;
  const ratio = planetRadiusKm / starRadiusKm;
  const depthPct = ratio * ratio * 100;
  if (depthPct >= 0.1) return `${depthPct.toFixed(2)}%`;
  const ppm = Math.round(depthPct * 10000);
  return ppm > 0 ? `${ppm.toLocaleString('en-US')} ppm` : undefined;
}

function computeAdaptiveTransitLeadDays(system: StarSystemData): number {
  const periods = system.planets.map((p) => p.orbitalPeriodDays).filter((p) => p > 0);
  const minPeriod = periods.length > 0 ? Math.min(...periods) : 30;
  if (minPeriod < 15) {
    // Tight exoplanet systems (TRAPPIST-1, HD 189733, 55 Cancri): short lead window
    return Math.min(0.45, Math.max(0.08, minPeriod * 0.08));
  }
  // Solar System / wider planetary systems
  return 2.5;
}

function accentForTransitKind(kind: TransitAlertKind): string {
  switch (kind) {
    case 'solar-eclipse':
      return '#f59e0b';
    case 'solar-transit':
      return '#fbbf24';
    case 'exoplanet-transit':
      return '#38bdf8';
    case 'lunar-eclipse':
    case 'secondary-eclipse':
      return '#fb7185';
  }
}

function mapEventCategoryToAlertKind(
  event: OrbitalEvent,
  systemId: string
): TransitAlertKind | null {
  switch (event.category) {
    case 'solar-eclipse':
      return 'solar-eclipse';
    case 'lunar-eclipse':
      return 'lunar-eclipse';
    case 'secondary-eclipse':
      return 'secondary-eclipse';
    case 'planetary-eclipse':
      return 'solar-transit';
    case 'solar-transit':
      return systemId === 'solar' ? 'solar-transit' : 'exoplanet-transit';
    default:
      return null;
  }
}

function badgeLabelForKind(kind: TransitAlertKind): string {
  switch (kind) {
    case 'solar-eclipse':
      return 'Solar Eclipse';
    case 'lunar-eclipse':
      return 'Lunar Eclipse';
    case 'solar-transit':
      return 'Solar Transit';
    case 'exoplanet-transit':
      return 'Primary Transit';
    case 'secondary-eclipse':
      return 'Secondary Eclipse';
  }
}

/**
 * Evaluates active and imminent transit orbit alerts for `system` at `simDays`
 * by combining real-time 3D eclipse telemetry with predicted Keplerian transit ephemerides.
 */
export function evaluateTransitOrbitAlerts(
  system: StarSystemData,
  simDays: number,
  activeEclipses: ActiveEclipseTelemetry[],
  upcomingEvents: OrbitalEvent[],
  settings: TransitAlertSettings = DEFAULT_TRANSIT_ALERT_SETTINGS
): TransitOrbitAlertEvent[] {
  if (!settings.enabled) return [];

  const resultsByKey = new Map<string, TransitOrbitAlertEvent>();
  const planetById = new Map(system.planets.map((p) => [p.id, p]));

  // 1. Live and imminent planetary/moon eclipses from real-time shadow geometry
  for (const ae of activeEclipses) {
    if (ae.status === 'imminent' && !settings.includeApproaching) continue;
    const phase: TransitAlertPhase = ae.status === 'active' ? 'in-transit' : 'imminent';
    const kind: TransitAlertKind = ae.kind;
    const key = `transit-alert:${system.id}:${kind}:${ae.planetId}:${ae.moonId}:${phase}`;
    const phaseWord =
      ae.phase === 'total'
        ? 'Total'
        : ae.phase === 'annular'
          ? 'Annular'
          : ae.phase === 'partial'
            ? 'Partial'
            : 'Penumbral';
    resultsByKey.set(key, {
      key,
      systemId: system.id,
      kind,
      phase,
      badgeLabel: ae.label,
      title: `${ae.shortPlanetName} · ${ae.moonName}`,
      detail: `${phaseWord} · b=${ae.impactParam.toFixed(2)}`,
      primaryBodyId: ae.planetId,
      moonId: ae.moonId,
      accentHex: accentForTransitKind(kind),
      simDays: ae.simDays,
      deltaDays: phase === 'in-transit' ? 0 : Math.max(0, ae.startsInDays),
      remainingDays: phase === 'in-transit' ? Math.max(0, ae.remainingDays) : undefined,
    });
  }

  // 2. Upcoming & in-progress Keplerian transits, occultations & eclipses
  const leadDays = computeAdaptiveTransitLeadDays(system);
  for (const ev of upcomingEvents) {
    if (ev.kind !== 'transit' && ev.kind !== 'eclipse') continue;
    const kind = mapEventCategoryToAlertKind(ev, system.id);
    if (!kind) continue;
    if (kind === 'secondary-eclipse' && !settings.includeSecondaryEclipses) continue;

    const deltaDays = ev.simDays - simDays;
    const planet = planetById.get(ev.primaryBodyId);
    const moon =
      ev.moonId && planet?.moons
        ? planet.moons.find((m) => m.id === ev.moonId)
        : undefined;
    const isRealMoonEclipse =
      (kind === 'solar-eclipse' || kind === 'lunar-eclipse') &&
      Boolean(planet && moon && hasRealEclipseDimensions(planet, moon));

    let phase: TransitAlertPhase | null = null;
    let alertDeltaDays = 0;
    let alertRemainingDays: number | undefined;

    if (isRealMoonEclipse && planet && moon && (kind === 'solar-eclipse' || kind === 'lunar-eclipse')) {
      const win = computeEclipseContactWindow(
        planet,
        moon,
        system.starMassSolar,
        ev.simDays,
        kind
      );
      if (simDays >= win.startSimDays && simDays <= win.endSimDays) {
        phase = 'in-transit';
        alertDeltaDays = 0;
        alertRemainingDays = Math.max(0, Math.min(win.totalDurationDays, win.endSimDays - simDays));
      } else if (settings.includeApproaching && simDays < win.startSimDays) {
        const startsIn = win.startSimDays - simDays;
        if (startsIn <= leadDays) {
          phase = 'imminent';
          alertDeltaDays = startsIn;
        }
      }
    } else {
      const activeHalfWindow = planet
        ? Math.max(0.015, Math.min(0.08, planet.orbitalPeriodDays * 0.012))
        : 0.03;

      if (Math.abs(deltaDays) <= activeHalfWindow) {
        phase = 'in-transit';
        alertDeltaDays = 0;
        alertRemainingDays = Math.max(0.005, activeHalfWindow + deltaDays);
      } else if (
        settings.includeApproaching &&
        deltaDays > activeHalfWindow &&
        deltaDays <= leadDays
      ) {
        phase = 'imminent';
        alertDeltaDays = Math.max(0, deltaDays);
      }
    }
    if (!phase) continue;

    const key = `transit-alert:${system.id}:${kind}:${ev.primaryBodyId}:${ev.moonId ?? ''}:${phase}`;
    if (resultsByKey.has(key)) continue;

    const depthLabel =
      planet && (kind === 'exoplanet-transit' || kind === 'solar-transit')
        ? formatTransitDepthPctOrPpm(planet.radiusKm, system.star.radiusKm)
        : undefined;

    const detailParts: string[] = [];
    if (ev.detail) detailParts.push(ev.detail);
    else if (depthLabel) detailParts.push(`Depth ${depthLabel}`);
    if (typeof ev.impactParam === 'number' && !ev.detail.includes('b=')) {
      detailParts.push(`b=${ev.impactParam.toFixed(2)}`);
    }

    resultsByKey.set(key, {
      key,
      systemId: system.id,
      kind,
      phase,
      badgeLabel: badgeLabelForKind(kind),
      title: ev.title || (planet ? shortEventBodyName(planet.name) : ev.primaryBodyId),
      detail: detailParts.join(' · ') || 'Orbital alignment',
      primaryBodyId: ev.primaryBodyId,
      moonId: ev.moonId,
      accentHex: accentForTransitKind(kind),
      simDays: ev.simDays,
      deltaDays: alertDeltaDays,
      remainingDays: alertRemainingDays,
      depthLabel,
    });
  }

  return Array.from(resultsByKey.values()).sort((a, b) => {
    if (a.phase !== b.phase) return a.phase === 'in-transit' ? -1 : 1;
    return a.deltaDays - b.deltaDays;
  });
}

let alertSequenceCounter = 0;

/**
 * Selects newly triggered transit orbit alerts using hysteresis and per-key cooldown
 * so sustained transits do not repeatedly spam notifications.
 */
export function selectNewTransitOrbitAlerts(
  candidates: TransitOrbitAlertEvent[],
  tracker: TransitAlertTracker,
  nowMs: number,
  cooldownMs = TRANSIT_ALERT_COOLDOWN_MS,
  durationMs = TRANSIT_ALERT_DURATION_MS
): ActiveTransitOrbitAlert[] {
  const currentKeys = new Set(candidates.map((c) => c.key));

  // Clear hysteresis keys that have left the alert window
  for (const key of Array.from(tracker.activeKeys)) {
    if (!currentKeys.has(key)) {
      tracker.activeKeys.delete(key);
    }
  }

  const triggered: ActiveTransitOrbitAlert[] = [];
  for (const candidate of candidates) {
    const wasActive = tracker.activeKeys.has(candidate.key);
    tracker.activeKeys.add(candidate.key);
    if (wasActive) continue;

    const lastAt = tracker.lastTriggeredAtMs.get(candidate.key) ?? -Infinity;
    if (nowMs - lastAt < cooldownMs) continue;

    tracker.lastTriggeredAtMs.set(candidate.key, nowMs);
    alertSequenceCounter += 1;
    triggered.push({
      ...candidate,
      toastId: `transit-toast-${alertSequenceCounter}-${nowMs}`,
      triggeredAtMs: nowMs,
      durationMs,
    });
  }

  return triggered.slice(0, MAX_VISIBLE_TRANSIT_ALERTS);
}

/**
 * Formats a concise human-readable timing readout for a Transit Orbit Alert.
 */
export function formatTransitAlertTiming(alert: TransitOrbitAlertEvent): string {
  if (alert.phase === 'in-transit') {
    if (typeof alert.remainingDays === 'number' && alert.remainingDays > 0) {
      const mins = Math.round(alert.remainingDays * 1440);
      if (mins < 60) return `Live · ${Math.max(1, mins)}m left`;
      const hrs = alert.remainingDays * 24;
      if (hrs < 24) return `Live · ${hrs.toFixed(1)}h left`;
      return `Live · ${alert.remainingDays.toFixed(1)}d left`;
    }
    return 'In Transit';
  }

  const d = Math.max(0, alert.deltaDays);
  const mins = Math.round(d * 1440);
  if (mins < 1) return 'Imminent';
  if (mins < 60) return `T-${mins}m`;
  const hrs = d * 24;
  if (hrs < 24) return `T-${hrs.toFixed(1)}h`;
  return `T-${d.toFixed(1)}d`;
}

/**
 * Finds the next upcoming transit or eclipse event eligible for Transit Orbit Alerts.
 */
export function findNextAlertableTransitEvent(
  upcomingEvents: OrbitalEvent[],
  currentSimDays: number,
  includeSecondaryEclipses = true
): OrbitalEvent | null {
  let best: OrbitalEvent | null = null;
  for (const ev of upcomingEvents) {
    if (ev.kind !== 'transit' && ev.kind !== 'eclipse') continue;
    if (!includeSecondaryEclipses && ev.category === 'secondary-eclipse') continue;
    if (ev.simDays < currentSimDays - 0.01) continue;
    if (!best || ev.simDays < best.simDays) {
      best = ev;
    }
  }
  return best;
}
