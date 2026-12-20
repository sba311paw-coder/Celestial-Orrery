import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  createVenusSurfaceExperience,
  evaluateVenusDescentStage,
  generateVenusSlabGrid,
} from '../../three/surfaceWalk/venusSurfaceScene';
import { STAR_SYSTEMS } from '../systems';
import type { SurfaceWalkTelemetry } from '../../surface/surfaceTypes';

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

describe('Prompt 21b2b — Venus trip down and ground fixes', () => {
  it('picks EDL stages by altitude (60 km parachute, 20 km & 6.4 km aerobrake free fall)', () => {
    expect(evaluateVenusDescentStage(95_000).id).toBe('entry');
    expect(evaluateVenusDescentStage(75_000).id).toBe('entry');

    const at60km = evaluateVenusDescentStage(60_000);
    expect(at60km.id).toBe('parachute');
    expect(at60km.label).toBe('Parachute · Cloud deck');

    const at20km = evaluateVenusDescentStage(20_000);
    expect(at20km.id).toBe('aerobrake');
    expect(at20km.label).toBe('Aerobrake free fall');

    const at6p4km = evaluateVenusDescentStage(6_400);
    expect(at6p4km.id).toBe('aerobrake');
    expect(at6p4km.label).toBe('Aerobrake free fall');

    expect(evaluateVenusDescentStage(0).id).toBe('touchdown');
  });

  it('hides parachute below 47 km, shows lander under chute and alone in free fall, matches fog to horizon, and casts no sharp shadows', () => {
    const dom = createMockDomElement();
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
    const xrRig = new THREE.Group();
    let latestTel: SurfaceWalkTelemetry | null = null;

    const exp = createVenusSurfaceExperience({
      system: SOLAR_SYSTEM,
      simDays: 0,
      camera,
      domElement: dom as unknown as HTMLElement,
      maxAnisotropy: 4,
      isSoftwareGl: true,
      environmentTexture: null,
      onTelemetry: (snap) => {
        latestTel = snap;
      },
      onCompleteExit: vi.fn(),
    });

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

    // No light casts sharp shadows
    let lightCount = 0;
    exp.scene.traverse((obj) => {
      if ((obj as THREE.Light).isLight) {
        lightCount++;
        expect((obj as THREE.Light).castShadow).toBe(false);
      }
    });
    expect(lightCount).toBeGreaterThanOrEqual(2);

    // Fog colour equals sky dome horizon colour
    const skyDome = exp.scene.getObjectByName('venus_overcast_sky_dome') as THREE.Mesh;
    const skyMat = skyDome.material as THREE.ShaderMaterial;
    const fog = exp.scene.fog as THREE.FogExp2;
    expect(fog.color.getHex()).toBe((skyMat.uniforms.uHorizonColor.value as THREE.Color).getHex());
    expect(skyMat.fragmentShader).toContain('#include <tonemapping_fragment>');
    expect(skyMat.fragmentShader).toContain('#include <colorspace_fragment>');

    const parachute = exp.scene.getObjectByName('venus_parachute_group')!;
    const descentLander = exp.scene.getObjectByName('venus_descent_lander')!;
    expect(parachute).toBeDefined();
    expect(descentLander).toBeDefined();

    // Advance into parachute cloud-deck stage (~60 km: t ≈ 0.20 -> 8 s = 160 steps)
    for (let i = 0; i < 160; i++) step(0.05);
    expect(latestTel!.altitudeM).toBeGreaterThan(47_000);
    expect(latestTel!.altitudeM).toBeLessThan(70_000);
    expect(latestTel!.descentStageLabel).toBe('Parachute · Cloud deck');
    expect(parachute.visible).toBe(true);
    expect(descentLander.visible).toBe(true);
    // Lander hangs directly below the parachute canopy at line convergence
    expect(descentLander.position.y).toBeLessThan(parachute.position.y - 10);

    // Advance to ~6.4 km under the 10 s parachute curve (t ≈ 30.4 s -> 608 steps total -> 448 more)
    for (let i = 0; i < 448; i++) step(0.05);
    expect(latestTel!.altitudeM).toBeLessThan(47_000);
    expect(latestTel!.altitudeM).toBeCloseTo(6_400, -2);
    expect(latestTel!.descentStageLabel).toBe('Aerobrake free fall');
    expect(parachute.visible).toBe(false);
    expect(descentLander.visible).toBe(true);
    // Cloud deck colour has fully faded out below 47 km
    expect(skyMat.uniforms.uCloudDeckMix.value).toBe(0);
    expect(fog.color.getHex()).toBe((skyMat.uniforms.uHorizonColor.value as THREE.Color).getHex());

    // Touchdown hides both chute and descent lander
    exp.commands.skipToSurface();
    step(0.05);
    expect(parachute.visible).toBe(false);
    expect(descentLander.visible).toBe(false);
    expect(fog.color.getHex()).toBe((skyMat.uniforms.uHorizonColor.value as THREE.Color).getHex());

    exp.dispose();
  });

  it('generates many mixed-size slab and soil cells instead of 24 equal cobblestones', () => {
    const macroCells = generateVenusSlabGrid(7, 19820301, 0.22);
    const microCells = generateVenusSlabGrid(12, 30307513, 0.14);
    const allCells = [...macroCells, ...microCells];

    expect(allCells.length).toBeGreaterThanOrEqual(150);
    const weights = allCells.map((c) => c.weight);
    const minW = Math.min(...weights);
    const maxW = Math.max(...weights);
    expect(maxW / minW).toBeGreaterThan(2.0);
    expect(allCells.some((c) => c.isSoil)).toBe(true);
    expect(allCells.some((c) => !c.isSoil)).toBe(true);
  });
});
