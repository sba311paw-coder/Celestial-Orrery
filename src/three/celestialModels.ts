import * as THREE from 'three';
import { PARALLAX_BENCHMARK_STARS, ParallaxStarSpec } from '../data/parallax';
import {
  CelestialBodyData,
  getStarColorFromTemperature,
  MoonSpec,
  StarSystemData,
} from '../data/systems';
import {
  computeSpectralStarGlowPalette,
  StarGlowPalette,
} from '../data/starGlow';
import {
  computeEffectiveTrailWindow,
  computeTrailFadeAlpha,
  DEFAULT_TRAIL_DEPTH_MIN_FACTOR,
  DEFAULT_TRAIL_FADE_STRENGTH,
  DEFAULT_TRAIL_LENGTH_FRACTION,
  getDefaultOrbitColorHex,
  normalizeHexColor,
} from '../data/orbitAppearance';
import { ProceduralTextureLibrary, SurfaceColorMode } from './proceduralTextures';
import { SurfaceMaterialSource } from '../data/planetaryAlbedoMaps';
import { PlanetaryAlbedoTextureManager } from './planetaryAlbedoTextures';
import { resolveSpectralClassification } from './spectralClassHalo';
import {
  buildMoonRotationOverlay,
  buildPlanetRotationOverlay,
  BuiltMoonRotationOverlay,
  BuiltPlanetRotationOverlay,
} from './rotationCycleOverlay';
import {
  computeGravitationalAccelNorm,
  computeGravityAccelArrowDimensions,
  computeVectorGlowPulse,
  dampScalar,
  dampUnitVector3,
  evaluateSmoothPulseWave,
  hashBodyIdToPhase,
} from '../data/velocityVectors';
import {
  buildLocalVectorParticleStream,
  createSmoothVectorGlowMaterial,
} from './vectorFlowShaders';
import { createSelectionBracketMarker } from './selectionBracketMarker';
import {
  buildRealisticAsteroidBelt,
  type BuiltAsteroidBelt,
} from './asteroidBeltSystem';

export type { BuiltAsteroidBelt };

export const PLANET_SURFACE_RENDER_ORDER = 2;
export const FLAT_GUIDE_RENDER_ORDER = -10;
export const PLANET_STENCIL_REF = 1;

/**
 * Configures an opaque planet or moon surface material to mark its screen footprint in the
 * hardware stencil buffer so flat analytical guides (habitable zone disk, ecliptic grid,
 * gravity-assist rings) never tint, cut through, or show over any planet or moon.
 */
export function applyPlanetStencilWrite(material: THREE.Material): void {
  material.stencilWrite = true;
  material.stencilRef = PLANET_STENCIL_REF;
  material.stencilFunc = THREE.AlwaysStencilFunc;
  material.stencilFail = THREE.KeepStencilOp;
  material.stencilZFail = THREE.KeepStencilOp;
  material.stencilZPass = THREE.ReplaceStencilOp;
}

/**
 * Configures a transparent flat guide material (habitable zone disk, discovery rings,
 * ecliptic grid, gravity-assist paths) so it tests against the planet stencil mask and
 * never draws over or tints any planet or moon pixel.
 */
export function applyFlatGuideBehindPlanetsMaterial(material: THREE.Material): void {
  material.stencilWrite = true;
  material.stencilRef = PLANET_STENCIL_REF;
  material.stencilFunc = THREE.NotEqualStencilFunc;
  material.stencilFail = THREE.KeepStencilOp;
  material.stencilZFail = THREE.KeepStencilOp;
  material.stencilZPass = THREE.KeepStencilOp;
  material.depthWrite = false;
  material.depthTest = true;
}

/**
 * Smoothly fades flat analytical guides out to 0 when the camera (or XR head position)
 * zooms within a few planet/moon radii of any world, preventing sheets or rings from
 * cluttering or washing across close-up planetary views.
 */
export function computeFlatGuideCloseUpFade(
  cameraPos: { x: number; y: number; z: number },
  obstacles: ReadonlyArray<{ x: number; y: number; z: number; radius: number }>,
  fadeZeroRadii = 2.8,
  fadeFullRadii = 7.5
): number {
  if (!obstacles || obstacles.length === 0) return 1;
  let minDistInRadii = Number.POSITIVE_INFINITY;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const r = Math.max(0.05, obs.radius);
    const d = Math.hypot(cameraPos.x - obs.x, cameraPos.y - obs.y, cameraPos.z - obs.z);
    const ratio = d / r;
    if (ratio < minDistInRadii) {
      minDistInRadii = ratio;
    }
  }
  if (minDistInRadii <= fadeZeroRadii) return 0;
  if (minDistInRadii >= fadeFullRadii) return 1;
  const span = Math.max(1e-4, fadeFullRadii - fadeZeroRadii);
  const t = (minDistInRadii - fadeZeroRadii) / span;
  return t * t * (3 - 2 * t);
}

export interface OrbitalTrail {
  line: THREE.Line;
  material: THREE.ShaderMaterial;
  positions: Float32Array;
  colors: Float32Array;
  alphas: Float32Array;
  maxPoints: number;
  count: number;
  baseColor: THREE.Color;
  appliedColorHex: string;
  fadeOrbit: boolean;
  fadeStrength: number;
  lengthFraction: number;
  lastX: number;
  lastY: number;
  lastZ: number;
  minStepSq: number;
}

