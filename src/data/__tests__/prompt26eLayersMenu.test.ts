import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import {
  countActiveLayers,
  filterLayerItems,
  getTurnAllOffPatch,
  LAYER_MENU_ITEMS,
  LAYER_SECTIONS,
} from '../layersMenu';
import { computeMenuBarLayout } from '../menuBarLayout';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('Prompt 26e — Layers pull-down menu & layer rows migration', () => {
  it('(a) dock menu bar holds Play/Pause, Go to, Time, View, Layers in order with ARIA wiring and DockMenuPanel', () => {
    const menuBarSrc = readProjectFile('src/components/DockMenuBar.tsx');
    const barIdx = menuBarSrc.indexOf('data-testid="dock-menu-bar"');
    expect(barIdx).toBeGreaterThan(0);
    const barStart = menuBarSrc.lastIndexOf('<div', barIdx);
    const barEnd = menuBarSrc.indexOf('</div>', barIdx);
    const barMarkup = menuBarSrc.slice(barStart, barEnd + 6);

    const barButtons = barMarkup.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    expect(barButtons.length).toBe(10);

    expect(barButtons[0]).toContain('onClick={onTogglePlay}');
    expect(barButtons[6]).toContain('aria-controls={GO_TO_MENU_ID}');
    expect(barButtons[6]).toContain('>Go to<');
    expect(barButtons[7]).toContain('aria-controls={TIME_MENU_ID}');
    expect(barButtons[7]).toContain('aria-label={`Time, ${speedReadoutLabel}`}');
    expect(barButtons[7]).toContain('`Time · ${speedReadoutLabel}`');
    expect(barButtons[8]).toContain('aria-controls={VIEW_MENU_ID}');
    expect(barButtons[8]).toContain('>View<');

    const layersBtn = barButtons[9];
    expect(layersBtn).toContain('aria-controls={LAYERS_MENU_ID}');
    expect(layersBtn).toContain('aria-haspopup="menu"');
    expect(layersBtn).toContain('aria-expanded={isLayersOpen}');
    expect(layersBtn).toContain('aria-label={`Layers, ${activeLayerCount} on`}');
    expect(layersBtn).toContain('w-[128px]'); // fixed inline width so toggling layers never shifts bar
    expect(layersBtn).toContain('Layers');

    // Layers menu renders via shared DockMenuPanel with search, Turn all off, sticky headings, visible scrollbar
    const layersPanelStart = menuBarSrc.indexOf('id={LAYERS_MENU_ID}');
    expect(layersPanelStart).toBeGreaterThan(0);
    const precedingPanel = menuBarSrc.slice(Math.max(0, layersPanelStart - 120), layersPanelStart);
    expect(precedingPanel).toContain('<DockMenuPanel');

    const layersPanelSrc = menuBarSrc.slice(layersPanelStart);
    expect(layersPanelSrc).toContain('popoverMaxHeightClassName="max-h-[70dvh]"');
    expect(layersPanelSrc).toContain('placeholder="Search layers"');
    expect(layersPanelSrc).toContain('No layers match');
    expect(layersPanelSrc).toContain('Turn all off');
    expect(layersPanelSrc).toContain('orrery-scroll-visible');
    expect(layersPanelSrc).toContain('sticky top-0');
    expect(layersPanelSrc).toContain('On now');
    expect(layersPanelSrc).toContain('renderLayerRow');

    const renderRowStart = menuBarSrc.indexOf('const renderLayerRow');
    const renderRowEnd = menuBarSrc.indexOf('const renderThisSystemRow', renderRowStart);
    expect(renderRowStart).toBeGreaterThan(0);
    expect(renderRowEnd).toBeGreaterThan(renderRowStart);
    const renderRowSrc = menuBarSrc.slice(renderRowStart, renderRowEnd);
    expect(renderRowSrc).toContain('role="menuitemcheckbox"');
    expect(renderRowSrc).toContain('c/1500');
    expect(renderRowSrc).toContain('1c Exact');
    expect(renderRowSrc).toContain('lagrange-crossing-glow-slider');
  });

  it('(b) layersMenu.ts lists every moved toggle exactly once with id, label, section, shortcut, and description', () => {
    const ids = new Set<string>();
    const settingKeys = new Set<string>();

    for (const item of LAYER_MENU_ITEMS) {
      expect(item.id.length).toBeGreaterThan(0);
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(0);
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      if (item.settingKey) {
        expect(settingKeys.has(item.settingKey)).toBe(false);
        settingKeys.add(item.settingKey);
      }
    }

    // Exact section ordering
    expect(LAYER_SECTIONS.map((s) => s.title)).toEqual([
      'Orbits & labels',
      'Planets',
      'Gravity',
      'Lagrange points',
      'Motion',
      'Resonances',
      'Sky & beyond',
      'Missions',
    ]);

    // Every toggle from both old rows (except Dynamic Lighting and Ambient Starlight) appears exactly once
    const expectedSettingKeys = [
      'showOrbits',
      'showTrails',
      'fadeOrbit',
      'depthFadeTrails',
      'showLabels',
      'showHabitableZone',
      'showOrreryDial',
      'showEclipticGrid',
      'showCircularOrbits',
      'showRings',
      'showPlanetInterior',
      'showBiosignatures',
      'showRotation',
      'showSpectralClasses',
      'showGravityWell',
      'showHillSphere',
      'showStabilityHeatmap',
      'showTidalForces',
      'showCollisionProximity',
      'showLagrangePoints',
      'showSunEarthLagrange',
      'showL4L5Labels',
      'showLagrangeContours',
      'showLagrangePath',
      'showHaloOrbits',
      'showLagrangeSparklines',
      'showVelocityVectors',
      'showAllVelocityVectors',
      'lightTravelDelay',
      'parallaxView',
      'showResonances',
      'showResonanceMap',
      'showResonanceChains',
      'showPeriodHistogram',
      'showPerturbationAnalysis',
      'showConstellations',
      'showCelestialSphere',
      'starClusterView',
      'galaxyView',
      'showHeliopause',
      'showVoyagerTrajectories',
      'showSolarEjecta',
      'showGravityAssist',
      'showDopplerShift',
    ];
    for (const key of expectedSettingKeys) {
      expect(settingKeys.has(key)).toBe(true);
    }
    expect(settingKeys.has('dynamicLighting')).toBe(false);
    expect(settingKeys.has('ambientLightEnabled')).toBe(false);

    // Non-setting items (actions, callback toggle, slider)
    expect(LAYER_MENU_ITEMS.find((i) => i.id === 'orbit-colors')?.label).toBe('Orbit Colors...');
    expect(LAYER_MENU_ITEMS.find((i) => i.id === 'custom-orbits')?.label).toBe('Custom Orbits...');
    expect(LAYER_MENU_ITEMS.find((i) => i.id === 'eclipse-slow-mo')?.label).toBe('Eclipse Slow-Mo');
    expect(LAYER_MENU_ITEMS.find((i) => i.id === 'crossing-glow')?.kind).toBe('slider');

    // Turn all off preserves Orbits and Labels
    const turnOffPatch = getTurnAllOffPatch();
    expect(turnOffPatch.showOrbits).toBeUndefined();
    expect(turnOffPatch.showLabels).toBeUndefined();
    expect(turnOffPatch.showGravityWell).toBe(false);
    expect(turnOffPatch.showTrails).toBe(false);
    expect(countActiveLayers(DEFAULT_DISPLAY_SETTINGS)).toBeGreaterThan(0);
  });

  it('(c) both old layer rows are gone from BottomControlDock while lighting/surface/sky and Dynamic Lighting / Ambient Starlight remain for 26f', () => {
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');

    // Old Row 2 & overlay chips removed
    expect(dockSrc).not.toContain('Layer Visibility Toggles');
    expect(dockSrc).not.toContain("label: 'Orbits'");
    expect(dockSrc).not.toContain('<span>Gravity Well</span>');
    expect(dockSrc).not.toContain('<span>Hill Sphere</span>');
    expect(dockSrc).not.toContain('<span>Stability Heatmap</span>');
    expect(dockSrc).not.toContain('<span>L1–L5 Points</span>');
    expect(dockSrc).not.toContain('<span>Sun–Earth L1–L5</span>');
    expect(dockSrc).not.toContain('<span>Crossing Glow</span>');
    expect(dockSrc).not.toContain('<span>Velocity Vectors</span>');
    expect(dockSrc).not.toContain('<span>Light Delay</span>');
    expect(dockSrc).not.toContain('<span>Resonance Chains</span>');
    expect(dockSrc).not.toContain('<span>Period Histogram</span>');
    expect(dockSrc).not.toContain('<span>Perturbations (N-Body)</span>');
    expect(dockSrc).not.toContain('<span>Constellations &amp; Stars</span>');
    expect(dockSrc).not.toContain('<span>Voyager 1 &amp; 2</span>');
    expect(dockSrc).not.toContain('<span>Custom Orbits</span>');
    expect(dockSrc).not.toContain('<span>Orbit Colors</span>');

    // Kept for Prompt 26f (Look)
    expect(dockSrc).toContain('sun-intensity-slider');
    expect(dockSrc).toContain('<span>Dynamic Lighting</span>');
    expect(dockSrc).toContain('<span>Ambient Starlight</span>');

    // Orbit Colors dialog re-anchored to layersBtnRef via DockMenuPanel
    expect(dockSrc).toContain('ariaLabel="Planetary orbital path color customization"');
    expect(dockSrc).toContain('anchorRef={layersBtnRef}');
    expect(dockSrc).not.toContain('orbitColorsBtnRef');
  });

  it('(d) filterLayerItems matches label, description, and shortcut case-insensitively', () => {
    expect(filterLayerItems(LAYER_MENU_ITEMS, '')).toHaveLength(LAYER_MENU_ITEMS.length);
    expect(filterLayerItems(LAYER_MENU_ITEMS, '   ')).toHaveLength(LAYER_MENU_ITEMS.length);

    // Label match (case-insensitive)
    expect(filterLayerItems(LAYER_MENU_ITEMS, 'heliopause').map((i) => i.id)).toEqual(['heliopause']);

    // Description match
    const trojanMatches = filterLayerItems(LAYER_MENU_ITEMS, 'trojan');
    expect(trojanMatches.map((i) => i.id)).toContain('l4-l5-labels');

    // Shortcut match
    const shiftQ = filterLayerItems(LAYER_MENU_ITEMS, 'shift+q');
    expect(shiftQ.map((i) => i.id)).toEqual(['planet-interior']);

    // No matches
    expect(filterLayerItems(LAYER_MENU_ITEMS, 'xyznonexistentlayer')).toEqual([]);
  });

  it('(e) 5-button bar fits at 360, 390, and 430 px with every button >= 44 x 44 px', () => {
    for (const width of [360, 390, 430]) {
      const layout = computeMenuBarLayout(width, 5);
      expect(layout.mode).toBe('stacked');
      expect(layout.perButtonWidthPx).toBeGreaterThanOrEqual(44);
      expect(layout.fits).toBe(true);
    }

    for (const innerWidth of [328, 340, 370, 410]) {
      const layout = computeMenuBarLayout(innerWidth, 5);
      expect(layout.mode).toBe('stacked');
      expect(layout.perButtonWidthPx).toBeGreaterThanOrEqual(44);
      expect(layout.fits).toBe(true);
    }

    expect(computeMenuBarLayout(480, 5).mode).toBe('inline');
  });
});
