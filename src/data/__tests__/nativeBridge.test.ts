import { describe, expect, it, vi } from 'vitest';
import {
  initNativeBridge,
  PUBLIC_SITE_URL,
  toPublicShareUrl,
  type NativeBridgeDeps,
} from '../../native/nativeBridge';

class FakeElement {
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  style: Record<string, string> = {};
  attributes: Record<string, string> = {};
  listeners: Record<string, Array<(e?: unknown) => void>> = {};
  textContent = '';
  type = '';
  id = '';
  href = '';
  classes = new Set<string>();
  classList = { contains: (c: string) => this.classes.has(c) };
  constructor(public tag: string) {}
  setAttribute(k: string, v: string) { this.attributes[k] = v; }
  getAttribute(k: string) { return this.attributes[k] ?? null; }
  addEventListener(t: string, fn: (e?: unknown) => void) { (this.listeners[t] ??= []).push(fn); }
  append(...kids: FakeElement[]) { for (const k of kids) { k.parent = this; this.children.push(k); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  emit(t: string, e?: unknown) { for (const fn of this.listeners[t] ?? []) fn(e); }
  all(): FakeElement[] { return this.children.flatMap((c) => [c, ...c.all()]); }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(options: { connected?: boolean; bootLoader?: boolean } = {}) {
  const { connected = true, bootLoader = false } = options;
  const body = new FakeElement('body');
  const boot = new FakeElement('div');
  boot.id = 'boot-loader';
  if (bootLoader) body.append(boot);
  const docListeners = new FakeElement('document');
  const winListeners = new FakeElement('window');
  let mutate = () => {};
  const network = { connected };
  class FakeImage extends FakeElement {
    private value = '';
    get src() { return this.value; }
    set src(v: string) { this.value = v; }
  }
  Object.defineProperty(FakeImage.prototype, 'src', {
    configurable: true,
    enumerable: true,
    get(this: { value?: string }) { return this.value; },
    set(this: { value?: string }, v: string) { this.value = v; },
  });
  const originalFetch = vi.fn(async (_input: unknown) => {
    if (!network.connected) throw new TypeError('Load failed');
    return { ok: true };
  });
  const win = {
    fetch: originalFetch as unknown,
    location: { href: 'capacitor://localhost/', replace: vi.fn() },
    dispatchEvent: () => true,
    addEventListener: (t: string, fn: (e?: unknown) => void) => winListeners.addEventListener(t, fn),
    HTMLImageElement: FakeImage,
    MutationObserver: class {
      constructor(cb: () => void) { mutate = cb; }
      observe() {}
      disconnect() { mutate = () => {}; }
    },
  } as unknown as Window & typeof globalThis;
  const doc = {
    body,
    documentElement: body,
    createElement: (tag: string) => new FakeElement(tag),
    getElementById: (id: string) => body.all().find((c) => c.id === id) ?? null,
    addEventListener: (t: string, fn: (e?: unknown) => void) => docListeners.addEventListener(t, fn),
  } as unknown as Document;
  const plugins = {
    haptics: { impact: vi.fn(async () => {}) },
    share: { share: vi.fn(async () => ({})) },
    splash: { hide: vi.fn(async () => {}) },
    statusBar: { setStyle: vi.fn(async () => {}) },
    network: { getStatus: vi.fn(async () => ({ connected: network.connected })) },
    browser: { open: vi.fn(async () => {}) },
  };
  const deps = { win, doc, ...plugins } as unknown as NativeBridgeDeps;
  const button = (label: string) =>
    body.all().find((c) => c.tag === 'button' && c.textContent === label);
  const offline = () => body.all().find((c) => c.attributes.role === 'alert');
  const view = (detail: object) => winListeners.emit('orrery:view', { detail });
  return {
    deps, win, body, boot, plugins, network, originalFetch, button, offline, view,
    docListeners, FakeImage, mutate: () => mutate(),
  };
}

describe('toPublicShareUrl', () => {
  it('moves the current view from the app origin to the public website', () => {
    expect(toPublicShareUrl('capacitor://localhost/?system=solar&body=mars')).toBe(
      PUBLIC_SITE_URL + '/?system=solar&body=mars'
    );
  });
});

describe('initNativeBridge', () => {
  it('sets a light-content status bar', () => {
    const t = setup();
    initNativeBridge(t.deps);
    expect(t.plugins.statusBar.setStyle).toHaveBeenCalledWith({ style: 'DARK' });
  });

  it('hides the splash only once the boot loader reports the first frame', () => {
    const t = setup({ bootLoader: true });
    initNativeBridge(t.deps);
    t.mutate();
    expect(t.plugins.splash.hide).not.toHaveBeenCalled();
    t.boot.classes.add('is-hidden');
    t.mutate();
    t.mutate();
    expect(t.plugins.splash.hide).toHaveBeenCalledTimes(1);
  });

  it('hides the splash at once when the first frame was already drawn', () => {
    const t = setup();
    initNativeBridge(t.deps);
    expect(t.plugins.splash.hide).toHaveBeenCalledTimes(1);
  });

  it('taps haptics when a planet or craft is newly selected, not on load or deselect', () => {
    const t = setup();
    initNativeBridge(t.deps);
    t.view({ shareUrl: 'capacitor://localhost/', planetId: 'earth', craftId: null });
    expect(t.plugins.haptics.impact).not.toHaveBeenCalled();
    t.view({ shareUrl: 'capacitor://localhost/', planetId: 'mars', craftId: null });
    t.view({ shareUrl: 'capacitor://localhost/', planetId: 'mars', craftId: null });
    t.view({ shareUrl: 'capacitor://localhost/', planetId: null, craftId: 'juno' });
    t.view({ shareUrl: 'capacitor://localhost/', planetId: null, craftId: null });
    expect(t.plugins.haptics.impact).toHaveBeenCalledTimes(2);
    expect(t.plugins.haptics.impact).toHaveBeenCalledWith({ style: 'LIGHT' });
  });

  it('shares the current view as a public website link', () => {
    const t = setup();
    initNativeBridge(t.deps);
    t.view({ shareUrl: 'capacitor://localhost/?body=mars', planetId: 'mars', craftId: null });
    (t.win as Window).__orreryShare!();
    expect(t.plugins.share.share).toHaveBeenCalledWith({
      title: 'Celestial Orrery',
      url: PUBLIC_SITE_URL + '/?body=mars',
    });
  });

  it('adds no floating Share button (it lives in the top bar)', () => {
    const t = setup();
    initNativeBridge(t.deps);
    expect(t.button('Share')).toBeUndefined();
  });

  it('opens the website in the in-app browser instead of starting WebXR', () => {
    const t = setup();
    initNativeBridge(t.deps);
    (t.win as Window).__orreryOpenVr!();
    expect(t.plugins.browser.open).toHaveBeenCalledWith({ url: PUBLIC_SITE_URL });
  });

  it('opens external links in the in-app browser', () => {
    const t = setup();
    initNativeBridge(t.deps);
    const preventDefault = vi.fn();
    t.docListeners.emit('click', {
      preventDefault,
      target: { closest: () => ({ href: 'https://science.nasa.gov/mars/' }) },
    });
    expect(preventDefault).toHaveBeenCalled();
    expect(t.plugins.browser.open).toHaveBeenCalledWith({ url: 'https://science.nasa.gov/mars/' });
  });

  it('opens the public privacy policy for the in-app Privacy link, which the web view cannot open', () => {
    const t = setup();
    initNativeBridge(t.deps);
    const preventDefault = vi.fn();
    t.docListeners.emit('click', {
      preventDefault,
      target: { closest: () => ({ href: 'capacitor://localhost/privacy.html' }) },
    });
    expect(preventDefault).toHaveBeenCalled();
    expect(t.plugins.browser.open).toHaveBeenCalledWith({ url: PUBLIC_SITE_URL + '/privacy' });
  });

  it('leaves in-app and blob links alone', () => {
    const t = setup();
    initNativeBridge(t.deps);
    const preventDefault = vi.fn();
    for (const href of ['capacitor://localhost/?body=mars', 'blob:capacitor://localhost/abc']) {
      t.docListeners.emit('click', { preventDefault, target: { closest: () => ({ href }) } });
    }
    expect(preventDefault).not.toHaveBeenCalled();
    expect(t.plugins.browser.open).not.toHaveBeenCalled();
  });

  it('shows the offline message when a remote fetch fails with no connection', async () => {
    const t = setup({ connected: false });
    initNativeBridge(t.deps);
    await expect(t.win.fetch('https://celestial-orrery.pages.dev/api/nasa-3d/x.glb')).rejects.toThrow(
      'Load failed'
    );
    await flush();
    expect(t.offline()).toBeDefined();
    expect(t.button('Retry')).toBeDefined();
  });

  it('shows the offline message when a remote image fails with no connection', async () => {
    const t = setup({ connected: false });
    initNativeBridge(t.deps);
    const img = new t.FakeImage('img') as unknown as FakeElement & { src: string };
    img.src = 'https://cdn.eso.org/images/screen/eso0932a.jpg';
    img.emit('error');
    await flush();
    expect(t.offline()).toBeDefined();
  });

  it('stays quiet for bundled files, the health probe, and failures while connected', async () => {
    const t = setup({ connected: false });
    initNativeBridge(t.deps);
    await t.win.fetch('/nasa/maps/mars.jpg').catch(() => {});
    await t.win.fetch('https://celestial-orrery.pages.dev/api/health').catch(() => {});
    t.network.connected = true;
    t.originalFetch.mockRejectedValueOnce(new TypeError('Load failed'));
    await t.win.fetch('https://example.org/map.jpg').catch(() => {});
    await flush();
    expect(t.offline()).toBeUndefined();
  });

  it('Retry reloads the current view only once the connection is back', async () => {
    const t = setup({ connected: false });
    initNativeBridge(t.deps);
    t.view({ shareUrl: 'capacitor://localhost/?body=mars', planetId: 'mars', craftId: null });
    await t.win.fetch('https://example.org/map.jpg').catch(() => {});
    await flush();
    t.button('Retry')!.emit('click');
    await flush();
    expect(t.win.location.replace).not.toHaveBeenCalled();
    t.network.connected = true;
    t.button('Retry')!.emit('click');
    await flush();
    expect(t.win.location.replace).toHaveBeenCalledWith('capacitor://localhost/?body=mars');
  });
});
