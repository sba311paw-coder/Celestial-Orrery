/**
 * Orbit Path Sharing codec and portable JSON snapshot builder for Celestial-Orrery.
 * Encodes and restores an orbital configuration (epoch, playback speed, camera mode,
 * orbit visual layers, and customized per-planet orbital path colors) into compact
 * URL query parameters suitable for direct link sharing and scannable QR codes.
 */

import { REAL_TIME_DAYS_PER_SEC } from './orbitSpeedPresets';
import { hasCustomOrbitColor, isValidHexColor, resolveOrbitColorHex } from './orbitAppearance';
import { STAR_SYSTEMS, StarSystemData } from './systems';
import { OrreryDisplaySettings } from '../types/displaySettings';

export type ShareableCameraViewMode = 'top-down' | 'isometric' | 'system-follow';

export interface OrbitPathShareState {
  systemId: string;
  focusedBodyId: string | null;
  simDays: number;
  timeScaleDaysPerSec: number;
  cameraViewMode: ShareableCameraViewMode;
  showOrbits: boolean;
  showTrails: boolean;
  fadeOrbit: boolean;
  depthFadeTrails: boolean;
  showCircularOrbits: boolean;
  showHabitableZone: boolean;
  showDopplerShift: boolean;
  showGravityAssist: boolean;
  showSolarEjecta: boolean;
  orbitColors: Record<string, string>;
}

export interface ParsedOrbitPathOverlay {
  simDays?: number;
  timeScaleDaysPerSec?: number;
  cameraViewMode?: ShareableCameraViewMode;
  displayPatch: Partial<OrreryDisplaySettings>;
  orbitColors: Record<string, string>;
  hasOrbitShareData: boolean;
}

export const ORBIT_SHARE_QUERY_KEYS = [
  'epoch',
  'speed',
  'cam',
  'orbits',
  'ocolors',
] as const;

const ORBIT_FLAG_MAP: ReadonlyArray<{
  code: string;
  key: keyof Pick<
    OrbitPathShareState,
    | 'showOrbits'
    | 'showTrails'
    | 'fadeOrbit'
    | 'depthFadeTrails'
    | 'showCircularOrbits'
    | 'showHabitableZone'
    | 'showDopplerShift'
    | 'showGravityAssist'
    | 'showSolarEjecta'
  >;
}> = [
  { code: 'o', key: 'showOrbits' },
  { code: 't', key: 'showTrails' },
  { code: 'f', key: 'fadeOrbit' },
  { code: 'd', key: 'depthFadeTrails' },
  { code: 'c', key: 'showCircularOrbits' },
  { code: 'h', key: 'showHabitableZone' },
  { code: 'p', key: 'showDopplerShift' },
  { code: 'g', key: 'showGravityAssist' },
  { code: 'e', key: 'showSolarEjecta' },
];

const CAMERA_CODE_TO_MODE: Record<string, ShareableCameraViewMode> = {
  top: 'top-down',
  iso: 'isometric',
  follow: 'system-follow',
};

const CAMERA_MODE_TO_CODE: Record<ShareableCameraViewMode, string> = {
  'top-down': 'top',
  isometric: 'iso',
  'system-follow': 'follow',
};

/**
 * Encodes customized orbit colors for planets in `system` into a compact URL param
 * string like `earth:38bdf8,mars:fb7185`.
 */
export function encodeSystemOrbitColors(
  system: StarSystemData,
  orbitColors: Record<string, string>
): string {
  const pairs: string[] = [];
  for (const planet of system.planets) {
    if (!hasCustomOrbitColor(planet, orbitColors)) continue;
    const hex = resolveOrbitColorHex(planet, orbitColors).replace('#', '');
    pairs.push(`${planet.id}:${hex}`);
  }
  return pairs.join(',');
}

/**
 * Decodes a compact `ocolors` query parameter back into validated `#rrggbb` overrides
 * scoped to real planets in `system`.
 */
export function decodeSystemOrbitColors(
  raw: string | null,
  system: StarSystemData
): Record<string, string> {
  if (!raw || !raw.trim()) return {};
  const validPlanetIds = new Set(system.planets.map((p) => p.id));
  const result: Record<string, string> = {};
  const parts = raw.split(',');
  for (const part of parts) {
    const [planetIdRaw, hexRaw] = part.split(':');
    const planetId = (planetIdRaw ?? '').trim();
    const candidateHex = `#${(hexRaw ?? '').trim().replace(/^#/, '')}`.toLowerCase();
    if (planetId && validPlanetIds.has(planetId) && isValidHexColor(candidateHex)) {
      result[planetId] = candidateHex;
    }
  }
  return result;
}

