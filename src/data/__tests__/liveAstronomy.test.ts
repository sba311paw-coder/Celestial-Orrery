import { describe, expect, it } from 'vitest';
import {
  buildSafeExoplanetAdql,
  buildSafeSimbadAdql,
  buildStarSystemFromExoplanetSummary,
  equatorialToGalacticDeg,
  ExoplanetTapRow,
  groupExoplanetTapRows,
  parseSbdbPayload,
  parseSimbadTapJson,
  sanitizeCatalogLookupQuery,
  sanitizeExoplanetQuery,
  sanitizeSbdbQuery,
} from '../liveAstronomy';

describe('Section D: Live Astronomical API Validators & Safe ADQL Builders', () => {
  it('accepts valid asteroid, comet, and interstellar designations and rejects unsafe characters', () => {
    expect(sanitizeSbdbQuery('  99942 Apophis ')).toBe('99942 Apophis');
    expect(sanitizeSbdbQuery('1P/Halley')).toBe('1P/Halley');
    expect(sanitizeSbdbQuery('3I/ATLAS')).toBe('3I/ATLAS');
    expect(sanitizeSbdbQuery('C/2023 A3 (Tsuchinshan-ATLAS)')).toBe(
      'C/2023 A3 (Tsuchinshan-ATLAS)'
    );

    expect(sanitizeSbdbQuery('')).toBeNull();
    expect(sanitizeSbdbQuery("Apophis' OR 1=1")).toBeNull();
    expect(sanitizeSbdbQuery('Halley; DROP TABLE')).toBeNull();
    expect(sanitizeSbdbQuery('<script>alert(1)</script>')).toBeNull();
    expect(sanitizeSbdbQuery('a'.repeat(80))).toBeNull();
  });

  it('blocks ADQL injection attempts in NASA Exoplanet Archive and SIMBAD queries', () => {
    expect(sanitizeExoplanetQuery('Proxima Cen')).toBe('Proxima Cen');
    expect(sanitizeExoplanetQuery('TOI-700')).toBe('TOI-700');
    expect(sanitizeExoplanetQuery('K')).toBeNull(); // < 2 chars
    expect(sanitizeExoplanetQuery("' OR '1'='1")).toBeNull();
    expect(sanitizeExoplanetQuery('TOI-700--')).toBeNull();
    expect(sanitizeExoplanetQuery('TOI-700%')).toBeNull();
    expect(sanitizeExoplanetQuery('TOI-700; SELECT *')).toBeNull();

    const exoAdql = buildSafeExoplanetAdql('TOI-700');
    expect(exoAdql).toContain("UPPER(hostname) LIKE '%TOI-700%'");
    expect(exoAdql).toContain('FROM pscomppars');
    expect(buildSafeExoplanetAdql("TOI-700' UNION SELECT")).toBeNull();

    expect(sanitizeCatalogLookupQuery('NGC 1275')).toBe('NGC 1275');
    expect(sanitizeCatalogLookupQuery('3C 273')).toBe('3C 273');
    expect(sanitizeCatalogLookupQuery("M87' OR 1=1 --")).toBeNull();

    const simbadAdql = buildSafeSimbadAdql('M87');
    expect(simbadAdql).toContain("WHERE UPPER(i.id) = UPPER('M87')");
    expect(buildSafeSimbadAdql("M87'; DROP TABLE basic")).toBeNull();
  });
});

