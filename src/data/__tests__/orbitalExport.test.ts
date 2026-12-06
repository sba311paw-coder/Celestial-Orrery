import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  buildOrbitalExportFilename,
  buildOrbitalSystemExportPayload,
  formatExportByteSize,
  ORBITAL_EXPORT_SCHEMA,
  serializeOrbitalExport,
} from '../orbitalExport';

describe('orbitalExport — Keplerian orbital paths & telemetry JSON export', () => {
  const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
  const trappistSystem = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;

  it('exports full Solar System Keplerian elements, physical AU vectors, and closed orbital paths', () => {
    const payload = buildOrbitalSystemExportPayload({
      system: solarSystem,
      simDays: 9825,
      isPlaying: true,
      targetTimeScaleDaysPerSec: 5,
      effectiveTimeScaleDaysPerSec: 5,
      focusedBodyId: null,
      focusedMoonId: null,
      exportedAt: new Date('2026-12-05T17:00:00.000Z'),
    });

    expect(payload.schema).toBe(ORBITAL_EXPORT_SCHEMA);
    expect(payload.exportedAtUtc).toBe('2026-12-05T17:00:00.000Z');
    expect(payload.simulation.julianDate).toBeCloseTo(2451545 + 9825, 4);
    expect(payload.simulation.exportScope).toBe('system');
    expect(payload.system.id).toBe('solar');
    expect(payload.system.planetCountTotal).toBe(solarSystem.planets.length);
    expect(payload.bodies).toHaveLength(solarSystem.planets.length);

    const earth = payload.bodies.find((b) => b.id === 'earth')!;
    expect(earth).toBeDefined();
    expect(earth.keplerianElements.semiMajorAxisAU).toBeCloseTo(1.0, 5);
    expect(earth.keplerianElements.periapsisAU).toBeCloseTo(1 - 0.0167, 4);
    expect(earth.keplerianElements.apoapsisAU).toBeCloseTo(1 + 0.0167, 4);
    expect(earth.keplerianElements.specificOrbitalEnergyKm2S2).toBeLessThan(0);
    expect(earth.keplerianElements.specificAngularMomentumKm2S).toBeGreaterThan(0);

    // Physical 3D position norm matches instantaneous heliocentric distance
    const pos = earth.instantaneousTelemetry.positionPhysicalAU;
    expect(Math.hypot(pos.x, pos.y, pos.z)).toBeCloseTo(
      earth.instantaneousTelemetry.heliocentricDistanceAU,
      4
    );

    // Physical 3D velocity vector magnitude matches vis-viva orbital speed
    const vel = earth.instantaneousTelemetry.velocityPhysicalKmS;
    expect(Math.hypot(vel.x, vel.y, vel.z)).toBeCloseTo(
      earth.instantaneousTelemetry.orbitalSpeedKmS,
      2
    );

    // Closed 72-segment orbital path -> 73 sample points; E=0 at periapsis, E=180 at apoapsis
    expect(earth.orbitalPath).toBeDefined();
    expect(earth.orbitalPath!.sampleCount).toBe(73);
    expect(earth.orbitalPath!.closedLoop).toBe(true);
    const pFirst = earth.orbitalPath!.points[0];
    const pMid = earth.orbitalPath!.points[36];
    const pLast = earth.orbitalPath!.points[72];
    expect(pFirst.heliocentricDistanceAU).toBeCloseTo(earth.keplerianElements.periapsisAU, 4);
    expect(pMid.heliocentricDistanceAU).toBeCloseTo(earth.keplerianElements.apoapsisAU, 4);
    expect(pFirst.physicalAU[0]).toBeCloseTo(pLast.physicalAU[0], 4);
    expect(pFirst.physicalAU[1]).toBeCloseTo(pLast.physicalAU[1], 4);
    expect(pFirst.physicalAU[2]).toBeCloseTo(pLast.physicalAU[2], 4);
    expect(pFirst.sceneUnits).toBeDefined();

    // Moons & Lagrange/Halo metrics included by default
    expect(earth.moons?.length).toBeGreaterThan(0);
    expect(earth.moons![0].name).toBe('Luna');
    expect(payload.lagrangeAndHalo).toBeTruthy();
    expect(payload.lagrangeAndHalo!.jacobiConstants.L1).toBeGreaterThan(2);
  });

  it('supports focused-body scope, custom path resolution, and toggling optional layers off', () => {
    const payload = buildOrbitalSystemExportPayload({
      system: solarSystem,
      simDays: 0,
      isPlaying: false,
      targetTimeScaleDaysPerSec: 1,
      effectiveTimeScaleDaysPerSec: 1,
      focusedBodyId: 'mercury',
      focusedMoonId: null,
      options: {
        scope: 'focused',
        pathSamplesPerOrbit: 36,
        includeSceneCoordinates: false,
        includeMoons: false,
        includeResonances: false,
        includeLagrangeAndHalo: false,
        prettyPrint: false,
      },
    });

    expect(payload.simulation.exportScope).toBe('focused');
    expect(payload.system.planetCountTotal).toBe(solarSystem.planets.length);
    expect(payload.system.planetCountExported).toBe(1);
    expect(payload.bodies).toHaveLength(1);
    expect(payload.bodies[0].id).toBe('mercury');
    expect(payload.bodies[0].orbitalPath!.sampleCount).toBe(37);
    expect(payload.bodies[0].orbitalPath!.points[0].sceneUnits).toBeUndefined();
    expect(payload.bodies[0].instantaneousTelemetry.positionSceneUnits).toBeUndefined();
    expect(payload.resonances).toBeUndefined();
    expect(payload.lagrangeAndHalo).toBeUndefined();
  });

  it('omits orbitalPath arrays when pathSamplesPerOrbit is 0 and detects TRAPPIST-1 resonances', () => {
    const payload = buildOrbitalSystemExportPayload({
      system: trappistSystem,
      simDays: 12.5,
      isPlaying: true,
      targetTimeScaleDaysPerSec: 0.5,
      effectiveTimeScaleDaysPerSec: 0.5,
      focusedBodyId: 'trappist-e',
      focusedMoonId: null,
      options: {
        scope: 'system',
        pathSamplesPerOrbit: 0,
        includeResonances: true,
        includeLagrangeAndHalo: true,
      },
    });

    expect(payload.bodies).toHaveLength(trappistSystem.planets.length);
    for (const body of payload.bodies) {
      expect(body.orbitalPath).toBeUndefined();
    }
    expect(payload.resonances!.length).toBeGreaterThan(0);
    expect(payload.lagrangeAndHalo?.secondaryBodyId).toBe('trappist-e');

    // Valid JSON serialization round-trip (minified vs pretty)
    const pretty = serializeOrbitalExport(payload, true);
    const compact = serializeOrbitalExport(payload, false);
    expect(compact.length).toBeLessThan(pretty.length);
    const parsed = JSON.parse(compact);
    expect(parsed.schema).toBe(ORBITAL_EXPORT_SCHEMA);
    expect(parsed.bodies).toHaveLength(trappistSystem.planets.length);
  });

  it('builds sanitized export filenames and human-readable byte sizes', () => {
    expect(buildOrbitalExportFilename('solar', '2026-12-05')).toBe(
      'celestial-orrery-solar-keplerian-2026-12-05.json'
    );
    expect(buildOrbitalExportFilename('trappist1', '2000-01-01', 'trappist-e', 'focused')).toBe(
      'celestial-orrery-trappist1-trappist-e-keplerian-2000-01-01.json'
    );
    expect(formatExportByteSize(512)).toBe('512 B');
    expect(formatExportByteSize(2048)).toBe('2.0 KB');
    expect(formatExportByteSize(2 * 1024 * 1024)).toBe('2.00 MB');
  });
});
