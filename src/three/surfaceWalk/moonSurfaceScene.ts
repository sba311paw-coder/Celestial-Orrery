import * as THREE from 'three';
import { StarSystemData } from '../../data/systems';
import { capTextureForDevice } from '../realSkySphere';
import {
  APOLLO11_FIRST_STEP_SIM_DAYS,
  APOLLO11_FIRST_STEP_UTC_MS,
  computeLunarSurfaceSkyState,
  computeRealEarthLitFractionAtUtcMs,
  formatSurfaceSkyDateLabel,
  LunarSurfaceSkyState,
} from '../../surface/surfaceAstronomy';
import {
  createLunarTerrainField,
  LunarCraterSpec,
  SurfaceTerrainField,
} from '../../surface/surfaceCraterField';
import {
  AstronautLocomotionState,
  createInitialAstronautState,
  evaluateDescentProfile,
  LUNAR_BOUNCE_PUSH_MS,
  LUNAR_WALK_SPEED_MS,
  stepAstronautLocomotion,
} from '../../surface/surfaceLocomotion';
import {
  formatCoordinatesLabel,
  getSurfaceSiteSpec,
} from '../../surface/surfaceSites';
import {
  SurfaceWalkCommandBridge,
  SurfaceWalkTelemetry,
} from '../../surface/surfaceTypes';
import { isSurfaceWalkMovementCode } from '../../surface/surfaceWalkKeys';
import { Apollo11HardwareHandle, buildApollo11SiteHardware } from './apollo11Hardware';
import { buildLunarSkyDome, LunarSkyDomeHandle } from './lunarSkyDome';

export const SHADOW_HALF_EXTENT_M = 150;
export const SHADOW_CAMERA_HALF_EXTENT_M = 60;
export const SHADOW_MAP_SIZE_DESKTOP = 2048;
export const SHADOW_MAP_SIZE_MOBILE = 1024;
export const SHADOW_BORDER_FADE_FRAC = 0.14;
export const APOLLO11_SUN_ELEVATION_DEG = 10;
export const LUNAR_TURN_SPEED_RAD_S = Math.PI / 2;
export const LUNAR_PITCH_SPEED_RAD_S = 1.05;
export const LUNAR_MIN_PITCH_RAD = -1.35;
export const LUNAR_MAX_PITCH_RAD = 1.42;
export const DETAIL_FADE_START_M = 5_000;
export const DETAIL_FADE_END_M = 350;
export const LUNAR_MARE_BASE_COLOR_HEX = 0x666664;
export const LUNAR_ROCK_BASE_COLOR_HEX = 0x62615d;
export const LUNAR_ROCK_BASE_SINK_FRAC = 0.075;
export const LUNAR_ROCK_RING_SCALE_MULT = 1.18;
export const LUNAR_ROCK_RING_MIN_SCALE = 0.45;
export const LUNAR_ROCK_RING_COLOR_HEX = 0x5d5c59;
export const LUNAR_ROCK_RING_DAY_OPACITY = 0.16;
export const LUNAR_ROCK_RING_NIGHT_OPACITY = 0.06;
export const LUNAR_ROCK_GRAIN_A_AMP = 0.08;
export const LUNAR_ROCK_GRAIN_B_AMP = 0.05;
export const LUNAR_ROCK_PORE_AMP = 0.05;
export const LUNAR_ROCK_NORMAL_STRENGTH = 0.035;
export const LUNAR_ROCK_SHADE_MIN = 0.9;
export const LUNAR_ROCK_SHADE_MAX = 1.07;
export const LUNAR_ROCK_VARIANT_COUNT = 4;
export const LUNAR_MARE_TONE_LINEAR: readonly [number, number, number] = [0.129, 0.129, 0.124];
export const TERRAIN_EDGE_FADE_INNER_M = 1_600;
export const TERRAIN_EDGE_FADE_OUTER_M = 3_100;
export const ORBITAL_INNER_DISCARD_RADIUS_M = 1_450;
export const ORBITAL_UNDERLAY_DROP_M = 16;
export const ORBITAL_UNDERLAY_INNER_M = 2_800;
export const ORBITAL_UNDERLAY_OUTER_M = 4_600;

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Smooth circular alpha fade at outer edge of the 6.4 km terrain patch (1.5 km feather band). */
export function computeTerrainEdgeAlpha(radialDistM: number): number {
  return 1 - smoothstepJS(TERRAIN_EDGE_FADE_INNER_M, TERRAIN_EDGE_FADE_OUTER_M, radialDistM);
}

/** Radial inward separation keeping the orbital globe safely behind the terrain patch (> 1 ULP of 24-bit depth). */
export function computeOrbitalUnderlayDropM(radialDistM: number, detailWeight: number): number {
  const blend = 1 - smoothstepJS(ORBITAL_UNDERLAY_INNER_M, ORBITAL_UNDERLAY_OUTER_M, radialDistM);
  return ORBITAL_UNDERLAY_DROP_M * blend * THREE.MathUtils.clamp(detailWeight, 0, 1);
}

/** Selects crisp 2048 shadow map on desktop GPUs and lighter 1024 map on phones or software WebGL. */
export function computeShadowMapSize(isSoftwareGl: boolean, isPhoneViewport: boolean): number {
  return isSoftwareGl || isPhoneViewport ? SHADOW_MAP_SIZE_MOBILE : SHADOW_MAP_SIZE_DESKTOP;
}

/** Smooth [0, 1] fade at the outer 14% of the shadow map so shadows never cut off in a hard straight line. */
export function computeShadowBorderFade(shadowCoordX: number, shadowCoordY: number): number {
  const edgeDist = Math.min(
    Math.min(shadowCoordX, 1 - shadowCoordX),
    Math.min(shadowCoordY, 1 - shadowCoordY)
  );
  return smoothstepJS(0, SHADOW_BORDER_FADE_FRAC, edgeDist);
}

/** Mirrors the orbital globe shader seam colour-match at a given distance from Tranquility Base. */
export function computeOrbitalSeamColorLinear(
  radialDistM: number,
  lrocLinearRgb: readonly [number, number, number]
): [number, number, number] {
  const calR = THREE.MathUtils.clamp(lrocLinearRgb[0] * 0.76, 0.025, 0.34);
  const calG = THREE.MathUtils.clamp(lrocLinearRgb[1] * 0.76, 0.025, 0.34);
  const calB = THREE.MathUtils.clamp(lrocLinearRgb[2] * 0.76, 0.025, 0.34);
  const orbSiteMatch = 1 - smoothstepJS(1_500, 8_500, radialDistM);
  const m = LUNAR_MARE_TONE_LINEAR;
  const baseR = THREE.MathUtils.lerp(calR, THREE.MathUtils.lerp(calR, m[0], 0.22), orbSiteMatch);
  const baseG = THREE.MathUtils.lerp(calG, THREE.MathUtils.lerp(calG, m[1], 0.22), orbSiteMatch);
  const baseB = THREE.MathUtils.lerp(calB, THREE.MathUtils.lerp(calB, m[2], 0.22), orbSiteMatch);
  const luma = baseR * 0.2126 + baseG * 0.7152 + baseB * 0.0722;
  const seamMatch = 1 - smoothstepJS(2_600, 14_000, radialDistM);
  const lrocRel = THREE.MathUtils.clamp(luma / 0.115, 0.65, 1.45);
  const relScale = THREE.MathUtils.lerp(1, lrocRel, 0.42);
  const w = seamMatch * 0.88;
  return [
    THREE.MathUtils.lerp(baseR, m[0] * relScale, w),
    THREE.MathUtils.lerp(baseG, m[1] * relScale, w),
    THREE.MathUtils.lerp(baseB, m[2] * relScale, w),
  ];
}

function regHashJS(x: number, y: number): number {
  const fract = (v: number) => v - Math.floor(v);
  let px = fract(x * 0.1031);
  let py = fract(y * 0.1030);
  let pz = fract(x * 0.0973);
  const dot = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += dot;
  py += dot;
  pz += dot;
  return fract((px + py) * pz);
}

