import * as THREE from 'three';

/**
 * Realistic Procedural Asteroid Belt System
 *
 * - Builds 10 distinct irregular asteroid rock archetypes at load time (zero external assets):
 *   elongated (Eros-like), contact binaries (Itokawa-like), spinning tops with equatorial
 *   ridges (Bennu/Ryugu-like), angular collisional fragments, and lumpy boulder-strewn rocks.
 * - Uses one InstancedMesh per archetype (10 draw calls total, <= 12).
 * - Generates a tileable 256x256 procedural regolith normal map + roughness map in typed arrays
 *   and applies them via triplanar mapping (`onBeforeCompile`) so surface micro-craters and
 *   dusty grain never stretch across irregular rock shapes.
 * - Uses authentic dark geometric albedos:
 *     ~75% C-type: 0.04–0.08 (charcoal grey to dark brown)
 *     ~17% S-type: 0.15–0.25 (grey-tan)
 *     ~8%  M-type: 0.10–0.18 (grey with faint blue tint)
 * - Far-view LOD hides 3D rock meshes and shows a faint, thin dusty haze + sparse points;
 *   3D rock meshes appear only up close or while inspecting a belt asteroid.
 */

export type AsteroidTaxonomyCode = 'C' | 'S' | 'M';

export const BELT_ASTEROID_SHAPE_ARCHETYPES = [
  'elongated-eros',
  'contact-binary-itokawa',
  'contact-binary-bilobed',
  'spinning-top-bennu',
  'spinning-top-ryugu',
  'lumpy-potato-a',
  'lumpy-potato-b',
  'angular-shard',
  'cratered-spheroid',
  'irregular-rubble',
] as const;

export type BeltAsteroidArchetype = (typeof BELT_ASTEROID_SHAPE_ARCHETYPES)[number];

export const BELT_SHAPE_COUNT = BELT_ASTEROID_SHAPE_ARCHETYPES.length; // 10 (within 8..12)

export const ASTEROID_ALBEDO_LIMITS = {
  C: { min: 0.04, max: 0.08 },
  S: { min: 0.15, max: 0.25 },
  M: { min: 0.10, max: 0.18 },
  vesta: 0.40,
} as const;

export interface BeltLodState {
  distToBelt: number;
  show3dRocks: boolean;
  rockFade: number;
  dustPointsOpacity: number;
  dustBandOpacity: number;
}

export interface BuiltAsteroidBelt {
  /** Root group containing all shape InstancedMeshes + far-view dust haze */
  group: THREE.Group;
  /** Primary InstancedMesh alias (first shape mesh) */
  mesh: THREE.InstancedMesh;
  /** One InstancedMesh per distinct procedural rock shape (10 draw calls <= 12) */
  rockMeshes: THREE.InstancedMesh[];
  /** Shared triplanar regolith material used by the 3D rock meshes */
  rockMaterial: THREE.MeshStandardMaterial;
  /** Far-view sparse point haze */
  dustPoints: THREE.Points;
  /** Far-view faint dusty ring veil */
  dustBand: THREE.Mesh;
  /** Global instance count across all shapes */
  count: number;
  /** Inner and outer belt radii in scene units */
  innerRadius: number;
  outerRadius: number;
  /** Triangles per rock mesh for this quality tier */
  trianglesPerRock: number;
  /** Per-asteroid orbital & transform state indexed by global id [0..count-1] */
  angles: Float32Array;
  radii: Float32Array;
  heights: Float32Array;
  speeds: Float32Array;
  scales: Float32Array;
  rotations: Float32Array;
  /** Mapping from global asteroid index -> rockMeshes[shapeIndices[i]] instance localInstanceIds[i] */
  shapeIndices: Uint8Array;
  localInstanceIds: Uint16Array;
  /** Per-asteroid taxonomy (0=C, 1=S, 2=M) and linear RGB albedo for inspection & testing */
  taxonomyCodes: Uint8Array;
  albedos: Float32Array;
  /** Updates all rock matrices and far-view dust LOD */
  updateFrame: (params: {
    cameraPos: THREE.Vector3;
    elapsedSec: number;
    beltStep: number;
    hasSelectedBeltAsteroid: boolean;
    smoothMode?: boolean;
  }) => BeltLodState;
  dispose: () => void;
}

export interface AsteroidRegolithMaps {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  size: number;
}

// ---------- Deterministic Hash & 3D Noise ----------

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let h =
    Math.imul(ix ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(iy ^ 0xc2b2ae35, 0x27d4eb2f) ^
    Math.imul(iz ^ seed, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function valueNoise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz, seed);
  const n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed);
  const n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed);
  const n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed);
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const x00 = n000 + (n100 - n000) * ux;
  const x10 = n010 + (n110 - n010) * ux;
  const x01 = n001 + (n101 - n001) * ux;
  const x11 = n011 + (n111 - n011) * ux;
  const y0 = x00 + (x10 - x00) * uy;
  const y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}

function fbm3D(x: number, y: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * (valueNoise3D(x * freq, y * freq, z * freq, seed + o * 1013) * 2 - 1);
    norm += amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0;
}

