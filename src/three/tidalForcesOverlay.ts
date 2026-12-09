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
import {
  computeVectorGlowPulse,
  dampScalar,
  dampUnitVector3,
} from '../data/velocityVectors';
import {
  buildLocalVectorParticleStream,
  createSmoothVectorGlowMaterial,
} from './vectorFlowShaders';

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
  /** Optional frame delta in seconds for smooth exponential interpolation */
  dt?: number;
  /** Optional reduced motion preference */
  reducedMotion?: boolean;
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
  posShaft: THREE.Mesh;
  posShaftHalo: THREE.Mesh;
  posCone: THREE.Mesh;
  posConeHalo: THREE.Mesh;
  posFlow: ReturnType<typeof buildLocalVectorParticleStream>;
  negLine: THREE.Line;
  negShaft: THREE.Mesh;
  negShaftHalo: THREE.Mesh;
  negCone: THREE.Mesh;
  negConeHalo: THREE.Mesh;
  negFlow: ReturnType<typeof buildLocalVectorParticleStream>;
  tetherLine: THREE.Line;
  glowMaterials: THREE.ShaderMaterial[];
  // Persistent smoothing state (zero per-frame allocations)
  initialized: boolean;
  dirX: number;
  dirY: number;
  dirZ: number;
  length: number;
  coneScale: number;
  tetherReach: number;
  phaseOffset: number;
}

interface FieldArrowSmoothState {
  initialized: boolean;
  dirX: number;
  dirY: number;
  dirZ: number;
  len: number;
  normMag: number;
}

