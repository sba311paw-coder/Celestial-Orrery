import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_MAX_GLB_TEXTURE_PX,
  SERIAL_PHOTO_GAP_MS,
  cappedTextureSize,
  pickNextPhotoLoad,
} from '../../native/appMemory';
import {
  CRUMBS_KEY,
  MAX_CRUMBS,
  MAX_HEARTBEAT_CRUMBS,
  appendCrumb,
  readCrumbs,
} from '../../native/crashBreadcrumbs';
import { setReloadedAfterCrash, wasReloadedAfterCrash } from '../../native/crashRecovery';
import {
  collectTextures,
  countTriangles,
  describeTextures,
  heartbeatFields,
  modelNameFromUrl,
} from '../../native/modelTelemetry';
import { PlanetaryAlbedoTextureManager } from '../../three/planetaryAlbedoTextures';
import type { KeyValueStore } from '../../native/crashRecovery';

const ROOT = path.resolve(__dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

// ---------------------------------------------------------------- step 1: breadcrumbs
describe('model breadcrumbs and heartbeat', () => {
  it('names a model from its URL', () => {
    expect(modelNameFromUrl('/nasa/models/kepler.glb')).toBe('kepler');
    expect(
      modelNameFromUrl(
        'https://x.pages.dev/api/nasa-3d/3D%20Models/Cygnus%20Loop%20Supernova/Cygnus%20Loop%20Supernova.glb?v=1'
      )
    ).toBe('cygnus loop supernova');
  });

  it('counts triangles and texture sizes of a model', () => {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial();
    mat.map = new THREE.Texture({ width: 2048, height: 2048 } as unknown as HTMLImageElement);
    mat.normalMap = new THREE.Texture({ width: 512, height: 256 } as unknown as HTMLImageElement);
    group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat)); // indexed: 12 triangles
    group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), mat)); // 36 vertices: 12
    expect(countTriangles(group)).toBe(24);
    expect(collectTextures(group)).toHaveLength(2);
    expect(describeTextures(group)).toEqual(['2048x2048', '512x256']);
  });

  it('builds the heartbeat fields from renderer.info and the live GLB count', () => {
    const fields = heartbeatFields(
      {
        info: {
          memory: { geometries: 412, textures: 96 },
          render: { calls: 310, triangles: 1250000 },
        },
      },
      3
    );
    expect(fields).toEqual({ geometries: 412, textures: 96, calls: 310, tris: 1250000, glbs: 3 });
  });

  it('keeps only the newest heartbeats so model lines are not pushed out of the log', () => {
    const store = memoryStore();
    appendCrumb(store, 'model-load', { name: 'kepler', bytes: 9656, tris: 392, tex: '' });
    for (let i = 0; i < 30; i += 1) appendCrumb(store, 'heartbeat', { i });
    const crumbs = readCrumbs(store);
    expect(crumbs.filter((c) => c.step === 'heartbeat')).toHaveLength(MAX_HEARTBEAT_CRUMBS);
    expect(crumbs.filter((c) => c.step === 'heartbeat').map((c) => c.i)).toEqual([27, 28, 29]);
    expect(crumbs[0].step).toBe('model-load');
    expect(store.getItem(CRUMBS_KEY)).toBeTruthy();
    expect(crumbs.length).toBeLessThanOrEqual(MAX_CRUMBS);
  });

  it('writes a heartbeat every 5 seconds', async () => {
    vi.resetModules();
    const crumbSpy = vi.fn();
    vi.doMock('../../native/crashBreadcrumbs', () => ({ crumb: crumbSpy }));
    const { startHeartbeat } = await import('../../native/modelTelemetry');
    vi.useFakeTimers();
    const stop = startHeartbeat(
      { info: { memory: { geometries: 1, textures: 2 }, render: { calls: 3, triangles: 4 } } },
      () => 5
    );
    vi.advanceTimersByTime(15000);
    expect(crumbSpy).toHaveBeenCalledTimes(3);
    expect(crumbSpy).toHaveBeenLastCalledWith('heartbeat', {
      geometries: 1,
      textures: 2,
      calls: 3,
      tris: 4,
      glbs: 5,
    });
    stop();
    vi.advanceTimersByTime(10000);
    expect(crumbSpy).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
    vi.doUnmock('../../native/crashBreadcrumbs');
    vi.resetModules();
  });

  it('logs every load path: GLB, STL, failure, dispose', () => {
    const loader = read('src/three/nasaAssetLoader.ts');
    expect(loader).toContain('crumbModelLoad({');
    expect(loader).toContain('crumbModelFailed(url');
    expect(loader).toContain('crumbModelDispose({');
    expect(loader).toContain('tris: countTriangles(root)');
    expect(loader).toContain('tex: describeTextures(root)');
    expect(read('src/components/OrreryViewport.tsx')).toContain(
      'isNativeApp() ? startHeartbeat(renderer, liveGlbCount) : null'
    );
  });
});

