import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { createLunarTerrainField } from '../../surface/surfaceCraterField';
import {
  TRANQUILITY_BASE_ATTRIBUTION,
  TRANQUILITY_BASE_CRATERS_ATTRIBUTION,
  TRANQUILITY_BASE_SITE,
} from '../../surface/surfaceSites';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import {
  APOLLO11_SUN_ELEVATION_DEG,
  computeApollo11SunDirLocal,
  computeDetailLayerParams,
  createMoonSurfaceExperience,
  SHADOW_HALF_EXTENT_M,
} from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 21a2: Moon walk soil, Little West / West craters, sharp shadows, and immediate walk', () => {
  it('places Little West (~33 m wide, ~60 m E) and West (~190 m wide, ~400 m E) craters with crisp bowls & rims', () => {
    const field = createLunarTerrainField(TRANQUILITY_BASE_SITE.bodyRadiusM, 3_200);
    const littleWest = field.craters.find((c) => Math.abs(c.x - 60) < 2 && Math.abs(c.z) < 2);
    const westCrater = field.craters.find((c) => Math.abs(c.x - 400) < 5 && Math.abs(c.z) < 5);

    expect(littleWest).toBeDefined();
    expect(littleWest!.radiusM * 2).toBeCloseTo(33, 1);
    expect(littleWest!.rimHeightM).toBeGreaterThan(0.6);
    expect(littleWest!.depthM).toBeGreaterThan(2.5);

    expect(westCrater).toBeDefined();
    expect(westCrater!.radiusM * 2).toBeCloseTo(190, 1);
    expect(westCrater!.rimHeightM).toBeGreaterThan(2.5);
    expect(westCrater!.depthM).toBeGreaterThan(12);

    // Center of Little West is significantly deeper than its rim
    const lwCenterY = field.groundHeightAt(littleWest!.x, littleWest!.z);
    const lwRimY = field.groundHeightAt(littleWest!.x - littleWest!.radiusM, littleWest!.z);
    expect(lwRimY - lwCenterY).toBeGreaterThan(2.5);

    // Fresh crater interiors/rims have nonzero soil darkening
    expect(field.craterDarkeningAt(littleWest!.x, littleWest!.z)).toBeGreaterThan(0.1);

    // Provenance keeps original terrain line and adds Apollo 11 crater map line
    expect(TRANQUILITY_BASE_SITE.attributionLine).toBe(TRANQUILITY_BASE_ATTRIBUTION);
    expect(TRANQUILITY_BASE_SITE.craterAttributionLine).toBe(
      'Little West and West craters placed from Apollo 11 maps.'
    );
    expect(TRANQUILITY_BASE_CRATERS_ATTRIBUTION).toBe(
      'Little West and West craters placed from Apollo 11 maps.'
    );
  });

  it('uses <= 1 m spacing in the fine detail terrain layer and 150 m shadow box', () => {
    const desktopDetail = computeDetailLayerParams(false);
    const softGlDetail = computeDetailLayerParams(true);

    expect(desktopDetail.stepM).toBeLessThanOrEqual(1.0);
    expect(desktopDetail.halfExtentM).toBe(150);
    expect(softGlDetail.stepM).toBeLessThanOrEqual(1.0);
    expect(SHADOW_HALF_EXTENT_M).toBe(150);

    const apolloSun = computeApollo11SunDirLocal();
    expect(apolloSun.x).toBeGreaterThan(0.95); // East (+X)
    const elevDeg = (Math.asin(apolloSun.y) * 180) / Math.PI;
    expect(elevDeg).toBeCloseTo(APOLLO11_SUN_ELEVATION_DEG, 1);
  });

  it('focuses canvas automatically on landing, walks on WASD without a click, shifts detail patch, and toggles Apollo 11 light cleanly', () => {
    const winListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const domListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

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

    const fakeDoc = {
      createElement: (tag: string) => {
        if (tag === 'canvas') {
          return { width: 256, height: 256, getContext: () => fakeCtx };
        }
        return { addEventListener: vi.fn(), removeEventListener: vi.fn() };
      },
      createElementNS: () => ({
        crossOrigin: '',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        src: '',
      }),
    };

    const fakeWindow = {
      addEventListener: (ev: string, fn: EventListenerOrEventListenerObject) => {
        if (!winListeners.has(ev)) winListeners.set(ev, new Set());
        winListeners.get(ev)!.add(fn);
      },
      removeEventListener: (ev: string, fn: EventListenerOrEventListenerObject) => {
        winListeners.get(ev)?.delete(fn);
      },
    };

    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        // skip network fetch
      }
    }

    (globalThis as { window?: unknown }).window = fakeWindow;
    (globalThis as { document?: unknown }).document = fakeDoc;
    (globalThis as { Image?: unknown }).Image = FakeImage;

    try {
      const focusSpy = vi.fn();
      const domElement = {
        tabIndex: -1,
        getAttribute: () => null,
        setAttribute: vi.fn(),
        removeAttribute: vi.fn(),
        focus: focusSpy,
        addEventListener: (ev: string, fn: EventListenerOrEventListenerObject) => {
          if (!domListeners.has(ev)) domListeners.set(ev, new Set());
          domListeners.get(ev)!.add(fn);
        },
        removeEventListener: (ev: string, fn: EventListenerOrEventListenerObject) => {
          domListeners.get(ev)?.delete(fn);
        },
      } as unknown as HTMLElement;

      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      let latestTelemetry: SurfaceWalkTelemetry | null = null;

      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9836,
        camera,
        domElement,
        maxAnisotropy: 4,
        isSoftwareGl: false,
        environmentTexture: null,
        onTelemetry: (snap) => {
          latestTelemetry = snap;
        },
        onCompleteExit: vi.fn(),
      });

      // Focused automatically on init and again on surface touchdown
      expect(domElement.tabIndex).toBe(0);
      expect(focusSpy).toHaveBeenCalled();
      const focusCallsBeforeLanding = focusSpy.mock.calls.length;

      exp.commands.skipToSurface();
      expect(focusSpy.mock.calls.length).toBeGreaterThan(focusCallsBeforeLanding);

      const startPos = exp.getCameraSnapshotForDebug!();
      const debugSnap0 = exp.getGroundDebugSnapshot!();
      expect(debugSnap0.detailStepM).toBeLessThanOrEqual(1.0);
      expect(debugSnap0.shadowHalfExtentM).toBe(150);
      expect(debugSnap0.terrainCastShadow).toBe(true);
      expect(debugSnap0.detailCastShadow).toBe(true);

      // Soil base material color is warm-neutral grey (b <= r, never blue-tinted)
      const soilColor = new THREE.Color(debugSnap0.soilMaterialColorHex);
      expect(soilColor.b).toBeLessThanOrEqual(soilColor.r);

      // Simulate pressing W without clicking canvas first
      const keyDownHandlers = Array.from(winListeners.get('keydown') ?? []);
      expect(keyDownHandlers.length).toBe(1);
      const handler = keyDownHandlers[0] as (ev: KeyboardEvent) => void;
      handler({
        code: 'KeyW',
        repeat: false,
        target: domElement,
        preventDefault: vi.fn(),
      } as unknown as KeyboardEvent);

      const xrRig = new THREE.Group();
      // Walk forward ~5 seconds (> 6 m) to move astronaut and shift detail center
      for (let i = 0; i < 120; i++) {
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

      const movedPos = exp.getCameraSnapshotForDebug!();
      const walkedDist = Math.hypot(movedPos.x - startPos.x, movedPos.z - startPos.z);
      expect(walkedDist).toBeGreaterThan(6);

      const debugSnap1 = exp.getGroundDebugSnapshot!();
      expect(
        Math.hypot(
          debugSnap1.detailCenterX - debugSnap0.detailCenterX,
          debugSnap1.detailCenterZ - debugSnap0.detailCenterZ
        )
      ).toBeGreaterThanOrEqual(6);

      // Toggle Apollo 11 morning light (~10 deg high in East, pure white daylight without blue tint)
      const active = exp.commands.toggleApollo11Light();
      expect(active).toBe(true);
      exp.updateFrame({
        dtSec: 0.016,
        simDays: 9836,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

      const apolloSnap = exp.getGroundDebugSnapshot!();
      expect(apolloSnap.apollo11LightActive).toBe(true);
      const sunCol = new THREE.Color(apolloSnap.sunLightColorHex);
      expect(sunCol.b).toBeLessThanOrEqual(sunCol.r);
      const pushedTelemetry = latestTelemetry as SurfaceWalkTelemetry | null;
      expect(pushedTelemetry?.sunElevationDeg).toBeCloseTo(10, 1);

      exp.dispose();
    } finally {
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
    }
  });

  it('includes the transient walk hint, Apollo 11 light button, lunar night notice, and crater attribution in SurfaceWalkHud', () => {
    const hudSrc = readProjectFile('src/components/SurfaceWalkHud.tsx');
    expect(hudSrc).toContain('W A S D or arrows to walk, drag to look, Space to hop');
    expect(hudSrc).toContain('Apollo 11 light');
    expect(hudSrc).toContain('Lunar night');
    expect(hudSrc).toContain('TRANQUILITY_BASE_CRATERS_ATTRIBUTION');
  });
});
