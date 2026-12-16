import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  computeHorizonDistanceMeters,
  computeJumpHeightMeters,
  computeLunarSurfaceSkyState,
  EARTH_SURFACE_GRAVITY_MS2,
  MOON_SURFACE_GRAVITY_MS2,
} from '../../surface/surfaceAstronomy';
import { createLunarTerrainField } from '../../surface/surfaceCraterField';
import {
  createInitialAstronautState,
  evaluateDescentProfile,
  LUNAR_BOUNCE_PUSH_MS,
  LUNAR_WALK_SPEED_MS,
  stepAstronautLocomotion,
} from '../../surface/surfaceLocomotion';
import {
  TRANQUILITY_BASE_ATTRIBUTION,
  TRANQUILITY_BASE_SITE,
} from '../../surface/surfaceSites';
import { computeOrreryIsolationState } from '../../three/realSizeShowcase';
import { createMoonSurfaceExperience } from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Prompt 21a: Land on the Moon & Tranquility Base surface walk', () => {
  it('lazy-loads the surface scene and HUD dynamically without static entry imports', () => {
    const appSrc = readProjectFile('src/App.tsx');
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');

    const runtimeStaticImports = (src: string): string =>
      src
        .split('\n')
        .filter((line) => /^\s*import\s+(?!type\b)/.test(line))
        .join('\n');

    const appStatic = runtimeStaticImports(appSrc);
    const viewportStatic = runtimeStaticImports(viewportSrc);

    expect(appStatic).not.toContain('SurfaceWalkHud');
    expect(appStatic).not.toContain('moonSurfaceScene');
    expect(appSrc).toContain("import('./components/SurfaceWalkHud')");

    expect(viewportStatic).not.toContain('moonSurfaceScene');
    expect(viewportStatic).not.toContain('apollo11Hardware');
    expect(viewportStatic).not.toContain('lunarSkyDome');
    expect(viewportSrc).toContain("import('../three/surfaceWalk/moonSurfaceScene')");
  });

  it('uses exact Tranquility Base coordinates, gravity, albedo, orbit altitude, and attribution', () => {
    expect(TRANQUILITY_BASE_SITE.latDeg).toBeCloseTo(0.674, 3);
    expect(TRANQUILITY_BASE_SITE.lonDeg).toBeCloseTo(23.473, 3);
    expect(TRANQUILITY_BASE_SITE.gravityMs2).toBeCloseTo(1.62, 2);
    expect(TRANQUILITY_BASE_SITE.eyeHeightM).toBeCloseTo(1.7, 2);
    expect(TRANQUILITY_BASE_SITE.albedo).toBeCloseTo(0.12, 2);
    expect(TRANQUILITY_BASE_SITE.orbitAltitudeM).toBe(110_000);
    expect(TRANQUILITY_BASE_SITE.descentDurationSec).toBe(40);
    expect(TRANQUILITY_BASE_SITE.patchSizeM).toBeGreaterThanOrEqual(5_000);
    expect(TRANQUILITY_BASE_SITE.hasAtmosphere).toBe(false);
    expect(TRANQUILITY_BASE_SITE.attributionLine).toBe(
      'Terrain shaped from measured crater statistics; Apollo 11 hardware placed from mission records.'
    );
    expect(TRANQUILITY_BASE_ATTRIBUTION).toBe(TRANQUILITY_BASE_SITE.attributionLine);
  });

  it('places the lunar horizon between 2.3 km and 2.5 km at 1.7 m eye height and applies curvature drop-off', () => {
    const horizonM = computeHorizonDistanceMeters(
      TRANQUILITY_BASE_SITE.bodyRadiusM,
      TRANQUILITY_BASE_SITE.eyeHeightM
    );
    expect(horizonM).toBeGreaterThan(2_300);
    expect(horizonM).toBeLessThan(2_500);

    const terrain = createLunarTerrainField(TRANQUILITY_BASE_SITE.bodyRadiusM, 3_200);
    // Power-law SFD: many more small craters (< 5 m) than large craters (> 25 m)
    const smallCount = terrain.craters.filter((c) => c.radiusM < 5).length;
    const largeCount = terrain.craters.filter((c) => c.radiusM > 25).length;
    expect(smallCount).toBeGreaterThan(largeCount * 2);

    // Curvature drop at r = 2430 m is ~1.7 m relative to r = 0
    const centerCurvature = terrain.groundHeightAt(0, 0) - terrain.localReliefAt(0, 0);
    const horizonCurvature = terrain.groundHeightAt(2430, 0) - terrain.localReliefAt(2430, 0);
    expect(centerCurvature - horizonCurvature).toBeGreaterThan(1.5);
    expect(centerCurvature - horizonCurvature).toBeLessThan(2.0);
  });

  it('models 1.62 m/s^2 gravity with ~6x jump height compared to Earth and ground collision clamping', () => {
    const earthHeight = computeJumpHeightMeters(LUNAR_BOUNCE_PUSH_MS, EARTH_SURFACE_GRAVITY_MS2);
    const moonHeight = computeJumpHeightMeters(LUNAR_BOUNCE_PUSH_MS, MOON_SURFACE_GRAVITY_MS2);
    const ratio = moonHeight / earthHeight;
    expect(ratio).toBeGreaterThan(5.9);
    expect(ratio).toBeLessThan(6.2);

    const state = createInitialAstronautState(0, 11.5, 0, 0);
    let maxAirborneOffset = 0;
    stepAstronautLocomotion(state, {
      dtSec: 0.016,
      gravityMs2: MOON_SURFACE_GRAVITY_MS2,
      walkSpeedMs: LUNAR_WALK_SPEED_MS,
      jumpPushVelocityMs: LUNAR_BOUNCE_PUSH_MS,
      moveForward: 1,
      moveRight: 0,
      jumpRequested: true,
      walkableRadiusM: TRANQUILITY_BASE_SITE.walkableRadiusM,
    });
    expect(state.grounded).toBe(false);

    for (let i = 0; i < 300; i++) {
      stepAstronautLocomotion(state, {
        dtSec: 0.02,
        gravityMs2: MOON_SURFACE_GRAVITY_MS2,
        walkSpeedMs: LUNAR_WALK_SPEED_MS,
        jumpPushVelocityMs: LUNAR_BOUNCE_PUSH_MS,
        moveForward: 0,
        moveRight: 0,
        jumpRequested: false,
        walkableRadiusM: TRANQUILITY_BASE_SITE.walkableRadiusM,
      });
      if (state.airborneOffsetM > maxAirborneOffset) {
        maxAirborneOffset = state.airborneOffsetM;
      }
      // Never clips below ground
      expect(state.airborneOffsetM).toBeGreaterThanOrEqual(0);
    }

    expect(maxAirborneOffset).toBeGreaterThan(moonHeight * 0.9);
    expect(maxAirborneOffset).toBeLessThan(moonHeight * 1.05);
    expect(state.grounded).toBe(true);
    expect(state.airborneOffsetM).toBe(0);
    expect(state.distanceWalkedM).toBeGreaterThan(0);
  });

  it('places Earth in the sky at ~1.9 deg width showing opposite phase to the Moon across the lunar cycle', () => {
    const solar = STAR_SYSTEMS[0];
    // Sample multiple points across a full synodic month
    for (const dayOffset of [0, 7.4, 14.8, 22.1, 29.5]) {
      const sky = computeLunarSurfaceSkyState(
        solar,
        dayOffset,
        TRANQUILITY_BASE_SITE.latDeg,
        TRANQUILITY_BASE_SITE.lonDeg
      );
      expect(sky.earthAngularDiameterDeg).toBeGreaterThan(1.8);
      expect(sky.earthAngularDiameterDeg).toBeLessThan(2.0);
      // Earth always hangs near ~66.5 deg elevation from (0.674 N, 23.473 E)
      expect(sky.earthDirLocal.y).toBeGreaterThan(0.88);
      // Opposite phases: Moon lit + Earth lit = 1.0
      expect(sky.moonLitFraction + sky.earthLitFraction).toBeCloseTo(1.0, 5);
    }
  });

  it('evaluates powered descent monotonically from 110 km to 0 m in 40 s and isolates the orrery scene', () => {
    const dStart = evaluateDescentProfile(0, 40, 110_000);
    const dMid = evaluateDescentProfile(20, 40, 110_000);
    const dNear = evaluateDescentProfile(36, 40, 110_000);
    const dEnd = evaluateDescentProfile(40, 40, 110_000);

    expect(dStart.altitudeM).toBe(110_000);
    expect(dMid.altitudeM).toBeLessThan(dStart.altitudeM);
    expect(dNear.altitudeM).toBeLessThan(dMid.altitudeM);
    expect(dNear.verticalSpeedMs).toBeLessThan(dStart.verticalSpeedMs);
    expect(dEnd.altitudeM).toBe(0);
    expect(dEnd.verticalSpeedMs).toBe(0);

    const iso = computeOrreryIsolationState({
      realSizeActive: false,
      interiorDiveActive: false,
      surfaceWalkActive: true,
    });
    expect(iso.renderOrreryScene).toBe(false);
    expect(iso.showOrreryLabels).toBe(false);
  });

  it('builds the surface scene and cleanly frees geometry, materials, textures, and listeners on exit', () => {
    const addedWinListeners: string[] = [];
    const removedWinListeners: string[] = [];
    const addedDomListeners: string[] = [];
    const removedDomListeners: string[] = [];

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
          return {
            width: 256,
            height: 256,
            getContext: () => fakeCtx,
          };
        }
        return {
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        };
      },
      createElementNS: () => ({
        crossOrigin: '',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        src: '',
      }),
    };

    const fakeWindow = {
      addEventListener: (ev: string) => addedWinListeners.push(ev),
      removeEventListener: (ev: string) => removedWinListeners.push(ev),
    };

    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        // Skip network fetch during unit test
      }
    }

    (globalThis as { window?: unknown }).window = fakeWindow;
    (globalThis as { document?: unknown }).document = fakeDoc;
    (globalThis as { Image?: unknown }).Image = FakeImage;

    try {
      const domElement = {
        addEventListener: (ev: string) => addedDomListeners.push(ev),
        removeEventListener: (ev: string) => removedDomListeners.push(ev),
      } as unknown as HTMLElement;

      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      const telemetrySpy = vi.fn();
      const exitSpy = vi.fn();

      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9836,
        camera,
        domElement,
        maxAnisotropy: 4,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: telemetrySpy,
        onCompleteExit: exitSpy,
      });

      expect(exp.scene.children.length).toBeGreaterThan(3);
      expect(exp.scene.fog).toBeNull();
      expect(addedWinListeners.length).toBeGreaterThanOrEqual(4);
      expect(addedDomListeners).toContain('pointerdown');

      exp.commands.skipToSurface();
      exp.updateFrame({
        dtSec: 0.016,
        simDays: 9836,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig: new THREE.Group(),
        xrCamera: null,
      });
      expect(telemetrySpy).toHaveBeenCalled();

      exp.dispose();
      expect(exp.scene.children.length).toBe(0);
      expect(removedWinListeners.length).toBe(addedWinListeners.length);
      expect(removedDomListeners).toContain('pointerdown');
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
});