describe('Section D: JPL Small-Body Database (SBDB) Parser', () => {
  it('parses an elliptical PHA asteroid (Apophis-like) into a calibrated draft', () => {
    const mockApophis = {
      object: {
        des: '99942',
        fullname: '99942 Apophis (2004 MN4)',
        kind: 'an',
        neo: true,
        pha: true,
        orbit_class: { code: 'ATE', name: 'Aten' },
      },
      orbit: {
        epoch: '2460600.5',
        moid: '0.00025',
        elements: [
          { name: 'e', value: '0.1912' },
          { name: 'a', value: '0.9224' },
          { name: 'q', value: '0.7460' },
          { name: 'i', value: '3.341' },
          { name: 'om', value: '203.90' },
          { name: 'w', value: '126.67' },
          { name: 'ma', value: '215.5' },
          { name: 'per', value: '323.6' },
        ],
      },
      phys_par: [
        { name: 'diameter', value: '0.37' },
        { name: 'H', value: '19.7' },
      ],
    };

    const outcome = parseSbdbPayload(mockApophis, 9836, '2026-12-09T00:00:00Z');
    expect(outcome.kind).toBe('match');
    if (outcome.kind !== 'match') return;

    expect(outcome.result.pha).toBe(true);
    expect(outcome.result.neo).toBe(true);
    expect(outcome.result.isComet).toBe(false);
    expect(outcome.result.isInterstellar).toBe(false);
    expect(outcome.result.draft.bodyType).toBe('asteroid');
    expect(outcome.result.draft.semiMajorAxisAU).toBeCloseTo(0.9224, 3);
    expect(outcome.result.draft.eccentricity).toBeCloseTo(0.1912, 4);
    expect(outcome.result.diameterKm).toBeCloseTo(0.37, 2);
    expect(outcome.result.sourceUrl).toMatch(/^https:\/\/ssd\.jpl\.nasa\.gov\//);
  });

  it('parses a hyperbolic interstellar object with negative semi-major axis (3I/ATLAS-like)', () => {
    const mockInterstellar = {
      object: {
        des: '3I',
        fullname: '3I/ATLAS (C/2025 N1)',
        kind: 'cn',
        neo: false,
        pha: false,
        orbit_class: { code: 'HYP', name: 'Hyperbolic Comet' },
      },
      orbit: {
        epoch: '2460900.5',
        elements: [
          { name: 'e', value: '6.13' },
          { name: 'a', value: '-0.264' },
          { name: 'q', value: '1.356' },
          { name: 'i', value: '175.11' },
          { name: 'om', value: '322.15' },
          { name: 'w', value: '128.01' },
          { name: 'tp', value: '2460977.98' },
        ],
      },
    };

    const outcome = parseSbdbPayload(mockInterstellar, 9435);
    expect(outcome.kind).toBe('match');
    if (outcome.kind !== 'match') return;

    expect(outcome.result.isComet).toBe(true);
    expect(outcome.result.isInterstellar).toBe(true);
    expect(outcome.result.draft.bodyType).toBe('comet');
    expect(outcome.result.draft.semiMajorAxisAU).toBeGreaterThan(0);
    expect(outcome.result.draft.eccentricity).toBeGreaterThan(6);
    expect(outcome.result.elements.perihelionAU).toBeCloseTo(1.356, 3);
  });

  it('returns disambiguation candidates for status-300 multiple matches and not-found for empty payloads', () => {
    const multi = parseSbdbPayload({
      list: [
        { pdes: '1P', name: '1P/Halley' },
        { pdes: '2023 A3', name: 'C/2023 A3 (Tsuchinshan-ATLAS)' },
      ],
    });
    expect(multi.kind).toBe('multiple');
    if (multi.kind === 'multiple') {
      expect(multi.candidates).toHaveLength(2);
      expect(multi.candidates[0].pdes).toBe('1P');
    }

    const empty = parseSbdbPayload({ message: 'specified object was not found' });
    expect(empty.kind).toBe('not-found');
  });
});

describe('Section D: NASA Exoplanet Archive TAP Grouping & 3D System Synthesizer', () => {
  it('groups TAP rows by host star, fills missing semi-major axis via Kepler 3rd Law, and builds valid StarSystemData', () => {
    const rows: ExoplanetTapRow[] = [
      {
        pl_name: 'TOI-700 b',
        hostname: 'TOI-700',
        sy_pnum: 4,
        sy_dist: 31.13,
        st_teff: 3480,
        st_mass: 0.416,
        st_rad: 0.42,
        st_lum: -1.63,
        st_spectype: 'M2V',
        pl_orbper: 9.977,
        pl_orbsmax: 0.0677,
        pl_orbeccen: 0.032,
        pl_orbincl: 89.6,
        pl_rade: 0.914,
        pl_bmasse: 1.07,
        pl_eqt: 417,
        disc_year: 2020,
        discoverymethod: 'Transit',
        disc_facility: 'TESS',
      },
      {
        pl_name: 'TOI-700 d',
        hostname: 'TOI-700',
        sy_pnum: 4,
        sy_dist: 31.13,
        st_teff: 3480,
        st_mass: 0.416,
        st_rad: 0.42,
        st_lum: -1.63,
        st_spectype: 'M2V',
        pl_orbper: 37.424,
        pl_orbsmax: null, // Should be inferred via Kepler's 3rd Law
        pl_orbeccen: 0.042,
        pl_orbincl: 89.7,
        pl_rade: 1.073,
        pl_bmasse: 1.25,
        pl_eqt: 269,
        disc_year: 2020,
        discoverymethod: 'Transit',
        disc_facility: 'TESS',
      },
    ];

    const summaries = groupExoplanetTapRows(rows);
    expect(summaries).toHaveLength(1);
    const toi700 = summaries[0];
    expect(toi700.hostname).toBe('TOI-700');
    expect(toi700.systemId).toBe('nasa-toi-700');
    expect(toi700.planetCount).toBe(2);
    expect(toi700.distanceLightYears).toBeCloseTo(101.53, 1);

    // Kepler's 3rd law check for TOI-700 d: a = ((37.424/365.25)^2 * 0.416)^(1/3) ≈ 0.163 AU
    expect(toi700.planets[1].semiMajorAxisAU).toBeCloseTo(0.163, 2);

    const system = buildStarSystemFromExoplanetSummary(toi700);
    expect(system.id).toBe('nasa-toi-700');
    expect(system.planets).toHaveLength(2);
    expect(system.habitableZoneAU[0]).toBeLessThan(system.habitableZoneAU[1]);
    expect(system.habitableZoneScene[0]).toBeLessThan(system.habitableZoneScene[1]);
    expect(system.planets[1].orbitRadiusScene).toBeGreaterThan(
      system.planets[0].orbitRadiusScene
    );
    expect(system.planets[1].inHabitableZone).toBe(true);
    expect(system.star.meanTempK).toBe(3480);
  });
});

describe('Section D: CDS SIMBAD TAP Parser & J2000 Galactic Coordinate Transform', () => {
  it('converts IAU J2000 equatorial coordinates to Galactic (l, b) accurately', () => {
    // Galactic Center (Sgr A*): RA ≈ 266.405°, Dec ≈ -28.936° -> l ≈ 0°, b ≈ 0°
    const gc = equatorialToGalacticDeg(266.405, -28.936);
    const lDiff = Math.min(gc.l, 360 - gc.l);
    expect(lDiff).toBeLessThan(0.5);
    expect(Math.abs(gc.b)).toBeLessThan(0.5);

    // North Galactic Pole: RA = 192.85948°, Dec = +27.12825° -> b ≈ +90°
    const ngp = equatorialToGalacticDeg(192.85948, 27.12825);
    expect(ngp.b).toBeGreaterThan(89.9);
  });

  it('parses SIMBAD TAP JSON for both nearby stars (parallax) and distant quasars (redshift)', () => {
    const betelgeuseTap = {
      metadata: [
        { name: 'main_id' },
        { name: 'otype' },
        { name: 'ra' },
        { name: 'dec' },
        { name: 'plx_value' },
        { name: 'rvz_radvel' },
        { name: 'rvz_redshift' },
        { name: 'sp_type' },
        { name: 'morph_type' },
        { name: 'v_mag' },
      ],
      data: [['* alf Ori', '*', 88.7929, 7.4071, 6.55, 21.91, 0.000073, 'M1-M2Ia-ab', null, 0.42]],
    };

    const star = parseSimbadTapJson(betelgeuseTap, 'Betelgeuse');
    expect(star).not.toBeNull();
    expect(star?.mainId).toBe('* alf Ori');
    expect(star?.objectTypeLabel).toBe('Star');
    expect(star?.distanceLy).toBeCloseTo(497.9, 0);
    expect(star?.spectralType).toBe('M1-M2Ia-ab');
    expect(star?.magnitudeV).toBeCloseTo(0.42, 2);
    expect(star?.referenceUrl).toMatch(/^https:\/\/simbad\.cds\.unistra\.fr\//);

    const quasarTap = {
      metadata: betelgeuseTap.metadata,
      data: [['3C 273', 'QSO', 187.2779, 2.0524, null, 47469, 0.1583, null, null, 12.85]],
    };
    const qso = parseSimbadTapJson(quasarTap, '3C 273');
    expect(qso).not.toBeNull();
    expect(qso?.objectTypeLabel).toBe('Quasar');
    expect(qso?.redshift).toBeCloseTo(0.1583, 4);
    expect(qso?.distanceMly).toBeGreaterThan(2000);
    expect(qso?.distanceLabel).toContain('Gly');
  });
});
