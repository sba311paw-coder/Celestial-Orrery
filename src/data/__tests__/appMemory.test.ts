import { describe, expect, it } from 'vitest';
import {
  APP_MAX_TEXTURE_PX,
  EARTH_BLUE_MARBLE_2048_URL,
  bodiesToKeepOnGpu,
  estimateTextureMb,
  resolveEarthBlueMarbleUrl,
  shadowSettings,
} from '../../native/appMemory';
import {
  LAST_VIEW_KEY,
  RUNNING_KEY,
  consumeCrashRestore,
  markRunning,
  saveLastView,
  viewKeyFromShareUrl,
  type KeyValueStore,
} from '../../native/crashRecovery';
import { RENDER_RESUME_EVENT, isRenderPaused, setRenderPaused } from '../../native/renderPause';
import { appSheetHeights } from '../../native/appPhone';
import { PlanetaryAlbedoTextureManager } from '../../three/planetaryAlbedoTextures';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../../..');

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('app memory limits', () => {
  it('loads the 2048 px Blue Marble in the app and the 5400 px one on the website', () => {
    const full = '/nasa/maps/earth-blue-marble-5400.jpg';
    expect(resolveEarthBlueMarbleUrl(full, true)).toBe(EARTH_BLUE_MARBLE_2048_URL);
    expect(resolveEarthBlueMarbleUrl(full, false)).toBe(full);
    expect(fs.existsSync(path.join(ROOT, 'public' + EARTH_BLUE_MARBLE_2048_URL))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public' + full))).toBe(true);
  });

  it('estimates GPU memory with mipmaps (5400x2700 is about 78 MB, 2048x1024 about 11 MB)', () => {
    expect(estimateTextureMb(5400, 2700)).toBeGreaterThan(70);
    expect(estimateTextureMb(APP_MAX_TEXTURE_PX, APP_MAX_TEXTURE_PX / 2)).toBeLessThan(12);
  });

  it('uses smaller shadow maps and PCFShadowMap in the app only', () => {
    const app = shadowSettings(true);
    const web = shadowSettings(false);
    expect(app.soft).toBe(false);
    expect(app.pointMapPx).toBe(512);
    expect(app.directionalMapPx).toBeLessThanOrEqual(1024);
    expect(web).toEqual({ soft: true, directionalMapPx: 1024, pointMapPx: 1024 });
  });

  it('keeps only the focused body on the GPU', () => {
    expect([...bodiesToKeepOnGpu('earth', null)]).toEqual(['earth']);
    expect(bodiesToKeepOnGpu(null, null).size).toBe(0);
  });

  it('frees every map except the kept ones', () => {
    const mgr = new PlanetaryAlbedoTextureManager(4);
    mgr.getBundle('earth');
    mgr.getBundle('mars');
    mgr.getBundle('venus');
    const disposed: string[] = [];
    const spy = (t: THREE.Texture, id: string) => t.addEventListener('dispose', () => disposed.push(id));
    for (const id of ['earth', 'mars', 'venus']) {
      const b = mgr.getBundle(id)!;
      spy(b.map, id);
    }
    expect(mgr.releaseGpuExcept(new Set(['mars']))).toBe(2);
    expect(disposed.sort()).toEqual(['earth', 'venus']);
    mgr.dispose();
  });

  it('opens the first card as the 30% peek, shorter than the expanded card', () => {
    const h = appSheetHeights(812, 96, 36);
    expect(h.half).toBe(Math.round(812 * 0.3));
    expect(h.half).toBeLessThan(h.full);
    expect(h.collapsed).toBeLessThan(h.half);
  });

  it('hides VR on the iPhone only', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/native/NativeVrMenuItem.tsx'), 'utf8');
    expect(src).toContain('if (!isNativeApp() || isAppPhone()) return null;');
    const guide = fs.readFileSync(path.join(ROOT, 'src/components/XrSetupGuideModal.tsx'), 'utf8');
    expect(guide).toContain('{!isAppPhone() && (\n            <button');
  });
});

describe('crash recovery', () => {
  it('reduces a share link to its query and hash', () => {
    expect(viewKeyFromShareUrl('https://celestial-orrery.pages.dev/?body=earth#x')).toBe('?body=earth#x');
    expect(viewKeyFromShareUrl('not a url')).toBe('');
  });

  it('reopens the last view when the previous run was cut off', () => {
    const store = memoryStore();
    markRunning(store, true);
    saveLastView(store, 'https://celestial-orrery.pages.dev/?body=jupiter');
    expect(consumeCrashRestore(store, '')).toBe('?body=jupiter');
    expect(store.data.get(RUNNING_KEY)).toBe('1');
  });

  it('starts normally after the app went to the background', () => {
    const store = memoryStore();
    saveLastView(store, 'https://x.test/?body=jupiter');
    markRunning(store, false);
    expect(consumeCrashRestore(store, '')).toBeNull();
  });

  it('starts normally on the first launch, with a link, or with nothing saved', () => {
    expect(consumeCrashRestore(memoryStore(), '')).toBeNull();
    const linked = memoryStore();
    markRunning(linked, true);
    saveLastView(linked, 'https://x.test/?body=mars');
    expect(consumeCrashRestore(linked, '?body=venus')).toBeNull();
    const empty = memoryStore();
    markRunning(empty, true);
    saveLastView(empty, 'https://x.test/');
    expect(empty.data.get(LAST_VIEW_KEY)).toBe('');
    expect(consumeCrashRestore(empty, '')).toBeNull();
  });
});

describe('render pause while the in-app Safari view is open', () => {
  it('pauses, then announces the resume once', () => {
    let resumed = 0;
    const win = { dispatchEvent: (e: Event) => { if (e.type === RENDER_RESUME_EVENT) resumed += 1; return true; } };
    setRenderPaused(true, win);
    expect(isRenderPaused()).toBe(true);
    setRenderPaused(true, win);
    expect(resumed).toBe(0);
    setRenderPaused(false, win);
    setRenderPaused(false, win);
    expect(isRenderPaused()).toBe(false);
    expect(resumed).toBe(1);
  });

  it('stops the loop in tick and restarts it on resume', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/OrreryViewport.tsx'), 'utf8');
    expect(src).toContain('if (isRenderPaused()) {');
    expect(src).toContain('window.addEventListener(RENDER_RESUME_EVENT, resumeRenderLoop);');
    expect(src).toContain('window.removeEventListener(RENDER_RESUME_EVENT, resumeRenderLoop);');
  });
});

describe('startup', () => {
  it('hides the web loading screen in the app but keeps the error text', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('html.native-app #boot-loader:not([data-boot-state="error"])');
    expect(html).toContain("console.time('orrery startup')");
  });
});
