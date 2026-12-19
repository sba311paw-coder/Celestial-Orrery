import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NASA_SPACECRAFT_ASSETS } from '../nasa3dResources';
import {
  buildNasaMissionsOverlay,
  computeKeplerTrailingAngleRad,
  isPointOccludedByPlanet,
  KEPLER_MIN_EARTH_SEPARATION_RAD,
} from '../../three/nasaMissionsOverlay';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Prompt 23c2: spacecraft at their real planets and occluded label hiding', () => {
  it('assigns every spacecraft host body and orbit type to match its real mission', () => {
    expect(NASA_SPACECRAFT_ASSETS.juno.hostType).toBe('planet');
    expect(NASA_SPACECRAFT_ASSETS.juno.hostId).toBe('jupiter');

    expect(NASA_SPACECRAFT_ASSETS['cassini-huygens'].hostType).toBe('planet');
    expect(NASA_SPACECRAFT_ASSETS['cassini-huygens'].hostId).toBe('saturn');

    expect(NASA_SPACECRAFT_ASSETS.hubble.hostType).toBe('planet');
    expect(NASA_SPACECRAFT_ASSETS.hubble.hostId).toBe('earth');

    expect(NASA_SPACECRAFT_ASSETS.tess.hostType).toBe('planet');
    expect(NASA_SPACECRAFT_ASSETS.tess.hostId).toBe('earth');

    expect(NASA_SPACECRAFT_ASSETS.kepler.hostType).toBe('heliocentric');
    expect(NASA_SPACECRAFT_ASSETS.kepler.hostId).toBe('earth');

    expect(NASA_SPACECRAFT_ASSETS['parker-solar-probe'].hostType).toBe('star');
    expect(NASA_SPACECRAFT_ASSETS['parker-solar-probe'].hostId).toBe('sol');

    expect(NASA_SPACECRAFT_ASSETS.dscovr.hostType).toBe('lagrange');
    expect(NASA_SPACECRAFT_ASSETS.dscovr.hostId).toBe('L1');

    expect(NASA_SPACECRAFT_ASSETS.jwst.hostType).toBe('lagrange');
    expect(NASA_SPACECRAFT_ASSETS.jwst.hostId).toBe('L2');

    expect(NASA_SPACECRAFT_ASSETS.roman.hostType).toBe('lagrange');
    expect(NASA_SPACECRAFT_ASSETS.roman.hostId).toBe('L2');

    expect(NASA_SPACECRAFT_ASSETS['voyager-probe'].hostType).toBe('interstellar');
    expect(NASA_SPACECRAFT_ASSETS['voyager-probe'].hostId).toBe('sol');
  });

  it('draws Juno at Jupiter (no Earth-side marker) and Kepler far behind Earth on its heliocentric path', () => {
    const fakeCtx = {
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
      fillRect: vi.fn(),
    };
    vi.stubGlobal('document', {
      createElement: () => ({ width: 64, height: 64, getContext: () => fakeCtx }),
    });

    try {
      const overlay = buildNasaMissionsOverlay();
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
      camera.position.set(0, 40, 120);

      const earthPos = new THREE.Vector3(30, 0, 0);
      const jupiterPos = new THREE.Vector3(90, 0, 0);
      const saturnPos = new THREE.Vector3(135, 0, 0);
      const hosts = {
        sol: { position: new THREE.Vector3(0, 0, 0), visualRadius: 4, orbitRadiusScene: 0 },
        earth: { position: earthPos, visualRadius: 1.4, orbitRadiusScene: 30 },
        jupiter: { position: jupiterPos, visualRadius: 3.6, orbitRadiusScene: 90 },
        saturn: { position: saturnPos, visualRadius: 3.0, orbitRadiusScene: 135 },
      };

      const junoPos = new THREE.Vector3();
      const keplerPos = new THREE.Vector3();

      for (const simDays of [0, 3353, 6000, 9849]) {
        overlay.update({
          simDays,
          elapsedSec: 0,
          camera,
          hosts,
          visible: true,
          reducedMotion: true,
          simSpeedDaysPerSec: 0,
          dtSec: 0,
        });

        expect(overlay.getSpacecraftPosition('juno', junoPos)).toBe(true);
        expect(junoPos.distanceTo(jupiterPos)).toBeLessThan(10);
        expect(junoPos.distanceTo(earthPos)).toBeGreaterThan(45);

        expect(overlay.getSpacecraftPosition('kepler', keplerPos)).toBe(true);
        const minExpectedDist = 2 * 30 * Math.sin(KEPLER_MIN_EARTH_SEPARATION_RAD / 2) * 0.95;
        expect(keplerPos.distanceTo(earthPos)).toBeGreaterThan(minExpectedDist);

        // Trailing angle helper remains strictly separated from Earth's angle
        const kAng = computeKeplerTrailingAngleRad(earthPos, simDays, 372.5);
        const eAng = Math.atan2(earthPos.z, earthPos.x);
        const sep = Math.abs(Math.atan2(Math.sin(kAng - eAng), Math.cos(kAng - eAng)));
        expect(sep).toBeGreaterThanOrEqual(KEPLER_MIN_EARTH_SEPARATION_RAD - 1e-6);
      }

      overlay.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hides labels when their body or spacecraft lies behind a nearer planet from the camera', () => {
    const cam = { x: 0, y: 0, z: 0 };
    const planets = [
      { id: 'earth', x: 30, y: 0, z: 0, radius: 2 },
      { id: 'saturn', x: 100, y: 0.5, z: 0, radius: 3 },
      { id: 'neptune', x: 180, y: 0, z: 30, radius: 2.5 },
    ];

    // Saturn directly behind Earth -> occluded
    expect(isPointOccludedByPlanet(cam, { x: 100, y: 0.5, z: 0 }, planets, 'saturn')).toBe(true);
    // Earth is never occluded by itself
    expect(isPointOccludedByPlanet(cam, { x: 30, y: 0, z: 0 }, planets, 'earth')).toBe(false);
    // Neptune off to the side -> visible
    expect(isPointOccludedByPlanet(cam, { x: 180, y: 0, z: 30 }, planets, 'neptune')).toBe(false);
    // Spacecraft behind Earth -> occluded
    expect(isPointOccludedByPlanet(cam, { x: 60, y: 0.2, z: 0 }, planets)).toBe(true);
    // Spacecraft in front of Earth -> visible
    expect(isPointOccludedByPlanet(cam, { x: 12, y: 0, z: 0 }, planets)).toBe(false);

    // Wired in OrreryViewport for both planets and NASA spacecraft
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('isPointOccludedByPlanet(camera.position, p, _planetOccluders, bp.data.id)');
    expect(viewportSrc).toContain('isPointOccludedByPlanet(camera.position, camTarget, _planetOccluders)');
  });
});
