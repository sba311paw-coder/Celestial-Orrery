import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { evaluateDescentProfile } from '../../surface/surfaceLocomotion';
import {
  NASA_MOON_MAP_ATTRIBUTION,
  TRANQUILITY_BASE_SITE,
} from '../../surface/surfaceSites';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import { createMoonSurfaceExperience } from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function setupFakeSurfaceDom(options?: { failImageLoad?: boolean; triggerImageLoad?: boolean }) {
  const origWindow = (globalThis as { window?: unknown }).window;
  const origDoc = (globalThis as { document?: unknown }).document;
  const origImage = (globalThis as { Image?: unknown }).Image;

  const fakeCtx = {
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
  };

  const requestedUrls: string[] = [];
  class FakeImage {
    crossOrigin = '';
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    width = 2048;
    height = 1024;
    private listeners = new Map<string, Set<() => void>>();

    addEventListener(ev: string, fn: () => void) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
      this.listeners.get(ev)!.add(fn);
    }

    removeEventListener(ev: string, fn: () => void) {
      this.listeners.get(ev)?.delete(fn);
    }

    set src(val: string) {
      requestedUrls.push(val);
      if (options?.failImageLoad) {
        this.onerror?.();
        for (const fn of Array.from(this.listeners.get('error') ?? [])) fn();
      } else if (options?.triggerImageLoad) {
        this.onload?.();
        for (const fn of Array.from(this.listeners.get('load') ?? [])) fn();
      }
    }
  }

  const fakeDoc = {
    createElement: (tag: string) => {
      if (tag === 'canvas') {
        return { width: 256, height: 256, getContext: () => fakeCtx };
      }
      return { addEventListener: vi.fn(), removeEventListener: vi.fn() };
    },
    createElementNS: () => new FakeImage(),
  };

  const fakeWindow = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };

  (globalThis as { window?: unknown }).window = fakeWindow;
  (globalThis as { document?: unknown }).document = fakeDoc;
  (globalThis as { Image?: unknown }).Image = FakeImage;

  const restore = () => {
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = origWindow;
    }
    if (origDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = origDoc;
    }
    if (origImage === undefined) {
      delete (globalThis as { Image?: unknown }).Image;
    } else {
      (globalThis as { Image?: unknown }).Image = origImage;
    }
  };

  return { requestedUrls, restore };
}

