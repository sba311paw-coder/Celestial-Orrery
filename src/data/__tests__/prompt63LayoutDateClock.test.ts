import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getHudLayout } from '../hudLayout';
import { isPhoneViewport } from '../phoneLayout';
import { isAppPhone } from '../../native/appPhone';
import { currentSolarSimDays } from '../solarNow';
import { formatSimEpoch, parseEpochDateToSimDays, resumedSimDays } from '../simDate';
import { formatSurfaceSkyDateLabel } from '../../surface/surfaceAstronomy';
import { parseOrbitPathParams } from '../orbitPathShare';
import { REAL_TIME_DAYS_PER_SEC } from '../orbitSpeedPresets';
import { followSlowdownOnTick, OPENING_DAYS_PER_SEC, readClock, restoreFollowSpeed } from '../clockState';
import { slowPlanetForFocus, stepPlanetFocusSpeed } from '../planetFocusSpeed';
import { STAR_SYSTEMS } from '../systems';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** A device with this screen; coarse means the main pointer is a finger. */
function onDevice(width: number, height: number, coarse = true, href = 'capacitor://localhost/') {
  vi.stubGlobal('window', {
    location: { href, protocol: new URL(href).protocol },
    screen: { width, height },
    matchMedia: (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }),
  });
}

describe('one width rule for phone and iPad layout', () => {
  it('agrees at every width from 500 to 639 px, upright and sideways', () => {
    for (let w = 500; w <= 639; w++) {
      for (const h of [390, 499, 500, 600, 800, 1000]) {
        expect([w, h, isPhoneViewport(w, h)]).toEqual([w, h, true]);
        expect([w, h, getHudLayout(w, h).mode]).toEqual([w, h, 'phone-sheet']);
      }
    }
  });

  it('keeps Pro Max sideways a phone and iPad mini upright an iPad', () => {
    expect(isPhoneViewport(956, 440)).toBe(true);
    expect(getHudLayout(956, 440).mode).toBe('phone-sheet');
    expect(isPhoneViewport(744, 1133)).toBe(false);
    expect(getHudLayout(744, 1133).mode).toBe('tablet-single');
  });
});

describe('unfolded foldable phone', () => {
  const FOLDABLES = [[626, 890], [890, 626], [669, 951], [720, 1114], [1114, 720]];
  const IPADS = [[744, 1133], [1133, 744], [820, 1180], [834, 1210], [1032, 1376]];

  it('is a phone in the app and in both layout rules', () => {
    for (const [w, h] of FOLDABLES) {
      onDevice(w, h);
      expect([w, h, isAppPhone()]).toEqual([w, h, true]);
      expect([w, h, isPhoneViewport(w, h)]).toEqual([w, h, true]);
      expect([w, h, getHudLayout(w, h).mode]).toEqual([w, h, 'phone-sheet']);
    }
  });

  it('leaves real iPads as iPads', () => {
    for (const [w, h] of IPADS) {
      onDevice(w, h);
      expect([w, h, isAppPhone()]).toEqual([w, h, false]);
      expect([w, h, isPhoneViewport(w, h)]).toEqual([w, h, false]);
    }
  });

  it('does not turn a small desktop window into a phone', () => {
    onDevice(1440, 700, false, 'https://example.test/');
    expect(isPhoneViewport(1440, 700)).toBe(false);
  });

  it('is matched by every phone media query in the stylesheet', () => {
    const css = read('src/index.css');
    const phoneQueries = css.match(/@media \(max-width: 639px\), \(max-height: 499px\)[^{]*\{/g) ?? [];
    expect(phoneQueries.length).toBeGreaterThan(0);
    for (const q of phoneQueries) expect(q).toContain('(pointer: coarse) and (max-device-width: 743px)');
    for (const q of css.match(/@media \(min-width: 640px\)[^{]*\{/g) ?? []) {
      expect(q).toContain('max-device-width: 743px');
    }
  });
});

describe('shown date is the device local date', () => {
  const show = (iso: string) => formatSimEpoch(currentSolarSimDays(Date.parse(iso)));

  it('is already tomorrow just after local midnight east of UTC', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    expect(show('2027-03-15T18:35:00Z')).toBe('2027-03-16'); // 00:05 local
  });

  it('is still today west of UTC when UTC is already tomorrow', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(show('2027-03-16T06:55:00Z')).toBe('2027-03-15'); // 23:55 local
  });

  it('gives back the date the user picks, far east and far west', () => {
    for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']) {
      vi.stubEnv('TZ', tz);
      for (const day of ['2027-03-14', '1969-07-20', '0042-01-05']) {
        expect(formatSimEpoch(parseEpochDateToSimDays(day)!)).toBe(day);
      }
      expect(parseEpochDateToSimDays('2027-02-30')).toBeNull();
    }
  });

  it('is used by the surface sky label', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    const days = currentSolarSimDays(Date.parse('2027-03-15T18:35:00Z'));
    expect(formatSurfaceSkyDateLabel(days, false, '')).toBe('16 Mar 2027 · 00:05');
  });

  it('is no longer labelled UTC', () => {
    for (const file of [
      'src/App.tsx',
      'src/components/DockMenuBar.tsx',
      'src/components/VoyagerMissionPanel.tsx',
      'src/components/TransitEventLogModal.tsx',
      'src/data/phoneControlsMap.ts',
    ]) {
      expect(read(file)).not.toMatch(/\(UTC\)|epochIso\} UTC/);
    }
  });
});

