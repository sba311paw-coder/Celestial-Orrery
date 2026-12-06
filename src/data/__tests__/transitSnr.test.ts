import { describe, expect, it } from 'vitest';
import { STAR_SYSTEMS } from '../systems';
import {
  buildSimulatedNoisyTransit,
  buildSnrMagnitudeCurve,
  calculateTransitProbability,
  calculateTransitSnr,
  createInstrumentFromPreset,
  evaluatePlanetTransitProbability,
  evaluatePlanetTransitSnr,
  formatNoisePpm,
  formatProbabilityPct,
  formatSnrValue,
  getDefaultStarApparentMag,
  KEPLER_DETECTION_SIGMA,
  SOLAR_RADIUS_KM,
} from '../transitSnr';

describe('transit photometry SNR calculator', () => {
  it('increases SNR monotonically with larger telescope aperture, brighter star, larger planet, and more stacked transits', () => {
    const base = createInstrumentFromPreset('kepler', 1);

    const smallAp = calculateTransitSnr({
      starMag: 11,
      planetRadiusEarth: 2,
      starRadiusKm: 696340,
      transitDurationHours: 4,
      impactParam: 0.25,
      instrument: { ...base, apertureM: 0.3 },
    });
    const largeAp = calculateTransitSnr({
      starMag: 11,
      planetRadiusEarth: 2,
      starRadiusKm: 696340,
      transitDurationHours: 4,
      impactParam: 0.25,
      instrument: { ...base, apertureM: 2.0 },
    });
    expect(largeAp.totalSnr).toBeGreaterThan(smallAp.totalSnr);

    const faintStar = calculateTransitSnr({
      starMag: 15,
      planetRadiusEarth: 2,
      starRadiusKm: 696340,
      transitDurationHours: 4,
      impactParam: 0.25,
      instrument: base,
    });
    const brightStar = calculateTransitSnr({
      starMag: 9,
      planetRadiusEarth: 2,
      starRadiusKm: 696340,
      transitDurationHours: 4,
      impactParam: 0.25,
      instrument: base,
    });
    expect(brightStar.totalSnr).toBeGreaterThan(faintStar.totalSnr);

    const smallPlanet = calculateTransitSnr({
      starMag: 11,
      planetRadiusEarth: 1.0,
      starRadiusKm: 696340,
      transitDurationHours: 4,
      impactParam: 0.25,
      instrument: base,
    });
    const largePlanet = calculateTransitSnr({
      starMag: 11,
      planetRadiusEarth: 4.0,
      starRadiusKm: 696340,
      transitDurationHours: 4,
      impactParam: 0.25,
      instrument: base,
    });
    // Depth scales ~R_p^2, so 4x radius yields ~16x SNR
    expect(largePlanet.totalSnr / smallPlanet.totalSnr).toBeGreaterThan(14);

    const stacked4 = calculateTransitSnr({
      starMag: 11,
      planetRadiusEarth: 2,
      starRadiusKm: 696340,
      transitDurationHours: 4,
      impactParam: 0.25,
      instrument: { ...base, numTransits: 4 },
    });
    const stacked1 = calculateTransitSnr({
      starMag: 11,
      planetRadiusEarth: 2,
      starRadiusKm: 696340,
      transitDurationHours: 4,
      impactParam: 0.25,
      instrument: { ...base, numTransits: 1 },
    });
    expect(stacked4.totalSnr / stacked1.totalSnr).toBeCloseTo(2, 4);
  });

  it('reproduces realistic observatory benchmarks for HD 189733 b, Kepler-186f, and Earth analog', () => {
    const hd = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!;
    const hdPlanet = hd.planets[0];
    const tess = createInstrumentFromPreset('tess', 1);
    const hdTess = evaluatePlanetTransitSnr(hd, hdPlanet, tess);
    expect(hdTess.tier).toBe('high');
    expect(hdTess.totalSnr).toBeGreaterThan(100);

    const kepler186 = STAR_SYSTEMS.find((s) => s.id === 'kepler186')!;
    const k186f = kepler186.planets.find((p) => p.id === 'kepler186-f')!;
    const kepler4 = createInstrumentFromPreset('kepler', 4);
    const k186Snr = evaluatePlanetTransitSnr(kepler186, k186f, kepler4);
    expect(k186Snr.totalSnr).toBeGreaterThanOrEqual(KEPLER_DETECTION_SIGMA);

    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const ground = createInstrumentFromPreset('ground-1m', 1);
    const earthGround = evaluatePlanetTransitSnr(solar, earth, ground);
    expect(earthGround.tier).toBe('undetectable');
    expect(earthGround.dominantNoise).toBe('systematic');
  });

  it('provides catalog apparent magnitudes for all built-in star systems', () => {
    for (const sys of STAR_SYSTEMS) {
      const mag = getDefaultStarApparentMag(sys);
      expect(mag.apparentMag).toBeGreaterThanOrEqual(4);
      expect(mag.apparentMag).toBeLessThanOrEqual(20);
      expect(mag.bandLabel.length).toBeGreaterThan(0);
    }
  });

  it('generates monotonic magnitude sensitivity curves and finite simulated transit observations', () => {
    const baseInput = {
      starMag: 10,
      planetRadiusEarth: 2.5,
      starRadiusKm: 696340,
      transitDurationHours: 3.5,
      impactParam: 0.25,
      instrument: createInstrumentFromPreset('tess', 2),
    };
    const curve = buildSnrMagnitudeCurve(baseInput, 4, 20, 17);
    expect(curve).toHaveLength(17);
    for (let i = 1; i < curve.length; i++) {
      expect(curve[i].snr).toBeLessThanOrEqual(curve[i - 1].snr + 1e-6);
    }

    const res = calculateTransitSnr(baseInput);
    const sim = buildSimulatedNoisyTransit(res.radiusRatio, 0.25, res.stackedNoisePpm, 48);
    expect(sim).toHaveLength(48);
    expect(sim.every((pt) => Number.isFinite(pt.observedFlux) && Number.isFinite(pt.modelFlux))).toBe(
      true
    );
  });

  it('formats SNR and ppm readouts cleanly', () => {
    expect(formatSnrValue(1250)).toBe('1.3kσ');
    expect(formatSnrValue(42.34)).toBe('42.3σ');
    expect(formatSnrValue(2.456)).toBe('2.46σ');
    expect(formatNoisePpm(14500)).toBe('14.5k ppm');
    expect(formatNoisePpm(62.4)).toBe('62.4 ppm');
    expect(formatProbabilityPct(13.09)).toBe('13.1%');
    expect(formatProbabilityPct(0.47)).toBe('0.47%');
    expect(formatProbabilityPct(0.002)).toBe('<0.01%');
  });

  it('decreases Transit Probability with higher orbital inclination and higher instrument noise floor', () => {
    const kepler = createInstrumentFromPreset('kepler', 1);

    const coplanar = calculateTransitProbability({
      inclinationDeg: 0,
      starRadiusKm: SOLAR_RADIUS_KM,
      planetRadiusEarth: 6,
      semiMajorAxisAU: 0.15,
      eccentricity: 0,
      orbitalPeriodDays: 21,
      starMag: 10,
      instrument: kepler,
    });
    const tilted = calculateTransitProbability({
      inclinationDeg: 8,
      starRadiusKm: SOLAR_RADIUS_KM,
      planetRadiusEarth: 6,
      semiMajorAxisAU: 0.15,
      eccentricity: 0,
      orbitalPeriodDays: 21,
      starMag: 10,
      instrument: kepler,
    });
    expect(coplanar.inclinationFactor).toBeGreaterThan(tilted.inclinationFactor);
    expect(coplanar.score).toBeGreaterThan(tilted.score);

    const lowFloor = calculateTransitProbability({
      inclinationDeg: 0.5,
      starRadiusKm: SOLAR_RADIUS_KM,
      planetRadiusEarth: 1.5,
      semiMajorAxisAU: 0.2,
      eccentricity: 0,
      orbitalPeriodDays: 32,
      starMag: 9,
      instrument: { ...kepler, systematicFloorPpm: 20 },
    });
    const highFloor = calculateTransitProbability({
      inclinationDeg: 0.5,
      starRadiusKm: SOLAR_RADIUS_KM,
      planetRadiusEarth: 1.5,
      semiMajorAxisAU: 0.2,
      eccentricity: 0,
      orbitalPeriodDays: 32,
      starMag: 9,
      instrument: { ...kepler, systematicFloorPpm: 800 },
    });
    expect(lowFloor.detectionCompletenessPct).toBeGreaterThan(highFloor.detectionCompletenessPct);
    expect(lowFloor.score).toBeGreaterThan(highFloor.score);
  });

  it('scales geometric transit probability directly with stellar radius and ranks close-in giants above wide terrestrials', () => {
    const kepler = createInstrumentFromPreset('kepler', 1);

    const smallStar = calculateTransitProbability({
      inclinationDeg: 0.5,
      starRadiusKm: SOLAR_RADIUS_KM * 0.5,
      planetRadiusEarth: 10,
      semiMajorAxisAU: 0.2,
      eccentricity: 0,
      orbitalPeriodDays: 32,
      starMag: 9,
      instrument: kepler,
    });
    const largeStar = calculateTransitProbability({
      inclinationDeg: 0.5,
      starRadiusKm: SOLAR_RADIUS_KM * 1.5,
      planetRadiusEarth: 10,
      semiMajorAxisAU: 0.2,
      eccentricity: 0,
      orbitalPeriodDays: 32,
      starMag: 9,
      instrument: kepler,
    });
    expect(largeStar.geometricProbPct).toBeGreaterThan(smallStar.geometricProbPct * 2);
    expect(largeStar.criticalInclinationDeg).toBeGreaterThan(smallStar.criticalInclinationDeg);

    const hd = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!;
    const hdProb = evaluatePlanetTransitProbability(hd, hd.planets[0], kepler);
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const earthGroundProb = evaluatePlanetTransitProbability(
      solar,
      earth,
      createInstrumentFromPreset('ground-1m', 1)
    );

    expect(hdProb.tier).toBe('high');
    expect(hdProb.score).toBeGreaterThanOrEqual(80);
    expect(earthGroundProb.tier).toBe('unlikely');
    expect(earthGroundProb.score).toBeLessThan(10);
  });
});