/**
 * Encodes boolean orbit-path visual toggles into a compact flag string (e.g. `otfh`).
 */
export function encodeOrbitVisualFlags(state: OrbitPathShareState): string {
  let flags = '';
  for (const item of ORBIT_FLAG_MAP) {
    if (state[item.key]) {
      flags += item.code;
    }
  }
  return flags || 'none';
}

/**
 * Appends Orbit Path sharing query parameters onto a URLSearchParams object.
 */
export function appendOrbitPathParams(
  params: URLSearchParams,
  state: OrbitPathShareState
): void {
  const sys = STAR_SYSTEMS.find((s) => s.id === state.systemId) ?? STAR_SYSTEMS[0];
  params.set('system', sys.id);
  if (state.focusedBodyId) {
    params.set('body', state.focusedBodyId);
  }
  if (Number.isFinite(state.simDays)) {
    params.set('epoch', state.simDays.toFixed(2));
  }
  if (Number.isFinite(state.timeScaleDaysPerSec)) {
    const abs = Math.abs(state.timeScaleDaysPerSec);
    const formatted =
      abs > 0 && abs < 0.001
        ? state.timeScaleDaysPerSec.toFixed(6)
        : Number(state.timeScaleDaysPerSec.toFixed(3)).toString();
    params.set('speed', formatted);
  }
  params.set('cam', CAMERA_MODE_TO_CODE[state.cameraViewMode] ?? 'follow');
  params.set('orbits', encodeOrbitVisualFlags(state));

  const encodedColors = encodeSystemOrbitColors(sys, state.orbitColors);
  if (encodedColors) {
    params.set('ocolors', encodedColors);
  }
}

/**
 * Parses Orbit Path sharing query parameters from `window.location.search`.
 */
export function parseOrbitPathParams(
  search: string,
  systemId: string
): ParsedOrbitPathOverlay {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const sys = STAR_SYSTEMS.find((s) => s.id === systemId) ?? STAR_SYSTEMS[0];

  const rawEpoch = params.get('epoch');
  const rawSpeed = params.get('speed');
  const rawCam = params.get('cam');
  const rawOrbits = params.get('orbits');
  const rawColors = params.get('ocolors');

  const hasOrbitShareData = Boolean(
    rawEpoch || rawSpeed || rawCam || rawOrbits || rawColors
  );

  const displayPatch: Partial<OrreryDisplaySettings> = {};
  if (rawOrbits !== null) {
    const flagSet = new Set(rawOrbits === 'none' ? [] : rawOrbits.toLowerCase().split(''));
    for (const item of ORBIT_FLAG_MAP) {
      displayPatch[item.key] = flagSet.has(item.code);
    }
  }

  const orbitColors = decodeSystemOrbitColors(rawColors, sys);
  if (Object.keys(orbitColors).length > 0) {
    displayPatch.orbitColors = orbitColors;
  }

  let simDays: number | undefined;
  if (rawEpoch !== null) {
    const parsedEpoch = Number(rawEpoch);
    if (Number.isFinite(parsedEpoch) && Math.abs(parsedEpoch) <= 3_652_500) {
      simDays = parsedEpoch;
    }
  }

  let timeScaleDaysPerSec: number | undefined;
  if (rawSpeed !== null) {
    const parsedSpeed = Number(rawSpeed);
    if (Number.isFinite(parsedSpeed) && Math.abs(parsedSpeed) <= 730) {
      // Real time is written with six decimals; read it back as exactly 1x.
      timeScaleDaysPerSec =
        Math.abs(Math.abs(parsedSpeed) - REAL_TIME_DAYS_PER_SEC) < 1e-6
          ? Math.sign(parsedSpeed) * REAL_TIME_DAYS_PER_SEC
          : parsedSpeed;
    }
  }

  const cameraViewMode =
    rawCam && CAMERA_CODE_TO_MODE[rawCam.trim().toLowerCase()]
      ? CAMERA_CODE_TO_MODE[rawCam.trim().toLowerCase()]
      : undefined;

  return {
    simDays,
    timeScaleDaysPerSec,
    cameraViewMode,
    displayPatch,
    orbitColors,
    hasOrbitShareData,
  };
}

