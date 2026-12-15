import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { lazyFeature } from '../../utils/lazyFeature';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import { PlanetaryAlbedoTextureManager } from '../../three/planetaryAlbedoTextures';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 20g: fast first load, code splitting & on-demand assets', () => {
  it('lazyFeature loads once, deduplicates concurrent calls, caches result, and retries after error', async () => {
    let attempts = 0;
    const flakey = lazyFeature(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('transient network blip');
      }
      return { ready: true, attempt: attempts };
    });

    expect(flakey.isLoaded()).toBe(false);
    expect(flakey.peek()).toBeNull();

    await expect(flakey.load()).rejects.toThrow('transient network blip');
    expect(flakey.isLoaded()).toBe(false);

    const [a, b] = await Promise.all([flakey.load(), flakey.load()]);
    expect(a).toBe(b);
    expect(a).toEqual({ ready: true, attempt: 2 });
    expect(attempts).toBe(2);
    expect(flakey.isLoaded()).toBe(true);
    expect(flakey.peek()).toBe(a);
  });

  it('OrreryViewport.tsx and App.tsx do not statically import heavy optional modules', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    const appSrc = readProjectFile('src/App.tsx');

    // Strip dynamic imports & type-only imports to check runtime static imports
    const runtimeStaticImports = (src: string): string =>
      src
        .split('\n')
        .filter((line) => /^\s*import\s+(?!type\b)/.test(line))
        .join('\n');

    const viewportStatic = runtimeStaticImports(viewportSrc);
    const appStatic = runtimeStaticImports(appSrc);

    const forbiddenInViewport = [
      '../three/galacticLayer',
      '../three/starClusterLayer',
      '../three/planetInteriorCutaway',
      '../three/planetInteriorDive',
      '../three/realSizeShowcase',
      '../three/webXrController',
      '../three/xrInfoPanel',
      '../three/xrSpatialMenu',
      '../three/xrCraftDirectionArrow',
      '../three/xrComfortFade',
      '../three/vrEnvironmentDome',
      '../three/nasaMissionsOverlay',
      '../three/nasaAssetLoader',
      '../three/voyagerOverlay',
      '../three/customSmallBodiesOverlay',
      '../three/solarEjectaOverlay',
      '../three/gravityAssistOverlay',
      '../three/sunEarthLagrangeOverlay',
      '../three/orbitalResonanceOverlay',
      '../three/resonanceMapOverlay',
      '../three/resonanceChainOverlay',
    ];
    for (const mod of forbiddenInViewport) {
      expect(viewportStatic).not.toContain(`'${mod}'`);
      expect(viewportStatic).not.toContain(`"${mod}"`);
    }

    const forbiddenInApp = [
      './components/StringTheoryView',
      './components/GalaxyExplorerPanel',
      './components/PlanetaryInteriorPanel',
      './components/RealSizeShowcaseModal',
      './components/ScaleComparisonModal',
      './components/HzDiscoveryChartModal',
      './components/LagrangePotentialModal',
      './components/ShareQrModal',
      './components/OrbitalExportModal',
      './data/soundscapeEngine',
      './data/voiceCommands',
      './utils/orbitalPdfExport',
      './three/webXrController',
      'jspdf',
      'recharts',
      'qrcode',
    ];
    for (const mod of forbiddenInApp) {
      expect(appStatic).not.toContain(`'${mod}'`);
      expect(appStatic).not.toContain(`"${mod}"`);
    }
  });

  it('keeps WebXR capability probing lightweight without importing Three.js', () => {
    const probeSrc = readProjectFile('src/three/webXrProbe.ts');
    expect(probeSrc).not.toContain("from 'three'");
    expect(probeSrc).not.toContain('from "three"');
    expect(probeSrc).toContain('isSessionSupported');
  });

  it('keeps all 7 default-off study/chart layers off by default and lazy-built in OrreryViewport', () => {
    expect(DEFAULT_DISPLAY_SETTINGS.showHabitableZone).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showOrreryDial).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showSolarEjecta).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showGravityAssist).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showL4L5Labels).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showSunEarthLagrange).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showResonances).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showResonanceMap).toBe(false);
    expect(DEFAULT_DISPLAY_SETTINGS.showResonanceChains).toBe(false);

    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('let dialGroup: THREE.Group | null = null;');
    expect(viewportSrc).toContain('let hzMesh: THREE.Mesh | null = null;');
    expect(viewportSrc).toContain('let solarEjectaOverlay: BuiltSolarEjectaOverlay | null = null;');
    expect(viewportSrc).toContain('let gravityAssistOverlay: BuiltGravityAssistOverlay | null = null;');
    expect(viewportSrc).toContain('let sunEarthLagrangeOverlay: BuiltSunEarthLagrangeOverlay | null = null;');
    expect(viewportSrc).toContain('let orbitalResonanceOverlay: BuiltOrbitalResonanceOverlay | null = null;');
    expect(viewportSrc).toContain('propsRef.current.eclipseAutoSlow');
  });

  it('defers 2K planetary photo downloads until released after the first frame', () => {
    const requestedUrls: string[] = [];
    const OriginalImage = (globalThis as { Image?: unknown }).Image;
    class FakeImage {
      crossOrigin = '';
      decoding = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(url: string) {
        requestedUrls.push(url);
      }
    }
    (globalThis as { Image?: unknown }).Image = FakeImage;
    try {
      const manager = new PlanetaryAlbedoTextureManager(4, { deferPhotoDownloads: true });
      // Should return instant procedural fallback texture synchronously and queue photo load
      const bundle = manager.getBundle('earth');
      expect(bundle).toBeTruthy();
      expect(requestedUrls).toHaveLength(0);

      const scheduled: Array<() => void> = [];
      manager.releaseDeferredPhotoDownloads((fn) => {
        scheduled.push(fn);
      });
      expect(scheduled.length).toBeGreaterThan(0);
      expect(requestedUrls).toHaveLength(0);

      // Running the scheduled idle slices starts the deferred photo fetch
      for (const slice of scheduled) {
        slice();
      }
      expect(requestedUrls.length).toBeGreaterThan(0);

      // Calling release a second time when nothing new is queued schedules nothing
      const scheduled2 = vi.fn();
      manager.releaseDeferredPhotoDownloads(scheduled2);
      expect(scheduled2).not.toHaveBeenCalled();

      manager.dispose();
    } finally {
      if (OriginalImage === undefined) {
        delete (globalThis as { Image?: unknown }).Image;
      } else {
        (globalThis as { Image?: unknown }).Image = OriginalImage;
      }
    }
  });

  it('index.html has instant loader copy, unchanged title, and non-render-blocking Google Fonts', () => {
    const html = readProjectFile('index.html');
    expect(html).toContain(
      '<title>Celestial Orrery — 3D Solar & Exoplanet Orbital Simulator</title>'
    );
    expect(html).toContain('id="boot-loader"');
    expect(html).toContain(
      'A moving model of the sky: watch the planets go round the Sun, then travel to the stars and galaxies.'
    );
    expect(html).toContain('media="print"');
    expect(html).toContain("onload=\"this.media='all'\"");
  });

  it('vite.config.ts precaches only core entry assets from dist/index.html (not all lazy chunks)', () => {
    const viteCfg = readProjectFile('vite.config.ts');
    expect(viteCfg).toContain('coreAssetPattern');
    expect(viteCfg).not.toContain('fs.readdirSync(assetsDir');
  });

  it('README.md preserves the "What does Celestial Orrery mean?" section', () => {
    const readme = readProjectFile('README.md');
    expect(readme).toContain('What does Celestial Orrery mean?');
    expect(readme).toContain('Celestial means "of the sky"');
  });
});
