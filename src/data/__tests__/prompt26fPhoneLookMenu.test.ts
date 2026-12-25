import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import {
  buildSurfaceMaterialPatch,
  getLookMenuItems,
  getResetLookPatch,
  hasCustomLookSettings,
  isLightingFineTuneCustomized,
  LOOK_MENU_ITEMS,
  LOOK_MENU_SECTIONS,
} from '../lookMenu';
import { computeMenuBarLayout } from '../menuBarLayout';
import { isPhoneViewport } from '../phoneLayout';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 26f — Phone Look menu replacing sideways look rows', () => {
  it('(a) for 390x844, 375x812, and 844x390 the phone dock bar fits 6 stacked >=44pt buttons (with short speed on Time) and removes sideways look rows', () => {
    const viewports = [
      { w: 390, h: 844 },
      { w: 375, h: 812 },
      { w: 844, h: 390 },
    ];

    for (const { w, h } of viewports) {
      expect(isPhoneViewport(w, h)).toBe(true);
      // Outer safe-area margin (12+12) + dock px-2.5 (10+10) + border (2) = 46 px
      const innerWidthPx = w - 46;
      const layout = computeMenuBarLayout(innerWidthPx, 6);
      expect(layout.fits).toBe(true);
      expect(layout.perButtonWidthPx).toBeGreaterThanOrEqual(44);
    }

    // Specifically verify 375 px portrait has >= 44 px per button across all 6 controls
    expect(computeMenuBarLayout(375 - 46, 6).perButtonWidthPx).toBeGreaterThanOrEqual(44);

    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    // Portrait phones use stacked icon-above-label style (>= 11 pt); landscape phones use one-line 44 pt buttons (26f2)
    expect(menuBarSrc).toContain('computeMenuBarLayout(barWidthPx, isPhone ? 6 : 5)');
    expect(menuBarSrc).toContain(
      "const isStacked = isPortraitPhone || (!isPhoneLandscape && barLayout.mode === 'stacked');"
    );
    expect(menuBarSrc).toContain('const isCompactPhoneBar = isStacked || isPhoneLandscape;');
    expect(menuBarSrc).toContain("const labelSizeClass = isStacked ? 'text-[11px] leading-snug' : 'text-xs';");
    expect(menuBarSrc).toContain('formatShortSpeedReadout(speedReadoutLabel)');
    const timeMenuSrc = readProjectFile('src/data/timeMenu.ts');
    expect(timeMenuSrc).toContain(".replace(' days/s', ' d/s')");
    expect(timeMenuSrc).toContain(".replace(' day/s', ' d/s')");
    expect(timeMenuSrc).toContain(".replace('Real time', '1×')");

    // Exact 6 buttons in order inside dock-menu-bar, no sideways scrolling, all >= 44 x 44
    const barIdx = menuBarSrc.indexOf('data-testid="dock-menu-bar"');
    const barStart = menuBarSrc.lastIndexOf('<div', barIdx);
    const barEnd = menuBarSrc.indexOf('</div>', barIdx);
    const barMarkup = menuBarSrc.slice(barStart, barEnd + 6);

    expect(barMarkup).toContain('flex-nowrap');
    expect(barMarkup).not.toContain('overflow-x-auto');
    expect(barMarkup).not.toContain('DockScrollRow');

    const barButtons = barMarkup.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    expect(barButtons.length).toBe(10);
    expect(barButtons[0]).toContain('onClick={onTogglePlay}');
    expect(barButtons[1]).toContain('aria-controls={TIME_MENU_ID}');
    expect(barButtons[1]).toContain('shortSpeedReadout');
    expect(barButtons[2]).toContain('aria-controls={GO_TO_MENU_ID}');
    expect(barButtons[3]).toContain('data-testid="phone-events-button"');
    expect(barButtons[4]).toContain('data-testid="phone-more-button"');
    expect(menuBarSrc).toContain('data-testid="dock-look-button"');
    expect(barButtons[8]).toContain('aria-controls={VIEW_MENU_ID}');
    expect(barButtons[9]).toContain('aria-controls={LAYERS_MENU_ID}');
    expect(menuBarSrc).toContain('aria-label="Look settings"');
    expect(menuBarSrc).toContain('aria-haspopup="dialog"');
    expect(menuBarSrc).toContain('aria-expanded={isLookOpen}');
    expect(menuBarSrc).toContain("Look{hasCustomLook ? ' · Custom' : ''}");

    for (const btn of barButtons) {
      const minH = btn.match(/min-h-\[(\d+)px\]/);
      const minW = btn.match(/min-w-\[(\d+)px\]/);
      expect(minH && Number(minH[1])).toBeGreaterThanOrEqual(44);
      expect(minW && Number(minW[1])).toBeGreaterThanOrEqual(44);
      expect(btn).toContain('hud-touch-target');
    }

    // No sideways look rows remain under the menu bar in BottomControlDock
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    expect(dockSrc).not.toContain('const DockScrollRow');
    expect(dockSrc).not.toContain('<DockScrollRow');
    expect(dockSrc).not.toContain('{!menuBarOnly && isPhone && (');
    expect(dockSrc).not.toContain('aria-label="Scroll left"');
    expect(dockSrc).not.toContain('aria-label="Scroll right"');
  });

  it('(b) lookMenu.ts lists every look control once across Light (7), Surfaces (1), and Sky (3)', () => {
    expect(LOOK_MENU_SECTIONS.map((s) => s.title)).toEqual(['Light', 'Surfaces', 'Sky']);

    const ids = new Set<string>();
    const settingKeys = new Set<string>();
    for (const item of LOOK_MENU_ITEMS) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      if (item.settingKey) {
        expect(settingKeys.has(item.settingKey)).toBe(false);
        settingKeys.add(item.settingKey);
      }
    }

    const light = LOOK_MENU_ITEMS.filter((i) => i.section === 'light');
    const surfaces = LOOK_MENU_ITEMS.filter((i) => i.section === 'surfaces');
    const sky = LOOK_MENU_ITEMS.filter((i) => i.section === 'sky');

    expect(light).toHaveLength(7);
    expect(light.map((i) => i.label)).toEqual([
      'Sun',
      'Star Glow',
      'Bloom & Flares',
      'Lighting environment',
      'Dynamic Lighting',
      'Ambient Starlight',
      'Fine-Tune',
    ]);

    expect(surfaces).toHaveLength(1);
    expect(surfaces[0].choices?.map((c) => c.label)).toEqual([
      'Procedural',
      'Real Albedo Maps',
    ]);

    expect(sky).toHaveLength(3);
    expect(sky.map((i) => i.label)).toEqual(['Sky', 'Stars', 'Headset']);
    expect(sky[0].choices?.map((c) => c.label)).toEqual(['Real photo', 'Simple stars']);
    expect(sky[1].choices?.map((c) => c.label)).toEqual(['Off', 'Bright', 'All']);
    expect(sky[2].choices?.map((c) => c.label)).toEqual(['Smooth', 'Full']);

    expect(LOOK_MENU_ITEMS).toHaveLength(11);
  });

  it('(c) every lookMenu control shares the same handler and live value as the desktop dock, with custom-dot and Reset look', () => {
    const items = getLookMenuItems(DEFAULT_DISPLAY_SETTINGS);
    expect(hasCustomLookSettings(DEFAULT_DISPLAY_SETTINGS)).toBe(false);
    expect(isLightingFineTuneCustomized(DEFAULT_DISPLAY_SETTINGS)).toBe(false);

    // Every hydrated item starts at its default value
    for (const item of items) {
      expect(item.isDefault).toBe(true);
    }

    // Handler + settingKey mapping matches BottomControlDock
    const byId = new Map(LOOK_MENU_ITEMS.map((item) => [item.id, item]));
    expect(byId.get('sun-intensity')?.handlerKey).toBe('onUpdateSettings');
    expect(byId.get('sun-intensity')?.settingKey).toBe('sunIntensity');
    expect(byId.get('star-glow-intensity')?.handlerKey).toBe('onUpdateSettings');
    expect(byId.get('star-glow-intensity')?.settingKey).toBe('starGlowIntensity');
    expect(byId.get('bloom-lens-flares')?.handlerKey).toBe('onToggleSetting');
    expect(byId.get('bloom-lens-flares')?.toggleKey).toBe('showBloomLensFlares');
    expect(byId.get('lighting-environment')?.handlerKey).toBe('onUpdateSettings');
    expect(byId.get('lighting-environment')?.settingKey).toBe('lightingEnvironment');
    expect(byId.get('dynamic-lighting')?.handlerKey).toBe('onToggleSetting');
    expect(byId.get('dynamic-lighting')?.toggleKey).toBe('dynamicLighting');
    expect(byId.get('ambient-starlight')?.handlerKey).toBe('onToggleSetting');
    expect(byId.get('ambient-starlight')?.toggleKey).toBe('ambientLightEnabled');
    expect(byId.get('lighting-fine-tune')?.handlerKey).toBe('onOpenLightingFineTune');
    expect(byId.get('surface-material-source')?.handlerKey).toBe('onUpdateSettings');
    expect(byId.get('surface-material-source')?.settingKey).toBe('surfaceMaterialSource');
    expect(byId.get('sky-background-mode')?.handlerKey).toBe('onUpdateSettings');
    expect(byId.get('sky-background-mode')?.settingKey).toBe('skyBackgroundMode');
    expect(byId.get('stars-mode')?.handlerKey).toBe('onUpdateSettings');
    expect(byId.get('stars-mode')?.settingKey).toBe('starsMode');
    expect(byId.get('headset-quality')?.handlerKey).toBe('onUpdateSettings');
    expect(byId.get('headset-quality')?.settingKey).toBe('headsetQuality');

    // Custom detection + Reset look leaves non-look settings untouched
    const customSettings = {
      ...DEFAULT_DISPLAY_SETTINGS,
      sunIntensity: 1.8,
      skyBackgroundMode: 'simple-stars' as const,
      starsMode: 'all' as const,
      headsetQuality: 'full' as const,
      showOrbits: false,
      showLabels: false,
    };
    expect(hasCustomLookSettings(customSettings)).toBe(true);
    const resetPatch = getResetLookPatch();
    expect(resetPatch.sunIntensity).toBe(DEFAULT_DISPLAY_SETTINGS.sunIntensity);
    expect(resetPatch.skyBackgroundMode).toBe(DEFAULT_DISPLAY_SETTINGS.skyBackgroundMode);
    expect(resetPatch.starsMode).toBe(DEFAULT_DISPLAY_SETTINGS.starsMode);
    expect(resetPatch.headsetQuality).toBe(DEFAULT_DISPLAY_SETTINGS.headsetQuality);
    expect(resetPatch.showOrbits).toBeUndefined();
    expect(resetPatch.showLabels).toBeUndefined();

    // Surface material patch matches desktop false-albedo safeguard
    expect(buildSurfaceMaterialPatch('albedo-map', 'false-albedo')).toEqual({
      surfaceMaterialSource: 'albedo-map',
      surfaceColorMode: 'true-color',
    });
    expect(buildSurfaceMaterialPatch('procedural', 'false-albedo')).toEqual({
      surfaceMaterialSource: 'procedural',
      surfaceColorMode: 'true-color',
    });

    // LookMenuPanel wires the same handlers, accessible labels, reduced motion, and card tap-outside guard
    const panelSrc = readProjectFile('src/components/LookMenuPanel.tsx');
    expect(panelSrc).toContain('onUpdateSettings({ sunIntensity: Number(e.target.value) })');
    expect(panelSrc).toContain('onUpdateSettings({ starGlowIntensity: Number(e.target.value) })');
    expect(panelSrc).toContain('onToggleSetting(toggleKey)');
    expect(panelSrc).toContain('onOpenLightingFineTune?.()');
    expect(panelSrc).toContain('buildSurfaceMaterialPatch(');
    expect(panelSrc).toContain('onUpdateSettings(getResetLookPatch())');
    expect(panelSrc).toContain('<h2 className="font-display text-sm font-semibold text-white">Look</h2>');
    expect(panelSrc).toContain('aria-label={`Sun light intensity, ${pct}%`}');
    expect(panelSrc).toContain('aria-label={`Star glow intensity, ${pct}%`}');
    expect(panelSrc).toContain('enableSheetDrag={true}');
    expect(panelSrc).toContain(
      'ignoreOutsideSelector="[data-hud-card=\'telemetry\'], #system-overview-popover, .hud-sheet-surface"'
    );

    const dockPanelSrc = readProjectFile('src/components/DockMenuPanel.tsx');
    expect(dockPanelSrc).toContain('motion-reduce:transition-none');
    expect(dockPanelSrc).toContain('ignoreOutsideSelector');

    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('data-hud-card="telemetry"');

    // Lazy-loaded only when opened
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    expect(menuBarSrc).toContain("import('./LookMenuPanel')");
    expect(menuBarSrc).toContain('{isLookOpen && !dockCollapsed && (');
    expect(menuBarSrc).toContain('<Suspense fallback={null}>');
    expect(menuBarSrc).toContain('data-testid="look-custom-dot"');
  });

  it('(d) on iPad and desktop the dock is unchanged (no Look button, two clean lines)', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');

    // Look button is gated to phones only both in JS and CSS
    expect(menuBarSrc).toContain('isPhone ? (');
    expect(menuBarSrc).toContain('data-testid="phone-more-button"');
    expect(menuBarSrc).toContain('data-testid="dock-look-button"');

    // Desktop/iPad line 1 and line 2 remain intact under !menuBarOnly && !isPhone
    const line1Start = dockSrc.indexOf('data-testid="dock-line-1"');
    const line2Start = dockSrc.indexOf('data-testid="dock-line-2"');
    expect(line1Start).toBeGreaterThan(-1);
    expect(line2Start).toBeGreaterThan(line1Start);
    expect(dockSrc.slice(line1Start, line2Start)).toContain('{!menuBarOnly && !isPhone && (');
    expect(dockSrc.slice(line2Start - 240, line2Start)).toContain('{!menuBarOnly && !isPhone && (');
    expect(dockSrc.slice(line1Start, line2Start)).toContain('id="sun-intensity-slider"');
    expect(dockSrc.slice(line1Start, line2Start)).toContain('id="star-glow-intensity-slider"');
    expect(dockSrc.slice(line1Start, line2Start)).toContain('Bloom &amp; Flares');
    expect(dockSrc.slice(line1Start, line2Start)).toContain('headsetQualityControl');
    expect(dockSrc.slice(line2Start)).toContain('aria-label="Lighting environment presets"');
    expect(dockSrc.slice(line2Start)).toContain('aria-label="Planetary surface material source"');
    expect(dockSrc.slice(line2Start)).toContain('aria-label="Sky background mode"');
    expect(dockSrc.slice(line2Start)).toContain('aria-label="Real stars catalogue density"');
  });
});
