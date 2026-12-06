import * as THREE from 'three';
import {
  detectSystemResonances,
  OrbitalResonance,
  shortResonanceBodyName,
} from '../data/resonances';
import { StarSystemData } from '../data/systems';

export interface ActiveResonanceSnapshot {
  id: string;
  ratioLabel: string;
  p: number;
  q: number;
  innerId: string;
  outerId: string;
  innerName: string;
  outerName: string;
  innerColor: string;
  outerColor: string;
  separationDeg: number;
  intensity: number;
  midX: number;
  midY: number;
  midZ: number;
}

export interface ResonancePlanetCoord {
  x: number;
  y: number;
  z: number;
}

interface BuiltResonancePair {
  meta: OrbitalResonance;
  innerIndex: number;
  outerIndex: number;
  isFirstOrder: boolean;
  group: THREE.Group;
  starSpokeLine: THREE.Line;
  harmonicBridgeLine: THREE.Line;
  innerHalo: THREE.Mesh;
  outerHalo: THREE.Mesh;
  midpointGroup: THREE.Group;
  midpointRing: THREE.Mesh;
  innerArc: THREE.Line;
  outerArc: THREE.Line;
  state: ActiveResonanceSnapshot;
}

export interface BuiltOrbitalResonanceOverlay {
  root: THREE.Group;
  pairs: ReadonlyArray<ActiveResonanceSnapshot>;
  update: (
    planetPositions: ReadonlyArray<ResonancePlanetCoord>,
    focusedBodyId: string | null,
    elapsedSec: number
  ) => void;
}

const BRIDGE_SEGMENTS = 36;
const ARC_SEGMENTS = 24;
const CONJUNCTION_FADE_IN_DEG = 22.0;
const CONJUNCTION_PEAK_DEG = 2.2;
const MAX_DISPLAY_PAIRS = 8;