function createFakeDomElement(): HTMLElement {
  return {
    tabIndex: -1,
    getAttribute: () => null,
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
    focus: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as HTMLElement;
}

describe('Prompt 21a5b: NASA LROC color + LOLA height orbital Moon globe', () => {
  it('stores exact NASA LROC color and LOLA height files untouched while preserving moon.jpg elsewhere', () => {
    const lrocDest = fs.readFileSync(path.join(ROOT, 'public/nasa/maps/moon-lroc-color-2k.jpg'));
    const lrocOrig = fs.readFileSync(
      path.join(ROOT, 'public/assets/aistudio/lroc_color_2k_f7130a18.jpg')
    );
    const lolaDest = fs.readFileSync(path.join(ROOT, 'public/nasa/maps/moon-lola-height-1k.jpg'));
    const lolaOrig = fs.readFileSync(
      path.join(ROOT, 'public/assets/aistudio/ldem_3_8bit_6d93f887.jpg')
    );
    expect(lrocDest.equals(lrocOrig)).toBe(true);
    expect(lolaDest.equals(lolaOrig)).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/nasa/maps/moon.jpg'))).toBe(true);

    expect(TRANQUILITY_BASE_SITE.globalMapUrl).toBe('/nasa/maps/moon-lroc-color-2k.jpg');
    expect(TRANQUILITY_BASE_SITE.globalHeightMapUrl).toBe('/nasa/maps/moon-lola-height-1k.jpg');
  });

  it('uses sRGB color with mipmaps + full anisotropy, equirectangular UVs centered at 0.674 N 23.473 E, LOLA bump map on globe only, and no RGB noise', () => {
    const env = setupFakeSurfaceDom({ triggerImageLoad: true });
    try {
      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      let latestTel: SurfaceWalkTelemetry | null = null;
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9836,
        camera,
        domElement: createFakeDomElement(),
        maxAnisotropy: 16,
        isSoftwareGl: false,
        environmentTexture: null,
        onTelemetry: (t) => {
          latestTel = t;
        },
        onCompleteExit: vi.fn(),
      });

      expect(env.requestedUrls).toContain('/nasa/maps/moon-lroc-color-2k.jpg');
      expect(env.requestedUrls).toContain('/nasa/maps/moon-lola-height-1k.jpg');

      const gSnap = exp.getGroundDebugSnapshot!();
      expect(gSnap.orbitalColorUrl).toBe('/nasa/maps/moon-lroc-color-2k.jpg');
      expect(gSnap.orbitalHeightUrl).toBe('/nasa/maps/moon-lola-height-1k.jpg');
      expect(gSnap.orbitalColorSpace).toBe(THREE.SRGBColorSpace);
      expect(gSnap.orbitalGenerateMipmaps).toBe(true);
      expect(gSnap.orbitalAnisotropy).toBe(16);
      expect(gSnap.orbitalBumpScale).toBeGreaterThan(0);
      expect(gSnap.orbitalBumpScale).toBeLessThan(0.2);
      expect(gSnap.terrainHasBumpMap).toBe(false);

      const orbitalMesh = exp.scene.getObjectByName('OrbitalMoonGlobeMesh') as THREE.Mesh;
      expect(orbitalMesh).toBeDefined();
      const orbMat = orbitalMesh.material as THREE.MeshStandardMaterial;
      expect(orbMat.map?.colorSpace).toBe(THREE.SRGBColorSpace);
      expect(orbMat.map?.generateMipmaps).toBe(true);
      expect(orbMat.map?.minFilter).toBe(THREE.LinearMipmapLinearFilter);
      expect(orbMat.map?.anisotropy).toBe(16);
      expect(orbMat.bumpMap?.colorSpace).toBe(THREE.NoColorSpace);
      expect(orbMat.bumpScale).toBeGreaterThan(0);
      expect(orbMat.bumpScale).toBeLessThan(0.2);

      // Verify Tranquility Base (0.674 N, 23.473 E) UV sits directly beneath (0, 0, 0)
      exp.scene.updateMatrixWorld(true);
      const raycaster = new THREE.Raycaster(
        new THREE.Vector3(0, 500, 0),
        new THREE.Vector3(0, -1, 0)
      );
      const hits = raycaster.intersectObject(orbitalMesh, false);
      expect(hits.length).toBeGreaterThan(0);
      const expectedU = (23.473 + 180) / 360;
      const expectedV = (0.674 + 90) / 180;
      expect(hits[0].uv?.x).toBeCloseTo(expectedU, 3);
      expect(hits[0].uv?.y).toBeCloseTo(expectedV, 3);

      // Step to ~72.8 km altitude and verify honest blue-grey night Earthshine vs Apollo 11 sun limits
      const xrRig = new THREE.Group();
      for (let i = 0; i < 98; i++) {
        exp.updateFrame({
          dtSec: 0.05,
          simDays: 9836,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
      }
      const alt72 = (latestTel as SurfaceWalkTelemetry | null)?.altitudeM ?? 0;
      expect(alt72).toBeGreaterThan(68_000);
      expect(alt72).toBeLessThan(78_000);

      const nightSnap = exp.getGroundDebugSnapshot!();
      expect(nightSnap.sunLightIntensity).toBe(0);
      expect(nightSnap.earthshineLightIntensity).toBeGreaterThan(0.2);
      expect(nightSnap.earthshineLightIntensity).toBeLessThan(1.0);
      const eCol = new THREE.Color(nightSnap.earthshineLightColorHex);
      expect(eCol.b).toBeGreaterThan(eCol.r);

      // Switch Apollo 11 light ON -> neutral warm sunlight capped well below blowout
      exp.commands.toggleApollo11Light();
      const apolloSnap = exp.getGroundDebugSnapshot!();
      expect(apolloSnap.sunLightIntensity).toBeGreaterThan(2.0);
      expect(apolloSnap.sunLightIntensity).toBeLessThanOrEqual(2.85);
      expect(apolloSnap.earthshineLightIntensity).toBe(0);

      // Verify procedural soil shader uses scalar (greyscale) detail gated below 5 km and no RGB noise
      const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
      expect(sceneSrc).toContain('smoothstep( 5000.0, 2000.0, soilCamDist )');
      expect(sceneSrc).not.toMatch(/liftedGlobal.*1\.48/);

      exp.dispose();
    } finally {
      env.restore();
    }
  });

  it('logs one warning and falls back gracefully without crashing when NASA map files are missing', () => {
    const env = setupFakeSurfaceDom({ failImageLoad: true });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9836,
        camera,
        domElement: createFakeDomElement(),
        maxAnisotropy: 8,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: vi.fn(),
        onCompleteExit: vi.fn(),
      });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const xrRig = new THREE.Group();
      expect(() =>
        exp.updateFrame({
          dtSec: 0.05,
          simDays: 9836,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        })
      ).not.toThrow();

      const snap = exp.getGroundDebugSnapshot!();
      expect(snap.orbitalGlobeVisible).toBe(true);
      const orbitalMesh = exp.scene.getObjectByName('OrbitalMoonGlobeMesh') as THREE.Mesh;
      const orbMat = orbitalMesh.material as THREE.MeshStandardMaterial;
      expect(orbMat.bumpMap).toBeNull();
      expect(orbMat.map).toBeTruthy();

      exp.dispose();
    } finally {
      warnSpy.mockRestore();
      env.restore();
    }
  });

  it('verifies Vertical Speed units are per real second with a time-sped-up note, Earthshine line, and NASA SVS credit in SurfaceWalkHud', () => {
    const s0 = evaluateDescentProfile(4.9, 40, 110_000);
    const dt = 0.001;
    const s1 = evaluateDescentProfile(4.9 + dt, 40, 110_000);
    const finiteDiffMs = (s0.altitudeM - s1.altitudeM) / dt;
    expect(s0.verticalSpeedMs).toBeCloseTo(finiteDiffMs, 0);

    const hudSrc = readProjectFile('src/components/SurfaceWalkHud.tsx');
    expect(hudSrc).toContain('Lunar night here: lit by Earthshine');
    expect(hudSrc).toContain('(time sped up)');
    expect(hudSrc).toContain('NASA_MOON_MAP_ATTRIBUTION');
    expect(NASA_MOON_MAP_ATTRIBUTION).toBe(
      'Moon map and heights: NASA Scientific Visualization Studio, LRO LROC and LOLA'
    );
  });
});
