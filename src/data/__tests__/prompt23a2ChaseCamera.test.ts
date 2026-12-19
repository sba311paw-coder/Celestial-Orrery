import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs';
import path from 'node:path';
import {
  CHASE_ATMOSPHERE_CLEARANCE_FACTOR,
  CHASE_CAMERA_EASE_DURATION_SEC,
  CHASE_CAMERA_USER_RETURN_DELAY_SEC,
  clampCameraOutsidePlanetAtmosphere,
  computeSpacecraftChaseCameraPose,
  segmentIntersectsSphere,
} from '../../three/spacecraftPicking';
import {
  buildNasaMissionsOverlay,
  type NasaFleetHostBodyState,
} from '../../three/nasaMissionsOverlay';
import { STAR_SYSTEMS } from '../systems';

const SOLAR_SYSTEM = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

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

describe('Prompt 23a2: chase camera behind picked planet-orbiting spacecraft', () => {
  it('places camera behind craft velocity, above the planet, and outside the atmosphere around a full orbit', () => {
    const earth = SOLAR_SYSTEM.planets.find((p) => p.id === 'earth')!;
    const earthR = earth.visualRadius;
    const atmosphereShellR = earthR * 1.036;
    const clearR = earthR * CHASE_ATMOSPHERE_CLEARANCE_FACTOR;
    const earthPos = new THREE.Vector3(18.8, 0, 0);

    const overlay = buildNasaMissionsOverlay();
    const hosts: Record<string, NasaFleetHostBodyState> = {
      sol: { position: new THREE.Vector3(0, 0, 0), visualRadius: 3.5, orbitRadiusScene: 0 },
      earth: { position: earthPos, visualRadius: earthR, orbitRadiusScene: 18.8 },
      jupiter: { position: new THREE.Vector3(60, 0, 0), visualRadius: 2.2, orbitRadiusScene: 60 },
      saturn: { position: new THREE.Vector3(95, 0, 0), visualRadius: 2.0, orbitRadiusScene: 95 },
    };
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    const hostOut = new THREE.Vector3();
    const relOut = new THREE.Vector3();
    const worldOut = new THREE.Vector3();
    const velOut = new THREE.Vector3();
    const targetOut = new THREE.Vector3();
    const posOut = new THREE.Vector3();
    const camFromCraft = new THREE.Vector3();
    const radialHat = new THREE.Vector3();

    for (let step = 0; step < 24; step++) {
      overlay.update({
        simDays: step * (95 / 1440 / 24),
        elapsedSec: step * 0.1,
        camera: cam,
        hosts,
        visible: true,
        selectedId: 'hubble',
        simSpeedDaysPerSec: 0.001,
        dtSec: 1 / 60,
      });
      expect(overlay.getSpacecraftFrameState('hubble', hostOut, relOut, worldOut)).toBe(true);
      expect(overlay.getSpacecraftVelocityDir('hubble', velOut)).toBe(true);
      expect(velOut.length()).toBeCloseTo(1, 3);

      computeSpacecraftChaseCameraPose({
        hostPos: hostOut,
        craftRelPos: relOut,
        craftVelDir: velOut,
        standoff: 2.2,
        hostVisualRadius: earthR,
        outTarget: targetOut,
        outPos: posOut,
      });

      // Target stays on the exact craft position
      expect(targetOut.distanceTo(worldOut)).toBeLessThan(1e-5);
      // Camera sits behind velocity (dot(cam - craft, velDir) < 0)
      camFromCraft.subVectors(posOut, worldOut);
      expect(camFromCraft.dot(velOut)).toBeLessThan(-1.2);
      // Camera sits slightly above the craft away from the planet
      radialHat.copy(relOut).normalize();
      expect(camFromCraft.dot(radialHat)).toBeGreaterThan(0.35);
      // Camera sits strictly outside Earth's atmosphere shell
      expect(posOut.distanceTo(hostOut)).toBeGreaterThan(atmosphereShellR);
      expect(posOut.distanceTo(hostOut)).toBeGreaterThan(clearR);
      // Line from camera to craft never crosses Earth or its atmosphere shell
      expect(segmentIntersectsSphere(posOut, worldOut, hostOut, clearR)).toBe(false);
    }

    expect(CHASE_CAMERA_EASE_DURATION_SEC).toBeCloseTo(1.5, 2);
    expect(CHASE_CAMERA_USER_RETURN_DELAY_SEC).toBeGreaterThan(0.5);
    overlay.dispose();
  });

  it('clamps any camera position so the camera-to-craft line never crosses the planet or atmosphere', () => {
    const hostPos = new THREE.Vector3(0, 0, 0);
    const earthR = 1.15;
    const clearR = earthR * CHASE_ATMOSPHERE_CLEARANCE_FACTOR;
    const craftPos = new THREE.Vector3(1.82, 0, 0);

    // Opposite side of Earth: straight line passes straight through Earth center
    const riskyOpposite = new THREE.Vector3(-2.6, 0.05, 0.02);
    const clampedOut = new THREE.Vector3();
    clampCameraOutsidePlanetAtmosphere(hostPos, craftPos, riskyOpposite, clearR, clampedOut);
    expect(segmentIntersectsSphere(clampedOut, craftPos, hostPos, clearR)).toBe(false);
    expect(clampedOut.distanceTo(hostPos)).toBeGreaterThan(clearR);

    // Low grazing angle dipping inside atmosphere rim
    const riskyGrazing = new THREE.Vector3(0.4, 0, 1.3);
    expect(segmentIntersectsSphere(riskyGrazing, craftPos, hostPos, clearR)).toBe(true);
    clampCameraOutsidePlanetAtmosphere(hostPos, craftPos, riskyGrazing, clearR, clampedOut);
    expect(segmentIntersectsSphere(clampedOut, craftPos, hostPos, clearR)).toBe(false);
  });

  it('wires the Chase view on/off toggle (default on) in the craft card, App, and OrreryViewport', () => {
    const cardSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/NasaSpacecraftInspectorCard.tsx'),
      'utf8'
    );
    expect(cardSrc).toContain('spacecraft-chase-view-toggle');
    expect(cardSrc).toContain('Chase view');
    expect(cardSrc).toContain('chaseViewEnabled = true');

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('const [craftChaseViewEnabled, setCraftChaseViewEnabled] = useState<boolean>(true)');
    expect(appSrc).toContain('craftChaseViewEnabled={craftChaseViewEnabled}');
    expect(appSrc).toContain('onToggleChaseView={() => setCraftChaseViewEnabled((prev) => !prev)}');

    const viewportSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/OrreryViewport.tsx'),
      'utf8'
    );
    expect(viewportSrc).toContain('const isPlanetOrbiterChase =');
    expect(viewportSrc).toContain('curCraftChaseViewEnabled &&');
    expect(viewportSrc).toContain('computeSpacecraftChaseCameraPose');
  });
});
