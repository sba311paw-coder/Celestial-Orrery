import * as THREE from 'three';
import {
  computeResonanceArcControlPoint,
  detectSystemResonances,
  getResonanceHarmonicStyle,
  OrbitalResonance,
  ResonanceHarmonicStyle,
  shortResonanceBodyName,
} from '../data/resonances';
import { StarSystemData } from '../data/systems';
import { ResonancePlanetCoord } from './orbitalResonanceOverlay';

export interface ResonanceMapPairSnapshot {
  id: string;
  ratioLabel: string;
  p: number;
  q: number;
  deviationPct: number;
  innerId: string;
  outerId: string;
  innerName: string;
  outerName: string;
  innerColor: string;
  outerColor: string;
  style: ResonanceHarmonicStyle;
  apexX: number;
  apexY: number;
  apexZ: number;
  emphasis: number;
}

interface BuiltResonanceMapPair {
  meta: OrbitalResonance;
  style: ResonanceHarmonicStyle;
  pairIndex: number;
  innerIndex: number;
  outerIndex: number;
  group: THREE.Group;
  primaryArc: THREE.Line;
  echoArc: THREE.Line;
  innerOrbitArc: THREE.Line;
  outerOrbitArc: THREE.Line;
  innerCollar: THREE.Mesh;
  outerCollar: THREE.Mesh;
  pulseBeacon: THREE.Mesh;
  snapshot: ResonanceMapPairSnapshot;
}

export interface BuiltResonanceMapOverlay {
  root: THREE.Group;
  pairs: ReadonlyArray<ResonanceMapPairSnapshot>;
  update: (
    planetPositions: ReadonlyArray<ResonancePlanetCoord>,
    focusedBodyId: string | null,
    elapsedSec: number
  ) => void;
}

const MAX_RESONANCE_MAP_PAIRS = 8;
const CURVE_SEGMENTS = 44;
const ORBIT_BRACKET_SEGMENTS = 22;

// Module-scope reusable scratch objects (zero GC per frame)
const _pIn = { x: 0, y: 0, z: 0 };
const _pOut = { x: 0, y: 0, z: 0 };
const _ctrl = { x: 0, y: 0, z: 0 };

function evalQuadBezier(p0: number, p1: number, p2: number, t: number): number {
  const inv = 1 - t;
  return inv * inv * p0 + 2 * inv * t * p1 + t * t * p2;
}

/**
 * Builds a persistent 3D visual map of orbital resonances (e.g. 2:1, 3:2, 4:3, 3:1)
 * between coupled planets in the active system using color-coded harmonic arcs,
 * orbital corridor brackets, and traveling phase beads.
 */