/**
 * Builds a complete standalone share URL for the current Orbit Path configuration.
 */
export function buildOrbitPathShareUrl(
  baseHref: string,
  state: OrbitPathShareState
): string {
  try {
    const parsed = new URL(baseHref, 'https://celestial-orrery.local');
    for (const key of [
      'voyage',
      'stop',
      'view',
      'scale',
      'galaxy',
      'landmark',
      'bh',
      'probe',
      'system',
      'body',
      ...ORBIT_SHARE_QUERY_KEYS,
    ]) {
      parsed.searchParams.delete(key);
    }
    appendOrbitPathParams(parsed.searchParams, state);
    return parsed.toString();
  } catch {
    return baseHref;
  }
}

/**
 * Summarizes the active orbit path share configuration for display in the Share modal.
 */
export function summarizeOrbitPathShare(
  state: OrbitPathShareState,
  formattedEpoch: string
): {
  activeLayers: string[];
  customColorCount: number;
  epochLabel: string;
} {
  const sys = STAR_SYSTEMS.find((s) => s.id === state.systemId) ?? STAR_SYSTEMS[0];
  const activeLayers: string[] = [];
  if (state.showOrbits) activeLayers.push('Orbits');
  if (state.showTrails) activeLayers.push('Trails');
  if (state.fadeOrbit) activeLayers.push('Fade Orbit');
  if (state.depthFadeTrails) activeLayers.push('Depth Fade');
  if (state.showCircularOrbits) activeLayers.push('Ideal Circle');
  if (state.showHabitableZone) activeLayers.push('HZ Band');
  if (state.showDopplerShift) activeLayers.push('Doppler');
  if (state.showGravityAssist) activeLayers.push('Gravity Assist');
  if (state.showSolarEjecta) activeLayers.push('Solar Ejecta');

  let customColorCount = 0;
  for (const planet of sys.planets) {
    if (hasCustomOrbitColor(planet, state.orbitColors)) customColorCount++;
  }

  return {
    activeLayers,
    customColorCount,
    epochLabel: formattedEpoch || `J2000 ${state.simDays >= 0 ? '+' : ''}${state.simDays.toFixed(1)}d`,
  };
}

/**
 * Builds a portable JSON document capturing the shared orbit path, custom colors,
 * and orbital elements for every planet in the active system.
 */
export function buildOrbitPathShareJson(
  state: OrbitPathShareState,
  shareUrl: string,
  formattedEpoch: string
): string {
  const sys = STAR_SYSTEMS.find((s) => s.id === state.systemId) ?? STAR_SYSTEMS[0];
  const payload = {
    schema: 'celestial-orrery/orbit-path-share/v1',
    exportedAtIso: new Date().toISOString(),
    shareUrl,
    system: {
      id: sys.id,
      name: sys.name,
      star: sys.star.name,
    },
    epoch: {
      dateUtc: formattedEpoch,
      simDaysSinceJ2000: Number(state.simDays.toFixed(3)),
      timeScaleDaysPerSec: state.timeScaleDaysPerSec,
    },
    cameraViewMode: state.cameraViewMode,
    focusedBodyId: state.focusedBodyId,
    visualLayers: {
      showOrbits: state.showOrbits,
      showTrails: state.showTrails,
      fadeOrbit: state.fadeOrbit,
      depthFadeTrails: state.depthFadeTrails,
      showCircularOrbits: state.showCircularOrbits,
      showHabitableZone: state.showHabitableZone,
      showDopplerShift: state.showDopplerShift,
      showGravityAssist: state.showGravityAssist,
      showSolarEjecta: state.showSolarEjecta,
    },
    orbits: sys.planets.map((p) => ({
      id: p.id,
      name: p.name,
      semiMajorAxisAU: p.semiMajorAxisAU,
      eccentricity: p.eccentricity,
      inclinationDeg: p.inclinationDeg,
      orbitalPeriodDays: p.orbitalPeriodDays,
      orbitColorHex: resolveOrbitColorHex(p, state.orbitColors),
      isCustomColor: hasCustomOrbitColor(p, state.orbitColors),
    })),
  };
  return JSON.stringify(payload, null, 2);
}
