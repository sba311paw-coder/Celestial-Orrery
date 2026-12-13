/**
 * Shared Asynchronous Loader & Cache for Authentic NASA 3D Assets (GLB & STL)
 *
 * - Configures Three.js DRACOLoader with self-hosted decoders at `/nasa/draco/`
 *   so Draco-compressed NASA `.glb` spacecraft models decode with zero external CDN calls.
 * - Supports local-first static URLs (`/nasa/...`) with automatic fallback to `/api/nasa-3d/*`.
 * - Logs one concise console warning with URL and error reason on load failures.
 * - Keeps authentic PBR materials on spacecraft (no emissive map tint wash) with a weak
 *   local fill light so shadow sides stay visible; reserves emissive lift for volumetric
 *   supernova remnants.
 */

import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ResolvedNasaAssetUrls } from '../data/nasa3dResources';

export interface NormalizedGlbOptions {
  /** Target bounding sphere radius in scene units */
  targetRadius: number;
  /** Optional subtle emissive lift (used only for volumetric supernova remnants) */
  emissiveLift?: number;
  /** Optional emissive tint hex (used only for volumetric supernova remnants) */
  emissiveTintHex?: string;
  /** If true, renders emissive volumetric supernova remnant meshes with soft depth handling */
  volumetricRemnant?: boolean;
  /** Optional weak fill light intensity for spacecraft shadow-side readability (default 0.72) */
  fillLightIntensity?: number;
}

export type AssetUrlInput = string | ResolvedNasaAssetUrls;

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/nasa/draco/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

const stlLoader = new STLLoader();

const glbTemplateCache = new Map<string, Promise<THREE.Group | null>>();
const stlGeometryCache = new Map<string, Promise<THREE.BufferGeometry | null>>();

function formatErrorReason(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (err && typeof err === 'object' && 'type' in err) {
    return String((err as { type?: unknown }).type || 'network error');
  }
  return 'unknown load error';
}

function normalizeUrlInput(input: AssetUrlInput): { primaryUrl: string; fallbackUrl: string | null } {
  if (typeof input === 'string') {
    return { primaryUrl: input, fallbackUrl: null };
  }
  return { primaryUrl: input.primaryUrl, fallbackUrl: input.fallbackUrl ?? null };
}

function loadSingleGlb(url: string): Promise<THREE.Group | null> {
  return new Promise<THREE.Group | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => {
        const root = gltf.scene || gltf.scenes?.[0];
        if (!root) {
          console.warn(`[NASA 3D] Empty glTF scene from ${url}`);
          resolve(null);
          return;
        }
        root.updateMatrixWorld(true);
        resolve(root);
      },
      undefined,
      (err) => {
        console.warn(`[NASA 3D] Failed to load GLB (${url}): ${formatErrorReason(err)}`);
        resolve(null);
      }
    );
  });
}

function fetchGlbTemplate(input: AssetUrlInput): Promise<THREE.Group | null> {
  const { primaryUrl, fallbackUrl } = normalizeUrlInput(input);
  const cacheKey = fallbackUrl ? `${primaryUrl}|${fallbackUrl}` : primaryUrl;
  const cached = glbTemplateCache.get(cacheKey);
  if (cached) return cached;

  const promise = (async () => {
    const primary = await loadSingleGlb(primaryUrl);
    if (primary) return primary;
    if (fallbackUrl && fallbackUrl !== primaryUrl) {
      return loadSingleGlb(fallbackUrl);
    }
    return null;
  })();

  glbTemplateCache.set(cacheKey, promise);
  return promise;
}

/**
 * Loads a NASA GLB model, clones its hierarchy, centers its bounding box at origin,
 * scales it uniformly to `targetRadius`, and applies realistic PBR lighting or
 * volumetric supernova remnant shading.
 */
