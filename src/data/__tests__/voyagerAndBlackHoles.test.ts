import { describe, expect, it } from 'vitest';
import {
  BLACK_HOLES_CATALOG,
  computeSchwarzschildRadiusKm,
  EXTRAGALACTIC_BLACK_HOLES,
  formatSchwarzschildRadius,
  getMilkyWayBlackHoleScenePosition,
  heliocentricGalacticToGalactocentricKly,
  MILKY_WAY_BLACK_HOLES,
  SCHWARZSCHILD_KM_PER_SOLAR_MASS,
} from '../blackHoles';
import { NEIGHBOR_GALAXIES_CATALOG, SOLAR_GALACTOCENTRIC_RADIUS_KLY } from '../galacticCatalog';
import {
  computeVoyagerSnapshot,
  mapVoyagerAuToSceneRadius,
  ONE_LIGHT_DAY_AU,
  sampleVoyagerTrajectoryPoints,
  VOYAGER_ANCHOR_DATE_ISO,
  VOYAGER_MISSIONS,
} from '../voyagerMissions';

describe('NASA/JPL Public-Domain Voyager 1 & 2 Ephemeris', () => {
  it('computes accurate Dec 6, 2026 anchor distances and >1 light-day milestone for Voyager 1', () => {
    const anchorDate = new Date(VOYAGER_ANCHOR_DATE_ISO);
    const v1 = VOYAGER_MISSIONS.find((m) => m.id === 'voyager-1')!;
    const v2 = VOYAGER_MISSIONS.find((m) => m.id === 'voyager-2')!;

    const snap1 = computeVoyagerSnapshot(v1, anchorDate);
    const snap2 = computeVoyagerSnapshot(v2, anchorDate);

    expect(snap1.sunDistanceAU).toBeCloseTo(172.57, 2);
    expect(snap2.sunDistanceAU).toBeCloseTo(144.67, 2);
    // Voyager 1 passed 1 light-day from Earth in Nov 2026 (~173.145 AU)
    expect(snap1.earthDistanceAU).toBeGreaterThanOrEqual(ONE_LIGHT_DAY_AU - 0.15);
    expect(snap1.oneWayLightTimeSec).toBeGreaterThan(23.8 * 3600);
    // Voyager 2 travels deeply south of the ecliptic while Voyager 1 climbs north
    expect(snap1.dirY).toBeGreaterThan(0.5);
    expect(snap2.dirY).toBeLessThan(-0.7);
    // Both spacecraft sit visibly beyond the 80-unit Solar System heliopause shell
    expect(snap1.sceneRadius).toBeGreaterThan(80);
    expect(snap2.sceneRadius).toBeGreaterThan(80);
  });

  it('propagates Voyager 1 outward monotonically across epochs and maps heliopause cleanly', () => {
    const v1 = VOYAGER_MISSIONS[0];
    const snap2012 = computeVoyagerSnapshot(v1, new Date('2012-08-25T00:00:00Z'));
    const snap2026 = computeVoyagerSnapshot(v1, new Date('2026-12-06T00:00:00Z'));
    const snap2030 = computeVoyagerSnapshot(v1, new Date('2030-12-06T00:00:00Z'));

    expect(snap2012.sunDistanceAU).toBeLessThan(snap2026.sunDistanceAU);
    expect(snap2026.sunDistanceAU).toBeLessThan(snap2030.sunDistanceAU);
    expect(snap2030.beyondOneLightDay).toBe(true);
    expect(mapVoyagerAuToSceneRadius(90, 72, 80)).toBeCloseTo(72, 3);
    expect(mapVoyagerAuToSceneRadius(122, 72, 80)).toBeCloseTo(80, 3);

    const sampled = sampleVoyagerTrajectoryPoints(snap2026, 72, 80);
    expect(sampled.historyPoints.length).toBe(43);
    expect(sampled.futurePoints.length).toBe(2);
  });
});

describe('Public-Domain Black Holes Catalog & Relativistic Physics', () => {
  it('computes exact Schwarzschild radius r_s = 2GM/c^2 across stellar and SMBH scales', () => {
    expect(computeSchwarzschildRadiusKm(1)).toBeCloseTo(SCHWARZSCHILD_KM_PER_SOLAR_MASS, 5);
    // Sagittarius A* (~4.3M M☉) -> ~12.7M km
    const sgrA = computeSchwarzschildRadiusKm(4_300_000);
    expect(sgrA).toBeGreaterThan(12_500_000);
    expect(sgrA).toBeLessThan(12_900_000);
    expect(formatSchwarzschildRadius(sgrA)).toMatch(/M km$/);
    // M87* (~6.5B M☉) -> ~128 AU (larger than Solar System heliopause!)
    const m87 = computeSchwarzschildRadiusKm(6_500_000_000);
    expect(formatSchwarzschildRadius(m87)).toMatch(/AU$/);
  });

  it('includes latest ESA Gaia DR4 dormant black holes and valid Milky Way / extragalactic links', () => {
    const ids = new Set(BLACK_HOLES_CATALOG.map((bh) => bh.id));
    expect(ids.has('bh-gaia-bh21')).toBe(true);
    expect(ids.has('bh-gaia-bh15')).toBe(true);
    expect(ids.has('bh-gaia-bh1')).toBe(true);
    expect(ids.has('bh-gaia-bh3')).toBe(true);
    expect(ids.has('bh-cygnus-x1')).toBe(true);
    expect(ids.has('bh-sgr-a')).toBe(true);
    expect(ids.has('bh-m87')).toBe(true);

    // Every Milky Way BH has finite scene coordinates and public-domain source attribution
    for (const bh of MILKY_WAY_BLACK_HOLES) {
      const pos = getMilkyWayBlackHoleScenePosition(bh);
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
      expect(Number.isFinite(pos.z)).toBe(true);
      expect(bh.publicDomainSource.length).toBeGreaterThan(8);
    }

    // Heliocentric Galactic center (l=0, b=0, d=26996 ly) maps cleanly to Galactocentric (0, ~0.065, 0)
    const gc = heliocentricGalacticToGalactocentricKly(0, 0, SOLAR_GALACTOCENTRIC_RADIUS_KLY * 1000);
    expect(gc.galX_kly).toBeCloseTo(0, 3);
    expect(gc.galZ_kly).toBeCloseTo(0, 3);

    // Every extragalactic SMBH links to a real galaxy in NEIGHBOR_GALAXIES_CATALOG
    const galaxyIds = new Set(NEIGHBOR_GALAXIES_CATALOG.map((g) => g.id));
    for (const bh of EXTRAGALACTIC_BLACK_HOLES) {
      expect(bh.hostGalaxyId && galaxyIds.has(bh.hostGalaxyId)).toBe(true);
    }
  });
});
