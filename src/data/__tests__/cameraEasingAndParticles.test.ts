import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  CAMERA_EASING_PRESETS,
  DEFAULT_CAMERA_EASING,
  evaluateCameraEasing,
  evaluateCameraEasingVelocity,
  evaluateCubicBezier,
  evaluateInterstellarEasingHalf,
  getCameraEasingPreset,
  sampleCameraEasingSparkline,
} from '../cameraEasing';
import {
  beginInterstellarTransition,
  computeInterstellarTrajectory,
  createInterstellarTransitionState,
  evaluateInterstellarCameraPose,
  evaluateInterstellarPhase,
  INTERSTELLAR_SWAP_PROGRESS,
} from '../../three/interstellarTransition';
import { buildCameraTrajectoryParticles } from '../../three/cameraTrajectoryParticles';

describe('custom camera easing curves & trajectory particle effects', () => {
  it('evaluates exact endpoints, monotonic bounds, and distinct mid-flight velocity profiles for all 5 easing curves', () => {
    expect(CAMERA_EASING_PRESETS.length).toBe(5);
    expect(getCameraEasingPreset(undefined).id).toBe(DEFAULT_CAMERA_EASING);

    for (const preset of CAMERA_EASING_PRESETS) {
      expect(evaluateCameraEasing(preset.id, 0)).toBeCloseTo(0, 6);
      expect(evaluateCameraEasing(preset.id, 1)).toBeCloseTo(1, 6);
      expect(evaluateCameraEasingVelocity(preset.id, 0)).toBe(0);
      expect(evaluateCameraEasingVelocity(preset.id, 1)).toBe(0);

      let maxVel = 0;
      for (let i = 1; i < 40; i++) {
        const t = i / 40;
        const val = evaluateCameraEasing(preset.id, t);
        const vel = evaluateCameraEasingVelocity(preset.id, t);
        expect(Number.isFinite(val)).toBe(true);
        expect(val).toBeGreaterThanOrEqual(0);
        expect(val).toBeLessThanOrEqual(1);
        expect(vel).toBeGreaterThanOrEqual(0);
        expect(vel).toBeLessThanOrEqual(1);
        if (vel > maxVel) maxVel = vel;
      }
      expect(maxVel).toBeGreaterThan(0.5);

      // Interstellar departure & arrival half-curves obey exact [0..1] endpoints
      expect(evaluateInterstellarEasingHalf(preset.id, 'departing', 0)).toBeCloseTo(0, 5);
      expect(evaluateInterstellarEasingHalf(preset.id, 'departing', 1)).toBeCloseTo(1, 5);
      expect(evaluateInterstellarEasingHalf(preset.id, 'approaching', 0)).toBeCloseTo(0, 5);
      expect(evaluateInterstellarEasingHalf(preset.id, 'approaching', 1)).toBeCloseTo(1, 5);
    }

    // Slingshot arc delays early progression relative to orbital glide before whipping past midpoint
    expect(evaluateCameraEasing('slingshot-arc', 0.2)).toBeLessThan(
      evaluateCameraEasing('orbital-glide', 0.2)
    );
    // Hyperbolic warp surges sharply near midpoint
    expect(evaluateCameraEasingVelocity('hyperbolic-warp', 0.5)).toBeGreaterThan(0.8);
    // Cubic Bezier solver returns exact linear identity for (0,0)-(1,1)
    expect(evaluateCubicBezier(0.37, 0.25, 0.25, 0.75, 0.75)).toBeCloseTo(0.37, 3);
  });

  it('samples sparkline arrays with exact endpoints for HUD curve preview', () => {
    const samples = sampleCameraEasingSparkline('slingshot-arc', 22);
    expect(samples.length).toBe(22);
    expect(samples[0]).toBeCloseTo(0, 5);
    expect(samples[samples.length - 1]).toBeCloseTo(1, 5);
  });

  it('evaluates interstellar camera transitions cleanly across every custom easing curve', () => {
    const traj = computeInterstellarTrajectory('solar', 'barnard');
    const startPos = new THREE.Vector3(24, 14, 38);
    const startTarget = new THREE.Vector3(0, 0, 0);
    const goalTarget = new THREE.Vector3(6, 0, -4);
    const goalPos = new THREE.Vector3(14, 7, 10);
    const outTarget = new THREE.Vector3();
    const outPos = new THREE.Vector3();

    for (const preset of CAMERA_EASING_PRESETS) {
      const state = createInterstellarTransitionState();
      beginInterstellarTransition(
        state,
        {
          id: 7,
          fromSystemId: 'solar',
          toSystemId: 'barnard',
          targetPlanetId: null,
          distanceLy: traj.distanceLy,
          travelDir: traj.travelDir,
          fromStarColorHex: '#fef3c7',
          toStarColorHex: '#fb923c',
          easingCurve: preset.id,
        },
        startPos,
        startTarget,
        62,
        28,
        false
      );

      expect(state.easingCurve).toBe(preset.id);

      const midSample = evaluateInterstellarPhase(INTERSTELLAR_SWAP_PROGRESS, false, preset.id);
      expect(midSample.velocityNorm).toBeGreaterThan(0.7);
      expect(midSample.warpIntensity).toBeGreaterThan(0.7);

      evaluateInterstellarCameraPose(
        state,
        evaluateInterstellarPhase(0, false, preset.id),
        goalTarget,
        goalPos,
        outTarget,
        outPos
      );
      expect(outPos.distanceTo(startPos)).toBeLessThan(1e-3);

      evaluateInterstellarCameraPose(
        state,
        evaluateInterstellarPhase(1, false, preset.id),
        goalTarget,
        goalPos,
        outTarget,
        outPos
      );
      expect(outPos.distanceTo(goalPos)).toBeLessThan(1e-3);
      expect(outTarget.distanceTo(goalTarget)).toBeLessThan(1e-3);
    }
  });

  it('drives 3D camera trajectory particle shaders and filaments cleanly across interplanetary, scale-shift, and interstellar modes', () => {
    const particles = buildCameraTrajectoryParticles(80, 40);
    expect(particles.root.visible).toBe(false);

    const camPos = new THREE.Vector3(10, 6, 25);
    const dir = new THREE.Vector3(0.4, -0.2, -0.9).normalize();

    // Interplanetary flight activates stardust & subtle filaments
    particles.update({
      cameraPos: camPos,
      travelDir: dir,
      intensity: 0.68,
      progress: 0.45,
      dt: 0.016,
      elapsed: 2.4,
      mode: 'interplanetary',
      fromColorHex: '#fef3c7',
      toColorHex: '#38bdf8',
      tintMix: 0.45,
    });
    expect(particles.root.visible).toBe(true);
    const pointsMat = particles.points.material as THREE.ShaderMaterial;
    const filMat = particles.filaments.material as THREE.LineBasicMaterial;
    expect(pointsMat.uniforms.uIntensity.value).toBeGreaterThan(0.4);
    expect(filMat.opacity).toBeGreaterThan(0.15);

    const interplanetaryOp = filMat.opacity;

    // Interstellar jump intensifies particle scale & filament opacity
    particles.update({
      cameraPos: camPos,
      travelDir: dir,
      intensity: 0.92,
      progress: 0.5,
      dt: 0.016,
      elapsed: 3.1,
      mode: 'interstellar',
      fromColorHex: '#fef3c7',
      toColorHex: '#fb923c',
      tintMix: 0.5,
    });
    expect(pointsMat.uniforms.uModeScale.value).toBeGreaterThan(1.0);
    expect(filMat.opacity).toBeGreaterThan(interplanetaryOp);

    // Zero intensity cleanly hides both layers
    particles.update({
      cameraPos: camPos,
      travelDir: dir,
      intensity: 0,
      progress: 1,
      dt: 0.016,
      elapsed: 4.0,
      mode: 'scale-shift',
      fromColorHex: '#38bdf8',
      toColorHex: '#fef3c7',
      tintMix: 1,
    });
    expect(particles.root.visible).toBe(false);
    expect(pointsMat.uniforms.uIntensity.value).toBe(0);
    expect(filMat.opacity).toBe(0);

    particles.dispose();
  });
});