function regNoiseJS(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = regHashJS(ix, iy);
  const b = regHashJS(ix + 1, iy);
  const c = regHashJS(ix, iy + 1);
  const d = regHashJS(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

/** CPU mirror of the domain-warped multi-angle lunar regolith micro-relief pattern for non-periodicity tests. */
export function evalRegolithHeightPattern(x: number, z: number): number {
  // Four irrational-angle rotations + incommensurate scales + domain warp eliminate repeating waves
  const wX = x + (regNoiseJS(x * 0.19 + 4.1, z * 0.19 - 2.3) - 0.5) * 3.1;
  const wZ = z + (regNoiseJS(x * 0.23 - 7.7, z * 0.23 + 5.9) - 0.5) * 3.1;
  const p1x = wX * 0.7986 - wZ * 0.6018;
  const p1z = wX * 0.6018 + wZ * 0.7986;
  const p2x = wX * -0.3256 - wZ * 0.9455;
  const p2z = wX * 0.9455 - wZ * 0.3256;
  const p3x = wX * -0.9744 + wZ * 0.2250;
  const p3z = -wX * 0.2250 - wZ * 0.9744;
  const p4x = wX * -0.3256 + wZ * 0.9455;
  const p4z = -wX * 0.9455 - wZ * 0.3256;
  const n1 = regNoiseJS(p1x * 0.23 + 1.7, p1z * 0.23 - 3.1) - 0.5;
  const n2 = regNoiseJS(p2x * 0.71 - 5.3, p2z * 0.71 + 2.9) - 0.5;
  const n3 = regNoiseJS(p3x * 1.93 + 8.1, p3z * 1.93 - 6.4) - 0.5;
  const n4 = regNoiseJS(p4x * 4.77 - 1.2, p4z * 4.77 + 9.3) - 0.5;
  const pitBase = regNoiseJS(p3x * 2.61 + 3.7, p3z * 2.61 - 1.9);
  const pits = -Math.pow(Math.max(0, 0.39 - pitBase) * 2.56, 2.0) * 0.55;
  return n1 * 0.028 + n2 * 0.022 + n3 * 0.018 + n4 * 0.014 + pits * 0.032;
}

/** Smooth [0, 1] weight fading crater terrain & greyscale regolith detail in from 5 km down to 350 m. */
export function computeDescentDetailWeight(altitudeM: number): number {
  if (altitudeM >= DETAIL_FADE_START_M) return 0;
  if (altitudeM <= DETAIL_FADE_END_M) return 1;
  const t = (DETAIL_FADE_START_M - altitudeM) / (DETAIL_FADE_START_M - DETAIL_FADE_END_M);
  return t * t * (3 - 2 * t);
}

/** Continuous camera near/far clip planes across 110 km -> 0 m with zero threshold jumps. */
export function computeDescentClipPlanes(
  altitudeM: number,
  bodyRadiusM: number
): { near: number; far: number } {
  const near = THREE.MathUtils.clamp(altitudeM * 0.02, 0.28, 320);
  const horizonDistM = Math.sqrt(2 * bodyRadiusM * Math.max(10, altitudeM));
  const localFar = Math.max(25_000, horizonDistM * 2.5);
  const farBlend = THREE.MathUtils.smoothstep(altitudeM, 2_000, 28_000);
  const far = THREE.MathUtils.lerp(localFar, 4_200_000, farBlend);
  return { near, far };
}

export interface DetailLayerParams {
  halfExtentM: number;
  coreHalfExtentM: number;
  segments: number;
  stepM: number;
}

export interface MoonSurfaceExperienceOptions {
  system: StarSystemData;
  simDays: number;
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  environmentTexture: THREE.Texture | null;
  onTelemetry: (snapshot: SurfaceWalkTelemetry) => void;
  onCompleteExit: () => void;
}

export interface MoonSurfaceExperienceHandle {
  scene: THREE.Scene;
  commands: SurfaceWalkCommandBridge;
  updateFrame: (params: {
    dtSec: number;
    simDays: number;
    system: StarSystemData;
    isXrPresenting: boolean;
    xrSession: XRSession | null;
    xrRig: THREE.Group;
    xrCamera: THREE.Camera | null;
  }) => void;
  raycastXrAction: (ray: THREE.Ray) => 'back-to-orbit' | 'bounce' | null;
  getCameraSnapshotForDebug?: () => {
    x: number;
    y: number;
    z: number;
    yawRad: number;
    pitchRad: number;
    phase: string;
  };
  getGroundDebugSnapshot?: () => {
    detailCenterX: number;
    detailCenterZ: number;
    detailStepM: number;
    shadowHalfExtentM: number;
    apollo11LightActive: boolean;
    terrainCastShadow: boolean;
    detailCastShadow: boolean;
    sunLightColorHex: number;
    soilMaterialColorHex: number;
    orbitalGlobeVisible: boolean;
    orbitalMoonOpacity: number;
    orbitalMoonTransparent: boolean;
    terrainOpacity: number;
    terrainTransparent: boolean;
    terrainDepthWrite: boolean;
    terrainPolygonOffset: boolean;
    detailWeight: number;
    detailMeshVisible: boolean;
    uDetailActive: number;
    orbitalPivotY: number;
    sunLightIntensity: number;
    earthshineLightIntensity: number;
    earthshineLightColorHex: number;
    earthshineDir: { x: number; y: number; z: number };
    bounceLightIntensity: number;
    cameraNear: number;
    cameraFar: number;
    orbitalColorUrl: string;
    orbitalHeightUrl: string | null;
    orbitalColorSpace: string;
    orbitalAnisotropy: number;
    orbitalGenerateMipmaps: boolean;
    orbitalBumpScale: number;
    terrainHasBumpMap: boolean;
    shadowCameraHalfExtentM: number;
    shadowMapWidth: number;
    shadowMapHeight: number;
    shadowRadius: number;
    shadowBias: number;
    shadowNormalBias: number;
    shadowTargetX: number;
    shadowTargetZ: number;
    shadowCastingLightCount: number;
    rockMaterialColorHex: number;
    rockVariantCount: number;
    rockCount: number;
    rockHasFlatFacets: boolean;
    rockSinkFrac: number;
    rockHasSoilRings: boolean;
    rockSoilRingCount: number;
    rockSoilRingScaleMult: number;
    rockSoilRingOpacity: number;
    rockSoilRingColorHex: number;
    rockRoughness: number;
  };
  dispose: () => void;
}

/**
 * Builds one of 4 smooth, noise-displaced lunar basalt/breccia rock geometries
 * (indexed sphere base -> smooth normals, flattened bottom, dusty lighter top vertex colors).
 */
export function buildLunarRockGeometry(variantIndex: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.18, 16, 12);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const p = ((variantIndex % LUNAR_ROCK_VARIANT_COUNT) + LUNAR_ROCK_VARIANT_COUNT) % LUNAR_ROCK_VARIANT_COUNT;
  const phaseA = p * 2.17 + 0.4;
  const phaseB = p * 3.41 + 1.1;
  const aspectX = [1.14, 1.36, 0.92, 1.28][p];
  const aspectY = [0.72, 0.52, 0.84, 0.60][p];
  const aspectZ = [0.95, 1.06, 1.22, 0.80][p];

  // Three broken cleavage planes per rock shape remove any rounded soap look
  const planes: Array<[number, number, number, number]> = [
    [
      Math.cos(phaseA) * 0.82,
      0.56,
      Math.sin(phaseA) * 0.82,
      0.66 + (p % 2) * 0.08,
    ],
    [
      Math.cos(phaseB + 2.0),
      -0.18,
      Math.sin(phaseB + 2.0),
      0.62 + ((p + 1) % 3) * 0.05,
    ],
    [
      Math.sin(phaseA + phaseB),
      0.32,
      -Math.cos(phaseA + phaseB),
      0.70 + (p === 2 ? -0.08 : 0.04),
    ],
  ];
  for (const pl of planes) {
    const l = Math.hypot(pl[0], pl[1], pl[2]) || 1;
    pl[0] /= l;
    pl[1] /= l;
    pl[2] /= l;
  }

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i) / 0.18;
    const uy = pos.getY(i) / 0.18;
    const uz = pos.getZ(i) / 0.18;
    // Craggy multi-frequency displacement with ridged folds & small edge chips
    const n1 = Math.sin(ux * 2.8 + phaseA) * Math.cos(uy * 2.5 - phaseB) * Math.sin(uz * 2.6 + 0.7);
    const n2 = Math.cos(ux * 5.7 - uz * 4.3 + phaseB) * Math.sin(uy * 5.1 + phaseA);
    const ridge = 0.5 - Math.abs(Math.sin((ux - uy) * 4.4 + uz * 3.8 + p * 1.7));
    const chipA = Math.exp(-((ux - 0.65) * (ux - 0.65) + (uy - 0.45) * (uy - 0.45) + (uz - 0.35) * (uz - 0.35)) * 11.0);
    const chipB = Math.exp(-((ux + 0.55) * (ux + 0.55) + (uy - 0.25) * (uy - 0.25) + (uz + 0.52) * (uz + 0.52)) * 9.5);
    let disp = 1 + n1 * 0.22 + n2 * 0.12 + ridge * 0.10 - chipA * 0.16 - chipB * 0.13;

    // Slice gently along seeded cleavage planes to produce broken basalt faces & edges
    for (let k = 0; k < planes.length; k++) {
      const pl = planes[k];
      const dot = ux * pl[0] + uy * pl[1] + uz * pl[2];
      const over = dot - pl[3];
      if (over > 0) {
        disp -= over * 0.78;
      }
    }
    disp = Math.max(0.56, disp);

    // Flatten underside firmly so stones seat deep into the lunar soil
    const bottomFlatten = uy < 0 ? 1 + uy * 0.28 : 1;
    pos.setXYZ(i, ux * 0.18 * aspectX * disp, uy * 0.18 * aspectY * disp * bottomFlatten, uz * 0.18 * aspectZ * disp);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    let nx = norm.getX(i);
    let ny = norm.getY(i);
    let nz = norm.getZ(i);
    if (nx * nx + ny * ny + nz * nz < 1e-6) {
      nx = 0;
      ny = pos.getY(i) >= 0 ? 1 : -1;
      nz = 0;
      norm.setXYZ(i, nx, ny, nz);
    }
    const grain =
      Math.sin(nx * 13.3 + nz * 9.7 + phaseA) * Math.cos(ny * 11.1 - nx * 7.3 + phaseB) * 0.025 +
      Math.sin(nx * 23.1 + ny * 19.3 - nz * 15.7) * 0.015;
    // Slight dusty lightness on upper faces with even, calm shading (no blotchy patches)
    const dustTop = Math.max(0, ny) * 0.05;
    const baseShade = Math.max(0, -ny) * 0.09;
    const v = THREE.MathUtils.clamp(0.88 + dustTop - baseShade + grain, 0.78, 0.96);
    colors[i * 3] = v;
    colors[i * 3 + 1] = v;
    colors[i * 3 + 2] = Math.max(0, v - 0.008);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Returns the fixed Apollo 11 EVA lighting direction: ~10 deg above the eastern horizon
 * (+X East, slight -Z North matching 20 July 1969 morning azimuth ~84 deg).
 */
export function computeApollo11SunDirLocal(): { x: number; y: number; z: number } {
  const elevRad = (APOLLO11_SUN_ELEVATION_DEG * Math.PI) / 180;
  const cosEl = Math.cos(elevRad);
  const azRad = (84 * Math.PI) / 180;
  const x = cosEl * Math.sin(azRad);
  const y = Math.sin(elevRad);
  const z = -cosEl * Math.cos(azRad);
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

/**
 * Computes walker-centered fine detail terrain grid dimensions (<= 1.0 m vertex spacing).
 * Scales down gracefully on software / weak GPUs while preserving crisp ~1 m craters.
 */
export function computeDetailLayerParams(isSoftwareGl: boolean): DetailLayerParams {
  if (isSoftwareGl) {
    const halfExtentM = 76;
    const segments = 152;
    return {
      halfExtentM,
      coreHalfExtentM: 64,
      segments,
      stepM: (halfExtentM * 2) / segments,
    };
  }
  const halfExtentM = 150;
  const segments = 312;
  return {
    halfExtentM,
    coreHalfExtentM: 132,
    segments,
    stepM: (halfExtentM * 2) / segments,
  };
}

/** Smoothly warps normalized [-1, 1] grid coordinate to [-halfExtent, +halfExtent] for horizon continuity. */
function warpTerrainCoord(u: number, halfExtentM: number): number {
  const linearShare = 175 / halfExtentM;
  const polyShare = 1 - linearShare;
  const u2 = u * u;
  return halfExtentM * (linearShare * u + polyShare * u * u2 * u2);
}

interface RegolithShaderUniforms {
  uSunDirWorld: { value: THREE.Vector3 };
  uDetailBounds: { value: THREE.Vector4 };
  uDetailActive: { value: number };
  uDetailWeight: { value: number };
}

/**
 * Augments a neutral-warm lunar MeshStandardMaterial with seamless world-space multi-scale
 * regolith micro-texture (zero UV tiling/ripples), micro-normal slope grain, and
 * lunar sunward/cross-sun brightness response (no flat uniform shade).
 */
function applyLunarRegolithShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: RegolithShaderUniforms,
  isCoarseLayer: boolean
): void {
  mat.customProgramCacheKey = () => (isCoarseLayer ? 'lunar-regolith-coarse-v5' : 'lunar-regolith-fine-v5');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDirWorld = uniforms.uSunDirWorld;
    shader.uniforms.uDetailBounds = uniforms.uDetailBounds;
    shader.uniforms.uDetailActive = uniforms.uDetailActive;
    shader.uniforms.uDetailWeight = uniforms.uDetailWeight;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vSoilWorldPos;`
      )
      .replace(
        '#include <project_vertex>',
        `vec4 soilWorldPos4 = modelMatrix * vec4( transformed, 1.0 );
vSoilWorldPos = soilWorldPos4.xyz;
#include <project_vertex>`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSunDirWorld;
uniform vec4 uDetailBounds;
uniform float uDetailActive;
uniform float uDetailWeight;
varying vec3 vSoilWorldPos;

float soilHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}

float soilNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = soilHash( i );
  float b = soilHash( i + vec2( 1.0, 0.0 ) );
  float c = soilHash( i + vec2( 0.0, 1.0 ) );
  float d = soilHash( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

float soilPitsCell( vec2 p ) {
  // Varied lunar craters: wide size range, slight ovalness, mostly old/soft with a few fresh/crisp, uneven clustering
  float cluster = smoothstep( 0.28, 0.72, soilNoise( p * 0.27 + vec2( 3.7, -8.2 ) ) );
  vec2 cell = floor( p );
  vec2 f = fract( p ) - 0.5;
  float h0 = soilHash( cell * 1.13 + 0.7 );
  float presence = smoothstep( 0.30, 0.68, h0 ) * ( 0.35 + 0.65 * cluster );
  vec2 jitter = ( vec2( soilHash( cell + 19.3 ), soilHash( cell + 47.1 ) ) - 0.5 ) * 0.22;
  float hSize = soilHash( cell + 83.7 );
  float rad = 0.05 + 0.17 * hSize * hSize;
  float hAge = soilHash( cell + 127.4 );
  float freshness = 1.0 - pow( max( hAge, 0.0001 ), 0.55 ) * 0.72;
  float ang = soilHash( cell + 61.9 ) * 6.28318;
  float ca = cos( ang );
  float sa = sin( ang );
  float oval = mix( 0.80, 1.24, soilHash( cell + 151.3 ) );
  vec2 q = f - jitter;
  vec2 qr = vec2( ( q.x * ca + q.y * sa ) * oval, ( -q.x * sa + q.y * ca ) / oval );
  float d = length( qr ) / rad;
  float bowl = -smoothstep( 1.0, 0.0, d ) * ( 1.0 - smoothstep( 1.0, 0.0, d ) * 0.35 ) * ( 0.36 + 0.88 * freshness );
  float rimSharp = mix( 4.5, 22.0, freshness * freshness );
  float rimAmp = mix( 0.05, 0.30, freshness * freshness );
  float rim = exp( -( d - 1.05 ) * ( d - 1.05 ) * rimSharp ) * smoothstep( 1.48, 1.01, d ) * rimAmp;
  float cellMask = smoothstep( 0.49, 0.34, max( abs( f.x ), abs( f.y ) ) );
  return ( bowl * 0.62 + rim ) * presence * cellMask;
}

vec2 soilWarp( vec2 xz ) {
  float wx = soilNoise( xz * 0.19 + vec2( 4.1, -2.3 ) ) - 0.5;
  float wz = soilNoise( xz * 0.23 + vec2( -7.7, 5.9 ) ) - 0.5;
  return xz + vec2( wx, wz ) * 2.8;
}

float soilMicroRelief( vec2 xz, float camDist ) {
  // Smooth interpolated multi-scale noise + 3 overlapping rotated crater layers (no polka-dot grid)
  vec2 w = soilWarp( xz );
  vec2 p1 = vec2( w.x * 0.7986 - w.y * 0.6018, w.x * 0.6018 + w.y * 0.7986 );
  vec2 p2 = vec2( w.x * -0.3256 - w.y * 0.9455, w.x * 0.9455 - w.y * 0.3256 );
  vec2 p3 = vec2( w.x * -0.9744 + w.y * 0.2250, -w.x * 0.2250 - w.y * 0.9744 );
  vec2 p4 = vec2( w.x * -0.3256 + w.y * 0.9455, -w.x * 0.9455 - w.y * 0.3256 );
  float broad = soilNoise( p1 * 0.23 + vec2( 1.7, -3.1 ) ) - 0.5;
  float clods = soilNoise( p2 * 0.71 + vec2( -5.3, 2.9 ) ) - 0.5;
  float grain = soilNoise( p3 * 1.93 + vec2( 8.1, -6.4 ) ) - 0.5;
  float micro = soilNoise( p4 * 4.77 + vec2( -1.2, 9.3 ) ) - 0.5;
  float fineFade = smoothstep( 32.0, 2.5, camDist );
  float fineDust = ( soilNoise( p4 * 10.9 + vec2( 3.7, -4.1 ) ) - 0.5 ) * fineFade;
  float pitA = soilPitsCell( p1 * 0.52 + vec2( 2.3, 6.1 ) );
  float pitB = soilPitsCell( p2 * 1.09 + vec2( -4.9, 1.7 ) );
  float pitC = soilPitsCell( p3 * 2.27 + vec2( 7.2, -3.4 ) ) * fineFade;
  float nearFade = smoothstep( 140.0, 10.0, camDist );
  return ( broad * 0.018 + clods * 0.015 + grain * 0.012 + micro * 0.009 + fineDust * 0.007 + pitA * 0.032 + pitB * 0.024 + pitC * 0.015 ) * nearFade;
}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
${
  isCoarseLayer
    ? `if ( uDetailActive > 0.5 ) {
  float dBox = max( abs( vSoilWorldPos.x - uDetailBounds.x ), abs( vSoilWorldPos.z - uDetailBounds.y ) );
  if ( dBox < uDetailBounds.z ) discard;
}
float terrainRadialDist = length( vSoilWorldPos.xz );
float outerEdgeFade = 1.0 - smoothstep( 1600.0, 3100.0, terrainRadialDist );
if ( outerEdgeFade < 0.005 ) discard;
diffuseColor.a *= outerEdgeFade;`
    : ''
}
float soilCamDist = length( vSoilWorldPos - cameraPosition );
vec2 soilW = soilWarp( vSoilWorldPos.xz );
vec2 soilR1 = vec2( soilW.x * 0.7986 - soilW.y * 0.6018, soilW.x * 0.6018 + soilW.y * 0.7986 );
vec2 soilR2 = vec2( soilW.x * -0.3256 - soilW.y * 0.9455, soilW.x * 0.9455 - soilW.y * 0.3256 );
vec2 soilR3 = vec2( soilW.x * -0.9744 + soilW.y * 0.2250, -soilW.x * 0.2250 - soilW.y * 0.9744 );
vec2 soilR4 = vec2( soilW.x * -0.3256 + soilW.y * 0.9455, -soilW.x * 0.9455 - soilW.y * 0.3256 );
float soilPatch = soilNoise( soilR1 * 0.21 + vec2( 3.1, -1.7 ) ) - 0.5;
float soilClod = soilNoise( soilR2 * 0.67 + vec2( -2.9, 4.3 ) ) - 0.5;
float soilCrumb = soilNoise( soilR3 * 2.13 + vec2( 7.7, -5.1 ) ) - 0.5;
float soilDustFade = smoothstep( 32.0, 2.5, soilCamDist );
float soilPitShade = soilPitsCell( soilR1 * 0.52 + vec2( 2.3, 6.1 ) ) + soilPitsCell( soilR2 * 1.09 + vec2( -4.9, 1.7 ) ) * 0.75 + soilPitsCell( soilR3 * 2.27 + vec2( 7.2, -3.4 ) ) * 0.55 * soilDustFade;
float soilGrit = ( soilNoise( soilR4 * 9.7 + vec2( -3.4, 2.8 ) ) - 0.5 ) * soilDustFade;
float soilDetailMask = smoothstep( 5000.0, 2000.0, soilCamDist );
float effectiveDetailMask = max( soilDetailMask, uDetailWeight );
float soilTone = 1.0 + soilPatch * 0.14 + soilClod * 0.10 + soilCrumb * 0.08 + soilPitShade * 0.14 + soilGrit * 0.07;
diffuseColor.rgb *= mix( 1.0, clamp( soilTone, 0.80, 1.14 ), effectiveDetailMask );`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float bumpEps = clamp( soilCamDist * 0.009, 0.022, 0.24 );
float hC = soilMicroRelief( vSoilWorldPos.xz, soilCamDist );
float hX = soilMicroRelief( vSoilWorldPos.xz + vec2( bumpEps, 0.0 ), soilCamDist );
float hZ = soilMicroRelief( vSoilWorldPos.xz + vec2( 0.0, bumpEps ), soilCamDist );
vec3 microSlopeWorld = vec3( ( hC - hX ) / bumpEps, 0.0, ( hC - hZ ) / bumpEps );
vec3 microSlopeView = ( viewMatrix * vec4( microSlopeWorld, 0.0 ) ).xyz;
normal = normalize( normal + microSlopeView * 0.24 );`
      )
      .replace(
        '#include <shadowmap_pars_fragment>',
        THREE.ShaderChunk.shadowmap_pars_fragment.replace(
          /(\t\t\treturn mix\( 1\.0, shadow, shadowIntensity \);)/g,
          `\t\t\tfloat _shEdge = min( min( shadowCoord.x, 1.0 - shadowCoord.x ), min( shadowCoord.y, 1.0 - shadowCoord.y ) );
\t\t\tfloat _shFade = smoothstep( 0.0, ${SHADOW_BORDER_FADE_FRAC.toFixed(2)}, _shEdge );
\t\t\tshadow = mix( 1.0, shadow, _shFade );
$1`
        )
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
vec3 camToSurf = normalize( vSoilWorldPos - cameraPosition );
float sunViewAlign = dot( camToSurf, normalize( uSunDirWorld ) );
// Lunar dust brightness: brighter looking toward or across the Sun than away from it
float lunarPhaseGain = mix( 0.82, 1.26, smoothstep( -0.85, 0.9, sunViewAlign ) );
reflectedLight.directDiffuse *= lunarPhaseGain;`
      );
  };
}

/**
 * Builds an adaptive non-uniform Moon globe geometry oriented so (siteLatDeg, siteLonDeg)
 * sits at exact local (0, +radiusM, 0) with East=+X, North=-Z, eliminating the >1 km
 * chord sag of coarse spheres beneath Tranquility Base while preserving full-globe equirectangular UVs.
 */
function buildAdaptiveOrbitalGlobeGeometry(
  radiusM: number,
  siteLatDeg: number,
  siteLonDeg: number
): THREE.BufferGeometry {
  const buildAxisSamples = (
    minDeg: number,
    maxDeg: number,
    centerDeg: number,
    coarseStepDeg: number
  ): number[] => {
    const fineOffsets = [
      0, 0.012, 0.028, 0.06, 0.12, 0.25, 0.5, 1.0, 2.0, 4.0, 7.5, 12.0, 18.0,
    ];
    const raw: number[] = [];
    for (let d = minDeg; d <= maxDeg + 1e-6; d += coarseStepDeg) {
      raw.push(Math.min(maxDeg, Math.max(minDeg, d)));
    }
    for (const off of fineOffsets) {
      const plus = centerDeg + off;
      const minus = centerDeg - off;
      if (plus >= minDeg && plus <= maxDeg) raw.push(plus);
      if (off > 0 && minus >= minDeg && minus <= maxDeg) raw.push(minus);
    }
    raw.sort((a, b) => a - b);

    const merged: number[] = [];
    for (const v of raw) {
      const isPinned =
        Math.abs(v - centerDeg) < 1e-6 ||
        Math.abs(v - minDeg) < 1e-6 ||
        Math.abs(v - maxDeg) < 1e-6;
      if (merged.length === 0) {
        merged.push(v);
        continue;
      }
      const prev = merged[merged.length - 1];
      if (Math.abs(v - prev) < 0.004) {
        if (isPinned) {
          merged[merged.length - 1] = v;
        }
      } else {
        merged.push(v);
      }
    }
    return merged;
  };

  const lons = buildAxisSamples(-180, 180, siteLonDeg, 4);
  const lats = buildAxisSamples(-90, 90, siteLatDeg, 4);
  const nLon = lons.length;
  const nLat = lats.length;

  const lat0 = (siteLatDeg * Math.PI) / 180;
  const lon0 = (siteLonDeg * Math.PI) / 180;
  const cLat0 = Math.cos(lat0);
  const sLat0 = Math.sin(lat0);
  const cLon0 = Math.cos(lon0);
  const sLon0 = Math.sin(lon0);

  // Body-fixed Moon basis -> local surface frame (+X East, +Y Up, -Z North)
  const upB = { x: cLat0 * cLon0, y: sLat0, z: -cLat0 * sLon0 };
  const eastB = { x: -sLon0, y: 0, z: -cLon0 };
  const northB = { x: -sLat0 * cLon0, y: cLat0, z: sLat0 * sLon0 };

  const vertCount = nLat * nLon;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint32Array((nLat - 1) * (nLon - 1) * 6);

  let vi = 0;
  let ui = 0;
  for (let iLat = 0; iLat < nLat; iLat++) {
    const latDeg = lats[iLat];
    const lat = (latDeg * Math.PI) / 180;
    const cLat = Math.cos(lat);
    const sLat = Math.sin(lat);
    const vCoord = (latDeg + 90) / 180;

    for (let iLon = 0; iLon < nLon; iLon++) {
      const lonDeg = lons[iLon];
      const lon = (lonDeg * Math.PI) / 180;
      const cLon = Math.cos(lon);
      const sLon = Math.sin(lon);

      const px = cLat * cLon;
      const py = sLat;
      const pz = -cLat * sLon;

      const nx = px * eastB.x + py * eastB.y + pz * eastB.z;
      const ny = px * upB.x + py * upB.y + pz * upB.z;
      const nz = -(px * northB.x + py * northB.y + pz * northB.z);

      positions[vi] = nx * radiusM;
      positions[vi + 1] = ny * radiusM;
      positions[vi + 2] = nz * radiusM;

      normals[vi] = nx;
      normals[vi + 1] = ny;
      normals[vi + 2] = nz;

      uvs[ui] = (lonDeg + 180) / 360;
      uvs[ui + 1] = vCoord;

      vi += 3;
      ui += 2;
    }
  }

  let ii = 0;
  for (let iLat = 0; iLat < nLat - 1; iLat++) {
    for (let iLon = 0; iLon < nLon - 1; iLon++) {
      const a = iLat * nLon + iLon;
      const b = a + 1;
      const c = (iLat + 1) * nLon + iLon;
      const d = c + 1;
      indices[ii++] = a;
      indices[ii++] = b;
      indices[ii++] = c;
      indices[ii++] = b;
      indices[ii++] = d;
      indices[ii++] = c;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Calibrates orbital /nasa/maps/moon.jpg brightness and landing-site mare tint so
 * the orbital globe stays crisp across 110 km -> 350 m and matches the close-up ground
 * seamlessly during the 2 km -> 350 m hand-over.
 */
function applyOrbitalGlobeShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: RegolithShaderUniforms
): void {
  mat.customProgramCacheKey = () => 'lunar-orbital-globe-v4';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDirWorld = uniforms.uSunDirWorld;
    shader.uniforms.uDetailWeight = uniforms.uDetailWeight;
    shader.uniforms.uDetailActive = uniforms.uDetailActive;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uDetailWeight;
varying vec3 vOrbWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float orbVertDist = length( ( modelMatrix * vec4( transformed, 1.0 ) ).xz );
float orbDropM = 16.0 * smoothstep( 4600.0, 2800.0, orbVertDist ) * uDetailWeight;
transformed -= normalize( transformed ) * orbDropM;`
      )
      .replace(
        '#include <project_vertex>',
        `vec4 orbWp4 = modelMatrix * vec4( transformed, 1.0 );
vOrbWorldPos = orbWp4.xyz;
#include <project_vertex>`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSunDirWorld;
uniform float uDetailWeight;
uniform float uDetailActive;
varying vec3 vOrbWorldPos;

float orbHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}

float orbNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( orbHash( i ), orbHash( i + vec2( 1.0, 0.0 ) ), u.x ),
    mix( orbHash( i + vec2( 0.0, 1.0 ) ), orbHash( i + vec2( 1.0, 1.0 ) ), u.x ),
    u.y
  );
}

