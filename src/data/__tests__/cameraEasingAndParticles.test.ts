import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { describe, expect, it } from 'vitest';
import {
  CAMERA_EASING_PRESETS,
  clampCameraSpringDamping,
  clampCameraSpringStiffness,
  computeCriticalSpringDamping,
  computeSpringDerivedMetrics,
  DEFAULT_CAMERA_EASING,
  ELASTIC_CAPTURE_SPRING_PARAMS,
  evaluateCameraEasing,
  evaluateCameraEasingVelocity,
  evaluateCubicBezier,
  evaluateInterstellarEasingHalf,
  evaluateSpringArcEnvelope,
  evaluateSpringCurve,
  evaluateSpringDeceleration,
  getCameraEasingPreset,
  HARMONIC_SPRING_PARAMS,
  MAX_CAMERA_SPRING_DAMPING,
  MAX_CAMERA_SPRING_STIFFNESS,
  MIN_CAMERA_SPRING_DAMPING,
  MIN_CAMERA_SPRING_STIFFNESS,
  ORBITAL_GLIDE_SPRING_PARAMS,
  resolveCameraSpringParams,
  sampleCameraEasingSparkline,
  stepScalarSpringExact,
} from '../cameraEasing';
import { computeOrbitSnapDistance, STAR_SYSTEMS } from '../systems';
import {
  cancelCameraFlight,
  cancelSurfaceCameraSpring,
  createCameraFlightState,
  createSurfaceCameraSpringState,
  startSurfaceCameraSpring,
  stepCameraFlightAndTracking,
  stepSurfaceCameraSpring,
  stepVector3SpringExact,
} from '../../three/cameraController';
import {
  beginInterstellarTransition,
  computeInterstellarTrajectory,
  createInterstellarTransitionState,
  evaluateInterstellarCameraPose,
  evaluateInterstellarPhase,
  INTERSTELLAR_SWAP_PROGRESS,
} from '../../three/interstellarTransition';
import { buildCameraTrajectoryParticles } from '../../three/cameraTrajectoryParticles';

function createMockOrbitControls(initialTarget = new THREE.Vector3()): OrbitControls {
  return {
    target: initialTarget.clone(),
    minDistance: 1.5,
    maxPolarAngle: Math.PI * 0.92,
    enableDamping: true,
    enableZoom: true,
    update: () => true,
  } as unknown as OrbitControls;
}

