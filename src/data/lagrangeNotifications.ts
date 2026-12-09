import { computeKeplerianState, StarSystemData } from './systems';
import {
  computeVisualMassRatio,
  Cr3bpPoint3D,
  LagrangeTargetId,
  pickLagrangePathTargetPlanet,
  ROUTH_CRITICAL_MASS_RATIO,
  solveCr3bpLagrangePoints,
} from './lagrangePath';

const AU_KM = 149_597_870.7;
const SOLAR_MASS_IN_EARTH_MASSES = 332_946.0487;

export const LAGRANGE_NOTIFICATION_DURATION_MS = 5600;
export const LAGRANGE_NOTIFICATION_COOLDOWN_MS = 12000;
export const MAX_VISIBLE_LAGRANGE_NOTIFICATIONS = 3;

export type LagrangeThresholdEntityKind = 'spacecraft' | 'moon' | 'planet' | 'asteroid' | 'comet';
export type LagrangeThresholdPhase = 'entering' | 'captured';
export type LagrangeStabilityClass = 'Stable' | 'Unstable';

export interface LagrangeMarkerWorldInput {
  id: LagrangeTargetId;
  visible: boolean;
  position: Cr3bpPoint3D;
}

export interface LagrangeThresholdEntityInput {
  id: string;
  name: string;
  kind: LagrangeThresholdEntityKind;
  colorHex: string;
  visualRadius: number;
  parentPlanetId?: string;
  /** Optional target Lagrange point for a maneuver spacecraft */
  targetPointId?: LagrangeTargetId | null;
  /** Normalized progress [0, 1] along a ghost maneuver trajectory (spacecraft only) */
  progress01?: number;
  scenePos: Cr3bpPoint3D;
}

export interface LagrangeThresholdEntryEvent {
  /** Stable key used for exit hysteresis and cooldown tracking */
  key: string;
  systemId: string;
  primaryName: string;
  secondaryBodyId: string;
  secondaryName: string;
  pointId: LagrangeTargetId;
  entityKind: LagrangeThresholdEntityKind;
  entityId: string;
  entityName: string;
  parentPlanetId?: string;
  entityColor: string;
  stabilityClass: LagrangeStabilityClass;
  stabilityLabel: 'Stable Well' | 'Unstable Saddle';
  phase: LagrangeThresholdPhase;
  distanceKm: number;
  thresholdKm: number;
  /** 0 at threshold boundary, 1 at exact equilibrium nucleus */
  penetration01: number;
  /** Rounded percentage [0..100] of penetration across the critical equipotential threshold */
  potentialCrossingPct: number;
  accentHex: string;
  /** Optional world-space Lagrange point coordinates for 3D threshold ripple rendering */
  markerScenePos?: Cr3bpPoint3D;
  /** Optional world-space entity coordinates for 3D threshold lock ring rendering */
  entityScenePos?: Cr3bpPoint3D;
  /** Optional entity visual radius in scene units for scaling 3D lock rings */
  entityVisualRadius?: number;
}

export interface ActiveLagrangeNotification extends LagrangeThresholdEntryEvent {
  toastId: string;
  triggeredAtMs: number;
  durationMs: number;
}

export interface LagrangeNotificationTrackerState {
  activeKeys: Set<string>;
  lastNotifiedAtMs: Map<string, number>;
  sequence: number;
}

export function createLagrangeNotificationTracker(): LagrangeNotificationTrackerState {
  return {
    activeKeys: new Set<string>(),
    lastNotifiedAtMs: new Map<string, number>(),
    sequence: 0,
  };
}

/**
 * Computes the normalized CR3BP stability-threshold capture envelope radius around each
 * Lagrange point (in units where M1–M2 separation = 1.0):
 * - L1 / L2: Halo-orbit and stable-manifold capture radius scaled to the visual Hill radius.
 * - L3: Collinear saddle perturbation threshold on the opposite side of the primary star.
 * - L4 / L5: Equilateral Trojan tadpole stability well envelope.
 */