export interface BuiltTidalForcesOverlay {
  root: THREE.Group;
  snapshot: TidalForcesLiveSnapshot;
  update: (input: TidalForcesUpdateInput) => void;
  dispose: () => void;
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
const _dampDirOut = { x: 0, y: 1, z: 0 };

function createBipolarVectorPair(
  baseColorHex: number,
  tipColorHex: number,
  tetherOpacity: number,
  phaseOffset: number
): BipolarVectorPair {
  const group = new THREE.Group();
  const baseCol = new THREE.Color(baseColorHex);
  const tipCol = new THREE.Color(tipColorHex);
  const glowMaterials: THREE.ShaderMaterial[] = [];

  const makeCoreLine = () => {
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
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    line.frustumCulled = false;
    line.renderOrder = 10;
    return line;
  };

  // Unit cylinder along +Y from y=0 to y=1
  const shaftGeo = new THREE.CylinderGeometry(0.032, 0.044, 1.0, 10, 1, false);
  shaftGeo.translate(0, 0.5, 0);
  const shaftHaloGeo = new THREE.CylinderGeometry(0.088, 0.108, 1.0, 10, 1, true);
  shaftHaloGeo.translate(0, 0.5, 0);

  const coneGeo = new THREE.ConeGeometry(0.14, 0.44, 14);
  const coneHaloGeo = new THREE.ConeGeometry(0.23, 0.58, 12, 1, true);

  const makeShaft = (opacity: number, phase: number, isHalo: boolean) => {
    const mat = createSmoothVectorGlowMaterial({
      baseColor: baseColorHex,
      tipColor: tipColorHex,
      isHalo,
      isCone: false,
      baseOpacity: opacity,
      phaseOffset: phase,
    });
    glowMaterials.push(mat);
    const mesh = new THREE.Mesh((isHalo ? shaftHaloGeo : shaftGeo).clone(), mat);
    mesh.renderOrder = isHalo ? 9 : 10;
    return mesh;
  };

  const makeCone = (opacity: number, phase: number, isHalo: boolean) => {
    const mat = createSmoothVectorGlowMaterial({
      baseColor: baseColorHex,
      tipColor: tipColorHex,
      isHalo,
      isCone: true,
      baseOpacity: opacity,
      phaseOffset: phase,
    });
    glowMaterials.push(mat);
    const mesh = new THREE.Mesh((isHalo ? coneHaloGeo : coneGeo).clone(), mat);
    mesh.renderOrder = isHalo ? 10 : 11;
    return mesh;
  };

  const posLine = makeCoreLine();
  const negLine = makeCoreLine();
  const posShaft = makeShaft(0.88, phaseOffset, false);
  const posShaftHalo = makeShaft(0.56, phaseOffset, true);
  const negShaft = makeShaft(0.78, phaseOffset + 1.1, false);
  const negShaftHalo = makeShaft(0.48, phaseOffset + 1.1, true);
  const posCone = makeCone(0.96, phaseOffset, false);
  const posConeHalo = makeCone(0.62, phaseOffset, true);
  const negCone = makeCone(0.86, phaseOffset + 1.1, false);
  const negConeHalo = makeCone(0.54, phaseOffset + 1.1, true);

  // GPU helical particle flow streams along both bipolar tidal acceleration shafts
  const posFlow = buildLocalVectorParticleStream({
    particleCount: 16,
    baseColor: baseColorHex,
    tipColor: tipColorHex,
    pointSize: 2.35,
    opacity: 0.86,
    axis: 'y',
    phaseOffset,
  });
  const negFlow = buildLocalVectorParticleStream({
    particleCount: 14,
    baseColor: baseColorHex,
    tipColor: tipColorHex,
    pointSize: 2.1,
    opacity: 0.74,
    axis: 'y',
    phaseOffset: phaseOffset + 1.1,
  });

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

  group.add(
    posLine,
    posShaft,
    posShaftHalo,
    posCone,
    posConeHalo,
    posFlow.points,
    negLine,
    negShaft,
    negShaftHalo,
    negCone,
    negConeHalo,
    negFlow.points,
    tetherLine
  );

  shaftGeo.dispose();
  shaftHaloGeo.dispose();
  coneGeo.dispose();
  coneHaloGeo.dispose();

  return {
    group,
    posLine,
    posShaft,
    posShaftHalo,
    posCone,
    posConeHalo,
    posFlow,
    negLine,
    negShaft,
    negShaftHalo,
    negCone,
    negConeHalo,
    negFlow,
    tetherLine,
    glowMaterials,
    initialized: false,
    dirX: 1,
    dirY: 0,
    dirZ: 0,
    length: 1,
    coneScale: 0.8,
    tetherReach: 0,
    phaseOffset,
  };
}

function updateBipolarPair(
  pair: BipolarVectorPair,
  dirX: number,
  dirY: number,
  dirZ: number,
  surfaceOffset: number,
  targetLength: number,
  targetConeScale: number,
  targetTetherReach: number,
  dt: number,
  elapsedSec: number,
  energyNorm: number,
  reducedMotion: boolean,
  forceSnap: boolean
): void {
  const snapNow = forceSnap || !pair.initialized || reducedMotion;
  if (snapNow) {
    pair.initialized = true;
    pair.dirX = dirX;
    pair.dirY = dirY;
    pair.dirZ = dirZ;
    pair.length = targetLength;
    pair.coneScale = targetConeScale;
    pair.tetherReach = targetTetherReach;
  } else {
    const dirLambda = 12.5;
    const scalarLambda = 10.5;
    dampUnitVector3(
      pair.dirX,
      pair.dirY,
      pair.dirZ,
      dirX,
      dirY,
      dirZ,
      dirLambda,
      dt,
      _dampDirOut
    );
    pair.dirX = _dampDirOut.x;
    pair.dirY = _dampDirOut.y;
    pair.dirZ = _dampDirOut.z;
    pair.length = dampScalar(pair.length, targetLength, scalarLambda, dt);
    pair.coneScale = dampScalar(pair.coneScale, targetConeScale, scalarLambda, dt);
    pair.tetherReach = dampScalar(pair.tetherReach, targetTetherReach, scalarLambda, dt);
  }

  const reducedFloat = reducedMotion ? 1.0 : 0.0;
  for (let i = 0; i < pair.glowMaterials.length; i++) {
    const mat = pair.glowMaterials[i];
    mat.uniforms.uTime.value = elapsedSec;
    mat.uniforms.uEnergy.value = energyNorm;
    mat.uniforms.uReducedMotion.value = reducedFloat;
  }

  const pulse = computeVectorGlowPulse(elapsedSec, pair.phaseOffset, energyNorm, reducedMotion);

  _dirVec.set(pair.dirX, pair.dirY, pair.dirZ).normalize();
  _negDirVec.copy(_dirVec).negate();

  const coneScale = pair.coneScale;
  const length = pair.length;
  const coneH = 0.44 * coneScale;
  const shaftLen = Math.max(0.18, length - coneH * 0.55);
  const shaftEnd = surfaceOffset + shaftLen;
  const tipDist = surfaceOffset + length;
  const shaftRadScale = THREE.MathUtils.clamp(coneScale * 0.95, 0.55, 1.45);
  const haloRadScale = shaftRadScale * pulse.haloScale;

  // Sub-perturber (+dir) core line, glowing shaft, halo & arrowhead
  const posAttr = pair.posLine.geometry.getAttribute('position') as THREE.BufferAttribute;
  posAttr.setXYZ(0, _dirVec.x * surfaceOffset, _dirVec.y * surfaceOffset, _dirVec.z * surfaceOffset);
  posAttr.setXYZ(1, _dirVec.x * shaftEnd, _dirVec.y * shaftEnd, _dirVec.z * shaftEnd);
  posAttr.needsUpdate = true;

  _quatTmp.setFromUnitVectors(_upY, _dirVec);

  pair.posShaft.position.copy(_dirVec).multiplyScalar(surfaceOffset);
  pair.posShaft.quaternion.copy(_quatTmp);
  pair.posShaft.scale.set(shaftRadScale, shaftLen, shaftRadScale);

  pair.posShaftHalo.position.copy(_dirVec).multiplyScalar(surfaceOffset);
  pair.posShaftHalo.quaternion.copy(_quatTmp);
  pair.posShaftHalo.scale.set(haloRadScale, shaftLen, haloRadScale);

  const posConeScale = coneScale * (1 + (pulse.haloScale - 1) * 0.28);
  pair.posCone.position.copy(_dirVec).multiplyScalar(tipDist - coneH * 0.45);
  pair.posCone.quaternion.copy(_quatTmp);
  pair.posCone.scale.setScalar(posConeScale);

  pair.posConeHalo.position.copy(_dirVec).multiplyScalar(tipDist - coneH * 0.48);
  pair.posConeHalo.quaternion.copy(_quatTmp);
  pair.posConeHalo.scale.setScalar(coneScale * pulse.haloScale);

  const flowSpan = Math.max(0.24, shaftLen + coneH * 0.65);
  pair.posFlow.points.quaternion.copy(_quatTmp);
  pair.posFlow.material.uniforms.uTime.value = elapsedSec;
  pair.posFlow.material.uniforms.uEnergy.value = energyNorm;
  pair.posFlow.material.uniforms.uReducedMotion.value = reducedFloat;
  pair.posFlow.material.uniforms.uStartOffset.value = surfaceOffset;
  pair.posFlow.material.uniforms.uFlowLength.value = flowSpan;
  pair.posFlow.material.uniforms.uSwirlRadius.value = Math.max(0.05, shaftRadScale * 0.14);

  // Anti-perturber (-dir) core line, glowing shaft, halo & arrowhead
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

  _quatTmp.setFromUnitVectors(_upY, _negDirVec);

  pair.negShaft.position.copy(_negDirVec).multiplyScalar(surfaceOffset);
  pair.negShaft.quaternion.copy(_quatTmp);
  pair.negShaft.scale.set(shaftRadScale * 0.92, shaftLen, shaftRadScale * 0.92);

  pair.negShaftHalo.position.copy(_negDirVec).multiplyScalar(surfaceOffset);
  pair.negShaftHalo.quaternion.copy(_quatTmp);
  pair.negShaftHalo.scale.set(haloRadScale * 0.92, shaftLen, haloRadScale * 0.92);

  pair.negCone.position.copy(_negDirVec).multiplyScalar(tipDist - coneH * 0.45);
  pair.negCone.quaternion.copy(_quatTmp);
  pair.negCone.scale.setScalar(posConeScale * 0.92);

  pair.negConeHalo.position.copy(_negDirVec).multiplyScalar(tipDist - coneH * 0.48);
  pair.negConeHalo.quaternion.copy(_quatTmp);
  pair.negConeHalo.scale.setScalar(coneScale * 0.92 * pulse.haloScale);

  pair.negFlow.points.quaternion.copy(_quatTmp);
  pair.negFlow.material.uniforms.uTime.value = elapsedSec;
  pair.negFlow.material.uniforms.uEnergy.value = energyNorm;
  pair.negFlow.material.uniforms.uReducedMotion.value = reducedFloat;
  pair.negFlow.material.uniforms.uStartOffset.value = surfaceOffset;
  pair.negFlow.material.uniforms.uFlowLength.value = flowSpan;
  pair.negFlow.material.uniforms.uSwirlRadius.value = Math.max(0.045, shaftRadScale * 0.125);

  // Sightline tether from sub-perturber tip toward star / orbiting moon
  const tetherAttr = pair.tetherLine.geometry.getAttribute('position') as THREE.BufferAttribute;
  if (pair.tetherReach > tipDist + 0.15) {
    pair.tetherLine.visible = true;
    tetherAttr.setXYZ(
      0,
      _dirVec.x * (tipDist + 0.08),
      _dirVec.y * (tipDist + 0.08),
      _dirVec.z * (tipDist + 0.08)
    );
    tetherAttr.setXYZ(
      1,
      _dirVec.x * pair.tetherReach,
      _dirVec.y * pair.tetherReach,
      _dirVec.z * pair.tetherReach
    );
    tetherAttr.needsUpdate = true;
  } else {
    pair.tetherLine.visible = false;
  }
}

function disposeBipolarPair(pair: BipolarVectorPair): void {
  const disposeMesh = (m: THREE.Mesh) => {
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  };
  const disposeLine = (l: THREE.Line) => {
    l.geometry.dispose();
    (l.material as THREE.Material).dispose();
  };
  disposeLine(pair.posLine);
  disposeLine(pair.negLine);
  disposeLine(pair.tetherLine);
  disposeMesh(pair.posShaft);
  disposeMesh(pair.posShaftHalo);
  disposeMesh(pair.posCone);
  disposeMesh(pair.posConeHalo);
  disposeMesh(pair.negShaft);
  disposeMesh(pair.negShaftHalo);
  disposeMesh(pair.negCone);
  disposeMesh(pair.negConeHalo);
  pair.posFlow.geometry.dispose();
  pair.posFlow.material.dispose();
  pair.negFlow.geometry.dispose();
  pair.negFlow.material.dispose();
}

/**
 * Builds the real-time 3D Tidal Forces vector overlay anchored to the currently focused
 * planet, visualizing:
 * 1. Primary star bipolar tidal acceleration vectors (warm amber, pulsing glow + smooth interpolation)
 * 2. Nearby moon bipolar tidal acceleration vectors + orbital tethers (crisp sky cyan, pulsing glow)
 * 3. Superposed 16-vector quadrupole tidal acceleration field ring (magenta stretch / blue compression)
 * 4. Smoothly deformed quadrupole tidal bulge contour reacting live to Spring/Neap phases
 */
export function buildTidalForcesOverlayGroup(): BuiltTidalForcesOverlay {
  const root = new THREE.Group();
  root.name = 'tidal-forces-overlay';
  root.visible = false;

  // 1. Primary Star bipolar tidal vectors (warm amber/gold)
  const starPair = createBipolarVectorPair(0xd97706, 0xfbbf24, 0.36, 0.0);
  root.add(starPair.group);

  // 2. Pool of Moon bipolar tidal vectors (crisp cyan-sky)
  const moonPairs: BipolarVectorPair[] = [];
  for (let i = 0; i < MAX_TIDAL_MOONS; i++) {
    const mp = createBipolarVectorPair(0x0284c7, 0x38bdf8, 0.42, 1.35 + i * 0.95);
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

  const fieldVectorsMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fieldVectors = new THREE.LineSegments(fieldGeo, fieldVectorsMat);
  fieldVectors.frustumCulled = false;
  fieldVectors.renderOrder = 9;
  root.add(fieldVectors);

  const fieldTipGeo = new THREE.ConeGeometry(0.068, 0.2, 10);
  const fieldTipHaloGeo = new THREE.ConeGeometry(0.115, 0.27, 10, 1, true);
  const fieldTipMeshes: THREE.Mesh[] = [];
  const fieldTipHalos: THREE.Mesh[] = [];
  const fieldSmoothStates: FieldArrowSmoothState[] = [];

  for (let i = 0; i < FIELD_RING_SAMPLES; i++) {
    const tipMat = createSmoothVectorGlowMaterial({
      baseColor: 0xc026d3,
      tipColor: 0xf5d0fe,
      isHalo: false,
      isCone: true,
      baseOpacity: 0.92,
      phaseOffset: (i / FIELD_RING_SAMPLES) * Math.PI * 2,
    });
    const tip = new THREE.Mesh(fieldTipGeo.clone(), tipMat);
    tip.renderOrder = 10;
    root.add(tip);
    fieldTipMeshes.push(tip);

    const haloMat = createSmoothVectorGlowMaterial({
      baseColor: 0xc026d3,
      tipColor: 0xf5d0fe,
      isHalo: true,
      isCone: true,
      baseOpacity: 0.56,
      phaseOffset: (i / FIELD_RING_SAMPLES) * Math.PI * 2,
    });
    const halo = new THREE.Mesh(fieldTipHaloGeo.clone(), haloMat);
    halo.renderOrder = 9;
    root.add(halo);
    fieldTipHalos.push(halo);

    fieldSmoothStates.push({
      initialized: false,
      dirX: 1,
      dirY: 0,
      dirZ: 0,
      len: 0.4,
      normMag: 0.5,
    });
  }
  fieldTipGeo.dispose();
  fieldTipHaloGeo.dispose();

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

  const bulgeContourMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bulgeContour = new THREE.LineLoop(bulgeGeo, bulgeContourMat);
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

  const stretchBaseColor = new THREE.Color(0xc026d3);
  const stretchTipColor = new THREE.Color(0xf5d0fe);
  const compressBaseColor = new THREE.Color(0x2563eb);
  const compressTipColor = new THREE.Color(0x93c5fd);
  const stretchColor = new THREE.Color(0xe879f9);
  const compressColor = new THREE.Color(0x60a5fa);

  let lastPlanetId = '';

  const resetSmoothing = () => {
    starPair.initialized = false;
    for (let m = 0; m < moonPairs.length; m++) {
      moonPairs[m].initialized = false;
    }
    for (let s = 0; s < fieldSmoothStates.length; s++) {
      fieldSmoothStates[s].initialized = false;
    }
  };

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
      dt = 0.016,
      reducedMotion = false,
    } = input;

    if (!visible || !planet) {
      if (root.visible) resetSmoothing();
      root.visible = false;
      snapshot.active = false;
      snapshot.hasDominantMoonTip = false;
      return;
    }

    const starDistScene = Math.hypot(planetX, planetY, planetZ);
    if (starDistScene < 1e-4) {
      if (root.visible) resetSmoothing();
      root.visible = false;
      snapshot.active = false;
      snapshot.hasDominantMoonTip = false;
      return;
    }

    const planetSwitched = planet.id !== lastPlanetId;
    if (planetSwitched) {
      resetSmoothing();
      lastPlanetId = planet.id;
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

    // 1. Update Primary Star bipolar tidal vectors (smoothly interpolated + pulsing glow)
    const starLen = computeTidalVectorLength(starAccelMs2, maxSourceAccel, visR);
    const starTetherReach = Math.min(
      starDistScene * 0.55,
      surfaceOffset + starLen + Math.max(2.6, visR * 3.0)
    );
    const starEnergyNorm = THREE.MathUtils.clamp(
      starAccelMs2 / Math.max(1e-30, maxSourceAccel),
      0.25,
      1.0
    );
    updateBipolarPair(
      starPair,
      starDirX,
      starDirY,
      starDirZ,
      surfaceOffset,
      starLen,
      baseConeScale,
      starTetherReach,
      dt,
      elapsedSec,
      starEnergyNorm,
      reducedMotion,
      planetSwitched
    );

    const starTipDist = surfaceOffset + starPair.length + 0.16;
    snapshot.starTipX = planetX + starPair.dirX * starTipDist;
    snapshot.starTipY = planetY + starPair.dirY * starTipDist;
    snapshot.starTipZ = planetZ + starPair.dirZ * starTipDist;

    // 2. Update Nearby Moon bipolar tidal vectors + tethers
    snapshot.hasDominantMoonTip = false;
    for (let m = 0; m < MAX_TIDAL_MOONS; m++) {
      const mp = moonPairs[m];
      if (m >= clampedMoonCount) {
        mp.group.visible = false;
        mp.initialized = false;
        continue;
      }
      const mc = moons[m];
      const dx = mc.worldX - planetX;
      const dy = mc.worldY - planetY;
      const dz = mc.worldZ - planetZ;
      const dScene = Math.hypot(dx, dy, dz);
      if (dScene < 1e-4) {
        mp.group.visible = false;
        mp.initialized = false;
        continue;
      }
      const uX = dx / dScene;
      const uY = dy / dScene;
      const uZ = dz / dScene;
      const moonAccel = computeMoonTidalAccelerationMs2(mc.spec, planet);
      const rawMoonLen = computeTidalVectorLength(moonAccel, maxSourceAccel, visR);
      const maxAllowableMoonLen = Math.max(
        0.45,
        dScene - surfaceOffset - mc.spec.radiusScene * 1.45
      );
      const moonLen = Math.min(rawMoonLen, maxAllowableMoonLen);
      const moonConeScale = baseConeScale * (m === dominantMoonIdx ? 0.96 : 0.78);
      const tetherEnd = Math.max(0, dScene - mc.spec.radiusScene * 1.3);
      const moonEnergyNorm = THREE.MathUtils.clamp(
        moonAccel / Math.max(1e-30, maxSourceAccel),
        0.2,
        1.0
      );

      mp.group.visible = true;
      updateBipolarPair(
        mp,
        uX,
        uY,
        uZ,
        surfaceOffset,
        moonLen,
        moonConeScale,
        tetherEnd,
        dt,
        elapsedSec,
        moonEnergyNorm,
        reducedMotion,
        planetSwitched
      );

      if (m === dominantMoonIdx) {
        const mTipDist = surfaceOffset + mp.length + 0.14;
        snapshot.hasDominantMoonTip = true;
        snapshot.moonTipX = planetX + mp.dirX * mTipDist;
        snapshot.moonTipY = planetY + mp.dirY * mTipDist;
        snapshot.moonTipZ = planetZ + mp.dirZ * mTipDist;
        _domMoonDirObj.x = uX;
        _domMoonDirObj.y = uY;
        _domMoonDirObj.z = uZ;
      }
    }

    // 3. Update 16-vector Superposed Quadrupole Tidal Field Ring (smoothly damped + pulsing glow)
    const ringRadius = visR * 1.24;
    let peakRingMag = 1e-30;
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
    const reducedFloat = reducedMotion ? 1.0 : 0.0;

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
      const targetNormMag = Math.min(1, mag / peakRingMag);
      const targetVecLen = (0.24 + 0.76 * targetNormMag) * maxFieldArrowLen;

      let tgtDX = nx;
      let tgtDY = 0;
      let tgtDZ = nz;
      if (mag > 1e-32) {
        tgtDX = _fieldOut.x / mag;
        tgtDY = _fieldOut.y / mag;
        tgtDZ = _fieldOut.z / mag;
      }

      const fst = fieldSmoothStates[s];
      if (!fst.initialized || reducedMotion || planetSwitched) {
        fst.initialized = true;
        fst.dirX = tgtDX;
        fst.dirY = tgtDY;
        fst.dirZ = tgtDZ;
        fst.len = targetVecLen;
        fst.normMag = targetNormMag;
      } else {
        dampUnitVector3(
          fst.dirX,
          fst.dirY,
          fst.dirZ,
          tgtDX,
          tgtDY,
          tgtDZ,
          12.0,
          dt,
          _dampDirOut
        );
        fst.dirX = _dampDirOut.x;
        fst.dirY = _dampDirOut.y;
        fst.dirZ = _dampDirOut.z;
        fst.len = dampScalar(fst.len, targetVecLen, 10.5, dt);
        fst.normMag = dampScalar(fst.normMag, targetNormMag, 10.5, dt);
      }

      const samplePulse = computeVectorGlowPulse(
        elapsedSec,
        (s / FIELD_RING_SAMPLES) * Math.PI * 2,
        fst.normMag,
        reducedMotion
      );

      _dirVec.set(fst.dirX, fst.dirY, fst.dirZ);

      const isStretch = radialComp >= 0;
      const startR = isStretch ? ringRadius : ringRadius + fst.len * 0.82;
      _tmpVecA.set(nx * startR, 0, nz * startR);
      _tmpVecB.copy(_tmpVecA).addScaledVector(_dirVec, fst.len);

      const vBase = s * 2;
      fieldPosAttr.setXYZ(vBase, _tmpVecA.x, _tmpVecA.y, _tmpVecA.z);
      fieldPosAttr.setXYZ(vBase + 1, _tmpVecB.x, _tmpVecB.y, _tmpVecB.z);

      const col = isStretch ? stretchColor : compressColor;
      const dim = (0.48 + 0.52 * fst.normMag) * samplePulse.shimmerOpacity;
      fieldColAttr.setXYZ(vBase, col.r * 0.45 * dim, col.g * 0.45 * dim, col.b * 0.45 * dim);
      fieldColAttr.setXYZ(vBase + 1, col.r * dim, col.g * dim, col.b * dim);

      _quatTmp.setFromUnitVectors(_upY, _dirVec);
      const baseTipScale = fieldTipScale * (0.68 + 0.35 * fst.normMag);

      const tip = fieldTipMeshes[s];
      tip.position.copy(_tmpVecB);
      tip.quaternion.copy(_quatTmp);
      tip.scale.setScalar(baseTipScale * (1 + (samplePulse.haloScale - 1) * 0.25));
      const tipMat = tip.material as THREE.ShaderMaterial;
      tipMat.uniforms.uTime.value = elapsedSec;
      tipMat.uniforms.uEnergy.value = fst.normMag;
      tipMat.uniforms.uReducedMotion.value = reducedFloat;
      (tipMat.uniforms.uBaseColor.value as THREE.Color).copy(
        isStretch ? stretchBaseColor : compressBaseColor
      );
      (tipMat.uniforms.uTipColor.value as THREE.Color).copy(
        isStretch ? stretchTipColor : compressTipColor
      );

      const halo = fieldTipHalos[s];
      halo.position.copy(_tmpVecB);
      halo.quaternion.copy(_quatTmp);
      halo.scale.setScalar(baseTipScale * samplePulse.haloScale);
      const haloMat = halo.material as THREE.ShaderMaterial;
      haloMat.uniforms.uTime.value = elapsedSec;
      haloMat.uniforms.uEnergy.value = fst.normMag;
      haloMat.uniforms.uReducedMotion.value = reducedFloat;
      (haloMat.uniforms.uBaseColor.value as THREE.Color).copy(
        isStretch ? stretchBaseColor : compressBaseColor
      );
      (haloMat.uniforms.uTipColor.value as THREE.Color).copy(
        isStretch ? stretchTipColor : compressTipColor
      );
    }
    fieldPosAttr.needsUpdate = true;
    fieldColAttr.needsUpdate = true;

    // 4. Update smooth Quadrupole Tidal Bulge Contour
    const totalPeakSum = starAccelMs2 + totalMoonAccelMs2;
    const bulgeBaseR = visR * 1.38;
    const bulgeAmp = visR * 0.36;
    const bulgePulse = computeVectorGlowPulse(elapsedSec, 0.4, 0.55, reducedMotion);
    bulgeContourMat.opacity = 0.54 + 0.16 * bulgePulse.shimmerOpacity;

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

  const dispose = () => {
    disposeBipolarPair(starPair);
    for (const mp of moonPairs) {
      disposeBipolarPair(mp);
    }
    fieldGeo.dispose();
    fieldVectorsMat.dispose();
    for (const tip of fieldTipMeshes) {
      tip.geometry.dispose();
      (tip.material as THREE.Material).dispose();
    }
    for (const halo of fieldTipHalos) {
      halo.geometry.dispose();
      (halo.material as THREE.Material).dispose();
    }
    bulgeGeo.dispose();
    bulgeContourMat.dispose();
  };

  return {
    root,
    snapshot,
    update,
    dispose,
  };
}
