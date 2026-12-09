import { describe, expect, it } from 'vitest';
import {
  buildCustomOrbitCurvePoints,
  computeCometOutgassingActivity,
  computeCustomBodyDerivedMetrics,
  computeCustomBodyState,
  computeCustomOrbitApsides,
  createCustomBodyFromDraft,
  createDefaultCustomBodyDraft,
  getPresetsForSystem,
  mapAuToSceneRadius,
  solveEllipticalKepler,
  solveHyperbolicKepler,
  validateCustomBodyDraft,
} from '../customSmallBodies';
import { STAR_SYSTEMS } from '../systems';
import { parseVoiceCommand } from '../voiceCommands';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const TRAPPIST = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;

describe('Custom Keplerian Asteroids & Comets Engine', () => {
  it('solves elliptical Kepler equation to high precision even at Halley-class eccentricity', () => {
    const eccentricities = [0, 0.19, 0.641, 0.967, 0.99];
    const anomalies = [0.005, 0.25, 1.2, 2.9, 5.8];

    for (const e of eccentricities) {
      for (const M of anomalies) {
        const E = solveEllipticalKepler(M, e);
        const residual = Math.abs(E - e * Math.sin(E) - M);
        expect(residual).toBeLessThan(1e-9);
      }
    }
  });

  it('solves hyperbolic Kepler equation to high precision for interstellar visitors', () => {
    const eccentricities = [1.05, 1.201, 2.1];
    const meanAnomalies = [-12, -0.8, 0, 0.6, 8.5];

    for (const e of eccentricities) {
      for (const Mh of meanAnomalies) {
        const H = solveHyperbolicKepler(Mh, e);
        const residual = Math.abs(e * Math.sinh(H) - H - Mh);
        expect(residual).toBeLessThan(1e-9);
      }
    }
  });

  it('maps physical AU radii onto the active star system planet anchors monotonically and safely outside the star', () => {
    for (const system of [SOLAR, TRAPPIST]) {
      // Every planet semi-major axis should match its exact scene orbit radius
      for (const planet of system.planets) {
        const mapped = mapAuToSceneRadius(system, planet.semiMajorAxisAU);
        expect(mapped).toBeCloseTo(planet.orbitRadiusScene, 3);
      }

      // Extremely close perihelion stays cleanly outside the star photosphere
      const nearStar = mapAuToSceneRadius(system, 0.0005);
      expect(nearStar).toBeGreaterThanOrEqual(system.star.visualRadius * 1.18);

      // Strictly monotonic across radial span
      const samples = [0.002, 0.02, 0.1, 0.5, 1.0, 2.5, 10, 35];
      for (let i = 1; i < samples.length; i++) {
        expect(mapAuToSceneRadius(system, samples[i])).toBeGreaterThan(
          mapAuToSceneRadius(system, samples[i - 1])
        );
      }
    }
  });

  it('computes accurate elliptical metrics, apsides, vis-viva velocities, and comet outgassing', () => {
    const halleyPreset = getPresetsForSystem(SOLAR).find((p) => p.id === 'halley')!;
    expect(halleyPreset).toBeDefined();

    const halley = createCustomBodyFromDraft(SOLAR.id, {
      ...halleyPreset.draft,
      meanAnomalyEpochDeg: 0,
      epochSimDays: 1000,
    });

    const metrics = computeCustomBodyDerivedMetrics(halley, SOLAR.starMassSolar);
    expect(metrics.regime).toBe('elliptical');
    expect(metrics.isRetrograde).toBe(true);
    expect(metrics.periapsisAU).toBeCloseTo(17.834 * (1 - 0.967), 3);
    expect(metrics.apoapsisAU).toBeCloseTo(17.834 * (1 + 0.967), 2);
    // Halley's period is ~75.3 years
    expect((metrics.orbitalPeriodDays ?? 0) / 365.256363).toBeCloseTo(75.3, 0);

    // At M = 0 (epochSimDays = 1000), Halley is exactly at perihelion
    const atPeri = computeCustomBodyState(halley, SOLAR, 1000);
    expect(atPeri.distanceAU).toBeCloseTo(metrics.periapsisAU, 3);
    expect(atPeri.velocityKmS).toBeCloseTo(metrics.periapsisSpeedKmS, 2);
    expect(atPeri.cometActivity).toBeGreaterThan(0.8);

    // Half an orbit later, Halley is at aphelion with much lower speed & outgassing
    const atApo = computeCustomBodyState(
      halley,
      SOLAR,
      1000 + (metrics.orbitalPeriodDays ?? 0) * 0.5
    );
    expect(atApo.distanceAU).toBeCloseTo(metrics.apoapsisAU!, 2);
    expect(atApo.velocityKmS).toBeLessThan(atPeri.velocityKmS * 0.1);
    expect(atApo.cometActivity).toBeLessThan(0.15);

    // Asteroids have zero comet outgassing regardless of distance
    expect(computeCometOutgassingActivity('asteroid', 0.4, 1.0)).toBe(0);

    const apsides = computeCustomOrbitApsides(halley, SOLAR);
    expect(apsides.periapsis.distanceAU).toBeCloseTo(metrics.periapsisAU, 3);
    expect(apsides.apoapsis?.distanceAU).toBeCloseTo(metrics.apoapsisAU!, 2);

    const curve = buildCustomOrbitCurvePoints(halley, SOLAR, 120);
    expect(curve.isClosed).toBe(true);
    expect(curve.points.length).toBe((120 + 1) * 3);
  });

  it('simulates hyperbolic interstellar trajectories cleanly with open orbit curves and unbound escape speed', () => {
    const oumuamuaPreset = getPresetsForSystem(SOLAR).find((p) => p.id === 'oumuamua')!;
    expect(oumuamuaPreset).toBeDefined();

    const visitor = createCustomBodyFromDraft(SOLAR.id, {
      ...oumuamuaPreset.draft,
      meanAnomalyEpochDeg: 0,
      epochSimDays: 500,
    });

    const metrics = computeCustomBodyDerivedMetrics(visitor, SOLAR.starMassSolar);
    expect(metrics.regime).toBe('hyperbolic');
    expect(metrics.orbitalPeriodDays).toBeNull();
    expect(metrics.apoapsisAU).toBeNull();
    expect(metrics.periapsisAU).toBeCloseTo(1.272 * (1.201 - 1), 3);

    const atPeri = computeCustomBodyState(visitor, SOLAR, 500);
    expect(atPeri.distanceAU).toBeCloseTo(metrics.periapsisAU, 3);
    // Hyperbolic speed at perihelion strictly exceeds local parabolic escape speed
    const localEscapeKmS = 29.7847 * Math.sqrt(2 / metrics.periapsisAU);
    expect(atPeri.velocityKmS).toBeGreaterThan(localEscapeKmS);

    const curve = buildCustomOrbitCurvePoints(visitor, SOLAR, 100);
    expect(curve.isClosed).toBe(false);
    expect(curve.points.length).toBe((100 + 1) * 3);
  });

  it('validates Keplerian drafts and calibrates exoplanet star system presets', () => {
    const validDraft = createDefaultCustomBodyDraft(TRAPPIST, 0, 'comet');
    expect(validateCustomBodyDraft(validDraft).valid).toBe(true);

    // TRAPPIST-1 presets should automatically scale down to TRAPPIST-1 AU range (< 0.2 AU)
    const trappistPresets = getPresetsForSystem(TRAPPIST);
    expect(trappistPresets.length).toBeGreaterThanOrEqual(3);
    expect(trappistPresets.every((p) => p.draft.semiMajorAxisAU < 0.2)).toBe(true);

    // Reject blank name, non-positive semi-major axis, parabolic gap, and out-of-range inclination
    const bad = validateCustomBodyDraft({
      ...validDraft,
      name: '   ',
      semiMajorAxisAU: -1,
      eccentricity: 1.0,
      inclinationDeg: 210,
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('parses custom orbit and Halley voice commands', () => {
    const customCmd = parseVoiceCommand('open custom orbits');
    expect(customCmd.matched).toBe(true);
    if (customCmd.matched) {
      expect(customCmd.action.type).toBe('open-custom-orbits');
    }

    const asteroidCmd = parseVoiceCommand('add asteroid');
    expect(asteroidCmd.matched).toBe(true);
    if (asteroidCmd.matched) {
      expect(asteroidCmd.action).toEqual({ type: 'open-custom-orbits', bodyType: 'asteroid' });
    }

    const halleyCmd = parseVoiceCommand('simulate Halley');
    expect(halleyCmd.matched).toBe(true);
    if (halleyCmd.matched) {
      expect(halleyCmd.action).toEqual({
        type: 'open-custom-orbits',
        bodyType: 'comet',
        presetId: 'halley',
      });
    }
  });
});
