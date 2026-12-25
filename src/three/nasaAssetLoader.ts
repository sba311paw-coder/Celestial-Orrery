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
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ResolvedNasaAssetUrls } from '../data/nasa3dResources';
import { APP_MAX_GLB_TEXTURE_PX, cappedTextureSize } from '../native/appMemory';
import { isAppPhone } from '../native/appPhone';
import {
  collectTextures,
  countTriangles,
  crumbModelDispose,
  crumbModelFailed,
  crumbModelLoad,
  describeTextures,
  modelNameFromUrl,
} from '../native/modelTelemetry';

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

let gltfLoaderPromise: Promise<GLTFLoader> | null = null;
let stlLoaderPromise: Promise<STLLoader> | null = null;

function getGltfLoader(): Promise<GLTFLoader> {
  if (!gltfLoaderPromise) {
    gltfLoaderPromise = Promise.all([
      import('three/addons/loaders/DRACOLoader.js'),
      import('three/addons/loaders/GLTFLoader.js'),
    ]).then(([{ DRACOLoader }, { GLTFLoader: GltfLoaderCtor }]) => {
      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('/nasa/draco/');
      const loader = new GltfLoaderCtor();
      loader.setDRACOLoader(dracoLoader);
      return loader;
    });
  }
  return gltfLoaderPromise;
}

function getStlLoader(): Promise<STLLoader> {
  if (!stlLoaderPromise) {
    stlLoaderPromise = import('three/addons/loaders/STLLoader.js').then(
      ({ STLLoader: StlLoaderCtor }) => new StlLoaderCtor()
    );
  }
  return stlLoaderPromise;
}

const glbTemplateCache = new Map<string, Promise<THREE.Group | null>>();

/** A parsed GLB template that is on the GPU path: how many wrappers use it and what it is called. */
interface LiveGlb {
  root: THREE.Group;
  url: string;
  name: string;
  refs: number;
}
const liveGlbs = new Map<string, LiveGlb>();
const wrapperKeys = new WeakMap<THREE.Object3D, string>();

/** Number of parsed GLB scenes currently held (heartbeat breadcrumb). */
export function liveGlbCount(): number {
  return liveGlbs.size;
}

function cacheKeyOf(input: AssetUrlInput): string {
  const { primaryUrl, fallbackUrl } = normalizeUrlInput(input);
  return fallbackUrl ? `${primaryUrl}|${fallbackUrl}` : primaryUrl;
}

/** Scales a texture image down so neither side is over maxPx. Returns true when it changed. */
function capTextureImage(tex: THREE.Texture, maxPx: number): boolean {
  const img = tex.image as { width?: number; height?: number; close?: () => void } | null;
  const w = img?.width ?? 0;
  const h = img?.height ?? 0;
  const target = cappedTextureSize(w, h, maxPx);
  if (!img || (target.width === w && target.height === h) || typeof document === 'undefined') {
    return false;
  }
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.drawImage(img as unknown as CanvasImageSource, 0, 0, target.width, target.height);
  img.close?.();
  tex.image = canvas;
  tex.needsUpdate = true;
  return true;
}

/** App phone: no GLB texture is wider than APP_MAX_GLB_TEXTURE_PX when it reaches the GPU. */
export function capGlbTextures(root: THREE.Object3D, maxPx = APP_MAX_GLB_TEXTURE_PX): number {
  let capped = 0;
  for (const tex of collectTextures(root)) {
    if (capTextureImage(tex, maxPx)) capped += 1;
  }
  return capped;
}

function disposeTemplate(root: THREE.Object3D): void {
  const textures = collectTextures(root);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => m?.dispose());
  });
  textures.forEach((t) => {
    t.dispose();
    (t.image as { close?: () => void } | null)?.close?.();
  });
}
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

async function loadSingleGlb(url: string): Promise<THREE.Group | null> {
  let gltfLoader: GLTFLoader;
  try {
    gltfLoader = await getGltfLoader();
  } catch (err) {
    console.warn(`[NASA 3D] Failed to load GLB (${url}): ${formatErrorReason(err)}`);
    return null;
  }
  return new Promise<THREE.Group | null>((resolve) => {
    let bytes = 0;
    const fail = (err: unknown) => {
      console.warn(`[NASA 3D] Failed to load GLB (${url}): ${formatErrorReason(err)}`);
      crumbModelFailed(url, formatErrorReason(err));
      resolve(null);
    };
    try {
      gltfLoader.load(
        url,
        (gltf) => {
          const root = gltf.scene || gltf.scenes?.[0];
          if (!root) {
            console.warn(`[NASA 3D] Empty glTF scene from ${url}`);
            crumbModelFailed(url, 'empty scene');
            resolve(null);
            return;
          }
          // App phone: cap GLB textures before anything uploads them to the GPU.
          if (isAppPhone()) capGlbTextures(root);
          root.updateMatrixWorld(true);
          crumbModelLoad({
            name: modelNameFromUrl(url),
            url,
            bytes,
            tris: countTriangles(root),
            tex: describeTextures(root),
          });
          resolve(root);
        },
        (ev) => {
          const p = ev as ProgressEvent;
          bytes = Math.max(bytes, p.total || 0, p.loaded || 0);
        },
        fail
      );
    } catch (err) {
      fail(err);
    }
  });
}

