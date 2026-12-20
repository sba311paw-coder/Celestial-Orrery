import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  createVenusSurfaceExperience,
  evaluateVenusDescentAltitudeM,
  evaluateVenusDescentStage,
  evaluateVenusGroundPixel,
  generateVenusSlabGrid,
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

describe('Prompt 21b2c — Venus one lander only, subtle soil seams, 10 s parachute stage', () => {
  it('shows at most one lander at every point of descent, touchdown, skip to surface, and back to orbit', () => {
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
    expect(grounded).toBeDefined();
    expect(falling).toBeDefined();

    // Before first frame: grounded lander is hidden
    expect(grounded.visible).toBe(false);
    expect(falling.visible).toBe(false);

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

    // Sweep entire 40 s descent frame-by-frame
    let sawFalling = false;
    let sawGrounded = false;
    for (let i = 0; i < 820; i++) {
      step(0.05);
      const visibleCount = (grounded.visible ? 1 : 0) + (falling.visible ? 1 : 0);
      expect(visibleCount).toBeLessThanOrEqual(1);
      if (falling.visible) sawFalling = true;
      if (grounded.visible) sawGrounded = true;
    }
    expect(sawFalling).toBe(true);
    expect(sawGrounded).toBe(true);
    // After touchdown: exactly the grounded lander is visible
    expect(grounded.visible).toBe(true);
    expect(falling.visible).toBe(false);

    // Ascending (Back to orbit): still exactly one lander
    exp.commands.requestBackToOrbit();
    step(0.05);
    expect((grounded.visible ? 1 : 0) + (falling.visible ? 1 : 0)).toBe(1);
    expect(grounded.visible).toBe(true);
    expect(falling.visible).toBe(false);
    exp.dispose();

    // Skip to surface path: exactly one lander
    const exp2 = createVenusSurfaceExperience({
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
    const g2 = exp2.scene.getObjectByName('venera13_lander_procedural')!;
    const f2 = exp2.scene.getObjectByName('venus_descent_lander')!;
    exp2.commands.skipToSurface();
    exp2.updateFrame({
      dtSec: 0.05,
      simDays: 0,
      system: SOLAR_SYSTEM,
      isXrPresenting: false,
      xrSession: null,
      xrRig,
      xrCamera: null,
    });
    expect(g2.visible).toBe(true);
    expect(f2.visible).toBe(false);
    exp2.dispose();
  });

  it('gives the parachute stage (70 to 47 km) roughly 9 to 11 seconds of the 40 s descent', () => {
    const dt = 0.05;
    let chuteSec = 0;
    let entrySec = 0;
    for (let t = 0; t < 40; t += dt) {
      const alt = evaluateVenusDescentAltitudeM(t, 40);
      const stage = evaluateVenusDescentStage(alt).id;
      if (stage === 'entry') entrySec += dt;
      if (stage === 'parachute') chuteSec += dt;
    }
    expect(entrySec).toBeGreaterThanOrEqual(5);
    expect(entrySec).toBeLessThanOrEqual(7);
    expect(chuteSec).toBeGreaterThanOrEqual(9);
    expect(chuteSec).toBeLessThanOrEqual(11);
    expect(evaluateVenusDescentAltitudeM(40, 40)).toBe(0);
  });

  it('keeps dark soil seams and pockets as only a small share of the ground texture', () => {
    const macroN = 7;
    const microN = 12;
    const macroCells = generateVenusSlabGrid(macroN, 19820301, 0.06);
    const microCells = generateVenusSlabGrid(microN, 30307513, 0.05);

    const grid = 64;
    let darkCount = 0;
    const total = grid * grid;
    for (let y = 0; y < grid; y++) {
      for (let x = 0; x < grid; x++) {
        const px = evaluateVenusGroundPixel(x / grid, y / grid, macroN, macroCells, microN, microCells, 0);
        if (px.isDarkSoil) darkCount++;
      }
    }
    const darkFraction = darkCount / total;
    expect(darkFraction).toBeGreaterThan(0);
    expect(darkFraction).toBeLessThan(0.12);
  });
});
