import { describe, expect, it } from 'vitest';
import {
  clampLagrangeGlowIntensity,
  computeLagrangeThresholdCrossingPulse,
  computeThresholdEntranceProgress,
  computeThresholdExitProgress,
  DEFAULT_LAGRANGE_GLOW_INTENSITY,
  evaluateLagrangeThresholdEntries,
  LAGRANGE_THRESHOLD_ENTRANCE_SEC,
  LAGRANGE_THRESHOLD_EXIT_SEC,
  MAX_LAGRANGE_GLOW_INTENSITY,
  MIN_LAGRANGE_GLOW_INTENSITY,
} from '../lagrangeNotifications';

describe('Lagrange point threshold crossing entrance, exit & pulsing kinematics', () => {
  it('ramps entrance smoothly from invisible/compact to full scale and opacity', () => {
    const start = computeThresholdEntranceProgress(0);
    const mid = computeThresholdEntranceProgress(LAGRANGE_THRESHOLD_ENTRANCE_SEC * 0.5);
    const settle = computeThresholdEntranceProgress(LAGRANGE_THRESHOLD_ENTRANCE_SEC);
    const after = computeThresholdEntranceProgress(LAGRANGE_THRESHOLD_ENTRANCE_SEC * 2);

    expect(start.eased01).toBe(0);
    expect(start.opacity).toBe(0);
    expect(start.scale).toBeLessThan(0.5);

    expect(mid.eased01).toBeGreaterThan(0.75);
    expect(mid.opacity).toBeGreaterThan(start.opacity);
    expect(mid.opacity).toBeLessThan(1);

    expect(settle.eased01).toBe(1);
    expect(settle.opacity).toBe(1);
    expect(settle.scale).toBeCloseTo(1, 5);
    expect(after).toEqual(settle);
  });

  it('returns immediate settled entrance state when reducedMotion is enabled', () => {
    const reduced = computeThresholdEntranceProgress(0, LAGRANGE_THRESHOLD_ENTRANCE_SEC, true);
    expect(reduced).toEqual({ eased01: 1, scale: 1, opacity: 1 });
  });

  it('decays exit smoothly from opaque to finished', () => {
    const start = computeThresholdExitProgress(0);
    const mid = computeThresholdExitProgress(LAGRANGE_THRESHOLD_EXIT_SEC * 0.5);
    const end = computeThresholdExitProgress(LAGRANGE_THRESHOLD_EXIT_SEC);

    expect(start.opacity).toBe(1);
    expect(start.scale).toBe(1);
    expect(start.finished).toBe(false);

    expect(mid.opacity).toBeCloseTo(0.5, 4);
    expect(mid.scale).toBeLessThan(1);
    expect(mid.finished).toBe(false);

    expect(end.opacity).toBe(0);
    expect(end.finished).toBe(true);

    const reducedExit = computeThresholdExitProgress(0, LAGRANGE_THRESHOLD_EXIT_SEC, true);
    expect(reducedExit.opacity).toBe(0);
    expect(reducedExit.finished).toBe(true);
  });

  it('computes bounded dual-harmonic pulsing states with stronger captured glow and calm reducedMotion output', () => {
    const enteringPulse = computeLagrangeThresholdCrossingPulse(1.2, 0.4, 1.0, 'entering', false);
    const capturedPulse = computeLagrangeThresholdCrossingPulse(1.2, 0.85, 1.0, 'captured', false);

    expect(enteringPulse.entrance01).toBe(1);
    expect(enteringPulse.waveScale).toBeGreaterThanOrEqual(1);
    expect(enteringPulse.waveOpacity).toBeGreaterThanOrEqual(0);
    expect(enteringPulse.waveOpacity).toBeLessThanOrEqual(1);
    expect(capturedPulse.beaconGlow).toBeGreaterThan(enteringPulse.beaconGlow);
    expect(capturedPulse.markerBoost).toBeGreaterThan(enteringPulse.markerBoost);

    // At the start of entrance (age 0), pulse glow and wave opacity begin at 0
    const initialPulse = computeLagrangeThresholdCrossingPulse(2.5, 0.7, 0, 'captured', false);
    expect(initialPulse.waveOpacity).toBe(0);
    expect(initialPulse.beaconGlow).toBe(0);
    expect(initialPulse.markerBoost).toBe(0);

    // Reduced motion returns time-invariant steady indicators
    const rm1 = computeLagrangeThresholdCrossingPulse(0.25, 0.6, 0.1, 'entering', true);
    const rm2 = computeLagrangeThresholdCrossingPulse(4.75, 0.6, 0.1, 'entering', true);
    expect(rm1).toEqual(rm2);
    expect(rm1.entrance01).toBe(1);
    expect(rm1.beaconGlow).toBeGreaterThan(0.8);
  });

  it('detects custom asteroids and comets crossing Lagrange potential thresholds with world coordinates', () => {
    const entries = evaluateLagrangeThresholdEntries({
      systemId: 'solar',
      primaryName: 'Sun',
      secondaryBodyId: 'jupiter',
      secondaryName: 'Jupiter',
      muPhys: 0.000954,
      muVis: 0.008,
      rScene: 100,
      separationAU: 5.2,
      markers: [
        { id: 'L4', visible: true, position: { x: 50, y: 0, z: 86.6025 } },
        { id: 'L5', visible: true, position: { x: 50, y: 0, z: -86.6025 } },
      ],
      entities: [
        {
          id: 'custom-trojan-1',
          name: '624 Hektor',
          kind: 'asteroid',
          colorHex: '#f59e0b',
          visualRadius: 0.4,
          scenePos: { x: 52.5, y: 0.2, z: 85.1 },
        },
        {
          id: 'custom-comet-1',
          name: 'C/2026 Trojan',
          kind: 'comet',
          colorHex: '#38bdf8',
          visualRadius: 0.35,
          scenePos: { x: 56, y: 0, z: -80 },
        },
      ],
    });

    expect(entries).toHaveLength(2);

    const asteroidEntry = entries.find((e) => e.entityId === 'custom-trojan-1');
    const cometEntry = entries.find((e) => e.entityId === 'custom-comet-1');

    expect(asteroidEntry).toBeDefined();
    expect(asteroidEntry?.entityKind).toBe('asteroid');
    expect(asteroidEntry?.pointId).toBe('L4');
    expect(asteroidEntry?.phase).toBe('captured');
    expect(asteroidEntry?.potentialCrossingPct).toBeGreaterThanOrEqual(70);
    expect(asteroidEntry?.potentialCrossingPct).toBeLessThanOrEqual(100);
    expect(asteroidEntry?.markerScenePos).toEqual({ x: 50, y: 0, z: 86.6025 });
    expect(asteroidEntry?.entityScenePos).toEqual({ x: 52.5, y: 0.2, z: 85.1 });
    expect(asteroidEntry?.entityVisualRadius).toBe(0.4);

    expect(cometEntry).toBeDefined();
    expect(cometEntry?.entityKind).toBe('comet');
    expect(cometEntry?.pointId).toBe('L5');
    expect(cometEntry?.potentialCrossingPct).toBeGreaterThan(0);
    expect(cometEntry?.potentialCrossingPct).toBeLessThanOrEqual(100);
  });

  it('produces smooth eased-out overlapping wave scaling, bounded core breathing, and custom glow intensity scaling', () => {
    // Clamping checks
    expect(clampLagrangeGlowIntensity(undefined)).toBe(DEFAULT_LAGRANGE_GLOW_INTENSITY);
    expect(clampLagrangeGlowIntensity(Number.NaN)).toBe(DEFAULT_LAGRANGE_GLOW_INTENSITY);
    expect(clampLagrangeGlowIntensity(0.01)).toBe(MIN_LAGRANGE_GLOW_INTENSITY);
    expect(clampLagrangeGlowIntensity(9.5)).toBe(MAX_LAGRANGE_GLOW_INTENSITY);
    expect(clampLagrangeGlowIntensity(1.65)).toBeCloseTo(1.65, 5);

    // Eased-out expansion: first half of cycle expands farther than second half (smooth deceleration)
    const pen = 0.5;
    const waveFreq = 0.48 + 0.32 * pen;
    const t0 = 0.0 / waveFreq;
    const tMid = 0.5 / waveFreq;
    const tEnd = 0.99 / waveFreq;
    const p0 = computeLagrangeThresholdCrossingPulse(t0, pen, 2.0, 'entering', false, 1.0);
    const pMid = computeLagrangeThresholdCrossingPulse(tMid, pen, 2.0, 'entering', false, 1.0);
    const pEnd = computeLagrangeThresholdCrossingPulse(tEnd, pen, 2.0, 'entering', false, 1.0);
    expect(pMid.waveScale - p0.waveScale).toBeGreaterThan(pEnd.waveScale - pMid.waveScale);

    // Continuous overlapping primary + secondary waves & bounded core breathing scale
    for (let step = 0; step < 20; step++) {
      const sample = computeLagrangeThresholdCrossingPulse(
        step * 0.13,
        0.65,
        2.0,
        'captured',
        false,
        1.0
      );
      expect(sample.coreScale).toBeGreaterThan(0.9);
      expect(sample.coreScale).toBeLessThan(1.12);
      expect(sample.secondaryWaveScale).toBeGreaterThanOrEqual(1);
      expect(sample.waveOpacity + sample.secondaryWaveOpacity).toBeGreaterThan(0.25);
    }

    // Custom glow intensity scales beaconGlow, markerBoost, and waveOpacity monotonically
    const lowGlow = computeLagrangeThresholdCrossingPulse(0.7, 0.55, 2.0, 'entering', false, 0.35);
    const stdGlow = computeLagrangeThresholdCrossingPulse(0.7, 0.55, 2.0, 'entering', false, 1.0);
    const highGlow = computeLagrangeThresholdCrossingPulse(0.7, 0.55, 2.0, 'entering', false, 2.0);

    expect(lowGlow.glowMultiplier).toBeCloseTo(0.35, 5);
    expect(highGlow.glowMultiplier).toBeCloseTo(2.0, 5);
    expect(lowGlow.beaconGlow).toBeLessThan(stdGlow.beaconGlow);
    expect(stdGlow.beaconGlow).toBeLessThan(highGlow.beaconGlow);
    expect(lowGlow.markerBoost).toBeLessThan(stdGlow.markerBoost);
    expect(stdGlow.markerBoost).toBeLessThan(highGlow.markerBoost);
    expect(lowGlow.waveOpacity).toBeLessThan(stdGlow.waveOpacity);
    expect(stdGlow.waveOpacity).toBeLessThanOrEqual(highGlow.waveOpacity);

    // Reduced motion still respects custom glow intensity cleanly
    const rmLow = computeLagrangeThresholdCrossingPulse(1.0, 0.6, 2.0, 'captured', true, 0.4);
    const rmHigh = computeLagrangeThresholdCrossingPulse(1.0, 0.6, 2.0, 'captured', true, 1.9);
    expect(rmHigh.beaconGlow).toBeGreaterThan(rmLow.beaconGlow);
    expect(rmLow.coreScale).toBe(1);
    expect(rmHigh.coreScale).toBe(1);
  });
});

