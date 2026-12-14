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
        vec3 baseMix = mix(uSecondaryColor, uColor, 0.35 + 0.65 * mixAmt);

        float shade = mix(0.84, 1.16, mixAmt);
        float eqGlow = 1.0 - abs(lat) * 0.20;
        vec3 col = baseMix * mix(0.90, shade, 0.35 + uBanding * 0.45) * eqGlow;

        // Soft rim contrast on deeper inner spheres looking inward
        if (uIsFront > 0.5) {
          float ndotv = clamp(abs(vViewNormal.z), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 2.2);
          col = mix(col * 0.85, col * 1.25 + vec3(0.08, 0.05, 0.02), rim * 0.65 + ndotv * 0.25);
        }

        // Core incandescent warmth
        if (uCoreGlow > 0.5) {
          float pulse = 0.96 + 0.04 * sin(uTime * 1.4);
          col = mix(col, vec3(1.0, 0.96, 0.88), 0.28 * pulse);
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
    innerGlowMesh.scale.setScalar(outerR * 0.996);
    innerGlowMesh.renderOrder = 28 + index;
    root.add(innerGlowMesh);

    return {
      layer,
      index,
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
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      hazeSprite = new THREE.Sprite(hazeMat);
      hazeSprite.name = 'interior-core-haze';
      hazeSprite.renderOrder = 36;
      const innermostOuter =
        layersTopDown[layersTopDown.length - 1]?.outerFrac ?? 0.22;
      const hazeDiameter = Math.max(
        planetRadiusScene * 0.32,
        planetRadiusScene * innermostOuter * 2.8
      );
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

      // Gently tint background to match current shell color so even tiny seams feel cohesive
      const activeLayer = shells[clampedIdx]?.layer;
      if (activeLayer) {
        bgColor.set(activeLayer.colorHex).multiplyScalar(0.18);
      }

      for (let i = 0; i < shells.length; i += 1) {
        const s = shells[i];
        const isCurrent = i === clampedIdx;
        const isNextDeeper = i === clampedIdx + 1;

        // Current shell forms the 360-degree enclosing BackSide vault around the viewer
        s.outerWallMesh.visible = isCurrent;
        if (s.outerWallMat instanceof THREE.ShaderMaterial) {
          s.outerWallMat.uniforms.uTime.value = elapsedSec;
        }

        // Next deeper layer forms the solid glowing sphere right ahead toward the center
        s.innerGlowMesh.visible = isNextDeeper;
        if (s.innerGlowMat instanceof THREE.ShaderMaterial) {
          s.innerGlowMat.uniforms.uTime.value = elapsedSec;
        }
      }

      if (hazeSprite && hazeMat) {
        hazeSprite.visible = !liveSmooth;
        if (activeLayer) {
          hazeMat.color.set(activeLayer.colorHex);
          hazeMat.opacity = clampedIdx === shells.length - 1 ? 0.5 : 0.3;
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
