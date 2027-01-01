import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, type PluginOption } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import viteConfig from '../../../vite.config';
import {
  WALKTHROUGH_SEEN_KEY,
  getWalkthroughSteps,
  hasSeenWalkthrough,
  markWalkthroughSeen,
  loadOrFallBack,
  menuButtonName,
  whenBootLoaderHidden,
} from '../walkthrough';
import { IDLE_PREFETCH_LOADERS } from '../../utils/idlePrefetch';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('walkthrough seen key', () => {
  it('is orrery.walkthroughSeen.v1 and is unset on a first visit', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    expect(WALKTHROUGH_SEEN_KEY).toBe('orrery.walkthroughSeen.v1');
    expect(hasSeenWalkthrough(storage)).toBe(false);
    markWalkthroughSeen(storage);
    expect(hasSeenWalkthrough(storage)).toBe(true);
    expect(data.has('orrery.walkthroughSeen.v1')).toBe(true);
  });

  it('does not throw when storage is blocked', () => {
    const blocked = {
      getItem: (): string => {
        throw new Error('SecurityError');
      },
      setItem: (): void => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(hasSeenWalkthrough(blocked)).toBe(false);
    expect(() => markWalkthroughSeen(blocked)).not.toThrow();
    // No window at all, as here under Node.
    expect(hasSeenWalkthrough()).toBe(false);
    expect(() => markWalkthroughSeen()).not.toThrow();
  });
});

describe('walkthrough steps', () => {
  const text = (phone: boolean) => getWalkthroughSteps(phone).map((s) => `${s.title} ${s.body}`);

  it('are five, naming the buttons each layout really shows', () => {
    const phone = text(true);
    const wide = text(false);
    expect(phone).toHaveLength(5);
    expect(wide).toHaveLength(5);
    for (const name of ['Pause', 'clock button', 'Go to', 'Events', 'More']) expect(phone[2]).toContain(name);
    // On wide screens the bottom controls start folded behind "Show Controls".
    for (const name of ['Show Controls', 'Pause', 'Time', 'Go to', 'View', 'Layers']) expect(wide[2]).toContain(name);
    for (const name of ['Menu', 'Voice', 'Screenshot', 'Share', 'Help & Support']) expect(phone[3]).toContain(name);
    for (const name of ['Tools', 'Voice', 'Screenshot', 'Share', 'Help & Support']) expect(wide[3]).toContain(name);
    expect(phone[4]).toContain('Menu > Replay walkthrough');
    expect(wide[4]).toContain('Tools > Replay walkthrough');
    expect([menuButtonName(true), menuButtonName(false)]).toEqual(['Menu', 'Tools']);
  });
});

describe('waiting for the boot loader', () => {
  function fakeDoc(loader: { classes: Set<string>; state: string | null } | null) {
    let notify = () => {};
    const win = {
      MutationObserver: class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe() {}
        disconnect() {
          notify = () => {};
        }
      },
    };
    const doc = {
      defaultView: win,
      documentElement: {},
      getElementById: () =>
        loader && {
          classList: { contains: (c: string) => loader.classes.has(c) },
          getAttribute: () => loader.state,
        },
    } as unknown as Document;
    return { doc, mutate: () => notify() };
  }

  it('calls back once, only after the loader hides', () => {
    const loader = { classes: new Set<string>(), state: null };
    const { doc, mutate } = fakeDoc(loader);
    let calls = 0;
    whenBootLoaderHidden(doc, () => calls++);
    mutate();
    expect(calls).toBe(0);
    loader.classes.add('is-hidden');
    mutate();
    mutate();
    expect(calls).toBe(1);
  });

  it('stays quiet when the start-up failed', () => {
    const { doc, mutate } = fakeDoc({ classes: new Set(['is-hidden']), state: 'error' });
    let calls = 0;
    whenBootLoaderHidden(doc, () => calls++);
    mutate();
    expect(calls).toBe(0);
  });

  it('calls back at once when the loader is already gone', () => {
    let calls = 0;
    whenBootLoaderHidden(fakeDoc(null).doc, () => calls++);
    expect(calls).toBe(1);
  });
});

