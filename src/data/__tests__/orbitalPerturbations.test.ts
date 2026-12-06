import { describe, expect, it } from 'vitest';
import {
  battinEnckeF,
  computeOrbitalPerturbationSeries,
  evalJ2AccelerationAU,
  formatAccelMS2,
  formatDeviationKm,
  formatPrecessionRate,
} from '../orbitalPerturbations';
import { STAR_SYSTEMS } from '../systems';

describe('N-body, J2 oblateness & 1PN GR orbital perturbation solver', () => {
  const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
  const trappistSystem = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;

  it('evaluates Battin Encke f(q) accurately across macroscopic and ultra-small deviations', () => {
    expect(battinEnckeF(0)).toBe(0);
    // Exact check at q = 1.5 -> u = 4 -> 1 - 4^(-3/2) = 7/8 = 0.875
    expect(battinEnckeF(1.5)).toBeCloseTo(0.875, 12);
    // For tiny q -> f(q) ≈ 3q without floating-point cancellation
    const tinyQ = 1e-11;
    expect(battinEnckeF(tinyQ)).toBeCloseTo(3 * tinyQ, 18);
  });

  it('yields exact zero variance from a pure Keplerian orbit when all perturbing terms are disabled', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const series = computeOrbitalPerturbationSeries(solarSystem, earth, 100, 1.0, 48, {
      includeNBody: false,
      includeJ2: false,
      includeGR: false,
    });

    expect(series.samples).toHaveLength(48);
    expect(series.maxTotalDeviationKm).toBe(0);
    expect(series.rmsDeviationKm).toBe(0);
    expect(series.contributors).toHaveLength(0);
    for (const s of series.samples) {
      expect(s.totalDeviationKm).toBe(0);
      expect(s.radialKm).toBe(0);
      expect(s.alongTrackKm).toBe(0);
      expect(s.crossTrackKm).toBe(0);
      expect(s.accelTotalMS2).toBe(0);
    }
  });

  it('reproduces Mercury 1PN General Relativity perihelion precession (~43 arcsec/century) and valid J2 oblateness acceleration', () => {
    const mercury = solarSystem.planets.find((p) => p.id === 'mercury')!;
    const series = computeOrbitalPerturbationSeries(solarSystem, mercury, 0, 1.0, 64, {
      includeNBody: false,
      includeJ2: true,
      includeGR: true,
    });

    // Classic Einstein 1PN precession of Mercury is 42.98"/century
    expect(series.grPrecessionArcsecPerCentury).toBeGreaterThan(41.5);
    expect(series.grPrecessionArcsecPerCentury).toBeLessThan(44.5);
    // Solar J2 (~2.2e-7) yields ~0.025–0.035"/century
    expect(series.j2PrecessionArcsecPerCentury).toBeGreaterThan(0.01);
    expect(series.j2PrecessionArcsecPerCentury).toBeLessThan(0.08);
    expect(series.maxTotalDeviationKm).toBeGreaterThan(0);

    // Check J2 radial inward pull in the equatorial plane (y = 0)
    const accJ2 = { x: 0, y: 0, z: 0 };
    evalJ2AccelerationAU({ x: 0.4, y: 0, z: 0 }, 2.959e-4, 2.2e-7, 0.00465, accJ2);
    expect(accJ2.x).toBeLessThan(0);
    expect(accJ2.y).toBe(0);
    expect(accJ2.z).toBe(0);
  });

  it('preserves orthonormal RIC decomposition and contributor shares across Solar System and TRAPPIST-1', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const earthSeries = computeOrbitalPerturbationSeries(solarSystem, earth, 250, 1.0, 72);

    expect(earthSeries.maxTotalDeviationKm).toBeGreaterThan(100);
    expect(earthSeries.rmsDeviationKm).toBeGreaterThan(0);

    // Every sample's RIC vector magnitude must equal totalDeviationKm
    for (const s of earthSeries.samples) {
      const ricMag = Math.hypot(s.radialKm, s.alongTrackKm, s.crossTrackKm);
      expect(ricMag).toBeCloseTo(s.totalDeviationKm, 3);
      expect(Number.isFinite(s.accelTotalMS2)).toBe(true);
    }

    // Contributor shares sum to ~100% and include major perturbers (Jupiter / Venus)
    const shareSum = earthSeries.contributors.reduce((acc, c) => acc + c.sharePct, 0);
    expect(shareSum).toBeCloseTo(100, 3);
    const topIds = earthSeries.contributors.slice(0, 3).map((c) => c.id);
    expect(topIds.includes('jupiter') || topIds.includes('venus')).toBe(true);

    // Tight exoplanet system (TRAPPIST-1 b) also integrates cleanly with non-zero J2 + N-body
    const trappistB = trappistSystem.planets[0]!;
    const trappistSeries = computeOrbitalPerturbationSeries(trappistSystem, trappistB, 12, 2.0, 64);
    expect(trappistSeries.maxTotalDeviationKm).toBeGreaterThan(0);
    expect(Number.isFinite(trappistSeries.rmsDeviationKm)).toBe(true);
    expect(trappistSeries.j2PrecessionArcsecPerCentury).toBeGreaterThan(
      earthSeries.j2PrecessionArcsecPerCentury
    );
  });

  it('formats distance variances, perturbing accelerations, and precession rates cleanly', () => {
    expect(formatDeviationKm(0.25)).toBe('250 m');
    expect(formatDeviationKm(42.6)).toBe('42.6 km');
    expect(formatDeviationKm(-12500, true)).toBe('−12.50×10³ km');
    expect(formatAccelMS2(2.5e-7)).toBe('250.00 nm/s²');
    expect(formatAccelMS2(3.4e-5)).toBe('34.00 μm/s²');
    expect(formatPrecessionRate(42.98)).toBe('42.98″/cy');
    expect(formatPrecessionRate(7200)).toBe('2.00°/cy');
  });
});
