import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildFastTravelSystemDestinations } from '../fastTravel';
import { STAR_SYSTEMS } from '../systems';
import {
  BASE_CAMERA_FOV_DEG,
  beginInterstellarTransition,
  computeInterstellarTrajectory,
  createInterstellarTransitionState,
  evaluateInterstellarCameraPose,
  evaluateInterstellarPhase,
  INTERSTELLAR_SWAP_PROGRESS,
  PEAK_WARP_FOV_DEG,
} from '../../three/interstellarTransition';

describe('interstellar Fast Travel transition', () => {
  it('computes unit 3D J2000 trajectory and accurate light-year separation between star systems', () => {
    const solToTrappist = computeInterstellarTrajectory('solar', 'trappist1');
    const len = Math.hypot(...solToTrappist.travelDir);
    expect(len).toBeCloseTo(1, 5);
    expect(solToTrappist.distanceLy).toBeCloseTo(40.66, 1);

    const solToKepler = computeInterstellarTrajectory('solar', 'kepler186');
    expect(solToKepler.distanceLy).toBeCloseTo(582, 0);

    // Reverse trip points in exact opposite direction with equal separation
    const trappistToSol = computeInterstellarTrajectory('trappist1', 'solar');
    expect(trappistToSol.distanceLy).toBeCloseTo(solToTrappist.distanceLy, 3);
    const dot =
      solToTrappist.travelDir[0] * trappistToSol.travelDir[0] +
      solToTrappist.travelDir[1] * trappistToSol.travelDir[1] +
      solToTrappist.travelDir[2] * trappistToSol.travelDir[2];
    expect(dot).toBeCloseTo(-1, 5);
  });

  it('produces smooth, zero-hard-cut phase parameters from departure through midpoint handoff to arrival', () => {
    const start = evaluateInterstellarPhase(0, false);
    expect(start.phase).toBe('departing');
    expect(start.shouldSwap).toBe(false);
    expect(start.fovDeg).toBeCloseTo(BASE_CAMERA_FOV_DEG, 4);
    expect(start.warpIntensity).toBeCloseTo(0, 4);
    expect(start.systemScale).toBeCloseTo(1, 4);
    expect(start.veilOpacity).toBeCloseTo(0, 4);

    const mid = evaluateInterstellarPhase(INTERSTELLAR_SWAP_PROGRESS, false);
    expect(mid.phase).toBe('approaching');
    expect(mid.shouldSwap).toBe(true);
    expect(mid.fovDeg).toBeCloseTo(PEAK_WARP_FOV_DEG, 1);
    expect(mid.warpIntensity).toBeGreaterThan(0.95);
    expect(mid.systemScale).toBeCloseTo(0.08, 2);
    expect(mid.veilOpacity).toBeGreaterThan(0.25);
    expect(mid.veilOpacity).toBeLessThanOrEqual(0.35);

    const end = evaluateInterstellarPhase(1, false);
    expect(end.phase).toBe('approaching');
    expect(end.shouldSwap).toBe(true);
    expect(end.fovDeg).toBeCloseTo(BASE_CAMERA_FOV_DEG, 4);
    expect(end.warpIntensity).toBeCloseTo(0, 4);
    expect(end.systemScale).toBeCloseTo(1, 4);
    expect(end.veilOpacity).toBeCloseTo(0, 4);

    // Reduced-motion mode suppresses FOV swell and warp streaks
    const reducedMid = evaluateInterstellarPhase(INTERSTELLAR_SWAP_PROGRESS, true);
    expect(reducedMid.fovDeg).toBeCloseTo(BASE_CAMERA_FOV_DEG, 4);
    expect(reducedMid.warpIntensity).toBe(0);
  });

  it('maintains forward gaze continuity across the midpoint swap and lands accurately on destination pose', () => {
    const state = createInterstellarTransitionState();
    const traj = computeInterstellarTrajectory('solar', 'trappist1');
    const startPos = new THREE.Vector3(16, 12, 34);
    const startTarget = new THREE.Vector3(8, 0, -4);
    const goalTarget = new THREE.Vector3(11.5, 0.2, -6.3);
    const goalPos = new THREE.Vector3(15.2, 4.1, -1.8);

    beginInterstellarTransition(
      state,
      {
        id: 1,
        fromSystemId: 'solar',
        toSystemId: 'trappist1',
        targetPlanetId: 'trappist1e',
        distanceLy: traj.distanceLy,
        travelDir: traj.travelDir,
        fromStarColorHex: '#fef3c7',
        toStarColorHex: '#fb923c',
      },
      startPos,
      startTarget,
      62,
      36,
      false
    );

    const outTarget = new THREE.Vector3();
    const outPos = new THREE.Vector3();

    // Frame 0 matches exact starting pose
    evaluateInterstellarCameraPose(
      state,
      evaluateInterstellarPhase(0, false),
      goalTarget,
      goalPos,
      outTarget,
      outPos
    );
    expect(outPos.distanceTo(startPos)).toBeLessThan(1e-4);
    expect(outTarget.distanceTo(startTarget)).toBeLessThan(1e-4);

    // Forward gaze just before midpoint aligns with forward gaze right after midpoint
    const preTarget = new THREE.Vector3();
    const prePos = new THREE.Vector3();
    evaluateInterstellarCameraPose(
      state,
      evaluateInterstellarPhase(INTERSTELLAR_SWAP_PROGRESS - 0.001, false),
      goalTarget,
      goalPos,
      preTarget,
      prePos
    );
    const preForward = preTarget.clone().sub(prePos).normalize();

    const postTarget = new THREE.Vector3();
    const postPos = new THREE.Vector3();
    evaluateInterstellarCameraPose(
      state,
      evaluateInterstellarPhase(INTERSTELLAR_SWAP_PROGRESS + 0.001, false),
      goalTarget,
      goalPos,
      postTarget,
      postPos
    );
    const postForward = postTarget.clone().sub(postPos).normalize();
    expect(preForward.dot(postForward)).toBeGreaterThan(0.95);

    // Arrival frame lands cleanly on live destination planet pose
    evaluateInterstellarCameraPose(
      state,
      evaluateInterstellarPhase(1, false),
      goalTarget,
      goalPos,
      outTarget,
      outPos
    );
    expect(outPos.distanceTo(goalPos)).toBeLessThan(1e-4);
    expect(outTarget.distanceTo(goalTarget)).toBeLessThan(1e-4);
  });

  it('builds Fast Travel star-system destinations sorted by distance from active system', () => {
    const dests = buildFastTravelSystemDestinations(STAR_SYSTEMS, 'solar');
    expect(dests.length).toBe(STAR_SYSTEMS.length);
    expect(dests[0].systemId).toBe('solar');
    expect(dests[0].isActiveSystem).toBe(true);
    expect(dests[0].distanceFromActiveLy).toBe(0);
    for (let i = 1; i < dests.length; i++) {
      expect(dests[i].distanceFromActiveLy).toBeGreaterThan(0);
      if (i > 1) {
        expect(dests[i].distanceFromActiveLy).toBeGreaterThanOrEqual(
          dests[i - 1].distanceFromActiveLy
        );
      }
    }
  });
});