export function computeLagrangeStabilityThresholdNorm(
  pointId: LagrangeTargetId,
  muVisInput: number
): number {
  const mu = Math.max(1e-6, Math.min(0.08, Number.isFinite(muVisInput) ? muVisInput : 0.002));
  const rH = Math.cbrt(mu / 3);
  if (pointId === 'L1' || pointId === 'L2') {
    return Math.max(0.068, Math.min(0.145, rH * 0.56));
  }
  if (pointId === 'L3') {
    return 0.115;
  }
  return 0.155;
}

/**
 * Evaluates whether any spacecraft or celestial body (moon or planet) has entered the
 * stability threshold envelope around L1–L5 in the active Primary–Secondary CR3BP pair.
 */
export function evaluateLagrangeThresholdEntries(params: {
  systemId: string;
  primaryName: string;
  secondaryBodyId: string;
  secondaryName: string;
  muPhys: number;
  muVis: number;
  rScene: number;
  separationAU: number;
  markers: ReadonlyArray<LagrangeMarkerWorldInput>;
  entities: ReadonlyArray<LagrangeThresholdEntityInput>;
}): LagrangeThresholdEntryEvent[] {
  const {
    systemId,
    primaryName,
    secondaryBodyId,
    secondaryName,
    muPhys,
    muVis,
    rScene,
    separationAU,
    markers,
    entities,
  } = params;

  if (!Number.isFinite(rScene) || rScene <= 1e-4 || markers.length === 0 || entities.length === 0) {
    return [];
  }

  const safeSepAU = Math.max(1e-4, Number.isFinite(separationAU) ? separationAU : 1);
  const isL4L5Stable = muPhys < ROUTH_CRITICAL_MASS_RATIO;
  const entries: LagrangeThresholdEntryEvent[] = [];

  for (let ei = 0; ei < entities.length; ei++) {
    const entity = entities[ei];
    if (entity.id === secondaryBodyId) continue;

    // For a hypothetical ghost spacecraft, wait until the terminal approach/insertion leg
    // so departure near the planet does not trigger premature L1/L2 alerts.
    if (
      entity.kind === 'spacecraft' &&
      entity.progress01 !== undefined &&
      entity.progress01 < 0.62
    ) {
      continue;
    }

    for (let mi = 0; mi < markers.length; mi++) {
      const marker = markers[mi];
      if (!marker.visible) continue;

      if (
        entity.kind === 'spacecraft' &&
        entity.targetPointId &&
        marker.id !== entity.targetPointId
      ) {
        continue;
      }

      const dx = entity.scenePos.x - marker.position.x;
      const dy = entity.scenePos.y - marker.position.y;
      const dz = entity.scenePos.z - marker.position.z;
      const centerDistScene = Math.hypot(dx, dy, dz);

      const thresholdNorm = computeLagrangeStabilityThresholdNorm(marker.id, muVis);
      const thresholdScene = thresholdNorm * rScene;
      const clearanceScene = Math.max(0, centerDistScene - Math.max(0, entity.visualRadius));

      if (clearanceScene > thresholdScene) continue;

      const penetration01 = Math.max(0, Math.min(1, 1 - clearanceScene / Math.max(1e-6, thresholdScene)));
      const phase: LagrangeThresholdPhase = penetration01 >= 0.56 ? 'captured' : 'entering';
      const stabilityClass: LagrangeStabilityClass =
        (marker.id === 'L4' || marker.id === 'L5') && isL4L5Stable ? 'Stable' : 'Unstable';
      const stabilityLabel = stabilityClass === 'Stable' ? 'Stable Well' : 'Unstable Saddle';
      const accentHex =
        stabilityClass === 'Stable'
          ? '#34d399'
          : marker.id === 'L3'
            ? '#fb7185'
            : '#fbbf24';

      const distanceKm = (clearanceScene / rScene) * safeSepAU * AU_KM;
      const thresholdKm = thresholdNorm * safeSepAU * AU_KM;

      entries.push({
        key: `${systemId}:${secondaryBodyId}:${entity.id}:${marker.id}`,
        systemId,
        primaryName,
        secondaryBodyId,
        secondaryName,
        pointId: marker.id,
        entityKind: entity.kind,
        entityId: entity.id,
        entityName: entity.name,
        parentPlanetId: entity.parentPlanetId,
        entityColor: entity.colorHex,
        stabilityClass,
        stabilityLabel,
        phase,
        distanceKm,
        thresholdKm,
        penetration01,
        potentialCrossingPct: Math.round(penetration01 * 100),
        accentHex,
        markerScenePos: { x: marker.position.x, y: marker.position.y, z: marker.position.z },
        entityScenePos: { x: entity.scenePos.x, y: entity.scenePos.y, z: entity.scenePos.z },
        entityVisualRadius: entity.visualRadius,
      });
    }
  }

  entries.sort((a, b) => {
    if (a.entityKind === 'spacecraft' && b.entityKind !== 'spacecraft') return -1;
    if (b.entityKind === 'spacecraft' && a.entityKind !== 'spacecraft') return 1;
    if (a.phase === 'captured' && b.phase !== 'captured') return -1;
    if (b.phase === 'captured' && a.phase !== 'captured') return 1;
    return b.penetration01 - a.penetration01;
  });

  return entries;
}

