import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  computeDetailLayerParams,
  computeShadowBorderFade,
  computeShadowMapSize,
  createMoonSurfaceExperience,
  SHADOW_CAMERA_HALF_EXTENT_M,
  SHADOW_MAP_SIZE_DESKTOP,
  SHADOW_MAP_SIZE_MOBILE,
} from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

type ListenerFn = (evt: unknown) => void;

function setupMockDomEnv(options?: { innerWidth?: number; coarsePointer?: boolean }) {
  const origWindow = (globalThis as { window?: unknown }).window;
  const origDoc = (globalThis as { document?: unknown }).document;
  const origImage = (globalThis as { Image?: unknown }).Image;

  const winListeners = new Map<string, ListenerFn[]>();
  const addWin = (type: string, fn: ListenerFn) => {
    const list = winListeners.get(type) ?? [];
    list.push(fn);
    winListeners.set(type, list);
  };
  const removeWin = (type: string, fn: ListenerFn) => {
    const list = winListeners.get(type);
    if (!list) return;
    winListeners.set(
      type,
      list.filter((l) => l !== fn)
    );
  };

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

  class FakeImage {
    crossOrigin = '';
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    addEventListener = vi.fn();
    removeEventListener = vi.fn();
    set src(_v: string) {
      // skip network fetch in unit test
    }
  }

  (globalThis as { window?: unknown }).window = {
    innerWidth: options?.innerWidth ?? 1440,
    matchMedia: (q: string) => ({
      matches: q.includes('coarse') ? Boolean(options?.coarsePointer) : false,
    }),
    addEventListener: addWin,
    removeEventListener: removeWin,
  };
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) =>
      tag === 'canvas'
        ? { width: 256, height: 256, getContext: () => fakeCtx }
        : { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    createElementNS: () => new FakeImage(),
  };
  (globalThis as { Image?: unknown }).Image = FakeImage;

  const dispatchWinKey = (type: 'keydown' | 'keyup', code: string) => {
    const evt = {
      code,
      key: code.replace(/^Key/, '').toLowerCase(),
      target: null,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      stopImmediatePropagation: vi.fn(),
    };
    for (const fn of winListeners.get(type) ?? []) {
      fn(evt);
    }
  };

  return {
    dispatchWinKey,
    restore: () => {
      if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = origWindow;
      if (origDoc === undefined) delete (globalThis as { document?: unknown }).document;
      else (globalThis as { document?: unknown }).document = origDoc;
      if (origImage === undefined) delete (globalThis as { Image?: unknown }).Image;
      else (globalThis as { Image?: unknown }).Image = origImage;
    },
  };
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

