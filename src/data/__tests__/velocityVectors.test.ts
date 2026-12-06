import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  computeMoonRelativeSpeedNorm,
  computeRelativeSpeedNorm,
  computeSystemVelocityRangeAtEpoch,
  computeVelocityArrowDimensions,
  formatVelocityKmS,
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
