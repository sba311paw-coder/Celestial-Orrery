import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import { HudContainerProvider } from '../../components/HudContainerContext';
import { NasaSpacecraftInspectorCard } from '../../components/NasaSpacecraftInspectorCard';
import { VoyagerMissionPanel } from '../../components/VoyagerMissionPanel';
import { TelemetryCard } from '../../components/TelemetryCard';
import { STAR_SYSTEMS } from '../systems';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import {
  computeHudSheetHeights,
  formatFitDebugSheetLine,
  getHudLayout,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
} from '../hudLayout';
import {
  PHONE_TWO_ROW_LANDSCAPE_BOTTOM_HEIGHT_PX,
  PHONE_TWO_ROW_TOP_HEIGHT_PX,
  isLandscapePhone,
} from '../phoneLayout';

const ROOT = path.resolve(__dirname, '../../..');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractTagClass(html: string, tagPattern: RegExp): string {
  const match = html.match(tagPattern);
  return match ? match[1] : '';
}

function assertNoWebkitPaintTriggers(html: string, label: string) {
  expect(html, `${label} must not use glass-panel (backdrop-filter)`).not.toContain('glass-panel');
  expect(html, `${label} must not use telemetry-body-collapse`).not.toContain('telemetry-body-collapse');
  expect(html, `${label} must not use backdrop-filter inline`).not.toMatch(/backdrop-filter\s*:/i);
  expect(html, `${label} must not use filter inline`).not.toMatch(/(?:^|[;\s"])filter\s*:/i);
  expect(html, `${label} must not use will-change inline`).not.toMatch(/will-change\s*:/i);
  expect(html, `${label} must not use will-change utility`).not.toContain('will-change-');
}

describe('prompt 26f11: phone card body paint, sideways panel height, and fitdebug sheet line', () => {
  const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
  const earth = solar.planets.find((p) => p.id === 'earth')!;
  const craft = Object.values(NASA_SPACECRAFT_ASSETS)[0];

  it('(a) HudBottomSheet phone sections have no backdrop-filter and resting surface has no will-change', () => {
    const css = readSrc('src/index.css');
    const restingSurfaceBlock = css.match(/\.hud-sheet-surface\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(restingSurfaceBlock).not.toContain('will-change');
    expect(css).toMatch(/\.hud-sheet-surface-dragging\s*\{[^}]*will-change:\s*transform,\s*opacity/);

    const sheetSrc = readSrc('src/components/HudBottomSheet.tsx');
    expect(sheetSrc).not.toMatch(/className="[^"]*glass-panel[^"]*hud-sheet-backing/);
    expect(sheetSrc).toContain('data-hud-sheet-body="true"');
    expect(sheetSrc).toContain('data-hud-sheet-content="true"');

    // Upright bottom-sheet render
    const uprightHtml = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Earth',
        snap: 'half',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 390,
        viewportHeightPx: 844,
        hudTopPx: 44,
        hudBottomPx: 54,
        reducedMotion: true,
        chips: [],
        onCloseActive: vi.fn(),
        isPlaying: true,
        speedLabel: '1 d/s',
        onTogglePlay: vi.fn(),
        children: React.createElement('div', null, 'Earth facts'),
      })
    );
    const uprightSectionClass = extractTagClass(
      uprightHtml,
      /<section[^>]*data-testid="hud-bottom-sheet"[^>]*class="([^"]*)"/
    );
    expect(uprightSectionClass).toContain('hud-sheet-backing');
    expect(uprightSectionClass).not.toContain('glass-panel');
    expect(uprightHtml).toContain('data-hud-sheet-body="true"');
    expect(uprightHtml).toContain('data-hud-sheet-content="true"');

    // Sideways side-panel render
    const sideHtml = renderToStaticMarkup(
      React.createElement(HudBottomSheet, {
        title: 'Earth',
        snap: 'full',
        onChangeSnap: vi.fn(),
        viewportWidthPx: 812,
        viewportHeightPx: 375,
        hudTopPx: 44,
        hudBottomPx: 44,
        reducedMotion: true,
        chips: [],
        onCloseActive: vi.fn(),
        isPlaying: true,
        speedLabel: '1 d/s',
        onTogglePlay: vi.fn(),
        children: React.createElement('div', null, 'Earth facts'),
      })
    );
    const sideSectionClass = extractTagClass(
      sideHtml,
      /<section[^>]*data-testid="hud-bottom-sheet"[^>]*class="([^"]*)"/
    );
    expect(sideSectionClass).toContain('hud-sheet-backing');
    expect(sideSectionClass).not.toContain('glass-panel');
  });

  it('(b) TelemetryCard, VoyagerMissionPanel, and NasaSpacecraftInspectorCard render plain bodies when inSheet', () => {
    const telemetryBodyHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(TelemetryCard, {
          system: solar,
          focusedBodyId: earth.id,
          liveTelemetry: {},
          onSelectBody: vi.fn(),
          onResetOverview: vi.fn(),
        })
      )
    );
    assertNoWebkitPaintTriggers(telemetryBodyHtml, 'TelemetryCard (body, inSheet)');
    expect(telemetryBodyHtml).toContain(earth.name);
    expect(telemetryBodyHtml).toContain('Orbital Period');

    const telemetryOverviewHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(TelemetryCard, {
          system: solar,
          focusedBodyId: null,
          liveTelemetry: {},
          onSelectBody: vi.fn(),
          onResetOverview: vi.fn(),
        })
      )
    );
    assertNoWebkitPaintTriggers(telemetryOverviewHtml, 'TelemetryCard (overview, inSheet)');
    expect(telemetryOverviewHtml).toContain('Habitable Zone');

    const voyagerHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(VoyagerMissionPanel, {
          epochDate: new Date('2026-01-01T00:00:00Z'),
          activeSystemId: 'solar',
          selectedVoyagerId: 'voyager-1',
          showHeliopause: false,
          onSelectVoyager: vi.fn(),
          onFocusVoyager: vi.fn(),
          onToggleHeliopause: vi.fn(),
          onSwitchToSolarSystem: vi.fn(),
          onClose: vi.fn(),
        })
      )
    );
    assertNoWebkitPaintTriggers(voyagerHtml, 'VoyagerMissionPanel (inSheet)');

    const craftHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(NasaSpacecraftInspectorCard, {
          asset: craft,
          isPlaying: true,
          speedLabel: '1 d/s',
          onTogglePlay: vi.fn(),
          onRecenter: vi.fn(),
          onFocusHost: vi.fn(),
          onClose: vi.fn(),
        })
      )
    );
    assertNoWebkitPaintTriggers(craftHtml, 'NasaSpacecraftInspectorCard (inSheet)');
  });

  it('(c) sideways phones collapse the dock to its Show Controls tab while a card is open and keep body >= 200 px at 812x375', () => {
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('const isSidewaysCardOpen = isPhone && isPhoneLandscape && hasPhoneSheetShown;');
    expect(appSrc).toContain('prevDockCollapsedBeforeSidewaysRef.current = dockCollapsed;');
    expect(appSrc).toContain('setDockCollapsed(saved);');
    expect(appSrc).toContain('if (prevDockCollapsedBeforeSidewaysRef.current !== null) return;');

    const dockSrc = readSrc('src/components/BottomControlDock.tsx');
    expect(dockSrc).toContain('const dockCollapsed = isPhone ? false : dockCollapsedProp;');
    expect(dockSrc).toContain('const sidewaysCardActive = isPhone && isPhoneLandscape && phoneCardOpen;');
    expect(dockSrc).toContain('const effectiveDockCollapsed = sidewaysCardActive ? dockCollapsedProp : dockCollapsed;');
    expect(dockSrc).toContain('sidewaysCardActive && effectiveDockCollapsed');
    expect(dockSrc).toContain('sidewaysCardActive && !effectiveDockCollapsed');

    // Side panel heights with 44 px top bar and 44 px collapsed Show Controls tab
    const topPx = PHONE_TWO_ROW_TOP_HEIGHT_PX;
    const bottomTabPx = PHONE_TWO_ROW_LANDSCAPE_BOTTOM_HEIGHT_PX;
    const panel812x375 = 375 - topPx - bottomTabPx;
    const body812x375 = panel812x375 - HUD_SHEET_COLLAPSED_HEIGHT_PX;
    const bodyWithChips812x375 = body812x375 - 38;
    expect(isLandscapePhone(812, 375)).toBe(true);
    expect(body812x375).toBe(241);
    expect(body812x375).toBeGreaterThanOrEqual(200);
    expect(bodyWithChips812x375).toBeGreaterThanOrEqual(200);

    const panel844x390 = 390 - topPx - bottomTabPx;
    expect(panel844x390 - HUD_SHEET_COLLAPSED_HEIGHT_PX).toBeGreaterThanOrEqual(200);
    const panel812x320 = 320 - topPx - bottomTabPx;
    expect(panel812x320 - HUD_SHEET_COLLAPSED_HEIGHT_PX).toBeGreaterThanOrEqual(180);
  });

  it('(d) sideways cards open expanded (full) on tap, Search, chip, and upright->sideways rotation', () => {
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('const rotatedToSideways = isPhoneLandscape && !prevIsPhoneLandscapeRef.current;');
    expect(appSrc).toContain('if (rotatedToSideways && hasPhoneSheetShown) {');
    expect(appSrc).toContain("setHudSheetSnap('full');");
    expect(appSrc).toContain("isPhoneLandscape || prev === 'collapsed'");
    expect(appSrc).toContain("setHudSheetSnap(hudMetrics.viewportHeight < 500 ? 'full' : 'half')");
  });

  it('(e) ?fitdebug=1 reports sheet layout, snap, sheet/body/content heights, and --hud-top/--hud-bottom', () => {
    const lineOpen = formatFitDebugSheetLine({
      layout: 'side-panel',
      snap: 'full',
      sheetHeightPx: 287,
      bodyHeightPx: 241,
      contentHeightPx: 620,
      hudTop: '44px',
      hudBottom: '44px',
    });
    expect(lineOpen).toBe('sheet: side-panel snap=full h=287px body=241px content=620px xform=no hudTop=44px hudBot=44px');

    const lineNone = formatFitDebugSheetLine({
      layout: null,
      snap: null,
      sheetHeightPx: null,
      bodyHeightPx: null,
      contentHeightPx: null,
      hudTop: '44px',
      hudBottom: '54px',
    });
    expect(lineNone).toBe('sheet: none hudTop=44px hudBot=54px');

    const viewportSrc = readSrc('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('formatFitDebugSheetLine');
    expect(viewportSrc).toContain('data-hud-sheet-layout');
    expect(viewportSrc).toContain('data-hud-sheet-snap');
    expect(viewportSrc).toContain('data-hud-sheet-body="true"');
    expect(viewportSrc).toContain('data-hud-sheet-content="true"');
    expect(viewportSrc).toContain("getPropertyValue('--hud-top')");
    expect(viewportSrc).toContain("getPropertyValue('--hud-bottom')");
  });

  it('(f) preserves upright 26f10 open heights, leaves iPad/desktop unchanged, and keeps main entry < 1.4 MB', () => {
    const upright390 = computeHudSheetHeights(844, 44, 54);
    expect(upright390.half).toBeGreaterThanOrEqual(280);
    const upright375 = computeHudSheetHeights(812, 44, 54);
    expect(upright375.half).toBeGreaterThanOrEqual(280);

    // Desktop TelemetryCard retains collapse animation wrappers
    const desktopTelemetryHtml = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: false, layoutMode: 'desktop' } },
        React.createElement(TelemetryCard, {
          system: solar,
          focusedBodyId: earth.id,
          liveTelemetry: {},
          onSelectBody: vi.fn(),
          onResetOverview: vi.fn(),
        })
      )
    );
    expect(desktopTelemetryHtml).toContain('telemetry-body-collapse');
    expect(desktopTelemetryHtml).toContain('telemetry-body-collapse-inner');

    expect(getHudLayout(820, 1180).mode).toBe('tablet-single');
    expect(getHudLayout(1440, 900).mode).toBe('desktop');

    const assetsDir = path.join(ROOT, 'dist/assets');
    if (fs.existsSync(assetsDir)) {
      const entry = fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f));
      if (entry) {
        expect(fs.statSync(path.join(assetsDir, entry)).size).toBeLessThan(1_400_000);
      }
    }
  });
});
