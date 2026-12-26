import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  slowPlanetForFocus,
  stepPlanetFocusSpeed,
  type PlanetFocusHold,
  type PlanetFocusInput,
} from '../planetFocusSpeed';

const SOLAR = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

/** Holds the app state the hook sees, and applies the speed the rule asks for. */
function app(speed = 5, isPlaying = true) {
  let hold: PlanetFocusHold | null = null;
  const state: PlanetFocusInput = { planetId: null, systemId: 'solar', speed, isPlaying };
  return (patch: Partial<PlanetFocusInput> = {}) => {
    Object.assign(state, patch);
    const step = stepPlanetFocusSpeed(hold, state);
    hold = step.hold;
    if (step.speed !== null) {
      state.speed = step.speed;
      // The new speed renders, and the rule runs again
      const again = stepPlanetFocusSpeed(hold, state);
      hold = again.hold;
      expect(again.speed).toBeNull();
    }
    return state.speed;
  };
}

describe('prompt 43: time slows while a planet with moons is focused on a phone', () => {
  it('knows which focus is a planet with moons', () => {
    const planet = (id: string | null, phone = true) => slowPlanetForFocus(SOLAR, id, phone);
    for (const id of ['earth', 'mars', 'jupiter', 'saturn']) expect(planet(id)).toBe(id);
    for (const id of [null, 'sol', 'mercury', 'venus']) expect(planet(id)).toBeNull();
    expect(planet('jupiter', false)).toBeNull();
  });

  it.each(['jupiter', 'saturn'])('%s: 5 days/s becomes 0.25, and leaving puts 5 back', (planetId) => {
    const step = app();
    expect(step({ planetId })).toBe(0.25);
    expect(step()).toBe(0.25);
    expect(step({ planetId: null })).toBe(5);
  });

  it('keeps a speed the user picks on the planet, then restores the one from before', () => {
    const step = app();
    step({ planetId: 'jupiter' });
    expect(step({ speed: 30 })).toBe(30);
    expect(step()).toBe(30);
    expect(step({ planetId: null })).toBe(5);
  });

  it.each([0.25, 0.05, -0.1])('leaves %s days/s alone', (speed) => {
    const step = app(speed);
    expect(step({ planetId: 'saturn' })).toBe(speed);
    expect(step({ planetId: null })).toBe(speed);
  });

  it('keeps the direction when time runs backwards', () => {
    const step = app(-5);
    expect(step({ planetId: 'jupiter' })).toBe(-0.25);
    expect(step({ planetId: null })).toBe(-5);
  });

  it('does not change the speed of paused time, on arrival or later', () => {
    const step = app(5, false);
    expect(step({ planetId: 'jupiter' })).toBe(5);
    expect(step({ isPlaying: true })).toBe(5);
    expect(step({ planetId: null })).toBe(5);
  });

  it('restores on leaving while paused', () => {
    const step = app();
    step({ planetId: 'jupiter' });
    expect(step({ isPlaying: false })).toBe(0.25);
    expect(step({ planetId: null })).toBe(5);
  });

  it('going planet to planet still remembers the speed from before the first one', () => {
    const step = app();
    step({ planetId: 'jupiter' });
    step({ speed: 1 });
    expect(step({ planetId: 'saturn' })).toBe(0.25);
    expect(step({ isPlaying: false, planetId: 'jupiter' })).toBe(0.25);
    expect(step({ planetId: null, isPlaying: true })).toBe(5);
  });

  it('keeps the speed a newly opened system sets for itself', () => {
    const step = app();
    step({ planetId: 'jupiter' });
    expect(step({ planetId: null, systemId: 'trappist1', speed: 1 })).toBe(1);
  });

  it('restores when another system opens without setting a speed', () => {
    const step = app();
    step({ planetId: 'jupiter' });
    expect(step({ planetId: null, systemId: 'trappist1' })).toBe(5);
  });
});

describe('prompt 43: wiring', () => {
  const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
  const app = read('src/App.tsx');
  /** The body of one handler, up to its dependency list. */
  const handler = (name: string) => {
    const from = app.indexOf(`const ${name} = useCallback(`);
    expect(from, name).toBeGreaterThan(-1);
    return app.slice(from, app.indexOf('\n  }, [', from));
  };

  it('every way out changes the focus the rule watches', () => {
    // Sol System, and Go to > Overview
    expect(handler('handleResetOverview')).toContain('setFocusedBodyId(null)');
    expect(handler('handleGoToOverview')).toContain('handleResetOverview()');
    expect(handler('handleReturnToSolarSystem')).toContain('setFocusedBodyId(null)');
    // Card X, search and Go to a body
    expect(handler('handleSelectBody')).toContain('setFocusedBodyId(bodyId)');
    expect(app).toMatch(/handleSelectBody\(null\);\s+setFocusedMoonId\(null\);/);
    // Back arrow, and Menu to another system
    expect(app).toContain('setFocusedBodyId(entry.bodyId)');
    expect(handler('handleSelectSystem')).toContain('setFocusedBodyId(null)');
  });

  it('runs the rule on phones only, and waits out a spacecraft slow-down', () => {
    expect(app).toContain('slowPlanetForFocus(activeSystem, focusedBodyId, isPhone && !inSkyView)');
    expect(app).toContain('if (selectedNasaSpacecraftId || spacecraftSpeedOverride) return;');
    expect(app).toContain('stepPlanetFocusSpeed(planetFocusHoldRef.current');
  });

  it('the phone shows the eclipse slow-motion speed while it is in force', () => {
    for (const file of ['src/components/DockMenuBar.tsx', 'src/components/BottomControlDock.tsx']) {
      expect(read(file), file).toContain('isPhone && isPlaying && eclipseDilatedSpeed !== null');
    }
    expect(app).toContain('speedLabel={formatTimeScale(phoneEclipseSpeed ?? timeScaleDaysPerSec)}');
  });
});
