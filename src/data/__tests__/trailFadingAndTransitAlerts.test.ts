import { describe, expect, it } from 'vitest';
import {
  computeEffectiveTrailWindow,
  computeTrailFadeAlpha,
  ORBIT_TRAIL_FADE_PRESETS,
} from '../orbitAppearance';
import {
  ActiveEclipseTelemetry,
  computeUpcomingOrbitalEvents,
  OrbitalEvent,
} from '../orbitalEvents';
import { STAR_SYSTEMS } from '../systems';
import {
  createTransitAlertTracker,
  DEFAULT_TRANSIT_ALERT_SETTINGS,
  evaluateTransitOrbitAlerts,
  findNextAlertableTransitEvent,
  formatTransitAlertTiming,
  selectNewTransitOrbitAlerts,
} from '../transitOrbitAlerts';
import { parseVoiceCommand } from '../voiceCommands';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const TRAPPIST = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;

describe('Orbit Trail Fading Math & Windowing', () => {
  it('provides 4 distinct presets spanning Uniform through Comet fade', () => {
    expect(ORBIT_TRAIL_FADE_PRESETS.map((p) => p.id)).toEqual([
      'uniform',
      'subtle',
      'balanced',
      'comet',
    ]);
  });

  it('fades alpha monotonically from tail (t=0) to leading head (t=1) with stronger decay at higher fadeStrength', () => {
    const subtleMid = computeTrailFadeAlpha(0.5, 0.35, true);
    const balancedMid = computeTrailFadeAlpha(0.5, 0.72, true);
    const cometMid = computeTrailFadeAlpha(0.5, 0.95, true);

    expect(computeTrailFadeAlpha(0, 0.72, true)).toBeCloseTo(0, 5);
    expect(computeTrailFadeAlpha(1, 0.72, true)).toBeCloseTo(1, 5);
    expect(subtleMid).toBeGreaterThan(balancedMid);
    expect(balancedMid).toBeGreaterThan(cometMid);

    // Uniform (fadeOrbit=false, strength=0) retains tail visibility
    expect(computeTrailFadeAlpha(0, 0, false)).toBeGreaterThan(0.2);
  });

  it('slices the newest trail samples cleanly based on trailLengthFraction', () => {
    const full = computeEffectiveTrailWindow(120, 120, 1.0);
    expect(full).toEqual({ startIndex: 0, drawCount: 120 });

    const half = computeEffectiveTrailWindow(120, 120, 0.5);
    expect(half).toEqual({ startIndex: 60, drawCount: 60 });

    const partialFill = computeEffectiveTrailWindow(20, 120, 0.5);
    expect(partialFill).toEqual({ startIndex: 0, drawCount: 20 });

    expect(computeEffectiveTrailWindow(0, 120, 0.85)).toEqual({
      startIndex: 0,
      drawCount: 0,
    });
  });
});