/**
 * Pure Keplerian fallback evaluator for automated Lagrange stability-threshold detection
 * when the 3D Lagrange Point Path overlay is disabled. Computes the active planet's
 * instantaneous CR3BP co-rotating L1–L5 frame and checks whether any neighboring planet
 * enters one of its stability threshold zones.
 */
export function evaluateSystemLagrangeThresholdEntries(
  system: StarSystemData,
  focusedBodyId: string | null,
  simDays: number
): LagrangeThresholdEntryEvent[] {
  if (system.planets.length < 2) return [];
  const targetPlanet = pickLagrangePathTargetPlanet(system, focusedBodyId);
  if (!targetPlanet) return [];

  const targetState = computeKeplerianState(targetPlanet, simDays, system.starMassSolar);
  const rScene = Math.hypot(targetState.x, targetState.y, targetState.z);
  if (!Number.isFinite(rScene) || rScene <= 0.2) return [];

  const dtDays = Math.max(0.01, targetPlanet.orbitalPeriodDays * 0.002);
  const aheadState = computeKeplerianState(targetPlanet, simDays + dtDays, system.starMassSolar);

  // Build instantaneous co-rotating orthonormal basis (eRadial, eNormal, eTangential)
  const rx = targetState.x / rScene;
  const ry = targetState.y / rScene;
  const rz = targetState.z / rScene;

  let tx = aheadState.x - targetState.x;
  let ty = aheadState.y - targetState.y;
  let tz = aheadState.z - targetState.z;
  const tDotR = tx * rx + ty * ry + tz * rz;
  tx -= rx * tDotR;
  ty -= ry * tDotR;
  tz -= rz * tDotR;
  const tLen = Math.hypot(tx, ty, tz);
  if (tLen <= 1e-6) return [];
  tx /= tLen;
  ty /= tLen;
  tz /= tLen;

  const starMassEarth = Math.max(1, system.starMassSolar * SOLAR_MASS_IN_EARTH_MASSES);
  const muPhys = targetPlanet.massEarth / (starMassEarth + targetPlanet.massEarth);
  const approxHillRatio = Math.max(0.08, Math.min(0.22, Math.cbrt(muPhys / 3) * 3.4));
  const muVis = computeVisualMassRatio(muPhys, approxHillRatio);
  const pts = solveCr3bpLagrangePoints(muVis);

  const toWorld = (lx: number, lz: number): Cr3bpPoint3D => ({
    x: (rx * lx + tx * lz) * rScene,
    y: (ry * lx + ty * lz) * rScene,
    z: (rz * lx + tz * lz) * rScene,
  });

  const markers: LagrangeMarkerWorldInput[] = [
    { id: 'L1', visible: true, position: toWorld(pts.l1.x, pts.l1.z) },
    { id: 'L2', visible: true, position: toWorld(pts.l2.x, pts.l2.z) },
    { id: 'L3', visible: true, position: toWorld(pts.l3.x, pts.l3.z) },
    { id: 'L4', visible: true, position: toWorld(pts.l4.x, pts.l4.z) },
    { id: 'L5', visible: true, position: toWorld(pts.l5.x, pts.l5.z) },
  ];

  const entities: LagrangeThresholdEntityInput[] = [];
  for (let i = 0; i < system.planets.length; i++) {
    const p = system.planets[i];
    if (p.id === targetPlanet.id) continue;
    const st = computeKeplerianState(p, simDays, system.starMassSolar);
    entities.push({
      id: p.id,
      name: p.name,
      kind: 'planet',
      colorHex: p.swatchColor,
      visualRadius: p.visualRadius,
      scenePos: { x: st.x, y: st.y, z: st.z },
    });
  }

  return evaluateLagrangeThresholdEntries({
    systemId: system.id,
    primaryName: system.star.name,
    secondaryBodyId: targetPlanet.id,
    secondaryName: targetPlanet.name,
    muPhys,
    muVis,
    rScene,
    separationAU: targetState.distanceAU || targetPlanet.semiMajorAxisAU,
    markers,
    entities,
  });
}

