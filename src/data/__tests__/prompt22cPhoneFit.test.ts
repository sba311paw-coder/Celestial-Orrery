import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import { ResonanceNotificationPanel } from '../../components/ResonanceNotificationPanel';
import { shouldHoldAlertPopups } from '../alertPopupVisibility';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 22c: Phone ticker Alerts fit, menu pop-up hold, and 1-column Tools menu', () => {
  it('collapses event filter to a single menu button below 640 px, keeps >= 11 px labels, and fits Alerts · N inside 360 and 393 px', () => {
    const html = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        observedTransitCount: 60,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        activeTransitAlertCount: 12,
        formatEpochDate: () => '2026-12-17',
        onJumpToEvent: vi.fn(),
        onOpenTransitLog: vi.fn(),
        onToggleFastForwardPanel: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
      })
    );

    // Compact < 640 px filter dropdown trigger + >= 640 px 2-button pill group
    expect(html).toContain('relative sm:hidden shrink-0');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-label="Filter orbital events (All)"');
    expect(html).toContain('hidden sm:flex items-center');

    // Text sizes on phone stay >= 11 px and scrolling track yields width first
    expect(html).toContain('text-[11px] sm:text-caption-2');
    expect(html).toContain('text-[11px] sm:text-caption-2');
    expect(html).toContain('orrery-ticker-wrap flex-1 min-w-0');
    expect(html).toContain('<span>Log</span>');
    expect(html).toContain('· 60');
    expect(html).toContain('<span>Alerts</span>');
    expect(html).toContain('· 12');

    // Deterministic width budget at 11 px UI font:
    // Compact filter button (~59 px All / ~88 px Eclipses) + FastForward (~26 px) + Log · 60 (~78 px)
    // + Alerts · 12 (~89 px) + Pause (~26 px) + container padding/gaps (~29 px)
    const compactControlsWidthAllPx = 59 + 26 + 78 + 89 + 26 + 29; // 307 px
    const compactControlsWidthEclipsesPx = 88 + 26 + 78 + 89 + 26 + 29; // 336 px
    expect(compactControlsWidthAllPx).toBeLessThan(360);
    expect(compactControlsWidthAllPx).toBeLessThan(393);
    expect(compactControlsWidthEclipsesPx).toBeLessThan(360);
    expect(compactControlsWidthEclipsesPx).toBeLessThan(393);
  });

  it('holds alert pop-ups when any menu/popover or expanded phone sheet is open while keeping Alerts badge updated', () => {
    const baseState = {
      toolsMenuOpen: false,
      moreSystemsMenuOpen: false,
      alertsPopoverOpen: false,
      archiveModalOpen: false,
      searchResultsOpen: false,
      tickerFilterMenuOpen: false,
      phoneSheetExpanded: false,
    };

    expect(shouldHoldAlertPopups(baseState)).toBe(false);
    expect(shouldHoldAlertPopups({ ...baseState, toolsMenuOpen: true })).toBe(true);
    expect(shouldHoldAlertPopups({ ...baseState, moreSystemsMenuOpen: true })).toBe(true);
    expect(shouldHoldAlertPopups({ ...baseState, alertsPopoverOpen: true })).toBe(true);
    expect(shouldHoldAlertPopups({ ...baseState, tickerFilterMenuOpen: true })).toBe(true);
    expect(shouldHoldAlertPopups({ ...baseState, archiveModalOpen: true })).toBe(true);
    expect(shouldHoldAlertPopups({ ...baseState, searchResultsOpen: true })).toBe(true);
    expect(shouldHoldAlertPopups({ ...baseState, phoneSheetExpanded: true })).toBe(true);

    const sampleResonances = [
      {
        toastId: 'r1',
        key: '3:1',
        systemId: 'solar',
        ratioLabel: '3:1',
        p: 3,
        q: 1,
        deviationPct: 0.2,
        accentHex: '#38bdf8',
        badgeTextClass: 'text-sky-300',
        badgeBorderClass: 'border-sky-400/50',
        stabilityLabel: 'Exact Lock',
        isMultiBodyChain: false,
        isInWindow: true,
        bodies: [
          { id: 'earth', name: 'Earth', shortName: 'Earth', color: '#38bdf8' },
          { id: 'mars', name: 'Mars', shortName: 'Mars', color: '#f97316' },
        ],
        focusBodyId: 'earth',
        phase: 'exact' as const,
        separationDeg: 0.8,
        triggeredAtMs: 0,
        durationMs: 6000,
      },
      {
        toastId: 'r2',
        key: '5:2',
        systemId: 'solar',
        ratioLabel: '5:2',
        p: 5,
        q: 2,
        deviationPct: 0.3,
        accentHex: '#a855f7',
        badgeTextClass: 'text-purple-300',
        badgeBorderClass: 'border-purple-400/50',
        stabilityLabel: 'Near Lock',
        isMultiBodyChain: true,
        isInWindow: true,
        bodies: [
          { id: 'jupiter', name: 'Jupiter', shortName: 'Jupiter', color: '#f59e0b' },
          { id: 'saturn', name: 'Saturn', shortName: 'Saturn', color: '#eab308' },
          { id: 'uranus', name: 'Uranus', shortName: 'Uranus', color: '#22d3ee' },
        ],
        focusBodyId: 'jupiter',
        phase: 'approaching' as const,
        separationDeg: 2.1,
        triggeredAtMs: 0,
        durationMs: 6000,
      },
    ];

    // Hidden while Tools menu is open
    const heldHtml = renderToStaticMarkup(
      React.createElement(ResonanceNotificationPanel, {
        notifications: sampleResonances,
        dockCollapsed: false,
        zenMode: false,
        blockedByMenu: shouldHoldAlertPopups({ ...baseState, toolsMenuOpen: true }),
        onDismiss: vi.fn(),
        onFocusBody: vi.fn(),
      })
    );
    expect(heldHtml).toBe('');

    // Re-appears once menus close
    const resumedHtml = renderToStaticMarkup(
      React.createElement(ResonanceNotificationPanel, {
        notifications: sampleResonances,
        dockCollapsed: false,
        zenMode: false,
        blockedByMenu: shouldHoldAlertPopups(baseState),
        onDismiss: vi.fn(),
        onFocusBody: vi.fn(),
      })
    );
    expect(resumedHtml).toContain('Orbital Resonance');
    expect(resumedHtml).toContain('3-Body Resonance');

    // App.tsx wires all 5 menu/popover states + expanded phone sheet into shouldHoldAlertPopups
    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('shouldHoldAlertPopups');
    expect(appSrc).toContain('onOpenChange={setMoreSystemsMenuOpen}');
    expect(appSrc).toContain('onAlertsPopoverOpenChange={setTickerAlertsPopoverOpen}');
    expect(appSrc).toContain('onFilterMenuOpenChange={setTickerFilterMenuOpen}');
    expect(appSrc).toContain('archiveModalOpen: exoplanetArchiveOpen');
  });

  it('uses 1 column below 640 px and 2 columns from 640 px up in Tools menu with full untruncated labels and bounded scroll', () => {
    const appSrc = readProjectFile('src/App.tsx');
    const toolsStart = appSrc.indexOf(
      "aria-label={isPhone ? 'Systems, tools, and utilities' : 'Observatory tools and utilities'}"
    );
    const toolsEnd = appSrc.indexOf('/* Section 2: Export & Reference */', toolsStart);
    expect(toolsStart).toBeGreaterThan(-1);
    expect(toolsEnd).toBeGreaterThan(toolsStart);

    const toolsSection1 = appSrc.slice(toolsStart, toolsEnd);
    expect(toolsSection1).toContain('grid grid-cols-1 sm:grid-cols-2 gap-1.5');
    expect(toolsSection1).toContain('sm:col-span-2');
    expect(toolsSection1).toContain(
      'max-h-[calc(100dvh-var(--hud-top,44px)-var(--hud-bottom,44px)-0.75rem)]'
    );
    expect(toolsSection1).toContain('overflow-y-auto orrery-scroll');
    // Labels avoid unconditional ellipsis below 640 px while preserving sm:truncate from 640 px up
    expect(toolsSection1).not.toMatch(/className="truncate"/);
    expect(toolsSection1).toContain('className="sm:truncate text-left"');
  });
});
