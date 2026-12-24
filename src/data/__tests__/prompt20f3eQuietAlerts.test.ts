import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALERT_POPUP_AUTO_CLOSE_MS,
  ALERT_POPUPS_STORAGE_KEY,
  dedupeAlertsByKeyAndSignature,
  loadAlertPopupsEnabled,
  saveAlertPopupsEnabled,
  selectVisibleAlertPopups,
  shouldHoldAlertPopups,
} from '../alertPopupVisibility';
import type { ActiveResonanceNotification } from '../resonanceNotifications';
import type { ActiveTransitOrbitAlert } from '../transitOrbitAlerts';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';
import { ResonanceNotificationPanel } from '../../components/ResonanceNotificationPanel';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function makeResonance(
  overrides: Partial<ActiveResonanceNotification> = {}
): ActiveResonanceNotification {
  return {
    key: 'solar:mercury-venus:5:2:approaching',
    systemId: 'solar',
    ratioLabel: '5:2',
    p: 5,
    q: 2,
    deviationPct: 0.4,
    accentHex: '#38bdf8',
    badgeTextClass: 'text-sky-300',
    badgeBorderClass: 'border-sky-400/40',
    stabilityLabel: 'Near-Commensurable',
    isMultiBodyChain: false,
    isInWindow: true,
    bodies: [
      { id: 'mercury', name: 'Mercury', shortName: 'Mercury', color: '#94a3b8' },
      { id: 'venus', name: 'Venus', shortName: 'Venus', color: '#f59e0b' },
    ],
    focusBodyId: 'mercury',
    phase: 'approaching',
    separationDeg: 4.2,
    toastId: 'res-toast-1',
    triggeredAtMs: 1000,
    durationMs: 5600,
    ...overrides,
  };
}

function makeTransit(
  overrides: Partial<ActiveTransitOrbitAlert> = {}
): ActiveTransitOrbitAlert {
  return {
    key: 'transit-alert:solar:solar-transit:venus::imminent',
    systemId: 'solar',
    kind: 'solar-transit',
    phase: 'imminent',
    badgeLabel: 'Solar Transit',
    title: 'Venus → Saturn',
    detail: 'Depth 0.01%',
    primaryBodyId: 'venus',
    accentHex: '#22d3ee',
    simDays: 10,
    deltaDays: 0.5,
    toastId: 'transit-toast-1',
    triggeredAtMs: 2000,
    durationMs: 6400,
    ...overrides,
  };
}

