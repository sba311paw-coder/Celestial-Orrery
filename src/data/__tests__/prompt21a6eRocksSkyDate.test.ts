import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  APOLLO11_FIRST_STEP_UTC_MS,
  computeLunarSurfaceSkyState,
  computeRealEarthLitFractionAtUtcMs,
  formatSurfaceSkyDateLabel,
} from '../../surface/surfaceAstronomy';
import { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import {
  APOLLO11_SUN_ELEVATION_DEG,
  buildLunarRockGeometry,
  createMoonSurfaceExperience,
  LUNAR_ROCK_BASE_COLOR_HEX,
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

describe('Prompt 21a6e: real-looking Moon rocks and an honest sky date', () => {
  it('builds 4 distinct smooth indexed lunar rock geometries lighter than the old dark 0x625f5a colour', () => {
    expect(LUNAR_ROCK_VARIANT_COUNT).toBeGreaterThanOrEqual(3);
    expect(LUNAR_ROCK_VARIANT_COUNT).toBe(4);

    // Neutral grey basalt/breccia matching the mare soil tone (never glowing white, no blue tint)
    const soilHex = 0x666664;
    expect(Math.abs(relativeLuminance(LUNAR_ROCK_BASE_COLOR_HEX) - relativeLuminance(soilHex))).toBeLessThanOrEqual(0.05);
    const r = (LUNAR_ROCK_BASE_COLOR_HEX >> 16) & 0xff;
    const b = LUNAR_ROCK_BASE_COLOR_HEX & 0xff;
    expect(b).toBeLessThanOrEqual(r);

    const signatures: string[] = [];
    for (let v = 0; v < LUNAR_ROCK_VARIANT_COUNT; v++) {
      const geo = buildLunarRockGeometry(v);
      // Indexed geometry guarantees shared vertices & smooth averaged normals (no flat facets)
      expect(geo.index).not.toBeNull();
      const norm = geo.attributes.normal;
      const col = geo.attributes.color;
      expect(norm).toBeDefined();
      expect(col).toBeDefined();
      expect(norm.count).toBe(geo.attributes.position.count);

      // Verify dusty lighter top vs shaded bottom vertex colors
      let topSum = 0;
      let topN = 0;
      let botSum = 0;
      let botN = 0;
      for (let i = 0; i < norm.count; i++) {
        const ny = norm.getY(i);
        const len = Math.hypot(norm.getX(i), ny, norm.getZ(i));
        expect(len).toBeGreaterThan(0.95);
        expect(len).toBeLessThan(1.05);
        const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
        if (ny > 0.5) {
          topSum += lum;
          topN++;
        } else if (ny < -0.5) {
          botSum += lum;
          botN++;
        }
      }
      expect(topN).toBeGreaterThan(0);
      expect(botN).toBeGreaterThan(0);
      expect(topSum / topN).toBeGreaterThan(botSum / botN);

      geo.computeBoundingBox();
      const size = new THREE.Vector3();
      geo.boundingBox!.getSize(size);
      signatures.push(`${size.x.toFixed(3)},${size.y.toFixed(3)},${size.z.toFixed(3)}`);
      geo.dispose();
    }
    expect(new Set(signatures).size).toBe(LUNAR_ROCK_VARIANT_COUNT);
  });

  it('keeps instanced rock counts, shadows, smooth normals, and lighter colour in the live scene', () => {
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
        expect(snap.rockVariantCount).toBe(LUNAR_ROCK_VARIANT_COUNT);
        expect(snap.rockHasFlatFacets).toBe(false);
        expect(snap.rockCount).toBe(isSoftwareGl ? 240 : 480);
        expect(snap.rockMaterialColorHex).toBe(LUNAR_ROCK_BASE_COLOR_HEX);
        exp.dispose();
      }
    } finally {
      env.restore();
    }
  });

  it('shows 20 July 1969 only in Apollo 11 mode, the live local date otherwise, and matches the 1969 Earth phase in Apollo mode', () => {
    const liveSimDays = 9836; // 6 Dec 2026 12:00 UTC
    vi.stubEnv('TZ', 'UTC');
    expect(formatSurfaceSkyDateLabel(liveSimDays, false, '20 July 1969')).toBe('6 Dec 2026 · 12:00');
    expect(formatSurfaceSkyDateLabel(liveSimDays, false, '20 July 1969')).not.toContain('1969');
    expect(formatSurfaceSkyDateLabel(liveSimDays, true, '20 July 1969')).toBe('20 July 1969');

    const apolloEarthLit = computeRealEarthLitFractionAtUtcMs(APOLLO11_FIRST_STEP_UTC_MS);
    expect(apolloEarthLit).toBeGreaterThan(0.55);
    expect(apolloEarthLit).toBeLessThan(0.75);
    expect(apolloEarthLit).toBeCloseTo(0.644, 2);
    vi.unstubAllEnvs();

    const liveSky = computeLunarSurfaceSkyState(STAR_SYSTEMS[0], liveSimDays, 0.674, 23.473);
    expect(Math.abs(apolloEarthLit - liveSky.earthLitFraction)).toBeGreaterThan(0.1);

    const env = setupMockDomEnv();
    try {
      let latestTelemetry: SurfaceWalkTelemetry | null = null;
      const xrRig = new THREE.Group();
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: liveSimDays,
        camera: new THREE.PerspectiveCamera(46, 1.6, 0.28, 4200),
        domElement: createFakeDomElement(),
        maxAnisotropy: 4,
        isSoftwareGl: false,
        environmentTexture: null,
        onTelemetry: (t) => {
          latestTelemetry = t;
        },
        onCompleteExit: vi.fn(),
      });

      exp.commands.skipToSurface();
      exp.updateFrame({
        dtSec: 0.1,
        simDays: liveSimDays,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

      expect(latestTelemetry).not.toBeNull();
      expect(latestTelemetry!.apollo11LightActive).toBe(false);
      expect(latestTelemetry!.landingDateLabel).toContain('2026');
      expect(latestTelemetry!.landingDateLabel).not.toContain('1969');
      expect(latestTelemetry!.earthLitFraction).toBeCloseTo(liveSky.earthLitFraction, 3);

      // Switch on Apollo 11 mode
      exp.commands.toggleApollo11Light();
      exp.updateFrame({
        dtSec: 0.1,
        simDays: liveSimDays,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

      expect(latestTelemetry!.apollo11LightActive).toBe(true);
      expect(latestTelemetry!.landingDateLabel).toBe('20 July 1969');
      expect(latestTelemetry!.sunElevationDeg).toBe(APOLLO11_SUN_ELEVATION_DEG);
      expect(latestTelemetry!.earthLitFraction).toBeCloseTo(apolloEarthLit, 3);
      expect(latestTelemetry!.earthLitFraction).toBeGreaterThan(0.5);

      exp.dispose();
    } finally {
      env.restore();
    }
  });

  it('scales lunar-night Earthshine directly with shown Earth phase and removes unconditional 1969 HUD fallbacks', () => {
    const hudSrc = readProjectFile('src/components/SurfaceWalkHud.tsx');
    expect(hudSrc).toContain("telemetry?.apollo11LightActive ? '20 July 1969' : 'Live sky'");
    expect(hudSrc).toContain('`${(telemetry.sunElevationDeg ?? 10).toFixed(1)}° E (Apollo 11)`');
    expect(hudSrc).not.toContain("?? '20 July 1969'");

    // Find two lunar-night simDays at Tranquility Base with distinct Earth lit fractions
    let lowDay = -1;
    let highDay = -1;
    let lowLit = 1;
    let highLit = 0;
    for (let d = 9830; d < 9920; d += 0.5) {
      const s = computeLunarSurfaceSkyState(STAR_SYSTEMS[0], d, 0.674, 23.473);
      if (s.sunElevationDeg < -5) {
        if (s.earthLitFraction < lowLit) {
          lowLit = s.earthLitFraction;
          lowDay = d;
        }
        if (s.earthLitFraction > highLit) {
          highLit = s.earthLitFraction;
          highDay = d;
        }
      }
    }
    expect(lowDay).toBeGreaterThan(0);
    expect(highDay).toBeGreaterThan(0);
    expect(highLit - lowLit).toBeGreaterThan(0.3);

    const env = setupMockDomEnv();
    try {
      const xrRig = new THREE.Group();
      const measureEarthshine = (simDays: number) => {
        const exp = createMoonSurfaceExperience({
          system: STAR_SYSTEMS[0],
          simDays,
          camera: new THREE.PerspectiveCamera(46, 1.6, 0.28, 4200),
          domElement: createFakeDomElement(),
          maxAnisotropy: 4,
          isSoftwareGl: false,
          environmentTexture: null,
          onTelemetry: vi.fn(),
          onCompleteExit: vi.fn(),
        });
        exp.commands.skipToSurface();
        exp.updateFrame({
          dtSec: 0.1,
          simDays,
          system: STAR_SYSTEMS[0],
          isXrPresenting: false,
          xrSession: null,
          xrRig,
          xrCamera: null,
        });
        const intensity = exp.getGroundDebugSnapshot!().earthshineLightIntensity;
        exp.dispose();
        return intensity;
      };

      const lowIntensity = measureEarthshine(lowDay);
      const highIntensity = measureEarthshine(highDay);
      expect(lowIntensity).toBeCloseTo(0.24 + 0.58 * lowLit, 3);
      expect(highIntensity).toBeCloseTo(0.24 + 0.58 * highLit, 3);
      expect(highIntensity).toBeGreaterThan(lowIntensity + 0.15);
    } finally {
      env.restore();
    }
  });
});
