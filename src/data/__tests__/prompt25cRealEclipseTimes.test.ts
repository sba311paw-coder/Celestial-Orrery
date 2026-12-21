import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS, computeKeplerianState } from '../systems';
import {
  ECLIPSE_IMMINENT_WINDOW_DAYS,
  computeEclipseContactWindow,
  computeUpcomingOrbitalEvents,
  detectActiveEclipses,
  evaluatePlanetMoonEclipse,
  findEclipseAlignmentTime,
} from '../orbitalEvents';
import {
  evaluateTransitOrbitAlerts,
  formatTransitAlertTiming,
} from '../transitOrbitAlerts';
import { buildPredictedTransitLog } from '../transitEventLog';
import { LiveEclipsePanel } from '../../components/LiveEclipsePanel';
import { HudContainerProvider } from '../../components/HudContainerContext';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

// Baseline measured BEFORE Prompt 25c with the exact same seeded PRNG (seed = 25003)
// over 300 random epochs in [0, 3650] days:
//   avgActive = 3.8333 (1,150 total active, maxActive = 8)
const BASELINE_AVG_ACTIVE_ECLIPSES = 3.8333;

const TARGET_MOONS = [
  { planetId: 'mars', moonId: 'phobos', maxHours: 54 / 60 },
  { planetId: 'mars', moonId: 'deimos', maxHours: 1.4 },
  { planetId: 'earth', moonId: 'moon', maxHours: 4.0 },
  { planetId: 'jupiter', moonId: 'ganymede', maxHours: 3.6 },
  { planetId: 'saturn', moonId: 'titan', maxHours: 5.8 },
] as const;