describe('Prompt 20f3e: quiet alert pop-ups and single String Theory Tools item', () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, String(val));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };

  beforeEach(() => {
    store.clear();
    vi.stubGlobal('window', { localStorage: mockLocalStorage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults to quiet mode (no pop-up) while counting the resonance alert in Alerts', () => {
    expect(loadAlertPopupsEnabled()).toBe(false);

    const res = makeResonance();
    const visible = selectVisibleAlertPopups({
      resonanceNotifications: [res],
      lagrangeNotifications: [],
      transitAlerts: [],
      showAlertPopups: loadAlertPopupsEnabled(),
      focusedBodyId: null,
    });
    expect(visible.resonanceNotifications).toHaveLength(0);
    expect(visible.lagrangeNotifications).toHaveLength(0);
    expect(visible.transitAlerts).toHaveLength(0);

    const panelHtml = renderToStaticMarkup(
      React.createElement(ResonanceNotificationPanel, {
        notifications: visible.resonanceNotifications,
        lagrangeNotifications: visible.lagrangeNotifications,
        transitAlerts: visible.transitAlerts,
        dockCollapsed: false,
        zenMode: false,
        onDismiss: vi.fn(),
        onFocusBody: vi.fn(),
      })
    );
    expect(panelHtml).toBe('');

    const tickerHtml = renderToStaticMarkup(
      React.createElement(OrbitalEventTicker, {
        systemLabel: 'Solar',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        activeAlertCount: 1,
        recentResonanceAlerts: [res],
        showAlertPopups: false,
        formatEpochDate: () => '2026-12-19',
        onJumpToEvent: vi.fn(),
        onUpdateTransitAlertSettings: vi.fn(),
        onToggleShowAlertPopups: vi.fn(),
      })
    );
    expect(tickerHtml).toContain('Alerts');
    expect(tickerHtml).toContain('· 1');
  });

  it('shows exactly one pop-up for an alert involving the followed/selected body, and stays quiet in XR', () => {
    const venusRes = makeResonance({
      toastId: 'res-1',
      triggeredAtMs: 1000,
    });
    const jupiterRes = makeResonance({
      key: 'solar:jupiter-saturn:5:2:approaching',
      bodies: [
        { id: 'jupiter', name: 'Jupiter', shortName: 'Jupiter', color: '#f59e0b' },
        { id: 'saturn', name: 'Saturn', shortName: 'Saturn', color: '#eab308' },
      ],
      focusBodyId: 'jupiter',
      toastId: 'res-2',
      triggeredAtMs: 1500,
    });
    const venusTransit = makeTransit({
      toastId: 'tr-1',
      triggeredAtMs: 2500,
    });

    // Venus is focused: shows at most 1 pop-up (most recent matching alert)
    const visible = selectVisibleAlertPopups({
      resonanceNotifications: [venusRes, jupiterRes],
      lagrangeNotifications: [],
      transitAlerts: [venusTransit],
      showAlertPopups: false,
      focusedBodyId: 'venus',
    });
    const totalShown =
      visible.resonanceNotifications.length +
      visible.lagrangeNotifications.length +
      visible.transitAlerts.length;
    expect(totalShown).toBe(1);
    expect(visible.transitAlerts[0]?.title).toBe('Venus → Saturn');

    // Only resonance matching Venus
    const onlyRes = selectVisibleAlertPopups({
      resonanceNotifications: [venusRes, jupiterRes],
      lagrangeNotifications: [],
      transitAlerts: [],
      showAlertPopups: false,
      focusedBodyId: 'venus',
    });
    expect(onlyRes.resonanceNotifications).toHaveLength(1);
    expect(onlyRes.resonanceNotifications[0]?.ratioLabel).toBe('5:2');

    // XR stays quiet when switch is Off
    const xrQuiet = selectVisibleAlertPopups({
      resonanceNotifications: [venusRes],
      lagrangeNotifications: [],
      transitAlerts: [venusTransit],
      showAlertPopups: false,
      focusedBodyId: 'venus',
      isXrPresenting: true,
    });
    expect(xrQuiet.resonanceNotifications).toHaveLength(0);
    expect(xrQuiet.transitAlerts).toHaveLength(0);

    // Held while Tools menu is open
    const heldByMenu = selectVisibleAlertPopups({
      resonanceNotifications: [venusRes],
      lagrangeNotifications: [],
      transitAlerts: [],
      showAlertPopups: true,
      focusedBodyId: 'venus',
      blockedByMenu: shouldHoldAlertPopups({
        toolsMenuOpen: true,
        moreSystemsMenuOpen: false,
        alertsPopoverOpen: false,
        archiveModalOpen: false,
        searchResultsOpen: false,
        phoneSheetExpanded: false,
      }),
    });
    expect(heldByMenu.resonanceNotifications).toHaveLength(0);
  });

  it('deduplicates identical alerts and enforces ~6s auto-close cap', () => {
    expect(ALERT_POPUP_AUTO_CLOSE_MS).toBe(6000);

    const a = makeTransit({
      key: 'transit-alert:solar:solar-transit:venus::imminent',
      toastId: 't-1',
    });
    const b = makeTransit({
      key: 'transit-alert:solar:solar-transit:venus:saturn:in-transit',
      toastId: 't-2',
    });
    const deduped = dedupeAlertsByKeyAndSignature(
      [a, b],
      (x) => x.key,
      (x) => `${x.badgeLabel}|${x.title}`
    );
    expect(deduped).toHaveLength(1);

    const panelHtml = renderToStaticMarkup(
      React.createElement(ResonanceNotificationPanel, {
        notifications: [],
        transitAlerts: [a, b],
        dockCollapsed: false,
        zenMode: false,
        onDismiss: vi.fn(),
        onFocusBody: vi.fn(),
      })
    );
    const statusCards = (panelHtml.match(/role="status"/g) ?? []).length;
    expect(statusCards).toBe(1);
    expect(panelHtml).toContain('Venus → Saturn');
  });

  it('restores pop-ups when the switch is On and persists the choice in localStorage', () => {
    saveAlertPopupsEnabled(true);
    expect(store.get(ALERT_POPUPS_STORAGE_KEY)).toBe('true');
    expect(loadAlertPopupsEnabled()).toBe(true);

    const res = makeResonance();
    const visible = selectVisibleAlertPopups({
      resonanceNotifications: [res],
      lagrangeNotifications: [],
      transitAlerts: [],
      showAlertPopups: loadAlertPopupsEnabled(),
      focusedBodyId: null,
    });
    expect(visible.resonanceNotifications).toHaveLength(1);

    // Turning back Off persists cleanly
    saveAlertPopupsEnabled(false);
    expect(loadAlertPopupsEnabled()).toBe(false);

    // Ticker contains the "Show alert pop-ups" switch wiring
    const tickerSrc = readProjectFile('src/components/OrbitalEventTicker.tsx');
    expect(tickerSrc).toContain('Show alert pop-ups');
    expect(tickerSrc).toContain('toggle-show-alert-popups');
    expect(tickerSrc).toContain("showAlertPopups ? 'On' : 'Off'");
  });

  it('keeps exactly one String Theory item in the Tools menu with the info page button inside 3D view', () => {
    const appSrc = readProjectFile('src/App.tsx');
    const toolsStart = appSrc.indexOf(
      "aria-label={isPhone ? 'Systems, tools, and utilities' : 'Observatory tools and utilities'}"
    );
    const toolsEnd = appSrc.indexOf('</header>', toolsStart);
    expect(toolsStart).toBeGreaterThan(-1);
    expect(toolsEnd).toBeGreaterThan(toolsStart);
    const toolsSlice = appSrc.slice(toolsStart, toolsEnd);

    const stringTheoryLabelMatches = toolsSlice.match(/<span>String Theory<\/span>/g) ?? [];
    expect(stringTheoryLabelMatches).toHaveLength(1);
    expect(toolsSlice).not.toContain('Extra Dimensions &amp; String Theory');
    expect(toolsSlice).not.toContain('setExtraDimensionsOpen(true)');

    const viewSrc = readProjectFile('src/components/StringTheoryView.tsx');
    expect(viewSrc).toContain('About string theory');
    expect(viewSrc).toContain('onOpenScientificDossier');
  });
});
