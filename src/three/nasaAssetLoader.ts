/**
 * Shared Asynchronous Three.js Loader for NASA 3D Resources (.glb & .stl)
 *
 * Features:
 * - Singleton GLTFLoader & STLLoader with promise deduplication and geometry/scene caching
 * - Automatic bounding-box centering and unit-radius normalization
 * - Space-lit PBR material tuning (legible gold foil, solar arrays, and emissive supernova shells)
 * - Clean recursive GPU disposal helpers so switching views/systems never leaks WebGL buffers
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const gltfLoader = new GLTFLoader();
const stlLoader = new STLLoader();

const glbTemplateCache = new Map<string, Promise<THREE.Group | null>>();
const stlGeometryCache = new Map<string, Promise<THREE.BufferGeometry | null>>();

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

export interface GlbCloneOptions {
  /** Target max half-extent (radius) in local units after normalization. Default = 1.0 */
  targetRadius?: number;
  /** Optional emissive lift (0..1) so dark metallic spacecraft or volumetric remnants stay crisp in space */
  emissiveLift?: number;
  /** Optional emissive color tint when emissiveLift > 0 */
  emissiveTintHex?: string;
  /** If true, renders materials double-sided and uses additive/luminous look for volumetric supernova shells */
  volumetricRemnant?: boolean;
}

/**
 * Loads a NASA .glb model once, centers and normalizes it to unit max radius (radius = 1),
 * and returns a fresh cloned THREE.Group with cloned materials safe for independent disposal.
 */
export async function loadNormalizedGlbModel(
  url: string,
  options: GlbCloneOptions = {}
): Promise<THREE.Group | null> {
  if (typeof window === 'undefined') return null;

  let templatePromise = glbTemplateCache.get(url);
  if (!templatePromise) {
    templatePromise = new Promise<THREE.Group | null>((resolve) => {
      gltfLoader.load(
        url,
        (gltf) => {
          const root = new THREE.Group();
          const scene = gltf.scene;
          scene.updateMatrixWorld(true);
          _box.setFromObject(scene);

          if (!_box.isEmpty()) {
            _box.getCenter(_center);
            _box.getSize(_size);
            const maxDim = Math.max(_size.x, _size.y, _size.z, 1e-5);
            // Normalize so the model's max half-extent equals 1.0
            const normScale = 2.0 / maxDim;
            scene.position.sub(_center).multiplyScalar(normScale);
            scene.scale.multiplyScalar(normScale);
          }

          root.add(scene);
          resolve(root);
        },
        undefined,
        () => {
          // Graceful fallback: keep procedural mesh active without noisy console errors
          resolve(null);
        }
      );
    });
    glbTemplateCache.set(url, templatePromise);
  }

  const template = await templatePromise;
  if (!template) return null;

  const clone = template.clone(true);
  const targetRadius = options.targetRadius ?? 1.0;
  clone.scale.setScalar(targetRadius);

  const emissiveLift = options.emissiveLift ?? 0.14;
  const tintColor = options.emissiveTintHex ? new THREE.Color(options.emissiveTintHex) : null;

  clone.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;

    const tuneMaterial = (srcMat: THREE.Material): THREE.Material => {
      const mat = srcMat.clone();
      const std = mat as THREE.MeshStandardMaterial;

      if (options.volumetricRemnant) {
        std.side = THREE.DoubleSide;
        if ('emissive' in std && std.emissive) {
          if (std.map) {
            std.emissiveMap = std.map;
            std.emissive.setHex(0xffffff);
          } else if (std.color) {
            std.emissive.copy(std.color);
          }
          std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 0, emissiveLift);
        }
        if ('roughness' in std) {
          std.roughness = Math.min(std.roughness, 0.55);
        }
        if ('metalness' in std) {
          std.metalness = Math.min(std.metalness, 0.25);
        }
        std.depthWrite = true;
      } else {
        // Spacecraft PBR tuning: readable metallic gold/silver accents under orbital sun + fill lighting
        if ('emissive' in std && std.emissive && emissiveLift > 0) {
          if (std.map && !std.emissiveMap) {
            std.emissiveMap = std.map;
            std.emissive.setHex(0xdbeafe);
            std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 0, emissiveLift * 0.7);
          } else if (std.color) {
            std.emissive.copy(tintColor ?? std.color);
            std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 0, emissiveLift);
          }
        }
        if ('envMapIntensity' in std) {
          std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 1.25);
        }
      }
      mat.needsUpdate = true;
      return mat;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(tuneMaterial);
    } else {
      mesh.material = tuneMaterial(mesh.material);
    }
  });

  return clone;
}

/**
 * Loads a NASA .stl mesh once, centers it at the origin, normalizes it to unit max radius,
 * computes smooth vertex normals, and returns a cloned BufferGeometry ready for custom materials.
 */
export async function loadNormalizedStlGeometry(
  url: string,
  options?: { rotateFlatUp?: boolean }
): Promise<THREE.BufferGeometry | null> {
  if (typeof window === 'undefined') return null;

  const cacheKey = `${url}|${options?.rotateFlatUp ? 'flat' : 'raw'}`;
  let geoPromise = stlGeometryCache.get(cacheKey);
  if (!geoPromise) {
    geoPromise = new Promise<THREE.BufferGeometry | null>((resolve) => {
      stlLoader.load(
        url,
        (geo) => {
          if (options?.rotateFlatUp) {
            // NASA 3D-printing terrain STLs are Z-up; rotate -90° around X so elevation is +Y up
            geo.rotateX(-Math.PI / 2);
          }
          geo.computeBoundingBox();
          if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
            geo.boundingBox.getCenter(_center);
            geo.boundingBox.getSize(_size);
            geo.translate(-_center.x, -_center.y, -_center.z);
            const maxDim = Math.max(_size.x, _size.y, _size.z, 1e-5);
            const s = 2.0 / maxDim;
            geo.scale(s, s, s);
          }
          geo.computeVertexNormals();
          geo.computeBoundingSphere();
          resolve(geo);
        },
        undefined,
        () => {
          resolve(null);
        }
      );
    });
    stlGeometryCache.set(cacheKey, geoPromise);
  }

  const cached = await geoPromise;
  return cached ? cached.clone() : null;
}

/**
 * Recursively disposes cloned materials (and optionally geometries) on an Object3D subtree.
 * Note: For GLB clones sharing cached template geometries, pass `disposeGeometries = false`
 * so subsequent clones remain valid!
 */
export function disposeClonedModelTree(
  obj: THREE.Object3D,
  disposeGeometries = false
): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (disposeGeometries && mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}
