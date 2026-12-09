import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  computeExpDampAlpha,
  computeGravitationalAccelNorm,
  computeGravityAccelArrowDimensions,
  computeMoonRelativeSpeedNorm,
  computeRelativeSpeedNorm,
  computeSystemVelocityRangeAtEpoch,
  computeVectorGlowPulse,
  computeVelocityArrowDimensions,
  dampScalar,
  dampUnitVector3,
  evaluateFlowParticleSample,
  evaluateSmoothPulseWave,
  formatVelocityKmS,
  hashBodyIdToPhase,
  SOLAR_GRAVITY_AT_1AU_MS2,
  speedNormToVelocityColor,
} from '../velocityVectors';

describe('all-body orbital velocity vectors math', () => {
  it('normalizes relative speeds monotonically between 0 and 1 across the system range', () => {
    expect(computeRelativeSpeedNorm(5.4, 5.4, 47.9)).toBeCloseTo(0, 6);
    expect(computeRelativeSpeedNorm(47.9, 5.4, 47.9)).toBeCloseTo(1, 6);

    const mid = computeRelativeSpeedNorm(29.8, 5.4, 47.9);
    const slow = computeRelativeSpeedNorm(13.1, 5.4, 47.9);
    expect(mid).toBeGreaterThan(slow);
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(1);

    // Single-planet system (min === max) returns stable mid-high norm
    expect(computeRelativeSpeedNorm(150, 150, 150)).toBeCloseTo(0.65, 5);
  });

  it('scales arrow shaft lengths proportionally to speed norm for planets and moons', () => {
    const slowPlanet = computeVelocityArrowDimensions(0.6, 0.0, false);
    const fastPlanet = computeVelocityArrowDimensions(0.6, 1.0, false);
    expect(fastPlanet.shaftLength).toBeGreaterThan(slowPlanet.shaftLength * 2.5);
    expect(fastPlanet.startOffset).toBeGreaterThan(0.6);

    const slowMoon = computeVelocityArrowDimensions(0.14, 0.2, true);
    const fastMoon = computeVelocityArrowDimensions(0.14, 0.9, true);
    expect(fastMoon.shaftLength).toBeGreaterThan(slowMoon.shaftLength);
    expect(fastMoon.shaftLength).toBeLessThan(fastPlanet.shaftLength);
  });

  it('maps speed norm smoothly from cool sky-blue to emerald-teal to warm amber', () => {
    const slowCol = speedNormToVelocityColor(0);
    const midCol = speedNormToVelocityColor(0.5);
    const fastCol = speedNormToVelocityColor(1);

    expect(slowCol.hex).toBe('#38bdf8');
    expect(midCol.hex).toBe('#34d399');
    expect(fastCol.hex).toBe('#f59e0b');
  });

  it('computes realistic vis-viva velocity bounds across Solar System and exoplanet systems', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const solarRange = computeSystemVelocityRangeAtEpoch(solar, 0);
    expect(solarRange.fastestName).toBe('Mercury');
    expect(solarRange.slowestName).toBe('Neptune');
    expect(solarRange.maxKmS).toBeGreaterThan(38);
    expect(solarRange.minKmS).toBeLessThan(6.5);

    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trapRange = computeSystemVelocityRangeAtEpoch(trappist, 0);
    expect(trapRange.maxKmS).toBeGreaterThan(trapRange.minKmS);
  });

  it('ranks fast inner moons above slow outer moons and formats km/s cleanly', () => {
    const ioNorm = computeMoonRelativeSpeedNorm(2.2, 1.77);
    const lunaNorm = computeMoonRelativeSpeedNorm(2.1, 27.32);
    expect(ioNorm).toBeGreaterThan(lunaNorm);

    expect(formatVelocityKmS(152.4)).toBe('152 km/s');
    expect(formatVelocityKmS(29.78)).toBe('29.8 km/s');
    expect(formatVelocityKmS(5.432)).toBe('5.43 km/s');
  });
});