float orbCraterPits( vec2 p ) {
  // Strictly interior-contained smooth circular craters (no clipped cell edges)
  vec2 c = floor( p );
  vec2 f = fract( p ) - 0.5;
  float h = orbHash( c * 1.19 + 3.1 );
  float presence = smoothstep( 0.38, 0.65, h );
  vec2 j = ( vec2( orbHash( c + 11.7 ), orbHash( c + 29.3 ) ) - 0.5 ) * 0.24;
  float r = 0.09 + 0.12 * orbHash( c + 67.3 );
  float d = length( f - j ) / r;
  float bowl = -smoothstep( 1.0, 0.0, d ) * 0.18;
  float rim = exp( -( d - 1.05 ) * ( d - 1.05 ) * 14.0 ) * smoothstep( 1.38, 1.02, d ) * 0.11;
  float cellMask = smoothstep( 0.49, 0.38, max( abs( f.x ), abs( f.y ) ) );
  return ( bowl + rim ) * presence * cellMask;
}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float orbPlanarDist = length( vOrbWorldPos.xz );
if ( uDetailActive > 0.5 && orbPlanarDist < 1450.0 ) discard;
vec3 lrocCalibrated = clamp( diffuseColor.rgb * 0.76, vec3( 0.025 ), vec3( 0.34 ) );
float orbSiteMatch = smoothstep( 8500.0, 1500.0, orbPlanarDist );
vec3 mareGroundTone = vec3( 0.129, 0.129, 0.124 );
vec3 orbBase = mix( lrocCalibrated, mix( lrocCalibrated, mareGroundTone, 0.22 ), orbSiteMatch );
// Unify colour & brightness seamlessly across the 1.6–3.1 km terrain edge while preserving LRO contrast
float orbLuma = dot( orbBase, vec3( 0.2126, 0.7152, 0.0722 ) );
float orbSeamMatch = smoothstep( 14000.0, 2600.0, orbPlanarDist );
float lrocRel = clamp( orbLuma / 0.115, 0.65, 1.45 );
vec3 orbUnified = mix( orbBase, mareGroundTone * mix( 1.0, lrocRel, 0.42 ), orbSeamMatch * 0.88 );
// Crisp greyscale crater & regolith detail out to the lunar horizon (zero fog/haze softening)
float orbDetailMask = uDetailWeight * smoothstep( 28000.0, 2200.0, orbPlanarDist );
vec2 orbW = vOrbWorldPos.xz + vec2( orbNoise( vOrbWorldPos.xz * 0.0021 ) - 0.5, orbNoise( vOrbWorldPos.xz * 0.0023 + 4.7 ) - 0.5 ) * 220.0;
vec2 orbA = vec2( orbW.x * 0.7986 - orbW.y * 0.6018, orbW.x * 0.6018 + orbW.y * 0.7986 );
vec2 orbB = vec2( orbW.x * -0.3256 - orbW.y * 0.9455, orbW.x * 0.9455 - orbW.y * 0.3256 );
float orbBroad = orbNoise( orbA * 0.0041 ) - 0.5;
float orbMid = orbNoise( orbB * 0.0173 + 3.7 ) - 0.5;
float orbFine = orbNoise( orbA * 0.067 - 5.2 ) - 0.5;
float orbCraters = orbCraterPits( orbA * 0.0062 + 1.9 ) + orbCraterPits( orbB * 0.019 - 3.4 ) * 0.7;
float orbGrain = clamp( 1.0 + orbBroad * 0.24 + orbMid * 0.18 + orbFine * 0.14 + orbCraters, 0.68, 1.28 );
diffuseColor.rgb = orbUnified * mix( 1.0, orbGrain, orbDetailMask );`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
vec3 orbCamToSurf = normalize( vOrbWorldPos - cameraPosition );
float orbSunAlign = dot( orbCamToSurf, normalize( uSunDirWorld ) );
float orbPhaseGain = mix( 0.82, 1.26, smoothstep( -0.85, 0.9, orbSunAlign ) );
reflectedLight.directDiffuse *= orbPhaseGain;`
      );
  };
}

