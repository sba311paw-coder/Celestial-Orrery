import * as THREE from 'three';
import {
  computeVelocityArrowDimensions,
  speedNormToVelocityColor,
} from '../data/velocityVectors';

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
}

export interface AllVelocityVectorsOverlay {
  root: THREE.Group;
  /** Pre-allocated world-space arrow tip positions keyed by entry index (zero GC) */
  tipPositions: THREE.Vector3[];
  activeCount: number;
  update: (visible: boolean, entries: readonly VelocityVectorEntry[], count: number) => void;
  dispose: () => void;
}

// Module-scope reusable math temporaries (zero per-frame GC allocations)
const _upAxis = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();

/**
 * Builds an instanced 3D velocity vector field overlay that renders crisp,
 * speed-colored directional arrows (shaft + cone arrowhead + luminous core line)
 * for all orbiting bodies (planets and moons) in only 3 draw calls total.
 */
export function buildAllVelocityVectorsOverlay(
  maxInstances = MAX_VELOCITY_FIELD_INSTANCES
): AllVelocityVectorsOverlay {
  const root = new THREE.Group();
  root.name = 'all-velocity-vectors-overlay';
  root.visible = false;

  // 1. Instanced tapered cylindrical shafts (base at y = 0, tip at y = 1)
  const shaftGeo = new THREE.CylinderGeometry(0.85, 1.0, 1.0, 10, 1, false);
  shaftGeo.translate(0, 0.5, 0);
  const shaftMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shaftsMesh = new THREE.InstancedMesh(shaftGeo, shaftMat, maxInstances);
  shaftsMesh.count = 0;
  shaftsMesh.frustumCulled = false;
  shaftsMesh.renderOrder = 9;
  root.add(shaftsMesh);

  // 2. Instanced arrowheads (base at y = 0, tip at y = 1)
  const coneGeo = new THREE.ConeGeometry(1.0, 1.0, 14, 1, false);
  coneGeo.translate(0, 0.5, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const conesMesh = new THREE.InstancedMesh(coneGeo, coneMat, maxInstances);
  conesMesh.count = 0;
  conesMesh.frustumCulled = false;
  conesMesh.renderOrder = 10;
  root.add(conesMesh);

  // 3. Dynamic LineSegments core spine so distant/outer vectors remain crisp at overview zoom
  const linePosArr = new Float32Array(maxInstances * 2 * 3);
  const lineColArr = new Float32Array(maxInstances * 2 * 3);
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
    opacity: 0.92,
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

  // Initialize instance color buffers once so Three.js allocates `instanceColor`
  _color.setRGB(0.22, 0.74, 0.97);
  for (let i = 0; i < maxInstances; i++) {
    shaftsMesh.setColorAt(i, _color);
    conesMesh.setColorAt(i, _color);
  }

  const overlay: AllVelocityVectorsOverlay = {
    root,
    tipPositions,
    activeCount: 0,
    update(visible, entries, count) {
      if (!visible || count <= 0) {
        root.visible = false;
        overlay.activeCount = 0;
        shaftsMesh.count = 0;
        conesMesh.count = 0;
        lineGeo.setDrawRange(0, 0);
        return;
      }

      root.visible = true;
      const limit = Math.min(count, maxInstances);
      let written = 0;

      for (let i = 0; i < limit; i++) {
        const entry = entries[i];
        const lenSq =
          entry.dirX * entry.dirX + entry.dirY * entry.dirY + entry.dirZ * entry.dirZ;
        if (lenSq < 1e-8) continue;

        const invLen = 1 / Math.sqrt(lenSq);
        _dir.set(entry.dirX * invLen, entry.dirY * invLen, entry.dirZ * invLen);
        _quat.setFromUnitVectors(_upAxis, _dir);

        const dims = computeVelocityArrowDimensions(
          entry.bodyRadius,
          entry.speedNorm,
          entry.isMoon
        );
        const rgb = speedNormToVelocityColor(entry.speedNorm);

        // Shaft start position in world space
        const startX = entry.posX + _dir.x * dims.startOffset;
        const startY = entry.posY + _dir.y * dims.startOffset;
        const startZ = entry.posZ + _dir.z * dims.startOffset;

        // Shaft transform
        _pos.set(startX, startY, startZ);
        _scale.set(dims.shaftRadius, dims.shaftLength, dims.shaftRadius);
        _mat4.compose(_pos, _quat, _scale);
        shaftsMesh.setMatrixAt(written, _mat4);
        _color.setRGB(rgb.r, rgb.g, rgb.b);
        shaftsMesh.setColorAt(written, _color);

        // Arrowhead cone placed directly at end of shaft
        const headBaseX = startX + _dir.x * dims.shaftLength;
        const headBaseY = startY + _dir.y * dims.shaftLength;
        const headBaseZ = startZ + _dir.z * dims.shaftLength;
        _pos.set(headBaseX, headBaseY, headBaseZ);
        _scale.set(dims.headRadius, dims.headLength, dims.headRadius);
        _mat4.compose(_pos, _quat, _scale);
        conesMesh.setMatrixAt(written, _mat4);
        // Slightly brighter cone tip
        _color.setRGB(
          Math.min(1, rgb.r * 1.12 + 0.08),
          Math.min(1, rgb.g * 1.12 + 0.08),
          Math.min(1, rgb.b * 1.12 + 0.08)
        );
        conesMesh.setColorAt(written, _color);

        // World-space tip position for speed label anchoring
        const tipX = headBaseX + _dir.x * dims.headLength;
        const tipY = headBaseY + _dir.y * dims.headLength;
        const tipZ = headBaseZ + _dir.z * dims.headLength;
        tipPositions[i].set(tipX, tipY, tipZ);

        // Luminous center line segment (base slightly dimmer -> tip bright)
        const vOff = written * 6;
        linePosArr[vOff] = startX;
        linePosArr[vOff + 1] = startY;
        linePosArr[vOff + 2] = startZ;
        linePosArr[vOff + 3] = headBaseX;
        linePosArr[vOff + 4] = headBaseY;
        linePosArr[vOff + 5] = headBaseZ;

        lineColArr[vOff] = rgb.r * 0.72;
        lineColArr[vOff + 1] = rgb.g * 0.72;
        lineColArr[vOff + 2] = rgb.b * 0.72;
        lineColArr[vOff + 3] = Math.min(1, rgb.r * 1.15 + 0.1);
        lineColArr[vOff + 4] = Math.min(1, rgb.g * 1.15 + 0.1);
        lineColArr[vOff + 5] = Math.min(1, rgb.b * 1.15 + 0.1);

        written++;
      }

      overlay.activeCount = written;
      shaftsMesh.count = written;
      conesMesh.count = written;
      shaftsMesh.instanceMatrix.needsUpdate = true;
      conesMesh.instanceMatrix.needsUpdate = true;
      if (shaftsMesh.instanceColor) shaftsMesh.instanceColor.needsUpdate = true;
      if (conesMesh.instanceColor) conesMesh.instanceColor.needsUpdate = true;
      linePosAttr.needsUpdate = true;
      lineColAttr.needsUpdate = true;
      lineGeo.setDrawRange(0, written * 2);
    },
    dispose() {
      shaftGeo.dispose();
      shaftMat.dispose();
      coneGeo.dispose();
      coneMat.dispose();
      lineGeo.dispose();
      lineMat.dispose();
    },
  };

  return overlay;
}
