import * as THREE from 'three';
import { CelestialBodyData, MoonSpec } from '../data/systems';

export interface BuiltPlanetRotationOverlay {
  sunLockedGroup: THREE.Group;
  spinFrameGroup: THREE.Group;
  update: (
    planetWorldX: number,
    planetWorldY: number,
    planetWorldZ: number,
    spinAngleRad: number,
    visible: boolean
  ) => void;
}

export interface BuiltMoonRotationOverlay {
  terminatorGroup: THREE.Group;
  meridianTick: THREE.Line;
  update: (
    moonWorldX: number,
    moonWorldY: number,
    moonWorldZ: number,
    parentWorldQuatInv: THREE.Quaternion,
    visible: boolean
  ) => void;
}

const _dirToStar = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _worldQuat = new THREE.Quaternion();

/**
 * Computes exact sidereal rotation angle (radians) at simulation epoch `simDays`
 * from the body's sidereal rotation period in hours.
 * Positive periods spin prograde (CCW from North Pole); negative periods spin retrograde.
 */
export function computeSiderealRotationRad(
  simDays: number,
  rotationPeriodHours: number
): number {
  if (!Number.isFinite(rotationPeriodHours) || Math.abs(rotationPeriodHours) < 1e-4) {
    return 0;
  }
  const cycles = (simDays * 24) / rotationPeriodHours;
  const frac = cycles - Math.floor(cycles);
  return frac * Math.PI * 2;
}

/**
 * Returns the moon's sidereal rotation period in hours (defaulting to 1:1 synchronous
 * tidal lock with its orbital period when no override is supplied).
 */
export function getMoonSiderealRotationHours(moon: MoonSpec): number {
  if (
    typeof moon.rotationPeriodHours === 'number' &&
    Number.isFinite(moon.rotationPeriodHours) &&
    Math.abs(moon.rotationPeriodHours) > 1e-4
  ) {
    return moon.rotationPeriodHours;
  }
  return moon.orbitalPeriodDays * 24;
}

/**
 * Computes local Y rotation of a moon mesh inside its orbital pivot (`mPivot`)
 * so that its world-space spin matches its sidereal rotation period.
 * For 1:1 tidally locked moons (`siderealHours === orbitalPeriodDays * 24`),
 * local rotation remains 0 so the same near-side hemisphere faces the parent planet.
 */
export function computeMoonLocalRotationRad(
  simDays: number,
  moon: MoonSpec
): number {
  const siderealHours = getMoonSiderealRotationHours(moon);
  const orbDays = moon.orbitalPeriodDays;
  if (!Number.isFinite(orbDays) || Math.abs(orbDays) < 1e-5) {
    return computeSiderealRotationRad(simDays, siderealHours);
  }
  const siderealCycles = (simDays * 24) / siderealHours;
  const orbitalCycles = simDays / orbDays;
  const deltaCycles = siderealCycles - orbitalCycles;
  const frac = deltaCycles - Math.floor(deltaCycles);
  return frac * Math.PI * 2;
}

/**
 * Builds the 3D Day/Night Terminator & Sidereal Spin Frame overlay for a planet:
 * - `sunLockedGroup`: attaches to `planet.root` (orients +Z toward host star for exact day/night terminator, nightside hemisphere veil & subsolar noon beacon).
 * - `spinFrameGroup`: attaches to `planet.tiltGroup` (tilts with `axialTiltDeg` and rotates with `surfaceMesh.rotation.y`, showing spin axis, prograde/retrograde polar curl, 24h equator ticks & 0° prime meridian).
 */
