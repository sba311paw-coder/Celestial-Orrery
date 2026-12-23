import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import {
  countActiveLayers,
  filterLayerItems,
  getTurnAllOffPatch,
  isLayerItemActive,
  LAYER_MENU_ITEMS,
} from '../layersMenu';
import {
  computeTopBarLayout,
  filterDesktopSystemsMenuActions,
} from '../topBarResponsive';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 26e3c: System chip in top row, deduped Systems menu, surface colour in Layers, two-line dock', () => {
  it('(a) system chip sits in the top row after A Celestial Voyage and nothing floats under the top row on first load', () => {
    for (const width of [1280, 1440, 1920]) {
      const layout = computeTopBarLayout(width);
      expect(layout.overviewChipMode).toBe('full');
      expect(layout.quickButtonsMode).toBe(width >= 1440 ? 'labeled' : 'icons');
    }
    expect(computeTopBarLayout(1180).overviewChipMode).toBe('full');
    expect(computeTopBarLayout(1000).overviewChipMode).toBe('name-only');
    expect(computeTopBarLayout(820).overviewChipMode).toBe('menu');

    const appSrc = readProjectFile('src/App.tsx');

    // Top row ordering: quick buttons (A Celestial Voyage) -> system overview chip -> inline path
    const quickIdx = appSrc.indexOf('data-testid="top-bar-quick-buttons"');
    const voyageLabelIdx = appSrc.indexOf('A Celestial Voyage', quickIdx);
    const chipIdx = appSrc.indexOf('data-testid="system-overview-chip"', voyageLabelIdx);
    const pathIdx = appSrc.indexOf('{navigationHistory.entries.length >= 2 && (', chipIdx);
    expect(quickIdx).toBeGreaterThan(-1);
    expect(voyageLabelIdx).toBeGreaterThan(quickIdx);
    expect(chipIdx).toBeGreaterThan(voyageLabelIdx);
    expect(pathIdx).toBeGreaterThan(chipIdx);

    // Full mode shows retrograde count; name-only omits it; below 900px hides chip from row
    const chipBlock = appSrc.slice(voyageLabelIdx, pathIdx);
    expect(chipBlock).toContain("topBarLayout.overviewChipMode !== 'menu'");
    expect(chipBlock).toContain("topBarLayout.overviewChipMode === 'full' && overviewRetrogradeCount > 0");
    expect(chipBlock).toContain('overviewRetrogradeCount} retro');
    expect(chipBlock).toContain('aria-controls="system-overview-popover"');
    expect(chipBlock).toContain('aria-expanded={overviewChipExpanded}');

    // On first load (no body focused, chip closed), nothing is rendered under the top row
    expect(appSrc).toContain('(Boolean(focusedBodyId || focusedMoonId) || overviewChipExpanded) && (() => {');
    expect(appSrc).toContain("data-testid={isOverviewPopover ? 'system-overview-popover' : undefined}");

    // Outside click & Escape close the popover
    expect(appSrc).toContain("document.addEventListener('mousedown', onPointerDown)");
    expect(appSrc).toContain("if (e.key === 'Escape')");
    expect(appSrc).toContain('handleCloseOverviewChip()');
  });

  it('(b) Systems menu lists Galaxy, Voyager 1 & 2, and A Celestial Voyage only when folded out of the top row, and puts the folded chip first below 900 px', () => {
    const sampleActions = [
      { id: 'galaxy', label: 'Galaxy' },
      { id: 'solar', label: 'Sol System' },
      { id: 'voyager', label: 'Voyager 1 & 2' },
      { id: 'voyage', label: 'A Celestial Voyage' },
      { id: 'archive', label: 'Archive' },
    ];
    const chipAction = { id: 'system-overview', label: 'Solar System · 1 retro' };

    for (const width of [1280, 1440, 1920, 1180]) {
      const ids = filterDesktopSystemsMenuActions(sampleActions, width, chipAction).map(
        (a) => a.id
      );
      expect(ids).toEqual(['solar', 'archive']);
      expect(ids).not.toContain('galaxy');
      expect(ids).not.toContain('voyager');
      expect(ids).not.toContain('voyage');
      expect(ids).not.toContain('system-overview');
    }

    const ipadPortraitIds = filterDesktopSystemsMenuActions(sampleActions, 820, chipAction).map(
      (a) => a.id
    );
    expect(ipadPortraitIds).toEqual([
      'system-overview',
      'galaxy',
      'solar',
      'voyager',
      'voyage',
      'archive',
    ]);

    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('const desktopSystemsOverflowActions = filterDesktopSystemsMenuActions(');
    expect(appSrc).toContain('overflowActions={desktopSystemsOverflowActions}');
  });

  it('(c) dock line 1 holds Play/Pause, Go to, Time, View, Layers, then a divider, Sun, Star Glow (with value & spectral code), and Bloom & Flares', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const line1Start = dockSrc.indexOf('data-testid="dock-line-1"');
    const line2Start = dockSrc.indexOf('data-testid="dock-line-2"', line1Start);
    expect(line1Start).toBeGreaterThan(-1);
    expect(line2Start).toBeGreaterThan(line1Start);
    const line1Slice = dockSrc.slice(line1Start, line2Start);

    // Wraps as a group when narrow instead of clipping
    expect(line1Slice).toContain('flex flex-wrap items-center');
    const menuBarIdx = line1Slice.indexOf('<DockMenuBar');
    const groupIdx = line1Slice.indexOf('data-testid="dock-sun-glow-bloom-group"');
    const sunIdx = line1Slice.indexOf('id="sun-intensity-slider"');
    const starGlowIdx = line1Slice.indexOf('id="star-glow-intensity-slider"');
    const mkCodeIdx = line1Slice.indexOf('activeStarGlow.mkCode');
    const bloomIdx = line1Slice.indexOf('Bloom &amp; Flares');
    const headsetIdx = line1Slice.indexOf('headsetQualityControl');

    expect(menuBarIdx).toBeGreaterThan(-1);
    expect(groupIdx).toBeGreaterThan(menuBarIdx);
    expect(sunIdx).toBeGreaterThan(groupIdx);
    expect(starGlowIdx).toBeGreaterThan(sunIdx);
    expect(mkCodeIdx).toBeGreaterThan(starGlowIdx);
    expect(bloomIdx).toBeGreaterThan(mkCodeIdx);
    expect(headsetIdx).toBeGreaterThan(bloomIdx);
    expect(line1Slice.slice(groupIdx, sunIdx)).toContain('w-px');

    // DockMenuBar lets desktop/iPad share line 1 while keeping strictly 5 menu buttons
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    expect(menuBarSrc).toContain('not-phone:w-auto');
  });

  it('(d) dock line 2 holds the 7 controls in exact order on one line at >= 1440 px while phones keep scrollable rows', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    expect(dockSrc).toContain('max-w-[1440px]');

    const line2Start = dockSrc.indexOf('data-testid="dock-line-2"');
    const phoneStart = dockSrc.indexOf('{!menuBarOnly && isPhone && (', line2Start);
    expect(line2Start).toBeGreaterThan(-1);
    expect(phoneStart).toBeGreaterThan(line2Start);
    const line2Slice = dockSrc.slice(line2Start, phoneStart);

    const positions = [
      line2Slice.indexOf('aria-label="Lighting environment presets"'),
      line2Slice.indexOf('<span>Dynamic Lighting</span>'),
      line2Slice.indexOf('<span>Ambient Starlight</span>'),
      line2Slice.indexOf('<span>Fine-Tune</span>'),
      line2Slice.indexOf('aria-label="Planetary surface material source"'),
      line2Slice.indexOf('aria-label="Sky background mode"'),
      line2Slice.indexOf('aria-label="Real stars catalogue density"'),
      line2Slice.indexOf('{!headsetFitsLine1 && headsetQualityControl}'),
    ];
    for (let i = 0; i < positions.length; i += 1) {
      expect(positions[i]).toBeGreaterThan(-1);
      if (i > 0) {
        expect(positions[i]).toBeGreaterThan(positions[i - 1]);
      }
    }

    // Phones keep DockScrollRow with scroll chevrons
    const phoneSlice = dockSrc.slice(phoneStart);
    expect(phoneSlice).toContain('<DockScrollRow');
    expect(dockSrc).toContain('aria-label="Scroll left"');
    expect(dockSrc).toContain('aria-label="Scroll right"');
  });

  it('(e) surface colour choice lives in Layers menu Planets section and is gone from the dock', () => {
    // New exact layer item count = 49 (Planets = 6)
    expect(LAYER_MENU_ITEMS).toHaveLength(49);
    const planetsItems = LAYER_MENU_ITEMS.filter((i) => i.section === 'planets');
    expect(planetsItems).toHaveLength(6);

    const surfaceItem = planetsItems.find((i) => i.id === 'surface-color-mode');
    expect(surfaceItem).toBeDefined();
    expect(surfaceItem?.label).toBe('Surface colours');
    expect(surfaceItem?.shortcut).toBe('M');
    expect(surfaceItem?.kind).toBe('segmented');

    // Searchable by albedo / colour / M
    expect(filterLayerItems(LAYER_MENU_ITEMS, 'albedo').map((i) => i.id)).toContain(
      'surface-color-mode'
    );
    expect(filterLayerItems(LAYER_MENU_ITEMS, 'false colour').map((i) => i.id)).toContain(
      'surface-color-mode'
    );

    // Active state, count, and Turn all off wiring
    expect(
      isLayerItemActive(surfaceItem!, { ...DEFAULT_DISPLAY_SETTINGS, surfaceColorMode: 'true-color' })
    ).toBe(false);
    expect(
      isLayerItemActive(surfaceItem!, {
        ...DEFAULT_DISPLAY_SETTINGS,
        surfaceColorMode: 'false-albedo',
      })
    ).toBe(true);
    expect(
      countActiveLayers({ ...DEFAULT_DISPLAY_SETTINGS, surfaceColorMode: 'false-albedo' })
    ).toBe(
      countActiveLayers({ ...DEFAULT_DISPLAY_SETTINGS, surfaceColorMode: 'true-color' }) + 1
    );
    expect(getTurnAllOffPatch().surfaceColorMode).toBe('true-color');

    // Rendered as a two-option row in DockMenuBar and removed completely from BottomControlDock
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    expect(menuBarSrc).toContain('data-testid="layers-surface-color-row"');
    expect(menuBarSrc).toContain('True colour');
    expect(menuBarSrc).toContain('False colour albedo');
    expect(menuBarSrc).toContain("onUpdateSettings({ surfaceColorMode: 'true-color' })");
    expect(menuBarSrc).toContain("onUpdateSettings({ surfaceColorMode: 'false-albedo' })");

    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    expect(dockSrc).not.toContain('True Surface Color');
    expect(dockSrc).not.toContain('False Color Albedo Mapping');
    expect(dockSrc).not.toContain('aria-label="Planetary surface color mode"');
  });
});
