import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EARTH_BLUE_MARBLE_5400_URL,
  PlanetaryAlbedoTextureManager,
} from '../../three/planetaryAlbedoTextures';
import {
  estimateTextureMemoryBytes,
  formatFitDebugMemoryLine,
  PHONE_BASE_MOON_WIDTH,
  PHONE_BASE_PLANET_WIDTH,
  PHONE_MAX_TEXTURE_MEMORY_BYTES,
  PHONE_MAX_TEXTURE_MEMORY_MB,
  planPhoneTextureBudgetEvictions,
} from '../../three/phoneTextureBudget';
import { MAJOR_ALBEDO_MOON_IDS, MAJOR_ALBEDO_PLANET_IDS } from '../planetaryAlbedoMaps';

const readProjectFile = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

function mockPhoneWindow(width = 390, height = 844) {
  vi.stubGlobal('window', {
    innerWidth: width,
    innerHeight: height,
    matchMedia: (q: string) => ({
      matches: q.includes('coarse'),
      media: q,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
  vi.stubGlobal('navigator', {
    maxTouchPoints: 5,
    deviceMemory: 4,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
  });
}

function mockDesktopWindow() {
  vi.stubGlobal('window', {
    innerWidth: 1440,
    innerHeight: 900,
    matchMedia: () => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
  vi.stubGlobal('navigator', {
    maxTouchPoints: 0,
    deviceMemory: 16,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  });
}

describe('Prompt 26f7b: Phone memory budget, no Blue Marble request on phones, Search parity, pinch zoom, and fitdebug memory', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('(a) never requests 5400x2700 earth-blue-marble-5400.jpg on phones; keeps earth.jpg (1440x720) + 2k cloud/night; desktop keeps Blue Marble', () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'Image',
      class MockImage {
        crossOrigin = '';
        decoding = '';
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(val: string) {
          requestedUrls.push(val);
        }
      }
    );

    // Phone environment: Blue Marble must NEVER be requested
    mockPhoneWindow(390, 844);
    const phoneMgr = new PlanetaryAlbedoTextureManager(8, {
      deferPhotoDownloads: true,
      phoneBudgetMode: true,
    });
    expect(phoneMgr.requestEarthBlueMarbleMap()).toBe(false);
    expect(phoneMgr.hasAttemptedEarthBlueMarble()).toBe(false);
    expect(requestedUrls).not.toContain(EARTH_BLUE_MARBLE_5400_URL);

    // Focusing Earth on phone requests earth.jpg (not Blue Marble)
    expect(phoneMgr.requestBodyPhoto('earth')).toBe(true);
    expect(requestedUrls).not.toContain(EARTH_BLUE_MARBLE_5400_URL);
    expect(requestedUrls.some((u) => u.includes('earth.jpg'))).toBe(true);
    phoneMgr.dispose();

    // Ensure Earth is not upscaled to 2048 on phones inside processEquirectangularPhotoToMaps
    const albedoSrc = readProjectFile('src/three/planetaryAlbedoTextures.ts');
    expect(albedoSrc).toContain('isEarth && !isPhone');
    expect(albedoSrc).toContain('if (isLowMemoryOrMobileDevice()) {\n      return false;\n    }');

    // Ensure OrreryViewport also guards Blue Marble call on phones
    const vpSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(vpSrc).toContain('!isPhoneMemoryDevice &&\n          effPlanetSrc !== \'procedural\' &&\n          bp.data.id === \'earth\'');

    // Desktop keeps Blue Marble
    requestedUrls.length = 0;
    mockDesktopWindow();
    const desktopMgr = new PlanetaryAlbedoTextureManager(8, {
      deferPhotoDownloads: true,
      phoneBudgetMode: false,
    });
    expect(desktopMgr.requestEarthBlueMarbleMap()).toBe(true);
    expect(requestedUrls).toContain(EARTH_BLUE_MARBLE_5400_URL);
    desktopMgr.dispose();
  });

  it('(b) phone texture budget helper keeps <= 1 focused high-res bundle, evicts bodies left behind, and stays under 192 MB counting mipmaps', () => {
    expect(PHONE_MAX_TEXTURE_MEMORY_MB).toBe(192);
    // Mipmap factor check: 2048 x 1024 RGBA8 w/ mipmaps = 10.67 MiB
    const tex2kBytes = estimateTextureMemoryBytes(2048, 1024, true);
    expect(tex2kBytes / (1024 * 1024)).toBeCloseTo(10.667, 2);

    // Base maps for all 8 planets (512x256x3) + 11 moons (256x128x3)
    const planetBaseBundle = estimateTextureMemoryBytes(PHONE_BASE_PLANET_WIDTH, PHONE_BASE_PLANET_WIDTH / 2, true) * 3;
    const moonBaseBundle = estimateTextureMemoryBytes(PHONE_BASE_MOON_WIDTH, PHONE_BASE_MOON_WIDTH / 2, true) * 3;
    const earthFocusedBundle = estimateTextureMemoryBytes(1440, 720, true) * 3; // earth.jpg native 1440x720
    const saturnFocusedBundle = estimateTextureMemoryBytes(2048, 1024, true) * 3; // 2k_saturn.jpg

    // Extra textures on phone with Earth focused:
    // sun(2k) + venusAtmo(2k) + saturnRing(2048x125) + sky(2k) + earthClouds(2k) + earthNight(2k) + procedural fallbacks (~21 MB)
    const extraBytes =
      estimateTextureMemoryBytes(2048, 1024, true) * 5 +
      estimateTextureMemoryBytes(2048, 125, true) +
      21 * 1024 * 1024;

    const entries = [
      ...MAJOR_ALBEDO_PLANET_IDS.map((id) => ({
        bodyId: id,
        isHighRes: id === 'earth' || id === 'saturn',
        bytes: id === 'earth' ? earthFocusedBundle : id === 'saturn' ? saturnFocusedBundle : planetBaseBundle,
        baseBytes: planetBaseBundle,
        lastFocusedAt: id === 'earth' ? 2 : id === 'saturn' ? 1 : 0,
      })),
      ...MAJOR_ALBEDO_MOON_IDS.map((id) => ({
        bodyId: id,
        isHighRes: false,
        bytes: moonBaseBundle,
        baseBytes: moonBaseBundle,
        lastFocusedAt: 0,
      })),
    ];

    const planEarth = planPhoneTextureBudgetEvictions({
      entries,
      focusedBodyId: 'earth',
      extraTextureBytes: extraBytes,
    });
    expect(planEarth.keptHighResId).toBe('earth');
    expect(planEarth.evictHighResIds).toEqual(['saturn']);
    expect(planEarth.withinBudget).toBe(true);
    expect(planEarth.estimatedTotalBytes).toBeLessThan(PHONE_MAX_TEXTURE_MEMORY_BYTES);

    // Leaving Earth for Saturn evicts Earth
    const planSaturn = planPhoneTextureBudgetEvictions({
      entries,
      focusedBodyId: 'saturn',
      extraTextureBytes: extraBytes - estimateTextureMemoryBytes(2048, 1024, true) * 2,
    });
    expect(planSaturn.keptHighResId).toBe('saturn');
    expect(planSaturn.evictHighResIds).toEqual(['earth']);
    expect(planSaturn.withinBudget).toBe(true);
    expect(planSaturn.estimatedTotalBytes).toBeLessThan(PHONE_MAX_TEXTURE_MEMORY_BYTES);

    // Verify manager disposes old textures and releases Earth cloud/night aux textures when leaving Earth
    const albedoSrc = readProjectFile('src/three/planetaryAlbedoTextures.ts');
    expect(albedoSrc).toContain("for (const auxKey of ['earthClouds', 'earthNight'] as const)");
    expect(albedoSrc).toContain('this.sscAuxRequested.delete(auxKey);');
    expect(albedoSrc).toContain('bundle.map.dispose();');
    expect(albedoSrc).toContain('bundle.bumpMap.dispose();');
    expect(albedoSrc).toContain('bundle.roughnessMap.dispose();');
  });

  it('(c) Search selection uses the same focus path as tap and phones defer bulk body photos and GLB models', () => {
    const appSrc = readProjectFile('src/App.tsx');
    const searchStart = appSrc.indexOf('const handleSelectCelestialSearchItem = useCallback(');
    const searchEnd = appSrc.indexOf('handleSelectBody,\n      handleSelectNasaSpacecraft,', searchStart);
    expect(searchStart).toBeGreaterThan(-1);
    expect(searchEnd).toBeGreaterThan(searchStart);
    const searchFn = appSrc.slice(searchStart, searchEnd);
    expect(searchFn).toContain('handleSelectBody(item.bodyId);');
    expect(searchFn).not.toContain('requestEarthBlueMarbleMap');
    expect(searchFn).not.toContain('loadSurfaceWalk');

    // Phones defer bulk photo downloads and only load focused body photo
    const vpSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(vpSrc).toContain('deferPhotoDownloads: isPhoneMemoryDevice');
    expect(vpSrc).toContain('phoneBudgetMode: isPhoneMemoryDevice');
    expect(vpSrc).toContain('albedoManager.setFocusedBodyForBudget(budgetTargetBodyId)');

    // Phones load spacecraft GLB models lazily on selection, not all 7 on first frame
    const fleetSrc = readProjectFile('src/three/nasaMissionsOverlay.ts');
    expect(fleetSrc).toContain('if (isLowMemoryOrMobileDevice()) {\n        if (selectedId) {\n          ensureSingleModelRequested(selectedId);');
  });

  it('(d) opening view allows two-finger pinch zoom and one-finger rotate, keeps touch-action: none, and stops opening refit on first touchstart', () => {
    const vpSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(vpSrc).toContain("renderer.domElement.style.touchAction = 'none';");
    expect(vpSrc).toContain('className="w-full h-full touch-none"');
    expect(vpSrc).toContain('controls.enableZoom = true;');
    expect(vpSrc).toContain('ONE: THREE.TOUCH.ROTATE,');
    expect(vpSrc).toContain('TWO: THREE.TOUCH.DOLLY_ROTATE,');

    // First touchstart immediately stops the 26f4/26f5 opening refit
    expect(vpSrc).toContain("renderer.domElement.addEventListener('touchstart', onCanvasTouchStart, { passive: true });");
    expect(vpSrc).toContain("renderer.domElement.removeEventListener('touchstart', onCanvasTouchStart);");
    expect(vpSrc).toContain('const stopOpeningRefitOnTouch = () => {');
    expect(vpSrc).toContain('solarUserInteractedRef.current = true;');
    expect(vpSrc).toContain('clearTimeout(openingRefitTimer);');

    // Two-finger pinch aborts single-finger orbit drags and restores controls.enabled = true
    expect(vpSrc).toContain('if (e.touches.length >= 2) {\n        abortDragsForPinch();');
    expect(vpSrc).toContain('if (activeTouchPointers.size >= 2) {');
    expect(vpSrc).toContain('controls.enabled = true;');

    // Unconditional stop on Safari gesturestart
    const gestureStartIdx = vpSrc.indexOf('const onSafariGestureStart = (e: Event) => {');
    expect(gestureStartIdx).toBeGreaterThan(-1);
    const gestureBody = vpSrc.slice(gestureStartIdx, gestureStartIdx + 320);
    expect(gestureBody).toContain('stopOpeningRefitOnTouch();');
    expect(gestureBody).toContain('abortDragsForPinch();');
  });

  it('(e) ?fitdebug=1 shows renderer.info.memory (textures, geometries) and estimated texture MB', () => {
    expect(
      formatFitDebugMemoryLine({
        textures: 14,
        geometries: 42,
        estimatedTextureBytes: 96 * 1024 * 1024,
      })
    ).toBe('mem: textures 14, geom 42, est 96 MB');

    const vpSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(vpSrc).toContain('renderer.info?.memory');
    expect(vpSrc).toContain('formatFitDebugMemoryLine({');
    expect(vpSrc).toContain('activeAlbedoManagerRef?.getEstimatedTextureMemory().bytes');
    expect(vpSrc).toContain('composeFitDebugText(lastFitDebugBaseTxt)');
  });

  it('(f) main entry chunk dist/assets/index-*.js stays under 1,400,000 bytes', () => {
    const assetsDir = resolve(process.cwd(), 'dist/assets');
    if (!existsSync(assetsDir)) {
      return;
    }
    const entryFiles = readdirSync(assetsDir).filter((f) => /^index-.*\.js$/.test(f));
    expect(entryFiles.length).toBeGreaterThan(0);
    for (const file of entryFiles) {
      const sizeBytes = statSync(resolve(assetsDir, file)).size;
      expect(sizeBytes).toBeLessThan(1_400_000);
    }
  });
});
