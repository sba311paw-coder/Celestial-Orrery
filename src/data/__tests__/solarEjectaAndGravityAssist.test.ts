import { describe, expect, it } from 'vitest';
import {
  buildCmeWaveSpecs,
  buildProminenceSpecs,
  computeSolarEjectaProfile,
  evaluateParkerEjectaPosition,
} from '../solarEjecta';
import {
  computeGravityAssistTelemetry,
  sampleLocalGravityAssistCurve,
  selectGravityAssistTargets,
} from '../gravityAssist';
import { STAR_SYSTEMS } from '../systems';
import { parseVoiceCommand } from '../voiceCommands';

describe('Solar Ejecta physics & geometry profiles', () => {
  it('computes valid coronal mass ejection profiles for every star system', () => {
    for (const system of STAR_SYSTEMS) {
      const profile = computeSolarEjectaProfile(system);
      expect(profile.systemId).toBe(system.id);
      expect(profile.cmeSpeedKmS).toBeGreaterThan(500);
      expect(profile.maxReachScene).toBeGreaterThan(system.star.visualRadius * 3);
      expect(profile.prominenceCount).toBeGreaterThanOrEqual(4);
      expect(profile.cmeWaveCount).toBeGreaterThanOrEqual(2);
      expect(profile.particleCount).toBeGreaterThanOrEqual(300);
      expect(profile.activityFactor).toBeGreaterThanOrEqual(1.0);
    }
  });

  it('gives ultracool red dwarfs higher flare activity and CME speed than Sol', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;

    const solProfile = computeSolarEjectaProfile(solar);
    const trappistProfile = computeSolarEjectaProfile(trappist);

    expect(trappistProfile.activityFactor).toBeGreaterThan(solProfile.activityFactor);
    expect(trappistProfile.cmeSpeedKmS).toBeGreaterThan(solProfile.cmeSpeedKmS);
  });

  it('builds deterministic prominence and CME wave specs', () => {
    const prominences = buildProminenceSpecs(5);
    const waves = buildCmeWaveSpecs(3);

    expect(prominences).toHaveLength(5);
    expect(waves).toHaveLength(3);
    for (const p of prominences) {
      expect(Number.isFinite(p.azimuthRad)).toBe(true);
      expect(p.archHeightScale).toBeGreaterThan(0.2);
    }
    for (const w of waves) {
      expect(w.cycleSeconds).toBeGreaterThan(5);
      expect(w.coneHalfAngleRad).toBeGreaterThan(0.2);
    }
  });

  it('evaluates monotonically expanding Parker-spiral ejecta trajectories', () => {
    const starR = 2.8;
    const maxReach = 18;
    const pStart = evaluateParkerEjectaPosition(0, starR, maxReach, 0.5, 0.1);
    const pMid = evaluateParkerEjectaPosition(0.5, starR, maxReach, 0.5, 0.1);
    const pEnd = evaluateParkerEjectaPosition(1, starR, maxReach, 0.5, 0.1);

    const dist = (p: [number, number, number]) => Math.hypot(p[0], p[1], p[2]);
    expect(dist(pStart)).toBeCloseTo(starR * 1.02, 2);
    expect(dist(pMid)).toBeGreaterThan(dist(pStart));
    expect(dist(pEnd)).toBeCloseTo(maxReach, 2);
  });
});

