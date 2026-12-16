/**
 * True 3D Interior Dive Renderer for Planets and the Moon
 *
 * Places the viewer (desktop camera or WebXR rig) INSIDE the selected planet or Moon
 * at each layer's true fractional depth (`innerFrac * R < r < outerFrac * R`) from
 * `src/data/planetaryInteriors.ts`, looking inward toward the core with 360° surround
 * visibility of the enclosing layer shell inside its OWN isolated THREE.Scene so
 * external bodies, spacecraft, asteroids, orbits, selection rings, and Sun flares
 * never show through the interior layers.
 *
 * Performance:
 * - Lazy-built only when the user presses "Journey inside" and disposed on exit.
 * - Uses 4–6 lightweight nested spheres sharing 1 unit SphereGeometry; Smooth mode
 *   disables haze and lowers sphere tessellation for steady 72–90 fps on headsets/mobile.
 */

import * as THREE from 'three';
import {
  getJourneyLayersSurfaceToCore,
  PlanetaryInteriorLayer,
  PlanetaryInteriorProfile,
} from '../data/planetaryInteriors';

export interface InteriorDiveCameraParams {
  planetCenter: THREE.Vector3;
  planetRadiusScene: number;
  layer: PlanetaryInteriorLayer;
  /** Unit direction from planet center toward where the viewer enters the shell. */
  viewDir?: THREE.Vector3;
  out?: THREE.Vector3;
}

export interface BuiltPlanetInteriorDive {
  /** Dedicated isolated scene so external orrery bodies/spacecraft/asteroids never bleed through. */
  scene: THREE.Scene;
  root: THREE.Group;
  bodyId: string;
  planetRadiusScene: number;
  /** Layers ordered outermost (0 = crust/atmosphere) -> innermost (N-1 = solid core). */
  layersTopDown: ReadonlyArray<PlanetaryInteriorLayer>;
  update: (params: {
    planetCenter: THREE.Vector3;
    activeLayerIndex: number;
    elapsedSec: number;
    smoothMode: boolean;
  }) => void;
  dispose: () => void;
}

const _defaultViewDir = new THREE.Vector3(0.45, 0.22, 0.86).normalize();
const _normDir = new THREE.Vector3();

/**
 * Computes tight near/far camera clip planes suited to the body's scene radius
 * so thin outer crusts (like the Moon's 0.28 scene-unit radius and 0.978..1.0 crust)
 * never clip against the near plane and retain full depth-buffer precision.
 */
export function computeInteriorDiveCameraClipPlanes(planetRadiusScene: number): {
  near: number;
  far: number;
} {
  const safeR = Math.max(0.05, planetRadiusScene);
  const near = Math.max(0.00025, Math.min(0.015, safeR * 0.0014));
  const far = Math.max(24, safeR * 60);
  return { near, far };
}

/**
 * Computes the exact world-space camera position strictly inside `layer`
 * (`layer.innerFrac * R < distFromCenter < layer.outerFrac * R`).
 */
export function computeInteriorDiveCameraPosition({
  planetCenter,
  planetRadiusScene,
  layer,
  viewDir = _defaultViewDir,
  out = new THREE.Vector3(),
}: InteriorDiveCameraParams): THREE.Vector3 {
  _normDir.copy(viewDir);
  if (_normDir.lengthSq() < 1e-6) {
    _normDir.copy(_defaultViewDir);
  } else {
    _normDir.normalize();
  }

  const inner = Math.max(0, Math.min(1, layer.innerFrac));
  const outer = Math.max(inner + 1e-4, Math.min(1, layer.outerFrac));
  // Place viewer ~58% across the shell thickness (comfortably inside the shell,
  // with clear view of the deeper inner boundary ahead and surrounding wall behind).
  const targetFrac = inner + (outer - inner) * 0.58;
  const dist = planetRadiusScene * targetFrac;

  return out.copy(planetCenter).addScaledVector(_normDir, dist);
}

/**
 * Computes the inward look-at target for a given interior layer dive step.
 */
export function computeInteriorDiveLookTarget(
  planetCenter: THREE.Vector3,
  out = new THREE.Vector3()
): THREE.Vector3 {
  return out.copy(planetCenter);
}

interface BuiltLayerShell {
  layer: PlanetaryInteriorLayer;
  index: number;
  baseOuterR: number;
  layerColor: THREE.Color;
  outerWallMesh: THREE.Mesh;
  outerWallMat: THREE.ShaderMaterial | THREE.MeshBasicMaterial;
  innerGlowMesh: THREE.Mesh;
  innerGlowMat: THREE.ShaderMaterial | THREE.MeshBasicMaterial;
}

