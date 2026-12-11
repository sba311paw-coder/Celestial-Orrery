import { describe, expect, it } from 'vitest';
import {
  buildCelestialSearchItems,
  filterCelestialSearchItems,
} from '../celestialSearch';
import {
  clampLightingIntensity,
  DEFAULT_AMBIENT_LIGHT_INTENSITY,
  DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY,
  resolveLightingRigTargets,
} from '../lightingEnvironment';
import { STAR_SYSTEMS } from '../systems';

describe('Universal Celestial Search (including Hubble & NASA 3D Spacecraft)', () => {
  const allItems = buildCelestialSearchItems(STAR_SYSTEMS);

  it('indexes Hubble Space Telescope and ranks it first for "hubble" and "hst"', () => {
    const hubbleHits = filterCelestialSearchItems(allItems, 'hubble');
    expect(hubbleHits.length).toBeGreaterThan(0);
    expect(hubbleHits[0].kind).toBe('spacecraft');
    expect(hubbleHits[0].spacecraftId).toBe('hubble');
    expect(hubbleHits[0].name).toContain('Hubble');

    const hstHits = filterCelestialSearchItems(allItems, 'hst');
    expect(hstHits.some((h) => h.spacecraftId === 'hubble')).toBe(true);
  });

  it('indexes all major NASA 3D spacecraft (JWST, Parker, TESS, Kepler, Juno, Cassini, DSCOVR, Voyager)', () => {
    for (const query of ['jwst', 'parker', 'tess', 'kepler', 'juno', 'cassini', 'dscovr', 'voyager 1']) {
      const hits = filterCelestialSearchItems(allItems, query);
      expect(hits.some((h) => h.kind === 'spacecraft')).toBe(true);
    }
  });

  it('returns direct matches for planets, moons, star systems, galaxies, and Milky Way landmarks', () => {
    expect(filterCelestialSearchItems(allItems, 'mars')[0].bodyId).toBe('mars');
    expect(filterCelestialSearchItems(allItems, 'europa')[0].moonId).toBe('europa');
    expect(filterCelestialSearchItems(allItems, 'trappist')[0].systemId).toBe('trappist1');
    expect(filterCelestialSearchItems(allItems, 'andromeda')[0].kind).toBe('galaxy');
    expect(filterCelestialSearchItems(allItems, 'cassiopeia a')[0].kind).toBe('landmark');
  });
});

describe('Ambient Lighting & Directional Sunlight Fine-Tuning', () => {
  it('preserves default lighting rig targets at 1.0x scales', () => {
    const base = resolveLightingRigTargets('realistic-twilight', true, 1.0, 3.6);
    const explicit = resolveLightingRigTargets(
      'realistic-twilight',
      true,
      1.0,
      3.6,
      DEFAULT_AMBIENT_LIGHT_INTENSITY,
      DEFAULT_DIRECTIONAL_SUNLIGHT_INTENSITY
    );
    expect(explicit).toEqual(base);
  });

  it('independently scales ambient/hemisphere/environment fill without altering directional sunlight', () => {
    const base = resolveLightingRigTargets('realistic-twilight', true, 1.0, 3.6, 1.0, 1.0);
    const brightAmbient = resolveLightingRigTargets('realistic-twilight', true, 1.0, 3.6, 2.0, 1.0);

    expect(brightAmbient.ambientIntensity).toBeCloseTo(base.ambientIntensity * 2.0, 5);
    expect(brightAmbient.hemiIntensity).toBeCloseTo(base.hemiIntensity * 2.0, 5);
    expect(brightAmbient.environmentIntensity).toBeCloseTo(base.environmentIntensity * 2.0, 5);
    expect(brightAmbient.directionalIntensity).toBeCloseTo(base.directionalIntensity, 5);
    expect(brightAmbient.starPointIntensity).toBeCloseTo(base.starPointIntensity, 5);
  });

  it('independently scales directional sunlight without altering ambient fill', () => {
    const base = resolveLightingRigTargets('high-contrast', true, 1.0, 3.6, 1.0, 1.0);
    const strongSun = resolveLightingRigTargets('high-contrast', true, 1.0, 3.6, 1.0, 1.8);

    expect(strongSun.directionalIntensity).toBeCloseTo(base.directionalIntensity * 1.8, 5);
    expect(strongSun.starPointIntensity).toBeGreaterThan(base.starPointIntensity);
    expect(strongSun.ambientIntensity).toBeCloseTo(base.ambientIntensity, 5);
    expect(strongSun.hemiIntensity).toBeCloseTo(base.hemiIntensity, 5);
  });

  it('clamps out-of-range and non-finite lighting intensities safely', () => {
    expect(clampLightingIntensity(-1)).toBe(0);
    expect(clampLightingIntensity(99)).toBe(2.5);
    expect(clampLightingIntensity(Number.NaN)).toBe(1.0);
  });
});