/**
 * Filters live Lagrange stability-threshold entries through exit hysteresis and per-event
 * cooldown so automated notifications remain brief, meaningful, and non-intrusive even
 * across rapid simulation playback or repeating ghost spacecraft cruise cycles.
 */
export function selectNewLagrangeNotifications(
  entries: ReadonlyArray<LagrangeThresholdEntryEvent>,
  tracker: LagrangeNotificationTrackerState,
  nowMs: number,
  options?: {
    cooldownMs?: number;
    durationMs?: number;
  }
): ActiveLagrangeNotification[] {
  const cooldownMs = options?.cooldownMs ?? LAGRANGE_NOTIFICATION_COOLDOWN_MS;
  const durationMs = options?.durationMs ?? LAGRANGE_NOTIFICATION_DURATION_MS;
  const currentKeys = new Set<string>(entries.map((e) => e.key));

  // Clear keys that have exited their stability threshold envelope so they re-arm cleanly
  for (const activeKey of Array.from(tracker.activeKeys)) {
    if (!currentKeys.has(activeKey)) {
      tracker.activeKeys.delete(activeKey);
    }
  }

  const newlyTriggered: ActiveLagrangeNotification[] = [];

  for (const entry of entries) {
    if (tracker.activeKeys.has(entry.key)) {
      continue;
    }

    const lastSent = tracker.lastNotifiedAtMs.get(entry.key);
    if (lastSent !== undefined && nowMs - lastSent < cooldownMs) {
      tracker.activeKeys.add(entry.key);
      continue;
    }

    tracker.activeKeys.add(entry.key);
    tracker.lastNotifiedAtMs.set(entry.key, nowMs);
    tracker.sequence += 1;

    newlyTriggered.push({
      ...entry,
      toastId: `lag-${tracker.sequence}-${entry.key}`,
      triggeredAtMs: nowMs,
      durationMs,
    });
  }

  return newlyTriggered;
}

export const LAGRANGE_THRESHOLD_ENTRANCE_SEC = 0.55;
export const LAGRANGE_THRESHOLD_EXIT_SEC = 0.42;

export const MIN_LAGRANGE_GLOW_INTENSITY = 0.25;
export const MAX_LAGRANGE_GLOW_INTENSITY = 2.25;
export const DEFAULT_LAGRANGE_GLOW_INTENSITY = 1.0;

/**
 * Clamps a user-configured Lagrange crossing glow intensity multiplier to a safe visual range.
 */
export function clampLagrangeGlowIntensity(value?: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return DEFAULT_LAGRANGE_GLOW_INTENSITY;
  }
  return Math.max(MIN_LAGRANGE_GLOW_INTENSITY, Math.min(MAX_LAGRANGE_GLOW_INTENSITY, value));
}

export interface LagrangeThresholdEntranceState {
  /** Normalized smooth ease-out entrance progress in [0, 1] */
  eased01: number;
  /** Smoothly ramped scale multiplier (~0.44 -> 1.0 with subtle damped settle) */
  scale: number;
  /** Smoothly ramped opacity multiplier in [0, 1] */
  opacity: number;
}

