import { describe, expect, it } from 'vitest';
import {
  classifyDopplerDirection,
  computeDopplerColorRgb,
  computeRelativisticDopplerZ,
  computeStarReflexRadialVelocityMS,
  evaluateBodyDopplerTelemetry,
  formatDeltaLambdaPm,
  formatDopplerZ,
  formatRadialVelocityKmS,
  formatStarReflexRvMS,
  H_ALPHA_REST_NM,
  SPEED_OF_LIGHT_KM_S,
} from '../dopplerShift';
import {
  evaluateFastForwardProgress,
  filterFutureEventsForFastForward,
  findNextEventForFastForward,
  formatFastForwardCountdown,
  formatFastForwardRate,
  getWarpPresetById,
  matchesFastForwardCategory,
} from '../fastForwardEvent';
import { OrbitalEvent } from '../orbitalEvents';
import { STAR_SYSTEMS } from '../systems';
import { parseVoiceCommand } from '../voiceCommands';

describe('Doppler Shift Astrophysical Telemetry', () => {
  const solar = STAR_SYSTEMS[0];
  const earth = solar.planets.find((p) => p.id === 'earth')!;

  it('computes relativistic Doppler shift z accurately for approaching and receding bodies', () => {
    const zApproach = computeRelativisticDopplerZ(-30);
    const zRecede = computeRelativisticDopplerZ(30);
    const zRest = computeRelativisticDopplerZ(0);

    expect(zRest).toBe(0);
    expect(zApproach).toBeCloseTo(-30 / SPEED_OF_LIGHT_KM_S, 6);
    expect(zRecede).toBeCloseTo(30 / SPEED_OF_LIGHT_KM_S, 6);
    expect(zApproach).toBeLessThan(0);
    expect(zRecede).toBeGreaterThan(0);
  });

  it('evaluates blueshift when moving toward observer camera, redshift when moving away, and transverse at 90 degrees', () => {
    const cameraPos = { x: 0, y: 0, z: 100 };
    const bodyPos = { x: 0, y: 0, z: 0 };

    const approaching = evaluateBodyDopplerTelemetry(
      earth,
      bodyPos,
      { x: 0, y: 0, z: 1 }, // moving toward +z (camera)
      29.78,
      cameraPos
    );
    expect(approaching.direction).toBe('blueshift');
    expect(approaching.radialVelocityKmS).toBeCloseTo(-29.78, 2);
    expect(approaching.shiftedHAlphaNm).toBeLessThan(H_ALPHA_REST_NM);
    expect(approaching.deltaLambdaPm).toBeLessThan(0);

    const receding = evaluateBodyDopplerTelemetry(
      earth,
      bodyPos,
      { x: 0, y: 0, z: -1 }, // moving away from camera
      29.78,
      cameraPos
    );
    expect(receding.direction).toBe('redshift');
    expect(receding.radialVelocityKmS).toBeCloseTo(29.78, 2);
    expect(receding.shiftedHAlphaNm).toBeGreaterThan(H_ALPHA_REST_NM);
    expect(receding.deltaLambdaPm).toBeGreaterThan(0);

    const transverse = evaluateBodyDopplerTelemetry(
      earth,
      bodyPos,
      { x: 1, y: 0, z: 0 }, // perpendicular to line of sight
      29.78,
      cameraPos
    );
    expect(transverse.direction).toBe('transverse');
    expect(Math.abs(transverse.radialVelocityKmS)).toBeLessThan(1e-6);
  });

  it('computes host-star reflex radial velocity opposite to massive planetary motion', () => {
    const jupiter = solar.planets.find((p) => p.id === 'jupiter')!;
    const jupReceding = evaluateBodyDopplerTelemetry(
      jupiter,
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: -1 },
      13.07,
      { x: 0, y: 0, z: 100 }
    );
    const rvStarMS = computeStarReflexRadialVelocityMS(solar, [jupReceding]);
    // Jupiter (~1/1047 M_sun) receding at ~13.07 km/s induces ~ -12.5 m/s Sun reflex velocity
    expect(rvStarMS).toBeLessThan(-11);
    expect(rvStarMS).toBeGreaterThan(-14);
  });

  it('maps blueshift to cool blue-cyan and redshift to warm crimson-red', () => {
    const blue = computeDopplerColorRgb(-1);
    const red = computeDopplerColorRgb(1);
    expect(blue.b).toBeGreaterThan(blue.r);
    expect(red.r).toBeGreaterThan(red.b);
    expect(classifyDopplerDirection(0.1)).toBe('transverse');
  });

  it('formats radial velocity, z, delta lambda, and reflex velocity cleanly', () => {
    expect(formatRadialVelocityKmS(-29.8)).toBe('-29.8 km/s');
    expect(formatRadialVelocityKmS(12.34)).toBe('+12.3 km/s');
    expect(formatDopplerZ(0)).toBe('0.00e0');
    expect(formatDeltaLambdaPm(-65.2)).toBe('-65.2 pm');
    expect(formatStarReflexRvMS(-12.45)).toBe('-12.45 m/s');
    expect(formatStarReflexRvMS(0.09)).toBe('+9.0 cm/s');
  });
});

