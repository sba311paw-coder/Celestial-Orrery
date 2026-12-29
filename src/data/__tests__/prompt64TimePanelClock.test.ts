import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DockMenuBar } from '../../components/DockMenuBar';
import { OPENING_DAYS_PER_SEC, readClock, speedChoiceStartsClock } from '../clockState';
import { REAL_TIME_DAYS_PER_SEC } from '../orbitSpeedPresets';
import { formatSimEpoch } from '../simDate';
import { currentSolarSimDays } from '../solarNow';
import { STAR_SYSTEMS } from '../systems';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');
const slice = (src: string, from: string, to: string) => {
  const start = src.indexOf(from);
  expect(start).toBeGreaterThan(-1);
  return src.slice(start, src.indexOf(to, start));
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Reset to today', () => {
  it('gives the device local date, whatever date the clock was on', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    const now = Date.parse('2027-03-15T18:35:00Z'); // 00:05 on the 16th, local
    expect(formatSimEpoch(currentSolarSimDays(now))).toBe('2027-03-16');
  });

  it('uses today in every system, and never looks at speed or pause', () => {
    const handler = slice(read('src/App.tsx'), 'const handleResetEpoch', 'const handleJumpToDate');
    expect(handler).toContain('const resetDays = currentSolarSimDays();');
    expect(handler).toContain('setDisplayDays(resetDays)');
    expect(handler).not.toMatch(/isPlaying|timeScale/);
  });

  it('drops the date field draft, which iPhone keeps because a button tap does not blur it', () => {
    const src = read('src/components/DockMenuBar.tsx');
    const handler = slice(src, 'const handleResetToToday', '};');
    expect(handler).toContain('setIsEditingDate(false)');
    expect(handler).toContain('dateInputRef.current?.blur()');
    expect(handler).toContain('onResetEpoch()');
    expect(src).toContain('onClick={handleResetToToday}');
    expect(src).toContain('ref={dateInputRef}');
  });
});

describe('one clock state for bar, speed label, slider and preset highlight', () => {
  const clock = (isPlaying: boolean, speed: number) => readClock({ isPlaying, speed });

  it('paused: Paused, no preset, slider at rest', () => {
    for (const speed of [REAL_TIME_DAYS_PER_SEC, 1, -7, 365.25]) {
      expect(clock(false, speed)).toMatchObject({
        label: 'Paused', shortLabel: 'Paused', presetId: null, isRealtime: false, sliderValue: 0,
      });
    }
  });

  it('Real time: 1x, with the Real time row selected', () => {
    expect(clock(true, REAL_TIME_DAYS_PER_SEC)).toMatchObject({
      shortLabel: '1×', presetId: 'realtime', isRealtime: true,
    });
    expect(clock(true, -REAL_TIME_DAYS_PER_SEC).isRealtime).toBe(true);
  });

  it('Daily: 1 d/s with Daily highlighted, and pausing after it clears the highlight', () => {
    const daily = clock(true, 1);
    expect(daily).toMatchObject({ shortLabel: '1 d/s', presetId: 'daily', isRealtime: false });
    expect(daily.sliderValue).toBeGreaterThan(0);
    expect(clock(false, 1).presetId).toBeNull();
    expect(clock(false, 1).label).toBe('Paused');
  });

  it('follows the eclipse slow motion speed everywhere at once', () => {
    const slowed = readClock({ isPlaying: true, speed: 7, eclipseSpeed: 0.12 });
    expect(slowed).toMatchObject({ label: '0.12 days/s', presetId: null });
    expect(slowed.sliderValue).toBeLessThan(clock(true, 7).sliderValue);
  });

  it('choosing a speed starts a paused clock; reversing direction does not', () => {
    expect(speedChoiceStartsClock(1, 1)).toBe(true);
    expect(speedChoiceStartsClock(7, -1)).toBe(true);
    expect(speedChoiceStartsClock(-1, 1)).toBe(false);
    const app = slice(read('src/App.tsx'), 'const handleManualTimeScaleChange', 'useEffect(');
    expect(app).toContain('speedChoiceStartsClock(nextSpeed, timeScaleDaysPerSecRef.current)');
    expect(app).toContain('setIsPlaying(true)');
  });

  it('is what the Time menu, speed presets and folded capsule read', () => {
    const menu = read('src/components/DockMenuBar.tsx');
    expect(menu).toContain('readClock(');
    expect(menu).not.toContain('findMatchingOrbitSpeedPreset');
    expect(menu).not.toContain('speedToSlider(absSpeed)');
    const dock = read('src/components/BottomControlDock.tsx');
    expect(dock).toContain('readClock(');
    expect(dock).not.toContain('findMatchingOrbitSpeedPreset');
    expect(dock).not.toContain('activeSpeedPreset={');
  });
});

describe('the bottom bar is the same upright and sideways', () => {
  const barButtons = (isPlaying: boolean, speed: number, isPhoneLandscape: boolean, isPhone = true) => {
    const html = renderToStaticMarkup(
      React.createElement(DockMenuBar, {
        system: STAR_SYSTEMS[0],
        systems: STAR_SYSTEMS,
        isPlaying,
        timeScaleDaysPerSec: speed,
        isPhone,
        isPhoneLandscape,
        displaySettings: {},
        webXrStatus: { support: 'unsupported', arSupport: 'unsupported' },
        activeEasingPreset: { label: 'Crisp' },
        activeEasingSpringMetrics: { zeta: 1, settlingTimeSec: 1, overshootPct: 0 },
        effectiveCameraSpring: { stiffness: 38, damping: 12, mass: 1 },
        activeVrEnvPreset: { label: 'Deep Space' },
      } as never)
    );
    const start = html.indexOf('data-testid="dock-menu-bar"');
    const buttons = html.slice(start).match(/<button[\s\S]*?<\/button>/g)!;
    return buttons.map((b) => b.replace(/<[^>]+>/g, ''));
  };
  const bar = (isPlaying: boolean, speed: number, isPhoneLandscape: boolean) =>
    barButtons(isPlaying, speed, isPhoneLandscape).slice(0, 2);

  it('shows the same Pause/Play and speed buttons', () => {
    for (const [isPlaying, speed, expected] of [
      [true, 1, ['Pause', '1 d/s']],
      [false, 1, ['Play', 'Paused']],
      [true, REAL_TIME_DAYS_PER_SEC, ['Pause', '1×']],
    ] as const) {
      expect(bar(isPlaying, speed, false)).toEqual(expected);
      expect(bar(isPlaying, speed, true)).toEqual(expected);
    }
  });

  it('opens showing 1 d/s on phone, and on iPad and desktop', () => {
    expect(bar(true, OPENING_DAYS_PER_SEC, false)).toEqual(['Pause', '1 d/s']);
    expect(bar(true, OPENING_DAYS_PER_SEC, true)).toEqual(['Pause', '1 d/s']);
    // The wider iPad and desktop bar spells the label out
    expect(barButtons(true, OPENING_DAYS_PER_SEC, false, false)).toContain('Time · 1 day/s');
  });
});