function ridged3D(x: number, y: number, z: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise3D(x * freq, y * freq, z * freq, seed + o * 2741) * 2 - 1;
    const ridge = 1.0 - Math.abs(n);
    sum += amp * ridge * ridge;
    norm += amp;
    freq *= 2.15;
    amp *= 0.48;
  }
  return norm > 0 ? sum / norm : 0;
}

function createMulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Tileable 256px Regolith Normal + Roughness Maps ----------

let sharedRegolithMaps: AsteroidRegolithMaps | null = null;

function periodicHash2(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  return hash3(px, py, period, seed);
}

function periodicNoise2D(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const n00 = periodicHash2(ix, iy, period, seed);
  const n10 = periodicHash2(ix + 1, iy, period, seed);
  const n01 = periodicHash2(ix, iy + 1, period, seed);
  const n11 = periodicHash2(ix + 1, iy + 1, period, seed);

  const a = n00 + (n10 - n00) * ux;
  const b = n01 + (n11 - n01) * ux;
  return a + (b - a) * uy;
}

/**
 * Generates a shared, tileable 256x256 dusty regolith normal map & roughness map
 * with micro-craters, fine mineral grain, and pebble relief.
 */
export function getSharedAsteroidRegolithMaps(): AsteroidRegolithMaps {
  if (sharedRegolithMaps) return sharedRegolithMaps;

  const size = 256;
  const height = new Float32Array(size * size);
  const rng = createMulberry32(0x5a73c91d);

  // 1. Tileable multi-octave dusty grain & pebble clumping
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const g1 = periodicNoise2D(u, v, 8, 101) * 0.42;
      const g2 = periodicNoise2D(u, v, 16, 211) * 0.28;
      const g3 = periodicNoise2D(u, v, 32, 307) * 0.18;
      const g4 = periodicNoise2D(u, v, 64, 401) * 0.12;
      const fine = (hash3(x, y, 7, 991) - 0.5) * 0.08;
      height[y * size + x] = g1 + g2 + g3 + g4 + fine;
    }
  }

  // 2. Stamp 44 tileable micro-craters (parabolic pit + slightly raised ejecta rim)
  for (let c = 0; c < 44; c++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const radiusPx = 4.5 + Math.pow(rng(), 1.8) * 19.0;
    const depth = 0.22 + rng() * 0.34;
    const outerR = radiusPx * 1.42;
    const minY = Math.floor(cy - outerR);
    const maxY = Math.ceil(cy + outerR);
    const minX = Math.floor(cx - outerR);
    const maxX = Math.ceil(cx + outerR);

    for (let iy = minY; iy <= maxY; iy++) {
      const wy = ((iy % size) + size) % size;
      const dy = iy - cy;
      for (let ix = minX; ix <= maxX; ix++) {
        const dx = ix - cx;
        const d = Math.hypot(dx, dy);
        if (d >= outerR) continue;
        const wx = ((ix % size) + size) % size;
        const u = d / radiusPx;
        let delta = 0;
        if (u < 1.0) {
          delta = -depth * (1 - u * u) * (1 - 0.18 * u * u);
        } else {
          const t = (u - 1.0) / 0.42;
          const rim = Math.sin(Math.min(1, t) * Math.PI);
          delta = depth * 0.24 * rim * (1 - t);
        }
        height[wy * size + wx] += delta;
      }
    }
  }

  // 3. Stamp 28 tiny scattered surface pebbles/clasts
  for (let b = 0; b < 28; b++) {
    const bx = rng() * size;
    const by = rng() * size;
    const rPx = 2.0 + rng() * 5.0;
    const hBoost = 0.16 + rng() * 0.22;
    const minY = Math.floor(by - rPx);
    const maxY = Math.ceil(by + rPx);
    const minX = Math.floor(bx - rPx);
    const maxX = Math.ceil(bx + rPx);
    for (let iy = minY; iy <= maxY; iy++) {
      const wy = ((iy % size) + size) % size;
      const dy = iy - by;
      for (let ix = minX; ix <= maxX; ix++) {
        const dx = ix - bx;
        const d = Math.hypot(dx, dy);
        if (d >= rPx) continue;
        const wx = ((ix % size) + size) % size;
        const u = d / rPx;
        height[wy * size + wx] += hBoost * (1 - u * u);
      }
    }
  }

  // 4. Convert heightfield into tileable Normal map + Roughness/AO DataTextures
  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const normalStrength = 3.4;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sampleH(x - 1, y);
      const hR = sampleH(x + 1, y);
      const hD = sampleH(x, y - 1);
      const hU = sampleH(x, y + 1);
      const dx = (hR - hL) * normalStrength;
      const dy = (hU - hD) * normalStrength;

      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      // Dusty regolith roughness stays strictly high (0.90..1.00) with micro-cavity AO in G channel
      const hC = sampleH(x, y);
      const roughVal = THREE.MathUtils.clamp(0.95 - (hC - 0.5) * 0.08, 0.90, 1.0);
      const aoVal = THREE.MathUtils.clamp(0.92 + (hC - 0.45) * 0.24, 0.72, 1.0);
      roughData[idx] = Math.round(roughVal * 255);
      roughData[idx + 1] = Math.round(aoVal * 255);
      roughData[idx + 2] = Math.round(roughVal * 255);
      roughData[idx + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  sharedRegolithMaps = { normalMap, roughnessMap, size };
  return sharedRegolithMaps;
}

