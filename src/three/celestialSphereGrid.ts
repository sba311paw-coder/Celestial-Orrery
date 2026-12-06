import * as THREE from 'three';
import {
  CELESTIAL_SPHERE_MARKERS,
  type CelestialSphereMarkerMeta,
  type Vec3Dir,
  eclipticDegToSceneDir,
  equatorialDegToSceneDir,
  galacticDegToSceneDir,
} from '../data/celestialCoordinates';

/**
 * Radius of the celestial coordinate sphere in scene units.
 * Anchored on the camera position (just like `zodiacConstellations.ts` at 330)
 * so parallax is eliminated while nesting cleanly inside constellation lines.
 */
export const CELESTIAL_SPHERE_RADIUS = 322;

export interface CelestialSphereGridOverlay {
  root: THREE.Group;
  markers: readonly CelestialSphereMarkerMeta[];
  dispose: () => void;
}

function pushSegment(positions: number[], a: Vec3Dir, b: Vec3Dir, radius: number): void {
  positions.push(a.x * radius, a.y * radius, a.z * radius, b.x * radius, b.y * radius, b.z * radius);
}

function pushCirclePolyline(
  positions: number[],
  sampleDir: (t: number) => Vec3Dir,
  segments: number,
  radius: number,
  closed = true
): void {
  const stepCount = closed ? segments : segments;
  for (let i = 0; i < stepCount; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    pushSegment(positions, sampleDir(t0), sampleDir(t1), radius);
  }
}

/**
 * Push a small tangent-plane reticle (crosshair or diamond) onto the sky sphere
 * at a given unit direction `center`.
 */
