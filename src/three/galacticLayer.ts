import * as THREE from 'three';
import {
  createAsteroidArchetypeGeometry,
  sampleBeltRockAlbedoColor,
} from './asteroidBeltSystem';
import {
  buildCosmicWebSceneNodes,
  buildGalaxySceneNodes,
  COSMIC_WEB_DISTANCE_RINGS_MLY,
  COSMIC_WEB_FLOWS,
  COSMIC_WEB_HORIZON_RADIUS,
  CosmicScaleMode,
  CosmicWebSceneNode,
  evaluateSpiralArmPoint,
  GALAXY_DISTANCE_RINGS_MLY,
  GALAXY_GROUP_LINKS,
  GalaxySceneNode,
  mapCosmicWebMlyToSceneRadius,
  mapDistanceMlyToSceneRadius,
  mapMilkyWayKlyToScene,
  MILKY_WAY_DISTANCE_RINGS_KLY,
  MILKY_WAY_LANDMARKS,
  MILKY_WAY_SCENE_RADIUS,
  MILKY_WAY_SPIRAL_ARMS,
  MilkyWayLandmarkRecord,
  SOLAR_GALACTOCENTRIC_RADIUS_KLY,
} from '../data/galacticCatalog';

import {
  BlackHoleRecord,
  getMilkyWayBlackHoleScenePosition,
  MILKY_WAY_BLACK_HOLES,
  resolveEhtImageUrls,
} from '../data/blackHoles';
import { selectBlackHoleRaySteps } from '../data/blackHolePhysics';
import {
  GALAXY_INTERIOR_SCENE_RADIUS,
  GalaxyInteriorObject,
  getGalaxyInteriorObjects,
} from '../data/galaxyInteriors';
import {
  buildNasaAssetProxyUrl,
  getNasaSupernovaAssetByLandmarkId,
  NasaSupernovaRemnantAsset,
} from '../data/nasa3dResources';
import { disposeClonedModelTree, loadNormalizedGlbModel } from './nasaAssetLoader';
import { isAppPhone } from '../native/appPhone';
import { LazyGlbSlot, modelScreenState, viewportHeight } from './lazyGlbSlot';
import { capTextureForDevice, isLowMemoryOrMobileDevice } from './realSkySphere';
import { createSelectionBracketMarker } from './selectionBracketMarker';

export interface GalacticLayerFrameUpdate {
  elapsed: number;
  dt: number;
  camera: THREE.Camera;
  scaleMode: CosmicScaleMode;
  opacity: number;
  selectedGalaxyId: string | null;
  selectedLandmarkId: string | null;
  selectedBlackHoleId?: string | null;
  selectedStructureId?: string | null;
  selectedCosmicWebId?: string | null;
  enteredGalaxyId?: string | null;
  selectedInteriorObjectId?: string | null;
  hoveredGalaxyId?: string | null;
  hoveredLandmarkId?: string | null;
  hoveredBlackHoleId?: string | null;
  hoveredStructureId?: string | null;
  hoveredCosmicWebId?: string | null;
  hoveredInteriorObjectId?: string | null;
  visibleGalaxyIds: Set<string> | null;
  visibleCosmicWebIds?: Set<string> | null;
  showDistanceRings: boolean;
  showDropStems: boolean;
  showGroupFilaments: boolean;
  showArmLabels: boolean;
  showBlackHoles?: boolean;
  showGalacticStructures?: boolean;
  /** False-colour gamma-ray (Fermi) & X-ray (eROSITA) bubble fill view (off by default) */
  showGammaXrayBubbles?: boolean;
  showCosmicFlows?: boolean;
  showCosmicVoids?: boolean;
  rotateGalaxies?: boolean;
  rotationSpeed?: number;
  turntableOrbit?: boolean;
  starGlowIntensity?: number;
  /** When true (Smooth mode or XR on phones), show the self-hosted EHT photo on the in-place quad instead of running the GR shader */
  useEhtImageQuad?: boolean;
  /** True during active WebXR sessions so corner-bracket markers render >= 4 mm thick at 1 m */
  isXrActive?: boolean;
}

export interface ActiveInPlaceShadowSpec {
  active: boolean;
  target: 'sgra' | 'm87' | null;
  shadowRadiusScene: number;
  keepOutRadiusScene: number;
}

export interface BuiltGalacticLayer {
  root: THREE.Group;
  getGalaxyNodes: () => GalaxySceneNode[];
  getGalaxyNodeById: (id: string) => GalaxySceneNode | undefined;
  getCosmicWebNodes: () => CosmicWebSceneNode[];
  getCosmicWebNodeById: (id: string) => CosmicWebSceneNode | undefined;
  getInteriorObjects: () => GalaxyInteriorObject[];
  getInteriorObjectPosition: (id: string, out: THREE.Vector3) => boolean;
  getMilkyWayStructurePosition: (id: string, out: THREE.Vector3) => boolean;
  getPickTargets: (
    scaleMode: CosmicScaleMode,
    includeBlackHoles?: boolean,
    enteredGalaxyId?: string | null,
    includeStructures?: boolean
  ) => THREE.Object3D[];
  getLandmarkPosition: (id: string, out: THREE.Vector3) => boolean;
  getBlackHolePosition: (id: string, out: THREE.Vector3) => boolean;
  getArmLabelPosition: (armId: string, out: THREE.Vector3) => boolean;
  /** Populates up to 5 well-spaced world-space candidate points along a Milky Way spiral arm */
  getArmLabelCandidatePositions: (armId: string, outList: THREE.Vector3[]) => number;
  /** Returns current distance-fade opacity multiplier for Fermi & eROSITA bubbles (for testing/telemetry) */
  getGalacticBubbleOpacity: () => { fermi: number; erosita: number };
  /** Returns effective rendered opacity & interior fill for Fermi/eROSITA bubbles (optical outline vs Gamma/X-ray false colour) */
  getGalacticBubbleRenderState: () => {
    fermiEffectiveOpacity: number;
    erositaEffectiveOpacity: number;
    fermiInteriorFill: number;
    erositaInteriorFill: number;
    gammaXrayView: boolean;
  };
  /** Returns current Sgr A* shadow, marker, and core inner-cut opacity values (for testing) */
  getSgrAShadowState: () => {
    shadowOpacity: number;
    markerOpacity: number;
    innerCut: number;
    inPlaceVisible: boolean;
  };
  /** Returns active in-place black hole shadow world position and radii for screen-space label keep-out */
  getActiveInPlaceShadowSpec: (outCenter: THREE.Vector3) => ActiveInPlaceShadowSpec;
  /** Returns current core clear-zone strength and radius applied to Milky Way bulge stars (for testing) */
  getCoreParticleClearState: () => { strength: number; radius: number; fadeSpan: number };
  /** Returns bracket visibility and in-place black hole shader source (for testing) */
  getBracketDebugState: () => {
    selectionVisible: boolean;
    hoverVisible: boolean;
    inPlaceBhFragmentShader: string;
  };
  getGalaxyPosition: (id: string, out: THREE.Vector3) => boolean;
  getCosmicWebPosition: (id: string, out: THREE.Vector3) => boolean;
  getVisualRadiusForTarget: (scaleMode: CosmicScaleMode, id: string | null) => number;
  update: (params: GalacticLayerFrameUpdate) => void;
  dispose: () => void;
}

/**
 * Smoothly fades the Fermi gamma-ray and eROSITA X-ray bubbles by camera distance
 * to the galactic centre:
 * - Nearly invisible (0.0) when close to or inside the bubbles (<= innerDist)
 * - Clearly visible as faint outlines (1.0) when viewing the full Milky Way (>= outerDist)
 */
export function computeGalacticBubbleDistanceFade(
  cameraDistanceToCore: number,
  innerDist = 72,
  outerDist = 185
): number {
  if (!Number.isFinite(cameraDistanceToCore)) return 0;
  if (cameraDistanceToCore <= innerDist) return 0;
  if (cameraDistanceToCore >= outerDist) return 1;
  const t = (cameraDistanceToCore - innerDist) / (outerDist - innerDist);
  return t * t * (3 - 2 * t);
}

/**
 * Smooth clear-zone fade for Milky Way bulge/star particles around the magnified
 * Sgr A* close-up shadow: strictly 0.0 inside `clearRadius` (at centre) and
 * smoothly ramping via cubic smoothstep to 1.0 at `clearRadius + fadeSpan`.
 */
export function computeCoreParticleClearFade(
  distanceFromCore: number,
  clearRadius = 3.2,
  fadeSpan = 5.5
): number {
  if (!Number.isFinite(distanceFromCore) || distanceFromCore <= clearRadius) return 0;
  if (fadeSpan <= 0 || distanceFromCore >= clearRadius + fadeSpan) return 1;
  const t = (distanceFromCore - clearRadius) / fadeSpan;
  return t * t * (3 - 2 * t);
}

/**
 * Smoothstep close-approach fade for Sgr A* at the Milky Way centre:
 * strictly 0.0 at whole-galaxy overview distances (>= 72 scene units) so the centre
 * reads as a soft golden-orange bulge glow with no dark dot, and 1.0 in close-up (<= 24).
 */
export function computeSgrACloseApproachFade(cameraDistanceToCore: number): number {
  if (!Number.isFinite(cameraDistanceToCore)) return 0;
  return 1.0 - THREE.MathUtils.smoothstep(cameraDistanceToCore, 24, 72);
}

/**
 * Computes Sgr A*'s opaque black shadow disc opacity from camera distance to the galactic
 * centre: strictly 0 at overview distance and 1.0 in close-up.
 */
