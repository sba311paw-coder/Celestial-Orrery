import { describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as THREE from 'three';
import {
  createVenusSurfaceExperience,
  evaluateVenusDescentCamY,
} from '../../three/surfaceWalk/venusSurfaceScene';
import { createMoonSurfaceExperience } from '../../three/surfaceWalk/moonSurfaceScene';
import { createMarsSurfaceExperience } from '../../three/surfaceWalk/marsSurfaceScene';
import { createTitanSurfaceExperience } from '../../three/surfaceWalk/titanSurfaceScene';
import { STAR_SYSTEMS } from '../systems';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar') ?? STAR_SYSTEMS[0];

function createEventTargetDom() {
  const listeners = new Map<string, Array<(ev: unknown) => void>>();
  return {
    addEventListener: vi.fn((type: string, fn: (ev: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    }),
    removeEventListener: vi.fn((type: string, fn: (ev: unknown) => void) => {
      const list = listeners.get(type);
      if (!list) return;
      listeners.set(type, list.filter((f) => f !== fn));
    }),
    dispatch(type: string, ev: unknown) {
      for (const fn of listeners.get(type) ?? []) fn(ev);
    },
    getAttribute: vi.fn(() => null),
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
  };
}

describe('Prompt 21b2e — Venus parachute release, smooth final approach, and walk tap guard', () => {
  it('shows the parachute drifting up and away and fading for ~1.5 s after 47 km with HUD line for ~2 s, lander visible below, and at most one lander visible', () => {
    const dom = createEventTargetDom();
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 24000);
    const xrRig = new THREE.Group();
    const telRef: { current: SurfaceWalkTelemetry | null } = { current: null };
    const onCompleteExit = vi.fn();

    const exp = createVenusSurfaceExperience({
      system: SOLAR_SYSTEM,
      simDays: 0,
      camera,
      domElement: dom as unknown as HTMLElement,
      maxAnisotropy: 4,
      isSoftwareGl: true,
      environmentTexture: null,
      onTelemetry: (snap) => {
        telRef.current = snap;
      },
      onCompleteExit,
    });

    const step = (dtSec = 0.05) =>
      exp.updateFrame({
        dtSec,
        simDays: 0,
        system: SOLAR_SYSTEM,
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

    const parachute = exp.scene.getObjectByName('venus_parachute_group') as THREE.Group;
    const descentLander = exp.scene.getObjectByName('venus_descent_lander') as THREE.Object3D;
    const groundedLander = exp.scene.getObjectByName('venera13_lander_procedural') as THREE.Object3D;
    expect(parachute).toBeDefined();
    expect(descentLander).toBeDefined();
    expect(groundedLander).toBeDefined();

    const chuteMesh = parachute.children[0] as THREE.Mesh;
    const chuteMat = chuteMesh.material as THREE.MeshStandardMaterial;

    let releaseTime = -1;
    let prevDist = 0;
    let prevDy = 0;
    let seenReleaseHud = false;
    let releaseHudClearedAfter = false;
    let chuteHiddenAt = -1;

    // Step through the entire 40 s descent at 20 Hz
    for (let i = 1; i <= 820; i++) {
      const t = i * 0.05;
      step(0.05);

      // At most one lander visible at every frame
      const visibleLanders = (descentLander.visible ? 1 : 0) + (groundedLander.visible ? 1 : 0);
      expect(visibleLanders).toBeLessThanOrEqual(1);

      const tel = telRef.current;
      if (releaseTime < 0 && tel && tel.altitudeM <= 47_000 && t > 15) {
        releaseTime = t;
        expect(parachute.visible).toBe(true);
        expect(descentLander.visible).toBe(true);
        expect(tel.descentStageLabel).toBe('Parachute released · 47 km');
        seenReleaseHud = true;
        prevDist = parachute.position.distanceTo(descentLander.position);
        prevDy = parachute.position.y - descentLander.position.y;
      } else if (releaseTime >= 0) {
        const dtSince = t - releaseTime;
        if (dtSince <= 1.4) {
          // Visible, moving up and away, fading out, lander visible below
          expect(parachute.visible).toBe(true);
          expect(descentLander.visible).toBe(true);
          const dist = parachute.position.distanceTo(descentLander.position);
          const dy = parachute.position.y - descentLander.position.y;
          expect(dist).toBeGreaterThanOrEqual(prevDist - 1e-4);
          expect(dy).toBeGreaterThanOrEqual(prevDy - 1e-4);
          expect(descentLander.position.y).toBeLessThan(parachute.position.y);
          expect(chuteMat.opacity).toBeLessThan(1);
          prevDist = dist;
          prevDy = dy;
        }
        if (chuteHiddenAt < 0 && !parachute.visible) {
          chuteHiddenAt = dtSince;
        }
        if (dtSince > 2.2 && !releaseHudClearedAfter && tel && tel.phase === 'descending') {
          expect(tel.descentStageLabel).toBe('Aerobrake free fall');
          releaseHudClearedAfter = true;
        }
      }
    }

    expect(seenReleaseHud).toBe(true);
    expect(releaseHudClearedAfter).toBe(true);
    // Canopy visible for 1 to 2 s after 47 km, then hidden
    expect(chuteHiddenAt).toBeGreaterThanOrEqual(1.45);
    expect(chuteHiddenAt).toBeLessThanOrEqual(2.0);
    expect(parachute.visible).toBe(false);
    expect(descentLander.visible).toBe(false);
    expect(groundedLander.visible).toBe(true);

    // Back to orbit exits cleanly and still shows at most one lander
    exp.commands.requestBackToOrbit();
    step(0.05);
    expect((descentLander.visible ? 1 : 0) + (groundedLander.visible ? 1 : 0)).toBeLessThanOrEqual(1);

    exp.dispose();
  });

  it('uses a smooth monotonic camera height curve from 30 s to 37 s holding at 25 m ± 2 with no speed-up', () => {
    const dt = 0.05;
    let prevY = evaluateVenusDescentCamY(30, 40, 0, 1.7, 25);
    let prevDownSpeed = Infinity;
    let prevLogRate = Infinity;

    for (let t = 30 + dt; t <= 40.0001; t += dt) {
      const y = evaluateVenusDescentCamY(t, 40, 0, 1.7, 25);
      // Camera height never goes up
      expect(y).toBeLessThanOrEqual(prevY + 1e-6);

      if (t <= 37.0001) {
        const downSpeed = (prevY - y) / dt;
        const logRate = (Math.log(prevY) - Math.log(y)) / dt;
        expect(downSpeed).toBeLessThanOrEqual(prevDownSpeed + 1e-5);
        expect(logRate).toBeLessThanOrEqual(prevLogRate + 1e-5);
        prevDownSpeed = downSpeed;
        prevLogRate = logRate;
      }
      prevY = y;
    }

    const holdY = evaluateVenusDescentCamY(37, 40, 0, 1.7, 25);
    expect(Math.abs(holdY - 25)).toBeLessThanOrEqual(2);
    expect(Math.abs(evaluateVenusDescentCamY(38.4, 40, 0, 1.7, 25) - 25)).toBeLessThanOrEqual(2);
    expect(evaluateVenusDescentCamY(40, 40, 0, 1.7, 25)).toBeCloseTo(1.7, 4);
  });

  it('ignores short canvas taps during Moon, Mars, Venus, and Titan walks and still exits on Back to orbit', () => {
    // 1. OrreryViewport guards onPointerDown, onPointerUp, onPointerMove, and onDoubleClick during active or loading surface walks
    const viewportSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/OrreryViewport.tsx'),
      'utf8'
    );
    expect(viewportSrc).toContain(
      'activeSurfaceWalk || surfaceWalkLoading || propsRef.current.surfaceWalkBodyId'
    );
    expect(viewportSrc).toMatch(
      /const onPointerDown = \(e: PointerEvent\) => \{[\s\S]{0,900}isSurfaceWalkBlocked\(\)/
    );
    expect(viewportSrc).toMatch(
      /const onPointerUp = \(e: PointerEvent\) => \{[\s\S]{0,1200}isSurfaceWalkBlocked\(\)/
    );
    expect(viewportSrc).toMatch(
      /const onPointerMove = \(e: PointerEvent\) => \{[\s\S]{0,750}isSurfaceWalkBlocked\(\)/
    );
    expect(viewportSrc).toMatch(
      /const onDoubleClick = \(e: MouseEvent\) => \{[\s\S]{0,400}isSurfaceWalkBlocked\(\)/
    );
    const guardMatches = viewportSrc.match(/isSurfaceWalkBlocked\(\)/g) ?? [];
    expect(guardMatches.length).toBeGreaterThanOrEqual(4);

    // 2. Short tap on canvas does not exit any of the 4 surface walks, and Back to orbit still does
    const factories = [
      { id: 'moon', create: createMoonSurfaceExperience },
      { id: 'mars', create: createMarsSurfaceExperience },
      { id: 'venus', create: createVenusSurfaceExperience },
      { id: 'titan', create: createTitanSurfaceExperience },
    ] as const;

    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevDocument = (globalThis as { document?: unknown }).document;
    const prevImage = (globalThis as { Image?: unknown }).Image;
    const fakeCanvas = () => ({
      width: 64,
      height: 64,
      getContext: () => ({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: '',
        textBaseline: '',
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        fillText: vi.fn(),
        clearRect: vi.fn(),
        beginPath: vi.fn(),
        arc: vi.fn(),
        ellipse: vi.fn(),
        roundRect: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        closePath: vi.fn(),
        stroke: vi.fn(),
        fill: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        createRadialGradient: () => ({ addColorStop: vi.fn() }),
        createLinearGradient: () => ({ addColorStop: vi.fn() }),
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h,
        }),
        putImageData: vi.fn(),
      }),
    });
    const fakeDoc = {
      createElement: () => fakeCanvas(),
      createElementNS: () => ({
        crossOrigin: '',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        src: '',
      }),
    };
    const fakeWindow = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        // Skip network fetch in unit test
      }
    }
    (globalThis as { window?: unknown }).window = fakeWindow;
    (globalThis as { document?: unknown }).document = fakeDoc;
    (globalThis as { Image?: unknown }).Image = FakeImage;

    try {
      for (const { id, create } of factories) {
        const dom = createEventTargetDom();
        const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 12000);
        const xrRig = new THREE.Group();
        const onCompleteExit = vi.fn();
        let latestPhase = 'descending';

        const exp = create({
          system: SOLAR_SYSTEM,
          simDays: 0,
          camera,
          domElement: dom as unknown as HTMLElement,
          maxAnisotropy: 4,
          isSoftwareGl: true,
          environmentTexture: null,
          onTelemetry: (snap) => {
            latestPhase = snap.phase;
          },
          onCompleteExit,
        });

        exp.commands.skipToSurface();
        exp.updateFrame({
          dtSec: 0.05,
          simDays: 0,
          system: SOLAR_SYSTEM,
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
        expect(latestPhase, id).toBe('surface');

        // Simulate a short tap on the ground
        dom.dispatch('pointerdown', { button: 0, pointerId: 1, clientX: 400, clientY: 500 });
        dom.dispatch('pointerup', { button: 0, pointerId: 1, clientX: 402, clientY: 501 });
        expect(onCompleteExit, id).not.toHaveBeenCalled();
        expect(latestPhase, id).toBe('surface');

        // Back to orbit still leaves the walk
        exp.commands.requestBackToOrbit();
        expect(exp.getCameraSnapshotForDebug?.().phase ?? latestPhase, id).toBe('ascending');
        for (let i = 0; i < 160 && onCompleteExit.mock.calls.length === 0; i++) {
          exp.updateFrame({
            dtSec: 0.05,
            simDays: 0,
            system: SOLAR_SYSTEM,
            isXrPresenting: false,
            xrSession: null,
            xrRig,
            xrCamera: null,
          });
        }
        expect(onCompleteExit, id).toHaveBeenCalledTimes(1);

        exp.dispose();
      }
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
      (globalThis as { document?: unknown }).document = prevDocument;
      (globalThis as { Image?: unknown }).Image = prevImage;
    }
  });
});