describe('user guide page', () => {
  const page = (): string => read('public/guide.html').replace(/\s+/g, ' ');

  it('has every section', () => {
    const headings = [...page().matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1]);
    expect(headings).toEqual([
      'What it is',
      'Getting started',
      'Moving around',
      'Go to a planet and its card',
      'Land on a world',
      'Search',
      'Events',
      'Other star systems',
      'Voice',
      'Screenshot and Share',
      'Save a PDF report',
      'Sideways phone and bigger screens',
      'Leaving and coming back',
      'If something looks out of date',
      'Help &amp; Support and Privacy',
    ]);
  });

  it('loads nothing from elsewhere and links out only by email', () => {
    expect(page()).not.toMatch(/<script\b|<link\b|<img\b|<iframe\b|@import|url\(|https?:\/\//i);
    const links = [...page().matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    expect(links.sort()).toEqual(['/', 'mailto:sba311paw@gmail.com']);
  });

  it('uses the labels the app uses', () => {
    for (const label of [
      'Pause', 'Play', 'Daily', '1 d/s', 'Real time (1×)', 'Reset to today', 'Land on Mars',
      'Skip to surface', 'Back to orbit', 'Search worlds, Hubble…', 'Next event', 'TRAPPIST-1',
      'Solar System', 'Go to Saturn', 'Export &amp; Reference', 'Download PDF Data Report',
      'Replay walkthrough', 'User guide',
    ]) expect(page(), label).toContain(label);
  });
});

describe('Menu rows', () => {
  const app = () => read('src/App.tsx');

  it('are buttons, so the app never sends them to the website', () => {
    for (const label of ['Replay walkthrough', 'User guide']) {
      const at = app().indexOf(`<span>${label}</span>`);
      expect(at, label).toBeGreaterThan(0);
      const row = app().slice(app().lastIndexOf('<button', at), at);
      expect(row).toContain('role="menuitem"');
      expect(row).toContain('hud-touch-target');
      expect(row).not.toContain('href=');
    }
  });

  it('load both new components only when needed', () => {
    for (const name of ['FirstVisitWalkthrough', 'GuideViewer']) {
      expect(app()).toContain(`import('./components/${name}')`);
      expect(app()).not.toMatch(new RegExp(`import [^;(]*from '\\./components/${name}'`));
    }
  });
});

describe('built app holds the guide offline', () => {
  let outDir = '';

  beforeAll(async () => {
    outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orrery-guide-'));
    const config = viteConfig({ command: 'build', mode: 'production' });
    // copy-unbundled-src-assets writes to dist/ directly; the guide does not need it.
    const plugins = (config.plugins ?? []).flat().filter(
      (plugin: PluginOption) => (plugin as { name?: string } | null)?.name !== 'copy-unbundled-src-assets'
    );
    await build({
      ...config,
      plugins,
      root: ROOT,
      configFile: false,
      logLevel: 'silent',
      build: { ...config.build, outDir, emptyOutDir: true },
    });
  }, 120_000);

  afterAll(() => {
    if (outDir) fs.rmSync(outDir, { recursive: true, force: true });
  });

  const precached = (): string[] => {
    const sw = fs.readFileSync(path.join(outDir, 'sw.js'), 'utf8');
    return JSON.parse(sw.match(/const PRECACHE_URLS = (\[[\s\S]*?\]);/)![1]);
  };

  it('ships guide.html', () => {
    expect(fs.existsSync(path.join(outDir, 'guide.html'))).toBe(true);
  });

  it('precaches the guide', () => {
    expect(precached()).toContain('/guide.html');
  });

  // The precache holds no JavaScript, so the viewer and walkthrough are fetched ahead instead.
  it('fetches the guide viewer and walkthrough ahead of time', () => {
    const keys = IDLE_PREFETCH_LOADERS.map((loader) => loader.key);
    expect(keys).toContain('menu-guide');
    expect(keys).toContain('menu-walkthrough');
  });
});

describe('service worker cache name', () => {
  const cacheNameFor = (guide: string): string => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orrery-stamp-'));
    try {
      fs.mkdirSync(path.join(root, 'dist'));
      fs.writeFileSync(path.join(root, 'dist', 'sw.js'), read('public/sw.js'));
      fs.writeFileSync(path.join(root, 'dist', 'guide.html'), guide);
      const plugin = (viteConfig({ command: 'build', mode: 'production' }).plugins ?? [])
        .flat()
        .find((p) => (p as { name?: string } | null)?.name === 'stamp-pwa-service-worker') as unknown as {
        configResolved: (c: { root: string; build: { outDir: string } }) => void;
        closeBundle: () => void;
      };
      plugin.configResolved({ root, build: { outDir: 'dist' } });
      plugin.closeBundle();
      return fs.readFileSync(path.join(root, 'dist', 'sw.js'), 'utf8').match(/celestial-orrery-v1-\w{10}/)![0];
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  };

  it('changes when only the guide changes, so installed copies update', () => {
    expect(cacheNameFor('<p>old</p>')).not.toBe(cacheNameFor('<p>new</p>'));
  });
});

describe('a screen whose code cannot be fetched', () => {
  const fallback = { default: () => null };

  it('shows the fallback instead of crashing the app', async () => {
    expect(await loadOrFallBack(() => Promise.reject(new Error('offline')), fallback)).toBe(fallback);
  });

  it('passes the real screen through', async () => {
    const real = { default: () => null };
    expect(await loadOrFallBack(() => Promise.resolve(real), fallback)).toBe(real);
  });
});

describe('service worker offline', () => {
  // The website's host answers /guide.html with a redirect to /guide, so the cached copy is marked
  // redirected, and a browser refuses such a response for a page load.
  async function loadOffline(pathname: string) {
    const stored = new Response('<h1>guide</h1>', { headers: { 'content-type': 'text/html' } });
    Object.defineProperty(stored, 'redirected', { value: true });
    const listeners: Record<string, (event: unknown) => void> = {};
    const self = {
      location: { origin: 'https://example.test' },
      addEventListener: (type: string, cb: (event: unknown) => void) => (listeners[type] = cb),
    };
    const caches = {
      match: async (key: string | { url: string }) =>
        (typeof key === 'string' ? key : new URL(key.url).pathname) === '/guide.html' ? stored : undefined,
    };
    const offline = async () => {
      throw new Error('offline');
    };
    new Function('self', 'caches', 'fetch', read('public/sw.js'))(self, caches, offline);
    let answer!: Promise<Response>;
    listeners.fetch({
      request: { method: 'GET', mode: 'navigate', url: `https://example.test${pathname}` },
      respondWith: (r: Promise<Response>) => (answer = r),
    });
    return answer;
  }

  it.each(['/guide.html', '/guide'])('serves a usable cached guide for %s', async (pathname) => {
    const response = await loadOffline(pathname);
    expect(response.redirected).toBe(false);
    expect(await response.text()).toContain('guide');
  });
});
