import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiUrl } from '../../utils/apiUrl';
import { registerServiceWorker } from '../../utils/registerServiceWorker';

const ROOT_DIR = path.resolve(process.cwd());
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // Verify PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
  expect(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
    true
  );
  // IHDR width & height sit at bytes 16..23 (big-endian uint32)
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('apiUrl helper', () => {
  it('returns the relative /api/ path unchanged when base is empty', () => {
    expect(apiUrl('/api/sbdb', '')).toBe('/api/sbdb');
    expect(apiUrl('/api/exoplanets/count', '')).toBe('/api/exoplanets/count');
    expect(apiUrl('/api/nasa-3d/', '')).toBe('/api/nasa-3d/');
    expect(apiUrl('api/catalog/lookup?q=M87', '')).toBe('/api/catalog/lookup?q=M87');
  });

  it('prefixes paths cleanly when VITE_API_BASE is a full https origin', () => {
    const base = 'https://celestial-orrery-v1.ai.studio';
    expect(apiUrl('/api/sbdb', base)).toBe('https://celestial-orrery-v1.ai.studio/api/sbdb');
    expect(apiUrl('/api/exoplanets/count', `${base}/`)).toBe(
      'https://celestial-orrery-v1.ai.studio/api/exoplanets/count'
    );
    expect(apiUrl('/api/nasa-3d/', base)).toBe('https://celestial-orrery-v1.ai.studio/api/nasa-3d/');
    expect(apiUrl('api/astronomy/briefing', ` ${base}/// `)).toBe(
      'https://celestial-orrery-v1.ai.studio/api/astronomy/briefing'
    );
  });

  it('defaults to empty base in standard web/test environments', () => {
    expect(apiUrl('/api/sbdb')).toBe('/api/sbdb');
  });
});

describe('Web App Manifest & PWA assets', () => {
  const manifestPath = path.join(PUBLIC_DIR, 'manifest.webmanifest');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    id?: string;
    name?: string;
    short_name?: string;
    start_url?: string;
    scope?: string;
    display?: string;
    orientation?: string;
    background_color?: string;
    theme_color?: string;
    categories?: string[];
    icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    screenshots?: Array<{
      src: string;
      sizes: string;
      type: string;
      form_factor?: string;
      label?: string;
    }>;
  };

  it('defines all required PWA manifest fields including orientation and categories', () => {
    expect(manifest.id).toBe('/');
    expect(manifest.name).toBe('Celestial Orrery');
    expect(manifest.short_name).toBe('Orrery');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.orientation).toBe('any');
    expect(manifest.background_color).toBe('#05070d');
    expect(manifest.theme_color).toBe('#05070d');
    expect(manifest.categories).toEqual(['education', 'science']);
  });

  it('includes 192px, 512px, and 512px maskable icons that exist on disk with exact dimensions', () => {
    const icons = manifest.icons ?? [];
    const icon192 = icons.find((i) => i.sizes === '192x192' && i.purpose === 'any');
    const icon512 = icons.find((i) => i.sizes === '512x512' && i.purpose === 'any');
    const iconMaskable = icons.find((i) => i.sizes === '512x512' && i.purpose === 'maskable');

    expect(icon192).toBeDefined();
    expect(icon512).toBeDefined();
    expect(iconMaskable).toBeDefined();

    for (const icon of [icon192!, icon512!, iconMaskable!]) {
      const diskPath = path.join(PUBLIC_DIR, icon.src.replace(/^\/+/, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      const expectedSize = Number(icon.sizes.split('x')[0]);
      expect(readPngDimensions(diskPath)).toEqual({ width: expectedSize, height: expectedSize });
    }
  });

  it('includes wide and narrow screenshots that exist on disk with exact real pixel sizes', () => {
    const screenshots = manifest.screenshots ?? [];
    const wide = screenshots.find((s) => s.form_factor === 'wide');
    const narrow = screenshots.find((s) => s.form_factor === 'narrow');

    expect(wide).toBeDefined();
    expect(narrow).toBeDefined();
    expect(wide!.src).toBe('/screenshots/wide.png');
    expect(narrow!.src).toBe('/screenshots/narrow.png');

    for (const shot of [wide!, narrow!]) {
      expect(shot.type).toBe('image/png');
      expect(typeof shot.label).toBe('string');
      expect(shot.label!.trim().length).toBeGreaterThan(0);

      const diskPath = path.join(PUBLIC_DIR, shot.src.replace(/^\/+/, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      const { width, height } = readPngDimensions(diskPath);
      expect(shot.sizes).toBe(`${width}x${height}`);
    }
  });

  it('provides a 180x180 apple-touch-icon.png linked alongside the manifest in index.html', () => {
    const appleIconPath = path.join(PUBLIC_DIR, 'apple-touch-icon.png');
    expect(fs.existsSync(appleIconPath)).toBe(true);
    expect(readPngDimensions(appleIconPath)).toEqual({ width: 180, height: 180 });

    const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"');
  });

  it('provides a self-contained dark offline page', () => {
    const offlinePath = path.join(PUBLIC_DIR, 'offline.html');
    expect(fs.existsSync(offlinePath)).toBe(true);
    const offlineHtml = fs.readFileSync(offlinePath, 'utf8');
    expect(offlineHtml).toContain('#05070d');
    expect(offlineHtml).toContain('Celestial Orrery needs an internet connection');
    expect(offlineHtml).toContain('Try again');
    expect(offlineHtml).toContain('reload()');
  });

  it('ships a service worker that precaches /offline.html, falls back to it offline, skips /api/, and evicts stale caches', () => {
    const swSource = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');
    expect(swSource).toContain("'/offline.html'");
    expect(swSource).toContain("caches.match('/offline.html')");
    expect(swSource).toContain("url.pathname.startsWith('/api/')");
    expect(swSource).toContain('caches.delete');

    const viteConfigSource = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf8');
    expect(viteConfigSource).toContain("'/offline.html'");
  });
});

describe('registerServiceWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does nothing outside production builds', () => {
    const register = vi.fn();
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    vi.stubGlobal('document', { readyState: 'complete', addEventListener: vi.fn() });

    registerServiceWorker(false);
    expect(register).not.toHaveBeenCalled();
  });

  it.each(['complete', 'interactive'] as const)(
    'registers /sw.js immediately when document.readyState is "%s"',
    (readyState) => {
      const update = vi.fn().mockResolvedValue(undefined);
      const register = vi.fn().mockResolvedValue({ update });
      const addEventListener = vi.fn();

      vi.stubGlobal('window', {});
      vi.stubGlobal('navigator', { serviceWorker: { register } });
      vi.stubGlobal('document', { readyState, addEventListener });

      registerServiceWorker(true);

      expect(register).toHaveBeenCalledTimes(1);
      expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
      expect(addEventListener).not.toHaveBeenCalledWith(
        'DOMContentLoaded',
        expect.any(Function),
        expect.anything()
      );
      expect(addEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    }
  );

  it('waits for DOMContentLoaded when document.readyState is "loading"', () => {
    const update = vi.fn().mockResolvedValue(undefined);
    const register = vi.fn().mockResolvedValue({ update });
    const listeners: Record<string, () => void> = {};
    const addEventListener = vi.fn((event: string, cb: () => void) => {
      listeners[event] = cb;
    });

    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    vi.stubGlobal('document', { readyState: 'loading', addEventListener });

    registerServiceWorker(true);

    expect(register).not.toHaveBeenCalled();
    expect(addEventListener).toHaveBeenCalledWith('DOMContentLoaded', expect.any(Function), {
      once: true,
    });

    listeners.DOMContentLoaded();
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });
});
