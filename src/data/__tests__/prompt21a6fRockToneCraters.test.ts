import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { generateLunarCraterCatalog } from '../../surface/surfaceCraterField';
import {
  buildLunarRockGeometry,
  createMoonSurfaceExperience,
  LUNAR_MARE_BASE_COLOR_HEX,
  LUNAR_ROCK_BASE_COLOR_HEX,
  LUNAR_ROCK_BASE_SINK_FRAC,
  LUNAR_ROCK_VARIANT_COUNT,
} from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function relativeLuminance(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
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
    innerWidth: 1440,
    matchMedia: () => ({ matches: false }),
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

  return {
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

describe('Prompt 21a6f: rocks that match the soil, small craters with variety', () => {
  it('tones rocks down to match the mare soil grey (or slightly darker) with zero soap sheen', () => {
    const soilLum = relativeLuminance(LUNAR_MARE_BASE_COLOR_HEX);
    const rockLum = relativeLuminance(LUNAR_ROCK_BASE_COLOR_HEX);
    // Rock base sits within a tight neutral band at or slightly darker than soil grey
    expect(Math.abs(rockLum - soilLum)).toBeLessThanOrEqual(0.03);
    expect(rockLum).toBeLessThanOrEqual(soilLum + 0.005);
    expect(LUNAR_ROCK_BASE_COLOR_HEX & 0xff).toBeLessThanOrEqual((LUNAR_ROCK_BASE_COLOR_HEX >> 16) & 0xff);

    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    // Rock dust tint must match actual linear soil tone, never old bright 0.34 linear white
    expect(sceneSrc).toContain('vec3( 0.129, 0.129, 0.124 ), rDustTop');
    expect(sceneSrc).not.toContain('vec3( 0.34, 0.335, 0.32 )');
    // Micro-roughness normal bump & roughness clamped near 1.0
    expect(sceneSrc).toContain('roughnessFactor = clamp( 0.95');
    expect(sceneSrc).toContain('rGradView *');
    expect(sceneSrc).not.toContain('rGradView * 0.34');
    // No glow-white vertex colors in rock geometries
    for (let v = 0; v < LUNAR_ROCK_VARIANT_COUNT; v++) {
      const geo = buildLunarRockGeometry(v);
      const col = geo.attributes.color;
      for (let i = 0; i < col.count; i++) {
        expect(col.getX(i)).toBeLessThanOrEqual(1.0);
        expect(col.getY(i)).toBeLessThanOrEqual(1.0);
        expect(col.getZ(i)).toBeLessThanOrEqual(1.0);
      }
      expect(geo.index).not.toBeNull();
      geo.dispose();
    }
  });

  it('sinks rocks deeper into the soil and pairs each rock with a soft darker soil collar', () => {
    expect(LUNAR_ROCK_BASE_SINK_FRAC).toBeGreaterThanOrEqual(0.06);

    const env = setupMockDomEnv();
    try {
      for (const isSoftwareGl of [true, false]) {
        const exp = createMoonSurfaceExperience({
          system: STAR_SYSTEMS[0],
          simDays: 9836,
          camera: new THREE.PerspectiveCamera(46, 1.6, 0.28, 4200),
          domElement: createFakeDomElement(),
          maxAnisotropy: 4,
          isSoftwareGl,
          environmentTexture: null,
          onTelemetry: vi.fn(),
          onCompleteExit: vi.fn(),
        });
        const snap = exp.getGroundDebugSnapshot!();
        expect(snap.rockSinkFrac).toBeGreaterThanOrEqual(0.06);
        expect(snap.rockRoughness).toBeGreaterThanOrEqual(0.98);
        expect(snap.rockHasSoilRings).toBe(true);
        expect(snap.rockSoilRingCount).toBeGreaterThan(0);
        expect(snap.rockSoilRingCount).toBeLessThan(snap.rockCount);
        expect(snap.rockVariantCount).toBe(4);
        expect(snap.rockHasFlatFacets).toBe(false);
        expect(snap.rockMaterialColorHex).toBe(LUNAR_ROCK_BASE_COLOR_HEX);
        exp.dispose();
      }
    } finally {
      env.restore();
    }

    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    expect(sceneSrc).toContain('LunarRockSoilRings');
    expect(sceneSrc).toContain('depthWrite: false');
    expect(sceneSrc).toContain('polygonOffset: true');
  });

  it('gives small craters a wide spread of radius, depth, age, rim sharpness, and slight ovalness', () => {
    const craters = generateLunarCraterCatalog(3_200);
    const small = craters.filter((c) => c.radiusM <= 10 && Math.hypot(c.x, c.z) <= 220);
    expect(small.length).toBeGreaterThan(80);

    const radii = small.map((c) => c.radiusM);
    const depthRatios = small.map((c) => c.depthM / c.radiusM);
    const minR = Math.min(...radii);
    const maxR = Math.max(...radii);
    const minDR = Math.min(...depthRatios);
    const maxDR = Math.max(...depthRatios);

    expect(maxR / minR).toBeGreaterThanOrEqual(6);
    expect(maxDR / minDR).toBeGreaterThanOrEqual(2.5);

    const aged = small.filter((c) => (c.age ?? 0.5) > 0.5);
    const fresh = small.filter((c) => (c.age ?? 0.5) < 0.35);
    const oval = small.filter((c) => (c.ellipticity ?? 1) !== 1);
    expect(aged.length / small.length).toBeGreaterThan(0.5);
    expect(fresh.length).toBeGreaterThan(5);
    expect(oval.length).toBeGreaterThan(small.length * 0.25);

    const avgFreshSharp =
      fresh.reduce((acc, c) => acc + (c.rimSharpness ?? 2.2), 0) / fresh.length;
    const avgOldSharp =
      aged.reduce((acc, c) => acc + (c.rimSharpness ?? 2.2), 0) / aged.length;
    expect(avgFreshSharp).toBeGreaterThan(avgOldSharp + 1.0);
  });

  it('avoids regular grid spacing in small crater centres and adds varied overlapping micro-craters in the shader', () => {
    const craters = generateLunarCraterCatalog(3_200);
    const small = craters.filter((c) => c.radiusM <= 10 && Math.hypot(c.x, c.z) <= 180);
    const nnDists: number[] = [];
    let overlapCount = 0;

    for (let i = 0; i < small.length; i++) {
      let best = Infinity;
      for (let j = 0; j < small.length; j++) {
        if (i === j) continue;
        const d = Math.hypot(small[i].x - small[j].x, small[i].z - small[j].z);
        if (d < best) best = d;
        if (j > i && d < small[i].radiusM + small[j].radiusM) overlapCount++;
      }
      nnDists.push(best);
    }

    const mean = nnDists.reduce((a, b) => a + b, 0) / nnDists.length;
    const variance = nnDists.reduce((a, b) => a + (b - mean) * (b - mean), 0) / nnDists.length;
    const std = Math.sqrt(variance);
    const cv = std / mean;

    // A regular square/hex grid has cv ≈ 0; natural random/clustered points have wide spacing variation
    expect(cv).toBeGreaterThan(0.32);
    expect(Math.min(...nnDists)).toBeLessThan(mean * 0.35);
    expect(overlapCount).toBeGreaterThan(0);

    // Shader soilPitsCell keeps cellMask safety while supporting variety, ovalness, age & 3 rotated layers
    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    const pitFn = sceneSrc.slice(sceneSrc.indexOf('float soilPitsCell'), sceneSrc.indexOf('vec2 soilWarp'));
    expect(pitFn).toContain('freshness');
    expect(pitFn).toContain('oval');
    expect(pitFn).toContain('cluster');
    expect(pitFn).toContain('rimSharp');
    expect(pitFn).toContain('cellMask');
    expect(pitFn).not.toMatch(/\bif\s*\(/);
    expect(sceneSrc).toContain('pitC = soilPitsCell(');
  });
});
