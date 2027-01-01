import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The dock shell, fold bar and lightboxes are portals; render them where they are declared.
vi.mock('react-dom', async (original) => ({
  ...(await original<typeof import('react-dom')>()),
  createPortal: (node: React.ReactNode) => node,
}));

import { FOLDED_SHEET_BOTTOM, FoldedSheetBar, sideSheetPlacement } from '../../components/SheetFold';
import { DockMenuPanel } from '../../components/DockMenuPanel';
import { HudBottomSheet } from '../../components/HudBottomSheet';
import { ModalFrame } from '../../components/ui/ModalFrame';
import { VoiceCommandControl } from '../../components/VoiceCommandControl';
import { computeKeyboardSheetStyle, opensKeyboard } from '../keyboardSheet';
import { PHONE_SHEETS } from '../phoneSheets';
import {
  anyPhoneSheetOpen,
  foldPhoneSheetsForSkyTap,
  isSheetFolded,
  registerPhoneSheet,
  resetPhoneSheetsForTests,
  setSheetFolded,
  unfoldPhoneSheet,
} from '../phoneSheetStack';
import { clampLabelX, declutterScreenLabels, getCachedLabelDimensions } from '../../utils/labelDeclutter';
import * as THREE from 'three';
import { isTapBesideLargeWorld } from '../../three/pickingController';
import { filterOpeningScreenBannerIds } from '../phoneBannerStack';
import { observeWhenMounted } from '../../hooks/useHudBarMetrics';

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const sources = ['src/App.tsx', ...walk('src/components')].map((file) => ({ file, text: read(file) }));
function walk(dir: string): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.tsx') ? [`${dir}/${e.name}`] : []
  );
}
const fileOf = (name: string) => sources.find((s) => s.file.endsWith(`/${name}.tsx`))!.text;
const ofShell = (shell: string) => PHONE_SHEETS.filter((s) => s.shell === shell);
/** All the JSX from one opening tag (found by a marker inside it) to its closing tag. */
function block(text: string, marker: string, tag: string): string {
  const at = text.indexOf(marker);
  expect(at, marker).toBeGreaterThan(-1);
  return text.slice(at, text.indexOf(`</${tag}>`, at));
}

const block2 = (text: string, from: string) => text.slice(text.indexOf(from), text.indexOf('}', text.indexOf(from)));

const ORIENTATIONS = [
  { name: 'upright', w: 430, h: 932 },
  { name: 'sideways', w: 932, h: 430 },
] as const;

