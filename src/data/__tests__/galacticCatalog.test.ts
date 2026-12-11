import { describe, expect, it } from 'vitest';
import { BLACK_HOLES_CATALOG, EXTRAGALACTIC_BLACK_HOLES, MILKY_WAY_BLACK_HOLES } from '../blackHoles';
import { getPresetsForSystem, sanitizeEccentricity } from '../customSmallBodies';
import {
  buildCosmicWebSceneNodes,
  buildGalaxySceneNodes,
  COSMIC_WEB_FLOWS,
  COSMIC_WEB_HORIZON_RADIUS,
  COSMIC_WEB_NODES,
  DEFAULT_COSMIC_WEB_FILTERS,
  DEFAULT_GALAXY_FILTERS,
  DEFAULT_GALAXY_LAYER_OPTIONS,
  evaluateSpiralArmPoint,
  filterCosmicWebNodes,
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
  mapCosmicWebMlyToSceneRadius,
  mapDistanceMlyToSceneRadius,
  mapMilkyWayKlyToScene,
  MILKY_WAY_DISK_RADIUS_KLY,
  MILKY_WAY_LANDMARKS,
  MILKY_WAY_SCENE_RADIUS,
  MILKY_WAY_SPIRAL_ARMS,
  MILKY_WAY_STRUCTURES,
  MILKY_WAY_SUMMARY,
  NEIGHBOR_GALAXIES_CATALOG,
} from '../galacticCatalog';
import { getBeltAsteroidProfile } from '../asteroidBeltCatalog';
import { getGalaxyInteriorObjects } from '../galaxyInteriors';
import { buildViewShareUrl, parseSharedViewParams } from '../shareView';
import { STAR_SYSTEMS } from '../systems';
import { getActiveSpatialOuterRadius, getXrVrMaxFlightRadius } from '../../three/webXrController';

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
    const distances = [0.033, 0.08, 0.163, 0.203, 1.63, 2.537, 2.73, 11.4, 25.0, 53.5, 65.0, 130.0];
    let prev = 0;
    for (const d of distances) {
      const r = mapDistanceMlyToSceneRadius(d);
      expect(r).toBeGreaterThan(prev);
      expect(r).toBeLessThanOrEqual(270);
      prev = r;
    }
  });

  it('evaluates Milky Way logarithmic spiral arms, 18 landmarks, and 4 3D anatomical structures with Gaia DR4 values', () => {
    expect(MILKY_WAY_SUMMARY.solarRadiusKly).toBeCloseTo(26.996, 2);
    expect(MILKY_WAY_SUMMARY.smbhMassSolar).toContain('4.30');
    expect(MILKY_WAY_SUMMARY.notes).toContain('Gaia DR4');
    expect(MILKY_WAY_SPIRAL_ARMS.length).toBeGreaterThanOrEqual(5);
    expect(MILKY_WAY_LANDMARKS.length).toBe(18);
    expect(MILKY_WAY_STRUCTURES.length).toBe(4);

    for (const arm of MILKY_WAY_SPIRAL_ARMS) {
      const p0 = evaluateSpiralArmPoint(arm, 0);
      const p1 = evaluateSpiralArmPoint(arm, 1);
      const r0 = Math.hypot(p0.x, p0.z);
      const r1 = Math.hypot(p1.x, p1.z);
      expect(r1).toBeGreaterThan(r0);
    }

    const landmarkIds = new Set(MILKY_WAY_LANDMARKS.map((lm) => lm.id));
    for (const id of [
      'mw-sgr-a',
      'mw-solar-system',
      'mw-orion-nebula',
      'mw-vela-pulsar',
      'mw-cygnus-x',
      'mw-crab-nebula',
      'mw-47-tuc',
      'mw-rubin-gc1',
      'mw-pillars-of-creation',
      'mw-cassiopeia-a',
      'mw-cygnus-loop',
      'mw-g292',
      'mw-euclid-bulge',
      'mw-sgr-b2',
    ]) {
      expect(landmarkIds.has(id)).toBe(true);
    }

    const solarBeacon = MILKY_WAY_LANDMARKS.find((lm) => lm.category === 'solar-system');
    expect(solarBeacon).toBeDefined();
    expect(solarBeacon?.distanceFromCenterKly).toBeCloseTo(26.996, 2);
    expect(mapMilkyWayKlyToScene(0)).toBe(0);
    expect(mapMilkyWayKlyToScene(MILKY_WAY_DISK_RADIUS_KLY)).toBeCloseTo(MILKY_WAY_SCENE_RADIUS, 3);
  });

  it('builds a scientifically grounded 44-galaxy catalog from Milky Way to NGC 6505', () => {
    expect(NEIGHBOR_GALAXIES_CATALOG.length).toBe(44);
    const ids = new Set(NEIGHBOR_GALAXIES_CATALOG.map((g) => g.id));
    expect(ids.size).toBe(NEIGHBOR_GALAXIES_CATALOG.length);

    for (const keyId of [
      'gal-milky-way',
      'gal-uma3',
      'gal-lmc',
      'gal-smc',
      'gal-aquarius4',
      'gal-leo6',
      'gal-sextans2',
      'gal-leo1',
      'gal-andromeda',
      'gal-triangulum',
      'gal-m81',
      'gal-m82',
      'gal-cena',
      'gal-m83',
      'gal-m64',
      'gal-m106',
      'gal-m63',
      'gal-ngc6744',
      'gal-ngc628',
      'gal-m87',
      'gal-ngc1365',
      'gal-ngc1300',
      'gal-ngc1316',
      'gal-antennae',
      'gal-ngc4993',
      'gal-arp220',
      'gal-stephans-quintet',
      'gal-cartwheel',
      'gal-ngc6505',
    ]) {
      expect(ids.has(keyId)).toBe(true);
    }

    const nodes = buildGalaxySceneNodes();
    expect(nodes.length).toBe(44);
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
    expect(virgo.some((n) => n.galaxy.id === 'gal-ngc1316')).toBe(true);
    expect(virgo.some((n) => n.galaxy.id === 'gal-ngc4993')).toBe(true);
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
    expect(mw.planetaryData.explorableSystemIds).toContain('barnard');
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
    expect(evidenceOnly.length).toBeGreaterThanOrEqual(5);
    expect(evidenceOnly.every((n) => hasPlanetEvidence(n.galaxy.planetaryData))).toBe(true);

    // Search matches extragalactic candidate names and detected gas species
    const candidateSearch = filterGalaxyNodes(nodes, {
      ...DEFAULT_GALAXY_FILTERS,
      query: 'M51-ULS-1b',
    });
    expect(candidateSearch.map((n) => n.galaxy.id)).toEqual(['gal-m51']);
  });

  it('enables galaxy rotation & 3D structures by default and maps logarithmic zoom slider across all 3 scales', () => {
    expect(DEFAULT_GALAXY_LAYER_OPTIONS.rotateGalaxies).toBe(true);
    expect(DEFAULT_GALAXY_LAYER_OPTIONS.showGalacticStructures).toBe(true);
    expect(DEFAULT_GALAXY_LAYER_OPTIONS.showCosmicFlows).toBe(true);
    expect(DEFAULT_GALAXY_LAYER_OPTIONS.showCosmicVoids).toBe(true);

    for (const mode of ['milky-way', 'local-group', 'cosmic-web'] as const) {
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

  it('builds and filters the Laniakea & Cosmic Web 3D catalog, flows, and JWST Cosmic Dawn horizon', () => {
    expect(COSMIC_WEB_NODES.length).toBe(18);
    const nodes = buildCosmicWebSceneNodes();
    expect(nodes.length).toBe(18);

    const cwIds = new Set(COSMIC_WEB_NODES.map((n) => n.id));
    expect(cwIds.has('cw-euclid-edf-s')).toBe(true);
    expect(cwIds.has('cw-abell-2744-lrd')).toBe(true);
    expect(cwIds.has('cw-jades-z14')).toBe(true);

    const origin = nodes.find((n) => n.record.id === 'cw-local-group')!;
    expect(origin.isOrigin).toBe(true);
    expect(origin.sceneRadius).toBe(0);

    // JWST Cosmic Dawn beacons sit on the outer cosmological horizon shell
    const momZ14 = nodes.find((n) => n.record.id === 'cw-mom-z14')!;
    expect(momZ14.record.category).toBe('jwst-horizon');
    expect(momZ14.record.redshift).toBeGreaterThan(14);
    expect(momZ14.sceneRadius).toBe(COSMIC_WEB_HORIZON_RADIUS);

    // Non-horizon distances map monotonically into the Cosmic Web shell
    const rVirgo = mapCosmicWebMlyToSceneRadius(54);
    const rGreatAttractor = mapCosmicWebMlyToSceneRadius(220);
    const rShapley = mapCosmicWebMlyToSceneRadius(650);
    expect(rVirgo).toBeLessThan(rGreatAttractor);
    expect(rGreatAttractor).toBeLessThan(rShapley);

    // All flow links reference valid Cosmic Web node IDs
    const idSet = new Set(COSMIC_WEB_NODES.map((n) => n.id));
    for (const link of COSMIC_WEB_FLOWS) {
      expect(idSet.has(link.fromId)).toBe(true);
      expect(idSet.has(link.toId)).toBe(true);
    }

    // Category and text search filters work accurately (origin remains anchored)
    const voidsOnly = filterCosmicWebNodes(nodes, {
      ...DEFAULT_COSMIC_WEB_FILTERS,
      category: 'void',
    });
    const nonOriginVoids = voidsOnly.filter((n) => !n.isOrigin);
    expect(nonOriginVoids.length).toBeGreaterThanOrEqual(2);
    expect(nonOriginVoids.every((n) => n.record.category === 'void')).toBe(true);

    const shapleyQuery = filterCosmicWebNodes(nodes, {
      ...DEFAULT_COSMIC_WEB_FILTERS,
      query: 'Shapley',
    });
    expect(shapleyQuery.some((n) => n.record.id === 'cw-shapley')).toBe(true);

    // WebXR spatial bounds & deep-link sharing support cosmic-web scale
    expect(getActiveSpatialOuterRadius(36, true, 'cosmic-web')).toBe(304);
    expect(getXrVrMaxFlightRadius(true, 'cosmic-web')).toBe(1080);

    const sharedUrl = buildViewShareUrl('https://celestial-orrery.local/', {
      celestialVoyageActive: false,
      voyageStopIndex: 0,
      activeSystemId: 'solar',
      focusedBodyId: null,
      galaxyView: true,
      galaxyScaleMode: 'cosmic-web',
      selectedGalaxyId: null,
      selectedLandmarkId: null,
      selectedBlackHoleId: null,
      selectedCosmicWebId: 'cw-mom-z14',
      showVoyagerTrajectories: false,
      selectedVoyagerId: null,
      starClusterView: false,
    });
    const parsed = parseSharedViewParams(new URL(sharedUrl).search);
    expect(parsed).toEqual({
      kind: 'galaxy',
      scaleMode: 'cosmic-web',
      galaxyId: null,
      landmarkId: null,
      blackHoleId: null,
      cosmicWebId: 'cw-mom-z14',
    });
  });

  it('includes 2026 black hole additions, Barnard Star 4-planet system, and 3I/ATLAS hyperbolic preset', () => {
    const bhIds = new Set(BLACK_HOLES_CATALOG.map((bh) => bh.id));
    expect(bhIds.has('bh-gaia-bh4')).toBe(true);
    expect(bhIds.has('bh-m106')).toBe(true);
    expect(bhIds.has('bh-fornax-a')).toBe(true);
    expect(MILKY_WAY_BLACK_HOLES.some((bh) => bh.id === 'bh-gaia-bh4')).toBe(true);
    expect(EXTRAGALACTIC_BLACK_HOLES.some((bh) => bh.id === 'bh-m106' && bh.hostGalaxyId === 'gal-m106')).toBe(true);
    expect(EXTRAGALACTIC_BLACK_HOLES.some((bh) => bh.id === 'bh-fornax-a' && bh.hostGalaxyId === 'gal-ngc1316')).toBe(true);

    const barnard = STAR_SYSTEMS.find((s) => s.id === 'barnard');
    expect(barnard).toBeDefined();
    expect(barnard?.planets.length).toBe(4);

    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const solarPresets = getPresetsForSystem(solar);
    const atlasPreset = solarPresets.find((p) => p.id === '3i-atlas');
    const borisovPreset = solarPresets.find((p) => p.id === 'borisov');
    expect(atlasPreset).toBeDefined();
    expect(borisovPreset).toBeDefined();
    expect(atlasPreset!.draft.eccentricity).toBeGreaterThan(6);
    expect(borisovPreset!.draft.eccentricity).toBeGreaterThan(3);
    expect(sanitizeEccentricity(atlasPreset!.draft.eccentricity)).toBeCloseTo(
      atlasPreset!.draft.eccentricity,
      3
    );
  });

  it('generates deep-inside explorable objects with anatomy layers and asteroid belts for every galaxy', () => {
    for (const galaxy of NEIGHBOR_GALAXIES_CATALOG) {
      const objects = getGalaxyInteriorObjects(galaxy);
      expect(objects.length).toBeGreaterThanOrEqual(3);
      expect(objects.some((o) => o.category === 'asteroid-belt')).toBe(true);
      for (const obj of objects) {
        expect(obj.galaxyId).toBe(galaxy.id);
        expect(obj.interiorLayers.length).toBeGreaterThanOrEqual(2);
        expect(obj.summary.length).toBeGreaterThan(15);
      }
    }

    const ngc6505 = NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === 'gal-ngc6505')!;
    const ngc6505Objects = getGalaxyInteriorObjects(ngc6505);
    expect(ngc6505Objects.some((o) => o.category === 'lensing-ring')).toBe(true);

    const m87 = NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === 'gal-m87')!;
    const m87Objects = getGalaxyInteriorObjects(m87);
    expect(m87Objects.some((o) => o.category === 'smbh')).toBe(true);
  });

  it('provides curated and deterministic asteroid profiles with internal cutaways for every belt rock', () => {
    const ceres = getBeltAsteroidProfile({
      instanceId: 0,
      systemId: 'solar',
      systemName: 'Solar System',
      starMassSolar: 1,
      sceneRadius: 15,
      innerSceneR: 12,
      outerSceneR: 18,
    });
    expect(ceres.name).toContain('Ceres');
    expect(ceres.interiorLayers.length).toBeGreaterThanOrEqual(3);

    const psyche = getBeltAsteroidProfile({
      instanceId: 4,
      systemId: 'solar',
      systemName: 'Solar System',
      starMassSolar: 1,
      sceneRadius: 15.5,
      innerSceneR: 12,
      outerSceneR: 18,
    });
    expect(psyche.name).toContain('Psyche');
    expect(psyche.spectralType).toBe('M-type');

    const procA = getBeltAsteroidProfile({
      instanceId: 245,
      systemId: 'solar',
      systemName: 'Solar System',
      starMassSolar: 1,
      sceneRadius: 16.2,
      innerSceneR: 12,
      outerSceneR: 18,
    });
    const procB = getBeltAsteroidProfile({
      instanceId: 245,
      systemId: 'solar',
      systemName: 'Solar System',
      starMassSolar: 1,
      sceneRadius: 16.2,
      innerSceneR: 12,
      outerSceneR: 18,
    });
    expect(procA).toEqual(procB);
    expect(procA.diameterKm).toBeGreaterThan(0);
    expect(procA.orbitalPeriodYr).toBeGreaterThan(0);
    expect(procA.interiorLayers.length).toBeGreaterThanOrEqual(3);
  });
});
