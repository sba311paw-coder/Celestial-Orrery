import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { computeLunarSurfaceSkyState } from '../../surface/surfaceAstronomy';
import {
  evaluateDescentProfile,
  LUNAR_WALK_SPEED_MS,
} from '../../surface/surfaceLocomotion';
import { TRANQUILITY_BASE_SITE } from '../../surface/surfaceSites';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import {
  isSurfaceWalkMovementCode,
  SURFACE_WALK_MOVEMENT_CODES,
} from '../../surface/surfaceWalkKeys';
import {
  createMoonSurfaceExperience,
  LUNAR_TURN_SPEED_RAD_S,
} from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function findLunarDaySimDays(): number {
  const solar = STAR_SYSTEMS[0];
  for (let d = 9836; d < 9836 + 32; d += 0.5) {
    const s = computeLunarSurfaceSkyState(
      solar,
      d,
      TRANQUILITY_BASE_SITE.latDeg,
      TRANQUILITY_BASE_SITE.lonDeg
    );
    if (s.sunElevationDeg > 18) {
      return d;
    }
  }
  return 9850;
}

function setupMockDomEnv() {
  const captureListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  const bubbleListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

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
      const bucket = isCaptureOption(opts) ? captureListeners : bubbleListeners;
      if (!bucket.has(ev)) bucket.set(ev, new Set());
      bucket.get(ev)!.add(fn);
    },
    removeEventListener: (
      ev: string,
      fn: EventListenerOrEventListenerObject,
      opts?: boolean | EventListenerOptions
    ) => {
      const bucket = isCaptureOption(opts) ? captureListeners : bubbleListeners;
      bucket.get(ev)?.delete(fn);
    },
  };

  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_v: string) {
      // skip network fetch in unit test
    }
  }

  (globalThis as { window?: unknown }).window = fakeWindow;
  (globalThis as { document?: unknown }).document = fakeDoc;
  (globalThis as { Image?: unknown }).Image = FakeImage;

  const dispatchKey = (evName: 'keydown' | 'keyup', code: string, key: string) => {
    let stopped = false;
    let prevented = false;
    const evObj = {
      code,
      key,
      repeat: false,
      target: {},
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation: () => {
        stopped = true;
      },
      stopImmediatePropagation: () => {
        stopped = true;
      },
    };
    for (const fn of Array.from(captureListeners.get(evName) ?? [])) {
      if (typeof fn === 'function') fn(evObj as unknown as Event);
    }
    return { stopped, prevented };
  };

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

  return { dispatchKey, restore };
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

