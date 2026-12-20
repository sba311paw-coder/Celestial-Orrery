import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  createVenusSurfaceExperience,
  evaluateVenusDescentAltitudeM,
  evaluateVenusDescentCamY,
} from '../../three/surfaceWalk/venusSurfaceScene';
import { STAR_SYSTEMS } from '../systems';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar') ?? STAR_SYSTEMS[0];

function createMockDomElement() {
  return {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getAttribute: vi.fn(() => null),
    setAttribute: vi.fn(),
    removeAttribute: vi.fn(),
  };
}

function relativeDescentSpeed(t: number): number {
  const eps = 0.005;
  const a0 = evaluateVenusDescentAltitudeM(t, 40);
  const a1 = evaluateVenusDescentAltitudeM(t + eps, 40);
  return (a0 - a1) / eps / Math.max(1e-6, a0);
}

describe('Prompt 21b2f — Venus gentle free-fall start and natural touchdown dust cloud', () => {
  it('never goes up, matches on-screen speed within 10% across 16 s and 30 s, and has no jumps between 16 and 30 s', () => {
    const dt = 0.05;
    let prevAlt = evaluateVenusDescentAltitudeM(0, 40);
    for (let t = dt; t <= 40.0001; t += dt) {
      const alt = evaluateVenusDescentAltitudeM(Math.min(40, t), 40);
      expect(alt).toBeLessThanOrEqual(prevAlt + 1e-6);
      prevAlt = alt;
    }

    expect(evaluateVenusDescentAltitudeM(16, 40)).toBeCloseTo(47_000, 1);
    expect(evaluateVenusDescentAltitudeM(30, 40)).toBeCloseTo(2_000, 1);

    const before16 = relativeDescentSpeed(15.95);
    const after16 = relativeDescentSpeed(16.05);
    expect(Math.abs(after16 - before16) / before16).toBeLessThanOrEqual(0.1);

    const before30 = relativeDescentSpeed(29.95);
    const after30 = relativeDescentSpeed(30.05);
    expect(Math.abs(after30 - before30) / before30).toBeLessThanOrEqual(0.1);

    // Smoothly varying on-screen speed across 16..30 s with no sudden jumps
    let prevRel = relativeDescentSpeed(16.05);
    for (let t = 16.15; t <= 29.95; t += 0.1) {
      const rel = relativeDescentSpeed(t);
      expect(rel).toBeGreaterThan(0);
      expect(Math.abs(rel - prevRel)).toBeLessThan(0.015);
      prevRel = rel;
    }
  });

  it('holds the camera at 25 m ± 2 from 37 to 38.4 s then eases to eye height by 40 s', () => {
    for (let t = 37.0; t <= 38.4001; t += 0.1) {
      const y = evaluateVenusDescentCamY(Math.min(38.4, t), 40, 0, 1.7, 25);
      expect(Math.abs(y - 25)).toBeLessThanOrEqual(2);
    }
    expect(evaluateVenusDescentCamY(40, 40, 0, 1.7, 25)).toBeCloseTo(1.7, 4);
  });

  it('shows a low 12–24 puff dust cloud in one draw call for 2.5–3.5 s, rising <= 2.5 m, spreading 6–10 m, with at most one lander', () => {
    const dom = createMockDomElement();
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 24000);
    const xrRig = new THREE.Group();

    const exp = createVenusSurfaceExperience({
      system: SOLAR_SYSTEM,
      simDays: 0,
      camera,
      domElement: dom as unknown as HTMLElement,
      maxAnisotropy: 4,
      isSoftwareGl: true,
      environmentTexture: null,
      onTelemetry: vi.fn(),
      onCompleteExit: vi.fn(),
    });

    const dust = exp.scene.getObjectByName('venus_touchdown_dust') as THREE.Points;
    const grounded = exp.scene.getObjectByName('venera13_lander_procedural')!;
    const falling = exp.scene.getObjectByName('venus_descent_lander')!;
    expect(dust).toBeDefined();
    expect(dust.isPoints).toBe(true);

    const posAttr = dust.geometry.attributes.position as THREE.BufferAttribute;
    expect(posAttr.count).toBeGreaterThanOrEqual(12);
    expect(posAttr.count).toBeLessThanOrEqual(24);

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

    let dustVisibleSec = 0;
    let maxHeightM = 0;
    let maxSpreadM = 0;

    for (let i = 1; i <= 860; i++) {
      step(0.05);
      expect((grounded.visible ? 1 : 0) + (falling.visible ? 1 : 0)).toBeLessThanOrEqual(1);

      if (dust.visible) {
        dustVisibleSec += 0.05;
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let p = 0; p < posAttr.count; p++) {
          const px = posAttr.getX(p);
          const py = posAttr.getY(p);
          const pz = posAttr.getZ(p);
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
          if (py > maxHeightM) maxHeightM = py;
        }
        maxSpreadM = Math.max(maxSpreadM, maxX - minX, maxZ - minZ);
      }
    }

    expect(dustVisibleSec).toBeGreaterThanOrEqual(2.5);
    expect(dustVisibleSec).toBeLessThanOrEqual(3.5);
    expect(maxHeightM).toBeGreaterThan(0.9);
    expect(maxHeightM).toBeLessThanOrEqual(2.5);
    expect(maxSpreadM).toBeGreaterThanOrEqual(6);
    expect(maxSpreadM).toBeLessThanOrEqual(10);
    expect(dust.visible).toBe(false);

    exp.dispose();
  });
});