/**
 * Attaches seamless object-space triplanar regolith normal perturbation, micro-cavity
 * grain darkening, and high-roughness dust mapping onto any MeshStandardMaterial.
 * Because sampling uses local 3D position + normal weights across XY/YZ/ZX planes,
 * the regolith detail never stretches or seams on irregular asteroid silhouettes.
 */
export function applyTriplanarRegolithToMaterial(
  material: THREE.MeshStandardMaterial,
  triplanarScale = 3.2,
  normalBumpStrength = 0.85
): void {
  const maps = getSharedAsteroidRegolithMaps();
  material.roughness = Math.max(material.roughness, 0.95);
  material.metalness = Math.min(material.metalness, 0.02);
  material.envMapIntensity = Math.min(material.envMapIntensity ?? 1.0, 0.12);
  material.userData.triplanarRegolith = true;
  material.userData.regolithNormalMap = maps.normalMap;
  material.userData.regolithRoughnessMap = maps.roughnessMap;

  material.customProgramCacheKey = () =>
    `triplanar-regolith-v1-${triplanarScale.toFixed(2)}-${normalBumpStrength.toFixed(2)}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRegolithNormalMap = { value: maps.normalMap };
    shader.uniforms.uRegolithRoughnessMap = { value: maps.roughnessMap };
    shader.uniforms.uTriplanarScale = { value: triplanarScale };
    shader.uniforms.uRegolithBumpStrength = { value: normalBumpStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTriObjPos;
        varying vec3 vTriObjNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTriObjPos = position;
        vTriObjNorm = normalize(normal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uRegolithNormalMap;
        uniform sampler2D uRegolithRoughnessMap;
        uniform float uTriplanarScale;
        uniform float uRegolithBumpStrength;
        varying vec3 vTriObjPos;
        varying vec3 vTriObjNorm;

        vec3 triplanarBlendWeights(vec3 n) {
          vec3 w = pow(abs(normalize(n)), vec3(4.0));
          return w / max(w.x + w.y + w.z, 0.0001);
        }

        vec2 sampleTriplanarRoughAo(vec3 pos, vec3 w) {
          vec2 sx = texture2D(uRegolithRoughnessMap, pos.yz * uTriplanarScale).rg;
          vec2 sy = texture2D(uRegolithRoughnessMap, pos.xz * uTriplanarScale).rg;
          vec2 sz = texture2D(uRegolithRoughnessMap, pos.xy * uTriplanarScale).rg;
          return sx * w.x + sy * w.y + sz * w.z;
        }

        vec3 sampleTriplanarNormalPerturb(vec3 pos, vec3 objN, vec3 w) {
          vec3 tx = texture2D(uRegolithNormalMap, pos.yz * uTriplanarScale).xyz * 2.0 - 1.0;
          vec3 ty = texture2D(uRegolithNormalMap, pos.xz * uTriplanarScale).xyz * 2.0 - 1.0;
          vec3 tz = texture2D(uRegolithNormalMap, pos.xy * uTriplanarScale).xyz * 2.0 - 1.0;
          // Project tangent perturbations onto each triplanar axis (whiteout blend)
          vec3 nx = vec3(objN.x, objN.y + tx.y * uRegolithBumpStrength, objN.z + tx.x * uRegolithBumpStrength);
          vec3 ny = vec3(objN.x + ty.x * uRegolithBumpStrength, objN.y, objN.z + ty.y * uRegolithBumpStrength);
          vec3 nz = vec3(objN.x + tz.x * uRegolithBumpStrength, objN.y + tz.y * uRegolithBumpStrength, objN.z);
          return normalize(nx * w.x + ny * w.y + nz * w.z);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec3 triW = triplanarBlendWeights(vTriObjNorm);
        vec2 triRoughAo = sampleTriplanarRoughAo(vTriObjPos, triW);
        roughnessFactor = clamp(max(roughnessFactor, 0.90) * mix(0.94, 1.04, triRoughAo.x), 0.90, 1.0);
        diffuseColor.rgb *= mix(0.76, 1.04, triRoughAo.y);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 triPerturbObj = sampleTriplanarNormalPerturb(vTriObjPos, vTriObjNorm, triplanarBlendWeights(vTriObjNorm));
        vec3 triPerturbDelta = triPerturbObj - normalize(vTriObjNorm);
        normal = normalize(normal + normalize(vNormal) * 0.0 + vec3(triPerturbDelta.x, triPerturbDelta.y, triPerturbDelta.z) * 0.55);`
      );
  };
}

// ---------- 10 Distinct Procedural Rock Geometries ----------

interface CraterSpec {
  dx: number;
  dy: number;
  dz: number;
  angRadius: number;
  depth: number;
}

interface BoulderSpec {
  dx: number;
  dy: number;
  dz: number;
  angRadius: number;
  height: number;
}

/**
 * Generates one irregular procedural asteroid BufferGeometry for a given archetype.
 * Desktop uses `detail = 4` (500 triangles); phones/Smooth/XR use `detail = 2` (180 triangles).
 */
