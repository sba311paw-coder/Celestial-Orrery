// Prompt 66: the phone Menu scrolls smoothly (no re-render per scroll or viewport event, 3D view stopped).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

// Just enough of a browser for react-dom to mount real components and count their renders.
const dom = vi.hoisted(() => {
  type Listener = (e?: unknown) => void;
  const target = () => {
    const map = new Map<string, Set<Listener>>();
    return {
      addEventListener: (type: string, fn: Listener) => void (map.get(type) ?? map.set(type, new Set()).get(type)!).add(fn),
      removeEventListener: (type: string, fn: Listener) => void map.get(type)?.delete(fn),
      fire: (type: string, event?: unknown) => [...(map.get(type) ?? [])].forEach((fn) => fn(event)),
    };
  };
  const doc: any = { ...target(), nodeType: 9, activeElement: null };
  const node = (nodeType: number, name: string): any => {
    const el: any = {
      ...target(),
      nodeType,
      nodeName: name.toUpperCase(),
      tagName: name.toUpperCase(),
      namespaceURI: 'http://www.w3.org/1999/xhtml',
      ownerDocument: doc,
      childNodes: [] as any[],
      parentNode: null,
      style: { setProperty() {} },
      setAttribute() {},
      removeAttribute() {},
      appendChild: (c: any) => el.insertBefore(c, null),
      insertBefore: (c: any, before: any) => {
        c.parentNode = el;
        const at = before ? el.childNodes.indexOf(before) : el.childNodes.length;
        el.childNodes.splice(at, 0, c);
      },
      removeChild: (c: any) => void el.childNodes.splice(el.childNodes.indexOf(c), 1),
      contains: (other: any): boolean => other === el || el.childNodes.some((c: any) => c.contains?.(other)),
      querySelector: () => null,
      querySelectorAll: () => [],
      focus() {},
      getBoundingClientRect: () => ({ left: 100, top: 900, right: 180, bottom: 944 }),
    };
    return el;
  };
  doc.createElement = (name: string) => node(1, name);
  doc.createElementNS = (_ns: string, name: string) => node(1, name);
  doc.createTextNode = () => node(3, '#text');
  doc.createComment = () => node(8, '#comment');
  doc.documentElement = node(1, 'html');
  doc.body = node(1, 'body');
  const vv = { ...target(), height: 932, offsetTop: 0, width: 430 };
  const win: any = {
    ...target(),
    document: doc,
    innerWidth: 430,
    innerHeight: 932,
    visualViewport: vv,
    HTMLIFrameElement: class {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  return { win, vv, doc };
});

import React, { act, Profiler } from 'react';
import { createRoot } from 'react-dom/client';
import { DockMenuPanel } from '../../components/DockMenuPanel';
import { usePhoneSheet } from '../../components/SheetFold';
import { useIsPhoneViewport } from '../../hooks/useIsPhoneViewport';
import { nextViewportSize, VIEWPORT_SETTLE_MS, watchViewport } from '../viewportWatch';
import { addCoveredMs, shouldDrawFrame } from '../../three/menuFrameRate';

const read = (file: string) => readFileSync(file, 'utf8');

const size = (w: number, h: number) => {
  dom.win.innerWidth = w;
  dom.win.innerHeight = h;
  dom.vv.height = h;
  dom.vv.offsetTop = 0;
};

function mount(element: React.ReactElement) {
  let renders = 0;
  const root = createRoot(dom.doc.createElement('div'));
  act(() => root.render(React.createElement(Profiler, { id: 'menu', onRender: () => void renders++ }, element)));
  return { renders: () => renders, unmount: () => act(() => root.unmount()) };
}

/** Sixty steps of a finger scroll, with every event iOS may send along the way. */
function scroll(scrollTarget: unknown = null) {
  for (let step = 0; step < 60; step++) {
    act(() => {
      dom.win.fire('scroll', { target: scrollTarget });
      dom.win.fire('resize');
      dom.vv.fire('resize');
      dom.vv.fire('scroll');
    });
  }
}

/** The hooks App renders the phone Menu with. */
function PhoneMenu() {
  useIsPhoneViewport();
  const sheet = usePhoneSheet({ id: 'menu', open: true, onClose: () => {} });
  return React.createElement('div', { ...sheet.rootProps, style: sheet.style }, 'Menu');
}

describe('no re-render while the menu scrolls', () => {
  it('the phone Menu ignores scroll and viewport events that change nothing', () => {
    size(430, 932);
    const menu = mount(React.createElement(PhoneMenu));
    const before = menu.renders();
    scroll();
    expect(menu.renders() - before).toBe(0);
    menu.unmount();
  });

  it('with the keyboard up, repeated viewport events re-render once, not every time', () => {
    size(430, 932);
    const menu = mount(React.createElement(PhoneMenu));
    const before = menu.renders();
    dom.vv.height = 540;
    scroll();
    // The change itself, plus React's one-off settling pass: never one per event
    expect(menu.renders() - before).toBeLessThanOrEqual(2);
    menu.unmount();
  });

  it('a dock menu popover does not re-render when its own list scrolls', () => {
    size(1024, 1366);
    const anchorRef = { current: dom.doc.createElement('button') };
    const panelRef = { current: null as any };
    const menu = mount(
      React.createElement(DockMenuPanel, {
        sheetId: 'view', open: true, ariaLabel: 'View', anchorRef, panelRef, onClose: () => {},
        children: null,
      })
    );
    const before = menu.renders();
    scroll(panelRef.current);
    scroll(dom.doc.body); // some other list: the button has not moved
    expect(menu.renders() - before).toBeLessThanOrEqual(1);
    menu.unmount();
  });

  it('the 3D view keeps its stored size unless the window size changed', () => {
    const prev = { w: 430, h: 932 };
    expect(nextViewportSize(prev, { innerWidth: 430, innerHeight: 932 })).toBe(prev);
    expect(nextViewportSize(prev, { innerWidth: 932, innerHeight: 430 })).toEqual({ w: 932, h: 430 });
    expect(read('src/components/OrreryViewport.tsx')).toContain('nextViewportSize(prev, window)');
  });
});

describe('viewport watching', () => {
  it('ignores unchanged sizes, commits a rotation at once and debounces other size changes', () => {
    vi.useFakeTimers();
    size(430, 932);
    let applied = 0;
    const stop = watchViewport(dom.win, () => void applied++, (fn) => fn());
    dom.win.fire('resize');
    dom.win.fire('orientationchange');
    vi.advanceTimersByTime(VIEWPORT_SETTLE_MS);
    expect(applied).toBe(0);
    size(932, 430);
    dom.win.fire('resize');
    expect(applied).toBe(1);
    for (const h of [420, 410, 400]) {
      size(932, h);
      dom.win.fire('resize');
    }
    expect(applied).toBe(1);
    vi.advanceTimersByTime(VIEWPORT_SETTLE_MS);
    expect(applied).toBe(2);
    size(932, 390);
    dom.win.fire('resize');
    stop();
    vi.advanceTimersByTime(VIEWPORT_SETTLE_MS);
    expect(applied).toBe(2);
    vi.useRealTimers();
  });
});

describe('the 3D view behind the open phone Menu', () => {
  const drawsInOneSecond = (covered: boolean, lastDrawMs: number) => {
    let last = lastDrawMs;
    let draws = 0;
    for (let frame = 0; frame < 60; frame++) {
      const now = 1000 + (frame * 1000) / 60;
      if (shouldDrawFrame(now, last, covered)) {
        last = now;
        draws++;
      }
    }
    return draws;
  };

  it('0 draws in one second while covered, 60 when not covered, exactly 1 draw while covered after lastDrawMs is reset to -Infinity', () => {
    const drewBefore = 999;
    expect(drawsInOneSecond(true, drewBefore)).toBe(0);
    expect(drawsInOneSecond(false, drewBefore)).toBe(60);
    expect(drawsInOneSecond(true, -Infinity)).toBe(1);
  });

  it('adds up the time spent covered, at most 100 ms a tick, so one long gap counts as 100 ms', () => {
    let total = 0;
    for (let tick = 0; tick < 60; tick++) total = addCoveredMs(total, 1000 / 60);
    expect(total).toBeCloseTo(1000);
    expect(addCoveredMs(total, 60_000)).toBeCloseTo(1100);
  });

  it('is wired from the phone Menu to the render loop', () => {
    expect(read('src/App.tsx')).toContain('menuCoversView={menuCoversView({');
    const viewport = read('src/components/OrreryViewport.tsx');
    expect(viewport).toContain('shouldDrawFrame(frameNowMs, lastDrawMs, propsRef.current.menuCoversView)');
    expect(viewport).toContain('nowMs - lastTelemetryPush >= 100)');
    // Turning the phone clears the canvas, so a resize asks for one fresh frame
    expect(viewport).toMatch(/renderer\.setSize\(w, h\);\n(\s*\/\/.*\n)*\s*lastDrawMs = -Infinity;/);
    // Time spent covered is added up in the skipped branch and handed to the clock afterwards
    expect(viewport).toContain('coveredMs = addCoveredMs(coveredMs, clock.getDelta() * 1000);');
    expect(viewport).toMatch(/resumedSimDays\(\s*simDaysRef\.current,\s*coveredMs,/);
  });
});

describe('the Menu list', () => {
  it('keeps the swipe to itself and is not held on an animation layer', () => {
    expect(read('src/App.tsx')).toContain('overscroll-contain hud-menu-scroll overflow-y-auto orrery-scroll');
    expect(read('src/index.css')).toMatch(
      /\.hud-menu-scroll\.hud-popover-enter \{[^}]*will-change: auto;[^}]*animation-fill-mode: backwards;/
    );
  });
});
