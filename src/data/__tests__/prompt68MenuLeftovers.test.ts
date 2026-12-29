// Prompt 68: iPhone leftovers - drawing after the Menu, one row style, no key hints, last row, status bar.
// Source checks for layout: these tests cannot see a real screen, so the iPhone hand check still matters.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addCoveredMs, menuCoversView, shouldDrawFrame } from '../../three/menuFrameRate';
import { REAL_TIME_DAYS_PER_SEC } from '../orbitSpeedPresets';
import { resumedSimDays } from '../simDate';

const read = (file: string) => readFileSync(file, 'utf8');
const app = read('src/App.tsx');
const css = read('src/index.css');

/** The phone Menu's JSX, from its opening tag to the matching closing tag. */
const menu = (() => {
  const lines = app.split('\n');
  const at = lines.findIndex((l) => l.includes('ref={toolsMenuRef}')) - 1;
  const pad = lines[at].match(/^\s*/)![0];
  const end = lines.findIndex((l, i) => i > at && l === `${pad}</div>`);
  return lines.slice(at, end + 1).join('\n');
})();

const block = (from: string) => {
  const at = css.indexOf(from);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};
const PHONE_MENU = "[data-testid='phone-merged-menu']";

/** An open phone Menu that is on screen: the only state that covers the view. */
const onScreen = { isPhone: true, open: true, mounted: true, sheetFolded: false, controlsFolded: false };

describe('(a) the 3D view draws again once the Menu is gone', () => {
  it('counts as covered only while the Menu is open, mounted and visible', () => {
    expect(menuCoversView(onScreen)).toBe(true);
    for (const gone of [
      { open: false }, // X, a row, the Menu button, Escape, zen mode
      { mounted: false }, // surface walk takes the whole header away
      { sheetFolded: true }, // folded by its arrow or a tap on the sky
      { controlsFolded: true }, // the top row is hidden, Menu and all
      { isPhone: false },
    ]) {
      expect(menuCoversView({ ...onScreen, ...gone }), JSON.stringify(gone)).toBe(false);
    }
  });

  it('after X, draws resume and the Real time clock catches up, also when the phone turned meanwhile', () => {
    let lastDrawMs = 0;
    let coveredMs = 0;
    let simDays = 100;
    let draws = 0;
    const frame = (nowMs: number, covered: boolean) => {
      if (!shouldDrawFrame(nowMs, lastDrawMs, covered)) {
        coveredMs = addCoveredMs(coveredMs, 100);
        return;
      }
      lastDrawMs = nowMs;
      draws++;
      if (coveredMs > 0 && !covered) {
        simDays = resumedSimDays(simDays, coveredMs, REAL_TIME_DAYS_PER_SEC, true);
        coveredMs = 0;
      }
    };
    for (let i = 1; i <= 10; i++) frame(i * 100, true);
    lastDrawMs = -Infinity; // turning the phone clears the canvas
    frame(1100, true);
    frame(1200, true);
    expect(draws).toBe(1);
    frame(1300, menuCoversView({ ...onScreen, open: false }));
    frame(1400, false);
    expect(draws).toBe(3);
    expect(coveredMs).toBe(0);
    expect((simDays - 100) * 86_400_000).toBeCloseTo(1100, 0);
  });

  it('is wired to the Menu that is really on screen, and X closes it', () => {
    expect(app).toContain('setMenuMounted(toolsMenuRef.current !== null)');
    expect(app).toMatch(
      /menuCoversView=\{menuCoversView\(\{\s*isPhone,\s*open: toolsMenuOpen && !zenMode,\s*mounted: menuMounted,\s*sheetFolded: menuSheet\.folded,\s*controlsFolded,/
    );
    expect(menu).toMatch(/onClick=\{\(\) => setToolsMenuOpen\(false\)\}\s*aria-label="Close Menu"/);
  });
});

describe('(b) one look for every phone Menu row and section label', () => {
  it('draws every row, the Epoch row too, as a raised box that open states can still colour', () => {
    const layer = css.slice(css.indexOf('/* Prompt 68: one row style'));
    expect(layer).toMatch(/^[^{]*@layer components \{/);
    const rows = block(`${PHONE_MENU} [role^='menuitem'],`);
    expect(rows).toContain(`${PHONE_MENU} label[for='epoch-date-picker']`);
    expect(rows).toContain('border: 1px solid var(--color-slate-800);');
    expect(rows).toContain('background-color: color-mix(in oklab, var(--color-slate-900) 70%, transparent);');
    expect(rows).toContain('min-height: 44px;');
  });

  it('has no darker section behind some rows', () => {
    expect(block(`${PHONE_MENU} > div:not([data-sheet-header])`)).toContain('background-color: transparent;');
  });

  it('styles every section label the same way', () => {
    expect(menu.match(/className="hud-menu-label"/g)).toHaveLength(3);
    for (const label of ['Systems', 'Analysis &amp; Visualizations', 'Export &amp; Reference']) {
      expect(menu).toMatch(new RegExp(`className="hud-menu-label">\\s*${label}\\s*</div>`));
    }
    expect(css).toContain('.hud-menu-label {');
  });
});

describe('(c) no key hint on touch or in the app', () => {
  it('shows a key beside a Menu row only through showKeyHints()', () => {
    const hints = menu
      .split('\n')
      .filter((l) => /text-caption-2[^>]*>(?:Shift\+)?[A-Z0-9=/?\\\[\]]<\/span>/.test(l));
    expect(hints.length).toBeGreaterThan(5);
    // "?" sits in the Keyboard Shortcuts row, which is itself only shown with key hints
    for (const line of hints.filter((l) => !l.includes('>?</span>'))) {
      expect(line.trim()).toMatch(/^\{showKeyHints\(\) &&/);
    }
  });
});

describe('(d) the last row scrolls clear of the panel edge', () => {
  it('pads the end of the list, past the home indicator', () => {
    expect(block(`${PHONE_MENU} {`)).toContain('padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 0.75rem);');
  });
});

describe('(e) the status bar stays put in the iOS app', () => {
  it('never lets the page or main scroll', () => {
    expect(block('html.native-app,\nhtml.native-app body')).toContain('overflow: hidden;');
    expect(css.split('}\nhtml.native-app body {')[1]?.split('}')[0]).toMatch(/position: fixed;\s*inset: 0;/);
    expect(block('html.native-app main')).toContain('overflow: clip;');
  });

  it('keeps the top row below the status bar and does not hide the bar', () => {
    expect(read('index.html')).toContain('viewport-fit=cover');
    expect(app).toContain('pt-[env(safe-area-inset-top)]');
    expect(read('ios/App/App/Info.plist')).not.toContain('UIStatusBarHidden');
  });
});