export interface LagrangeThresholdExitState {
  /** Scale multiplier contracting gently as the body departs the potential threshold */
  scale: number;
  /** Smoothly decaying opacity multiplier in [0, 1] */
  opacity: number;
  /** True once exit fade has completed */
  finished: boolean;
}

export interface LagrangeThresholdPulseState {
  /** Smooth entrance progress [0, 1] */
  entrance01: number;
  /** Smooth entrance scale multiplier */
  entranceScale: number;
  /** Gentle organic dual-harmonic breathing scale for lock rings and beacons */
  coreScale: number;
  /** Primary eased-out expanding potential wave scale multiplier (>= 1.0) */
  waveScale: number;
  /** Primary expanding potential wave opacity in [0, 1] (zero-seam C1 envelope) */
  waveOpacity: number;
  /** Half-cycle staggered secondary expanding wave scale multiplier (>= 1.0) */
  secondaryWaveScale: number;
  /** Half-cycle staggered secondary wave opacity in [0, 1] */
  secondaryWaveOpacity: number;
  /** Breathing beacon halo glow multiplier scaled by custom glow intensity */
  beaconGlow: number;
  /** Marker reticle pulse boost when this L-point has an active threshold crossing */
  markerBoost: number;
  /** Effective clamped glow intensity multiplier [0.25, 2.25] */
  glowMultiplier: number;
}

/**
 * Evaluates a smooth ease-out entrance transition curve when a spacecraft or celestial
 * body crosses a Lagrange point potential threshold. Respects `reducedMotion`.
 */
export function computeThresholdEntranceProgress(
  ageSec: number,
  durationSec = LAGRANGE_THRESHOLD_ENTRANCE_SEC,
  reducedMotion = false
): LagrangeThresholdEntranceState {
  if (reducedMotion || !Number.isFinite(ageSec) || durationSec <= 0) {
    return { eased01: 1, scale: 1, opacity: 1 };
  }
  const raw = Math.max(0, Math.min(1, ageSec / durationSec));
  // Smooth high-order ease-out deceleration with zero sharp derivative kink
  const inv = 1 - raw;
  const eased01 = 1 - Math.pow(inv, 3.25);
  // Subtle critically-damped micro-overshoot settling fluidly to 1.0
  const overshoot = Math.sin(raw * Math.PI) * Math.pow(inv, 1.35) * 0.11;
  const scale = 0.44 + 0.56 * eased01 + overshoot;
  const opacity = Math.min(1, Math.pow(eased01, 0.82));
  return { eased01, scale, opacity };
}

/**
 * Evaluates a C2-continuous quintic smootherstep fade-out curve when a spacecraft or
 * celestial body exits a Lagrange point potential threshold envelope.
 */
export function computeThresholdExitProgress(
  exitAgeSec: number,
  durationSec = LAGRANGE_THRESHOLD_EXIT_SEC,
  reducedMotion = false
): LagrangeThresholdExitState {
  if (reducedMotion || !Number.isFinite(exitAgeSec) || durationSec <= 0) {
    return { scale: 0.88, opacity: 0, finished: true };
  }
  const raw = Math.max(0, Math.min(1, exitAgeSec / durationSec));
  // C2-continuous quintic smootherstep (zero velocity & acceleration at both ends)
  const smooth = raw * raw * raw * (raw * (raw * 6 - 15) + 10);
  const opacity = Math.max(0, 1 - smooth);
  const scale = 1 - 0.14 * smooth;
  return { scale, opacity, finished: raw >= 1 };
}

/**
 * Computes C-infinity smooth dual-harmonic pulsing indicator kinematics with eased-out
 * overlapping waves and customizable glow intensity for an active Lagrange potential crossing.
 */