export function createAsteroidArchetypeGeometry(
  archetype: BeltAsteroidArchetype,
  archetypeIndex: number,
  baseRadius = 0.18,
  detail = 4
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(baseRadius, detail);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const seed = 0x13579bdf ^ Math.imul(archetypeIndex + 1, 0x45d9f3b);
  const rng = createMulberry32(seed);

  // Generate 7-10 impact crater pits with raised rims
  const craterCount = 7 + (archetypeIndex % 4);
  const craters: CraterSpec[] = [];
  for (let c = 0; c < craterCount; c++) {
    const zDir = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const rHoriz = Math.sqrt(Math.max(0, 1 - zDir * zDir));
    const isLargeBasin = archetype === 'cratered-spheroid' && c === 0;
    craters.push({
      dx: rHoriz * Math.cos(phi),
      dy: zDir,
      dz: rHoriz * Math.sin(phi),
      angRadius: isLargeBasin ? 0.62 : 0.2 + rng() * 0.24,
      depth: isLargeBasin ? 0.16 : 0.055 + rng() * 0.075,
    });
  }

  // Generate 4-6 protruding surface boulders
  const boulderCount = 4 + (archetypeIndex % 3);
  const boulders: BoulderSpec[] = [];
  for (let b = 0; b < boulderCount; b++) {
    const zDir = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const rHoriz = Math.sqrt(Math.max(0, 1 - zDir * zDir));
    boulders.push({
      dx: rHoriz * Math.cos(phi),
      dy: zDir,
      dz: rHoriz * Math.sin(phi),
      angRadius: 0.14 + rng() * 0.14,
      height: 0.045 + rng() * 0.065,
    });
  }

  // Generate 2-3 angular fracture planes for blocky/shard archetypes
  const cleavagePlanes: Array<{ nx: number; ny: number; nz: number; cut: number }> = [];
  if (
    archetype === 'angular-shard' ||
    archetype === 'lumpy-potato-b' ||
    archetype === 'irregular-rubble'
  ) {
    const planeCount = archetype === 'angular-shard' ? 4 : 2;
    for (let p = 0; p < planeCount; p++) {
      const zDir = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const rH = Math.sqrt(Math.max(0, 1 - zDir * zDir));
      cleavagePlanes.push({
        nx: rH * Math.cos(phi),
        ny: zDir,
        nz: rH * Math.sin(phi),
        cut: 0.68 + rng() * 0.14,
      });
    }
  }

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const nx = vx / len;
    const ny = vy / len;
    const nz = vz / len;

    // 1. Broad irregular shape noise + rough craggy ridge detail
    const broad = fbm3D(nx * 1.5, ny * 1.5, nz * 1.5, seed + 17, 4) * 0.2;
    const crag = (ridged3D(nx * 3.1, ny * 3.1, nz * 3.1, seed + 521, 3) - 0.38) * 0.14;
    const fine = fbm3D(nx * 6.0, ny * 6.0, nz * 6.0, seed + 1901, 2) * 0.045;

    // 2. Crater pits (bowl floor + raised ejecta rim)
    let craterDisp = 0;
    for (let c = 0; c < craters.length; c++) {
      const cr = craters[c];
      const dot = Math.max(-1, Math.min(1, nx * cr.dx + ny * cr.dy + nz * cr.dz));
      const ang = Math.acos(dot);
      if (ang < cr.angRadius * 1.38) {
        const u = ang / cr.angRadius;
        if (u < 1.0) {
          craterDisp -= cr.depth * (1 - u * u) * (1 - 0.2 * u * u);
        } else {
          const t = (u - 1.0) / 0.38;
          const rim = Math.sin(Math.min(1, t) * Math.PI);
          craterDisp += cr.depth * 0.26 * rim * (1 - t);
        }
      }
    }

    // 3. Surface boulders
    let boulderDisp = 0;
    for (let b = 0; b < boulders.length; b++) {
      const bo = boulders[b];
      const dot = Math.max(-1, Math.min(1, nx * bo.dx + ny * bo.dy + nz * bo.dz));
      const ang = Math.acos(dot);
      if (ang < bo.angRadius) {
        const u = ang / bo.angRadius;
        boulderDisp += bo.height * Math.pow(1 - u * u, 1.4);
      }
    }

    // 4. Archetype macro silhouette & triaxial aspect ratios (~1 : 0.8 : 0.6)
    let sx = 1.0;
    let sy = 0.8;
    let sz = 0.62;
    let shapeFactor = 1.0;
    let bendY = 0;
    let bendZ = 0;

    switch (archetype) {
      case 'elongated-eros': {
        sx = 1.32;
        sy = 0.72;
        sz = 0.60;
        // Slight banana-like saddle curve along X (like 433 Eros)
        bendY = 0.14 * baseRadius * (nx * nx - 0.35);
        bendZ = 0.08 * baseRadius * Math.sin(nx * 2.1);
        // Subtle mid-body waist
        shapeFactor -= 0.08 * Math.exp(-nx * nx * 6.5);
        break;
      }
      case 'contact-binary-itokawa': {
        sx = 1.36;
        sy = 0.74;
        sz = 0.64;
        // Classic peanut-shaped contact binary: pinched neck around x = -0.14
        const neck = Math.exp(-Math.pow((nx + 0.14) / 0.24, 2));
        const headLobe = Math.exp(-Math.pow((nx + 0.68) / 0.42, 2)) * 0.12;
        const bodyLobe = Math.exp(-Math.pow((nx - 0.44) / 0.56, 2)) * 0.18;
        shapeFactor = 0.86 - 0.34 * neck + headLobe + bodyLobe;
        bendY = 0.06 * baseRadius * nx;
        break;
      }
      case 'contact-binary-bilobed': {
        sx = 1.28;
        sy = 0.80;
        sz = 0.60;
        // Angled bilobed dumbbell
        const uAxis = nx * 0.92 + ny * 0.39;
        const pinch = Math.exp(-Math.pow((uAxis - 0.06) / 0.23, 2));
        shapeFactor = 0.94 - 0.32 * pinch;
        break;
      }
      case 'spinning-top-bennu': {
        // Diamond spinning top with sharp equatorial ridge (Bennu/Ryugu)
        sx = 1.04;
        sy = 0.84;
        sz = 0.98;
        const eqDist = Math.abs(ny);
        const eqRidge = Math.exp(-Math.pow(eqDist / 0.22, 2)) * 0.18;
        const diamondSlope = 1.04 - 0.24 * eqDist;
        shapeFactor = diamondSlope + eqRidge;
        break;
      }
      case 'spinning-top-ryugu': {
        sx = 1.06;
        sy = 0.82;
        sz = 0.96;
        const eqDist = Math.abs(ny);
        const ridge = Math.exp(-Math.pow((eqDist - 0.04) / 0.19, 2)) * 0.21;
        // Subtle 4-cornered equatorial bulge like Ryugu
        const az = Math.atan2(nz, nx);
        const quadBulge = 0.045 * Math.cos(az * 4.0) * (1 - eqDist);
        shapeFactor = 1.0 - 0.22 * eqDist + ridge + quadBulge;
        break;
      }
      case 'lumpy-potato-a': {
        sx = 1.14;
        sy = 0.84;
        sz = 0.66;
        shapeFactor = 0.98 + 0.09 * Math.sin(nx * 2.4 + ny * 1.8);
        break;
      }
      case 'lumpy-potato-b': {
        sx = 1.08;
        sy = 0.86;
        sz = 0.64;
        shapeFactor = 0.96 + 0.1 * Math.cos(ny * 2.8 - nz * 2.1);
        break;
      }
      case 'angular-shard': {
        sx = 1.24;
        sy = 0.78;
        sz = 0.56;
        // Tapered collisional wedge
        shapeFactor = 0.96 + 0.14 * nx - 0.08 * Math.abs(nz);
        break;
      }
      case 'cratered-spheroid': {
        sx = 1.04;
        sy = 0.88;
        sz = 0.76;
        shapeFactor = 0.98;
        break;
      }
      case 'irregular-rubble': {
        sx = 1.16;
        sy = 0.82;
        sz = 0.64;
        // Extra multi-lobe rubble lumpiness
        shapeFactor = 0.95 + 0.12 * fbm3D(nx * 2.4, ny * 2.4, nz * 2.4, seed + 881, 3);
        break;
      }
    }

    let radial = Math.max(0.46, shapeFactor + broad + crag + fine + craterDisp + boulderDisp);

    // 5. Apply planar cleavage cuts for rough angular edges
    for (let p = 0; p < cleavagePlanes.length; p++) {
      const pl = cleavagePlanes[p];
      const proj = nx * pl.nx + ny * pl.ny + nz * pl.nz;
      if (proj > 0.1) {
        const maxR = pl.cut / proj;
        if (radial > maxR) {
          radial = radial * 0.25 + maxR * 0.75;
        }
      }
    }

    const rFinal = baseRadius * radial;
    pos.setXYZ(i, nx * rFinal * sx, ny * rFinal * sy + bendY, nz * rFinal * sz + bendZ);
  }

  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/**
 * Generates all 10 distinct belt asteroid geometries at load time.
 * Returns geometries plus triangle count per rock.
 */