function pushSphereDiamondReticle(
  positions: number[],
  center: Vec3Dir,
  angularRadiusRad: number,
  radius: number,
  includeCrosshair = false
): void {
  const n = new THREE.Vector3(center.x, center.y, center.z).normalize();
  const refUp = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(refUp, n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();

  const cosR = Math.cos(angularRadiusRad);
  const sinR = Math.sin(angularRadiusRad);

  const corner = (du: number, dv: number): Vec3Dir => {
    const vec = new THREE.Vector3()
      .copy(n)
      .multiplyScalar(cosR)
      .addScaledVector(u, du * sinR)
      .addScaledVector(v, dv * sinR)
      .normalize();
    return { x: vec.x, y: vec.y, z: vec.z };
  };

  const p0 = corner(1, 0);
  const p1 = corner(0, 1);
  const p2 = corner(-1, 0);
  const p3 = corner(0, -1);

  pushSegment(positions, p0, p1, radius);
  pushSegment(positions, p1, p2, radius);
  pushSegment(positions, p2, p3, radius);
  pushSegment(positions, p3, p0, radius);

  if (includeCrosshair) {
    const inner = angularRadiusRad * 0.45;
    const outer = angularRadiusRad * 1.45;
    const pt = (ang: number, du: number, dv: number): Vec3Dir => {
      const vec = new THREE.Vector3()
        .copy(n)
        .multiplyScalar(Math.cos(ang))
        .addScaledVector(u, du * Math.sin(ang))
        .addScaledVector(v, dv * Math.sin(ang))
        .normalize();
      return { x: vec.x, y: vec.y, z: vec.z };
    };
    pushSegment(positions, pt(inner, 1, 0), pt(outer, 1, 0), radius);
    pushSegment(positions, pt(inner, -1, 0), pt(outer, -1, 0), radius);
    pushSegment(positions, pt(inner, 0, 1), pt(outer, 0, 1), radius);
    pushSegment(positions, pt(inner, 0, -1), pt(outer, 0, -1), radius);
  }
}

/**
 * Push a dashed line chord connecting two antipodal points on the sky sphere
 * (e.g., NCP <-> SCP or NGP <-> SGP axis lines).
 */
function pushDashedAxis(
  positions: number[],
  northDir: Vec3Dir,
  radius: number,
  dashCount = 26
): void {
  const southDir: Vec3Dir = { x: -northDir.x, y: -northDir.y, z: -northDir.z };
  for (let i = 0; i < dashCount; i++) {
    const t0 = i / dashCount;
    const t1 = (i + 0.45) / dashCount;
    const lerp = (t: number): Vec3Dir => ({
      x: (southDir.x + (northDir.x - southDir.x) * t) * radius,
      y: (southDir.y + (northDir.y - southDir.y) * t) * radius,
      z: (southDir.z + (northDir.z - southDir.z) * t) * radius,
    });
    const a = lerp(t0);
    const b = lerp(t1);
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
}

function makeLineSegments(
  positions: number[],
  colorHex: number,
  opacity: number,
  renderOrder: number
): THREE.LineSegments {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(geom, mat);
  lines.renderOrder = renderOrder;
  lines.frustumCulled = false;
  return lines;
}

/**
 * Build the 3D Celestial Sphere grid overlay combining:
 *  - Equatorial J2000 graticule (RA meridians every 2h, Dec parallels every 30°,
 *    emphasized Celestial Equator at Dec 0°, and NCP/SCP polar axis)
 *  - Galactic J2000 reference plane (b = 0° equator tilted 60.2° to the Ecliptic,
 *    subtle b = ±10° Milky Way band, 30° galactic longitude ticks, Galactic Center
 *    Sgr A* beacon, and NGP/SGP polar axis)
 *  - Ecliptic plane reference ring (beta = 0°) with Vernal Equinox node marker
 */
export function buildCelestialSphereGridOverlay(
  radius = CELESTIAL_SPHERE_RADIUS
): CelestialSphereGridOverlay {
  const root = new THREE.Group();
  root.name = 'celestial-sphere-grid-overlay';
  root.visible = false;

  // 1. Secondary Equatorial graticule (non-cardinal RA meridians + Dec ±30°, ±60°)
  const secondaryEqPos: number[] = [];
  for (let hour = 0; hour < 24; hour += 2) {
    const isPrimaryColure = hour % 6 === 0;
    if (isPrimaryColure) continue;
    const raDeg = hour * 15;
    pushCirclePolyline(
      secondaryEqPos,
      (t) => equatorialDegToSceneDir(raDeg, -78 + t * 156),
      32,
      radius,
      false
    );
  }
  for (const decDeg of [-60, -30, 30, 60]) {
    pushCirclePolyline(
      secondaryEqPos,
      (t) => equatorialDegToSceneDir(t * 360, decDeg),
      96,
      radius,
      true
    );
  }
  root.add(makeLineSegments(secondaryEqPos, 0x38bdf8, 0.14, -4));

  // 2. Primary Equatorial colures (0h, 6h, 12h, 18h) + NCP/SCP axis + polar reticles
  const primaryEqPos: number[] = [];
  for (const hour of [0, 6, 12, 18]) {
    const raDeg = hour * 15;
    pushCirclePolyline(
      primaryEqPos,
      (t) => equatorialDegToSceneDir(raDeg, -90 + t * 180),
      44,
      radius,
      false
    );
  }
  const ncpDir = equatorialDegToSceneDir(0, 90);
  const scpDir = equatorialDegToSceneDir(0, -90);
  pushDashedAxis(primaryEqPos, ncpDir, radius * 0.995, 24);
  pushSphereDiamondReticle(primaryEqPos, ncpDir, 0.022, radius, true);
  pushSphereDiamondReticle(primaryEqPos, scpDir, 0.018, radius, false);
  root.add(makeLineSegments(primaryEqPos, 0x7dd3fc, 0.26, -3));

  // 3. Emphasized Celestial Equator (Dec = 0°) + hourly tick marks
  const celestialEqPos: number[] = [];
  pushCirclePolyline(
    celestialEqPos,
    (t) => equatorialDegToSceneDir(t * 360, 0),
    144,
    radius,
    true
  );
  for (let hour = 0; hour < 24; hour++) {
    const raDeg = hour * 15;
    const tickHalfDeg = hour % 6 === 0 ? 2.6 : hour % 2 === 0 ? 1.6 : 0.9;
    pushSegment(
      celestialEqPos,
      equatorialDegToSceneDir(raDeg, -tickHalfDeg),
      equatorialDegToSceneDir(raDeg, tickHalfDeg),
      radius
    );
  }
  root.add(makeLineSegments(celestialEqPos, 0x38bdf8, 0.52, -2));

  // 4. Galactic Plane (b = 0°), 30° longitude ticks, Galactic Center Sgr A* & Apex reticles
  const galacticMainPos: number[] = [];
  pushCirclePolyline(
    galacticMainPos,
    (t) => galacticDegToSceneDir(t * 360, 0),
    144,
    radius * 0.996,
    true
  );
  for (let lDeg = 0; lDeg < 360; lDeg += 15) {
    const tickHalfDeg = lDeg % 90 === 0 ? 3.2 : lDeg % 30 === 0 ? 1.9 : 1.0;
    pushSegment(
      galacticMainPos,
      galacticDegToSceneDir(lDeg, -tickHalfDeg),
      galacticDegToSceneDir(lDeg, tickHalfDeg),
      radius * 0.996
    );
  }
  // Galactic Center (Sgr A*, l=0° b=0°) crosshair + diamond beacon
  const galCenterDir = galacticDegToSceneDir(0, 0);
  pushSphereDiamondReticle(galacticMainPos, galCenterDir, 0.028, radius * 0.994, true);
  // Solar Orbit Direction (l=90° b=0°) diamond marker
  const galApexDir = galacticDegToSceneDir(90, 0);
  pushSphereDiamondReticle(galacticMainPos, galApexDir, 0.02, radius * 0.994, false);
  // NGP & SGP polar reticles
  const ngpDir = galacticDegToSceneDir(0, 90);
  const sgpDir = galacticDegToSceneDir(0, -90);
  pushSphereDiamondReticle(galacticMainPos, ngpDir, 0.022, radius * 0.994, true);
  pushSphereDiamondReticle(galacticMainPos, sgpDir, 0.018, radius * 0.994, false);
  root.add(makeLineSegments(galacticMainPos, 0xf59e0b, 0.58, -2));

  // 5. Subtle Galactic disk latitude band (b = ±10°) + Galactic polar axis (NGP <-> SGP)
  const galacticBandPos: number[] = [];
  for (const bDeg of [-10, 10]) {
    pushCirclePolyline(
      galacticBandPos,
      (t) => galacticDegToSceneDir(t * 360, bDeg),
      120,
      radius * 0.996,
      true
    );
  }
  pushDashedAxis(galacticBandPos, ngpDir, radius * 0.992, 26);
  root.add(makeLineSegments(galacticBandPos, 0xfbbf24, 0.18, -3));

  // 6. Ecliptic Plane reference ring (beta = 0°) + Vernal Equinox (0h Aries) node marker
  const eclipticPos: number[] = [];
  pushCirclePolyline(
    eclipticPos,
    (t) => eclipticDegToSceneDir(t * 360, 0),
    144,
    radius * 0.998,
    true
  );
  for (let lon = 0; lon < 360; lon += 30) {
    const tickHalfDeg = lon % 90 === 0 ? 2.2 : 1.1;
    pushSegment(
      eclipticPos,
      eclipticDegToSceneDir(lon, -tickHalfDeg),
      eclipticDegToSceneDir(lon, tickHalfDeg),
      radius * 0.998
    );
  }
  const vernalEquinoxDir = eclipticDegToSceneDir(0, 0);
  pushSphereDiamondReticle(eclipticPos, vernalEquinoxDir, 0.024, radius * 0.996, true);
  root.add(makeLineSegments(eclipticPos, 0x2dd4bf, 0.34, -2));

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.LineSegments || obj instanceof THREE.Line || obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    root,
    markers: CELESTIAL_SPHERE_MARKERS,
    dispose,
  };
}
