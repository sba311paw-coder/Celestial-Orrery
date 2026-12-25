import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BOOT_RECOVERY_STORAGE_KEY,
  BOOT_WATCHDOG_MS,
  clearAppCachesAndServiceWorker,
  installBootWatchdog,
  resetBootStateForTests,
  runBootRecoveryOnce,
} from '../../utils/bootRecovery';
import { fitPhoneNextEvent } from '../../utils/fitPhoneNextEvent';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: vi.fn((k: string) => map.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => {
      map.set(k, v);
    }),
    removeItem: vi.fn((k: string) => {
      map.delete(k);
    }),
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe('Prompt 26s: Fresh deploy updates, small precache, boot recovery, and whole-word phone ticker', () => {
  afterEach(() => {
    resetBootStateForTests();
    vi.useRealTimers();
  });

  it('(a) dist/sw.js precache list holds only the small app shell (< 600 KB total) and excludes main JS bundle and favicon', () => {
    const swPath = path.join(ROOT, 'dist', 'sw.js');
    expect(fs.existsSync(swPath)).toBe(true);
    const swSource = fs.readFileSync(swPath, 'utf8');

    const match = swSource.match(/const PRECACHE_URLS = (\[[\s\S]*?\]);/);
    expect(match).not.toBeNull();
    const precacheUrls: string[] = JSON.parse(match![1]);

    // Required shell entries
    expect(precacheUrls).toContain('/');
    expect(precacheUrls).toContain('/index.html');
    expect(precacheUrls).toContain('/offline.html');
    expect(precacheUrls).toContain('/manifest.webmanifest');
    expect(precacheUrls).toContain('/apple-touch-icon.png');
    expect(precacheUrls).toContain('/icons/icon-192.png');

    // Must NOT precache main JS/CSS bundles or the 734 KB favicon
    expect(precacheUrls).not.toContain('/favicon.ico');
    for (const url of precacheUrls) {
      expect(url.startsWith('/assets/')).toBe(false);
      expect(url.endsWith('.js')).toBe(false);
      expect(url.endsWith('.css')).toBe(false);
    }

    // Total unique file size on disk must be strictly under 600 KB (600 * 1024 bytes)
    const seenFiles = new Set<string>();
    let totalBytes = 0;
    for (const url of precacheUrls) {
      const rel = url === '/' ? 'index.html' : url.replace(/^\//, '');
      const abs = path.join(ROOT, 'dist', rel);
      expect(fs.existsSync(abs), `Precached file missing in dist/: ${url}`).toBe(true);
      if (!seenFiles.has(abs)) {
        seenFiles.add(abs);
        totalBytes += fs.statSync(abs).size;
      }
    }
    expect(totalBytes).toBeLessThan(600 * 1024);
  });

  it('(b) public/_headers keeps all existing rules and adds Cache-Control: no-cache for / and /index.html', () => {
    const headers = readProjectFile('public/_headers');

    // Existing rules kept intact
    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headers).toMatch(/\/sw\.js\s*\n\s*Cache-Control:\s*no-cache/);
    expect(headers).toMatch(/\/assets\/\*\s*\n\s*Cache-Control:\s*public,\s*max-age=31536000,\s*immutable/);
    expect(headers).toMatch(/\/\.well-known\/assetlinks\.json\s*\n\s*Content-Type:\s*application\/json/);
    expect(headers).toMatch(/\/nasa\/\*\s*\n\s*Cache-Control:\s*public,\s*max-age=2592000/);
    expect(headers).toMatch(/\/textures\/\*\s*\n\s*Cache-Control:\s*public,\s*max-age=2592000/);

    // New no-cache rules for / and /index.html
    expect(headers).toMatch(/^\/\s*\n\s*Cache-Control:\s*no-cache/m);
    expect(headers).toMatch(/^\/index\.html\s*\n\s*Cache-Control:\s*no-cache/m);
  });

  it('(c) sw.js handles navigations network-first with a 5s timeout, cleans only stale celestial-orrery-* caches on activate, and falls back to cached page or /offline.html', () => {
    const sw = readProjectFile('public/sw.js');

    // Network-first navigation with 5-second timeout
    expect(sw).toContain("request.mode === 'navigate'");
    expect(sw).toContain('NAVIGATION_TIMEOUT_MS = 5000');
    expect(sw).toContain('AbortController');
    expect(sw).toContain("cache: 'no-cache'");
    expect(sw).toContain('caches');
    expect(sw).toContain('.match(request)');
    expect(sw).toContain("caches.match('/offline.html')");

    // Activate deletes only stale celestial-orrery-* caches, keeping space-image & NASA media caches
    expect(sw).toContain("const CACHE_PREFIX = 'celestial-orrery-'");
    expect(sw).toContain('key.startsWith(CACHE_PREFIX)');
    expect(sw).toContain('key !== CACHE_NAME');
    expect(sw).toContain('key !== SPACE_IMAGE_CACHE_NAME');
    expect(sw).toContain('key !== NASA_MEDIA_CACHE_NAME');
    expect(sw).toContain('self.clients.claim()');

    // Runtime caching for hashed /assets/* remains intact
    expect(sw).toContain("url.pathname.startsWith('/assets/')");
  });

  it('(d) boot-recovery clears celestial-orrery-* caches and SW and reloads at most once per tab (sessionStorage guard), plus visibility/chunk watchdog wiring', async () => {
    const storage = makeMemoryStorage();
    const deleteCache = vi.fn(async () => true);
    const cacheKeys = vi.fn(async () => [
      'celestial-orrery-v1-old111',
      'celestial-orrery-v1-old222',
      'orrery-space-images-v1',
      'orrery-nasa-media-v1',
      'unrelated-cache',
    ]);
    const unregister = vi.fn(async () => true);
    const getRegistrations = vi.fn(async () => [{ unregister }]);
    const reload = vi.fn();
    const onExhausted = vi.fn();

    // Direct cache/SW cleanup keeps space-image, NASA media, and unrelated caches
    const cleared = await clearAppCachesAndServiceWorker({
      caches: { keys: cacheKeys, delete: deleteCache },
      serviceWorker: { getRegistrations } as unknown as ServiceWorkerContainer,
    });
    expect(cleared.deletedCaches).toEqual([
      'celestial-orrery-v1-old111',
      'celestial-orrery-v1-old222',
    ]);
    expect(cleared.unregisteredWorkers).toBe(1);
    expect(deleteCache).not.toHaveBeenCalledWith('orrery-space-images-v1');
    expect(deleteCache).not.toHaveBeenCalledWith('orrery-nasa-media-v1');
    expect(deleteCache).not.toHaveBeenCalledWith('unrelated-cache');

    // First recovery clears & reloads once, stamping sessionStorage
    deleteCache.mockClear();
    unregister.mockClear();
    const first = await runBootRecoveryOnce({
      storage,
      caches: { keys: cacheKeys, delete: deleteCache },
      serviceWorker: { getRegistrations } as unknown as ServiceWorkerContainer,
      reload,
      onExhausted,
    });
    expect(first).toBe('reloaded');
    expect(storage.getItem(BOOT_RECOVERY_STORAGE_KEY)).toBe('1');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(deleteCache).toHaveBeenCalledTimes(2);
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(onExhausted).not.toHaveBeenCalled();

    // Second failure in the same tab NEVER reloads again — calls onExhausted instead
    const second = await runBootRecoveryOnce({
      storage,
      caches: { keys: cacheKeys, delete: deleteCache },
      serviceWorker: { getRegistrations } as unknown as ServiceWorkerContainer,
      reload,
      onExhausted,
    });
    expect(second).toBe('exhausted');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onExhausted).toHaveBeenCalledTimes(1);

    // Watchdog fires after 15 seconds if app never booted, and on vite:preloadError / /assets/ script error
    vi.useFakeTimers();
    const listeners = new Map<string, Array<(ev: Event) => void>>();
    const fakeWin = {
      addEventListener: vi.fn((type: string, cb: (ev: Event) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(cb);
        listeners.set(type, list);
      }),
      removeEventListener: vi.fn(),
    } as unknown as Window;
    const onRecover = vi.fn();
    const stop = installBootWatchdog({ win: fakeWin, onRecover });

    vi.advanceTimersByTime(BOOT_WATCHDOG_MS - 1);
    expect(onRecover).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onRecover).toHaveBeenCalledTimes(1);

    // vite:preloadError triggers recovery
    const preloadEvt = { preventDefault: vi.fn() } as unknown as Event;
    for (const cb of listeners.get('vite:preloadError') ?? []) cb(preloadEvt);
    expect(preloadEvt.preventDefault).toHaveBeenCalled();
    expect(onRecover).toHaveBeenCalledTimes(2);

    // Failed /assets/ script triggers recovery
    const scriptErrEvt = {
      target: { tagName: 'SCRIPT', getAttribute: () => '/assets/index-abc.js' },
    } as unknown as Event;
    for (const cb of listeners.get('error') ?? []) cb(scriptErrEvt);
    expect(onRecover).toHaveBeenCalledTimes(3);
    stop();

    // main.tsx and registerServiceWorker.ts wire the watchdog, visibility check, and controllerchange reload
    const mainSrc = readProjectFile('src/main.tsx');
    expect(mainSrc).toContain('installBootWatchdog');
    expect(mainSrc).toContain('showBootRecoveryErrorScreen');

    const regSrc = readProjectFile('src/utils/registerServiceWorker.ts');
    expect(regSrc).toContain('visibilitychange');
    expect(regSrc).toContain('controllerchange');
    expect(regSrc).toContain('isAppBooted');
  });

  it('(e) fitPhoneNextEvent always ends on a whole word, never cuts mid-word, and always keeps the countdown at 20, 28, and 36 chars', () => {
    const venusUranus = {
      title: 'Venus · Uranus',
      label: 'Conjunction',
      countdown: 'in 122 d',
    };
    const mercuryEarth = {
      title: 'Mercury · Earth',
      label: 'Inferior Conj.',
      countdown: 'in 12 d',
    };
    const solarEclipse = {
      title: 'Earth · Moon',
      label: 'Solar Eclipse',
      countdown: 'in 45 d',
    };

    for (const maxChars of [20, 28, 36]) {
      for (const ev of [venusUranus, mercuryEarth, solarEclipse]) {
        const result = fitPhoneNextEvent(ev, maxChars);
        expect(result.length).toBeLessThanOrEqual(maxChars);
        expect(result.endsWith(ev.countdown)).toBe(true);
        expect(result).not.toContain('...');
        expect(result).not.toMatch(/Next:\s+(Ve|Me|Ea)\b/);
      }
    }

    // Specific expected reductions for Venus · Uranus Conjunction in 122 d
    expect(fitPhoneNextEvent(venusUranus, 36)).toBe('Next: Venus · Uranus in 122 d');
    expect(fitPhoneNextEvent(venusUranus, 28)).toBe('Next: Venus–Uranus in 122 d');
    expect(fitPhoneNextEvent(venusUranus, 20)).toBe('Next: Venus in 122 d');

    // OrbitalEventTicker wires fitPhoneNextEvent and preserves fullText in aria-label
    const tickerSrc = readProjectFile('src/components/OrbitalEventTicker.tsx');
    expect(tickerSrc).toContain('fitPhoneNextEvent(');
    expect(tickerSrc).toContain('aria-label={phoneNextEvent.fullText}');
    expect(tickerSrc).not.toContain(
      '<span className="block min-w-0 flex-1 truncate">{phoneNextEvent.shortText}</span>'
    );
  });
});