describe('Prompt 21a6d: soft, clean shadows on the Moon surface', () => {
  it('fits shadow camera tightly around the astronaut and follows them with texel-snapped tracking and edge fade', () => {
    const env = setupMockDomEnv({ innerWidth: 1440, coarsePointer: false });
    try {
      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.28, 4200);
      const xrRig = new THREE.Group();
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9850,
        camera,
        domElement: createFakeDomElement(),
        maxAnisotropy: 4,
        isSoftwareGl: false,
        environmentTexture: null,
        onTelemetry: vi.fn(),
        onCompleteExit: vi.fn(),
      });

      exp.commands.skipToSurface();
      exp.updateFrame({
        dtSec: 1 / 60,
        simDays: 9850,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

      const snap0 = exp.getGroundDebugSnapshot!();
      expect(snap0.shadowCameraHalfExtentM).toBe(SHADOW_CAMERA_HALF_EXTENT_M);
      expect(snap0.shadowCameraHalfExtentM).toBeLessThanOrEqual(75);
      expect(snap0.shadowCastingLightCount).toBe(1);

      const startCam = exp.getCameraSnapshotForDebug!();
      const texelSize = (snap0.shadowCameraHalfExtentM * 2) / snap0.shadowMapWidth;
      expect(Math.abs(snap0.shadowTargetX - startCam.x)).toBeLessThanOrEqual(texelSize + 1e-4);
      expect(Math.abs(snap0.shadowTargetZ - startCam.z)).toBeLessThanOrEqual(texelSize + 1e-4);

      // Walk forward and verify the shadow camera target tracks the astronaut tightly
      env.dispatchWinKey('keydown', 'KeyW');
      for (let i = 0; i < 120; i++) {
        exp.updateFrame({
          dtSec: 1 / 30,
          simDays: 9850,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
      }
      env.dispatchWinKey('keyup', 'KeyW');

      const afterCam = exp.getCameraSnapshotForDebug!();
      const snap1 = exp.getGroundDebugSnapshot!();
      expect(Math.hypot(afterCam.x - startCam.x, afterCam.z - startCam.z)).toBeGreaterThan(3);
      expect(Math.abs(snap1.shadowTargetX - afterCam.x)).toBeLessThanOrEqual(texelSize + 1e-4);
      expect(Math.abs(snap1.shadowTargetZ - afterCam.z)).toBeLessThanOrEqual(texelSize + 1e-4);

      // Border fade checks
      expect(computeShadowBorderFade(0.5, 0.5)).toBe(1);
      expect(computeShadowBorderFade(0.2, 0.8)).toBe(1);
      const midEdge = computeShadowBorderFade(0.07, 0.5);
      expect(midEdge).toBeGreaterThan(0.1);
      expect(midEdge).toBeLessThan(0.9);
      expect(computeShadowBorderFade(0, 0.5)).toBe(0);
      expect(computeShadowBorderFade(0.5, 1)).toBe(0);

      exp.dispose();
    } finally {
      env.restore();
    }
  });

  it('uses 2048 shadow map on desktop, 1024 or less on phones/software GL, and downscales under slow XR/phone frame times', () => {
    expect(computeShadowMapSize(false, false)).toBe(SHADOW_MAP_SIZE_DESKTOP);
    expect(computeShadowMapSize(false, true)).toBe(SHADOW_MAP_SIZE_MOBILE);
    expect(computeShadowMapSize(true, false)).toBe(SHADOW_MAP_SIZE_MOBILE);

    // Desktop
    {
      const env = setupMockDomEnv({ innerWidth: 1440, coarsePointer: false });
      try {
        const exp = createMoonSurfaceExperience({
          system: STAR_SYSTEMS[0],
          simDays: 9850,
          camera: new THREE.PerspectiveCamera(46, 1.6, 0.28, 4200),
          domElement: createFakeDomElement(),
          maxAnisotropy: 4,
          isSoftwareGl: false,
          environmentTexture: null,
          onTelemetry: vi.fn(),
          onCompleteExit: vi.fn(),
        });
        const snap = exp.getGroundDebugSnapshot!();
        expect(snap.shadowMapWidth).toBe(2048);
        expect(snap.shadowMapHeight).toBe(2048);
        exp.dispose();
      } finally {
        env.restore();
      }
    }

    // Phone viewport with adaptive downgrade check
    {
      const env = setupMockDomEnv({ innerWidth: 393, coarsePointer: true });
      try {
        const xrRig = new THREE.Group();
        const exp = createMoonSurfaceExperience({
          system: STAR_SYSTEMS[0],
          simDays: 9850,
          camera: new THREE.PerspectiveCamera(46, 0.46, 0.28, 4200),
          domElement: createFakeDomElement(),
          maxAnisotropy: 4,
          isSoftwareGl: false,
          environmentTexture: null,
          onTelemetry: vi.fn(),
          onCompleteExit: vi.fn(),
        });
        const snapInit = exp.getGroundDebugSnapshot!();
        expect(snapInit.shadowMapWidth).toBeLessThanOrEqual(1024);
        expect(snapInit.shadowMapHeight).toBeLessThanOrEqual(1024);

        exp.commands.skipToSurface();
        for (let i = 0; i < 48; i++) {
          exp.updateFrame({
            dtSec: 0.04,
            simDays: 9850,
            system: STAR_SYSTEMS[0],
            isXrPresenting: false,
            xrSession: null,
            xrRig,
            xrCamera: null,
          });
        }
        const snapSlow = exp.getGroundDebugSnapshot!();
        expect(snapSlow.shadowMapWidth).toBe(512);
        expect(snapSlow.shadowMapHeight).toBe(512);
        exp.dispose();
      } finally {
        env.restore();
      }
    }
  });

  it('uses a soft shadow filter with tuned bias/normalBias and leaves no square contact patch or seam inside the shadow frustum', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('renderer.shadowMap.type = THREE.PCFSoftShadowMap;');

    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    const hwSrc = readProjectFile('src/three/surfaceWalk/apollo11Hardware.ts');

    // Soft penumbra + border fade + no square contact decal planes
    expect(sceneSrc).toContain('sunLight.shadow.radius = 2.5;');
    expect(sceneSrc).toContain('sunLight.shadow.bias = -0.00035;');
    expect(sceneSrc).toContain('sunLight.shadow.normalBias = 0.025;');
    expect(sceneSrc).toContain('shadowmap_pars_fragment');
    expect(sceneSrc).toContain('_shFade');
    expect(sceneSrc.toLowerCase()).not.toContain('contactshadow');
    expect(hwSrc.toLowerCase()).not.toContain('contactshadow');

    // Softened bootprint material has no hard alphaTest square cutoff
    expect(hwSrc.slice(hwSrc.indexOf('const bootMat = trackMat'))).not.toContain('alphaTest');
    expect(hwSrc.slice(hwSrc.indexOf('const bootMat = trackMat'))).toContain('depthWrite: false');

    // Square detail-terrain hole seam sits strictly outside the ±60 m shadow frustum on both desktop & software GL
    expect(SHADOW_CAMERA_HALF_EXTENT_M).toBeLessThan(computeDetailLayerParams(false).coreHalfExtentM);
    expect(SHADOW_CAMERA_HALF_EXTENT_M).toBeLessThan(computeDetailLayerParams(true).coreHalfExtentM);
  });
});
