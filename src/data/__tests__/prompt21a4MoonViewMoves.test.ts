import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { LUNAR_WALK_SPEED_MS } from '../../surface/surfaceLocomotion';
import { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import { createMoonSurfaceExperience } from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 21a4: Moon walk moves the rendered camera view and updates Lander distance', () => {
  it('holding W for 2 s moves camera.matrixWorld and view-space LM distance >= 1.5 m even when camera is parented to xrRig outside surface scene', () => {
    const captureListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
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

    const isCaptureOption = (opts?: boolean | AddEventListenerOptions) =>
      typeof opts === 'boolean' ? opts : Boolean(opts?.capture);

    const fakeWindow = {
      addEventListener: (
        ev: string,
        fn: EventListenerOrEventListenerObject,
        opts?: boolean | AddEventListenerOptions
      ) => {
        if (!isCaptureOption(opts)) return;
        if (!captureListeners.has(ev)) captureListeners.set(ev, new Set());
        captureListeners.get(ev)!.add(fn);
      },
      removeEventListener: (
        ev: string,
        fn: EventListenerOrEventListenerObject,
        opts?: boolean | AddEventListenerOptions
      ) => {
        if (!isCaptureOption(opts)) return;
        captureListeners.get(ev)?.delete(fn);
      },
    };

    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        // No network fetch in unit test
      }
    }

    (globalThis as { window?: unknown }).window = fakeWindow;
    (globalThis as { document?: unknown }).document = fakeDoc;
    (globalThis as { Image?: unknown }).Image = FakeImage;

    let simNowMs = 1000;
    const perfNowSpy = vi.spyOn(performance, 'now').mockImplementation(() => simNowMs);

    try {
      // Replicate OrreryViewport camera hierarchy: camera is a child of xrRig inside orreryScene
      const orreryScene = new THREE.Scene();
      const xrRig = new THREE.Group();
      orreryScene.add(xrRig);
      const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
      camera.position.set(14.0, 0.5, 2.0);
      xrRig.add(camera);
      orreryScene.updateMatrixWorld();

      let latestTelemetry: SurfaceWalkTelemetry | null = null;
      const domElement = {
        tabIndex: -1,
        focus: vi.fn(),
        getAttribute: () => null,
        setAttribute: vi.fn(),
        removeAttribute: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      } as unknown as HTMLElement;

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

      exp.commands.skipToSurface();

      // Advance 1 initial frame on the surface to settle initial telemetry and camera matrixWorld
      exp.updateFrame({
        dtSec: 1 / 60,
        simDays: 9836,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

      // Verify WebGLRenderer's exact check (scene.updateMatrixWorld() alone would leave camera stale if updateFrame didn't sync it)
      exp.scene.updateMatrixWorld();
      const startCamWorldPos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
      const startLmInView = new THREE.Vector3(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
      const startLanderDist = latestTelemetry!.landerDistanceM;
      const startWalked = latestTelemetry!.distanceWalkedM;

      expect(startLanderDist).toBeCloseTo(9.15, 2);
      expect(startLanderDist.toFixed(1)).toBe('9.2');
      expect(startCamWorldPos.z).toBeCloseTo(11.5, 2);

      // Hold W for 2 simulated seconds (120 frames at 60 Hz)
      const wKeyEvent = {
        code: 'KeyW',
        key: 'w',
        repeat: false,
        target: null,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        stopImmediatePropagation: vi.fn(),
      } as unknown as KeyboardEvent;

      for (const fn of captureListeners.get('keydown') ?? []) {
        if (typeof fn === 'function') fn(wKeyEvent);
      }

      for (let frame = 0; frame < 120; frame++) {
        simNowMs += 1000 / 60;
        exp.updateFrame({
          dtSec: 1 / 60,
          simDays: 9836,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
        // Mirror WebGLRenderer.render(): scene.updateMatrixWorld() runs, NOT camera.updateMatrixWorld() because camera.parent === xrRig
        exp.scene.updateMatrixWorld();
      }
      // Push one final telemetry frame past 65 ms cadence if the last frame fell in between pushes
      simNowMs += 70;
      exp.updateFrame({
        dtSec: 1 / 60,
        simDays: 9836,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

      const endCamWorldPos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
      const endLmInView = new THREE.Vector3(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
      const endLanderDist = latestTelemetry!.landerDistanceM;
      const endWalked = latestTelemetry!.distanceWalkedM;

      const camMoveDist = endCamWorldPos.distanceTo(startCamWorldPos);
      const lmApproachViewZ = endLmInView.z - startLmInView.z; // LM moves from -11.5 toward -9.2 in view Z
      const walkedDelta = endWalked - startWalked;
      const landerShrink = startLanderDist - endLanderDist;

      expect(LUNAR_WALK_SPEED_MS).toBe(1.15);
      expect(camMoveDist).toBeGreaterThanOrEqual(1.5);
      expect(lmApproachViewZ).toBeGreaterThanOrEqual(1.5);
      expect(walkedDelta).toBeGreaterThanOrEqual(1.5);
      expect(landerShrink).toBeCloseTo(walkedDelta, 2);
      expect(endLanderDist).toBeLessThan(startLanderDist - 1.5);

      exp.dispose();
    } finally {
      perfNowSpy.mockRestore();
      (globalThis as { window?: unknown }).window = origWindow;
      (globalThis as { document?: unknown }).document = origDoc;
      (globalThis as { Image?: unknown }).Image = origImage;
    }
  });

  it('ensures OrreryViewport syncs camera matrices for activeSurfaceWalk without resetting camera while walk is open and HUD shows Lander distance', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    const hudSrc = readProjectFile('src/components/SurfaceWalkHud.tsx');

    // Before rendering activeSurfaceWalk.scene, desktop path syncs xrRig + camera world matrices
    const surfaceRenderBlockStart = viewportSrc.indexOf('if (activeSurfaceWalk) {');
    const surfaceRenderBlockEnd = viewportSrc.indexOf('return;\n      }', surfaceRenderBlockStart);
    expect(surfaceRenderBlockStart).toBeGreaterThan(-1);
    expect(surfaceRenderBlockEnd).toBeGreaterThan(surfaceRenderBlockStart);

    const surfaceBlock = viewportSrc.slice(surfaceRenderBlockStart, surfaceRenderBlockEnd);
    expect(surfaceBlock).toContain('xrRig.updateMatrix()');
    expect(surfaceBlock).toContain('camera.updateMatrixWorld(true)');
    expect(surfaceBlock).toContain('renderer.render(activeSurfaceWalk.scene, camera)');

    // HUD displays Lander distance readout
    expect(hudSrc).toContain('Lander:');
    expect(hudSrc).toContain('telemetry?.landerDistanceM ?? 9.2');
  });
});