describe('Gravity Assist patched-conic solver & slingshot sampling', () => {
  it('identifies Jupiter as the strongest gravity assist in the Solar System', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const targets = selectGravityAssistTargets(solar, null, 2);

    expect(targets).toHaveLength(2);
    expect(targets[0].planetId).toBe('jupiter');
    expect(targets[1].planetId).toBe('saturn');
    expect(targets[0].deltaVGainKmS).toBeGreaterThan(targets[1].deltaVGainKmS);
    expect(targets[0].rating).toBe('Optimal Giant');
    expect(targets[0].deflectionAngleDeg).toBeGreaterThan(45);
  });

  it('focuses on the selected planet when a specific body is focused', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const targets = selectGravityAssistTargets(solar, 'earth', 2);

    expect(targets).toHaveLength(1);
    expect(targets[0].planetId).toBe('earth');
    expect(targets[0].orbitalSpeedKmS).toBeGreaterThan(25);
    expect(targets[0].orbitalSpeedKmS).toBeLessThan(35);
    expect(targets[0].escapeSpeedKmS).toBeGreaterThan(10);
    expect(targets[0].escapeSpeedKmS).toBeLessThan(12.5);
  });

  it('computes finite positive slingshot telemetry for every planet in every star system', () => {
    for (const system of STAR_SYSTEMS) {
      for (const planet of system.planets) {
        const telemetry = computeGravityAssistTelemetry(system, planet);
        expect(Number.isFinite(telemetry.deltaVGainKmS)).toBe(true);
        expect(telemetry.deltaVGainKmS).toBeGreaterThan(0);
        expect(telemetry.deflectionAngleDeg).toBeGreaterThan(0);
        expect(telemetry.deflectionAngleDeg).toBeLessThan(180);
        expect(telemetry.periapsisAltitudeKm).toBeGreaterThan(0);
      }
    }
  });

  it('samples a smooth local hyperbolic slingshot curve with closest approach at t=0.5', () => {
    const periapsisScene = 1.8;
    const samples = sampleLocalGravityAssistCurve(periapsisScene, 72, 48);

    expect(samples).toHaveLength(49);
    const mid = samples[24];
    const start = samples[0];
    const end = samples[samples.length - 1];

    const planarRadius = (s: { x: number; z: number }) => Math.hypot(s.x, s.z);
    expect(planarRadius(mid)).toBeCloseTo(periapsisScene, 2);
    expect(planarRadius(start)).toBeGreaterThan(planarRadius(mid));
    expect(planarRadius(end)).toBeGreaterThan(planarRadius(mid));
    // Trailing hemisphere closest approach lies in -Z
    expect(mid.z).toBeLessThan(0);
  });
});

describe('Voice commands for Solar Ejecta and Gravity Assist', () => {
  it('parses show, hide, and toggle commands for Solar Ejecta without colliding with Solar System', () => {
    const show = parseVoiceCommand('Show solar ejecta');
    expect(show.matched).toBe(true);
    if (show.matched) {
      expect(show.action).toEqual({
        type: 'toggle-overlay',
        key: 'showSolarEjecta',
        enabled: true,
        label: 'Solar Ejecta',
      });
    }

    const hide = parseVoiceCommand('Hide solar ejecta');
    expect(hide.matched).toBe(true);
    if (hide.matched) {
      expect(hide.action).toEqual({
        type: 'toggle-overlay',
        key: 'showSolarEjecta',
        enabled: false,
        label: 'Solar Ejecta',
      });
    }

    const cme = parseVoiceCommand('Coronal mass ejection');
    expect(cme.matched).toBe(true);
    if (cme.matched) {
      expect(cme.action.type).toBe('toggle-overlay');
      if (cme.action.type === 'toggle-overlay') {
        expect(cme.action.key).toBe('showSolarEjecta');
      }
    }
  });

  it('parses show, hide, and slingshot commands for Gravity Assist', () => {
    const show = parseVoiceCommand('Show gravity assist');
    expect(show.matched).toBe(true);
    if (show.matched) {
      expect(show.action).toEqual({
        type: 'toggle-overlay',
        key: 'showGravityAssist',
        enabled: true,
        label: 'Gravity Assist',
      });
    }

    const hide = parseVoiceCommand('Hide gravity assist');
    expect(hide.matched).toBe(true);
    if (hide.matched) {
      expect(hide.action).toEqual({
        type: 'toggle-overlay',
        key: 'showGravityAssist',
        enabled: false,
        label: 'Gravity Assist',
      });
    }

    const slingshot = parseVoiceCommand('Slingshot');
    expect(slingshot.matched).toBe(true);
    if (slingshot.matched) {
      expect(slingshot.action.type).toBe('toggle-overlay');
      if (slingshot.action.type === 'toggle-overlay') {
        expect(slingshot.action.key).toBe('showGravityAssist');
      }
    }
  });
});