export function buildResonanceMapOverlay(
  system: StarSystemData
): BuiltResonanceMapOverlay {
  const root = new THREE.Group();
  root.name = 'orbital-resonance-map-overlay';

  const resonances = detectSystemResonances(system).slice(0, MAX_RESONANCE_MAP_PAIRS);
  const planetIndexById = new Map<string, number>();
  system.planets.forEach((p, idx) => planetIndexById.set(p.id, idx));

  const builtPairs: BuiltResonanceMapPair[] = [];
  const snapshots: ResonanceMapPairSnapshot[] = [];

  resonances.forEach((res, pairIndex) => {
    const innerIndex = planetIndexById.get(res.innerBody.id) ?? -1;
    const outerIndex = planetIndexById.get(res.outerBody.id) ?? -1;
    if (innerIndex === -1 || outerIndex === -1) return;

    const style = getResonanceHarmonicStyle(res.p, res.q, res.deviationPct);
    const group = new THREE.Group();

    // 1. Primary elevated color-coded harmonic arc linking inner -> outer planet
    const primaryGeo = new THREE.BufferGeometry();
    const primaryAttr = new THREE.BufferAttribute(
      new Float32Array((CURVE_SEGMENTS + 1) * 3),
      3
    );
    primaryAttr.setUsage(THREE.DynamicDrawUsage);
    primaryGeo.setAttribute('position', primaryAttr);
    const primaryArc = new THREE.Line(
      primaryGeo,
      new THREE.LineBasicMaterial({
        color: style.colorHex,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    primaryArc.frustumCulled = false;
    primaryArc.renderOrder = 3;
    group.add(primaryArc);

    // 2. Parallel subtle harmonic echo arc for volumetric readability from any angle
    const echoGeo = new THREE.BufferGeometry();
    const echoAttr = new THREE.BufferAttribute(
      new Float32Array((CURVE_SEGMENTS + 1) * 3),
      3
    );
    echoAttr.setUsage(THREE.DynamicDrawUsage);
    echoGeo.setAttribute('position', echoAttr);
    const echoArc = new THREE.Line(
      echoGeo,
      new THREE.LineBasicMaterial({
        color: style.accentHex,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    echoArc.frustumCulled = false;
    echoArc.renderOrder = 3;
    group.add(echoArc);

    // 3. Coupled orbital harmonic bracket arcs along both inner and outer orbits
    const innerOrbitGeo = new THREE.BufferGeometry();
    const innerOrbitAttr = new THREE.BufferAttribute(
      new Float32Array((ORBIT_BRACKET_SEGMENTS + 1) * 3),
      3
    );
    innerOrbitAttr.setUsage(THREE.DynamicDrawUsage);
    innerOrbitGeo.setAttribute('position', innerOrbitAttr);
    const innerOrbitArc = new THREE.Line(
      innerOrbitGeo,
      new THREE.LineBasicMaterial({
        color: style.colorHex,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    innerOrbitArc.frustumCulled = false;
    group.add(innerOrbitArc);

    const outerOrbitGeo = new THREE.BufferGeometry();
    const outerOrbitAttr = new THREE.BufferAttribute(
      new Float32Array((ORBIT_BRACKET_SEGMENTS + 1) * 3),
      3
    );
    outerOrbitAttr.setUsage(THREE.DynamicDrawUsage);
    outerOrbitGeo.setAttribute('position', outerOrbitAttr);
    const outerOrbitArc = new THREE.Line(
      outerOrbitGeo,
      new THREE.LineBasicMaterial({
        color: style.colorHex,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    outerOrbitArc.frustumCulled = false;
    group.add(outerOrbitArc);

    // 4. Planetary harmonic anchor collars
    const inVisR = res.innerBody.visualRadius;
    const inClear = res.innerBody.rings ? res.innerBody.rings.outerScale * 1.12 : 1.0;
    const inCollarGeo = new THREE.RingGeometry(
      inVisR * Math.max(1.42, inClear * 1.1),
      inVisR * Math.max(1.62, inClear * 1.24),
      40
    );
    inCollarGeo.rotateX(-Math.PI / 2);
    const innerCollar = new THREE.Mesh(
      inCollarGeo,
      new THREE.MeshBasicMaterial({
        color: style.colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(innerCollar);

    const outVisR = res.outerBody.visualRadius;
    const outClear = res.outerBody.rings ? res.outerBody.rings.outerScale * 1.12 : 1.0;
    const outCollarGeo = new THREE.RingGeometry(
      outVisR * Math.max(1.42, outClear * 1.1),
      outVisR * Math.max(1.62, outClear * 1.24),
      40
    );
    outCollarGeo.rotateX(-Math.PI / 2);
    const outerCollar = new THREE.Mesh(
      outCollarGeo,
      new THREE.MeshBasicMaterial({
        color: style.colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(outerCollar);

    // 5. Traveling harmonic beat marker gliding along the 3D arc
    const beaconRadius = THREE.MathUtils.clamp((inVisR + outVisR) * 0.14, 0.16, 0.42);
    const pulseBeacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(beaconRadius, 0),
      new THREE.MeshBasicMaterial({
        color: style.accentHex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    pulseBeacon.renderOrder = 4;
    group.add(pulseBeacon);

    root.add(group);

    const snapshot: ResonanceMapPairSnapshot = {
      id: res.id,
      ratioLabel: res.ratioLabel,
      p: res.p,
      q: res.q,
      deviationPct: res.deviationPct,
      innerId: res.innerBody.id,
      outerId: res.outerBody.id,
      innerName: shortResonanceBodyName(res.innerBody.name),
      outerName: shortResonanceBodyName(res.outerBody.name),
      innerColor: res.innerBody.swatchColor,
      outerColor: res.outerBody.swatchColor,
      style,
      apexX: 0,
      apexY: 0,
      apexZ: 0,
      emphasis: 1,
    };

    snapshots.push(snapshot);
    builtPairs.push({
      meta: res,
      style,
      pairIndex,
      innerIndex,
      outerIndex,
      group,
      primaryArc,
      echoArc,
      innerOrbitArc,
      outerOrbitArc,
      innerCollar,
      outerCollar,
      pulseBeacon,
      snapshot,
    });
  });

  const update = (
    planetPositions: ReadonlyArray<ResonancePlanetCoord>,
    focusedBodyId: string | null,
    elapsedSec: number
  ) => {
    for (let i = 0; i < builtPairs.length; i++) {
      const pair = builtPairs[i];
      const pIn = planetPositions[pair.innerIndex];
      const pOut = planetPositions[pair.outerIndex];
      if (!pIn || !pOut) {
        pair.group.visible = false;
        pair.snapshot.emphasis = 0;
        continue;
      }

      const lenIn = Math.hypot(pIn.x, pIn.z);
      const lenOut = Math.hypot(pOut.x, pOut.z);
      if (lenIn < 0.05 || lenOut < 0.05) {
        pair.group.visible = false;
        pair.snapshot.emphasis = 0;
        continue;
      }

      pair.group.visible = true;
      _pIn.x = pIn.x;
      _pIn.y = pIn.y;
      _pIn.z = pIn.z;
      _pOut.x = pOut.x;
      _pOut.y = pOut.y;
      _pOut.z = pOut.z;

      const isFocusedPair =
        focusedBodyId !== null &&
        (focusedBodyId === pair.meta.innerBody.id ||
          focusedBodyId === pair.meta.outerBody.id);
      const emphasis =
        focusedBodyId === null
          ? pair.meta.isAdjacent
            ? 1.0
            : 0.72
          : isFocusedPair
            ? 1.0
            : 0.24;
      pair.snapshot.emphasis = emphasis;

      // Stability factor slightly enriches tighter harmonic locks
      const stabilityOpacity =
        pair.style.stabilityTier === 'locked'
          ? 0.92
          : pair.style.stabilityTier === 'strong'
            ? 0.82
            : 0.68;

      computeResonanceArcControlPoint(_pIn, _pOut, pair.pairIndex, _ctrl);

      // Update primary and echo elevated quadratic Bézier arcs
      const primaryAttr = pair.primaryArc.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      const echoAttr = pair.echoArc.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      const echoLift = Math.max(0.14, (_ctrl.y - (pIn.y + pOut.y) * 0.5) * 0.08);

      for (let s = 0; s <= CURVE_SEGMENTS; s++) {
        const t = s / CURVE_SEGMENTS;
        const x = evalQuadBezier(_pIn.x, _ctrl.x, _pOut.x, t);
        const y = evalQuadBezier(_pIn.y, _ctrl.y, _pOut.y, t);
        const z = evalQuadBezier(_pIn.z, _ctrl.z, _pOut.z, t);
        primaryAttr.setXYZ(s, x, y, z);
        echoAttr.setXYZ(s, x, y + echoLift * Math.sin(t * Math.PI), z);
      }
      primaryAttr.needsUpdate = true;
      echoAttr.needsUpdate = true;

      (pair.primaryArc.material as THREE.LineBasicMaterial).opacity =
        stabilityOpacity * emphasis;
      (pair.echoArc.material as THREE.LineBasicMaterial).opacity =
        0.34 * emphasis;

      // Apex point at t = 0.5 for projected harmonic ratio badge
      pair.snapshot.apexX = evalQuadBezier(_pIn.x, _ctrl.x, _pOut.x, 0.5);
      pair.snapshot.apexY = evalQuadBezier(_pIn.y, _ctrl.y, _pOut.y, 0.5);
      pair.snapshot.apexZ = evalQuadBezier(_pIn.z, _ctrl.z, _pOut.z, 0.5);

      // Traveling harmonic beat pulse along the arc
      const cycleSpeed = 0.22 + (pair.meta.p / Math.max(1, pair.meta.q)) * 0.06;
      const beatT = (elapsedSec * cycleSpeed + pair.pairIndex * 0.19) % 1;
      pair.pulseBeacon.position.set(
        evalQuadBezier(_pIn.x, _ctrl.x, _pOut.x, beatT),
        evalQuadBezier(_pIn.y, _ctrl.y, _pOut.y, beatT),
        evalQuadBezier(_pIn.z, _ctrl.z, _pOut.z, beatT)
      );
      pair.pulseBeacon.rotation.y = elapsedSec * 1.6;
      const edgeFade = Math.sin(beatT * Math.PI);
      (pair.pulseBeacon.material as THREE.MeshBasicMaterial).opacity =
        (0.25 + 0.72 * edgeFade) * emphasis;

      // Update planetary harmonic anchor collars
      pair.innerCollar.position.set(pIn.x, pIn.y, pIn.z);
      pair.outerCollar.position.set(pOut.x, pOut.y, pOut.z);
      (pair.innerCollar.material as THREE.MeshBasicMaterial).opacity = 0.68 * emphasis;
      (pair.outerCollar.material as THREE.MeshBasicMaterial).opacity = 0.68 * emphasis;

      // Update coupled orbital harmonic corridor arcs around each planet's azimuth
      const inAz = Math.atan2(pIn.z, pIn.x);
      const outAz = Math.atan2(pOut.z, pOut.x);
      const halfSpanRad = THREE.MathUtils.degToRad(16);
      const inOrbitAttr = pair.innerOrbitArc.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      const outOrbitAttr = pair.outerOrbitArc.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      for (let s = 0; s <= ORBIT_BRACKET_SEGMENTS; s++) {
        const frac = (s / ORBIT_BRACKET_SEGMENTS) * 2 - 1;
        const aIn = inAz + frac * halfSpanRad;
        const aOut = outAz + frac * halfSpanRad;
        inOrbitAttr.setXYZ(s, Math.cos(aIn) * lenIn, pIn.y + 0.04, Math.sin(aIn) * lenIn);
        outOrbitAttr.setXYZ(s, Math.cos(aOut) * lenOut, pOut.y + 0.04, Math.sin(aOut) * lenOut);
      }
      inOrbitAttr.needsUpdate = true;
      outOrbitAttr.needsUpdate = true;
      (pair.innerOrbitArc.material as THREE.LineBasicMaterial).opacity = 0.56 * emphasis;
      (pair.outerOrbitArc.material as THREE.LineBasicMaterial).opacity = 0.56 * emphasis;
    }
  };

  return {
    root,
    pairs: snapshots,
    update,
  };
}
