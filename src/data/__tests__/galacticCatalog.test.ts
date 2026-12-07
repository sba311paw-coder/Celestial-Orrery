import { describe, expect, it } from 'vitest';
import {
  buildGalaxySceneNodes,
  DEFAULT_GALAXY_FILTERS,
  DEFAULT_GALAXY_LAYER_OPTIONS,
  evaluateSpiralArmPoint,
  filterGalaxyNodes,
  formatAtmosphereStatusCompact,
  formatGalacticDistance,
  formatGalaxyZoomMagnification,
  formatPlanetStatusCompact,
  formatRadialVelocity,
  GALAXY_GROUP_LINKS,
  GALAXY_ZOOM_BOUNDS,
  galacticToCartesianMly,
  galaxyDistanceToZoomSlider,
  galaxyZoomSliderToDistance,
  hasPlanetEvidence,
  mapDistanceMlyToSceneRadius,
  mapMilkyWayKlyToScene,
  MILKY_WAY_DISK_RADIUS_KLY,
  MILKY_WAY_LANDMARKS,
  MILKY_WAY_SCENE_RADIUS,
  MILKY_WAY_SPIRAL_ARMS,
  MILKY_WAY_SUMMARY,
  NEIGHBOR_GALAXIES_CATALOG,
} from '../galacticCatalog';

