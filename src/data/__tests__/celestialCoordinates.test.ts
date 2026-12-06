import { describe, expect, it } from 'vitest';
import {
  CELESTIAL_SPHERE_MARKERS,
  GALACTIC_TO_ECLIPTIC_TILT_DEG,
  J2000_OBLIQUITY_DEG,
  eclipticDegToSceneDir,
  equatorialDegToEclipticDeg,
  equatorialDegToSceneDir,
  formatDecDeg,
  formatRaHours,
  galacticDegToEquatorialDeg,
  galacticDegToSceneDir,
} from '../celestialCoordinates';

const RAD_TO_DEG = 180 / Math.PI;

function vecLen(v: { x: number; y: number; z: number }): number {
  return Math.hypot(v.x, v.y, v.z);
}

describe('J2000 celestial sphere coordinate conversions', () => {
  it('maps Vernal Equinox, Solstices, and Autumnal Equinox to the Ecliptic XZ plane', () => {
    const vernal = equatorialDegToSceneDir(0, 0);
    expect(vernal.x).toBeCloseTo(1, 6);
    expect(vernal.y).toBeCloseTo(0, 6);
    expect(vernal.z).toBeCloseTo(0, 6);

    const summerSolstice = equatorialDegToSceneDir(90, J2000_OBLIQUITY_DEG);
    expect(summerSolstice.x).toBeCloseTo(0, 5);
    expect(summerSolstice.y).toBeCloseTo(0, 5);
    expect(summerSolstice.z).toBeCloseTo(1, 5);

    const autumnal = equatorialDegToSceneDir(180, 0);
    expect(autumnal.x).toBeCloseTo(-1, 6);
    expect(autumnal.y).toBeCloseTo(0, 6);
    expect(autumnal.z).toBeCloseTo(0, 6);

    const winterSolstice = equatorialDegToSceneDir(270, -J2000_OBLIQUITY_DEG);
    expect(winterSolstice.x).toBeCloseTo(0, 5);
    expect(winterSolstice.y).toBeCloseTo(0, 5);
    expect(winterSolstice.z).toBeCloseTo(-1, 5);
  });

  it('tilts the North Celestial Pole by the exact J2000 obliquity (23.44°) from the North Ecliptic Pole', () => {
    const ncp = equatorialDegToSceneDir(0, 90);
    expect(vecLen(ncp)).toBeCloseTo(1, 6);
    const angleFromNepDeg = Math.acos(ncp.y) * RAD_TO_DEG;
    expect(angleFromNepDeg).toBeCloseTo(J2000_OBLIQUITY_DEG, 4);

    const eclNcp = equatorialDegToEclipticDeg(0, 90);
    expect(eclNcp.latDeg).toBeCloseTo(90 - J2000_OBLIQUITY_DEG, 3);
    expect(eclNcp.lonDeg).toBeCloseTo(90, 3);
  });

  it('matches eclipticDegToSceneDir with zodiacConstellations Y-up convention', () => {
    const nep = eclipticDegToSceneDir(0, 90);
    expect(nep.x).toBeCloseTo(0, 6);
    expect(nep.y).toBeCloseTo(1, 6);
    expect(nep.z).toBeCloseTo(0, 6);

    const lon90 = eclipticDegToSceneDir(90, 0);
    expect(lon90.x).toBeCloseTo(0, 6);
    expect(lon90.y).toBeCloseTo(0, 6);
    expect(lon90.z).toBeCloseTo(1, 6);
  });

  it('places the Galactic Center (Sgr A*, l=0°, b=0°) at J2000 RA ≈ 266.4°, Dec ≈ −28.9°', () => {
    const gcEq = galacticDegToEquatorialDeg(0, 0);
    expect(gcEq.raDeg).toBeCloseTo(266.405, 1);
    expect(gcEq.decDeg).toBeCloseTo(-28.936, 1);

    const gcDir = galacticDegToSceneDir(0, 0);
    expect(vecLen(gcDir)).toBeCloseTo(1, 6);
  });

  it('tilts the Milky Way Galactic Plane by ~60.19° relative to the Solar System Ecliptic', () => {
    const ngp = galacticDegToSceneDir(0, 90);
    const sgp = galacticDegToSceneDir(0, -90);
    expect(vecLen(ngp)).toBeCloseTo(1, 6);
    expect(ngp.x).toBeCloseTo(-sgp.x, 6);
    expect(ngp.y).toBeCloseTo(-sgp.y, 6);
    expect(ngp.z).toBeCloseTo(-sgp.z, 6);

    const tiltDeg = Math.acos(ngp.y) * RAD_TO_DEG;
    expect(tiltDeg).toBeCloseTo(GALACTIC_TO_ECLIPTIC_TILT_DEG, 1);
  });

  it('provides normalized unit vectors for all celestial sphere RA/Dec and Galactic markers', () => {
    const raAndEquinox = CELESTIAL_SPHERE_MARKERS.filter(
      (m) => m.kind === 'ra' || m.kind === 'equinox'
    );
    const decMarkers = CELESTIAL_SPHERE_MARKERS.filter((m) => m.kind === 'dec');
    const poleMarkers = CELESTIAL_SPHERE_MARKERS.filter((m) => m.kind === 'pole');
    const galacticMarkers = CELESTIAL_SPHERE_MARKERS.filter((m) => m.kind === 'galactic');

    expect(raAndEquinox).toHaveLength(12);
    expect(decMarkers).toHaveLength(8);
    expect(poleMarkers).toHaveLength(2);
    expect(galacticMarkers.length).toBeGreaterThanOrEqual(5);

    const ids = new Set<string>();
    for (const marker of CELESTIAL_SPHERE_MARKERS) {
      expect(ids.has(marker.id)).toBe(false);
      ids.add(marker.id);
      expect(vecLen(marker.dir)).toBeCloseTo(1, 5);
    }
  });

  it('formats RA hours and signed Declination degrees cleanly', () => {
    expect(formatRaHours(0)).toBe('0h');
    expect(formatRaHours(90)).toBe('6h');
    expect(formatRaHours(266.405, true)).toBe('17h46m');
    expect(formatDecDeg(30)).toBe('+30°');
    expect(formatDecDeg(0)).toBe('0°');
    expect(formatDecDeg(-60)).toBe('−60°');
  });
});