describe('Prompt 21a5: orbital Moon globe visibility, honest day/Earthshine light, smooth hand-over, and key turning', () => {
  it('keeps the orbital Moon globe visible & hit by center ray across 100 km -> 300 m, lit by Sun in day and dimmer Earthshine in lunar night', () => {
    const env = setupMockDomEnv();
    try {
      const solar = STAR_SYSTEMS[0];
      const nightSimDays = 9836;
      const daySimDays = findLunarDaySimDays();

      const nightSky = computeLunarSurfaceSkyState(
        solar,
        nightSimDays,
        TRANQUILITY_BASE_SITE.latDeg,
        TRANQUILITY_BASE_SITE.lonDeg
      );
      const daySky = computeLunarSurfaceSkyState(
        solar,
        daySimDays,
        TRANQUILITY_BASE_SITE.latDeg,
        TRANQUILITY_BASE_SITE.lonDeg
      );
      expect(nightSky.sunElevationDeg).toBeLessThan(0);
      expect(daySky.sunElevationDeg).toBeGreaterThan(15);

      const xrRig = new THREE.Group();
      const cameraNight = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      let latestNightTelemetry: SurfaceWalkTelemetry | null = null;
      const expNight = createMoonSurfaceExperience({
        system: solar,
        simDays: nightSimDays,
        camera: cameraNight,
        domElement: createFakeDomElement(),
        maxAnisotropy: 4,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: (t) => {
          latestNightTelemetry = t;
        },
        onCompleteExit: vi.fn(),
      });

      // Step into ~100 km altitude (around ~1.2 s elapsed)
      for (let i = 0; i < 24; i++) {
        expNight.updateFrame({
          dtSec: 0.05,
          simDays: nightSimDays,
          system: solar,
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
      }

      const night100Snap = expNight.getGroundDebugSnapshot!();
      expect(night100Snap.orbitalGlobeVisible).toBe(true);
      expect(night100Snap.orbitalMoonOpacity).toBe(1);
      expect(night100Snap.orbitalMoonTransparent).toBe(false);
      // Lunar night uses Earthshine from earthDirLocal and turns sunLight off
      expect(night100Snap.sunLightIntensity).toBe(0);
      expect(night100Snap.earthshineLightIntensity).toBeGreaterThan(0.2);
      const dirDot =
        night100Snap.earthshineDir.x * nightSky.earthDirLocal.x +
        night100Snap.earthshineDir.y * nightSky.earthDirLocal.y +
        night100Snap.earthshineDir.z * nightSky.earthDirLocal.z;
      expect(dirDot).toBeGreaterThan(0.95);
      expect((latestNightTelemetry as SurfaceWalkTelemetry | null)?.isLunarNight).toBe(true);

      // Verify orbital globe mesh is tangent to (0, 0, 0) without -1 km chord sag and intersects center ray
      const orbitalPivot = expNight.scene.children.find(
        (c) => Math.abs(c.position.y + TRANQUILITY_BASE_SITE.bodyRadiusM) < 100
      );
      expect(orbitalPivot).toBeDefined();
      orbitalPivot!.updateMatrixWorld(true);
      cameraNight.updateMatrixWorld(true);

      const raycaster = new THREE.Raycaster();
      const centerDownHits = (() => {
        raycaster.set(new THREE.Vector3(0, 500, 0), new THREE.Vector3(0, -1, 0));
        return raycaster.intersectObject(orbitalPivot!, true);
      })();
      expect(centerDownHits.length).toBeGreaterThan(0);
      expect(Math.abs(centerDownHits[0].point.y)).toBeLessThan(1.0);

      const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(cameraNight.quaternion);
      raycaster.set(cameraNight.position, forwardDir);
      raycaster.near = cameraNight.near;
      raycaster.far = cameraNight.far;
      expect(raycaster.intersectObject(orbitalPivot!, true).length).toBeGreaterThan(0);

      // Switching Apollo 11 light ON during descent immediately lights the orbital globe with morning sun
      const apolloOn = expNight.commands.toggleApollo11Light();
      expect(apolloOn).toBe(true);
      expNight.updateFrame({
        dtSec: 0.05,
        simDays: nightSimDays,
        system: solar,
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });
      const apolloDescentSnap = expNight.getGroundDebugSnapshot!();
      expect(apolloDescentSnap.apollo11LightActive).toBe(true);
      expect(apolloDescentSnap.sunLightIntensity).toBeGreaterThan(2.5);
      expect(apolloDescentSnap.earthshineLightIntensity).toBe(0);
      expect((latestNightTelemetry as SurfaceWalkTelemetry | null)?.sunElevationDeg).toBeCloseTo(
        10,
        1
      );

      // Toggle Apollo 11 light back OFF before stepping down through 20 km -> 2 km -> 300 m
      expNight.commands.toggleApollo11Light();
      let seen20km = false;
      let seen2km = false;
      let seen300m = false;
      let prevTerrainOpacity = 0;

      for (let i = 0; i < 820; i++) {
        expNight.updateFrame({
          dtSec: 0.05,
          simDays: nightSimDays,
          system: solar,
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
        const alt = (latestNightTelemetry as SurfaceWalkTelemetry | null)?.altitudeM ?? 0;
        const gSnap = expNight.getGroundDebugSnapshot!();
        const horizonDist = Math.sqrt(
          2 * TRANQUILITY_BASE_SITE.bodyRadiusM * Math.max(10, alt)
        );
        if (alt > 18_000 && alt < 22_000 && !seen20km) {
          seen20km = true;
          expect(gSnap.orbitalGlobeVisible).toBe(true);
          expect(gSnap.cameraFar).toBeGreaterThan(horizonDist);
        }
        if (alt <= 2_000 && alt > 1_200 && !seen2km) {
          seen2km = true;
          expect(gSnap.orbitalGlobeVisible).toBe(true);
          expect(gSnap.orbitalMoonOpacity).toBe(1);
          expect(gSnap.cameraFar).toBeGreaterThan(horizonDist);
        }
        if (alt <= 2_000 && alt >= 350) {
          expect(gSnap.orbitalGlobeVisible).toBe(true);
          expect(gSnap.orbitalMoonTransparent).toBe(false);
          expect(gSnap.terrainOpacity).toBeGreaterThanOrEqual(prevTerrainOpacity - 1e-6);
          prevTerrainOpacity = gSnap.terrainOpacity;
        }
        if (alt <= 320 && alt > 200 && !seen300m) {
          seen300m = true;
          expect(gSnap.terrainOpacity).toBeCloseTo(1, 2);
          // Distant globe skirt stays behind terrain so horizon never turns into a black band
          expect(gSnap.orbitalGlobeVisible).toBe(true);
          expect(gSnap.cameraFar).toBeGreaterThan(horizonDist);
        }
        if ((latestNightTelemetry as SurfaceWalkTelemetry | null)?.phase === 'surface') {
          break;
        }
      }
      expect(seen20km).toBe(true);
      expect(seen2km).toBe(true);
      expect(seen300m).toBe(true);
      expect(evaluateDescentProfile(40, 40, 110_000).altitudeM).toBe(0);
      expNight.dispose();

      // Now verify daytime 100 km descent uses real sunlight and zero Earthshine, much brighter than night
      const cameraDay = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      const expDay = createMoonSurfaceExperience({
        system: solar,
        simDays: daySimDays,
        camera: cameraDay,
        domElement: createFakeDomElement(),
        maxAnisotropy: 4,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: vi.fn(),
        onCompleteExit: vi.fn(),
      });
      for (let i = 0; i < 24; i++) {
        expDay.updateFrame({
          dtSec: 0.05,
          simDays: daySimDays,
          system: solar,
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
      }
      const day100Snap = expDay.getGroundDebugSnapshot!();
      expect(day100Snap.orbitalGlobeVisible).toBe(true);
      expect(day100Snap.sunLightIntensity).toBeGreaterThan(2.5);
      expect(day100Snap.earthshineLightIntensity).toBe(0);
      expect(night100Snap.earthshineLightIntensity).toBeLessThan(
        day100Snap.sunLightIntensity * 0.45
      );
      expDay.dispose();
    } finally {
      env.restore();
    }
  });

  it('turns smoothly with ArrowLeft/ArrowRight and Q/E (~90 deg/s) without walking horizontally, while A/D still strafe', () => {
    expect(SURFACE_WALK_MOVEMENT_CODES.has('KeyQ')).toBe(true);
    expect(SURFACE_WALK_MOVEMENT_CODES.has('KeyE')).toBe(true);
    expect(isSurfaceWalkMovementCode('ArrowLeft')).toBe(true);
    expect(isSurfaceWalkMovementCode('ArrowRight')).toBe(true);

    const env = setupMockDomEnv();
    try {
      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      let latestWalkedM = 0;
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9836,
        camera,
        domElement: createFakeDomElement(),
        maxAnisotropy: 4,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: (snap) => {
          latestWalkedM = snap.distanceWalkedM;
        },
        onCompleteExit: vi.fn(),
      });

      exp.commands.skipToSurface();
      const xrRig = new THREE.Group();
      const tickFrames = (count: number) => {
        for (let i = 0; i < count; i++) {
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
      };

      tickFrames(1);
      const s0 = exp.getCameraSnapshotForDebug!();

      // Hold ArrowRight for 1.0 s -> turns right ~90 deg (-PI/2), zero XZ motion
      const rightRes = env.dispatchKey('keydown', 'ArrowRight', 'ArrowRight');
      expect(rightRes.stopped).toBe(true);
      tickFrames(20);
      env.dispatchKey('keyup', 'ArrowRight', 'ArrowRight');

      const sRight = exp.getCameraSnapshotForDebug!();
      expect(sRight.yawRad - s0.yawRad).toBeCloseTo(-LUNAR_TURN_SPEED_RAD_S * 1.0, 2);
      expect(Math.hypot(sRight.x - s0.x, sRight.z - s0.z)).toBe(0);
      expect(latestWalkedM).toBe(0);
      const camFwdAfterRight = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      expect(camFwdAfterRight.x).toBeGreaterThan(0.95);

      // Hold ArrowLeft for 1.0 s -> turns back left ~90 deg (+PI/2), zero XZ motion
      env.dispatchKey('keydown', 'ArrowLeft', 'ArrowLeft');
      tickFrames(20);
      env.dispatchKey('keyup', 'ArrowLeft', 'ArrowLeft');
      const sLeft = exp.getCameraSnapshotForDebug!();
      expect(sLeft.yawRad).toBeCloseTo(s0.yawRad, 2);
      expect(Math.hypot(sLeft.x - s0.x, sLeft.z - s0.z)).toBe(0);

      // Hold KeyE for 1.0 s -> turns right ~90 deg, zero XZ motion
      const eRes = env.dispatchKey('keydown', 'KeyE', 'e');
      expect(eRes.stopped).toBe(true);
      tickFrames(20);
      env.dispatchKey('keyup', 'KeyE', 'e');
      const sE = exp.getCameraSnapshotForDebug!();
      expect(sE.yawRad - sLeft.yawRad).toBeCloseTo(-Math.PI / 2, 2);
      expect(Math.hypot(sE.x - s0.x, sE.z - s0.z)).toBe(0);

      // Hold KeyQ for 1.0 s -> turns back left ~90 deg, zero XZ motion
      const qRes = env.dispatchKey('keydown', 'KeyQ', 'q');
      expect(qRes.stopped).toBe(true);
      tickFrames(20);
      env.dispatchKey('keyup', 'KeyQ', 'q');
      const sQ = exp.getCameraSnapshotForDebug!();
      expect(sQ.yawRad).toBeCloseTo(s0.yawRad, 2);
      expect(Math.hypot(sQ.x - s0.x, sQ.z - s0.z)).toBe(0);

      // KeyD strafes sideways +X without rotating yaw
      env.dispatchKey('keydown', 'KeyD', 'd');
      tickFrames(20);
      env.dispatchKey('keyup', 'KeyD', 'd');
      const sStrafeD = exp.getCameraSnapshotForDebug!();
      expect(sStrafeD.x - s0.x).toBeGreaterThan(LUNAR_WALK_SPEED_MS * 0.7);
      expect(Math.abs(sStrafeD.z - s0.z)).toBeLessThan(0.05);
      expect(sStrafeD.yawRad).toBeCloseTo(s0.yawRad, 4);

      // KeyA strafes sideways -X back toward start
      env.dispatchKey('keydown', 'KeyA', 'a');
      tickFrames(20);
      env.dispatchKey('keyup', 'KeyA', 'a');
      const sStrafeA = exp.getCameraSnapshotForDebug!();
      expect(sStrafeA.x).toBeLessThan(sStrafeD.x - LUNAR_WALK_SPEED_MS * 0.6);
      expect(sStrafeA.yawRad).toBeCloseTo(s0.yawRad, 4);

      exp.dispose();
    } finally {
      env.restore();
    }
  });

  it('exposes Apollo 11 light during descent, Earthshine lunar night text, and turn key hints in SurfaceWalkHud', () => {
    const hudSrc = readProjectFile('src/components/SurfaceWalkHud.tsx');
    expect(hudSrc).toContain('Lunar night here: lit by Earthshine');
    expect(hudSrc).toContain('Q E / Left-Right turn');
    const descentSection = hudSrc.slice(
      hudSrc.indexOf('isDescending || isAscending'),
      hudSrc.indexOf('Transient On-Landing Walk Hint')
    );
    expect(descentSection).toContain('onToggleApollo11Light');
    expect(descentSection).toContain('Apollo 11 light');
  });
});
