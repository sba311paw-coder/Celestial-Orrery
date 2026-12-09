import * as THREE from 'three';
import {
  computeGravityAccelArrowDimensions,
  computeVectorGlowPulse,
  computeVelocityArrowDimensions,
  dampScalar,
  dampUnitVector3,
  hashBodyIdToPhase,
  speedNormToVelocityColor,
} from '../data/velocityVectors';
import {
  buildFieldParticleFlowCloud,
  createInstancedSmoothVectorMaterial,
} from './vectorFlowShaders';

/**
 * Maximum number of simultaneous orbiting body velocity vectors (planets + moons)
 * supported by the pre-allocated InstancedMesh pool.
 */
export const MAX_VELOCITY_FIELD_INSTANCES = 48;

export interface VelocityVectorEntry {
  id: string;
  posX: number;
  posY: number;
  posZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  bodyRadius: number;
  speedNorm: number;
  isMoon: boolean;
  /** Optional unit direction pointing toward the gravitational parent (centripetal acceleration) */
  accelDirX?: number;
  accelDirY?: number;
  accelDirZ?: number;
  /** Optional normalized gravitational acceleration strength in `[0, 1]` */
  accelNorm?: number;
}

export interface AllVelocityVectorsOverlay {
  root: THREE.Group;
  /** Pre-allocated world-space arrow tip positions keyed by entry index (zero GC) */
  tipPositions: THREE.Vector3[];
  activeCount: number;
  update: (
    visible: boolean,
    entries: readonly VelocityVectorEntry[],
    count: number,
    dt?: number,
    elapsedSec?: number,
    prefersReducedMotion?: boolean
  ) => void;
  dispose: () => void;
}

interface SmoothedBodyVectorState {
  initialized: boolean;
  lastSeenFrame: number;
  phaseOffset: number;
  // Smoothed velocity vector state
  velDirX: number;
  velDirY: number;
  velDirZ: number;
  velStartOffset: number;
  velShaftLen: number;
  velHeadLen: number;
  velHeadRad: number;
  velShaftRad: number;
  velSpeedNorm: number;
  velR: number;
  velG: number;
  velB: number;
  // Smoothed gravitational acceleration arrow state
  accelInitialized: boolean;
  accelDirX: number;
  accelDirY: number;
  accelDirZ: number;
  accelStartOffset: number;
  accelShaftLen: number;
  accelHeadLen: number;
  accelHeadRad: number;
  accelShaftRad: number;
  accelNorm: number;
}

// Module-scope reusable math temporaries (zero per-frame GC allocations)
const _upAxis = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _dampOut = { x: 0, y: 1, z: 0 };

// Warm golden-coral spectrum for centripetal gravitational acceleration arrows
const ACCEL_BASE_R = 0.98;
const ACCEL_BASE_G = 0.45;
const ACCEL_BASE_B = 0.18;
const ACCEL_PEAK_R = 1.0;
const ACCEL_PEAK_G = 0.84;
const ACCEL_PEAK_B = 0.32;

function attachInstanceGlowAttributes(
  geo: THREE.BufferGeometry,
  maxInstances: number,
  isConeFlag: number
): {
  colorAttr: THREE.InstancedBufferAttribute;
  pulseAttr: THREE.InstancedBufferAttribute;
} {
  const colorArr = new Float32Array(maxInstances * 3);
  const pulseArr = new Float32Array(maxInstances * 3);
  for (let i = 0; i < maxInstances; i++) {
    colorArr[i * 3] = 0.22;
    colorArr[i * 3 + 1] = 0.74;
    colorArr[i * 3 + 2] = 0.97;
    pulseArr[i * 3] = 0;
    pulseArr[i * 3 + 1] = 0.5;
    pulseArr[i * 3 + 2] = isConeFlag;
  }
  const colorAttr = new THREE.InstancedBufferAttribute(colorArr, 3);
  colorAttr.setUsage(THREE.DynamicDrawUsage);
  const pulseAttr = new THREE.InstancedBufferAttribute(pulseArr, 3);
  pulseAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aInstColor', colorAttr);
  geo.setAttribute('aInstPulse', pulseAttr);
  return { colorAttr, pulseAttr };
}

/**
 * Builds an instanced 3D velocity vector & gravitational acceleration field overlay
 * that renders smoothly interpolated arrows with C-infinity smooth dual-harmonic
 * pulsing glow shaders, volumetric additive halos, and single-draw-call GPU helical
 * particle flow streams for all orbiting bodies (planets and moons).
 */
