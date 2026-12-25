import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrbitalEventTicker } from '../../components/OrbitalEventTicker';
import { XrSetupGuideModal } from '../../components/XrSetupGuideModal';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import {
  APP_PHONE_ROW1_LAYOUT,
  appCraftLabelClass,
  appSideSheetTop,
  appCraftLabelVisible,
  appInfoSideWidth,
  appSheetHeights,
  appSearchResultsBox,
  isAppPhone,
  isAwayFromSol,
  shouldRestoreSearchFocus,
} from '../../native/appPhone';
import { AppBackArrow, AppSearchButton, AppSearchPanel, AppToolsSection } from '../../native/AppPhoneControls';
import { DEFAULT_WEBXR_STATUS } from '../../three/webXrController';
import { DEFAULT_TRANSIT_ALERT_SETTINGS } from '../transitOrbitAlerts';

const on = (href: string, width: number, height: number) => {
  vi.stubGlobal('window', {
    location: { href, protocol: new URL(href).protocol },
    screen: { width, height },
    innerWidth: width,
    innerHeight: height,
    isSecureContext: true,
  });
};
const iPhone = () => on('capacitor://localhost/', 393, 852);
const iPhoneLandscape = () => on('capacitor://localhost/', 852, 393);
const iPad = () => on('capacitor://localhost/', 820, 1180);
const webPhone = () => on('https://example.test/', 393, 852);

afterEach(() => vi.unstubAllGlobals());

const noop = () => {};

describe('app phone check', () => {
  it('is true only for the app on a phone-size screen, in either orientation', () => {
    iPhone();
    expect(isAppPhone()).toBe(true);
    iPhoneLandscape();
    expect(isAppPhone()).toBe(true);
    iPad();
    expect(isAppPhone()).toBe(false);
    webPhone();
    expect(isAppPhone()).toBe(false);
  });
});

describe('top bar', () => {
  it('keeps only the camera of the utility buttons and moves the rest into Tools', () => {
    expect(APP_PHONE_ROW1_LAYOUT.visibleUtilityIds).toEqual(['screenshot']);
    expect(APP_PHONE_ROW1_LAYOUT.movedToToolsIds).toEqual(['shareQr', 'soundscape', 'voice']);
  });

  it('has a search button on the app phone only', () => {
    const render = () =>
      renderToStaticMarkup(createElement(AppSearchButton, { open: false, onToggle: noop }));
    iPhone();
    expect(render()).toContain('aria-label="Search and star systems"');
    iPad();
    expect(render()).toBe('');
    webPhone();
    expect(render()).toBe('');
  });
});

describe('back arrow', () => {
  const overview = {
    systemId: 'solar',
    bodyId: null,
    moonId: null,
    craftId: null,
    galaxyView: false,
    starClusterView: false,
    voyagerView: false,
    voyageActive: false,
  };

  it('counts anything but the Sol System overview as away', () => {
    expect(isAwayFromSol(overview)).toBe(false);
    for (const change of [
      { systemId: 'trappist-1' },
      { bodyId: 'earth' },
      { moonId: 'moon' },
      { craftId: 'hubble' },
      { galaxyView: true },
      { starClusterView: true },
      { voyagerView: true },
      { voyageActive: true },
    ]) {
      expect(isAwayFromSol({ ...overview, ...change }), JSON.stringify(change)).toBe(true);
    }
  });

  it('shows only when away', () => {
    iPhone();
    const render = (away: boolean) =>
      renderToStaticMarkup(createElement(AppBackArrow, { away, onBack: noop }));
    expect(render(true)).toContain('aria-label="Back"');
    expect(render(false)).toBe('');
  });
});

describe('Tools entries', () => {
  const render = () =>
    renderToStaticMarkup(
      createElement(AppToolsSection, {
        onShowEvents: noop,
        onFastForward: noop,
        onShowInfo: noop,
        onToggleControls: noop,
        onHideHud: noop,
        controlsShown: false,
      })
    );

  it('names everything that left the screen', () => {
    iPhone();
    for (const label of [
      'Upcoming Events: All',
      'Upcoming Events: Transits &amp; Eclipses',
      'Fast Forward to Next Event',
      'Info Panel',
      'Show Simulation Controls',
      'Hide HUD',
    ]) {
      expect(render()).toContain(label);
    }
  });

  it('adds nothing on iPad or the website', () => {
    iPad();
    expect(render()).toBe('');
    webPhone();
    expect(render()).toBe('');
  });
});