describe('Transit Orbit Alerts Engine', () => {
  it('detects live and approaching eclipses and formats timing cleanly', () => {
    const liveEclipse: ActiveEclipseTelemetry = {
      id: 'sol-earth-moon',
      status: 'active',
      kind: 'solar-eclipse',
      label: 'Solar Eclipse',
      planetId: 'earth',
      planetName: 'Earth',
      shortPlanetName: 'Earth',
      moonId: 'moon',
      moonName: 'Moon',
      impactParam: 0.14,
      obscuration: 0.99,
      phase: 'total',
      simDays: 1000,
      startsInDays: 0,
      startSimDays: 999.95,
      endSimDays: 1000.06,
      totalDurationDays: 0.11,
      remainingDays: 0.06,
    };

    const alerts = evaluateTransitOrbitAlerts(
      SOLAR,
      1000,
      [liveEclipse],
      [],
      DEFAULT_TRANSIT_ALERT_SETTINGS
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].phase).toBe('in-transit');
    expect(alerts[0].badgeLabel).toBe('Solar Eclipse');
    expect(formatTransitAlertTiming(alerts[0])).toContain('Live');
  });

  it('detects approaching and in-transit exoplanet primary transits and honors settings filters', () => {
    const events = computeUpcomingOrbitalEvents(TRAPPIST, 0, 24);
    const transitEv = findNextAlertableTransitEvent(events, 0, true);
    expect(transitEv).not.toBeNull();

    // Approach just before ingress
    const approachingEpoch = transitEv!.simDays - 0.06;
    const approaching = evaluateTransitOrbitAlerts(
      TRAPPIST,
      approachingEpoch,
      [],
      events,
      DEFAULT_TRANSIT_ALERT_SETTINGS
    );
    expect(approaching.some((a) => a.phase === 'imminent')).toBe(true);

    // At peak transit
    const live = evaluateTransitOrbitAlerts(
      TRAPPIST,
      transitEv!.simDays,
      [],
      events,
      DEFAULT_TRANSIT_ALERT_SETTINGS
    );
    expect(live.some((a) => a.phase === 'in-transit')).toBe(true);

    // Muted settings yield no alerts
    expect(
      evaluateTransitOrbitAlerts(TRAPPIST, transitEv!.simDays, [], events, {
        ...DEFAULT_TRANSIT_ALERT_SETTINGS,
        enabled: false,
      })
    ).toEqual([]);

    // Filtering out secondary eclipses excludes them
    const secondaryEvent: OrbitalEvent = {
      id: 'sec-1',
      kind: 'eclipse',
      category: 'secondary-eclipse',
      label: 'Secondary Eclipse',
      title: 'T1-b Occultation',
      detail: 'b=0.10',
      simDays: 5.0,
      primaryBodyId: TRAPPIST.planets[0].id,
    };
    expect(
      evaluateTransitOrbitAlerts(TRAPPIST, 5.0, [], [secondaryEvent], {
        ...DEFAULT_TRANSIT_ALERT_SETTINGS,
        includeSecondaryEclipses: false,
      })
    ).toEqual([]);
  });

  it('applies hysteresis and cooldown so sustained transits do not spam alerts', () => {
    const tracker = createTransitAlertTracker();
    const ev: OrbitalEvent = {
      id: 'tr-1',
      kind: 'transit',
      category: 'solar-transit',
      label: 'Primary Transit',
      title: 'T1-e',
      detail: 'Depth 0.49%',
      simDays: 10.0,
      primaryBodyId: TRAPPIST.planets[3].id,
    };

    const candidates = evaluateTransitOrbitAlerts(
      TRAPPIST,
      10.0,
      [],
      [ev],
      DEFAULT_TRANSIT_ALERT_SETTINGS
    );

    const first = selectNewTransitOrbitAlerts(candidates, tracker, 1000);
    expect(first).toHaveLength(1);

    // Still inside the same transit -> hysteresis suppresses duplicate
    const second = selectNewTransitOrbitAlerts(candidates, tracker, 2000);
    expect(second).toHaveLength(0);

    // Leaves window, re-enters within cooldown -> cooldown suppresses duplicate
    selectNewTransitOrbitAlerts([], tracker, 3000);
    const withinCooldown = selectNewTransitOrbitAlerts(candidates, tracker, 5000);
    expect(withinCooldown).toHaveLength(0);

    // Leaves window and re-enters after cooldown -> triggers cleanly
    selectNewTransitOrbitAlerts([], tracker, 25000);
    const afterCooldown = selectNewTransitOrbitAlerts(candidates, tracker, 30000);
    expect(afterCooldown).toHaveLength(1);
  });
});

describe('Voice Commands for Orbit Trail Fading & Transit Orbit Alerts', () => {
  it('parses trail fading presets and transit alert toggles', () => {
    const comet = parseVoiceCommand('Comet trails');
    expect(comet.matched).toBe(true);
    if (comet.matched) {
      expect(comet.action).toEqual({ type: 'trail-fade-preset', preset: 'comet' });
    }

    const fadeOff = parseVoiceCommand('Orbit trail fading off');
    expect(fadeOff.matched).toBe(true);
    if (fadeOff.matched) {
      expect(fadeOff.action).toEqual({ type: 'trail-fade-preset', preset: 'uniform' });
    }

    const alertsMute = parseVoiceCommand('Mute transit alerts');
    expect(alertsMute.matched).toBe(true);
    if (alertsMute.matched) {
      expect(alertsMute.action).toEqual({ type: 'transit-alerts-toggle', enabled: false });
    }

    const alertsOn = parseVoiceCommand('Transit orbit alerts on');
    expect(alertsOn.matched).toBe(true);
    if (alertsOn.matched) {
      expect(alertsOn.action).toEqual({ type: 'transit-alerts-toggle', enabled: true });
    }
  });
});
