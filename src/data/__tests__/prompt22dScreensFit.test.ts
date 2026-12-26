import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import { SurfaceWalkHud } from '../../components/SurfaceWalkHud';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { computeHudSheetHeights, getHudLayout, HUD_SHORT_MAX_HEIGHT, isShortViewport } from '../hudLayout';
import {
  declutterScreenLabels,
  isScreenYInBarZone,
  parseHudBarZonePx,
} from '../../utils/labelDeclutter';
import { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

const MODAL_FILES = [
  'src/components/GlossaryModal.tsx',
  'src/components/ShareQrModal.tsx',
  'src/components/SolarSystemNotesModal.tsx',
  'src/components/ChemicalCompositionModal.tsx',
  'src/components/KeyboardShortcutsModal.tsx',
  'src/components/XrSetupGuideModal.tsx',
  'src/components/OrbitalExportModal.tsx',
  'src/components/TransitEventLogModal.tsx',
  'src/components/ExoplanetArchiveModal.tsx',
  'src/components/SystemComparisonModal.tsx',
  'src/components/HabitableZoneChartModal.tsx',
  'src/components/LightCurveModal.tsx',
  'src/components/TransitSnrOverlay.tsx',
  'src/components/ExtraDimensionsModal.tsx',
  'src/components/BlackHoleCloseUpModal.tsx',
  'src/components/BeyondGalaxiesModal.tsx',
  'src/components/ExoplanetSurfaceModal.tsx',
  'src/components/PWAInstallButton.tsx',
] as const;

const VIEWER_FILES = [
  'src/components/RealAstronomyPhotoCard.tsx',
  'src/components/StringTheoryView.tsx',
  'src/components/GalaxyRealImagesStrip.tsx',
] as const;

const SAMPLE_WALK_TELEMETRY: SurfaceWalkTelemetry = {
  siteId: 'moon',
  siteLabel: 'Tranquility Base · Mare Tranquillitatis',
  coordinatesLabel: '0.674° N, 23.473° E',
  landingDateLabel: 'July 20, 1969 · 20:17 UTC',
  attributionLine: 'NASA LROC / LOLA Lunar Map',
  craterAttributionLine: 'LROC crater distribution',
  phase: 'surface',
  altitudeM: 0,
  verticalSpeedMs: 0,
  descentProgress: 1,
  distanceWalkedM: 12.4,
  landerDistanceM: 4.5,
  sunElevationDeg: 10.5,
  sunAzimuthDeg: 94,
  earthLitFraction: 0.62,
  moonLitFraction: 0.38,
  isAirborne: false,
  starsVisible: false,
  apollo11LightActive: false,
  isLunarNight: false,
};

describe('Prompt 22d: Modals, viewers, Moon walk HUD, short/sideways viewports, and bar-zone label hiding', () => {
  it('routes every modal onto the shared ModalFrame and uses 100dvh + env(safe-area-inset-*) instead of vh', () => {
    const modalFrameMarkup = renderToStaticMarkup(
      React.createElement(ModalFrame, {
        sheetId: 'glossary',
        isOpen: true,
        onClose: () => {},
        title: 'Test Window',
        closeLabel: 'Close Test Window',
        desktopWidthClass: 'max-w-3xl',
        children: React.createElement('p', null, 'Body content'),
      })
    );
    expect(modalFrameMarkup).toContain('role="dialog"');
    expect(modalFrameMarkup).toContain('aria-modal="true"');
    expect(modalFrameMarkup).toContain('min-w-[40px]');
    expect(modalFrameMarkup).toContain('min-h-[40px]');
    expect(modalFrameMarkup).toContain('sticky top-0');
    expect(modalFrameMarkup).toContain('hud-modal-panel');
    expect(modalFrameMarkup).toContain('hud-modal-backdrop');

    const modalFrameSrc = readProjectFile('src/components/ui/ModalFrame.tsx');
    expect(modalFrameSrc).toContain('activeModalStack');
    expect(modalFrameSrc).toContain("document.body.style.overflow = 'hidden'");
    expect(modalFrameSrc).toContain('prevFocused');

    const cssSrc = readProjectFile('src/index.css');
    expect(cssSrc).toContain('.hud-modal-panel');
    // Phone panels fill their backdrop, which ends on the bottom row (100dvh would cover it)
    expect(cssSrc).toContain('height: 100% !important');
    expect(cssSrc).toContain('min(720px, calc(100vw - 2rem))');
    expect(cssSrc).toContain('max-height: calc(100dvh - 2rem');

    for (const relPath of MODAL_FILES) {
      const src = readProjectFile(relPath);
      expect(src, `${relPath} must import ModalFrame`).toContain('ModalFrame');
      expect(src, `${relPath} must not use legacy vh units`).not.toMatch(/\b\d+vh\b/);
    }
  });

  it('adds safe-area insets and >= 40x40 px exit/close controls to all full-screen viewers', () => {
    for (const relPath of VIEWER_FILES) {
      const src = readProjectFile(relPath);
      expect(src, `${relPath} should pad for env(safe-area-inset-*)`).toContain('env(safe-area-inset-');
      expect(src, `${relPath} close/exit control needs >= 40x40 px target`).toContain('min-h-[40px]');
    }
  });

  it('switches viewports under 500 px tall (sideways phones) to compact sheet + horizontal dock strip', () => {
    expect(HUD_SHORT_MAX_HEIGHT).toBe(499);
    expect(isShortViewport(393)).toBe(true);
    expect(isShortViewport(499)).toBe(true);
    expect(isShortViewport(500)).toBe(false);

    // Sideways iPhone 16 (852 x 393): phone-sheet & compact strip; upright 852 x 800 stays tablet-single
    expect(getHudLayout(852, 393).mode).toBe('phone-sheet');
    expect(getHudLayout(852, 800).mode).toBe('tablet-single');
    expect(getHudLayout(1440, 900).mode).toBe('desktop');

    // Short height sheet allocation preserves minimum breathing room
    const shortHeights = computeHudSheetHeights(393, 72, 92);
    expect(shortHeights.freeHeight).toBeGreaterThanOrEqual(46);
    expect(shortHeights.full).toBe(shortHeights.freeHeight);
    expect(shortHeights.half).toBeLessThanOrEqual(shortHeights.full);

    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    expect(dockSrc).toContain('hud-short-dock-strip');

    const cssSrc = readProjectFile('src/index.css');
    expect(cssSrc).toContain('@media (max-height: 499px)');
    expect(cssSrc).toContain('.hud-short-hide');
    expect(cssSrc).toContain('.hud-short-dock-strip');
  });

  it('keeps Moon walk HUD compact with a More toggle, thumbstick support on sideways screens, safe areas, and reduced-motion fade', () => {
    const html = renderToStaticMarkup(
      React.createElement(SurfaceWalkHud, {
        telemetry: SAMPLE_WALK_TELEMETRY,
        onSkipToSurface: () => {},
        onBounce: () => {},
        onToggleStars: () => {},
        onToggleApollo11Light: () => {},
        onBackToOrbit: () => {},
        onTouchMove: () => {},
      })
    );

    expect(html).toContain('Tranquility Base');
    expect(html).toContain('Lander:');
    expect(html).toContain('More');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('surface-compact-extra');
    expect(html).toContain('surface-thumbstick');
    expect(html).toContain('env(safe-area-inset-top');
    expect(html).toContain('env(safe-area-inset-bottom');
    expect(html).toContain('motion-reduce:transition-none');
  });

  it('hides projected 3D labels in the top and bottom bar zones with cached bar metrics and smooth fade', () => {
    expect(parseHudBarZonePx('128px', 94)).toBe(128);
    expect(parseHudBarZonePx('', 94)).toBe(94);
    expect(parseHudBarZonePx(null, 68)).toBe(68);

    // Label at y = 10 px with --hud-top = 128 px must be hidden
    expect(
      isScreenYInBarZone({
        y: 10,
        viewportHeight: 900,
        hudTopPx: 128,
        hudBottomPx: 68,
      })
    ).toBe(true);

    // Label in middle viewport must stay visible
    expect(
      isScreenYInBarZone({
        y: 300,
        boxTop: 276,
        boxBottom: 300,
        viewportHeight: 900,
        hudTopPx: 128,
        hudBottomPx: 68,
      })
    ).toBe(false);

    // Label inside bottom dock + ticker bar zone must be hidden
    expect(
      isScreenYInBarZone({
        y: 860,
        boxTop: 836,
        boxBottom: 860,
        viewportHeight: 900,
        hudTopPx: 128,
        hudBottomPx: 68,
      })
    ).toBe(true);

    const placements = declutterScreenLabels(
      [
        {
          id: 'top-bar-planet',
          x: 320,
          y: 10,
          width: 72,
          height: 24,
          priority: 1000,
          distance: 10,
          pinned: true,
        },
        {
          id: 'mid-planet',
          x: 320,
          y: 300,
          width: 72,
          height: 24,
          priority: 750,
          distance: 15,
        },
      ],
      {
        viewportWidth: 1200,
        viewportHeight: 900,
        hudTopPx: 128,
        hudBottomPx: 68,
        hideInBarZone: true,
      }
    );
    expect(placements.get('top-bar-planet')?.visible).toBe(false);
    expect(placements.get('mid-planet')?.visible).toBe(true);

    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('orrery:hud-metrics');
    expect(viewportSrc).toContain('cachedHudTopPx');
    expect(viewportSrc).toContain('cachedHudBottomPx');
    expect(viewportSrc).toContain('orrery-label-fade');
    expect(viewportSrc).not.toContain('.orrery-label-fade {\n    transition-duration: 0ms !important;\n    transition-delay: 0ms !important;\n    transform: none !important;');

    const cssSrc = readProjectFile('src/index.css');
    expect(cssSrc).toContain('.orrery-label-fade');
  });

  it('keeps at least 48 px of scrolling ticker text room below 400 px by shrinking phone filter text', () => {
    const html = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Solar System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        observedTransitCount: 60,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        activeTransitAlertCount: 12,
        formatEpochDate: () => '2026-12-18',
        onJumpToEvent: () => {},
        onOpenTransitLog: () => {},
        onToggleFastForwardPanel: () => {},
        onUpdateTransitAlertSettings: () => {},
      })
    );

    expect(html).toContain('min-[400px]:inline');
    expect(html).toContain('hud-short-hide');
    expect(html).toContain('<span>Log</span>');
    expect(html).toContain('<span>Alerts</span>');
  });
});