export function createBeltAsteroidGeometries(options?: {
  baseRadius?: number;
  smoothMode?: boolean;
}): { geometries: THREE.BufferGeometry[]; trianglesPerRock: number } {
  const baseRadius = options?.baseRadius ?? 0.18;
  const detail = options?.smoothMode ? 2 : 4; // 180 tris phone/Smooth/XR, 500 tris desktop
  const geometries = BELT_ASTEROID_SHAPE_ARCHETYPES.map((arch, idx) =>
    createAsteroidArchetypeGeometry(arch, idx, baseRadius, detail)
  );
  const first = geometries[0];
  const triCount = first.index
    ? Math.round(first.index.count / 3)
    : Math.round(first.getAttribute('position').count / 3);
  return { geometries, trianglesPerRock: triCount };
}

// ---------- Authentic Dark Asteroid Albedo Colors ----------

export interface SampledBeltRockColor {
  taxonomy: AsteroidTaxonomyCode;
  taxonomyIndex: 0 | 1 | 2;
  /** Linear RGB values strictly inside authentic geometric albedo limits */
  r: number;
  g: number;
  b: number;
  albedo: number;
}

/**
 * Assigns an authentic main-belt taxonomic type & linear reflectance color:
 * - ~75% C-type (charcoal grey to dark brown): 0.04–0.08
 * - ~17% S-type (grey-tan):                    0.15–0.25
 * - ~8%  M-type (grey with faint blue tint):   0.10–0.18
 */
