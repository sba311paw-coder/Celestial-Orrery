import { describe, expect, it } from 'vitest';
import {
  buildCatalogBiosignatureProfiles,
  buildSyntheticTransmissionSpectrum,
  computeExoplanetBiosignatureProfile,
  EARTH_GAS_BASELINES_PPM,
  formatPpm,
  formatRatioCompact,
} from '../biosignatures';
import { STAR_SYSTEMS } from '../systems';

function getSystemAndPlanet(systemId: string, planetId: string) {
  const system = STAR_SYSTEMS.find((s) => s.id === systemId);
  if (!system) throw new Error(`Missing system ${systemId}`);
  const planet = system.planets.find((p) => p.id === planetId);
  if (!planet) throw new Error(`Missing planet ${planetId}`);
  return { system, planet };
}

describe('Exoplanet Atmospheric Bio-Signature Indicators Model', () => {
  it('calibrates Modern Earth reference baseline accurately (O2, CH4/O2 ratio, scale height)', () => {
    const { system, planet } = getSystemAndPlanet('solar', 'earth');
    const profile = computeExoplanetBiosignatureProfile(system, planet);

    expect(profile.regime).toBe('strong-disequilibrium');
    expect(profile.gasById.O2.mixingRatioPpm).toBe(EARTH_GAS_BASELINES_PPM.O2);
    expect(profile.gasById.CH4.mixingRatioPpm).toBe(EARTH_GAS_BASELINES_PPM.CH4);
    expect(profile.ch4ToO2Ratio).toBeCloseTo(1.9 / 209500, 9);
    expect(profile.disequilibriumIndex).toBeGreaterThanOrEqual(80);
    expect(profile.abioticFalsePositivePct).toBeLessThanOrEqual(10);
    // Earth atmospheric pressure scale height ~8.4-8.6 km
    expect(profile.scaleHeightKm).toBeGreaterThan(7.5);
    expect(profile.scaleHeightKm).toBeLessThan(9.5);
  });

  it('distinguishes habitable-zone rocky exoplanets from hot worlds and gas giants', () => {
    const trappistE = computeExoplanetBiosignatureProfile(
      ...Object.values(getSystemAndPlanet('trappist1', 'trappist-e')) as [
        (typeof STAR_SYSTEMS)[number],
        (typeof STAR_SYSTEMS)[number]['planets'][number],
      ]
    );
    const kepler186f = computeExoplanetBiosignatureProfile(
      ...Object.values(getSystemAndPlanet('kepler186', 'kepler186-f')) as [
        (typeof STAR_SYSTEMS)[number],
        (typeof STAR_SYSTEMS)[number]['planets'][number],
      ]
    );
    const cancriE = computeExoplanetBiosignatureProfile(
      ...Object.values(getSystemAndPlanet('cancri55', 'cancri-e')) as [
        (typeof STAR_SYSTEMS)[number],
        (typeof STAR_SYSTEMS)[number]['planets'][number],
      ]
    );
    const hd189733b = computeExoplanetBiosignatureProfile(
      ...Object.values(getSystemAndPlanet('hd189733', 'hd189733-b')) as [
        (typeof STAR_SYSTEMS)[number],
        (typeof STAR_SYSTEMS)[number]['planets'][number],
      ]
    );

    expect(trappistE.disequilibriumIndex).toBeGreaterThan(60);
    expect(kepler186f.disequilibriumIndex).toBeGreaterThan(45);
    expect(trappistE.disequilibriumIndex).toBeGreaterThan(cancriE.disequilibriumIndex * 3);
    expect(trappistE.disequilibriumIndex).toBeGreaterThan(hd189733b.disequilibriumIndex * 3);
    expect(hd189733b.regime).toBe('reducing-envelope');
    expect(hd189733b.abioticFalsePositivePct).toBeGreaterThan(80);
  });

  it('models extended M-dwarf CH4 photochemical lifetime relative to G-type stars', () => {
    const { system: solar, planet: earth } = getSystemAndPlanet('solar', 'earth');
    const { system: trappist, planet: trapE } = getSystemAndPlanet('trappist1', 'trappist-e');

    const earthProf = computeExoplanetBiosignatureProfile(solar, earth);
    const trapEProf = computeExoplanetBiosignatureProfile(trappist, trapE);

    expect(trapEProf.ch4LifetimeFactor).toBeGreaterThan(earthProf.ch4LifetimeFactor * 3);
    expect(trapEProf.ch4ToO2Ratio).toBeGreaterThan(earthProf.ch4ToO2Ratio);
  });

  it('generates valid 0.6-12.0 um synthetic transmission spectra with molecular absorption features', () => {
    const { system, planet } = getSystemAndPlanet('trappist1', 'trappist-e');
    const profile = computeExoplanetBiosignatureProfile(system, planet);
    const spectrum = buildSyntheticTransmissionSpectrum(profile, 96);

    expect(spectrum).toHaveLength(96);
    expect(spectrum[0].wavelengthUm).toBeCloseTo(0.6, 2);
    expect(spectrum[spectrum.length - 1].wavelengthUm).toBeCloseTo(12.0, 2);
    expect(spectrum.every((pt) => Number.isFinite(pt.depthPpm) && pt.depthPpm >= 0)).toBe(true);

    const detectedSpecies = new Set(spectrum.map((pt) => pt.dominantSpecies));
    expect(detectedSpecies.has('CH4')).toBe(true);
    expect(detectedSpecies.has('CO2') || detectedSpecies.has('H2O')).toBe(true);
  });

  it('ranks catalog exoplanets descending by disequilibrium index and formats scientific units cleanly', () => {
    const ranked = buildCatalogBiosignatureProfiles(STAR_SYSTEMS);
    expect(ranked.length).toBeGreaterThan(15);
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1].disequilibriumIndex).toBeGreaterThanOrEqual(
        ranked[i].disequilibriumIndex
      );
    }
    expect(ranked[0].habitability.isRocky).toBe(true);
    expect(formatPpm(209500)).toBe('20.95%');
    expect(formatPpm(1.9)).toBe('1.9 ppm');
    expect(formatPpm(0.004)).toBe('4.0 ppb');
    expect(formatRatioCompact(9.07e-6)).toContain('10^-6');
  });
});