/** Builds a crisp 3D spatial "Back to orbit" button inside XR rig space for headset ray/pinch exit. */
function buildXrBackToOrbitButton(maxAnisotropy: number): {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'XrSurfaceBackToOrbitButton';
  group.visible = false;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b1324';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '600 44px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Back to orbit', 256, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));

  const geo = new THREE.PlaneGeometry(0.42, 0.105);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    side: THREE.DoubleSide,
  });
  const hitMesh = new THREE.Mesh(geo, mat);
  hitMesh.userData = { surfaceXrAction: 'back-to-orbit' };
  group.add(hitMesh);

  group.position.set(-0.34, 1.02, -1.15);
  group.rotation.set(-0.32, 0.22, 0);

  return {
    group,
    hitMesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

/** Computes fresh crater ejecta/bowl darkening from a local crater subset (zero allocations). */
function evalSubsetCraterDarkening(
  x: number,
  z: number,
  subset: readonly LunarCraterSpec[]
): number {
  let dark = 0;
  for (let i = 0; i < subset.length; i++) {
    const c = subset[i];
    const maxR = c.radiusM + c.rimWidthM * 1.25;
    const dx = x - c.x;
    const dz = z - c.z;
    const dSq = dx * dx + dz * dz;
    if (dSq >= maxR * maxR) continue;
    const r = Math.sqrt(dSq);
    const norm = r / c.radiusM;
    const rimRatio = (r - c.radiusM) / Math.max(0.8, c.rimWidthM);
    const w =
      norm < 1.0
        ? 0.24 * (1 - norm * 0.55)
        : 0.28 * Math.exp(-rimRatio * rimRatio * 2.4);
    if (w > dark) dark = w;
  }
  return Math.min(0.35, dark);
}

/**
 * Creates the full lazy-loaded Moon Landing & Surface Walk 3D experience.
 * Reusable two-layer ground & lighting module designed for Moon first and Mars/Venus/Titan next.
 */
export function createMoonSurfaceExperience(
  options: MoonSurfaceExperienceOptions
): MoonSurfaceExperienceHandle {
  const site = getSurfaceSiteSpec('moon');
  const enableShadows = !options.isSoftwareGl;

  // Ensure keyboard controls work immediately without requiring a canvas click first
  const prevTabIndex = options.domElement.getAttribute?.('tabindex') ?? null;
  if (options.domElement.tabIndex === undefined || options.domElement.tabIndex < 0) {
    options.domElement.tabIndex = 0;
  }
  const focusSurfaceCanvas = () => {
    options.domElement.focus?.({ preventScroll: true });
  };
  focusSurfaceCanvas();

  const scene = new THREE.Scene();
  scene.name = 'LunarSurfaceWalkScene';
  scene.background = new THREE.Color(site.skyColorHex);
  // Airless world: explicitly no atmospheric fog or horizon haze
  scene.fog = null;
  if (options.environmentTexture) {
    scene.environment = options.environmentTexture;
    scene.environmentIntensity = 0.2;
  }

  const disposables: Array<{ dispose: () => void }> = [];

  // Shared uniforms for procedural world-space regolith shader + coarse hole cutout
  const detailParams = computeDetailLayerParams(options.isSoftwareGl);
  const regolithUniforms: RegolithShaderUniforms = {
    uSunDirWorld: { value: new THREE.Vector3(0.98, 0.17, -0.1) },
    uDetailBounds: {
      value: new THREE.Vector4(0, 0, detailParams.coreHalfExtentM, detailParams.halfExtentM),
    },
    uDetailActive: { value: 0 },
    uDetailWeight: { value: 0 },
  };

  // 1A. Coarse Horizon Terrain Layer (6.4 km spherical-curvature patch)
  const halfExtentM = site.patchSizeM * 0.5;
  const terrain: SurfaceTerrainField = createLunarTerrainField(site.bodyRadiusM, halfExtentM);
  const coarseSegments = options.isSoftwareGl ? 92 : 128;
  const coarseGeo = new THREE.BufferGeometry();
  const cVertPerSide = coarseSegments + 1;
  const cPositions = new Float32Array(cVertPerSide * cVertPerSide * 3);
  const cColors = new Float32Array(cVertPerSide * cVertPerSide * 3);
  const cIndices = new Uint32Array(coarseSegments * coarseSegments * 6);

  let vi = 0;
  for (let iz = 0; iz <= coarseSegments; iz++) {
    const vz = (iz / coarseSegments) * 2 - 1;
    const wz = warpTerrainCoord(vz, halfExtentM);
    for (let ix = 0; ix <= coarseSegments; ix++) {
      const ux = (ix / coarseSegments) * 2 - 1;
      const wx = warpTerrainCoord(ux, halfExtentM);
      const wy = terrain.groundHeightAt(wx, wz);

      cPositions[vi] = wx;
      cPositions[vi + 1] = wy;
      cPositions[vi + 2] = wz;

      // Neutral lunar mare grey with darker/rougher soil near fresh craters (matches orbital globe)
      const relief = terrain.localReliefAt(wx, wz);
      const dark = terrain.craterDarkeningAt(wx, wz);
      const shade = THREE.MathUtils.clamp(0.97 - dark * 0.55 + relief * 0.025, 0.6, 1.08);
      cColors[vi] = shade;
      cColors[vi + 1] = shade;
      cColors[vi + 2] = shade;
      vi += 3;
    }
  }

  let ii = 0;
  for (let iz = 0; iz < coarseSegments; iz++) {
    for (let ix = 0; ix < coarseSegments; ix++) {
      const a = iz * cVertPerSide + ix;
      const b = a + 1;
      const c = (iz + 1) * cVertPerSide + ix;
      const d = c + 1;
      cIndices[ii++] = a;
      cIndices[ii++] = c;
      cIndices[ii++] = b;
      cIndices[ii++] = b;
      cIndices[ii++] = c;
      cIndices[ii++] = d;
    }
  }
  coarseGeo.setIndex(new THREE.BufferAttribute(cIndices, 1));
  coarseGeo.setAttribute('position', new THREE.BufferAttribute(cPositions, 3));
  coarseGeo.setAttribute('color', new THREE.BufferAttribute(cColors, 3));
  coarseGeo.computeVertexNormals();
  disposables.push(coarseGeo);

  // Neutral lunar mare basalt grey (#666664 sRGB, b <= r) matched to orbital globe seam
  const terrainMat = new THREE.MeshStandardMaterial({
    color: LUNAR_MARE_BASE_COLOR_HEX,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
    transparent: true,
    opacity: 0,
  });
  applyLunarRegolithShader(terrainMat, regolithUniforms, true);
  disposables.push(terrainMat);

  // Depth material discards the coarse terrain inside detail core so coarse chords never shadow bowls
  const coarseDepthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });
  coarseDepthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uDetailBounds = regolithUniforms.uDetailBounds;
    shader.uniforms.uDetailActive = regolithUniforms.uDetailActive;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDepthWorldPos;`
      )
      .replace(
        '#include <project_vertex>',
        `vec4 dWp = modelMatrix * vec4( transformed, 1.0 );
