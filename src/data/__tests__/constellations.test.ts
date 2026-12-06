import { describe, expect, it } from 'vitest';
import {
  CONSTELLATION_CATALOG,
  CONSTELLATION_LABELS,
  CONSTELLATION_NAMED_STARS,
  computeConstellationLabelDir,
  resolveConstellationStarDir,
} from '../constellations';
import { equatorialDegToSceneDir } from '../celestialCoordinates';

function dot(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number }
): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

describe('full-sky constellation catalog & geometry', () => {
  it('includes 12 ecliptic zodiac constellations and 14 major sky constellations with unique IDs', () => {
    expect(CONSTELLATION_CATALOG).toHaveLength(26);
    expect(CONSTELLATION_LABELS).toHaveLength(26);

    const eclipticCount = CONSTELLATION_CATALOG.filter((c) => c.region === 'ecliptic').length;
    const majorSkyCount = CONSTELLATION_CATALOG.filter((c) => c.region !== 'ecliptic').length;
    expect(eclipticCount).toBe(12);
    expect(majorSkyCount).toBe(14);

    const uniqueIds = new Set(CONSTELLATION_CATALOG.map((c) => c.id));
    expect(uniqueIds.size).toBe(CONSTELLATION_CATALOG.length);
  });

  it('has valid star segment indices, unit-length directions, and safe label centroids for every constellation', () => {
    for (const c of CONSTELLATION_CATALOG) {
      expect(c.stars.length).toBeGreaterThanOrEqual(4);
      expect(c.segments.length).toBeGreaterThanOrEqual(2);

      const starDirs = c.stars.map((s) => resolveConstellationStarDir(s));
      for (const d of starDirs) {
        expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 5);
      }

      for (const [a, b] of c.segments) {
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThan(c.stars.length);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThan(c.stars.length);
        expect(a).not.toBe(b);
      }

      const labelDir = computeConstellationLabelDir(starDirs);
      expect(Number.isFinite(labelDir.x)).toBe(true);
      expect(Number.isFinite(labelDir.y)).toBe(true);
      expect(Number.isFinite(labelDir.z)).toBe(true);
      expect(Math.hypot(labelDir.x, labelDir.y, labelDir.z)).toBeCloseTo(1, 5);
    }
  });

  it('aligns key astronomical landmarks with the J2000 equatorial frame', () => {
    // Polaris in Ursa Minor sits within 1 degree of the North Celestial Pole (Dec +90°)
    const ursaMinor = CONSTELLATION_CATALOG.find((c) => c.id === 'ursa-minor');
    expect(ursaMinor).toBeDefined();
    const polaris = ursaMinor!.stars.find((s) => s.name === 'Polaris');
    expect(polaris).toBeDefined();
    const polarisDir = resolveConstellationStarDir(polaris!);
    const ncpDir = equatorialDegToSceneDir(0, 90);
    const polarisOffsetDeg = (Math.acos(Math.min(1, dot(polarisDir, ncpDir))) * 180) / Math.PI;
    expect(polarisOffsetDeg).toBeLessThan(1.0);

    // Crux (Southern Cross) sits deep in the southern celestial hemisphere (< 35° from SCP)
    const crux = CONSTELLATION_CATALOG.find((c) => c.id === 'crux');
    expect(crux).toBeDefined();
    const acrux = crux!.stars.find((s) => s.name === 'Acrux');
    expect(acrux).toBeDefined();
    const acruxDir = resolveConstellationStarDir(acrux!);
    const scpDir = equatorialDegToSceneDir(0, -90);
    const acruxFromScpDeg = (Math.acos(Math.min(1, dot(acruxDir, scpDir))) * 180) / Math.PI;
    expect(acruxFromScpDeg).toBeLessThan(30);

    // Orion's Belt (Mintaka/Alnilam/Alnitak) straddles the Celestial Equator (within 3° of Dec 0°)
    const orion = CONSTELLATION_CATALOG.find((c) => c.id === 'orion');
    expect(orion).toBeDefined();
    const alnilam = orion!.stars.find((s) => s.name === 'Alnilam');
    expect(alnilam).toBeDefined();
    expect(Math.abs(alnilam!.decDeg ?? 99)).toBeLessThan(2);

    // Sirius is the brightest star in the catalog (apparent magnitude ~ -1.46)
    const brightest = [...CONSTELLATION_NAMED_STARS].sort((a, b) => a.mag - b.mag)[0];
    expect(brightest.name).toBe('Sirius');
    expect(brightest.mag).toBeLessThan(-1);
  });

  it('produces unique IDs for all named landmark stars', () => {
    expect(CONSTELLATION_NAMED_STARS.length).toBeGreaterThanOrEqual(40);
    const ids = new Set(CONSTELLATION_NAMED_STARS.map((s) => s.id));
    expect(ids.size).toBe(CONSTELLATION_NAMED_STARS.length);
  });
});
