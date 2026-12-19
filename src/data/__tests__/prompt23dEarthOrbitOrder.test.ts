import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildNasaMissionsOverlay,
  computeEarthOrbitRadii,
  computeSafeCraftModelScale,
  CRAFT_TARGET_RADIUS,
  HUBBLE_ORBIT_EARTH_RADII,
  LUNA_ORBIT_EARTH_RADII,
  TESS_ORBIT_EARTH_RADII,
  TESS_ORBIT_ECC,
  type NasaFleetHostBodyState,
} from '../../three/nasaMissionsOverlay';
import type { SpacecraftOrbitLineCandidate } from '../../three/spacecraftPicking';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import { STAR_SYSTEMS } from '../systems';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const EARTH_ATMOSPHERE_SHELL = 1.036;

function createMockCanvas() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  return {
    width: 64,
    height: 64,
    getContext: () => ({
      clearRect: noop,
      fillRect: noop,
      beginPath: noop,
      arc: noop,
      fill: noop,
      createRadialGradient: () => grad,
      fillStyle: '',
    }),
  };
}

let hadDocument = false;
beforeAll(() => {
  hadDocument = typeof (globalThis as { document?: unknown }).document !== 'undefined';
  if (!hadDocument) {
    (globalThis as { document?: unknown }).document = {
      createElement: () => createMockCanvas(),
    };
  }
});

afterAll(() => {
  if (!hadDocument) {
    delete (globalThis as { document?: unknown }).document;
  }
});

describe('Prompt 23d: Earth orbit rings in real order (Hubble < TESS < Luna)', () => {
  it('keeps Hubble < TESS near < TESS far ≈ Luna and Luna > 2.3R for normal and enlarged Earth', () => {
    const earth = SOLAR_SYSTEM.planets.find((p) => p.id === 'earth')!;
    const luna = earth.moons!.find((m) => m.id === 'moon')!;
    expect(luna.radiusScene).toBe(0.28);
    expect(luna.orbitRadiusScene).toBeCloseTo(earth.visualRadius * LUNA_ORBIT_EARTH_RADII, 4);

    // Real orbital periods remain intact
    expect(NASA_SPACECRAFT_ASSETS.hubble.orbitalPeriodDays).toBeCloseTo(95 / 1440, 6);
    expect(NASA_SPACECRAFT_ASSETS.tess.orbitalPeriodDays).toBeCloseTo(13.7, 4);
    expect(luna.orbitalPeriodDays).toBeCloseTo(27.32, 4);

    // Verify order & clearance at both normal (1.15) and enlarged (2.0) Earth radii
    for (const drawnEarthR of [earth.visualRadius, 2.0]) {
      const radii = computeEarthOrbitRadii(drawnEarthR);
      expect(radii.hubbleRadius).toBeGreaterThanOrEqual(drawnEarthR * 1.1);
      expect(radii.hubbleRadius).toBeLessThanOrEqual(drawnEarthR * 1.15);
      expect(radii.hubbleRadius).toBeLessThan(radii.tessPerigee);
      expect(radii.tessPerigee).toBeLessThan(radii.tessApogee);
      expect(radii.tessApogee).toBeCloseTo(radii.lunaRadius, 2);
      expect(radii.lunaRadius).toBeGreaterThan(drawnEarthR * 2.3);
      expect(radii.lunaRadius).toBeGreaterThanOrEqual(drawnEarthR * 2.4);

      // Hubble model inner edge stays strictly outside Earth's atmosphere shell (1.036 R)
      const hubbleScale = computeSafeCraftModelScale({
        desiredScale: NASA_SPACECRAFT_ASSETS.hubble.sceneScale * 1.35,
        craftOrbitRadiusScene: radii.hubbleRadius,
        hostVisualRadius: drawnEarthR,
      });
      const hubbleInnerEdge = radii.hubbleRadius - CRAFT_TARGET_RADIUS * hubbleScale;
      expect(hubbleInnerEdge).toBeGreaterThan(drawnEarthR * EARTH_ATMOSPHERE_SHELL);
    }

    expect(HUBBLE_ORBIT_EARTH_RADII).toBeCloseTo(NASA_SPACECRAFT_ASSETS.hubble.orbitRadiusFactor!, 4);
    expect(TESS_ORBIT_EARTH_RADII).toBeCloseTo(NASA_SPACECRAFT_ASSETS.tess.orbitRadiusFactor!, 4);
  });

  it('draws TESS as a true oval reaching from outside Hubble to Luna in the runtime overlay', () => {
    const earth = SOLAR_SYSTEM.planets.find((p) => p.id === 'earth')!;
    const overlay = buildNasaMissionsOverlay();
    const cam = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 1000);

    for (const drawnEarthR of [earth.visualRadius, 2.0]) {
      const hosts: Record<string, NasaFleetHostBodyState> = {
        sol: { position: new THREE.Vector3(0, 0, 0), visualRadius: 3.5, orbitRadiusScene: 0 },
        earth: { position: new THREE.Vector3(18.8, 0, 0), visualRadius: drawnEarthR, orbitRadiusScene: 18.8 },
        jupiter: { position: new THREE.Vector3(60, 0, 0), visualRadius: 2.2, orbitRadiusScene: 60 },
        saturn: { position: new THREE.Vector3(95, 0, 0), visualRadius: 2.0, orbitRadiusScene: 95 },
      };
      cam.position.set(18.8 + drawnEarthR * 5, drawnEarthR * 2, drawnEarthR * 5);

      overlay.update({
        simDays: 0,
        elapsedSec: 0,
        camera: cam,
        hosts,
        visible: true,
        selectedId: 'hubble',
        simSpeedDaysPerSec: 0,
        dtSec: 1 / 60,
      });

      const hHost = new THREE.Vector3();
      const tHost = new THREE.Vector3();
      const hInfo = overlay.getSpacecraftOrbitInfo('hubble', hHost)!;
      const tInfo = overlay.getSpacecraftOrbitInfo('tess', tHost)!;
      expect(hInfo.orbitRadiusScene).toBeCloseTo(drawnEarthR * HUBBLE_ORBIT_EARTH_RADII, 4);
      expect(tInfo.orbitRadiusScene).toBeCloseTo(drawnEarthR * TESS_ORBIT_EARTH_RADII, 4);

      // Verify TESS drawn orbit pick polyline is actually an oval matching perigee & apogee
      const orbitCands: SpacecraftOrbitLineCandidate[] = [];
      overlay.getSpacecraftOrbitLineCandidates(orbitCands);
      const tessOrbit = orbitCands.find((c) => c.id === 'tess')!;
      let minR = Infinity;
      let maxR = -Infinity;
      for (const p of tessOrbit.worldPoints) {
        const d = p.distanceTo(hosts.earth.position);
        if (d < minR) minR = d;
        if (d > maxR) maxR = d;
      }
      const expected = computeEarthOrbitRadii(drawnEarthR);
      expect(minR).toBeCloseTo(expected.tessPerigee, 2);
      expect(maxR).toBeCloseTo(expected.tessApogee, 2);
      expect(minR).toBeGreaterThan(hInfo.orbitRadiusScene);
      expect(maxR).toBeCloseTo(expected.lunaRadius, 2);
      expect(maxR - minR).toBeGreaterThan(drawnEarthR * TESS_ORBIT_ECC);
    }

    overlay.dispose();
  });
});
