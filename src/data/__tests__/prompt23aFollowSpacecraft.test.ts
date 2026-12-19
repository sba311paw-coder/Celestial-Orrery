import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildNasaMissionsOverlay,
  computeSafeCraftModelScale,
  CRAFT_TARGET_RADIUS,
  MIN_CRAFT_ATMOSPHERE_CLEARANCE_FACTOR,
  type NasaFleetHostBodyState,
} from '../../three/nasaMissionsOverlay';
import {
  evaluateSpacecraftFollowState,
  type SpacecraftPickCandidate,
} from '../../three/spacecraftPicking';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import { STAR_SYSTEMS } from '../systems';
const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
import { getLightingEnvironmentPreset } from '../lightingEnvironment';
import { correctEarthAlbedoRgb } from '../../three/planetaryAlbedoTextures';

function createMockCanvas() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = {
    clearRect: noop,
    fillRect: noop,
    beginPath: noop,
    arc: noop,
    fill: noop,
    createRadialGradient: () => grad,
    fillStyle: '',
  };
  return {
    width: 64,
    height: 64,
    getContext: () => ctx,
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

function hexToRgb01(hex: string): [number, number, number] {
  const col = new THREE.Color(hex);
  return [col.r, col.g, col.b];
}

describe('Prompt 23a: camera stays locked on picked spacecraft, Hubble clear of Earth atmosphere, natural Earth tint', () => {
  it('keeps the picked spacecraft as the camera target at slow and fast speeds', () => {
    const speeds = [0, 0.001, 0.05, 1.0, 5.0, 50.0, 500.0];
    for (const craftId of ['hubble', 'tess', 'juno', 'cassini-huygens', 'jwst'] as const) {
      for (const speed of speeds) {
        const res = evaluateSpacecraftFollowState({
          craftId,
          timeScaleDaysPerSec: speed,
          isPlaying: speed !== 0,
        });
        expect(res).not.toBeNull();
        expect(res!.followMode).toBe('craft');
        expect(res!.craftId).toBe(craftId);
      }
    }
    const hubbleFast = evaluateSpacecraftFollowState({
      craftId: 'hubble',
      timeScaleDaysPerSec: 5.0,
      isPlaying: true,
    });
    expect(hubbleFast!.tooFastToFollow).toBe(true);
    expect(hubbleFast!.noteText).toBe('Time slowed to follow Hubble');
  });

  it('places Hubble and all Earth orbiters strictly outside Earth atmosphere shell at every zoom', () => {
    const earth = SOLAR_SYSTEM.planets.find((p) => p.id === 'earth')!;
    expect(earth).toBeDefined();
    const earthR = earth.visualRadius;
    const atmosphereShellR = earthR * 1.036;
    const hubble = NASA_SPACECRAFT_ASSETS.hubble;
    const hubbleOrbitR = earthR * (hubble.orbitRadiusFactor ?? 1.5);

    // Hubble orbit center sits above its real altitude ratio (515 / 6371 = 1.081 R) and atmosphere (1.036 R)
    expect(hubbleOrbitR).toBeGreaterThan(earthR * (1 + 515 / 6371));
    expect(hubbleOrbitR).toBeGreaterThan(atmosphereShellR);

    // At every zoom distance (close focus through far overview), Hubble's inner model edge clears the atmosphere shell
    for (const camDist of [1.5, 2.4, 6, 15, 30, 80]) {
      const distFactor = THREE.MathUtils.clamp(camDist * 0.045, 0.56, 1.35);
      const safeScale = computeSafeCraftModelScale({
        desiredScale: hubble.sceneScale * distFactor,
        craftOrbitRadiusScene: hubbleOrbitR,
        hostVisualRadius: earthR,
      });
      const modelWorldRadius = CRAFT_TARGET_RADIUS * safeScale;
      const innerEdgeR = hubbleOrbitR - modelWorldRadius;
      expect(innerEdgeR).toBeGreaterThanOrEqual(
        earthR * MIN_CRAFT_ATMOSPHERE_CLEARANCE_FACTOR - 1e-4
      );
      expect(innerEdgeR).toBeGreaterThan(atmosphereShellR);
    }

    // Verify runtime overlay placement for Hubble and TESS around Earth
    const overlay = buildNasaMissionsOverlay();
    const hosts: Record<string, NasaFleetHostBodyState> = {
      sol: { position: new THREE.Vector3(0, 0, 0), visualRadius: 3.5, orbitRadiusScene: 0 },
      earth: { position: new THREE.Vector3(18.8, 0, 0), visualRadius: earthR, orbitRadiusScene: 18.8 },
      jupiter: { position: new THREE.Vector3(60, 0, 0), visualRadius: 2.2, orbitRadiusScene: 60 },
      saturn: { position: new THREE.Vector3(95, 0, 0), visualRadius: 2.0, orbitRadiusScene: 95 },
    };
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    cam.position.set(18.8 + 4, 2, 4);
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
    const candidates: SpacecraftPickCandidate[] = [];
    overlay.getSpacecraftPickCandidates(candidates);
    const hubbleCand = candidates.find((c) => c.id === 'hubble')!;
    const tessCand = candidates.find((c) => c.id === 'tess')!;
    const hubbleDistFromEarth = hubbleCand.worldPos.distanceTo(hosts.earth.position);
    expect(hubbleDistFromEarth - hubbleCand.radiusScene).toBeGreaterThan(atmosphereShellR);

    const tessDistFromEarth = tessCand.worldPos.distanceTo(hosts.earth.position);
    expect(tessDistFromEarth - tessCand.radiusScene).toBeGreaterThan(atmosphereShellR);
    overlay.dispose();
  });

  it('keeps no two Earth-orbiting spacecraft sharing the same position across orbital phases', () => {
    const earth = SOLAR_SYSTEM.planets.find((p) => p.id === 'earth')!;
    const overlay = buildNasaMissionsOverlay();
    const hosts: Record<string, NasaFleetHostBodyState> = {
      sol: { position: new THREE.Vector3(0, 0, 0), visualRadius: 3.5, orbitRadiusScene: 0 },
      earth: { position: new THREE.Vector3(18.8, 0, 0), visualRadius: earth.visualRadius, orbitRadiusScene: 18.8 },
      jupiter: { position: new THREE.Vector3(60, 0, 0), visualRadius: 2.2, orbitRadiusScene: 60 },
      saturn: { position: new THREE.Vector3(95, 0, 0), visualRadius: 2.0, orbitRadiusScene: 95 },
    };
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    cam.position.set(18.8 + 5, 3, 5);

    const hPos = new THREE.Vector3();
    const tPos = new THREE.Vector3();
    const kPos = new THREE.Vector3();
    for (let step = 0; step < 36; step++) {
      overlay.update({
        simDays: step * 1.15,
        elapsedSec: step * 0.1,
        camera: cam,
        hosts,
        visible: true,
        selectedId: 'hubble',
        simSpeedDaysPerSec: 0,
        dtSec: 1 / 60,
      });
      expect(overlay.getSpacecraftPosition('hubble', hPos)).toBe(true);
      expect(overlay.getSpacecraftPosition('tess', tPos)).toBe(true);
      expect(overlay.getSpacecraftPosition('kepler', kPos)).toBe(true);
      // Hubble & TESS never overlap (23d places TESS perigee just outside Hubble's ring, radial gap ~0.16)
      expect(hPos.distanceTo(tPos)).toBeGreaterThan(0.16);
      // Kepler heliocentric orbit stays clear of Hubble and TESS
      expect(hPos.distanceTo(kPos)).toBeGreaterThan(1.0);
      expect(tPos.distanceTo(kPos)).toBeGreaterThan(1.0);
    }
    overlay.dispose();
  });

  it('keeps Earth lighting and corrected albedo colors free of purple tint', () => {
    const earth = SOLAR_SYSTEM.planets.find((p) => p.id === 'earth')!;
    const [atmoR, atmoG, atmoB] = hexToRgb01(earth.atmosphereColor ?? '#38bdf8');
    // Natural sky-blue atmosphere: green exceeds red (no violet/purple shift)
    expect(atmoG).toBeGreaterThan(atmoR);
    expect(atmoB).toBeGreaterThan(atmoG);

    // Default lighting rig has no violet/purple ground bounce
    const twilight = getLightingEnvironmentPreset('realistic-twilight');
    const [gr, gg, gb] = hexToRgb01(twilight.hemiGroundColorHex);
    expect(gg).toBeGreaterThanOrEqual(gr);
    expect(gb - gg).toBeLessThan(0.15);

    const [ar, ag, ab] = hexToRgb01(twilight.ambientColorHex);
    expect(ag).toBeGreaterThanOrEqual(ar);
    expect(ab - ag).toBeLessThan(0.2);

    // Bathymetry purple-blue ocean pixel converts to natural marine blue (green > red, blue > green)
    const [ocR, ocG, ocB] = correctEarthAlbedoRgb(0.26, 0.24, 0.62, 0);
    expect(ocG).toBeGreaterThan(ocR + 0.08);
    expect(ocB).toBeGreaterThan(ocG);

    // Rust-orange Antarctica pixel shifts toward clean polar snow/ice white
    const [iceR, iceG, iceB] = correctEarthAlbedoRgb(0.68, 0.44, 0.28, -76);
    expect(iceR).toBeGreaterThan(0.62);
    expect(iceG).toBeGreaterThan(0.64);
    expect(iceB).toBeGreaterThan(0.66);
    expect(Math.abs(iceR - iceB)).toBeLessThan(0.1);
  });
});