describe('bottom bar', () => {
  const render = (eventList: 'all' | null = null) =>
    renderToStaticMarkup(
      createElement(OrbitalEventTicker, {
        systemLabel: 'Sol System',
        events: [],
        activeEclipses: [],
        currentSimDays: 0,
        transitAlertSettings: DEFAULT_TRANSIT_ALERT_SETTINGS,
        formatEpochDate: () => '2026-12-20',
        onJumpToEvent: noop,
        onOpenTransitLog: noop,
        onToggleFastForwardPanel: noop,
        onUpdateTransitAlertSettings: noop,
        onTogglePlay: noop,
        eventList,
        onCloseEventList: noop,
      })
    );

  it('keeps only Pause and Alerts on the app phone, with no scrolling text', () => {
    iPhone();
    const html = render();
    expect(html).toContain('Pause simulation');
    expect(html).toContain('Alerts');
    expect(html).not.toContain('>Log<');
    expect(html).not.toContain('Fast forward orbital events');
    expect(html).not.toContain('Filter orbital events');
    expect(html).not.toContain('orrery-ticker-wrap');
  });

  it('lists the events when asked from Tools', () => {
    iPhone();
    expect(render('all')).toContain('aria-label="Upcoming events"');
  });

  it('is unchanged on the website and iPad', () => {
    for (const device of [webPhone, iPad]) {
      device();
      const html = render('all');
      expect(html).toContain('orrery-ticker-wrap');
      expect(html).toContain('>Log<');
      expect(html).toContain('Fast forward orbital events');
      expect(html).not.toContain('Pause simulation');
      expect(html).not.toContain('aria-label="Upcoming events"');
    }
  });
});

describe('VR setup guide', () => {
  const render = () =>
    renderToStaticMarkup(
      createElement(XrSetupGuideModal, {
        isOpen: true,
        webXrStatus: { ...DEFAULT_WEBXR_STATUS, platform: 'desktop' },
        isGalaxyView: false,
        onToggleVrMode: noop,
        onToggleArMode: noop,
        onLaunchUsdzAr: noop,
        onClose: noop,
      })
    );

  it('hides Launch WebXR AR on the app phone only', () => {
    iPhone();
    expect(render()).not.toContain('Launch WebXR AR');
    iPad();
    expect(render()).toContain('Launch WebXR AR');
    webPhone();
    expect(render()).toContain('Launch WebXR AR');
  });
});

describe('App wiring', () => {
  const app = readFileSync('src/App.tsx', 'utf8');

  it('leaves the info panel closed until something is picked', () => {
    expect(app).toContain('showTelemetryCard && (!appPhone || appInfoOpen)');
    expect(app).toContain('useState<boolean>(false); // app phone info panel');
  });
});

describe('search typing', () => {
  it('puts the focus back on the box when a keystroke leaves it somewhere else', () => {
    expect(shouldRestoreSearchFocus({ panelOpen: true, boxHadFocus: true, boxHasFocus: false })).toBe(true);
    expect(shouldRestoreSearchFocus({ panelOpen: true, boxHadFocus: true, boxHasFocus: true })).toBe(false);
    // Tapping away on purpose, or a closed panel, is left alone.
    expect(shouldRestoreSearchFocus({ panelOpen: true, boxHadFocus: false, boxHasFocus: false })).toBe(false);
    expect(shouldRestoreSearchFocus({ panelOpen: false, boxHadFocus: true, boxHasFocus: false })).toBe(false);
  });

  it('keeps the box mounted, so one letter cannot replace it', () => {
    iPhone();
    const html = (open: boolean) =>
      renderToStaticMarkup(
        createElement(AppSearchPanel, { open, onClose: noop, children: createElement('input', { id: 'q' }) })
      );
    expect(html(true)).toContain('id="q"');
    expect(html(false)).toContain('id="q"');
  });
});

describe('search results above the keyboard', () => {
  const box = { left: 12, right: 172, top: 60, bottom: 90 };

  it('portrait: sits under the box and shrinks to the space above the keyboard', () => {
    const r = appSearchResultsBox(box, { width: 393, height: 400, offsetTop: 0 });
    expect(r.top).toBe(96);
    expect(r.maxHeight).toBe(400 - 96 - 8);
    expect(r.left + r.width).toBeLessThanOrEqual(393 - 12);
  });

  it('landscape: sits beside the box and uses the full visible height', () => {
    const r = appSearchResultsBox(box, { width: 852, height: 190, offsetTop: 0 });
    expect(r.left).toBeGreaterThanOrEqual(box.right);
    expect(r.top).toBe(8);
    expect(r.maxHeight).toBe(190 - 16);
    expect(r.left + r.width).toBeLessThanOrEqual(852 - 12);
  });

  it('follows the visible area when the page is panned', () => {
    const r = appSearchResultsBox(box, { width: 852, height: 190, offsetTop: 40 });
    expect(r.top).toBe(48);
  });

  it('never goes below a usable height', () => {
    expect(appSearchResultsBox(box, { width: 393, height: 120, offsetTop: 0 }).maxHeight).toBeGreaterThanOrEqual(96);
  });

  it('is wired into the app and its list scrolls inside the panel', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('appSearchResultsBox(');
    expect(app).toContain('searchDropdownRect.maxHeight');
  });
});

