import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import { HudContainerProvider } from '../../components/HudContainerContext';
import { TelemetryCard } from '../../components/TelemetryCard';
import { STAR_SYSTEMS } from '../systems';
import {
  computeHudSheetHeights,
  computeHudSheetTranslateYPx,
  getHudLayout,
  getHudPanelTransitionMs,
  HUD_PANEL_TRANSITION_MS,
  HUD_SHEET_COLLAPSED_HEIGHT_PX,
  resolveNextActivePanelId,
  resolveNextSnapOnDrag,
  resolveNextSnapOnTitleTap,
} from '../hudLayout';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 22a: Responsive HUD panels, measured bars, and mobile bottom sheet', () => {
  it('classifies < 640 px as phone bottom sheet, 640–1023 px as tablet single-panel, and >= 1024 px as desktop simultaneous', () => {
    for (const phoneWidth of [320, 360, 390, 639]) {
      const rule = getHudLayout(phoneWidth);
      expect(rule.mode).toBe('phone-sheet');
      expect(rule.useBottomSheet).toBe(true);
      expect(rule.singleExpandedPanel).toBe(true);
      expect(rule.desktopOffsetsPreserved).toBe(false);
    }

    for (const tabletWidth of [640, 768, 900, 1023]) {
      const rule = getHudLayout(tabletWidth);
      expect(rule.mode).toBe('tablet-single');
      expect(rule.useBottomSheet).toBe(false);
      expect(rule.singleExpandedPanel).toBe(true);
      expect(rule.desktopOffsetsPreserved).toBe(false);
    }

    for (const desktopWidth of [1024, 1280, 1440, 1920]) {
      const rule = getHudLayout(desktopWidth);
      expect(rule.mode).toBe('desktop');
      expect(rule.useBottomSheet).toBe(false);
      expect(rule.singleExpandedPanel).toBe(false);
      expect(rule.desktopOffsetsPreserved).toBe(true);
    }
  });

  it('computes bounded phone sheet snap heights (collapsed, half, full) above --hud-bottom and below --hud-top', () => {
    const heights390 = computeHudSheetHeights(844, 128, 160);
    expect(heights390.freeHeight).toBe(556);
    expect(heights390.collapsed).toBe(HUD_SHEET_COLLAPSED_HEIGHT_PX);
    expect(heights390.half).toBe(278);
    expect(heights390.full).toBe(556);

    // Transform offset places collapsed sheet at bottom, half at middle, full at 0
    expect(computeHudSheetTranslateYPx('collapsed', heights390)).toBe(556 - 46);
    expect(computeHudSheetTranslateYPx('half', heights390)).toBe(556 - 278);
    expect(computeHudSheetTranslateYPx('full', heights390)).toBe(0);

    // Tap cycles collapsed -> half -> full -> collapsed
    expect(resolveNextSnapOnTitleTap('collapsed')).toBe('half');
    expect(resolveNextSnapOnTitleTap('half')).toBe('full');
    expect(resolveNextSnapOnTitleTap('full')).toBe('collapsed');

    // Drag up from collapsed snaps to half or full; drag down snaps back toward collapsed
    expect(resolveNextSnapOnDrag('collapsed', -180, -0.5, heights390)).toBe('half');
    expect(resolveNextSnapOnDrag('collapsed', -420, -1.2, heights390)).toBe('full');
    expect(resolveNextSnapOnDrag('full', 380, 1.1, heights390)).toBe('collapsed');
  });

  it('renders HudBottomSheet with drag handle, snap aria state, clickable chip row, and >= 0.96 opacity', () => {
    const chipSpy = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(
        HudContainerProvider,
        { value: { inSheet: true, layoutMode: 'phone-sheet' } },
        React.createElement(HudBottomSheet, {
          title: 'Venus Interior',
          accentColor: '#fbbf24',
          snap: 'half',
          onChangeSnap: vi.fn(),
          viewportHeightPx: 844,
          hudTopPx: 128,
          hudBottomPx: 68,
          reducedMotion: false,
          chips: [
            { id: 'telemetry', label: 'Venus', accentColor: '#fbbf24', onSelect: chipSpy },
            { id: 'moonPhases', label: 'Moons', accentColor: '#94a3b8', onSelect: vi.fn() },
          ],
          onCloseActive: vi.fn(),
          closeLabel: 'Close Venus Interior',
          children: React.createElement(TelemetryCard, {
            system: STAR_SYSTEMS[0],
            focusedBodyId: 'venus',
            liveTelemetry: {},
            onSelectBody: vi.fn(),
            onResetOverview: vi.fn(),
          }),
        })
      )
    );

    expect(html).toContain('data-testid="hud-bottom-sheet"');
    expect(html).toContain('data-hud-sheet-snap="half"');
    expect(html).toContain('aria-label="Collapsed panels"');
    expect(html).toContain('hud-panel-chip');
    expect(html).toContain('Venus Interior');
    expect(html).toContain('bg-[#0a0f1c]/98');
    // Inside bottom sheet, TelemetryCard omits duplicate floating card shadow shell and expands body directly
    expect(html).not.toContain('telemetry-card-collapsed');
    expect(html).toContain('Venus');
  });

  it('never keeps two panels expanded simultaneously below 1024 px when opening a new panel', () => {
    // User had telemetry open, then opened Journey inside (interior) -> interior becomes single active panel
    expect(
      resolveNextActivePanelId({
        openIds: ['telemetry', 'interior'],
        prevOpenIds: ['telemetry'],
        currentActiveId: 'telemetry',
      })
    ).toBe('interior');

    // User then opens Discovery -> Discovery replaces interior as single expanded panel
    expect(
      resolveNextActivePanelId({
        openIds: ['telemetry', 'interior', 'discovery'],
        prevOpenIds: ['telemetry', 'interior'],
        currentActiveId: 'interior',
      })
    ).toBe('discovery');

    // Closing Discovery falls back cleanly to telemetry (or first open panel)
    expect(
      resolveNextActivePanelId({
        openIds: ['telemetry', 'interior'],
        prevOpenIds: ['telemetry', 'interior', 'discovery'],
        currentActiveId: 'discovery',
      })
    ).toBe('telemetry');
    expect(
      resolveNextActivePanelId({
        openIds: ['interior', 'moonPhases'],
        prevOpenIds: ['interior', 'moonPhases', 'discovery'],
        currentActiveId: 'discovery',
      })
    ).toBe('interior');

    // App.tsx enforces mutual exclusivity for tablet-single (640–1023px)
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain("const isTabletSingle = hudMetrics.layoutMode === 'tablet-single'");
    expect(appSrc).toContain('telemetryShrunkToChip');
    expect(appSrc).toContain('isTabletSingle ? isOpen && effectiveActiveId === id : isOpen');
    expect(appSrc).toContain('useHudBarMetrics');
  });

  it('disables HUD panel transitions when prefers-reduced-motion: reduce is active', () => {
    expect(getHudPanelTransitionMs(false)).toBe(HUD_PANEL_TRANSITION_MS);
    expect(getHudPanelTransitionMs(true)).toBe(0);

    const css = readProjectFile('src/index.css');
    const reducedBlockStart = css.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(reducedBlockStart).toBeGreaterThan(-1);
    const reducedBlock = css.slice(reducedBlockStart);

    expect(reducedBlock).toContain('.hud-sheet-surface');
    expect(reducedBlock).toContain('.hud-panel-chip');
    expect(reducedBlock).toContain('.hud-presence-panel');
    expect(reducedBlock).toContain('.telemetry-card-shell');
    expect(reducedBlock).toContain('transition-duration: 0ms !important');
  });

  it('uses ResizeObserver in useHudBarMetrics to publish --hud-top and --hud-bottom and anchors HUD overlays with >= 0.96 opacity', () => {
    const hookSrc = readProjectFile('src/hooks/useHudBarMetrics.ts');
    expect(hookSrc).toContain('ResizeObserver');
    expect(hookSrc).toContain("'--hud-top'");
    expect(hookSrc).toContain("'--hud-bottom'");

    const panelFiles = [
      'src/components/HudBottomSheet.tsx',
      'src/components/NavigationBreadcrumbBar.tsx',
      'src/components/PlanetInteriorOverlay.tsx',
      'src/components/DiscoveryPanel.tsx',
      'src/components/CelestialVoyageOverlay.tsx',
      'src/components/BiosignatureOverlay.tsx',
      'src/components/OrbitalPerturbationOverlay.tsx',
      'src/components/LagrangePotentialSparklineOverlay.tsx',
      'src/components/ResonanceChainOverlay.tsx',
      'src/components/PeriodHistogramOverlay.tsx',
      'src/components/StarClusterPanel.tsx',
      'src/components/VoyagerMissionPanel.tsx',
      'src/components/MoonPhasesPanel.tsx',
      'src/components/ParallaxPanel.tsx',
      'src/components/LiveEclipsePanel.tsx',
      'src/components/NasaSpacecraftInspectorCard.tsx',
      'src/components/BeltAsteroidInspectorCard.tsx',
      'src/components/GalaxyExplorerPanel.tsx',
      'src/components/CloseApproachesPanel.tsx',
      'src/components/ScaleComparisonOverlay.tsx',
      'src/components/LagrangePotentialOverlay.tsx',
      'src/components/DopplerSpectrographBar.tsx',
      'src/components/FastForwardEventPanel.tsx',
      'src/components/ResonanceNotificationPanel.tsx',
      'src/components/StarDetailsCard.tsx',
      'src/components/CustomBodiesPanel.tsx',
    ];

    for (const relPath of panelFiles) {
      const src = readProjectFile(relPath);
      const hasHighOpacity = /\/9[6789]/.test(src) || /0\.9[6789]/.test(src);
      expect(hasHighOpacity, `${relPath} must use >= 0.96 panel background opacity`).toBe(true);
    }

    // CSS TelemetryCard shell also uses >= 0.96 opacity
    const css = readProjectFile('src/index.css');
    expect(css).toContain('rgba(10, 15, 28, 0.97)');
    expect(css).toContain('rgba(10, 15, 28, 0.96)');
  });
});