// ---------------------------------------------------------------- step 2: model loading audit
describe('app phone model loading', () => {
  it('caps GLB textures at 1024 px and keeps the aspect ratio', () => {
    expect(APP_MAX_GLB_TEXTURE_PX).toBe(1024);
    expect(cappedTextureSize(2048, 2048, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(cappedTextureSize(2048, 1024, 1024)).toEqual({ width: 1024, height: 512 });
    expect(cappedTextureSize(512, 1024, 1024)).toEqual({ width: 512, height: 1024 });
    expect(cappedTextureSize(4096, 4096, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(cappedTextureSize(0, 0, 1024)).toEqual({ width: 0, height: 0 });
  });

  it('caps the textures only on the app phone', () => {
    const loader = read('src/three/nasaAssetLoader.ts');
    expect(loader).toContain('if (isAppPhone()) capGlbTextures(root);');
    expect(loader).toContain('releaseNormalizedGlbModel');
    // a failed load is not cached on the app, so opening the object again retries it
    expect(loader).toContain('glbTemplateCache.delete(cacheKey);');
  });

  describe('LazyGlbSlot', () => {
    const loadMock = vi.fn();
    const releaseMock = vi.fn();
    let LazyGlbSlot: typeof import('../../three/lazyGlbSlot').LazyGlbSlot;

    beforeEach(async () => {
      vi.resetModules();
      loadMock.mockReset();
      releaseMock.mockReset();
      vi.doMock('../../three/nasaAssetLoader', () => ({
        loadNormalizedGlbModel: loadMock,
        releaseNormalizedGlbModel: releaseMock,
      }));
      ({ LazyGlbSlot } = await import('../../three/lazyGlbSlot'));
    });
    afterEach(() => {
      vi.doUnmock('../../three/nasaAssetLoader');
    });

    const hooks = () => ({ attach: vi.fn(), detach: vi.fn() });
    const flush = () => new Promise((r) => setTimeout(r, 0));

    it('never loads until the user opens the object', async () => {
      const slot = new LazyGlbSlot('/nasa/models/tess.glb', { targetRadius: 1 }, hooks());
      for (let i = 0; i < 5; i += 1) slot.sync(false, true); // visible but not opened
      await flush();
      expect(loadMock).not.toHaveBeenCalled();
    });

    it('loads once, even when opened on many frames, and attaches the model', async () => {
      const model = new THREE.Group();
      loadMock.mockResolvedValue(model);
      const h = hooks();
      const slot = new LazyGlbSlot('/nasa/models/tess.glb', { targetRadius: 1 }, h);
      for (let i = 0; i < 10; i += 1) slot.sync(true, true);
      await flush();
      for (let i = 0; i < 10; i += 1) slot.sync(true, true);
      expect(loadMock).toHaveBeenCalledTimes(1);
      expect(h.attach).toHaveBeenCalledWith(model);
      expect(slot.loadedModel).toBe(model);
    });

    it('keeps the model while on screen and disposes it when not opened and off screen', async () => {
      const model = new THREE.Group();
      loadMock.mockResolvedValue(model);
      const h = hooks();
      const slot = new LazyGlbSlot('/nasa/models/tess.glb', { targetRadius: 1 }, h);
      slot.sync(true, true);
      await flush();
      slot.sync(false, true); // focus moved away but the craft is still in view
      expect(releaseMock).not.toHaveBeenCalled();
      slot.sync(false, false); // off screen now
      expect(h.detach).toHaveBeenCalledWith(model);
      expect(releaseMock).toHaveBeenCalledWith(model);
      expect(slot.loadedModel).toBeNull();
      expect(loadMock).toHaveBeenCalledTimes(1);
    });

    it('gives a model straight back when the user moved on while it loaded', async () => {
      const model = new THREE.Group();
      loadMock.mockResolvedValue(model);
      const h = hooks();
      const slot = new LazyGlbSlot('/nasa/models/tess.glb', { targetRadius: 1 }, h);
      slot.sync(true, true);
      slot.sync(false, false);
      await flush();
      expect(h.attach).not.toHaveBeenCalled();
      expect(releaseMock).toHaveBeenCalledWith(model);
    });

    it('leaves nothing half-built when a load fails, and retries on the next open', async () => {
      loadMock.mockResolvedValueOnce(null);
      const h = hooks();
      const slot = new LazyGlbSlot('/api/nasa-3d/cas-a.glb', { targetRadius: 1 }, h);
      slot.sync(true, true);
      await flush();
      expect(h.attach).not.toHaveBeenCalled();
      expect(releaseMock).not.toHaveBeenCalled();
      expect(slot.loadedModel).toBeNull();
      expect(slot.isLoading).toBe(false);
      const model = new THREE.Group();
      loadMock.mockResolvedValueOnce(model);
      slot.sync(true, true);
      await flush();
      expect(loadMock).toHaveBeenCalledTimes(2);
      expect(slot.loadedModel).toBe(model);
    });

    it('releases on dispose and ignores later frames', async () => {
      const model = new THREE.Group();
      loadMock.mockResolvedValue(model);
      const slot = new LazyGlbSlot('/nasa/models/tess.glb', { targetRadius: 1 }, hooks());
      slot.sync(true, true);
      await flush();
      slot.dispose();
      expect(releaseMock).toHaveBeenCalledWith(model);
      slot.sync(true, true);
      expect(loadMock).toHaveBeenCalledTimes(1);
    });
  });

  it('judges on screen from the view and the size', async () => {
    const { modelScreenState } = await import('../../three/lazyGlbSlot');
    const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
    cam.position.set(0, 0, 10);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    expect(modelScreenState(new THREE.Vector3(0, 0, 0), 1, cam, 800).onScreen).toBe(true);
    expect(modelScreenState(new THREE.Vector3(0, 0, 0), 0.001, cam, 800).onScreen).toBe(false); // a speck
    expect(modelScreenState(new THREE.Vector3(50, 0, 0), 1, cam, 800).onScreen).toBe(false); // outside
    expect(modelScreenState(new THREE.Vector3(0, 0, 40), 1, cam, 800).onScreen).toBe(false); // behind
  });

  it('wires every GLB source to a lazy slot on the app phone', () => {
    const fleet = read('src/three/nasaMissionsOverlay.ts');
    expect(fleet).toContain('const lazyModels = isAppPhone();');
    expect(fleet).toContain('if (modelsLoadedRequested || disposed || lazyModels) return;');
    expect(fleet).toContain('node.slot.sync(isSelected, view.onScreen);');
    const lagrange = read('src/three/sunEarthLagrangeOverlay.ts');
    expect(lagrange).toContain('if (lazyModels) syncLagrangeSlots(selectedId, camera);');
    expect(lagrange).toContain('releaseModels');
    const galactic = read('src/three/galacticLayer.ts');
    expect(galactic).toContain('lazySupernovaModels');
    expect(galactic).toContain('shell.slot.sync(selectedLandmarkId === shell.landmarkId');
    expect(galactic).toContain(
      'if (supernovaLoadRequested || galacticLayerDisposed || lazySupernovaModels) return;'
    );
  });

  it('does not change the website: lazy slots are off unless isAppPhone()', async () => {
    const { isAppPhone } = await import('../../native/appPhone');
    expect(isAppPhone()).toBe(false); // node test run has no native shell
  });
});

// ---------------------------------------------------------------- step 3: staggered photos
describe('staggered body photos after a crash reload', () => {
  it('picks the focused body first, otherwise the oldest', () => {
    expect(pickNextPhotoLoad([], 'earth')).toBe(-1);
    expect(pickNextPhotoLoad(['saturn', 'titan', 'jupiter'], 'jupiter')).toBe(2);
    expect(pickNextPhotoLoad(['saturn', 'titan', 'jupiter'], 'mars')).toBe(0);
    expect(pickNextPhotoLoad(['saturn', 'titan'], null)).toBe(0);
  });

  it('remembers that the run follows a crash', () => {
    expect(wasReloadedAfterCrash()).toBe(false);
    setReloadedAfterCrash(true);
    expect(wasReloadedAfterCrash()).toBe(true);
    setReloadedAfterCrash(false);
    expect(read('src/main.tsx')).toContain('setReloadedAfterCrash(cutOff)');
  });

  describe('PlanetaryAlbedoTextureManager', () => {
    const started: Array<{ src: string; fail: () => void }> = [];

    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 8;
      naturalHeight = 4;
      crossOrigin = '';
      decoding = '';
      private _src = '';
      set src(v: string) {
        this._src = v;
        started.push({ src: v, fail: () => this.onload?.() });
      }
      get src() {
        return this._src;
      }
    }

    beforeEach(() => {
      started.length = 0;
      vi.stubGlobal('Image', FakeImage);
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('starts one photo at a time, the focused body first', () => {
      const mgr = new PlanetaryAlbedoTextureManager(4);
      mgr.setSerialPhotoLoads(true);
      for (const id of ['saturn', 'enceladus', 'titan', 'uranus', 'neptune', 'jupiter']) mgr.getBundle(id);
      expect(started).toHaveLength(1);
      mgr.setPriorityBody('jupiter');
      started[0].fail();
      vi.advanceTimersByTime(SERIAL_PHOTO_GAP_MS - 1);
      expect(started).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(started).toHaveLength(2);
      expect(started[1].src).toMatch(/jupiter/i);
      started[1].fail();
      vi.advanceTimersByTime(SERIAL_PHOTO_GAP_MS);
      expect(started).toHaveLength(3);
      mgr.dispose();
    });

    it('loads everything at once when serial mode is off (website, normal start)', () => {
      const mgr = new PlanetaryAlbedoTextureManager(4);
      for (const id of ['saturn', 'enceladus', 'titan', 'uranus']) mgr.getBundle(id);
      expect(started.length).toBeGreaterThanOrEqual(4);
      mgr.dispose();
    });
  });

  it('turns serial mode on for the app phone after a crash only', () => {
    const vp = read('src/components/OrreryViewport.tsx');
    expect(vp).toContain('if (isAppPhone() && wasReloadedAfterCrash()) albedoManager.setSerialPhotoLoads(true);');
    expect(vp).toContain('albedoManager.setPriorityBody(curFocus);');
  });
});

// ---------------------------------------------------------------- step 4: hidden UI
describe('top of screen on the app phone', () => {
  it('hides the Orbital Phasing card and the Albedo Maps chip on the phone only', () => {
    const vp = read('src/components/OrreryViewport.tsx');
    expect(vp).toContain('{!isAppPhone() && (orbitPhaseHud.draggingBodyId !== null');
    expect(vp).toContain("{!isAppPhone() && (surfaceMaterialSource === 'albedo-map' ||");
    // Orbital Phasing text and the Albedo Maps chip are still in the file for iPad, Vision Pro and the web.
    expect(vp).toContain('Orbital Phasing');
    expect(vp).toContain("'Albedo Maps'");
  });
});