export function buildPlanetRotationOverlay(
  body: CelestialBodyData
): BuiltPlanetRotationOverlay {
  const R = body.visualRadius;
  const isRetrograde = body.rotationPeriodHours < 0;

  // --- 1. Sun-Locked Day/Night Terminator Group ---
  const sunLockedGroup = new THREE.Group();
  sunLockedGroup.name = `rotation-terminator-${body.id}`;
  sunLockedGroup.visible = false;

  // Glowing terminator ring in XY plane (z = 0, perpendicular to +Z sunlight vector)
  const termRingGeo = new THREE.TorusGeometry(
    R * 1.072,
    Math.max(0.014, R * 0.013),
    8,
    72
  );
  const termRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const termRing = new THREE.Mesh(termRingGeo, termRingMat);
  sunLockedGroup.add(termRing);

  // Subtle inner amber twilight fringe ring just inside terminator
  const twilightGeo = new THREE.RingGeometry(R * 1.052, R * 1.07, 64);
  const twilightMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const twilightRing = new THREE.Mesh(twilightGeo, twilightMat);
  sunLockedGroup.add(twilightRing);

  // Nightside hemisphere shading dome (-Z hemisphere away from star)
  // SphereGeometry theta [0..PI/2] sits in +Y; rotating X by -PI/2 maps +Y -> -Z (anti-solar).
  const nightCapGeo = new THREE.SphereGeometry(
    R * 1.046,
    32,
    18,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5
  );
  nightCapGeo.rotateX(-Math.PI / 2);
  const nightCapMat = new THREE.MeshBasicMaterial({
    color: 0x04081a,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const nightCap = new THREE.Mesh(nightCapGeo, nightCapMat);
  sunLockedGroup.add(nightCap);

  // Subsolar Noon beacon (+Z facing star)
  const noonMarker = new THREE.Mesh(
    new THREE.OctahedronGeometry(Math.max(0.04, R * 0.055), 0),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.95,
    })
  );
  noonMarker.position.set(0, 0, R * 1.13);
  sunLockedGroup.add(noonMarker);

  const noonRayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, R * 1.05),
    new THREE.Vector3(0, 0, R * 1.24),
  ]);
  const noonRay = new THREE.Line(
    noonRayGeo,
    new THREE.LineBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    })
  );
  sunLockedGroup.add(noonRay);

  // --- 2. Tilted Body-Fixed Spin Frame Group ---
  const spinFrameGroup = new THREE.Group();
  spinFrameGroup.name = `rotation-spinframe-${body.id}`;
  spinFrameGroup.visible = false;

  const spinColor = isRetrograde ? 0xfb923c : 0x22d3ee;

  // Polar rotation axis line
  const axisGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -R * 1.42, 0),
    new THREE.Vector3(0, R * 1.42, 0),
  ]);
  const axisLine = new THREE.Line(
    axisGeo,
    new THREE.LineBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(axisLine);

  // North pole marker bead
  const northDot = new THREE.Mesh(
    new THREE.SphereGeometry(Math.max(0.035, R * 0.045), 10, 10),
    new THREE.MeshBasicMaterial({ color: spinColor })
  );
  northDot.position.set(0, R * 1.42, 0);
  spinFrameGroup.add(northDot);

  // Polar prograde (CCW) / retrograde (CW) directional spin curl arc at North Pole
  const curlRadius = R * 0.34;
  const curlY = R * 1.28;
  const curlPts: THREE.Vector3[] = [];
  const curlSegs = 28;
  const dirSign = isRetrograde ? -1 : 1;
  const arcSpan = Math.PI * 1.45;
  for (let i = 0; i <= curlSegs; i++) {
    const a = (i / curlSegs) * arcSpan * dirSign;
    curlPts.push(new THREE.Vector3(Math.cos(a) * curlRadius, curlY, Math.sin(-a) * curlRadius));
  }
  const curlLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(curlPts),
    new THREE.LineBasicMaterial({
      color: spinColor,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(curlLine);

  // Arrowhead cone at tip of polar spin curl pointing along motion direction
  const endAngle = arcSpan * dirSign;
  const tipX = Math.cos(endAngle) * curlRadius;
  const tipZ = Math.sin(-endAngle) * curlRadius;
  const tangentX = -Math.sin(endAngle) * dirSign;
  const tangentZ = -Math.cos(endAngle) * dirSign;
  const arrowCone = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(0.03, R * 0.045), Math.max(0.07, R * 0.11), 8),
    new THREE.MeshBasicMaterial({ color: spinColor })
  );
  arrowCone.position.set(tipX, curlY, tipZ);
  _dirToStar.set(tangentX, 0, tangentZ).normalize();
  arrowCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _dirToStar);
  spinFrameGroup.add(arrowCone);

  // Equatorial ring + 24 hourly (15-deg) longitude ticks
  const eqPts: THREE.Vector3[] = [];
  const eqSegs = 64;
  const eqR = R * 1.095;
  for (let i = 0; i < eqSegs; i++) {
    const a = (i / eqSegs) * Math.PI * 2;
    eqPts.push(new THREE.Vector3(Math.cos(a) * eqR, 0, Math.sin(a) * eqR));
  }
  const eqLoop = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(eqPts),
    new THREE.LineBasicMaterial({
      color: spinColor,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(eqLoop);

  // 24 hourly tick segments around equator
  const tickVerts = new Float32Array(24 * 2 * 3);
  for (let h = 0; h < 24; h++) {
    const a = (h / 24) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const isMajor = h % 6 === 0;
    const r0 = eqR;
    const r1 = eqR * (isMajor ? 1.075 : 1.035);
    const idx = h * 6;
    tickVerts[idx] = ca * r0;
    tickVerts[idx + 1] = 0;
    tickVerts[idx + 2] = sa * r0;
    tickVerts[idx + 3] = ca * r1;
    tickVerts[idx + 4] = 0;
    tickVerts[idx + 5] = sa * r1;
  }
  const eqTicksGeo = new THREE.BufferGeometry();
  eqTicksGeo.setAttribute('position', new THREE.BufferAttribute(tickVerts, 3));
  const eqTicks = new THREE.LineSegments(
    eqTicksGeo,
    new THREE.LineBasicMaterial({
      color: spinColor,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(eqTicks);

  // 0° Prime Meridian arc (runs along +X meridian from South Pole -> Equator -> North Pole)
  const pmPts: THREE.Vector3[] = [];
  const pmSegs = 32;
  const pmR = R * 1.062;
  for (let i = 0; i <= pmSegs; i++) {
    const lat = -Math.PI * 0.5 + (i / pmSegs) * Math.PI;
    pmPts.push(new THREE.Vector3(Math.cos(lat) * pmR, Math.sin(lat) * pmR, 0));
  }
  const primeMeridian = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pmPts),
    new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  spinFrameGroup.add(primeMeridian);

  const update = (
    planetWorldX: number,
    planetWorldY: number,
    planetWorldZ: number,
    spinAngleRad: number,
    visible: boolean
  ) => {
    sunLockedGroup.visible = visible;
    spinFrameGroup.visible = visible;
    if (!visible) return;

    // Orient sunLockedGroup so +Z points directly toward the host star at origin (0,0,0)
    const len = Math.hypot(planetWorldX, planetWorldY, planetWorldZ);
    if (len > 0.001) {
      _dirToStar.set(-planetWorldX / len, -planetWorldY / len, -planetWorldZ / len);
      sunLockedGroup.quaternion.setFromUnitVectors(_zAxis, _dirToStar);
    }
    spinFrameGroup.rotation.y = spinAngleRad;
  };

  return {
    sunLockedGroup,
    spinFrameGroup,
    update,
  };
}

/**
 * Builds a lightweight Day/Night Terminator ring + Near-Side/Prime Meridian indicator
 * for moons so tidal locking and lunar day/night cycles are clear in 3D.
 */
export function buildMoonRotationOverlay(moon: MoonSpec): BuiltMoonRotationOverlay {
  const mR = moon.radiusScene;
  const terminatorGroup = new THREE.Group();
  terminatorGroup.name = `moon-terminator-${moon.id}`;
  terminatorGroup.visible = false;

  const ringGeo = new THREE.RingGeometry(mR * 1.16, mR * 1.28, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  terminatorGroup.add(new THREE.Mesh(ringGeo, ringMat));

  const nightCapGeo = new THREE.SphereGeometry(
    mR * 1.07,
    20,
    12,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.5
  );
  nightCapGeo.rotateX(-Math.PI / 2);
  const nightCapMat = new THREE.MeshBasicMaterial({
    color: 0x04081a,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  terminatorGroup.add(new THREE.Mesh(nightCapGeo, nightCapMat));

  // Sub-planetary / Prime-Meridian marker on moon surface showing tidal lock facing parent planet (-X in mPivot)
  const pmPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const lat = -Math.PI * 0.5 + (i / 16) * Math.PI;
    pmPts.push(new THREE.Vector3(-Math.cos(lat) * mR * 1.11, Math.sin(lat) * mR * 1.11, 0));
  }
  const meridianTick = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pmPts),
    new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  meridianTick.visible = false;

  const update = (
    moonWorldX: number,
    moonWorldY: number,
    moonWorldZ: number,
    parentWorldQuatInv: THREE.Quaternion,
    visible: boolean
  ) => {
    terminatorGroup.visible = visible;
    meridianTick.visible = visible;
    if (!visible) return;

    const len = Math.hypot(moonWorldX, moonWorldY, moonWorldZ);
    if (len > 0.001) {
      _dirToStar.set(-moonWorldX / len, -moonWorldY / len, -moonWorldZ / len);
      _worldQuat.setFromUnitVectors(_zAxis, _dirToStar);
      // Transform world orientation into mMesh/mPivot local space
      terminatorGroup.quaternion.copy(parentWorldQuatInv).multiply(_worldQuat);
    }
  };

  return {
    terminatorGroup,
    meridianTick,
    update,
  };
}