describe('spring-physics & custom camera easing curves + trajectory particle effects', () => {
  it('evaluates exact endpoints, physical bounds, and distinct mid-flight velocity profiles for all 6 easing curves', () => {
    expect(CAMERA_EASING_PRESETS.length).toBe(6);
    expect(DEFAULT_CAMERA_EASING).toBe('harmonic-spring');
    expect(getCameraEasingPreset(undefined).id).toBe(DEFAULT_CAMERA_EASING);

    for (const preset of CAMERA_EASING_PRESETS) {
      const springMetrics = computeSpringDerivedMetrics(preset.spring);
      expect(evaluateCameraEasing(preset.id, 0)).toBeCloseTo(0, 6);
      expect(evaluateCameraEasing(preset.id, 1)).toBeCloseTo(1, 6);
      expect(evaluateCameraEasingVelocity(preset.id, 0)).toBe(0);
      expect(evaluateCameraEasingVelocity(preset.id, 1)).toBe(0);

      let maxVel = 0;
      let maxVal = 0;
      for (let i = 1; i < 60; i++) {
        const t = i / 60;
        const val = evaluateCameraEasing(preset.id, t);
        const vel = evaluateCameraEasingVelocity(preset.id, t);
        expect(Number.isFinite(val)).toBe(true);
        expect(val).toBeGreaterThanOrEqual(0);
        if (springMetrics.regime === 'underdamped' && preset.spring.usePhysicsIntegrator) {
          // Underdamped spring curve allows bounded physical capture overshoot
          expect(val).toBeLessThanOrEqual(1.08);
        } else {
          expect(val).toBeLessThanOrEqual(1 + 1e-6);
        }
        expect(vel).toBeGreaterThanOrEqual(0);
        expect(vel).toBeLessThanOrEqual(1);
        if (vel > maxVel) maxVel = vel;
        if (val > maxVal) maxVal = val;
      }
      expect(maxVel).toBeGreaterThan(0.5);
      if (preset.id === 'elastic-capture') {
        // Underdamped spring visibly overshoots 1.0 slightly (~2.4%) before settling
        expect(maxVal).toBeGreaterThan(1.01);
        expect(maxVal).toBeLessThan(1.05);
      }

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

  it('solves underdamped, critically damped, and overdamped spring physics analytically with exact frame-rate invariance', () => {
    const regimes = [
      { params: HARMONIC_SPRING_PARAMS, expectedRegime: 'critically-damped' as const },
      { params: ELASTIC_CAPTURE_SPRING_PARAMS, expectedRegime: 'underdamped' as const },
      { params: ORBITAL_GLIDE_SPRING_PARAMS, expectedRegime: 'overdamped' as const },
    ];

    for (const { params, expectedRegime } of regimes) {
      const metrics = computeSpringDerivedMetrics(params);
      expect(metrics.regime).toBe(expectedRegime);
      expect(metrics.omega0).toBeGreaterThan(1);
      expect(metrics.settlingTimeSec).toBeGreaterThan(0.3);

      // Frame-rate invariance: 1 large step (dt=0.25s) must match 25 substeps (dt=0.01s) to machine precision
      const bigStep = stepScalarSpringExact(0, 2.5, 10, 0.25, params);
      const multi = { position: 0, velocity: 2.5 };
      for (let i = 0; i < 25; i++) {
        stepScalarSpringExact(multi.position, multi.velocity, 10, 0.01, params, multi);
      }
      expect(bigStep.position).toBeCloseTo(multi.position, 6);
      expect(bigStep.velocity).toBeCloseTo(multi.velocity, 6);

      // Unconditional stability even for huge software-WebGL frame spikes (dt=10s)
      const hugeStep = stepScalarSpringExact(0, 50, 10, 10, params);
      expect(Number.isFinite(hugeStep.position)).toBe(true);
      expect(hugeStep.position).toBeCloseTo(10, 4);
      expect(Math.abs(hugeStep.velocity)).toBeLessThan(1e-3);

      // Normalized spring curve obeys endpoints
      expect(evaluateSpringCurve(0, params)).toBe(0);
      expect(evaluateSpringCurve(1, params)).toBe(1);
    }

    // 3D vector spring integrates all axes cleanly with zero NaN
    const vPos = new THREE.Vector3(0, 10, -20);
    const vVel = new THREE.Vector3(4, -2, 6);
    const vTarget = new THREE.Vector3(35, 2, 18);
    for (let i = 0; i < 180; i++) {
      stepVector3SpringExact(vPos, vVel, vTarget, 1 / 60, HARMONIC_SPRING_PARAMS);
    }
    expect(vPos.distanceTo(vTarget)).toBeLessThan(1e-3);
    expect(vVel.length()).toBeLessThan(1e-2);
  });

  it('drives smooth spring-physics camera transitions between planetary bodies with momentum-preserving mid-flight retargeting', () => {
    const solar = STAR_SYSTEMS[0];
    const earthData = solar.planets.find((p) => p.id === 'earth') ?? solar.planets[2];
    const jupiterData = solar.planets.find((p) => p.id === 'jupiter') ?? solar.planets[4];

    const earthRoot = new THREE.Group();
    earthRoot.position.set(14, 0, 6);
    const jupiterRoot = new THREE.Group();
    jupiterRoot.position.set(-34, 0, 22);

    const earthBuilt = { data: earthData, root: earthRoot, moons: [] } as never;
    const jupiterBuilt = { data: jupiterData, root: jupiterRoot, moons: [] } as never;

    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 2000);
    camera.position.set(0, 28, 45);
    const controls = createMockOrbitControls(new THREE.Vector3(0, 0, 0));
    const flight = createCameraFlightState();
    flight.pendingInit = true;

    const goalTargetScratch = new THREE.Vector3();
    const goalPosScratch = new THREE.Vector3();
    const prevPlanetPos = new Map<string, THREE.Vector3>();
    const prevMoonPos = new Map<string, THREE.Vector3>();

    const makeGoalInput = (planet: never, bodyId: string) => ({
      system: solar,
      viewMode: 'system-follow' as const,
      focusedBodyId: bodyId,
      focusedPlanet: planet,
      focusedMoon: null,
      builtStar: null,
      showHillSphere: false,
      showHeliopause: false,
      showVelocityVectors: false,
      showTidalForces: false,
      showRings: true,
      hillRadiusScene: 0,
    });

    // Step 15 frames toward Earth (~0.25s) while Earth orbits gently
    for (let i = 0; i < 15; i++) {
      earthRoot.position.x += 0.04;
      earthRoot.position.z -= 0.03;
      stepCameraFlightAndTracking({
        flight,
        goalInput: makeGoalInput(earthBuilt, earthData.id),
        camera,
        controls,
        dt: 1 / 60,
        isSoftwareGl: false,
        prefersReducedMotion: false,
        easingCurve: 'harmonic-spring',
        prevPlanetPos,
        prevMoonPos,
        goalTargetScratch,
        goalPosScratch,
      });
    }

    expect(flight.active).toBe(true);
    expect(flight.springActive).toBe(true);
    const midFlightVelocity = flight.posVelocity.clone();
    expect(midFlightVelocity.length()).toBeGreaterThan(2);

    // Mid-flight retarget to Jupiter: camera must preserve momentum (no sudden stop to zero velocity)
    flight.pendingInit = true;
    const preRetargetPos = camera.position.clone();
    stepCameraFlightAndTracking({
      flight,
      goalInput: makeGoalInput(jupiterBuilt, jupiterData.id),
      camera,
      controls,
      dt: 1 / 60,
      isSoftwareGl: false,
      prefersReducedMotion: false,
      easingCurve: 'harmonic-spring',
      prevPlanetPos,
      prevMoonPos,
      goalTargetScratch,
      goalPosScratch,
    });

    expect(flight.active).toBe(true);
    expect(flight.springActive).toBe(true);
    // Position remains continuous (no teleport pop) and velocity carries forward smoothly
    expect(camera.position.distanceTo(preRetargetPos)).toBeLessThan(2.5);
    expect(flight.posVelocity.dot(midFlightVelocity)).toBeGreaterThan(0);

    // Run until spring converges cleanly onto moving Jupiter
    for (let i = 0; i < 240 && flight.active; i++) {
      jupiterRoot.position.x += 0.015;
      jupiterRoot.position.z += 0.01;
      stepCameraFlightAndTracking({
        flight,
        goalInput: makeGoalInput(jupiterBuilt, jupiterData.id),
        camera,
        controls,
        dt: 1 / 60,
        isSoftwareGl: false,
        prefersReducedMotion: false,
        easingCurve: 'harmonic-spring',
        prevPlanetPos,
        prevMoonPos,
        goalTargetScratch,
        goalPosScratch,
      });
    }

    expect(flight.active).toBe(false);
    expect(controls.target.distanceTo(jupiterRoot.position)).toBeLessThan(0.05);
    expect(flight.posVelocity.length()).toBe(0);
  });

  it('decelerates spring-physics focus arcs smoothly to zero velocity with no arrival snap', () => {
    const omega0 = Math.sqrt(HARMONIC_SPRING_PARAMS.stiffness / HARMONIC_SPRING_PARAMS.mass);
    const tauPeak = 1.15 / omega0;

    // C2 spring arc envelope: zero value & slope at t=0, unit peak at tauPeak, smooth exponential decay
    expect(evaluateSpringArcEnvelope(0, omega0)).toBe(0);
    expect(evaluateSpringArcEnvelope(tauPeak, omega0)).toBeCloseTo(1, 6);
    expect(evaluateSpringArcEnvelope(0.005, omega0)).toBeLessThan(0.01);
    const tailEarly = evaluateSpringArcEnvelope(tauPeak * 3, omega0);
    const tailMid = evaluateSpringArcEnvelope(tauPeak * 5, omega0);
    const tailLate = evaluateSpringArcEnvelope(tauPeak * 8, omega0);
    expect(tailEarly).toBeGreaterThan(tailMid);
    expect(tailMid).toBeGreaterThan(tailLate);
    expect(tailLate).toBeLessThan(1e-4);

    // Spring deceleration curve: exact endpoints and monotonically decreasing slope
    expect(evaluateSpringDeceleration(0, HARMONIC_SPRING_PARAMS)).toBe(0);
    expect(evaluateSpringDeceleration(1, HARMONIC_SPRING_PARAMS)).toBe(1);
    let prevSlope = Infinity;
    for (let i = 0; i < 20; i++) {
      const u0 = i / 20;
      const u1 = (i + 1) / 20;
      const slope =
        (evaluateSpringDeceleration(u1, HARMONIC_SPRING_PARAMS) -
          evaluateSpringDeceleration(u0, HARMONIC_SPRING_PARAMS)) /
        (u1 - u0);
      expect(slope).toBeGreaterThan(0);
      expect(slope).toBeLessThanOrEqual(prevSlope + 1e-6);
      prevSlope = slope;
    }

    // Full cross-system focus flight with vertical & lateral arc: final settling step must be smooth (no snap)
    const solar = STAR_SYSTEMS[0];
    const saturnData = solar.planets.find((p) => p.id === 'saturn') ?? solar.planets[5];
    const saturnRoot = new THREE.Group();
    saturnRoot.position.set(42, 0, -28);
    const saturnBuilt = { data: saturnData, root: saturnRoot, moons: [] } as never;

    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 2000);
    camera.position.set(-22, 18, 34);
    const controls = createMockOrbitControls(new THREE.Vector3(-12, 0, 10));
    const flight = createCameraFlightState();
    flight.pendingInit = true;

    const goalTargetScratch = new THREE.Vector3();
    const goalPosScratch = new THREE.Vector3();
    const prevPlanetPos = new Map<string, THREE.Vector3>();
    const prevMoonPos = new Map<string, THREE.Vector3>();
    const frameSteps: number[] = [];

    for (let i = 0; i < 240 && (flight.active || flight.pendingInit); i++) {
      const before = camera.position.clone();
      stepCameraFlightAndTracking({
        flight,
        goalInput: {
          system: solar,
          viewMode: 'system-follow',
          focusedBodyId: saturnData.id,
          focusedPlanet: saturnBuilt,
          focusedMoon: null,
          builtStar: null,
          showHillSphere: false,
          showHeliopause: false,
          showVelocityVectors: false,
          showTidalForces: false,
          showRings: true,
          hillRadiusScene: 0,
        },
        camera,
        controls,
        dt: 1 / 60,
        isSoftwareGl: false,
        prefersReducedMotion: false,
        easingCurve: 'harmonic-spring',
        prevPlanetPos,
        prevMoonPos,
        goalTargetScratch,
        goalPosScratch,
      });
      frameSteps.push(camera.position.distanceTo(before));
    }

    expect(flight.active).toBe(false);
    expect(frameSteps.length).toBeGreaterThan(40);
    const peakStep = Math.max(...frameSteps);
    const finalStep = frameSteps[frameSteps.length - 1];
    // Final settling step is a tiny fraction of peak flight speed — zero premature arc snap
    expect(finalStep).toBeLessThan(0.08);
    expect(finalStep).toBeLessThan(peakStep * 0.04);
  });

  it('resolves user-adjustable stiffness and damping sliders with physical clamping, critical damping, and live 3D flight response', () => {
    // Bounds clamping handles extreme & non-finite slider inputs safely
    expect(clampCameraSpringStiffness(-10)).toBe(MIN_CAMERA_SPRING_STIFFNESS);
    expect(clampCameraSpringStiffness(999)).toBe(MAX_CAMERA_SPRING_STIFFNESS);
    expect(clampCameraSpringStiffness(Number.NaN)).toBe(38);
    expect(clampCameraSpringDamping(-5)).toBe(MIN_CAMERA_SPRING_DAMPING);
    expect(clampCameraSpringDamping(999)).toBe(MAX_CAMERA_SPRING_DAMPING);

    // Exact critical damping solver produces ζ ≈ 1.00 across the stiffness range
    const crit64 = computeCriticalSpringDamping(64);
    expect(crit64).toBeCloseTo(16, 4);
    const critMetrics = computeSpringDerivedMetrics(
      resolveCameraSpringParams('harmonic-spring', 64, crit64)
    );
    expect(critMetrics.regime).toBe('critically-damped');
    expect(critMetrics.dampingRatio).toBeCloseTo(1, 3);

    // Custom sliders automatically engage spring physics even when starting from a non-spring preset
    const customUnderdamped = resolveCameraSpringParams('slingshot-arc', 90, 8);
    expect(customUnderdamped.usePhysicsIntegrator).toBe(true);
    expect(computeSpringDerivedMetrics(customUnderdamped).regime).toBe('underdamped');

    const customOverdamped = resolveCameraSpringParams('harmonic-spring', 20, 18);
    expect(customOverdamped.usePhysicsIntegrator).toBe(true);
    expect(computeSpringDerivedMetrics(customOverdamped).regime).toBe('overdamped');

    // Live sparkline reflects slider tuning (underdamped overshoots 1.0, overdamped stays <= 1.0)
    const underSamples = sampleCameraEasingSparkline('harmonic-spring', 32, customUnderdamped);
    const overSamples = sampleCameraEasingSparkline('harmonic-spring', 32, customOverdamped);
    expect(Math.max(...underSamples)).toBeGreaterThan(1.05);
    expect(Math.max(...overSamples)).toBeLessThanOrEqual(1 + 1e-6);

    // Higher stiffness reaches the planet noticeably sooner than lower stiffness in 3D stepCameraFlightAndTracking
    const solar = STAR_SYSTEMS[0];
    const marsData = solar.planets.find((p) => p.id === 'mars') ?? solar.planets[3];
    const runFlightFrames = (stiffness: number, damping: number): number => {
      const marsRoot = new THREE.Group();
      marsRoot.position.set(22, 0, -14);
      const marsBuilt = { data: marsData, root: marsRoot, moons: [] } as never;
      const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 2000);
      camera.position.set(-16, 14, 24);
      const controls = createMockOrbitControls(new THREE.Vector3(0, 0, 0));
      const flight = createCameraFlightState();
      flight.pendingInit = true;
      const goalTargetScratch = new THREE.Vector3();
      const goalPosScratch = new THREE.Vector3();
      const prevPlanetPos = new Map<string, THREE.Vector3>();
      const prevMoonPos = new Map<string, THREE.Vector3>();

      let frames = 0;
      for (let i = 0; i < 300 && (flight.active || flight.pendingInit); i++) {
        frames++;
        stepCameraFlightAndTracking({
          flight,
          goalInput: {
            system: solar,
            viewMode: 'system-follow',
            focusedBodyId: marsData.id,
            focusedPlanet: marsBuilt,
            focusedMoon: null,
            builtStar: null,
            showHillSphere: false,
            showHeliopause: false,
            showVelocityVectors: false,
            showTidalForces: false,
            showRings: true,
            hillRadiusScene: 0,
          },
          camera,
          controls,
          dt: 1 / 60,
          isSoftwareGl: false,
          prefersReducedMotion: false,
          easingCurve: 'harmonic-spring',
          springStiffness: stiffness,
          springDamping: damping,
          prevPlanetPos,
          prevMoonPos,
          goalTargetScratch,
          goalPosScratch,
        });
      }
      expect(flight.active).toBe(false);
      expect(controls.target.distanceTo(marsRoot.position)).toBeLessThan(0.05);
      return frames;
    };

    const snappyFrames = runFlightFrames(96, computeCriticalSpringDamping(96));
    const gentleFrames = runFlightFrames(18, computeCriticalSpringDamping(18));
    expect(snappyFrames).toBeLessThan(gentleFrames);
  });

  it('samples sparkline arrays with exact endpoints for HUD curve preview', () => {
    const samples = sampleCameraEasingSparkline('slingshot-arc', 22);
    expect(samples.length).toBe(22);
    expect(samples[0]).toBeCloseTo(0, 5);
    expect(samples[samples.length - 1]).toBeCloseTo(1, 5);

    const elasticSamples = sampleCameraEasingSparkline('elastic-capture', 26);
    expect(elasticSamples[0]).toBeCloseTo(0, 5);
    expect(elasticSamples[elasticSamples.length - 1]).toBeCloseTo(1, 5);
    expect(Math.max(...elasticSamples)).toBeGreaterThan(1.01);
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

  it('animates planetary surface view resets and landmark focusing with momentum-preserving 2nd-order spring physics', () => {
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 160);
    camera.position.set(8.8, 7.4, 9.4);
    const controls = createMockOrbitControls(new THREE.Vector3(0, -0.1, 0));
    const state = createSurfaceCameraSpringState();

    // 1. Reduced-motion / immediate mode snaps cleanly without engaging active spring velocity
    const snapTarget = new THREE.Vector3(0, 0, 0);
    const snapPos = new THREE.Vector3(0, 2.4, 8.6);
    const startedImmediate = startSurfaceCameraSpring({
      state,
      camera,
      controls,
      goalPos: snapPos,
      goalTarget: snapTarget,
      prefersReducedMotion: true,
    });
    expect(startedImmediate).toBe(false);
    expect(state.active).toBe(false);
    expect(camera.position.distanceTo(snapPos)).toBeLessThan(1e-6);

    // 2. Focusing on Landmark A glides smoothly under critically damped spring physics
    const landmarkATarget = new THREE.Vector3(0.4, 0.25, -0.35);
    const landmarkAPos = new THREE.Vector3(5.6, 4.9, -4.4);
    const startedA = startSurfaceCameraSpring({
      state,
      camera,
      controls,
      goalPos: landmarkAPos,
      goalTarget: landmarkATarget,
      easingCurve: 'harmonic-spring',
    });
    expect(startedA).toBe(true);
    expect(state.active).toBe(true);

    for (let i = 0; i < 14; i++) {
      stepSurfaceCameraSpring({
        state,
        camera,
        controls,
        dt: 1 / 60,
        isSoftwareGl: false,
        easingCurve: 'harmonic-spring',
      });
    }
    expect(state.active).toBe(true);
    const midVel = state.posVelocity.clone();
    expect(midVel.length()).toBeGreaterThan(0.5);

    // 3. Mid-flight retarget to Landmark B preserves camera velocity continuously (no teleport pop)
    const preRetargetPos = camera.position.clone();
    const landmarkBTarget = new THREE.Vector3(-0.45, 0.15, 0.5);
    const landmarkBPos = new THREE.Vector3(-4.8, 4.2, 6.2);
    startSurfaceCameraSpring({
      state,
      camera,
      controls,
      goalPos: landmarkBPos,
      goalTarget: landmarkBTarget,
      easingCurve: 'harmonic-spring',
    });
    expect(camera.position.distanceTo(preRetargetPos)).toBeLessThan(1e-6);
    expect(state.posVelocity.dot(midVel)).toBeGreaterThan(0);

    // Run until settled cleanly onto Landmark B
    let steps = 0;
    while (state.active && steps < 240) {
      steps++;
      stepSurfaceCameraSpring({
        state,
        camera,
        controls,
        dt: 1 / 60,
        isSoftwareGl: false,
        easingCurve: 'harmonic-spring',
      });
    }
    expect(state.active).toBe(false);
    expect(camera.position.distanceTo(landmarkBPos)).toBeLessThan(0.02);
    expect(controls.target.distanceTo(landmarkBTarget)).toBeLessThan(0.02);
    expect(state.posVelocity.length()).toBe(0);

    // 4. User drag cancellation immediately stops spring motion and clears momentum
    startSurfaceCameraSpring({
      state,
      camera,
      controls,
      goalPos: new THREE.Vector3(8.8, 7.4, 9.4),
      goalTarget: new THREE.Vector3(0, -0.1, 0),
    });
    stepSurfaceCameraSpring({ state, camera, controls, dt: 1 / 60, isSoftwareGl: false });
    expect(state.active).toBe(true);
    cancelSurfaceCameraSpring(state);
    expect(state.active).toBe(false);
    expect(state.posVelocity.length()).toBe(0);
    expect(state.targetVelocity.length()).toBe(0);
  });

  it('converges Orbit Snap radial lock smoothly using 2nd-order spring physics with zero overshoot', () => {
    const solar = STAR_SYSTEMS[0];
    const earthData = solar.planets.find((p) => p.id === 'earth') ?? solar.planets[2];
    const earthRoot = new THREE.Group();
    earthRoot.position.set(16, 0, 8);
    const earthBuilt = { data: earthData, root: earthRoot, moons: [] } as never;

    const targetSnapDist = computeOrbitSnapDistance({
      kind: 'planet',
      system: solar,
      planet: earthData,
      showRings: true,
      hillRadiusScene: 0,
    });

    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 2000);
    // Start significantly farther out than the locked Orbit Snap radius
    camera.position.set(16, 0, 8 + targetSnapDist * 2.4);
    const controls = createMockOrbitControls(earthRoot.position.clone());
    const flight = createCameraFlightState();
    const goalTargetScratch = new THREE.Vector3();
    const goalPosScratch = new THREE.Vector3();
    const prevPlanetPos = new Map<string, THREE.Vector3>([
      [earthData.id, earthRoot.position.clone()],
    ]);
    const prevMoonPos = new Map<string, THREE.Vector3>();

    let minDistSeen = Infinity;
    for (let i = 0; i < 160; i++) {
      stepCameraFlightAndTracking({
        flight,
        goalInput: {
          system: solar,
          viewMode: 'system-follow',
          focusedBodyId: earthData.id,
          focusedPlanet: earthBuilt,
          focusedMoon: null,
          builtStar: null,
          showHillSphere: false,
          showHeliopause: false,
          showVelocityVectors: false,
          showTidalForces: false,
          showRings: true,
          orbitSnap: true,
          hillRadiusScene: 0,
        },
        camera,
        controls,
        dt: 1 / 60,
        isSoftwareGl: false,
        prefersReducedMotion: false,
        prevPlanetPos,
        prevMoonPos,
        goalTargetScratch,
        goalPosScratch,
      });
      const dist = camera.position.distanceTo(controls.target);
      if (dist < minDistSeen) minDistSeen = dist;
    }

    const finalDist = camera.position.distanceTo(controls.target);
    expect(Math.abs(finalDist - targetSnapDist)).toBeLessThan(0.03);
    // Critically damped radial spring never undershoots past targetSnapDist
    expect(minDistSeen).toBeGreaterThanOrEqual(targetSnapDist - 0.02);

    // Canceling flight resets snapDistVelocity cleanly
    flight.snapDistVelocity = 3.5;
    cancelCameraFlight(flight);
    expect(flight.snapDistVelocity).toBe(0);
  });
});
