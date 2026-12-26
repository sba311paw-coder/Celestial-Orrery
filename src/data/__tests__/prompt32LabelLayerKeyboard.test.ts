import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hideLabel, mutationsTouchKeepOut } from '../../utils/labelDeclutter';
import { computeKeyboardSheetStyle, watchKeyboard } from '../keyboardSheet';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('prompt 32 (1): names never show on an open card or sheet', () => {
  it('cards and sheets stack above the planet name layer', () => {
    const viewport = read('src/components/OrreryViewport.tsx');
    expect(viewport).toMatch(/ref=\{labelsLayerRef\}[\s\S]{0,120}absolute inset-0 overflow-hidden z-10 /);
    expect(read('src/components/StarDetailsCard.tsx')).toContain(' z-30 ');
    expect(read('src/components/DockMenuPanel.tsx')).toContain('bottom-0 z-[91]');
  });

  it('a hidden name on phone goes at once, with no fade', () => {
    const el = { style: { opacity: '1', transition: '' } };
    hideLabel(el, true);
    expect(el.style).toEqual({ opacity: '0', transition: 'none' });
  });

  it('desktop keeps the fade', () => {
    const el = { style: { opacity: '1', transition: '' } };
    hideLabel(el, false);
    expect(el.style).toEqual({ opacity: '0', transition: '' });
  });

  it('the viewport uses it, restores the fade on show, and re-measures when a card opens', () => {
    const viewport = read('src/components/OrreryViewport.tsx');
    expect(viewport).toContain('hideLabel(target.el, isPhoneViewportDims(cw, ch))');
    expect(viewport).toContain("target.el.style.transition = ''");
    expect(viewport).toContain('mutationsTouchKeepOut(records, KEEPOUT_SELECTOR)');
    expect(viewport).toContain('keepOutObserver?.disconnect()');
  });

  it('spots a keep-out being added, but ignores ordinary text updates', () => {
    const card = { nodeType: 1, matches: () => true, querySelector: () => null };
    const wrapper = { nodeType: 1, matches: () => false, querySelector: () => card };
    const text = { nodeType: 3 };
    const rec = (added: unknown[], removed: unknown[] = []) =>
      [{ addedNodes: added, removedNodes: removed }] as unknown as MutationRecord[];
    expect(mutationsTouchKeepOut(rec([card]), 'x')).toBe(true);
    expect(mutationsTouchKeepOut(rec([], [wrapper]), 'x')).toBe(true);
    expect(mutationsTouchKeepOut(rec([text]), 'x')).toBe(false);
  });

  it('the phone Menu and search results are keep-outs too', () => {
    const app = read('src/App.tsx');
    const tagWith = (marker: string) => {
      const at = app.indexOf(marker);
      return app.slice(at, app.indexOf('className=', at));
    };
    const keepOut = "data-label-keepout={isPhone ? 'true' : undefined}";
    expect(tagWith('ref={toolsMenuRef}')).toContain(keepOut);
    expect(tagWith('ref={searchDropdownRef}')).toContain(keepOut);
  });
});

describe('prompt 32 (2): phone sheets sit above the keyboard', () => {
  it('lifts the sheet by the covered height and limits it to the visible area', () => {
    expect(computeKeyboardSheetStyle(932, { height: 540, offsetTop: 0 })).toEqual({
      bottom: '392px',
      maxHeight: '480px',
      paddingBottom: '0px',
    });
  });

  it('allows for iOS panning the page up', () => {
    expect(computeKeyboardSheetStyle(932, { height: 540, offsetTop: 100 })?.bottom).toBe('292px');
  });

  it('does nothing with no keyboard or no visualViewport', () => {
    expect(computeKeyboardSheetStyle(932, { height: 932, offsetTop: 0 })).toBeUndefined();
    expect(computeKeyboardSheetStyle(932, null)).toBeUndefined();
  });

  it('follows the keyboard opening and closing, then unsubscribes', () => {
    const listeners = new Map<string, () => void>();
    const vv = {
      height: 932,
      offsetTop: 0,
      addEventListener: (t: string, fn: () => void) => void listeners.set(t, fn),
      removeEventListener: (t: string) => void listeners.delete(t),
    };
    const seen: (string | undefined)[] = [];
    const stop = watchKeyboard({ innerHeight: 932, visualViewport: vv }, (s) =>
      seen.push(s?.bottom as string | undefined)
    );
    vv.height = 540;
    listeners.get('resize')!();
    vv.height = 932;
    listeners.get('resize')!();
    expect(seen).toEqual([undefined, '392px', undefined]);
    stop();
    expect(listeners.size).toBe(0);
  });

  it('the dock sheet applies it on phone only', () => {
    const panel = read('src/components/DockMenuPanel.tsx');
    expect(panel).toContain('if (!open || !isMobileSheet) return;');
    expect(panel).toContain('...keyboardStyle');
  });
});
