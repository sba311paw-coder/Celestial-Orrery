import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { computeLunarSurfaceSkyState } from '../../surface/surfaceAstronomy';
import {
  createMoonSurfaceExperience,
  LUNAR_MARE_BASE_COLOR_HEX,
  LUNAR_ROCK_BASE_COLOR_HEX,
  LUNAR_ROCK_BASE_SINK_FRAC,
  LUNAR_ROCK_RING_COLOR_HEX,
  LUNAR_ROCK_RING_DAY_OPACITY,
  LUNAR_ROCK_RING_MIN_SCALE,
  LUNAR_ROCK_RING_NIGHT_OPACITY,
  LUNAR_ROCK_RING_SCALE_MULT,
} from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexLinearLuminance(hex: number): number {
  const r = srgbToLinear(((hex >> 16) & 0xff) / 255);
  const g = srgbToLinear(((hex >> 8) & 0xff) / 255);
  const b = srgbToLinear((hex & 0xff) / 255);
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

describe('Prompt 21a6g: fainter soil rings around rocks', () => {
  it('keeps ring radius <= 1.3x rock base, low opacity, lit material, and colour never darker than shadowed soil', () => {
    expect(LUNAR_ROCK_RING_SCALE_MULT).toBeGreaterThanOrEqual(1.1);
    expect(LUNAR_ROCK_RING_SCALE_MULT).toBeLessThanOrEqual(1.3);
    expect(LUNAR_ROCK_RING_DAY_OPACITY).toBeLessThanOrEqual(0.2);
    expect(LUNAR_ROCK_RING_NIGHT_OPACITY).toBeLessThanOrEqual(0.08);
    expect(LUNAR_ROCK_RING_NIGHT_OPACITY).toBeLessThan(LUNAR_ROCK_RING_DAY_OPACITY);
    expect(LUNAR_ROCK_RING_MIN_SCALE).toBeGreaterThan(0.3);

    // Shadowed soil linear luminance uses the shader's lowest soilTone clamp (0.80)
    const shadowedSoilLin = hexLinearLuminance(LUNAR_MARE_BASE_COLOR_HEX) * 0.8;
    const ringLin = hexLinearLuminance(LUNAR_ROCK_RING_COLOR_HEX);
    expect(ringLin).toBeGreaterThanOrEqual(shadowedSoilLin);

    // Confirm lit MeshStandardMaterial & no pitch-black unlit smudge texture
    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    const ringSection = sceneSrc.slice(
      sceneSrc.indexOf('const rockSoilRingTex'),
      sceneSrc.indexOf('const rocksGroup')
    );
    expect(ringSection).toContain('new THREE.MeshStandardMaterial');
    expect(ringSection).not.toContain('MeshBasicMaterial');
    expect(ringSection).toContain('depthWrite: false');
    expect(ringSection).toContain('polygonOffset: true');
    expect(sceneSrc).not.toContain('data[idx] = 20;');
  });

  it('dims rings in lunar night (Earthshine), gently increases them in Apollo 11 Sun, and skips small buried pebbles', () => {
    // Pick a lunar-night timestamp at Tranquility Base
    let nightDay = -1;
    for (let d = 9830; d < 9875; d += 0.5) {
      const s = computeLunarSurfaceSkyState(STAR_SYSTEMS[0], d, 0.674, 23.473);
      if (s.sunElevationDeg < -5) {
        nightDay = d;
        break;
      }
    }
    expect(nightDay).toBeGreaterThan(0);

    const env = setupMockDomEnv();
    try {
      const xrRig = new THREE.Group();
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: nightDay,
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
        simDays: nightDay,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

      const nightSnap = exp.getGroundDebugSnapshot!();
      expect(nightSnap.rockSoilRingScaleMult).toBe(LUNAR_ROCK_RING_SCALE_MULT);
      expect(nightSnap.rockSoilRingColorHex).toBe(LUNAR_ROCK_RING_COLOR_HEX);
      expect(nightSnap.rockSoilRingOpacity).toBe(LUNAR_ROCK_RING_NIGHT_OPACITY);
      // Small buried pebbles skip rings cleanly
      expect(nightSnap.rockSoilRingCount).toBeGreaterThan(0);
      expect(nightSnap.rockSoilRingCount).toBeLessThan(nightSnap.rockCount);
      // 21a6e/21a6f rock properties preserved
      expect(nightSnap.rockMaterialColorHex).toBe(LUNAR_ROCK_BASE_COLOR_HEX);
      expect(nightSnap.rockSinkFrac).toBe(LUNAR_ROCK_BASE_SINK_FRAC);
      expect(nightSnap.rockRoughness).toBeGreaterThanOrEqual(0.98);

      // Toggle Apollo 11 morning Sun and verify ring opacity steps smoothly to daylight shade
      exp.commands.toggleApollo11Light();
      exp.updateFrame({
        dtSec: 0.1,
        simDays: nightDay,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });

      const daySnap = exp.getGroundDebugSnapshot!();
      expect(daySnap.rockSoilRingOpacity).toBe(LUNAR_ROCK_RING_DAY_OPACITY);
      expect(daySnap.rockSoilRingOpacity).toBeGreaterThan(nightSnap.rockSoilRingOpacity);
      expect(daySnap.rockSoilRingOpacity).toBeLessThanOrEqual(0.2);

      exp.dispose();
    } finally {
      env.restore();
    }
  });
});
