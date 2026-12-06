import {
  detectSystemResonances,
  getResonanceHarmonicStyle,
  OrbitalResonance,
  shortResonanceBodyName,
} from './resonances';
import { computeKeplerianState, StarSystemData } from './systems';

export type ResonanceApproachPhase = 'approaching' | 'exact';

export interface ResonanceBodyBadge {
  id: string;
  name: string;
  shortName: string;
  color: string;
}

export interface ResonanceApproachEvent {
  /** Stable resonance key per planet group & ratio (used for hysteresis / cooldown) */
  key: string;
  systemId: string;
  ratioLabel: string;
  /** Primary ratio (p:q) used for harmonic accent color */
  p: number;
  q: number;
  deviationPct: number;
  accentHex: string;
  badgeTextClass: string;
  badgeBorderClass: string;
  stabilityLabel: string;
  bodies: ResonanceBodyBadge[];
  focusBodyId: string;
  separationDeg: number;
  phase: ResonanceApproachPhase;
  isMultiBodyChain: boolean;
  /** True when the planets are currently inside the close approach window */
  isInWindow: boolean;
}

export interface ActiveResonanceNotification extends ResonanceApproachEvent {
  /** Unique toast instance ID */
  toastId: string;
  triggeredAtMs: number;
  durationMs: number;
}

export const RESONANCE_APPROACH_ENTER_DEG = 14.0;
export const RESONANCE_APPROACH_EXIT_DEG = 28.0;
export const RESONANCE_EXACT_LOCK_DEG = 3.5;
export const RESONANCE_NOTIFICATION_DURATION_MS = 5600;
export const RESONANCE_NOTIFICATION_COOLDOWN_MS = 14000;
export const MAX_VISIBLE_RESONANCE_NOTIFICATIONS = 3;

const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

const _posInner = { x: 0, y: 0, z: 0 };
const _posOuter = { x: 0, y: 0, z: 0 };

function shortestSignedAngleDeg(angleA: number, angleB: number): number {
  let diff = (angleA - angleB) % TWO_PI;
  if (diff > Math.PI) diff -= TWO_PI;
  if (diff < -Math.PI) diff += TWO_PI;
  return diff * RAD_TO_DEG;
}

function eclipticLongitudeRad(
  system: StarSystemData,
  planetIndex: number,
  simDays: number,
  scratch: { x: number; y: number; z: number }
): number {
  const body = system.planets[planetIndex];
  computeKeplerianState(body, simDays, system.starMassSolar, scratch);
  return Math.atan2(scratch.z, scratch.x);
}

interface PairEvaluation {
  resonance: OrbitalResonance;
  separationDeg: number;
  crossedConjunction: boolean;
  isClosing: boolean;
  isInWindow: boolean;
}

/**
 * Evaluates all detected significant orbital resonance pairs in `system` at `simDays`
 * (optionally checking `prevSimDays` so rapid time-scales still catch conjunction crossings),
 * grouping simultaneous connected pairs into multi-planet resonance chain events (3+ bodies)
 * when two or more planets share an active resonance alignment.
 */
