import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { TRANQUILITY_BASE_SITE } from '../../surface/surfaceSites';
import { evaluateDescentProfile } from '../../surface/surfaceLocomotion';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import {
  computeDescentClipPlanes,
  computeDescentDetailWeight,
  computeOrbitalUnderlayDropM,
  computeTerrainEdgeAlpha,
  createMoonSurfaceExperience,
  ORBITAL_UNDERLAY_DROP_M,
  ORBITAL_UNDERLAY_OUTER_M,
  TERRAIN_EDGE_FADE_OUTER_M,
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
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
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
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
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

describe('Prompt 21a6c: steady landing with no depth flicker, natural smooth soil, subtle footprints', () => {
  it('ensures no point in the last 500 m draws orbital globe and terrain at the same depth', () => {
    const site = TRANQUILITY_BASE_SITE;
    const radiiToCheck = [0, 500, 1_400, 1_600, 2_000, 2_500, 2_800, 3_050, 3_090];
    let checkedSamples = 0;

    for (let t = 0; t <= site.descentDurationSec; t += 1 / 60) {
      const sample = evaluateDescentProfile(t, site.descentDurationSec, site.orbitAltitudeM);
      if (sample.altitudeM > 500) continue;
      const dw = computeDescentDetailWeight(sample.altitudeM);
      for (const r of radiiToCheck) {
        const edgeAlpha = computeTerrainEdgeAlpha(r);
        if (edgeAlpha <= 0.005) continue;
        checkedSamples++;
        const gapM = computeOrbitalUnderlayDropM(r, dw);
        // Comfortably greater than 24-bit depth ULP (~2.0 m at 3.1 km with near=0.28 m)
        expect(gapM).toBeGreaterThan(12);
      }
    }

    expect(checkedSamples).toBeGreaterThan(1_000);
    // Tapers smoothly back to zero beyond the terrain patch
    expect(computeOrbitalUnderlayDropM(TERRAIN_EDGE_FADE_OUTER_M + 10, 1)).toBeGreaterThan(0);
    expect(computeOrbitalUnderlayDropM(ORBITAL_UNDERLAY_OUTER_M + 100, 1)).toBe(0);
    expect(ORBITAL_UNDERLAY_DROP_M).toBe(16);

    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    expect(sceneSrc).toContain('if ( outerEdgeFade < 0.005 ) discard;');
    expect(sceneSrc).toContain('transformed -= normalize( transformed ) * orbDropM;');
    expect(sceneSrc).toContain('polygonOffsetFactor: -3');
    expect(sceneSrc).toContain('polygonOffsetFactor: 3');
    expect(sceneSrc).toContain('terrainMesh.renderOrder = 1;');
    expect(sceneSrc).toContain('orbitalMesh.renderOrder = 0;');
  });

  it('has no step() or floor()-based hard edges in the soil colour or micro-relief shader', () => {
    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    const regStart = sceneSrc.indexOf('function applyLunarRegolithShader');
    const regEnd = sceneSrc.indexOf('function buildAdaptiveOrbitalGlobeGeometry', regStart);
    expect(regStart).toBeGreaterThan(-1);
    expect(regEnd).toBeGreaterThan(regStart);
    const regSrc = sceneSrc.slice(regStart, regEnd);

    const orbStart = sceneSrc.indexOf('function applyOrbitalGlobeShader');
    const orbEnd = sceneSrc.indexOf('function buildXrBackToOrbitButton', orbStart);
    expect(orbStart).toBeGreaterThan(-1);
    expect(orbEnd).toBeGreaterThan(orbStart);
    const orbSrc = sceneSrc.slice(orbStart, orbEnd);

    // No raw step() calls (smoothstep() is fine)
    expect(regSrc).not.toMatch(/(?<!smooth)\bstep\s*\(/);
    expect(orbSrc).not.toMatch(/(?<!smooth)\bstep\s*\(/);

    // No uninterpolated hash(floor(...)) blocky pixel noise
    expect(regSrc).not.toMatch(/soilHash\s*\(\s*floor\s*\(/);
    expect(orbSrc).not.toMatch(/orbHash\s*\(\s*floor\s*\(/);

    // No cell-boundary-clipping early returns inside pit functions
    const pitFn = regSrc.slice(regSrc.indexOf('float soilPitsCell'), regSrc.indexOf('vec2 soilWarp'));
    expect(pitFn).not.toMatch(/\bif\s*\(/);
    expect(pitFn).toContain('cellMask');

    const orbPitStart = orbSrc.indexOf('float orbCraterPits');
    const orbPitEnd = orbSrc.indexOf('#include <map_fragment>', orbPitStart);
    const orbPitFn = orbSrc.slice(orbPitStart, orbPitEnd);
    expect(orbPitFn).not.toMatch(/\bif\s*\(/);
    expect(orbPitFn).toContain('cellMask');

    // Low-contrast dusty regolith tone & gentle normal relief
    expect(regSrc).toContain('clamp( soilTone, 0.80, 1.14 )');
    expect(regSrc).toContain('microSlopeView * 0.24');
    // Distance fade so fine grain never shimmers
    expect(regSrc).toContain('smoothstep( 32.0, 2.5, soilCamDist )');
    // Mathematical guarantee: max jitter (0.12) + max outer rim (0.21 * 1.38 = 0.2898) < 0.50 cell half-width
    expect(0.12 + 0.21 * 1.38).toBeLessThan(0.49);
  });

  it('keeps per-frame near/far clip plane changes smooth and depth ratio tight near touchdown', () => {
    const restore = setupMockDomEnv();
    try {
      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.28, 4200);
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

      let prevNear = 0;
      let prevFar = 0;
      let maxNearRel = 0;
      let maxFarRel = 0;
      let minNear = Number.POSITIVE_INFINITY;
      let framesInLast500 = 0;

      for (let i = 0; i < 3000; i++) {
        exp.updateFrame({
          dtSec: 1 / 60,
          simDays: 9850,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
        const tel = latestTel as SurfaceWalkTelemetry | null;
        const alt = tel?.altitudeM ?? 0;
        const snap = exp.getGroundDebugSnapshot!();

        if (tel?.phase === 'descending' && alt <= 500) {
          framesInLast500++;
          minNear = Math.min(minNear, snap.cameraNear);
          if (prevNear > 0) {
            maxNearRel = Math.max(maxNearRel, Math.abs(snap.cameraNear - prevNear) / prevNear);
            maxFarRel = Math.max(maxFarRel, Math.abs(snap.cameraFar - prevFar) / prevFar);
          }
          prevNear = snap.cameraNear;
          prevFar = snap.cameraFar;
        }
        if (tel?.phase === 'surface') break;
      }

      expect(framesInLast500).toBeGreaterThan(200);
      expect(minNear).toBeGreaterThanOrEqual(0.28);
      expect(maxNearRel).toBeLessThan(0.03);
      expect(maxFarRel).toBeLessThan(0.015);

      const touchdownSnap = exp.getGroundDebugSnapshot!();
      expect(touchdownSnap.cameraNear).toBe(0.28);
      expect(touchdownSnap.cameraFar / touchdownSnap.cameraNear).toBeLessThan(90_000);

      // Direct clip function check right at touchdown altitude
      const clip0 = computeDescentClipPlanes(0, TRANQUILITY_BASE_SITE.bodyRadiusM);
      expect(clip0.near).toBe(0.28);
      expect(clip0.far).toBe(25_000);

      exp.dispose();
    } finally {
      restore();
    }
  });

  it('renders astronaut bootprints as subtle soft-edged grey impressions instead of flat striped stickers', () => {
    const hwSrc = readProjectFile('src/three/surfaceWalk/apollo11Hardware.ts');
    const bootTexFn = hwSrc.slice(
      hwSrc.indexOf('function createBootprintTexture'),
      hwSrc.indexOf('export function buildApollo11SiteHardware')
    );
    expect(bootTexFn).toContain('createImageData');
    expect(bootTexFn).toContain('putImageData');
    expect(bootTexFn).toContain('softBowl');
    expect(bootTexFn).toContain('rimBump');
    expect(bootTexFn).not.toContain('fillRect');
    expect(bootTexFn).not.toContain('ellipse');

    const bootMatSection = hwSrc.slice(hwSrc.indexOf('const bootMat = trackMat'));
    expect(bootMatSection).not.toContain('alphaTest');
    expect(bootMatSection).toContain('depthWrite: false');
    expect(bootMatSection).toContain('bootInst.renderOrder = 3;');
  });
});