describe('smooth vector interpolation & pulsing glow math', () => {
  it('computes frame-rate-independent exponential damping consistently across step sizes', () => {
    expect(computeExpDampAlpha(12, 0)).toBe(0);
    expect(computeExpDampAlpha(12, -0.1)).toBe(0);
    expect(computeExpDampAlpha(0, 0.016)).toBe(0);

    // One 60ms step equals four 15ms steps for exponential damping
    const singleStep = dampScalar(0, 10, 10, 0.06);
    let multiStep = 0;
    for (let i = 0; i < 4; i++) {
      multiStep = dampScalar(multiStep, 10, 10, 0.015);
    }
    expect(multiStep).toBeCloseTo(singleStep, 6);
    expect(singleStep).toBeGreaterThan(0);
    expect(singleStep).toBeLessThan(10);
  });

  it('smoothly interpolates 3D unit vectors along great-circle arcs and handles 180-degree flips safely', () => {
    const out = { x: 0, y: 0, z: 0 };

    // 90-degree rotation from +X toward +Z preserves unit length and stays in XZ plane
    dampUnitVector3(1, 0, 0, 0, 0, 1, 12, 0.05, out);
    expect(Math.hypot(out.x, out.y, out.z)).toBeCloseTo(1, 6);
    expect(out.x).toBeGreaterThan(0);
    expect(out.z).toBeGreaterThan(0);
    expect(out.y).toBeCloseTo(0, 6);

    // Antipodal 180-degree reversal (+X -> -X) never collapses to zero
    dampUnitVector3(1, 0, 0, -1, 0, 0, 10, 0.05, out);
    expect(Math.hypot(out.x, out.y, out.z)).toBeCloseTo(1, 6);
    expect(Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z)).toBe(true);

    // Repeated steps converge tightly to target direction
    let cx = 1;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < 60; i++) {
      dampUnitVector3(cx, cy, cz, 0, 0.6, 0.8, 12, 0.016, out);
      cx = out.x;
      cy = out.y;
      cz = out.z;
    }
    expect(cx).toBeCloseTo(0, 3);
    expect(cy).toBeCloseTo(0.6, 3);
    expect(cz).toBeCloseTo(0.8, 3);
  });

  it('produces smooth bounded glow pulses and steady calm values under reduced motion', () => {
    const steadyA = computeVectorGlowPulse(0.2, 0.5, 0.8, true);
    const steadyB = computeVectorGlowPulse(3.7, 0.5, 0.8, true);
    expect(steadyA.glowIntensity).toBeCloseTo(steadyB.glowIntensity, 6);
    expect(steadyA.haloScale).toBe(1.0);
    expect(steadyA.travelPhase).toBe(0.5);

    let minGlow = Infinity;
    let maxGlow = -Infinity;
    for (let t = 0; t < 40; t++) {
      const p = computeVectorGlowPulse(t * 0.12, 0.3, 0.75, false);
      expect(p.travelPhase).toBeGreaterThanOrEqual(0);
      expect(p.travelPhase).toBeLessThan(1);
      expect(p.haloScale).toBeGreaterThanOrEqual(0.93);
      expect(p.haloScale).toBeLessThanOrEqual(1.25);
      expect(p.shimmerOpacity).toBeGreaterThanOrEqual(0.83);
      expect(p.shimmerOpacity).toBeLessThanOrEqual(1.01);
      if (p.glowIntensity < minGlow) minGlow = p.glowIntensity;
      if (p.glowIntensity > maxGlow) maxGlow = p.glowIntensity;
    }
    expect(maxGlow - minGlow).toBeGreaterThan(0.25);
  });

  it('computes accurate Newtonian gravitational acceleration norms and arrow dimensions', () => {
    const earth = computeGravitationalAccelNorm(1.0, 1.0);
    expect(earth.accelMs2).toBeCloseTo(SOLAR_GRAVITY_AT_1AU_MS2, 7);

    const mercury = computeGravitationalAccelNorm(0.387, 1.0);
    const neptune = computeGravitationalAccelNorm(30.07, 1.0);
    expect(mercury.accelMs2).toBeGreaterThan(earth.accelMs2 * 6);
    expect(mercury.accelNorm).toBeGreaterThan(earth.accelNorm);
    expect(earth.accelNorm).toBeGreaterThan(neptune.accelNorm);

    const innerArrow = computeGravityAccelArrowDimensions(0.6, mercury.accelNorm, false);
    const outerArrow = computeGravityAccelArrowDimensions(0.6, neptune.accelNorm, false);
    expect(innerArrow.shaftLength).toBeGreaterThan(outerArrow.shaftLength * 1.5);

    const moonArrow = computeGravityAccelArrowDimensions(0.14, 0.7, true);
    expect(moonArrow.shaftLength).toBeLessThan(innerArrow.shaftLength);
  });

  it('hashes body IDs deterministically into distinct [0, 2π) glow phases', () => {
    const earthPhase1 = hashBodyIdToPhase('earth');
    const earthPhase2 = hashBodyIdToPhase('earth');
    const marsPhase = hashBodyIdToPhase('mars');
    expect(earthPhase1).toBe(earthPhase2);
    expect(earthPhase1).toBeGreaterThanOrEqual(0);
    expect(earthPhase1).toBeLessThan(Math.PI * 2);
    expect(earthPhase1).not.toBeCloseTo(marsPhase, 4);
  });

  it('evaluates seam-free C-infinity dual-harmonic pulse waves across axial boundaries', () => {
    // Periodic wrap continuity: axialT=0 and axialT=1 produce identical waveLuminance (zero fract seam)
    const atStart = evaluateSmoothPulseWave(0, 1.37, 0.9, 0.72, false);
    const atEnd = evaluateSmoothPulseWave(1, 1.37, 0.9, 0.72, false);
    expect(atStart.waveLuminance).toBeCloseTo(atEnd.waveLuminance, 6);
    expect(atStart.breathEnvelope).toBeCloseTo(atEnd.breathEnvelope, 6);
    expect(atStart.combinedGlow).toBeCloseTo(atEnd.combinedGlow, 6);

    // Bounded smooth variation over time
    let minWave = Infinity;
    let maxWave = -Infinity;
    for (let i = 0; i < 40; i++) {
      const sample = evaluateSmoothPulseWave(0.45, i * 0.08, 0.25, 0.85, false);
      expect(sample.waveLuminance).toBeGreaterThanOrEqual(0);
      expect(sample.waveLuminance).toBeLessThanOrEqual(1);
      expect(sample.breathEnvelope).toBeGreaterThanOrEqual(0.85);
      expect(sample.breathEnvelope).toBeLessThanOrEqual(1.16);
      if (sample.waveLuminance < minWave) minWave = sample.waveLuminance;
      if (sample.waveLuminance > maxWave) maxWave = sample.waveLuminance;
    }
    expect(maxWave - minWave).toBeGreaterThan(0.4);

    // Reduced motion yields calm, time-invariant luminance
    const calmA = evaluateSmoothPulseWave(0.5, 0.1, 0.4, 0.8, true);
    const calmB = evaluateSmoothPulseWave(0.5, 9.4, 0.4, 0.8, true);
    expect(calmA.waveLuminance).toBeCloseTo(calmB.waveLuminance, 6);
    expect(calmA.breathEnvelope).toBeCloseTo(0.96, 6);
  });

  it('advects helical flow particles with zero-pop endpoint fades and aerodynamic tip convergence', () => {
    // Endpoint birth/death envelope fades to zero at t=0 and near t=1
    const atBirth = evaluateFlowParticleSample(0, 0.5, 1, 0, 0.6, true);
    const atMid = evaluateFlowParticleSample(0.5, 0.5, 1, 0, 0.6, true);
    const nearTip = evaluateFlowParticleSample(0.995, 0.5, 1, 0, 0.6, true);
    expect(atBirth.alpha).toBeCloseTo(0, 6);
    expect(atMid.alpha).toBeCloseTo(1, 5);
    expect(nearTip.alpha).toBeLessThan(0.08);

    // Tip convergence: radial offset near tip (t=0.85) is tighter than early shaft (t=0.25)
    const early = evaluateFlowParticleSample(0.25, 0, 1, 0, 0.5, true);
    const late = evaluateFlowParticleSample(0.85, 0, 1, 0, 0.5, true);
    const earlyRadius = Math.hypot(early.swirlX, early.swirlY);
    const lateRadius = Math.hypot(late.swirlX, late.swirlY);
    expect(lateRadius).toBeLessThan(earlyRadius);

    // Forward advection over time, and static freeze under reduced motion
    const t0 = evaluateFlowParticleSample(0.1, 1.2, 0.8, 0.0, 0.7, false);
    const t1 = evaluateFlowParticleSample(0.1, 1.2, 0.8, 0.25, 0.7, false);
    expect(t1.axialT).toBeGreaterThan(t0.axialT);

    const frozenA = evaluateFlowParticleSample(0.35, 1.2, 0.8, 0.0, 0.7, true);
    const frozenB = evaluateFlowParticleSample(0.35, 1.2, 0.8, 4.5, 0.7, true);
    expect(frozenA.axialT).toBeCloseTo(frozenB.axialT, 6);
    expect(frozenA.swirlX).toBeCloseTo(frozenB.swirlX, 6);
    expect(frozenA.swirlY).toBeCloseTo(frozenB.swirlY, 6);
  });
});