export function sampleBeltRockAlbedoColor(
  taxRoll: number,
  shadeRoll: number,
  tintRoll: number
): SampledBeltRockColor {
  if (taxRoll < 0.75) {
    // C-type carbonaceous: charcoal grey to dark brown, strictly 0.04..0.08
    const base = 0.044 + shadeRoll * 0.032; // [0.044, 0.076]
    const warmBrown = tintRoll; // 0 = charcoal, 1 = dark brown
    const r = THREE.MathUtils.clamp(base * (1.0 + warmBrown * 0.07), 0.04, 0.08);
    const g = THREE.MathUtils.clamp(base * (0.98 + warmBrown * 0.02), 0.04, 0.08);
    const b = THREE.MathUtils.clamp(base * (0.95 - warmBrown * 0.07), 0.04, 0.08);
    return {
      taxonomy: 'C',
      taxonomyIndex: 0,
      r,
      g,
      b,
      albedo: (r + g + b) / 3,
    };
  }

  if (taxRoll < 0.92) {
    // S-type stony silicate: grey-tan, strictly 0.15..0.25
    const base = 0.158 + shadeRoll * 0.082; // [0.158, 0.240]
    const tanTint = tintRoll;
    const r = THREE.MathUtils.clamp(base * (1.02 + tanTint * 0.04), 0.15, 0.25);
    const g = THREE.MathUtils.clamp(base * (0.99 + tanTint * 0.01), 0.15, 0.25);
    const b = THREE.MathUtils.clamp(base * (0.96 - tanTint * 0.05), 0.15, 0.25);
    return {
      taxonomy: 'S',
      taxonomyIndex: 1,
      r,
      g,
      b,
      albedo: (r + g + b) / 3,
    };
  }

  // M-type metallic: cool dark grey with faint blue tint, strictly 0.10..0.18
  const base = 0.108 + shadeRoll * 0.064; // [0.108, 0.172]
  const blueTint = tintRoll;
  const r = THREE.MathUtils.clamp(base * (0.96 - blueTint * 0.03), 0.10, 0.18);
  const g = THREE.MathUtils.clamp(base * 0.99, 0.10, 0.18);
  const b = THREE.MathUtils.clamp(base * (1.03 + blueTint * 0.04), 0.10, 0.18);
  return {
    taxonomy: 'M',
    taxonomyIndex: 2,
    r,
    g,
    b,
    albedo: (r + g + b) / 3,
  };
}

// ---------- Far-View Dust Haze & Close-Up LOD State ----------

/**
 * Computes whether 3D asteroid rock meshes should be visible or replaced by the
 * faint, thin far-view dust haze.
 * - Far view (overview of Solar System): `show3dRocks === false`, faint dust haze + sparse points.
 * - Close up (inside/near the belt, or inspecting a selected belt rock): `show3dRocks === true`.
 */
export function computeBeltLodState(params: {
  cameraPos: { x: number; y: number; z: number };
  innerRadius: number;
  outerRadius: number;
  hasSelectedBeltAsteroid: boolean;
  smoothMode?: boolean;
}): BeltLodState {
  const { cameraPos, innerRadius, outerRadius, hasSelectedBeltAsteroid, smoothMode = false } = params;
  const rHoriz = Math.hypot(cameraPos.x, cameraPos.z);
  const dr =
    rHoriz < innerRadius ? innerRadius - rHoriz : rHoriz > outerRadius ? rHoriz - outerRadius : 0;
  const distToBelt = Math.hypot(dr, cameraPos.y);

  const beltWidth = Math.max(2.0, outerRadius - innerRadius);
  // 3D rocks appear only when camera is close to the belt annulus (or inspecting a rock)
  const closeThreshold = (smoothMode ? 1.1 : 1.35) * beltWidth;
  const fullDetailDist = closeThreshold * 0.45;

  const show3dRocks = hasSelectedBeltAsteroid || distToBelt <= closeThreshold;
  const rockFade = hasSelectedBeltAsteroid
    ? 1.0
    : show3dRocks
      ? THREE.MathUtils.clamp(
          1 - (distToBelt - fullDetailDist) / Math.max(0.01, closeThreshold - fullDetailDist),
          0.18,
          1.0
        )
      : 0.0;

  // Far view shows a very subtle, thin dusty haze & faint sparse dust points (not bright gravel)
  const farBlend = THREE.MathUtils.clamp(
    (distToBelt - fullDetailDist) / Math.max(1.0, closeThreshold * 1.1),
    0.0,
    1.0
  );
  const dustPointsOpacity = 0.08 + farBlend * 0.24;
  const dustBandOpacity = 0.018 + farBlend * 0.055;

  return {
    distToBelt,
    show3dRocks,
    rockFade,
    dustPointsOpacity,
    dustBandOpacity,
  };
}

// ---------- Soft Circular Point Sprite for Dust Haze ----------

function createDustPointTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const d = Math.hypot(dx, dy);
      const a = Math.max(0, 1 - d);
      const soft = a * a * (3 - 2 * a);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(soft * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------- Main Belt Builder ----------

const _beltDummy = new THREE.Object3D();

export function buildRealisticAsteroidBelt(
  innerR: number,
  outerR: number,
  requestedCount: number,
  options?: { smoothMode?: boolean }
): BuiltAsteroidBelt {
  const smoothMode = Boolean(options?.smoothMode);
  // Fewer rocks and lower triangle count on phones / Smooth / XR, same authentic dark albedos
  const count = smoothMode ? Math.max(120, Math.round(requestedCount * 0.55)) : requestedCount;

  const { geometries, trianglesPerRock } = createBeltAsteroidGeometries({
    baseRadius: 0.18,
    smoothMode,
  });

  // Shared dusty regolith material: Sun is main light, tiny fill, roughness near 1, zero plastic shine
  const rockMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.08,
    flatShading: false,
  });
  applyTriplanarRegolithToMaterial(rockMaterial, 4.4, 0.9);

  const angles = new Float32Array(count);
  const radii = new Float32Array(count);
  const heights = new Float32Array(count);
  const speeds = new Float32Array(count);
  const scales = new Float32Array(count * 3);
  const rotations = new Float32Array(count * 3);
  const shapeIndices = new Uint8Array(count);
  const localInstanceIds = new Uint16Array(count);
  const taxonomyCodes = new Uint8Array(count);
  const albedos = new Float32Array(count);

  const rng = createMulberry32(0x4b317a29);

  // Partition global asteroids across the 10 distinct shapes
  const bucketGlobalIds: number[][] = Array.from({ length: BELT_SHAPE_COUNT }, () => []);
  const colorList: Array<{ r: number; g: number; b: number }> = new Array(count);

  for (let i = 0; i < count; i++) {
    const shapeIdx = i % BELT_SHAPE_COUNT;
    shapeIndices[i] = shapeIdx;
    localInstanceIds[i] = bucketGlobalIds[shapeIdx].length;
    bucketGlobalIds[shapeIdx].push(i);

    const t = rng();
    const r = innerR + Math.pow(t, 0.92) * (outerR - innerR);
    const angle = rng() * Math.PI * 2;
    const height = (rng() - 0.5) * 1.45 * (1 - Math.abs(t - 0.5));
    const speed = 0.0085 * Math.pow(innerR / r, 1.5);

    angles[i] = angle;
    radii[i] = r;
    heights[i] = height;
    speeds[i] = speed;

    // Realistic triaxial size variation (most belt rocks are small pebbles/boulders, a few larger)
    const baseScale = 0.42 + Math.pow(rng(), 2.2) * 1.15;
    scales[i * 3] = baseScale * (0.9 + rng() * 0.24);
    scales[i * 3 + 1] = baseScale * (0.78 + rng() * 0.22);
    scales[i * 3 + 2] = baseScale * (0.76 + rng() * 0.24);

    rotations[i * 3] = rng() * Math.PI * 2;
    rotations[i * 3 + 1] = rng() * Math.PI * 2;
    rotations[i * 3 + 2] = rng() * Math.PI * 2;

    const sampled = sampleBeltRockAlbedoColor(rng(), rng(), rng());
    taxonomyCodes[i] = sampled.taxonomyIndex;
    albedos[i] = sampled.albedo;
    colorList[i] = { r: sampled.r, g: sampled.g, b: sampled.b };
  }

  const group = new THREE.Group();
  group.name = 'main-asteroid-belt-group';

  const rockMeshes: THREE.InstancedMesh[] = [];
  const tmpColor = new THREE.Color();

  for (let s = 0; s < BELT_SHAPE_COUNT; s++) {
    const ids = bucketGlobalIds[s];
    const bucketCount = Math.max(1, ids.length);
    const instMesh = new THREE.InstancedMesh(geometries[s], rockMaterial, bucketCount);
    instMesh.name = `asteroid-belt-shape-${BELT_ASTEROID_SHAPE_ARCHETYPES[s]}`;
    instMesh.castShadow = false;
    instMesh.receiveShadow = true;
    instMesh.frustumCulled = false;

    const globalIdMap = new Uint16Array(bucketCount);
    for (let localIdx = 0; localIdx < ids.length; localIdx++) {
      const gIdx = ids[localIdx];
      globalIdMap[localIdx] = gIdx;

      const ang = angles[gIdx];
      const rad = radii[gIdx];
      _beltDummy.position.set(Math.cos(ang) * rad, heights[gIdx], Math.sin(ang) * rad);
      _beltDummy.rotation.set(rotations[gIdx * 3], rotations[gIdx * 3 + 1], rotations[gIdx * 3 + 2]);
      _beltDummy.scale.set(scales[gIdx * 3], scales[gIdx * 3 + 1], scales[gIdx * 3 + 2]);
      _beltDummy.updateMatrix();
      instMesh.setMatrixAt(localIdx, _beltDummy.matrix);

      // Three.js Color.setRGB stores linear reflectance directly (no sRGB boost)
      const c = colorList[gIdx];
      tmpColor.setRGB(c.r, c.g, c.b);
      instMesh.setColorAt(localIdx, tmpColor);
    }

    instMesh.userData.beltShapeIndex = s;
    instMesh.userData.globalIds = globalIdMap;
    instMesh.instanceMatrix.needsUpdate = true;
    if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;

    group.add(instMesh);
    rockMeshes.push(instMesh);
  }

  // Far-view subtle dust point cloud (represents faint unresolved asteroid belt dust)
  const dustCount = smoothMode ? Math.min(480, count) : Math.min(900, Math.round(count * 1.4));
  const dustPos = new Float32Array(dustCount * 3);
  const dustCol = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const t = rng();
    const r = innerR + Math.pow(t, 0.94) * (outerR - innerR);
    const ang = rng() * Math.PI * 2;
    const h = (rng() - 0.5) * 1.15 * (1 - Math.abs(t - 0.5));
    dustPos[i * 3] = Math.cos(ang) * r;
    dustPos[i * 3 + 1] = h;
    dustPos[i * 3 + 2] = Math.sin(ang) * r;

    // Subtle dusty charcoal-tan points (dark, never bright gravel)
    const c = sampleBeltRockAlbedoColor(rng(), rng(), rng());
    // Gentle lift only for sub-pixel point visibility against space black, staying muted
    const lift = 1.65;
    dustCol[i * 3] = Math.min(0.42, c.r * lift + 0.08);
    dustCol[i * 3 + 1] = Math.min(0.41, c.g * lift + 0.075);
    dustCol[i * 3 + 2] = Math.min(0.40, c.b * lift + 0.07);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
  const dustTex = createDustPointTexture();
  const dustMat = new THREE.PointsMaterial({
    size: smoothMode ? 0.24 : 0.21,
    sizeAttenuation: true,
    map: dustTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.name = 'asteroid-belt-far-dust-points';
  dustPoints.renderOrder = 1;
  group.add(dustPoints);

  // Far-view ultra-faint thin dust annulus band (soft radial falloff, dark dusty ochre-grey)
  const bandGeo = new THREE.RingGeometry(innerR * 0.96, outerR * 1.04, 96, 1);
  bandGeo.rotateX(-Math.PI / 2);
  const bandMat = new THREE.ShaderMaterial({
    uniforms: {
      uInner: { value: innerR },
      uOuter: { value: outerR },
      uOpacity: { value: 0.055 },
      uColor: { value: new THREE.Color('#6b635a') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uInner;
      uniform float uOuter;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec3 vLocalPos;
      void main() {
        float r = length(vLocalPos.xz);
        float t = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);
        // Smooth bell curve peaking in mid-belt and fading to 0 at both edges
        float edge = sin(t * 3.14159265);
        float profile = pow(max(0.0, edge), 1.6);
        float alpha = profile * uOpacity;
        if (alpha <= 0.001) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
  const dustBand = new THREE.Mesh(bandGeo, bandMat);
  dustBand.name = 'asteroid-belt-far-dust-band';
  dustBand.renderOrder = 0;
  group.add(dustBand);

  const updateFrame: BuiltAsteroidBelt['updateFrame'] = ({
    cameraPos,
    elapsedSec,
    beltStep,
    hasSelectedBeltAsteroid,
    smoothMode: frameSmoothMode,
  }) => {
    const lod = computeBeltLodState({
      cameraPos,
      innerRadius: innerR,
      outerRadius: outerR,
      hasSelectedBeltAsteroid,
      smoothMode: frameSmoothMode ?? smoothMode,
    });

    dustMat.opacity = lod.dustPointsOpacity;
    bandMat.uniforms.uOpacity.value = lod.dustBandOpacity;

    // Gently rotate dust cloud with average belt angular speed
    if (Math.abs(beltStep) > 1e-7) {
      dustPoints.rotation.y += beltStep * 0.0072;
    }

    // Advance orbital angles for all asteroids (so picking/re-entering close-up stays coherent)
    const doMove = Math.abs(beltStep) > 1e-7;
    if (doMove) {
      for (let i = 0; i < count; i++) {
        angles[i] += speeds[i] * beltStep;
      }
    }

    // Show 3D rock meshes ONLY up close or while inspecting a belt asteroid
    for (let s = 0; s < rockMeshes.length; s++) {
      rockMeshes[s].visible = lod.show3dRocks;
    }

    if (lod.show3dRocks) {
      const sFactor = 0.65 + 0.35 * lod.rockFade;
      for (let i = 0; i < count; i++) {
        const ang = angles[i];
        const r = radii[i];
        _beltDummy.position.set(Math.cos(ang) * r, heights[i], Math.sin(ang) * r);
        _beltDummy.rotation.set(
          rotations[i * 3] + elapsedSec * 0.08,
          rotations[i * 3 + 1] + elapsedSec * 0.06,
          rotations[i * 3 + 2]
        );
        _beltDummy.scale.set(
          scales[i * 3] * sFactor,
          scales[i * 3 + 1] * sFactor,
          scales[i * 3 + 2] * sFactor
        );
        _beltDummy.updateMatrix();
        rockMeshes[shapeIndices[i]].setMatrixAt(localInstanceIds[i], _beltDummy.matrix);
      }
      for (let s = 0; s < rockMeshes.length; s++) {
        rockMeshes[s].instanceMatrix.needsUpdate = true;
      }
    }

    return lod;
  };

  return {
    group,
    mesh: rockMeshes[0],
    rockMeshes,
    rockMaterial,
    dustPoints,
    dustBand,
    count,
    innerRadius: innerR,
    outerRadius: outerR,
    trianglesPerRock,
    angles,
    radii,
    heights,
    speeds,
    scales,
    rotations,
    shapeIndices,
    localInstanceIds,
    taxonomyCodes,
    albedos,
    updateFrame,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      rockMaterial.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      dustTex.dispose();
      bandGeo.dispose();
      bandMat.dispose();
    },
  };
}
