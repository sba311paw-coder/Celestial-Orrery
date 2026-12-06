import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  evaluateTerrainVertexColor,
  generatePlanetHeightmap,
  pickDefaultSurfacePlanet,
  resolveGeologicalArchetype,
  sampleHeightmapAtUV,
} from '../surfaceTopography';
import { buildSurfaceTerrainAssembly } from '../../three/surfaceTerrainMesh';

function findPlanet(systemId: string, planetId: string) {
  const sys = STAR_SYSTEMS.find((s) => s.id === systemId);
  if (!sys) throw new Error(`System not found: ${systemId}`);
  const planet = sys.planets.find((p) => p.id === planetId);
  if (!planet) throw new Error(`Planet not found: ${planetId}`);
  return { sys, planet };
}

describe('Exoplanet Surface Topography Engine', () => {
  it('classifies planetary geological archetypes accurately across star systems', () => {
    const { planet: earth } = findPlanet('solar', 'earth');
    const { planet: mars } = findPlanet('solar', 'mars');
    const { planet: mercury } = findPlanet('solar', 'mercury');
    const { planet: jupiter } = findPlanet('solar', 'jupiter');
    const { planet: cancriE } = findPlanet('cancri55', 'cancri-e');
    const { planet: trappistG } = findPlanet('trappist1', 'trappist-g');

    expect(resolveGeologicalArchetype(earth).archetype).toBe('terrestrial-ocean');
    expect(resolveGeologicalArchetype(mars).archetype).toBe('arid-rust');
    expect(resolveGeologicalArchetype(mercury).archetype).toBe('barren-cratered');
    expect(resolveGeologicalArchetype(jupiter).archetype).toBe('gas-cloud-tops');
    expect(resolveGeologicalArchetype(cancriE).archetype).toBe('volcanic-lava');
    expect(resolveGeologicalArchetype(trappistG).archetype).toBe('cryo-icy');
  });

  it('generates deterministic heightmaps for the same planet & seed and varies across survey sectors', () => {
    const { planet: mars } = findPlanet('solar', 'mars');
    const a = generatePlanetHeightmap(mars, 48, 0);
    const b = generatePlanetHeightmap(mars, 48, 0);
    const c = generatePlanetHeightmap(mars, 48, 1);

    expect(a.heightsNorm.length).toBe(48 * 48);
    expect(a.heightsKm.length).toBe(48 * 48);
    expect(a.slopesDeg.length).toBe(48 * 48);
    expect(Array.from(a.heightsNorm)).toEqual(Array.from(b.heightsNorm));

    let diffCount = 0;
    for (let i = 0; i < a.heightsNorm.length; i++) {
      if (Math.abs(a.heightsNorm[i] - c.heightsNorm[i]) > 1e-4) diffCount++;
    }
    expect(diffCount).toBeGreaterThan(100);
  });

  it('scales physical relief inversely with surface gravity and produces valid telemetry & landmarks', () => {
    const { planet: mars } = findPlanet('solar', 'mars');
    const { planet: earth } = findPlanet('solar', 'earth');
    const marsMap = generatePlanetHeightmap(mars, 64, 0);
    const earthMap = generatePlanetHeightmap(earth, 64, 0);

    // Lower-gravity Mars supports greater vertical relief than Earth
    expect(marsMap.reliefKm).toBeGreaterThan(earthMap.reliefKm);
    expect(earthMap.datumNorm).not.toBeNull();
    expect(earthMap.datumCoveragePct).toBeGreaterThan(5);
    expect(earthMap.datumCoveragePct).toBeLessThan(95);
    expect(earthMap.hypsometricBins.length).toBe(16);
    expect(earthMap.landmarks.length).toBe(3);

    for (let i = 0; i < earthMap.heightsNorm.length; i++) {
      expect(Number.isFinite(earthMap.heightsNorm[i])).toBe(true);
      expect(earthMap.heightsNorm[i]).toBeGreaterThanOrEqual(0);
      expect(earthMap.heightsNorm[i]).toBeLessThanOrEqual(1);
      expect(Number.isFinite(earthMap.slopesDeg[i])).toBe(true);
      expect(earthMap.slopesDeg[i]).toBeGreaterThanOrEqual(0);
    }
  });

  it('samples UV elevation, slope, coordinates, and geological units cleanly', () => {
    const { planet: earth } = findPlanet('solar', 'earth');
    const hm = generatePlanetHeightmap(earth, 48, 0);
    const sample = sampleHeightmapAtUV(hm, 0.45, 0.52, 6371);

    expect(Number.isFinite(sample.elevationKm)).toBe(true);
    expect(Number.isFinite(sample.slopeDeg)).toBe(true);
    expect(sample.latDeg).toBeGreaterThanOrEqual(-90);
    expect(sample.latDeg).toBeLessThanOrEqual(90);
    expect(sample.geologicalUnit.length).toBeGreaterThan(3);
  });

  it('evaluates valid sRGB colors across all shading modes and contour overlays', () => {
    const modes = ['true-color', 'hypsometric', 'slope'] as const;
    for (const mode of modes) {
      const base = evaluateTerrainVertexColor('terrestrial-ocean', mode, 0.5, 14, false);
      const contoured = evaluateTerrainVertexColor('terrestrial-ocean', mode, 0.5, 14, true);
      for (const ch of [...base, ...contoured]) {
        expect(ch).toBeGreaterThanOrEqual(0);
        expect(ch).toBeLessThanOrEqual(1);
      }
      // 0.5 * 14 = 7.0 -> directly on a contour band, so contoured should darken
      expect(contoured[0]).toBeLessThanOrEqual(base[0]);
    }
  });

  it('picks a sensible default surface planet when focused on star or overview', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const pickedOverview = pickDefaultSurfacePlanet(trappist, null);
    expect(pickedOverview).not.toBeNull();
    expect(pickedOverview?.inHabitableZone).toBe(true);

    const pickedSpecific = pickDefaultSurfacePlanet(trappist, 'trappist-b');
    expect(pickedSpecific?.id).toBe('trappist-b');
  });

  it('builds, mutates, probes, and cleanly disposes Three.js terrain-block and globe assemblies', () => {
    const { planet: earth } = findPlanet('solar', 'earth');
    const hm = generatePlanetHeightmap(earth, 32, 0);

    for (const mode of ['terrain-block', 'globe'] as const) {
      const assembly = buildSurfaceTerrainAssembly(hm, mode, 2.2, 'true-color', true, false);
      expect(assembly.geometryMode).toBe(mode);
      expect(assembly.root.children.length).toBeGreaterThan(0);
      expect(assembly.raycastTarget.layers.isEnabled(1)).toBe(true);

      assembly.updateVerticalExaggeration(3.5);
      assembly.updateColors('hypsometric', false);
      assembly.updateColors('slope', true);
      assembly.setWireframeVisible(true);
      assembly.setProbeAtUV(0.35, 0.6);
      assembly.hideProbe();
      assembly.dispose();
    }
  });
});
