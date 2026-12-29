import { describe, expect, it } from 'vitest';
import {
  getGravityAssistPathsForSystem,
  sampleInterplanetaryAssistPath,
} from '../gravityAssist';
import { STAR_SYSTEMS } from '../systems';
import {
  appendObservedTransitEntry,
  buildPredictedTransitLog,
  buildTransitEventLogCsv,
  createObservedTransitEntry,
  estimateTransitDurationHours,
} from '../transitEventLog';
import { parseVoiceCommand } from '../voiceCommands';

describe('Transit Event Log solver & CSV export', () => {
  const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
  const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;

  it('builds predicted transit and eclipse logs for Solar System and TRAPPIST-1', () => {
    const solarLog = buildPredictedTransitLog(solar, 9836, 24);
    expect(solarLog.length).toBeGreaterThan(0);
    for (const entry of solarLog) {
      expect(entry.source).toBe('predicted');
      expect(entry.systemId).toBe('solar');
      expect(['transit', 'eclipse']).toContain(entry.kind);
      expect(entry.depthOrPhase.length).toBeGreaterThan(0);
    }

    const trappistLog = buildPredictedTransitLog(trappist, 0, 24);
    expect(trappistLog.length).toBeGreaterThan(0);
    expect(trappistLog.some((e) => e.category === 'solar-transit')).toBe(true);
  });

  it('estimates realistic physical transit duration T14 in hours', () => {
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const hours = estimateTransitDurationHours(earth, solar.star.radiusKm, 0.0);
    // Earth central solar transit duration is ~13 hours
    expect(hours).toBeGreaterThan(10);
    expect(hours).toBeLessThan(16);

    const grazingHours = estimateTransitDurationHours(earth, solar.star.radiusKm, 0.9);
    expect(grazingHours).toBeLessThan(hours);
  });

  it('deduplicates observed eclipse entries and retains the deeper impact parameter reading', () => {
    const first = createObservedTransitEntry(solar, {
      id: 'eclipse-earth-luna-1',
      kind: 'solar-eclipse',
      label: 'Solar Eclipse',
      planetId: 'earth',
      planetName: 'Earth',
      shortPlanetName: 'Earth',
      moonId: 'luna',
      moonName: 'Luna',
      phase: 'partial',
      status: 'active',
      impactParam: 0.52,
      obscuration: 0.45,
      simDays: 9840.1,
      startsInDays: 0,
      remainingDays: 0.04,
      totalDurationDays: 0.12,
      startSimDays: 9840.02,
      endSimDays: 9840.14,
    });

    const deeper = createObservedTransitEntry(solar, {
      id: 'eclipse-earth-luna-1',
      kind: 'solar-eclipse',
      label: 'Solar Eclipse',
      planetId: 'earth',
      planetName: 'Earth',
      shortPlanetName: 'Earth',
      moonId: 'luna',
      moonName: 'Luna',
      phase: 'total',
      status: 'active',
      impactParam: 0.12,
      obscuration: 0.98,
      simDays: 9840.12,
      startsInDays: 0,
      remainingDays: 0.02,
      totalDurationDays: 0.12,
      startSimDays: 9840.02,
      endSimDays: 9840.14,
    });

    let log = appendObservedTransitEntry([], first);
    expect(log).toHaveLength(1);
    log = appendObservedTransitEntry(log, deeper);
    expect(log).toHaveLength(1);
    expect(log[0].impactParam).toBeCloseTo(0.12, 3);
    expect(log[0].depthOrPhase).toContain('Total');
  });

  it('exports valid CSV headers and escaped rows', () => {
    const entries = buildPredictedTransitLog(trappist, 0, 5);
    const csv = buildTransitEventLogCsv(entries, (d) => `2026-01-${String(Math.floor(d) + 1).padStart(2, '0')}`);
    const lines = csv.split('\n');
    expect(lines[0]).toContain('Source,System,Event Type,Bodies,Epoch Date (local)');
    expect(lines.length).toBe(entries.length + 1);
  });
});

describe('Multi-planet Gravity Assist transfer paths', () => {
  it('provides Voyager Grand Tour, Cassini, and Mars-Jupiter routes for the Solar System', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const paths = getGravityAssistPathsForSystem(solar);
    expect(paths.length).toBeGreaterThanOrEqual(3);
    const grandTour = paths.find((p) => p.id === 'solar-grand-tour')!;
    expect(grandTour).toBeDefined();
    expect(grandTour.planetIds).toEqual(['earth', 'jupiter', 'saturn', 'uranus', 'neptune']);
    expect(grandTour.legs).toHaveLength(4);
    expect(grandTour.totalDeltaVKmS).toBeGreaterThan(20);
    expect(grandTour.totalDeflectionDeg).toBeGreaterThan(60);
  });

  it('synthesizes multi-planet Gravity Assist routes for exoplanet systems', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const paths = getGravityAssistPathsForSystem(trappist);
    expect(paths.length).toBeGreaterThanOrEqual(2);
    expect(paths[0].planetIds.length).toBeGreaterThanOrEqual(4);
  });

  it('samples smooth curved heliocentric transfer arcs plus boosted escape tail', () => {
    const waypoints = [
      { x: 10, y: 0, z: 0 },
      { x: 0, y: 0.4, z: 22 },
      { x: -34, y: -0.2, z: 8 },
    ];
    const samples = sampleInterplanetaryAssistPath(waypoints, 20);
    // 2 legs * 20 samples + initial vertex + 12 escape tail points
    expect(samples.length).toBe(1 + 2 * 20 + 12);
    // All sample coordinates must be finite and stay clear of the host star at origin
    for (const pt of samples) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
      expect(Number.isFinite(pt.z)).toBe(true);
      expect(Math.hypot(pt.x, pt.z)).toBeGreaterThan(5);
    }
  });
});

describe('Voice commands for Transit Event Log & Galaxy Positioning', () => {
  it('parses Transit Event Log and Galaxy Position voice commands accurately', () => {
    const logCmd = parseVoiceCommand('Open transit event log');
    expect(logCmd.matched).toBe(true);
    if (logCmd.matched) {
      expect(logCmd.action.type).toBe('open-transit-log');
    }

    const moveGal = parseVoiceCommand('Move galaxy');
    expect(moveGal.matched).toBe(true);
    if (moveGal.matched) {
      expect(moveGal.action).toEqual({ type: 'toggle-galaxy-position-mode', enabled: true });
    }

    const centerGal = parseVoiceCommand('Center galaxy');
    expect(centerGal.matched).toBe(true);
    if (centerGal.matched) {
      expect(centerGal.action.type).toBe('center-galaxy-position');
    }
  });
});