describe('info panel in landscape', () => {
  const sheet = (side: boolean) =>
    renderToStaticMarkup(
      createElement(
        HudBottomSheet,
        {
          title: 'Earth',
          snap: 'half',
          onChangeSnap: noop,
          viewportHeightPx: 393,
          hudTopPx: 70,
          hudBottomPx: 60,
          reducedMotion: true,
          chips: [],
          onCloseActive: noop,
          closeLabel: 'Close info panel',
          side,
          sideWidthPx: 380,
          children: createElement('p', null, 'Full content'),
        }
      )
    );

  it('is a right-hand side sheet with a scrolling body and a close button', () => {
    iPhoneLandscape();
    const html = sheet(true);
    expect(html).toContain('data-hud-side-sheet="true"');
    expect(html).toContain('width:380px');
    expect(html).toContain('overflow-y-auto');
    expect(html).toContain('Full content');
    expect(html).toContain('aria-label="Close info panel"');
    expect(html).not.toContain('data-testid="hud-bottom-sheet"');
  });

  it('is still the bottom sheet when not asked for the side', () => {
    const html = sheet(false);
    expect(html).toContain('data-testid="hud-bottom-sheet"');
    expect(html).not.toContain('data-hud-side-sheet');
  });

  it('takes up to 40% of the width, at most 400pt', () => {
    expect(appInfoSideWidth(852)).toBe(341);
    expect(appInfoSideWidth(1000)).toBe(400);
    expect(appInfoSideWidth(600)).toBe(240);
  });

  it('starts just under the top bar buttons, not under the back-arrow row', () => {
    expect(appSideSheetTop(48, 102)).toBe(56);
    expect(appSideSheetTop(0, 102)).toBe(102);
    expect(appSideSheetTop(Number.NaN, 102)).toBe(102);
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('data-app-top-row');
  });

  it('runs from the top bar to the bottom bar', () => {
    iPhoneLandscape();
    const html = sheet(true);
    expect(html).toContain('top:70px');
    expect(html).toContain('bottom:var(--hud-ticker-height');
    expect(html).toContain('min-h-0');
  });

  it('is chosen in App on the app phone in landscape only', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain('side={appPhone && hudMetrics.viewportWidth > hudMetrics.viewportHeight}');
  });
});

describe('info card in portrait', () => {
  it('peeks at 30% of the height and opens to 75%', () => {
    const h = appSheetHeights(852, 128, 68);
    expect(h.half).toBe(Math.round(852 * 0.3));
    expect(h.full).toBe(Math.round(852 * 0.75));
    expect(h.collapsed).toBeLessThan(h.half);
  });

  it('never grows past the space between the bars', () => {
    const h = appSheetHeights(852, 300, 200);
    expect(h.full).toBeLessThanOrEqual(852 - 300 - 200);
    expect(h.half).toBeLessThanOrEqual(h.full);
  });

  const sheet = () =>
    renderToStaticMarkup(
      createElement(HudBottomSheet, {
        title: 'Earth',
        snap: 'half',
        onChangeSnap: noop,
        viewportHeightPx: 852,
        hudTopPx: 128,
        hudBottomPx: 68,
        reducedMotion: true,
        chips: [],
        onCloseActive: noop,
        children: createElement('p', null, 'Body'),
      })
    );

  it('uses the peek height on the app phone and the old half height elsewhere', () => {
    // The card is given its real peek height (30% of the screen); it is no longer a 75% card slid down.
    iPhone();
    expect(sheet()).toContain('height:' + Math.round(852 * 0.3) + 'px');
    expect(sheet()).not.toContain('height:' + Math.round(852 * 0.75) + 'px');
    expect(sheet()).toContain('translate3d(0, 0.0px, 0)');
    webPhone();
    expect(sheet()).not.toContain('height:' + Math.round(852 * 0.3) + 'px');
  });

  it('sits right on the bottom bar on the app phone, with no gap, and is unchanged elsewhere', () => {
    iPhone();
    expect(sheet()).toContain('bottom:var(--hud-ticker-height');
    expect(sheet()).not.toContain('safe-area-inset-bottom');
    webPhone();
    expect(sheet()).toContain('bottom:calc(var(--hud-bottom');
    expect(sheet()).not.toContain('--hud-ticker-height');
  });
});

describe('spacecraft labels on the app phone', () => {
  it('use the planet label font, size and padding', () => {
    const cls = appCraftLabelClass();
    expect(cls).toContain('text-[11px]');
    expect(cls).toContain('px-2 py-0.5');
    expect(cls).toContain('font-medium');
    expect(cls).not.toContain('min-h-[32px]');
  });

  it('fade out until the craft is large on screen, unless selected', () => {
    expect(appCraftLabelVisible(8, false)).toBe(false);
    expect(appCraftLabelVisible(30, false)).toBe(true);
    expect(appCraftLabelVisible(8, true)).toBe(true);
  });

  it('are wired into the viewport for the app phone only', () => {
    const vp = readFileSync('src/components/OrreryViewport.tsx', 'utf8');
    expect(vp).toContain('appCraftLabelClass()');
    expect(vp).toContain('appCraftLabelVisible(');
  });
});