describe('galacticCatalog', () => {
  it('converts Galactic (l, b) coordinates to 3D Cartesian positions in Mly', () => {
    // Galactic Center (l=0°, b=0°) lies along +X
    const gc = galacticToCartesianMly(0, 0, 10);
    expect(gc.x).toBeCloseTo(10, 6);
    expect(gc.y).toBeCloseTo(0, 6);
    expect(gc.z).toBeCloseTo(0, 6);

    // North Galactic Pole (b=+90°) lies along +Y
    const ngp = galacticToCartesianMly(42, 90, 5);
    expect(ngp.x).toBeCloseTo(0, 5);
    expect(ngp.y).toBeCloseTo(5, 6);
    expect(ngp.z).toBeCloseTo(0, 5);

    // Galactic rotation direction (l=90°, b=0°) lies along +Z
    const rot = galacticToCartesianMly(90, 0, 8);
    expect(rot.x).toBeCloseTo(0, 5);
    expect(rot.y).toBeCloseTo(0, 6);
    expect(rot.z).toBeCloseTo(8, 6);

    // Andromeda (M31): l=121.17°, b=-21.57°, d=2.537 Mly should preserve Euclidean distance
    const m31 = galacticToCartesianMly(121.17, -21.57, 2.537);
    expect(Math.hypot(m31.x, m31.y, m31.z)).toBeCloseTo(2.537, 6);
    expect(m31.y).toBeLessThan(0); // Southern Galactic hemisphere
  });

  it('maps extragalactic distances monotonically onto the logarithmic 3D scene shell', () => {
    expect(mapDistanceMlyToSceneRadius(0)).toBe(0);
    const distances = [0.08, 0.163, 0.203, 1.63, 2.537, 2.73, 11.4, 11.8, 25.0, 53.5];
    let prev = 0;
    for (const d of distances) {
      const r = mapDistanceMlyToSceneRadius(d);
      expect(r).toBeGreaterThan(prev);
      expect(r).toBeLessThanOrEqual(270);
      prev = r;
    }
  });

  it('evaluates Milky Way logarithmic spiral arms and landmarks with latest Gaia/GRAVITY values', () => {
    expect(MILKY_WAY_SUMMARY.solarRadiusKly).toBeCloseTo(26.996, 2);
    expect(MILKY_WAY_SUMMARY.smbhMassSolar).toContain('4.30');
    expect(MILKY_WAY_SPIRAL_ARMS.length).toBeGreaterThanOrEqual(5);

    for (const arm of MILKY_WAY_SPIRAL_ARMS) {
      const p0 = evaluateSpiralArmPoint(arm, 0);
      const p1 = evaluateSpiralArmPoint(arm, 1);
      const r0 = Math.hypot(p0.x, p0.z);
      const r1 = Math.hypot(p1.x, p1.z);
      expect(r1).toBeGreaterThan(r0);
    }

    const solarBeacon = MILKY_WAY_LANDMARKS.find((lm) => lm.category === 'solar-system');
    expect(solarBeacon).toBeDefined();
    expect(solarBeacon?.distanceFromCenterKly).toBeCloseTo(26.996, 2);
    expect(mapMilkyWayKlyToScene(0)).toBe(0);
    expect(mapMilkyWayKlyToScene(MILKY_WAY_DISK_RADIUS_KLY)).toBeCloseTo(MILKY_WAY_SCENE_RADIUS, 3);
  });

  it('builds a scientifically grounded 24-galaxy catalog from Milky Way to Virgo Cluster M87', () => {
    expect(NEIGHBOR_GALAXIES_CATALOG.length).toBe(24);
    const ids = new Set(NEIGHBOR_GALAXIES_CATALOG.map((g) => g.id));
    expect(ids.size).toBe(NEIGHBOR_GALAXIES_CATALOG.length);

    for (const keyId of [
      'gal-milky-way',
      'gal-lmc',
      'gal-smc',
      'gal-andromeda',
      'gal-triangulum',
      'gal-m81',
      'gal-m82',
      'gal-cena',
      'gal-m87',
    ]) {
      expect(ids.has(keyId)).toBe(true);
    }

    const nodes = buildGalaxySceneNodes();
    expect(nodes.length).toBe(24);
    expect(nodes[0].galaxy.id).toBe('gal-milky-way');
    expect(nodes[0].isMilkyWay).toBe(true);
    expect(nodes[0].sceneX).toBe(0);
    expect(nodes[0].sceneY).toBe(0);
    expect(nodes[0].sceneZ).toBe(0);

    for (let i = 1; i < nodes.length; i++) {
      expect(nodes[i].galaxy.distanceMly).toBeGreaterThanOrEqual(nodes[i - 1].galaxy.distanceMly);
    }

    // All gravitational group links reference valid catalog IDs
    for (const link of GALAXY_GROUP_LINKS) {
      expect(ids.has(link.fromId)).toBe(true);
      expect(ids.has(link.toId)).toBe(true);
    }
  });

  it('filters neighboring galaxies by region and free-text query', () => {
    const nodes = buildGalaxySceneNodes();

    const localGroup = filterGalaxyNodes(nodes, {
      ...DEFAULT_GALAXY_FILTERS,
      region: 'local-group',
    });
    expect(localGroup.some((n) => n.galaxy.id === 'gal-andromeda')).toBe(true);
    expect(localGroup.some((n) => n.galaxy.id === 'gal-triangulum')).toBe(true);
    expect(localGroup.some((n) => n.galaxy.id === 'gal-m87')).toBe(false);

    const virgoMatches = filterGalaxyNodes(nodes, {
      ...DEFAULT_GALAXY_FILTERS,
      query: 'Virgo',
    });
    expect(virgoMatches.some((n) => n.galaxy.id === 'gal-m87')).toBe(true);

    const virgo = filterGalaxyNodes(nodes, {
      ...DEFAULT_GALAXY_FILTERS,
      region: 'virgo-active',
    });
    expect(virgo.some((n) => n.galaxy.id === 'gal-cena')).toBe(true);
    expect(virgo.some((n) => n.galaxy.id === 'gal-m87')).toBe(true);
  });

  it('formats distances and radial velocities cleanly', () => {
    expect(formatGalacticDistance(0)).toBe('0 ly (Home)');
    expect(formatGalacticDistance(0.163)).toBe('163 kly');
    expect(formatGalacticDistance(2.537)).toBe('2.54 Mly');
    expect(formatGalacticDistance(53.5)).toBe('53.5 Mly');

    expect(formatRadialVelocity(-301)).toBe('-301 km/s (Approaching)');
    expect(formatRadialVelocity(1284)).toBe('+1284 km/s (Receding)');
  });

  it('includes scientifically grounded planetary and atmospheric/ISM data for all galaxies and landmarks', () => {
    for (const galaxy of NEIGHBOR_GALAXIES_CATALOG) {
      const pd = galaxy.planetaryData;
      expect(pd).toBeDefined();
      expect(pd.planetStatusLabel.length).toBeGreaterThan(0);
      expect(pd.atmosphereStatusLabel.length).toBeGreaterThan(0);
      expect(pd.metallicityLabel.length).toBeGreaterThan(0);
      expect(pd.spectroscopySource.length).toBeGreaterThan(0);
      expect(pd.detectedSpecies.length).toBeGreaterThan(0);
      expect(pd.summary.length).toBeGreaterThan(20);
      expect(formatPlanetStatusCompact(pd).length).toBeGreaterThan(0);
      expect(formatAtmosphereStatusCompact(pd).length).toBeGreaterThan(0);
    }

    for (const lm of MILKY_WAY_LANDMARKS) {
      expect(lm.planetaryData).toBeDefined();
      expect(lm.planetaryData.summary.length).toBeGreaterThan(20);
    }

    // Milky Way is the only galaxy with confirmed exoplanets and planetary atmospheric spectra
    const mw = NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === 'gal-milky-way')!;
    expect(mw.planetaryData.planetStatus).toBe('confirmed');
    expect(mw.planetaryData.atmosphereStatus).toBe('planetary-spectra');
    expect(mw.planetaryData.explorableSystemIds).toContain('solar');
    expect(mw.planetaryData.explorableSystemIds).toContain('trappist1');

    // Whirlpool (M51) and Andromeda (M31) carry peer-reviewed extragalactic planet candidates
    const m51 = NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === 'gal-m51')!;
    expect(m51.planetaryData.planetStatus).toBe('candidate');
    expect(m51.planetaryData.notableCandidate?.name).toBe('M51-ULS-1b');

    const m31 = NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === 'gal-andromeda')!;
    expect(m31.planetaryData.planetStatus).toBe('candidate');
    expect(m31.planetaryData.notableCandidate?.name).toBe('PA-99-N2 b');

    // Planet evidence filter narrows to galaxies with confirmed planets, candidates, or disks
    const nodes = buildGalaxySceneNodes();
    const evidenceOnly = filterGalaxyNodes(nodes, {
      ...DEFAULT_GALAXY_FILTERS,
      planetEvidenceOnly: true,
    });
    expect(evidenceOnly.length).toBe(5);
    expect(evidenceOnly.every((n) => hasPlanetEvidence(n.galaxy.planetaryData))).toBe(true);

    // Search matches extragalactic candidate names and detected gas species
    const candidateSearch = filterGalaxyNodes(nodes, {
      ...DEFAULT_GALAXY_FILTERS,
      query: 'M51-ULS-1b',
    });
    expect(candidateSearch.map((n) => n.galaxy.id)).toEqual(['gal-m51']);
  });

  it('enables galaxy rotation by default and maps logarithmic galaxy zoom slider accurately', () => {
    expect(DEFAULT_GALAXY_LAYER_OPTIONS.rotateGalaxies).toBe(true);

    for (const mode of ['milky-way', 'local-group'] as const) {
      const bounds = GALAXY_ZOOM_BOUNDS[mode];
      expect(galaxyDistanceToZoomSlider(bounds.maxDist, mode)).toBe(0);
      expect(galaxyDistanceToZoomSlider(bounds.minDist, mode)).toBe(100);
      expect(galaxyZoomSliderToDistance(0, mode)).toBeCloseTo(bounds.maxDist, 4);
      expect(galaxyZoomSliderToDistance(100, mode)).toBeCloseTo(bounds.minDist, 4);

      const midDist = galaxyZoomSliderToDistance(50, mode);
      expect(midDist).toBeGreaterThan(bounds.minDist);
      expect(midDist).toBeLessThan(bounds.maxDist);
      expect(galaxyDistanceToZoomSlider(midDist, mode)).toBe(50);

      expect(formatGalaxyZoomMagnification(bounds.defaultDist, mode)).toBe('1.0×');
    }
  });
});