describe('Fast Forward Event Planner & Quintic Time-Warp', () => {
  const sampleEvents: OrbitalEvent[] = [
    {
      id: 'ev-past',
      kind: 'conjunction',
      category: 'conjunction',
      label: 'Conjunction',
      title: 'Mercury–Venus',
      detail: 'Past',
      primaryBodyId: 'mercury',
      secondaryBodyId: 'venus',
      simDays: 99,
    },
    {
      id: 'ev-opp',
      kind: 'opposition',
      category: 'opposition',
      label: 'Opposition',
      title: 'Mars–Jupiter Alignment',
      detail: '0.52 AU',
      primaryBodyId: 'mars',
      secondaryBodyId: 'jupiter',
      simDays: 120,
    },
    {
      id: 'ev-ecl',
      kind: 'eclipse',
      category: 'solar-eclipse',
      label: 'Solar Eclipse',
      title: 'Total Solar Eclipse',
      detail: 'Umbra',
      primaryBodyId: 'earth',
      moonId: 'moon',
      simDays: 155,
    },
    {
      id: 'ev-per',
      kind: 'periapsis',
      category: 'periapsis',
      label: 'Perihelion',
      title: 'Earth Perihelion',
      detail: '0.983 AU',
      primaryBodyId: 'earth',
      simDays: 180,
    },
  ];

  it('filters strictly future events by category and prioritizes focused body when nearby', () => {
    expect(matchesFastForwardCategory(sampleEvents[2], 'transit-eclipse')).toBe(true);
    expect(matchesFastForwardCategory(sampleEvents[1], 'transit-eclipse')).toBe(false);

    const futureAll = filterFutureEventsForFastForward(sampleEvents, 100, 'any');
    expect(futureAll.map((e) => e.id)).toEqual(['ev-opp', 'ev-ecl', 'ev-per']);

    const nextEclipse = findNextEventForFastForward(sampleEvents, 100, 'transit-eclipse');
    expect(nextEclipse?.id).toBe('ev-ecl');

    const preferredEarth = findNextEventForFastForward(sampleEvents, 100, 'any', 'earth');
    expect(preferredEarth?.id).toBe('ev-ecl');
  });

  it('evaluates smooth monotonic quintic ease-in-out warp with zero velocity at endpoints and exact landing', () => {
    const start = 100;
    const target = 200;
    const duration = 2000;

    const t0 = evaluateFastForwardProgress(0, duration, start, target);
    const t25 = evaluateFastForwardProgress(500, duration, start, target);
    const t50 = evaluateFastForwardProgress(1000, duration, start, target);
    const t75 = evaluateFastForwardProgress(1500, duration, start, target);
    const t100 = evaluateFastForwardProgress(2000, duration, start, target);

    expect(t0.simDays).toBe(start);
    expect(t0.instantaneousRateDaysPerSec).toBe(0);
    expect(t0.completed).toBe(false);

    expect(t25.simDays).toBeGreaterThan(start);
    expect(t50.simDays).toBeCloseTo(150, 6);
    expect(t50.instantaneousRateDaysPerSec).toBeGreaterThan(t25.instantaneousRateDaysPerSec);
    expect(t75.simDays).toBeGreaterThan(t50.simDays);

    expect(t100.simDays).toBe(target);
    expect(t100.remainingDays).toBe(0);
    expect(t100.instantaneousRateDaysPerSec).toBe(0);
    expect(t100.completed).toBe(true);
  });

  it('provides presets and human-readable countdown/rate formatting', () => {
    expect(getWarpPresetById('hyper').targetDurationSec).toBeLessThan(
      getWarpPresetById('cinematic').targetDurationSec
    );
    expect(formatFastForwardCountdown(0.5)).toBe('T-12.0h');
    expect(formatFastForwardCountdown(14.25)).toBe('T-14.3d');
    expect(formatFastForwardRate(420)).toBe('1.1 yr/s');
    expect(formatFastForwardRate(35)).toBe('35 d/s');
  });
});

describe('Voice Commands for Doppler Shift & Fast Forward Event', () => {
  it('parses Doppler shift overlay toggle commands', () => {
    const showCmd = parseVoiceCommand('show doppler shift');
    expect(showCmd.matched).toBe(true);
    if (showCmd.matched) {
      expect(showCmd.action).toEqual({
        type: 'toggle-overlay',
        key: 'showDopplerShift',
        label: 'Doppler Shift',
        enabled: true,
      });
    }

    const hideCmd = parseVoiceCommand('hide doppler shift');
    expect(hideCmd.matched).toBe(true);
    if (hideCmd.matched) {
      expect(hideCmd.action).toEqual({
        type: 'toggle-overlay',
        key: 'showDopplerShift',
        label: 'Doppler Shift',
        enabled: false,
      });
    }
  });

  it('parses Fast Forward event commands and cancellation', () => {
    const nextEclipse = parseVoiceCommand('fast forward to next eclipse');
    expect(nextEclipse.matched).toBe(true);
    if (nextEclipse.matched) {
      expect(nextEclipse.action).toEqual({
        type: 'fast-forward-event',
        category: 'transit-eclipse',
      });
    }

    const nextOpp = parseVoiceCommand('next opposition');
    expect(nextOpp.matched).toBe(true);
    if (nextOpp.matched) {
      expect(nextOpp.action).toEqual({
        type: 'fast-forward-event',
        category: 'opposition',
      });
    }

    const stopWarp = parseVoiceCommand('stop fast forward');
    expect(stopWarp.matched).toBe(true);
    if (stopWarp.matched) {
      expect(stopWarp.action).toEqual({
        type: 'cancel-fast-forward',
      });
    }
  });
});
