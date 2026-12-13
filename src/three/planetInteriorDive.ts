/**
 * True 3D Interior Dive Renderer for Planets and the Moon
 *
 * Places the viewer (desktop camera or WebXR rig) INSIDE the selected planet or Moon
 * at each layer's true fractional depth (`innerFrac * R < r < outerFrac * R`) from
 * `src/data/planetaryInteriors.ts`, looking inward toward the core with 360° surround
 * visibility of the enclosing layer shell.
 *
 * Performance:
 * - Lazy-built only when the user presses "Journey inside" and disposed on exit.
 * - Uses 4–6 lightweight nested spheres total; Smooth mode disables haze and lowers
 *   sphere tessellation for steady 72–90 fps on Quest 3 and mobile devices.
 */

import * as THREE from 'three';
import type {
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
  root: THREE.Group;
  bodyId: string;
  planetRadiusScene: number;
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
  innerGlowMat: THREE.MeshBasicMaterial;
}

const GAS_GIANT_IDS = new Set(['jupiter', 'saturn', 'uranus', 'neptune']);

function createInteriorShellMaterial(
  colorHex: string,
  isGasGiant: boolean,
  isInnermost: boolean,
  smoothMode: boolean
): THREE.ShaderMaterial | THREE.MeshBasicMaterial {
  const baseColor = new THREE.Color(colorHex);
  if (smoothMode) {
    return new THREE.MeshBasicMaterial({
      color: baseColor,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
  }

  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: baseColor },
      uOpacity: { value: 0.94 },
      uTime: { value: 0.0 },
      uBanding: { value: isGasGiant ? 1.0 : 0.25 },
      uCoreGlow: { value: isInnermost ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uBanding;
      uniform float uCoreGlow;
      varying vec3 vLocalDir;

      void main() {
        // Soft latitudinal & convective modulation so the viewer has spatial depth cues in 360 deg
        float lat = vLocalDir.y;
        float lon = atan(vLocalDir.z, vLocalDir.x);
        float bands = 0.5 + 0.5 * sin(lat * 18.0 + sin(lon * 3.0 + uTime * 0.18) * 0.7);
        float fineRipple = 0.5 + 0.5 * sin(lat * 42.0 - lon * 5.0 + uTime * 0.25);
        float pattern = mix(0.76, 1.18, mix(fineRipple, bands, 0.65));
        float shade = mix(0.88, pattern, 0.35 + uBanding * 0.45);

        // Gentle equatorial warmth & polar deepening for spherical orientation
        float eqGlow = 1.0 - abs(lat) * 0.22;
        vec3 col = uColor * shade * eqGlow;

        // Core fuzzy incandescent bloom
        if (uCoreGlow > 0.5) {
          float pulse = 0.96 + 0.04 * sin(uTime * 1.4);
          col = mix(col, vec3(1.0, 0.96, 0.88), 0.24 * pulse);
        }

        gl_FragColor = vec4(col, uOpacity);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });
}

function createCoreHazeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.68)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.28)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.08)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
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
  const root = new THREE.Group();
  root.name = `planet-interior-dive-${profile.planetId}`;

  const isGasGiant = GAS_GIANT_IDS.has(profile.planetId);
  const segW = smoothMode ? 22 : 36;
  const segH = smoothMode ? 16 : 24;
  // Shared unit sphere geometry scaled per layer (1 geometry allocation for all shells!)
  const sharedUnitSphere = new THREE.SphereGeometry(1, segW, segH);

  // Layers in PlanetaryInteriorProfile are ordered outer-to-inner (0 = outermost)
  const shells: BuiltLayerShell[] = profile.layers.map((layer, index) => {
    const isInnermost = index === profile.layers.length - 1;
    const outerR = Math.max(0.02, planetRadiusScene * layer.outerFrac);

    // Enclosing vault seen from inside this layer (BackSide)
    const outerWallMat = createInteriorShellMaterial(
      layer.colorHex,
      isGasGiant,
      isInnermost,
      smoothMode
    );
    const outerWallMesh = new THREE.Mesh(sharedUnitSphere, outerWallMat);
    outerWallMesh.name = `interior-vault-${layer.id}`;
    outerWallMesh.scale.setScalar(outerR);
    outerWallMesh.renderOrder = 20 + index;
    root.add(outerWallMesh);

    // Glowing inner boundary sphere seen when standing in a shallower layer looking inward (FrontSide)
    const innerColor = new THREE.Color(layer.colorHex);
    if (isInnermost) {
      innerColor.lerp(new THREE.Color('#fffbeb'), 0.25);
    }
    const innerGlowMat = new THREE.MeshBasicMaterial({
      color: innerColor,
      side: THREE.FrontSide,
      transparent: true,
      opacity: isInnermost ? 0.96 : 0.82,
      depthWrite: false,
    });
    const innerGlowMesh = new THREE.Mesh(sharedUnitSphere, innerGlowMat);
    innerGlowMesh.name = `interior-core-boundary-${layer.id}`;
    innerGlowMesh.scale.setScalar(outerR * 0.992);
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
    const coreColor = new THREE.Color(
      profile.layers[profile.layers.length - 1]?.colorHex ?? '#fde68a'
    );
    hazeMat = new THREE.SpriteMaterial({
      map: hazeTexture,
      color: coreColor,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    hazeSprite = new THREE.Sprite(hazeMat);
    hazeSprite.name = 'interior-core-haze';
    hazeSprite.renderOrder = 36;
    const innermostOuter =
      profile.layers[profile.layers.length - 1]?.outerFrac ?? 0.22;
    const hazeDiameter = Math.max(
      planetRadiusScene * 0.35,
      planetRadiusScene * innermostOuter * 3.1
    );
    hazeSprite.scale.set(hazeDiameter, hazeDiameter, 1);
    root.add(hazeSprite);
  }

  return {
    root,
    bodyId: profile.planetId,
    planetRadiusScene,
    update: ({ planetCenter, activeLayerIndex, elapsedSec, smoothMode: liveSmooth }) => {
      root.position.copy(planetCenter);
      const clampedIdx = Math.max(0, Math.min(shells.length - 1, activeLayerIndex));

      for (let i = 0; i < shells.length; i += 1) {
        const s = shells[i];
        const isCurrent = i === clampedIdx;
        const isDeeper = i > clampedIdx;
        const isNextDeeper = i === clampedIdx + 1;

        // Show the current shell's enclosing BackSide dome so viewer is fully inside this layer.
        // Keep the next shallower shell faintly visible only if needed? No — cleaner & faster to show only current vault!
        s.outerWallMesh.visible = isCurrent;
        if (s.outerWallMat instanceof THREE.ShaderMaterial) {
          s.outerWallMat.uniforms.uTime.value = elapsedSec;
          s.outerWallMat.uniforms.uOpacity.value = isCurrent ? 0.94 : 0.0;
        } else {
          s.outerWallMat.opacity = isCurrent ? 0.94 : 0.0;
        }

        // Deeper shells appear ahead toward the planet center as glowing concentric spheres
        s.innerGlowMesh.visible = isDeeper;
        if (isDeeper) {
          const depthOffset = i - clampedIdx;
          const isFuzzyCore = isGasGiant && i === shells.length - 1;
          s.innerGlowMat.opacity = isFuzzyCore
            ? 0.52
            : isNextDeeper
              ? 0.86
              : Math.max(0.35, 0.72 - depthOffset * 0.14);
        }
      }

      if (hazeSprite && hazeMat) {
        hazeSprite.visible = !liveSmooth;
        const activeLayer = shells[clampedIdx]?.layer;
        if (activeLayer) {
          hazeMat.color.set(activeLayer.colorHex);
          hazeMat.opacity = clampedIdx === shells.length - 1 ? 0.56 : 0.34;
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
    },
  };
}