export function evaluateResonanceApproaches(
  system: StarSystemData,
  simDays: number,
  options?: {
    prevSimDays?: number;
    timeDirection?: number;
    enterDeg?: number;
    maxDeviationPct?: number;
    resonances?: OrbitalResonance[];
  }
): ResonanceApproachEvent[] {
  const resonances =
    options?.resonances ?? detectSystemResonances(system, options?.maxDeviationPct ?? 2.5);
  if (resonances.length === 0) return [];

  const enterDeg = options?.enterDeg ?? RESONANCE_APPROACH_ENTER_DEG;
  const dir = (options?.timeDirection ?? 1) < 0 ? -1 : 1;
  const prevDays = options?.prevSimDays;

  const planetIndexById = new Map<string, number>();
  for (let i = 0; i < system.planets.length; i++) {
    planetIndexById.set(system.planets[i].id, i);
  }

  // Precompute current longitudes per planet once
  const lonCurr = new Float64Array(system.planets.length);
  for (let i = 0; i < system.planets.length; i++) {
    lonCurr[i] = eclipticLongitudeRad(system, i, simDays, _posInner);
  }

  // Precompute previous longitudes if an interval was provided
  let lonPrev: Float64Array | null = null;
  if (prevDays !== undefined && Math.abs(simDays - prevDays) > 1e-6) {
    lonPrev = new Float64Array(system.planets.length);
    for (let i = 0; i < system.planets.length; i++) {
      lonPrev[i] = eclipticLongitudeRad(system, i, prevDays, _posOuter);
    }
  }

  const activePairs: PairEvaluation[] = [];

  for (let i = 0; i < resonances.length; i++) {
    const res = resonances[i];
    const inIdx = planetIndexById.get(res.innerBody.id);
    const outIdx = planetIndexById.get(res.outerBody.id);
    if (inIdx === undefined || outIdx === undefined) continue;

    const signedCurr = shortestSignedAngleDeg(lonCurr[inIdx], lonCurr[outIdx]);
    const sepCurr = Math.abs(signedCurr);

    let crossedConjunction = false;
    let isClosing = false;

    if (lonPrev !== null) {
      const signedPrev = shortestSignedAngleDeg(lonPrev[inIdx], lonPrev[outIdx]);
      const sepPrev = Math.abs(signedPrev);
      // Detect conjunction sign-crossing on the near side (avoiding ±180° opposition wrap)
      if (
        sepPrev < 95 &&
        sepCurr < 95 &&
        ((signedPrev < 0 && signedCurr >= 0) || (signedPrev > 0 && signedCurr <= 0))
      ) {
        crossedConjunction = true;
      }
      isClosing = sepCurr <= sepPrev + 0.05;
    } else {
      // Probe a small step ahead in current playback direction to determine if closing
      const probeDt = dir * Math.min(0.25, Math.max(0.01, res.innerBody.orbitalPeriodDays * 0.004));
      const lonInAhead = eclipticLongitudeRad(system, inIdx, simDays + probeDt, _posInner);
      const lonOutAhead = eclipticLongitudeRad(system, outIdx, simDays + probeDt, _posOuter);
      const sepAhead = Math.abs(shortestSignedAngleDeg(lonInAhead, lonOutAhead));
      isClosing = sepAhead < sepCurr;
    }

    const effectiveSep = crossedConjunction ? Math.min(sepCurr, 1.2) : sepCurr;
    const isInWindow = effectiveSep <= enterDeg || crossedConjunction;

    if (isInWindow) {
      activePairs.push({
        resonance: res,
        separationDeg: effectiveSep,
        crossedConjunction,
        isClosing,
        isInWindow: true,
      });
    }
  }

  if (activePairs.length === 0) return [];

  // Group simultaneously approaching resonant pairs that share a planet into connected chains
  // (e.g., 3-body Laplace chains in TRAPPIST-1 when d–e 3:2 and e–f 3:2 align together).
  const visited = new Uint8Array(activePairs.length);
  const events: ResonanceApproachEvent[] = [];

  for (let i = 0; i < activePairs.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;

    const component: PairEvaluation[] = [activePairs[i]];
    const bodyIds = new Set<string>([
      activePairs[i].resonance.innerBody.id,
      activePairs[i].resonance.outerBody.id,
    ]);

    let expanded = true;
    while (expanded) {
      expanded = false;
      for (let j = 0; j < activePairs.length; j++) {
        if (visited[j]) continue;
        const p = activePairs[j];
        if (bodyIds.has(p.resonance.innerBody.id) || bodyIds.has(p.resonance.outerBody.id)) {
          visited[j] = 1;
          component.push(p);
          bodyIds.add(p.resonance.innerBody.id);
          bodyIds.add(p.resonance.outerBody.id);
          expanded = true;
        }
      }
    }

    // Collect participating bodies sorted from innermost to outermost orbital period
    const bodyMap = new Map<string, ResonanceBodyBadge & { period: number }>();
    for (const item of component) {
      const { innerBody, outerBody } = item.resonance;
      if (!bodyMap.has(innerBody.id)) {
        bodyMap.set(innerBody.id, {
          id: innerBody.id,
          name: innerBody.name,
          shortName: shortResonanceBodyName(innerBody.name),
          color: innerBody.swatchColor,
          period: innerBody.orbitalPeriodDays,
        });
      }
      if (!bodyMap.has(outerBody.id)) {
        bodyMap.set(outerBody.id, {
          id: outerBody.id,
          name: outerBody.name,
          shortName: shortResonanceBodyName(outerBody.name),
          color: outerBody.swatchColor,
          period: outerBody.orbitalPeriodDays,
        });
      }
    }

    const sortedBodies = [...bodyMap.values()]
      .sort((a, b) => a.period - b.period)
      .map(({ id, name, shortName, color }) => ({ id, name, shortName, color }));

    // Sort pairs inside the component by inner orbital period, preferring adjacent links
    const sortedPairs = [...component].sort((a, b) => {
      if (a.resonance.isAdjacent !== b.resonance.isAdjacent) {
        return a.resonance.isAdjacent ? -1 : 1;
      }
      return a.resonance.innerBody.orbitalPeriodDays - b.resonance.innerBody.orbitalPeriodDays;
    });

    const lead = sortedPairs[0];
    const minSep = Math.min(...component.map((c) => c.separationDeg));
    const anyCrossed = component.some((c) => c.crossedConjunction);
    const isMultiBodyChain = sortedBodies.length >= 3;

    // Build concise ratio label: single pair -> "3:2", multi-body chain -> "3:2 · 4:3" (deduped adjacent)
    const chainPairs = isMultiBodyChain
      ? sortedPairs.filter((p) => p.resonance.isAdjacent).slice(0, 3)
      : [lead];
    const effectivePairs = chainPairs.length > 0 ? chainPairs : [lead];
    const ratioLabel = isMultiBodyChain
      ? effectivePairs.map((p) => p.resonance.ratioLabel).join(' · ')
      : lead.resonance.ratioLabel;

    const style = getResonanceHarmonicStyle(
      lead.resonance.p,
      lead.resonance.q,
      lead.resonance.deviationPct
    );

    const key = `${system.id}:${sortedBodies.map((b) => b.id).join('+')}:${ratioLabel}`;
    const phase: ResonanceApproachPhase =
      anyCrossed || minSep <= RESONANCE_EXACT_LOCK_DEG ? 'exact' : 'approaching';

    events.push({
      key,
      systemId: system.id,
      ratioLabel,
      p: lead.resonance.p,
      q: lead.resonance.q,
      deviationPct: lead.resonance.deviationPct,
      accentHex: style.cssHex,
      badgeTextClass: style.badgeTextClass,
      badgeBorderClass: style.badgeBorderClass,
      stabilityLabel: style.stabilityLabel,
      bodies: sortedBodies,
      focusBodyId: sortedBodies[0].id,
      separationDeg: minSep,
      phase,
      isMultiBodyChain,
      isInWindow: true,
    });
  }

  // Prioritize multi-body chains, then exact locks, then smallest angular separation
  events.sort((a, b) => {
    if (a.isMultiBodyChain !== b.isMultiBodyChain) return a.isMultiBodyChain ? -1 : 1;
    if (a.phase !== b.phase) return a.phase === 'exact' ? -1 : 1;
    return a.separationDeg - b.separationDeg;
  });

  return events;
}

