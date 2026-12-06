import { describe, expect, it } from 'vitest';
import {
  computeDepthOpacityAttenuation,
  computeTrailDepthDecayRange,
  DEFAULT_TRAIL_DEPTH_MIN_FACTOR,
  DEFAULT_TRAIL_DEPTH_NEAR_BOOST,
} from '../orbitAppearance';

describe('orbit trail depth-based opacity decay', () => {
  it('computes adaptive near/far depth windows across overview and close-focus camera distances', () => {
    const overview = computeTrailDepthDecayRange(125, 75, 0);
    expect(overview.near).toBeGreaterThanOrEqual(0.25);
    expect(overview.near).toBeLessThan(125);
    expect(overview.far).toBeGreaterThan(125);
    expect(overview.far - overview.near).toBeGreaterThan(100);

    const closeFocus = computeTrailDepthDecayRange(12, 75, 2.2);
    expect(closeFocus.near).toBeGreaterThanOrEqual(0.25);
    expect(closeFocus.near).toBeLessThan(12);
    expect(closeFocus.far).toBeGreaterThan(12);
    // Close-focus window adapts tightly around the focused planet/moon instead of staying wide
    expect(closeFocus.far - closeFocus.near).toBeLessThan(overview.far - overview.near);
  });

  it('decays opacity monotonically with camera distance while keeping near segments crisp and far segments legible', () => {
    const near = 40;
    const far = 200;

    const atNear = computeDepthOpacityAttenuation(near, near, far, true);
    const atQuarter = computeDepthOpacityAttenuation(80, near, far, true);
    const atMid = computeDepthOpacityAttenuation(120, near, far, true);
    const atThreeQuarter = computeDepthOpacityAttenuation(160, near, far, true);
    const atFar = computeDepthOpacityAttenuation(far, near, far, true);
    const beyondFar = computeDepthOpacityAttenuation(320, near, far, true);

    expect(atNear).toBeCloseTo(DEFAULT_TRAIL_DEPTH_NEAR_BOOST, 4);
    expect(atNear).toBeGreaterThan(atQuarter);
    expect(atQuarter).toBeGreaterThan(atMid);
    expect(atMid).toBeGreaterThan(atThreeQuarter);
    expect(atThreeQuarter).toBeGreaterThan(atFar);
    expect(atFar).toBeCloseTo(DEFAULT_TRAIL_DEPTH_MIN_FACTOR, 4);
    expect(beyondFar).toBeCloseTo(DEFAULT_TRAIL_DEPTH_MIN_FACTOR, 4);
  });

  it('returns unity attenuation (1.0) when depth decay is disabled', () => {
    expect(computeDepthOpacityAttenuation(20, 40, 200, false)).toBe(1.0);
    expect(computeDepthOpacityAttenuation(120, 40, 200, false)).toBe(1.0);
    expect(computeDepthOpacityAttenuation(260, 40, 200, false)).toBe(1.0);
  });

  it('mutates the provided scratch output object without allocating when out is passed', () => {
    const scratch = { near: 0, far: 0 };
    const returned = computeTrailDepthDecayRange(90, 60, 1.5, scratch);
    expect(returned).toBe(scratch);
    expect(scratch.near).toBeGreaterThan(0);
    expect(scratch.far).toBeGreaterThan(scratch.near);
  });
});