export function computeLagrangeThresholdCrossingPulse(
  elapsedSec: number,
  penetration01: number,
  entranceAgeSec: number,
  phase: LagrangeThresholdPhase,
  reducedMotion = false,
  glowIntensity = DEFAULT_LAGRANGE_GLOW_INTENSITY
): LagrangeThresholdPulseState {
  const pen = Math.max(0, Math.min(1, Number.isFinite(penetration01) ? penetration01 : 0));
  const glow = clampLagrangeGlowIntensity(glowIntensity);
  const glowOpacityGain = Math.pow(glow, 0.75);
  const entrance = computeThresholdEntranceProgress(
    entranceAgeSec,
    LAGRANGE_THRESHOLD_ENTRANCE_SEC,
    reducedMotion
  );
  const capturedBoost = phase === 'captured' ? 1.18 : 1.0;

  if (reducedMotion || !Number.isFinite(elapsedSec)) {
    return {
      entrance01: 1,
      entranceScale: 1,
      coreScale: 1,
      waveScale: 1.18 + 0.14 * pen,
      waveOpacity: Math.min(1, (0.48 + 0.24 * pen) * glowOpacityGain * entrance.opacity),
      secondaryWaveScale: 1.52 + 0.2 * pen,
      secondaryWaveOpacity: Math.min(1, (0.28 + 0.18 * pen) * glowOpacityGain * entrance.opacity),
      beaconGlow: (0.88 + 0.28 * pen) * capturedBoost * glow,
      markerBoost: (0.32 + 0.42 * pen) * (0.55 + 0.45 * glow),
      glowMultiplier: glow,
    };
  }

  // Smooth periodic dual-harmonic breathing (golden-ratio detuned so pulse never feels mechanical)
  const cadence = (2.15 + 1.45 * pen) * (phase === 'captured' ? 1.15 : 1.0);
  const b1 = 0.5 - 0.5 * Math.cos(elapsedSec * cadence);
  const b2 = 0.5 - 0.5 * Math.cos(elapsedSec * cadence * 0.6180339 + 1.05);
  const breath = b1 * 0.68 + b2 * 0.32;

  // Gentle organic core breathing scale (subtle expansion/contraction on the lock ring)
  const coreScale = 1.0 + (0.045 + 0.04 * pen) * ((breath - 0.5) * 2.0) * entrance.eased01;

  // Dual overlapping eased-out expanding potential waves with C1 zero-seam sin^1.15 fade
  const waveFreq = 0.48 + 0.32 * pen;
  const wavePhase = ((elapsedSec * waveFreq) % 1 + 1) % 1;
  const secondaryPhase = ((wavePhase + 0.5) % 1 + 1) % 1;

  const easeOutPrimary = 1 - Math.pow(1 - wavePhase, 2.35);
  const easeOutSecondary = 1 - Math.pow(1 - secondaryPhase, 2.35);
  const waveAmp = 0.72 + 0.36 * pen;

  const waveScale = 1.0 + waveAmp * easeOutPrimary;
  const secondaryWaveScale = 1.0 + waveAmp * easeOutSecondary;

  const primaryFade = Math.pow(Math.max(0, Math.sin(wavePhase * Math.PI)), 1.15);
  const secondaryFade = Math.pow(Math.max(0, Math.sin(secondaryPhase * Math.PI)), 1.15);

  const waveOpacity = Math.min(
    1,
    primaryFade * (0.48 + 0.38 * pen) * glowOpacityGain * entrance.opacity
  );
  const secondaryWaveOpacity = Math.min(
    1,
    secondaryFade * (0.38 + 0.32 * pen) * glowOpacityGain * entrance.opacity
  );

  const beaconGlow =
    (0.78 + (0.42 + 0.24 * pen) * breath) * capturedBoost * glow * entrance.opacity;
  const markerBoost =
    (0.28 + 0.58 * pen) * (0.75 + 0.25 * breath) * (0.55 + 0.45 * glow) * entrance.opacity;

  return {
    entrance01: entrance.eased01,
    entranceScale: entrance.scale,
    coreScale,
    waveScale,
    waveOpacity,
    secondaryWaveScale,
    secondaryWaveOpacity,
    beaconGlow,
    markerBoost,
    glowMultiplier: glow,
  };
}