function phone(w: number, h: number) {
  vi.stubGlobal('document', { body: {} });
  vi.stubGlobal('window', {
    innerWidth: w,
    innerHeight: h,
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
}

const noop = () => {};
const el = React.createElement;

beforeEach(() => resetPhoneSheetsForTests());
afterEach(() => vi.unstubAllGlobals());

const RESTS_ON_ROW = `bottom:${FOLDED_SHEET_BOTTOM}`;
const FOLD = /aria-label="(Fold|Open) card"/;
const CLOSE = /aria-label="(Close|Hide)[^"]*"/;

describe('prompt 38: the list is complete, so a new sheet cannot skip the rules', () => {
  it('ids are unique and every listed file exists', () => {
    expect(new Set(PHONE_SHEETS.map((s) => s.id)).size).toBe(PHONE_SHEETS.length);
    for (const s of PHONE_SHEETS) expect(fileOf(s.file), s.id).toBeTruthy();
  });

  it.each([
    ['DockMenuPanel', 'dock'],
    ['ModalFrame', 'modal'],
  ])('every <%s> is listed by its sheetId', (tag, shell) => {
    const used: string[] = [];
    for (const { file, text } of sources) {
      for (const part of text.split(new RegExp(`<${tag}(?=\\s)`)).slice(1)) {
        const id = /^[^<]*?\bsheetId="(\w+)"/.exec(part)?.[1];
        expect(id, `${file}: <${tag}> without a sheetId`).toBeTruthy();
        used.push(id!);
      }
    }
    expect([...new Set(used)].sort()).toEqual(ofShell(shell).map((s) => s.id).sort());
  });

  it('every card App can put in the card sheet is listed', () => {
    const ids = [...read('src/App.tsx').matchAll(/openHudPanelsMeta\.push\(\{\s*id: '(\w+)'/g)].map((m) => m[1]);
    expect(ids.sort()).toEqual(ofShell('card').map((s) => s.id).sort());
  });

  it('every sheet that draws itself is listed and uses usePhoneSheet', () => {
    const used = sources.flatMap(({ text }) => [...text.matchAll(/usePhoneSheet\(\{\s*id: '(\w+)'/g)].map((m) => m[1]));
    expect(used.filter((id) => id !== 'card').sort()).toEqual(ofShell('own').map((s) => s.id).sort());
  });

  /** Dialogs and menus that are not phone sheets. Each needs a reason. */
  const NOT_SHEETS: Record<string, string> = {
    'Earlier path locations': 'three-line history list under the top title',
    Walkthrough: 'first-visit tour over the whole screen, with its own Skip',
    'User guide': 'full-screen page viewer with its own Close',
    'Interactive 3D String Theory View': 'full-screen 3D view with its own exit, like Surface Walk',
    'Filter orbital events': 'events bar popover, iPad and desktop only',
    'Transit Orbit Alerts Settings': 'events bar popover, iPad and desktop only',
    'Natural Space Soundscape Controls': 'only ever used inline inside the Menu (variant="menu")',
  };

  it('any other role="dialog" or role="menu" is inside a shell, uses the hook, or is excused', () => {
    const loose: string[] = [];
    for (const { file, text } of sources) {
      for (const m of text.matchAll(/role=(?:"(?:dialog|menu)"|\{[^}]*'dialog'[^}]*\})/g)) {
        const open = text.lastIndexOf('<', m.index);
        const tag = text.slice(open, text.indexOf('className=', m.index));
        if (/^<(DockMenuPanel|ModalFrame)\b/.test(tag) || tag.includes('.rootProps}')) continue;
        if (file.endsWith('DockMenuPanel.tsx') || file.endsWith('ModalFrame.tsx')) continue;
        const label = /aria-label=(?:"([^"]*)"|\{[^}]*?['`]([^'`]*)['`])/.exec(tag);
        const name = label?.[1] ?? label?.[2] ?? '';
        if (!NOT_SHEETS[name]) loose.push(`${file}: ${name || tag.slice(0, 80)}`);
      }
    }
    expect(loose).toEqual([]);
  });
});

describe.each(ORIENTATIONS)('prompt 38 rules 1-3 and 7, $name', ({ w, h }) => {
  const sideways = w > h;

  describe.each(ofShell('dock'))('$label', ({ id, file }) => {
    const source = () => block(fileOf(file), `sheetId="${id}"`, 'DockMenuPanel');
    const render = () =>
      renderToStaticMarkup(
        el(DockMenuPanel, { sheetId: id as 'goto', open: true, ariaLabel: id, anchorRef: { current: null }, onClose: noop, children: el('i') })
      );

    it('has a v fold and an X close in its header', () => {
      expect(source()).toContain('<DockSheetFoldButton />');
      expect(source()).toContain('data-sheet-header');
      expect(source()).toMatch(/aria-label="Close/);
    });

    it('stops above the bottom row, open and folded, and hides labels under it', () => {
      phone(w, h);
      for (const folded of [false, true]) {
        setSheetFolded(id, folded);
        const html = render();
        expect(html).toContain(RESTS_ON_ROW);
        expect(html).toContain('data-label-keepout="true"');
        expect(html).toContain('hud-sheet-backing');
        if (!folded) expect(html, 'the dim layer leaves the bottom row alone').toMatch(new RegExp(`aria-hidden="true"[^>]*style="bottom:`));
        if (folded && sideways) expect(html).not.toMatch(/style="[^"]*top:var/);
      }
    });
  });

  describe.each(ofShell('card'))('$label', ({ label, file }) => {
    it('has fold and close, stops above the bottom row, and folds to a header there', () => {
      phone(w, h);
      expect(fileOf(file)).toBeTruthy();
      for (const snap of ['half', 'collapsed'] as const) {
        const html = renderToStaticMarkup(
          el(HudBottomSheet, {
            title: label, snap, onChangeSnap: noop, onCloseActive: noop, viewportWidthPx: w, viewportHeightPx: h,
            hudTopPx: 44, hudBottomPx: 44, reducedMotion: true, chips: [], children: el('i'),
          })
        );
        expect(html).toMatch(FOLD);
        expect(html).toMatch(CLOSE);
        expect(html).toContain('data-label-keepout="true"');
        expect(html).toContain('hud-sheet-backing');
        expect(html).toContain('bottom:var(--hud-bottom');
        expect(html).toContain(`data-hud-sheet-layout="${sideways ? 'side-panel' : 'bottom-sheet'}"`);
      }
    });
  });

  describe.each(ofShell('modal'))('$label', ({ id }) => {
    const render = () =>
      renderToStaticMarkup(el(ModalFrame, { sheetId: id as 'shareQr', onClose: noop, title: 'T', children: el('i') }));

    it('has fold and close, stops above the bottom row, and folds to a header there', () => {
      phone(w, h);
      const open = render();
      expect(open).toMatch(FOLD);
      expect(open).toMatch(CLOSE);
      expect(open).toContain(RESTS_ON_ROW);
      expect(open).toContain('data-label-keepout="true"');
      setSheetFolded(id, true);
      const folded = render();
      expect(folded).toContain(`data-testid="sheet-folded-bar" data-sheet-id="${id}"`);
      expect(folded).toContain('display:none');
    });
  });

  describe.each(ofShell('own'))('$label', ({ id, file }) => {
    it('has fold and close, and takes its position from the shared hook', () => {
      const text = fileOf(file);
      expect(text).toMatch(new RegExp(`usePhoneSheet\\(\\{\\s*id: '${id}'`));
      const name = new RegExp(`const (\\w+) = usePhoneSheet\\(\\{\\s*id: '${id}'`).exec(text)![1];
      const inPlace = id === 'events' || id === 'starCard';
      expect(text).toContain(inPlace ? `${name}.toggle` : `{${name}.foldButton}`);
      expect(text).toContain(`{...${name}.rootProps}`);
      if (!inPlace) {
        expect(text).toContain(`{${name}.foldedBar}`);
        expect(text).toContain(`${name}.style`);
      }
      expect(text).toMatch(/aria-label=\{?["'`](Close|Hide)/);
    });
  });

  it('the shared folded header rests on the bottom row, bottom right when sideways', () => {
    phone(w, h);
    const html = renderToStaticMarkup(el(FoldedSheetBar, { id: 'menu', title: 'Menu', onOpen: noop, onClose: noop }));
    expect(html).toContain(RESTS_ON_ROW);
    expect(html).toContain('right:max(12px, env(safe-area-inset-right, 0px))');
    expect(html).toContain(sideways ? 'left:auto' : 'left:max(12px, env(safe-area-inset-left, 0px))');
    expect(html).toContain('aria-label="Open card"');
    expect(html).toContain('aria-label="Close Menu"');
    expect(html).toContain('data-label-keepout="true"');
  });
});

describe('prompt 38 rule 4: one sheet open at a time', () => {
  const sheet = (id: string, extra: { keep?: boolean; parents?: string[] } = {}) => {
    const log: string[] = [];
    const entry = {
      id, keep: extra.keep ?? false, parents: extra.parents ?? [],
      fold: () => { log.push('fold'); setSheetFolded(id, true); },
      close: () => { log.push('close'); off(); },
    };
    const off = registerPhoneSheet(entry);
    return { log, off };
  };

  it('opening another closes a menu or panel and folds a card', () => {
    const card = sheet('card', { keep: true });
    const menu = sheet('goto');
    expect(card.log).toEqual(['fold']);
    sheet('time');
    expect(menu.log).toEqual(['close']);
  });

  it('opening a folded card again closes the other sheet', () => {
    sheet('card', { keep: true });
    const menu = sheet('goto');
    expect(unfoldPhoneSheet('card')).toBe(true);
    expect(isSheetFolded('card')).toBe(false);
    expect(menu.log).toEqual(['close']);
  });

  it('a sheet opened from inside another leaves its parent alone', () => {
    const parent = sheet('notes');
    sheet('chemicalComposition', { parents: ['notes'] });
    expect(parent.log).toEqual([]);
  });

  it('knows when anything is open, so the bottom row never auto-hides under a sheet', () => {
    expect(anyPhoneSheetOpen()).toBe(false);
    const menu = sheet('goto');
    expect(anyPhoneSheetOpen()).toBe(true);
    menu.off();
    expect(anyPhoneSheetOpen()).toBe(false);
    expect(read('src/App.tsx')).toContain('cardOpen: hasPhoneSheetShown || sheetOpen,');
  });
});

describe('prompt 38 rule 5: inside never closes; a sky tap folds, the same for all', () => {
  it('folds every sheet and closes none', () => {
    const log: string[] = [];
    for (const id of ['card', 'events']) {
      registerPhoneSheet({ id, keep: id === 'card', parents: [], fold: () => log.push(`fold ${id}`), close: () => log.push(`close ${id}`) }, false);
    }
    foldPhoneSheetsForSkyTap();
    expect(log).toEqual(['fold card', 'fold events']);
  });

  it('a viewer opened from a card folds alone, so the card does not take it away', () => {
    const log: string[] = [];
    registerPhoneSheet({ id: 'card', keep: true, parents: [], fold: () => log.push('card'), close: noop });
    registerPhoneSheet({ id: 'photoViewer', keep: false, parents: ['card'], fold: () => log.push('viewer'), close: noop });
    foldPhoneSheetsForSkyTap();
    expect(log).toEqual(['viewer']);
  });

  it('the sky tap comes only from the canvas, a dim layer or a backdrop', () => {
    const callers = sources.filter((s) => /foldPhoneSheetsForSkyTap\b/.test(s.text)).map((s) => path.basename(s.file));
    expect(callers.sort()).toEqual(['DockMenuPanel.tsx', 'GalaxyRealImagesStrip.tsx', 'ModalFrame.tsx', 'OrreryViewport.tsx', 'RealAstronomyPhotoCard.tsx']);
  });

  it('the button that opened a folded sheet opens it again instead of closing it', () => {
    const dock = read('src/components/DockMenuBar.tsx');
    expect(dock).toContain("if (unfoldPhoneSheet('goto')) return;");
    expect(dock).toContain("if (unfoldPhoneSheet('time')) return;");
    expect(dock).toContain("['more', 'view', 'layers', 'look'].some(unfoldPhoneSheet)");
    const app = read('src/App.tsx');
    for (const id of ['menu', 'events']) expect(app).toContain(`if (unfoldPhoneSheet('${id}')) return;`);
    expect(app).toContain("unfoldPhoneSheet('search');");
    expect(read('src/components/VoiceCommandControl.tsx')).toContain("if (unfoldPhoneSheet('voice')) return;");
  });

  it('phones drop the old press-outside-to-close handlers', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('if (!toolsMenuOpen || isPhone) return;');
    expect(app).toContain('if (!isPhone) {\n      document.addEventListener(\'mousedown\', onPointerDown);');
    expect(read('src/components/DockMenuPanel.tsx')).toContain('if (!open || isMobileSheet) return;');
  });
});

describe('prompt 38: what the browser audit caught', () => {
  it('a sky tap reports whether it folded anything, so the viewport can stop there', () => {
    expect(foldPhoneSheetsForSkyTap()).toBe(false);
    let folded = false;
    registerPhoneSheet({ id: 'events', keep: false, parents: [], fold: () => { folded = true; setSheetFolded('events', true); }, close: noop });
    expect(foldPhoneSheetsForSkyTap()).toBe(true);
    expect(folded).toBe(true);
    expect(foldPhoneSheetsForSkyTap(), 'already folded: the tap may pick a star').toBe(false);
  });

  it('an open sheet takes the tap before a background star does', () => {
    const vp = read('src/components/OrreryViewport.tsx');
    const fold = vp.indexOf('if (foldPhoneSheetsForSkyTap()) return;');
    expect(fold).toBeGreaterThan(-1);
    expect(fold).toBeLessThan(vp.indexOf('propsRef.current.onSelectHygStar(pickedStar)'));
  });

  it('a phone modal panel fills its backdrop, which ends on the bottom row', () => {
    const css = read('src/index.css');
    const rule = css.slice(css.search(/@media \(max-width: 639px\), \(max-height: 499px\)[^{]*\{\n  \.hud-modal-backdrop/));
    const panel = block2(rule, '.hud-modal-panel {');
    expect(panel).toContain('height: 100% !important;');
    expect(panel).not.toContain('100dvh');
  });

  it('the bottom row is measured even though its dock mounts late', () => {
    let notify = () => {};
    let off = false;
    class Fake {
      constructor(fn: () => void) { notify = fn; }
      observe() {}
      disconnect() { off = true; }
    }
    let el: { id: string } | null = null;
    const found: unknown[] = [];
    observeWhenMounted(() => el, (e) => found.push(e), Fake, {});
    notify();
    expect(found).toEqual([]);
    el = { id: 'dock' };
    notify();
    expect(found).toEqual([el]);
    expect(off).toBe(true);
    expect(read('src/hooks/useHudBarMetrics.ts')).toContain('observeWhenMounted(');
  });

  it('galaxy and star-cluster labels stay out from under sheets', () => {
    const vp = read('src/components/OrreryViewport.tsx');
    const galaxy = vp.slice(vp.indexOf('declutterScreenLabels(galaxyDeclutterCandidates'));
    expect(galaxy.slice(0, galaxy.indexOf('});'))).toContain('keepOutRects: isPhoneViewportDims(cw, ch) ? cachedUiKeepOutRects : undefined,');
    expect(vp).toContain('isUnderPhoneSheet(sx, sy, cEl)');
  });

  it.each([
    ['SolarSystemNotesModal', 'ChemicalCompositionModal', 'notes'],
    ['LightCurveModal', 'TransitSnrOverlay', 'lightCurve'],
  ])('%s names itself as parent of %s, so opening it does not close both', (file, child, id) => {
    const text = fileOf(file);
    const provider = text.indexOf(`<PhoneSheetParents.Provider value={${id === 'notes' ? 'NOTES' : 'LIGHT_CURVE'}_SHEET}>`);
    expect(provider).toBeGreaterThan(-1);
    expect(text.indexOf(`<${child}`, provider)).toBeLessThan(text.indexOf('</PhoneSheetParents.Provider>', provider));
  });

  it('the Menu stops above the bottom row on a sideways phone too', () => {
    expect(read('src/App.tsx')).toContain("...(isPhone ? { maxHeight: PHONE_MENU_MAX_HEIGHT } : {}), ...menuSheet.style");
  });

  it('a name is measured again when a badge is added to it, so it cannot run off screen', () => {
    const cache = new WeakMap<HTMLElement, { width: number; height: number }>();
    const el = { offsetWidth: 60, offsetHeight: 20, textContent: 'Neptune' };
    const get = () => getCachedLabelDimensions(el as unknown as HTMLElement, cache, 80, 24).width;
    expect(get()).toBe(60);
    Object.assign(el, { offsetWidth: 120, textContent: 'Neptune-4.7 km/s' });
    expect(get()).toBe(120);
  });

  it('the top title names the spacecraft or belt asteroid the camera flew to', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('const phoneTitleTarget =\n                  showNasaCraftCard && activeNasaCraftAsset\n                    ? activeNasaCraftAsset.shortLabel\n                    : showBeltAsteroidCard\n                      ? selectedBeltAsteroid?.name\n                      : undefined;');
    expect(app).toContain('{phoneTitleTarget ?? currentEntry.label}');
  });

  describe('a tap beside a large world is a tap on the sky', () => {
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.updateMatrixWorld();
    // At distance 10 on a 400px screen, radius 1 is a disc about 43px out and radius 0.3 about 13px
    const world = (id: string, visualRadius: number) => ({ data: { id, visualRadius }, root: new THREE.Object3D(), moons: [] });
    const beside = (clientX: number, bodyId: string) =>
      isTapBesideLargeWorld({
        event: { clientX, clientY: 200 },
        domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }) as DOMRect },
        camera,
        builtPlanets: [world('mars', 1), world('pluto', 0.3)],
        builtStar: null,
        picked: { bodyId },
      });

    it('only when the tap is off the disc of a world that already looks large', () => {
      expect(beside(200, 'mars')).toBe(false); // on the planet
      expect(beside(250, 'mars')).toBe(false); // on its edge, within a finger
      expect(beside(275, 'mars')).toBe(true); // inside its wide invisible tap sphere, but sky
      expect(beside(230, 'pluto')).toBe(false); // a small world keeps its generous target
    });

    it('every world selection from a tap goes through that rule', () => {
      const viewport = read('src/components/OrreryViewport.tsx');
      const handler = viewport.slice(viewport.indexOf('const onPointerUp = (e: PointerEvent) => {'));
      const tapHandler = handler.slice(0, handler.indexOf('onSelectHygStar(pickedStar)'));
      expect(tapHandler.length).toBeLessThan(20000);
      expect(tapHandler).not.toContain('onSelectBody(');
      expect(tapHandler.match(/selectWorldFromTap\(/g)).toHaveLength(2);
      expect(viewport).toContain('selectWorldFromTap(e, { bodyId: draggedId })');
    });
  });

  it.each(ORIENTATIONS)('voice commands opened from the Menu are a sheet too, with ^ and X ($name)', ({ w, h }) => {
    phone(w, h);
    const html = renderToStaticMarkup(
      el(VoiceCommandControl, { variant: 'menu', initialOpen: true, onExecuteAction: noop })
    );
    const panel = html.slice(html.indexOf('aria-label="Voice Command Console"') - 400);
    expect(panel).toContain('aria-label="Fold card"');
    expect(panel).toContain('aria-label="Close voice console"');
    expect(panel).toContain(`bottom:${FOLDED_SHEET_BOTTOM}`);
    expect(panel).toContain('role="dialog"');
  });

  it('choosing a search result on a phone puts the search box and keyboard away', () => {
    expect(read('src/App.tsx')).toContain('handleSelectCelestialSearchItem(item);\n                        if (isPhone) setPhoneSearchOpen(false);');
  });
});

describe('prompt 38 rule 6: no keyboard until the box is tapped, and the box stays above it', () => {
  it('opening a sheet never focuses a text field', () => {
    expect(opensKeyboard({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(opensKeyboard({ tagName: 'INPUT', type: 'search' })).toBe(true);
    expect(opensKeyboard({ tagName: 'TEXTAREA' })).toBe(true);
    expect(opensKeyboard({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(opensKeyboard({ tagName: 'BUTTON' })).toBe(false);
    expect(read('src/components/DockMenuPanel.tsx')).toContain('opensKeyboard(');
    expect(read('src/App.tsx')).toContain('if (!phoneSearchOpen || isPhone) return;');
  });

  it('every shell lifts above the keyboard', () => {
    expect(computeKeyboardSheetStyle(932, { height: 540, offsetTop: 0 })?.bottom).toBe('392px');
    expect(read('src/components/DockMenuPanel.tsx')).toContain('watchKeyboard(');
    for (const file of ['HudBottomSheet.tsx', 'ui/ModalFrame.tsx']) {
      expect(read(`src/components/${file}`), file).toContain('usePhoneKeyboardStyle(');
    }
    expect(read('src/components/SheetFold.tsx')).toContain('usePhoneKeyboardStyle(active');
  });
});

describe('prompt 38 rules 7-9: labels, title and chips', () => {
  it('a label never runs off screen or sits across a sheet edge', () => {
    for (const { w, h } of ORIENTATIONS) {
      const sheet = { left: 0, top: h - 200, right: w, bottom: h - 44 };
      for (const x of [-30, 40, w - 40, w + 30]) {
        const placed = declutterScreenLabels(
          [{ id: 'body:mars', x, y: h - 195, width: 100, height: 22, priority: 500, distance: 1 }],
          { viewportWidth: w, viewportHeight: h, clampAllLabels: true, keepOutRects: [sheet] }
        ).get('body:mars')!;
        if (placed.visible && placed.box) {
          expect(placed.box.bottom <= sheet.top || placed.box.right <= sheet.left).toBe(true);
          expect(placed.box.left).toBeGreaterThanOrEqual(0);
          expect(placed.box.right).toBeLessThanOrEqual(w);
        }
      }
      expect(clampLabelX(w + 40, 100, w)).toBeLessThanOrEqual(w - 50);
    }
  });

  it('layer chips stay hidden on the opening screen', () => {
    for (const isUprightPhone of [true, false]) {
      expect(
        filterOpeningScreenBannerIds(['albedoMaps', 'tidalForces', 'resonances'], { isPhone: true, isUprightPhone, hasSelection: false, phasingRevealed: false })
      ).toEqual([]);
    }
  });

  it('the card sheet title is the panel it shows, and always has something to close', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('title={activePanel.label}');
    expect(app).toContain('onCloseActive={resolvedOnClose ?? closeSelectionCard}');
  });

  it('a new fold starts open next time', () => {
    const off = registerPhoneSheet({ id: 'events', keep: false, parents: [], fold: noop, close: noop });
    setSheetFolded('events', true);
    off();
    expect(isSheetFolded('events')).toBe(false);
  });
});

describe('prompt 38 rule 3: the sideways menu sheet no longer covers the bottom row', () => {
  it('open and folded both end on the row', () => {
    expect(sideSheetPlacement(false).bottom).toBe(FOLDED_SHEET_BOTTOM);
    expect(sideSheetPlacement(true).bottom).toBe(FOLDED_SHEET_BOTTOM);
  });
});