export function buildAllVelocityVectorsOverlay(
  maxInstances = MAX_VELOCITY_FIELD_INSTANCES
): AllVelocityVectorsOverlay {
  const root = new THREE.Group();
  root.name = 'all-velocity-vectors-overlay';
  root.visible = false;

  // --- Velocity vector instanced meshes (core shaft, core cone, halo shaft, halo cone) ---
  const velShaftGeo = new THREE.CylinderGeometry(0.84, 1.0, 1.0, 12, 1, false);
  velShaftGeo.translate(0, 0.5, 0);
  const velShaftAttrs = attachInstanceGlowAttributes(velShaftGeo, maxInstances, 0.0);
  const velShaftMat = createInstancedSmoothVectorMaterial(false, 0.9);
  const velShaftsMesh = new THREE.InstancedMesh(velShaftGeo, velShaftMat, maxInstances);
  velShaftsMesh.count = 0;
  velShaftsMesh.frustumCulled = false;
  velShaftsMesh.renderOrder = 9;
  root.add(velShaftsMesh);

  const velShaftHaloGeo = new THREE.CylinderGeometry(1.0, 1.12, 1.0, 12, 1, true);
  velShaftHaloGeo.translate(0, 0.5, 0);
  const velShaftHaloAttrs = attachInstanceGlowAttributes(velShaftHaloGeo, maxInstances, 0.0);
  const velShaftHaloMat = createInstancedSmoothVectorMaterial(true, 0.56);
  const velShaftHalosMesh = new THREE.InstancedMesh(velShaftHaloGeo, velShaftHaloMat, maxInstances);
  velShaftHalosMesh.count = 0;
  velShaftHalosMesh.frustumCulled = false;
  velShaftHalosMesh.renderOrder = 8;
  root.add(velShaftHalosMesh);

  const velConeGeo = new THREE.ConeGeometry(1.0, 1.0, 16, 1, false);
  velConeGeo.translate(0, 0.5, 0);
  const velConeAttrs = attachInstanceGlowAttributes(velConeGeo, maxInstances, 1.0);
  const velConeMat = createInstancedSmoothVectorMaterial(false, 0.96);
  const velConesMesh = new THREE.InstancedMesh(velConeGeo, velConeMat, maxInstances);
  velConesMesh.count = 0;
  velConesMesh.frustumCulled = false;
  velConesMesh.renderOrder = 10;
  root.add(velConesMesh);

  const velConeHaloGeo = new THREE.ConeGeometry(1.0, 1.0, 14, 1, true);
  velConeHaloGeo.translate(0, 0.5, 0);
  const velConeHaloAttrs = attachInstanceGlowAttributes(velConeHaloGeo, maxInstances, 1.0);
  const velConeHaloMat = createInstancedSmoothVectorMaterial(true, 0.62);
  const velConeHalosMesh = new THREE.InstancedMesh(velConeHaloGeo, velConeHaloMat, maxInstances);
  velConeHalosMesh.count = 0;
  velConeHalosMesh.frustumCulled = false;
  velConeHalosMesh.renderOrder = 9;
  root.add(velConeHalosMesh);

  // --- Gravitational acceleration instanced meshes (radial inward centripetal pull) ---
  const accelShaftGeo = new THREE.CylinderGeometry(0.82, 1.0, 1.0, 10, 1, false);
  accelShaftGeo.translate(0, 0.5, 0);
  const accelShaftAttrs = attachInstanceGlowAttributes(accelShaftGeo, maxInstances, 0.0);
  const accelShaftMat = createInstancedSmoothVectorMaterial(false, 0.86);
  const accelShaftsMesh = new THREE.InstancedMesh(accelShaftGeo, accelShaftMat, maxInstances);
  accelShaftsMesh.count = 0;
  accelShaftsMesh.frustumCulled = false;
  accelShaftsMesh.renderOrder = 9;
  root.add(accelShaftsMesh);

  const accelShaftHaloGeo = new THREE.CylinderGeometry(1.0, 1.15, 1.0, 10, 1, true);
  accelShaftHaloGeo.translate(0, 0.5, 0);
  const accelShaftHaloAttrs = attachInstanceGlowAttributes(accelShaftHaloGeo, maxInstances, 0.0);
  const accelShaftHaloMat = createInstancedSmoothVectorMaterial(true, 0.54);
  const accelShaftHalosMesh = new THREE.InstancedMesh(
    accelShaftHaloGeo,
    accelShaftHaloMat,
    maxInstances
  );
  accelShaftHalosMesh.count = 0;
  accelShaftHalosMesh.frustumCulled = false;
  accelShaftHalosMesh.renderOrder = 8;
  root.add(accelShaftHalosMesh);

  const accelConeGeo = new THREE.ConeGeometry(1.0, 1.0, 14, 1, false);
  accelConeGeo.translate(0, 0.5, 0);
  const accelConeAttrs = attachInstanceGlowAttributes(accelConeGeo, maxInstances, 1.0);
  const accelConeMat = createInstancedSmoothVectorMaterial(false, 0.94);
  const accelConesMesh = new THREE.InstancedMesh(accelConeGeo, accelConeMat, maxInstances);
  accelConesMesh.count = 0;
  accelConesMesh.frustumCulled = false;
  accelConesMesh.renderOrder = 10;
  root.add(accelConesMesh);

  const accelConeHaloGeo = new THREE.ConeGeometry(1.0, 1.0, 12, 1, true);
  accelConeHaloGeo.translate(0, 0.5, 0);
  const accelConeHaloAttrs = attachInstanceGlowAttributes(accelConeHaloGeo, maxInstances, 1.0);
  const accelConeHaloMat = createInstancedSmoothVectorMaterial(true, 0.6);
  const accelConeHalosMesh = new THREE.InstancedMesh(
    accelConeHaloGeo,
    accelConeHaloMat,
    maxInstances
  );
  accelConeHalosMesh.count = 0;
  accelConeHalosMesh.frustumCulled = false;
  accelConeHalosMesh.renderOrder = 9;
  root.add(accelConeHalosMesh);

  // --- GPU Particle Flow Clouds (2 draw calls total for all velocity + acceleration streams) ---
  const velFlowCloud = buildFieldParticleFlowCloud({
    maxVectors: maxInstances,
    particlesPerVector: 10,
    pointSize: 2.7,
    opacity: 0.9,
  });
  root.add(velFlowCloud.points);

  const accelFlowCloud = buildFieldParticleFlowCloud({
    maxVectors: maxInstances,
    particlesPerVector: 7,
    pointSize: 2.45,
    opacity: 0.86,
  });
  root.add(accelFlowCloud.points);

  // --- Dynamic LineSegments core spine (velocity + acceleration spines for crisp overview zoom) ---
  const maxSpineSegments = maxInstances * 2;
  const linePosArr = new Float32Array(maxSpineSegments * 2 * 3);
  const lineColArr = new Float32Array(maxSpineSegments * 2 * 3);
  const lineGeo = new THREE.BufferGeometry();
  const linePosAttr = new THREE.BufferAttribute(linePosArr, 3);
  linePosAttr.setUsage(THREE.DynamicDrawUsage);
  const lineColAttr = new THREE.BufferAttribute(lineColArr, 3);
  lineColAttr.setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute('position', linePosAttr);
  lineGeo.setAttribute('color', lineColAttr);
  lineGeo.setDrawRange(0, 0);

  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreLines = new THREE.LineSegments(lineGeo, lineMat);
  coreLines.frustumCulled = false;
  coreLines.renderOrder = 10;
  root.add(coreLines);

  // Pre-allocate world tip positions for optional DOM speed readout projection
  const tipPositions: THREE.Vector3[] = Array.from(
    { length: maxInstances },
    () => new THREE.Vector3()
  );

  // Persistent per-body smooth interpolation map (reuses objects, zero per-frame allocations)
  const smoothStates = new Map<string, SmoothedBodyVectorState>();
  let frameCounter = 0;

  const getOrCreateState = (id: string): SmoothedBodyVectorState => {
    let st = smoothStates.get(id);
    if (!st) {
      st = {
        initialized: false,
        lastSeenFrame: -1,
        phaseOffset: hashBodyIdToPhase(id),
        velDirX: 0,
        velDirY: 0,
        velDirZ: 1,
        velStartOffset: 1,
        velShaftLen: 1,
        velHeadLen: 0.4,
        velHeadRad: 0.16,
        velShaftRad: 0.05,
        velSpeedNorm: 0.5,
        velR: 0.22,
        velG: 0.74,
        velB: 0.97,
        accelInitialized: false,
        accelDirX: -1,
        accelDirY: 0,
        accelDirZ: 0,
        accelStartOffset: 1,
        accelShaftLen: 0.8,
        accelHeadLen: 0.32,
        accelHeadRad: 0.14,
        accelShaftRad: 0.04,
        accelNorm: 0.4,
      };
      smoothStates.set(id, st);
    }
    return st;
  };

  const allShaderMats = [
    velShaftMat,
    velShaftHaloMat,
    velConeMat,
    velConeHaloMat,
    accelShaftMat,
    accelShaftHaloMat,
    accelConeMat,
    accelConeHaloMat,
  ];

  const overlay: AllVelocityVectorsOverlay = {
    root,
    tipPositions,
    activeCount: 0,
    update(
      visible,
      entries,
      count,
      dt = 0.016,
      elapsedSec = 0,
      prefersReducedMotion = false
    ) {
      if (!visible || count <= 0) {
        if (root.visible) {
          smoothStates.forEach((st) => {
            st.initialized = false;
            st.accelInitialized = false;
          });
        }
        root.visible = false;
        overlay.activeCount = 0;
        velShaftsMesh.count = 0;
        velShaftHalosMesh.count = 0;
        velConesMesh.count = 0;
        velConeHalosMesh.count = 0;
        accelShaftsMesh.count = 0;
        accelShaftHalosMesh.count = 0;
        accelConesMesh.count = 0;
        accelConeHalosMesh.count = 0;
        velFlowCloud.commit(0, elapsedSec, prefersReducedMotion);
        accelFlowCloud.commit(0, elapsedSec, prefersReducedMotion);
        lineGeo.setDrawRange(0, 0);
        return;
      }

      root.visible = true;
      frameCounter++;

      const reducedFloat = prefersReducedMotion ? 1.0 : 0.0;
      for (let m = 0; m < allShaderMats.length; m++) {
        allShaderMats[m].uniforms.uTime.value = elapsedSec;
        allShaderMats[m].uniforms.uReducedMotion.value = reducedFloat;
      }

      const dirLambda = prefersReducedMotion ? 1000 : 12.5;
      const scalarLambda = prefersReducedMotion ? 1000 : 10.5;
      const colorLambda = prefersReducedMotion ? 1000 : 9.0;

      const limit = Math.min(count, maxInstances);
      let velWritten = 0;
      let accelWritten = 0;
      let spineWritten = 0;

      for (let i = 0; i < limit; i++) {
        const entry = entries[i];
        const lenSq =
          entry.dirX * entry.dirX + entry.dirY * entry.dirY + entry.dirZ * entry.dirZ;
        if (lenSq < 1e-8) continue;

        const invLen = 1 / Math.sqrt(lenSq);
        const tgtDirX = entry.dirX * invLen;
        const tgtDirY = entry.dirY * invLen;
        const tgtDirZ = entry.dirZ * invLen;

        const dims = computeVelocityArrowDimensions(
          entry.bodyRadius,
          entry.speedNorm,
          entry.isMoon
        );
        const rgb = speedNormToVelocityColor(entry.speedNorm);

        const st = getOrCreateState(entry.id);
        const snapNow =
          !st.initialized ||
          prefersReducedMotion ||
          frameCounter - st.lastSeenFrame > 3;

        if (snapNow) {
          st.initialized = true;
          st.velDirX = tgtDirX;
          st.velDirY = tgtDirY;
          st.velDirZ = tgtDirZ;
          st.velStartOffset = dims.startOffset;
          st.velShaftLen = dims.shaftLength;
          st.velHeadLen = dims.headLength;
          st.velHeadRad = dims.headRadius;
          st.velShaftRad = dims.shaftRadius;
          st.velSpeedNorm = entry.speedNorm;
          st.velR = rgb.r;
          st.velG = rgb.g;
          st.velB = rgb.b;
        } else {
          dampUnitVector3(
            st.velDirX,
            st.velDirY,
            st.velDirZ,
            tgtDirX,
            tgtDirY,
            tgtDirZ,
            dirLambda,
            dt,
            _dampOut
          );
          st.velDirX = _dampOut.x;
          st.velDirY = _dampOut.y;
          st.velDirZ = _dampOut.z;

          st.velStartOffset = dampScalar(st.velStartOffset, dims.startOffset, scalarLambda, dt);
          st.velShaftLen = dampScalar(st.velShaftLen, dims.shaftLength, scalarLambda, dt);
          st.velHeadLen = dampScalar(st.velHeadLen, dims.headLength, scalarLambda, dt);
          st.velHeadRad = dampScalar(st.velHeadRad, dims.headRadius, scalarLambda, dt);
          st.velShaftRad = dampScalar(st.velShaftRad, dims.shaftRadius, scalarLambda, dt);
          st.velSpeedNorm = dampScalar(st.velSpeedNorm, entry.speedNorm, scalarLambda, dt);
          st.velR = dampScalar(st.velR, rgb.r, colorLambda, dt);
          st.velG = dampScalar(st.velG, rgb.g, colorLambda, dt);
          st.velB = dampScalar(st.velB, rgb.b, colorLambda, dt);
        }
        st.lastSeenFrame = frameCounter;

        const velPulse = computeVectorGlowPulse(
          elapsedSec,
          st.phaseOffset,
          st.velSpeedNorm,
          prefersReducedMotion
        );

        _dir.set(st.velDirX, st.velDirY, st.velDirZ);
        _quat.setFromUnitVectors(_upAxis, _dir);

        // Velocity shaft transform
        const startX = entry.posX + _dir.x * st.velStartOffset;
        const startY = entry.posY + _dir.y * st.velStartOffset;
        const startZ = entry.posZ + _dir.z * st.velStartOffset;

        _pos.set(startX, startY, startZ);
        _scale.set(st.velShaftRad, st.velShaftLen, st.velShaftRad);
        _mat4.compose(_pos, _quat, _scale);
        velShaftsMesh.setMatrixAt(velWritten, _mat4);

        // Additive outer glow sheath around velocity shaft (breathes smoothly)
        const shaftHaloR = st.velShaftRad * 2.55 * velPulse.haloScale;
        _scale.set(shaftHaloR, st.velShaftLen, shaftHaloR);
        _mat4.compose(_pos, _quat, _scale);
        velShaftHalosMesh.setMatrixAt(velWritten, _mat4);

        // Velocity arrowhead cone placed directly at end of shaft
        const headBaseX = startX + _dir.x * st.velShaftLen;
        const headBaseY = startY + _dir.y * st.velShaftLen;
        const headBaseZ = startZ + _dir.z * st.velShaftLen;
        _pos.set(headBaseX, headBaseY, headBaseZ);
        const conePulseScale = 1 + (velPulse.haloScale - 1) * 0.35;
        _scale.set(
          st.velHeadRad * conePulseScale,
          st.velHeadLen * conePulseScale,
          st.velHeadRad * conePulseScale
        );
        _mat4.compose(_pos, _quat, _scale);
        velConesMesh.setMatrixAt(velWritten, _mat4);

        // Volumetric arrowhead outer halo
        const coneHaloR = st.velHeadRad * 1.65 * velPulse.haloScale;
        const coneHaloL = st.velHeadLen * 1.24 * velPulse.haloScale;
        _pos.set(
          headBaseX - _dir.x * st.velHeadLen * 0.1,
          headBaseY - _dir.y * st.velHeadLen * 0.1,
          headBaseZ - _dir.z * st.velHeadLen * 0.1
        );
        _scale.set(coneHaloR, coneHaloL, coneHaloR);
        _mat4.compose(_pos, _quat, _scale);
        velConeHalosMesh.setMatrixAt(velWritten, _mat4);

        const vR = st.velR;
        const vG = st.velG;
        const vB = st.velB;
        const tipR = Math.min(1, vR * 1.14 + 0.08);
        const tipG = Math.min(1, vG * 1.14 + 0.08);
        const tipB = Math.min(1, vB * 1.14 + 0.08);

        velShaftAttrs.colorAttr.setXYZ(velWritten, vR, vG, vB);
        velShaftHaloAttrs.colorAttr.setXYZ(velWritten, vR, vG, vB);
        velConeAttrs.colorAttr.setXYZ(velWritten, tipR, tipG, tipB);
        velConeHaloAttrs.colorAttr.setXYZ(velWritten, tipR, tipG, tipB);

        velShaftAttrs.pulseAttr.setXYZ(velWritten, st.phaseOffset, st.velSpeedNorm, 0.0);
        velShaftHaloAttrs.pulseAttr.setXYZ(velWritten, st.phaseOffset, st.velSpeedNorm, 0.0);
        velConeAttrs.pulseAttr.setXYZ(velWritten, st.phaseOffset, st.velSpeedNorm, 1.0);
        velConeHaloAttrs.pulseAttr.setXYZ(velWritten, st.phaseOffset, st.velSpeedNorm, 1.0);

        // Feed GPU velocity particle flow cloud along smoothed shaft -> tip
        const totalVelFlowLen = st.velShaftLen + st.velHeadLen * 0.72;
        velFlowCloud.writeVector(
          velWritten,
          startX,
          startY,
          startZ,
          _dir.x * totalVelFlowLen,
          _dir.y * totalVelFlowLen,
          _dir.z * totalVelFlowLen,
          Math.max(0.045, st.velShaftRad * 3.1),
          tipR,
          tipG,
          tipB,
          st.phaseOffset,
          st.velSpeedNorm
        );

        // World-space tip position for speed label anchoring
        const tipX = headBaseX + _dir.x * st.velHeadLen;
        const tipY = headBaseY + _dir.y * st.velHeadLen;
        const tipZ = headBaseZ + _dir.z * st.velHeadLen;
        tipPositions[i].set(tipX, tipY, tipZ);

        // Luminous velocity center spine
        if (spineWritten < maxSpineSegments) {
          const vOff = spineWritten * 6;
          linePosArr[vOff] = startX;
          linePosArr[vOff + 1] = startY;
          linePosArr[vOff + 2] = startZ;
          linePosArr[vOff + 3] = headBaseX;
          linePosArr[vOff + 4] = headBaseY;
          linePosArr[vOff + 5] = headBaseZ;

          const shim = velPulse.shimmerOpacity;
          lineColArr[vOff] = vR * 0.68 * shim;
          lineColArr[vOff + 1] = vG * 0.68 * shim;
          lineColArr[vOff + 2] = vB * 0.68 * shim;
          lineColArr[vOff + 3] = Math.min(1, (vR * 1.18 + 0.1) * shim);
          lineColArr[vOff + 4] = Math.min(1, (vG * 1.18 + 0.1) * shim);
          lineColArr[vOff + 5] = Math.min(1, (vB * 1.18 + 0.1) * shim);
          spineWritten++;
        }

        velWritten++;

        // --- Optional Centripetal Gravitational Acceleration Arrow ---
        if (
          entry.accelDirX !== undefined &&
          entry.accelDirY !== undefined &&
          entry.accelDirZ !== undefined &&
          entry.accelNorm !== undefined &&
          entry.accelNorm > 0.001
        ) {
          const aLenSq =
            entry.accelDirX * entry.accelDirX +
            entry.accelDirY * entry.accelDirY +
            entry.accelDirZ * entry.accelDirZ;
          if (aLenSq > 1e-8 && accelWritten < maxInstances) {
            const invALen = 1 / Math.sqrt(aLenSq);
            const tgtAX = entry.accelDirX * invALen;
            const tgtAY = entry.accelDirY * invALen;
            const tgtAZ = entry.accelDirZ * invALen;

            const aDims = computeGravityAccelArrowDimensions(
              entry.bodyRadius,
              entry.accelNorm,
              entry.isMoon
            );

            if (!st.accelInitialized || snapNow) {
              st.accelInitialized = true;
              st.accelDirX = tgtAX;
              st.accelDirY = tgtAY;
              st.accelDirZ = tgtAZ;
              st.accelStartOffset = aDims.startOffset;
              st.accelShaftLen = aDims.shaftLength;
              st.accelHeadLen = aDims.headLength;
              st.accelHeadRad = aDims.headRadius;
              st.accelShaftRad = aDims.shaftRadius;
              st.accelNorm = entry.accelNorm;
            } else {
              dampUnitVector3(
                st.accelDirX,
                st.accelDirY,
                st.accelDirZ,
                tgtAX,
                tgtAY,
                tgtAZ,
                dirLambda,
                dt,
                _dampOut
              );
              st.accelDirX = _dampOut.x;
              st.accelDirY = _dampOut.y;
              st.accelDirZ = _dampOut.z;
              st.accelStartOffset = dampScalar(
                st.accelStartOffset,
                aDims.startOffset,
                scalarLambda,
                dt
              );
              st.accelShaftLen = dampScalar(
                st.accelShaftLen,
                aDims.shaftLength,
                scalarLambda,
                dt
              );
              st.accelHeadLen = dampScalar(
                st.accelHeadLen,
                aDims.headLength,
                scalarLambda,
                dt
              );
              st.accelHeadRad = dampScalar(
                st.accelHeadRad,
                aDims.headRadius,
                scalarLambda,
                dt
              );
              st.accelShaftRad = dampScalar(
                st.accelShaftRad,
                aDims.shaftRadius,
                scalarLambda,
                dt
              );
              st.accelNorm = dampScalar(st.accelNorm, entry.accelNorm, scalarLambda, dt);
            }

            const aPhase = st.phaseOffset + 1.5707963;
            const accelPulse = computeVectorGlowPulse(
              elapsedSec,
              aPhase,
              st.accelNorm,
              prefersReducedMotion
            );

            _dir.set(st.accelDirX, st.accelDirY, st.accelDirZ);
            _quat.setFromUnitVectors(_upAxis, _dir);

            const aStartX = entry.posX + _dir.x * st.accelStartOffset;
            const aStartY = entry.posY + _dir.y * st.accelStartOffset;
            const aStartZ = entry.posZ + _dir.z * st.accelStartOffset;

            _pos.set(aStartX, aStartY, aStartZ);
            _scale.set(st.accelShaftRad, st.accelShaftLen, st.accelShaftRad);
            _mat4.compose(_pos, _quat, _scale);
            accelShaftsMesh.setMatrixAt(accelWritten, _mat4);

            const aHaloR = st.accelShaftRad * 2.6 * accelPulse.haloScale;
            _scale.set(aHaloR, st.accelShaftLen, aHaloR);
            _mat4.compose(_pos, _quat, _scale);
            accelShaftHalosMesh.setMatrixAt(accelWritten, _mat4);

            const aHeadBaseX = aStartX + _dir.x * st.accelShaftLen;
            const aHeadBaseY = aStartY + _dir.y * st.accelShaftLen;
            const aHeadBaseZ = aStartZ + _dir.z * st.accelShaftLen;
            _pos.set(aHeadBaseX, aHeadBaseY, aHeadBaseZ);
            const aConeScale = 1 + (accelPulse.haloScale - 1) * 0.35;
            _scale.set(
              st.accelHeadRad * aConeScale,
              st.accelHeadLen * aConeScale,
              st.accelHeadRad * aConeScale
            );
            _mat4.compose(_pos, _quat, _scale);
            accelConesMesh.setMatrixAt(accelWritten, _mat4);

            _pos.set(
              aHeadBaseX - _dir.x * st.accelHeadLen * 0.1,
              aHeadBaseY - _dir.y * st.accelHeadLen * 0.1,
              aHeadBaseZ - _dir.z * st.accelHeadLen * 0.1
            );
            _scale.set(
              st.accelHeadRad * 1.65 * accelPulse.haloScale,
              st.accelHeadLen * 1.24 * accelPulse.haloScale,
              st.accelHeadRad * 1.65 * accelPulse.haloScale
            );
            _mat4.compose(_pos, _quat, _scale);
            accelConeHalosMesh.setMatrixAt(accelWritten, _mat4);

            const aR = ACCEL_BASE_R + (ACCEL_PEAK_R - ACCEL_BASE_R) * st.accelNorm;
            const aG = ACCEL_BASE_G + (ACCEL_PEAK_G - ACCEL_BASE_G) * st.accelNorm;
            const aB = ACCEL_BASE_B + (ACCEL_PEAK_B - ACCEL_BASE_B) * st.accelNorm;

            accelShaftAttrs.colorAttr.setXYZ(accelWritten, aR, aG, aB);
            accelShaftHaloAttrs.colorAttr.setXYZ(accelWritten, aR, aG, aB);
            accelConeAttrs.colorAttr.setXYZ(
              accelWritten,
              Math.min(1, aR * 1.08 + 0.06),
              Math.min(1, aG * 1.12 + 0.08),
              Math.min(1, aB * 1.15 + 0.1)
            );
            accelConeHaloAttrs.colorAttr.setXYZ(accelWritten, aR, aG, aB);

            accelShaftAttrs.pulseAttr.setXYZ(accelWritten, aPhase, st.accelNorm, 0.0);
            accelShaftHaloAttrs.pulseAttr.setXYZ(accelWritten, aPhase, st.accelNorm, 0.0);
            accelConeAttrs.pulseAttr.setXYZ(accelWritten, aPhase, st.accelNorm, 1.0);
            accelConeHaloAttrs.pulseAttr.setXYZ(accelWritten, aPhase, st.accelNorm, 1.0);

            // Feed GPU inward gravitational acceleration particle flow cloud
            const totalAccelFlowLen = st.accelShaftLen + st.accelHeadLen * 0.72;
            accelFlowCloud.writeVector(
              accelWritten,
              aStartX,
              aStartY,
              aStartZ,
              _dir.x * totalAccelFlowLen,
              _dir.y * totalAccelFlowLen,
              _dir.z * totalAccelFlowLen,
              Math.max(0.04, st.accelShaftRad * 3.0),
              Math.min(1, aR * 1.05),
              Math.min(1, aG * 1.1),
              Math.min(1, aB * 1.15),
              aPhase,
              st.accelNorm
            );

            if (spineWritten < maxSpineSegments) {
              const aOff = spineWritten * 6;
              linePosArr[aOff] = aStartX;
              linePosArr[aOff + 1] = aStartY;
              linePosArr[aOff + 2] = aStartZ;
              linePosArr[aOff + 3] = aHeadBaseX;
              linePosArr[aOff + 4] = aHeadBaseY;
              linePosArr[aOff + 5] = aHeadBaseZ;

              const aShim = accelPulse.shimmerOpacity * 0.86;
              lineColArr[aOff] = aR * 0.62 * aShim;
              lineColArr[aOff + 1] = aG * 0.62 * aShim;
              lineColArr[aOff + 2] = aB * 0.62 * aShim;
              lineColArr[aOff + 3] = Math.min(1, aR * 1.15 * aShim);
              lineColArr[aOff + 4] = Math.min(1, aG * 1.15 * aShim);
              lineColArr[aOff + 5] = Math.min(1, aB * 1.15 * aShim);
              spineWritten++;
            }

            accelWritten++;
          }
        }
      }

      overlay.activeCount = velWritten;

      velShaftsMesh.count = velWritten;
      velShaftHalosMesh.count = velWritten;
      velConesMesh.count = velWritten;
      velConeHalosMesh.count = velWritten;
      velShaftsMesh.instanceMatrix.needsUpdate = true;
      velShaftHalosMesh.instanceMatrix.needsUpdate = true;
      velConesMesh.instanceMatrix.needsUpdate = true;
      velConeHalosMesh.instanceMatrix.needsUpdate = true;
      velShaftAttrs.colorAttr.needsUpdate = true;
      velShaftAttrs.pulseAttr.needsUpdate = true;
      velShaftHaloAttrs.colorAttr.needsUpdate = true;
      velShaftHaloAttrs.pulseAttr.needsUpdate = true;
      velConeAttrs.colorAttr.needsUpdate = true;
      velConeAttrs.pulseAttr.needsUpdate = true;
      velConeHaloAttrs.colorAttr.needsUpdate = true;
      velConeHaloAttrs.pulseAttr.needsUpdate = true;

      accelShaftsMesh.count = accelWritten;
      accelShaftHalosMesh.count = accelWritten;
      accelConesMesh.count = accelWritten;
      accelConeHalosMesh.count = accelWritten;
      if (accelWritten > 0) {
        accelShaftsMesh.instanceMatrix.needsUpdate = true;
        accelShaftHalosMesh.instanceMatrix.needsUpdate = true;
        accelConesMesh.instanceMatrix.needsUpdate = true;
        accelConeHalosMesh.instanceMatrix.needsUpdate = true;
        accelShaftAttrs.colorAttr.needsUpdate = true;
        accelShaftAttrs.pulseAttr.needsUpdate = true;
        accelShaftHaloAttrs.colorAttr.needsUpdate = true;
        accelShaftHaloAttrs.pulseAttr.needsUpdate = true;
        accelConeAttrs.colorAttr.needsUpdate = true;
        accelConeAttrs.pulseAttr.needsUpdate = true;
        accelConeHaloAttrs.colorAttr.needsUpdate = true;
        accelConeHaloAttrs.pulseAttr.needsUpdate = true;
      }

      velFlowCloud.commit(velWritten, elapsedSec, prefersReducedMotion);
      accelFlowCloud.commit(accelWritten, elapsedSec, prefersReducedMotion);

      linePosAttr.needsUpdate = true;
      lineColAttr.needsUpdate = true;
      lineGeo.setDrawRange(0, spineWritten * 2);
    },
    dispose() {
      velShaftGeo.dispose();
      velShaftMat.dispose();
      velShaftHaloGeo.dispose();
      velShaftHaloMat.dispose();
      velConeGeo.dispose();
      velConeMat.dispose();
      velConeHaloGeo.dispose();
      velConeHaloMat.dispose();
      accelShaftGeo.dispose();
      accelShaftMat.dispose();
      accelShaftHaloGeo.dispose();
      accelShaftHaloMat.dispose();
      accelConeGeo.dispose();
      accelConeMat.dispose();
      accelConeHaloGeo.dispose();
      accelConeHaloMat.dispose();
      velFlowCloud.dispose();
      accelFlowCloud.dispose();
      lineGeo.dispose();
      lineMat.dispose();
      smoothStates.clear();
    },
  };

  return overlay;
}