describe('the clock opens at 1 day per second', () => {
  const app = () => read('src/App.tsx');

  it('fails if the opening speed changes from 1 d/s', () => {
    expect(OPENING_DAYS_PER_SEC).toBe(1);
    expect(readClock({ isPlaying: true, speed: OPENING_DAYS_PER_SEC })).toMatchObject({
      shortLabel: '1 d/s', presetId: 'daily', isRealtime: false,
    });
  });

  it('is the one opening speed, the same on phone, iPad and desktop', () => {
    expect(app()).toContain('useState<number>(OPENING_DAYS_PER_SEC)');
    expect(app()).toContain('({ speed: OPENING_DAYS_PER_SEC, isTransitioning: false })');
    expect(app()).toMatch(/case 'solar':\s*return OPENING_DAYS_PER_SEC;/);
    expect(app()).not.toContain('REAL_TIME_DAYS_PER_SEC');
  });

  it('slows to 0.25 d/s when a phone lands on a planet and returns to 1 d/s on leaving', () => {
    const solar = STAR_SYSTEMS[0];
    const planetId = slowPlanetForFocus(solar, 'jupiter', true);
    expect(planetId).toBe('jupiter');
    const input = { systemId: solar.id, speed: OPENING_DAYS_PER_SEC, isPlaying: true };
    const landed = stepPlanetFocusSpeed(null, { ...input, planetId });
    expect(landed.speed).toBe(0.25);
    const left = stepPlanetFocusSpeed(landed.hold, { ...input, speed: 0.25, planetId: null });
    expect(left.speed).toBe(OPENING_DAYS_PER_SEC);
  });

  it('comes back with Restore speed after time slowed for a spacecraft', () => {
    const slowed = followSlowdownOnTick({
      craftId: 'hubble', speed: OPENING_DAYS_PER_SEC, isPlaying: true, override: null, releasedCraftId: null,
    });
    expect(slowed!.slowedTimeScaleDaysPerSec).toBeLessThan(OPENING_DAYS_PER_SEC);
    expect(restoreFollowSpeed(slowed)!.speed).toBe(OPENING_DAYS_PER_SEC);
  });

  it('keeps the speed and date a shared link sets', () => {
    expect(parseOrbitPathParams('?speed=5&epoch=100', 'solar')).toMatchObject({ timeScaleDaysPerSec: 5, simDays: 100 });
    // A Real time link is written with six decimals
    expect(parseOrbitPathParams('?speed=0.000012', 'solar').timeScaleDaysPerSec).toBe(REAL_TIME_DAYS_PER_SEC);
    expect(parseOrbitPathParams('?speed=-0.000012', 'solar').timeScaleDaysPerSec).toBe(-REAL_TIME_DAYS_PER_SEC);
  });

  it('catches up after the app was in the background, only at Real time', () => {
    const day = 86_400_000;
    expect(resumedSimDays(100, day, REAL_TIME_DAYS_PER_SEC, true)).toBeCloseTo(101, 9);
    expect(resumedSimDays(100, day, REAL_TIME_DAYS_PER_SEC, false)).toBe(100);
    expect(resumedSimDays(100, day, 5, true)).toBe(100);
    expect(app()).toContain('resumedSimDays(');
  });
});
