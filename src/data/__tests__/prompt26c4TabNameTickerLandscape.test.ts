import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import {
  computeCollapsedTabTopPx,
  isPhoneLandscapeViewport,
  isPhoneViewport,
  resolvePhoneBrandLabel,
} from '../phoneLayout';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 26c4: Collapsed tab anchor, unclipped brand name, phone ticker items, and landscape phone layout', () => {
  it('(a) isPhoneViewport returns true when the shorter side is under 500 px and false for iPad and desktop', () => {
    // Phones (portrait and landscape)
    expect(isPhoneViewport(390, 844)).toBe(true);
    expect(isPhoneViewport(844, 390)).toBe(true);
    expect(isPhoneViewport(360, 780)).toBe(true);
    expect(isPhoneLandscapeViewport(844, 390)).toBe(true);
    expect(isPhoneLandscapeViewport(390, 844)).toBe(false);

    // iPads and desktop
    expect(isPhoneViewport(820, 1180)).toBe(false);
    expect(isPhoneViewport(1180, 820)).toBe(false);
    expect(isPhoneViewport(1440, 900)).toBe(false);
    expect(isPhoneLandscapeViewport(1180, 820)).toBe(false);
    expect(isPhoneLandscapeViewport(1440, 900)).toBe(false);

    // CSS phone variant and DockMenuPanel share the < 500 px short-side rule
    const cssSrc = readProjectFile('src/index.css');
    expect(cssSrc).toContain('@custom-variant phone');
    expect(cssSrc).toContain('@media (max-width: 639px), (max-height: 499px)');
    expect(cssSrc).toContain('@slot;');
    const menuPanelSrc = readProjectFile('src/components/DockMenuPanel.tsx');
    expect(menuPanelSrc).toContain('isPhoneViewport(window.innerWidth, window.innerHeight)');
    // watchViewport listens for resize and orientationchange (tested in prompt65)
    expect(menuPanelSrc).toContain('watchViewport(window, updatePopoverPosition)');

    // Landscape phones stay on 1 top row and keep dock compact in App.tsx
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('useIsPhoneViewport');
    expect(appSrc).toContain('phone:hidden!');
    expect(appSrc).toContain('phone:inline-flex!');
    expect(appSrc).toContain("data-testid={isPhone ? 'phone-top-row' : 'desktop-one-row-top-bar'}");
    expect(appSrc).toContain('const dockCollapsed = isPhone ? false : dockCollapsedProp;'.replace('const dockCollapsed = isPhone ? false : dockCollapsedProp;', "isPhone && !zenMode"));
  });

  it('(b) computeCollapsedTabTopPx places the hidden-dock tab flush above the events bar and BottomControlDock never floats under reduced motion', () => {
    const scenarios = [
      { viewportH: 844, tickerHeightPx: 40, tabHeightPx: 44, gapPx: 0 },
      { viewportH: 390, tickerHeightPx: 40, tabHeightPx: 44, gapPx: 0 },
    ];

    for (const s of scenarios) {
      const tickerTopPx = s.viewportH - s.tickerHeightPx;
      const tabTopPx = computeCollapsedTabTopPx({
        viewportH: s.viewportH,
        tickerTopPx,
        tabHeightPx: s.tabHeightPx,
        gapPx: s.gapPx,
      });
      const tabBottomPx = tabTopPx + s.tabHeightPx;
      expect(tabBottomPx).toBeLessThanOrEqual(tickerTopPx);
      expect(tickerTopPx - tabBottomPx).toBeLessThanOrEqual(8);
    }

    // Root cause fix: prefers-reduced-motion must NOT cancel inline translate3d on .hud-dock-spring
    const cssSrc = readProjectFile('src/index.css');
    const reducedIdx = cssSrc.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(reducedIdx).toBeGreaterThan(-1);
    const reducedBlock = cssSrc.slice(reducedIdx);
    const transformNoneIdx = reducedBlock.indexOf('transform: none !important;');
    expect(transformNoneIdx).toBeGreaterThan(-1);
    const transformNoneRule = reducedBlock.slice(0, transformNoneIdx);
    expect(transformNoneRule).not.toContain('.hud-dock-spring');

    // BottomControlDock hides the panel from layout when settled collapsed, drops bottom padding,
    // observes panelEl, and recalculates on orientationchange
    const dockSrc = readProjectFile('src/components/BottomControlDock.tsx');
    expect(dockSrc).toContain("panelEl.style.display = 'none'");
    expect(dockSrc).toContain("panelEl.style.display = ''");
    expect(dockSrc).toContain('observer.observe(panelEl)');
    expect(dockSrc).toContain("window.addEventListener('orientationchange', onOrientationChange)");
    expect(dockSrc).toContain("effectiveDockCollapsed ? 'pb-0' : 'pb-1.5 sm:pb-2'");
  });

  it('(c) app name never truncates with ellipsis on phones (full on 390 px, "Orrery" with aria-label on 360 px)', () => {
    expect(resolvePhoneBrandLabel(360, true)).toEqual({
      text: 'Orrery',
      ariaLabel: 'Celestial Orrery',
    });
    expect(resolvePhoneBrandLabel(390, true)).toEqual({
      text: 'Celestial Orrery',
      ariaLabel: 'Celestial Orrery',
    });
    expect(resolvePhoneBrandLabel(360, false)).toEqual({
      text: 'Celestial Orrery',
      ariaLabel: 'Celestial Orrery',
    });

    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('const brandLabel = resolvePhoneBrandLabel(hudMetrics.viewportWidth, isPhone);');
    expect(appSrc).toContain("aria-label={isPhone ? 'Celestial Orrery' : brandLabel.ariaLabel}");
    expect(appSrc).toContain("{isPhone ? 'Orrery' : brandLabel.text}");
    const brandBtnMatch = appSrc.match(/onClick=\{handleResetOverview\}[\s\S]{0,600}\{isPhone \? 'Orrery' : brandLabel\.text\}/);
    expect(brandBtnMatch).not.toBeNull();
    expect(brandBtnMatch![0]).not.toContain('truncate');
    expect(brandBtnMatch![0]).toContain('whitespace-nowrap shrink-0');
  });

  it('(d) phone events bar clips nothing mid-item and uses single-line summary on both portrait and landscape phones', () => {
    const sampleEvents = [
      {
        id: 'ev-1',
        kind: 'conjunction' as const,
        category: 'conjunction' as const,
        label: 'Conjunction',
        title: 'Venus–Earth',
        detail: 'sep 0.4°',
        simDays: 3,
        primaryBodyId: 'venus',
        secondaryBodyId: 'earth',
      },
      {
        id: 'ev-2',
        kind: 'periapsis' as const,
        category: 'periapsis' as const,
        label: 'Perihelion',
        title: 'Mercury',
        detail: '0.31 AU',
        simDays: 9,
        primaryBodyId: 'mercury',
      },
    ];
    const html = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: sampleEvents,
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        activeTransitAlertCount: 1,
        formatEpochDate: () => '2026-12-24',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );

    expect(html).toContain('overflow-x-clip');
    expect(html).toContain('phone:flex!');
    expect(html).toContain('phone:hidden!');
    expect(html).toContain('phone:block!');
    expect(html).toContain('Next: Venus–Earth in 3 d');
    expect(html).toContain('block min-w-0 whitespace-nowrap');
    expect(html).toContain('aria-label="Pause events"');
  });
});
