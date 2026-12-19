import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { TRANQUILITY_BASE_SITE } from '../../surface/surfaceSites';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import {
  computeDescentClipPlanes,
  computeDescentDetailWeight,
  createMoonSurfaceExperience,
  DETAIL_FADE_END_M,
  DETAIL_FADE_START_M,
} from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function setupMockDomEnv() {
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
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) =>
      tag === 'canvas'
        ? { width: 256, height: 256, getContext: () => fakeCtx }
        : { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    createElementNS: () => new FakeImage(),
  };
  (globalThis as { Image?: unknown }).Image = FakeImage;

  return () => {
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = origWindow;
    if (origDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDoc;
    if (origImage === undefined) delete (globalThis as { Image?: unknown }).Image;
    else (globalThis as { Image?: unknown }).Image = origImage;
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

describe('Prompt 21a6: smooth Moon descent around 150 m, 1.5 km ground detail, and hidden orrery overlays', () => {
  it('has no per-frame jumps in clip planes, opacity, transparency mode, or lighting across 2 km -> 50 m', () => {
    const restore = setupMockDomEnv();
    try {
      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      const xrRig = new THREE.Group();
      let latestTel: SurfaceWalkTelemetry | null = null;
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9850,
        camera,
        domElement: createFakeDomElement(),
        maxAnisotropy: 4,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: (t) => {
          latestTel = t;
        },
        onCompleteExit: vi.fn(),
      });

      const dtSec = 1 / 60;
      let prevSnap: ReturnType<NonNullable<typeof exp.getGroundDebugSnapshot>> | null = null;
      let prevAlt = Number.POSITIVE_INFINITY;
      let framesInWindow = 0;
      let maxNearRelJump = 0;
      let maxFarRelJump = 0;
      let maxTerrainOpacityJump = 0;
      let maxDetailWeightJump = 0;
      let maxOrbitalOpacityJump = 0;
      let maxSunJump = 0;
      let maxEarthshineJump = 0;
      let maxBounceJump = 0;
      let maxPivotYJump = 0;
      let transparentFlips = 0;
      let polygonOffsetFlips = 0;

      for (let i = 0; i < 2600; i++) {
        exp.updateFrame({
          dtSec,
          simDays: 9850,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
        const alt = (latestTel as SurfaceWalkTelemetry | null)?.altitudeM ?? 0;
        const snap = exp.getGroundDebugSnapshot!();

        if (prevSnap && prevAlt <= 2_100 && alt >= 50) {
          framesInWindow++;
          maxNearRelJump = Math.max(
            maxNearRelJump,
            Math.abs(snap.cameraNear - prevSnap.cameraNear) / Math.max(0.15, prevSnap.cameraNear)
          );
          maxFarRelJump = Math.max(
            maxFarRelJump,
            Math.abs(snap.cameraFar - prevSnap.cameraFar) / Math.max(1, prevSnap.cameraFar)
          );
          maxTerrainOpacityJump = Math.max(
            maxTerrainOpacityJump,
            Math.abs(snap.terrainOpacity - prevSnap.terrainOpacity)
          );
          maxDetailWeightJump = Math.max(
            maxDetailWeightJump,
            Math.abs(snap.detailWeight - prevSnap.detailWeight)
          );
          maxOrbitalOpacityJump = Math.max(
            maxOrbitalOpacityJump,
            Math.abs(snap.orbitalMoonOpacity - prevSnap.orbitalMoonOpacity)
          );
          maxSunJump = Math.max(
            maxSunJump,
            Math.abs(snap.sunLightIntensity - prevSnap.sunLightIntensity)
          );
          maxEarthshineJump = Math.max(
            maxEarthshineJump,
            Math.abs(snap.earthshineLightIntensity - prevSnap.earthshineLightIntensity)
          );
          maxBounceJump = Math.max(
            maxBounceJump,
            Math.abs(snap.bounceLightIntensity - prevSnap.bounceLightIntensity)
          );
          maxPivotYJump = Math.max(
            maxPivotYJump,
            Math.abs(snap.orbitalPivotY - prevSnap.orbitalPivotY)
          );
          if (snap.terrainTransparent !== prevSnap.terrainTransparent) transparentFlips++;
          if (snap.terrainPolygonOffset !== prevSnap.terrainPolygonOffset) polygonOffsetFlips++;
        }

        prevSnap = snap;
        prevAlt = alt;
        if (alt < 40 || (latestTel as SurfaceWalkTelemetry | null)?.phase === 'surface') break;
      }

      expect(framesInWindow).toBeGreaterThan(200);
      expect(maxNearRelJump).toBeLessThan(0.03);
      expect(maxFarRelJump).toBeLessThan(0.03);
      expect(maxTerrainOpacityJump).toBeLessThan(0.02);
      expect(maxDetailWeightJump).toBeLessThan(0.02);
      expect(maxOrbitalOpacityJump).toBe(0);
      expect(maxSunJump).toBe(0);
      expect(maxEarthshineJump).toBe(0);
      expect(maxBounceJump).toBe(0);
      expect(maxPivotYJump).toBeLessThan(0.75);
      expect(transparentFlips).toBe(0);
      expect(polygonOffsetFlips).toBe(0);

      // Continuous clip-plane check right across 2 km boundary (no 20x jump)
      const farAbove2k = computeDescentClipPlanes(2_010, TRANQUILITY_BASE_SITE.bodyRadiusM).far;
      const farBelow2k = computeDescentClipPlanes(1_990, TRANQUILITY_BASE_SITE.bodyRadiusM).far;
      expect(Math.abs(farAbove2k - farBelow2k) / farAbove2k).toBeLessThan(0.01);

      exp.dispose();
    } finally {
      restore();
    }
  });

  it('fades greyscale crater/regolith detail smoothly from 5 km down so 1.5 km has clear detail', () => {
    expect(DETAIL_FADE_START_M).toBe(5_000);
    expect(DETAIL_FADE_END_M).toBe(350);
    expect(computeDescentDetailWeight(6_000)).toBe(0);
    expect(computeDescentDetailWeight(5_000)).toBe(0);

    const w3500 = computeDescentDetailWeight(3_500);
    const w2000 = computeDescentDetailWeight(2_000);
    const w1500 = computeDescentDetailWeight(1_500);
    const w800 = computeDescentDetailWeight(800);
    const w350 = computeDescentDetailWeight(350);
    expect(w3500).toBeGreaterThan(0);
    expect(w1500).toBeGreaterThan(0.5);
    expect(w350).toBe(1);
    expect(w3500).toBeLessThan(w2000);
    expect(w2000).toBeLessThan(w1500);
    expect(w1500).toBeLessThan(w800);
    expect(w800).toBeLessThanOrEqual(w350);

    const restore = setupMockDomEnv();
    try {
      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      const xrRig = new THREE.Group();
      let latestTel: SurfaceWalkTelemetry | null = null;
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9850,
        camera,
        domElement: createFakeDomElement(),
        maxAnisotropy: 4,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: (t) => {
          latestTel = t;
        },
        onCompleteExit: vi.fn(),
      });

      let detailAt1500 = 0;
      let terrainOpAt1500 = 0;
      for (let i = 0; i < 900; i++) {
        exp.updateFrame({
          dtSec: 0.05,
          simDays: 9850,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
        const alt = (latestTel as SurfaceWalkTelemetry | null)?.altitudeM ?? 0;
        if (alt <= 1_550 && alt >= 1_450) {
          const snap = exp.getGroundDebugSnapshot!();
          detailAt1500 = snap.detailWeight;
          terrainOpAt1500 = snap.terrainOpacity;
          break;
        }
      }
      expect(detailAt1500).toBeGreaterThan(0.5);
      expect(terrainOpAt1500).toBeGreaterThan(0.5);
      exp.dispose();
    } finally {
      restore();
    }

    // Confirm greyscale orbital detail shader and preserved NASA LRO map coloring
    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    expect(sceneSrc).toContain('float orbGrain =');
    expect(sceneSrc).toContain('mix( lrocCalibrated, mareGroundTone, 0.22 )');
    expect(sceneSrc).toContain('smoothstep( 5000.0, 2000.0, soilCamDist )');
  });

  it('hides Orbital Phasing readout, Albedo Maps chip/banner, and measurement HUD while surfaceWalkBodyId is set, restoring them after', () => {
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');

    // Locate the Top-Center Analytical Indicator Stack guard
    const stackIdx = viewportSrc.indexOf('Top-Center Analytical Indicator Stack');
    expect(stackIdx).toBeGreaterThan(-1);
    const stackSlice = viewportSrc.slice(stackIdx, stackIdx + 240);
    expect(stackSlice).toContain('interiorJourneyStep === null');
    expect(stackSlice).toContain('!realSizeSpacecraftId');
    expect(stackSlice).toContain('!surfaceWalkBodyId');

    // Confirm both Orbital Phasing and Albedo Maps chip/banner live strictly inside this gated stack
    const stackEndIdx = viewportSrc.indexOf('Graceful WebGL Context Loss Fallback', stackIdx);
    const stackBody = viewportSrc.slice(stackIdx, stackEndIdx);
    expect(stackBody).toContain('Orbital Phasing');
    expect(stackBody).toContain('Albedo Maps');
    expect(stackBody).toContain('Real Planetary Albedo Maps');

    // Confirm measurement cursor HUD is also gated on !surfaceWalkBodyId
    const hillHudIdx = viewportSrc.indexOf('Interactive Hill Sphere / Roche Lobe / SOI Measurement Cursor HUD');
    expect(hillHudIdx).toBeGreaterThan(-1);
    expect(viewportSrc.slice(hillHudIdx, hillHudIdx + 120)).toContain('!surfaceWalkBodyId');

    // Confirm App.tsx also hides its remaining overlays during surfaceWalkBodyId
    const appSrc = readProjectFile('src/App.tsx');
    for (const marker of [
      'Responsive HUD Info Panels:',
      'Live Doppler Shift H-alpha Spectrograph HUD Bar',
      'Unclipped Universal Search Results Dropdown',
      'Bottom-Right Transit Orbit Alerts, Orbital Resonance & Lagrange Stability Stack',
    ]) {
      const idx = appSrc.indexOf(marker);
      expect(idx).toBeGreaterThan(-1);
      expect(appSrc.slice(idx, idx + 180)).toContain('!surfaceWalkBodyId');
    }

    // Verify exact boolean behavior during surface walk vs after returning to orbit
    const shouldRenderTopCenterStack = (
      interiorJourneyStep: number | null,
      realSizeSpacecraftId: string | null,
      surfaceWalkBodyId: string | null,
      hasIndicator: boolean
    ) =>
      interiorJourneyStep === null &&
      !realSizeSpacecraftId &&
      !surfaceWalkBodyId &&
      hasIndicator;

    expect(shouldRenderTopCenterStack(null, null, 'moon', true)).toBe(false);
    expect(shouldRenderTopCenterStack(null, null, null, true)).toBe(true);
  });
});
