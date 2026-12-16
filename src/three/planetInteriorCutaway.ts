import * as THREE from 'three';
import { CelestialBodyData } from '../data/systems';
import {
  buildPlanetaryInteriorProfile,
  PlanetaryInteriorLayer,
  PlanetaryInteriorProfile,
} from '../data/planetaryInteriors';

export interface BuiltPlanetInteriorCutaway {
  planetId: string;
  profile: PlanetaryInteriorProfile;
  /** Root group attached inside BuiltPlanet.root */
  root: THREE.Group;
  /** Rotates around Y so the open (+X,+Y,+Z) cutaway octant aims toward the visitor camera */
  aimTowardDirection: (worldDirX: number, worldDirZ: number) => void;
  /** Syncs the cutaway outer crust & sliding cap material with the planet's live texture/mode */
  syncExteriorTexture: (
    map: THREE.Texture | null,
    bumpMap: THREE.Texture | null,
    roughnessMap: THREE.Texture | null,
    bumpScale: number,
    roughness: number,
    metalness: number
  ) => void;
  /** Smoothly animates cutaway opening (0 = closed exterior, 1 = full interior revealed) */
  update: (
    dt: number,
    elapsed: number,
    openTarget: number,
    highlightedLayerId: string | null
  ) => number;
  getOpenProgress: () => number;
  dispose: () => void;
}

const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI * 0.5;
const _diagDir = new THREE.Vector3(1, 1, 1).normalize();

/**
 * Generates an indexed BufferGeometry representing a sphere with the (+X, +Y, +Z)
 * 90° octant cleanly removed (phi ∈ [PI/2, PI], theta ∈ [0, PI/2]), while preserving
 * exact equirectangular UVs matching Three.js's standard SphereGeometry.
 */
