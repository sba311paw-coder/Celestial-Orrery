import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeMenuBarLayout } from '../menuBarLayout';
import { REAL_TIME_DAYS_PER_SEC } from '../orbitSpeedPresets';
import {
  formatSpeedAriaValueText,
  formatSpeedForReadout,
} from '../timeMenu';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('Prompt 26d — Time pull-down menu & playback-and-speed migration', () => {
  it('(a) dock menu bar holds Play/Pause, Go to, Time, View in order and Time uses DockMenuPanel with ARIA menu wiring', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const barIdx = menuBarSrc.indexOf('data-testid="dock-menu-bar"');
    expect(barIdx).toBeGreaterThan(0);
    const barStart = menuBarSrc.lastIndexOf('<div', barIdx);
    const barEnd = menuBarSrc.indexOf('</div>', barIdx);
    const barMarkup = menuBarSrc.slice(barStart, barEnd + 6);

    const barButtons = barMarkup.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    expect(barButtons.length).toBe(5);

    expect(barButtons[0]).toContain('onClick={onTogglePlay}');
    expect(barButtons[1]).toContain('aria-controls={GO_TO_MENU_ID}');
    expect(barButtons[1]).toContain('>Go to<');

    expect(barButtons[2]).toContain('aria-controls={TIME_MENU_ID}');
    expect(barButtons[2]).toContain('aria-haspopup="menu"');
    expect(barButtons[2]).toContain('aria-expanded={isTimeOpen}');
    expect(barButtons[2]).toContain('aria-label={`Time, ${speedReadoutLabel}`}');
    expect(barButtons[2]).toContain('`Time · ${speedReadoutLabel}`');

    expect(barButtons[3]).toContain('aria-controls={VIEW_MENU_ID}');
    expect(barButtons[3]).toContain('>View<');

    expect(barButtons[4]).toContain('aria-controls={LAYERS_MENU_ID}');
    expect(barButtons[4]).toContain('Layers');

    // Time menu renders via shared DockMenuPanel
    const timePanelStart = menuBarSrc.indexOf('id={TIME_MENU_ID}');
    expect(timePanelStart).toBeGreaterThan(0);
    const precedingPanel = menuBarSrc.slice(Math.max(0, timePanelStart - 120), timePanelStart);
    expect(precedingPanel).toContain('<DockMenuPanel');

    // Eclipse slow-down notice remains positioned above the bar
    expect(menuBarSrc).toContain('data-testid="eclipse-slowdown-notice"');
  });

  it('(b) playback-and-speed group is removed from the dock row while Layer Visibility Toggles remain and presets panel anchors to Time button', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const row2Idx = dockSrc.indexOf('Row 2: Global Scene Lighting');
    expect(row2Idx).toBeGreaterThan(0);

    const row2ToEnd = dockSrc.slice(row2Idx, row2Idx + 1200);
    expect(row2ToEnd).not.toContain('handleFlipDirection');
    expect(row2ToEnd).not.toContain('aria-label="Simulation time scale"');
    expect(row2ToEnd).not.toContain('INLINE_ORBIT_SPEED_PRESETS');
    expect(row2ToEnd).not.toContain('<span>Speed Presets</span>');
    expect(row2ToEnd).not.toContain('title="Reset orbital epoch (0)"');
    expect(row2ToEnd).not.toContain('Positions: NASA JPL Horizons');

    // Layer Visibility Toggles moved to Layers menu in prompt 26e
    expect(dockSrc).not.toContain('Layer Visibility Toggles');
    expect(dockSrc).not.toContain("label: 'Orbits'");
    expect(dockSrc).not.toContain("label: 'Trails'");

    // Existing Orbit Speed Presets panel uses DockMenuPanel anchored to timeBtnRef
    expect(dockSrc).toContain('ariaLabel="Orbit speed presets"');
    expect(dockSrc).toContain('anchorRef={timeBtnRef}');
    expect(dockSrc).not.toContain('speedPresetsBtnRef');
  });

  it('(c) Time menu includes live readout, Speed slider, radio quick presets, More speed presets..., Reverse time, Date, Reset to today, and positions source', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const timePanelStart = menuBarSrc.indexOf('id={TIME_MENU_ID}');
    const viewPanelStart = menuBarSrc.indexOf('id={VIEW_MENU_ID}');
    expect(timePanelStart).toBeGreaterThan(0);
    expect(viewPanelStart).toBeGreaterThan(timePanelStart);
    const timeSrc = menuBarSrc.slice(timePanelStart, viewPanelStart);

    // Live speed readout + same color rules
    expect(timeSrc).toContain('data-testid="time-menu-speed-readout"');
    expect(timeSrc).toContain('{speedReadoutLabel}');
    expect(timeSrc).toContain('text-sky-200');
    expect(timeSrc).toContain('text-fuchsia-300');
    expect(timeSrc).toContain('text-cyan-300');

    // Speed slider with VoiceOver label & valuetext using formatSpeedForReadout
    expect(timeSrc).toContain('aria-label="Simulation speed"');
    expect(timeSrc).toContain('aria-valuetext={speedAriaValueText}');
    expect(menuBarSrc).toContain('formatSpeedForReadout(liveSpeed, liveSpeedPlaying)');
    expect(menuBarSrc).toContain('formatSpeedAriaValueText(timeScaleDaysPerSec, isPlaying)');

    // Quick speed presets as 44 px menuitemradio pills (close menu on select)
    expect(timeSrc).toContain('role="menuitemradio"');
    expect(timeSrc).toContain('Real time (1×)');
    expect(timeSrc).toContain('aria-checked={isSelected}');
    expect(timeSrc).toContain("INLINE_ORBIT_SPEED_PRESETS.filter((preset) => preset.id !== 'realtime').map");
    expect(timeSrc).toContain('min-h-[44px]');

    // More speed presets..., Reverse time (menuitemcheckbox, R), Date input, Reset to today (0), Positions source
    expect(timeSrc).toContain('More speed presets...');
    expect(timeSrc).toContain('onOpenSpeedPresets()');
    expect(timeSrc).toContain('Reverse time');
    expect(timeSrc).toContain('role="menuitemcheckbox"');
    expect(timeSrc).toContain('aria-checked={direction < 0}');
    expect(timeSrc).toContain('Forward');
    expect(timeSrc).toContain('Backward');
    expect(timeSrc).toContain('>R<');

    expect(timeSrc).toContain('type="date"');
    expect(timeSrc).toContain('onJumpToDate');
    expect(timeSrc).toContain('Reset to today');
    expect(timeSrc).toContain('onResetEpoch');
    expect(timeSrc).toContain('>0<');
    expect(timeSrc).toContain('data-testid="time-menu-positions-source"');
    expect(timeSrc).toContain('Positions: NASA JPL Horizons');
    expect(timeSrc).toContain('Positions: orbit model');

    // Slider stays open when adjusting speed; Direction stays open when flipped
    expect(timeSrc).toMatch(/aria-label="Simulation speed"[\s\S]*?onChangeTimeScale\(nextMag \* direction\);/);
    const sliderSection = timeSrc.slice(
      timeSrc.indexOf('aria-label="Simulation speed"'),
      timeSrc.indexOf("INLINE_ORBIT_SPEED_PRESETS.filter((preset) => preset.id !== 'realtime').map")
    );
    expect(sliderSection).not.toContain('closeActiveMenu');
    const reverseIdx = timeSrc.indexOf('Reverse time');
    const reverseBtnSlice = timeSrc.slice(Math.max(0, reverseIdx - 900), reverseIdx + 200);
    expect(reverseBtnSlice).not.toContain('closeActiveMenu');

    // App.tsx passes handleJumpToDate and formattedEpoch to BottomControlDock
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('formattedEpoch={formattedEpoch}');
    expect(appSrc).toContain('onJumpToDate={handleJumpToDate}');
    // Tools menu Epoch picker left intact for prompt 26h
    expect(appSrc).toContain('id="epoch-date-picker"');
  });

  it('(d) formatSpeedForReadout and formatSpeedAriaValueText produce clear plain-English speed strings', () => {
    expect(formatSpeedForReadout(2, false)).toBe('Paused');
    expect(formatSpeedForReadout(REAL_TIME_DAYS_PER_SEC, true)).toBe('Real time');
    expect(formatSpeedForReadout(1, true)).toBe('1 day/s');
    expect(formatSpeedForReadout(2.5, true)).toBe('2.5 days/s');
    expect(formatSpeedForReadout(365.25, true)).toBe('1 year/s');
    expect(formatSpeedForReadout(730, true)).toBe('2 years/s');
    expect(formatSpeedForReadout(-2.5, true)).toBe('-2.5 days/s');

    expect(formatSpeedAriaValueText(2, false)).toBe('Paused');
    expect(formatSpeedAriaValueText(REAL_TIME_DAYS_PER_SEC, true)).toBe('Real time');
    expect(formatSpeedAriaValueText(2, true)).toBe('2 days per second');
    expect(formatSpeedAriaValueText(2.5, true)).toBe('2.5 days per second');
    expect(formatSpeedAriaValueText(365.25, true)).toBe('1 year per second');
    expect(formatSpeedAriaValueText(-2, true)).toBe('2 days per second backwards');
  });

  it('(e) 5-button bar fits at 360, 390, and 430 px with every button >= 44 x 44 px', () => {
    for (const width of [360, 390, 430]) {
      const outer = computeMenuBarLayout(width, 5);
      expect(outer.mode).toBe('stacked');
      expect(outer.perButtonWidthPx).toBeGreaterThanOrEqual(44);
      expect(outer.fits).toBe(true);
    }

    // Inner widths inside dock padding on 360 / 390 / 430 px phones
    for (const innerWidth of [328, 340, 370, 410]) {
      const inner = computeMenuBarLayout(innerWidth, 5);
      expect(inner.mode).toBe('stacked');
      expect(inner.perButtonWidthPx).toBeGreaterThanOrEqual(44);
      expect(inner.fits).toBe(true);
    }

    expect(computeMenuBarLayout(480, 5).mode).toBe('inline');
  });
});
