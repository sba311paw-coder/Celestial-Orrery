import * as THREE from 'three';
import { CelestialBodyData, MoonSpec } from '../data/systems';
import {
  classifyTidalPhase,
  computeMoonTidalAccelerationMs2,
  computeStarTidalAccelerationMs2,
  computeTidalVectorLength,
  evaluateNormalizedTidalBulgePotential,
  evaluateQuadrupoleFieldAtNormal,
  formatTidalAcceleration,
  TidalAlignmentPhase,
  TidalSourceVector,
} from '../data/tidalForces';

export const MAX_TIDAL_MOONS = 4;
const FIELD_RING_SAMPLES = 16;
const BULGE_RING_SEGMENTS = 64;

export interface TidalMoonCoordInput {
  spec: MoonSpec;
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface TidalForcesUpdateInput {
  visible: boolean;
  planet: CelestialBodyData | null;
  starName: string;
  starMassSolar: number;
  planetX: number;
  planetY: number;
  planetZ: number;
  distanceAU: number;
  moons: ReadonlyArray<TidalMoonCoordInput>;
  moonCount: number;
  elapsedSec: number;
}

export interface TidalForcesLiveSnapshot {
  active: boolean;
  planetId: string;
  planetName: string;
  starName: string;
  starAccelMs2: number;
  formattedStarAccel: string;
  moonCount: number;
  totalMoonAccelMs2: number;
  formattedTotalMoonAccel: string;
  dominantMoonId: string;
  dominantMoonName: string;
  dominantMoonAccelMs2: number;
  formattedDominantMoonAccel: string;
  dominantSource: 'star' | 'moon';
  dominanceRatio: number;
  tidalPhase: TidalAlignmentPhase;
  tidalPhaseLabel: string;
  alignmentPct: number;
  peakNetAccelMs2: number;
  formattedPeakNetAccel: string;
  /** World-space positions for projected 3D HUD vector tip readouts */
  starTipX: number;
  starTipY: number;
  starTipZ: number;
  hasDominantMoonTip: boolean;
  moonTipX: number;
  moonTipY: number;
  moonTipZ: number;
}

interface BipolarVectorPair {
  group: THREE.Group;
  posLine: THREE.Line;
  posCone: THREE.Mesh;
  negLine: THREE.Line;
  negCone: THREE.Mesh;
  tetherLine: THREE.Line;
}

export interface BuiltTidalForcesOverlay {
  root: THREE.Group;
  snapshot: TidalForcesLiveSnapshot;
  update: (input: TidalForcesUpdateInput) => void;
}

// Module-scope scratch math objects (zero GC per frame)
const _upY = new THREE.Vector3(0, 1, 0);
const _dirVec = new THREE.Vector3();
const _negDirVec = new THREE.Vector3();
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _quatTmp = new THREE.Quaternion();
const _fieldOut = { x: 0, y: 0, z: 0 };
const _starDirObj = { x: 0, y: 0, z: 0 };
const _domMoonDirObj = { x: 0, y: 0, z: 0 };

function createBipolarVectorPair(
  baseColorHex: number,
  tipColorHex: number,
  tetherOpacity: number
): BipolarVectorPair {
  const group = new THREE.Group();
  const baseCol = new THREE.Color(baseColorHex);
  const tipCol = new THREE.Color(tipColorHex);

  const makeShaft = () => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(2 * 3);
    const cols = new Float32Array([
      baseCol.r * 0.72,
      baseCol.g * 0.72,
      baseCol.b * 0.72,
      tipCol.r,
      tipCol.g,
      tipCol.b,
    ]);
    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    line.frustumCulled = false;
    line.renderOrder = 10;
    return line;
  };

