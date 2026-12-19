import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { STAR_SYSTEMS } from '../systems';
import {
  buildMarsRockGeometry,
  createMarsSurfaceExperience,
  evaluatePerseveranceEdlSpeedMs,
  MARS_ROCK_VARIANT_COUNT,
} from '../../three/surfaceWalk/marsSurfaceScene';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar') ?? STAR_SYSTEMS[0];

describe('Prompt 21b1c: Mars descent backshell, real map below, real EDL speeds, dusty rocks, sandy ground detail', () => {
  it('interpolates real Perseverance EDL speeds accurately across altitudes', () => {
    expect(evaluatePerseveranceEdlSpeedMs(125_000)).toBeCloseTo(5400, 0);
    expect(evaluatePerseveranceEdlSpeedMs(11_000)).toBeCloseTo(420, 0);
    expect(evaluatePerseveranceEdlSpeedMs(2_100)).toBeCloseTo(90, 0);
    expect(evaluatePerseveranceEdlSpeedMs(0)).toBeCloseTo(0.75, 2);

    // Smoothly decreasing as altitude drops
    const sHi = evaluatePerseveranceEdlSpeedMs(9_000);
    const sMid = evaluatePerseveranceEdlSpeedMs(5_000);
    const sLo = evaluatePerseveranceEdlSpeedMs(1_000);
    expect(sHi).toBeGreaterThan(sMid);
    expect(sMid).toBeGreaterThan(sLo);
    expect(sLo).toBeGreaterThan(0.75);
  });

  it('gives Mars rocks bright butterscotch-dusty tops lighter than undersides (not near black)', () => {
    for (let v = 0; v < MARS_ROCK_VARIANT_COUNT; v++) {
      const geo = buildMarsRockGeometry(v);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const col = geo.attributes.color as THREE.BufferAttribute;

      let topSum = 0;
      let topN = 0;
      let botSum = 0;
      let botN = 0;
      for (let i = 0; i < pos.count; i++) {
        const lum = col.getX(i) * 0.2126 + col.getY(i) * 0.7152 + col.getZ(i) * 0.0722;
        if (pos.getY(i) > 0.14) {
          topSum += lum;
          topN++;
        } else if (pos.getY(i) < -0.1) {
          botSum += lum;
          botN++;
        }
      }
      const topMean = topSum / Math.max(1, topN);
      const botMean = botSum / Math.max(1, botN);

      expect(topMean).toBeGreaterThan(botMean);
      // Warm butterscotch dust top is clearly bright (not near black)
      expect(topMean).toBeGreaterThan(0.5);
      expect(botMean).toBeGreaterThan(0.08);
      geo.dispose();
    }
  });

  it('shows backshell strictly in parachute stage, keeps orbital proxy globe inside camera.far, and provides terrain detail map', () => {
    const fakeEl = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      getAttribute: vi.fn(() => null),
      setAttribute: vi.fn(),
      removeAttribute: vi.fn(),
    } as unknown as HTMLElement;
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.2, 4200);
    const xrRig = new THREE.Group();
    const exp = createMarsSurfaceExperience({
      system: SOLAR_SYSTEM,
      simDays: 0,
      camera,
      domElement: fakeEl,
      maxAnisotropy: 1,
      isSoftwareGl: true,
      environmentTexture: null,
      onTelemetry: () => {},
      onCompleteExit: () => {},
    });

    const backshell = exp.scene.getObjectByName('perseverance_backshell_procedural');
    expect(backshell).toBeTruthy();
    const chuteGroup = backshell?.parent;
    expect(chuteGroup).toBeTruthy();

    // Entry stage: backshell/chute hidden
    exp.updateFrame({
      dtSec: 0.05,
      simDays: 0,
      system: SOLAR_SYSTEM,
      isXrPresenting: false,
      xrSession: null,
      xrRig,
      xrCamera: null,
    });
    expect(chuteGroup?.visible).toBe(false);

    // Advance into parachute stage (~0.5 of 40 s = 20 s)
    for (let i = 0; i < 400; i++) {
      exp.updateFrame({
        dtSec: 0.05,
        simDays: 0,
        system: SOLAR_SYSTEM,
        isXrPresenting: false,
        xrSession: null,
        xrRig,
        xrCamera: null,
      });
    }
    expect(chuteGroup?.visible).toBe(true);

    // Orbital Mars proxy globe stays visible and inside camera.far during parachute descent
    const orbitalGlobe = exp.scene.getObjectByName('mars_orbital_globe') as THREE.Mesh | undefined;
    expect(orbitalGlobe).toBeTruthy();
    expect(orbitalGlobe?.visible).toBe(true);
    const globeDist = camera.position.distanceTo(orbitalGlobe!.position);
    expect(globeDist).toBeLessThan(camera.far);

    // Ground material carries a procedural tiling detail map
    let hasDetailMap = false;
    exp.scene.traverse((obj) => {
      if ('isMesh' in obj && obj.isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (mat?.userData?.detailMap) {
          hasDetailMap = true;
        }
      }
    });
    expect(hasDetailMap).toBe(true);

    // Skip to surface -> parachute/backshell hidden again
    exp.commands.skipToSurface();
    expect(chuteGroup?.visible).toBe(false);

    exp.dispose();
  });
});