const GAS_GIANT_IDS = new Set(['jupiter', 'saturn', 'uranus', 'neptune']);

function createInteriorShellMaterial(
  colorHex: string,
  secondaryHex: string,
  isGasGiant: boolean,
  isInnermost: boolean,
  smoothMode: boolean,
  side: THREE.Side
): THREE.ShaderMaterial | THREE.MeshBasicMaterial {
  const baseColor = new THREE.Color(colorHex);
  const secondaryColor = new THREE.Color(secondaryHex || colorHex);
  if (smoothMode) {
    return new THREE.MeshBasicMaterial({
      color: baseColor,
      side,
      transparent: false,
      depthWrite: true,
    });
  }

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: baseColor },
      uSecondaryColor: { value: secondaryColor },
      uTime: { value: 0.0 },
      uBanding: { value: isGasGiant ? 1.0 : 0.35 },
      uCoreGlow: { value: isInnermost ? 1.0 : 0.0 },
      uIsFront: { value: side === THREE.FrontSide ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      void main() {
        vLocalDir = normalize(position);
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uSecondaryColor;
      uniform float uTime;
      uniform float uBanding;
      uniform float uCoreGlow;
      uniform float uIsFront;
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;

      void main() {
        float lat = vLocalDir.y;
        float lon = atan(vLocalDir.z, vLocalDir.x);
        float bands = 0.5 + 0.5 * sin(lat * 18.0 + sin(lon * 3.0 + uTime * 0.16) * 0.7);
        float fineRipple = 0.5 + 0.5 * sin(lat * 42.0 - lon * 5.0 + uTime * 0.22);
        float mixAmt = mix(fineRipple, bands, 0.65);
        vec3 baseMix = mix(uSecondaryColor, uColor, 0.42 + 0.58 * mixAmt);

        float shade = mix(0.86, 1.16, mixAmt);
        float eqGlow = 1.0 - abs(lat) * 0.18;
        vec3 col = baseMix * mix(0.92, shade, 0.32 + uBanding * 0.42) * eqGlow;

        // Soft rim contrast on deeper inner spheres looking inward
        if (uIsFront > 0.5) {
          float ndotv = clamp(abs(vViewNormal.z), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 2.0);
          col = mix(col * 0.82, col * 1.28 + vec3(0.10, 0.08, 0.05), rim * 0.7 + ndotv * 0.25);
        }

        // Core incandescent warmth
        if (uCoreGlow > 0.5) {
          float pulse = 0.96 + 0.04 * sin(uTime * 1.4);
          col = mix(col, vec3(1.0, 0.96, 0.88), 0.26 * pulse);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side,
    transparent: false,
    depthWrite: true,
  });
}

function createCoreHazeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.28)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.08)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Computes the visual radius of the next deeper boundary sphere ahead of the camera.
 * Keeps the deeper layer cleanly framed at center (angular half-size <= ~17.5 deg) so it
 * NEVER fills the viewport or hides the active layer's enclosing 360-degree vault color.
 */
export function computeNextDeeperSphereRadius(
  planetRadiusScene: number,
  activeLayer: PlanetaryInteriorLayer,
  nextDeeperLayer: PlanetaryInteriorLayer
): number {
  const inner = Math.max(0, Math.min(1, activeLayer.innerFrac));
  const outer = Math.max(inner + 1e-4, Math.min(1, activeLayer.outerFrac));
  const camDist = planetRadiusScene * (inner + (outer - inner) * 0.58);
  const nextOuterR = Math.max(0.01, planetRadiusScene * nextDeeperLayer.outerFrac);
  return Math.max(0.006, Math.min(nextOuterR * 0.92, camDist * 0.3));
}