  const coneGeo = new THREE.ConeGeometry(0.14, 0.44, 14);
  const makeCone = (opacity: number) => {
    const mesh = new THREE.Mesh(
      coneGeo.clone(),
      new THREE.MeshBasicMaterial({
        color: tipColorHex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mesh.renderOrder = 11;
    return mesh;
  };

  const posLine = makeShaft();
  const negLine = makeShaft();
  const posCone = makeCone(0.96);
  const negCone = makeCone(0.84);

  // Subtle sightline tether linking the sub-perturber tip toward the star or moon
  const tetherGeo = new THREE.BufferGeometry();
  const tetherPos = new Float32Array(2 * 3);
  const tetherCols = new Float32Array([
    tipCol.r * 0.85,
    tipCol.g * 0.85,
    tipCol.b * 0.85,
    baseCol.r * 0.12,
    baseCol.g * 0.12,
    baseCol.b * 0.12,
  ]);
  const tetherPosAttr = new THREE.BufferAttribute(tetherPos, 3);
  tetherPosAttr.setUsage(THREE.DynamicDrawUsage);
  tetherGeo.setAttribute('position', tetherPosAttr);
  tetherGeo.setAttribute('color', new THREE.BufferAttribute(tetherCols, 3));
  const tetherLine = new THREE.Line(
    tetherGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: tetherOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  tetherLine.frustumCulled = false;
  tetherLine.renderOrder = 8;

  group.add(posLine, posCone, negLine, negCone, tetherLine);
  coneGeo.dispose();

  return { group, posLine, posCone, negLine, negCone, tetherLine };
}

function updateBipolarPair(
  pair: BipolarVectorPair,
  dirX: number,
  dirY: number,
  dirZ: number,
  surfaceOffset: number,
  length: number,
  coneScale: number,
  tetherReach: number
): void {
  _dirVec.set(dirX, dirY, dirZ).normalize();
  _negDirVec.copy(_dirVec).negate();

  const coneH = 0.44 * coneScale;
  const shaftEnd = surfaceOffset + Math.max(0.18, length - coneH * 0.55);
  const tipDist = surfaceOffset + length;

  // Sub-perturber (+dir) shaft & cone
  const posAttr = pair.posLine.geometry.getAttribute('position') as THREE.BufferAttribute;
  posAttr.setXYZ(0, _dirVec.x * surfaceOffset, _dirVec.y * surfaceOffset, _dirVec.z * surfaceOffset);
  posAttr.setXYZ(1, _dirVec.x * shaftEnd, _dirVec.y * shaftEnd, _dirVec.z * shaftEnd);
  posAttr.needsUpdate = true;

  pair.posCone.position.copy(_dirVec).multiplyScalar(tipDist - coneH * 0.45);
  _quatTmp.setFromUnitVectors(_upY, _dirVec);
  pair.posCone.quaternion.copy(_quatTmp);
  pair.posCone.scale.setScalar(coneScale);

  // Anti-perturber (-dir) shaft & cone (classic symmetric tidal bulge pair)
  const negAttr = pair.negLine.geometry.getAttribute('position') as THREE.BufferAttribute;
  negAttr.setXYZ(
    0,
    _negDirVec.x * surfaceOffset,
    _negDirVec.y * surfaceOffset,
    _negDirVec.z * surfaceOffset
  );
  negAttr.setXYZ(
    1,
    _negDirVec.x * shaftEnd,
    _negDirVec.y * shaftEnd,
    _negDirVec.z * shaftEnd
  );
  negAttr.needsUpdate = true;

  pair.negCone.position.copy(_negDirVec).multiplyScalar(tipDist - coneH * 0.45);
  _quatTmp.setFromUnitVectors(_upY, _negDirVec);
  pair.negCone.quaternion.copy(_quatTmp);
  pair.negCone.scale.setScalar(coneScale * 0.92);

  // Sightline tether from sub-perturber tip toward star / orbiting moon
  const tetherAttr = pair.tetherLine.geometry.getAttribute('position') as THREE.BufferAttribute;
  if (tetherReach > tipDist + 0.15) {
    pair.tetherLine.visible = true;
    tetherAttr.setXYZ(0, _dirVec.x * (tipDist + 0.08), _dirVec.y * (tipDist + 0.08), _dirVec.z * (tipDist + 0.08));
    tetherAttr.setXYZ(1, _dirVec.x * tetherReach, _dirVec.y * tetherReach, _dirVec.z * tetherReach);
    tetherAttr.needsUpdate = true;
  } else {
    pair.tetherLine.visible = false;
  }
}

/**
 * Builds the real-time 3D Tidal Forces vector overlay anchored to the currently focused
 * planet, visualizing:
 * 1. Primary star bipolar tidal stretch vectors (warm amber)
 * 2. Nearby moon bipolar tidal stretch vectors + orbital tethers (crisp sky cyan)
 * 3. Superposed 16-vector quadrupole tidal field ring (magenta stretch / blue compression)
 * 4. Smoothly deformed quadrupole tidal bulge contour reacting live to Spring/Neap phases
 */
export function buildTidalForcesOverlayGroup(): BuiltTidalForcesOverlay {
  const root = new THREE.Group();
  root.name = 'tidal-forces-overlay';
  root.visible = false;

  // 1. Primary Star bipolar tidal vectors (warm amber/gold)
  const starPair = createBipolarVectorPair(0xd97706, 0xfbbf24, 0.36);
  root.add(starPair.group);

  // 2. Pool of Moon bipolar tidal vectors (crisp cyan-sky)
  const moonPairs: BipolarVectorPair[] = [];
  for (let i = 0; i < MAX_TIDAL_MOONS; i++) {
    const mp = createBipolarVectorPair(0x0284c7, 0x38bdf8, 0.42);
    mp.group.visible = false;
    root.add(mp.group);
    moonPairs.push(mp);
  }

  // 3. Superposed 16-vector quadrupole tidal field ring around planet's equatorial plane
  const fieldGeo = new THREE.BufferGeometry();
  const fieldPositions = new Float32Array(FIELD_RING_SAMPLES * 2 * 3);
  const fieldColors = new Float32Array(FIELD_RING_SAMPLES * 2 * 3);
  const fieldPosAttr = new THREE.BufferAttribute(fieldPositions, 3);
  const fieldColAttr = new THREE.BufferAttribute(fieldColors, 3);
  fieldPosAttr.setUsage(THREE.DynamicDrawUsage);
  fieldColAttr.setUsage(THREE.DynamicDrawUsage);
  fieldGeo.setAttribute('position', fieldPosAttr);
  fieldGeo.setAttribute('color', fieldColAttr);

  const fieldVectors = new THREE.LineSegments(
    fieldGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  fieldVectors.frustumCulled = false;
  fieldVectors.renderOrder = 9;
  root.add(fieldVectors);

  const fieldTipGeo = new THREE.ConeGeometry(0.068, 0.2, 10);
  const fieldTipMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < FIELD_RING_SAMPLES; i++) {
    const tip = new THREE.Mesh(
      fieldTipGeo.clone(),
      new THREE.MeshBasicMaterial({
        color: 0xe879f9,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    tip.renderOrder = 10;
    root.add(tip);
    fieldTipMeshes.push(tip);
  }
  fieldTipGeo.dispose();

  // 4. Smooth quadrupole tidal bulge envelope contour (deforms dynamically from Spring to Neap)
  const bulgeGeo = new THREE.BufferGeometry();
  const bulgePositions = new Float32Array(BULGE_RING_SEGMENTS * 3);
  const bulgeColors = new Float32Array(BULGE_RING_SEGMENTS * 3);
  const bulgePosAttr = new THREE.BufferAttribute(bulgePositions, 3);
  const bulgeColAttr = new THREE.BufferAttribute(bulgeColors, 3);
  bulgePosAttr.setUsage(THREE.DynamicDrawUsage);
  bulgeColAttr.setUsage(THREE.DynamicDrawUsage);
  bulgeGeo.setAttribute('position', bulgePosAttr);
  bulgeGeo.setAttribute('color', bulgeColAttr);

  const bulgeContour = new THREE.LineLoop(
    bulgeGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  bulgeContour.frustumCulled = false;
  bulgeContour.renderOrder = 8;
  root.add(bulgeContour);

  // Pre-allocated source scratch list (star + up to MAX_TIDAL_MOONS moons)
  const sourcesScratch: TidalSourceVector[] = [];
  for (let i = 0; i < 1 + MAX_TIDAL_MOONS; i++) {
    sourcesScratch.push({
      id: '',
      name: '',
      kind: i === 0 ? 'star' : 'moon',
      dirX: 1,
      dirY: 0,
      dirZ: 0,
      accelMs2: 0,
    });
  }

  const snapshot: TidalForcesLiveSnapshot = {
    active: false,
    planetId: '',
    planetName: '',
    starName: '',
    starAccelMs2: 0,
    formattedStarAccel: '0 m/s²',
    moonCount: 0,
    totalMoonAccelMs2: 0,
    formattedTotalMoonAccel: '0 m/s²',
    dominantMoonId: '',
    dominantMoonName: '',
    dominantMoonAccelMs2: 0,
    formattedDominantMoonAccel: '0 m/s²',
    dominantSource: 'star',
    dominanceRatio: 1,
    tidalPhase: 'stellar-only',
    tidalPhaseLabel: 'Stellar Tide',
    alignmentPct: 100,
    peakNetAccelMs2: 0,
    formattedPeakNetAccel: '0 m/s²',
    starTipX: 0,
    starTipY: 0,
    starTipZ: 0,
    hasDominantMoonTip: false,
    moonTipX: 0,
    moonTipY: 0,
    moonTipZ: 0,
  };

  const stretchColor = new THREE.Color(0xe879f9);
  const compressColor = new THREE.Color(0x60a5fa);

  const update = (input: TidalForcesUpdateInput) => {
    const {
      visible,
      planet,
      starName,
      starMassSolar,
      planetX,
      planetY,
      planetZ,
      distanceAU,
      moons,
      moonCount,
      elapsedSec,
    } = input;

    if (!visible || !planet) {
      root.visible = false;
      snapshot.active = false;
      snapshot.hasDominantMoonTip = false;
      return;
    }

    const starDistScene = Math.hypot(planetX, planetY, planetZ);
    if (starDistScene < 1e-4) {
      root.visible = false;
      snapshot.active = false;
      snapshot.hasDominantMoonTip = false;
      return;
    }

    root.visible = true;
    root.position.set(planetX, planetY, planetZ);

    // Direction from focused planet toward host star at origin (0, 0, 0)
    const starDirX = -planetX / starDistScene;
    const starDirY = -planetY / starDistScene;
    const starDirZ = -planetZ / starDistScene;
    const starAccelMs2 = computeStarTidalAccelerationMs2(
      starMassSolar,
      planet.radiusKm,
      distanceAU > 0 ? distanceAU : planet.semiMajorAxisAU
    );

    const starSrc = sourcesScratch[0];
    starSrc.id = 'star';
    starSrc.name = starName;
    starSrc.kind = 'star';
    starSrc.dirX = starDirX;
    starSrc.dirY = starDirY;
    starSrc.dirZ = starDirZ;
    starSrc.accelMs2 = starAccelMs2;

    let activeSources = 1;
    let maxSourceAccel = starAccelMs2;
    let totalMoonAccelMs2 = 0;
    let dominantMoonIdx = -1;
    let dominantMoonAccelMs2 = 0;
    let dominantMoonName = '';
    let dominantMoonId = '';

    const clampedMoonCount = Math.min(moonCount, MAX_TIDAL_MOONS);
    for (let m = 0; m < clampedMoonCount; m++) {
      const mc = moons[m];
      const dx = mc.worldX - planetX;
      const dy = mc.worldY - planetY;
      const dz = mc.worldZ - planetZ;
      const dScene = Math.hypot(dx, dy, dz);
      if (dScene < 1e-4) continue;

      const moonAccel = computeMoonTidalAccelerationMs2(mc.spec, planet);
      const src = sourcesScratch[activeSources];
      src.id = mc.spec.id;
      src.name = mc.spec.name;
      src.kind = 'moon';
      src.dirX = dx / dScene;
      src.dirY = dy / dScene;
      src.dirZ = dz / dScene;
      src.accelMs2 = moonAccel;
      activeSources++;

      totalMoonAccelMs2 += moonAccel;
      if (moonAccel > maxSourceAccel) maxSourceAccel = moonAccel;
      if (moonAccel > dominantMoonAccelMs2) {
        dominantMoonAccelMs2 = moonAccel;
        dominantMoonIdx = m;
        dominantMoonName = mc.spec.name;
        dominantMoonId = mc.spec.id;
      }
    }

    const visR = planet.visualRadius;
    const surfaceOffset = visR * 1.15;
    const baseConeScale = THREE.MathUtils.clamp(visR * 0.72, 0.52, 1.35);

    // 1. Update Primary Star bipolar tidal vectors
    const starLen = computeTidalVectorLength(starAccelMs2, maxSourceAccel, visR);
    const starTetherReach = Math.min(starDistScene * 0.55, surfaceOffset + starLen + Math.max(2.6, visR * 3.0));
    updateBipolarPair(
      starPair,
      starDirX,
      starDirY,
      starDirZ,
      surfaceOffset,
      starLen,
      baseConeScale,
      starTetherReach
    );

    const starTipDist = surfaceOffset + starLen + 0.16;
    snapshot.starTipX = planetX + starDirX * starTipDist;
    snapshot.starTipY = planetY + starDirY * starTipDist;
    snapshot.starTipZ = planetZ + starDirZ * starTipDist;

    // 2. Update Nearby Moon bipolar tidal vectors + tethers
    snapshot.hasDominantMoonTip = false;
    for (let m = 0; m < MAX_TIDAL_MOONS; m++) {
      const mp = moonPairs[m];
      if (m >= clampedMoonCount) {
        mp.group.visible = false;
        continue;
      }
      const mc = moons[m];
      const dx = mc.worldX - planetX;
      const dy = mc.worldY - planetY;
      const dz = mc.worldZ - planetZ;
      const dScene = Math.hypot(dx, dy, dz);
      if (dScene < 1e-4) {
        mp.group.visible = false;
        continue;
      }
      const uX = dx / dScene;
      const uY = dy / dScene;
      const uZ = dz / dScene;
      const moonAccel = computeMoonTidalAccelerationMs2(mc.spec, planet);
      const rawMoonLen = computeTidalVectorLength(moonAccel, maxSourceAccel, visR);
      // Keep the moon tidal arrow neatly inside the moon's orbit radius so arrowhead never clips the moon
      const maxAllowableMoonLen = Math.max(0.45, dScene - surfaceOffset - mc.spec.radiusScene * 1.45);
      const moonLen = Math.min(rawMoonLen, maxAllowableMoonLen);
      const moonConeScale = baseConeScale * (m === dominantMoonIdx ? 0.96 : 0.78);
      const tetherEnd = Math.max(0, dScene - mc.spec.radiusScene * 1.3);

      mp.group.visible = true;
      updateBipolarPair(mp, uX, uY, uZ, surfaceOffset, moonLen, moonConeScale, tetherEnd);

      if (m === dominantMoonIdx) {
        const mTipDist = surfaceOffset + moonLen + 0.14;
        snapshot.hasDominantMoonTip = true;
        snapshot.moonTipX = planetX + uX * mTipDist;
        snapshot.moonTipY = planetY + uY * mTipDist;
        snapshot.moonTipZ = planetZ + uZ * mTipDist;
        _domMoonDirObj.x = uX;
        _domMoonDirObj.y = uY;
        _domMoonDirObj.z = uZ;
      }
    }

    // 3. Update 16-vector Superposed Quadrupole Tidal Field Ring
    const ringRadius = visR * 1.24;
    let peakRingMag = 1e-30;
    // First pass: find instantaneous peak vector magnitude around the ring for clean normalization
    for (let s = 0; s < FIELD_RING_SAMPLES; s++) {
      const ang = (s / FIELD_RING_SAMPLES) * Math.PI * 2;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      evaluateQuadrupoleFieldAtNormal(nx, 0, nz, sourcesScratch, activeSources, _fieldOut);
      const mag = Math.hypot(_fieldOut.x, _fieldOut.y, _fieldOut.z);
      if (mag > peakRingMag) peakRingMag = mag;
    }

    const maxFieldArrowLen = Math.max(visR * 0.92, 0.72);
    const fieldTipScale = THREE.MathUtils.clamp(visR * 0.65, 0.45, 1.15);
    const shimmer = 0.92 + 0.08 * Math.sin(elapsedSec * 2.4);

    for (let s = 0; s < FIELD_RING_SAMPLES; s++) {
      const ang = (s / FIELD_RING_SAMPLES) * Math.PI * 2;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      const radialComp = evaluateQuadrupoleFieldAtNormal(
        nx,
        0,
        nz,
        sourcesScratch,
        activeSources,
        _fieldOut
      );
      const mag = Math.hypot(_fieldOut.x, _fieldOut.y, _fieldOut.z);
      const normMag = Math.min(1, mag / peakRingMag);
      const vecLen = (0.24 + 0.76 * normMag) * maxFieldArrowLen;

      if (mag > 1e-32) {
        _dirVec.set(_fieldOut.x / mag, _fieldOut.y / mag, _fieldOut.z / mag);
      } else {
        _dirVec.set(nx, 0, nz);
      }

      // Outward stretch starts at ringRadius pointing outward; inward compression starts slightly outside pointing inward toward ringRadius
      const isStretch = radialComp >= 0;
      const startR = isStretch ? ringRadius : ringRadius + vecLen * 0.82;
      _tmpVecA.set(nx * startR, 0, nz * startR);
      _tmpVecB.copy(_tmpVecA).addScaledVector(_dirVec, vecLen);

      const vBase = s * 2;
      fieldPosAttr.setXYZ(vBase, _tmpVecA.x, _tmpVecA.y, _tmpVecA.z);
      fieldPosAttr.setXYZ(vBase + 1, _tmpVecB.x, _tmpVecB.y, _tmpVecB.z);

      const col = isStretch ? stretchColor : compressColor;
      const dim = (0.45 + 0.55 * normMag) * shimmer;
      fieldColAttr.setXYZ(vBase, col.r * 0.45 * dim, col.g * 0.45 * dim, col.b * 0.45 * dim);
      fieldColAttr.setXYZ(vBase + 1, col.r * dim, col.g * dim, col.b * dim);

      const tip = fieldTipMeshes[s];
      tip.position.copy(_tmpVecB);
      _quatTmp.setFromUnitVectors(_upY, _dirVec);
      tip.quaternion.copy(_quatTmp);
      tip.scale.setScalar(fieldTipScale * (0.68 + 0.35 * normMag));
      const tipMat = tip.material as THREE.MeshBasicMaterial;
      tipMat.color.copy(col);
      tipMat.opacity = 0.72 + 0.25 * normMag;
    }
    fieldPosAttr.needsUpdate = true;
    fieldColAttr.needsUpdate = true;

    // 4. Update smooth Quadrupole Tidal Bulge Contour
    const totalPeakSum = starAccelMs2 + totalMoonAccelMs2;
    const bulgeBaseR = visR * 1.38;
    const bulgeAmp = visR * 0.36;
    for (let k = 0; k < BULGE_RING_SEGMENTS; k++) {
      const ang = (k / BULGE_RING_SEGMENTS) * Math.PI * 2;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      const pot = evaluateNormalizedTidalBulgePotential(
        nx,
        0,
        nz,
        sourcesScratch,
        activeSources,
        totalPeakSum
      );
      const r = bulgeBaseR + pot * bulgeAmp;
      bulgePosAttr.setXYZ(k, nx * r, 0, nz * r);

      const stretchT = THREE.MathUtils.clamp((pot + 0.5) / 1.5, 0, 1);
      bulgeColAttr.setXYZ(
        k,
        THREE.MathUtils.lerp(compressColor.r, stretchColor.r, stretchT),
        THREE.MathUtils.lerp(compressColor.g, stretchColor.g, stretchT),
        THREE.MathUtils.lerp(compressColor.b, stretchColor.b, stretchT)
      );
    }
    bulgePosAttr.needsUpdate = true;
    bulgeColAttr.needsUpdate = true;

    // 5. Update live telemetry snapshot for top-center HUD & 3D projected labels
    _starDirObj.x = starDirX;
    _starDirObj.y = starDirY;
    _starDirObj.z = starDirZ;
    const phaseInfo = classifyTidalPhase(
      _starDirObj,
      dominantMoonIdx >= 0 ? _domMoonDirObj : null
    );

    const moonDominates = totalMoonAccelMs2 > starAccelMs2 && clampedMoonCount > 0;
    const dominanceRatio = moonDominates
      ? totalMoonAccelMs2 / Math.max(1e-30, starAccelMs2)
      : totalMoonAccelMs2 > 0
        ? starAccelMs2 / totalMoonAccelMs2
        : 1;

    snapshot.active = true;
    snapshot.planetId = planet.id;
    snapshot.planetName = planet.name;
    snapshot.starName = starName;
    snapshot.starAccelMs2 = starAccelMs2;
    snapshot.formattedStarAccel = formatTidalAcceleration(starAccelMs2);
    snapshot.moonCount = clampedMoonCount;
    snapshot.totalMoonAccelMs2 = totalMoonAccelMs2;
    snapshot.formattedTotalMoonAccel = formatTidalAcceleration(totalMoonAccelMs2);
    snapshot.dominantMoonId = dominantMoonId;
    snapshot.dominantMoonName = dominantMoonName;
    snapshot.dominantMoonAccelMs2 = dominantMoonAccelMs2;
    snapshot.formattedDominantMoonAccel = formatTidalAcceleration(dominantMoonAccelMs2);
    snapshot.dominantSource = moonDominates ? 'moon' : 'star';
    snapshot.dominanceRatio = dominanceRatio;
    snapshot.tidalPhase = phaseInfo.phase;
    snapshot.tidalPhaseLabel = phaseInfo.label;
    snapshot.alignmentPct = phaseInfo.alignmentPct;
    snapshot.peakNetAccelMs2 = peakRingMag;
    snapshot.formattedPeakNetAccel = formatTidalAcceleration(peakRingMag);
  };

  return {
    root,
    snapshot,
    update,
  };
}
