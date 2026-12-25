import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { NavigationBreadcrumbBar } from '../../components/NavigationBreadcrumbBar';
import { SoundscapeControl } from '../../components/SoundscapeControl';
import { TelemetryCard } from '../../components/TelemetryCard';
import { DEFAULT_SOUNDSCAPE_SETTINGS } from '../soundscapeEngine';
import { STAR_SYSTEMS } from '../systems';
import { computeTopBarLayout } from '../topBarResponsive';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

const TARGET_VIEWPORTS = [
  { width: 820, height: 1180 },
  { width: 1180, height: 820 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

describe('Prompt 26e3: One-row top bar on iPad and desktop', () => {
  it('(a) computeTopBarLayout returns a single row with brand, Search, Systems, Path, Tools, and Hide HUD in order for all iPad/desktop viewports', () => {
    for (const vp of TARGET_VIEWPORTS) {
      const layout = computeTopBarLayout(vp.width);
      expect(layout.rowCount).toBe(1);
      expect(layout.slots).toEqual([
        'brand',
        'search',
        'systems',
        'path',
        'tools',
        'hideHud',
      ]);
      expect(layout.showSeparateSystemsRow).toBe(false);
      expect(layout.showSeparatePathRow).toBe(false);
      expect(layout.utilitiesInTools).toBe(true);
    }

    // iPad portrait shrinks search to an icon and trims path to last 2 steps
    const ipadPortrait = computeTopBarLayout(820);
    expect(ipadPortrait.searchMode).toBe('icon');
    expect(ipadPortrait.pathMaxSteps).toBe(2);

    // Wide iPad landscape and desktop show the full inline search field and full path
    for (const wideW of [1180, 1280, 1440, 1920]) {
      const layout = computeTopBarLayout(wideW);
      expect(layout.searchMode).toBe('field');
      expect(layout.pathMaxSteps).toBe('all');
    }

    // Inline breadcrumb trims cleanly to the last 2 steps when maxVisibleSteps={2}
    const inlineCrumbHtml = renderToStaticMarkup(
      React.createElement(NavigationBreadcrumbBar, {
        inline: true,
        maxVisibleSteps: 2,
        history: {
          entries: [
            {
              key: 'galaxy',
              label: 'Galaxy',
              kind: 'milky-way' as const,
              systemId: 'solar',
              bodyId: null,
              galaxyView: true,
              galaxyScaleMode: 'milky-way' as const,
              selectedGalaxyId: null,
              selectedLandmarkId: null,
              selectedBlackHoleId: null,
              showVoyagerTrajectories: false,
              selectedVoyagerId: 'voyager-1' as const,
              starClusterView: false,
            },
            {
              key: 'solar',
              label: 'Sol System',
              kind: 'system' as const,
              systemId: 'solar',
              bodyId: null,
              galaxyView: false,
              galaxyScaleMode: 'milky-way' as const,
              selectedGalaxyId: null,
              selectedLandmarkId: null,
              selectedBlackHoleId: null,
              showVoyagerTrajectories: false,
              selectedVoyagerId: 'voyager-1' as const,
              starClusterView: false,
            },
            {
              key: 'mars',
              label: 'Mars',
              kind: 'body' as const,
              systemId: 'solar',
              bodyId: 'mars',
              galaxyView: false,
              galaxyScaleMode: 'milky-way' as const,
              selectedGalaxyId: null,
              selectedLandmarkId: null,
              selectedBlackHoleId: null,
              showVoyagerTrajectories: false,
              selectedVoyagerId: 'voyager-1' as const,
              starClusterView: false,
            },
          ],
          cursor: 2,
        },
        onStepBack: vi.fn(),
        onStepForward: vi.fn(),
        onJumpToIndex: vi.fn(),
        onClearHistory: vi.fn(),
      })
    );
    expect(inlineCrumbHtml).toContain('Sol System');
    expect(inlineCrumbHtml).toContain('Mars');
    expect(inlineCrumbHtml).not.toContain('>Galaxy<');
    expect(inlineCrumbHtml).toContain('min-h-[44px]');
  });

  it('(b) Screenshot, Share QR, Sound, Voice, and Install are inside the top Quick actions section of Tools menu and not separate buttons on iPad/desktop', () => {
    const appSrc = readProjectFile('src/App.tsx');

    // Quick actions section sits at the very top of the Tools menu before Epoch (UTC)
    const toolsMenuStart = appSrc.indexOf(
      "aria-label={isPhone ? 'Systems, tools, and utilities' : 'Observatory tools and utilities'}"
    );
    const quickActionsIdx = appSrc.indexOf('Quick actions', toolsMenuStart);
    const epochIdx = appSrc.indexOf('Epoch (UTC)', toolsMenuStart);
    expect(toolsMenuStart).toBeGreaterThan(-1);
    expect(quickActionsIdx).toBeGreaterThan(toolsMenuStart);
    expect(epochIdx).toBeGreaterThan(quickActionsIdx);

    // renderQuickActionsItems includes Screenshot (S), Share QR, VoiceCommandControl menu (when folded/phone), SoundscapeControl menu, PWAInstallButton menu
    const helperStart = appSrc.indexOf('const renderQuickActionsItems');
    const helperEnd = appSrc.indexOf('</>', helperStart);
    expect(helperStart).toBeGreaterThan(-1);
    expect(helperEnd).toBeGreaterThan(helperStart);
    const helperSrc = appSrc.slice(helperStart, appSrc.indexOf('return (', helperStart));
    expect(helperSrc).toContain('showUtilitiesInTools');
    expect(helperSrc).toContain("'Screenshot'");
    expect(helperSrc).toContain('>S</span>');
    expect(helperSrc).toContain('<span>Share QR</span>');
    expect(helperSrc).toContain('<SoundscapeControl');
    expect(helperSrc).toContain('variant="menu"');
    expect(helperSrc).toContain('<VoiceCommandControl');
    expect(helperSrc).toContain('<PWAInstallButton');
    expect(helperSrc.indexOf('<span>Share QR</span>')).toBeLessThan(helperSrc.indexOf('<VoiceCommandControl'));
    expect(helperSrc.indexOf('<VoiceCommandControl')).toBeLessThan(helperSrc.indexOf('<SoundscapeControl'));

    // Top-bar utility buttons in rightZone are strictly phone-gated; desktop utility icons live in top-bar-utility-icons gated by topRowUtilitiesMode
    const rightZoneStart = appSrc.indexOf('ref={topRightZoneRef}');
    const rightZoneSlice = appSrc.slice(rightZoneStart, toolsMenuStart);
    expect(rightZoneSlice).toContain("isPhone && phoneTopUtilitySet.has('screenshot')");
    expect(rightZoneSlice).toContain("isPhone && phoneTopUtilitySet.has('shareQr')");
    expect(rightZoneSlice).toContain("isPhone && phoneTopUtilitySet.has('voice')");
    expect(appSrc).toContain("isPhone && movedRow1Set.has('soundscape')");
    expect(appSrc).toContain("isPhone && movedRow1Set.has('installApp')");

    // SoundscapeControl menu variant reports explicit Sound: On / Sound: Off state
    const soundOffHtml = renderToStaticMarkup(
      React.createElement(SoundscapeControl, {
        variant: 'menu',
        settings: { ...DEFAULT_SOUNDSCAPE_SETTINGS, enabled: false },
        onToggleMaster: vi.fn(),
        onChangeVolume: vi.fn(),
        onToggleLayer: vi.fn(),
        onEnableAllLayers: vi.fn(),
        onMuteAll: vi.fn(),
      })
    );
    expect(soundOffHtml).toContain('Sound: Off');

    const soundOnHtml = renderToStaticMarkup(
      React.createElement(SoundscapeControl, {
        variant: 'menu',
        settings: {
          ...DEFAULT_SOUNDSCAPE_SETTINGS,
          enabled: true,
          masterVolume: 0.5,
        },
        onToggleMaster: vi.fn(),
        onChangeVolume: vi.fn(),
        onToggleLayer: vi.fn(),
        onEnableAllLayers: vi.fn(),
        onMuteAll: vi.fn(),
      })
    );
    expect(soundOnHtml).toContain('Sound: On');
  });

  it('(c) star-systems ribbon row and separate path row are not rendered on iPad/desktop', () => {
    const appSrc = readProjectFile('src/App.tsx');

    // Single-row top bar renders for !isPhone with desktop Systems dropdown reusing MoreSystemsDropdown
    expect(appSrc).toContain("data-testid={isPhone ? 'phone-top-row' : 'desktop-one-row-top-bar'}");
    expect(appSrc).toContain('listboxId="desktop-systems-listbox"');
    expect(appSrc).toContain('triggerLabelOverride={desktopSystemsTriggerLabel}');

    // Star Systems ribbon is completely gone
    expect(appSrc).not.toContain('aria-label="Star Systems"');

    // Separate path row is removed in 26f12 two-row layout (inline breadcrumb renders in row 1 on all phones)
    expect(appSrc).not.toContain('{isPhone && !isPhoneLandscape && (');
  });

  it('(d) TelemetryCard header shows the full system/body name without truncation on line 1 and aligns badges and 44x44-touch actions on line 2', () => {
    const solar = STAR_SYSTEMS[0];
    const overviewHtml = renderToStaticMarkup(
      React.createElement(TelemetryCard, {
        system: solar,
        focusedBodyId: null,
        focusedMoonId: null,
        liveTelemetry: {},
        currentSimDays: 0,
        isPlaying: true,
        timeScaleDaysPerSec: 1,
        eclipseDilatedSpeed: null,
        onTogglePlay: vi.fn(),
        onSetSlowMoSpeed: vi.fn(),
        onSelectBody: vi.fn(),
        onSelectMoon: vi.fn(),
        onResetOverview: vi.fn(),
        onOpenExport: vi.fn(),
        onOpenShareQr: vi.fn(),
      })
    );

    const h2Match = overviewHtml.match(/<h2\b[^>]*>([^<]+)<\/h2>/);
    expect(h2Match).not.toBeNull();
    expect(h2Match![0]).not.toContain('truncate');
    expect(h2Match![0]).toContain('whitespace-normal');
    expect(h2Match![1]).toBe(solar.name);

    // Every action button on line 2 carries hud-touch-target (44x44 on coarse pointers) and accessible name
    expect(overviewHtml).toContain('aria-label="Inspect first planet"');
    expect(overviewHtml).toContain('aria-label="Export telemetry and orbital data"');
    expect(overviewHtml).toContain('aria-label="Share link or QR code for this view"');

    const cardSrc = readProjectFile('src/components/TelemetryCard.tsx');
    // Desktop / iPad (!inSheet) headings never truncate; only compact phone inSheet headers use single-line truncate
    const desktopHeaders = cardSrc.split('{inSheet ? (').slice(1).map((part) => {
      const elseIdx = part.indexOf(') : (');
      return elseIdx >= 0 ? part.slice(elseIdx, elseIdx + 2000) : '';
    });
    expect(desktopHeaders.length).toBe(2);
    for (const desktopBranch of desktopHeaders) {
      expect(desktopBranch).not.toMatch(/<h2\b[^>]*truncate/);
    }
  });

  it('(e) top bar and TelemetryCard share one left edge on iPad and desktop', () => {
    const appSrc = readProjectFile('src/App.tsx');

    // Header uses px-3 sm:px-4 (0.75rem phone, 1rem iPad/desktop)
    expect(appSrc).toContain('px-3 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5 sm:py-2');

    // TelemetryCard wrapper matches exact left edge (0.75rem phone, 1rem iPad/desktop)
    expect(appSrc).toContain("left: 'max(0.75rem, env(safe-area-inset-left, 0px))'");
    expect(appSrc).toContain('sm:!left-[max(1rem,env(safe-area-inset-left,0px))]');
  });
});
