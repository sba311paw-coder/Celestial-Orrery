// Prompt 67: no blank rows while swiping the phone Menu (iOS app and touch phones).
// Source checks: these tests cannot see a real screen, so the iPhone hand check still matters.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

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
const menuClass = menu.match(/className=\{`(absolute right-0 top-full[^`]*)`\}/)![1];

/** The block of rules for touch screens that belongs to the Menu. */
const touch = css.match(/\/\* Prompt 67[^]*?@media \(pointer: coarse\) \{\n([^]*?)\n\}\n/)?.[1] ?? '';
const rule = (selector: string) => {
  const at = touch.indexOf(`${selector} {`);
  return at < 0 ? '' : touch.slice(at, touch.indexOf('}', at));
};

describe('the Menu panel on the iOS app and touch phones', () => {
  it('is solid, with no see-through blur', () => {
    const panel = rule('.hud-menu-scroll.hud-popover-enter');
    expect(panel).toContain('background-color: #0a0f1c;');
    expect(panel).toContain(' backdrop-filter: none;');
    expect(panel).toContain('-webkit-backdrop-filter: none;');
    expect(menu).not.toMatch(/backdrop-|glass-/);
  });

  it('fades in without moving, so the list is never on a transform layer', () => {
    expect(rule('.hud-menu-scroll.hud-popover-enter')).toContain('animation: hud-sheet-fade-in 175ms ease-out backwards;');
    const fade = css.slice(css.indexOf('@keyframes hud-sheet-fade-in'), css.indexOf('.hud-sheet-enter {'));
    expect(fade).not.toContain('transform');
    expect(menuClass).not.toMatch(/(^|\s)(transform|translate-|scale-|rotate-|will-change)/);
  });

  it('has no parent held on a transform or will-change layer (the top header)', () => {
    const header = app.slice(app.indexOf('<header'), app.indexOf('ref={toolsMenuRef}'));
    expect(header).toContain('hud-mount-top');
    expect(header).toContain('controls-fold-row-top');
    expect(rule('header.hud-mount-top')).toContain('animation-fill-mode: backwards;');
    expect(rule('header.controls-fold-row-top')).toContain('will-change: auto;');
  });

  it('never hides or delays offscreen rows', () => {
    expect(css).not.toContain('content-visibility');
    expect(menu).not.toMatch(/content-visibility|contentVisibility|contain-|IntersectionObserver/);
    const rows = [...new Set([...menu.matchAll(/<([A-Z]\w+)/g)].map((m) => m[1]))];
    expect(rows).toContain('SoundscapeControl');
    expect(rows.filter((name) => new RegExp(`const ${name} = lazy\\(`).test(app))).toEqual([]);
  });

  it('has exactly one scrolling element, which keeps the swipe to itself', () => {
    expect(menuClass).toContain('overflow-y-auto');
    expect(menuClass).toContain('overscroll-contain');
    expect(menu.match(/overflow-(y-)?(auto|scroll)/g)).toHaveLength(1);
    // The voice examples list inside the Menu scrolls on its own elsewhere
    const inner = rule('.hud-menu-scroll .overflow-y-auto');
    expect(inner).toContain('overflow-y: visible;');
    expect(inner).toContain('max-height: none;');
  });
});

describe('sheet gestures leave swipes on the list alone', () => {
  it('neither sheet shell listens to touch moves', () => {
    for (const file of ['src/components/SheetFold.tsx', 'src/components/DockMenuPanel.tsx']) {
      expect(read(file)).not.toMatch(/onTouch|'touchmove'/);
    }
    expect(menu.slice(0, menu.indexOf('PhoneSheetParents'))).not.toMatch(/onTouch|onPointer/);
    expect(read('src/components/SheetFold.tsx')).not.toContain('onPointerMove');
  });

  it('only the grab handle drags a dock sheet', () => {
    const panel = read('src/components/DockMenuPanel.tsx');
    const handle = panel.slice(panel.indexOf('enableSheetDrag ? (\n            <button'), panel.indexOf('</button>'));
    expect(panel.match(/onPointerMove=/g)).toHaveLength(1);
    expect(handle).toContain('onPointerMove=');
  });
});
