import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFastTravelSystemDestinations } from '../fastTravel';
import {
  buildGoToMenuItems,
  DOCK_MENU_BAR_SIZING,
  estimateDockMenuBarWidthPx,
  filterGoToMenuItems,
} from '../goToMenu';
import { STAR_SYSTEMS } from '../systems';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('Prompt 26b — Fixed dock menu bar & Go to pull-down / bottom sheet', () => {
  it('(a) first dock row is a fixed data-testid="dock-menu-bar" with no sideways scroll and >= 44 x 44 px buttons', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');

    // BottomControlDock renders DockMenuBar as the first row inside #bottom-control-dock-panel
    const panelIdx = dockSrc.indexOf('id="bottom-control-dock-panel"');
    expect(panelIdx).toBeGreaterThan(0);
    const panelTop = dockSrc.slice(panelIdx, panelIdx + 900);
    expect(panelTop).toContain('<DockMenuBar');
    const dockMenuIdx = panelTop.indexOf('<DockMenuBar');
    const firstScrollRowIdx = panelTop.indexOf('<DockScrollRow');
    expect(dockMenuIdx).toBeGreaterThan(0);
    if (firstScrollRowIdx !== -1) {
      expect(dockMenuIdx).toBeLessThan(firstScrollRowIdx);
    }

    // Extract the dock-menu-bar JSX block from DockMenuBar.tsx
    const barIdx = menuBarSrc.indexOf('data-testid="dock-menu-bar"');
    expect(barIdx).toBeGreaterThan(0);
    const barStart = menuBarSrc.lastIndexOf('<div', barIdx);
    const barEnd = menuBarSrc.indexOf('</div>', barIdx);
    const barMarkup = menuBarSrc.slice(barStart, barEnd + 6);

    expect(barMarkup).toContain('flex-nowrap');
    expect(barMarkup).toContain('gap-2');
    expect(barMarkup).not.toContain('overflow-x-auto');
    expect(barMarkup).not.toContain('DockScrollRow');
    expect(barMarkup).not.toContain('truncate');

    // Every button inside the bar is at least 44 x 44 px
    const barButtons = barMarkup.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    expect(barButtons.length).toBe(2);
    for (const btn of barButtons) {
      const minH = btn.match(/min-h-\[(\d+)px\]/);
      const minW = btn.match(/min-w-\[(\d+)px\]/);
      expect(minH && Number(minH[1])).toBeGreaterThanOrEqual(44);
      expect(minW && Number(minW[1])).toBeGreaterThanOrEqual(44);
      expect(btn).toContain('hud-touch-target');
    }
  });

  it('(b) bar holds Play/Pause and Go to with aria-haspopup="menu", aria-expanded, and aria-controls', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const barIdx = menuBarSrc.indexOf('data-testid="dock-menu-bar"');
    const barStart = menuBarSrc.lastIndexOf('<div', barIdx);
    const barEnd = menuBarSrc.indexOf('</div>', barIdx);
    const barMarkup = menuBarSrc.slice(barStart, barEnd + 6);

    // Play/Pause button
    expect(barMarkup).toContain('onClick={onTogglePlay}');
    expect(barMarkup).toContain('aria-label={isPlaying ?');
    expect(barMarkup).toContain('min-[390px]:inline');
    expect(barMarkup).toContain("isPlaying ? 'Pause' : 'Play'");

    // Go to menu trigger
    expect(barMarkup).toContain('aria-haspopup="menu"');
    expect(barMarkup).toContain('aria-expanded={open}');
    expect(barMarkup).toContain('aria-controls={GO_TO_MENU_ID}');
    expect(barMarkup).toContain("fastTravelTransit ? 'Traveling...' : 'Go to'");

    // No placeholder buttons added for 26c-26e
    for (const label of ['>Time<', '>View<', '>Layers<', '>Look<']) {
      expect(barMarkup).not.toContain(label);
    }

    // Accessibility, bottom sheet / popover, tap-outside guard, and Travel settings disclosure
    expect(menuBarSrc).toContain('role="menu"');
    expect(menuBarSrc).toContain('isTrueTapOutside');
    expect(menuBarSrc).toContain('This system');
    expect(menuBarSrc).toContain('Other star systems');
    expect(menuBarSrc).toContain('Beyond');
    expect(menuBarSrc).toContain('Travel settings');
    expect(menuBarSrc).toContain('max-h-[70dvh]');
    expect(menuBarSrc).toContain('w-[320px] max-h-[60dvh]');
    expect(menuBarSrc).toContain('env(safe-area-inset-bottom, 0px)');

    // Reduced motion fades instead of sliding
    const cssSrc = readProjectFile('src/index.css');
    expect(cssSrc).toContain('.hud-sheet-enter');
    expect(cssSrc).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*\.hud-sheet-enter\s*\{[\s\S]*hud-sheet-fade-in/);
  });

  it('(c) old row-1 strip (Overview, Focus Sun, Fast Travel popover/trigger, planet chips) and duplicate Play/Pause in row 2 are gone', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');

    expect(dockSrc).not.toContain('<span>Overview</span>');
    expect(dockSrc).not.toContain('<span>Focus Sun</span>');
    expect(dockSrc).not.toContain("fastTravelTransit ? 'Traveling...' : 'Fast Travel'");
    expect(dockSrc).not.toContain('Fast Travel destination selector');
    expect(dockSrc).not.toContain('Close Fast Travel menu');
    expect(dockSrc).not.toContain('const bodies = [system.star, ...system.planets];');
    expect(dockSrc).not.toContain("replace('TRAPPIST-1 ', 'T1-')");

    // Duplicate Play/Pause in row 2 is gone
    const row2Idx = dockSrc.indexOf('Row 2: Time-Scale Playback');
    expect(row2Idx).toBeGreaterThan(0);
    const row2Slice = dockSrc.slice(row2Idx, row2Idx + 700);
    expect(row2Slice).not.toContain('onClick={onTogglePlay}');
    expect(row2Slice).toContain('onClick={handleFlipDirection}');
  });

  it('(d) buildGoToMenuItems returns ordered Solar System and full-name TRAPPIST-1 destinations matching Fast Travel order', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const solarMenu = buildGoToMenuItems(STAR_SYSTEMS, 'solar', {
      focusedBodyId: 'mars',
      galaxyView: false,
      discoveryMode: false,
    });

    // This system: Overview, Sun, then every planet in order
    expect(solarMenu.thisSystem[0].kind).toBe('overview');
    expect(solarMenu.thisSystem[0].label).toBe('Overview');
    expect(solarMenu.thisSystem[0].role).toBe('menuitem');
    expect(solarMenu.thisSystem[1].kind).toBe('star');
    expect(solarMenu.thisSystem[1].label).toBe(solar.star.name);
    expect(solarMenu.thisSystem[1].role).toBe('menuitemradio');

    const solarPlanetLabels = solarMenu.thisSystem.slice(2).map((i) => i.label);
    expect(solarPlanetLabels).toEqual(solar.planets.map((p) => p.name));
    expect(solarMenu.thisSystem.find((i) => i.bodyId === 'mars')?.isCurrent).toBe(true);
    expect(solarMenu.thisSystem.find((i) => i.bodyId === 'earth')?.isCurrent).toBe(false);

    // Other star systems: exact same list and order as Fast Travel "All systems" (excluding active system)
    const expectedOtherSystems = buildFastTravelSystemDestinations(STAR_SYSTEMS, 'solar')
      .filter((s) => !s.isActiveSystem)
      .map((s) => s.systemId);
    expect(solarMenu.otherSystems.map((i) => i.systemId)).toEqual(expectedOtherSystems);

    // Beyond: Galaxy & Local Group
    expect(solarMenu.beyond.length).toBe(1);
    expect(solarMenu.beyond[0].label).toBe('Galaxy & Local Group');
    expect(solarMenu.beyond[0].role).toBe('menuitem');

    // TRAPPIST-1: full star and planet names (not T1- shortened)
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trappistMenu = buildGoToMenuItems(STAR_SYSTEMS, 'trappist1', {
      focusedBodyId: null,
      galaxyView: true,
      discoveryMode: true,
      discoveryMatchIds: { [trappist.planets[3].id]: 'earth-like' },
    });

    expect(trappistMenu.thisSystem[0].isCurrent).toBe(false); // galaxyView is active
    expect(trappistMenu.beyond[0].isCurrent).toBe(true);
    expect(trappistMenu.thisSystem[1].label).toBe(trappist.star.name);
    const trappistPlanetItems = trappistMenu.thisSystem.slice(2);
    expect(trappistPlanetItems.map((i) => i.label)).toEqual(trappist.planets.map((p) => p.name));
    expect(trappistPlanetItems.every((i) => !i.label.startsWith('T1-'))).toBe(true);
    expect(trappistPlanetItems[3].matchTier).toBe('earth-like');
    expect(trappistPlanetItems[3].isDimmed).toBe(false);
    expect(trappistPlanetItems[0].isDimmed).toBe(true);

    // Filter works across sections
    const filtered = filterGoToMenuItems(solarMenu, 'jupiter');
    expect(filtered.thisSystem.map((i) => i.bodyId)).toEqual(['jupiter']);
    expect(filtered.totalCount).toBe(1);
  });

  it('(e) at 360, 390, and 430 px dock widths the bar buttons fit without clipping', () => {
    const widths = [360, 390, 430];

    for (const width of widths) {
      const innerWidth = width - DOCK_MENU_BAR_SIZING.dockHorizontalPaddingPhonePx;
      const idleW = estimateDockMenuBarWidthPx({
        viewportWidthPx: width,
        isTraveling: false,
      });
      const travelingW = estimateDockMenuBarWidthPx({
        viewportWidthPx: width,
        isTraveling: true,
      });

      expect(idleW).toBeLessThanOrEqual(innerWidth);
      expect(travelingW).toBeLessThanOrEqual(innerWidth);
    }

    expect(DOCK_MENU_BAR_SIZING.minButtonSizePx).toBeGreaterThanOrEqual(44);
    expect(DOCK_MENU_BAR_SIZING.gapPx).toBeGreaterThanOrEqual(8);
  });

  it('(fix a) camera perspective segmented control is not absolutely positioned and sits on its own row below DockMenuBar', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const panelIdx = dockSrc.indexOf('id="bottom-control-dock-panel"');
    const row2Idx = dockSrc.indexOf('Row 2: Time-Scale Playback');
    expect(panelIdx).toBeGreaterThan(0);
    expect(row2Idx).toBeGreaterThan(panelIdx);

    const upperDock = dockSrc.slice(panelIdx, row2Idx);
    const menuBarIdx = upperDock.indexOf('<DockMenuBar');
    const camLabelIdx = upperDock.indexOf('aria-label="Camera perspective"');
    expect(menuBarIdx).toBeGreaterThan(0);
    expect(camLabelIdx).toBeGreaterThan(menuBarIdx);

    // Must not share an lg:flex-row wrapper or negative margin / grid-cell overlay
    const between = upperDock.slice(0, camLabelIdx);
    expect(between).not.toContain('lg:flex-row');
    expect(between).not.toContain('absolute');
    expect(between).not.toContain('grid-cols-');
    expect(between).not.toContain('-mt-');
    expect(between).not.toContain('-ml-');

    // DockMenuBar is a direct standalone element before its own closing "/>" and the camera DockScrollRow starts after it
    const menuBarCloseIdx = upperDock.indexOf('/>', menuBarIdx);
    const camScrollRowIdx = upperDock.indexOf('<DockScrollRow', menuBarCloseIdx);
    expect(menuBarCloseIdx).toBeGreaterThan(menuBarIdx);
    expect(camScrollRowIdx).toBeGreaterThan(menuBarCloseIdx);
    expect(camScrollRowIdx).toBeLessThan(camLabelIdx);

    // Camera DockScrollRow must be full-width and self-scrolling (not lg:overflow-visible or shrink-0 pushing siblings)
    const camRowOpenTag = upperDock.slice(
      camScrollRowIdx,
      upperDock.indexOf('>', camScrollRowIdx) + 1
    );
    expect(camRowOpenTag).toContain('w-full');
    expect(camRowOpenTag).toContain('overflow-x-auto');
    expect(camRowOpenTag).not.toContain('lg:overflow-visible');
    expect(camRowOpenTag).not.toContain('absolute');

    // Camera perspective group itself must not be absolutely positioned
    const camGroupStart = upperDock.lastIndexOf('<div', camLabelIdx);
    const camGroupTag = upperDock.slice(camGroupStart, upperDock.indexOf('>', camGroupStart) + 1);
    expect(camGroupTag).not.toContain('absolute');
    expect(camGroupTag).not.toContain('fixed');
  });

  it('(fix b) Go to button keeps a fixed min-width fitting both "Go to" and "Traveling..." with zero transit width change', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const barIdx = menuBarSrc.indexOf('data-testid="dock-menu-bar"');
    const barStart = menuBarSrc.lastIndexOf('<div', barIdx);
    const barEnd = menuBarSrc.indexOf('</div>', barIdx);
    const barMarkup = menuBarSrc.slice(barStart, barEnd + 6);

    // Bar wrapper itself must not shrink under any sibling
    const barOpenTag = barMarkup.slice(0, barMarkup.indexOf('>') + 1);
    expect(barOpenTag).toContain('shrink-0');
    expect(barOpenTag).toContain('w-full');

    // Go to button has a fixed min-w that fits "Traveling..."
    const barButtons = barMarkup.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    const goToBtn = barButtons.find((btn) => btn.includes('aria-controls={GO_TO_MENU_ID}'));
    expect(goToBtn).toBeDefined();
    const minWMatch = goToBtn!.match(/min-w-\[(\d+)px\]/);
    expect(minWMatch).not.toBeNull();
    expect(Number(minWMatch![1])).toBeGreaterThanOrEqual(132);
    expect(DOCK_MENU_BAR_SIZING.goToWidthPx).toBe(DOCK_MENU_BAR_SIZING.goToTravelingWidthPx);
    expect(estimateDockMenuBarWidthPx({ viewportWidthPx: 360, isTraveling: false })).toBe(
      estimateDockMenuBarWidthPx({ viewportWidthPx: 360, isTraveling: true })
    );
    expect(estimateDockMenuBarWidthPx({ viewportWidthPx: 390, isTraveling: false })).toBe(
      estimateDockMenuBarWidthPx({ viewportWidthPx: 390, isTraveling: true })
    );
    expect(estimateDockMenuBarWidthPx({ viewportWidthPx: 430, isTraveling: false })).toBe(
      estimateDockMenuBarWidthPx({ viewportWidthPx: 430, isTraveling: true })
    );
  });

  it('(fix c) DockMenuBar never unmounts or remounts when a fast-travel transit starts or ends', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const panelIdx = dockSrc.indexOf('id="bottom-control-dock-panel"');
    const menuBarIdx = dockSrc.indexOf('<DockMenuBar', panelIdx);
    expect(menuBarIdx).toBeGreaterThan(panelIdx);

    const beforeMenuBar = dockSrc.slice(panelIdx, menuBarIdx);
    expect(beforeMenuBar).not.toContain('fastTravelTransit');

    const menuBarTag = dockSrc.slice(menuBarIdx, dockSrc.indexOf('/>', menuBarIdx) + 2);
    expect(menuBarTag).not.toMatch(/\bkey\s*=/);

    // BottomControlDock itself in App.tsx is not keyed or gated on fastTravelTransit
    const appSrc = readProjectFile('src/App.tsx');
    const dockRenderIdx = appSrc.indexOf('<BottomControlDock');
    expect(dockRenderIdx).toBeGreaterThan(0);
    const appDockContext = appSrc.slice(Math.max(0, dockRenderIdx - 250), dockRenderIdx + 350);
    expect(appDockContext).not.toMatch(/<BottomControlDock[^>]*\bkey\s*=/);
    expect(appDockContext).not.toMatch(/fastTravelTransit\s*&&\s*<BottomControlDock/);
  });
});
