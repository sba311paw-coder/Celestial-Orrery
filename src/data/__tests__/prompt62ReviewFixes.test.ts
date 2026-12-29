import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  LAST_VIEW_KEY,
  consumeCrashRestore,
  markRunning,
  saveLastView,
  wasSentToDefaultView,
  type KeyValueStore,
} from '../../native/crashRecovery';
import { RENDER_PAUSE_EVENT, isRenderPaused, setRenderPaused } from '../../native/renderPause';
import { reloadView } from '../../native/viewRestart';
import { RECOVERED_MESSAGE, RecoveredNotice, ViewStoppedCard } from '../../components/ViewRecovery';
import { currentSolarSimDays } from '../solarNow';
import { parseSharedViewParams } from '../shareView';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');
const J2000_MS = Date.UTC(2000, 0, 1, 12);

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('opening date', () => {
  it('is the device clock at launch', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-03-15T18:30:00Z'));
    const opened = new Date(J2000_MS + currentSolarSimDays() * 86400000);
    vi.useRealTimers();
    expect(opened.toISOString()).toBe('2027-03-15T18:30:00.000Z');
  });

  it('is used by the app and the 3D view instead of a fixed day', () => {
    for (const file of ['src/App.tsx', 'src/components/OrreryViewport.tsx']) {
      expect(read(file)).not.toContain('9836');
      expect(read(file)).toContain('currentSolarSimDays()');
    }
    expect(read('src/App.tsx')).toContain('useRef<number>(currentSolarSimDays())');
  });

  it('gives way to the date in a shared link', () => {
    const parsed = parseSharedViewParams('?system=solar&epoch=1234.50');
    expect(parsed.kind === 'system' && parsed.orbitPath?.simDays).toBe(1234.5);
    expect(read('src/App.tsx')).toContain('simDaysRef.current = orbitOverlay.simDays;');
  });
});

describe('crash recovery never loops', () => {
  const jupiter = '?system=solar&body=jupiter&epoch=9900.00';
  const link = (query: string) => `https://x.test/${query}`;

  /** A run in front with this view saved, then cut off by iOS. */
  function cutOffOn(store: KeyValueStore, query: string) {
    markRunning(store, true);
    saveLastView(store, link(query));
  }

  it('opens the default view when the reopened view crashes again in the same launch', () => {
    const store = memoryStore();
    const session = memoryStore();
    cutOffOn(store, jupiter);
    expect(consumeCrashRestore(store, '', session, 0)).toBe(jupiter);
    expect(wasSentToDefaultView()).toBe(false);
    // Much later, same launch; the date in the view has moved on.
    cutOffOn(store, '?system=solar&body=jupiter&epoch=9950.00');
    expect(consumeCrashRestore(store, jupiter, session, 3_600_000)).toBe('');
    expect(wasSentToDefaultView()).toBe(true);
  });

  it('does the same within 60 seconds of a new launch', () => {
    const store = memoryStore();
    cutOffOn(store, jupiter);
    consumeCrashRestore(store, '', memoryStore(), 1000);
    expect(consumeCrashRestore(store, '', memoryStore(), 61_000)).toBe('');
  });

  it('reopens it again in a new launch after 60 seconds', () => {
    const store = memoryStore();
    cutOffOn(store, jupiter);
    consumeCrashRestore(store, '', memoryStore(), 1000);
    expect(consumeCrashRestore(store, '', memoryStore(), 61_001)).toBe(jupiter);
  });

  it('never reopens the crashing view a third time after two crashes in a row', () => {
    const store = memoryStore();
    const session = memoryStore();
    cutOffOn(store, jupiter);
    const first = consumeCrashRestore(store, '', session, 0);
    const second = consumeCrashRestore(store, first!, session, 1000);
    expect(second).toBe('');
    expect(store.getItem(LAST_VIEW_KEY)).toBe('');
    // A third crash before anything new was saved.
    expect(consumeCrashRestore(store, second!, session, 2000)).toBeNull();
    expect(wasSentToDefaultView()).toBe(false);
  });

  it('reopens the view the user had moved to, not the old one left in the address', () => {
    const store = memoryStore();
    const session = memoryStore();
    cutOffOn(store, jupiter);
    consumeCrashRestore(store, '', session, 0);
    cutOffOn(store, '?system=solar&body=mars');
    expect(consumeCrashRestore(store, jupiter, session, 1000)).toBe('?system=solar&body=mars');
  });

  it('is wired into launch, with one short line on screen', () => {
    const main = read('src/main.tsx');
    expect(main).toContain('window.sessionStorage');
    expect(main).toContain('if (restore !== null)');
    expect(RECOVERED_MESSAGE).toBe('That view had a problem, so we opened the Solar System.');
    const html = renderToStaticMarkup(React.createElement(RecoveredNotice, { onClose: () => {} }));
    expect(html).toContain(RECOVERED_MESSAGE);
    expect(read('src/App.tsx')).toContain('<RecoveredNotice');
  });
});

describe('Reload view', () => {
  it('shows a button at least 44 px tall that does not block the rest of the app', () => {
    const html = renderToStaticMarkup(React.createElement(ViewStoppedCard, { onReload: () => {} }));
    expect(html).toContain('Reload view');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('pointer-events-none');
  });

  it('announces a pause so the view watcher hears it', () => {
    const seen: string[] = [];
    const win = { dispatchEvent: (e: Event) => (seen.push(e.type), true) };
    setRenderPaused(true, win);
    expect(seen).toEqual([RENDER_PAUSE_EVENT]);
    setRenderPaused(false, win);
  });

  function deps(gl: unknown) {
    const doc = { createElement: () => ({ getContext: () => gl }) } as unknown as Document;
    return { doc, win: { dispatchEvent: () => true }, remount: vi.fn(), reloadPage: vi.fn() };
  }

  it('restarts the 3D view and lifts the pause', () => {
    const d = deps({ getExtension: () => null });
    setRenderPaused(true, d.win);
    reloadView(d);
    expect(isRenderPaused()).toBe(false);
    expect(d.remount).toHaveBeenCalledTimes(1);
    expect(d.reloadPage).not.toHaveBeenCalled();
  });

  it('reloads the page when a new 3D context cannot be made', () => {
    const d = deps(null);
    reloadView(d);
    expect(d.reloadPage).toHaveBeenCalledTimes(1);
    expect(d.remount).not.toHaveBeenCalled();
  });

  it('is wired to the lost-context and stalled states', () => {
    const vp = read('src/components/OrreryViewport.tsx');
    expect(vp).toContain('{showsStoppedCard(viewState, contextLost) && (');
    expect(vp).toContain('watchViewReturn({');
    expect(vp).toContain('restartView: () => onReloadViewRef.current?.()');
    expect(vp).toContain('loopPasses += 1;');
    // A lost canvas can turn white, so it is covered with the app's dark colour.
    expect(vp).toContain('{contextLost && <div className="pointer-events-none absolute inset-0 bg-[#05070d]" />}');
    expect(read('src/App.tsx')).toContain('key={viewportKey}');
  });
});