vDepthWorldPos = dWp.xyz;
#include <project_vertex>`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec4 uDetailBounds;
uniform float uDetailActive;
varying vec3 vDepthWorldPos;`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if ( uDetailActive > 0.5 ) {
  float dBox = max( abs( vDepthWorldPos.x - uDetailBounds.x ), abs( vDepthWorldPos.z - uDetailBounds.y ) );
  if ( dBox < uDetailBounds.z ) discard;
}`
      );
  };
  disposables.push(coarseDepthMat);

  const terrainMesh = new THREE.Mesh(coarseGeo, terrainMat);
  terrainMesh.customDepthMaterial = coarseDepthMat;
  terrainMesh.receiveShadow = enableShadows;
  terrainMesh.castShadow = enableShadows;
  terrainMesh.renderOrder = 1;
  terrainMesh.visible = false;
  scene.add(terrainMesh);

  // 1B. Walker-Centered Fine Detail Terrain Layer (<= 1 m spacing, reused typed buffers)
  const dSegs = detailParams.segments;
  const dVertPerSide = dSegs + 1;
  const dVertCount = dVertPerSide * dVertPerSide;
  const dPositions = new Float32Array(dVertCount * 3);
  const dNormals = new Float32Array(dVertCount * 3);
  const dColors = new Float32Array(dVertCount * 3);
  const dIndices = new Uint32Array(dSegs * dSegs * 6);

  let dii = 0;
  for (let iz = 0; iz < dSegs; iz++) {
    for (let ix = 0; ix < dSegs; ix++) {
      const a = iz * dVertPerSide + ix;
      const b = a + 1;
      const c = (iz + 1) * dVertPerSide + ix;
      const d = c + 1;
      dIndices[dii++] = a;
      dIndices[dii++] = c;
      dIndices[dii++] = b;
      dIndices[dii++] = b;
      dIndices[dii++] = c;
      dIndices[dii++] = d;
    }
  }

  const detailGeo = new THREE.BufferGeometry();
  detailGeo.setIndex(new THREE.BufferAttribute(dIndices, 1));
  const detailPosAttr = new THREE.BufferAttribute(dPositions, 3);
  detailPosAttr.setUsage(THREE.DynamicDrawUsage);
  const detailNormAttr = new THREE.BufferAttribute(dNormals, 3);
  detailNormAttr.setUsage(THREE.DynamicDrawUsage);
  const detailColAttr = new THREE.BufferAttribute(dColors, 3);
  detailColAttr.setUsage(THREE.DynamicDrawUsage);
  detailGeo.setAttribute('position', detailPosAttr);
  detailGeo.setAttribute('normal', detailNormAttr);
  detailGeo.setAttribute('color', detailColAttr);
  disposables.push(detailGeo);

  const detailTerrainMat = new THREE.MeshStandardMaterial({
    color: LUNAR_MARE_BASE_COLOR_HEX,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });
  applyLunarRegolithShader(detailTerrainMat, regolithUniforms, false);
  disposables.push(detailTerrainMat);

  const detailTerrainMesh = new THREE.Mesh(detailGeo, detailTerrainMat);
  detailTerrainMesh.receiveShadow = enableShadows;
  detailTerrainMesh.castShadow = enableShadows;
  detailTerrainMesh.renderOrder = 1;
  detailTerrainMesh.visible = false;
  detailTerrainMesh.frustumCulled = false;
  scene.add(detailTerrainMesh);

  let detailCenterX = Number.NaN;
  let detailCenterZ = Number.NaN;
  const detailCratersScratch: LunarCraterSpec[] = [];

  const updateDetailPatchCenter = (walkerX: number, walkerZ: number) => {
    const snappedX = Math.round(walkerX * 0.5) * 2;
    const snappedZ = Math.round(walkerZ * 0.5) * 2;
    if (
      Number.isFinite(detailCenterX) &&
      Math.abs(snappedX - detailCenterX) < 6 &&
      Math.abs(snappedZ - detailCenterZ) < 6
    ) {
      return;
    }
    detailCenterX = snappedX;
    detailCenterZ = snappedZ;
    regolithUniforms.uDetailBounds.value.set(
      snappedX,
      snappedZ,
      detailParams.coreHalfExtentM,
      detailParams.halfExtentM
    );

    const half = detailParams.halfExtentM;
    const core = detailParams.coreHalfExtentM;
    const skirtSpan = Math.max(1, half - core);
    const step = detailParams.stepM;
    const invTwoStep = 1 / (2 * step);

    terrain.collectCratersInBox(
      snappedX - half - 40,
      snappedX + half + 40,
      snappedZ - half - 40,
      snappedZ + half + 40,
      detailCratersScratch
    );

    let pIdx = 0;
    for (let iz = 0; iz <= dSegs; iz++) {
      const localZ = -half + iz * step;
      const wz = snappedZ + localZ;
      const absZ = Math.abs(localZ);
      for (let ix = 0; ix <= dSegs; ix++) {
        const localX = -half + ix * step;
        const wx = snappedX + localX;
        const boxDist = Math.max(Math.abs(localX), absZ);

        // Skirt tapers cleanly beneath coarse patch outside coreHalfExtentM so zero seam gaps appear
        const skirtT = boxDist > core ? Math.min(1, (boxDist - core) / skirtSpan) : 0;
        const wy =
          terrain.groundHeightWithSubsetAt(wx, wz, detailCratersScratch) -
          skirtT * skirtT * 0.55;

        dPositions[pIdx] = wx;
        dPositions[pIdx + 1] = wy;
        dPositions[pIdx + 2] = wz;

        const dark = evalSubsetCraterDarkening(wx, wz, detailCratersScratch);
        const shade = THREE.MathUtils.clamp(0.97 - dark * 0.62 + wy * 0.015, 0.56, 1.08);
        dColors[pIdx] = shade;
        dColors[pIdx + 1] = shade;
        dColors[pIdx + 2] = shade;
        pIdx += 3;
      }
    }

    // Fast in-place finite-difference vertex normals across detail grid (zero allocation)
    const stride = dVertPerSide * 3;
    for (let iz = 0; iz <= dSegs; iz++) {
      const izPrev = iz > 0 ? iz - 1 : 0;
      const izNext = iz < dSegs ? iz + 1 : dSegs;
      for (let ix = 0; ix <= dSegs; ix++) {
        const ixPrev = ix > 0 ? ix - 1 : 0;
        const ixNext = ix < dSegs ? ix + 1 : dSegs;
        const base = (iz * dVertPerSide + ix) * 3;
        const hL = dPositions[iz * stride + ixPrev * 3 + 1];
        const hR = dPositions[iz * stride + ixNext * 3 + 1];
        const hD = dPositions[izPrev * stride + ix * 3 + 1];
        const hU = dPositions[izNext * stride + ix * 3 + 1];
        const nx = (hL - hR) * invTwoStep;
        const ny = 1;
        const nz = (hD - hU) * invTwoStep;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        dNormals[base] = nx / nLen;
        dNormals[base + 1] = ny / nLen;
        dNormals[base + 2] = nz / nLen;
      }
    }

    detailPosAttr.needsUpdate = true;
    detailNormAttr.needsUpdate = true;
    detailColAttr.needsUpdate = true;
    detailGeo.computeBoundingSphere();
  };

  updateDetailPatchCenter(0, 0);

  // 2. Scattered Lunar Rocks (4 broken dusty basalt/breccia shapes matching mare soil tone + soft base collars)
  const createRockSoilRingTexture = (): THREE.CanvasTexture => {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(size, size);
      const data = img.data;
      const half = size * 0.5;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = (x + 0.5 - half) / half;
          const dy = (y + 0.5 - half) / half;
          const r = Math.hypot(dx, dy);
          // Smooth radial alpha falloff with zero visible outer edge; colour comes from lit material
          const alpha = r >= 0.92 ? 0 : Math.pow(1 - smoothstepJS(0.1, 0.92, r), 2.1);
          const idx = (y * size + x) * 4;
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
          data[idx + 3] = Math.round(alpha * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const rockCount = options.isSoftwareGl ? 240 : 480;
  const rockGeos: THREE.BufferGeometry[] = [];
  for (let v = 0; v < LUNAR_ROCK_VARIANT_COUNT; v++) {
    const rg = buildLunarRockGeometry(v);
    rockGeos.push(rg);
    disposables.push(rg);
  }

  const rockMat = new THREE.MeshStandardMaterial({
    color: LUNAR_ROCK_BASE_COLOR_HEX,
    vertexColors: true,
    roughness: 0.99,
    metalness: 0.0,
    envMapIntensity: 0.0,
  });
  rockMat.customProgramCacheKey = () => 'lunar-rock-basalt-v3';
  rockMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRockWorldPos;
varying vec3 vRockWorldNorm;`
      )
      .replace(
        '#include <project_vertex>',
        `vec4 rwPos = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  rwPos = instanceMatrix * rwPos;
#endif
rwPos = modelMatrix * rwPos;
vRockWorldPos = rwPos.xyz;
vec3 rwNorm = objectNormal;
#ifdef USE_INSTANCING
  rwNorm = mat3( instanceMatrix ) * rwNorm;
#endif
vRockWorldNorm = normalize( mat3( modelMatrix ) * rwNorm );
#include <project_vertex>`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRockWorldPos;
varying vec3 vRockWorldNorm;
float rockHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float rockNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( rockHash( i ), rockHash( i + vec2( 1.0, 0.0 ) ), u.x ),
    mix( rockHash( i + vec2( 0.0, 1.0 ) ), rockHash( i + vec2( 1.0, 1.0 ) ), u.x ),
    u.y
  );
}
float rockRelief( vec3 wp ) {
  float a = rockNoise( wp.xz * 19.3 + wp.y * 13.7 );
  float b = rockNoise( wp.zy * 37.1 - wp.x * 23.3 );
  float c = rockNoise( wp.xy * 61.7 + wp.z * 41.9 );
  return a * 0.55 + b * 0.30 + c * 0.15;
}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float rockDist = length( vRockWorldPos - cameraPosition );
float rockFade = smoothstep( 46.0, 2.5, rockDist );
float rGrainA = rockNoise( vRockWorldPos.xz * 14.3 + vRockWorldPos.y * 9.7 ) - 0.5;
float rGrainB = rockNoise( vRockWorldPos.zy * 28.1 - vRockWorldPos.x * 17.3 ) - 0.5;
float rPore = smoothstep( 0.24, 0.07, rockNoise( vRockWorldPos.xy * 36.0 + vRockWorldPos.z * 23.0 ) );
float rDustTop = smoothstep( 0.20, 0.88, vRockWorldNorm.y );
// Blend dusty top toward actual linear mare soil tone (0.129, 0.129, 0.124) — calm even grey
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.129, 0.129, 0.124 ), rDustTop * 0.26 );
diffuseColor.rgb *= clamp( 1.0 + ( rGrainA * ${LUNAR_ROCK_GRAIN_A_AMP.toFixed(2)} + rGrainB * ${LUNAR_ROCK_GRAIN_B_AMP.toFixed(2)} - rPore * ${LUNAR_ROCK_PORE_AMP.toFixed(2)} ) * rockFade, ${LUNAR_ROCK_SHADE_MIN.toFixed(2)}, ${LUNAR_ROCK_SHADE_MAX.toFixed(2)} );`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = clamp( 0.95 + ( rockRelief( vRockWorldPos ) - 0.5 ) * 0.06, 0.95, 1.0 );`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float rEps = clamp( rockDist * 0.004, 0.008, 0.04 );
float rhC = rockRelief( vRockWorldPos );
float rhX = rockRelief( vRockWorldPos + vec3( rEps, 0.0, 0.0 ) );
float rhY = rockRelief( vRockWorldPos + vec3( 0.0, rEps, 0.0 ) );
float rhZ = rockRelief( vRockWorldPos + vec3( 0.0, 0.0, rEps ) );
vec3 rGradWorld = clamp( vec3( ( rhC - rhX ) / rEps, ( rhC - rhY ) / rEps, ( rhC - rhZ ) / rEps ), vec3( -4.0 ), vec3( 4.0 ) );
vec3 rGradView = ( viewMatrix * vec4( rGradWorld, 0.0 ) ).xyz;
normal = normalize( normal + rGradView * ${LUNAR_ROCK_NORMAL_STRENGTH.toFixed(3)} * rockFade );`
      );
  };
  disposables.push(rockMat);

  const rockSoilRingTex = createRockSoilRingTexture();
  const rockSoilRingGeo = new THREE.PlaneGeometry(1, 1);
  rockSoilRingGeo.rotateX(-Math.PI / 2);
  const rockSoilRingMat = new THREE.MeshStandardMaterial({
    color: LUNAR_ROCK_RING_COLOR_HEX,
    map: rockSoilRingTex,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.0,
    transparent: true,
    opacity: LUNAR_ROCK_RING_DAY_OPACITY,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  disposables.push(rockSoilRingTex, rockSoilRingGeo, rockSoilRingMat);

  const rocksGroup = new THREE.Group();
  rocksGroup.name = 'LunarRocksGroup';
  const rockBuckets: Array<Array<{ matrix: THREE.Matrix4; tint: number }>> = Array.from(
    { length: LUNAR_ROCK_VARIANT_COUNT },
    () => []
  );
  const ringMatrices: THREE.Matrix4[] = [];
  {
    let rSeed = 20190720;
    const rRand = () => {
      rSeed = (rSeed * 1664525 + 1013904223) >>> 0;
      return rSeed / 4294967296;
    };
    const dummy = new THREE.Object3D();
    const ringDummy = new THREE.Object3D();
    const upVec = new THREE.Vector3(0, 1, 0);
    const surfNorm = new THREE.Vector3();
    for (let i = 0; i < rockCount; i++) {
      const ang = rRand() * Math.PI * 2;
      const dist = 4.8 + Math.pow(rRand(), 1.45) * 260;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      const gy = terrain.groundHeightAt(rx, rz);
      const scaleBase = rRand() < 0.82 ? 0.22 + rRand() * 0.65 : 0.9 + rRand() * 1.9;
      // Deeper buried base so rocks sit naturally in the lunar dust instead of resting on top
      dummy.position.set(rx, gy - scaleBase * LUNAR_ROCK_BASE_SINK_FRAC, rz);
      dummy.rotation.set(rRand() * 0.6, rRand() * Math.PI * 2, rRand() * 0.6);
      const sx = scaleBase * (0.8 + rRand() * 0.5);
      const sy = scaleBase * (0.55 + rRand() * 0.5);
      const sz = scaleBase * (0.8 + rRand() * 0.5);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rockBuckets[i % LUNAR_ROCK_VARIANT_COUNT].push({
        matrix: dummy.matrix.clone(),
        tint: 0.78 + ((i * 37) % 23) * 0.0095,
      });

      if (scaleBase >= LUNAR_ROCK_RING_MIN_SCALE) {
        const nrm = terrain.groundNormalAt(rx, rz);
        surfNorm.set(nrm.x, nrm.y, nrm.z).normalize();
        ringDummy.position.set(rx, gy + 0.008, rz);
        ringDummy.quaternion.setFromUnitVectors(upVec, surfNorm);
        const baseDia = 0.36 * LUNAR_ROCK_RING_SCALE_MULT;
        ringDummy.scale.set(sx * baseDia, 1, sz * baseDia);
        ringDummy.updateMatrix();
        ringMatrices.push(ringDummy.matrix.clone());
      }
    }
  }
  const _rockColorScratch = new THREE.Color();
  for (let v = 0; v < LUNAR_ROCK_VARIANT_COUNT; v++) {
    const items = rockBuckets[v];
    if (items.length === 0) continue;
    const inst = new THREE.InstancedMesh(rockGeos[v], rockMat, items.length);
    inst.castShadow = enableShadows;
    inst.receiveShadow = enableShadows;
    for (let i = 0; i < items.length; i++) {
      inst.setMatrixAt(i, items[i].matrix);
      const tv = items[i].tint;
      _rockColorScratch.setRGB(tv, tv, tv * 0.985);
      inst.setColorAt(i, _rockColorScratch);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    rocksGroup.add(inst);
  }
  const rockSoilRingInst = new THREE.InstancedMesh(rockSoilRingGeo, rockSoilRingMat, ringMatrices.length);
  rockSoilRingInst.name = 'LunarRockSoilRings';
  rockSoilRingInst.castShadow = false;
  rockSoilRingInst.receiveShadow = false;
  rockSoilRingInst.renderOrder = 2;
  for (let i = 0; i < ringMatrices.length; i++) {
    rockSoilRingInst.setMatrixAt(i, ringMatrices[i]);
  }
  rockSoilRingInst.instanceMatrix.needsUpdate = true;
  rocksGroup.add(rockSoilRingInst);
  const rockInst = rocksGroup;
  rockInst.visible = false;
  scene.add(rockInst);

  // 3. Real Sun + Earth Sky Dome (Earth computed at ~1.9 deg, opposite phase)
  const initialSky: LunarSurfaceSkyState = computeLunarSurfaceSkyState(
    options.system,
    options.simDays,
    site.latDeg,
    site.lonDeg
  );
  const skyDome: LunarSkyDomeHandle = buildLunarSkyDome(
    '/nasa/maps/earth.jpg',
    options.maxAnisotropy
  );
  disposables.push(skyDome);
  scene.add(skyDome.root);

  // 4. Apollo 11 Hardware (LM Eagle Descent Stage, Flag, LRRR, PSEP, Bootprints)
  const hardware: Apollo11HardwareHandle = buildApollo11SiteHardware(
    terrain,
    initialSky.earthDirLocal,
    options.maxAnisotropy,
    enableShadows
  );
  disposables.push(hardware);
  hardware.root.visible = false;
  scene.add(hardware.root);

  // 5. Orbital Descent Moon Globe (NASA LROC 2k sRGB + LOLA 1k height bump) tangent at Tranquility Base (0, 0, 0)
  const orbitalFallbackTex = new THREE.DataTexture(
    new Uint8Array([140, 136, 129, 255]),
    1,
    1,
    THREE.RGBAFormat
  );
  orbitalFallbackTex.colorSpace = THREE.SRGBColorSpace;
  orbitalFallbackTex.needsUpdate = true;
  disposables.push(orbitalFallbackTex);

  const orbitalMoonGeo = buildAdaptiveOrbitalGlobeGeometry(
    site.bodyRadiusM,
    site.latDeg,
    site.lonDeg
  );
  disposables.push(orbitalMoonGeo);
  const orbitalMoonMat = new THREE.MeshStandardMaterial({
    map: orbitalFallbackTex,
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.0,
    bumpMap: null,
    bumpScale: 0.025,
    polygonOffset: true,
    polygonOffsetFactor: 3,
    polygonOffsetUnits: 6,
    transparent: false,
    opacity: 1,
    depthWrite: true,
  });
  applyOrbitalGlobeShader(orbitalMoonMat, regolithUniforms);
  disposables.push(orbitalMoonMat);

  const fullAnisotropy = Math.max(1, options.maxAnisotropy);
  const configureColorTexture = (tex: THREE.Texture) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = fullAnisotropy;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  };
  const configureHeightTexture = (tex: THREE.Texture) => {
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = fullAnisotropy;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  };

  let warnedMissingOrbitalMap = false;
  const warnMissingOrbitalMapOnce = (failedUrl: string) => {
    if (warnedMissingOrbitalMap) return;
    warnedMissingOrbitalMap = true;
    console.warn(
      `[MoonSurface] Missing orbital Moon map (${failedUrl}); keeping fallback lunar surface appearance.`
    );
  };

  const texLoader = new THREE.TextureLoader();
  const moonOrbitalTex = texLoader.load(
    site.globalMapUrl,
    (loadedTex) => {
      capTextureForDevice(loadedTex);
      configureColorTexture(loadedTex);
      loadedTex.needsUpdate = true;
      orbitalMoonMat.map = loadedTex;
      orbitalMoonMat.needsUpdate = true;
    },
    undefined,
    () => {
      warnMissingOrbitalMapOnce(site.globalMapUrl);
      const legacyTex = texLoader.load(
        '/nasa/maps/moon.jpg',
        (fallbackLoaded) => {
          capTextureForDevice(fallbackLoaded);
          configureColorTexture(fallbackLoaded);
          fallbackLoaded.needsUpdate = true;
          orbitalMoonMat.map = fallbackLoaded;
          orbitalMoonMat.needsUpdate = true;
        },
        undefined,
        () => {
          orbitalMoonMat.map = orbitalFallbackTex;
          orbitalMoonMat.needsUpdate = true;
        }
      );
      configureColorTexture(legacyTex);
      disposables.push(legacyTex);
    }
  );
  configureColorTexture(moonOrbitalTex);
  disposables.push(moonOrbitalTex);

  let moonHeightTex: THREE.Texture | null = null;
  if (site.globalHeightMapUrl) {
    const heightUrl = site.globalHeightMapUrl;
    moonHeightTex = texLoader.load(
      heightUrl,
      (loadedHeightTex) => {
        capTextureForDevice(loadedHeightTex);
        configureHeightTexture(loadedHeightTex);
        loadedHeightTex.needsUpdate = true;
        orbitalMoonMat.bumpMap = loadedHeightTex;
        orbitalMoonMat.bumpScale = 0.025;
        orbitalMoonMat.needsUpdate = true;
      },
      undefined,
      () => {
        warnMissingOrbitalMapOnce(heightUrl);
        orbitalMoonMat.bumpMap = null;
        orbitalMoonMat.needsUpdate = true;
      }
    );
    configureHeightTexture(moonHeightTex);
    disposables.push(moonHeightTex);
  }
  orbitalMoonMat.userData = {
    colorTexture: moonOrbitalTex,
    bumpTexture: moonHeightTex,
  };

  const orbitalPivot = new THREE.Group();
  orbitalPivot.position.set(0, -site.bodyRadiusM, 0);
  const orbitalMesh = new THREE.Mesh(orbitalMoonGeo, orbitalMoonMat);
  orbitalMesh.name = 'OrbitalMoonGlobeMesh';
  orbitalMesh.renderOrder = 0;
  orbitalPivot.add(orbitalMesh);
  scene.add(orbitalPivot);

  // 6. Lighting: Crisp yet softly feathered Apollo 11 shadows (2048 desktop / 1024 phone & software GL)
  const isPhoneViewport =
    typeof window !== 'undefined' &&
    ((typeof window.innerWidth === 'number' && window.innerWidth > 0 && window.innerWidth < 768) ||
      Boolean(window.matchMedia?.('(pointer: coarse)')?.matches));
  let currentShadowMapSize = computeShadowMapSize(options.isSoftwareGl, isPhoneViewport);
  let emaFrameMs = 16.7;
  let slowFrameCount = 0;
  let shadowDowngraded = false;

  const sunLight = new THREE.DirectionalLight(0xfffdf8, 3.25);
  sunLight.castShadow = enableShadows;
  sunLight.shadow.mapSize.set(currentShadowMapSize, currentShadowMapSize);
  sunLight.shadow.camera.near = 60;
  sunLight.shadow.camera.far = 360;
  sunLight.shadow.camera.left = -SHADOW_CAMERA_HALF_EXTENT_M;
  sunLight.shadow.camera.right = SHADOW_CAMERA_HALF_EXTENT_M;
  sunLight.shadow.camera.top = SHADOW_CAMERA_HALF_EXTENT_M;
  sunLight.shadow.camera.bottom = -SHADOW_CAMERA_HALF_EXTENT_M;
  sunLight.shadow.camera.updateProjectionMatrix();
  sunLight.shadow.radius = 2.5;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Dedicated dim cool Earthshine light (strictly active only during lunar night, never casts shadows)
  const earthshineLight = new THREE.DirectionalLight(0x8bb2ea, 0);
  earthshineLight.castShadow = false;
  scene.add(earthshineLight);
  scene.add(earthshineLight.target);

  // Subtle neutral-warm regolith self-bounce (cool Earthshine fill applied ONLY in lunar night)
  const bounceLight = new THREE.HemisphereLight(0x282622, 0x1a1816, 0.22);
  scene.add(bounceLight);

  // 7. WebXR spatial "Back to orbit" button attached to xrRig when presenting
  const xrBackButton = buildXrBackToOrbitButton(options.maxAnisotropy);
  disposables.push(xrBackButton);

  // 8. State machine: descending -> surface -> ascending
  let phase: 'descending' | 'surface' | 'ascending' = 'descending';
  let descentElapsedSec = 0;
  let ascentElapsedSec = 0;
  let starsVisible = false;
  let apollo11LightActive = false;
  let exitDispatched = false;
  const astronaut: AstronautLocomotionState = createInitialAstronautState(
    0,
    11.5,
    0, // facing -Z toward Lunar Module Eagle's porch & ladder
    -0.05
  );

  // Input trackers
  const keysDown = new Set<string>();
  let jumpQueued = false;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let isPointerDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let activeDragPointerId: number | null = null;
  let xrJumpHeld = false;
  let xrSnapTurnCooldown = 0;
  let lastTelemetryPushMs = 0;
  let forceTelemetryPush = true;

  const applyLookDelta = (dxPx: number, dyPx: number) => {
    const sensitivity = 0.0032;
    astronaut.yawRad -= dxPx * sensitivity;
    astronaut.pitchRad = THREE.MathUtils.clamp(
      astronaut.pitchRad - dyPx * sensitivity,
      LUNAR_MIN_PITCH_RAD,
      LUNAR_MAX_PITCH_RAD
    );
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    const target = ev.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    if (isSurfaceWalkMovementCode(ev.code)) {
      keysDown.add(ev.code);
      ev.preventDefault?.();
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
      if (ev.code === 'Space' && !ev.repeat) {
        jumpQueued = true;
      }
    }
  };

  const onKeyUp = (ev: KeyboardEvent) => {
    if (isSurfaceWalkMovementCode(ev.code)) {
      keysDown.delete(ev.code);
      ev.stopPropagation?.();
      ev.stopImmediatePropagation?.();
    } else {
      keysDown.delete(ev.code);
    }
  };

  const onWindowBlur = () => {
    keysDown.clear();
  };

  const onPointerDown = (ev: PointerEvent) => {
    focusSurfaceCanvas();
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    isPointerDragging = true;
    activeDragPointerId = ev.pointerId;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
  };

  const onPointerMove = (ev: PointerEvent) => {
    if (!isPointerDragging || ev.pointerId !== activeDragPointerId) return;
    const dx = ev.clientX - lastPointerX;
    const dy = ev.clientY - lastPointerY;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    if (phase === 'surface') {
      applyLookDelta(dx, dy);
    }
  };

  const onPointerUp = (ev: PointerEvent) => {
    if (ev.pointerId === activeDragPointerId) {
      isPointerDragging = false;
      activeDragPointerId = null;
    }
  };

  // Register on window in capture phase so walk keys reach locomotion first and never trigger app shortcuts
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onWindowBlur);
  options.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  let latestSkyState: LunarSurfaceSkyState = initialSky;
  let refreshLightingNow: (() => void) | null = null;

  const touchStartLanding = () => {
    if (phase === 'surface') return;
    phase = 'surface';
    forceTelemetryPush = true;
    orbitalPivot.visible = true;
    orbitalPivot.position.y = -site.bodyRadiusM;
    orbitalMoonMat.transparent = false;
    orbitalMoonMat.opacity = 1;
    terrainMesh.visible = true;
    terrainMat.transparent = true;
    terrainMat.opacity = 1;
    terrainMat.depthWrite = true;
    terrainMat.polygonOffset = true;
    detailTerrainMesh.visible = true;
    regolithUniforms.uDetailActive.value = 1;
    regolithUniforms.uDetailWeight.value = 1;
    rockInst.visible = true;
    hardware.root.visible = true;
    options.camera.near = 0.28;
    options.camera.far = 25_000;
    options.camera.updateProjectionMatrix();
    focusSurfaceCanvas();
  };

  const commands: SurfaceWalkCommandBridge = {
    skipToSurface: () => {
      touchStartLanding();
    },
    triggerBounce: () => {
      if (phase === 'surface') {
        jumpQueued = true;
      }
      focusSurfaceCanvas();
    },
    toggleStars: () => {
      starsVisible = !starsVisible;
      forceTelemetryPush = true;
      focusSurfaceCanvas();
      return starsVisible;
    },
    toggleApollo11Light: () => {
      apollo11LightActive = !apollo11LightActive;
      forceTelemetryPush = true;
      refreshLightingNow?.();
      focusSurfaceCanvas();
      return apollo11LightActive;
    },
    requestBackToOrbit: () => {
      if (phase === 'ascending' || exitDispatched) return;
      if (phase === 'descending') {
        exitDispatched = true;
        options.onCompleteExit();
        return;
      }
      phase = 'ascending';
      ascentElapsedSec = 0;
    },
    setTouchMoveVector: (x: number, y: number) => {
      touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
      touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
    },
    addLookDelta: (dxPx: number, dyPx: number) => {
      if (phase === 'surface') {
        applyLookDelta(dxPx, dyPx);
      }
    },
  };

  // Pre-allocated scratch objects for zero-GC tick loop
  const _skyAnchor = new THREE.Vector3();
  const _xrFwd = new THREE.Vector3();
  const _xrRight = new THREE.Vector3();
  const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _xrRaycaster = new THREE.Raycaster();
  const _worldUp = new THREE.Vector3(0, 1, 0);
  const apollo11SunDir = computeApollo11SunDirLocal();
  const apollo11EphemerisSky = computeLunarSurfaceSkyState(
    options.system,
    APOLLO11_FIRST_STEP_SIM_DAYS,
    site.latDeg,
    site.lonDeg
  );
  const apollo11EarthLitFraction = computeRealEarthLitFractionAtUtcMs(APOLLO11_FIRST_STEP_UTC_MS);
  const _effectiveSkyState: LunarSurfaceSkyState = {
    ...initialSky,
    sunDirLocal: { ...initialSky.sunDirLocal },
    earthDirLocal: { ...initialSky.earthDirLocal },
    sunFromEarthDirLocal: { ...initialSky.sunFromEarthDirLocal },
  };

  const resolveEffectiveSkyState = (skyState: LunarSurfaceSkyState): {
    effective: LunarSurfaceSkyState;
    isLunarNight: boolean;
  } => {
    const isRealNight = skyState.sunElevationDeg <= 0.5;
    if (apollo11LightActive) {
      _effectiveSkyState.earthDirLocal.x = apollo11EphemerisSky.earthDirLocal.x;
      _effectiveSkyState.earthDirLocal.y = apollo11EphemerisSky.earthDirLocal.y;
      _effectiveSkyState.earthDirLocal.z = apollo11EphemerisSky.earthDirLocal.z;
      _effectiveSkyState.earthAngularDiameterDeg = apollo11EphemerisSky.earthAngularDiameterDeg;
      _effectiveSkyState.earthLitFraction = apollo11EarthLitFraction;
      _effectiveSkyState.moonLitFraction = 1 - apollo11EarthLitFraction;
      _effectiveSkyState.sunDirLocal.x = apollo11SunDir.x;
      _effectiveSkyState.sunDirLocal.y = apollo11SunDir.y;
      _effectiveSkyState.sunDirLocal.z = apollo11SunDir.z;
      _effectiveSkyState.sunElevationDeg = APOLLO11_SUN_ELEVATION_DEG;
      _effectiveSkyState.sunAzimuthDeg = 84;
      _effectiveSkyState.sunFromEarthDirLocal.x = apollo11SunDir.x;
      _effectiveSkyState.sunFromEarthDirLocal.y = apollo11SunDir.y;
      _effectiveSkyState.sunFromEarthDirLocal.z = apollo11SunDir.z;
      return { effective: _effectiveSkyState, isLunarNight: isRealNight };
    }

    _effectiveSkyState.earthDirLocal.x = skyState.earthDirLocal.x;
    _effectiveSkyState.earthDirLocal.y = skyState.earthDirLocal.y;
    _effectiveSkyState.earthDirLocal.z = skyState.earthDirLocal.z;
    _effectiveSkyState.earthAngularDiameterDeg = skyState.earthAngularDiameterDeg;
    _effectiveSkyState.moonLitFraction = skyState.moonLitFraction;
    _effectiveSkyState.earthLitFraction = skyState.earthLitFraction;
    _effectiveSkyState.sunDirLocal.x = skyState.sunDirLocal.x;
    _effectiveSkyState.sunDirLocal.y = skyState.sunDirLocal.y;
    _effectiveSkyState.sunDirLocal.z = skyState.sunDirLocal.z;
    _effectiveSkyState.sunElevationDeg = skyState.sunElevationDeg;
    _effectiveSkyState.sunAzimuthDeg = skyState.sunAzimuthDeg;
    _effectiveSkyState.sunFromEarthDirLocal.x = skyState.sunFromEarthDirLocal.x;
    _effectiveSkyState.sunFromEarthDirLocal.y = skyState.sunFromEarthDirLocal.y;
    _effectiveSkyState.sunFromEarthDirLocal.z = skyState.sunFromEarthDirLocal.z;
    return { effective: _effectiveSkyState, isLunarNight: isRealNight };
  };

  const updateLightingAndSky = (
    skyState: LunarSurfaceSkyState,
    anchorX: number,
    anchorY: number,
    anchorZ: number
  ) => {
    const { effective } = resolveEffectiveSkyState(skyState);
    const sunUp = effective.sunElevationDeg > 0.5;
    // Snap shadow anchor in exact shadow-texel increments so shadows follow smoothly without edge shimmer
    const texelSizeM = (SHADOW_CAMERA_HALF_EXTENT_M * 2) / currentShadowMapSize;
    const shadowAnchorX = Math.round(anchorX / texelSizeM) * texelSizeM;
    const shadowAnchorZ = Math.round(anchorZ / texelSizeM) * texelSizeM;

    if (sunUp) {
      sunLight.color.setHex(0xfffdf8);
      const sunIntensity =
        effective.sunElevationDeg < 6
          ? 2.55
          : effective.sunElevationDeg <= 14
            ? 2.75
            : Math.max(2.52, 2.75 - (effective.sunElevationDeg - 14) * 0.004);
      sunLight.intensity = sunIntensity;
      sunLight.position.set(
        shadowAnchorX + effective.sunDirLocal.x * 220,
        anchorY + Math.max(8, effective.sunDirLocal.y * 220),
        shadowAnchorZ + effective.sunDirLocal.z * 220
      );
      earthshineLight.intensity = 0;
      regolithUniforms.uSunDirWorld.value.set(
        effective.sunDirLocal.x,
        effective.sunDirLocal.y,
        effective.sunDirLocal.z
      );
      bounceLight.color.setHex(0x282622);
      bounceLight.groundColor.setHex(0x1a1816);
      bounceLight.intensity = 0.18;
      rockSoilRingMat.opacity = LUNAR_ROCK_RING_DAY_OPACITY;
    } else {
      // Lunar night only: dim cool blue-grey Earthshine scaled directly by the Earth phase shown
      sunLight.intensity = 0;
      earthshineLight.color.setHex(0x7ea6dc);
      earthshineLight.intensity = 0.24 + 0.58 * effective.earthLitFraction;
      earthshineLight.position.set(
        shadowAnchorX + effective.earthDirLocal.x * 220,
        anchorY + Math.max(24, effective.earthDirLocal.y * 220),
        shadowAnchorZ + effective.earthDirLocal.z * 220
      );
      earthshineLight.target.position.set(shadowAnchorX, anchorY, shadowAnchorZ);
      earthshineLight.target.updateMatrixWorld();

      regolithUniforms.uSunDirWorld.value.set(
        effective.earthDirLocal.x,
        effective.earthDirLocal.y,
        effective.earthDirLocal.z
      );
      bounceLight.color.setHex(0x2a3e5c);
      bounceLight.groundColor.setHex(0x121926);
      bounceLight.intensity = 0.24;
      rockSoilRingMat.opacity = LUNAR_ROCK_RING_NIGHT_OPACITY;
    }
    sunLight.target.position.set(shadowAnchorX, anchorY, shadowAnchorZ);
    sunLight.target.updateMatrixWorld();

    _skyAnchor.set(anchorX, anchorY, anchorZ);
    skyDome.update(effective, _skyAnchor, starsVisible);
  };

  refreshLightingNow = () => {
    updateLightingAndSky(
      latestSkyState,
      astronaut.x,
      terrain.groundHeightAt(astronaut.x, astronaut.z),
      astronaut.z
    );
  };

  // Seed initial lighting & orbital camera planes immediately so inspection tests & frame 1 are consistent
  updateLightingAndSky(initialSky, astronaut.x, terrain.groundHeightAt(astronaut.x, astronaut.z), astronaut.z);
  options.camera.near = 250;
  options.camera.far = 4_200_000;
  options.camera.updateProjectionMatrix();

  const updateFrame: MoonSurfaceExperienceHandle['updateFrame'] = ({
    dtSec,
    simDays,
    system,
    isXrPresenting,
    xrSession,
    xrRig,
    xrCamera,
  }) => {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    if (
      enableShadows &&
      (isXrPresenting || isPhoneViewport) &&
      !shadowDowngraded &&
      currentShadowMapSize > 512 &&
      phase === 'surface'
    ) {
      emaFrameMs = emaFrameMs * 0.9 + dtSec * 1000 * 0.1;
      if (emaFrameMs > 28) {
        slowFrameCount++;
        if (slowFrameCount >= 24) {
          shadowDowngraded = true;
          currentShadowMapSize = 512;
          sunLight.shadow.mapSize.set(512, 512);
          sunLight.shadow.map?.dispose();
          sunLight.shadow.map = null;
          sunLight.shadow.needsUpdate = true;
        }
      } else {
        slowFrameCount = Math.max(0, slowFrameCount - 1);
      }
    }
    const skyState = computeLunarSurfaceSkyState(system, simDays, site.latDeg, site.lonDeg);
    latestSkyState = skyState;

    let telemetryAltitudeM = 0;
    let telemetryVerticalSpeedMs = 0;
    let telemetryDescentProgress = 1;

    if (phase === 'descending') {
      if (isXrPresenting) {
        touchStartLanding();
      } else {
        descentElapsedSec += dt;
        const sample = evaluateDescentProfile(
          descentElapsedSec,
          site.descentDurationSec,
          site.orbitAltitudeM
        );
        telemetryAltitudeM = sample.altitudeM;
        telemetryVerticalSpeedMs = sample.verticalSpeedMs;
        telemetryDescentProgress = sample.progress;

        // Keep orbital Moon globe opaque underneath throughout descent until terrain patch covers the lunar horizon
        orbitalMoonMat.transparent = false;
        orbitalMoonMat.opacity = 1;
        orbitalMoonMat.depthWrite = true;

        const detailWeight = computeDescentDetailWeight(sample.altitudeM);
        regolithUniforms.uDetailWeight.value = detailWeight;

        // Keep terrainMat.transparent & polygonOffset stable throughout the entire descent so WebGL
        // never switches render lists mid-descent (opaque switch happens once on touchdown).
        terrainMat.transparent = true;
        terrainMat.polygonOffset = true;

        if (sample.altitudeM > DETAIL_FADE_START_M) {
          orbitalPivot.visible = true;
          orbitalPivot.position.y = -site.bodyRadiusM;
          terrainMesh.visible = false;
          terrainMat.opacity = 0;
          terrainMat.depthWrite = false;
          detailTerrainMesh.visible = false;
          regolithUniforms.uDetailActive.value = 0;
          rockInst.visible = false;
          hardware.root.visible = false;
        } else {
          // Smoothly fade coarse crater terrain & greyscale regolith detail in from 5 km -> 350 m.
          // Keep the colour-matched orbital globe flush at -bodyRadiusM (inner core discarded below 350 m)
          // so the 1.6–3.1 km terrain edge feather blends seamlessly to the horizon with zero cliff or seam.
          const terrainOpacity = detailWeight;
          orbitalPivot.visible = true;
          orbitalPivot.position.y = -site.bodyRadiusM;

          terrainMesh.visible = true;
          terrainMat.opacity = terrainOpacity;
          terrainMat.depthWrite = terrainOpacity >= 0.999;

          const showFine = sample.altitudeM <= DETAIL_FADE_END_M;
          detailTerrainMesh.visible = showFine;
          regolithUniforms.uDetailActive.value = showFine ? 1 : 0;
          rockInst.visible = sample.altitudeM <= 750;
          hardware.root.visible = sample.altitudeM <= 900;
        }

        const clip = computeDescentClipPlanes(sample.altitudeM, site.bodyRadiusM);
        if (
          Math.abs(options.camera.near - clip.near) > 1e-4 ||
          Math.abs(options.camera.far - clip.far) > 0.1
        ) {
          options.camera.near = clip.near;
          options.camera.far = clip.far;
          options.camera.updateProjectionMatrix();
        }

        const groundY = terrain.groundHeightAt(astronaut.x, astronaut.z);
        const camY = groundY + site.eyeHeightM + sample.altitudeM;
        const camZ = astronaut.z + sample.downrangeOffsetM;
        options.camera.position.set(astronaut.x, camY, camZ);
        _camEuler.set(-sample.pitchDownRad, astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_camEuler);
        options.camera.updateMatrixWorld(true);

        updateLightingAndSky(skyState, astronaut.x, groundY, astronaut.z);

        if (sample.progress >= 1) {
          touchStartLanding();
        }
      }
    }

    if (phase === 'surface') {
      terrainMat.transparent = true;
      terrainMat.opacity = 1;
      terrainMat.depthWrite = true;
      terrainMat.polygonOffset = true;
      terrainMesh.visible = true;
      detailTerrainMesh.visible = true;
      regolithUniforms.uDetailActive.value = 1;
      regolithUniforms.uDetailWeight.value = 1;
      orbitalPivot.visible = true;
      orbitalPivot.position.y = -site.bodyRadiusM;
      rockInst.visible = true;
      hardware.root.visible = true;

      if (isXrPresenting) {
        if (xrBackButton.group.parent !== xrRig) {
          xrRig.add(xrBackButton.group);
        }
        xrBackButton.group.visible = true;

        let moveFwd = touchMoveY;
        let moveRight = touchMoveX;
        let jumpNow = jumpQueued;
        jumpQueued = false;

        if (xrSession) {
          xrSnapTurnCooldown = Math.max(0, xrSnapTurnCooldown - dt);
          for (const src of xrSession.inputSources) {
            const gp = src.gamepad;
            if (!gp) continue;
            const axX = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] ?? 0;
            const axY = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] ?? 0;
            if (src.handedness === 'right') {
              if (Math.abs(axX) > 0.65 && xrSnapTurnCooldown <= 0) {
                xrRig.rotation.y -= Math.sign(axX) * (Math.PI / 6);
                xrSnapTurnCooldown = 0.28;
              }
            } else {
              if (Math.abs(axY) > 0.15) moveFwd += -axY;
              if (Math.abs(axX) > 0.15) moveRight += axX;
            }
            const jumpBtn = Boolean(gp.buttons[4]?.pressed || gp.buttons[5]?.pressed);
            if (jumpBtn && !xrJumpHeld) {
              jumpNow = true;
            }
            xrJumpHeld = jumpBtn;
          }
        }

        if (xrCamera) {
          xrCamera.getWorldDirection(_xrFwd);
          _xrFwd.y = 0;
          if (_xrFwd.lengthSq() > 1e-4) {
            _xrFwd.normalize();
            astronaut.yawRad = Math.atan2(-_xrFwd.x, -_xrFwd.z);
          }
        }

        stepAstronautLocomotion(astronaut, {
          dtSec: dt,
          gravityMs2: site.gravityMs2,
          walkSpeedMs: LUNAR_WALK_SPEED_MS,
          jumpPushVelocityMs: LUNAR_BOUNCE_PUSH_MS,
          moveForward: moveFwd,
          moveRight,
          jumpRequested: jumpNow,
          walkableRadiusM: site.walkableRadiusM,
          lmCenter: hardware.lmCenter,
        });

        updateDetailPatchCenter(astronaut.x, astronaut.z);
        const groundY = terrain.groundHeightAt(astronaut.x, astronaut.z);
        xrRig.scale.set(1, 1, 1);
        xrRig.position.set(astronaut.x, groundY + astronaut.airborneOffsetM, astronaut.z);
        updateLightingAndSky(skyState, astronaut.x, groundY, astronaut.z);
      } else {
        xrBackButton.group.visible = false;
        let moveFwd = touchMoveY;
        let moveRight = touchMoveX;
        let turnInput = 0;
        if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) moveFwd += 1;
        if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) moveFwd -= 1;
        if (keysDown.has('KeyD')) moveRight += 1;
        if (keysDown.has('KeyA')) moveRight -= 1;
        if (keysDown.has('ArrowLeft') || keysDown.has('KeyQ')) turnInput += 1;
        if (keysDown.has('ArrowRight') || keysDown.has('KeyE')) turnInput -= 1;

        if (turnInput !== 0) {
          astronaut.yawRad +=
            THREE.MathUtils.clamp(turnInput, -1, 1) * LUNAR_TURN_SPEED_RAD_S * dt;
        }

        let pitchInput = 0;
        if (keysDown.has('KeyR')) pitchInput += 1;
        if (keysDown.has('KeyF')) pitchInput -= 1;
        if (pitchInput !== 0) {
          astronaut.pitchRad = THREE.MathUtils.clamp(
            astronaut.pitchRad + pitchInput * LUNAR_PITCH_SPEED_RAD_S * dt,
            LUNAR_MIN_PITCH_RAD,
            LUNAR_MAX_PITCH_RAD
          );
        }

        const jumpNow = jumpQueued;
        jumpQueued = false;

        stepAstronautLocomotion(astronaut, {
          dtSec: dt,
          gravityMs2: site.gravityMs2,
          walkSpeedMs: LUNAR_WALK_SPEED_MS,
          jumpPushVelocityMs: LUNAR_BOUNCE_PUSH_MS,
          moveForward: moveFwd,
          moveRight,
          jumpRequested: jumpNow,
          walkableRadiusM: site.walkableRadiusM,
          lmCenter: hardware.lmCenter,
        });

        updateDetailPatchCenter(astronaut.x, astronaut.z);
        const groundY = terrain.groundHeightAt(astronaut.x, astronaut.z);
        const eyeY = groundY + site.eyeHeightM + astronaut.airborneOffsetM;
        options.camera.position.set(astronaut.x, eyeY, astronaut.z);
        _camEuler.set(astronaut.pitchRad, astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_camEuler);
        options.camera.updateMatrixWorld(true);
        updateLightingAndSky(skyState, astronaut.x, groundY, astronaut.z);
      }
    }

    if (phase === 'ascending') {
      xrBackButton.group.visible = false;
      if (isXrPresenting) {
        if (!exitDispatched) {
          exitDispatched = true;
          options.onCompleteExit();
        }
      } else {
        ascentElapsedSec += dt;
        const t = Math.min(1, ascentElapsedSec / 1.05);
        const ascentAltM = 2_600 * (t * t * t);
        telemetryAltitudeM = ascentAltM;
        telemetryVerticalSpeedMs = (2_600 * 3 * t * t) / 1.05;
        const groundY = terrain.groundHeightAt(astronaut.x, astronaut.z);
        options.camera.position.set(
          astronaut.x,
          groundY + site.eyeHeightM + ascentAltM,
          astronaut.z + t * 320
        );
        _camEuler.set(-0.62 * t + astronaut.pitchRad * (1 - t), astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_camEuler);
        options.camera.updateMatrixWorld(true);
        updateLightingAndSky(skyState, astronaut.x, groundY, astronaut.z);
        if (t >= 1 && !exitDispatched) {
          exitDispatched = true;
          options.onCompleteExit();
        }
      }
    }

    const { effective, isLunarNight } = resolveEffectiveSkyState(skyState);
    const nowMs = performance.now();
    if (forceTelemetryPush || nowMs - lastTelemetryPushMs >= 65 || phase === 'descending') {
      lastTelemetryPushMs = nowMs;
      forceTelemetryPush = false;
      const landerDistanceM = Math.max(
        0,
        Math.hypot(astronaut.x - hardware.lmCenter.x, astronaut.z - hardware.lmCenter.z) -
          hardware.lmCenter.exclusionRadiusM
      );
      options.onTelemetry({
        siteId: site.id,
        siteLabel: site.siteName,
        coordinatesLabel: formatCoordinatesLabel(site.latDeg, site.lonDeg),
        landingDateLabel: formatSurfaceSkyDateLabel(
          simDays,
          apollo11LightActive,
          site.landingDateLabel
        ),
        attributionLine: site.attributionLine,
        craterAttributionLine: site.craterAttributionLine,
        phase,
        altitudeM: telemetryAltitudeM,
        verticalSpeedMs: telemetryVerticalSpeedMs,
        descentProgress: telemetryDescentProgress,
        distanceWalkedM: astronaut.distanceWalkedM,
        landerDistanceM,
        sunElevationDeg: effective.sunElevationDeg,
        sunAzimuthDeg: effective.sunAzimuthDeg,
        earthLitFraction: effective.earthLitFraction,
        moonLitFraction: effective.moonLitFraction,
        isAirborne: !astronaut.grounded,
        starsVisible,
        apollo11LightActive,
        isLunarNight,
      });
    }
  };

  const raycastXrAction: MoonSurfaceExperienceHandle['raycastXrAction'] = (ray) => {
    if (!xrBackButton.group.visible) return null;
    xrBackButton.group.updateMatrixWorld(true);
    _xrRaycaster.ray.copy(ray);
    const hits = _xrRaycaster.intersectObject(xrBackButton.hitMesh, false);
    if (hits.length > 0) {
      return 'back-to-orbit';
    }
    return null;
  };

  const dispose = () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', onWindowBlur);
    options.domElement.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    if (prevTabIndex === null) {
      options.domElement.removeAttribute?.('tabindex');
    } else {
      options.domElement.setAttribute?.('tabindex', prevTabIndex);
    }
    if (xrBackButton.group.parent) {
      xrBackButton.group.parent.remove(xrBackButton.group);
    }
    scene.clear();
    for (const d of disposables) {
      d.dispose();
    }
  };

  void _xrRight;
  void _worldUp;

  return {
    scene,
    commands,
    updateFrame,
    raycastXrAction,
    getCameraSnapshotForDebug: () => ({
      x: astronaut.x,
      y: terrain.groundHeightAt(astronaut.x, astronaut.z) + site.eyeHeightM + astronaut.airborneOffsetM,
      z: astronaut.z,
      yawRad: astronaut.yawRad,
      pitchRad: astronaut.pitchRad,
      phase,
    }),
    getGroundDebugSnapshot: () => {
      const eVec = earthshineLight.position
        .clone()
        .sub(earthshineLight.target.position);
      if (eVec.lengthSq() > 1e-8) {
        eVec.normalize();
      }
      return {
        detailCenterX,
        detailCenterZ,
        detailStepM: detailParams.stepM,
        shadowHalfExtentM: SHADOW_HALF_EXTENT_M,
        apollo11LightActive,
        terrainCastShadow: terrainMesh.castShadow,
        detailCastShadow: detailTerrainMesh.castShadow,
        sunLightColorHex: sunLight.color.getHex(),
        soilMaterialColorHex: detailTerrainMat.color.getHex(),
        orbitalGlobeVisible: orbitalPivot.visible,
        orbitalMoonOpacity: orbitalMoonMat.opacity,
        orbitalMoonTransparent: orbitalMoonMat.transparent,
        terrainOpacity: terrainMat.opacity,
        terrainTransparent: terrainMat.transparent,
        terrainDepthWrite: terrainMat.depthWrite,
        terrainPolygonOffset: terrainMat.polygonOffset,
        detailWeight: regolithUniforms.uDetailWeight.value,
        detailMeshVisible: detailTerrainMesh.visible,
        uDetailActive: regolithUniforms.uDetailActive.value,
        orbitalPivotY: orbitalPivot.position.y,
        sunLightIntensity: sunLight.intensity,
        earthshineLightIntensity: earthshineLight.intensity,
        earthshineLightColorHex: earthshineLight.color.getHex(),
        earthshineDir: { x: eVec.x, y: eVec.y, z: eVec.z },
        bounceLightIntensity: bounceLight.intensity,
        cameraNear: options.camera.near,
        cameraFar: options.camera.far,
        orbitalColorUrl: site.globalMapUrl,
        orbitalHeightUrl: site.globalHeightMapUrl ?? null,
        orbitalColorSpace: moonOrbitalTex.colorSpace,
        orbitalAnisotropy: moonOrbitalTex.anisotropy,
        orbitalGenerateMipmaps: moonOrbitalTex.generateMipmaps,
        orbitalBumpScale: orbitalMoonMat.bumpScale,
        terrainHasBumpMap: Boolean(terrainMat.bumpMap || detailTerrainMat.bumpMap),
        shadowCameraHalfExtentM: SHADOW_CAMERA_HALF_EXTENT_M,
        shadowMapWidth: sunLight.shadow.mapSize.x,
        shadowMapHeight: sunLight.shadow.mapSize.y,
        shadowRadius: sunLight.shadow.radius,
        shadowBias: sunLight.shadow.bias,
        shadowNormalBias: sunLight.shadow.normalBias,
        shadowTargetX: sunLight.target.position.x,
        shadowTargetZ: sunLight.target.position.z,
        shadowCastingLightCount: (sunLight.castShadow ? 1 : 0) + (earthshineLight.castShadow ? 1 : 0),
        rockMaterialColorHex: rockMat.color.getHex(),
        rockVariantCount: rockGeos.length,
        rockCount,
        rockHasFlatFacets: rockGeos.some((g) => !g.index),
        rockSinkFrac: LUNAR_ROCK_BASE_SINK_FRAC,
        rockHasSoilRings: true,
        rockSoilRingCount: ringMatrices.length,
        rockSoilRingScaleMult: LUNAR_ROCK_RING_SCALE_MULT,
        rockSoilRingOpacity: rockSoilRingMat.opacity,
        rockSoilRingColorHex: rockSoilRingMat.color.getHex(),
        rockRoughness: rockMat.roughness,
      };
    },
    dispose,
  };
}