function fetchGlbTemplate(input: AssetUrlInput): Promise<THREE.Group | null> {
  const { primaryUrl, fallbackUrl } = normalizeUrlInput(input);
  const cacheKey = fallbackUrl ? `${primaryUrl}|${fallbackUrl}` : primaryUrl;
  const cached = glbTemplateCache.get(cacheKey);
  if (cached) return cached;

  const promise = (async () => {
    const primary = await loadSingleGlb(primaryUrl);
    let root = primary;
    let usedUrl = primaryUrl;
    if (!root && fallbackUrl && fallbackUrl !== primaryUrl) {
      root = await loadSingleGlb(fallbackUrl);
      usedUrl = fallbackUrl;
    }
    if (root) {
      liveGlbs.set(cacheKey, { root, url: usedUrl, name: modelNameFromUrl(usedUrl), refs: 0 });
    } else if (isAppPhone()) {
      // A failed load (for example a CORS error) must not stay cached: a later open tries again.
      glbTemplateCache.delete(cacheKey);
    }
    return root;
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
  const fallbackTintColor = options.emissiveTintHex
    ? new THREE.Color(options.emissiveTintHex)
    : new THREE.Color(0x94a3b8);

  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    const hasVertexColors = Boolean(obj.geometry?.getAttribute('color'));

    const processMat = (rawMat: THREE.Material): THREE.Material => {
      const mat = rawMat.clone();
      if (options.volumetricRemnant) {
        if (mat instanceof THREE.MeshBasicMaterial) {
          if (mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
          } else if (hasVertexColors) {
            mat.vertexColors = true;
          } else {
            const hsl = { h: 0, s: 0, l: 0 };
            mat.color.getHSL(hsl);
            if (hsl.s < 0.08 && hsl.l > 0.78) {
              mat.color.copy(fallbackTintColor);
            }
          }
          mat.transparent = true;
          mat.opacity = Math.min(mat.opacity ?? 1, 0.78);
          mat.side = THREE.DoubleSide;
          mat.depthWrite = false;
          mat.needsUpdate = true;
          return mat;
        }

        if (
          mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshPhysicalMaterial
        ) {
          // Volumetric supernova remnants (Cas A, Cygnus Loop, G292):
          // Preserve real NASA texture maps or vertex colors without washing untextured geometry solid white.
          if (mat.map) {
            mat.map.colorSpace = THREE.SRGBColorSpace;
            mat.emissive = new THREE.Color(0xffffff);
            mat.emissiveMap = mat.map;
            mat.emissiveIntensity = Math.min(0.65, Math.max(0.32, emissiveLift * 0.75));
          } else if (hasVertexColors) {
            // Chandra/JWST X-ray shells frequently store multi-band colors in vertex attributes;
            // MeshBasicMaterial with vertexColors renders them self-luminously without white emissive wash.
            mat.dispose();
            return new THREE.MeshBasicMaterial({
              vertexColors: true,
              transparent: true,
              opacity: 0.82,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
          } else {
            const hsl = { h: 0, s: 0, l: 0 };
            mat.color.getHSL(hsl);
            const isNeutralWhite = hsl.s < 0.08 && hsl.l > 0.75;
            const resolvedColor = isNeutralWhite ? fallbackTintColor : mat.color;
            mat.color.copy(resolvedColor);
            mat.emissive.copy(resolvedColor);
            mat.emissiveIntensity = Math.min(0.42, Math.max(0.22, emissiveLift * 0.45));
          }
          mat.transparent = true;
          mat.opacity = Math.min(mat.opacity, 0.72);
          mat.side = THREE.DoubleSide;
          mat.depthWrite = false;
          mat.roughness = 0.7;
          mat.metalness = 0.05;
          mat.needsUpdate = true;
          return mat;
        }
      } else if (
        mat instanceof THREE.MeshStandardMaterial ||
        mat instanceof THREE.MeshPhysicalMaterial
      ) {
        // Authentic spacecraft PBR: preserve glTF base color, roughness, metalness, and normal maps
        // without overwriting emissiveMap or washing the hull in an artificial tint.
        // Keep shadow sides legible via envMapIntensity instead of a PointLight that could shine on Earth.
        mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1.0, 1.25);
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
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

  const key = cacheKeyOf(urlOrUrls);
  const live = liveGlbs.get(key);
  if (live) {
    live.refs += 1;
    wrapperKeys.set(wrapper, key);
  }

  return wrapper;
}

/**
 * App phone: gives a wrapper from loadNormalizedGlbModel back. Its cloned materials are disposed,
 * and when no wrapper uses the parsed scene any more its geometry, materials and textures are
 * disposed and the scene leaves the cache, so a later open loads it again (from the HTTP cache).
 */
export function releaseNormalizedGlbModel(wrapper: THREE.Object3D): void {
  const key = wrapperKeys.get(wrapper);
  wrapper.removeFromParent();
  disposeClonedModelTree(wrapper, false);
  if (!key) return;
  wrapperKeys.delete(wrapper);
  const live = liveGlbs.get(key);
  if (!live) return;
  live.refs -= 1;
  if (live.refs > 0) return;
  disposeTemplate(live.root);
  liveGlbs.delete(key);
  glbTemplateCache.delete(key);
  crumbModelDispose({ name: live.name, url: live.url, glbs: liveGlbs.size });
}

async function loadSingleStl(url: string): Promise<THREE.BufferGeometry | null> {
  let stlLoader: STLLoader;
  try {
    stlLoader = await getStlLoader();
  } catch (err) {
    console.warn(`[NASA 3D] Failed to load STL (${url}): ${formatErrorReason(err)}`);
    return null;
  }
  return new Promise<THREE.BufferGeometry | null>((resolve) => {
    try {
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
          crumbModelLoad({
            name: modelNameFromUrl(url),
            url,
            bytes: rawGeo.attributes.position.count * 12,
            tris: Math.floor(rawGeo.attributes.position.count / 3),
            tex: [],
          });
          resolve(rawGeo);
        },
        undefined,
        (err) => {
          console.warn(`[NASA 3D] Failed to load STL (${url}): ${formatErrorReason(err)}`);
          crumbModelFailed(url, formatErrorReason(err));
          resolve(null);
        }
      );
    } catch (err) {
      console.warn(`[NASA 3D] Failed to load STL (${url}): ${formatErrorReason(err)}`);
      resolve(null);
    }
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

const asteroidShapeGeoCache = new Map<string, Promise<THREE.BufferGeometry | null>>();

async function loadSingleGlbShapeGeometry(url: string): Promise<THREE.BufferGeometry | null> {
  const root = await loadSingleGlb(url);
  if (!root) return null;

  let extracted: THREE.BufferGeometry | null = null;
  root.traverse((obj) => {
    if (extracted || !(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const g = obj.geometry.clone();
    obj.updateMatrixWorld(true);
    g.applyMatrix4(obj.matrixWorld);
    extracted = g;
  });

  // Dispose temporary parsed GLB scene resources now that we cloned the normalized geometry
  disposeClonedModelTree(root, true);
  disposeTemplate(root);
  crumbModelDispose({ name: modelNameFromUrl(url), url, glbs: liveGlbs.size });

  if (!extracted) return null;
  const geo = extracted as THREE.BufferGeometry;
  if (!geo.attributes.position || geo.attributes.position.count === 0) {
    geo.dispose();
    return null;
  }

  geo.computeBoundingBox();
  const box = geo.boundingBox;
  if (box) {
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    geo.translate(-center.x, -center.y, -center.z);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 1e-6) {
      const inv = 2 / maxDim;
      geo.scale(inv, inv, inv);
    }
  }
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Loads a NASA asteroid shape model from either a simplified `.glb` (Eros, Itokawa, Vesta)
 * or a self-hosted `.stl` (Bennu, Kleopatra, Toutatis), with automatic primary -> fallback
 * resolution. Centers the mesh and scales its max half-extent uniformly to 1.0, preserving
 * authentic 3-axis proportions, and returns a clone from cache.
 */
export async function loadNormalizedAsteroidShapeGeometry(
  urlOrUrls: AssetUrlInput
): Promise<THREE.BufferGeometry | null> {
  const { primaryUrl, fallbackUrl } = normalizeUrlInput(urlOrUrls);
  const cacheKey = fallbackUrl ? `${primaryUrl}|${fallbackUrl}` : primaryUrl;
  let cached = asteroidShapeGeoCache.get(cacheKey);
  if (!cached) {
    cached = (async () => {
      const loadByExt = (url: string) =>
        /\.glb(?:$|\?)/i.test(url)
          ? loadSingleGlbShapeGeometry(url)
          : loadSingleStl(url);
      const primary = await loadByExt(primaryUrl);
      if (primary) return primary;
      if (fallbackUrl && fallbackUrl !== primaryUrl) {
        return loadByExt(fallbackUrl);
      }
      return null;
    })();
    asteroidShapeGeoCache.set(cacheKey, cached);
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
