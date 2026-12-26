import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeMenuBarLayout,
  MENU_BAR_BREAKPOINT_PX,
  MENU_BAR_MIN_BUTTON_PX,
} from '../menuBarLayout';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('Prompt 26c — Shared DockMenuPanel, View menu, and 6-button phone bar fit', () => {
  it('(a) dock menu bar holds Play/Pause, Go to, and View in order with ARIA menu wiring', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const barIdx = menuBarSrc.indexOf('data-testid="dock-menu-bar"');
    expect(barIdx).toBeGreaterThan(0);
    const barStart = menuBarSrc.lastIndexOf('<div', barIdx);
    const barEnd = menuBarSrc.indexOf('</div>', barIdx);
    const barMarkup = menuBarSrc.slice(barStart, barEnd + 6);

    const barButtons = barMarkup.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    expect(barButtons.length).toBe(10);

    // Order on desktop/iPad: Play/Pause, Go to, Time, View, Layers
    expect(barButtons[0]).toContain('onClick={onTogglePlay}');
    expect(barButtons[6]).toContain('aria-controls={GO_TO_MENU_ID}');
    expect(barButtons[6]).toContain('aria-haspopup="menu"');
    expect(barButtons[6]).toContain('aria-expanded={isGoToOpen}');
    expect(barButtons[6]).toContain('>Go to<');
    expect(barButtons[6]).not.toContain('Traveling...');

    expect(barButtons[7]).toContain('aria-controls={TIME_MENU_ID}');
    expect(barButtons[7]).toContain('aria-haspopup="menu"');
    expect(barButtons[7]).toContain('aria-expanded={isTimeOpen}');
    expect(barButtons[7]).toContain('aria-label={`Time, ${speedReadoutLabel}`}');
    expect(barButtons[7]).toContain('`Time · ${speedReadoutLabel}`');

    expect(barButtons[8]).toContain('aria-controls={VIEW_MENU_ID}');
    expect(barButtons[8]).toContain('aria-haspopup="menu"');
    expect(barButtons[8]).toContain('aria-expanded={isViewOpen}');
    expect(barButtons[8]).toContain('>View<');

    expect(barButtons[9]).toContain('aria-controls={LAYERS_MENU_ID}');
    expect(barButtons[9]).toContain('aria-haspopup="menu"');
    expect(barButtons[9]).toContain('aria-expanded={isLayersOpen}');
    expect(barButtons[9]).toContain('Layers');

    // Constant "Go to" label + pulsing icon + sr-only live region for transit
    expect(barButtons[6]).toContain('animate-pulse');
    expect(barButtons[6]).toContain('motion-reduce:animate-none');
    expect(menuBarSrc).toContain('aria-live="polite"');
    expect(menuBarSrc).toContain('Traveling to ${fastTravelTransit.planetName}');

    // Non-pushing eclipse slowdown notice positioned above the bar
    expect(menuBarSrc).toContain('data-testid="eclipse-slowdown-notice"');
    expect(menuBarSrc).toContain('pointer-events-none absolute bottom-full');
  });

  it('(b) separate camera/VR/AR row below DockMenuBar is removed from BottomControlDock', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    const panelIdx = dockSrc.indexOf('id="bottom-control-dock-panel"');
    const row2Idx = dockSrc.indexOf('data-testid="dock-line-2"');
    expect(panelIdx).toBeGreaterThan(0);
    expect(row2Idx).toBeGreaterThan(panelIdx);

    const upperDock = dockSrc.slice(panelIdx, row2Idx);
    expect(upperDock).toContain('<DockMenuBar');
    expect(upperDock).not.toContain('aria-label="Camera perspective"');
    expect(upperDock).not.toContain('<span>VR Mode</span>');
    expect(upperDock).not.toContain('<span>AR Mode</span>');
    expect(upperDock).not.toContain('<span>AR Spatial</span>');
    expect(upperDock).not.toContain('<span>VR Office</span>');
    expect(upperDock).not.toContain('cameraSpringBtnRef');
    expect(upperDock).not.toContain('arHubBtnRef');
    expect(upperDock).not.toContain('vrEnvBtnRef');
    expect(upperDock).not.toContain('<DockScrollRow');
  });

  it('(c) View menu lists all required exact labels, radio states, and disabled VR/AR reasons', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const viewPanelStart = menuBarSrc.indexOf('id={VIEW_MENU_ID}');
    const layersPanelStart = menuBarSrc.indexOf('id={LAYERS_MENU_ID}');
    expect(viewPanelStart).toBeGreaterThan(0);
    expect(layersPanelStart).toBeGreaterThan(viewPanelStart);
    const viewPanelSrc = menuBarSrc.slice(viewPanelStart, layersPanelStart);

    // Camera modes with exact labels and menuitemradio + aria-checked
    expect(menuBarSrc).toContain("label: 'Top-Down'");
    expect(menuBarSrc).toContain("label: 'Isometric'");
    expect(menuBarSrc).toContain("label: 'System Follow'");
    expect(viewPanelSrc).toContain('role="menuitemradio"');
    expect(viewPanelSrc).toContain('aria-checked={active}');

    // Section headings
    expect(viewPanelSrc).toContain('Camera options');
    // iPhone app has no AR, so the heading is "VR" there (prompt 45).
    expect(viewPanelSrc).toContain("{isAppPhone() ? 'VR' : 'VR & AR'}");

    // Exact item labels
    const requiredLabels = [
      'Lock distance',
      'Auto Orbit',
      'Camera spring...',
      'VR Mode',
      'AR Mode',
      'AR Spatial...',
      'VR Office...',
    ];
    for (const label of requiredLabels) {
      expect(viewPanelSrc).toContain(label);
    }

    // Keyboard shortcut hint preserved for Lock distance
    expect(viewPanelSrc).toContain('Shift+M');

    // Unsupported VR / AR rows remain visible, disabled, with short reason line
    expect(viewPanelSrc).toContain('Needs a VR headset');
    expect(viewPanelSrc).toContain('Needs an AR device');
    expect(viewPanelSrc).toContain('disabled={webXrStatus.isTransitioning || isVrUnsupported}');
    expect(viewPanelSrc).toContain('disabled={webXrStatus.isTransitioning || isArUnsupported}');

    // Every View menu row meets 44 px minimum height
    const rowButtons = viewPanelSrc.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    expect(rowButtons.length).toBeGreaterThanOrEqual(8);
    for (const btn of rowButtons) {
      expect(btn).toContain('min-h-[44px]');
    }
  });

  it('(d) computeMenuBarLayout switches stacked/inline at 480 px and fits 6 buttons >= 44 px at 360, 390, and 430 px', () => {
    expect(MENU_BAR_BREAKPOINT_PX).toBe(480);
    expect(MENU_BAR_MIN_BUTTON_PX).toBe(44);

    for (const width of [360, 390, 430]) {
      const layout = computeMenuBarLayout(width, 6);
      expect(layout.mode).toBe('stacked');
      expect(layout.perButtonWidthPx).toBeGreaterThanOrEqual(44);
      expect(layout.fits).toBe(true);
    }

    // Also verify inner phone bar widths (after dock margin & padding)
    for (const innerWidth of [328, 340, 370, 410]) {
      const layout = computeMenuBarLayout(innerWidth, 6);
      expect(layout.mode).toBe('stacked');
      expect(layout.perButtonWidthPx).toBeGreaterThanOrEqual(44);
      expect(layout.fits).toBe(true);
    }

    // Breakpoint boundary
    expect(computeMenuBarLayout(479, 6).mode).toBe('stacked');
    expect(computeMenuBarLayout(480, 6).mode).toBe('inline');
    expect(computeMenuBarLayout(640, 6).mode).toBe('inline');
  });

  it('(e) shared DockMenuPanel is used by both Go to and View, plus the three View sub-panels', () => {
    const panelSrc = readProjectFile('src/components/DockMenuPanel.tsx');
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');

    // Shared panel capabilities
    expect(panelSrc).toContain('max-h-[70dvh]');
    expect(panelSrc).toContain('max-h-[60dvh]');
    expect(panelSrc).toContain('bottom: FOLDED_SHEET_BOTTOM'); // the bottom row's height, safe area included
    expect(panelSrc).toContain('hud-sheet-enter');
    expect(panelSrc).toContain('isTrueTapOutside');
    expect(panelSrc).toContain("e.key === 'Escape'");
    expect(panelSrc).toContain("e.key === 'ArrowDown'");
    expect(panelSrc).toContain("e.key === 'ArrowUp'");
    expect(panelSrc).toContain("e.key === 'Tab'");

    // Go to, Time, View, and Layers menus all use DockMenuPanel
    const menuBarPanelUsages = menuBarSrc.match(/<DockMenuPanel\b/g) ?? [];
    expect(menuBarPanelUsages.length).toBe(5);
    expect(menuBarSrc).toContain('id={GO_TO_MENU_ID}');
    expect(menuBarSrc).toContain('id={TIME_MENU_ID}');
    expect(menuBarSrc).toContain('id={VIEW_MENU_ID}');
    expect(menuBarSrc).toContain('id={LAYERS_MENU_ID}');

    // All three sub-panels (Camera spring, AR Spatial, VR Office) use DockMenuPanel anchored to viewBtnRef
    expect(dockSrc).toContain('ariaLabel="Camera spring physics controls"');
    expect(dockSrc).toContain('ariaLabel="Augmented Reality Spatial Platforms and Tabletop Settings"');
    expect(dockSrc).toContain('ariaLabel="VR Celestial Office background environments"');
    const dockPanelUsages = dockSrc.match(/anchorRef=\{viewBtnRef\}/g) ?? [];
    expect(dockPanelUsages.length).toBe(3);
  });
});
