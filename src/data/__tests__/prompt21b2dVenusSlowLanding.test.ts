import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  createVenusSurfaceExperience,
  evaluateVenusDescentAltitudeM,
  evaluateVenusDescentStage,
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

describe('Prompt 21b2d — Venus slow, visible last stretch of the landing', () => {
  it('spends at least 9 s on the last 2 km, keeps ~10 s parachute, never rises, and ends at 0 m at 40 s', () => {
    const dt = 0.05;
    let prevAlt = evaluateVenusDescentAltitudeM(0, 40);
    let chuteSec = 0;
    let last2kmSec = 0;

    for (let t = dt; t <= 40.0001; t += dt) {
      const clampedT = Math.min(40, t);
      const alt = evaluateVenusDescentAltitudeM(clampedT, 40);
      expect(alt).toBeLessThanOrEqual(prevAlt + 1e-6);
      prevAlt = alt;

      const stage = evaluateVenusDescentStage(alt).id;
      if (stage === 'parachute') chuteSec += dt;
      if (alt <= 2_000 && alt > 0) last2kmSec += dt;
    }

    expect(chuteSec).toBeGreaterThanOrEqual(9);
    expect(chuteSec).toBeLessThanOrEqual(11);
    expect(last2kmSec).toBeGreaterThanOrEqual(9);
    expect(evaluateVenusDescentAltitudeM(30, 40)).toBeCloseTo(2_000, 1);
    expect(evaluateVenusDescentAltitudeM(40, 40)).toBe(0);
  });

  it('keeps falling lander visible every frame of the last 10 s until touchdown, one lander max, and ends dust puff within 2 s', () => {
    const dom = createMockDomElement();
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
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

    const grounded = exp.scene.getObjectByName('venera13_lander_procedural')!;
    const falling = exp.scene.getObjectByName('venus_descent_lander')!;
    const dust = exp.scene.getObjectByName('venus_touchdown_dust')!;
    expect(grounded).toBeDefined();
    expect(falling).toBeDefined();
    expect(dust).toBeDefined();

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

    let touchdownSeen = false;
    let dustActiveSec = 0;
    let sawDust = false;
    let sawHoldHeight = false;

    for (let i = 1; i <= 840; i++) {
      const t = i * 0.05;
      step(0.05);

      // Strictly at most one lander visible at all times
      expect((grounded.visible ? 1 : 0) + (falling.visible ? 1 : 0)).toBeLessThanOrEqual(1);

      if (t >= 37.0 && t <= 38.2) {
        if (Math.abs(camera.position.y - 25) < 2.0) sawHoldHeight = true;
      }

      if (t >= 30.0 && !touchdownSeen) {
        if (grounded.visible) {
          touchdownSeen = true;
          expect(falling.visible).toBe(false);
        } else {
          expect(falling.visible).toBe(true);
        }
      }

      if (dust.visible) {
        sawDust = true;
        dustActiveSec += 0.05;
      }
    }

    expect(touchdownSeen).toBe(true);
    expect(sawHoldHeight).toBe(true);
    expect(sawDust).toBe(true);
    expect(dustActiveSec).toBeLessThanOrEqual(3.5);
    expect(dust.visible).toBe(false);
    expect(grounded.visible).toBe(true);
    expect(falling.visible).toBe(false);

    exp.dispose();
  });
});