const _vIn = new THREE.Vector3();
const _vOut = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vDiff = new THREE.Vector3();
const _vSide = new THREE.Vector3();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function buildOrbitalResonanceOverlay(
  system: StarSystemData
): BuiltOrbitalResonanceOverlay {
  const root = new THREE.Group();
  root.name = 'orbital-resonance-overlay';

  const resonances = detectSystemResonances(system).slice(0, MAX_DISPLAY_PAIRS);
  const planetIndexById = new Map<string, number>();
  system.planets.forEach((p, idx) => planetIndexById.set(p.id, idx));

  const builtPairs: BuiltResonancePair[] = [];
  const snapshots: ActiveResonanceSnapshot[] = [];

  for (const res of resonances) {
    const innerIndex = planetIndexById.get(res.innerBody.id) ?? -1;
    const outerIndex = planetIndexById.get(res.outerBody.id) ?? -1;
    if (innerIndex === -1 || outerIndex === -1) continue;

    const isFirstOrder = res.p - res.q === 1;
    const primaryHex = isFirstOrder ? 0xfbbf24 : 0x38bdf8;
    const accentHex = isFirstOrder ? 0xfef08a : 0x7dd3fc;

    const group = new THREE.Group();
    group.visible = false;

    // 1. Star-to-inner alignment ray
    const spokePositions = new Float32Array(2 * 3);
    const spokeGeo = new THREE.BufferGeometry();
    const spokeAttr = new THREE.BufferAttribute(spokePositions, 3);
    spokeAttr.setUsage(THREE.DynamicDrawUsage);
    spokeGeo.setAttribute('position', spokeAttr);
    const spokeMat = new THREE.LineBasicMaterial({
      color: primaryHex,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const starSpokeLine = new THREE.Line(spokeGeo, spokeMat);
    starSpokeLine.frustumCulled = false;
    group.add(starSpokeLine);

    // 2. Standing harmonic wave bridge between synchronized inner & outer planets
    const bridgePositions = new Float32Array((BRIDGE_SEGMENTS + 1) * 3);
    const bridgeGeo = new THREE.BufferGeometry();
    const bridgeAttr = new THREE.BufferAttribute(bridgePositions, 3);
    bridgeAttr.setUsage(THREE.DynamicDrawUsage);
    bridgeGeo.setAttribute('position', bridgeAttr);
    const bridgeMat = new THREE.LineBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const harmonicBridgeLine = new THREE.Line(bridgeGeo, bridgeMat);
    harmonicBridgeLine.frustumCulled = false;
    group.add(harmonicBridgeLine);

    // 3. Synchronized planetary halo collars
    const inVisR = res.innerBody.visualRadius;
    const inRingClear = res.innerBody.rings ? res.innerBody.rings.outerScale * 1.06 : 1.0;
    const inHaloGeo = new THREE.RingGeometry(
      inVisR * Math.max(1.48, inRingClear * 1.15),
      inVisR * Math.max(1.74, inRingClear * 1.32),
      48
    );
    inHaloGeo.rotateX(-Math.PI / 2);
    const innerHalo = new THREE.Mesh(
      inHaloGeo,
      new THREE.MeshBasicMaterial({
        color: primaryHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(innerHalo);

    const outVisR = res.outerBody.visualRadius;
    const outRingClear = res.outerBody.rings ? res.outerBody.rings.outerScale * 1.06 : 1.0;
    const outHaloGeo = new THREE.RingGeometry(
      outVisR * Math.max(1.48, outRingClear * 1.15),
      outVisR * Math.max(1.74, outRingClear * 1.32),
      48
    );
    outHaloGeo.rotateX(-Math.PI / 2);
    const outerHalo = new THREE.Mesh(
      outHaloGeo,
      new THREE.MeshBasicMaterial({
        color: primaryHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(outerHalo);

    // 4. Midpoint synchronization harmonic node
    const midpointGroup = new THREE.Group();
    const coreScale = THREE.MathUtils.clamp((inVisR + outVisR) * 0.16, 0.22, 0.55);
    const coreGeo = new THREE.OctahedronGeometry(coreScale, 0);
    const coreMesh = new THREE.Mesh(
      coreGeo,
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    midpointGroup.add(coreMesh);

    const midRingGeo = new THREE.RingGeometry(coreScale * 1.65, coreScale * 2.1, 32);
    midRingGeo.rotateX(-Math.PI / 2);
    const midpointRing = new THREE.Mesh(
      midRingGeo,
      new THREE.MeshBasicMaterial({
        color: primaryHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    midpointGroup.add(midpointRing);
    group.add(midpointGroup);

    // 5. Local conjunction corridor arcs at inner & outer orbital radii
    const innerArcGeo = new THREE.BufferGeometry();
    const innerArcAttr = new THREE.BufferAttribute(new Float32Array((ARC_SEGMENTS + 1) * 3), 3);
    innerArcAttr.setUsage(THREE.DynamicDrawUsage);
    innerArcGeo.setAttribute('position', innerArcAttr);
    const innerArc = new THREE.Line(
      innerArcGeo,
      new THREE.LineBasicMaterial({
        color: primaryHex,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    innerArc.frustumCulled = false;
    group.add(innerArc);

    const outerArcGeo = new THREE.BufferGeometry();
    const outerArcAttr = new THREE.BufferAttribute(new Float32Array((ARC_SEGMENTS + 1) * 3), 3);
    outerArcAttr.setUsage(THREE.DynamicDrawUsage);
    outerArcGeo.setAttribute('position', outerArcAttr);
    const outerArc = new THREE.Line(
      outerArcGeo,
      new THREE.LineBasicMaterial({
        color: primaryHex,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    outerArc.frustumCulled = false;
    group.add(outerArc);

    root.add(group);

    const state: ActiveResonanceSnapshot = {
      id: res.id,
      ratioLabel: res.ratioLabel,
      p: res.p,
      q: res.q,
      innerId: res.innerBody.id,
      outerId: res.outerBody.id,
      innerName: shortResonanceBodyName(res.innerBody.name),
      outerName: shortResonanceBodyName(res.outerBody.name),
      innerColor: res.innerBody.swatchColor,
      outerColor: res.outerBody.swatchColor,
      separationDeg: 180,
      intensity: 0,
      midX: 0,
      midY: 0,
      midZ: 0,
    };

    snapshots.push(state);
    builtPairs.push({
      meta: res,
      innerIndex,
      outerIndex,
      isFirstOrder,
      group,
      starSpokeLine,
      harmonicBridgeLine,
      innerHalo,
      outerHalo,
      midpointGroup,
      midpointRing,
      innerArc,
      outerArc,
      state,
    });
  }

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
        pair.state.intensity = 0;
        continue;
      }

      const lenIn = Math.hypot(pIn.x, pIn.z);
      const lenOut = Math.hypot(pOut.x, pOut.z);
      if (lenIn < 0.05 || lenOut < 0.05) {
        pair.group.visible = false;
        pair.state.intensity = 0;
        continue;
      }

      const cosAngle = THREE.MathUtils.clamp(
        (pIn.x * pOut.x + pIn.z * pOut.z) / (lenIn * lenOut),
        -1,
        1
      );
      const sepDeg = Math.acos(cosAngle) * (180 / Math.PI);
      pair.state.separationDeg = sepDeg;

      if (sepDeg >= CONJUNCTION_FADE_IN_DEG) {
        pair.group.visible = false;
        pair.state.intensity = 0;
        continue;
      }

      const rawIntensity = 1 - smoothstep(CONJUNCTION_PEAK_DEG, CONJUNCTION_FADE_IN_DEG, sepDeg);
      const focusBoost =
        focusedBodyId &&
        (focusedBodyId === pair.meta.innerBody.id || focusedBodyId === pair.meta.outerBody.id)
          ? 1.0
          : focusedBodyId
            ? 0.65
            : 1.0;
      const intensity = rawIntensity * focusBoost;
      pair.state.intensity = intensity;

      if (intensity <= 0.015) {
        pair.group.visible = false;
        continue;
      }

      pair.group.visible = true;
      _vIn.set(pIn.x, pIn.y, pIn.z);
      _vOut.set(pOut.x, pOut.y, pOut.z);
      _vMid.copy(_vIn).add(_vOut).multiplyScalar(0.5);
      pair.state.midX = _vMid.x;
      pair.state.midY = _vMid.y;
      pair.state.midZ = _vMid.z;

      // Update star -> inner spoke
      const spokeAttr = pair.starSpokeLine.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      spokeAttr.setXYZ(0, 0, 0, 0);
      spokeAttr.setXYZ(1, pIn.x, pIn.y, pIn.z);
      spokeAttr.needsUpdate = true;
      (pair.starSpokeLine.material as THREE.LineBasicMaterial).opacity = 0.28 * intensity;

      // Update standing harmonic wave bridge between inner and outer bodies
      _vDiff.copy(_vOut).sub(_vIn);
      const span = Math.max(0.1, _vDiff.length());
      _vSide.set(-_vDiff.z / span, 0, _vDiff.x / span);
      const lobes = Math.max(2, pair.meta.p);
      const waveAmp = Math.min(0.65, span * 0.045) * intensity;

      const bridgeAttr = pair.harmonicBridgeLine.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      for (let s = 0; s <= BRIDGE_SEGMENTS; s++) {
        const u = s / BRIDGE_SEGMENTS;
        const env = Math.sin(u * Math.PI);
        const wave = Math.sin(u * Math.PI * lobes) * Math.cos(elapsedSec * 3.4);
        const latOffset = env * wave * waveAmp;
        const vertLift = env * Math.abs(Math.sin(u * Math.PI * lobes)) * waveAmp * 0.45;
        bridgeAttr.setXYZ(
          s,
          _vIn.x + _vDiff.x * u + _vSide.x * latOffset,
          _vIn.y + _vDiff.y * u + vertLift,
          _vIn.z + _vDiff.z * u + _vSide.z * latOffset
        );
      }
      bridgeAttr.needsUpdate = true;
      (pair.harmonicBridgeLine.material as THREE.LineBasicMaterial).opacity =
        0.3 + 0.65 * intensity;

      // Update planetary halos
      const pulse = 1 + 0.06 * Math.sin(elapsedSec * 4.2);
      pair.innerHalo.position.copy(_vIn);
      pair.innerHalo.scale.setScalar(pulse);
      (pair.innerHalo.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.65 * intensity;

      pair.outerHalo.position.copy(_vOut);
      pair.outerHalo.scale.setScalar(pulse);
      (pair.outerHalo.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.65 * intensity;

      // Update midpoint synchronization beacon
      pair.midpointGroup.position.copy(_vMid);
      pair.midpointGroup.rotation.y = elapsedSec * 1.4;
      const midScale = 0.65 + 0.55 * intensity;
      pair.midpointGroup.scale.setScalar(midScale);
      (pair.midpointRing.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.65 * intensity;

      // Update inner & outer conjunction corridor arcs around midpoint azimuth
      const midAz = Math.atan2(_vMid.z, _vMid.x);
      const halfArc = THREE.MathUtils.degToRad(11);
      const inArcAttr = pair.innerArc.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      const outArcAttr = pair.outerArc.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      for (let s = 0; s <= ARC_SEGMENTS; s++) {
        const frac = (s / ARC_SEGMENTS) * 2 - 1;
        const ang = midAz + frac * halfArc;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        inArcAttr.setXYZ(s, ca * lenIn, pIn.y, sa * lenIn);
        outArcAttr.setXYZ(s, ca * lenOut, pOut.y, sa * lenOut);
      }
      inArcAttr.needsUpdate = true;
      outArcAttr.needsUpdate = true;
      (pair.innerArc.material as THREE.LineBasicMaterial).opacity = 0.45 * intensity;
      (pair.outerArc.material as THREE.LineBasicMaterial).opacity = 0.45 * intensity;
    }
  };

  return {
    root,
    pairs: snapshots,
    update,
  };
}