export async function loadNormalizedGlbModel(
  urlOrUrls: AssetUrlInput,
  options: NormalizedGlbOptions
): Promise<THREE.Group | null> {
  const template = await fetchGlbTemplate(urlOrUrls);
  if (!template) return null;

  const clone = template.clone(true);
  clone.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(maxDim) || maxDim <= 1e-6) {
    return null;
  }

  const wrapper = new THREE.Group();
  const inner = new THREE.Group();
  const scale = (options.targetRadius * 2) / maxDim;

  clone.position.sub(center);
  inner.add(clone);
  inner.scale.setScalar(scale);

  const emissiveLift = options.emissiveLift ?? 0.35;
  const tintColor = options.emissiveTintHex
    ? new THREE.Color(options.emissiveTintHex)
    : new THREE.Color(0xffffff);

  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = false;

    const processMat = (rawMat: THREE.Material): THREE.Material => {
      const mat = rawMat.clone();
      if (
        mat instanceof THREE.MeshStandardMaterial ||
        mat instanceof THREE.MeshPhysicalMaterial
      ) {
        if (options.volumetricRemnant) {
          // Volumetric supernova remnants (Cas A, Cygnus Loop, G292) are self-luminous emission shells
          mat.emissive = tintColor.clone();
          if (mat.map) {
            mat.emissiveMap = mat.map;
          }
          mat.emissiveIntensity = Math.max(0.55, emissiveLift);
          mat.transparent = true;
          mat.opacity = Math.min(mat.opacity, 0.9);
          mat.side = THREE.DoubleSide;
          mat.depthWrite = false;
          mat.roughness = 0.65;
          mat.metalness = 0.05;
        } else {
          // Authentic spacecraft PBR: preserve glTF base color, roughness, metalness, and normal maps
          // without overwriting emissiveMap or washing the hull in an artificial tint
          mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 0.85);
          if (mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
          }
        }
        mat.needsUpdate = true;
      }
      return mat;
    };

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(processMat);
    } else if (obj.material) {
      obj.material = processMat(obj.material);
    }
  });

  wrapper.add(inner);

  // Add a subtle local fill light near spacecraft so the shadow side stays legible in deep space
  if (!options.volumetricRemnant) {
    const fillIntensity = options.fillLightIntensity ?? 0.72;
    if (fillIntensity > 0) {
      const fillLight = new THREE.PointLight(
        0xdbeafe,
        fillIntensity,
        Math.max(4, options.targetRadius * 14),
        1.5
      );
      fillLight.position.set(
        -options.targetRadius * 2.2,
        options.targetRadius * 1.4,
        -options.targetRadius * 2.2
      );
      wrapper.add(fillLight);
    }
  }

  return wrapper;
}

function loadSingleStl(url: string): Promise<THREE.BufferGeometry | null> {
  return new Promise<THREE.BufferGeometry | null>((resolve) => {
    stlLoader.load(
      url,
      (rawGeo) => {
        if (!rawGeo || !rawGeo.attributes.position || rawGeo.attributes.position.count === 0) {
          console.warn(`[NASA 3D] Empty STL geometry from ${url}`);
          rawGeo?.dispose();
          resolve(null);
          return;
        }
        rawGeo.computeBoundingBox();
        const box = rawGeo.boundingBox;
        if (box) {
          const center = new THREE.Vector3();
          const size = new THREE.Vector3();
          box.getCenter(center);
          box.getSize(size);
          rawGeo.translate(-center.x, -center.y, -center.z);
          const maxDim = Math.max(size.x, size.y, size.z);
          if (maxDim > 1e-6) {
            const inv = 2 / maxDim;
            rawGeo.scale(inv, inv, inv);
          }
        }
        rawGeo.computeVertexNormals();
        rawGeo.computeBoundingSphere();
        resolve(rawGeo);
      },
      undefined,
      (err) => {
        console.warn(`[NASA 3D] Failed to load STL (${url}): ${formatErrorReason(err)}`);
        resolve(null);
      }
    );
  });
}

export interface NormalizedStlOptions {
  /** Rotate Z-up STL terrain tiles by -90 deg around X into Three.js Y-up space */
  rotateFlatUp?: boolean;
}

/**
 * Loads a NASA STL mesh (asteroid radar/laser scan or planetary terrain relief),
 * centers it at the origin, normalizes its max half-extent to `1.0` (unit radius),
 * computes smooth vertex normals, caches the template geometry, and returns a clone.
 */
export async function loadNormalizedStlGeometry(
  urlOrUrls: AssetUrlInput,
  options?: NormalizedStlOptions
): Promise<THREE.BufferGeometry | null> {
  const { primaryUrl, fallbackUrl } = normalizeUrlInput(urlOrUrls);
  const rotateKey = options?.rotateFlatUp ? ':flat' : '';
  const cacheKey = `${fallbackUrl ? `${primaryUrl}|${fallbackUrl}` : primaryUrl}${rotateKey}`;
  let cached = stlGeometryCache.get(cacheKey);
  if (!cached) {
    cached = (async () => {
      const raw = (await loadSingleStl(primaryUrl)) ??
        (fallbackUrl && fallbackUrl !== primaryUrl ? await loadSingleStl(fallbackUrl) : null);
      if (!raw) return null;
      if (options?.rotateFlatUp) {
        raw.rotateX(-Math.PI / 2);
        raw.computeBoundingBox();
        raw.computeBoundingSphere();
      }
      return raw;
    })();
    stlGeometryCache.set(cacheKey, cached);
  }

  const template = await cached;
  return template ? template.clone() : null;
}

/**
 * Disposes cloned materials inside a GLB wrapper without disposing shared cached geometries/textures.
 */
export function disposeClonedModelTree(group: THREE.Object3D, disposeGeometry = false): void {
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (disposeGeometry) {
      obj.geometry.dispose();
    }
    if (Array.isArray(obj.material)) {
      obj.material.forEach((m) => m.dispose());
    } else if (obj.material) {
      obj.material.dispose();
    }
  });
}
