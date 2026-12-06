import { describe, expect, it } from 'vitest';
import {
  computeLagrangePotentialHistory,
  DEFAULT_LAGRANGE_HISTORY_SAMPLES,
  formatOrbitOffset,
  formatPotentialShiftPpm,
  LAGRANGE_HISTORY_ORBITS,
} from '../lagrangePotentialHistory';
import { LAGRANGE_TARGET_IDS } from '../lagrangePath';
import { STAR_SYSTEMS } from '../systems';

function getSystem(id: string) {
  const sys = STAR_SYSTEMS.find((s) => s.id === id);
  if (!sys) throw new Error(`Missing system ${id}`);
  return sys;
}

describe('lagrangePotentialHistory', () => {
  it('evaluates 100-orbit L1-L5 potential evolution for Solar System Earth with N-body perturbers', () => {
    const solar = getSystem('solar');
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const anchorDays = 9825;

    const history = computeLagrangePotentialHistory(solar, earth, anchorDays);

    expect(history.orbitSpan).toBe(LAGRANGE_HISTORY_ORBITS);
    expect(history.sampleCount).toBe(DEFAULT_LAGRANGE_HISTORY_SAMPLES);
    expect(history.perturberCount).toBe(solar.planets.length - 1);
    expect(history.seriesList).toHaveLength(5);
    expect(history.snapshots).toHaveLength(DEFAULT_LAGRANGE_HISTORY_SAMPLES);

    // Monotonic orbit window [-100, 0] ending at anchorDays
    const firstSnap = history.snapshots[0];
    const lastSnap = history.snapshots[history.snapshots.length - 1];
    expect(firstSnap.orbitOffset).toBeCloseTo(-100, 6);
    expect(lastSnap.orbitOffset).toBeCloseTo(0, 6);
    expect(lastSnap.simDays).toBeCloseTo(anchorDays, 6);
    expect(lastSnap.simDays - firstSnap.simDays).toBeCloseTo(100 * earth.orbitalPeriodDays, 3);

    // Every L1-L5 series has finite perturbations, valid peak indices, and dominant perturber attribution
    for (const id of LAGRANGE_TARGET_IDS) {
      const s = history.seriesByPoint[id];
      expect(s.samples).toHaveLength(DEFAULT_LAGRANGE_HISTORY_SAMPLES);
      expect(s.rmsNbodyPpm).toBeGreaterThan(0);
      expect(s.rmsTotalPpm).toBeGreaterThan(0);
      expect(s.peakNbodyIndex).toBeGreaterThanOrEqual(0);
      expect(s.peakNbodyIndex).toBeLessThan(DEFAULT_LAGRANGE_HISTORY_SAMPLES);

      const peakSample = s.samples[s.peakNbodyIndex];
      expect(peakSample.dominantPerturberId).not.toBeNull();
      expect(peakSample.dominantPerturberId).not.toBe('earth');
      expect(peakSample.dominantPerturberDistAU).toBeGreaterThan(0);
      expect(Number.isFinite(peakSample.dominantPerturberAngleDeg)).toBe(true);
    }

    // L4/L5 are stable wells while L1-L3 are unstable saddles for Sun-Earth
    expect(history.seriesByPoint.L4.isStable).toBe(true);
    expect(history.seriesByPoint.L5.isStable).toBe(true);
    expect(history.seriesByPoint.L1.isStable).toBe(false);
    expect(history.seriesByPoint.L2.isStable).toBe(false);
    expect(history.seriesByPoint.L3.isStable).toBe(false);
  });

  it('places L4 +60 deg ahead and L5 -60 deg behind target planet in polar correlation snapshots', () => {
    const trappist = getSystem('trappist1');
    const planetE = trappist.planets.find((p) => p.id === 'trappist-e')!;

    const history = computeLagrangePotentialHistory(trappist, planetE, 100, 100, 120);
    const snap = history.snapshots[60];

    const wrapSigned = (deg: number) => (((deg + 540) % 360) - 180);
    const l4Offset = wrapSigned(snap.lagrangeCoords.L4.longitudeDeg - snap.targetLongitudeDeg);
    const l5Offset = wrapSigned(snap.lagrangeCoords.L5.longitudeDeg - snap.targetLongitudeDeg);
    const l3Offset = Math.abs(
      wrapSigned(snap.lagrangeCoords.L3.longitudeDeg - snap.targetLongitudeDeg)
    );

    expect(l4Offset).toBeCloseTo(60, 1);
    expect(l5Offset).toBeCloseTo(-60, 1);
    expect(l3Offset).toBeCloseTo(180, 1);
    expect(history.globalPeakNbody.absDeltaPpm).toBeGreaterThan(10);
  });

  it('handles single-planet systems cleanly via eccentricity breathing without N-body NaNs', () => {
    const hd = getSystem('hd189733');
    const hotJupiter = hd.planets[0];

    const history = computeLagrangePotentialHistory(hd, hotJupiter, 0, 100, 120);

    expect(history.perturberCount).toBe(0);
    expect(history.seriesByPoint.L2.rmsNbodyPpm).toBe(0);
    expect(history.seriesByPoint.L2.rmsTotalPpm).toBeGreaterThan(0);
    expect(history.seriesByPoint.L2.samples[0].dominantPerturberId).toBeNull();
  });

  it('formats potential shift ppm/% and orbit offsets cleanly', () => {
    expect(formatPotentialShiftPpm(0)).toBe('0.0 ppm');
    expect(formatPotentialShiftPpm(42.5)).toBe('+42.5 ppm');
    expect(formatPotentialShiftPpm(-185.2)).toBe('−185 ppm');
    expect(formatPotentialShiftPpm(25000)).toBe('+2.50%');

    expect(formatOrbitOffset(0)).toBe('Now (0 orb)');
    expect(formatOrbitOffset(-42.64)).toBe('−42.6 orb');
  });

  it('computes finite 100-orbit histories across every star system in STAR_SYSTEMS', () => {
    for (const system of STAR_SYSTEMS) {
      const target = system.planets[0];
      const history = computeLagrangePotentialHistory(system, target, 50, 100, 80);
      expect(history.seriesList).toHaveLength(5);
      for (const series of history.seriesList) {
        expect(Number.isFinite(series.basePotential)).toBe(true);
        expect(Number.isFinite(series.rmsTotalPpm)).toBe(true);
        expect(Number.isFinite(series.rmsNbodyPpm)).toBe(true);
      }
    }
  });
});
