import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  buildPlanetaryInteriorProfile,
  resolveInteriorArchetype,
} from '../planetaryInteriors';
import { buildPlanetInteriorCutaway } from '../../three/planetInteriorCutaway';

function findPlanet(systemId: string, planetId: string) {
  const sys = STAR_SYSTEMS.find((s) => s.id === systemId);
  if (!sys) throw new Error(`System not found: ${systemId}`);
  const planet = sys.planets.find((p) => p.id === planetId);
  if (!planet) throw new Error(`Planet not found: ${planetId}`);
  return planet;
}

describe('Planetary Interior Cutaway Model & 3D Assembly', () => {
  it('resolves distinct interior archetypes across terrestrial, iron-rich, volcanic, icy, gas giant, and ice giant planets', () => {
    expect(resolveInteriorArchetype(findPlanet('solar', 'earth'))).toBe('terrestrial-earth');
    expect(resolveInteriorArchetype(findPlanet('solar', 'mercury'))).toBe('iron-rich-mercury');
    expect(resolveInteriorArchetype(findPlanet('solar', 'mars'))).toBe('arid-terrestrial');
    expect(resolveInteriorArchetype(findPlanet('cancri55', 'cancri-e'))).toBe('lava-super-earth');
    expect(resolveInteriorArchetype(findPlanet('trappist1', 'trappist-g'))).toBe('cryo-ocean-world');
    expect(resolveInteriorArchetype(findPlanet('solar', 'jupiter'))).toBe('gas-giant');
    expect(resolveInteriorArchetype(findPlanet('solar', 'neptune'))).toBe('ice-giant');
  });

  it('produces contiguous radial shells spanning 0..1 with accurate kilometer depths for every planet in every system', () => {
    for (const sys of STAR_SYSTEMS) {
      for (const planet of sys.planets) {
        const profile = buildPlanetaryInteriorProfile(planet);
        expect(profile.layers.length).toBeGreaterThanOrEqual(4);
        expect(profile.layers[0].innerFrac).toBe(0);
        expect(profile.layers[profile.layers.length - 1].outerFrac).toBe(1);
        expect(profile.coreTempK).toBeGreaterThan(500);
        expect(profile.corePressureGPa).toBeGreaterThan(5);

        for (let i = 0; i < profile.layers.length; i++) {
          const layer = profile.layers[i];
          expect(layer.outerFrac).toBeGreaterThan(layer.innerFrac);
          expect(layer.innerDepthKm).toBeGreaterThanOrEqual(layer.outerDepthKm);
          if (i > 0) {
            expect(layer.innerFrac).toBeCloseTo(profile.layers[i - 1].outerFrac, 5);
          }
        }
      }
    }
  });

  it('gives Mercury an oversized metallic core (>75% radius) and Jupiter a liquid metallic hydrogen layer', () => {
    const mercury = buildPlanetaryInteriorProfile(findPlanet('solar', 'mercury'));
    const mercuryOuterCore = mercury.layers.find((l) => l.id === 'outer-core');
    expect(mercuryOuterCore?.outerFrac).toBeGreaterThan(0.75);

    const jupiter = buildPlanetaryInteriorProfile(findPlanet('solar', 'jupiter'));
    const metallicH = jupiter.layers.find((l) => l.id === 'metallic-h');
    expect(metallicH).toBeDefined();
    expect(metallicH?.state).toBe('Metallic Liquid');
  });

  it('builds, aims, animates cutaway opening/closing, highlights layers, and disposes cleanly', () => {
    const earth = findPlanet('solar', 'earth');
    const dummyMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6 });
    const cutaway = buildPlanetInteriorCutaway(earth, dummyMat, false);

    expect(cutaway.root.visible).toBe(false);
    expect(cutaway.getOpenProgress()).toBe(0);

    // Aim toward an approaching visitor camera
    cutaway.aimTowardDirection(1, 0.5);

    // Simulate smooth cutaway opening over several frames
    let prog = 0;
    for (let step = 0; step < 30; step++) {
      prog = cutaway.update(0.05, step * 0.05, 1, 'outer-core');
    }
    expect(prog).toBeGreaterThan(0.95);
    expect(cutaway.root.visible).toBe(true);

    // Simulate smooth cutaway closing when exiting focus
    for (let step = 0; step < 40; step++) {
      prog = cutaway.update(0.05, 1.5 + step * 0.05, 0, null);
    }
    expect(prog).toBeLessThan(0.02);

    cutaway.dispose();
    dummyMat.dispose();
  });
});