export interface ResonanceNotificationTrackerState {
  /** Keys currently inside the active approach window (for hysteresis re-arming) */
  activeKeys: Set<string>;
  /** Last real-time timestamp (ms) a given resonance key emitted a notification */
  lastNotifiedAtMs: Map<string, number>;
}

export function createResonanceNotificationTracker(): ResonanceNotificationTrackerState {
  return {
    activeKeys: new Set<string>(),
    lastNotifiedAtMs: new Map<string, number>(),
  };
}

/**
 * Computes which approaching resonance events should trigger fresh notifications
 * while enforcing per-resonance cooldown and exit hysteresis so notifications
 * remain brief and non-intrusive even during fast simulations.
 */
export function selectNewResonanceNotifications(
  approaches: readonly ResonanceApproachEvent[],
  tracker: ResonanceNotificationTrackerState,
  nowMs: number,
  options?: {
    cooldownMs?: number;
    durationMs?: number;
    maxBatch?: number;
  }
): ActiveResonanceNotification[] {
  const cooldownMs = options?.cooldownMs ?? RESONANCE_NOTIFICATION_COOLDOWN_MS;
  const durationMs = options?.durationMs ?? RESONANCE_NOTIFICATION_DURATION_MS;
  const maxBatch = options?.maxBatch ?? 2;

  const currentKeys = new Set<string>(approaches.map((a) => a.key));

  // Re-arm any previously active resonance keys that have exited the approach window
  for (const prevKey of [...tracker.activeKeys]) {
    if (!currentKeys.has(prevKey)) {
      tracker.activeKeys.delete(prevKey);
    }
  }

  const emitted: ActiveResonanceNotification[] = [];

  for (let i = 0; i < approaches.length; i++) {
    const ev = approaches[i];
    const wasActive = tracker.activeKeys.has(ev.key);
    tracker.activeKeys.add(ev.key);

    if (wasActive) continue;

    const lastAt = tracker.lastNotifiedAtMs.get(ev.key) ?? -Infinity;
    if (nowMs - lastAt < cooldownMs) continue;

    tracker.lastNotifiedAtMs.set(ev.key, nowMs);
    emitted.push({
      ...ev,
      toastId: `${ev.key}@${Math.round(nowMs)}`,
      triggeredAtMs: nowMs,
      durationMs,
    });

    if (emitted.length >= maxBatch) break;
  }

  return emitted;
}
