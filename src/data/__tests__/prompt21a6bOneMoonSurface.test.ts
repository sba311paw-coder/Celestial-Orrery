import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import { TRANQUILITY_BASE_SITE } from '../../surface/surfaceSites';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';
import { isSurfaceWalkMovementCode } from '../../surface/surfaceWalkKeys';
import {
  computeOrbitalSeamColorLinear,
  computeTerrainEdgeAlpha,
  createMoonSurfaceExperience,
  evalRegolithHeightPattern,
  LUNAR_MARE_BASE_COLOR_HEX,
  LUNAR_MARE_TONE_LINEAR,
  LUNAR_MAX_PITCH_RAD,
  LUNAR_MIN_PITCH_RAD,
  ORBITAL_INNER_DISCARD_RADIUS_M,
  TERRAIN_EDGE_FADE_INNER_M,
  TERRAIN_EDGE_FADE_OUTER_M,
} from '../../three/surfaceWalk/moonSurfaceScene';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

type ListenerFn = (evt: unknown) => void;

function setupMockDomEnv() {
  const origWindow = (globalThis as { window?: unknown }).window;
  const origDoc = (globalThis as { document?: unknown }).document;
  const origImage = (globalThis as { Image?: unknown }).Image;

  const winListeners = new Map<string, ListenerFn[]>();
  const addWin = (type: string, fn: ListenerFn) => {
    const list = winListeners.get(type) ?? [];
    list.push(fn);
    winListeners.set(type, list);
  };
  const removeWin = (type: string, fn: ListenerFn) => {
    const list = winListeners.get(type);
    if (!list) return;
    winListeners.set(
      type,
      list.filter((l) => l !== fn)
    );
  };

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
    addEventListener: addWin,
    removeEventListener: removeWin,
  };
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) =>
      tag === 'canvas'
        ? { width: 256, height: 256, getContext: () => fakeCtx }
        : { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    createElementNS: () => new FakeImage(),
  };
  (globalThis as { Image?: unknown }).Image = FakeImage;

  const dispatchWinKey = (type: 'keydown' | 'keyup', code: string) => {
    let stopped = false;
    let prevented = false;
    const evt = {
      code,
      key: code.replace(/^Key/, '').toLowerCase(),
      target: null,
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation: () => {
        stopped = true;
      },
    };
    for (const fn of winListeners.get(type) ?? []) {
      fn(evt);
    }
    return { stopped, prevented };
  };

  return {
    dispatchWinKey,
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

describe('Prompt 21a6b: one smooth Moon surface, real-looking soil, R/F look keys', () => {
  it('matches near terrain and far orbital globe colour closely at the hand-over while preserving LRO colour far away', () => {
    const baseColor = new THREE.Color(LUNAR_MARE_BASE_COLOR_HEX);
    expect(baseColor.b).toBeLessThanOrEqual(baseColor.r);
    expect(Math.abs(baseColor.r - LUNAR_MARE_TONE_LINEAR[0])).toBeLessThan(0.01);
    expect(Math.abs(baseColor.g - LUNAR_MARE_TONE_LINEAR[1])).toBeLessThan(0.01);
    expect(Math.abs(baseColor.b - LUNAR_MARE_TONE_LINEAR[2])).toBeLessThan(0.01);

    // Representative cool/dark and mid Mare Tranquillitatis linear LRO samples
    const mareSamples: Array<[number, number, number]> = [
      [0.06, 0.065, 0.075],
      [0.10, 0.10, 0.105],
      [0.14, 0.135, 0.125],
    ];
    for (const sample of mareSamples) {
      const seam = computeOrbitalSeamColorLinear(2_400, sample);
      const maxDelta = Math.max(
        Math.abs(seam[0] - LUNAR_MARE_TONE_LINEAR[0]),
        Math.abs(seam[1] - LUNAR_MARE_TONE_LINEAR[1]),
        Math.abs(seam[2] - LUNAR_MARE_TONE_LINEAR[2])
      );
      expect(maxDelta).toBeLessThan(0.03);
    }

    // Far from the landing site (20 km) the LRO colour tint remains intact
    const coolFar = computeOrbitalSeamColorLinear(20_000, [0.06, 0.07, 0.095]);
    const warmFar = computeOrbitalSeamColorLinear(20_000, [0.16, 0.14, 0.11]);
    expect(coolFar[2]).toBeGreaterThan(coolFar[0]);
    expect(warmFar[0]).toBeGreaterThan(warmFar[2]);
  });

  it('fades the terrain patch outer edge smoothly over a wide circular band and keeps the globe flush with no hard cliff', () => {
    const fadeWidth = TERRAIN_EDGE_FADE_OUTER_M - TERRAIN_EDGE_FADE_INNER_M;
    expect(fadeWidth).toBeGreaterThanOrEqual(1_000);
    expect(ORBITAL_INNER_DISCARD_RADIUS_M).toBeLessThan(TERRAIN_EDGE_FADE_INNER_M);

    expect(computeTerrainEdgeAlpha(0)).toBe(1);
    expect(computeTerrainEdgeAlpha(TERRAIN_EDGE_FADE_INNER_M - 100)).toBe(1);
    const mid = computeTerrainEdgeAlpha((TERRAIN_EDGE_FADE_INNER_M + TERRAIN_EDGE_FADE_OUTER_M) / 2);
    expect(mid).toBeGreaterThan(0.1);
    expect(mid).toBeLessThan(0.9);
    expect(computeTerrainEdgeAlpha(TERRAIN_EDGE_FADE_OUTER_M + 50)).toBe(0);

    const a1 = computeTerrainEdgeAlpha(1_800);
    const a2 = computeTerrainEdgeAlpha(2_350);
    const a3 = computeTerrainEdgeAlpha(2_900);
    expect(a1).toBeGreaterThan(a2);
    expect(a2).toBeGreaterThan(a3);

    const sceneSrc = readProjectFile('src/three/surfaceWalk/moonSurfaceScene.ts');
    expect(sceneSrc).toContain('outerEdgeFade');
    expect(sceneSrc).toContain('1450.0');
    expect(sceneSrc).toContain('orbCraterPits');
    expect(sceneSrc).toContain('28000.0');
    expect(sceneSrc).toContain('soilPitsCell');

    // Verify orbital globe stays visible and flush at -bodyRadiusM on touchdown (no -24 m cliff)
    const env = setupMockDomEnv();
    try {
      const camera = new THREE.PerspectiveCamera(46, 1.6, 0.2, 4200);
      const xrRig = new THREE.Group();
      let tel: SurfaceWalkTelemetry | null = null;
      const exp = createMoonSurfaceExperience({
        system: STAR_SYSTEMS[0],
        simDays: 9850,
        camera,
        domElement: createFakeDomElement(),
        maxAnisotropy: 4,
        isSoftwareGl: true,
        environmentTexture: null,
        onTelemetry: (t) => {
          tel = t;
        },
        onCompleteExit: vi.fn(),
      });
      exp.commands.skipToSurface();
      exp.updateFrame({
        dtSec: 1 / 60,
        simDays: 9850,
        system: STAR_SYSTEMS[0],
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });
      expect((tel as SurfaceWalkTelemetry | null)?.phase).toBe('surface');
      const snap = exp.getGroundDebugSnapshot!();
      expect(snap.orbitalGlobeVisible).toBe(true);
      expect(snap.orbitalPivotY).toBe(-TRANQUILITY_BASE_SITE.bodyRadiusM);
      expect(snap.uDetailActive).toBe(1);
      exp.dispose();
    } finally {
      env.restore();
    }
  });

  it('produces non-periodic regolith micro-relief with no repeating ripple period between 0.5 m and 40 m', () => {
    const anglesDeg = [0, 30, 60, 90];
    const step = 0.25;
    const totalSamples = 1200; // 300 m line for low lag-estimation variance
    const minLag = 2; // 0.5 m
    const maxLag = 160; // 40 m

    for (const deg of anglesDeg) {
      const rad = (deg * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dz = Math.sin(rad);
      const samples = new Float64Array(totalSamples);
      let mean = 0;
      for (let i = 0; i < totalSamples; i++) {
        const s = i * step;
        const v = evalRegolithHeightPattern(s * dx + 13.7, s * dz - 9.4);
        samples[i] = v;
        mean += v;
      }
      mean /= totalSamples;

      let variance = 0;
      for (let i = 0; i < totalSamples; i++) {
        const d = samples[i] - mean;
        variance += d * d;
      }
      expect(variance).toBeGreaterThan(0);

      // Wait until short-range spatial continuity drops below 0.25, then assert no periodic peak >= 0.35 up to 40 m
      let leftMainLobe = false;
      let maxPeriodicPeak = 0;
      for (let lag = minLag; lag <= maxLag; lag++) {
        let num = 0;
        let denA = 0;
        let denB = 0;
        const n = totalSamples - lag;
        for (let i = 0; i < n; i++) {
          const a = samples[i] - mean;
          const b = samples[i + lag] - mean;
          num += a * b;
          denA += a * a;
          denB += b * b;
        }
        const corr = num / Math.sqrt(denA * denB);
        if (!leftMainLobe) {
          if (Math.abs(corr) < 0.25) leftMainLobe = true;
          continue;
        }
        if (Math.abs(corr) > maxPeriodicPeak) maxPeriodicPeak = Math.abs(corr);
      }
      expect(leftMainLobe).toBe(true);
      expect(maxPeriodicPeak).toBeLessThan(0.35);
    }
  });

  it('supports R/F look pitch within limits without moving the astronaut and ignores R/F in XR', () => {
    expect(isSurfaceWalkMovementCode('KeyR')).toBe(true);
    expect(isSurfaceWalkMovementCode('KeyF')).toBe(true);

    const env = setupMockDomEnv();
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

      const stepFrames = (frames: number, isXrPresenting = false) => {
        for (let i = 0; i < frames; i++) {
          exp.updateFrame({
            dtSec: 1 / 60,
            simDays: 9850,
            system: STAR_SYSTEMS[0],
            isXrPresenting,
            xrSession: null,
            xrRig,
            xrCamera: null,
          });
        }
      };

      exp.commands.skipToSurface();
      stepFrames(2);
      const startCam = exp.getCameraSnapshotForDebug!();
      expect(startCam.phase).toBe('surface');

      // Hold R: pitches up and captures keydown propagation without moving XZ
      const rEvt = env.dispatchWinKey('keydown', 'KeyR');
      expect(rEvt.stopped).toBe(true);
      stepFrames(30);
      const afterR = exp.getCameraSnapshotForDebug!();
      expect(afterR.pitchRad).toBeGreaterThan(startCam.pitchRad);
      expect(afterR.x).toBe(startCam.x);
      expect(afterR.z).toBe(startCam.z);
      expect((latestTel as SurfaceWalkTelemetry | null)?.distanceWalkedM).toBe(0);

      // Hold R long enough to clamp at LUNAR_MAX_PITCH_RAD
      stepFrames(180);
      const clampedUp = exp.getCameraSnapshotForDebug!();
      expect(clampedUp.pitchRad).toBeLessThanOrEqual(LUNAR_MAX_PITCH_RAD);
      expect(clampedUp.pitchRad).toBeCloseTo(LUNAR_MAX_PITCH_RAD, 3);
      env.dispatchWinKey('keyup', 'KeyR');

      // Hold F: pitches down and clamps at LUNAR_MIN_PITCH_RAD without moving XZ
      const fEvt = env.dispatchWinKey('keydown', 'KeyF');
      expect(fEvt.stopped).toBe(true);
      stepFrames(30);
      const afterF = exp.getCameraSnapshotForDebug!();
      expect(afterF.pitchRad).toBeLessThan(clampedUp.pitchRad);
      expect(afterF.x).toBe(startCam.x);
      expect(afterF.z).toBe(startCam.z);

      stepFrames(240);
      const clampedDown = exp.getCameraSnapshotForDebug!();
      expect(clampedDown.pitchRad).toBeGreaterThanOrEqual(LUNAR_MIN_PITCH_RAD);
      expect(clampedDown.pitchRad).toBeCloseTo(LUNAR_MIN_PITCH_RAD, 3);
      env.dispatchWinKey('keyup', 'KeyF');

      // In XR, R and F must NOT modify pitch or xrRig.rotation.x
      const xrStartPitch = clampedDown.pitchRad;
      const xrStartRotX = xrRig.rotation.x;
      env.dispatchWinKey('keydown', 'KeyR');
      stepFrames(30, true);
      env.dispatchWinKey('keyup', 'KeyR');
      env.dispatchWinKey('keydown', 'KeyF');
      stepFrames(30, true);
      env.dispatchWinKey('keyup', 'KeyF');
      const afterXr = exp.getCameraSnapshotForDebug!();
      expect(afterXr.pitchRad).toBe(xrStartPitch);
      expect(xrRig.rotation.x).toBe(xrStartRotX);

      exp.dispose();
    } finally {
      env.restore();
    }
  });

  it('documents R / F look up and down in SurfaceWalkHud while keeping existing hints', () => {
    const hudSrc = readProjectFile('src/components/SurfaceWalkHud.tsx');
    expect(hudSrc).toContain('R / F to look up and down');
    expect(hudSrc).toContain('W A S D or arrows to walk, drag to look, Space to hop');
    expect(hudSrc).toContain('Q / E or Left / Right to turn');
  });
});