describe('Prompt 25c — real-size moon eclipse windows, live gating, and alerts', () => {
  it('centers windows on exact alignment and bounds remainingDays <= totalDurationDays <= real max (+5%) across several orbits', () => {
    for (const target of TARGET_MOONS) {
      const planet = SOLAR.planets.find((p) => p.id === target.planetId)!;
      const moon = planet.moons!.find((m) => m.id === target.moonId)!;
      const absPeriod = Math.abs(moon.orbitalPeriodDays);
      const allowedMaxHours = target.maxHours * 1.05;
      let activeCount = 0;

      for (let i = 0; i < 240; i++) {
        const simDays = (i / 240) * absPeriod * 4;
        const found = detectActiveEclipses(SOLAR, simDays).filter(
          (e) => e.planetId === target.planetId && e.moonId === target.moonId
        );

        for (const ec of found) {
          const tAlign = findEclipseAlignmentTime(
            planet,
            moon,
            SOLAR.starMassSolar,
            simDays,
            ec.kind
          );
          expect(tAlign).toBeGreaterThanOrEqual(ec.startSimDays - 1e-9);
          expect(tAlign).toBeLessThanOrEqual(ec.endSimDays + 1e-9);

          const durationHours = ec.totalDurationDays * 24;
          expect(durationHours).toBeGreaterThan(0);
          expect(durationHours).toBeLessThanOrEqual(allowedMaxHours);

          if (ec.status === 'active') {
            activeCount += 1;
            expect(simDays).toBeGreaterThanOrEqual(ec.startSimDays - 1e-9);
            expect(simDays).toBeLessThanOrEqual(ec.endSimDays + 1e-9);
            expect(ec.remainingDays).toBeGreaterThanOrEqual(0);
            expect(ec.remainingDays).toBeLessThanOrEqual(ec.totalDurationDays + 1e-9);
          } else {
            expect(ec.status).toBe('imminent');
            expect(ec.startsInDays).toBeGreaterThan(0);
            expect(ec.startsInDays).toBeLessThanOrEqual(ECLIPSE_IMMINENT_WINDOW_DAYS + 1e-9);
          }
        }
      }

      expect(activeCount).toBeGreaterThan(0);
    }
  });

  it('never reports an eclipse active when simDays is outside its real window (before ingress or after egress)', () => {
    const saturn = SOLAR.planets.find((p) => p.id === 'saturn')!;
    const titan = saturn.moons!.find((m) => m.id === 'titan')!;
    const tAlign = findEclipseAlignmentTime(saturn, titan, SOLAR.starMassSolar, 10, 'lunar-eclipse');
    const win = computeEclipseContactWindow(saturn, titan, SOLAR.starMassSolar, tAlign, 'lunar-eclipse');

    const evalAt = (t: number) => {
      const kp = computeKeplerianState(saturn, t, SOLAR.starMassSolar);
      const ang = (t / titan.orbitalPeriodDays) * Math.PI * 2;
      const incl = (titan.inclinationDeg * Math.PI) / 180;
      const mx = kp.x + titan.orbitRadiusScene * Math.cos(incl) * Math.cos(ang);
      const my = kp.y + titan.orbitRadiusScene * Math.sin(incl);
      const mz = kp.z - titan.orbitRadiusScene * Math.cos(incl) * Math.sin(ang);
      return evaluatePlanetMoonEclipse(
        saturn.id,
        saturn.name,
        saturn.visualRadius,
        kp.x,
        kp.y,
        kp.z,
        titan.id,
        titan.name,
        titan.radiusScene,
        mx,
        my,
        mz,
        t,
        {
          planet: saturn,
          moon: titan,
          starMassSolar: SOLAR.starMassSolar,
          starRadiusKm: SOLAR.star.radiusKm,
        }
      );
    };

    // Far before ingress (inside old scene window, outside real window) -> null
    expect(evalAt(win.startSimDays - 0.15)).toBeNull();

    // Within 5 min before ingress -> imminent (not active)
    const imminent = evalAt(win.startSimDays - 2 / 1440);
    expect(imminent).not.toBeNull();
    expect(imminent!.status).toBe('imminent');

    // Inside real window -> active with exact bounded remainingDays
    const inside = evalAt(tAlign);
    expect(inside).not.toBeNull();
    expect(inside!.status).toBe('active');
    expect(inside!.remainingDays).toBeLessThanOrEqual(inside!.totalDurationDays + 1e-9);
    expect(inside!.totalDurationDays * 24).toBeLessThanOrEqual(5.8 * 1.05);

    // Just after egress (still inside old scene window) -> null
    expect(evalAt(win.endSimDays + 0.02)).toBeNull();
  });

  it('reduces average simultaneously active Solar System moon eclipses over 300 random times', () => {
    let seed = 25003;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let totalActive = 0;
    for (let i = 0; i < 300; i++) {
      const simDays = rand() * 3650;
      const active = detectActiveEclipses(SOLAR, simDays).filter((e) => e.status === 'active');
      totalActive += active.length;
      for (const e of active) {
        expect(e.remainingDays).toBeLessThanOrEqual(e.totalDurationDays + 1e-9);
        expect(simDays).toBeGreaterThanOrEqual(e.startSimDays - 1e-9);
        expect(simDays).toBeLessThanOrEqual(e.endSimDays + 1e-9);
      }
    }

    const avgActive = totalActive / 300;
    expect(avgActive).toBeLessThan(BASELINE_AVG_ACTIVE_ECLIPSES);
  });

  it('uses the real moon window in Alerts, predicted Event Log, and LiveEclipsePanel (never planet activeHalfWindow)', () => {
    const mars = SOLAR.planets.find((p) => p.id === 'mars')!;
    const phobos = mars.moons!.find((m) => m.id === 'phobos')!;
    const saturn = SOLAR.planets.find((p) => p.id === 'saturn')!;
    const titan = saturn.moons!.find((m) => m.id === 'titan')!;

    // Synthetic upcoming Phobos solar eclipse event right at its alignment epoch
    const tPhobos = findEclipseAlignmentTime(mars, phobos, SOLAR.starMassSolar, 5, 'solar-eclipse');
    const phobosWin = computeEclipseContactWindow(
      mars,
      phobos,
      SOLAR.starMassSolar,
      tPhobos,
      'solar-eclipse'
    );
    const phobosEv = {
      id: `solar-eclipse-mars-phobos-${tPhobos.toFixed(3)}`,
      kind: 'eclipse' as const,
      category: 'solar-eclipse' as const,
      label: 'Solar Eclipse',
      title: 'Mars · Phobos',
      detail: 'Umbra b=0.10',
      simDays: tPhobos,
      primaryBodyId: 'mars',
      moonId: 'phobos',
      impactParam: 0.1,
    };

    // At ingress + 1m, alert is in-transit with remaining <= real Phobos max (~54 min)
    const liveAlerts = evaluateTransitOrbitAlerts(
      SOLAR,
      phobosWin.startSimDays + 1 / 1440,
      [],
      [phobosEv]
    );
    expect(liveAlerts.length).toBe(1);
    expect(liveAlerts[0].phase).toBe('in-transit');
    expect(liveAlerts[0].remainingDays! * 1440).toBeLessThanOrEqual(54 * 1.05);
    expect(formatTransitAlertTiming(liveAlerts[0])).toMatch(/^Live · \d+m left$/);

    // After real Phobos egress, the event is NOT in-transit even though planet activeHalfWindow might still cover it
    const endedAlerts = evaluateTransitOrbitAlerts(
      SOLAR,
      phobosWin.endSimDays + 1 / 1440,
      [],
      [phobosEv]
    );
    expect(endedAlerts.length).toBe(0);

    // Upcoming Titan event: before real window starts -> imminent (not in-transit)
    const tTitan = findEclipseAlignmentTime(saturn, titan, SOLAR.starMassSolar, 10, 'lunar-eclipse');
    const titanWin = computeEclipseContactWindow(
      saturn,
      titan,
      SOLAR.starMassSolar,
      tTitan,
      'lunar-eclipse'
    );
    const titanEv = {
      id: `lunar-eclipse-saturn-titan-${tTitan.toFixed(3)}`,
      kind: 'eclipse' as const,
      category: 'lunar-eclipse' as const,
      label: 'Lunar Eclipse',
      title: 'Saturn · Titan',
      detail: 'Shadow b=0.15',
      simDays: tTitan,
      primaryBodyId: 'saturn',
      moonId: 'titan',
      impactParam: 0.15,
    };
    const titanImminent = evaluateTransitOrbitAlerts(
      SOLAR,
      titanWin.startSimDays - 0.1,
      [],
      [titanEv]
    );
    expect(titanImminent.length).toBe(1);
    expect(titanImminent[0].phase).toBe('imminent');

    // Predicted Event Log uses real durations (never exceeding real maxima) and never labels Phobos solar eclipse as Total
    const predLog = buildPredictedTransitLog(SOLAR, 0, 48);
    const phobosSolarLog = predLog.find(
      (e) => e.category === 'solar-eclipse' && e.primaryBodyId === 'mars' && e.moonId === 'phobos'
    );
    if (phobosSolarLog) {
      expect(phobosSolarLog.depthOrPhase).not.toBe('Total');
      expect(phobosSolarLog.durationLabel).toMatch(/^\d+m$/);
    }

    // LiveEclipsePanel renders bounded remaining countdown for active eclipses
    const activeTitan = {
      id: 'live-lunar-eclipse-saturn-titan',
      status: 'active' as const,
      kind: 'lunar-eclipse' as const,
      label: 'Lunar Eclipse' as const,
      planetId: 'saturn',
      planetName: 'Saturn',
      shortPlanetName: 'Saturn',
      moonId: 'titan',
      moonName: 'Titan',
      impactParam: 0.15,
      obscuration: 0.98,
      phase: 'total' as const,
      simDays: tTitan,
      startsInDays: 0,
      startSimDays: titanWin.startSimDays,
      endSimDays: titanWin.endSimDays,
      totalDurationDays: titanWin.totalDurationDays,
      remainingDays: titanWin.endSimDays - tTitan,
    };
    const html = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: false, layoutMode: 'desktop' } },
        React.createElement(LiveEclipsePanel, {
          system: SOLAR,
          systemLabel: 'Sol',
          activeEclipses: [activeTitan],
          upcomingEvents: computeUpcomingOrbitalEvents(SOLAR, tTitan, 12),
          currentSimDays: tTitan,
          eclipseAutoSlow: false,
          formatEpochDate: (d) => `Day ${d.toFixed(1)}`,
          onSelectActiveEclipse: () => {},
          onJumpToEvent: () => {},
          onToggleEclipseAutoSlow: () => {},
          onOpenTransitLog: () => {},
          onClose: () => {},
        })
      )
    );
    expect(html).toContain('Live · ');
    expect(html).toContain('left');
    expect(html).toContain('Saturn · Titan');
  });

  it('keeps Prompt 25a phases: small moons (Phobos/Deimos) are never Total while Earth Moon can be Total', () => {
    const checkSolarPhase = (planetId: string, moonId: string) => {
      const planet = SOLAR.planets.find((p) => p.id === planetId)!;
      const moon = planet.moons!.find((m) => m.id === moonId)!;
      const tAlign = findEclipseAlignmentTime(planet, moon, SOLAR.starMassSolar, 0, 'solar-eclipse');
      const kp = computeKeplerianState(planet, tAlign, SOLAR.starMassSolar);
      const len = Math.hypot(kp.x, kp.y, kp.z);
      return evaluatePlanetMoonEclipse(
        planet.id,
        planet.name,
        planet.visualRadius,
        kp.x,
        kp.y,
        kp.z,
        moon.id,
        moon.name,
        moon.radiusScene,
        kp.x - (kp.x / len) * moon.orbitRadiusScene,
        kp.y - (kp.y / len) * moon.orbitRadiusScene,
        kp.z - (kp.z / len) * moon.orbitRadiusScene,
        tAlign,
        {
          planet,
          moon,
          starMassSolar: SOLAR.starMassSolar,
          starRadiusKm: SOLAR.star.radiusKm,
        }
      );
    };

    const phobos = checkSolarPhase('mars', 'phobos');
    expect(phobos).not.toBeNull();
    expect(phobos!.phase).toBe('annular');

    const deimos = checkSolarPhase('mars', 'deimos');
    expect(deimos).not.toBeNull();
    expect(deimos!.phase).toBe('annular');

    const luna = checkSolarPhase('earth', 'moon');
    expect(luna).not.toBeNull();
    expect(luna!.phase).toBe('total');
  });
});