const ORBITAL_TRAIL_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vViewDist;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDist = length(mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const ORBITAL_TRAIL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform float uDepthDecayEnabled;
  uniform float uDepthNear;
  uniform float uDepthFar;
  uniform float uDepthMinFactor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vViewDist;
  void main() {
    float depthAtten = 1.0;
    if (uDepthDecayEnabled > 0.5) {
      float t = clamp((vViewDist - uDepthNear) / max(0.001, uDepthFar - uDepthNear), 0.0, 1.0);
      float s = t * t * (3.0 - 2.0 * t);
      depthAtten = mix(1.12, uDepthMinFactor, pow(s, 0.85));
    }
    float finalAlpha = clamp(uOpacity * vAlpha * depthAtten, 0.0, 1.0);
    gl_FragColor = vec4(vColor, finalAlpha);
  }
`;

export function createOrbitalTrail(
  hexColor: string,
  maxPoints: number,
  minStep: number,
  opacity = 0.92
): OrbitalTrail {
  const normalizedHex = normalizeHexColor(hexColor);
  const positions = new Float32Array(maxPoints * 3);
  const colors = new Float32Array(maxPoints * 3);
  const alphas = new Float32Array(maxPoints);
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('aColor', colAttr);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setDrawRange(0, 0);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: opacity },
      uDepthDecayEnabled: { value: 1.0 },
      uDepthNear: { value: 15.0 },
      uDepthFar: { value: 180.0 },
      uDepthMinFactor: { value: DEFAULT_TRAIL_DEPTH_MIN_FACTOR },
    },
    vertexShader: ORBITAL_TRAIL_VERTEX_SHADER,
    fragmentShader: ORBITAL_TRAIL_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false;

  return {
    line,
    material: mat,
    positions,
    colors,
    alphas,
    maxPoints,
    count: 0,
    baseColor: new THREE.Color(normalizedHex),
    appliedColorHex: normalizedHex,
    fadeOrbit: true,
    fadeStrength: DEFAULT_TRAIL_FADE_STRENGTH,
    lengthFraction: DEFAULT_TRAIL_LENGTH_FRACTION,
    lastX: 0,
    lastY: 0,
    lastZ: 0,
    minStepSq: minStep * minStep,
  };
}

/**
 * Updates GPU view-space depth opacity decay uniforms on an OrbitalTrail (zero allocations).
 */
export function syncOrbitalTrailDepthUniforms(
  trail: OrbitalTrail,
  enabled: boolean,
  depthNear: number,
  depthFar: number,
  opacity?: number
): void {
  const u = trail.material.uniforms;
  u.uDepthDecayEnabled.value = enabled ? 1.0 : 0.0;
  u.uDepthNear.value = depthNear;
  u.uDepthFar.value = depthFar;
  if (opacity !== undefined) {
    u.uOpacity.value = opacity;
  }
}

function recomputeTrailVertexColors(trail: OrbitalTrail): void {
  const n = trail.count;
  if (n <= 0) {
    trail.line.geometry.setDrawRange(0, 0);
    return;
  }
  const { startIndex, drawCount } = computeEffectiveTrailWindow(
    n,
    trail.maxPoints,
    trail.lengthFraction
  );
  const r = trail.baseColor.r;
  const g = trail.baseColor.g;
  const b = trail.baseColor.b;
  const fadeOrbit = trail.fadeOrbit;
  const fadeStrength = trail.fadeStrength;

  for (let i = startIndex; i < n; i++) {
    const t = drawCount > 1 ? (i - startIndex) / (drawCount - 1) : 1;
    const alpha = computeTrailFadeAlpha(t, fadeStrength, fadeOrbit);
    // Crisp luminous wake at the leading edge (last ~12% of the trail)
    const headGlow = 1.0 + 0.28 * Math.pow(t, 6.0);
    const colorScale = (0.2 + 0.8 * alpha) * headGlow;
    const cIdx = i * 3;
    trail.colors[cIdx] = Math.min(1.0, r * colorScale);
    trail.colors[cIdx + 1] = Math.min(1.0, g * colorScale);
    trail.colors[cIdx + 2] = Math.min(1.0, b * colorScale);
    trail.alphas[i] = alpha;
  }

  trail.line.geometry.setDrawRange(startIndex, drawCount);
  (trail.line.geometry.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
  (trail.line.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
}

/**
 * Updates a trail's base color, fade-orbit decay strength, and visible length window
 * on demand (dirty-checked). Immediately refreshes existing vertices even while paused.
 */
export function syncOrbitalTrailAppearance(
  trail: OrbitalTrail,
  hexColor: string,
  fadeOrbit: boolean,
  fadeStrength = DEFAULT_TRAIL_FADE_STRENGTH,
  lengthFraction = DEFAULT_TRAIL_LENGTH_FRACTION
): void {
  const normalizedHex = normalizeHexColor(hexColor);
  if (
    trail.appliedColorHex === normalizedHex &&
    trail.fadeOrbit === fadeOrbit &&
    Math.abs(trail.fadeStrength - fadeStrength) < 1e-4 &&
    Math.abs(trail.lengthFraction - lengthFraction) < 1e-4
  ) {
    return;
  }
  trail.appliedColorHex = normalizedHex;
  trail.fadeOrbit = fadeOrbit;
  trail.fadeStrength = fadeStrength;
  trail.lengthFraction = lengthFraction;
  trail.baseColor.set(normalizedHex);
  recomputeTrailVertexColors(trail);
}

export function resetOrbitalTrail(trail: OrbitalTrail, x: number, y: number, z: number): void {
  trail.count = 1;
  trail.positions[0] = x;
  trail.positions[1] = y;
  trail.positions[2] = z;
  trail.colors[0] = trail.baseColor.r;
  trail.colors[1] = trail.baseColor.g;
  trail.colors[2] = trail.baseColor.b;
  trail.alphas[0] = 1.0;
  trail.lastX = x;
  trail.lastY = y;
  trail.lastZ = z;
  trail.line.geometry.setDrawRange(0, 1);
  (trail.line.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  (trail.line.geometry.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
  (trail.line.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
}

export function appendOrbitalTrailPoint(trail: OrbitalTrail, x: number, y: number, z: number): void {
  if (trail.count > 0) {
    const dx = x - trail.lastX;
    const dy = y - trail.lastY;
    const dz = z - trail.lastZ;
    if (dx * dx + dy * dy + dz * dz < trail.minStepSq) return;
  }

  if (trail.count < trail.maxPoints) {
    const idx = trail.count * 3;
    trail.positions[idx] = x;
    trail.positions[idx + 1] = y;
    trail.positions[idx + 2] = z;
    trail.count++;
  } else {
    trail.positions.copyWithin(0, 3);
    const idx = (trail.maxPoints - 1) * 3;
    trail.positions[idx] = x;
    trail.positions[idx + 1] = y;
    trail.positions[idx + 2] = z;
  }

  trail.lastX = x;
  trail.lastY = y;
  trail.lastZ = z;

  recomputeTrailVertexColors(trail);

  (trail.line.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
}

export interface MoonShadowUniforms {
  uDynamicLighting: { value: number };
  uParentPos: { value: THREE.Vector3 };
  uParentRadius: { value: number };
  uStarRadius: { value: number };
}

export interface PlanetShadowUniforms {
  uDynamicLighting: { value: number };
  uStarRadius: { value: number };
  uPlanetPos: { value: THREE.Vector3 };
  uStarWorldPos: { value: THREE.Vector3 };
  uMoonOccluders: { value: THREE.Vector4[] };
  uRingNormal: { value: THREE.Vector3 };
}

export interface BuiltMoon {
  spec: MoonSpec;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  focusRing: THREE.Mesh;
  rayProxy: THREE.Mesh;
  smoothBandMesh: THREE.Mesh;
  trail: OrbitalTrail;
  shadowUniforms: MoonShadowUniforms;
  rotationOverlay: BuiltMoonRotationOverlay;
  proceduralMap: THREE.Texture;
  baseRoughness: number;
  appliedMaterialSource: SurfaceMaterialSource;
  appliedAlbedoVersion: number;
}

export interface BuiltPlanet {
  data: CelestialBodyData;
  root: THREE.Group;
  tiltGroup: THREE.Group;
  surfaceMesh: THREE.Mesh;
  cloudMesh: THREE.Mesh | null;
  atmosphereMesh: THREE.Mesh | null;
  ringMesh: THREE.Mesh | null;
  focusRing: THREE.Mesh;
  discoveryBeaconGroup: THREE.Group;
  discoveryBeaconOuter: THREE.Mesh;
  discoveryBeaconInner: THREE.Mesh;
  alignmentGroup: THREE.Group;
  alignmentReticle: THREE.Mesh;
  alignmentRay: THREE.Line;
  armatureGroup: THREE.Group;
  orbitLine: THREE.Line;
  orbitMaterial: THREE.ShaderMaterial;
  baseOrbitColorHex: number;
  appliedOrbitColorHex: string;
  baseOrbitOpacity: number;
  baseTrailOpacity: number;
  trail: OrbitalTrail;
  rayProxy: THREE.Mesh;
  moons: BuiltMoon[];
  rotationOverlay: BuiltPlanetRotationOverlay;
  trueColorMap: THREE.Texture;
  proceduralBumpMap: THREE.Texture;
  proceduralRoughnessMap: THREE.Texture;
  proceduralCloudMap: THREE.Texture | null;
  proceduralNightLightsMap: THREE.Texture | null;
  proceduralRingMap: THREE.Texture | null;
  getFalseAlbedoMap: () => THREE.Texture;
  baseBumpScale: number;
  baseRoughness: number;
  baseMetalness: number;
  baseCloudOpacity: number;
  baseAtmosphereOpacity: number;
  baseEmissiveIntensity: number;
  isLava: boolean;
  appliedSurfaceMode: SurfaceColorMode;
  appliedMaterialSource: SurfaceMaterialSource;
  appliedAlbedoVersion: number;
  appliedVenusMagellanSurface: boolean;
  nightLightsUniform: { value: number } | null;
  nightLightsMapUniform: { value: THREE.Texture | null } | null;
  ringShadowMapUniform: { value: THREE.Texture | null } | null;
  ringShadowPosUniform: { value: THREE.Vector3 } | null;
  ringDynamicLightingUniform: { value: number } | null;
  ringStarRadiusUniform: { value: number } | null;
  ringShadowEnabledUniform: { value: number } | null;
  planetShadowUniforms: PlanetShadowUniforms;
}

export interface BuiltStar {
  data: CelestialBodyData;
  root: THREE.Group;
  photosphere: THREE.Mesh;
  photosphereMaterial: THREE.ShaderMaterial;
  appliedSurfaceSource: SurfaceMaterialSource;
  appliedAlbedoVersion: number;
  chromosphere: THREE.Mesh;
  chromosphereMaterial: THREE.ShaderMaterial;
  coronaSprite: THREE.Sprite;
  outerHaloSprite: THREE.Sprite;
  prominenceGroup: THREE.Group;
  prominenceMaterial: THREE.MeshBasicMaterial;
  glowPalette: StarGlowPalette;
  focusRing: THREE.Mesh;
  rayProxy: THREE.Mesh;
}

// BuiltAsteroidBelt is re-exported from ./asteroidBeltSystem

/**
 * Remaps RingGeometry UVs from planar to radial (u: 0 inner -> 1 outer, v: angle).
 */
export function applyRadialRingUVs(
  geo: THREE.RingGeometry,
  innerR: number,
  outerR: number
): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const v3 = new THREE.Vector3();
  const span = Math.max(0.0001, outerR - innerR);
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const r = Math.sqrt(v3.x * v3.x + v3.y * v3.y);
    const u = THREE.MathUtils.clamp((r - innerR) / span, 0, 1);
    const angle = (Math.atan2(v3.y, v3.x) + Math.PI) / (Math.PI * 2);
    uv.setXY(i, u, angle);
  }
  uv.needsUpdate = true;
}

function getStarPalette(starData: CelestialBodyData): {
  core: THREE.Color;
  mid: THREE.Color;
  edge: THREE.Color;
  corona: THREE.Color;
} {
  const profile = getStarColorFromTemperature(starData.meanTempK);
  return {
    core: new THREE.Color(profile.coreHex),
    mid: new THREE.Color(profile.midHex),
    edge: new THREE.Color(profile.edgeHex),
    corona: new THREE.Color(profile.coronaHex),
  };
}

export function buildStarGroup(
  starData: CelestialBodyData,
  textures: ProceduralTextureLibrary
): BuiltStar {
  const root = new THREE.Group();
  root.name = `star-${starData.id}`;

  const palette = getStarPalette(starData);
  const glowPalette = computeSpectralStarGlowPalette(
    starData.spectralOrClass,
    starData.meanTempK
  );
  const innerGlowColor = new THREE.Color(glowPalette.innerGlowHex);
  const outerGlowColor = new THREE.Color(glowPalette.outerGlowHex);
  const R = starData.visualRadius;

  // 1. Animated Photosphere ShaderMaterial (boiling convection cells + optional SSC Sun map + limb darkening + spectral limb glow)
  const fallbackSunTex = new THREE.DataTexture(new Uint8Array([255, 220, 140, 255]), 1, 1);
  fallbackSunTex.needsUpdate = true;
  const photosphereMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRadiance: { value: 1.28 },
      uLimbGlow: { value: 0.58 },
      uCoreColor: { value: palette.core },
      uMidColor: { value: palette.mid },
      uEdgeColor: { value: palette.edge },
      uGlowColor: { value: innerGlowColor.clone() },
      uSurfaceMap: { value: fallbackSunTex },
      uUseSurfaceMap: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vLocalPos = normalize(position);
        vNormal = normalize(normalMatrix * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRadiance;
      uniform float uLimbGlow;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uEdgeColor;
      uniform vec3 uGlowColor;
      uniform sampler2D uSurfaceMap;
      uniform float uUseSurfaceMap;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec2 vUv;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = p * 2.15 + vec3(0.13, -0.17, 0.21);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = max(0.0, dot(normalize(vNormal), viewDir));
        float limb = pow(ndotv, 0.44);

        vec3 col;
        if (uUseSurfaceMap > 0.5) {
          vec2 driftUv = vec2(fract(vUv.x + uTime * 0.0025), vUv.y);
          vec3 mapCol = texture2D(uSurfaceMap, driftUv).rgb;
          col = mapCol * (0.78 + 0.46 * limb) * uRadiance;
        } else {
          vec3 p = vLocalPos * 4.8 + vec3(uTime * 0.08, -uTime * 0.05, uTime * 0.06);
          float n1 = fbm(p);
          float n2 = fbm(p * 2.4 - vec3(uTime * 0.12));
          float plasma = clamp(n1 * 0.62 + n2 * 0.38, 0.0, 1.0);

          // Active mid-latitude sunspot belt + bright magnetic faculae
          float spotBeltArg = (abs(vLocalPos.y) - 0.24) / 0.16;
          float spotBelt = exp(-(spotBeltArg * spotBeltArg));
          float spotField = fbm(vLocalPos * 6.5 + vec3(0.0, 0.0, uTime * 0.02));
          float spotMask = spotBelt * smoothstep(0.68, 0.80, spotField);
          float faculae = spotBelt * smoothstep(0.60, 0.68, spotField) * (1.0 - smoothstep(0.68, 0.74, spotField));

          col = mix(uEdgeColor, uMidColor, smoothstep(0.14, 0.62, plasma));
          col = mix(col, uCoreColor, smoothstep(0.54, 0.92, plasma) * (0.45 + 0.55 * limb));
          col += uCoreColor * faculae * 0.36;
          col *= mix(1.0, 0.22, spotMask);
          col *= (0.86 + 0.50 * limb) * uRadiance;
        }
        float spectralRim = pow(1.0 - ndotv, 2.15);
        col += uGlowColor * spectralRim * uLimbGlow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const photosphere = new THREE.Mesh(
    new THREE.SphereGeometry(R, 64, 48),
    photosphereMaterial
  );
  root.add(photosphere);

  // 2. Chromosphere Fresnel rim shell tinted by spectral-class glow color
  const chromoMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: innerGlowColor.clone() },
      uOuterColor: { value: outerGlowColor.clone() },
      uIntensity: { value: 1.18 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uOuterColor;
      uniform float uIntensity;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = 1.0 - max(0.0, dot(vNormal, vViewDir));
        float falloff = pow(rim, 2.05);
        float intensity = falloff * uIntensity;
        vec3 col = mix(uColor, uOuterColor, smoothstep(0.35, 0.95, rim));
        gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const chromosphere = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.11, 36, 36),
    chromoMat
  );
  root.add(chromosphere);

  // 3a. Inner Soft Volumetric Corona Sprite (spectral inner glow)
  const spriteMat = new THREE.SpriteMaterial({
    map: textures.getGlowTexture(),
    color: innerGlowColor.clone(),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coronaSprite = new THREE.Sprite(spriteMat);
  coronaSprite.scale.set(R * 4.4, R * 4.4, 1);
  root.add(coronaSprite);

  // 3b. Wide Outer Spectral Halo Sprite (deep spectral hue aura: ember-red for M-dwarfs, blue-white for O-type)
  const outerHaloMat = new THREE.SpriteMaterial({
    map: textures.getGlowTexture(),
    color: outerGlowColor.clone(),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outerHaloSprite = new THREE.Sprite(outerHaloMat);
  outerHaloSprite.scale.set(R * 7.8, R * 7.8, 1);
  root.add(outerHaloSprite);

  // 4-6. Three Magnetic Solar Prominence Loops (TubeGeometry)
  const prominenceGroup = new THREE.Group();
  const promMat = new THREE.MeshBasicMaterial({
    color: innerGlowColor.clone().multiplyScalar(1.28),
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 3; i++) {
    const baseAngle = (i * Math.PI * 2) / 3 + 0.4;
    const lat = (i - 1) * 0.25;
    const span = 0.28;
    const arcPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 16; s++) {
      const t = s / 16;
      const ang = baseAngle + (t - 0.5) * span;
      const archH = Math.sin(t * Math.PI) * R * (0.14 + (i % 2) * 0.06);
      const rad = R * 0.98 + archH;
      arcPts.push(
        new THREE.Vector3(
          Math.cos(ang) * Math.cos(lat) * rad,
          Math.sin(lat + (t - 0.5) * 0.12) * rad,
          Math.sin(ang) * Math.cos(lat) * rad
        )
      );
    }
    const curve = new THREE.CatmullRomCurve3(arcPts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, R * 0.022, 6, false), promMat);
    prominenceGroup.add(tube);
  }
  root.add(prominenceGroup);

  // Shared corner-bracket selection marker
  const focusRing = createSelectionBracketMarker({
    baseRadius: R * 1.48,
    name: `star-selection-brackets-${starData.id}`,
    renderOrder: 18,
  }).mesh;
  focusRing.visible = false;
  root.add(focusRing);

  // Raycast proxy on layer 1
  const rayProxy = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.25, 16, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  rayProxy.layers.set(1);
  rayProxy.userData.bodyId = starData.id;
  root.add(rayProxy);

  return {
    data: starData,
    root,
    photosphere,
    photosphereMaterial,
    appliedSurfaceSource: 'procedural',
    appliedAlbedoVersion: -1,
    chromosphere,
    chromosphereMaterial: chromoMat,
    coronaSprite,
    outerHaloSprite,
    prominenceGroup,
    prominenceMaterial: promMat,
    glowPalette,
    focusRing,
    rayProxy,
  };
}

/**
 * Applies the Solar System Scope `2k_sun.jpg` emissive photosphere texture to Sol
 * when Real Maps is active, cleanly falling back to the animated procedural convection
 * shader whenever the file is missing or Procedural mode is selected.
 */
export function applyStarSurfaceTexture(
  star: BuiltStar,
  materialSource: SurfaceMaterialSource,
  albedoManager?: PlanetaryAlbedoTextureManager | null
): void {
  const managerVersion = albedoManager ? albedoManager.getVersion() : -1;
  const wantsSunMap = star.data.id === 'sol' && materialSource === 'albedo-map';
  if (
    star.appliedSurfaceSource === materialSource &&
    (!wantsSunMap || star.appliedAlbedoVersion === managerVersion)
  ) {
    return;
  }
  star.appliedSurfaceSource = materialSource;
  if (wantsSunMap && albedoManager) {
    const sunTex = albedoManager.getSscAuxiliaryTexture('sun');
    if (sunTex) {
      star.photosphereMaterial.uniforms.uSurfaceMap.value = sunTex;
      star.photosphereMaterial.uniforms.uUseSurfaceMap.value = 1.0;
    } else {
      star.photosphereMaterial.uniforms.uUseSurfaceMap.value = 0.0;
    }
    star.appliedAlbedoVersion = managerVersion;
  } else {
    star.photosphereMaterial.uniforms.uUseSurfaceMap.value = 0.0;
    star.appliedAlbedoVersion = -1;
  }
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Builds a deterministic low-poly procedural triaxial "potato" geometry for
 * Mars's tidally locked moons Phobos (27 x 22 x 18 km) and Deimos (15 x 12 x 11 km).
 * Local +X points away from Mars (-X faces Mars), +Y is orbit normal (shortest axis),
 * and -Z is the leading orbital direction (intermediate axis).
 * Scaled so the mean vertex radius equals `radiusScene`.
 */
export function buildMartianMoonGeometry(
  moonId: 'phobos' | 'deimos',
  radiusScene: number
): THREE.BufferGeometry {
  const isPhobos = moonId === 'phobos';
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  // Real triaxial proportions: X (Mars radial, longest), Z (along-track, mid), Y (polar, shortest)
  const scaleX = isPhobos ? 27 / 22 : 15 / 12;
  const scaleY = isPhobos ? 18 / 22 : 11 / 12;
  const scaleZ = 1.0;

  // Deterministic shallow crater list (unit direction, angular radius rad, depth, rim height)
  const craters: Array<[number, number, number, number, number, number]> = isPhobos
    ? [
        // Stickney: ~9 km wide (~1/3 length) on leading side (-Z), ~50° round from Mars-facing end (-X)
        [
          -Math.cos(THREE.MathUtils.degToRad(50)),
          0.08,
          -Math.sin(THREE.MathUtils.degToRad(50)),
          0.44,
          0.165,
          0.028,
        ],
        [0.82, 0.34, 0.46, 0.22, 0.052, 0.011],
        [0.35, 0.78, -0.52, 0.20, 0.045, 0.010],
        [-0.22, -0.74, 0.63, 0.24, 0.048, 0.010],
        [0.64, -0.45, -0.62, 0.19, 0.040, 0.008],
        [-0.76, -0.30, 0.57, 0.18, 0.036, 0.008],
        [0.12, 0.48, 0.87, 0.21, 0.042, 0.009],
        [-0.45, 0.62, -0.64, 0.16, 0.032, 0.007],
      ]
    : [
        // Deimos: fewer, softer dust-filled shallow craters
        [0.62, 0.38, -0.68, 0.28, 0.032, 0.005],
        [-0.54, 0.52, 0.66, 0.25, 0.026, 0.004],
        [0.24, -0.76, 0.60, 0.30, 0.028, 0.004],
        [-0.78, -0.28, -0.56, 0.22, 0.020, 0.003],
      ];

  const normalizedCraters = craters.map(([cx, cy, cz, rad, depth, rim]) => {
    const len = Math.hypot(cx, cy, cz) || 1;
    return { x: cx / len, y: cy / len, z: cz / len, rad, depth, rim };
  });

  let sumR = 0;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);

    // Seeded low-frequency irregular lumps
    let r = 1.0;
    if (isPhobos) {
      r +=
        0.034 * Math.sin(nx * 2.7 + 0.4) * Math.cos(nz * 2.3 - 0.8) +
        0.026 * Math.sin(ny * 3.1 - nx * 1.9 + 1.1) +
        0.018 * Math.cos(nz * 4.2 + ny * 2.6 - 0.3) +
        0.012 * Math.sin(nx * 5.8 + nz * 4.7 + 0.9);
    } else {
      // Smoother regolith-blanketed Deimos
      r +=
        0.026 * Math.sin(nx * 2.4 - 0.6) * Math.cos(nz * 2.1 + 0.5) +
        0.018 * Math.cos(ny * 2.9 + nx * 1.7 - 0.4) +
        0.010 * Math.sin(nz * 3.6 - ny * 2.2 + 0.7);
    }

    // Shallow craters (and Stickney on Phobos)
    for (let c = 0; c < normalizedCraters.length; c++) {
      const cr = normalizedCraters[c];
      const dot = Math.max(-1, Math.min(1, nx * cr.x + ny * cr.y + nz * cr.z));
      const ang = Math.acos(dot);
      if (ang < cr.rad * 1.38) {
        const u = ang / cr.rad;
        if (u < 1.0) {
          const bowl = (1 - u * u) * (1 - 0.15 * u);
          r -= cr.depth * bowl;
        }
        // Gentle raised rim around u = 1.0
        const rimBand = 1 - Math.abs(u - 1.02) / 0.36;
        if (rimBand > 0) {
          r += cr.rim * smoothstep01(rimBand);
        }
      }
    }

    // Faint parallel tidal-stress grooves on Phobos
    if (isPhobos) {
      const groovePhase = nx * 24.0 + ny * 8.5 + nz * 5.5;
      const groove =
        Math.sin(groovePhase) * 0.6 + Math.sin(groovePhase * 1.7 + 1.2) * 0.4;
      r += 0.012 * groove;
    }

    const vx = nx * scaleX * r;
    const vy = ny * scaleY * r;
    const vz = nz * scaleZ * r;
    pos.setXYZ(i, vx, vy, vz);
    sumR += Math.hypot(vx, vy, vz);
  }

  const meanR = sumR / Math.max(1, pos.count);
  const normScale = meanR > 1e-6 ? radiusScene / meanR : radiusScene;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) * normScale, pos.getY(i) * normScale, pos.getZ(i) * normScale);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function buildPlanetGroup(
  body: CelestialBodyData,
  textures: ProceduralTextureLibrary,
  variantIndex: number,
  isSoftwareGl: boolean
): BuiltPlanet {
  const root = new THREE.Group();
  root.name = `planet-${body.id}`;

  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = THREE.MathUtils.degToRad(body.axialTiltDeg);
  root.add(tiltGroup);

  const R = body.visualRadius;
  const texSet = textures.getPlanetTextures(body.textureType, variantIndex + 1);

  // 1. Primary Planetary Surface Globe (PBR with procedural albedo, bump, and roughness)
  const isLava = body.textureType === 'lava';
  const baseBumpScale =
    body.kind === 'terrestrial' || body.kind === 'super-earth' ? 0.045 : 0.015;
  const baseRoughness = 1.0;
  const baseMetalness = body.textureType === 'mercury' ? 0.12 : 0.0;
  const baseEmissiveIntensity = isLava ? 0.42 : 0;
  const surfaceMat = new THREE.MeshStandardMaterial({
    map: texSet.map,
    bumpMap: texSet.bumpMap,
    bumpScale: baseBumpScale,
    roughnessMap: texSet.roughnessMap,
    roughness: baseRoughness,
    metalness: baseMetalness,
    emissive: isLava ? new THREE.Color('#ea580c') : new THREE.Color('#000000'),
    emissiveMap: isLava ? texSet.map : null,
    emissiveIntensity: baseEmissiveIntensity,
  });

  const ringTexForPlanet = body.rings ? textures.getRingTexture(body.rings.palette) : null;
  const tiltRad = THREE.MathUtils.degToRad(body.axialTiltDeg);
  const planetShadowUniforms: PlanetShadowUniforms = {
    uDynamicLighting: { value: 1.0 },
    uStarRadius: { value: 4.0 },
    uPlanetPos: { value: new THREE.Vector3() },
    uStarWorldPos: { value: new THREE.Vector3() },
    uMoonOccluders: {
      value: [
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
      ],
    },
    uRingNormal: {
      value: new THREE.Vector3(-Math.sin(tiltRad), Math.cos(tiltRad), 0).normalize(),
    },
  };

  let nightLightsUniform: { value: number } | null = null;
  let nightLightsMapUniform: { value: THREE.Texture | null } | null = null;
  const nightTex = texSet.nightLightsMap ?? null;
  if (nightTex) {
    nightLightsUniform = { value: 1.0 };
    nightLightsMapUniform = { value: nightTex };
  }

  const ringInnerRWorld = body.rings ? R * body.rings.innerScale : 1.0;
  const ringOuterRWorld = body.rings ? R * body.rings.outerScale : 2.0;
  const ringOpacityVal = body.rings ? body.rings.opacity : 0.0;
  const ringShadowEnabledUniform: { value: number } | null =
    ringTexForPlanet && body.rings ? { value: 1.0 } : null;
  const ringShadowMapUniform: { value: THREE.Texture | null } | null =
    ringTexForPlanet && body.rings ? { value: ringTexForPlanet } : null;

  surfaceMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDynamicLighting = planetShadowUniforms.uDynamicLighting;
    shader.uniforms.uStarRadius = planetShadowUniforms.uStarRadius;
    shader.uniforms.uPlanetPos = planetShadowUniforms.uPlanetPos;
    shader.uniforms.uStarWorldPos = planetShadowUniforms.uStarWorldPos;
    shader.uniforms.uMoonOccluders = planetShadowUniforms.uMoonOccluders;
    if (nightTex && nightLightsUniform && nightLightsMapUniform) {
      shader.uniforms.uNightLightsMap = nightLightsMapUniform;
      shader.uniforms.uNightLightsEnabled = nightLightsUniform;
    }
    if (ringTexForPlanet && body.rings && ringShadowEnabledUniform && ringShadowMapUniform) {
      shader.uniforms.uRingNormal = planetShadowUniforms.uRingNormal;
      shader.uniforms.uRingInnerR = { value: ringInnerRWorld };
      shader.uniforms.uRingOuterR = { value: ringOuterRWorld };
      shader.uniforms.uRingOpacity = { value: ringOpacityVal };
      shader.uniforms.uRingShadowEnabled = ringShadowEnabledUniform;
      shader.uniforms.uRingMap = ringShadowMapUniform;
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWorldPosSurf;
         ${nightTex ? 'varying vec2 vCityUv;\n varying vec3 vWorldNormalCity;' : ''}`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         ${nightTex ? 'vCityUv = uv;' : ''}`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vWorldPosSurf = (modelMatrix * vec4(transformed, 1.0)).xyz;
         ${nightTex ? 'vWorldNormalCity = normalize(mat3(modelMatrix) * objectNormal);' : ''}`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uDynamicLighting;
         uniform float uStarRadius;
         uniform vec3 uPlanetPos;
         uniform vec3 uStarWorldPos;
         uniform vec4 uMoonOccluders[4];
         varying vec3 vWorldPosSurf;
         ${
           nightTex
             ? `uniform sampler2D uNightLightsMap;
                uniform float uNightLightsEnabled;
                varying vec2 vCityUv;
                varying vec3 vWorldNormalCity;`
             : ''
         }
         ${
           ringTexForPlanet && body.rings
             ? `uniform vec3 uRingNormal;
                uniform float uRingInnerR;
                uniform float uRingOuterR;
                uniform float uRingOpacity;
                uniform float uRingShadowEnabled;
                uniform sampler2D uRingMap;`
             : ''
         }`
      );

    if (nightTex) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float sunFacing = dot(normalize(vWorldNormalCity), normalize(uStarWorldPos - vWorldPosSurf));
         float nightFactor = smoothstep(0.06, -0.24, sunFacing);
         vec3 cityGlow = texture2D(uNightLightsMap, vCityUv).rgb;
         totalEmissiveRadiance += cityGlow * nightFactor * uNightLightsEnabled * 1.25;`
      );
    }

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
       if (uDynamicLighting > 0.5) {
         float rayShadow = 1.0;
         vec3 rayDirToStar = normalize(uStarWorldPos - vWorldPosSurf);
         float rayDistToStar = length(uStarWorldPos - vWorldPosSurf);
         for (int mi = 0; mi < 4; mi++) {
           float mRad = uMoonOccluders[mi].w;
           if (mRad > 0.001) {
             vec3 toMoon = uMoonOccluders[mi].xyz - vWorldPosSurf;
             float proj = dot(toMoon, rayDirToStar);
             if (proj > 0.0 && proj < rayDistToStar) {
               float perpDist = length(toMoon - rayDirToStar * proj);
               float penumbra = max(0.02, uStarRadius * (proj / rayDistToStar) * 0.65);
               float occ = smoothstep(max(0.0, mRad - penumbra * 0.45), mRad + penumbra, perpDist);
               rayShadow = min(rayShadow, mix(0.04, 1.0, occ));
             }
           }
         }
         ${
           ringTexForPlanet && body.rings
             ? `if (uRingShadowEnabled > 0.5) {
                  float rDenom = dot(rayDirToStar, uRingNormal);
                  if (abs(rDenom) > 0.0001) {
                    float tHit = dot(uPlanetPos - vWorldPosSurf, uRingNormal) / rDenom;
                    if (tHit > 0.02) {
                      vec3 hitPos = vWorldPosSurf + rayDirToStar * tHit;
                      float rHit = length(hitPos - uPlanetPos);
                      if (rHit > uRingInnerR && rHit < uRingOuterR) {
                        float uRing = clamp((rHit - uRingInnerR) / max(0.0001, uRingOuterR - uRingInnerR), 0.0, 1.0);
                        float rAlpha = texture2D(uRingMap, vec2(uRing, 0.5)).a * uRingOpacity;
                        rayShadow *= (1.0 - clamp(rAlpha * 0.88, 0.0, 0.85));
                      }
                    }
                  }
                }`
             : ''
         }
         ${
           nightTex
             ? `float sunFacingEnd = dot(normalize(vWorldNormalCity), normalize(uStarWorldPos - vWorldPosSurf));
                float dayFillMask = smoothstep(-0.18, 0.14, sunFacingEnd);
                reflectedLight.indirectDiffuse *= mix(0.05, 1.0, dayFillMask);
                reflectedLight.indirectSpecular *= mix(0.02, 1.0, dayFillMask);
                reflectedLight.directSpecular *= smoothstep(-0.06, 0.08, sunFacingEnd);`
             : ''
         }
         reflectedLight.directDiffuse *= rayShadow;
         reflectedLight.directSpecular *= rayShadow;
       }`
    );
  };
  surfaceMat.customProgramCacheKey = () =>
    `planet-ray-shadow-${nightTex ? 'nl' : 'std'}-${body.rings ? 'rg' : 'no'}`;

  const oblateY =
    body.textureType === 'saturn' ? 0.902 : body.textureType === 'jupiter' ? 0.935 : 1.0;

  applyPlanetStencilWrite(surfaceMat);
  const surfaceMesh = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 48), surfaceMat);
  surfaceMesh.scale.y = oblateY;
  surfaceMesh.renderOrder = PLANET_SURFACE_RENDER_ORDER;
  surfaceMesh.castShadow = !isSoftwareGl;
  surfaceMesh.receiveShadow = !isSoftwareGl;
  tiltGroup.add(surfaceMesh);

  // 2. Cloud / Storm Deck Layer
  let cloudMesh: THREE.Mesh | null = null;
  let proceduralCloudMap: THREE.Texture | null = null;
  const baseCloudOpacity =
    body.textureType === 'venus' ? 0.96 : body.textureType === 'earth' ? 0.56 : 0.72;
  if (body.hasClouds) {
    proceduralCloudMap = textures.getCloudTexture(
      body.cloudTint ?? '#ffffff',
      variantIndex + 2,
      body.textureType
    );
    const cloudMat = new THREE.MeshStandardMaterial({
      map: proceduralCloudMap,
      transparent: true,
      opacity: baseCloudOpacity,
      roughness: 0.92,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    if (body.id === 'earth' || body.textureType === 'earth') {
      cloudMat.onBeforeCompile = (shader) => {
        shader.uniforms.uStarWorldPos = planetShadowUniforms.uStarWorldPos;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vCloudWorldPos;
             varying vec3 vCloudWorldNormal;`
          )
          .replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
             vCloudWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
             vCloudWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform vec3 uStarWorldPos;
             varying vec3 vCloudWorldPos;
             varying vec3 vCloudWorldNormal;`
          )
          .replace(
            '#include <opaque_fragment>',
            `float cloudSunFacing = dot(normalize(vCloudWorldNormal), normalize(uStarWorldPos - vCloudWorldPos));
             float cloudDayFactor = mix(0.03, 1.0, smoothstep(-0.12, 0.12, cloudSunFacing));
             outgoingLight *= cloudDayFactor;
             #include <opaque_fragment>`
          );
      };
      cloudMat.customProgramCacheKey = () => 'earth-sun-lit-clouds';
    }
    cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(R * 1.018, 48, 36), cloudMat);
    cloudMesh.scale.y = oblateY;
    cloudMesh.renderOrder = PLANET_SURFACE_RENDER_ORDER + 1;
    tiltGroup.add(cloudMesh);
  }

  // 3. Directional Sunlit-Limb Rayleigh Atmosphere Scattering Rim Shell
  let atmosphereMesh: THREE.Mesh | null = null;
  const calibratedAtmoPreset: Record<
    string,
    { color: string; terminatorTint: string; opacity: number; shellScale: number; power: number }
  > = {
    earth: {
      color: '#5bb7ff',
      terminatorTint: '#ff9658',
      opacity: 0.48,
      shellScale: 1.036,
      power: 3.8,
    },
    venus: {
      color: '#f8ebb8',
      terminatorTint: '#f4c57c',
      opacity: 0.58,
      shellScale: 1.042,
      power: 3.0,
    },
    mars: {
      color: '#d97c54',
      terminatorTint: '#c96543',
      opacity: 0.28,
      shellScale: 1.028,
      power: 3.9,
    },
    jupiter: {
      color: '#e5d5bc',
      terminatorTint: '#d6b48c',
      opacity: 0.26,
      shellScale: 1.032,
      power: 4.1,
    },
    saturn: {
      color: '#eadbb4',
      terminatorTint: '#d5bd8a',
      opacity: 0.25,
      shellScale: 1.032,
      power: 4.1,
    },
    uranus: {
      color: '#8ee6f5',
      terminatorTint: '#65c4de',
      opacity: 0.34,
      shellScale: 1.034,
      power: 3.6,
    },
    neptune: {
      color: '#5898ff',
      terminatorTint: '#3e73db',
      opacity: 0.36,
      shellScale: 1.034,
      power: 3.6,
    },
  };
  const atmoPreset = calibratedAtmoPreset[body.id] ?? null;
  const resolvedAtmoColor = atmoPreset?.color ?? body.atmosphereColor;
  const baseAtmosphereOpacity = atmoPreset?.opacity ?? body.atmosphereOpacity ?? 0.35;
  if (resolvedAtmoColor) {
    const atmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(resolvedAtmoColor) },
        uTerminatorColor: {
          value: new THREE.Color(atmoPreset?.terminatorTint ?? resolvedAtmoColor),
        },
        uOpacity: { value: baseAtmosphereOpacity },
        uRimPower: { value: atmoPreset?.power ?? 3.6 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 mv = viewMatrix * wp;
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uTerminatorColor;
        uniform float uOpacity;
        uniform float uRimPower;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          float rim = max(0.0, 1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewDir))));
          float sunDot = dot(normalize(vWorldNormal), normalize(-vWorldPos));
          float daylight = mix(0.04, 1.28, smoothstep(-0.28, 0.45, sunDot));
          float twilightArg = (sunDot + 0.04) * 5.2;
          float twilightBand = exp(-(twilightArg * twilightArg));
          vec3 limbColor = mix(uColor, uTerminatorColor, twilightBand * 0.45);
          float rimFalloff = rim > 0.0 ? pow(rim, uRimPower) : 0.0;
          float glow = rimFalloff * uOpacity * (daylight + twilightBand * 0.22);
          gl_FragColor = vec4(limbColor, glow);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    atmosphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(R * (atmoPreset?.shellScale ?? 1.038), 48, 36),
      atmoMat
    );
    atmosphereMesh.scale.y = oblateY;
    atmosphereMesh.renderOrder = PLANET_SURFACE_RENDER_ORDER + 2;
    tiltGroup.add(atmosphereMesh);
  }

  // 4. Planetary Ring System with radial planetary shadow cone
  let ringMesh: THREE.Mesh | null = null;
  let ringShadowPosUniform: { value: THREE.Vector3 } | null = null;
  let ringDynamicLightingUniform: { value: number } | null = null;
  let ringStarRadiusUniform: { value: number } | null = null;
  if (body.rings && ringTexForPlanet) {
    const innerR = R * body.rings.innerScale;
    const outerR = R * body.rings.outerScale;
    const ringGeo = new THREE.RingGeometry(innerR, outerR, 128, 4);
    applyRadialRingUVs(ringGeo, innerR, outerR);
    ringGeo.rotateX(-Math.PI / 2);

    const ringMat = new THREE.MeshStandardMaterial({
      map: ringTexForPlanet,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: body.rings.opacity,
      roughness: 0.78,
      metalness: 0.05,
      depthWrite: false,
    });

    const planetPosUniform = { value: new THREE.Vector3() };
    const dynUniform = { value: 1.0 };
    const starRUniform = { value: 4.0 };
    ringShadowPosUniform = planetPosUniform;
    ringDynamicLightingUniform = dynUniform;
    ringStarRadiusUniform = starRUniform;
    ringMat.onBeforeCompile = (shader) => {
      shader.uniforms.uPlanetPos = planetPosUniform;
      shader.uniforms.uPlanetRadius = { value: R };
      shader.uniforms.uDynamicLighting = dynUniform;
      shader.uniforms.uStarRadius = starRUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vRingWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vRingWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uPlanetPos;
           uniform float uPlanetRadius;
           uniform float uDynamicLighting;
           uniform float uStarRadius;
           varying vec3 vRingWorldPos;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float ringSunLit = 1.0;
           if (uDynamicLighting > 0.5) {
             vec3 dirToStar = normalize(-vRingWorldPos);
             float distToStar = length(vRingWorldPos);
             vec3 toPlanet = uPlanetPos - vRingWorldPos;
             float proj = dot(toPlanet, dirToStar);
             if (proj > 0.0 && proj < distToStar) {
               float perpDist = length(toPlanet - dirToStar * proj);
               float penumbra = max(0.03, uStarRadius * (proj / max(0.1, distToStar)) * 0.55);
               float ringShadow = smoothstep(uPlanetRadius * 0.94 - penumbra * 0.4, uPlanetRadius * 1.02 + penumbra, perpDist);
               ringSunLit = mix(0.08, 1.0, ringShadow);
               diffuseColor.rgb *= ringSunLit;
             }
           }`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
           // Ensure both faces of icy planetary rings scatter sunlight cleanly even at low solar elevation
           reflectedLight.directDiffuse += diffuseColor.rgb * 0.42 * ringSunLit;`
        );
    };
    ringMat.customProgramCacheKey = () => `planetary-ring-shadow-bilateral-${body.id}`;

    ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.renderOrder = PLANET_SURFACE_RENDER_ORDER;
    ringMesh.receiveShadow = !isSoftwareGl;
    tiltGroup.add(ringMesh);
  }

  // 5. Mechanical Orrery Axial Spindle & Brass Collar (part of composite craftsmanship)
  const armatureGroup = new THREE.Group();
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4af37,
    metalness: 0.92,
    roughness: 0.24,
    clearcoat: 0.3,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    metalness: 0.85,
    roughness: 0.35,
  });
  const spindleGeo = new THREE.CylinderGeometry(R * 0.025, R * 0.025, R * 2.55, 10);
  const spindle = new THREE.Mesh(spindleGeo, steelMat);
  armatureGroup.add(spindle);

  const collarGeo = new THREE.TorusGeometry(R * 1.12, R * 0.018, 8, 48);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, brassMat);
  armatureGroup.add(collar);

  // North pole finial cap
  const finial = new THREE.Mesh(new THREE.ConeGeometry(R * 0.055, R * 0.14, 12), brassMat);
  finial.position.y = R * 1.32;
  armatureGroup.add(finial);
  tiltGroup.add(armatureGroup);

  // 6. Moons (sub-pivots)
  const moons: BuiltMoon[] = [];
  if (body.moons) {
    body.moons.forEach((mSpec) => {
      const mPivot = new THREE.Group();
      mPivot.rotation.z = THREE.MathUtils.degToRad(mSpec.inclinationDeg);

      const moonTex = textures.getMoonTexture(mSpec.id, mSpec.color);
      const mShadowUniforms: MoonShadowUniforms = {
        uDynamicLighting: { value: 1.0 },
        uParentPos: planetShadowUniforms.uPlanetPos,
        uParentRadius: { value: R },
        uStarRadius: planetShadowUniforms.uStarRadius,
      };
      const baseMoonRoughness =
        mSpec.id === 'enceladus' || mSpec.id === 'europa' ? 0.55 : 0.9;
      const mMat = new THREE.MeshStandardMaterial({
        map: moonTex,
        roughness: baseMoonRoughness,
        metalness: 0.0,
      });
      mMat.onBeforeCompile = (shader) => {
        shader.uniforms.uDynamicLighting = mShadowUniforms.uDynamicLighting;
        shader.uniforms.uParentPos = mShadowUniforms.uParentPos;
        shader.uniforms.uParentRadius = mShadowUniforms.uParentRadius;
        shader.uniforms.uStarRadius = mShadowUniforms.uStarRadius;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vMoonWorldPos;`
          )
          .replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
             vMoonWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform float uDynamicLighting;
             uniform vec3 uParentPos;
             uniform float uParentRadius;
             uniform float uStarRadius;
             varying vec3 vMoonWorldPos;`
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
             if (uDynamicLighting > 0.5) {
               vec3 dirToStar = normalize(-vMoonWorldPos);
               float distToStar = length(vMoonWorldPos);
               vec3 toParent = uParentPos - vMoonWorldPos;
               float proj = dot(toParent, dirToStar);
               if (proj > 0.0 && proj < distToStar) {
                 float perpDist = length(toParent - dirToStar * proj);
                 float penumbra = max(0.02, uStarRadius * (proj / max(0.1, distToStar)) * 0.65);
                 float occ = smoothstep(max(0.0, uParentRadius - penumbra * 0.45), uParentRadius + penumbra, perpDist);
                 float shade = mix(0.04, 1.0, occ);
                 reflectedLight.directDiffuse *= shade;
                 reflectedLight.directSpecular *= shade;
               }
             }`
          );
      };
      mMat.customProgramCacheKey = () => 'moon-ray-shadow';

      applyPlanetStencilWrite(mMat);
      const mGeo =
        mSpec.id === 'phobos' || mSpec.id === 'deimos'
          ? buildMartianMoonGeometry(mSpec.id, mSpec.radiusScene)
          : new THREE.SphereGeometry(mSpec.radiusScene, 28, 22);
      const mMesh = new THREE.Mesh(mGeo, mMat);
      mMesh.renderOrder = PLANET_SURFACE_RENDER_ORDER;
      mMesh.castShadow = !isSoftwareGl;
      mMesh.receiveShadow = !isSoftwareGl;
      mMesh.position.x = mSpec.orbitRadiusScene;
      mPivot.add(mMesh);

      const mFocusRing = createSelectionBracketMarker({
        baseRadius: Math.max(mSpec.radiusScene * 1.85, 0.24),
        name: `moon-selection-brackets-${mSpec.id}`,
        renderOrder: 18,
      }).mesh;
      mFocusRing.position.x = mSpec.orbitRadiusScene;
      mFocusRing.visible = false;
      mPivot.add(mFocusRing);

      const mProxyRadius = Math.max(mSpec.radiusScene * 2.4, 0.45);
      const mRayProxy = new THREE.Mesh(
        new THREE.SphereGeometry(mProxyRadius, 12, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      mRayProxy.position.x = mSpec.orbitRadiusScene;
      mRayProxy.layers.set(1);
      mRayProxy.userData.bodyId = body.id;
      mRayProxy.userData.moonId = mSpec.id;
      mPivot.add(mRayProxy);

      // Subtle moon orbit ring
      const mRingPts: THREE.Vector3[] = [];
      for (let s = 0; s <= 48; s++) {
        const a = (s / 48) * Math.PI * 2;
        mRingPts.push(
          new THREE.Vector3(Math.cos(a) * mSpec.orbitRadiusScene, 0, Math.sin(a) * mSpec.orbitRadiusScene)
        );
      }
      const mLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(mRingPts),
        new THREE.LineBasicMaterial({
          color: 0x94a3b8,
          transparent: true,
          opacity: 0.2,
        })
      );
      mPivot.add(mLine);

      // Soft glowing band shown when a moon moves faster than 30 deg/frame
      const smoothBandGeo = new THREE.TorusGeometry(
        mSpec.orbitRadiusScene,
        Math.max(mSpec.radiusScene * 0.55, 0.045),
        8,
        72
      );
      smoothBandGeo.rotateX(Math.PI / 2);
      const smoothBandMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(mSpec.color),
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const smoothBandMesh = new THREE.Mesh(smoothBandGeo, smoothBandMat);
      smoothBandMesh.visible = false;
      mPivot.add(smoothBandMesh);

      const mRotOverlay = buildMoonRotationOverlay(mSpec);
      mRotOverlay.terminatorGroup.position.x = mSpec.orbitRadiusScene;
      mPivot.add(mRotOverlay.terminatorGroup);
      mMesh.add(mRotOverlay.meridianTick);

      root.add(mPivot);
      const moonTrail = createOrbitalTrail(mSpec.color, 220, 0.14, 0.72);
      moons.push({
        spec: mSpec,
        pivot: mPivot,
        mesh: mMesh,
        focusRing: mFocusRing,
        rayProxy: mRayProxy,
        smoothBandMesh,
        trail: moonTrail,
        shadowUniforms: mShadowUniforms,
        rotationOverlay: mRotOverlay,
        proceduralMap: moonTex,
        baseRoughness: baseMoonRoughness,
        appliedMaterialSource: 'procedural',
        appliedAlbedoVersion: -1,
      });
    });
  }

  // 7. Shared corner-bracket selection marker (sits outside planet & ring system)
  const focusBracketRadius = body.rings
    ? Math.max(R * 1.62, R * body.rings.outerScale * 1.08)
    : R * 1.58;
  const focusRing = createSelectionBracketMarker({
    baseRadius: focusBracketRadius,
    name: `planet-selection-brackets-${body.id}`,
    renderOrder: 18,
  }).mesh;
  focusRing.visible = false;
  root.add(focusRing);

  // 7a. Discovery Mode Habitable-Zone Candidate Beacon (concentric dual rings)
  const discoveryBeaconGroup = new THREE.Group();
  const beaconOuterGeo = new THREE.RingGeometry(R * 1.78, R * 1.94, 48);
  beaconOuterGeo.rotateX(-Math.PI / 2);
  const discoveryBeaconOuter = new THREE.Mesh(
    beaconOuterGeo,
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  discoveryBeaconGroup.add(discoveryBeaconOuter);

  const beaconInnerGeo = new THREE.RingGeometry(R * 1.36, R * 1.44, 6);
  beaconInnerGeo.rotateX(-Math.PI / 2);
  const discoveryBeaconInner = new THREE.Mesh(
    beaconInnerGeo,
    new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  discoveryBeaconInner.position.y = 0.03;
  discoveryBeaconGroup.add(discoveryBeaconInner);
  discoveryBeaconGroup.visible = false;
  root.add(discoveryBeaconGroup);

  // 7b. Transit / Occultation Orbital-Path Alignment Marker
  const alignmentGroup = new THREE.Group();
  const alignReticleGeo = new THREE.RingGeometry(R * 1.24, R * 1.36, 4);
  alignReticleGeo.rotateX(-Math.PI / 2);
  const alignmentReticle = new THREE.Mesh(
    alignReticleGeo,
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  alignmentGroup.add(alignmentReticle);

  const alignRayGeo = new THREE.BufferGeometry();
  const alignRayPos = new Float32Array([0, 0, R * 1.35, 0, 0, Math.max(R * 2, 5)]);
  alignRayGeo.setAttribute('position', new THREE.BufferAttribute(alignRayPos, 3));
  const alignmentRay = new THREE.Line(
    alignRayGeo,
    new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  alignmentGroup.add(alignmentRay);
  alignmentGroup.visible = false;
  root.add(alignmentGroup);

  // 8. Invisible generously-sized Raycast Proxy on Layer 1
  const proxyRadius = Math.max(R * 1.95, 1.85);
  const rayProxy = new THREE.Mesh(
    new THREE.SphereGeometry(proxyRadius, 14, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  rayProxy.layers.set(1);
  rayProxy.userData.bodyId = body.id;
  root.add(rayProxy);

  // Orbital Trajectory Line (added to scene root, not planet root)
  const defaultOrbitColorHex = getDefaultOrbitColorHex(body);
  const baseOrbitColorHex = new THREE.Color(defaultOrbitColorHex).getHex();
  const baseOrbitOpacity = body.inHabitableZone ? 0.55 : 0.34;
  const baseTrailOpacity = 0.94;
  const orbitSegments = 160;
  const orbitPts = new Float32Array((orbitSegments + 1) * 3);
  const orbitPhases = new Float32Array(orbitSegments + 1);
  for (let s = 0; s <= orbitSegments; s++) {
    orbitPhases[s] = s / orbitSegments;
  }
  const orbitGeo = new THREE.BufferGeometry();
  orbitGeo.setAttribute('position', new THREE.BufferAttribute(orbitPts, 3));
  orbitGeo.setAttribute('aPhase', new THREE.BufferAttribute(orbitPhases, 1));
  const orbitPhaseSeed = ((body.meanAnomalyEpochDeg ?? 0) % 360) / 360;
  const orbitPulseRate = Math.max(
    0.055,
    Math.min(0.24, 0.16 / Math.pow(Math.max(0.2, body.semiMajorAxisAU), 0.28))
  );
  const orbitMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(defaultOrbitColorHex) },
      uOpacity: { value: baseOrbitOpacity },
      uPlanetPhase: { value: 0.0 },
      uFadeOrbit: { value: 0.0 },
      uDirection: { value: 1.0 },
      uTime: { value: 0.0 },
      uAnimStrength: { value: 1.0 },
      uPhaseSeed: { value: orbitPhaseSeed },
      uPulseRate: { value: orbitPulseRate },
      uDepthDecayEnabled: { value: 1.0 },
      uDepthNear: { value: 15.0 },
      uDepthFar: { value: 180.0 },
      uDepthMinFactor: { value: 0.22 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying float vPhase;
      varying float vViewDist;
      void main() {
        vPhase = aPhase;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewDist = length(mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uPlanetPhase;
      uniform float uFadeOrbit;
      uniform float uDirection;
      uniform float uTime;
      uniform float uAnimStrength;
      uniform float uPhaseSeed;
      uniform float uPulseRate;
      uniform float uDepthDecayEnabled;
      uniform float uDepthNear;
      uniform float uDepthFar;
      uniform float uDepthMinFactor;
      varying float vPhase;
      varying float vViewDist;
      void main() {
        const float TAU = 6.28318530718;
        float alpha = uOpacity;
        if (uFadeOrbit > 0.5) {
          float age = fract(uDirection * (uPlanetPhase - vPhase));
          float decay = 0.12 + 0.88 * exp(-age * 3.4);
          alpha = min(0.95, uOpacity * 1.42) * decay;
        }
        // Directional orbital energy pulse gliding along the Keplerian ellipse
        float primaryWave = pow(
          0.5 + 0.5 * cos(TAU * (vPhase * 2.0 - uDirection * uTime * uPulseRate + uPhaseSeed)),
          7.0
        );
        float harmonicWave = pow(
          0.5 + 0.5 * cos(TAU * (vPhase * 5.0 - uDirection * uTime * (uPulseRate * 1.65) + uPhaseSeed * 2.3)),
          10.0
        );
        float pulse = uAnimStrength * clamp(primaryWave * 0.82 + harmonicWave * 0.36, 0.0, 1.0);
        alpha = clamp(alpha * (0.86 + pulse * 0.88) + pulse * 0.14 * uOpacity, 0.0, 0.98);
        vec3 finalColor = mix(uColor, vec3(1.0), pulse * 0.42);
        if (uDepthDecayEnabled > 0.5) {
          float t = clamp((vViewDist - uDepthNear) / max(0.001, uDepthFar - uDepthNear), 0.0, 1.0);
          float s = t * t * (3.0 - 2.0 * t);
          float depthAtten = mix(1.12, uDepthMinFactor, pow(s, 0.85));
          alpha = clamp(alpha * depthAtten, 0.0, 0.98);
        }
        gl_FragColor = vec4(finalColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const orbitLine = new THREE.Line(orbitGeo, orbitMaterial);

  const trailStep = Math.max(0.12, body.orbitRadiusScene * 0.018);
  const trail = createOrbitalTrail(defaultOrbitColorHex, 420, trailStep, baseTrailOpacity);

  const rotationOverlay = buildPlanetRotationOverlay(body);
  root.add(rotationOverlay.sunLockedGroup);
  tiltGroup.add(rotationOverlay.spinFrameGroup);

  return {
    data: body,
    root,
    tiltGroup,
    surfaceMesh,
    cloudMesh,
    atmosphereMesh,
    ringMesh,
    focusRing,
    discoveryBeaconGroup,
    discoveryBeaconOuter,
    discoveryBeaconInner,
    alignmentGroup,
    alignmentReticle,
    alignmentRay,
    armatureGroup,
    orbitLine,
    orbitMaterial,
    baseOrbitColorHex,
    appliedOrbitColorHex: defaultOrbitColorHex,
    baseOrbitOpacity,
    baseTrailOpacity,
    trail,
    rayProxy,
    moons,
    rotationOverlay,
    trueColorMap: texSet.map,
    proceduralBumpMap: texSet.bumpMap,
    proceduralRoughnessMap: texSet.roughnessMap,
    proceduralCloudMap,
    proceduralNightLightsMap: nightTex,
    proceduralRingMap: ringTexForPlanet,
    getFalseAlbedoMap: texSet.getFalseAlbedoMap,
    baseBumpScale,
    baseRoughness,
    baseMetalness,
    baseCloudOpacity,
    baseAtmosphereOpacity,
    baseEmissiveIntensity,
    isLava,
    appliedSurfaceMode: 'true-color',
    appliedMaterialSource: 'procedural',
    appliedAlbedoVersion: -1,
    appliedVenusMagellanSurface: false,
    nightLightsUniform,
    nightLightsMapUniform,
    ringShadowPosUniform,
    ringDynamicLightingUniform,
    ringStarRadiusUniform,
    ringShadowEnabledUniform,
    ringShadowMapUniform,
    planetShadowUniforms,
  };
}

/**
 * Dynamic surface material controller: switches a planet's PBR material smoothly between
 * procedural textures, real-world planetary albedo maps (including Solar System Scope
 * textures for Mercury, Uranus, Venus cloud-top atmosphere, Earth clouds/night lights,
 * and Saturn rings, with procedural fallback), and false-color geological albedo mapping
 * with zero scene teardown.
 */
export function applyPlanetSurfaceMaterial(
  planet: BuiltPlanet,
  colorMode: SurfaceColorMode,
  materialSource: SurfaceMaterialSource,
  albedoManager?: PlanetaryAlbedoTextureManager | null,
  onPhotographicReady?: () => void,
  options?: { skipEarthCloudsAndNight?: boolean; venusShowMagellanSurface?: boolean }
): void {
  const managerVersion = albedoManager ? albedoManager.getVersion() : -1;
  const wantsRealAlbedo = colorMode === 'true-color' && materialSource === 'albedo-map';
  const skipEarthExtra =
    planet.data.id === 'earth' && Boolean(options?.skipEarthCloudsAndNight);
  const venusShowMagellan =
    planet.data.id === 'venus' && Boolean(options?.venusShowMagellanSurface);

  if (planet.data.id === 'earth') {
    if (planet.cloudMesh) {
      planet.cloudMesh.visible = !skipEarthExtra;
    }
    if (planet.nightLightsUniform) {
      const wantsNight = colorMode !== 'false-albedo' && !skipEarthExtra;
      planet.nightLightsUniform.value = wantsNight ? 1.0 : 0.0;
    }
  }

  const restoreProceduralCloudLayer = (opacityValue: number) => {
    if (!planet.cloudMesh) return;
    const cloudMat = planet.cloudMesh.material as THREE.MeshStandardMaterial;
    let changed = false;
    if (cloudMat.map !== planet.proceduralCloudMap) {
      cloudMat.map = planet.proceduralCloudMap;
      changed = true;
    }
    if (cloudMat.alphaMap !== null) {
      cloudMat.alphaMap = null;
      changed = true;
    }
    cloudMat.color.setHex(0xffffff);
    cloudMat.opacity = opacityValue;
    if (changed) cloudMat.needsUpdate = true;
  };

  const restoreProceduralAuxiliaryLayers = () => {
    if (planet.nightLightsMapUniform && planet.proceduralNightLightsMap) {
      planet.nightLightsMapUniform.value = planet.proceduralNightLightsMap;
    }
    if (planet.ringMesh && planet.proceduralRingMap) {
      const ringMat = planet.ringMesh.material as THREE.MeshStandardMaterial;
      if (ringMat.map !== planet.proceduralRingMap) {
        ringMat.map = planet.proceduralRingMap;
        ringMat.needsUpdate = true;
      }
      if (planet.ringShadowMapUniform) {
        planet.ringShadowMapUniform.value = planet.proceduralRingMap;
      }
    }
  };

  const skipStateHost = (planet.root?.userData ?? planet) as { appliedSkipEarthExtra?: boolean };
  const prevSkipEarthExtra = Boolean(skipStateHost.appliedSkipEarthExtra);
  if (planet.data.id === 'earth' && skipEarthExtra && !prevSkipEarthExtra) {
    restoreProceduralAuxiliaryLayers();
    if (planet.cloudMesh) {
      restoreProceduralCloudLayer(planet.baseCloudOpacity);
      planet.cloudMesh.visible = false;
    }
  }

  if (
    planet.appliedSurfaceMode === colorMode &&
    planet.appliedMaterialSource === materialSource &&
    planet.appliedVenusMagellanSurface === venusShowMagellan &&
    prevSkipEarthExtra === skipEarthExtra &&
    (!wantsRealAlbedo || planet.appliedAlbedoVersion === managerVersion)
  ) {
    return;
  }

  planet.appliedSurfaceMode = colorMode;
  planet.appliedMaterialSource = materialSource;
  planet.appliedVenusMagellanSurface = venusShowMagellan;
  skipStateHost.appliedSkipEarthExtra = skipEarthExtra;

  const mat = planet.surfaceMesh.material as THREE.MeshStandardMaterial;
  const isFalse = colorMode === 'false-albedo';

  if (isFalse) {
    const falseMap = planet.getFalseAlbedoMap();
    mat.map = falseMap;
    mat.bumpMap = planet.proceduralBumpMap;
    mat.roughnessMap = planet.proceduralRoughnessMap;
    mat.roughness = planet.baseRoughness;
    mat.metalness = planet.baseMetalness;
    mat.bumpScale = planet.baseBumpScale * 1.65;
    if (planet.isLava) {
      mat.emissiveMap = falseMap;
      mat.emissiveIntensity = 0.16;
    }
    if (planet.nightLightsUniform) {
      planet.nightLightsUniform.value = 0.0;
    }
    mat.needsUpdate = true;
    restoreProceduralAuxiliaryLayers();

    if (planet.cloudMesh) {
      const isSolidWorld =
        planet.data.kind === 'terrestrial' || planet.data.kind === 'super-earth';
      restoreProceduralCloudLayer(planet.baseCloudOpacity * (isSolidWorld ? 0.12 : 0.25));
    }
    if (planet.atmosphereMesh) {
      const atmoMat = planet.atmosphereMesh.material as THREE.ShaderMaterial;
      atmoMat.uniforms.uOpacity.value = planet.baseAtmosphereOpacity * 0.45;
    }
    return;
  }

  // Apply Solar System Scope auxiliary maps on demand when Real Map is active
  if (wantsRealAlbedo && albedoManager) {
    if (planet.data.id === 'saturn' && planet.ringMesh) {
      const sscRing = albedoManager.getSscAuxiliaryTexture('saturnRing', onPhotographicReady);
      const targetRingTex = sscRing ?? planet.proceduralRingMap;
      if (targetRingTex) {
        const ringMat = planet.ringMesh.material as THREE.MeshStandardMaterial;
        if (ringMat.map !== targetRingTex) {
          ringMat.map = targetRingTex;
          ringMat.needsUpdate = true;
        }
        if (planet.ringShadowMapUniform) {
          planet.ringShadowMapUniform.value = targetRingTex;
        }
      }
    }

    if (planet.data.id === 'earth' && !skipEarthExtra && planet.nightLightsMapUniform) {
      const sscNight = albedoManager.getSscAuxiliaryTexture('earthNight', onPhotographicReady);
      planet.nightLightsMapUniform.value = sscNight ?? planet.proceduralNightLightsMap;
    }
  } else {
    restoreProceduralAuxiliaryLayers();
  }

  // Venus cloud-top atmosphere mode (default when Real Map is active and Magellan toggle is off)
  if (wantsRealAlbedo && albedoManager && planet.data.id === 'venus' && !venusShowMagellan) {
    const sscVenusAtmo = albedoManager.getSscAuxiliaryTexture(
      'venusAtmosphere',
      onPhotographicReady
    );
    if (sscVenusAtmo) {
      mat.map = sscVenusAtmo;
      mat.bumpMap = null;
      mat.roughnessMap = null;
      mat.roughness = 0.86;
      mat.metalness = 0.0;
      mat.bumpScale = 0.0;
      mat.needsUpdate = true;

      if (planet.cloudMesh) {
        // Keep cloud shell subtle so the real SSC cloud-top map shines cleanly
        restoreProceduralCloudLayer(0.08);
      }
      if (planet.atmosphereMesh) {
        const atmoMat = planet.atmosphereMesh.material as THREE.ShaderMaterial;
        atmoMat.uniforms.uOpacity.value = planet.baseAtmosphereOpacity * 0.92;
      }
      planet.appliedAlbedoVersion = managerVersion;
      return;
    }
    // If SSC cloud-top texture is missing or still loading, fall through to procedural cloud-covered Venus
    mat.map = planet.trueColorMap;
    mat.bumpMap = planet.proceduralBumpMap;
    mat.roughnessMap = planet.proceduralRoughnessMap;
    mat.roughness = planet.baseRoughness;
    mat.metalness = planet.baseMetalness;
    mat.bumpScale = planet.baseBumpScale;
    mat.needsUpdate = true;
    restoreProceduralCloudLayer(planet.baseCloudOpacity);
    if (planet.atmosphereMesh) {
      const atmoMat = planet.atmosphereMesh.material as THREE.ShaderMaterial;
      atmoMat.uniforms.uOpacity.value = planet.baseAtmosphereOpacity;
    }
    planet.appliedAlbedoVersion = managerVersion;
    return;
  }

  // True-color mode: check whether real-world planetary albedo map is requested and supported
  const albedoBundle =
    wantsRealAlbedo && albedoManager
      ? albedoManager.getBundle(planet.data.id, onPhotographicReady)
      : null;

  if (albedoBundle) {
    const cal = albedoBundle.descriptor.pbrCalibration;
    mat.map = albedoBundle.map;
    mat.bumpMap = albedoBundle.bumpMap;
    mat.roughnessMap = albedoBundle.roughnessMap;
    mat.roughness = 1.0; // roughnessMap encodes calibrated per-pixel roughness (e.g. ocean specular vs land)
    mat.metalness = cal.metalness;
    mat.bumpScale = planet.baseBumpScale * cal.bumpScaleFactor;
    if (planet.isLava) {
      mat.emissiveMap = albedoBundle.map;
      mat.emissiveIntensity = planet.baseEmissiveIntensity;
    }
    if (planet.nightLightsUniform) {
      planet.nightLightsUniform.value = skipEarthExtra ? 0.0 : 1.0;
    }
    mat.needsUpdate = true;

    if (planet.cloudMesh) {
      if (planet.data.id === 'earth') {
        planet.cloudMesh.visible = !skipEarthExtra;
        const sscClouds = !skipEarthExtra && albedoManager
          ? albedoManager.getSscAuxiliaryTexture('earthClouds', onPhotographicReady)
          : null;
        if (sscClouds) {
          // Greyscale SSC cloud map applied as alphaMap on a pure-white cloud shell
          const cloudMat = planet.cloudMesh.material as THREE.MeshStandardMaterial;
          let changed = false;
          if (cloudMat.map !== null) {
            cloudMat.map = null;
            changed = true;
          }
          if (cloudMat.alphaMap !== sscClouds) {
            cloudMat.alphaMap = sscClouds;
            changed = true;
          }
          cloudMat.color.setHex(0xffffff);
          cloudMat.opacity = albedoManager?.hasEarthBlueMarbleLoaded() ? 0.48 : 0.72;
          if (changed) cloudMat.needsUpdate = true;
        } else {
          restoreProceduralCloudLayer(planet.baseCloudOpacity * cal.cloudOpacityFactor);
        }
      } else {
        restoreProceduralCloudLayer(planet.baseCloudOpacity * cal.cloudOpacityFactor);
      }
    }
    if (planet.atmosphereMesh) {
      const atmoMat = planet.atmosphereMesh.material as THREE.ShaderMaterial;
      atmoMat.uniforms.uOpacity.value = planet.baseAtmosphereOpacity * cal.atmosphereOpacityFactor;
    }
    planet.appliedAlbedoVersion = managerVersion;
    return;
  }

  // Procedural true-color material restoration
  mat.map = planet.trueColorMap;
  mat.bumpMap = planet.proceduralBumpMap;
  mat.roughnessMap = planet.proceduralRoughnessMap;
  mat.roughness = planet.baseRoughness;
  mat.metalness = planet.baseMetalness;
  mat.bumpScale = planet.baseBumpScale;
  if (planet.isLava) {
    mat.emissiveMap = planet.trueColorMap;
    mat.emissiveIntensity = planet.baseEmissiveIntensity;
  }
  if (planet.nightLightsUniform) {
    planet.nightLightsUniform.value = skipEarthExtra ? 0.0 : 1.0;
  }
  mat.needsUpdate = true;

  if (planet.cloudMesh) {
    restoreProceduralCloudLayer(planet.baseCloudOpacity);
    if (planet.data.id === 'earth') {
      planet.cloudMesh.visible = !skipEarthExtra;
    }
  }
  if (planet.atmosphereMesh) {
    const atmoMat = planet.atmosphereMesh.material as THREE.ShaderMaterial;
    atmoMat.uniforms.uOpacity.value = planet.baseAtmosphereOpacity;
  }
  planet.appliedAlbedoVersion = -1;
}

/**
 * Backward-compatible helper that switches color mode while preserving the planet's
 * current procedural/albedo material source.
 */
export function applyPlanetSurfaceColorMode(
  planet: BuiltPlanet,
  mode: SurfaceColorMode
): void {
  applyPlanetSurfaceMaterial(planet, mode, planet.appliedMaterialSource, null);
}

/**
 * Switches a major Solar System moon's surface material between procedural textures
 * and mission-calibrated real-world albedo maps (Luna, Io, Europa, Ganymede, Callisto,
 * Titan, Enceladus, Triton).
 */
export function applyMoonSurfaceMaterial(
  moon: BuiltMoon,
  materialSource: SurfaceMaterialSource,
  albedoManager?: PlanetaryAlbedoTextureManager | null,
  onPhotographicReady?: () => void
): void {
  const managerVersion = albedoManager ? albedoManager.getVersion() : -1;
  const wantsRealAlbedo = materialSource === 'albedo-map';

  if (
    moon.appliedMaterialSource === materialSource &&
    (!wantsRealAlbedo || moon.appliedAlbedoVersion === managerVersion)
  ) {
    return;
  }

  moon.appliedMaterialSource = materialSource;
  const mat = moon.mesh.material as THREE.MeshStandardMaterial;

  const albedoBundle =
    wantsRealAlbedo && albedoManager
      ? albedoManager.getBundle(moon.spec.id, onPhotographicReady)
      : null;

  if (albedoBundle) {
    const cal = albedoBundle.descriptor.pbrCalibration;
    mat.map = albedoBundle.map;
    mat.bumpMap = albedoBundle.bumpMap;
    mat.bumpScale = 0.028 * cal.bumpScaleFactor;
    mat.roughnessMap = albedoBundle.roughnessMap;
    mat.roughness = 1.0;
    mat.metalness = cal.metalness;
    mat.needsUpdate = true;
    moon.appliedAlbedoVersion = managerVersion;
    return;
  }

  mat.map = moon.proceduralMap;
  mat.bumpMap = null;
  mat.bumpScale = 0;
  mat.roughnessMap = null;
  mat.roughness = moon.baseRoughness;
  mat.metalness = 0.0;
  mat.needsUpdate = true;
  moon.appliedAlbedoVersion = -1;
}

export function buildOrreryDialGroup(
  system: StarSystemData,
  textures: ProceduralTextureLibrary
): { dialGroup: THREE.Group; hzMesh: THREE.Mesh; hzDiscoveryGroup: THREE.Group } {
  const dialGroup = new THREE.Group();
  const outerR = system.orreryOuterRadius;

  // 1. Calibrated degree/azimuth plate
  const plateGeo = new THREE.CircleGeometry(outerR, 128);
  plateGeo.rotateX(-Math.PI / 2);
  const plateMat = new THREE.MeshBasicMaterial({
    map: textures.getOrreryDialTexture(),
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  applyFlatGuideBehindPlanetsMaterial(plateMat);
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.position.y = -0.05;
  plate.renderOrder = FLAT_GUIDE_RENDER_ORDER - 1;
  dialGroup.add(plate);
  dialGroup.userData.plateMat = plateMat;

  // 2. Brushed Titanium-Brass Outer Bezel Ring
  const bezelGeo = new THREE.TorusGeometry(outerR * 0.962, 0.24, 16, 128);
  bezelGeo.rotateX(Math.PI / 2);
  const bezelMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.35,
  });
  const bezel = new THREE.Mesh(bezelGeo, bezelMat);
  bezel.position.y = -0.05;
  dialGroup.add(bezel);

  // 3. Cardinal Vernier Brackets (0, 90, 180, 270 deg)
  const bracketMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4af37,
    metalness: 0.94,
    roughness: 0.18,
  });
  const bracketGeo = new THREE.BoxGeometry(1.4, 0.36, 0.55);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const bracket = new THREE.Mesh(bracketGeo, bracketMat);
    bracket.position.set(
      Math.cos(angle) * outerR * 0.962,
      -0.02,
      Math.sin(angle) * outerR * 0.962
    );
    bracket.rotation.y = -angle;
    dialGroup.add(bracket);
  }

  // 4. Habitable Zone Annulus (drawn behind planets & moons via stencil + negative renderOrder)
  const [hzIn, hzOut] = system.habitableZoneScene;
  const hzGeo = new THREE.RingGeometry(hzIn, hzOut, 128, 2);
  applyRadialRingUVs(hzGeo, hzIn, hzOut);
  hzGeo.rotateX(-Math.PI / 2);
  const hzMat = new THREE.MeshBasicMaterial({
    map: textures.getHabitableZoneTexture(),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  applyFlatGuideBehindPlanetsMaterial(hzMat);
  const hzMesh = new THREE.Mesh(hzGeo, hzMat);
  hzMesh.position.y = -0.02;
  hzMesh.renderOrder = FLAT_GUIDE_RENDER_ORDER;

  // 5. Discovery Mode Luminous Habitable Zone Boundary Rings
  const hzDiscoveryGroup = new THREE.Group();
  const edgeWidth = Math.max(0.16, (hzOut - hzIn) * 0.022);
  const innerEdgeGeo = new THREE.RingGeometry(hzIn - edgeWidth * 0.5, hzIn + edgeWidth * 0.5, 128);
  innerEdgeGeo.rotateX(-Math.PI / 2);
  const outerEdgeGeo = new THREE.RingGeometry(hzOut - edgeWidth * 0.5, hzOut + edgeWidth * 0.5, 128);
  outerEdgeGeo.rotateX(-Math.PI / 2);

  const hzEdgeMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  applyFlatGuideBehindPlanetsMaterial(hzEdgeMat);
  const innerEdgeMesh = new THREE.Mesh(innerEdgeGeo, hzEdgeMat);
  const outerEdgeMesh = new THREE.Mesh(outerEdgeGeo, hzEdgeMat);
  innerEdgeMesh.position.y = 0.02;
  outerEdgeMesh.position.y = 0.02;
  innerEdgeMesh.renderOrder = FLAT_GUIDE_RENDER_ORDER + 1;
  outerEdgeMesh.renderOrder = FLAT_GUIDE_RENDER_ORDER + 1;
  hzDiscoveryGroup.add(innerEdgeMesh, outerEdgeMesh);
  hzDiscoveryGroup.userData.edgeMat = hzEdgeMat;
  hzDiscoveryGroup.visible = false;

  return { dialGroup, hzMesh, hzDiscoveryGroup };
}

export function buildAsteroidBelt(
  innerR: number,
  outerR: number,
  count: number,
  options?: { smoothMode?: boolean }
): BuiltAsteroidBelt {
  return buildRealisticAsteroidBelt(innerR, outerR, count, options);
}

export function buildStarfield(count = 2600): THREE.InstancedMesh {
  const geo = new THREE.OctahedronGeometry(0.22, 0);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, count);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Spectral tint distribution (O/B blue-white, A white, G warm white, K amber, M soft red)
  const spectralPalette = [
    new THREE.Color('#bfdbfe'),
    new THREE.Color('#e0f2fe'),
    new THREE.Color('#f8fafc'),
    new THREE.Color('#fef3c7'),
    new THREE.Color('#fed7aa'),
  ];

  for (let i = 0; i < count; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    // Slight concentration along galactic band
    const phi =
      i < count * 0.35
        ? Math.PI / 2 + (Math.random() - 0.5) * 0.35
        : Math.acos(2 * v - 1);
    const radius = 280 + Math.random() * 150;

    dummy.position.set(
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta)
    );
    const s = 0.45 + Math.pow(Math.random(), 2.5) * 2.1;
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    const baseCol = spectralPalette[Math.floor(Math.random() * spectralPalette.length)];
    // Give ~14% brightest stars subtle HDR lift so selective Bloom scatters luminous halos around bright stars
    const brightness =
      Math.random() < 0.14 ? 1.08 + Math.random() * 0.36 : 0.38 + Math.random() * 0.5;
    color.copy(baseCol).multiplyScalar(brightness);
    mesh.setColorAt(i, color);
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export const PARALLAX_SKY_RADIUS = 195;
export const PARALLAX_VISUAL_GAIN = 0.28;
export const PARALLAX_ELLIPSE_SEGMENTS = 48;

export interface BuiltParallaxBenchmark {
  spec: ParallaxStarSpec;
  baseDir: THREE.Vector3;
  anchorPos: THREE.Vector3;
  apparentPos: THREE.Vector3;
  anchorMarker: THREE.Mesh;
  apparentMarker: THREE.Mesh;
  apparentHalo: THREE.Sprite;
  spectralClassRing: THREE.Mesh;
  displacementLine: THREE.Line;
  ellipseLoop: THREE.LineLoop;
}

export interface BuiltParallaxOverlay {
  root: THREE.Group;
  benchmarks: BuiltParallaxBenchmark[];
  baselineLine: THREE.Line;
  fieldPoints: THREE.Points;
  fieldBaseDirs: Float32Array;
  fieldRadii: Float32Array;
  fieldDistancesPc: Float32Array;
  fieldCount: number;
}

export function buildParallaxOverlayGroup(
  textures: ProceduralTextureLibrary
): BuiltParallaxOverlay {
  const root = new THREE.Group();
  root.name = 'parallax-overlay';
  root.visible = false;

  const benchmarks: BuiltParallaxBenchmark[] = PARALLAX_BENCHMARK_STARS.map((spec) => {
    const az = THREE.MathUtils.degToRad(spec.azDeg);
    const el = THREE.MathUtils.degToRad(spec.elDeg);
    const baseDir = new THREE.Vector3(
      Math.cos(el) * Math.cos(az),
      Math.sin(el),
      Math.cos(el) * Math.sin(az)
    ).normalize();

    const anchorPos = baseDir.clone().multiplyScalar(PARALLAX_SKY_RADIUS);
    const apparentPos = anchorPos.clone();

    // True heliocentric reference crosshair ring
    const anchorGeo = new THREE.RingGeometry(0.95, 1.35, 16);
    const anchorMat = new THREE.MeshBasicMaterial({
      color: 0x64748b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const anchorMarker = new THREE.Mesh(anchorGeo, anchorMat);
    anchorMarker.position.copy(anchorPos);
    anchorMarker.lookAt(0, 0, 0);
    root.add(anchorMarker);

    // Apparent displaced star marker
    const appGeo = new THREE.SphereGeometry(1.15, 14, 12);
    const appMat = new THREE.MeshBasicMaterial({
      color: spec.color,
    });
    const apparentMarker = new THREE.Mesh(appGeo, appMat);
    apparentMarker.position.copy(apparentPos);
    root.add(apparentMarker);

    // Soft glow halo on apparent displaced star
    const haloMat = new THREE.SpriteMaterial({
      map: textures.getGlowTexture(),
      color: spec.color,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const apparentHalo = new THREE.Sprite(haloMat);
    apparentHalo.position.copy(apparentPos);
    apparentHalo.scale.set(9.5, 9.5, 1);
    root.add(apparentHalo);

    // Color-coded spectral classification halo ring (visible when Show Spectral Classes is active)
    const spectralInfo = resolveSpectralClassification(spec.spectral);
    const specRingGeo = new THREE.RingGeometry(2.55, 3.25, 28);
    const specRingMat = new THREE.MeshBasicMaterial({
      color: spectralInfo.spec.colorHex,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const spectralClassRing = new THREE.Mesh(specRingGeo, specRingMat);
    spectralClassRing.position.copy(apparentPos);
    spectralClassRing.lookAt(0, 0, 0);
    spectralClassRing.visible = false;
    root.add(spectralClassRing);

    // Displacement vector line (true anchor -> apparent position)
    const dispGeo = new THREE.BufferGeometry();
    const dispArr = new Float32Array([
      anchorPos.x,
      anchorPos.y,
      anchorPos.z,
      apparentPos.x,
      apparentPos.y,
      apparentPos.z,
    ]);
    dispGeo.setAttribute('position', new THREE.BufferAttribute(dispArr, 3));
    const displacementLine = new THREE.Line(
      dispGeo,
      new THREE.LineBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    displacementLine.frustumCulled = false;
    root.add(displacementLine);

    // Annual parallactic ellipse path on the celestial sphere
    const ellipseGeo = new THREE.BufferGeometry();
    const ellipseArr = new Float32Array(PARALLAX_ELLIPSE_SEGMENTS * 3);
    ellipseGeo.setAttribute('position', new THREE.BufferAttribute(ellipseArr, 3));
    const ellipseLoop = new THREE.LineLoop(
      ellipseGeo,
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    ellipseLoop.frustumCulled = false;
    root.add(ellipseLoop);

    return {
      spec,
      baseDir,
      anchorPos,
      apparentPos,
      anchorMarker,
      apparentMarker,
      apparentHalo,
      spectralClassRing,
      displacementLine,
      ellipseLoop,
    };
  });

  // Observer orbital baseline chord from primary star to observer body
  const baselineGeo = new THREE.BufferGeometry();
  baselineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const baselineLine = new THREE.Line(
    baselineGeo,
    new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    })
  );
  baselineLine.frustumCulled = false;
  root.add(baselineLine);

  // Depth-layered foreground parallax starfield (160 stars at 2.2 - 38 pc)
  const fieldCount = 160;
  const fieldBaseDirs = new Float32Array(fieldCount * 3);
  const fieldRadii = new Float32Array(fieldCount);
  const fieldDistancesPc = new Float32Array(fieldCount);
  const fieldPositions = new Float32Array(fieldCount * 3);
  const fieldColors = new Float32Array(fieldCount * 3);

  const starPalette = [
    new THREE.Color('#bae6fd'),
    new THREE.Color('#f8fafc'),
    new THREE.Color('#fef3c7'),
    new THREE.Color('#fed7aa'),
    new THREE.Color('#fca5a5'),
  ];

  for (let i = 0; i < fieldCount; i++) {
    // Deterministic Fibonacci-like sphere + seeded offset so layout is clean and balanced
    const t = (i + 0.5) / fieldCount;
    const phi = Math.acos(1 - 2 * t);
    const theta = i * 2.399963229728653; // Golden angle
    const dx = Math.sin(phi) * Math.cos(theta);
    const dy = Math.cos(phi);
    const dz = Math.sin(phi) * Math.sin(theta);

    const r = 205 + ((i * 37) % 35);
    const distPc = 2.2 + Math.pow(((i * 19) % 100) / 100, 1.4) * 34;

    fieldBaseDirs[i * 3] = dx;
    fieldBaseDirs[i * 3 + 1] = dy;
    fieldBaseDirs[i * 3 + 2] = dz;
    fieldRadii[i] = r;
    fieldDistancesPc[i] = distPc;

    fieldPositions[i * 3] = dx * r;
    fieldPositions[i * 3 + 1] = dy * r;
    fieldPositions[i * 3 + 2] = dz * r;

    const col = starPalette[i % starPalette.length];
    const bright = 0.55 + (1 - Math.min(1, distPc / 38)) * 0.45;
    fieldColors[i * 3] = col.r * bright;
    fieldColors[i * 3 + 1] = col.g * bright;
    fieldColors[i * 3 + 2] = col.b * bright;
  }

  const fieldGeo = new THREE.BufferGeometry();
  const fieldPosAttr = new THREE.BufferAttribute(fieldPositions, 3);
  fieldPosAttr.setUsage(THREE.DynamicDrawUsage);
  fieldGeo.setAttribute('position', fieldPosAttr);
  fieldGeo.setAttribute('color', new THREE.BufferAttribute(fieldColors, 3));

  const fieldMat = new THREE.PointsMaterial({
    size: 2.3,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const fieldPoints = new THREE.Points(fieldGeo, fieldMat);
  fieldPoints.frustumCulled = false;
  root.add(fieldPoints);

  return {
    root,
    benchmarks,
    baselineLine,
    fieldPoints,
    fieldBaseDirs,
    fieldRadii,
    fieldDistancesPc,
    fieldCount,
  };
}

export type LagrangePointId = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export interface LagrangePointMeta {
  id: LagrangePointId;
  stable: boolean;
  color: string;
  title: string;
}

export const LAGRANGE_POINT_META: LagrangePointMeta[] = [
  {
    id: 'L1',
    stable: false,
    color: '#fbbf24',
    title: 'L1 · Inner collinear saddle point (solar observatory equilibrium)',
  },
  {
    id: 'L2',
    stable: false,
    color: '#fbbf24',
    title: 'L2 · Outer collinear saddle point (anti-stellar observatory equilibrium)',
  },
  {
    id: 'L3',
    stable: false,
    color: '#fb923c',
    title: 'L3 · Anti-orbital collinear saddle point (180° opposite planet)',
  },
  {
    id: 'L4',
    stable: true,
    color: '#34d399',
    title: 'L4 · +60° Leading Trojan point (gravitationally stable well)',
  },
  {
    id: 'L5',
    stable: true,
    color: '#34d399',
    title: 'L5 · −60° Trailing Trojan point (gravitationally stable well)',
  },
];

export interface BuiltLagrangePoint {
  meta: LagrangePointMeta;
  group: THREE.Group;
  ring: THREE.Mesh;
  core: THREE.Mesh;
  halo: THREE.Sprite;
  labelSprite?: THREE.Sprite;
  position: THREE.Vector3;
}

export interface BuiltLagrangeOverlay {
  root: THREE.Group;
  points: BuiltLagrangePoint[];
  collinearLine: THREE.Line;
  triangleSegments: THREE.LineSegments;
}

function buildLagrangeBillboardTexture(
  id: 'L4' | 'L5',
  angleLabel: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Rounded dark instrument plate
  const padX = 12;
  const padY = 14;
  const w = canvas.width - padX * 2;
  const h = canvas.height - padY * 2;
  const r = 24;

  ctx.beginPath();
  ctx.moveTo(padX + r, padY);
  ctx.lineTo(padX + w - r, padY);
  ctx.quadraticCurveTo(padX + w, padY, padX + w, padY + r);
  ctx.lineTo(padX + w, padY + h - r);
  ctx.quadraticCurveTo(padX + w, padY + h, padX + w - r, padY + h);
  ctx.lineTo(padX + r, padY + h);
  ctx.quadraticCurveTo(padX, padY + h, padX, padY + h - r);
  ctx.lineTo(padX, padY + r);
  ctx.quadraticCurveTo(padX, padY, padX + r, padY);
  ctx.closePath();

  ctx.fillStyle = 'rgba(7, 11, 20, 0.92)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.78)';
  ctx.stroke();

  // Emerald stability indicator dot
  ctx.beginPath();
  ctx.arc(48, canvas.height / 2, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#34d399';
  ctx.fill();

  // Primary label (e.g. L4 · +60°)
  ctx.fillStyle = '#ecfdf5';
  ctx.font = '700 42px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(`${id} · ${angleLabel}`, 74, canvas.height / 2 + 1);

  // Right-aligned Trojan tag
  ctx.fillStyle = '#34d399';
  ctx.font = '600 28px "Inter", system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('TROJAN', canvas.width - 34, canvas.height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function buildLagrangeOverlayGroup(
  textures: ProceduralTextureLibrary
): BuiltLagrangeOverlay {
  const root = new THREE.Group();
  root.name = 'lagrange-overlay';
  root.visible = false;

  const points: BuiltLagrangePoint[] = LAGRANGE_POINT_META.map((meta) => {
    const group = new THREE.Group();

    const ringGeo = meta.stable
      ? new THREE.RingGeometry(0.55, 0.78, 24)
      : new THREE.RingGeometry(0.52, 0.76, 4);
    const ringMat = new THREE.MeshBasicMaterial({
      color: meta.color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    if (!meta.stable) {
      ring.rotation.z = Math.PI / 4;
    }
    group.add(ring);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      new THREE.MeshBasicMaterial({ color: meta.color })
    );
    group.add(core);

    const haloMat = new THREE.SpriteMaterial({
      map: textures.getGlowTexture(),
      color: meta.color,
      transparent: true,
      opacity: meta.stable ? 0.58 : 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(3.2, 3.2, 1);
    group.add(halo);

    root.add(group);

    let labelSprite: THREE.Sprite | undefined;
    if (meta.id === 'L4' || meta.id === 'L5') {
      const tex = buildLagrangeBillboardTexture(
        meta.id,
        meta.id === 'L4' ? '+60°' : '−60°'
      );
      const labelMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      labelSprite = new THREE.Sprite(labelMat);
      labelSprite.center.set(0.5, -0.4);
      labelSprite.renderOrder = 12;
      root.add(labelSprite);
    }

    return {
      meta,
      group,
      ring,
      core,
      halo,
      labelSprite,
      position: new THREE.Vector3(),
    };
  });

  // Collinear syzygy axis: L3 -> Star -> L1 -> Planet -> L2 (5 points)
  const collinearGeo = new THREE.BufferGeometry();
  const collinearPos = new THREE.BufferAttribute(new Float32Array(5 * 3), 3);
  collinearPos.setUsage(THREE.DynamicDrawUsage);
  collinearGeo.setAttribute('position', collinearPos);
  const collinearLine = new THREE.Line(
    collinearGeo,
    new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
  );
  collinearLine.frustumCulled = false;
  root.add(collinearLine);

  // Equilateral Trojan triangles: Star->L4, L4->Planet, Star->L5, L5->Planet (4 segments = 8 vertices)
  const triGeo = new THREE.BufferGeometry();
  const triPos = new THREE.BufferAttribute(new Float32Array(8 * 3), 3);
  triPos.setUsage(THREE.DynamicDrawUsage);
  triGeo.setAttribute('position', triPos);
  const triangleSegments = new THREE.LineSegments(
    triGeo,
    new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  triangleSegments.frustumCulled = false;
  root.add(triangleSegments);

  return {
    root,
    points,
    collinearLine,
    triangleSegments,
  };
}

export interface BuiltHeliosphereBoundary {
  root: THREE.Group;
  heliopauseRadius: number;
  terminationShockRadius: number;
  heliopauseShell: THREE.Mesh;
  terminationShockShell: THREE.Mesh;
}

/**
 * Builds a faint dual-shell spherical boundary representing a star system's
 * inner Termination Shock and outer Heliopause (astropause) in the 3D orrery.
 */
export function buildHeliosphereBoundaryGroup(
  system: StarSystemData
): BuiltHeliosphereBoundary {
  const root = new THREE.Group();
  root.name = `heliosphere-${system.id}`;
  root.visible = false;

  const { terminationShockScene: tsR, heliopauseScene: hpR } = system.heliosphere;

  const createFresnelShellMaterial = (hexColor: number, maxOpacity: number, power: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uMaxOpacity: { value: maxOpacity },
        uPower: { value: power },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uMaxOpacity;
        uniform float uPower;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndotv = abs(dot(normalize(vNormal), normalize(vViewDir)));
          float rim = pow(1.0 - clamp(ndotv, 0.0, 1.0), uPower);
          float alpha = rim * uMaxOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

  // 1. Outer Heliopause spherical Fresnel shell
  const heliopauseShell = new THREE.Mesh(
    new THREE.SphereGeometry(hpR, 48, 36),
    createFresnelShellMaterial(0x38bdf8, 0.24, 3.1)
  );
  heliopauseShell.renderOrder = 2;
  root.add(heliopauseShell);

  // 2. Subtle great-circle equatorial and meridian rings on Heliopause for 3D spherical clarity
  const ringSegments = 128;
  const makeCircleLoop = (
    radius: number,
    plane: 'xz' | 'xy' | 'yz',
    colorHex: number,
    opacity: number,
    dashed = false
  ) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < ringSegments; i++) {
      const a = (i / ringSegments) * Math.PI * 2;
      const c = Math.cos(a) * radius;
      const s = Math.sin(a) * radius;
      if (plane === 'xz') pts.push(new THREE.Vector3(c, 0, s));
      else if (plane === 'xy') pts.push(new THREE.Vector3(c, s, 0));
      else pts.push(new THREE.Vector3(0, s, c));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = dashed
      ? new THREE.LineDashedMaterial({
          color: colorHex,
          transparent: true,
          opacity,
          dashSize: Math.max(1.4, radius * 0.032),
          gapSize: Math.max(1.2, radius * 0.026),
          depthWrite: false,
        })
      : new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity,
          depthWrite: false,
        });
    const loop = new THREE.LineLoop(geo, mat);
    if (dashed) {
      loop.computeLineDistances();
    }
    return loop;
  };

  root.add(makeCircleLoop(hpR, 'xz', 0x38bdf8, 0.22));
  root.add(makeCircleLoop(hpR, 'xy', 0x818cf8, 0.1));
  root.add(makeCircleLoop(hpR, 'yz', 0x818cf8, 0.1));

  // 3. Inner Termination Shock spherical Fresnel shell & dashed ecliptic ring
  const terminationShockShell = new THREE.Mesh(
    new THREE.SphereGeometry(tsR, 40, 28),
    createFresnelShellMaterial(0x2dd4bf, 0.14, 3.4)
  );
  terminationShockShell.renderOrder = 1;
  root.add(terminationShockShell);

  root.add(makeCircleLoop(tsR, 'xz', 0x2dd4bf, 0.26, true));
  root.add(makeCircleLoop(tsR, 'xy', 0x2dd4bf, 0.07, true));

  return {
    root,
    heliopauseRadius: hpR,
    terminationShockRadius: tsR,
    heliopauseShell,
    terminationShockShell,
  };
}

export interface HillStabilityHeatmapParams {
  enabled: boolean;
  timeSec: number;
  bodyRadiusNorm: number;
  rocheLimitToHillRatio: number;
  rocheToHillRatio: number;
  soiToHillRatio: number;
  stabilityIntegrityPct: number;
  starDirX: number;
  starDirY: number;
  starDirZ: number;
  reducedMotion: boolean;
  intensity?: number;
}

export interface BuiltHillStabilityHeatmapDisc {
  mesh: THREE.Mesh;
  update: (params: HillStabilityHeatmapParams) => void;
}

export interface BuiltHillSphereOverlay {
  root: THREE.Group;
  shell: THREE.Mesh;
  soiRing: THREE.LineLoop;
  rocheGroup: THREE.Group;
  stabilityDisc: BuiltHillStabilityHeatmapDisc;
  updateRatios: (
    soiToHillRatio: number,
    rocheToHillRatio: number,
    starWorldX: number,
    starWorldY: number,
    starWorldZ: number
  ) => void;
  updateHeatmap: (params: HillStabilityHeatmapParams) => void;
}

const HILL_HEATMAP_VERTEX_SHADER = `
  varying vec2 vLocalXZ;
  void main() {
    vLocalXZ = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HILL_HEATMAP_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uBodyRadiusNorm;
  uniform float uRocheLimitRatio;
  uniform float uRocheOuterNorm;
  uniform float uSoiNorm;
  uniform float uIntegrity;
  uniform float uReducedMotion;
  uniform vec3 uStarDir;
  uniform float uIntensity;

  varying vec2 vLocalXZ;

  void main() {
    float r = length(vLocalXZ);
    float innerEdge = clamp(uBodyRadiusNorm, 0.12, 0.62);
    if (r > 1.0 || r < innerEdge * 0.94) discard;

    vec2 dirXZ = r > 1e-4 ? vLocalXZ / r : vec2(0.0, 1.0);
    vec2 starXZ = length(uStarDir.xz) > 1e-4 ? normalize(uStarDir.xz) : vec2(0.0, 1.0);
    float starAlign = abs(dot(dirXZ, starXZ));
    float tidalStress = pow(starAlign, 2.2);

    float span = max(0.22, 1.0 - innerEdge);
    float u = clamp((r - innerEdge) / span, 0.0, 1.0);

    // Physical fluid Roche limit normalized inside free Hill space, amplified when Hill sphere is pinched
    float physRocheU = clamp((uRocheLimitRatio - innerEdge) / span, 0.16, 0.72);
    float pinchBoost = (1.0 - clamp(uIntegrity, 0.04, 0.96)) * 0.24;
    float rocheInnerU = clamp(max(0.22 + pinchBoost, physRocheU), 0.22, 0.68);
    float rocheOuterU = clamp(
      uRocheOuterNorm - 0.14 * tidalStress - 0.10 * (1.0 - uIntegrity),
      rocheInnerU + 0.14,
      0.94
    );

    // Gravitational stability field: drops near inner fluid Roche limit and outer L1/L2 Roche separatrix
    float innerSafe = smoothstep(0.0, rocheInnerU + 0.14, u);
    float outerSafe = 1.0 - smoothstep(rocheOuterU - 0.16, 0.99, u);
    float stab = clamp(
      innerSafe * outerSafe * (0.76 + 0.24 * uIntegrity) * (1.0 - 0.24 * tidalStress * u),
      0.0,
      1.0
    );

    // Subtle concentric pulse focused on unstable regions approaching the Roche limit
    float dangerMask = 1.0 - smoothstep(0.08, 0.56, stab);
    float motionMul = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
    float pulseWave = 0.5 + 0.5 * sin(uTime * 3.4 - u * 13.0);
    float pulseBoost = mix(1.0, 0.74 + 0.50 * pulseWave, dangerMask * motionMul);

    vec3 deepBlue = vec3(0.11, 0.34, 0.92);
    vec3 coolCyan = vec3(0.16, 0.70, 0.98);
    vec3 warmAmber = vec3(0.98, 0.60, 0.14);
    vec3 pulsedRed = vec3(0.98, 0.18, 0.22);
    vec3 crimsonGlow = vec3(1.0, 0.34, 0.26);

    vec3 stableCol = mix(coolCyan, deepBlue, smoothstep(0.54, 0.96, stab));
    vec3 midCol = mix(warmAmber, coolCyan, smoothstep(0.26, 0.54, stab));
    vec3 dangerCol = mix(pulsedRed, warmAmber, smoothstep(0.0, 0.26, stab));

    vec3 col = stab >= 0.54
      ? stableCol
      : (stab >= 0.26 ? midCol : dangerCol);

    col = mix(col, crimsonGlow, clamp(dangerMask * pulseWave * motionMul * 0.45, 0.0, 0.45));

    // Crisp anti-aliased radial iso-stability contours + Roche limit & SOI boundary markers
    float ringCoord = u * 7.0;
    float ringDist = abs(fract(ringCoord - 0.5) - 0.5);
    float fw = max(fwidth(ringCoord), 0.015);
    float contourLine = 1.0 - smoothstep(fw * 0.4, fw * 1.6, ringDist);

    float rocheArg = (u - rocheInnerU) / 0.032;
    float outerSepArg = (u - rocheOuterU) / 0.036;
    float soiArg = (r - clamp(uSoiNorm, innerEdge + 0.05, 0.96)) / 0.018;
    float rocheRing = exp(-(rocheArg * rocheArg));
    float outerSepRing = exp(-(outerSepArg * outerSepArg));
    float soiRingMarker = exp(-(soiArg * soiArg));

    col = mix(col, vec3(1.0, 0.42, 0.36), clamp(rocheRing * 0.85, 0.0, 0.85));
    col = mix(col, vec3(0.42, 0.88, 1.0), clamp(soiRingMarker * 0.55, 0.0, 0.55));

    float bodyMask = smoothstep(innerEdge * 0.94, innerEdge * 1.04, r);
    float rimFade = 1.0 - smoothstep(0.91, 1.0, r);

    float baseAlpha = 0.20 + 0.24 * dangerMask + 0.08 * stab;
    float accentAlpha =
      contourLine * 0.14 +
      rocheRing * 0.38 * pulseBoost +
      outerSepRing * 0.22 * (0.45 + 0.55 * tidalStress) * pulseBoost +
      soiRingMarker * 0.14;

    float finalAlpha = clamp((baseAlpha * pulseBoost + accentAlpha) * bodyMask * rimFade * uIntensity, 0.0, 0.88);
    gl_FragColor = vec4(col, finalAlpha);
  }
`;

/**
 * Builds a reusable unit-radius equatorial Hill Sphere gravitational stability heatmap disc.
 */
export function buildHillStabilityHeatmapDisc(): BuiltHillStabilityHeatmapDisc {
  const geo = new THREE.CircleGeometry(1, 96);
  geo.rotateX(-Math.PI / 2);

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uBodyRadiusNorm: { value: 0.35 },
    uRocheLimitRatio: { value: 0.12 },
    uRocheOuterNorm: { value: 0.72 },
    uSoiNorm: { value: 0.65 },
    uIntegrity: { value: 0.65 },
    uReducedMotion: { value: 0 },
    uStarDir: { value: new THREE.Vector3(0, 0, 1) },
    uIntensity: { value: 1.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: HILL_HEATMAP_VERTEX_SHADER,
    fragmentShader: HILL_HEATMAP_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.visible = false;

  return {
    mesh,
    update: (params) => {
      mesh.visible = params.enabled;
      if (!params.enabled) return;
      uniforms.uTime.value = params.timeSec;
      uniforms.uBodyRadiusNorm.value = Math.max(0.12, Math.min(0.62, params.bodyRadiusNorm));
      uniforms.uRocheLimitRatio.value = Math.max(0.01, Math.min(0.92, params.rocheLimitToHillRatio));
      uniforms.uRocheOuterNorm.value = Math.max(0.28, Math.min(0.94, params.rocheToHillRatio));
      uniforms.uSoiNorm.value = Math.max(0.18, Math.min(0.96, params.soiToHillRatio));
      uniforms.uIntegrity.value = Math.max(0.04, Math.min(0.96, params.stabilityIntegrityPct / 100));
      uniforms.uReducedMotion.value = params.reducedMotion ? 1.0 : 0.0;
      (uniforms.uStarDir.value as THREE.Vector3).set(
        params.starDirX,
        params.starDirY,
        params.starDirZ
      );
      uniforms.uIntensity.value = params.intensity ?? 1.0;
    },
  };
}

/**
 * Computes the visual Hill Sphere radius in scene units around a planet so it
 * clears the planet globe, rings, and host star while scaling smoothly by mass ratio mu.
 */
export function computeVisualHillRadius(
  planet: CelestialBodyData,
  starMassSolar: number,
  rScene: number,
  starVisR: number
): number {
  const starMassEarth = Math.max(1, starMassSolar * 332946);
  const mu = planet.massEarth / (starMassEarth + planet.massEarth);
  const rHill = Math.cbrt(mu / 3);
  const scaledHill = Math.max(rHill, 0.14 * Math.pow(Math.max(1e-7, mu) / 3e-6, 0.22));
  const minClearance = planet.rings
    ? planet.visualRadius * Math.max(2.15, planet.rings.outerScale * 1.18)
    : planet.visualRadius * 2.15;
  const maxVisualCap = planet.rings
    ? planet.visualRadius * Math.max(3.15, planet.rings.outerScale * 1.32)
    : planet.visualRadius * 3.15;
  const maxStarClearance = Math.max(minClearance * 0.9, rScene - starVisR * 1.45);
  return Math.min(
    maxStarClearance,
    Math.max(minClearance, Math.min(maxVisualCap, rScene * Math.min(0.28, scaledHill)))
  );
}

/**
 * Builds a unit-radius Hill Sphere boundary with concentric Sphere of Influence (SOI) ring,
 * starward Eggleton Roche lobe equipotential contour, and toggleable Stability Heatmap shader.
 */
export function buildHillSphereOverlayGroup(
  variant: 'focused' | 'hover' = 'focused'
): BuiltHillSphereOverlay {
  const root = new THREE.Group();
  root.name = variant === 'hover' ? 'hill-sphere-hover-overlay' : 'hill-sphere-overlay';
  root.visible = false;

  const isHover = variant === 'hover';
  const shellColor = isHover ? 0x22d3ee : 0x818cf8;
  const rimColor = isHover ? 0x67e8f9 : 0x38bdf8;

  const shellUniforms: Record<string, THREE.IUniform> = {
    uColor: { value: new THREE.Color(shellColor) },
    uRimColor: { value: new THREE.Color(rimColor) },
    uHeatmapEnabled: { value: 0.0 },
    uTime: { value: 0.0 },
    uIntegrity: { value: 0.65 },
    uReducedMotion: { value: 0.0 },
    uStarDir: { value: new THREE.Vector3(0, 0, 1) },
  };

  const shellMat = new THREE.ShaderMaterial({
    uniforms: shellUniforms,
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uHeatmapEnabled;
      uniform float uTime;
      uniform float uIntegrity;
      uniform float uReducedMotion;
      uniform vec3 uStarDir;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float ndotv = abs(dot(normalize(vNormal), normalize(vViewDir)));
        float rim = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.4);
        if (uHeatmapEnabled < 0.5) {
          float alpha = ${isHover ? '0.045 + rim * 0.30' : '0.03 + rim * 0.25'};
          vec3 col = mix(uColor, uRimColor, rim);
          gl_FragColor = vec4(col, alpha);
          return;
        }

        vec3 nPos = normalize(vLocalPos);
        vec3 sDir = length(uStarDir) > 1e-4 ? normalize(uStarDir) : vec3(0.0, 0.0, 1.0);
        float tidalAlign = abs(dot(nPos, sDir));
        float tidalCone = smoothstep(0.45, 0.96, tidalAlign);
        float pinch = (1.0 - clamp(uIntegrity, 0.04, 0.96)) * 0.35;
        float heat = clamp(tidalCone * 0.78 + pinch, 0.0, 1.0);

        float motionMul = 1.0 - clamp(uReducedMotion, 0.0, 1.0);
        float pulse = mix(1.0, 0.78 + 0.30 * sin(uTime * 3.2 - tidalAlign * 5.0), heat * motionMul);

        vec3 blueCore = vec3(0.14, 0.45, 0.96);
        vec3 cyanRim = vec3(0.22, 0.76, 0.98);
        vec3 amberMid = vec3(0.98, 0.58, 0.16);
        vec3 redZone = vec3(0.98, 0.20, 0.24);

        vec3 coolCol = mix(blueCore, cyanRim, rim);
        vec3 warmCol = mix(amberMid, redZone, smoothstep(0.45, 0.95, heat));
        vec3 col = mix(coolCol, warmCol, heat);

        float alpha = (${isHover ? '0.055 + rim * 0.34' : '0.04 + rim * 0.28'}) * pulse;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.65));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), shellMat);
  shell.renderOrder = 3;
  root.add(shell);

  const stabilityDisc = buildHillStabilityHeatmapDisc();
  root.add(stabilityDisc.mesh);

  const ringSegs = 72;
  const makeUnitRing = (
    plane: 'xz' | 'xy' | 'yz',
    colorHex: number,
    opacity: number,
    dashed = false
  ) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      if (plane === 'xz') pts.push(new THREE.Vector3(c, 0, s));
      else if (plane === 'xy') pts.push(new THREE.Vector3(c, s, 0));
      else pts.push(new THREE.Vector3(0, s, c));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = dashed
      ? new THREE.LineDashedMaterial({
          color: colorHex,
          transparent: true,
          opacity,
          dashSize: 0.09,
          gapSize: 0.07,
          depthWrite: false,
        })
      : new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity,
          depthWrite: false,
        });
    const loop = new THREE.LineLoop(geo, mat);
    if (dashed) {
      loop.computeLineDistances();
    }
    return loop;
  };

  root.add(makeUnitRing('xz', isHover ? 0x22d3ee : 0x60a5fa, isHover ? 0.56 : 0.34));
  root.add(makeUnitRing('xy', isHover ? 0x67e8f9 : 0x818cf8, isHover ? 0.2 : 0.14, true));
  root.add(makeUnitRing('yz', isHover ? 0x67e8f9 : 0x818cf8, isHover ? 0.2 : 0.14, true));

  // Inner Laplace Sphere of Influence (SOI) dashed ring (scaled dynamically by R_SOI / R_Hill)
  const soiRing = makeUnitRing('xz', isHover ? 0x34d399 : 0x38bdf8, isHover ? 0.72 : 0.45, true);
  soiRing.renderOrder = 4;
  root.add(soiRing);

  // Eggleton Roche Lobe teardrop contour oriented starward (+Z points at primary via lookAt)
  const rocheGroup = new THREE.Group();
  const rochePts: THREE.Vector3[] = [];
  const rocheSegs = 80;
  for (let i = 0; i < rocheSegs; i++) {
    const t = (i / rocheSegs) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    // Starward L1 neck at z = +1.0, anti-stellar lobe at z = -0.84, transverse waist ~0.68
    const z = 0.92 * c + 0.08 * (2 * c * c - 1);
    const x = 0.68 * s * (1 - 0.54 * Math.pow(Math.max(0, c), 2));
    rochePts.push(new THREE.Vector3(x, 0, z));
  }
  const rocheLoop = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(rochePts),
    new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: isHover ? 0.82 : 0.52,
      depthWrite: false,
    })
  );
  rocheLoop.renderOrder = 4;
  rocheGroup.add(rocheLoop);

  // Subtle L1 saddle point diamond marker on starward cusp
  const l1Marker = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.032, 0),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: isHover ? 0.9 : 0.65,
    })
  );
  l1Marker.position.set(0, 0, 1.0);
  rocheGroup.add(l1Marker);

  root.add(rocheGroup);

  return {
    root,
    shell,
    soiRing,
    rocheGroup,
    stabilityDisc,
    updateRatios: (soiToHillRatio, rocheToHillRatio, starWorldX, starWorldY, starWorldZ) => {
      soiRing.scale.setScalar(Math.max(0.16, Math.min(0.98, soiToHillRatio)));
      const rocheScale = Math.max(0.45, Math.min(1.12, rocheToHillRatio / 0.707));
      rocheGroup.scale.set(rocheScale, rocheScale, 1.0);
      rocheGroup.lookAt(starWorldX, starWorldY, starWorldZ);
    },
    updateHeatmap: (params) => {
      shellUniforms.uHeatmapEnabled.value = params.enabled ? 1.0 : 0.0;
      if (params.enabled) {
        shellUniforms.uTime.value = params.timeSec;
        shellUniforms.uIntegrity.value = Math.max(
          0.04,
          Math.min(0.96, params.stabilityIntegrityPct / 100)
        );
        shellUniforms.uReducedMotion.value = params.reducedMotion ? 1.0 : 0.0;
        (shellUniforms.uStarDir.value as THREE.Vector3).set(
          params.starDirX,
          params.starDirY,
          params.starDirZ
        );
      }
      stabilityDisc.update({
        ...params,
        intensity: params.intensity ?? (isHover ? 1.0 : 0.92),
      });
    },
  };
}

export interface BuiltVelocityVectorOverlay {
  root: THREE.Group;
  forwardLine: THREE.Line;
  arrowHead: THREE.Mesh;
  trailingLines: THREE.Line[];
  accelArrowHead: THREE.Mesh;
  update: (params: {
    visible: boolean;
    posX: number;
    posY: number;
    posZ: number;
    dirX: number;
    dirY: number;
    dirZ: number;
    bodyRadius: number;
    velocityKmS: number;
    tipWorldOut?: THREE.Vector3;
    /** Optional focused body ID so switching focus snaps cleanly without stale swing */
    bodyId?: string;
    /** Optional frame delta in seconds for smooth exponential interpolation */
    dt?: number;
    /** Optional elapsed animation time in seconds for pulsing glow shaders */
    elapsedSec?: number;
    /** Optional reduced motion preference (calms pulsing and snaps interpolation) */
    reducedMotion?: boolean;
    /** Optional host star mass (solar masses) for gravitational acceleration scaling */
    starMassSolar?: number;
    /** Optional orbital distance in AU for gravitational acceleration scaling */
    distanceAU?: number;
  }) => void;
  dispose: () => void;
}

const _velPlusZ = new THREE.Vector3(0, 0, 1);
const _velDirScratch = new THREE.Vector3();
const _accelDirScratch = new THREE.Vector3();
const _arcPointScratch = new THREE.Vector3();
const _velQuatScratch = new THREE.Quaternion();
const _accelQuatScratch = new THREE.Quaternion();
const _velDampOut = { x: 0, y: 0, z: 1 };
const _accelDampOut = { x: -1, y: 0, z: 0 };

/**
 * Builds a 3D gravitational velocity & centripetal acceleration vector indicator
 * for the currently focused planetary body:
 * 1. Smoothly interpolated tangential orbital velocity vector (C-infinity smooth pulsing shaft + Fresnel arrowhead + additive halo + GPU helical particle flow + trailing slipstreams)
 * 2. Smoothly interpolated radial gravitational acceleration arrow pointing toward the host star (warm amber-gold pulsing shaft + arrowhead + additive halo + GPU inward flux particle stream)
 * 3. Subtle luminous flight-path angle arc connecting velocity and gravitational pull
 */
export function buildVelocityVectorOverlayGroup(): BuiltVelocityVectorOverlay {
  const root = new THREE.Group();
  root.name = 'velocity-vector-overlay';
  root.visible = false;

  const velGroup = new THREE.Group();
  velGroup.name = 'focused-velocity-arrow-group';
  root.add(velGroup);

  const accelGroup = new THREE.Group();
  accelGroup.name = 'focused-gravity-accel-group';
  root.add(accelGroup);

  const SEGMENTS = 20;

  // --- 1. Tangential Velocity Vector (+Z inside velGroup) ---
  const fwdPositions = new Float32Array((SEGMENTS + 1) * 3);
  const fwdColors = new Float32Array((SEGMENTS + 1) * 3);
  const fwdGeo = new THREE.BufferGeometry();
  const fwdPosAttr = new THREE.BufferAttribute(fwdPositions, 3);
  fwdPosAttr.setUsage(THREE.DynamicDrawUsage);
  const fwdColAttr = new THREE.BufferAttribute(fwdColors, 3);
  fwdColAttr.setUsage(THREE.DynamicDrawUsage);
  fwdGeo.setAttribute('position', fwdPosAttr);
  fwdGeo.setAttribute('color', fwdColAttr);

  for (let i = 0; i <= SEGMENTS; i++) {
    const t = i / SEGMENTS;
    fwdColors[i * 3] = 0.16 + 0.42 * t;
    fwdColors[i * 3 + 1] = 0.84 + 0.15 * t;
    fwdColors[i * 3 + 2] = 0.98 - 0.14 * t;
  }

  const forwardLineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const forwardLine = new THREE.Line(fwdGeo, forwardLineMat);
  forwardLine.frustumCulled = false;
  forwardLine.renderOrder = 10;
  velGroup.add(forwardLine);

  // Volumetric glowing velocity shaft (local +Z from 0 to 1, uv.y from 0 at base to 1 at tip)
  const velShaftGeo = new THREE.CylinderGeometry(0.044, 0.056, 1.0, 14, 1, false);
  velShaftGeo.translate(0, 0.5, 0);
  velShaftGeo.rotateX(Math.PI / 2);
  const velShaftMat = createSmoothVectorGlowMaterial({
    baseColor: 0x22d3ee,
    tipColor: 0x34d399,
    isHalo: false,
    isCone: false,
    baseOpacity: 0.92,
  });
  const velShaftMesh = new THREE.Mesh(velShaftGeo, velShaftMat);
  velShaftMesh.renderOrder = 10;
  velGroup.add(velShaftMesh);

  const velShaftHaloGeo = new THREE.CylinderGeometry(0.115, 0.135, 1.0, 14, 1, true);
  velShaftHaloGeo.translate(0, 0.5, 0);
  velShaftHaloGeo.rotateX(Math.PI / 2);
  const velShaftHaloMat = createSmoothVectorGlowMaterial({
    baseColor: 0x22d3ee,
    tipColor: 0x6ee7b7,
    isHalo: true,
    isCone: false,
    baseOpacity: 0.62,
  });
  const velShaftHaloMesh = new THREE.Mesh(velShaftHaloGeo, velShaftHaloMat);
  velShaftHaloMesh.renderOrder = 9;
  velGroup.add(velShaftHaloMesh);

  const coneGeo = new THREE.ConeGeometry(0.18, 0.56, 18);
  coneGeo.translate(0, 0.28, 0);
  coneGeo.rotateX(Math.PI / 2); // Base at z = 0, tip at z = 0.56
  const velConeMat = createSmoothVectorGlowMaterial({
    baseColor: 0x34d399,
    tipColor: 0xa7f3d0,
    isHalo: false,
    isCone: true,
    baseOpacity: 0.96,
  });
  const arrowHead = new THREE.Mesh(coneGeo, velConeMat);
  arrowHead.renderOrder = 11;
  velGroup.add(arrowHead);

  const coneHaloGeo = new THREE.ConeGeometry(0.29, 0.72, 16, 1, true);
  coneHaloGeo.translate(0, 0.34, 0);
  coneHaloGeo.rotateX(Math.PI / 2);
  const velConeHaloMat = createSmoothVectorGlowMaterial({
    baseColor: 0x34d399,
    tipColor: 0xd1fae5,
    isHalo: true,
    isCone: true,
    baseOpacity: 0.66,
  });
  const arrowHeadHalo = new THREE.Mesh(coneHaloGeo, velConeHaloMat);
  arrowHeadHalo.renderOrder = 10;
  velGroup.add(arrowHeadHalo);

  // GPU helical particle flow stream advecting along the tangential velocity arrow
  const velFlowStream = buildLocalVectorParticleStream({
    particleCount: 36,
    baseColor: 0x38bdf8,
    tipColor: 0x6ee7b7,
    pointSize: 3.1,
    opacity: 0.92,
    axis: 'z',
  });
  velGroup.add(velFlowStream.points);

  // Three trailing velocity slipstream lines (-Z inside velGroup)
  const trailOffsets = [0, -1, 1];
  const trailingLines: THREE.Line[] = trailOffsets.map((lane) => {
    const tPositions = new Float32Array((SEGMENTS + 1) * 3);
    const tColors = new Float32Array((SEGMENTS + 1) * 3);
    const tGeo = new THREE.BufferGeometry();
    const tPosAttr = new THREE.BufferAttribute(tPositions, 3);
    tPosAttr.setUsage(THREE.DynamicDrawUsage);
    const tColAttr = new THREE.BufferAttribute(tColors, 3);
    tColAttr.setUsage(THREE.DynamicDrawUsage);
    tGeo.setAttribute('position', tPosAttr);
    tGeo.setAttribute('color', tColAttr);

    const baseWeight = lane === 0 ? 1.0 : 0.65;
    for (let i = 0; i <= SEGMENTS; i++) {
      const t = i / SEGMENTS;
      const fade = Math.pow(1 - t, 1.55) * baseWeight;
      tColors[i * 3] = 0.22 * fade;
      tColors[i * 3 + 1] = 0.78 * fade;
      tColors[i * 3 + 2] = 0.98 * fade;
    }

    const line = new THREE.Line(
      tGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: lane === 0 ? 0.9 : 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    line.frustumCulled = false;
    line.renderOrder = 9;
    velGroup.add(line);
    return line;
  });

  // --- 2. Radial Gravitational Acceleration Arrow (+Z inside accelGroup, pointing toward host star) ---
  const accelLineGeo = new THREE.BufferGeometry();
  const accelLinePos = new Float32Array(2 * 3);
  const accelLineCols = new Float32Array([0.96, 0.42, 0.16, 1.0, 0.88, 0.42]);
  const accelLinePosAttr = new THREE.BufferAttribute(accelLinePos, 3);
  accelLinePosAttr.setUsage(THREE.DynamicDrawUsage);
  accelLineGeo.setAttribute('position', accelLinePosAttr);
  accelLineGeo.setAttribute('color', new THREE.BufferAttribute(accelLineCols, 3));
  const accelLineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const accelCoreLine = new THREE.Line(accelLineGeo, accelLineMat);
  accelCoreLine.frustumCulled = false;
  accelCoreLine.renderOrder = 10;
  accelGroup.add(accelCoreLine);

  const accelShaftGeo = new THREE.CylinderGeometry(0.038, 0.05, 1.0, 12, 1, false);
  accelShaftGeo.translate(0, 0.5, 0);
  accelShaftGeo.rotateX(Math.PI / 2);
  const accelShaftMat = createSmoothVectorGlowMaterial({
    baseColor: 0xf97316,
    tipColor: 0xfde047,
    isHalo: false,
    isCone: false,
    baseOpacity: 0.9,
  });
  const accelShaftMesh = new THREE.Mesh(accelShaftGeo, accelShaftMat);
  accelShaftMesh.renderOrder = 10;
  accelGroup.add(accelShaftMesh);

  const accelShaftHaloGeo = new THREE.CylinderGeometry(0.105, 0.125, 1.0, 12, 1, true);
  accelShaftHaloGeo.translate(0, 0.5, 0);
  accelShaftHaloGeo.rotateX(Math.PI / 2);
  const accelShaftHaloMat = createSmoothVectorGlowMaterial({
    baseColor: 0xf97316,
    tipColor: 0xfef08a,
    isHalo: true,
    isCone: false,
    baseOpacity: 0.6,
  });
  const accelShaftHaloMesh = new THREE.Mesh(accelShaftHaloGeo, accelShaftHaloMat);
  accelShaftHaloMesh.renderOrder = 9;
  accelGroup.add(accelShaftHaloMesh);

  const accelConeGeo = new THREE.ConeGeometry(0.16, 0.48, 16);
  accelConeGeo.translate(0, 0.24, 0);
  accelConeGeo.rotateX(Math.PI / 2);
  const accelConeMat = createSmoothVectorGlowMaterial({
    baseColor: 0xf59e0b,
    tipColor: 0xfef9c3,
    isHalo: false,
    isCone: true,
    baseOpacity: 0.95,
  });
  const accelArrowHead = new THREE.Mesh(accelConeGeo, accelConeMat);
  accelArrowHead.renderOrder = 11;
  accelGroup.add(accelArrowHead);

  const accelConeHaloGeo = new THREE.ConeGeometry(0.26, 0.62, 14, 1, true);
  accelConeHaloGeo.translate(0, 0.29, 0);
  accelConeHaloGeo.rotateX(Math.PI / 2);
  const accelConeHaloMat = createSmoothVectorGlowMaterial({
    baseColor: 0xf59e0b,
    tipColor: 0xfef9c3,
    isHalo: true,
    isCone: true,
    baseOpacity: 0.64,
  });
  const accelArrowHeadHalo = new THREE.Mesh(accelConeHaloGeo, accelConeHaloMat);
  accelArrowHeadHalo.renderOrder = 10;
  accelGroup.add(accelArrowHeadHalo);

  // GPU inward gravitational flux particle stream flowing toward the host star
  const accelFlowStream = buildLocalVectorParticleStream({
    particleCount: 28,
    baseColor: 0xf97316,
    tipColor: 0xfef08a,
    pointSize: 2.85,
    opacity: 0.9,
    axis: 'z',
    phaseOffset: 1.5707963,
  });
  accelGroup.add(accelFlowStream.points);

  // --- 3. Subtle luminous flight-path angle arc connecting v and a_g ---
  const ARC_SEGMENTS = 18;
  const arcPositions = new Float32Array((ARC_SEGMENTS + 1) * 3);
  const arcColors = new Float32Array((ARC_SEGMENTS + 1) * 3);
  const arcGeo = new THREE.BufferGeometry();
  const arcPosAttr = new THREE.BufferAttribute(arcPositions, 3);
  arcPosAttr.setUsage(THREE.DynamicDrawUsage);
  arcGeo.setAttribute('position', arcPosAttr);
  for (let i = 0; i <= ARC_SEGMENTS; i++) {
    const t = i / ARC_SEGMENTS;
    // Smooth blend from velocity cyan-emerald -> gravitational gold
    arcColors[i * 3] = 0.22 + (0.98 - 0.22) * t;
    arcColors[i * 3 + 1] = 0.85 + (0.68 - 0.85) * t;
    arcColors[i * 3 + 2] = 0.78 + (0.22 - 0.78) * t;
  }
  arcGeo.setAttribute('color', new THREE.BufferAttribute(arcColors, 3));
  const arcMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const orthoArcLine = new THREE.Line(arcGeo, arcMat);
  orthoArcLine.frustumCulled = false;
  orthoArcLine.renderOrder = 9;
  root.add(orthoArcLine);

  const glowMats = [
    velShaftMat,
    velShaftHaloMat,
    velConeMat,
    velConeHaloMat,
    accelShaftMat,
    accelShaftHaloMat,
    accelConeMat,
    accelConeHaloMat,
  ];

  // Persistent smoothing state (zero per-frame allocations)
  let initialized = false;
  let lastBodyId = '';
  let bodyPhase = 0;
  let smVelDirX = 0;
  let smVelDirY = 0;
  let smVelDirZ = 1;
  let smAccelDirX = -1;
  let smAccelDirY = 0;
  let smAccelDirZ = 0;
  let smMagNorm = 0.9;
  let smAccelNorm = 0.55;
  let smBodyRadius = 1;

  return {
    root,
    forwardLine,
    arrowHead,
    trailingLines,
    accelArrowHead,
    update: ({
      visible,
      posX,
      posY,
      posZ,
      dirX,
      dirY,
      dirZ,
      bodyRadius,
      velocityKmS,
      tipWorldOut,
      bodyId = '',
      dt = 0.016,
      elapsedSec = 0,
      reducedMotion = false,
      starMassSolar = 1.0,
      distanceAU,
    }) => {
      if (!visible || velocityKmS <= 0.001) {
        root.visible = false;
        initialized = false;
        return;
      }

      root.visible = true;
      root.position.set(posX, posY, posZ);

      const dirLen = Math.hypot(dirX, dirY, dirZ);
      if (dirLen < 1e-8) {
        root.visible = false;
        return;
      }
      const tgtVelX = dirX / dirLen;
      const tgtVelY = dirY / dirLen;
      const tgtVelZ = dirZ / dirLen;

      // Radial direction toward host star at origin (0, 0, 0)
      const starDistScene = Math.hypot(posX, posY, posZ);
      const hasAccel = starDistScene > 1e-4;
      const tgtAccX = hasAccel ? -posX / starDistScene : -tgtVelZ;
      const tgtAccY = hasAccel ? -posY / starDistScene : 0;
      const tgtAccZ = hasAccel ? -posZ / starDistScene : tgtVelX;

      const tgtMagNorm = THREE.MathUtils.clamp(Math.sqrt(velocityKmS / 30), 0.38, 1.85);
      const estDistAU =
        distanceAU !== undefined && distanceAU > 0
          ? distanceAU
          : Math.max(0.05, starDistScene / 10);
      const tgtAccelNorm = computeGravitationalAccelNorm(estDistAU, starMassSolar).accelNorm;

      const bodySwitched = bodyId !== '' && bodyId !== lastBodyId;
      const snapNow = !initialized || bodySwitched || reducedMotion;

      if (snapNow) {
        initialized = true;
        lastBodyId = bodyId;
        bodyPhase = bodyId ? hashBodyIdToPhase(bodyId) : 0;
        smVelDirX = tgtVelX;
        smVelDirY = tgtVelY;
        smVelDirZ = tgtVelZ;
        smAccelDirX = tgtAccX;
        smAccelDirY = tgtAccY;
        smAccelDirZ = tgtAccZ;
        smMagNorm = tgtMagNorm;
        smAccelNorm = tgtAccelNorm;
        smBodyRadius = bodyRadius;
      } else {
        const dirLambda = 13.5;
        const scalarLambda = 11.0;

        dampUnitVector3(
          smVelDirX,
          smVelDirY,
          smVelDirZ,
          tgtVelX,
          tgtVelY,
          tgtVelZ,
          dirLambda,
          dt,
          _velDampOut
        );
        smVelDirX = _velDampOut.x;
        smVelDirY = _velDampOut.y;
        smVelDirZ = _velDampOut.z;

        dampUnitVector3(
          smAccelDirX,
          smAccelDirY,
          smAccelDirZ,
          tgtAccX,
          tgtAccY,
          tgtAccZ,
          dirLambda,
          dt,
          _accelDampOut
        );
        smAccelDirX = _accelDampOut.x;
        smAccelDirY = _accelDampOut.y;
        smAccelDirZ = _accelDampOut.z;

        smMagNorm = dampScalar(smMagNorm, tgtMagNorm, scalarLambda, dt);
        smAccelNorm = dampScalar(smAccelNorm, tgtAccelNorm, scalarLambda, dt);
        smBodyRadius = dampScalar(smBodyRadius, bodyRadius, scalarLambda, dt);
      }

      const velEnergyNorm = THREE.MathUtils.clamp((smMagNorm - 0.38) / 1.47, 0, 1);
      const velPulse = computeVectorGlowPulse(elapsedSec, bodyPhase, velEnergyNorm, reducedMotion);
      const accelPulse = computeVectorGlowPulse(
        elapsedSec,
        bodyPhase + 1.5707963,
        smAccelNorm,
        reducedMotion
      );

      // Update shared shader uniforms
      const reducedFloat = reducedMotion ? 1.0 : 0.0;
      for (let m = 0; m < glowMats.length; m++) {
        glowMats[m].uniforms.uTime.value = elapsedSec;
        glowMats[m].uniforms.uReducedMotion.value = reducedFloat;
      }
      velShaftMat.uniforms.uPhase.value = bodyPhase;
      velShaftMat.uniforms.uEnergy.value = velEnergyNorm;
      velShaftHaloMat.uniforms.uPhase.value = bodyPhase;
      velShaftHaloMat.uniforms.uEnergy.value = velEnergyNorm;
      velConeMat.uniforms.uPhase.value = bodyPhase;
      velConeMat.uniforms.uEnergy.value = velEnergyNorm;
      velConeHaloMat.uniforms.uPhase.value = bodyPhase;
      velConeHaloMat.uniforms.uEnergy.value = velEnergyNorm;

      const accelPhase = bodyPhase + 1.5707963;
      accelShaftMat.uniforms.uPhase.value = accelPhase;
      accelShaftMat.uniforms.uEnergy.value = smAccelNorm;
      accelShaftHaloMat.uniforms.uPhase.value = accelPhase;
      accelShaftHaloMat.uniforms.uEnergy.value = smAccelNorm;
      accelConeMat.uniforms.uPhase.value = accelPhase;
      accelConeMat.uniforms.uEnergy.value = smAccelNorm;
      accelConeHaloMat.uniforms.uPhase.value = accelPhase;
      accelConeHaloMat.uniforms.uEnergy.value = smAccelNorm;

      // Orient velGroup smoothly along smoothed velocity unit direction
      _velDirScratch.set(smVelDirX, smVelDirY, smVelDirZ);
      _velQuatScratch.setFromUnitVectors(_velPlusZ, _velDirScratch);
      velGroup.quaternion.copy(_velQuatScratch);

      const startZ = smBodyRadius * 1.12;
      const fwdLen = smBodyRadius * 0.65 + 1.55 * smMagNorm;
      const tipZ = startZ + fwdLen;
      const trailLen = smBodyRadius * 0.95 + 2.65 * smMagNorm;
      const coneScale = THREE.MathUtils.clamp(0.7 + smBodyRadius * 0.2, 0.7, 1.45);
      const shaftRadiusScale = THREE.MathUtils.clamp(0.85 + smBodyRadius * 0.22, 0.85, 1.6);

      // Update velocity glowing shaft + outer halo
      velShaftMesh.position.set(0, 0, startZ);
      velShaftMesh.scale.set(shaftRadiusScale, shaftRadiusScale, fwdLen);

      const velHaloScale = shaftRadiusScale * velPulse.haloScale;
      velShaftHaloMesh.position.set(0, 0, startZ);
      velShaftHaloMesh.scale.set(velHaloScale, velHaloScale, fwdLen);

      // Update forward core line + C-infinity smooth traveling wave shimmer
      const fAttr = forwardLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      const fcAttr = forwardLine.geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i <= SEGMENTS; i++) {
        const t = i / SEGMENTS;
        fAttr.setXYZ(i, 0, 0, startZ + fwdLen * t);
        const wave = evaluateSmoothPulseWave(
          t,
          elapsedSec,
          bodyPhase,
          velEnergyNorm,
          reducedMotion
        ).combinedGlow;
        fcAttr.setXYZ(
          i,
          Math.min(1, (0.16 + 0.42 * t) * wave),
          Math.min(1, (0.84 + 0.15 * t) * wave),
          Math.min(1, (0.98 - 0.14 * t) * wave)
        );
      }
      fAttr.needsUpdate = true;
      fcAttr.needsUpdate = true;

      // Update GPU velocity particle flow shader uniforms
      velFlowStream.material.uniforms.uTime.value = elapsedSec;
      velFlowStream.material.uniforms.uPhase.value = bodyPhase;
      velFlowStream.material.uniforms.uEnergy.value = velEnergyNorm;
      velFlowStream.material.uniforms.uReducedMotion.value = reducedFloat;
      velFlowStream.material.uniforms.uStartOffset.value = startZ;
      velFlowStream.material.uniforms.uFlowLength.value = fwdLen + 0.36 * coneScale;
      velFlowStream.material.uniforms.uSwirlRadius.value = Math.max(0.11, shaftRadiusScale * 0.15);

      // Position & pulse velocity arrowhead + halo
      const velConePulse = coneScale * (1 + (velPulse.haloScale - 1) * 0.28);
      arrowHead.position.set(0, 0, tipZ - 0.04 * coneScale);
      arrowHead.scale.setScalar(velConePulse);

      arrowHeadHalo.position.set(0, 0, tipZ - 0.1 * coneScale);
      arrowHeadHalo.scale.setScalar(coneScale * velPulse.haloScale);

      // Update 3 trailing slipstream lines with gentle wake pulse
      const flankSpread = Math.max(smBodyRadius * 0.42, 0.3);
      for (let lIdx = 0; lIdx < trailingLines.length; lIdx++) {
        const lane = trailOffsets[lIdx];
        const tAttr = trailingLines[lIdx].geometry.getAttribute('position') as THREE.BufferAttribute;
        const tCol = trailingLines[lIdx].geometry.getAttribute('color') as THREE.BufferAttribute;
        const laneLen = lane === 0 ? trailLen : trailLen * 0.78;
        const zStart = lane === 0 ? -smBodyRadius * 1.1 : -smBodyRadius * 0.85;
        const baseWeight = lane === 0 ? 1.0 : 0.65;
        for (let i = 0; i <= SEGMENTS; i++) {
          const t = i / SEGMENTS;
          const xOff = lane * flankSpread * (0.85 + 0.35 * t);
          tAttr.setXYZ(i, xOff, 0, zStart - laneLen * t);
          const fade = Math.pow(1 - t, 1.55) * baseWeight * velPulse.shimmerOpacity;
          tCol.setXYZ(i, 0.22 * fade, 0.82 * fade, 0.99 * fade);
        }
        tAttr.needsUpdate = true;
        tCol.needsUpdate = true;
      }

      // --- Update Radial Gravitational Acceleration Arrow (pointing toward host star) ---
      accelGroup.visible = hasAccel;
      orthoArcLine.visible = hasAccel;
      if (hasAccel) {
        _accelDirScratch.set(smAccelDirX, smAccelDirY, smAccelDirZ);
        _accelQuatScratch.setFromUnitVectors(_velPlusZ, _accelDirScratch);
        accelGroup.quaternion.copy(_accelQuatScratch);

        const aDims = computeGravityAccelArrowDimensions(smBodyRadius, smAccelNorm, false);
        // Clamp acceleration arrow length so it never overshoots past the host star center
        const maxSafeAccelLen = Math.max(0.45, starDistScene - aDims.startOffset - 0.85);
        const accelShaftLen = Math.min(aDims.shaftLength * 0.82, maxSafeAccelLen);
        const accelTipZ = aDims.startOffset + accelShaftLen;
        const accelConeScale = THREE.MathUtils.clamp(0.62 + smBodyRadius * 0.18, 0.62, 1.28);
        const accelRadScale = THREE.MathUtils.clamp(0.82 + smBodyRadius * 0.2, 0.82, 1.48);

        accelShaftMesh.position.set(0, 0, aDims.startOffset);
        accelShaftMesh.scale.set(accelRadScale, accelRadScale, accelShaftLen);

        const accelHaloScale = accelRadScale * accelPulse.haloScale;
        accelShaftHaloMesh.position.set(0, 0, aDims.startOffset);
        accelShaftHaloMesh.scale.set(accelHaloScale, accelHaloScale, accelShaftLen);

        accelLinePosAttr.setXYZ(0, 0, 0, aDims.startOffset);
        accelLinePosAttr.setXYZ(1, 0, 0, accelTipZ);
        accelLinePosAttr.needsUpdate = true;
        accelLineMat.opacity = 0.84 * accelPulse.shimmerOpacity;

        const accelHeadPulse = accelConeScale * (1 + (accelPulse.haloScale - 1) * 0.28);
        accelArrowHead.position.set(0, 0, accelTipZ - 0.04 * accelConeScale);
        accelArrowHead.scale.setScalar(accelHeadPulse);

        accelArrowHeadHalo.position.set(0, 0, accelTipZ - 0.09 * accelConeScale);
        accelArrowHeadHalo.scale.setScalar(accelConeScale * accelPulse.haloScale);

        // Update GPU gravitational acceleration flux particle stream
        accelFlowStream.material.uniforms.uTime.value = elapsedSec;
        accelFlowStream.material.uniforms.uPhase.value = accelPhase;
        accelFlowStream.material.uniforms.uEnergy.value = smAccelNorm;
        accelFlowStream.material.uniforms.uReducedMotion.value = reducedFloat;
        accelFlowStream.material.uniforms.uStartOffset.value = aDims.startOffset;
        accelFlowStream.material.uniforms.uFlowLength.value =
          accelShaftLen + 0.32 * accelConeScale;
        accelFlowStream.material.uniforms.uSwirlRadius.value = Math.max(
          0.09,
          accelRadScale * 0.14
        );

        // Update curved flight-path arc between velocity & gravitational acceleration directions
        const arcR = smBodyRadius * 1.45;
        for (let i = 0; i <= ARC_SEGMENTS; i++) {
          const t = i / ARC_SEGMENTS;
          _arcPointScratch
            .set(
              smVelDirX * (1 - t) + smAccelDirX * t,
              smVelDirY * (1 - t) + smAccelDirY * t,
              smVelDirZ * (1 - t) + smAccelDirZ * t
            )
            .normalize()
            .multiplyScalar(arcR);
          arcPosAttr.setXYZ(i, _arcPointScratch.x, _arcPointScratch.y, _arcPointScratch.z);
        }
        arcPosAttr.needsUpdate = true;
        arcMat.opacity = 0.42 + 0.18 * velPulse.shimmerOpacity;
      }

      if (tipWorldOut) {
        const worldTipOffset = tipZ + 0.52 * coneScale;
        tipWorldOut.set(
          posX + smVelDirX * worldTipOffset,
          posY + smVelDirY * worldTipOffset,
          posZ + smVelDirZ * worldTipOffset
        );
      }
    },
    dispose: () => {
      fwdGeo.dispose();
      forwardLineMat.dispose();
      velShaftGeo.dispose();
      velShaftMat.dispose();
      velShaftHaloGeo.dispose();
      velShaftHaloMat.dispose();
      coneGeo.dispose();
      velConeMat.dispose();
      coneHaloGeo.dispose();
      velConeHaloMat.dispose();
      velFlowStream.geometry.dispose();
      velFlowStream.material.dispose();
      for (const line of trailingLines) {
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      }
      accelLineGeo.dispose();
      accelLineMat.dispose();
      accelShaftGeo.dispose();
      accelShaftMat.dispose();
      accelShaftHaloGeo.dispose();
      accelShaftHaloMat.dispose();
      accelConeGeo.dispose();
      accelConeMat.dispose();
      accelConeHaloGeo.dispose();
      accelConeHaloMat.dispose();
      accelFlowStream.geometry.dispose();
      accelFlowStream.material.dispose();
      arcGeo.dispose();
      arcMat.dispose();
    },
  };
}

/**
 * Builds a faint, translucent polar/radial reference grid plane at y = 0 centered
 * on the primary star so users can judge orbital inclinations & ascending/descending
 * nodes relative to the ecliptic plane.
 */
export function buildEclipticGridGroup(system: StarSystemData): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ecliptic-radial-grid';
  group.visible = false;

  const maxPlanetR = system.planets.reduce(
    (max, p) => Math.max(max, p.orbitRadiusScene * (1 + p.eccentricity)),
    24
  );
  const outerR = Math.max(system.orreryOuterRadius * 1.04, maxPlanetR * 1.12);
  const innerR = Math.max(system.star.visualRadius * 1.25, 1.8);

  const discGeo = new THREE.CircleGeometry(outerR, 128);
  discGeo.rotateX(-Math.PI / 2);

  const discMat = new THREE.ShaderMaterial({
    uniforms: {
      uInnerRadius: { value: innerR },
      uOuterRadius: { value: outerR },
      uBaseColor: { value: new THREE.Color(0x0ea5e9) },
      uLineColor: { value: new THREE.Color(0x38bdf8) },
      uCardinalColor: { value: new THREE.Color(0x7dd3fc) },
      uOpacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vLocalXZ;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vLocalXZ = worldPos.xz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uInnerRadius;
      uniform float uOuterRadius;
      uniform vec3 uBaseColor;
      uniform vec3 uLineColor;
      uniform vec3 uCardinalColor;
      uniform float uOpacity;
      varying vec2 vLocalXZ;

      void main() {
        float r = length(vLocalXZ);
        if (r > uOuterRadius || r < uInnerRadius * 0.85) {
          discard;
        }

        float innerFade = smoothstep(uInnerRadius * 0.88, uInnerRadius * 1.32, r);
        float outerFade = 1.0 - smoothstep(uOuterRadius * 0.84, uOuterRadius, r);
        float radialEnv = innerFade * outerFade;

        // Normalized radius across 10 concentric rings
        float rNorm = clamp((r - uInnerRadius) / max(0.001, uOuterRadius - uInnerRadius), 0.0, 1.0);
        float ringCoord = rNorm * 10.0;
        float ringDist = abs(fract(ringCoord - 0.5) - 0.5);
        float ringFw = max(fwidth(ringCoord), 0.0015);
        float minorRing = 1.0 - smoothstep(ringFw * 0.5, ringFw * 1.65, ringDist);

        float majorRingCoord = rNorm * 5.0;
        float majorRingDist = abs(fract(majorRingCoord - 0.5) - 0.5);
        float majorRingFw = max(fwidth(majorRingCoord), 0.001);
        float majorRing = 1.0 - smoothstep(majorRingFw * 0.6, majorRingFw * 1.9, majorRingDist);

        // 24 radial spokes (15 deg increments) + 4 cardinal axes (90 deg)
        // Analytic angular derivative avoids atan branch-cut seam artifacts
        float angleNorm = atan(vLocalXZ.y, vLocalXZ.x) / 6.28318530718;
        float pxScale = max(length(vec2(fwidth(vLocalXZ.x), fwidth(vLocalXZ.y))), 0.0002);

        float spokeCoord = angleNorm * 24.0;
        float spokeDist = abs(fract(spokeCoord - 0.5) - 0.5);
        float spokeFw = max(pxScale * 24.0 / (6.28318530718 * max(r, 0.35)), 0.0015);
        float spokeLine = 1.0 - smoothstep(spokeFw * 0.5, spokeFw * 1.65, spokeDist);

        float cardCoord = angleNorm * 4.0;
        float cardDist = abs(fract(cardCoord - 0.5) - 0.5);
        float cardFw = max(pxScale * 4.0 / (6.28318530718 * max(r, 0.35)), 0.0005);
        float cardLine = 1.0 - smoothstep(cardFw * 0.65, cardFw * 1.95, cardDist);

        // Faint translucent ecliptic reference sheet + crisp polar grid lines
        float fillAlpha = 0.048 * radialEnv;
        float minorAlpha = max(minorRing * 0.14, spokeLine * 0.11) * radialEnv;
        float majorAlpha = max(majorRing * 0.24, cardLine * 0.28) * radialEnv;

        float totalAlpha = clamp(fillAlpha + minorAlpha + majorAlpha, 0.0, 0.42) * clamp(uOpacity, 0.0, 1.0);
        vec3 col = mix(uBaseColor, uLineColor, clamp(minorAlpha * 3.2, 0.0, 1.0));
        col = mix(col, uCardinalColor, clamp(majorAlpha * 2.6, 0.0, 1.0));

        gl_FragColor = vec4(col, totalAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  applyFlatGuideBehindPlanetsMaterial(discMat);

  const discMesh = new THREE.Mesh(discGeo, discMat);
  discMesh.renderOrder = FLAT_GUIDE_RENDER_ORDER + 2;
  group.add(discMesh);

  // Subtle crisp outer rim perimeter ring on y = 0
  const rimPts: THREE.Vector3[] = [];
  const segs = 128;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    rimPts.push(new THREE.Vector3(Math.cos(a) * outerR, 0, Math.sin(a) * outerR));
  }
  const rimGeo = new THREE.BufferGeometry().setFromPoints(rimPts);
  const rimMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  applyFlatGuideBehindPlanetsMaterial(rimMat);
  const rimLoop = new THREE.LineLoop(rimGeo, rimMat);
  rimLoop.renderOrder = FLAT_GUIDE_RENDER_ORDER + 3;
  group.add(rimLoop);

  group.userData.discMat = discMat;
  group.userData.rimMat = rimMat;

  return group;
}