export function computeSgrAShadowOpacity(
  cameraDistanceToCore: number,
  mwAlpha = 1.0
): number {
  const quadAlpha = computeSgrACloseApproachFade(cameraDistanceToCore) * THREE.MathUtils.clamp(mwAlpha, 0, 1);
  if (quadAlpha <= 0.015) return 0;
  return THREE.MathUtils.smoothstep(quadAlpha, 0.02, 0.32);
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gaussianRng(rng: () => number): number {
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const DEG_TO_RAD = Math.PI / 180;
const _tmpColor = new THREE.Color();
const _tmpColor2 = new THREE.Color();
const _tmpVec = new THREE.Vector3();
const _camWorldPos = new THREE.Vector3();
const _mwCenterWorldPos = new THREE.Vector3();
const _snWorld = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);

function createSoftStarCloudShaderMaterial(basePointScale: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2) },
      uOpacity: { value: 0 },
      uGlowIntensity: { value: 1.0 },
      uBaseScale: { value: basePointScale },
      uCoreClearRadius: { value: 3.2 },
      uCoreClearFadeSpan: { value: 5.5 },
      uCoreClearStrength: { value: 0.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 color;
      varying vec3 vColor;
      varying float vCloseAtten;
      uniform float uPixelRatio;
      uniform float uGlowIntensity;
      uniform float uBaseScale;
      uniform float uCoreClearRadius;
      uniform float uCoreClearFadeSpan;
      uniform float uCoreClearStrength;
      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float viewDepth = max(14.0, -mvPosition.z);
        float glowBoost = mix(0.78, 1.18, clamp(uGlowIntensity / 2.2, 0.0, 1.0));
        float distAtten = uBaseScale / viewDepth;
        float coreDist = length(position);
        float coreMask = smoothstep(uCoreClearRadius, uCoreClearRadius + uCoreClearFadeSpan, coreDist);
        float clearFactor = mix(1.0, coreMask, uCoreClearStrength);
        vCloseAtten = mix(0.32, 1.0, smoothstep(14.0, 88.0, viewDepth)) * clearFactor;
        float ptSize = clamp(aSize * glowBoost * uPixelRatio * distAtten, 1.15, 9.5 * uPixelRatio);
        gl_PointSize = clearFactor > 0.004 ? ptSize : 0.0;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vCloseAtten;
      uniform float uOpacity;
      uniform float uGlowIntensity;
      void main() {
        if (vCloseAtten <= 0.003) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float core = smoothstep(0.18, 0.0, d);
        float halo = exp(-d * d * 24.0) * (0.44 * clamp(uGlowIntensity, 0.35, 1.5));
        float alpha = clamp(core * 0.88 + halo, 0.0, 1.0) * uOpacity * vCloseAtten;
        gl_FragColor = vec4(vColor * (0.85 + core * 0.38), alpha);
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
}

function createFresnelBubbleMaterial(
  hexColor: string,
  baseOpacity: number,
  rimPower: number,
  additive = true,
  side: THREE.Side = THREE.DoubleSide,
  interiorFillFactor = 0.24
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uOpacity: { value: 0 },
      uBaseOpacity: { value: baseOpacity },
      uRimPower: { value: rimPower },
      uInteriorFill: { value: interiorFillFactor },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uBaseOpacity;
      uniform float uRimPower;
      uniform float uInteriorFill;
      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), uRimPower);
        float alpha = (uBaseOpacity * uInteriorFill + fresnel * uBaseOpacity) * uOpacity;
        gl_FragColor = vec4(uColor * (0.78 + fresnel * 0.55), clamp(alpha, 0.0, 0.92));
      }
    `,
    transparent: true,
    depthWrite: false,
    side,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    fog: false,
  });
}

/**
 * Generates a high-fidelity procedural 3D Milky Way barred spiral star cloud using
 * Reid et al. (2019) BeSSeL spiral arm pitch angles, 27° central Galactic bar,
 * warm core bulge, rose-magenta H II star-forming regions, and faint halo globulars.
 */
function buildMilkyWayParticleDisk(
  starCount: number,
  radiusScale: number,
  seed: number
): { points: THREE.Points; material: THREE.ShaderMaterial } {
  const rng = createSeededRng(seed);
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);

  const coreWarm = new THREE.Color('#fffbeb');
  const barGold = new THREE.Color('#fde68a');
  const bulgeAmber = new THREE.Color('#fbbf24');
  const armBlueWhite = new THREE.Color('#bfdbfe');
  const armCyan = new THREE.Color('#7dd3fc');
  const armIndigo = new THREE.Color('#a5b4fc');
  const h2Pink = new THREE.Color('#f472b6');

  const barAngleRad = 27 * DEG_TO_RAD;
  const cosBar = Math.cos(barAngleRad);
  const sinBar = Math.sin(barAngleRad);
  const scaleFactor = radiusScale / MILKY_WAY_SCENE_RADIUS;

  for (let i = 0; i < starCount; i++) {
    const p = rng();
    let x = 0;
    let y = 0;
    let z = 0;
    let size = 2.0;

    if (p < 0.22) {
      // Central Galactic Bulge + 27° tilted Galactic Bar
      const isCore = rng() < 0.42;
      if (isCore) {
        const r = Math.abs(gaussianRng(rng)) * 9.5 * scaleFactor;
        const theta = rng() * Math.PI * 2;
        const phi = (rng() - 0.5) * Math.PI;
        x = r * Math.cos(phi) * Math.cos(theta);
        y = r * Math.sin(phi) * 0.48;
        z = r * Math.cos(phi) * Math.sin(theta);
        const coreMix = Math.min(1, r / (16 * scaleFactor));
        _tmpColor.copy(coreWarm).lerp(bulgeAmber, coreMix);
        size = 2.8 + rng() * 3.8;
      } else {
        // Elongated 27° bar (~27 kly long)
        const bx = gaussianRng(rng) * 14.5 * scaleFactor;
        const bz = gaussianRng(rng) * 4.4 * scaleFactor;
        const by = gaussianRng(rng) * 2.6 * scaleFactor;
        x = bx * cosBar - bz * sinBar;
        y = by;
        z = bx * sinBar + bz * cosBar;
        _tmpColor.copy(barGold).lerp(bulgeAmber, rng() * 0.55);
        size = 2.0 + rng() * 2.8;
      }
    } else if (p < 0.86) {
      // Logarithmic 5-arm spiral structure (weighted heavier on primary Scutum-Centaurus & Perseus arms)
      const armRoll = rng();
      let armIndex = 0;
      if (armRoll < 0.30) armIndex = 0; // Scutum-Centaurus
      else if (armRoll < 0.60) armIndex = 1; // Perseus
      else if (armRoll < 0.77) armIndex = 2; // Sagittarius-Carina
      else if (armRoll < 0.91) armIndex = 3; // Norma-Outer
      else armIndex = 4; // Orion-Cygnus Spur

      const arm = MILKY_WAY_SPIRAL_ARMS[armIndex];
      const t = Math.pow(rng(), 0.78);
      const pt = evaluateSpiralArmPoint(arm, t);
      const radialSpread = (3.4 + t * 8.2) * scaleFactor;
      const spreadAngle = rng() * Math.PI * 2;
      const spreadMag = Math.abs(gaussianRng(rng)) * radialSpread;

      x = pt.x * scaleFactor + Math.cos(spreadAngle) * spreadMag;
      z = pt.z * scaleFactor + Math.sin(spreadAngle) * spreadMag;
      // Thin stellar disk flaring gently at outer radius + subtle Gaia DR4 S-shaped outer disk warp
      const rNorm = Math.min(1, Math.hypot(x, z) / Math.max(1, radiusScale));
      const diskThickness = (1.1 + t * 2.1) * scaleFactor;
      let warpY = 0;
      if (rNorm > 0.62) {
        const warpT = (rNorm - 0.62) / 0.38;
        const az = Math.atan2(z, x);
        warpY = Math.sin(az - 0.35) * Math.pow(warpT, 1.65) * 6.8 * scaleFactor;
      }
      y = gaussianRng(rng) * diskThickness + warpY;

      if (rng() < 0.085 && rNorm > 0.22 && rNorm < 0.88) {
        // Luminous H II star-forming nebula knots along spiral arms
        _tmpColor.copy(h2Pink).lerp(coreWarm, rng() * 0.25);
        size = 3.2 + rng() * 3.8;
      } else {
        _tmpColor
          .copy(barGold)
          .lerp(armIndex === 4 ? armCyan : armIndex % 2 === 0 ? armBlueWhite : armIndigo, Math.min(1, rNorm * 1.25));
        const brightness = 0.55 + rng() * 0.55;
        _tmpColor.multiplyScalar(brightness);
        size = 1.5 + Math.pow(rng(), 2.0) * 3.2;
      }
    } else {
      // Diffuse old stellar disk + faint spherical halo
      const isHalo = rng() < 0.24;
      if (isHalo) {
        const r = (18 + Math.pow(rng(), 0.65) * 78) * scaleFactor;
        const u = rng() * 2 - 1;
        const phi = rng() * Math.PI * 2;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        x = r * s * Math.cos(phi);
        y = r * u * 0.72;
        z = r * s * Math.sin(phi);
        _tmpColor.copy(barGold).multiplyScalar(0.38 + rng() * 0.35);
        size = 1.3 + rng() * 1.8;
      } else {
        const r = Math.pow(rng(), 0.62) * radiusScale * 1.02;
        const theta = rng() * Math.PI * 2;
        x = Math.cos(theta) * r;
        z = Math.sin(theta) * r;
        const rNormD = Math.min(1, r / Math.max(1, radiusScale));
        const warpYD =
          rNormD > 0.62
            ? Math.sin(theta - 0.35) * Math.pow((rNormD - 0.62) / 0.38, 1.65) * 6.4 * scaleFactor
            : 0;
        y = gaussianRng(rng) * 2.2 * scaleFactor + warpYD;
        _tmpColor.copy(armBlueWhite).lerp(barGold, 0.38).multiplyScalar(0.35 + rng() * 0.35);
        size = 1.3 + rng() * 2.0;
      }
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    colors[i * 3] = _tmpColor.r;
    colors[i * 3 + 1] = _tmpColor.g;
    colors[i * 3 + 2] = _tmpColor.b;
    sizes[i] = size;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const material = createSoftStarCloudShaderMaterial(185 * Math.sqrt(scaleFactor));
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  return { points, material };
}

/**
 * Generates a procedural 3D miniature galaxy model for a neighbor galaxy based on its
 * morphological type (spiral, barred-spiral, elliptical, lenticular, irregular, dSph),
 * authentic inclination, position angle, and optional relativistic AGN jets (Centaurus A, M87).
 */
function buildNeighborGalaxyObject(
  node: GalaxySceneNode,
  seed: number
): {
  group: THREE.Group;
  diskPoints: THREE.Points;
  isSpinningDisk: boolean;
  spinRate: number;
  starMaterial: THREE.ShaderMaterial;
  jetMaterials: THREE.LineBasicMaterial[];
  coreMaterial: THREE.SpriteMaterial;
} {
  const { galaxy, visualRadius } = node;
  const rng = createSeededRng(seed);
  const group = new THREE.Group();
  group.name = `galaxy-${galaxy.id}`;
  group.position.set(node.sceneX, node.sceneY, node.sceneZ);

  const orientGroup = new THREE.Group();
  orientGroup.rotation.order = 'YXZ';
  orientGroup.rotation.y = galaxy.positionAngleDeg * DEG_TO_RAD;
  orientGroup.rotation.x = galaxy.inclinationDeg * DEG_TO_RAD;
  group.add(orientGroup);

  // Adaptive particle budget (hero M31 & M33 get extra lush spiral detail)
  let count = 260;
  if (galaxy.id === 'gal-andromeda') count = 2400;
  else if (galaxy.id === 'gal-triangulum') count = 950;
  else if (galaxy.id === 'gal-m87' || galaxy.id === 'gal-m101' || galaxy.id === 'gal-m51') count = 720;
  else if (galaxy.morphologyCategory === 'spiral' || galaxy.morphologyCategory === 'lenticular') count = 520;
  else if (galaxy.id === 'gal-lmc' || galaxy.id === 'gal-smc' || galaxy.id === 'gal-m82') count = 420;

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const primaryCol = new THREE.Color(galaxy.colorHex);
  const coreCol = new THREE.Color(galaxy.coreColorHex);
  const h2Col = new THREE.Color('#f472b6');

  const isSpiral =
    galaxy.morphologyCategory === 'spiral' || galaxy.morphologyCategory === 'barred-spiral';
  const isElliptical =
    galaxy.morphologyCategory === 'elliptical' ||
    galaxy.morphologyCategory === 'dwarf-spheroidal' ||
    galaxy.morphologyCategory === 'lenticular';
  const isM82Starburst = galaxy.id === 'gal-m82';
  const isSombrero = galaxy.id === 'gal-m104';

  const armCount = galaxy.id === 'gal-m33' || galaxy.id === 'gal-m101' ? 3 : 2;
  const windTurns = galaxy.id === 'gal-andromeda' ? 3.2 : 2.5;

  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    let size = 2.0;

    if (isSpiral) {
      const p = rng();
      if (p < (isSombrero ? 0.45 : 0.24)) {
        // Warm luminous central bulge
        const r = Math.abs(gaussianRng(rng)) * visualRadius * (isSombrero ? 0.34 : 0.22);
        const th = rng() * Math.PI * 2;
        const ph = (rng() - 0.5) * Math.PI;
        x = r * Math.cos(ph) * Math.cos(th);
        y = r * Math.sin(ph) * (isSombrero ? 0.65 : 0.45);
        z = r * Math.cos(ph) * Math.sin(th);
        _tmpColor.copy(coreCol);
        size = 2.6 + rng() * 3.0;
      } else {
        const armIdx = i % armCount;
        const t = Math.pow(rng(), 0.72);
        const r = visualRadius * (isSombrero ? 0.52 + t * 0.48 : 0.14 + t * 0.86);
        const theta = (armIdx / armCount) * Math.PI * 2 + t * windTurns * Math.PI;
        const scatter = (0.08 + t * 0.18) * visualRadius;
        const scAng = rng() * Math.PI * 2;
        const scMag = Math.abs(gaussianRng(rng)) * scatter;
        x = Math.cos(theta) * r + Math.cos(scAng) * scMag;
        z = Math.sin(theta) * r + Math.sin(scAng) * scMag;
        y = gaussianRng(rng) * visualRadius * 0.045;

        if (rng() < 0.09 && t > 0.25) {
          _tmpColor.copy(h2Col);
          size = 2.6 + rng() * 2.8;
        } else {
          _tmpColor.copy(coreCol).lerp(primaryCol, Math.min(1, t * 1.25));
          _tmpColor.multiplyScalar(0.58 + rng() * 0.5);
          size = 1.6 + rng() * 2.5;
        }
      }
    } else if (isElliptical) {
      // Smooth 3D de Vaucouleurs-like oblate spheroid halo
      const r = Math.pow(rng(), 1.55) * visualRadius * 0.92;
      const u = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const flatten = galaxy.morphologyCategory === 'lenticular' ? 0.42 : 0.72;
      x = r * s * Math.cos(phi);
      y = r * u * flatten;
      z = r * s * Math.sin(phi);
      const rn = r / Math.max(1, visualRadius);
      _tmpColor.copy(coreCol).lerp(primaryCol, Math.min(1, rn * 1.35));
      _tmpColor.multiplyScalar(0.55 + (1 - rn) * 0.6);
      size = 1.8 + (1 - rn) * 3.0;
    } else {
      // Irregular / Magellanic / M82 starburst
      const clumpIdx = i % 5;
      const clumpAngle = (clumpIdx / 5) * Math.PI * 2 + 0.4;
      const clumpR = visualRadius * (clumpIdx === 0 ? 0.08 : 0.34);
      const cx = Math.cos(clumpAngle) * clumpR;
      const cz = Math.sin(clumpAngle) * clumpR;

      if (isM82Starburst && rng() < 0.32) {
        // Bipolar rose-magenta PAH starburst superwinds perpendicular to disk
        const sign = rng() < 0.5 ? 1 : -1;
        const h = (0.15 + rng() * 0.85) * visualRadius * 0.82;
        const coneR = (0.12 + (h / visualRadius) * 0.34) * visualRadius;
        const ang = rng() * Math.PI * 2;
        x = Math.cos(ang) * coneR * rng();
        y = sign * h;
        z = Math.sin(ang) * coneR * rng();
        _tmpColor.copy(h2Col).lerp(coreCol, 0.25);
        size = 2.4 + rng() * 2.6;
      } else {
        x = cx + gaussianRng(rng) * visualRadius * 0.32;
        y = gaussianRng(rng) * visualRadius * 0.16;
        z = cz + gaussianRng(rng) * visualRadius * 0.24;
        _tmpColor.copy(primaryCol).lerp(coreCol, rng() * 0.45);
        if (rng() < 0.14) _tmpColor.lerp(h2Col, 0.65);
        size = 1.6 + rng() * 2.4;
      }
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    colors[i * 3] = _tmpColor.r;
    colors[i * 3 + 1] = _tmpColor.g;
    colors[i * 3 + 2] = _tmpColor.b;
    sizes[i] = size;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const starMaterial = createSoftStarCloudShaderMaterial(140);
  const points = new THREE.Points(geo, starMaterial);
  points.frustumCulled = false;
  orientGroup.add(points);

  // Soft glowing core sprite (helps distant galaxies remain immediately readable)
  const coreMaterial = new THREE.SpriteMaterial({
    color: new THREE.Color(galaxy.coreColorHex),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const coreSprite = new THREE.Sprite(coreMaterial);
  const coreScale = Math.max(3.0, visualRadius * 0.52);
  coreSprite.scale.set(coreScale, coreScale, 1);
  orientGroup.add(coreSprite);

  // Relativistic AGN plasma jets for Centaurus A and M87
  const jetMaterials: THREE.LineBasicMaterial[] = [];
  if (galaxy.hasRelativisticJet) {
    const jetLen = visualRadius * 1.45;
    const jetVerts = new Float32Array([0, -jetLen, 0, 0, jetLen, 0]);
    const jetGeo = new THREE.BufferGeometry();
    jetGeo.setAttribute('position', new THREE.BufferAttribute(jetVerts, 3));
    const jetMat = new THREE.LineBasicMaterial({
      color: galaxy.id === 'gal-m87' ? 0x60a5fa : 0x818cf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const jetLine = new THREE.Line(jetGeo, jetMat);
    jetLine.renderOrder = 2;
    orientGroup.add(jetLine);
    jetMaterials.push(jetMat);
  }

  const isSpinningDisk =
    isSpiral || galaxy.morphologyCategory === 'lenticular' || galaxy.id === 'gal-m82';
  const spinRate = isSpinningDisk ? 0.022 + (seed % 11) * 0.0024 : 0;

  return {
    group,
    diskPoints: points,
    isSpinningDisk,
    spinRate,
    starMaterial,
    jetMaterials,
    coreMaterial,
  };
}

export const SMOOTH_GLOW_TEXTURE_SIZE = 512;

/**
 * Shared 512×512 smooth radial glow texture computed analytically with a C2 dual-Gaussian
 * falloff and ~1/255 interleaved-gradient-noise dither (zero hard gradient stops and zero
 * 8-bit concentric banding even when magnified in close-ups).
 */
export function createSmoothRadialGlowTexture(): THREE.DataTexture {
  const size = SMOOTH_GLOW_TEXTURE_SIZE;
  const data = new Uint8Array(size * size * 4);
  const invHalf = 2 / (size - 1);

  for (let y = 0; y < size; y++) {
    const ny = y * invHalf - 1;
    for (let x = 0; x < size; x++) {
      const nx = x * invHalf - 1;
      const r2 = nx * nx + ny * ny;
      const idx = (y * size + x) * 4;
      if (r2 >= 1) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }
      const r = Math.sqrt(r2);
      const edge = (1 - r) * (1 - r);
      const falloff = (0.58 * Math.exp(-r2 * 5.2) + 0.42 * Math.exp(-r2 * 1.9)) * edge;
      // Interleaved gradient noise dither (~1/255) to eliminate 8-bit concentric rings
      const ign = ((52.9829189 * (((x * 0.06711056 + y * 0.00583715) % 1 + 1) % 1)) % 1 + 1) % 1;
      const dither = (ign - 0.5) / 255;

      // Subtle warm-white core transitioning smoothly to pure neutral white tail (tinted by SpriteMaterial.color)
      const alphaLin = Math.max(0, Math.min(1, falloff + dither));
      const aByte = Math.round(alphaLin * 255);
      const rVal = Math.round(Math.max(0, Math.min(1, 1.0 + dither)) * 255);
      const gVal = Math.round(Math.max(0, Math.min(1, (0.96 + 0.04 * (1 - r)) + dither)) * 255);
      const bVal = Math.round(Math.max(0, Math.min(1, (0.9 + 0.1 * (1 - r)) + dither)) * 255);

      data[idx] = rVal;
      data[idx + 1] = gVal;
      data[idx + 2] = bVal;
      data[idx + 3] = aByte;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createBlackHoleShadowTexture(ringHex: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    // Outer gravitational-lens accretion halo
    const outerGrad = ctx.createRadialGradient(cx, cx, cx * 0.25, cx, cx, cx * 0.96);
    outerGrad.addColorStop(0, 'rgba(0,0,0,0)');
    outerGrad.addColorStop(0.24, ringHex);
    outerGrad.addColorStop(0.38, `${ringHex}b8`);
    outerGrad.addColorStop(0.62, `${ringHex}24`);
    outerGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, size, size);

    // Subtle relativistic Doppler-beamed crescent accent
    const beamGrad = ctx.createRadialGradient(
      cx + cx * 0.09,
      cx + cx * 0.06,
      cx * 0.22,
      cx,
      cx,
      cx * 0.58
    );
    beamGrad.addColorStop(0, 'rgba(255, 251, 235, 0)');
    beamGrad.addColorStop(0.45, 'rgba(255, 245, 210, 0.42)');
    beamGrad.addColorStop(1, 'rgba(255, 245, 210, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, 0, size, size);

    // Crisp luminous photon ring
    ctx.beginPath();
    ctx.arc(cx, cx, cx * 0.33, 0, Math.PI * 2);
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 6.5;
    ctx.stroke();

    // Inner razor-sharp dark event-horizon shadow disk
    ctx.beginPath();
    ctx.arc(cx, cx, cx * 0.285, 0, Math.PI * 2);
    ctx.fillStyle = '#020306';
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function buildGalacticLayer(): BuiltGalacticLayer {
  const root = new THREE.Group();
  root.name = 'galactic-and-local-group-layer';
  root.visible = false;

  const sharedGlowTex = createSmoothRadialGlowTexture();
  const bhAmberTex = createBlackHoleShadowTexture('#f59e0b');
  const bhCyanTex = createBlackHoleShadowTexture('#38bdf8');
  const bhVioletTex = createBlackHoleShadowTexture('#c084fc');
  const sharedPickGeo = new THREE.SphereGeometry(1, 16, 12);
  const sharedPickMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  const mwPickTargets: THREE.Object3D[] = [];
  const mwBlackHolePickTargets: THREE.Object3D[] = [];
  const mwCombinedPickTargets: THREE.Object3D[] = [];
  const lgPickTargets: THREE.Object3D[] = [];
  const cwPickTargets: THREE.Object3D[] = [];

  const galaxyNodes = buildGalaxySceneNodes();
  const galaxyNodeById = new Map<string, GalaxySceneNode>();
  for (const n of galaxyNodes) {
    galaxyNodeById.set(n.galaxy.id, n);
  }

  const cosmicWebNodes = buildCosmicWebSceneNodes();
  const cosmicWebNodeById = new Map<string, CosmicWebSceneNode>();
  for (const n of cosmicWebNodes) {
    cosmicWebNodeById.set(n.record.id, n);
  }

  // =========================================================================
  // 1. MILKY WAY SCALE SUB-SCENE (100,000 ly detailed Barred Spiral)
  // =========================================================================
  const milkyWayGroup = new THREE.Group();
  milkyWayGroup.name = 'milky-way-scale-group';
  root.add(milkyWayGroup);

  const mwDiskGroup = new THREE.Group();
  mwDiskGroup.name = 'milky-way-rotating-disk';
  milkyWayGroup.add(mwDiskGroup);

  const mwStars = buildMilkyWayParticleDisk(15000, MILKY_WAY_SCENE_RADIUS, 20261206);
  mwDiskGroup.add(mwStars.points);

  // Smooth analytic warm EHT amber-to-orange glow around Sgr A* / Galactic Bulge.
  // Computed in highp GLSL with ~1/255 interleaved-gradient-noise dither so there are
  // zero 8-bit concentric rings, stays dimmer than the photon ring, and draws behind
  // the opaque Sgr A* shadow (renderOrder 1 < 13) in full-shader, Smooth, and WebXR modes.
  const mwCoreGlowGeo = new THREE.PlaneGeometry(1, 1);
  const mwCoreGlowMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uInnerCut: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uOpacity;
      uniform float uInnerCut;

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      void main() {
        if (uOpacity <= 0.001) discard;
        vec2 q = (vUv - 0.5) * 2.0;
        float r2 = dot(q, q);
        if (r2 >= 1.0) discard;
        float r = sqrt(r2);
        // Smooth C2 boundary fade + dual-Gaussian falloff (zero hard stops)
        float edge = (1.0 - r) * (1.0 - r);
        float falloff = (0.56 * exp(-r2 * 5.0) + 0.44 * exp(-r2 * 1.85)) * edge;
        // Gently clear the inner shadow footprint when zoomed close so the ring & shadow pop
        float innerMask = mix(1.0, smoothstep(0.06, 0.22, r), uInnerCut);
        float intensity = falloff * innerMask * uOpacity;
        if (intensity <= 0.0008) discard;
        // Warm amber-to-orange EHT tint (never flat white)
        vec3 innerAmber = vec3(1.0, 0.68, 0.26);
        vec3 outerOrange = vec3(0.76, 0.26, 0.06);
        vec3 col = mix(innerAmber, outerOrange, smoothstep(0.0, 0.85, r));
        float dither = (ign(gl_FragCoord.xy) - 0.5) * (1.35 / 255.0);
        vec3 outCol = max(vec3(0.0), col * intensity + vec3(dither));
        gl_FragColor = vec4(outCol, 1.0);
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const mwCoreGlowMesh = new THREE.Mesh(mwCoreGlowGeo, mwCoreGlowMat);
  mwCoreGlowMesh.name = 'milky-way-core-smooth-glow';
  mwCoreGlowMesh.scale.set(36, 36, 1);
  mwCoreGlowMesh.renderOrder = 1;
  milkyWayGroup.add(mwCoreGlowMesh);

  // Subtle logarithmic spiral arm guide curves
  const mwArmLinesGroup = new THREE.Group();
  mwArmLinesGroup.name = 'milky-way-spiral-arm-guides';
  const armLabelPositions = new Map<string, THREE.Vector3>();
  const armLabelCandidatePositions = new Map<string, THREE.Vector3[]>();

  for (const arm of MILKY_WAY_SPIRAL_ARMS) {
    const segs = 64;
    const verts = new Float32Array((segs + 1) * 3);
    for (let s = 0; s <= segs; s++) {
      const pt = evaluateSpiralArmPoint(arm, s / segs);
      verts[s * 3] = pt.x;
      verts[s * 3 + 1] = 0.25;
      verts[s * 3 + 2] = pt.z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(arm.colorHex),
      transparent: true,
      opacity: arm.isMajor ? 0.34 : 0.24,
      depthWrite: false,
      fog: false,
    });
    const line = new THREE.Line(geo, mat);
    line.userData.baseOpacity = arm.isMajor ? 0.34 : 0.24;
    mwArmLinesGroup.add(line);

    // Precompute well-spaced points along the outer/mid arm (away from galactic centre)
    const sampleTs =
      arm.id === 'arm-orion-spur'
        ? [0.62, 0.82, 0.42, 0.24, 0.94]
        : [0.64, 0.78, 0.52, 0.88, 0.42];
    const pts = sampleTs.map((t) => {
      const p = evaluateSpiralArmPoint(arm, t);
      return new THREE.Vector3(p.x, 2.2, p.z);
    });
    armLabelCandidatePositions.set(arm.id, pts);
    armLabelPositions.set(arm.id, pts[0].clone());
  }
  mwDiskGroup.add(mwArmLinesGroup);

  // Calibrated Galactocentric distance rings (10, 27 [Solar Circle], 50, 80 kly)
  const mwRingsGroup = new THREE.Group();
  mwRingsGroup.name = 'milky-way-distance-rings';
  const ringSegs = 128;
  for (const kly of MILKY_WAY_DISTANCE_RINGS_KLY) {
    const r = mapMilkyWayKlyToScene(kly);
    const verts = new Float32Array((ringSegs + 1) * 3);
    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      verts[i * 3] = Math.cos(a) * r;
      verts[i * 3 + 1] = -0.15;
      verts[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const isSolarCircle = kly === 27;
    const mat = new THREE.LineBasicMaterial({
      color: isSolarCircle ? 0x38bdf8 : 0x64748b,
      transparent: true,
      opacity: isSolarCircle ? 0.36 : 0.16,
      depthWrite: false,
      fog: false,
    });
    const loop = new THREE.LineLoop(geo, mat);
    loop.userData.baseOpacity = isSolarCircle ? 0.36 : 0.16;
    mwRingsGroup.add(loop);
  }
  milkyWayGroup.add(mwRingsGroup);

  // Milky Way Landmarks (Solar System Orion Spur beacon, Sgr A*, Carina, Westerlund 1, Omega Cen, Perseus Double, NASA 3D Supernova Remnants)
  const landmarkPositions = new Map<string, THREE.Vector3>();
  const mwLandmarkSprites: Array<{
    landmark: MilkyWayLandmarkRecord;
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    ringMat?: THREE.MeshBasicMaterial;
  }> = [];

  const mwSupernovaShells: Array<{
    landmarkId: string;
    asset: NasaSupernovaRemnantAsset;
    pivot: THREE.Group;
    model: THREE.Group | null;
    spinPhase: number;
    /** iPhone app: loads this remnant only when its landmark is selected. */
    slot: LazyGlbSlot | null;
  }> = [];
  const lazySupernovaModels = isAppPhone();
  let supernovaLoadRequested = false;
  let galacticLayerDisposed = false;

  for (const lm of MILKY_WAY_LANDMARKS) {
    const pos = new THREE.Vector3(
      mapMilkyWayKlyToScene(lm.galX_kly),
      mapMilkyWayKlyToScene(lm.galY_kly),
      mapMilkyWayKlyToScene(lm.galZ_kly)
    );
    landmarkPositions.set(lm.id, pos);

    const spriteMat = new THREE.SpriteMaterial({
      map: sharedGlowTex,
      color: new THREE.Color(lm.colorHex),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.copy(pos);
    const scale =
      lm.category === 'solar-system'
        ? 7.5
        : lm.category === 'galactic-core'
          ? 11.0
          : lm.category === 'supernova-remnant'
            ? 4.6
            : 5.2;
    sprite.scale.set(scale, scale, 1);
    mwDiskGroup.add(sprite);

    let ringMat: THREE.MeshBasicMaterial | undefined;
    if (lm.category === 'solar-system') {
      // Crisp cyan "YOU ARE HERE" Solar System orbital beacon ring
      const beaconGeo = new THREE.RingGeometry(2.6, 3.25, 40);
      ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      });
      const beaconRing = new THREE.Mesh(beaconGeo, ringMat);
      beaconRing.rotation.x = -Math.PI / 2;
      beaconRing.position.set(pos.x, pos.y + 0.35, pos.z);
      mwDiskGroup.add(beaconRing);
    }

    const snAsset = getNasaSupernovaAssetByLandmarkId(lm.id);
    if (snAsset) {
      const snPivot = new THREE.Group();
      snPivot.name = `nasa-supernova-${snAsset.id}`;
      snPivot.position.copy(pos);
      snPivot.visible = false;
      mwDiskGroup.add(snPivot);
      const shell: (typeof mwSupernovaShells)[number] = {
        landmarkId: lm.id,
        asset: snAsset,
        pivot: snPivot,
        model: null,
        spinPhase: mwSupernovaShells.length * 1.9,
        slot: null,
      };
      if (lazySupernovaModels) {
        shell.slot = new LazyGlbSlot(
          buildNasaAssetProxyUrl(snAsset.repoPath),
          {
            targetRadius: snAsset.sceneRadius,
            emissiveLift: snAsset.emissiveBoost,
            emissiveTintHex: lm.colorHex ?? '#a78bfa',
            volumetricRemnant: true,
          },
          {
            attach: (model) => {
              shell.model = model;
              mwSupernovaLoadedIds.add(shell.landmarkId);
              snPivot.add(model);
            },
            detach: (model) => {
              snPivot.remove(model);
              shell.model = null;
              mwSupernovaLoadedIds.delete(shell.landmarkId);
            },
          }
        );
      }
      mwSupernovaShells.push(shell);
    }

    const lmPickRadius =
      lm.category === 'galactic-core'
        ? 11.5
        : lm.category === 'solar-system'
          ? 9.5
          : snAsset
            ? 10.5
            : 7.5;
    const lmPickMesh = new THREE.Mesh(sharedPickGeo, sharedPickMat);
    lmPickMesh.position.copy(pos);
    lmPickMesh.scale.setScalar(lmPickRadius);
    lmPickMesh.userData = { kind: 'landmark', id: lm.id };
    mwDiskGroup.add(lmPickMesh);
    mwPickTargets.push(lmPickMesh);

    mwLandmarkSprites.push({ landmark: lm, sprite, mat: spriteMat, ringMat });
  }

  const mwSupernovaLoadedIds = new Set<string>();
  function ensureSupernovaModelsLoaded() {
    if (supernovaLoadRequested || galacticLayerDisposed || lazySupernovaModels) return;
    supernovaLoadRequested = true;
    for (let i = 0; i < mwSupernovaShells.length; i++) {
      const entry = mwSupernovaShells[i];
      const lm = MILKY_WAY_LANDMARKS.find((item) => item.id === entry.landmarkId);
      const url = buildNasaAssetProxyUrl(entry.asset.repoPath);
      void loadNormalizedGlbModel(url, {
        targetRadius: entry.asset.sceneRadius,
        emissiveLift: entry.asset.emissiveBoost,
        emissiveTintHex: lm?.colorHex ?? '#a78bfa',
        volumetricRemnant: true,
      }).then((model) => {
        if (!model || galacticLayerDisposed) {
          if (model) disposeClonedModelTree(model, false);
          return;
        }
        entry.model = model;
        mwSupernovaLoadedIds.add(entry.landmarkId);
        entry.pivot.add(model);
      });
    }
  }

  // Milky Way Public-Domain Black Holes (ESA Gaia DR3/DR4 dormant BHs, Chandra X-ray binaries, Hubble IMBH, Sgr A*)
  const mwBlackHoleGroup = new THREE.Group();
  mwBlackHoleGroup.name = 'milky-way-black-holes';
  mwDiskGroup.add(mwBlackHoleGroup);

  const blackHolePositions = new Map<string, THREE.Vector3>();
  const mwBlackHoleVisuals: Array<{
    bh: BlackHoleRecord;
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    ringMat?: THREE.MeshBasicMaterial;
  }> = [];

  for (const bh of MILKY_WAY_BLACK_HOLES) {
    const sc = getMilkyWayBlackHoleScenePosition(bh);
    // Offset slightly in +Y for dormant/stellar BHs so markers sit cleanly above the star cloud
    const pos = new THREE.Vector3(sc.x, sc.y + (bh.category === 'supermassive' ? 0 : 0.6), sc.z);
    blackHolePositions.set(bh.id, pos);

    const tex =
      bh.category === 'xray-binary'
        ? bhCyanTex
        : bh.category === 'intermediate-mass'
          ? bhVioletTex
          : bhAmberTex;
    const spriteMat = new THREE.SpriteMaterial({
      map: tex,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.copy(pos);
    // Keep non-Sgr-A* black hole markers compact so they clearly read as map icons,
    // not galaxy-sized objects; Sgr A* itself fades in only on close approach.
    const scale =
      bh.category === 'supermassive'
        ? 5.6
        : bh.category === 'intermediate-mass'
          ? 3.4
          : bh.category === 'xray-binary'
            ? 3.0
            : 2.7;
    sprite.scale.set(scale, scale, 1);
    sprite.renderOrder = 12;
    mwBlackHoleGroup.add(sprite);

    let ringMat: THREE.MeshBasicMaterial | undefined;
    if (bh.category === 'xray-binary') {
      const ringGeo = new THREE.RingGeometry(scale * 0.28, scale * 0.36, 32);
      ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(bh.colorHex),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI * 0.38;
      ringMesh.position.copy(pos);
      mwBlackHoleGroup.add(ringMesh);
    }

    // Raycast hit sphere (skip Sgr A* duplicate if landmark already owns core click, OR allow direct BH click)
    const bhPickMesh = new THREE.Mesh(sharedPickGeo, sharedPickMat);
    bhPickMesh.position.copy(pos);
    bhPickMesh.scale.setScalar(bh.category === 'supermassive' ? 7.5 : 6.2);
    bhPickMesh.userData = { kind: 'black-hole', id: bh.id };
    mwBlackHoleGroup.add(bhPickMesh);
    mwBlackHolePickTargets.push(bhPickMesh);

    mwBlackHoleVisuals.push({ bh, sprite, mat: spriteMat, ringMat });
  }
  mwCombinedPickTargets.push(...mwBlackHolePickTargets, ...mwPickTargets);

  // =========================================================================
  // 1B. MILKY WAY 3D ANATOMICAL STRUCTURES (Fermi/eROSITA, Local Bubble,
  //     Radcliffe Wave, Sagittarius Polar Tidal Stream)
  // =========================================================================
  const mwStructuresGroup = new THREE.Group();
  mwStructuresGroup.name = 'milky-way-anatomical-structures';
  mwDiskGroup.add(mwStructuresGroup);

  const mwBubbleMaterials: THREE.ShaderMaterial[] = [];
  const mwStructureLineMats: Array<{ mat: THREE.LineBasicMaterial; baseOpacity: number }> = [];
  const mwStructurePointMats: THREE.ShaderMaterial[] = [];

  // (a) Twin Fermi Gamma-Ray Bubbles (±25 kly) & outer eROSITA X-Ray Bubbles (±42 kly)
  // Invisible in visible light: by default drawn as very faint FrontSide outlines only
  // (zero interior colour fill) at every zoom; "Gamma/X-ray view (false colour)" boosts
  // opacity & subtle interior colour fill on demand.
  const bubbleSphereGeo = new THREE.SphereGeometry(1, 32, 24);
  const fermiMat = createFresnelBubbleMaterial('#f472b6', 0.055, 6.2, true, THREE.FrontSide, 0.0);
  const erositaMat = createFresnelBubbleMaterial('#fb923c', 0.042, 6.6, true, THREE.FrontSide, 0.0);
  mwBubbleMaterials.push(fermiMat, erositaMat);
  const fermiErositaLobes: THREE.Mesh[] = [];

  for (const sign of [1, -1] as const) {
    const fermiLobe = new THREE.Mesh(bubbleSphereGeo, fermiMat);
    fermiLobe.scale.set(17.5, 22.5, 17.5);
    fermiLobe.position.set(0, sign * 22.5, 0);
    fermiLobe.renderOrder = 3;
    mwStructuresGroup.add(fermiLobe);
    fermiErositaLobes.push(fermiLobe);

    const erositaLobe = new THREE.Mesh(bubbleSphereGeo, erositaMat);
    erositaLobe.scale.set(27.5, 34.5, 27.5);
    erositaLobe.position.set(0, sign * 33.5, 0);
    erositaLobe.renderOrder = 2;
    mwStructuresGroup.add(erositaLobe);
    fermiErositaLobes.push(erositaLobe);
  }

  // (b) Local Supernova Bubble (~1,000 ly cavity enclosing Solar System)
  const solSceneX = mapMilkyWayKlyToScene(-SOLAR_GALACTOCENTRIC_RADIUS_KLY);
  const solSceneY = mapMilkyWayKlyToScene(0.065);
  const localBubbleMat = createFresnelBubbleMaterial('#38bdf8', 0.42, 2.0, true);
  mwBubbleMaterials.push(localBubbleMat);
  const localBubbleMesh = new THREE.Mesh(bubbleSphereGeo, localBubbleMat);
  localBubbleMesh.position.set(solSceneX, solSceneY, 0);
  localBubbleMesh.scale.set(4.1, 3.3, 4.1);
  localBubbleMesh.renderOrder = 4;
  mwStructuresGroup.add(localBubbleMesh);

  // (c) Radcliffe Wave (9,000 ly undulating gaseous star-forming wave through Orion Spur)
  const radcliffeSegs = 64;
  const radcliffeVerts = new Float32Array((radcliffeSegs + 1) * 3);
  const radcliffeKnotPos = new Float32Array(28 * 3);
  const radcliffeKnotCol = new Float32Array(28 * 3);
  const radcliffeKnotSize = new Float32Array(28);
  const radColor = new THREE.Color('#34d399');
  const radKnotColor = new THREE.Color('#6ee7b7');
  for (let i = 0; i <= radcliffeSegs; i++) {
    const t = i / radcliffeSegs;
    const u = (t - 0.5) * 16.0; // ~9 kly span scaled cleanly along Orion Spur
    const rx = solSceneX - 1.2 + u * 0.28 + Math.sin(t * Math.PI) * 1.4;
    const rz = u * 0.92;
    const ry = solSceneY + Math.sin(t * Math.PI * 2.5 - 0.6) * 1.65;
    radcliffeVerts[i * 3] = rx;
    radcliffeVerts[i * 3 + 1] = ry;
    radcliffeVerts[i * 3 + 2] = rz;
  }
  for (let k = 0; k < 28; k++) {
    const idx = Math.min(radcliffeSegs, Math.round((k / 27) * radcliffeSegs));
    radcliffeKnotPos[k * 3] = radcliffeVerts[idx * 3];
    radcliffeKnotPos[k * 3 + 1] = radcliffeVerts[idx * 3 + 1];
    radcliffeKnotPos[k * 3 + 2] = radcliffeVerts[idx * 3 + 2];
    radcliffeKnotCol[k * 3] = radKnotColor.r;
    radcliffeKnotCol[k * 3 + 1] = radKnotColor.g;
    radcliffeKnotCol[k * 3 + 2] = radKnotColor.b;
    radcliffeKnotSize[k] = 2.6 + (k % 3) * 0.9;
  }
  const radGeo = new THREE.BufferGeometry();
  radGeo.setAttribute('position', new THREE.BufferAttribute(radcliffeVerts, 3));
  const radLineMat = new THREE.LineBasicMaterial({
    color: radColor,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const radLine = new THREE.Line(radGeo, radLineMat);
  mwStructuresGroup.add(radLine);
  mwStructureLineMats.push({ mat: radLineMat, baseOpacity: 0.72 });

  const radKnotGeo = new THREE.BufferGeometry();
  radKnotGeo.setAttribute('position', new THREE.BufferAttribute(radcliffeKnotPos, 3));
  radKnotGeo.setAttribute('color', new THREE.BufferAttribute(radcliffeKnotCol, 3));
  radKnotGeo.setAttribute('aSize', new THREE.BufferAttribute(radcliffeKnotSize, 1));
  const radKnotMat = createSoftStarCloudShaderMaterial(140);
  const radKnots = new THREE.Points(radKnotGeo, radKnotMat);
  radKnots.frustumCulled = false;
  mwStructuresGroup.add(radKnots);
  mwStructurePointMats.push(radKnotMat);

  // (d) Sagittarius Polar Tidal Stream (~100 kly polar stellar ribbon looping over Galactic poles)
  const sgrRng = createSeededRng(20261209);
  const sgrStarCount = 860;
  const sgrPos = new Float32Array(sgrStarCount * 3);
  const sgrCol = new Float32Array(sgrStarCount * 3);
  const sgrSize = new Float32Array(sgrStarCount);
  const sgrGold = new THREE.Color('#fbbf24');
  const sgrPale = new THREE.Color('#fef3c7');
  const sgrTraceSegs = 128;
  const sgrTraceVerts = new Float32Array((sgrTraceSegs + 1) * 3);
  const sgrTilt = 76 * DEG_TO_RAD;
  const sgrAz = 16 * DEG_TO_RAD;
  const cosT = Math.cos(sgrTilt);
  const sinT = Math.sin(sgrTilt);
  const cosA = Math.cos(sgrAz);
  const sinA = Math.sin(sgrAz);

  const evalSgrStreamPoint = (angle: number, out: THREE.Vector3) => {
    const r = 64 + Math.cos(angle * 2.0 - 0.5) * 18 + Math.sin(angle) * 10;
    const px = Math.cos(angle) * r;
    const pz = Math.sin(angle) * r * 0.88;
    const py1 = pz * sinT;
    const pz1 = pz * cosT;
    out.set(px * cosA - pz1 * sinA, py1, px * sinA + pz1 * cosA);
  };

  for (let i = 0; i <= sgrTraceSegs; i++) {
    const a = (i / sgrTraceSegs) * Math.PI * 2;
    evalSgrStreamPoint(a, _tmpVec);
    sgrTraceVerts[i * 3] = _tmpVec.x;
    sgrTraceVerts[i * 3 + 1] = _tmpVec.y;
    sgrTraceVerts[i * 3 + 2] = _tmpVec.z;
  }
  const sgrTraceGeo = new THREE.BufferGeometry();
  sgrTraceGeo.setAttribute('position', new THREE.BufferAttribute(sgrTraceVerts, 3));
  const sgrTraceMat = new THREE.LineDashedMaterial({
    color: 0xfbbf24,
    dashSize: 5.5,
    gapSize: 3.5,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const sgrTraceLine = new THREE.Line(sgrTraceGeo, sgrTraceMat);
  sgrTraceLine.computeLineDistances();
  mwStructuresGroup.add(sgrTraceLine);
  mwStructureLineMats.push({ mat: sgrTraceMat, baseOpacity: 0.34 });

  for (let i = 0; i < sgrStarCount; i++) {
    const a = sgrRng() * Math.PI * 2;
    evalSgrStreamPoint(a, _tmpVec);
    const spread = 3.8 + sgrRng() * 4.2;
    sgrPos[i * 3] = _tmpVec.x + gaussianRng(sgrRng) * spread;
    sgrPos[i * 3 + 1] = _tmpVec.y + gaussianRng(sgrRng) * spread;
    sgrPos[i * 3 + 2] = _tmpVec.z + gaussianRng(sgrRng) * spread;
    _tmpColor.copy(sgrGold).lerp(sgrPale, sgrRng() * 0.55).multiplyScalar(0.55 + sgrRng() * 0.45);
    sgrCol[i * 3] = _tmpColor.r;
    sgrCol[i * 3 + 1] = _tmpColor.g;
    sgrCol[i * 3 + 2] = _tmpColor.b;
    sgrSize[i] = 1.6 + sgrRng() * 2.2;
  }
  const sgrPointsGeo = new THREE.BufferGeometry();
  sgrPointsGeo.setAttribute('position', new THREE.BufferAttribute(sgrPos, 3));
  sgrPointsGeo.setAttribute('color', new THREE.BufferAttribute(sgrCol, 3));
  sgrPointsGeo.setAttribute('aSize', new THREE.BufferAttribute(sgrSize, 1));
  const sgrPointsMat = createSoftStarCloudShaderMaterial(165);
  const sgrPoints = new THREE.Points(sgrPointsGeo, sgrPointsMat);
  sgrPoints.frustumCulled = false;
  mwStructuresGroup.add(sgrPoints);
  mwStructurePointMats.push(sgrPointsMat);

  // Clickable pick targets & anchor positions for Milky Way's 4 3D anatomical structures
  const mwStructurePositions = new Map<string, THREE.Vector3>();
  const mwStructurePickTargets: THREE.Object3D[] = [];
  const addMwStructurePick = (id: string, pos: THREE.Vector3, radius: number) => {
    if (!mwStructurePositions.has(id)) {
      mwStructurePositions.set(id, pos.clone());
    }
    const pick = new THREE.Mesh(sharedPickGeo, sharedPickMat);
    pick.position.copy(pos);
    pick.scale.setScalar(radius);
    pick.userData = { kind: 'mw-structure', id };
    mwStructuresGroup.add(pick);
    mwStructurePickTargets.push(pick);
  };
  addMwStructurePick('struct-fermi-erosita', new THREE.Vector3(0, 24, 0), 18);
  addMwStructurePick('struct-fermi-erosita', new THREE.Vector3(0, -24, 0), 18);
  addMwStructurePick('struct-local-bubble', new THREE.Vector3(solSceneX, solSceneY + 2.4, 0), 5.2);
  addMwStructurePick('struct-radcliffe-wave', new THREE.Vector3(solSceneX - 0.5, solSceneY + 1.2, 5.2), 6.0);
  evalSgrStreamPoint(1.25, _tmpVec);
  addMwStructurePick('struct-sgr-stream', _tmpVec, 11.5);
  evalSgrStreamPoint(4.4, _tmpVec);
  addMwStructurePick('struct-sgr-stream', _tmpVec, 11.5);

  const mwAllPickTargets = [...mwCombinedPickTargets, ...mwStructurePickTargets];
  const mwNoBhWithStructuresPickTargets = [...mwPickTargets, ...mwStructurePickTargets];

  // =========================================================================
  // 2. LOCAL GROUP & NEIGHBORING GALAXIES SUB-SCENE (44 Galaxies · 590 Mly)
  // =========================================================================
  const localGroupGroup = new THREE.Group();
  localGroupGroup.name = 'local-group-scale-group';
  root.add(localGroupGroup);

  // Miniature Milky Way disk anchored at (0,0,0) in Local Group coordinates
  const lgMilkyWayDisk = buildMilkyWayParticleDisk(3200, 20, 20261207);
  localGroupGroup.add(lgMilkyWayDisk.points);

  const lgMwCoreMat = new THREE.SpriteMaterial({
    map: sharedGlowTex,
    color: 0xfef3c7,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const lgMwCoreSprite = new THREE.Sprite(lgMwCoreMat);
  lgMwCoreSprite.scale.set(11, 8.5, 1);
  localGroupGroup.add(lgMwCoreSprite);

  // Invisible volumetric raycast hit-sphere for the central Milky Way disk
  const mwLgPickMesh = new THREE.Mesh(sharedPickGeo, sharedPickMat);
  mwLgPickMesh.position.set(0, 0, 0);
  mwLgPickMesh.scale.setScalar(22.5);
  mwLgPickMesh.userData = { kind: 'galaxy', id: 'gal-milky-way' };
  localGroupGroup.add(mwLgPickMesh);
  lgPickTargets.push(mwLgPickMesh);

  // Build individual 3D neighboring galaxies + volumetric raycast hit spheres
  const builtNeighbors: Array<{
    node: GalaxySceneNode;
    group: THREE.Group;
    diskPoints: THREE.Points;
    isSpinningDisk: boolean;
    spinRate: number;
    starMaterial: THREE.ShaderMaterial;
    jetMaterials: THREE.LineBasicMaterial[];
    coreMaterial: THREE.SpriteMaterial;
  }> = [];

  for (let i = 0; i < galaxyNodes.length; i++) {
    const node = galaxyNodes[i];
    if (node.isMilkyWay) continue;
    const built = buildNeighborGalaxyObject(node, 9001 + i * 733);
    built.coreMaterial.map = sharedGlowTex;

    const hitSphere = new THREE.Mesh(sharedPickGeo, sharedPickMat);
    hitSphere.scale.setScalar(Math.max(6.2, node.visualRadius * 1.12));
    hitSphere.userData = { kind: 'galaxy', id: node.galaxy.id };
    built.group.add(hitSphere);
    lgPickTargets.push(hitSphere);

    localGroupGroup.add(built.group);
    builtNeighbors.push({ node, ...built });
  }

  // Extragalactic calibrated distance rings (0.5 Mly, 3 Mly Local Group, 15 Mly, 55 Mly Virgo)
  const lgRingsGroup = new THREE.Group();
  lgRingsGroup.name = 'local-group-distance-rings';
  for (let rIdx = 0; rIdx < GALAXY_DISTANCE_RINGS_MLY.length; rIdx++) {
    const mly = GALAXY_DISTANCE_RINGS_MLY[rIdx];
    const radius = mapDistanceMlyToSceneRadius(mly);
    const verts = new Float32Array((ringSegs + 1) * 3);
    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      verts[i * 3] = Math.cos(a) * radius;
      verts[i * 3 + 1] = 0;
      verts[i * 3 + 2] = Math.sin(a) * radius;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const isLocalGroupEdge = mly === 3;
    const mat = new THREE.LineBasicMaterial({
      color: isLocalGroupEdge ? 0x818cf8 : rIdx === 0 ? 0x38bdf8 : 0x64748b,
      transparent: true,
      opacity: isLocalGroupEdge ? 0.34 : 0.17,
      depthWrite: false,
      fog: false,
    });
    const ring = new THREE.LineLoop(geo, mat);
    ring.userData.baseOpacity = isLocalGroupEdge ? 0.34 : 0.17;
    lgRingsGroup.add(ring);
  }
  localGroupGroup.add(lgRingsGroup);

  // 3D Vertical Drop-Stems from each galaxy to Galactic midplane y = 0
  const maxStems = galaxyNodes.length;
  const stemVerts = new Float32Array(maxStems * 2 * 3);
  const stemCols = new Float32Array(maxStems * 2 * 3);
  const stemGeo = new THREE.BufferGeometry();
  const stemPosAttr = new THREE.BufferAttribute(stemVerts, 3);
  const stemColAttr = new THREE.BufferAttribute(stemCols, 3);
  stemGeo.setAttribute('position', stemPosAttr);
  stemGeo.setAttribute('color', stemColAttr);
  const stemMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const stemLines = new THREE.LineSegments(stemGeo, stemMat);
  stemLines.frustumCulled = false;
  localGroupGroup.add(stemLines);

  // Gravitational Group Filaments & MW–M31 Approach Bridge
  const filamentGroup = new THREE.Group();
  filamentGroup.name = 'galaxy-group-filaments';
  const filamentLines: Array<{ line: THREE.Line; baseOpacity: number; fromId: string; toId: string }> = [];

  for (const link of GALAXY_GROUP_LINKS) {
    const a = galaxyNodeById.get(link.fromId);
    const b = galaxyNodeById.get(link.toId);
    if (!a || !b) continue;

    // Slight graceful arch for the MW–M31 gravitational bridge
    const pts: THREE.Vector3[] = [];
    const steps = link.kind === 'merger-path' ? 28 : 2;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const lx = THREE.MathUtils.lerp(a.sceneX, b.sceneX, t);
      const ly =
        THREE.MathUtils.lerp(a.sceneY, b.sceneY, t) +
        (link.kind === 'merger-path' ? Math.sin(t * Math.PI) * 9.5 : 0);
      const lz = THREE.MathUtils.lerp(a.sceneZ, b.sceneZ, t);
      pts.push(new THREE.Vector3(lx, ly, lz));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const color =
      link.kind === 'merger-path'
        ? 0xf59e0b
        : link.kind === 'supercluster'
          ? 0x818cf8
          : link.kind === 'satellite'
            ? 0x38bdf8
            : 0x94a3b8;
    const baseOpacity = link.kind === 'merger-path' ? 0.65 : link.kind === 'supercluster' ? 0.28 : 0.36;
    const mat =
      link.kind === 'merger-path' || link.kind === 'supercluster'
        ? new THREE.LineDashedMaterial({
            color,
            dashSize: link.kind === 'merger-path' ? 4.2 : 6.0,
            gapSize: link.kind === 'merger-path' ? 2.4 : 4.2,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            fog: false,
          })
        : new THREE.LineBasicMaterial({
            color,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            fog: false,
          });
    const line = new THREE.Line(geo, mat);
    if (mat instanceof THREE.LineDashedMaterial) {
      line.computeLineDistances();
    }
    filamentGroup.add(line);
    filamentLines.push({ line, baseOpacity, fromId: link.fromId, toId: link.toId });
  }
  localGroupGroup.add(filamentGroup);

  // =========================================================================
  // 2B. LANIAKEA & COSMIC WEB SUB-SCENE (50 Mly – 800 Mly & JWST Horizon)
  // =========================================================================
  const cosmicWebGroup = new THREE.Group();
  cosmicWebGroup.name = 'cosmic-web-scale-group';
  root.add(cosmicWebGroup);

  const cwBuiltNodes: Array<{
    node: CosmicWebSceneNode;
    group: THREE.Group;
    pointsMat?: THREE.ShaderMaterial;
    coreMat?: THREE.SpriteMaterial;
    voidBubbleMat?: THREE.ShaderMaterial;
    voidRingMats: THREE.LineBasicMaterial[];
    horizonRingMats: THREE.MeshBasicMaterial[];
  }> = [];

  const cwVoidSphereGeo = new THREE.SphereGeometry(1, 28, 20);
  const cwHorizonRingGeo = new THREE.RingGeometry(0.84, 0.96, 48);

  for (let i = 0; i < cosmicWebNodes.length; i++) {
    const node = cosmicWebNodes[i];
    const rec = node.record;
    const nodeGroup = new THREE.Group();
    nodeGroup.name = `cosmic-web-${rec.id}`;
    nodeGroup.position.set(node.sceneX, node.sceneY, node.sceneZ);
    cosmicWebGroup.add(nodeGroup);

    const voidRingMats: THREE.LineBasicMaterial[] = [];
    const horizonRingMats: THREE.MeshBasicMaterial[] = [];
    let pointsMat: THREE.ShaderMaterial | undefined;
    let coreMat: THREE.SpriteMaterial | undefined;
    let voidBubbleMat: THREE.ShaderMaterial | undefined;

    if (rec.category === 'void') {
      // Translucent cavernous void sphere + 3 orthogonal contour rings
      voidBubbleMat = createFresnelBubbleMaterial(rec.colorHex, 0.34, 2.2, false);
      const voidMesh = new THREE.Mesh(cwVoidSphereGeo, voidBubbleMat);
      voidMesh.scale.setScalar(node.visualRadius);
      voidMesh.renderOrder = 2;
      nodeGroup.add(voidMesh);

      const contourSegs = 64;
      for (let axis = 0; axis < 3; axis++) {
        const cVerts = new Float32Array((contourSegs + 1) * 3);
        for (let s = 0; s <= contourSegs; s++) {
          const a = (s / contourSegs) * Math.PI * 2;
          const ca = Math.cos(a) * node.visualRadius;
          const sa = Math.sin(a) * node.visualRadius;
          if (axis === 0) {
            cVerts[s * 3] = ca;
            cVerts[s * 3 + 1] = 0;
            cVerts[s * 3 + 2] = sa;
          } else if (axis === 1) {
            cVerts[s * 3] = ca;
            cVerts[s * 3 + 1] = sa;
            cVerts[s * 3 + 2] = 0;
          } else {
            cVerts[s * 3] = 0;
            cVerts[s * 3 + 1] = ca;
            cVerts[s * 3 + 2] = sa;
          }
        }
        const cGeo = new THREE.BufferGeometry();
        cGeo.setAttribute('position', new THREE.BufferAttribute(cVerts, 3));
        const cMat = new THREE.LineBasicMaterial({
          color: new THREE.Color(rec.colorHex),
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: false,
        });
        const cLoop = new THREE.LineLoop(cGeo, cMat);
        nodeGroup.add(cLoop);
        voidRingMats.push(cMat);
      }
    } else if (rec.category === 'jwst-horizon') {
      // Deep cosmological JWST Cosmic Dawn beacon
      coreMat = new THREE.SpriteMaterial({
        map: sharedGlowTex,
        color: new THREE.Color(rec.colorHex),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const coreSprite = new THREE.Sprite(coreMat);
      coreSprite.scale.set(node.visualRadius * 1.9, node.visualRadius * 1.9, 1);
      nodeGroup.add(coreSprite);

      for (let rIdx = 0; rIdx < 2; rIdx++) {
        const rMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(rIdx === 0 ? rec.coreColorHex : rec.colorHex),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: false,
        });
        const ringMesh = new THREE.Mesh(cwHorizonRingGeo, rMat);
        ringMesh.scale.setScalar(node.visualRadius * (rIdx === 0 ? 0.65 : 1.05));
        ringMesh.rotation.x = rIdx === 0 ? Math.PI * 0.5 : Math.PI * 0.22;
        ringMesh.rotation.y = rIdx === 0 ? 0 : Math.PI * 0.35;
        nodeGroup.add(ringMesh);
        horizonRingMats.push(rMat);
      }
    } else {
      // Supercluster or rich galaxy cluster volumetric galaxy cloud
      const rng = createSeededRng(77001 + i * 1993);
      const count = node.isOrigin ? 320 : rec.category === 'supercluster' ? 740 : 380;
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const sz = new Float32Array(count);
      const cMain = new THREE.Color(rec.colorHex);
      const cCore = new THREE.Color(rec.coreColorHex);

      // Give superclusters 3-4 elongated filamentary sub-clumps so they read like cosmic-web knots
      const subClumps = rec.category === 'supercluster' ? 4 : 1;
      for (let p = 0; p < count; p++) {
        const clump = p % subClumps;
        const clumpAngle = (clump / Math.max(1, subClumps)) * Math.PI * 2 + i * 0.7;
        const clumpOffset = clump === 0 ? 0 : node.visualRadius * 0.42;
        const cx = Math.cos(clumpAngle) * clumpOffset;
        const cz = Math.sin(clumpAngle) * clumpOffset;
        const cy = clump === 0 ? 0 : ((clump % 2 === 0 ? 1 : -1) * node.visualRadius * 0.16);

        const r = Math.pow(rng(), 1.25) * node.visualRadius * (clump === 0 ? 0.92 : 0.58);
        const u = rng() * 2 - 1;
        const phi = rng() * Math.PI * 2;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        pos[p * 3] = cx + r * s * Math.cos(phi);
        pos[p * 3 + 1] = cy + r * u * 0.68;
        pos[p * 3 + 2] = cz + r * s * Math.sin(phi);

        const rn = Math.min(1, r / Math.max(1, node.visualRadius));
        _tmpColor.copy(cCore).lerp(cMain, Math.min(1, rn * 1.25));
        _tmpColor.multiplyScalar(0.55 + (1 - rn) * 0.55);
        col[p * 3] = _tmpColor.r;
        col[p * 3 + 1] = _tmpColor.g;
        col[p * 3 + 2] = _tmpColor.b;
        sz[p] = (rec.category === 'supercluster' ? 2.4 : 2.0) + (1 - rn) * 2.8;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
      pointsMat = createSoftStarCloudShaderMaterial(165);
      const pts = new THREE.Points(geo, pointsMat);
      pts.frustumCulled = false;
      nodeGroup.add(pts);

      coreMat = new THREE.SpriteMaterial({
        map: sharedGlowTex,
        color: new THREE.Color(rec.coreColorHex),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const coreSprite = new THREE.Sprite(coreMat);
      const coreScale = Math.max(7.5, node.visualRadius * 0.85);
      coreSprite.scale.set(coreScale, coreScale, 1);
      nodeGroup.add(coreSprite);
    }

    const hitSphere = new THREE.Mesh(sharedPickGeo, sharedPickMat);
    hitSphere.scale.setScalar(Math.max(11.0, node.visualRadius * (rec.category === 'void' ? 0.92 : 1.15)));
    hitSphere.userData = { kind: 'cosmic-web', id: rec.id };
    nodeGroup.add(hitSphere);
    cwPickTargets.push(hitSphere);

    cwBuiltNodes.push({
      node,
      group: nodeGroup,
      pointsMat,
      coreMat,
      voidBubbleMat,
      voidRingMats,
      horizonRingMats,
    });
  }

  // Cosmic Web calibrated distance rings (60, 220, 420, 700 Mly + outer JWST Horizon shell)
  const cwRingsGroup = new THREE.Group();
  cwRingsGroup.name = 'cosmic-web-distance-rings';
  for (let rIdx = 0; rIdx < COSMIC_WEB_DISTANCE_RINGS_MLY.length; rIdx++) {
    const mly = COSMIC_WEB_DISTANCE_RINGS_MLY[rIdx];
    const radius = mapCosmicWebMlyToSceneRadius(mly);
    const verts = new Float32Array((ringSegs + 1) * 3);
    for (let s = 0; s <= ringSegs; s++) {
      const a = (s / ringSegs) * Math.PI * 2;
      verts[s * 3] = Math.cos(a) * radius;
      verts[s * 3 + 1] = 0;
      verts[s * 3 + 2] = Math.sin(a) * radius;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const isLaniakeaCore = mly === 220;
    const mat = new THREE.LineBasicMaterial({
      color: isLaniakeaCore ? 0xf59e0b : rIdx === 0 ? 0x38bdf8 : 0x64748b,
      transparent: true,
      opacity: isLaniakeaCore ? 0.34 : 0.16,
      depthWrite: false,
      fog: false,
    });
    const loop = new THREE.LineLoop(geo, mat);
    loop.userData.baseOpacity = isLaniakeaCore ? 0.34 : 0.16;
    cwRingsGroup.add(loop);
  }
  // Outer JWST Cosmological Horizon dashed ring
  {
    const verts = new Float32Array((ringSegs + 1) * 3);
    for (let s = 0; s <= ringSegs; s++) {
      const a = (s / ringSegs) * Math.PI * 2;
      verts[s * 3] = Math.cos(a) * COSMIC_WEB_HORIZON_RADIUS;
      verts[s * 3 + 1] = 0;
      verts[s * 3 + 2] = Math.sin(a) * COSMIC_WEB_HORIZON_RADIUS;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const mat = new THREE.LineDashedMaterial({
      color: 0xf43f5e,
      dashSize: 9,
      gapSize: 6,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      fog: false,
    });
    const hLine = new THREE.Line(geo, mat);
    hLine.computeLineDistances();
    hLine.userData.baseOpacity = 0.24;
    cwRingsGroup.add(hLine);
  }
  cosmicWebGroup.add(cwRingsGroup);

  // Cosmic Web 3D Drop-Stems to Galactic midplane y = 0
  const cwMaxStems = cosmicWebNodes.length;
  const cwStemVerts = new Float32Array(cwMaxStems * 2 * 3);
  const cwStemCols = new Float32Array(cwMaxStems * 2 * 3);
  const cwStemGeo = new THREE.BufferGeometry();
  const cwStemPosAttr = new THREE.BufferAttribute(cwStemVerts, 3);
  const cwStemColAttr = new THREE.BufferAttribute(cwStemCols, 3);
  cwStemGeo.setAttribute('position', cwStemPosAttr);
  cwStemGeo.setAttribute('color', cwStemColAttr);
  const cwStemMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const cwStemLines = new THREE.LineSegments(cwStemGeo, cwStemMat);
  cwStemLines.frustumCulled = false;
  cosmicWebGroup.add(cwStemLines);

  // Cosmicflows-4 Peculiar Velocity Streamlines, DESI/Euclid Filaments & Animated Flow Tracers
  const cwFlowGroup = new THREE.Group();
  cwFlowGroup.name = 'cosmic-web-velocity-flows';
  const cwFlowLines: Array<{
    line: THREE.Line;
    baseOpacity: number;
    fromId: string;
    toId: string;
    kind: string;
  }> = [];
  const cwFlowCurves: Array<{
    p0: THREE.Vector3;
    p1: THREE.Vector3;
    p2: THREE.Vector3;
    color: THREE.Color;
    speed: number;
  }> = [];

  for (let fIdx = 0; fIdx < COSMIC_WEB_FLOWS.length; fIdx++) {
    const link = COSMIC_WEB_FLOWS[fIdx];
    const a = cosmicWebNodeById.get(link.fromId);
    const b = cosmicWebNodeById.get(link.toId);
    if (!a || !b) continue;

    const p0 = new THREE.Vector3(a.sceneX, a.sceneY, a.sceneZ);
    const p2 = new THREE.Vector3(b.sceneX, b.sceneY, b.sceneZ);
    const mid = p0.clone().add(p2).multiplyScalar(0.5);
    const span = p0.distanceTo(p2);
    const arch =
      link.kind === 'laniakea-stream'
        ? span * 0.14
        : link.kind === 'void-repulsion'
          ? span * 0.18
          : link.kind === 'horizon-ray'
            ? span * 0.08
            : span * 0.1;
    mid.y += (fIdx % 2 === 0 ? 1 : -0.6) * arch;

    const steps = 32;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const omt = 1 - t;
      pts.push(
        new THREE.Vector3(
          omt * omt * p0.x + 2 * omt * t * mid.x + t * t * p2.x,
          omt * omt * p0.y + 2 * omt * t * mid.y + t * t * p2.y,
          omt * omt * p0.z + 2 * omt * t * mid.z + t * t * p2.z
        )
      );
    }

    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const colorHex =
      link.kind === 'laniakea-stream'
        ? 0xf59e0b
        : link.kind === 'void-repulsion'
          ? 0x818cf8
          : link.kind === 'horizon-ray'
            ? 0xf43f5e
            : 0x38bdf8;
    const baseOpacity =
      link.kind === 'laniakea-stream'
        ? 0.62
        : link.kind === 'void-repulsion'
          ? 0.5
          : link.kind === 'horizon-ray'
            ? 0.28
            : 0.34;
    const isDashed = link.kind === 'horizon-ray' || link.kind === 'void-repulsion';
    const mat = isDashed
      ? new THREE.LineDashedMaterial({
          color: colorHex,
          dashSize: link.kind === 'horizon-ray' ? 7.5 : 4.8,
          gapSize: link.kind === 'horizon-ray' ? 5.0 : 3.0,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: false,
        })
      : new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          fog: false,
        });
    const line = new THREE.Line(geo, mat);
    if (mat instanceof THREE.LineDashedMaterial) {
      line.computeLineDistances();
    }
    cwFlowGroup.add(line);
    cwFlowLines.push({ line, baseOpacity, fromId: link.fromId, toId: link.toId, kind: link.kind });

    if (link.kind === 'laniakea-stream' || link.kind === 'void-repulsion') {
      cwFlowCurves.push({
        p0,
        p1: mid,
        p2,
        color: new THREE.Color(link.kind === 'laniakea-stream' ? '#fde68a' : '#a5b4fc'),
        speed: link.kind === 'laniakea-stream' ? 0.16 : 0.13,
      });
    }
  }

  // Animated peculiar-velocity tracer beads flowing along Laniakea & Void streamlines (zero-GC update)
  const tracersPerCurve = 12;
  const totalTracers = cwFlowCurves.length * tracersPerCurve;
  const tracerPos = new Float32Array(Math.max(1, totalTracers) * 3);
  const tracerCol = new Float32Array(Math.max(1, totalTracers) * 3);
  const tracerSize = new Float32Array(Math.max(1, totalTracers));
  for (let c = 0; c < cwFlowCurves.length; c++) {
    const curve = cwFlowCurves[c];
    for (let k = 0; k < tracersPerCurve; k++) {
      const idx = c * tracersPerCurve + k;
      tracerCol[idx * 3] = curve.color.r;
      tracerCol[idx * 3 + 1] = curve.color.g;
      tracerCol[idx * 3 + 2] = curve.color.b;
      tracerSize[idx] = 3.2;
    }
  }
  const cwTracerGeo = new THREE.BufferGeometry();
  const cwTracerPosAttr = new THREE.BufferAttribute(tracerPos, 3);
  cwTracerGeo.setAttribute('position', cwTracerPosAttr);
  cwTracerGeo.setAttribute('color', new THREE.BufferAttribute(tracerCol, 3));
  cwTracerGeo.setAttribute('aSize', new THREE.BufferAttribute(tracerSize, 1));
  const cwTracerMat = createSoftStarCloudShaderMaterial(180);
  const cwTracerPoints = new THREE.Points(cwTracerGeo, cwTracerMat);
  cwTracerPoints.frustumCulled = false;
  cwFlowGroup.add(cwTracerPoints);
  cosmicWebGroup.add(cwFlowGroup);

  // =========================================================================
  // 3. SHARED CAMERA-FACING CORNER-BRACKET SELECTION & HOVER MARKERS
  // =========================================================================
  const selectionBrackets = createSelectionBracketMarker({
    name: 'galactic-selection-brackets',
    renderOrder: 24,
  });
  root.add(selectionBrackets.mesh);

  const hoverBrackets = createSelectionBracketMarker({
    name: 'galactic-hover-brackets',
    renderOrder: 23,
  });
  root.add(hoverBrackets.mesh);

  let activeSelectionKey = '';
  let activeSelectionStartSec = 0;
  let lastGammaXrayBubbles = false;
  let lastSgrAMarkerOpacity = 0;

  // =========================================================================
  // 3B. DYNAMIC DEEP-INSIDE GALAXY INTERIOR SUB-SCENE (ANY CLICKED GALAXY)
  // =========================================================================
  const galaxyInteriorGroup = new THREE.Group();
  galaxyInteriorGroup.name = 'galaxy-interior-deep-dive';
  galaxyInteriorGroup.visible = false;
  root.add(galaxyInteriorGroup);

  const interiorSpinGroup = new THREE.Group();
  galaxyInteriorGroup.add(interiorSpinGroup);

  let builtInteriorGalaxyId: string | null = null;
  let interiorObjects: GalaxyInteriorObject[] = [];
  const interiorObjectPositions = new Map<string, THREE.Vector3>();
  let interiorPickTargets: THREE.Object3D[] = [];
  let interiorStarMat: THREE.ShaderMaterial | null = null;
  let interiorCoreSpriteMat: THREE.SpriteMaterial | null = null;
  let interiorFadeMaterials: Array<{
    mat: THREE.Material & { opacity?: number };
    baseOpacity: number;
  }> = [];
  let interiorShaderMaterials: THREE.ShaderMaterial[] = [];
  let interiorBeltSpinners: Array<{
    mesh: THREE.Object3D;
    speed: number;
  }> = [];
  let interiorJetMats: THREE.MeshBasicMaterial[] = [];
  let interiorRingLines: Array<{ mat: THREE.LineBasicMaterial; baseOpacity: number }> = [];
  let interiorSpinAngle = 0;

  const disposeInteriorSubScene = () => {
    interiorSpinGroup.traverse((obj) => {
      if (obj === interiorSpinGroup) return;
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        if (obj.geometry !== sharedPickGeo) {
          obj.geometry.dispose();
        }
        const m = obj.material;
        if (Array.isArray(m)) {
          m.forEach((mm) => {
            if (mm !== sharedPickMat) mm.dispose();
          });
        } else if (m !== sharedPickMat) {
          m.dispose();
        }
      } else if (obj instanceof THREE.Sprite) {
        obj.material.dispose();
      }
    });
    while (interiorSpinGroup.children.length > 0) {
      interiorSpinGroup.remove(interiorSpinGroup.children[0]);
    }
    interiorObjects = [];
    interiorObjectPositions.clear();
    interiorPickTargets = [];
    interiorStarMat = null;
    interiorCoreSpriteMat = null;
    interiorFadeMaterials = [];
    interiorShaderMaterials = [];
    interiorBeltSpinners = [];
    interiorJetMats = [];
    interiorRingLines = [];
  };

  const buildInteriorForGalaxy = (galaxyId: string) => {
    disposeInteriorSubScene();
    builtInteriorGalaxyId = galaxyId;
    interiorSpinAngle = 0;
    const node = galaxyNodeById.get(galaxyId);
    if (!node) return;

    const galaxy = node.galaxy;
    const radius = GALAXY_INTERIOR_SCENE_RADIUS;
    const rng = createSeededRng(20261210 ^ galaxyId.length * 7919 ^ Math.round(galaxy.distanceMly * 100));
    const starCount = 10500;
    const pos = new Float32Array(starCount * 3);
    const col = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);

    const diskColor = new THREE.Color(galaxy.colorHex);
    const coreColor = new THREE.Color(galaxy.coreColorHex);
    const hotPink = new THREE.Color('#f472b6');
    const cyanBlue = new THREE.Color('#38bdf8');
    const morph = galaxy.morphologyCategory;
    const isCartwheel = galaxy.id === 'gal-cartwheel';
    const isEinsteinLens = galaxy.id === 'gal-ngc6505';

    for (let i = 0; i < starCount; i++) {
      let x = 0;
      let y = 0;
      let z = 0;
      let mixCore = 0;
      let size = 1.6 + rng() * 2.4;

      if (isCartwheel) {
        if (i < starCount * 0.48) {
          // Expanding bright outer starburst ring
          const a = rng() * Math.PI * 2;
          const r = radius * (0.76 + gaussianRng(rng) * 0.06);
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          y = gaussianRng(rng) * 1.6;
          mixCore = 0.05;
          size = 2.0 + rng() * 2.6;
        } else if (i < starCount * 0.78) {
          // Glowing radial/curved dust spokes
          const spokeIdx = i % 7;
          const t = 0.22 + rng() * 0.56;
          const a = (spokeIdx / 7) * Math.PI * 2 + t * 0.85 + gaussianRng(rng) * 0.08;
          const r = radius * t;
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          y = gaussianRng(rng) * 1.4;
          mixCore = 0.35;
        } else {
          // Inner ring & bulge core
          const a = rng() * Math.PI * 2;
          const r = radius * Math.pow(rng(), 1.5) * 0.24;
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          y = gaussianRng(rng) * 2.4;
          mixCore = 0.9;
        }
      } else if (morph === 'spiral' || morph === 'barred-spiral') {
        if (i < starCount * 0.22) {
          // Galactic bulge / central bar
          const isBar = morph === 'barred-spiral';
          const rx = isBar ? radius * 0.28 : radius * 0.16;
          const rz = isBar ? radius * 0.11 : radius * 0.16;
          x = gaussianRng(rng) * rx;
          z = gaussianRng(rng) * rz;
          y = gaussianRng(rng) * 4.2;
          mixCore = 0.88;
        } else {
          const armCount = galaxy.id === 'gal-m51' || galaxy.id === 'gal-ngc1300' ? 2 : 4;
          const arm = i % armCount;
          const u = Math.pow(rng(), 0.72);
          const r = radius * (0.12 + u * 0.88);
          const wind = armCount === 2 ? 3.4 : 2.6;
          const theta = (arm / armCount) * Math.PI * 2 + u * wind + gaussianRng(rng) * (0.28 + u * 0.22);
          x = Math.cos(theta) * r;
          z = Math.sin(theta) * r;
          y = gaussianRng(rng) * (1.2 + (1 - u) * 2.8);
          mixCore = Math.max(0, 1 - u * 1.25) * 0.55;
        }
      } else if (morph === 'elliptical' || morph === 'dwarf-spheroidal' || morph === 'lenticular') {
        const flat = morph === 'lenticular' ? 0.26 : 0.68;
        const r = radius * Math.pow(rng(), 1.35) * 0.92;
        const cosP = 2 * rng() - 1;
        const sinP = Math.sqrt(Math.max(0, 1 - cosP * cosP));
        const theta = rng() * Math.PI * 2;
        x = r * sinP * Math.cos(theta);
        y = r * cosP * flat;
        z = r * sinP * Math.sin(theta);
        mixCore = Math.max(0, 1 - r / (radius * 0.75));
      } else {
        // Irregular / starburst merger clumps
        const clump = i % 6;
        const ca = (clump / 6) * Math.PI * 2;
        const cr = clump === 0 ? 0 : radius * (0.28 + (clump % 3) * 0.16);
        x = Math.cos(ca) * cr + gaussianRng(rng) * radius * 0.24;
        z = Math.sin(ca) * cr + gaussianRng(rng) * radius * 0.24;
        y = gaussianRng(rng) * radius * 0.12;
        mixCore = clump === 0 ? 0.65 : 0.2;
      }

      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      _tmpColor.copy(diskColor).lerp(coreColor, mixCore);
      if (rng() < 0.08 && morph !== 'elliptical' && morph !== 'dwarf-spheroidal') {
        _tmpColor.lerp(rng() > 0.5 ? hotPink : cyanBlue, 0.55);
      }
      const lum = 0.42 + rng() * 0.58;
      col[i * 3] = _tmpColor.r * lum;
      col[i * 3 + 1] = _tmpColor.g * lum;
      col[i * 3 + 2] = _tmpColor.b * lum;
      sizes[i] = size;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    interiorStarMat = createSoftStarCloudShaderMaterial(255);
    const starPoints = new THREE.Points(starGeo, interiorStarMat);
    starPoints.frustumCulled = false;
    interiorSpinGroup.add(starPoints);

    // Subtle galactic core glow
    interiorCoreSpriteMat = new THREE.SpriteMaterial({
      map: sharedGlowTex,
      color: coreColor,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const coreSprite = new THREE.Sprite(interiorCoreSpriteMat);
    coreSprite.scale.set(radius * 0.42, radius * 0.42, 1);
    interiorSpinGroup.add(coreSprite);

    // Galactocentric reference rings
    const ringFracs = [0.33, 0.66, 1.0];
    for (let rIdx = 0; rIdx < ringFracs.length; rIdx++) {
      const rr = radius * ringFracs[rIdx];
      const segs = 96;
      const rVerts = new Float32Array(segs * 3);
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        rVerts[s * 3] = Math.cos(a) * rr;
        rVerts[s * 3 + 1] = 0;
        rVerts[s * 3 + 2] = Math.sin(a) * rr;
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.BufferAttribute(rVerts, 3));
      const rMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      });
      const rLoop = new THREE.LineLoop(rGeo, rMat);
      interiorSpinGroup.add(rLoop);
      interiorRingLines.push({ mat: rMat, baseOpacity: rIdx === 2 ? 0.22 : 0.14 });
    }

    // Relativistic jets for AGN galaxies
    if (galaxy.hasRelativisticJet) {
      const jetGeo = new THREE.CylinderGeometry(0.35, 2.4, radius * 0.92, 14, 1, true);
      for (const sign of [1, -1] as const) {
        const jMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
        });
        const jet = new THREE.Mesh(jetGeo.clone(), jMat);
        jet.position.set(0, sign * radius * 0.46, 0);
        if (sign < 0) jet.rotation.x = Math.PI;
        interiorSpinGroup.add(jet);
        interiorJetMats.push(jMat);
      }
      jetGeo.dispose();
    }

    // Special Euclid Einstein Ring halo for NGC 6505
    if (isEinsteinLens) {
      const einGeo = new THREE.TorusGeometry(radius * 0.42, 0.72, 16, 96);
      const einMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const einMesh = new THREE.Mesh(einGeo, einMat);
      einMesh.rotation.x = Math.PI * 0.36;
      interiorSpinGroup.add(einMesh);
      interiorFadeMaterials.push({ mat: einMat, baseOpacity: 0.72 });
    }

    // Build clickable 3D astrophysical objects inside the galaxy!
    interiorObjects = getGalaxyInteriorObjects(galaxy);
    const rockGeo = createAsteroidArchetypeGeometry('lumpy-potato-a', 5, 0.34, 2);
    const dummy = new THREE.Object3D();

    for (let idx = 0; idx < interiorObjects.length; idx++) {
      const obj = interiorObjects[idx];
      const objGroup = new THREE.Group();
      objGroup.position.set(obj.localX, obj.localY, obj.localZ);
      interiorSpinGroup.add(objGroup);
      interiorObjectPositions.set(obj.id, new THREE.Vector3(obj.localX, obj.localY, obj.localZ));

      const mainCol = new THREE.Color(obj.colorHex);
      const accCol = new THREE.Color(obj.accentHex);

      if (obj.category === 'smbh') {
        const bhSphere = new THREE.Mesh(
          new THREE.SphereGeometry(1.75, 24, 18),
          new THREE.MeshBasicMaterial({ color: 0x02040a, transparent: true, opacity: 1 })
        );
        objGroup.add(bhSphere);
        interiorFadeMaterials.push({
          mat: bhSphere.material as THREE.MeshBasicMaterial,
          baseOpacity: 1,
        });

        const ringMat = new THREE.MeshBasicMaterial({
          color: mainCol,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(2.05, 4.9, 48), ringMat);
        ring.rotation.x = Math.PI * 0.44;
        objGroup.add(ring);
        interiorFadeMaterials.push({ mat: ringMat, baseOpacity: 0.85 });
        interiorBeltSpinners.push({ mesh: ring, speed: 0.55 });

        const haloMat = new THREE.SpriteMaterial({
          map: bhAmberTex,
          color: accCol,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.scale.set(obj.visualRadius * 2.4, obj.visualRadius * 2.4, 1);
        objGroup.add(halo);
        interiorFadeMaterials.push({ mat: haloMat, baseOpacity: 0.88 });
      } else if (obj.category === 'asteroid-belt') {
        // Real 3D instanced dark matte rocky planetesimal ring (authentic dark albedos, no glow)
        const rockCount = 96;
        const rockMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.96,
          metalness: 0.0,
          envMapIntensity: 0.1,
          transparent: true,
          opacity: 0,
        });
        const beltInst = new THREE.InstancedMesh(rockGeo.clone(), rockMat, rockCount);
        const bRng = createSeededRng(seededHashInt(obj.id));
        const rockCol = new THREE.Color();
        for (let r = 0; r < rockCount; r++) {
          const ang = (r / rockCount) * Math.PI * 2 + bRng() * 0.25;
          const dist = 2.2 + bRng() * 3.6;
          const hh = (bRng() - 0.5) * 1.1;
          dummy.position.set(Math.cos(ang) * dist, hh, Math.sin(ang) * dist);
          dummy.rotation.set(bRng() * Math.PI, bRng() * Math.PI, bRng() * Math.PI);
          dummy.scale.set(0.7 + bRng() * 0.9, 0.55 + bRng() * 0.8, 0.7 + bRng() * 0.9);
          dummy.updateMatrix();
          beltInst.setMatrixAt(r, dummy.matrix);
          const sampled = sampleBeltRockAlbedoColor(bRng(), bRng(), bRng());
          rockCol.setRGB(sampled.r, sampled.g, sampled.b);
          beltInst.setColorAt(r, rockCol);
        }
        beltInst.instanceMatrix.needsUpdate = true;
        if (beltInst.instanceColor) beltInst.instanceColor.needsUpdate = true;
        beltInst.rotation.x = 0.28;
        objGroup.add(beltInst);
        interiorFadeMaterials.push({ mat: rockMat, baseOpacity: 0.95 });
        interiorBeltSpinners.push({ mesh: beltInst, speed: 0.35 });

        const centerStarMat = new THREE.SpriteMaterial({
          map: sharedGlowTex,
          color: accCol,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const centerStar = new THREE.Sprite(centerStarMat);
        centerStar.scale.set(4.2, 4.2, 1);
        objGroup.add(centerStar);
        interiorFadeMaterials.push({ mat: centerStarMat, baseOpacity: 0.82 });
      } else if (obj.category === 'planet-disk') {
        const diskMat = new THREE.MeshBasicMaterial({
          color: mainCol,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const diskMesh = new THREE.Mesh(new THREE.RingGeometry(1.1, 4.4, 48), diskMat);
        diskMesh.rotation.x = Math.PI * 0.42;
        objGroup.add(diskMesh);
        interiorFadeMaterials.push({ mat: diskMat, baseOpacity: 0.76 });
        interiorBeltSpinners.push({ mesh: diskMesh, speed: 0.72 });

        const planetPivot = new THREE.Group();
        const planetMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 16, 12),
          new THREE.MeshBasicMaterial({ color: accCol, transparent: true, opacity: 0 })
        );
        planetMesh.position.set(2.8, 0, 0);
        planetPivot.add(planetMesh);
        objGroup.add(planetPivot);
        interiorFadeMaterials.push({
          mat: planetMesh.material as THREE.MeshBasicMaterial,
          baseOpacity: 0.96,
        });
        interiorBeltSpinners.push({ mesh: planetPivot, speed: 1.15 });

        const hostGlowMat = new THREE.SpriteMaterial({
          map: sharedGlowTex,
          color: 0xfef3c7,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const hostGlow = new THREE.Sprite(hostGlowMat);
        hostGlow.scale.set(5.2, 5.2, 1);
        objGroup.add(hostGlow);
        interiorFadeMaterials.push({ mat: hostGlowMat, baseOpacity: 0.9 });
      } else if (obj.category === 'nebula') {
        const nebMat1 = new THREE.SpriteMaterial({
          map: sharedGlowTex,
          color: mainCol,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const s1 = new THREE.Sprite(nebMat1);
        s1.scale.set(obj.visualRadius * 3.1, obj.visualRadius * 2.6, 1);
        objGroup.add(s1);
        interiorFadeMaterials.push({ mat: nebMat1, baseOpacity: 0.75 });

        const nebMat2 = new THREE.SpriteMaterial({
          map: sharedGlowTex,
          color: accCol,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const s2 = new THREE.Sprite(nebMat2);
        s2.position.set(1.6, 0.8, -1.2);
        s2.scale.set(obj.visualRadius * 2.1, obj.visualRadius * 2.1, 1);
        objGroup.add(s2);
        interiorFadeMaterials.push({ mat: nebMat2, baseOpacity: 0.62 });
      } else if (obj.category === 'remnant') {
        const shellMat = createFresnelBubbleMaterial(obj.colorHex, 0.62, 2.1, true);
        const shell = new THREE.Mesh(new THREE.SphereGeometry(obj.visualRadius * 0.75, 24, 18), shellMat);
        objGroup.add(shell);
        interiorShaderMaterials.push(shellMat);

        const coreMat = new THREE.SpriteMaterial({
          map: sharedGlowTex,
          color: accCol,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const coreS = new THREE.Sprite(coreMat);
        coreS.scale.set(4.0, 4.0, 1);
        objGroup.add(coreS);
        interiorFadeMaterials.push({ mat: coreMat, baseOpacity: 0.92 });
      } else if (obj.category === 'lensing-ring') {
        const lMat = new THREE.MeshBasicMaterial({
          color: mainCol,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const torus = new THREE.Mesh(new THREE.TorusGeometry(obj.visualRadius * 0.82, 0.35, 16, 64), lMat);
        objGroup.add(torus);
        interiorFadeMaterials.push({ mat: lMat, baseOpacity: 0.9 });
        interiorBeltSpinners.push({ mesh: torus, speed: 0.25 });
      } else {
        // Dense globular / super star cluster
        const cCount = 130;
        const cPos = new Float32Array(cCount * 3);
        const cCol = new Float32Array(cCount * 3);
        const cSize = new Float32Array(cCount);
        const cRng = createSeededRng(seededHashInt(obj.id));
        for (let k = 0; k < cCount; k++) {
          const cr = Math.pow(cRng(), 1.6) * obj.visualRadius * 0.95;
          const cp = 2 * cRng() - 1;
          const sp = Math.sqrt(Math.max(0, 1 - cp * cp));
          const ct = cRng() * Math.PI * 2;
          cPos[k * 3] = cr * sp * Math.cos(ct);
          cPos[k * 3 + 1] = cr * cp;
          cPos[k * 3 + 2] = cr * sp * Math.sin(ct);
          _tmpColor.copy(mainCol).lerp(accCol, cRng());
          cCol[k * 3] = _tmpColor.r;
          cCol[k * 3 + 1] = _tmpColor.g;
          cCol[k * 3 + 2] = _tmpColor.b;
          cSize[k] = 2.0 + cRng() * 2.2;
        }
        const cGeo = new THREE.BufferGeometry();
        cGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
        cGeo.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
        cGeo.setAttribute('aSize', new THREE.BufferAttribute(cSize, 1));
        const cMat = createSoftStarCloudShaderMaterial(185);
        const cPts = new THREE.Points(cGeo, cMat);
        objGroup.add(cPts);
        interiorShaderMaterials.push(cMat);
      }

      // Generous volumetric pick sphere so every interior object is effortless to click
      const pick = new THREE.Mesh(sharedPickGeo, sharedPickMat);
      pick.scale.setScalar(Math.max(5.5, obj.visualRadius * 1.45));
      pick.userData = { kind: 'galaxy-interior-object', id: obj.id, galaxyId: galaxy.id };
      objGroup.add(pick);
      interiorPickTargets.push(pick);
    }
    rockGeo.dispose();
  };

  function seededHashInt(str: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  let mwBlend = 1;
  let lgBlend = 0;
  let cwBlend = 0;
  let interiorBlend = 0;
  let mwSpinAngle = 0;
  let lgSpinAngle = 0;
  let lgTurntableAngle = 0;
  let cwTurntableAngle = 0;
  let lastStemFilterSig = '';
  let lastStemSelectedId: string | null = null;
  let lastCwStemFilterSig = '';
  let lastCwStemSelectedId: string | null = null;

  function syncDropStems(visibleGalaxyIds: Set<string> | null, selectedGalaxyId: string | null) {
    let vCount = 0;
    for (let i = 0; i < galaxyNodes.length; i++) {
      const n = galaxyNodes[i];
      if (n.isMilkyWay) continue;
      const isSelected = selectedGalaxyId === n.galaxy.id;
      const isMatch = visibleGalaxyIds === null || visibleGalaxyIds.has(n.galaxy.id);
      if (!isMatch && !isSelected) continue;

      const base = vCount * 3;
      stemVerts[base] = n.sceneX;
      stemVerts[base + 1] = n.sceneY;
      stemVerts[base + 2] = n.sceneZ;
      stemVerts[base + 3] = n.sceneX;
      stemVerts[base + 4] = 0;
      stemVerts[base + 5] = n.sceneZ;

      _tmpColor2.set(isSelected ? '#38bdf8' : n.galaxy.colorHex);
      const topG = isSelected ? 0.95 : 0.45;
      const botG = isSelected ? 0.35 : 0.1;
      stemCols[base] = _tmpColor2.r * topG;
      stemCols[base + 1] = _tmpColor2.g * topG;
      stemCols[base + 2] = _tmpColor2.b * topG;
      stemCols[base + 3] = _tmpColor2.r * botG;
      stemCols[base + 4] = _tmpColor2.g * botG;
      stemCols[base + 5] = _tmpColor2.b * botG;
      vCount += 2;
    }
    stemGeo.setDrawRange(0, vCount);
    stemPosAttr.needsUpdate = true;
    stemColAttr.needsUpdate = true;
  }

  function syncCosmicWebDropStems(
    visibleCosmicWebIds: Set<string> | null,
    selectedCosmicWebId: string | null,
    showVoids: boolean
  ) {
    let vCount = 0;
    for (let i = 0; i < cosmicWebNodes.length; i++) {
      const n = cosmicWebNodes[i];
      if (n.isOrigin) continue;
      if (n.record.category === 'void' && !showVoids) continue;
      const isSelected = selectedCosmicWebId === n.record.id;
      const isMatch = visibleCosmicWebIds === null || visibleCosmicWebIds.has(n.record.id);
      if (!isMatch && !isSelected) continue;

      const base = vCount * 3;
      cwStemVerts[base] = n.sceneX;
      cwStemVerts[base + 1] = n.sceneY;
      cwStemVerts[base + 2] = n.sceneZ;
      cwStemVerts[base + 3] = n.sceneX;
      cwStemVerts[base + 4] = 0;
      cwStemVerts[base + 5] = n.sceneZ;

      _tmpColor2.set(isSelected ? '#38bdf8' : n.record.colorHex);
      const topG = isSelected ? 0.95 : 0.45;
      const botG = isSelected ? 0.35 : 0.1;
      cwStemCols[base] = _tmpColor2.r * topG;
      cwStemCols[base + 1] = _tmpColor2.g * topG;
      cwStemCols[base + 2] = _tmpColor2.b * topG;
      cwStemCols[base + 3] = _tmpColor2.r * botG;
      cwStemCols[base + 4] = _tmpColor2.g * botG;
      cwStemCols[base + 5] = _tmpColor2.b * botG;
      vCount += 2;
    }
    cwStemGeo.setDrawRange(0, vCount);
    cwStemPosAttr.needsUpdate = true;
    cwStemColAttr.needsUpdate = true;
  }

  // -------------------------------------------------------------------------
  // In-Place Camera-Facing Black Hole Quad (Sgr A* and M87*, one active at a time)
  // Runs a lightweight WebGL1 Schwarzschild GR shader when approaching Sgr A* or M87*,
  // or swaps to the self-hosted EHT radio image in Smooth mode and XR on phones.
  // -------------------------------------------------------------------------
  const inPlaceSteps = selectBlackHoleRaySteps({
    isMobile: isLowMemoryOrMobileDevice(),
    variant: 'in-place',
  });
  const inPlaceStepScale = (48.0 / inPlaceSteps).toFixed(4);
  const inPlaceBhShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uInclination: { value: (25 * Math.PI) / 180 },
      uYaw: { value: 0.4 },
      uIsSgrA: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uInclination;
      uniform float uYaw;
      uniform float uIsSgrA;

      vec3 blackbodyColor(float kelvin) {
        float k = clamp(kelvin, 900.0, 40000.0);
        float t = k * 0.01;
        float r = t <= 66.0 ? 1.0 : 1.2929362 * pow(max(t - 60.0, 0.1), -0.1332048);
        float g = t <= 66.0
          ? 0.3900816 * log(max(t, 1.0)) - 0.6318414
          : 1.1298909 * pow(max(t - 60.0, 0.1), -0.0755148);
        float b = t >= 66.0
          ? 1.0
          : (t <= 19.0 ? 0.0 : 0.5432068 * log(max(t - 10.0, 1.0)) - 1.1962541);
        float lowFade = clamp((k - 700.0) / 1400.0, 0.15, 1.0);
        return clamp(vec3(r, g, b), 0.0, 1.0) * lowFade;
      }

      void main() {
        vec2 p = vUv - 0.5;
        float rad = length(p);
        float edgeMask = smoothstep(0.5, 0.24, rad);
        if (edgeMask <= 0.002 || uOpacity <= 0.002) {
          discard;
        }

        float camDist = 18.0;
        float inc = clamp(uInclination, 0.12, 1.45);
        vec3 ro = vec3(
          sin(inc) * sin(uYaw) * camDist,
          cos(inc) * camDist,
          sin(inc) * cos(uYaw) * camDist
        );
        vec3 fwd = normalize(-ro);
        vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
        vec3 up = cross(right, fwd);
        vec3 rd = normalize(fwd + (right * p.x + up * p.y) * 1.12);

        vec3 pos = ro;
        vec3 vel = rd;
        vec3 accum = vec3(0.0);
        float absorbed = 0.0;
        float minR = 100.0;
        float transmittance = 1.0;

        const float R_ISCO = 3.0;
        const float R_OUTER = 9.2;
        const float NT_PEAK = 0.21384106;
        float isSgrA = step(0.5, uIsSgrA);

        for (int i = 0; i < ${inPlaceSteps}; i++) {
          float r = length(pos);
          if (r <= 1.02) {
            absorbed = 1.0;
            minR = min(minR, r);
            break;
          }
          if (r > 26.0 && dot(pos, vel) > 0.0) {
            break;
          }
          float stepLen = clamp((r - 0.96) * 0.15 * ${inPlaceStepScale}, 0.05, 0.72 * ${inPlaceStepScale});
          vec3 L = cross(pos, vel);
          float h2 = dot(L, L);
          float r2 = r * r;
          vec3 accel = -1.5 * h2 * pos / (r2 * r2 * r);
          vec3 nextVel = normalize(vel + accel * stepLen);
          vec3 nextPos = pos + normalize(vel + nextVel) * stepLen;

          // Continuous segment closest-approach prevents discrete step-quantization ripples
          vec3 seg = nextPos - pos;
          float segLenSq = max(dot(seg, seg), 1e-6);
          float tSeg = clamp(-dot(pos, seg) / segLenSq, 0.0, 1.0);
          float segMinR = length(pos + seg * tSeg);
          minR = min(minR, segMinR);

          if ((pos.y > 0.0 && nextPos.y <= 0.0) || (pos.y < 0.0 && nextPos.y >= 0.0)) {
            float tHit = abs(pos.y) / max(1e-5, abs(pos.y - nextPos.y));
            vec3 hit = mix(pos, nextPos, tHit);
            float hr = length(hit.xz);
            if (hr > R_ISCO && hr <= R_OUTER) {
              vec3 gasDir = normalize(vec3(-hit.z, 0.0, hit.x));
              float cosPsi = clamp(dot(normalize(-vel), gasDir), -1.0, 1.0);
              float beta = sqrt(1.0 / (2.0 * (hr - 1.0)));
              float gFactor = sqrt(max(0.0, 1.0 - 1.5 / hr)) / max(0.24, 1.0 - beta * cosPsi);
              float outerFade = smoothstep(R_OUTER, R_OUTER - 2.6, hr);

              if (isSgrA > 0.5) {
                // Sgr A* (EHT 2022): dim, warm orange-amber synchrotron ring, smooth radial falloff,
                // gently brighter on the Doppler-approaching side, zero concentric stripes or white clipping
                float innerTurnOn = smoothstep(R_ISCO, R_ISCO + 0.55, hr);
                float radialFalloff = exp(-(hr - R_ISCO) * 0.72) * innerTurnOn * outerFade;
                float dopplerAsym = mix(0.54, 1.48, 0.5 + 0.5 * cosPsi);
                float warmK = mix(1750.0, 2950.0, clamp(radialFalloff * 0.85 + (0.5 + 0.5 * cosPsi) * 0.25, 0.0, 1.0));
                float emiss = radialFalloff * dopplerAsym * 0.78;
                accum += blackbodyColor(warmK) * emiss * transmittance;
                transmittance *= mix(0.84, 0.52, clamp(radialFalloff, 0.0, 1.0));
              } else {
                // M87* (EHT 2019): smooth warm orange-gold relativistic ring, band-free falloff
                float ntRaw = pow(hr, -0.75) * pow(max(0.0, 1.0 - sqrt(R_ISCO / hr)), 0.25);
                float tNorm = clamp(ntRaw / NT_PEAK, 0.0, 1.0);
                float g2 = gFactor * gFactor;
                float g3 = clamp(g2 * gFactor, 0.12, 3.2);
                float warmK = 1900.0 + 1850.0 * tNorm * clamp(gFactor, 0.6, 1.35);
                float emiss = pow(tNorm, 1.45) * outerFade * g3 * 0.62;
                accum += blackbodyColor(warmK) * emiss * transmittance;
                transmittance *= mix(0.76, 0.42, clamp(tNorm * 0.8, 0.0, 1.0));
              }
            }
          }
          pos = nextPos;
          vel = nextVel;
        }

        // Smooth lensed photon ring (warm amber for Sgr A*, warm gold for M87*, never clipped white)
        float ringWidth = mix(10.5, 8.5, isSgrA);
        float photonRing = exp(-pow((minR - 1.52) * ringWidth, 2.0)) * (1.0 - absorbed * 0.92);
        // Subtle one-sided EHT Doppler brightness asymmetry on the lensed ring
        float ringAzimuth = atan(p.y, p.x);
        float ringAsym = mix(0.68, 1.32, 0.5 + 0.5 * cos(ringAzimuth - uYaw * 0.35 + 0.8));
        vec3 photonCol = blackbodyColor(mix(3450.0, 2750.0, isSgrA)) * photonRing * ringAsym * mix(0.48, 0.42, isSgrA);

        vec3 col = accum + photonCol;
        // Soft highlight roll-off preserves warm amber-orange hue instead of saturating to white
        col = col / (col + vec3(mix(1.05, 1.28, isSgrA)));
        col = pow(max(col, vec3(0.0)), vec3(1.0 / 1.95));

        vec3 outCol = col * edgeMask * uOpacity;
        if (max(outCol.r, max(outCol.g, outCol.b)) <= 0.002) {
          discard;
        }
        float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * (1.2 / 255.0);
        gl_FragColor = vec4(max(vec3(0.0), outCol + vec3(dither)), 1.0);
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Opaque black shadow occluder disc matching the Schwarzschild critical shadow diameter (~5.2 R_s).
  // Renders with NormalBlending & depthWrite AFTER stars, bulge particles, Fermi/eROSITA bubbles,
  // and landmark sprites (renderOrder = 13) so nothing behind the event horizon bleeds through.
  const inPlaceBhShadowMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uShadowRadius: { value: 0.1302 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uOpacity;
      uniform float uShadowRadius;
      void main() {
        if (uOpacity <= 0.002) {
          discard;
        }
        float rad = length(vUv - 0.5);
        if (rad > uShadowRadius + 0.006) {
          discard;
        }
        float mask = 1.0 - smoothstep(uShadowRadius - 0.004, uShadowRadius + 0.006, rad);
        float alpha = clamp(mask * uOpacity, 0.0, 1.0);
        if (alpha <= 0.002) {
          discard;
        }
        gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: true,
    blending: THREE.NormalBlending,
  });

  const inPlaceBhImageMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null as THREE.Texture | null },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec2 vUv;
      uniform sampler2D uMap;
      uniform float uOpacity;
      void main() {
        float rad = length(vUv - 0.5);
        float edgeMask = smoothstep(0.5, 0.30, rad);
        if (edgeMask <= 0.002 || uOpacity <= 0.002) {
          discard;
        }
        vec3 texCol = max(texture2D(uMap, vUv).rgb - vec3(0.035), vec3(0.0));
        float shadowCut = smoothstep(0.06, 0.118, rad);
        vec3 outCol = texCol * shadowCut * edgeMask * uOpacity;
        if (max(outCol.r, max(outCol.g, outCol.b)) <= 0.002) {
          discard;
        }
        float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * (1.2 / 255.0);
        gl_FragColor = vec4(max(vec3(0.0), outCol + vec3(dither)), 1.0);
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const inPlaceBhGroup = new THREE.Group();
  inPlaceBhGroup.name = 'in-place-black-hole-group';
  inPlaceBhGroup.visible = false;

  const inPlaceBhGeo = new THREE.PlaneGeometry(1, 1);
  const inPlaceBhShadowMesh = new THREE.Mesh(inPlaceBhGeo, inPlaceBhShadowMat);
  inPlaceBhShadowMesh.name = 'in-place-black-hole-shadow';
  inPlaceBhShadowMesh.renderOrder = 13;
  inPlaceBhGroup.add(inPlaceBhShadowMesh);

  const inPlaceBhQuad = new THREE.Mesh(inPlaceBhGeo, inPlaceBhShaderMat);
  inPlaceBhQuad.name = 'in-place-black-hole-quad';
  inPlaceBhQuad.position.z = 0.01;
  inPlaceBhQuad.renderOrder = 14;
  inPlaceBhGroup.add(inPlaceBhQuad);

  root.add(inPlaceBhGroup);

  let activeShadowTarget: 'sgra' | 'm87' | null = null;
  let activeShadowRadiusScene = 0;
  let activeKeepOutRadiusScene = 0;
  const activeShadowWorldCenter = new THREE.Vector3();
  const _selectedBracketPos = new THREE.Vector3();
  const _hoverBracketPos = new THREE.Vector3();
  const isSgrACoreTargetId = (id: string | null | undefined): boolean =>
    id === 'bh-sgr-a' || id === 'mw-sgr-a' || id === 'mw-euclid-bulge';

  const ehtQuadTextures = new Map<'sgra' | 'm87', THREE.Texture>();
  const ehtQuadRequested = new Set<'sgra' | 'm87'>();
  const ehtQuadLoader = new THREE.TextureLoader();

  function getOrLoadEhtQuadTexture(target: 'sgra' | 'm87'): THREE.Texture | null {
    const cached = ehtQuadTextures.get(target);
    if (cached) return cached;
    if (ehtQuadRequested.has(target)) return null;
    ehtQuadRequested.add(target);

    const urls =
      target === 'sgra'
        ? resolveEhtImageUrls(
            '/textures/eht/sgra-eht.jpg',
            'https://cdn.eso.org/images/screen/eso2208-eht-mwa.jpg'
          )
        : resolveEhtImageUrls(
            '/textures/eht/m87-eht.jpg',
            'https://cdn.eso.org/images/screen/eso1907a.jpg'
          );

    const onLoaded = (tex: THREE.Texture) => {
      if (galacticLayerDisposed) {
        tex.dispose();
        return;
      }
      capTextureForDevice(tex);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      ehtQuadTextures.set(target, tex);
    };

    ehtQuadLoader.load(urls.primaryUrl, onLoaded, undefined, () => {
      if (galacticLayerDisposed) return;
      ehtQuadLoader.load(urls.fallbackUrl, onLoaded, undefined, () => {
        // Leave quad gracefully hidden/fallback if both local and proxy fail
      });
    });
    return null;
  }

  return {
    root,
    getGalaxyNodes: () => galaxyNodes,
    getGalaxyNodeById: (id: string) => galaxyNodeById.get(id),
    getCosmicWebNodes: () => cosmicWebNodes,
    getCosmicWebNodeById: (id: string) => cosmicWebNodeById.get(id),
    getInteriorObjects: () => interiorObjects,
    getInteriorObjectPosition: (id: string, out: THREE.Vector3) => {
      const p = interiorObjectPositions.get(id);
      if (!p) return false;
      out.copy(p);
      if (interiorSpinGroup.rotation.y !== 0) {
        out.applyAxisAngle(_yAxis, interiorSpinGroup.rotation.y);
      }
      return true;
    },
    getMilkyWayStructurePosition: (id: string, out: THREE.Vector3) => {
      const p = mwStructurePositions.get(id);
      if (!p) return false;
      out.copy(p);
      if (mwDiskGroup.rotation.y !== 0) {
        out.applyAxisAngle(_yAxis, mwDiskGroup.rotation.y);
      }
      return true;
    },
    getPickTargets: (
      scaleMode: CosmicScaleMode,
      includeBlackHoles = true,
      enteredGalaxyId: string | null = null,
      includeStructures = true
    ) => {
      if (scaleMode === 'local-group' && enteredGalaxyId && enteredGalaxyId !== 'gal-milky-way') {
        if (builtInteriorGalaxyId !== enteredGalaxyId) {
          buildInteriorForGalaxy(enteredGalaxyId);
        }
        return interiorPickTargets;
      }
      if (scaleMode === 'milky-way') {
        if (includeBlackHoles) {
          return includeStructures ? mwAllPickTargets : mwCombinedPickTargets;
        }
        return includeStructures ? mwNoBhWithStructuresPickTargets : mwPickTargets;
      }
      return scaleMode === 'cosmic-web' ? cwPickTargets : lgPickTargets;
    },
    getLandmarkPosition: (id: string, out: THREE.Vector3) => {
      const p = landmarkPositions.get(id);
      if (!p) return false;
      out.copy(p);
      // Apply current subtle Milky Way disk rotation so labels/picks stay 100% locked onto landmarks
      if (mwDiskGroup.rotation.y !== 0) {
        out.applyAxisAngle(_yAxis, mwDiskGroup.rotation.y);
      }
      return true;
    },
    getBlackHolePosition: (id: string, out: THREE.Vector3) => {
      const p = blackHolePositions.get(id);
      if (!p) return false;
      out.copy(p);
      if (mwDiskGroup.rotation.y !== 0) {
        out.applyAxisAngle(_yAxis, mwDiskGroup.rotation.y);
      }
      return true;
    },
    getArmLabelPosition: (armId: string, out: THREE.Vector3) => {
      const p = armLabelPositions.get(armId);
      if (!p) return false;
      out.copy(p);
      if (mwDiskGroup.rotation.y !== 0) {
        out.applyAxisAngle(_yAxis, mwDiskGroup.rotation.y);
      }
      return true;
    },
    getArmLabelCandidatePositions: (armId: string, outList: THREE.Vector3[]) => {
      const pts = armLabelCandidatePositions.get(armId);
      if (!pts) return 0;
      const count = Math.min(pts.length, outList.length);
      for (let i = 0; i < count; i++) {
        outList[i].copy(pts[i]);
        if (mwDiskGroup.rotation.y !== 0) {
          outList[i].applyAxisAngle(_yAxis, mwDiskGroup.rotation.y);
        }
      }
      return count;
    },
    getGalacticBubbleOpacity: () => ({
      fermi: fermiMat.uniforms.uOpacity.value as number,
      erosita: erositaMat.uniforms.uOpacity.value as number,
    }),
    getGalacticBubbleRenderState: () => ({
      fermiEffectiveOpacity:
        (fermiMat.uniforms.uBaseOpacity.value as number) *
        (fermiMat.uniforms.uOpacity.value as number),
      erositaEffectiveOpacity:
        (erositaMat.uniforms.uBaseOpacity.value as number) *
        (erositaMat.uniforms.uOpacity.value as number),
      fermiInteriorFill: fermiMat.uniforms.uInteriorFill.value as number,
      erositaInteriorFill: erositaMat.uniforms.uInteriorFill.value as number,
      gammaXrayView: lastGammaXrayBubbles,
    }),
    getSgrAShadowState: () => ({
      shadowOpacity: inPlaceBhGroup.visible ? (inPlaceBhShadowMat.uniforms.uOpacity.value as number) : 0,
      markerOpacity: lastSgrAMarkerOpacity,
      innerCut: mwCoreGlowMat.uniforms.uInnerCut.value as number,
      inPlaceVisible: inPlaceBhGroup.visible && activeShadowTarget === 'sgra',
    }),
    getActiveInPlaceShadowSpec: (outCenter: THREE.Vector3) => {
      outCenter.copy(activeShadowWorldCenter);
      return {
        active: inPlaceBhGroup.visible && activeShadowTarget !== null && activeShadowRadiusScene > 0,
        target: activeShadowTarget,
        shadowRadiusScene: activeShadowRadiusScene,
        keepOutRadiusScene: activeKeepOutRadiusScene,
      };
    },
    getCoreParticleClearState: () => ({
      strength: mwStars.material.uniforms.uCoreClearStrength.value as number,
      radius: mwStars.material.uniforms.uCoreClearRadius.value as number,
      fadeSpan: mwStars.material.uniforms.uCoreClearFadeSpan.value as number,
    }),
    getBracketDebugState: () => ({
      selectionVisible: selectionBrackets.mesh.visible,
      hoverVisible: hoverBrackets.mesh.visible,
      inPlaceBhFragmentShader: inPlaceBhShaderMat.fragmentShader,
    }),
    getGalaxyPosition: (id: string, out: THREE.Vector3) => {
      const n = galaxyNodeById.get(id);
      if (!n) return false;
      out.set(n.sceneX, n.sceneY, n.sceneZ);
      if (localGroupGroup.rotation.y !== 0) {
        out.applyAxisAngle(_yAxis, localGroupGroup.rotation.y);
      }
      return true;
    },
    getCosmicWebPosition: (id: string, out: THREE.Vector3) => {
      const n = cosmicWebNodeById.get(id);
      if (!n) return false;
      out.set(n.sceneX, n.sceneY, n.sceneZ);
      if (cosmicWebGroup.rotation.y !== 0) {
        out.applyAxisAngle(_yAxis, cosmicWebGroup.rotation.y);
      }
      return true;
    },
    getVisualRadiusForTarget: (scaleMode: CosmicScaleMode, id: string | null) => {
      if (scaleMode === 'milky-way') {
        if (!id) return MILKY_WAY_SCENE_RADIUS;
        if (blackHolePositions.has(id)) {
          return id === 'bh-sgr-a' ? 20 : 13;
        }
        if (mwStructurePositions.has(id)) {
          return id === 'struct-fermi-erosita' || id === 'struct-sgr-stream' ? 28 : 14;
        }
        const lm = MILKY_WAY_LANDMARKS.find((l) => l.id === id);
        if (!lm) return 18;
        return lm.category === 'galactic-core' ? 22 : lm.category === 'solar-system' ? 14 : 16;
      }
      if (scaleMode === 'cosmic-web') {
        if (!id) return 180;
        const node = cosmicWebNodeById.get(id);
        return node ? Math.max(14, node.visualRadius) : 22;
      }
      if (!id) return 160;
      const intObj = interiorObjects.find((o) => o.id === id);
      if (intObj) return intObj.visualRadius;
      const node = galaxyNodeById.get(id);
      return node ? node.visualRadius : 16;
    },
    update: ({
      elapsed,
      dt,
      camera,
      scaleMode,
      opacity,
      selectedGalaxyId,
      selectedLandmarkId,
      selectedBlackHoleId = null,
      selectedStructureId = null,
      selectedCosmicWebId = null,
      enteredGalaxyId = null,
      selectedInteriorObjectId = null,
      hoveredGalaxyId = null,
      hoveredLandmarkId = null,
      hoveredBlackHoleId = null,
      hoveredStructureId = null,
      hoveredCosmicWebId = null,
      hoveredInteriorObjectId = null,
      visibleGalaxyIds,
      visibleCosmicWebIds = null,
      showDistanceRings,
      showDropStems,
      showGroupFilaments,
      showArmLabels,
      showBlackHoles = true,
      showGalacticStructures = true,
      showGammaXrayBubbles = false,
      showCosmicFlows = true,
      showCosmicVoids = true,
      rotateGalaxies = true,
      rotationSpeed = 1.0,
      turntableOrbit = false,
      starGlowIntensity = 1.0,
      useEhtImageQuad = false,
      isXrActive = false,
    }) => {
      const clampedOpacity = THREE.MathUtils.clamp(opacity, 0, 1);
      root.visible = clampedOpacity > 0.005;
      if (!root.visible) return;

      const safeDt = Math.max(0.001, Math.min(dt, 0.1));
      const speedMult = THREE.MathUtils.clamp(
        Number.isFinite(rotationSpeed) ? rotationSpeed : 1.0,
        0.25,
        6.0
      );
      const isDeepInside =
        scaleMode === 'local-group' &&
        Boolean(enteredGalaxyId) &&
        enteredGalaxyId !== 'gal-milky-way';

      if (isDeepInside && enteredGalaxyId && builtInteriorGalaxyId !== enteredGalaxyId) {
        buildInteriorForGalaxy(enteredGalaxyId);
      }

      const targetMw = scaleMode === 'milky-way' ? 1 : 0;
      const targetLg = scaleMode === 'local-group' && !isDeepInside ? 1 : 0;
      const targetCw = scaleMode === 'cosmic-web' ? 1 : 0;
      const targetInterior = isDeepInside ? 1 : 0;
      mwBlend = THREE.MathUtils.damp(mwBlend, targetMw, 6.5, safeDt);
      lgBlend = THREE.MathUtils.damp(lgBlend, targetLg, 6.5, safeDt);
      cwBlend = THREE.MathUtils.damp(cwBlend, targetCw, 6.5, safeDt);
      interiorBlend = THREE.MathUtils.damp(interiorBlend, targetInterior, 6.5, safeDt);

      const glowGain = THREE.MathUtils.clamp(starGlowIntensity, 0.15, 2.2);
      const mwAlpha = mwBlend * clampedOpacity;
      const lgAlpha = lgBlend * clampedOpacity;
      const cwAlpha = cwBlend * clampedOpacity;
      const intAlpha = interiorBlend * clampedOpacity;

      // Update Milky Way Scale Sub-Scene
      milkyWayGroup.visible = mwAlpha > 0.01;
      if (!milkyWayGroup.visible && lazySupernovaModels) {
        for (let i = 0; i < mwSupernovaShells.length; i++) mwSupernovaShells[i].slot?.sync(false, false);
      }
      if (milkyWayGroup.visible) {
        // Galactic rotation (clockwise as viewed from North Galactic Pole)
        if (rotateGalaxies) {
          mwSpinAngle -= safeDt * 0.048 * speedMult;
        }
        mwDiskGroup.rotation.y = mwSpinAngle;
        const mwScale = THREE.MathUtils.lerp(0.24, 1.0, mwBlend);
        milkyWayGroup.scale.setScalar(mwScale);

        mwStars.material.uniforms.uOpacity.value = mwAlpha;
        mwStars.material.uniforms.uGlowIntensity.value = glowGain;
        // World-space distance to galactic centre works consistently across desktop, Smooth mode, and WebXR rigs
        if (camera.parent) {
          camera.getWorldPosition(_camWorldPos);
        } else {
          _camWorldPos.copy(camera.position);
        }
        milkyWayGroup.getWorldPosition(_mwCenterWorldPos);
        const camDistToCore = _camWorldPos.distanceTo(_mwCenterWorldPos);

        const sgrAQuadAlpha =
          scaleMode === 'milky-way' && mwAlpha > 0.12 && showBlackHoles
            ? computeSgrACloseApproachFade(camDistToCore) * mwAlpha
            : 0;
        const sgrAMarkerAtten = 1.0 - THREE.MathUtils.smoothstep(sgrAQuadAlpha, 0.05, 0.42);
        // Sgr A*'s black-hole icon fades in ONLY on close approach (never a dark dot from far away)
        const sgrAMarkerApproachFade = 1.0 - THREE.MathUtils.smoothstep(camDistToCore, 54, 92);
        // Fade all three central galactic-core landmark sprites out completely when approaching Sgr A*
        // so stacked additive sprites never form white bands over the black hole close-up
        const coreLandmarkCloseFade = THREE.MathUtils.smoothstep(camDistToCore, 44, 105);
        // Smoothly clear bulge particles around the magnified Sgr A* shadow in close-up
        mwStars.material.uniforms.uCoreClearStrength.value = THREE.MathUtils.smoothstep(
          sgrAQuadAlpha,
          0.02,
          0.45
        );

        // Smooth warm yellow-orange core bulge glow quad:
        // soft and bright with NO dark inner hole at overview distance; gently cuts inner
        // shadow footprint only on close approach to Sgr A*.
        const closeGlowT = THREE.MathUtils.smoothstep(sgrAQuadAlpha, 0.05, 0.65);
        mwCoreGlowMesh.quaternion.copy(camera.quaternion);
        mwCoreGlowMesh.scale.setScalar(THREE.MathUtils.lerp(40, 22, closeGlowT));
        mwCoreGlowMat.uniforms.uOpacity.value =
          THREE.MathUtils.lerp(0.26, 0.095, closeGlowT) * mwAlpha;
        mwCoreGlowMat.uniforms.uInnerCut.value = closeGlowT;

        mwArmLinesGroup.visible = showArmLabels;
        if (showArmLabels) {
          for (let i = 0; i < mwArmLinesGroup.children.length; i++) {
            const line = mwArmLinesGroup.children[i] as THREE.Line;
            const baseOp = typeof line.userData.baseOpacity === 'number' ? line.userData.baseOpacity : 0.25;
            (line.material as THREE.LineBasicMaterial).opacity = baseOp * mwAlpha;
          }
        }

        mwRingsGroup.visible = showDistanceRings;
        if (showDistanceRings) {
          for (let i = 0; i < mwRingsGroup.children.length; i++) {
            const ring = mwRingsGroup.children[i] as THREE.LineLoop;
            const baseOp = typeof ring.userData.baseOpacity === 'number' ? ring.userData.baseOpacity : 0.18;
            (ring.material as THREE.LineBasicMaterial).opacity = baseOp * mwAlpha;
          }
        }

        for (let i = 0; i < mwLandmarkSprites.length; i++) {
          const item = mwLandmarkSprites[i];
          const isSel = selectedLandmarkId === item.landmark.id;
          const isHov = hoveredLandmarkId === item.landmark.id;
          if (item.landmark.category === 'galactic-core') {
            // Keep the three stacked core landmark glows (mw-sgr-a, mw-euclid-bulge, mw-sgr-b2)
            // subtle from afar and completely faded out on close approach to Sgr A* so they
            // never add up to clipped white or band around the black hole.
            const baseCoreOp =
              item.landmark.id === 'mw-sgr-a'
                ? 0.16
                : isSel
                  ? 0.34
                  : isHov
                    ? 0.3
                    : 0.2;
            item.mat.opacity = baseCoreOp * coreLandmarkCloseFade * sgrAMarkerAtten * mwAlpha;
          } else if (item.landmark.category === 'supernova-remnant') {
            const has3dShell = mwSupernovaLoadedIds.has(item.landmark.id);
            const baseOp = has3dShell
              ? isSel
                ? 0.34
                : isHov
                  ? 0.28
                  : 0.2
              : isSel
                ? 0.68
                : isHov
                  ? 0.6
                  : 0.46;
            item.mat.opacity = baseOp * mwAlpha;
          } else {
            item.mat.opacity = (isSel ? 0.84 : isHov ? 0.78 : 0.58) * mwAlpha;
          }
          if (item.ringMat) {
            item.ringMat.opacity = (isHov ? 1.0 : 0.85) * mwAlpha;
          }
        }

        // Lazy-load & gently animate NASA volumetric 3D supernova remnants in the Milky Way
        if (mwAlpha > 0.15) {
          ensureSupernovaModelsLoaded();
        }
        if (lazySupernovaModels) {
          // iPhone app: a remnant's model loads when the user selects it and is disposed when it is
          // neither selected nor on screen. Nothing loads in the background.
          for (let i = 0; i < mwSupernovaShells.length; i++) {
            const shell = mwSupernovaShells[i];
            if (!shell.slot) continue;
            shell.pivot.getWorldPosition(_snWorld);
            const view = modelScreenState(_snWorld, shell.asset.sceneRadius, camera, viewportHeight());
            shell.slot.sync(selectedLandmarkId === shell.landmarkId && mwAlpha > 0.15, view.onScreen && mwAlpha > 0.04);
          }
        }
        for (let i = 0; i < mwSupernovaShells.length; i++) {
          const sn = mwSupernovaShells[i];
          const hasModel = sn.model !== null;
          sn.pivot.visible = hasModel && mwAlpha > 0.04;
          if (sn.pivot.visible) {
            const isSel = selectedLandmarkId === sn.landmarkId;
            const isHov = hoveredLandmarkId === sn.landmarkId;
            const targetScale = isSel ? 1.24 : isHov ? 1.12 : 1.0;
            sn.pivot.scale.setScalar(targetScale * THREE.MathUtils.clamp(mwAlpha * 1.25, 0.2, 1.0));
            sn.pivot.rotation.y = elapsed * 0.14 + sn.spinPhase;
            sn.pivot.rotation.x = Math.sin(elapsed * 0.07 + sn.spinPhase) * 0.18;
          }
        }

        mwBlackHoleGroup.visible = showBlackHoles;
        lastSgrAMarkerOpacity = 0;
        if (showBlackHoles) {
          for (let i = 0; i < mwBlackHoleVisuals.length; i++) {
            const item = mwBlackHoleVisuals[i];
            const isSel = selectedBlackHoleId === item.bh.id;
            const isHov = hoveredBlackHoleId === item.bh.id;
            if (item.bh.id === 'bh-sgr-a') {
              // Strictly 0 at overview distance so no black dot appears in the galaxy bulge;
              // fades in only on close approach and hands off smoothly to inPlaceBhGroup.
              const sgrOp =
                (isSel ? 1.0 : isHov ? 0.96 : 0.88) *
                sgrAMarkerApproachFade *
                sgrAMarkerAtten *
                mwAlpha;
              item.mat.opacity = sgrOp;
              item.sprite.visible = sgrOp > 0.004;
              lastSgrAMarkerOpacity = sgrOp;
            } else {
              item.mat.opacity = (isSel ? 0.94 : isHov ? 0.9 : 0.78) * mwAlpha;
              item.sprite.visible = item.mat.opacity > 0.004;
            }
            if (item.ringMat) {
              item.ringMat.opacity = (isSel ? 0.72 : isHov ? 0.62 : 0.42) * mwAlpha;
            }
          }
        }

        // Milky Way 3D Anatomical Structures (Fermi/eROSITA Bubbles, Local Bubble, Radcliffe Wave, Sgr Stream)
        lastGammaXrayBubbles = Boolean(showGammaXrayBubbles);
        mwStructuresGroup.visible = showGalacticStructures;
        if (showGalacticStructures) {
          const bubbleDistFade = computeGalacticBubbleDistanceFade(camDistToCore);
          if (showGammaXrayBubbles) {
            // False-colour Gamma/X-ray view ON: reveal the Fermi pink & eROSITA orange lobes
            fermiMat.uniforms.uBaseOpacity.value = 0.34;
            fermiMat.uniforms.uRimPower.value = 3.0;
            fermiMat.uniforms.uInteriorFill.value = 0.14;
            erositaMat.uniforms.uBaseOpacity.value = 0.24;
            erositaMat.uniforms.uRimPower.value = 3.4;
            erositaMat.uniforms.uInteriorFill.value = 0.1;
            const falseColorOpacity = mwAlpha * Math.max(0.55, bubbleDistFade);
            fermiMat.uniforms.uOpacity.value = falseColorOpacity;
            erositaMat.uniforms.uOpacity.value = falseColorOpacity;
          } else {
            // Default optical view: very faint outlines only (zero solid colour wash) at every zoom
            fermiMat.uniforms.uBaseOpacity.value = 0.055;
            fermiMat.uniforms.uRimPower.value = 6.2;
            fermiMat.uniforms.uInteriorFill.value = 0.0;
            erositaMat.uniforms.uBaseOpacity.value = 0.042;
            erositaMat.uniforms.uRimPower.value = 6.6;
            erositaMat.uniforms.uInteriorFill.value = 0.0;
            const outlineOpacity = mwAlpha * bubbleDistFade;
            fermiMat.uniforms.uOpacity.value = outlineOpacity;
            erositaMat.uniforms.uOpacity.value = outlineOpacity;
          }
          const showBubbleLobes = (fermiMat.uniforms.uOpacity.value as number) > 0.004;
          for (let i = 0; i < fermiErositaLobes.length; i++) {
            fermiErositaLobes[i].visible = showBubbleLobes;
          }
          localBubbleMat.uniforms.uOpacity.value = mwAlpha;
          for (let i = 0; i < mwStructureLineMats.length; i++) {
            mwStructureLineMats[i].mat.opacity = mwStructureLineMats[i].baseOpacity * mwAlpha;
          }
          for (let i = 0; i < mwStructurePointMats.length; i++) {
            mwStructurePointMats[i].uniforms.uOpacity.value = mwAlpha * 0.85;
            mwStructurePointMats[i].uniforms.uGlowIntensity.value = glowGain;
          }
        }
      }

      // Update Local Group & Neighboring Galaxies Sub-Scene
      localGroupGroup.visible = lgAlpha > 0.01;
      if (localGroupGroup.visible) {
        const lgScale = THREE.MathUtils.lerp(1.45, 1.0, lgBlend);
        localGroupGroup.scale.setScalar(lgScale);

        const isMwHovered = hoveredGalaxyId === 'gal-milky-way';
        const isMwSelected = selectedGalaxyId === 'gal-milky-way';
        if (rotateGalaxies) {
          lgSpinAngle -= safeDt * 0.072 * speedMult;
          if (turntableOrbit) {
            lgTurntableAngle += safeDt * 0.045 * speedMult;
          }
        }
        localGroupGroup.rotation.y = lgTurntableAngle;
        lgMilkyWayDisk.points.rotation.y = lgSpinAngle;
        lgMilkyWayDisk.material.uniforms.uOpacity.value = lgAlpha;
        lgMilkyWayDisk.material.uniforms.uGlowIntensity.value =
          glowGain * (isMwSelected ? 1.2 : isMwHovered ? 1.14 : 1.0);
        lgMwCoreMat.opacity = (isMwSelected || isMwHovered ? 0.74 : 0.58) * lgAlpha;

        for (let i = 0; i < builtNeighbors.length; i++) {
          const nb = builtNeighbors[i];
          const isSel = selectedGalaxyId === nb.node.galaxy.id;
          const isHov = hoveredGalaxyId === nb.node.galaxy.id;
          const isMatch = visibleGalaxyIds === null || visibleGalaxyIds.has(nb.node.galaxy.id);
          const visGain = isSel || isHov ? 1.0 : isMatch ? 0.95 : 0.25;

          if (rotateGalaxies) {
            if (nb.isSpinningDisk) {
              nb.diskPoints.rotation.y -= safeDt * nb.spinRate * 1.85 * speedMult;
            } else {
              nb.diskPoints.rotation.y -= safeDt * 0.018 * speedMult;
            }
          }
          nb.starMaterial.uniforms.uOpacity.value = lgAlpha * visGain;
          nb.starMaterial.uniforms.uGlowIntensity.value =
            glowGain * (isSel ? 1.28 : isHov ? 1.2 : 1.0);
          nb.coreMaterial.opacity = (isSel ? 0.76 : isHov ? 0.68 : 0.46) * lgAlpha * visGain;
          for (let j = 0; j < nb.jetMaterials.length; j++) {
            nb.jetMaterials[j].opacity = (isSel ? 0.9 : isHov ? 0.76 : 0.52) * lgAlpha * visGain;
          }
        }

        lgRingsGroup.visible = showDistanceRings;
        if (showDistanceRings) {
          for (let i = 0; i < lgRingsGroup.children.length; i++) {
            const ring = lgRingsGroup.children[i] as THREE.LineLoop;
            const baseOp = typeof ring.userData.baseOpacity === 'number' ? ring.userData.baseOpacity : 0.18;
            (ring.material as THREE.LineBasicMaterial).opacity = baseOp * lgAlpha;
          }
        }

        const stemSig =
          visibleGalaxyIds === null
            ? 'ALL'
            : `${visibleGalaxyIds.size}:${Array.from(visibleGalaxyIds).join(',')}`;
        if (stemSig !== lastStemFilterSig || selectedGalaxyId !== lastStemSelectedId) {
          lastStemFilterSig = stemSig;
          lastStemSelectedId = selectedGalaxyId;
          syncDropStems(visibleGalaxyIds, selectedGalaxyId);
        }
        stemLines.visible = showDropStems;
        stemMat.opacity = 0.36 * lgAlpha;

        filamentGroup.visible = showGroupFilaments;
        if (showGroupFilaments) {
          for (let i = 0; i < filamentLines.length; i++) {
            const fl = filamentLines[i];
            const touchesSelected =
              selectedGalaxyId !== null &&
              (fl.fromId === selectedGalaxyId || fl.toId === selectedGalaxyId);
            const touchesHovered =
              hoveredGalaxyId !== null &&
              (fl.fromId === hoveredGalaxyId || fl.toId === hoveredGalaxyId);
            const mat = fl.line.material as THREE.LineBasicMaterial;
            mat.opacity =
              Math.min(1, fl.baseOpacity * (touchesSelected ? 1.45 : touchesHovered ? 1.28 : 1.0)) *
              lgAlpha;
          }
        }
      }

      // Update Laniakea & Cosmic Web Sub-Scene
      cosmicWebGroup.visible = cwAlpha > 0.01;
      if (cosmicWebGroup.visible) {
        const cwScale = THREE.MathUtils.lerp(1.42, 1.0, cwBlend);
        cosmicWebGroup.scale.setScalar(cwScale);

        if (rotateGalaxies && turntableOrbit) {
          cwTurntableAngle += safeDt * 0.036 * speedMult;
        }
        cosmicWebGroup.rotation.y = cwTurntableAngle;

        for (let i = 0; i < cwBuiltNodes.length; i++) {
          const item = cwBuiltNodes[i];
          const rec = item.node.record;
          const isVoid = rec.category === 'void';
          const isSel = selectedCosmicWebId === rec.id;
          const isHov = hoveredCosmicWebId === rec.id;
          const isMatch = visibleCosmicWebIds === null || visibleCosmicWebIds.has(rec.id);

          if (isVoid && !showCosmicVoids && !isSel) {
            item.group.visible = false;
            continue;
          }
          item.group.visible = true;
          const visGain = isSel || isHov ? 1.0 : isMatch ? 0.94 : 0.24;

          if (item.pointsMat) {
            item.pointsMat.uniforms.uOpacity.value = cwAlpha * visGain;
            item.pointsMat.uniforms.uGlowIntensity.value =
              glowGain * (isSel ? 1.32 : isHov ? 1.2 : 1.0);
          }
          if (item.coreMat) {
            const pulse =
              rec.category === 'jwst-horizon' ? 0.82 + 0.18 * Math.sin(elapsed * 2.4 + i) : 1.0;
            item.coreMat.opacity =
              (isSel ? 0.92 : isHov ? 0.78 : rec.category === 'jwst-horizon' ? 0.74 : 0.5) *
              pulse *
              cwAlpha *
              visGain;
          }
          if (item.voidBubbleMat) {
            item.voidBubbleMat.uniforms.uOpacity.value =
              (isSel ? 1.2 : isHov ? 1.05 : 0.82) * cwAlpha * visGain;
          }
          for (let r = 0; r < item.voidRingMats.length; r++) {
            item.voidRingMats[r].opacity =
              (isSel ? 0.54 : isHov ? 0.42 : 0.22) * cwAlpha * visGain;
          }
          for (let h = 0; h < item.horizonRingMats.length; h++) {
            const hPulse = 0.72 + 0.28 * Math.sin(elapsed * 2.0 + h * 1.4);
            item.horizonRingMats[h].opacity =
              (isSel ? 0.95 : isHov ? 0.85 : 0.58) * hPulse * cwAlpha * visGain;
          }
        }

        cwRingsGroup.visible = showDistanceRings;
        if (showDistanceRings) {
          for (let i = 0; i < cwRingsGroup.children.length; i++) {
            const ring = cwRingsGroup.children[i] as THREE.Line;
            const baseOp = typeof ring.userData.baseOpacity === 'number' ? ring.userData.baseOpacity : 0.18;
            (ring.material as THREE.LineBasicMaterial).opacity = baseOp * cwAlpha;
          }
        }

        const cwStemSig = `${showCosmicVoids ? 'V' : 'N'}:${
          visibleCosmicWebIds === null
            ? 'ALL'
            : `${visibleCosmicWebIds.size}:${Array.from(visibleCosmicWebIds).join(',')}`
        }`;
        if (cwStemSig !== lastCwStemFilterSig || selectedCosmicWebId !== lastCwStemSelectedId) {
          lastCwStemFilterSig = cwStemSig;
          lastCwStemSelectedId = selectedCosmicWebId;
          syncCosmicWebDropStems(visibleCosmicWebIds, selectedCosmicWebId, showCosmicVoids);
        }
        cwStemLines.visible = showDropStems;
        cwStemMat.opacity = 0.34 * cwAlpha;

        cwFlowGroup.visible = showCosmicFlows;
        if (showCosmicFlows) {
          for (let i = 0; i < cwFlowLines.length; i++) {
            const fl = cwFlowLines[i];
            if (fl.kind === 'void-repulsion' && !showCosmicVoids) {
              fl.line.visible = false;
              continue;
            }
            fl.line.visible = true;
            const touchesSelected =
              selectedCosmicWebId !== null &&
              (fl.fromId === selectedCosmicWebId || fl.toId === selectedCosmicWebId);
            const touchesHovered =
              hoveredCosmicWebId !== null &&
              (fl.fromId === hoveredCosmicWebId || fl.toId === hoveredCosmicWebId);
            const mat = fl.line.material as THREE.LineBasicMaterial;
            mat.opacity =
              Math.min(1, fl.baseOpacity * (touchesSelected ? 1.48 : touchesHovered ? 1.25 : 1.0)) *
              cwAlpha;
          }

          // Advance zero-GC peculiar-velocity tracer beads along Cosmicflows-4 streamlines
          for (let c = 0; c < cwFlowCurves.length; c++) {
            const curve = cwFlowCurves[c];
            for (let k = 0; k < tracersPerCurve; k++) {
              const idx = c * tracersPerCurve + k;
              const t = ((elapsed * curve.speed * speedMult + k / tracersPerCurve) % 1 + 1) % 1;
              const omt = 1 - t;
              tracerPos[idx * 3] =
                omt * omt * curve.p0.x + 2 * omt * t * curve.p1.x + t * t * curve.p2.x;
              tracerPos[idx * 3 + 1] =
                omt * omt * curve.p0.y + 2 * omt * t * curve.p1.y + t * t * curve.p2.y;
              tracerPos[idx * 3 + 2] =
                omt * omt * curve.p0.z + 2 * omt * t * curve.p1.z + t * t * curve.p2.z;
            }
          }
          cwTracerPosAttr.needsUpdate = true;
          cwTracerMat.uniforms.uOpacity.value = 0.88 * cwAlpha;
          cwTracerMat.uniforms.uGlowIntensity.value = glowGain;
        }
      }

      // Update Deep-Inside Galaxy Interior Sub-Scene
      galaxyInteriorGroup.visible = intAlpha > 0.01;
      if (galaxyInteriorGroup.visible) {
        const intScale = THREE.MathUtils.lerp(0.35, 1.0, interiorBlend);
        galaxyInteriorGroup.scale.setScalar(intScale);
        if (rotateGalaxies) {
          interiorSpinAngle -= safeDt * 0.032 * speedMult;
        }
        interiorSpinGroup.rotation.y = interiorSpinAngle;

        if (interiorStarMat) {
          interiorStarMat.uniforms.uOpacity.value = intAlpha;
          interiorStarMat.uniforms.uGlowIntensity.value = glowGain;
        }
        if (interiorCoreSpriteMat) {
          const camDist = camera.position.length();
          const coreFade = THREE.MathUtils.smoothstep(camDist, 14, 72);
          interiorCoreSpriteMat.opacity = 0.24 * coreFade * intAlpha;
        }
        for (let i = 0; i < interiorFadeMaterials.length; i++) {
          const entry = interiorFadeMaterials[i];
          entry.mat.opacity = entry.baseOpacity * intAlpha;
        }
        for (let i = 0; i < interiorShaderMaterials.length; i++) {
          const sm = interiorShaderMaterials[i];
          if (sm.uniforms.uOpacity) sm.uniforms.uOpacity.value = intAlpha;
          if (sm.uniforms.uGlowIntensity) sm.uniforms.uGlowIntensity.value = glowGain;
        }
        for (let i = 0; i < interiorBeltSpinners.length; i++) {
          interiorBeltSpinners[i].mesh.rotation.y += safeDt * interiorBeltSpinners[i].speed * speedMult;
        }
        for (let i = 0; i < interiorJetMats.length; i++) {
          interiorJetMats[i].opacity = 0.36 * intAlpha;
        }
        for (let i = 0; i < interiorRingLines.length; i++) {
          interiorRingLines[i].mat.opacity = showDistanceRings
            ? interiorRingLines[i].baseOpacity * intAlpha
            : 0;
        }
      }

      // Update Shared Camera-Facing Corner-Bracket Selection Marker
      let showReticle = false;
      let reticleRadius = 6;
      let selectionKey = '';
      let isSelectedTargetHovered = false;
      if (isDeepInside && selectedInteriorObjectId && intAlpha > 0.2) {
        const p = interiorObjectPositions.get(selectedInteriorObjectId);
        if (p) {
          _tmpVec.copy(p);
          if (interiorSpinGroup.rotation.y !== 0) {
            _tmpVec.applyAxisAngle(_yAxis, interiorSpinGroup.rotation.y);
          }
          const obj = interiorObjects.find((o) => o.id === selectedInteriorObjectId);
          // Frame black hole objects outside their photon ring & glow
          const isBhObj = obj?.category === 'smbh';
          reticleRadius = isBhObj
            ? Math.max(8.2, (obj?.visualRadius ?? 5.5) * 1.45)
            : Math.max(4.4, (obj?.visualRadius ?? 4.8) * 1.15);
          selectionKey = `int:${selectedInteriorObjectId}`;
          isSelectedTargetHovered = hoveredInteriorObjectId === selectedInteriorObjectId;
          showReticle = true;
        }
      } else if (scaleMode === 'milky-way' && selectedBlackHoleId && mwAlpha > 0.2) {
        const p = blackHolePositions.get(selectedBlackHoleId);
        if (p) {
          _tmpVec.copy(p);
          if (mwDiskGroup.rotation.y !== 0) {
            const c = Math.cos(mwDiskGroup.rotation.y);
            const s = Math.sin(mwDiskGroup.rotation.y);
            const rx = _tmpVec.x * c + _tmpVec.z * s;
            const rz = -_tmpVec.x * s + _tmpVec.z * c;
            _tmpVec.set(rx, _tmpVec.y, rz);
          }
          // Sit cleanly outside Sgr A*'s photon ring and warm glow (quad radius ~5.25 -> brackets at 7.4)
          reticleRadius = selectedBlackHoleId === 'bh-sgr-a' ? 7.4 : 3.2;
          selectionKey = `bh:${selectedBlackHoleId}`;
          isSelectedTargetHovered = hoveredBlackHoleId === selectedBlackHoleId;
          showReticle = true;
        }
      } else if (scaleMode === 'milky-way' && selectedStructureId && mwAlpha > 0.2) {
        const p = mwStructurePositions.get(selectedStructureId);
        if (p) {
          _tmpVec.copy(p);
          if (mwDiskGroup.rotation.y !== 0) {
            _tmpVec.applyAxisAngle(_yAxis, mwDiskGroup.rotation.y);
          }
          reticleRadius = selectedStructureId === 'struct-fermi-erosita' ? 16 : 7.5;
          selectionKey = `struct:${selectedStructureId}`;
          isSelectedTargetHovered = hoveredStructureId === selectedStructureId;
          showReticle = true;
        }
      } else if (scaleMode === 'milky-way' && selectedLandmarkId && mwAlpha > 0.2) {
        const p = landmarkPositions.get(selectedLandmarkId);
        if (p) {
          _tmpVec.copy(p);
          if (mwDiskGroup.rotation.y !== 0) {
            const c = Math.cos(mwDiskGroup.rotation.y);
            const s = Math.sin(mwDiskGroup.rotation.y);
            const rx = _tmpVec.x * c + _tmpVec.z * s;
            const rz = -_tmpVec.x * s + _tmpVec.z * c;
            _tmpVec.set(rx, _tmpVec.y, rz);
          }
          reticleRadius = selectedLandmarkId === 'mw-sgr-a' ? 7.4 : 4.8;
          selectionKey = `lm:${selectedLandmarkId}`;
          isSelectedTargetHovered = hoveredLandmarkId === selectedLandmarkId;
          showReticle = true;
        }
      } else if (scaleMode === 'local-group' && !isDeepInside && selectedGalaxyId && lgAlpha > 0.2) {
        const node = galaxyNodeById.get(selectedGalaxyId);
        if (node) {
          _tmpVec.set(node.sceneX, node.sceneY, node.sceneZ);
          if (localGroupGroup.rotation.y !== 0) {
            _tmpVec.applyAxisAngle(_yAxis, localGroupGroup.rotation.y);
          }
          reticleRadius = Math.max(7.2, node.visualRadius * 1.12);
          selectionKey = `gal:${selectedGalaxyId}`;
          isSelectedTargetHovered = hoveredGalaxyId === selectedGalaxyId;
          showReticle = true;
        }
      } else if (scaleMode === 'cosmic-web' && selectedCosmicWebId && cwAlpha > 0.2) {
        const node = cosmicWebNodeById.get(selectedCosmicWebId);
        if (node) {
          _tmpVec.set(node.sceneX, node.sceneY, node.sceneZ);
          if (cosmicWebGroup.rotation.y !== 0) {
            _tmpVec.applyAxisAngle(_yAxis, cosmicWebGroup.rotation.y);
          }
          reticleRadius = Math.max(12.0, node.visualRadius * 1.08);
          selectionKey = `cw:${selectedCosmicWebId}`;
          isSelectedTargetHovered = hoveredCosmicWebId === selectedCosmicWebId;
          showReticle = true;
        }
      }

      if (selectionKey !== activeSelectionKey) {
        activeSelectionKey = selectionKey;
        activeSelectionStartSec = elapsed;
      }
      if (showReticle) {
        _selectedBracketPos.copy(_tmpVec);
      }

      // Update Shared Camera-Facing Hover Corner Brackets (unselected hovered target).
      // Computed before updating selectionBrackets so co-located targets (e.g., bh-sgr-a,
      // mw-sgr-a, mw-euclid-bulge at the galactic centre) NEVER stack two concentric bracket sets.
      let showHoverReticle = false;
      let hoverRadius = 6;
      let hoveredCoreAlias = false;
      if (
        isDeepInside &&
        hoveredInteriorObjectId &&
        hoveredInteriorObjectId !== selectedInteriorObjectId &&
        intAlpha > 0.2
      ) {
        const p = interiorObjectPositions.get(hoveredInteriorObjectId);
        if (p) {
          _hoverBracketPos.copy(p);
          if (interiorSpinGroup.rotation.y !== 0) {
            _hoverBracketPos.applyAxisAngle(_yAxis, interiorSpinGroup.rotation.y);
          }
          const obj = interiorObjects.find((o) => o.id === hoveredInteriorObjectId);
          hoverRadius = Math.max(5.0, (obj?.visualRadius ?? 5.0) * 1.25);
          showHoverReticle = true;
        }
      } else if (
        scaleMode === 'milky-way' &&
        hoveredBlackHoleId &&
        hoveredBlackHoleId !== selectedBlackHoleId &&
        mwAlpha > 0.2
      ) {
        const p = blackHolePositions.get(hoveredBlackHoleId);
        if (p) {
          _hoverBracketPos.copy(p);
          if (mwDiskGroup.rotation.y !== 0) {
            const c = Math.cos(mwDiskGroup.rotation.y);
            const s = Math.sin(mwDiskGroup.rotation.y);
            const rx = _hoverBracketPos.x * c + _hoverBracketPos.z * s;
            const rz = -_hoverBracketPos.x * s + _hoverBracketPos.z * c;
            _hoverBracketPos.set(rx, _hoverBracketPos.y, rz);
          }
          hoverRadius = hoveredBlackHoleId === 'bh-sgr-a' ? 7.4 : 3.8;
          hoveredCoreAlias = isSgrACoreTargetId(hoveredBlackHoleId);
          showHoverReticle = true;
        }
      } else if (
        scaleMode === 'milky-way' &&
        hoveredStructureId &&
        hoveredStructureId !== selectedStructureId &&
        mwAlpha > 0.2
      ) {
        const p = mwStructurePositions.get(hoveredStructureId);
        if (p) {
          _hoverBracketPos.copy(p);
          if (mwDiskGroup.rotation.y !== 0) {
            _hoverBracketPos.applyAxisAngle(_yAxis, mwDiskGroup.rotation.y);
          }
          hoverRadius = hoveredStructureId === 'struct-fermi-erosita' ? 18 : 8.5;
          showHoverReticle = true;
        }
      } else if (
        scaleMode === 'milky-way' &&
        hoveredLandmarkId &&
        hoveredLandmarkId !== selectedLandmarkId &&
        mwAlpha > 0.2
      ) {
        const p = landmarkPositions.get(hoveredLandmarkId);
        if (p) {
          _hoverBracketPos.copy(p);
          if (mwDiskGroup.rotation.y !== 0) {
            const c = Math.cos(mwDiskGroup.rotation.y);
            const s = Math.sin(mwDiskGroup.rotation.y);
            const rx = _hoverBracketPos.x * c + _hoverBracketPos.z * s;
            const rz = -_hoverBracketPos.x * s + _hoverBracketPos.z * c;
            _hoverBracketPos.set(rx, _hoverBracketPos.y, rz);
          }
          hoverRadius = hoveredLandmarkId === 'mw-sgr-a' ? 7.4 : 6.0;
          hoveredCoreAlias = isSgrACoreTargetId(hoveredLandmarkId);
          showHoverReticle = true;
        }
      } else if (
        scaleMode === 'local-group' &&
        !isDeepInside &&
        hoveredGalaxyId &&
        hoveredGalaxyId !== selectedGalaxyId &&
        lgAlpha > 0.2
      ) {
        const node = galaxyNodeById.get(hoveredGalaxyId);
        if (node) {
          _hoverBracketPos.set(node.sceneX, node.sceneY, node.sceneZ);
          if (localGroupGroup.rotation.y !== 0) {
            _hoverBracketPos.applyAxisAngle(_yAxis, localGroupGroup.rotation.y);
          }
          hoverRadius = Math.max(8.2, node.visualRadius * 1.22);
          showHoverReticle = true;
        }
      } else if (
        scaleMode === 'cosmic-web' &&
        hoveredCosmicWebId &&
        hoveredCosmicWebId !== selectedCosmicWebId &&
        cwAlpha > 0.2
      ) {
        const node = cosmicWebNodeById.get(hoveredCosmicWebId);
        if (node) {
          _hoverBracketPos.set(node.sceneX, node.sceneY, node.sceneZ);
          if (cosmicWebGroup.rotation.y !== 0) {
            _hoverBracketPos.applyAxisAngle(_yAxis, cosmicWebGroup.rotation.y);
          }
          hoverRadius = Math.max(13.0, node.visualRadius * 1.14);
          showHoverReticle = true;
        }
      }

      // Single-marker guard: never draw hoverBrackets concentrically on top of selectionBrackets
      if (showReticle && showHoverReticle) {
        const selectedIsSgrACore =
          isSgrACoreTargetId(selectedBlackHoleId) || isSgrACoreTargetId(selectedLandmarkId);
        const overlapDist = _hoverBracketPos.distanceTo(_selectedBracketPos);
        const overlapThreshold = Math.max(reticleRadius, hoverRadius) * 0.85;
        if ((selectedIsSgrACore && hoveredCoreAlias) || overlapDist < overlapThreshold) {
          showHoverReticle = false;
          isSelectedTargetHovered = true;
        }
      }

      selectionBrackets.mesh.visible = showReticle;
      if (showReticle) {
        selectionBrackets.updateFrame({
          camera,
          radiusScene: reticleRadius,
          elapsedSinceSelectSec: Math.max(0, elapsed - activeSelectionStartSec),
          isHovered: isSelectedTargetHovered,
          hoverOnly: false,
          layerOpacity: clampedOpacity,
          isXr: isXrActive,
          isFollowing: false,
          dt,
          worldPosition: _selectedBracketPos,
        });
      }

      hoverBrackets.mesh.visible = showHoverReticle;
      if (showHoverReticle) {
        hoverBrackets.updateFrame({
          camera,
          radiusScene: hoverRadius,
          elapsedSinceSelectSec: 0,
          isHovered: true,
          hoverOnly: true,
          layerOpacity: clampedOpacity,
          isXr: isXrActive,
          isFollowing: false,
          dt,
          worldPosition: _hoverBracketPos,
        });
      }

      // In-place black hole quad: fade in ONE camera-facing quad when approaching Sgr A* or M87*
      let bhQuadTarget: 'sgra' | 'm87' | null = null;
      let bhQuadAlpha = 0;
      let bhQuadSize = 10.5;
      let bhQuadIncRad = (25 * Math.PI) / 180;

      if (camera.parent) {
        camera.getWorldPosition(_camWorldPos);
      } else {
        _camWorldPos.copy(camera.position);
      }

      if (scaleMode === 'milky-way' && mwAlpha > 0.12 && showBlackHoles) {
        milkyWayGroup.getWorldPosition(_mwCenterWorldPos);
        const distSgrA = _camWorldPos.distanceTo(_mwCenterWorldPos);
        const proximityFade = 1.0 - THREE.MathUtils.smoothstep(distSgrA, 24, 72);
        const alpha = proximityFade * mwAlpha;
        if (alpha > 0.015) {
          bhQuadTarget = 'sgra';
          bhQuadAlpha = alpha;
          bhQuadSize = 10.5;
          bhQuadIncRad = (25 * Math.PI) / 180;
          _tmpVec.set(0, 0, 0);
        }
      } else if (isDeepInside && enteredGalaxyId === 'gal-m87' && intAlpha > 0.12) {
        const distM87Core = _camWorldPos.length();
        const proximityFade = 1.0 - THREE.MathUtils.smoothstep(distM87Core, 24, 76);
        const alpha = proximityFade * intAlpha;
        if (alpha > 0.015) {
          bhQuadTarget = 'm87';
          bhQuadAlpha = alpha;
          bhQuadSize = 13.5;
          bhQuadIncRad = (17 * Math.PI) / 180;
          _tmpVec.set(0, 0, 0);
        }
      } else if (scaleMode === 'local-group' && !isDeepInside && lgAlpha > 0.12) {
        const m87Node = galaxyNodeById.get('gal-m87');
        const m87Visible =
          m87Node && (visibleGalaxyIds === null || visibleGalaxyIds.has('gal-m87'));
        if (m87Node && m87Visible) {
          _tmpVec.set(m87Node.sceneX, m87Node.sceneY, m87Node.sceneZ);
          if (localGroupGroup.rotation.y !== 0) {
            _tmpVec.applyAxisAngle(_yAxis, localGroupGroup.rotation.y);
          }
          const distM87 = _camWorldPos.distanceTo(_tmpVec);
          const proximityFade = 1.0 - THREE.MathUtils.smoothstep(distM87, 16, 52);
          const alpha = proximityFade * lgAlpha;
          if (alpha > 0.015) {
            bhQuadTarget = 'm87';
            bhQuadAlpha = alpha;
            bhQuadSize = 11.0;
            bhQuadIncRad = (17 * Math.PI) / 180;
          }
        }
      }

      if (bhQuadTarget && bhQuadAlpha > 0.015) {
        inPlaceBhGroup.position.copy(_tmpVec);
        inPlaceBhGroup.quaternion.copy(camera.quaternion);
        inPlaceBhGroup.scale.setScalar(bhQuadSize);
        activeShadowWorldCenter.copy(_tmpVec);

        // Shadow reaches 100% opaque black immediately on approach so stars/bulge never bleed through
        const shadowOpacity = THREE.MathUtils.smoothstep(bhQuadAlpha, 0.02, 0.32);

        if (useEhtImageQuad) {
          const ehtTex = getOrLoadEhtQuadTexture(bhQuadTarget);
          if (ehtTex) {
            if (inPlaceBhQuad.material !== inPlaceBhImageMat) {
              inPlaceBhQuad.material = inPlaceBhImageMat;
            }
            inPlaceBhImageMat.uniforms.uMap.value = ehtTex;
            inPlaceBhImageMat.uniforms.uOpacity.value = bhQuadAlpha;
            inPlaceBhShadowMat.uniforms.uOpacity.value = shadowOpacity;
            inPlaceBhShadowMat.uniforms.uShadowRadius.value = 0.114;
            inPlaceBhGroup.visible = true;
            activeShadowTarget = bhQuadTarget;
            activeShadowRadiusScene = bhQuadSize * 0.114;
            activeKeepOutRadiusScene = bhQuadSize * 0.21;
          } else {
            inPlaceBhGroup.visible = false;
            activeShadowTarget = null;
            activeShadowRadiusScene = 0;
            activeKeepOutRadiusScene = 0;
          }
        } else {
          if (inPlaceBhQuad.material !== inPlaceBhShaderMat) {
            inPlaceBhQuad.material = inPlaceBhShaderMat;
          }
          inPlaceBhShaderMat.uniforms.uTime.value = elapsed;
          inPlaceBhShaderMat.uniforms.uOpacity.value = bhQuadAlpha;
          inPlaceBhShaderMat.uniforms.uInclination.value = bhQuadIncRad;
          inPlaceBhShaderMat.uniforms.uYaw.value = 0.35 + elapsed * 0.07;
          inPlaceBhShaderMat.uniforms.uIsSgrA.value = bhQuadTarget === 'sgra' ? 1.0 : 0.0;
          inPlaceBhShadowMat.uniforms.uOpacity.value = shadowOpacity;
          inPlaceBhShadowMat.uniforms.uShadowRadius.value = 0.1302;
          inPlaceBhGroup.visible = true;
          activeShadowTarget = bhQuadTarget;
          activeShadowRadiusScene = bhQuadSize * 0.1302;
          activeKeepOutRadiusScene = bhQuadSize * 0.22;
        }
      } else {
        inPlaceBhGroup.visible = false;
        activeShadowTarget = null;
        activeShadowRadiusScene = 0;
        activeKeepOutRadiusScene = 0;
      }
    },
    dispose: () => {
      galacticLayerDisposed = true;
      // Detach cached-geometry NASA GLB clones first so shared template geometries stay valid across remounts
      for (let i = 0; i < mwSupernovaShells.length; i++) {
        const sn = mwSupernovaShells[i];
        if (sn.slot) {
          sn.slot.dispose();
        } else if (sn.model) {
          sn.pivot.remove(sn.model);
          disposeClonedModelTree(sn.model, false);
          sn.model = null;
        }
      }
      ehtQuadTextures.forEach((tex) => tex.dispose());
      ehtQuadTextures.clear();
      inPlaceBhShadowMat.dispose();
      inPlaceBhShaderMat.dispose();
      inPlaceBhImageMat.dispose();
      sharedGlowTex.dispose();
      bhAmberTex.dispose();
      bhCyanTex.dispose();
      bhVioletTex.dispose();
      root.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh ||
          obj instanceof THREE.Line ||
          obj instanceof THREE.Points
        ) {
          if (!obj.userData?.usesSharedGeometry) {
            obj.geometry.dispose();
          }
          const mat = obj.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => m.dispose());
          } else {
            mat.dispose();
          }
        } else if (obj instanceof THREE.Sprite) {
          obj.material.dispose();
        }
      });
    },
  };
}
