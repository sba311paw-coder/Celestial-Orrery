import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CALM_PLANET_SPIN_MAX_RAD_PER_SEC,
  CALM_PLANET_SPIN_PERIOD_SEC,
  computeCloseUpSpinBlend,
  computeSiderealRotationRad,
  createCalmPlanetSpinState,
  stepCalmPlanetSpin,
} from '../../three/rotationCycleOverlay';
import { computeKeplerianState, STAR_SYSTEMS } from '../systems';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function shortestSignedAngleRad(a: number, b: number): number {
  const twoPi = Math.PI * 2;
  let d = (a - b) % twoPi;
  if (d > Math.PI) d -= twoPi;
  if (d < -Math.PI) d += twoPi;
  return d;
}

describe('Prompt 20f3b: calm close-up planet spin after Restore speed', () => {
  const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
  const earth = solarSystem.planets.find((p) => p.id === 'earth')!;

  it('caps a close-up planet surface and cloud spin to ~1 turn per 20 s at high time speeds', () => {
    const state = createCalmPlanetSpinState();
    const dt = 1 / 60;
    let simDays = 100;

    // Frame 0 initializes at current true angle
    const initRes = stepCalmPlanetSpin(state, {
      effectiveSimDays: simDays,
      rotationPeriodHours: earth.rotationPeriodHours,
      dt,
      isPlaying: true,
      cameraDistanceScene: 5.5,
      planetVisualRadiusScene: earth.visualRadius,
    });
    expect(initRes.closeBlend).toBe(1);

    // Simulate 20 seconds at restored 5 days/s (1200 frames -> 100 simDays elapsed = ~100 true Earth turns)
    let accumulatedSurfaceRad = 0;
    let accumulatedCloudRad = 0;
    let prevSurface = initRes.surfaceRad;
    let prevCloud = initRes.cloudRad;
    let maxPerFrameSurfaceStep = 0;
    let maxPerFrameCloudStep = 0;

    const totalFrames = 20 * 60;
    for (let f = 0; f < totalFrames; f++) {
      simDays += 5 * dt;
      const res = stepCalmPlanetSpin(state, {
        effectiveSimDays: simDays,
        rotationPeriodHours: earth.rotationPeriodHours,
        dt,
        isPlaying: true,
        cameraDistanceScene: 5.5,
        planetVisualRadiusScene: earth.visualRadius,
      });
      expect(res.isCapped).toBe(true);
      const dSurf = Math.abs(shortestSignedAngleRad(res.surfaceRad, prevSurface));
      const dCloud = Math.abs(shortestSignedAngleRad(res.cloudRad, prevCloud));
      accumulatedSurfaceRad += dSurf;
      accumulatedCloudRad += dCloud;
      if (dSurf > maxPerFrameSurfaceStep) maxPerFrameSurfaceStep = dSurf;
      if (dCloud > maxPerFrameCloudStep) maxPerFrameCloudStep = dCloud;
      prevSurface = res.surfaceRad;
      prevCloud = res.cloudRad;
    }

    // Over 20 seconds, surface should turn ~1 full revolution (2π), NOT ~100 revolutions
    expect(accumulatedSurfaceRad).toBeGreaterThan(Math.PI * 1.95);
    expect(accumulatedSurfaceRad).toBeLessThan(Math.PI * 2.05);
    expect(accumulatedCloudRad).toBeGreaterThan(Math.PI * 2.0);
    expect(accumulatedCloudRad).toBeLessThan(Math.PI * 2.15);
    expect(maxPerFrameSurfaceStep).toBeLessThanOrEqual(
      CALM_PLANET_SPIN_MAX_RAD_PER_SEC * dt + 1e-6
    );
    expect(maxPerFrameCloudStep).toBeLessThanOrEqual(
      CALM_PLANET_SPIN_MAX_RAD_PER_SEC * 1.04 * dt + 1e-6
    );
    expect(CALM_PLANET_SPIN_PERIOD_SEC).toBe(20);
  });

  it('uses the exact true sidereal angle when paused or slow enough to read, and leaves far-away views unchanged', () => {
    const state = createCalmPlanetSpinState();
    const dt = 1 / 60;

    // 1. Paused at close-up distance uses exact sidereal rotation angle
    const pausedRes = stepCalmPlanetSpin(state, {
      effectiveSimDays: 42.375,
      rotationPeriodHours: earth.rotationPeriodHours,
      dt,
      isPlaying: false,
      cameraDistanceScene: 4.5,
      planetVisualRadiusScene: earth.visualRadius,
    });
    expect(pausedRes.isCapped).toBe(false);
    expect(pausedRes.surfaceRad).toBeCloseTo(
      computeSiderealRotationRad(42.375, earth.rotationPeriodHours),
      10
    );
    expect(pausedRes.cloudRad).toBeCloseTo(
      computeSiderealRotationRad(42.375, earth.rotationPeriodHours / 1.04),
      10
    );

    // 2. Slow Hubble-follow speed (~0.0046 days/s) close up tracks exact true angle
    let slowDays = 42.375;
    for (let i = 0; i < 60; i++) {
      slowDays += 0.0046 * dt;
      const res = stepCalmPlanetSpin(state, {
        effectiveSimDays: slowDays,
        rotationPeriodHours: earth.rotationPeriodHours,
        dt,
        isPlaying: true,
        cameraDistanceScene: 4.5,
        planetVisualRadiusScene: earth.visualRadius,
      });
      expect(res.isCapped).toBe(false);
      expect(res.surfaceRad).toBeCloseTo(
        computeSiderealRotationRad(slowDays, earth.rotationPeriodHours),
        6
      );
    }

    // 3. Far away at high speed (5 days/s) matches exact true sidereal angle every frame
    const farState = createCalmPlanetSpinState();
    let farDays = 10;
    for (let i = 0; i < 120; i++) {
      farDays += 5 * dt;
      const res = stepCalmPlanetSpin(farState, {
        effectiveSimDays: farDays,
        rotationPeriodHours: earth.rotationPeriodHours,
        dt,
        isPlaying: true,
        cameraDistanceScene: 65,
        planetVisualRadiusScene: earth.visualRadius,
      });
      expect(res.closeBlend).toBe(0);
      expect(res.isCapped).toBe(false);
      expect(res.surfaceRad).toBeCloseTo(
        computeSiderealRotationRad(farDays, earth.rotationPeriodHours),
        6
      );
    }
  });

  it('transitions smoothly without jumps when zooming across the close-up threshold or pressing Restore speed', () => {
    const state = createCalmPlanetSpinState();
    const dt = 1 / 60;
    let simDays = 200;

    // Start slow (Hubble followed), then jump speed to 5 days/s (Restore speed)
    let prevSurf = stepCalmPlanetSpin(state, {
      effectiveSimDays: simDays,
      rotationPeriodHours: earth.rotationPeriodHours,
      dt,
      isPlaying: true,
      cameraDistanceScene: 5.0,
      planetVisualRadiusScene: earth.visualRadius,
    }).surfaceRad;

    for (let i = 0; i < 30; i++) {
      simDays += 5 * dt;
      const res = stepCalmPlanetSpin(state, {
        effectiveSimDays: simDays,
        rotationPeriodHours: earth.rotationPeriodHours,
        dt,
        isPlaying: true,
        cameraDistanceScene: 5.0,
        planetVisualRadiusScene: earth.visualRadius,
      });
      const step = Math.abs(shortestSignedAngleRad(res.surfaceRad, prevSurf));
      expect(step).toBeLessThanOrEqual(CALM_PLANET_SPIN_MAX_RAD_PER_SEC * dt + 1e-5);
      prevSurf = res.surfaceRad;
    }

    // Smoothly zoom out from 5 units to 30 units (cap turns off across 10R..18R)
    for (let i = 0; i < 90; i++) {
      const dist = 5 + (25 * i) / 89;
      simDays += 5 * dt;
      const res = stepCalmPlanetSpin(state, {
        effectiveSimDays: simDays,
        rotationPeriodHours: earth.rotationPeriodHours,
        dt,
        isPlaying: true,
        cameraDistanceScene: dist,
        planetVisualRadiusScene: earth.visualRadius,
      });
      // Every single step stays bounded without sudden single-frame discontinuities
      const step = Math.abs(shortestSignedAngleRad(res.surfaceRad, prevSurf));
      expect(step).toBeLessThan(0.95);
      prevSurf = res.surfaceRad;
    }

    expect(computeCloseUpSpinBlend(5.0, earth.visualRadius)).toBe(1);
    expect(computeCloseUpSpinBlend(25.0, earth.visualRadius)).toBe(0);
  });

  it('keeps Keplerian planet orbit positions unchanged and wires XR/desktop camera distance into OrreryViewport', () => {
    // Orbit positions come purely from computeKeplerianState regardless of planet visual spin
    const before = computeKeplerianState(earth, 123.45, solarSystem.starMassSolar);
    const after = computeKeplerianState(earth, 123.45 + 5.0, solarSystem.starMassSolar);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.1);

    // Verify OrreryViewport passes _camWorldPos (resolved for both desktop/phone/iPad and XR rig) into stepCalmPlanetSpin
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('stepCalmPlanetSpin(calmSpinState');
    expect(viewportSrc).toContain('cameraDistanceScene: _camWorldPos.distanceTo(bp.root.position)');
    expect(viewportSrc).toContain('bp.surfaceMesh.rotation.y = calmSpin.surfaceRad');
    expect(viewportSrc).toContain('bp.cloudMesh.rotation.y = calmSpin.cloudRad');
  });
});