export function buildPlanetInteriorDive(
  profile: PlanetaryInteriorProfile,
  planetRadiusScene: number,
  smoothMode: boolean
): BuiltPlanetInteriorDive {
  const diveScene = new THREE.Scene();
  diveScene.name = `planet-interior-scene-${profile.planetId}`;
  const bgColor = new THREE.Color(0x05070e);
  diveScene.background = bgColor;

  const root = new THREE.Group();
  root.name = `planet-interior-dive-${profile.planetId}`;
  diveScene.add(root);

  const isGasGiant = GAS_GIANT_IDS.has(profile.planetId);
  const segW = smoothMode ? 22 : 36;
  const segH = smoothMode ? 16 : 24;
  // Shared unit sphere geometry scaled per layer (1 geometry allocation for all shells)
  const sharedUnitSphere = new THREE.SphereGeometry(1, segW, segH);

  // CRITICAL: PlanetaryInteriorProfile.layers is ordered innermost -> outermost!
  // Reverse via getJourneyLayersSurfaceToCore so index 0 = outermost crust/atmosphere
  // and index (N - 1) = innermost solid core, matching interiorJourneyStep exactly.
  const layersTopDown = getJourneyLayersSurfaceToCore(profile);

  const shells: BuiltLayerShell[] = layersTopDown.map((layer, index) => {
    const isInnermost = index === layersTopDown.length - 1;
    const outerR = Math.max(0.015, planetRadiusScene * layer.outerFrac);
    const layerColor = new THREE.Color(layer.colorHex);

    // Enclosing vault seen from inside this layer (opaque BackSide so nothing external leaks)
    const outerWallMat = createInteriorShellMaterial(
      layer.colorHex,
      layer.secondaryColorHex,
      isGasGiant,
      isInnermost,
      smoothMode,
      THREE.BackSide
    );
    const outerWallMesh = new THREE.Mesh(sharedUnitSphere, outerWallMat);
    outerWallMesh.name = `interior-vault-${layer.id}`;
    outerWallMesh.scale.setScalar(outerR);
    outerWallMesh.renderOrder = 20 + index;
    root.add(outerWallMesh);

    // Deeper inner boundary sphere seen ahead toward the body center (opaque FrontSide)
    const innerGlowMat = createInteriorShellMaterial(
      layer.colorHex,
      layer.secondaryColorHex,
      isGasGiant,
      isInnermost,
      smoothMode,
      THREE.FrontSide
    );
    const innerGlowMesh = new THREE.Mesh(sharedUnitSphere, innerGlowMat);
    innerGlowMesh.name = `interior-core-boundary-${layer.id}`;
    innerGlowMesh.scale.setScalar(outerR * 0.3);
    innerGlowMesh.renderOrder = 28 + index;
    root.add(innerGlowMesh);

    return {
      layer,
      index,
      baseOuterR: outerR,
      layerColor,
      outerWallMesh,
      outerWallMat,
      innerGlowMesh,
      innerGlowMat,
    };
  });

  // Soft interior ambient core haze sprite (disabled in Smooth mode for XR performance)
  let hazeTexture: THREE.CanvasTexture | null = null;
  let hazeMat: THREE.SpriteMaterial | null = null;
  let hazeSprite: THREE.Sprite | null = null;
  if (!smoothMode) {
    hazeTexture = createCoreHazeTexture();
    if (hazeTexture) {
      const coreColor = new THREE.Color(
        layersTopDown[layersTopDown.length - 1]?.colorHex ?? '#fde68a'
      );
      hazeMat = new THREE.SpriteMaterial({
        map: hazeTexture,
        color: coreColor,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      hazeSprite = new THREE.Sprite(hazeMat);
      hazeSprite.name = 'interior-core-haze';
      hazeSprite.renderOrder = 36;
      const hazeDiameter = Math.max(0.05, planetRadiusScene * 0.6);
      hazeSprite.scale.set(hazeDiameter, hazeDiameter, 1);
      root.add(hazeSprite);
    }
  }

  return {
    scene: diveScene,
    root,
    bodyId: profile.planetId,
    planetRadiusScene,
    layersTopDown,
    update: ({ planetCenter, activeLayerIndex, elapsedSec, smoothMode: liveSmooth }) => {
      root.position.copy(planetCenter);
      const clampedIdx = Math.max(0, Math.min(shells.length - 1, activeLayerIndex));
      const activeShell = shells[clampedIdx];
      const activeLayer = activeShell?.layer;

      // Compute viewer distance for this active layer (matches computeInteriorDiveCameraPosition)
      const innerFrac = activeLayer ? Math.max(0, Math.min(1, activeLayer.innerFrac)) : 0;
      const outerFrac = activeLayer
        ? Math.max(innerFrac + 1e-4, Math.min(1, activeLayer.outerFrac))
        : 1;
      const camDist = planetRadiusScene * (innerFrac + (outerFrac - innerFrac) * 0.58);

      // Tint scene background directly from pre-allocated layer color (zero per-frame alloc)
      if (activeShell) {
        bgColor.copy(activeShell.layerColor).multiplyScalar(0.24);
      }

      let framedInnerRadius = camDist * 0.28;

      for (let i = 0; i < shells.length; i += 1) {
        const s = shells[i];
        const isCurrent = i === clampedIdx;
        const isNextDeeper = i === clampedIdx + 1;

        // Current shell forms the 360-degree enclosing BackSide vault around the viewer.
        // Keep its radius comfortably outside camDist so even ultra-thin crusts (e.g. Earth's
        // 0.55% crust or Europa's 1.5% ice shell) surround the camera cleanly without near-clip.
        s.outerWallMesh.visible = isCurrent;
        if (isCurrent) {
          const vaultRadius = Math.max(s.baseOuterR, camDist * 1.35);
          s.outerWallMesh.scale.setScalar(vaultRadius);
        }
        if (s.outerWallMat instanceof THREE.ShaderMaterial) {
          s.outerWallMat.uniforms.uTime.value = elapsedSec;
        }

        // Next deeper layer forms a clearly framed sphere ahead toward the center.
        // Capping its radius to <= 0.30 * camDist guarantees it never covers the viewport
        // and the active layer's own vault color remains unmistakably dominant around the user.
        s.innerGlowMesh.visible = isNextDeeper;
        if (isNextDeeper && activeLayer) {
          framedInnerRadius = computeNextDeeperSphereRadius(
            planetRadiusScene,
            activeLayer,
            s.layer
          );
          s.innerGlowMesh.scale.setScalar(framedInnerRadius);
        }
        if (s.innerGlowMat instanceof THREE.ShaderMaterial) {
          s.innerGlowMat.uniforms.uTime.value = elapsedSec;
        }
      }

      if (hazeSprite && hazeMat) {
        hazeSprite.visible = !liveSmooth;
        const nextShell = shells[clampedIdx + 1];
        if (nextShell) {
          hazeMat.color.copy(nextShell.layerColor);
          hazeMat.opacity = 0.3;
          const d = Math.max(0.02, framedInnerRadius * 2.55);
          hazeSprite.scale.set(d, d, 1);
        } else if (activeShell) {
          hazeMat.color.copy(activeShell.layerColor);
          hazeMat.opacity = 0.44;
          const d = Math.max(0.02, camDist * 0.72);
          hazeSprite.scale.set(d, d, 1);
        }
      }
    },
    dispose: () => {
      sharedUnitSphere.dispose();
      for (const s of shells) {
        s.outerWallMat.dispose();
        s.innerGlowMat.dispose();
      }
      if (hazeMat) hazeMat.dispose();
      if (hazeTexture) hazeTexture.dispose();
      diveScene.clear();
    },
  };
}

// ============================================================================
// Prompt 20f3d: Outside 3D Cut-Away Renderer for "Journey inside"
// ============================================================================

import {
  buildCutawayShellGeometry,
  buildQuarterAnnulusFaceGeometry,
} from './planetInteriorCutaway';

export interface JourneyCutawayCameraParams {
  planetCenter: THREE.Vector3;
  planetRadiusScene: number;
  activeLayerIndex: number;
  totalLayers: number;
  viewDir?: THREE.Vector3;
  out?: THREE.Vector3;
}

export interface BuiltPlanetInteriorCutawayJourney extends BuiltPlanetInteriorDive {
  syncExteriorTexture: (
    map: THREE.Texture | null,
    bumpMap: THREE.Texture | null,
    roughnessMap: THREE.Texture | null,
    bumpScale: number,
    roughness: number,
    metalness: number
  ) => void;
}

const _cutawayDefaultViewDir = new THREE.Vector3(0.62, 0.42, 0.66).normalize();
const _cutawayDirScratch = new THREE.Vector3();

/**
 * Tight near/far clip planes for the outside cutaway camera (camera stays at 2.25..2.9 * R).
 */
export function computeJourneyCutawayCameraClipPlanes(planetRadiusScene: number): {
  near: number;
  far: number;
} {
  const safeR = Math.max(0.05, planetRadiusScene);
  const near = Math.max(0.005, safeR * 0.04);
  const far = Math.max(40, safeR * 80);
  return { near, far };
}

/**
 * Computes an outside camera position facing the open (+X, +Y, +Z) cutaway octant.
 * Always keeps distance >= 2.25 * R so both the exterior surface and full layer stack
 * remain cleanly readable on every step from crust to inner core.
 */
export function computeJourneyCutawayCameraPosition({
  planetCenter,
  planetRadiusScene,
  activeLayerIndex,
  totalLayers,
  viewDir = _cutawayDefaultViewDir,
  out = new THREE.Vector3(),
}: JourneyCutawayCameraParams): THREE.Vector3 {
  _cutawayDirScratch.copy(viewDir);
  if (_cutawayDirScratch.lengthSq() < 1e-6) {
    _cutawayDirScratch.copy(_cutawayDefaultViewDir);
  } else {
    _cutawayDirScratch.normalize();
  }

  const maxStep = Math.max(1, totalLayers - 1);
  const t = Math.max(0, Math.min(1, activeLayerIndex / maxStep));
  // Step 0 (crust): 2.85 R -> Step N-1 (inner core): 2.30 R (strictly outside 1.0 R)
  const distMultiplier = 2.85 - 0.55 * t;
  const dist = Math.max(0.18, planetRadiusScene * distMultiplier);
  return out.copy(planetCenter).addScaledVector(_cutawayDirScratch, dist);
}

/**
 * Creates a crisp 128x64 procedural sRGB band texture for a single concentric cutaway shell/face.
 * Note: THREE.Color holds linear RGB; we convert back to sRGB before writing ImageData
 * so SRGBColorSpace CanvasTexture does not double-darken muted colours like olive mantle.
 */
function createCutawayBandTexture(
  layer: PlanetaryInteriorLayer,
  isGasGiant: boolean,
  isInnerCore: boolean
): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const width = 128;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(width, height);
  const c1 = new THREE.Color(layer.colorHex).convertLinearToSRGB();
  const c2 = new THREE.Color(layer.secondaryColorHex || layer.colorHex).convertLinearToSRGB();
  const seed = (layer.outerFrac * 19.7 + layer.innerFrac * 7.3) % 10;

  for (let py = 0; py < height; py++) {
    const v = 1 - py / (height - 1);
    for (let px = 0; px < width; px++) {
      const u = px / (width - 1);
      const r = Math.hypot(u, v);
      const ang = Math.atan2(v, u);
      const swirl =
        Math.sin(r * (isGasGiant ? 28 : 22) + Math.cos(ang * 5 + seed) * 1.4 + seed) * 0.5 + 0.5;
      const grain = Math.cos(ang * 14 - r * 18 + seed * 2.1) * 0.5 + 0.5;
      const blend = 0.25 + 0.75 * (swirl * 0.65 + grain * 0.35);

      let cr = c1.r * blend + c2.r * (1 - blend);
      let cg = c1.g * blend + c2.g * (1 - blend);
      let cb = c1.b * blend + c2.b * (1 - blend);

      if (isInnerCore) {
        // Gentle center warmth without clipping to flat white
        const centerWarmth = Math.max(0, 1 - r * 0.7) * 0.18;
        cr = Math.min(1, cr + centerWarmth * 0.5);
        cg = Math.min(1, cg + centerWarmth * 0.45);
        cb = Math.min(1, cb + centerWarmth * 0.25);
      }

      const idx = (py * width + px) * 4;
      img.data[idx] = Math.round(Math.max(0, Math.min(1, cr)) * 255);
      img.data[idx + 1] = Math.round(Math.max(0, Math.min(1, cg)) * 255);
      img.data[idx + 2] = Math.round(Math.max(0, Math.min(1, cb)) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildQuarterArcLine(
  plane: 'xz' | 'xy' | 'yz',
  radius: number,
  colorHex: string,
  segments = 48
): { line: THREE.Line; mat: THREE.LineBasicMaterial } {
  const pts: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 0.5;
    const ca = Math.cos(a) * radius;
    const sa = Math.sin(a) * radius;
    if (plane === 'xz') pts.push(ca, 0, sa);
    else if (plane === 'xy') pts.push(ca, sa, 0);
    else pts.push(0, sa, ca);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  return { line, mat };
}

/**
 * Builds the 3D cutaway Journey inside scene:
 * - Isolated THREE.Scene with crisp 3-point lighting so external bodies never bleed through
 * - 7/8ths spherical cutaway showing the live exterior planet/moon surface alongside the cut
 * - Individual concentric shells + 3 orthogonal quarter-annulus cross-section faces (`xy`, `xz`, `yz`)
 * - Active layer highlight rim + face accent; shallower layers above the active step are ghosted/clipped back
 * - Soft, tightly localized inner-core halo (no full-screen yellow glare wash)
 */
export function buildPlanetInteriorCutawayJourney(
  profile: PlanetaryInteriorProfile,
  planetRadiusScene: number,
  smoothMode: boolean,
  sourceSurfaceMaterial?: THREE.MeshStandardMaterial | null
): BuiltPlanetInteriorCutawayJourney {
  const cutawayScene = new THREE.Scene();
  cutawayScene.name = `planet-interior-cutaway-scene-${profile.planetId}`;
  cutawayScene.background = new THREE.Color(0x050814);

  const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.95);
  const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 0.65);
  const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.45);
  keyLight.position.set(14, 10, 15);
  const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
  fillLight.position.set(-10, -4, 8);
  cutawayScene.add(ambientLight, hemiLight, keyLight, fillLight);

  const root = new THREE.Group();
  root.name = `planet-interior-cutaway-${profile.planetId}`;
  cutawayScene.add(root);

  const isGasGiant = GAS_GIANT_IDS.has(profile.planetId);
  const layersTopDown = getJourneyLayersSurfaceToCore(profile);
  const disposables: Array<{ dispose: () => void }> = [];

  const segW = smoothMode ? 40 : 64;
  const segH = smoothMode ? 28 : 48;

  interface CutawayEntry {
    layer: PlanetaryInteriorLayer;
    isOutermost: boolean;
    isInnermost: boolean;
    shellMesh: THREE.Mesh;
    shellMat: THREE.MeshStandardMaterial;
    faceMeshes: THREE.Mesh[];
    faceMat: THREE.MeshStandardMaterial | null;
    rimArcMat: THREE.LineBasicMaterial;
    highlightGroup: THREE.Group;
    highlightMat: THREE.MeshBasicMaterial;
    highlightArcMat: THREE.LineBasicMaterial;
    coreHaloMesh: THREE.Mesh | null;
    coreHaloMat: THREE.MeshBasicMaterial | null;
  }

  const entries: CutawayEntry[] = layersTopDown.map((layer, index) => {
    const isOutermost = index === 0;
    const isInnermost = index === layersTopDown.length - 1;
    const outerR = Math.max(0.012, planetRadiusScene * layer.outerFrac);
    const rawInnerR = Math.max(0, planetRadiusScene * layer.innerFrac);
    // Keep thin outer crusts (Moon 2.2% R, Earth 0.55% R) visually readable on cut edges
    const minBandR = isOutermost ? planetRadiusScene * 0.025 : 0;
    const faceInnerR = isInnermost
      ? 0
      : Math.max(0, Math.min(rawInnerR, outerR - minBandR));

    const tex = isOutermost ? null : createCutawayBandTexture(layer, isGasGiant, isInnermost);
    if (tex) disposables.push(tex);

    const emissiveCap = Math.min(0.45, Math.max(0, layer.emissiveIntensity));
    const shellGeo = isInnermost
      ? new THREE.SphereGeometry(outerR, smoothMode ? 24 : 36, smoothMode ? 18 : 28)
      : buildCutawayShellGeometry(outerR, segW, segH);
    disposables.push(shellGeo);

    const shellMat = new THREE.MeshStandardMaterial({
      color: isOutermost && sourceSurfaceMaterial?.map ? 0xffffff : new THREE.Color(layer.colorHex),
      map: isOutermost ? sourceSurfaceMaterial?.map ?? null : tex,
      bumpMap: isOutermost ? sourceSurfaceMaterial?.bumpMap ?? null : null,
      bumpScale: isOutermost ? sourceSurfaceMaterial?.bumpScale ?? 0.02 : 0,
      roughnessMap: isOutermost ? sourceSurfaceMaterial?.roughnessMap ?? null : null,
      roughness: isOutermost
        ? sourceSurfaceMaterial?.roughness ?? layer.roughness
        : layer.roughness,
      metalness: isOutermost
        ? sourceSurfaceMaterial?.metalness ?? layer.metalness
        : layer.metalness,
      emissive: new THREE.Color(layer.emissiveHex || '#000000'),
      emissiveIntensity: isOutermost ? 0 : emissiveCap * (isInnermost ? 0.85 : 0.45),
      side: THREE.DoubleSide,
    });
    disposables.push(shellMat);

    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.name = `cutaway-layer-shell-${layer.id}`;
    shellMesh.renderOrder = 10 + index;
    root.add(shellMesh);

    const faceMeshes: THREE.Mesh[] = [];
    let faceMat: THREE.MeshStandardMaterial | null = null;
    const planes: Array<'xy' | 'xz' | 'yz'> = ['xy', 'xz', 'yz'];

    if (!isInnermost && outerR > faceInnerR + 1e-4) {
      faceMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(tex ? 0xffffff : layer.colorHex),
        map: tex,
        roughness: Math.max(0.35, layer.roughness),
        metalness: layer.metalness * 0.6,
        emissive: new THREE.Color(layer.emissiveHex || '#000000'),
        emissiveIntensity: emissiveCap * 0.55,
        side: THREE.DoubleSide,
      });
      disposables.push(faceMat);

      for (const plane of planes) {
        const faceGeo = buildQuarterAnnulusFaceGeometry(
          plane,
          faceInnerR,
          outerR,
          isOutermost ? 6 : 14,
          smoothMode ? 28 : 40
        );
        disposables.push(faceGeo);
        const faceMesh = new THREE.Mesh(faceGeo, faceMat);
        faceMesh.name = `cutaway-layer-face-${layer.id}-${plane}`;
        // Slight offset on crust outer face to avoid z-fighting with mantle just inside
        const eps = (layersTopDown.length - index) * 0.0002 * planetRadiusScene;
        if (plane === 'xy') faceMesh.position.z = eps;
        else if (plane === 'xz') faceMesh.position.y = eps;
        else faceMesh.position.x = eps;
        faceMesh.renderOrder = 14 + index;
        root.add(faceMesh);
        faceMeshes.push(faceMesh);
      }
    }

    // Crisp boundary rim arcs on all 3 cut planes
    const rimArcMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(isOutermost ? '#e2e8f0' : layer.secondaryColorHex || layer.colorHex),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    disposables.push(rimArcMat);
    for (const plane of planes) {
      const arc = buildQuarterArcLine(plane, outerR * 1.001, layer.colorHex, smoothMode ? 28 : 44);
      arc.mat.dispose();
      arc.line.material = rimArcMat;
      disposables.push(arc.line.geometry);
      root.add(arc.line);
    }

    // Active-layer highlight accent group (faces + bright rim arcs)
    const highlightGroup = new THREE.Group();
    highlightGroup.name = `cutaway-layer-highlight-${layer.id}`;
    highlightGroup.visible = false;
    root.add(highlightGroup);

    const highlightMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isOutermost ? '#e0f2fe' : layer.secondaryColorHex || '#fde68a'),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    disposables.push(highlightMat);

    const highlightArcMat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#f8fafc'),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    disposables.push(highlightArcMat);

    for (const plane of planes) {
      const hlArc = buildQuarterArcLine(plane, outerR * 1.004, '#f8fafc', smoothMode ? 28 : 44);
      hlArc.mat.dispose();
      hlArc.line.material = highlightArcMat;
      disposables.push(hlArc.line.geometry);
      hlArc.line.renderOrder = 42;
      highlightGroup.add(hlArc.line);

      if (!isInnermost && outerR > faceInnerR + 1e-4) {
        const hlGeo = buildQuarterAnnulusFaceGeometry(plane, faceInnerR, outerR, 4, 28);
        disposables.push(hlGeo);
        const hlMesh = new THREE.Mesh(hlGeo, highlightMat);
        const eps = planetRadiusScene * 0.0022;
        if (plane === 'xy') hlMesh.position.z = eps;
        else if (plane === 'xz') hlMesh.position.y = eps;
        else hlMesh.position.x = eps;
        hlMesh.renderOrder = 40;
        highlightGroup.add(hlMesh);
      }
    }

    // Tight localized halo ONLY on the innermost solid core (no screen-filling glare)
    let coreHaloMesh: THREE.Mesh | null = null;
    let coreHaloMat: THREE.MeshBasicMaterial | null = null;
    if (isInnermost) {
      const haloGeo = new THREE.SphereGeometry(outerR * 1.32, 24, 18);
      disposables.push(haloGeo);
      coreHaloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(layer.secondaryColorHex || layer.colorHex),
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      disposables.push(coreHaloMat);
      coreHaloMesh = new THREE.Mesh(haloGeo, coreHaloMat);
      coreHaloMesh.name = `cutaway-core-halo-${layer.id}`;
      coreHaloMesh.renderOrder = 30;
      root.add(coreHaloMesh);
    }

    return {
      layer,
      isOutermost,
      isInnermost,
      shellMesh,
      shellMat,
      faceMeshes,
      faceMat,
      rimArcMat,
      highlightGroup,
      highlightMat,
      highlightArcMat,
      coreHaloMesh,
      coreHaloMat,
    };
  });

  return {
    scene: cutawayScene,
    root,
    bodyId: profile.planetId,
    planetRadiusScene,
    layersTopDown,
    syncExteriorTexture: (map, bumpMap, roughnessMap, bumpScale, roughness, metalness) => {
      const outer = entries[0];
      if (!outer) return;
      if (outer.shellMat.map !== map) {
        outer.shellMat.map = map;
        outer.shellMat.color.setHex(map ? 0xffffff : new THREE.Color(outer.layer.colorHex).getHex());
        outer.shellMat.needsUpdate = true;
      }
      if (outer.shellMat.bumpMap !== bumpMap) {
        outer.shellMat.bumpMap = bumpMap;
        outer.shellMat.needsUpdate = true;
      }
      if (outer.shellMat.roughnessMap !== roughnessMap) {
        outer.shellMat.roughnessMap = roughnessMap;
        outer.shellMat.needsUpdate = true;
      }
      outer.shellMat.bumpScale = bumpScale;
      outer.shellMat.roughness = roughness;
      outer.shellMat.metalness = metalness;
    },
    update: ({ planetCenter, activeLayerIndex, elapsedSec }) => {
      root.position.copy(planetCenter);
      const clampedIdx = Math.max(0, Math.min(entries.length - 1, activeLayerIndex));
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 4.2);

      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const isCurrent = i === clampedIdx;
        const isAbove = i < clampedIdx;

        // Highlight only the active step layer
        e.highlightGroup.visible = isCurrent;
        if (isCurrent) {
          e.highlightMat.opacity = 0.24 + 0.14 * pulse;
          e.highlightArcMat.opacity = 0.78 + 0.22 * pulse;
        }

        if (isAbove) {
          // Shallower layers above the active step:
          // Keep outermost surface faintly visible as translucent context, and clip back
          // intermediate bulky domes while showing their cut cross-sections faintly.
          if (e.isOutermost) {
            e.shellMesh.visible = true;
            if (!e.shellMat.transparent) {
              e.shellMat.transparent = true;
              e.shellMat.needsUpdate = true;
            }
            e.shellMat.opacity = 0.28;
            e.shellMat.depthWrite = false;
            e.shellMesh.renderOrder = 38;
          } else {
            e.shellMesh.visible = false;
          }

          if (e.faceMat) {
            if (!e.faceMat.transparent) {
              e.faceMat.transparent = true;
              e.faceMat.needsUpdate = true;
            }
            e.faceMat.opacity = 0.28;
            e.faceMat.depthWrite = false;
          }
          for (const fm of e.faceMeshes) {
            fm.visible = true;
            fm.renderOrder = 34 + i;
          }
          e.rimArcMat.opacity = 0.36;
        } else if (isCurrent) {
          // Current active layer: full solid visibility and crisp highlight
          e.shellMesh.visible = true;
          if (e.shellMat.transparent) {
            e.shellMat.transparent = false;
            e.shellMat.needsUpdate = true;
          }
          e.shellMat.opacity = 1;
          e.shellMat.depthWrite = true;
          e.shellMesh.renderOrder = 10 + i;

          if (e.faceMat) {
            if (e.faceMat.transparent) {
              e.faceMat.transparent = false;
              e.faceMat.needsUpdate = true;
            }
            e.faceMat.opacity = 1;
            e.faceMat.depthWrite = true;
          }
          for (const fm of e.faceMeshes) {
            fm.visible = true;
            fm.renderOrder = 14 + i;
          }
          e.rimArcMat.opacity = 0.78;
        } else {
          // Deeper layers below the active step:
          // Inner core sphere stays solidly visible in the cut; intermediate deep shells
          // show via their cross-section wedge faces inside the open octant without overlap.
          e.shellMesh.visible = e.isInnermost;
          if (e.isInnermost) {
            if (e.shellMat.transparent) {
              e.shellMat.transparent = false;
              e.shellMat.needsUpdate = true;
            }
            e.shellMat.opacity = 1;
            e.shellMat.depthWrite = true;
            e.shellMesh.renderOrder = 26;
          }
          if (e.faceMat) {
            if (e.faceMat.transparent) {
              e.faceMat.transparent = false;
              e.faceMat.needsUpdate = true;
            }
            e.faceMat.opacity = 1;
            e.faceMat.depthWrite = true;
          }
          for (const fm of e.faceMeshes) {
            fm.visible = true;
            fm.renderOrder = 14 + i;
          }
          e.rimArcMat.opacity = 0.44;
        }

        if (e.coreHaloMesh && e.coreHaloMat) {
          e.coreHaloMesh.visible = true;
          const haloScale = 1 + 0.04 * Math.sin(elapsedSec * 2.1);
          e.coreHaloMesh.scale.setScalar(haloScale);
          e.coreHaloMat.opacity = isCurrent ? 0.22 : 0.14;
        }
      }
    },
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
      cutawayScene.clear();
    },
  };
}