export function buildCutawayShellGeometry(
  radius: number,
  widthSegments: number,
  heightSegments: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const appendPatch = (
    phiStart: number,
    phiLen: number,
    thetaStart: number,
    thetaLen: number,
    wSegs: number,
    hSegs: number
  ) => {
    const baseVertex = positions.length / 3;
    const stride = wSegs + 1;

    for (let iy = 0; iy <= hSegs; iy++) {
      const vFrac = iy / hSegs;
      const theta = thetaStart + vFrac * thetaLen;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const uvV = 1 - theta / Math.PI;

      for (let ix = 0; ix <= wSegs; ix++) {
        const uFrac = ix / wSegs;
        const phi = phiStart + uFrac * phiLen;
        const nx = -Math.cos(phi) * sinT;
        const ny = cosT;
        const nz = Math.sin(phi) * sinT;

        positions.push(nx * radius, ny * radius, nz * radius);
        normals.push(nx, ny, nz);
        uvs.push(phi / TWO_PI, uvV);
      }
    }

    for (let iy = 0; iy < hSegs; iy++) {
      for (let ix = 0; ix < wSegs; ix++) {
        const a = baseVertex + iy * stride + ix + 1;
        const b = baseVertex + iy * stride + ix;
        const c = baseVertex + (iy + 1) * stride + ix;
        const d = baseVertex + (iy + 1) * stride + ix + 1;
        if (iy !== 0 || thetaStart > 0.001) {
          indices.push(a, b, d);
        }
        if (iy !== hSegs - 1 || thetaStart + thetaLen < Math.PI - 0.001) {
          indices.push(b, c, d);
        }
      }
    }
  };

  // Patch 1: Complete southern hemisphere (theta ∈ [PI/2, PI], full 360° phi)
  const halfH = Math.max(8, Math.round(heightSegments * 0.5));
  appendPatch(0, TWO_PI, HALF_PI, HALF_PI, widthSegments, halfH);

  // Patch 2: Top 3/4 hemisphere skipping phi ∈ [PI/2, PI] (which is the +X, +Y, +Z octant)
  // Part 2a: phi ∈ [0, PI/2]
  const quarterW = Math.max(8, Math.round(widthSegments * 0.25));
  appendPatch(0, HALF_PI, 0, HALF_PI, quarterW, halfH);
  // Part 2b: phi ∈ [PI, 2*PI]
  const halfW = Math.max(16, Math.round(widthSegments * 0.5));
  appendPatch(Math.PI, Math.PI, 0, HALF_PI, halfW, halfH);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates the extracted 1/8th octant cap (phi ∈ [PI/2, PI], theta ∈ [0, PI/2])
 * that smoothly slides outward along (+1, +1, +1) and fades when visiting the planet.
 */
function buildExtractedOctantCapGeometry(
  radius: number,
  quarterW: number,
  halfH: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const stride = quarterW + 1;

  for (let iy = 0; iy <= halfH; iy++) {
    const theta = (iy / halfH) * HALF_PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const uvV = 1 - theta / Math.PI;
    for (let ix = 0; ix <= quarterW; ix++) {
      const phi = HALF_PI + (ix / quarterW) * HALF_PI;
      const nx = -Math.cos(phi) * sinT;
      const ny = cosT;
      const nz = Math.sin(phi) * sinT;
      positions.push(nx * radius, ny * radius, nz * radius);
      normals.push(nx, ny, nz);
      uvs.push(phi / TWO_PI, uvV);
    }
  }

  for (let iy = 0; iy < halfH; iy++) {
    for (let ix = 0; ix < quarterW; ix++) {
      const a = iy * stride + ix + 1;
      const b = iy * stride + ix;
      const c = (iy + 1) * stride + ix;
      const d = (iy + 1) * stride + ix + 1;
      if (iy !== 0) indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds one quarter-annulus planar cross-section face spanning radius [innerR, outerR]
 * and angle [0, PI/2] with radial polar UVs where:
 *   u = rNorm * cos(angle) ∈ [0..1]
 *   v = rNorm * sin(angle) ∈ [0..1]
 * so a single concentric procedural cross-section texture maps cleanly onto all 3 faces.
 */
export function buildQuarterAnnulusFaceGeometry(
  plane: 'xz' | 'xy' | 'yz',
  innerR: number,
  outerR: number,
  radialSteps = 20,
  arcSteps = 44
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const nx = plane === 'yz' ? 1 : 0;
  const ny = plane === 'xz' ? 1 : 0;
  const nz = plane === 'xy' ? 1 : 0;
  const stride = arcSteps + 1;

  for (let ir = 0; ir <= radialSteps; ir++) {
    const tR = ir / radialSteps;
    const r = innerR + (outerR - innerR) * tR;
    const rNorm = outerR > 0 ? r / outerR : 0;

    for (let ia = 0; ia <= arcSteps; ia++) {
      const ang = (ia / arcSteps) * HALF_PI;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      let x = 0;
      let y = 0;
      let z = 0;
      if (plane === 'xz') {
        x = r * ca;
        z = r * sa;
      } else if (plane === 'xy') {
        x = r * ca;
        y = r * sa;
      } else {
        z = r * ca;
        y = r * sa;
      }

      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      uvs.push(rNorm * ca, rNorm * sa);
    }
  }

  for (let ir = 0; ir < radialSteps; ir++) {
    for (let ia = 0; ia < arcSteps; ia++) {
      const a = ir * stride + ia;
      const b = (ir + 1) * stride + ia;
      const c = (ir + 1) * stride + ia + 1;
      const d = ir * stride + ia + 1;
      // Ensure outward-facing winding for (+Y on xz, +Z on xy, +X on yz)
      if (plane === 'xz') {
        indices.push(a, c, b);
        indices.push(a, d, c);
      } else if (plane === 'xy') {
        indices.push(a, b, c);
        indices.push(a, c, d);
      } else {
        indices.push(a, c, b);
        indices.push(a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates paired procedural 512×512 color + emissive CanvasTextures depicting the
 * planet's concentric internal shells, mantle convection swirls, thermal plumes,
 * and sharp geophysical discontinuities (CMB, Moho, transition zones).
 */
function createCrossSectionTextures(profile: PlanetaryInteriorProfile): {
  colorMap: THREE.Texture;
  emissiveMap: THREE.Texture;
} {
  const size = 512;
  if (typeof document === 'undefined') {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 160, 60, 255]), 1, 1);
    fallback.colorSpace = THREE.SRGBColorSpace;
    fallback.needsUpdate = true;
    return { colorMap: fallback, emissiveMap: fallback.clone() };
  }

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const eImg = eCtx.createImageData(size, size);

  // Pre-parse layer RGB colors
  const parsed = profile.layers.map((layer) => {
    const c1 = new THREE.Color(layer.colorHex);
    const c2 = new THREE.Color(layer.secondaryColorHex);
    const em = new THREE.Color(layer.emissiveHex);
    return { layer, c1, c2, em };
  });

  // Deterministic angle-radial hash noise for convective plumes and rock grain
  const pseudoNoise = (r: number, ang: number, freqR: number, freqA: number, seed: number) => {
    const v1 = Math.sin(r * freqR + Math.cos(ang * freqA + seed) * 2.1 + seed);
    const v2 = Math.cos(ang * (freqA * 1.7) - r * (freqR * 0.65) + seed * 1.9);
    const v3 = Math.sin((r * freqR * 2.2) + (ang * freqA * 2.4) - seed * 0.7);
    return (v1 * 0.45 + v2 * 0.35 + v3 * 0.2) * 0.5 + 0.5;
  };

  for (let py = 0; py < size; py++) {
    // Three.js CanvasTexture flips Y by default, so v = 1 - py/(size-1) maps bottom-left to (0,0)
    const v = 1 - py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1);
      const r = Math.hypot(u, v);
      const ang = Math.atan2(v, u);
      const idx = (py * size + px) * 4;

      // Pick matching interior shell
      let chosen = parsed[parsed.length - 1];
      for (let k = 0; k < parsed.length; k++) {
        if (r <= parsed[k].layer.outerFrac + 0.001) {
          chosen = parsed[k];
          break;
        }
      }

      const { layer, c1, c2, em } = chosen;
      const span = Math.max(0.01, layer.outerFrac - layer.innerFrac);
      const localT = THREE.MathUtils.clamp((r - layer.innerFrac) / span, 0, 1);

      // Convective plumes & radial granulation
      const swirl = pseudoNoise(r, ang, 24, 7, 1.3 + layer.innerFrac * 9);
      const fine = pseudoNoise(r, ang, 64, 19, 4.7 + layer.outerFrac * 13);
      const plume = Math.pow(
        Math.max(0, Math.sin(ang * 10 + Math.sin(r * 16) * 1.4)),
        2
      );

      const mixVal = THREE.MathUtils.clamp(
        localT * 0.45 + swirl * 0.42 + fine * 0.13,
        0,
        1
      );

      let cr = c1.r + (c2.r - c1.r) * mixVal;
      let cg = c1.g + (c2.g - c1.g) * mixVal;
      let cb = c1.b + (c2.b - c1.b) * mixVal;

      // Subtle convective brightening inside molten/mantle/metallic/superionic zones
      if (layer.state !== 'Solid' || layer.innerFrac === 0) {
        const boost = 0.08 * plume + 0.06 * (1 - localT);
        cr = Math.min(1, cr + boost);
        cg = Math.min(1, cg + boost * 0.85);
        cb = Math.min(1, cb + boost * 0.6);
      }

      // Crisp geophysical discontinuity line at each shell boundary
      const distOuter = Math.abs(r - layer.outerFrac);
      const distInner = layer.innerFrac > 0 ? Math.abs(r - layer.innerFrac) : 1;
      const nearBoundary = Math.min(distOuter, distInner);
      if (nearBoundary < 0.0075 && r < 0.992) {
        const edgeDark = 0.64 + (nearBoundary / 0.0075) * 0.36;
        cr *= edgeDark;
        cg *= edgeDark;
        cb *= edgeDark;
      }

      // Subtle thermal darkening right at the outer planetary crust rim
      if (r > 0.975) {
        const rimShade = 0.72 + ((1 - Math.min(1, r)) / 0.025) * 0.28;
        cr *= rimShade;
        cg *= rimShade;
        cb *= rimShade;
      }

      cImg.data[idx] = Math.round(THREE.MathUtils.clamp(cr, 0, 1) * 255);
      cImg.data[idx + 1] = Math.round(THREE.MathUtils.clamp(cg, 0, 1) * 255);
      cImg.data[idx + 2] = Math.round(THREE.MathUtils.clamp(cb, 0, 1) * 255);
      cImg.data[idx + 3] = 255;

      // Emissive thermal radiance map (brightest near core and convective magma channels)
      const emFactor =
        layer.emissiveIntensity *
        (0.68 + 0.32 * (1 - localT) + 0.18 * plume);
      eImg.data[idx] = Math.round(THREE.MathUtils.clamp(em.r * emFactor, 0, 1) * 255);
      eImg.data[idx + 1] = Math.round(THREE.MathUtils.clamp(em.g * emFactor, 0, 1) * 255);
      eImg.data[idx + 2] = Math.round(THREE.MathUtils.clamp(em.b * emFactor, 0, 1) * 255);
      eImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  eCtx.putImageData(eImg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 4;
  colorMap.needsUpdate = true;

  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;
  emissiveMap.needsUpdate = true;

  return { colorMap, emissiveMap };
}

/**
 * Generates a luminous procedural texture for the protruding 3D solid inner core.
 */
function createCoreSphereTexture(coreLayer: PlanetaryInteriorLayer): THREE.Texture {
  const w = 256;
  const h = 128;
  if (typeof document === 'undefined') {
    const fallback = new THREE.DataTexture(new Uint8Array([255, 220, 140, 255]), 1, 1);
    fallback.colorSpace = THREE.SRGBColorSpace;
    fallback.needsUpdate = true;
    return fallback;
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const c1 = new THREE.Color(coreLayer.colorHex);
  const c2 = new THREE.Color(coreLayer.secondaryColorHex);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const cell =
        0.5 +
        0.28 * Math.sin(u * TWO_PI * 6 + Math.sin(v * Math.PI * 5) * 1.4) +
        0.22 * Math.cos(v * Math.PI * 10 - u * TWO_PI * 4);
      const t = THREE.MathUtils.clamp(cell, 0, 1);
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.round((c1.r + (c2.r - c1.r) * t) * 255);
      img.data[idx + 1] = Math.round((c1.g + (c2.g - c1.g) * t) * 255);
      img.data[idx + 2] = Math.round((c1.b + (c2.b - c1.b) * t) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds 3 orthogonal quarter-arc highlight ribbons for a specific interior layer so
 * hovering/clicking a layer in the legend visually illuminates it on the 3D cross-section.
 */
function buildLayerHighlightGroup(
  radius: number,
  layer: PlanetaryInteriorLayer
): { group: THREE.Group; material: THREE.MeshBasicMaterial; geos: THREE.BufferGeometry[] } {
  const group = new THREE.Group();
  group.visible = false;
  const geos: THREE.BufferGeometry[] = [];
  const innerR = Math.max(0.02, layer.innerFrac * radius);
  const outerR = Math.max(innerR + 0.015, layer.outerFrac * radius);

  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#38bdf8'),
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  if (layer.innerFrac === 0) {
    // Highlight the protruding inner core with a crisp glowing shell
    const coreShellGeo = new THREE.SphereGeometry(outerR * 1.08, 28, 20);
    geos.push(coreShellGeo);
    group.add(new THREE.Mesh(coreShellGeo, material));
  } else {
    const planes: Array<'xz' | 'xy' | 'yz'> = ['xz', 'xy', 'yz'];
    const eps = radius * 0.006;
    for (const p of planes) {
      const geo = buildQuarterAnnulusFaceGeometry(p, innerR, outerR, 2, 32);
      geos.push(geo);
      const mesh = new THREE.Mesh(geo, material);
      if (p === 'xz') mesh.position.y = eps;
      if (p === 'xy') mesh.position.z = eps;
      if (p === 'yz') mesh.position.x = eps;
      group.add(mesh);
    }
  }

  return { group, material, geos };
}

/**
 * Constructs a composite 3D planetary interior cutaway assembly attached to a focused planet:
 *  - 7/8ths cutaway exterior crust matching the planet's live surface map
 *  - 3 radially-textured cross-section wedge faces with convective thermal glow
 *  - Protruding glowing 3D solid inner core + soft core corona + interior thermal point light
 *  - Animated 1/8th cutaway cap that smoothly slides outward and fades when visiting the planet
 *  - Per-layer interactive highlight ribbons
 */
export function buildPlanetInteriorCutaway(
  planet: CelestialBodyData,
  initialSurfaceMat: THREE.MeshStandardMaterial,
  isSoftwareGl: boolean
): BuiltPlanetInteriorCutaway {
  const profile = buildPlanetaryInteriorProfile(planet);
  const R = planet.visualRadius;
  const coreLayer = profile.layers[0];
  const innerCoreR = Math.max(R * 0.16, coreLayer.outerFrac * R);

  const root = new THREE.Group();
  root.name = `planet-interior-cutaway-${planet.id}`;
  root.visible = false;

  // Inner group handles azimuthal orientation so the open octant faces the visitor camera
  const orientGroup = new THREE.Group();
  root.add(orientGroup);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];

  const segW = isSoftwareGl ? 36 : 56;
  const segH = isSoftwareGl ? 24 : 36;

  // 1. Cutaway 7/8ths exterior crust shell (clones live planet surface look)
  const shellGeo = buildCutawayShellGeometry(R, segW, segH);
  disposableGeos.push(shellGeo);
  const shellMat = new THREE.MeshStandardMaterial({
    map: initialSurfaceMat.map,
    bumpMap: initialSurfaceMat.bumpMap,
    bumpScale: initialSurfaceMat.bumpScale,
    roughnessMap: initialSurfaceMat.roughnessMap,
    roughness: initialSurfaceMat.roughness,
    metalness: initialSurfaceMat.metalness,
    side: THREE.FrontSide,
  });
  disposableMats.push(shellMat);
  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  orientGroup.add(shellMesh);

  // 2. Three orthogonal cross-section cutaway planes (from innerCoreR to R)
  const { colorMap: crossColorMap, emissiveMap: crossEmissiveMap } =
    createCrossSectionTextures(profile);
  disposableTexs.push(crossColorMap, crossEmissiveMap);

  const crossMat = new THREE.MeshStandardMaterial({
    map: crossColorMap,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: crossEmissiveMap,
    emissiveIntensity: 1.12,
    roughness: 0.56,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
  disposableMats.push(crossMat);

  const xzGeo = buildQuarterAnnulusFaceGeometry('xz', innerCoreR * 0.96, R * 0.998);
  const xyGeo = buildQuarterAnnulusFaceGeometry('xy', innerCoreR * 0.96, R * 0.998);
  const yzGeo = buildQuarterAnnulusFaceGeometry('yz', innerCoreR * 0.96, R * 0.998);
  disposableGeos.push(xzGeo, xyGeo, yzGeo);

  orientGroup.add(new THREE.Mesh(xzGeo, crossMat));
  orientGroup.add(new THREE.Mesh(xyGeo, crossMat));
  orientGroup.add(new THREE.Mesh(yzGeo, crossMat));

  // Crisp subtle cutaway rim edge lines along the outer crust border of the cut
  const rimCurvePts: THREE.Vector3[] = [];
  const arcN = 28;
  const rRim = R * 1.003;
  // XZ arc
  for (let i = 0; i <= arcN; i++) {
    const a = (i / arcN) * HALF_PI;
    rimCurvePts.push(new THREE.Vector3(rRim * Math.cos(a), 0, rRim * Math.sin(a)));
  }
  // YZ arc (going up from +Z to +Y)
  for (let i = 1; i <= arcN; i++) {
    const a = (i / arcN) * HALF_PI;
    rimCurvePts.push(new THREE.Vector3(0, rRim * Math.sin(a), rRim * Math.cos(a)));
  }
  // XY arc (going down from +Y to +X)
  for (let i = 1; i <= arcN; i++) {
    const a = HALF_PI - (i / arcN) * HALF_PI;
    rimCurvePts.push(new THREE.Vector3(rRim * Math.cos(a), rRim * Math.sin(a), 0));
  }
  const rimGeo = new THREE.BufferGeometry().setFromPoints(rimCurvePts);
  const rimMat = new THREE.LineBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.45,
  });
  disposableGeos.push(rimGeo);
  disposableMats.push(rimMat);
  orientGroup.add(new THREE.Line(rimGeo, rimMat));

  // 3. Protruding 3D solid inner core + soft thermal corona halo
  const coreTex = createCoreSphereTexture(coreLayer);
  disposableTexs.push(coreTex);
  const coreGeo = new THREE.SphereGeometry(innerCoreR, 32, 24);
  const coreMat = new THREE.MeshStandardMaterial({
    map: coreTex,
    emissive: new THREE.Color(coreLayer.emissiveHex),
    emissiveMap: coreTex,
    emissiveIntensity: Math.max(0.95, coreLayer.emissiveIntensity * 0.9),
    roughness: coreLayer.roughness,
    metalness: coreLayer.metalness,
  });
  disposableGeos.push(coreGeo);
  disposableMats.push(coreMat);
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  orientGroup.add(coreMesh);

  const haloGeo = new THREE.SphereGeometry(innerCoreR * 1.18, 24, 18);
  const haloMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(coreLayer.emissiveHex),
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposableGeos.push(haloGeo);
  disposableMats.push(haloMat);
  const coreHalo = new THREE.Mesh(haloGeo, haloMat);
  orientGroup.add(coreHalo);

  // 4. Sliding 1/8th extracted crust cap (glides outward & dissolves as cutaway opens)
  const capGeo = buildExtractedOctantCapGeometry(
    R * 1.001,
    Math.max(10, Math.round(segW * 0.25)),
    Math.max(10, Math.round(segH * 0.5))
  );
  disposableGeos.push(capGeo);
  const capMat = new THREE.MeshStandardMaterial({
    map: initialSurfaceMat.map,
    bumpMap: initialSurfaceMat.bumpMap,
    bumpScale: initialSurfaceMat.bumpScale,
    roughnessMap: initialSurfaceMat.roughnessMap,
    roughness: initialSurfaceMat.roughness,
    metalness: initialSurfaceMat.metalness,
    transparent: true,
    opacity: 1,
  });
  disposableMats.push(capMat);
  const capMesh = new THREE.Mesh(capGeo, capMat);
  orientGroup.add(capMesh);

  // 5. Interactive per-layer highlight ribbons
  const highlightMap = new Map<
    string,
    { group: THREE.Group; material: THREE.MeshBasicMaterial }
  >();
  for (const layer of profile.layers) {
    const builtHl = buildLayerHighlightGroup(R, layer);
    builtHl.geos.forEach((g) => disposableGeos.push(g));
    disposableMats.push(builtHl.material);
    orientGroup.add(builtHl.group);
    highlightMap.set(layer.id, { group: builtHl.group, material: builtHl.material });
  }

  let openProgress = 0;

  return {
    planetId: planet.id,
    profile,
    root,
    aimTowardDirection: (worldDirX: number, worldDirZ: number) => {
      // The open (+X, +Z) bisector in local orientGroup space is at angle +45° (atan2(z, x) = +PI/4).
      // Rotating orientGroup around Y by `ry` transforms local (cos a, sin a) to world angle (a - ry)
      // in Three.js right-handed Y-up coordinates (x' = x cos ry + z sin ry, z' = -x sin ry + z cos ry).
      // Therefore to aim local bisector (+PI/4) toward target azimuth `phi = atan2(worldDirZ, worldDirX)`:
      //   PI/4 - ry = phi  =>  ry = PI/4 - phi.
      const lenSq = worldDirX * worldDirX + worldDirZ * worldDirZ;
      if (lenSq < 1e-6) return;
      const targetAzim = Math.atan2(worldDirZ, worldDirX);
      orientGroup.rotation.y = Math.PI * 0.25 - targetAzim;
    },
    syncExteriorTexture: (map, bumpMap, roughnessMap, bumpScale, roughness, metalness) => {
      if (shellMat.map !== map) {
        shellMat.map = map;
        capMat.map = map;
        shellMat.needsUpdate = true;
        capMat.needsUpdate = true;
      }
      if (shellMat.bumpMap !== bumpMap) {
        shellMat.bumpMap = bumpMap;
        capMat.bumpMap = bumpMap;
      }
      if (shellMat.roughnessMap !== roughnessMap) {
        shellMat.roughnessMap = roughnessMap;
        capMat.roughnessMap = roughnessMap;
      }
      shellMat.bumpScale = bumpScale;
      capMat.bumpScale = bumpScale;
      shellMat.roughness = roughness;
      capMat.roughness = roughness;
      shellMat.metalness = metalness;
      capMat.metalness = metalness;
    },
    update: (dt, elapsed, openTarget, highlightedLayerId) => {
      const clampedTarget = THREE.MathUtils.clamp(openTarget, 0, 1);
      openProgress = THREE.MathUtils.damp(openProgress, clampedTarget, 5.2, Math.max(0.001, dt));
      if (Math.abs(openProgress - clampedTarget) < 0.003) {
        openProgress = clampedTarget;
      }

      const isVisible = openProgress > 0.005;
      root.visible = isVisible;
      if (!isVisible) return openProgress;

      // Animate the sliding extracted octant cap gliding smoothly out and fading away
      const slideT = THREE.MathUtils.smoothstep(openProgress, 0.05, 0.92);
      const slideDist = slideT * R * 1.15;
      capMesh.position.copy(_diagDir).multiplyScalar(slideDist);
      const capOpacity = Math.max(0, 1 - THREE.MathUtils.smoothstep(openProgress, 0.18, 0.78));
      capMat.opacity = capOpacity;
      capMesh.visible = capOpacity > 0.02;

      // Subtle living rotation & gentle thermal pulse on the solid inner core
      coreMesh.rotation.y = elapsed * 0.22;
      const thermalBreath = 1 + 0.04 * Math.sin(elapsed * 2.1);
      coreHalo.scale.setScalar(thermalBreath);

      // Update per-layer interactive highlight ribbons
      highlightMap.forEach((entry, layerId) => {
        const active = highlightedLayerId === layerId;
        entry.group.visible = active;
        if (active) {
          entry.material.opacity = 0.28 + 0.14 * (0.5 + 0.5 * Math.sin(elapsed * 5.0));
        }
      });

      return openProgress;
    },
    getOpenProgress: () => openProgress,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTexs.forEach((t) => t.dispose());
    },
  };
}
