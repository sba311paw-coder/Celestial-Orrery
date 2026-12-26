/**
 * NASA Active & Historic Solar System Spacecraft Fleet Overlay
 *
 * Renders authentic NASA 3D Resources (.glb) spacecraft orbiting their real Solar System hosts:
 * - Parker Solar Probe (inner coronal flyby around Sol)
 * - Hubble Space Telescope (Low Earth Orbit)
 * - TESS (2:1 lunar-resonant High Earth Orbit)
 * - Kepler Space Telescope (Earth-trailing heliocentric orbit)
 * - Juno (polar orbit around Jupiter)
 * - Cassini–Huygens (ring-grazing inclined orbit around Saturn)
 *
 * Loads self-hosted static `.glb` files under `/nasa/models/` first with automatic fallback
 * to `/api/nasa-3d/*`. Shape-correct simplified placeholders appear only while loading or if
 * a download fails. Beacon glow fades to zero when the camera moves close to the spacecraft.
 */

import * as THREE from 'three';
import {
  NASA_ORBITING_FLEET_IDS,
  NASA_SPACECRAFT_ASSETS,
  NasaSpacecraftAsset,
  NasaSpacecraftId,
  resolveNasaAssetUrls,
} from '../data/nasa3dResources';
import { disposeClonedModelTree, loadNormalizedGlbModel } from './nasaAssetLoader';
import { isAppPhone } from '../native/appPhone';
import { LazyGlbSlot, modelScreenState, viewportHeight } from './lazyGlbSlot';
import { isLowMemoryOrMobileDevice } from './realSkySphere';
import {
  CALM_FAST_CRAFT_LAP_SECONDS,
  EARTH_CLOSE_CAMERA_RADIUS_MULTIPLIER,
  EARTH_ORBITER_CALM_LAP_SECONDS,
  earthOrbiterDisplayLapSec,
  shouldUseCalmFastCraftOrbit,
  type SpacecraftOrbitLineCandidate,
  type SpacecraftPickCandidate,
} from './spacecraftPicking';

/** Calm visual orbit lap time (seconds) for Earth orbiters while Earth is focused or camera is within 40 Earth radii. */
export const EARTH_FOCUSED_CALM_CRAFT_LAP_SECONDS = EARTH_ORBITER_CALM_LAP_SECONDS;
import {
  getActiveHorizonsTable,
  HorizonsStateVector,
  mapSolarAuToSceneRadius,
  sampleHorizonsBodyState,
  simDaysToJd,
} from '../data/horizonsEphemeris';

export interface NasaFleetHostBodyState {
  position: THREE.Vector3;
  visualRadius: number;
  orbitRadiusScene: number;
}

export interface BuiltNasaMissionsOverlay {
  root: THREE.Group;
  getSpacecraftPosition: (id: NasaSpacecraftId, out: THREE.Vector3) => boolean;
  /** Populates host position, craft offset relative to host, and world position (for jitter-free camera follow) */
  getSpacecraftFrameState: (
    id: NasaSpacecraftId,
    outHostPos: THREE.Vector3,
    outRelPos: THREE.Vector3,
    outWorldPos: THREE.Vector3
  ) => boolean;
  /** Populates unit world-space velocity direction (for chase camera framing behind the craft). */
  getSpacecraftVelocityDir: (id: NasaSpacecraftId, out: THREE.Vector3) => boolean;
  getSpacecraftPickCandidates: (out: SpacecraftPickCandidate[]) => void;
  /** Populates sampled world-space orbit ring loops for clickable orbit-line picking */
  getSpacecraftOrbitLineCandidates: (out: SpacecraftOrbitLineCandidate[]) => void;
  /** Returns host center, current visual orbit radius, and period for stable fast-craft label placement */
  getSpacecraftOrbitInfo: (
    id: NasaSpacecraftId,
    outHostPos: THREE.Vector3
  ) => { orbitRadiusScene: number; orbitalPeriodDays: number } | null;
  /** Returns the current display vs real lap time in seconds for a spacecraft. */
  getDisplayLapInfo: (
    id: NasaSpacecraftId
  ) => { displayLapSec: number; realLapSec: number; isSlowed: boolean } | null;
  update: (params: {
    simDays: number;
    elapsedSec: number;
    camera: THREE.Camera;
    hosts: Readonly<Record<string, NasaFleetHostBodyState>>;
    visible: boolean;
    selectedId?: NasaSpacecraftId | null;
    /** Currently focused body id (used to apply a calmer 60 s lap for Earth orbiters while Earth is focused). */
    focusedBodyId?: string | null;
    /** Optional camera distance from Earth in Earth radii; computed from `hosts.earth` when omitted. */
    cameraDistanceEarthRadii?: number;
    /** Optional set of spacecraft IDs temporarily frozen by a touch-hold so taps land cleanly without changing the sim clock. */
    frozenCraftIds?: ReadonlySet<NasaSpacecraftId> | null;
    reducedMotion?: boolean;
    /** Active simulation speed (days/sec); 0 when paused. Used only to switch fast low-orbit craft to calm readable pacing when >1 lap per 10 s. */
    simSpeedDaysPerSec?: number;
    /** Frame delta in seconds (used to advance calm visual marker cleanly without flickering). */
    dtSec?: number;
  }) => void;
  dispose: () => void;
}

interface FleetCraftNode {
  asset: NasaSpacecraftAsset;
  orbitGroup: THREE.Group;
  orbitLine: THREE.Line;
  orbitMat: THREE.ShaderMaterial;
  craftPivot: THREE.Group;
  placeholder: THREE.Group;
  nasaModel: THREE.Group | null;
  /** iPhone app only: loads the model when the craft is opened, disposes it when off screen. */
  slot: LazyGlbSlot | null;
  beaconSprite: THREE.Sprite;
  beaconMat: THREE.SpriteMaterial;
  hostPos: THREE.Vector3;
  relPos: THREE.Vector3;
  worldPos: THREE.Vector3;
  velDir: THREE.Vector3;
  pickCandidate: {
    id: NasaSpacecraftId;
    worldPos: THREE.Vector3;
    radiusScene: number;
    meshRoot: THREE.Object3D | null;
  };
  orbitPickPoints: THREE.Vector3[];
  orbitPickCandidate: SpacecraftOrbitLineCandidate;
  orbitEcc: number;
  currentOrbitRadiusScene: number;
  phaseOffsetRad: number;
  calmAngleRad: number;
  inCalmMode: boolean;
  displayLapSec: number;
  realLapSec: number;
  baseRotX: number;
  baseRotZ: number;
}

const ORBIT_RING_SEGMENTS = 96;
export const CRAFT_TARGET_RADIUS = 0.85;
/** Earth's atmosphere rim is 1.036 R; keep every planet orbiter's drawn inner edge strictly >= 1.08 R (Hubble real altitude ratio ~515/6371 = 1.081 R). */
export const MIN_CRAFT_ATMOSPHERE_CLEARANCE_FACTOR = 1.08;

export const HUBBLE_ORBIT_EARTH_RADII = 1.14;
export const TESS_ORBIT_EARTH_RADII = 1.94;
export const TESS_ORBIT_ECC = 0.34;
export const LUNA_ORBIT_EARTH_RADII = 2.6;

/**
 * Shared Earth-system orbit radii derived from the single drawn Earth radius so
 * Hubble < TESS perigee < TESS apogee ≈ Luna holds at every zoom and Earth scale.
 */
export function computeEarthOrbitRadii(drawnEarthRadius: number): {
  hubbleRadius: number;
  tessSemiMajor: number;
  tessEcc: number;
  tessPerigee: number;
  tessApogee: number;
  lunaRadius: number;
} {
  const r = Math.max(0.01, drawnEarthRadius);
  const tessSemiMajor = r * TESS_ORBIT_EARTH_RADII;
  return {
    hubbleRadius: r * HUBBLE_ORBIT_EARTH_RADII,
    tessSemiMajor,
    tessEcc: TESS_ORBIT_ECC,
    tessPerigee: tessSemiMajor * (1 - TESS_ORBIT_ECC),
    tessApogee: tessSemiMajor * (1 + TESS_ORBIT_ECC),
    lunaRadius: r * LUNA_ORBIT_EARTH_RADII,
  };
}

/**
 * Clamps a planet-orbiting spacecraft's visual scale so its rendered inner edge
 * (`orbitDist - CRAFT_TARGET_RADIUS * scale`) never touches or enters the host's
 * atmosphere shell at any camera zoom.
 */
export function computeSafeCraftModelScale(params: {
  desiredScale: number;
  craftOrbitRadiusScene: number;
  hostVisualRadius: number;
  clearanceFactor?: number;
  minScale?: number;
}): number {
  const {
    desiredScale,
    craftOrbitRadiusScene,
    hostVisualRadius,
    clearanceFactor = MIN_CRAFT_ATMOSPHERE_CLEARANCE_FACTOR,
    minScale = 0.08,
  } = params;
  const maxSafeRadius = Math.max(0.02, craftOrbitRadiusScene - hostVisualRadius * clearanceFactor);
  const maxSafeScale = maxSafeRadius / CRAFT_TARGET_RADIUS;
  return Math.min(Math.max(minScale, Math.min(desiredScale, maxSafeScale)), maxSafeScale);
}

export const KEPLER_LAUNCH_SIM_DAYS = 3353; // 7 March 2009 relative to J2000
export const KEPLER_MIN_EARTH_SEPARATION_RAD = 0.65; // ~37 deg clear of Earth

/**
 * Computes Kepler's heliocentric angle trailing behind Earth's current angle.
 * Guarantees Kepler always stays on its Earth-trailing Solar orbit, never on Earth.
 */
export function computeKeplerTrailingAngleRad(
  earthPos: { x: number; z: number },
  simDays: number,
  periodDays = 372.5
): number {
  const EARTH_SIDEREAL_DAYS = 365.256;
  const earthAng = Math.atan2(earthPos.z, earthPos.x);
  const synodicDriftRadPerDay =
    (1 / EARTH_SIDEREAL_DAYS - 1 / Math.max(1e-4, periodDays)) * Math.PI * 2;
  const rawLag = (simDays - KEPLER_LAUNCH_SIM_DAYS) * synodicDriftRadPerDay;
  const wrappedLag = ((rawLag % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const safeLag = Math.max(
    KEPLER_MIN_EARTH_SEPARATION_RAD,
    Math.min(Math.PI * 2 - KEPLER_MIN_EARTH_SEPARATION_RAD, wrappedLag)
  );
  return earthAng - safeLag;
}

export interface PlanetOccluderSphere {
  x: number;
  y: number;
  z: number;
  radius: number;
  id?: string;
}

/**
 * Returns true when `targetPos` lies behind a closer occluding planet sphere
 * along the camera sightline, so distant labels do not pile up on top of nearer planets.
 */
export function isPointOccludedByPlanet(
  cameraPos: { x: number; y: number; z: number },
  targetPos: { x: number; y: number; z: number },
  planets: readonly PlanetOccluderSphere[],
  ignorePlanetId?: string | null,
  radiusScale = 1.05
): boolean {
  const rx = targetPos.x - cameraPos.x;
  const ry = targetPos.y - cameraPos.y;
  const rz = targetPos.z - cameraPos.z;
  const distSq = rx * rx + ry * ry + rz * rz;
  if (distSq < 1e-6) return false;
  const dist = Math.sqrt(distSq);
  const dx = rx / dist;
  const dy = ry / dist;
  const dz = rz / dist;

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    if (ignorePlanetId && p.id === ignorePlanetId) continue;
    const ox = p.x - cameraPos.x;
    const oy = p.y - cameraPos.y;
    const oz = p.z - cameraPos.z;
    const proj = ox * dx + oy * dy + oz * dz;
    if (proj <= 0 || proj >= dist) continue;
    const perpSq = ox * ox + oy * oy + oz * oz - proj * proj;
    const r = p.radius * radiusScale;
    if (perpSq <= r * r) {
      return true;
    }
  }
  return false;
}

const _origin = new THREE.Vector3(0, 0, 0);
const _tmpWorld = new THREE.Vector3();
const _hCraftScratch: HorizonsStateVector = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
const _hHostScratch: HorizonsStateVector = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };

// Scratch vectors & matrix for Hubble real-world sky pointing & solar-wing tracking
const _hubbleFixedSkyDir = new THREE.Vector3(0.36, 0.74, -0.57).normalize();
const _hubbleAwayFromEarth = new THREE.Vector3();
const _hubblePointAxis = new THREE.Vector3();
const _hubbleToSun = new THREE.Vector3();
const _hubbleWingNormal = new THREE.Vector3();
const _hubbleWingSpan = new THREE.Vector3();
const _hubbleRotMat = new THREE.Matrix4();
const _parentInvQuat = new THREE.Quaternion();
const _hubbleWorldQuat = new THREE.Quaternion();

function createFleetBeaconTexture(hexColor: string): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.3, `${hexColor}cc`);
    grad.addColorStop(0.65, `${hexColor}2a`);
    grad.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shape-correct simplified Hubble placeholder (used only while GLB loads or if loading fails):
 * Real proportions: ~13.2 m long x 4.2 m wide silver cylinder, two flat blue-grey solar wings
 * (~7.6 m x 2.5 m each), and an open hinged aperture door at the forward (+Z) end.
 */
function createHubblePlaceholder(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'hubble-simplified-placeholder';

  const foilMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d4dbe4'),
    metalness: 0.78,
    roughness: 0.34,
  });
  const darkBaffleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1e293b'),
    metalness: 0.3,
    roughness: 0.85,
  });
  const solarWingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b5578'),
    metalness: 0.42,
    roughness: 0.38,
  });
  const strutMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#94a3b8'),
    metalness: 0.65,
    roughness: 0.4,
  });

  // 13.2 m long x 4.2 m wide -> scaled to length 1.56, radius 0.25 (ratio 13.2 / 4.2 = 3.14)
  const aftBody = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.72, 20), foilMat);
  aftBody.rotation.x = Math.PI / 2;
  aftBody.position.z = -0.36;
  g.add(aftBody);

  // Forward optical tube assembly (slightly narrower ~3.1 m diameter)
  const fwdTube = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.84, 20), foilMat);
  fwdTube.rotation.x = Math.PI / 2;
  fwdTube.position.z = 0.4;
  g.add(fwdTube);

  // Dark optical aperture recess
  const apertureBaffle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 18), darkBaffleMat);
  apertureBaffle.rotation.x = Math.PI / 2;
  apertureBaffle.position.z = 0.81;
  g.add(apertureBaffle);

  // Open hinged aperture door angled back ~115 deg at the +Z rim
  const doorPivot = new THREE.Group();
  doorPivot.position.set(0, 0.19, 0.82);
  doorPivot.rotation.x = -0.62;
  const doorDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.025, 18), foilMat);
  doorDisc.position.set(0, 0.19, 0);
  doorPivot.add(doorDisc);
  g.add(doorPivot);

  // Two flat blue-grey solar wings (~7.6 m x 2.5 m -> 0.88 x 0.29 each side, facing +Y)
  const wingGeo = new THREE.BoxGeometry(0.88, 0.024, 0.29);
  const leftWing = new THREE.Mesh(wingGeo, solarWingMat);
  leftWing.position.set(-0.72, 0, -0.02);
  g.add(leftWing);

  const rightWing = new THREE.Mesh(wingGeo, solarWingMat);
  rightWing.position.set(0.72, 0, -0.02);
  g.add(rightWing);

  const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.48, 8), strutMat);
  spar.rotation.z = Math.PI / 2;
  spar.position.set(0, 0, -0.02);
  g.add(spar);

  return g;
}

/**
 * Shape-correct simplified spacecraft bus + solar panel placeholder for non-Hubble missions
 * (used only while the NASA `.glb` loads or if loading fails).
 */
function createBoxBusPlaceholder(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'spacecraft-bus-placeholder';

  const busMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#cbd5e1'),
    metalness: 0.72,
    roughness: 0.36,
  });
  const foilMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b89a56'),
    metalness: 0.76,
    roughness: 0.34,
  });
  const panelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d476c'),
    metalness: 0.42,
    roughness: 0.38,
  });

  // Main spacecraft box bus wrapped in thermal foil
  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.44), foilMat);
  g.add(bus);

  // Two flat solar panels extending laterally
  const panelGeo = new THREE.BoxGeometry(0.68, 0.025, 0.28);
  const leftPanel = new THREE.Mesh(panelGeo, panelMat);
  leftPanel.position.set(-0.56, 0, 0);
  g.add(leftPanel);

  const rightPanel = new THREE.Mesh(panelGeo, panelMat);
  rightPanel.position.set(0.56, 0, 0);
  g.add(rightPanel);

  // High-gain antenna dish on forward face
  const dish = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 0.09, 16, 1, true),
    busMat
  );
  dish.position.z = 0.27;
  dish.rotation.x = Math.PI / 2;
  g.add(dish);

  return g;
}

function createPlaceholderCraft(id: NasaSpacecraftId): THREE.Group {
  if (id === 'hubble') {
    return createHubblePlaceholder();
  }
  return createBoxBusPlaceholder();
}

/** Slightly outside Earth's calibrated 1.036 * R atmosphere rim so back arcs never leak through. */
export const EARTH_ATMO_OCCLUSION_SCALE = 1.04;
/** Opacity multiplier applied where an Earth-orbiting craft ring passes in front of Earth's disk. */
export const EARTH_DISK_FRONT_OPACITY_MULT = 0.3;
/** Slightly softer front multiplier when an orbit (e.g. TESS) is viewed nearly edge-on across Earth. */
export const EARTH_DISK_EDGE_ON_OPACITY_MULT = 0.2;

/**
 * Analytic occlusion & disk-fade factor shared by Earth-orbiting craft ring shader & tests:
 * - 0.0 when behind Earth's solid globe or atmosphere shell (`hostVisualRadius * atmoScale`)
 * - ~0.30 (down to 0.20 near edge-on) when passing in front of Earth's disk
 * - 1.0 when clear against open space
 */
export function evaluateEarthOrbitRingVisibility(
  point: { x: number; y: number; z: number },
  hostPos: { x: number; y: number; z: number },
  cameraPos: { x: number; y: number; z: number },
  hostVisualRadius: number,
  atmoScale = EARTH_ATMO_OCCLUSION_SCALE,
  edgeOnFactor = 0
): number {
  const r = hostVisualRadius * atmoScale;
  if (r <= 0.0001) return 1;
  const ocX = cameraPos.x - hostPos.x;
  const ocY = cameraPos.y - hostPos.y;
  const ocZ = cameraPos.z - hostPos.z;
  const ocLenSq = ocX * ocX + ocY * ocY + ocZ * ocZ;
  if (ocLenSq <= r * r) return 1;

  const toX = point.x - cameraPos.x;
  const toY = point.y - cameraPos.y;
  const toZ = point.z - cameraPos.z;
  const distToPt = Math.hypot(toX, toY, toZ);
  const invDist = 1 / Math.max(distToPt, 1e-5);
  const dirX = toX * invDist;
  const dirY = toY * invDist;
  const dirZ = toZ * invDist;

  const tClosest = -(ocX * dirX + ocY * dirY + ocZ * dirZ);
  if (tClosest <= 0) return 1;

  const dSq = Math.max(0, ocLenSq - tClosest * tClosest);
  const d = Math.sqrt(dSq);
  if (d < r) {
    const halfChord = Math.sqrt(Math.max(0, r * r - dSq));
    const tNear = tClosest - halfChord;
    if (distToPt > tNear) {
      return 0;
    }
  }
  const e0 = r * 0.94;
  const e1 = r * 1.04;
  const tRaw = Math.max(0, Math.min(1, (d - e0) / (e1 - e0 || 1e-6)));
  const diskMask = 1 - tRaw * tRaw * (3 - 2 * tRaw);
  const edge = Math.max(0, Math.min(1, edgeOnFactor));
  const frontMult =
    EARTH_DISK_FRONT_OPACITY_MULT +
    (EARTH_DISK_EDGE_ON_OPACITY_MULT - EARTH_DISK_FRONT_OPACITY_MULT) * edge;
  return 1 + (frontMult - 1) * diskMask;
}

const _earthRingNormalScratch = new THREE.Vector3();
const _earthRingToCamScratch = new THREE.Vector3();

function createUnitOrbitLoop(
  colorHex: string,
  phaseSeed: number,
  ecc = 0,
  enableHostOcclusion = false
): {
  line: THREE.Line;
  material: THREE.ShaderMaterial;
} {
  const pts = new Float32Array((ORBIT_RING_SEGMENTS + 1) * 3);
  const phases = new Float32Array(ORBIT_RING_SEGMENTS + 1);
  for (let i = 0; i <= ORBIT_RING_SEGMENTS; i++) {
    const t = i / ORBIT_RING_SEGMENTS;
    const a = t * Math.PI * 2;
    const r = 1 - ecc * Math.cos(a);
    pts[i * 3] = Math.cos(a) * r;
    pts[i * 3 + 1] = 0;
    pts[i * 3 + 2] = Math.sin(a) * r;
    phases[i] = t;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.36 },
      uCraftPhase: { value: 0.0 },
      uTime: { value: 0.0 },
      uAnimStrength: { value: 1.0 },
      uPhaseSeed: { value: phaseSeed },
      uOcclusionEnabled: { value: enableHostOcclusion ? 1.0 : 0.0 },
      uHostPos: { value: new THREE.Vector3() },
      uHostOccRadius: { value: 0.0 },
      uEdgeOnFactor: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying float vPhase;
      varying vec3 vWorldPos;
      void main() {
        vPhase = aPhase;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uCraftPhase;
      uniform float uTime;
      uniform float uAnimStrength;
      uniform float uPhaseSeed;
      uniform float uOcclusionEnabled;
      uniform vec3 uHostPos;
      uniform float uHostOccRadius;
      uniform float uEdgeOnFactor;
      varying float vPhase;
      varying vec3 vWorldPos;
      void main() {
        float occMult = 1.0;
        if (uOcclusionEnabled > 0.5 && uHostOccRadius > 0.0001) {
          vec3 oc = cameraPosition - uHostPos;
          float ocLenSq = dot(oc, oc);
          float r = uHostOccRadius;
          if (ocLenSq > r * r) {
            vec3 toPt = vWorldPos - cameraPosition;
            float distToPt = length(toPt);
            vec3 rayDir = toPt / max(distToPt, 1e-5);
            float tClosest = dot(-oc, rayDir);
            if (tClosest > 0.0) {
              float dSq = max(ocLenSq - tClosest * tClosest, 0.0);
              float d = sqrt(dSq);
              if (d < r) {
                float halfChord = sqrt(max(r * r - dSq, 0.0));
                float tNear = tClosest - halfChord;
                if (distToPt > tNear) {
                  discard;
                }
              }
              float diskMask = 1.0 - smoothstep(r * 0.94, r * 1.04, d);
              float frontMult = mix(${EARTH_DISK_FRONT_OPACITY_MULT.toFixed(2)}, ${EARTH_DISK_EDGE_ON_OPACITY_MULT.toFixed(2)}, clamp(uEdgeOnFactor, 0.0, 1.0));
              occMult = mix(1.0, frontMult, diskMask);
            }
          }
        }
        const float TAU = 6.28318530718;
        float trailAge = fract(uCraftPhase - vPhase);
        float wake = exp(-trailAge * 4.2);
        float flowWave = pow(0.5 + 0.5 * cos(TAU * (vPhase * 2.0 - uTime * 0.28 + uPhaseSeed)), 5.0);
        float pulse = uAnimStrength * (0.55 * wake + 0.45 * flowWave);
        vec3 col = mix(uColor, vec3(1.0), pulse * 0.42) * mix(0.76, 1.0, occMult);
        float alpha = clamp(uOpacity * (0.52 + 0.85 * wake + 0.55 * uAnimStrength * flowWave) * occMult, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const line = new THREE.Line(geo, mat);
  line.renderOrder = 3;
  return { line, material: mat };
}

export function buildNasaMissionsOverlay(): BuiltNasaMissionsOverlay {
  const root = new THREE.Group();
  root.name = 'nasa-missions-fleet-overlay';
  root.visible = false;

  let disposed = false;
  let modelsLoadedRequested = false;
  /** iPhone app: a craft's GLB loads only when the user opens that craft, never in the background. */
  const lazyModels = isAppPhone();
  const beaconTextures: THREE.CanvasTexture[] = [];
  const nodes = new Map<NasaSpacecraftId, FleetCraftNode>();

  NASA_ORBITING_FLEET_IDS.forEach((id, idx) => {
    const asset = NASA_SPACECRAFT_ASSETS[id];
    const orbitGroup = new THREE.Group();
    orbitGroup.name = `nasa-mission-${id}`;
    const baseRotX = THREE.MathUtils.degToRad(asset.inclinationDeg ?? 0);
    const baseRotZ = THREE.MathUtils.degToRad((idx * 37) % 180) * 0.18;
    orbitGroup.rotation.x = baseRotX;
    orbitGroup.rotation.z = baseRotZ;

    const orbitEcc = id === 'tess' ? TESS_ORBIT_ECC : 0;
    const isEarthOrbiter = asset.hostType === 'planet' && asset.hostId === 'earth';
    const { line: orbitLine, material: orbitMat } = createUnitOrbitLoop(
      asset.colorHex,
      idx * 0.23,
      orbitEcc,
      isEarthOrbiter
    );
    orbitGroup.add(orbitLine);

    const craftPivot = new THREE.Group();
    const placeholder = createPlaceholderCraft(id);
    craftPivot.add(placeholder);

    const bTex = createFleetBeaconTexture(asset.colorHex);
    beaconTextures.push(bTex);
    const beaconMat = new THREE.SpriteMaterial({
      map: bTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beaconSprite = new THREE.Sprite(beaconMat);
    beaconSprite.scale.set(1.45, 1.45, 1);
    craftPivot.add(beaconSprite);

    orbitGroup.add(craftPivot);
    root.add(orbitGroup);

    const hostPos = new THREE.Vector3();
    const relPos = new THREE.Vector3();
    const worldPos = new THREE.Vector3();
    const ORBIT_PICK_SAMPLES = 36;
    const orbitPickPoints = Array.from({ length: ORBIT_PICK_SAMPLES }, () => new THREE.Vector3());
    const node: FleetCraftNode = {
      asset,
      orbitGroup,
      orbitLine,
      orbitMat,
      craftPivot,
      placeholder,
      nasaModel: null,
      slot: null,
      beaconSprite,
      beaconMat,
      hostPos,
      relPos,
      worldPos,
      velDir: new THREE.Vector3(0, 0, 1),
      pickCandidate: {
        id,
        worldPos,
        radiusScene: CRAFT_TARGET_RADIUS * asset.sceneScale,
        meshRoot: placeholder,
      },
      orbitPickPoints,
      orbitPickCandidate: {
        id,
        worldPoints: orbitPickPoints,
        orbitalPeriodDays: asset.orbitalPeriodDays ?? 10,
      },
      orbitEcc,
      currentOrbitRadiusScene: 1,
      phaseOffsetRad: id === 'tess' ? idx * 1.17 + 3.6 : idx * 1.17 + 0.45,
      calmAngleRad: id === 'tess' ? idx * 1.17 + 3.6 : idx * 1.17 + 0.45,
      inCalmMode: false,
      displayLapSec: Infinity,
      realLapSec: Infinity,
      baseRotX,
      baseRotZ,
    };
    nodes.set(id, node);
    if (lazyModels && !asset.procedural && asset.repoPath) {
      node.slot = new LazyGlbSlot(
        resolveNasaAssetUrls(asset.repoPath),
        { targetRadius: CRAFT_TARGET_RADIUS },
        {
          attach: (model) => {
            node.nasaModel = model;
            node.craftPivot.add(model);
            node.placeholder.visible = false;
          },
          detach: (model) => {
            node.craftPivot.remove(model);
            node.nasaModel = null;
            node.placeholder.visible = true;
          },
        }
      );
    }
  });

  const requestedModelIds = new Set<NasaSpacecraftId>();
  function ensureSingleModelRequested(id: NasaSpacecraftId) {
    if (disposed || requestedModelIds.has(id)) return;
    const node = nodes.get(id);
    if (!node || node.asset.procedural || !node.asset.repoPath) return;
    requestedModelIds.add(id);
    const urls = resolveNasaAssetUrls(node.asset.repoPath);
    void loadNormalizedGlbModel(urls, {
      targetRadius: CRAFT_TARGET_RADIUS,
    }).then((model) => {
      if (!model || disposed) {
        if (model) disposeClonedModelTree(model, false);
        return;
      }
      node.nasaModel = model;
      node.craftPivot.add(model);
      node.placeholder.visible = false;
    });
  }

  function ensureModelsRequested() {
    if (modelsLoadedRequested || disposed || lazyModels) return;
    modelsLoadedRequested = true;
    nodes.forEach((node) => {
      ensureSingleModelRequested(node.asset.id);
    });
  }

  return {
    root,
    getSpacecraftPosition: (id, out) => {
      const node = nodes.get(id);
      if (!node || !root.visible) return false;
      out.copy(node.worldPos);
      return true;
    },
    getSpacecraftFrameState: (id, outHostPos, outRelPos, outWorldPos) => {
      const node = nodes.get(id);
      if (!node || !root.visible) return false;
      outHostPos.copy(node.hostPos);
      outRelPos.copy(node.relPos);
      outWorldPos.copy(node.worldPos);
      return true;
    },
    getSpacecraftVelocityDir: (id, out) => {
      const node = nodes.get(id);
      if (!node || !root.visible) return false;
      out.copy(node.velDir);
      return true;
    },
    getSpacecraftPickCandidates: (out) => {
      if (!root.visible) return;
      nodes.forEach((node) => {
        if (!node.orbitGroup.visible) return;
        out.push(node.pickCandidate);
      });
    },
    getSpacecraftOrbitLineCandidates: (out) => {
      if (!root.visible) return;
      nodes.forEach((node) => {
        if (!node.orbitGroup.visible || !node.orbitLine.visible) return;
        node.orbitLine.updateMatrixWorld();
        const pts = node.orbitPickPoints;
        const n = pts.length;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const r = 1 - node.orbitEcc * Math.cos(a);
          pts[i].set(Math.cos(a) * r, 0, Math.sin(a) * r).applyMatrix4(node.orbitLine.matrixWorld);
        }
        out.push(node.orbitPickCandidate);
      });
    },
    getSpacecraftOrbitInfo: (id, outHostPos) => {
      const node = nodes.get(id);
      if (!node || !root.visible || !node.orbitGroup.visible) return null;
      outHostPos.copy(node.hostPos);
      return {
        orbitRadiusScene: node.currentOrbitRadiusScene,
        orbitalPeriodDays: node.asset.orbitalPeriodDays ?? 10,
      };
    },
    getDisplayLapInfo: (id) => {
      const node = nodes.get(id);
      if (!node) return null;
      const isSlowed =
        Number.isFinite(node.displayLapSec) &&
        Number.isFinite(node.realLapSec) &&
        node.displayLapSec > node.realLapSec + 1e-2;
      return {
        displayLapSec: node.displayLapSec,
        realLapSec: node.realLapSec,
        isSlowed,
      };
    },
    update: ({
      simDays,
      elapsedSec,
      camera,
      hosts,
      visible,
      selectedId = null,
      focusedBodyId = null,
      cameraDistanceEarthRadii,
      frozenCraftIds = null,
      reducedMotion = false,
      simSpeedDaysPerSec = 0,
      dtSec = 0,
    }) => {
      root.visible = visible;
      if (!visible) {
        // iPhone app: nothing of the fleet is on screen, so no craft keeps a model.
        if (lazyModels) nodes.forEach((n) => n.slot?.sync(false, false));
        return;
      }

      if (isLowMemoryOrMobileDevice()) {
        if (selectedId) {
          ensureSingleModelRequested(selectedId);
        }
      } else {
        ensureModelsRequested();
      }

      const hTable = getActiveHorizonsTable();
      const jd = simDaysToJd(simDays);
      const clampedDt = Number.isFinite(dtSec) ? Math.min(0.05, Math.max(0, dtSec)) : 0;

      nodes.forEach((node) => {
        const { asset } = node;
        const host = hosts[asset.hostId];
        if (!host) {
          node.orbitGroup.visible = false;
          return;
        }
        node.orbitGroup.visible = true;

        let craftPhase01 = 0;
        let usedHorizons = false;
        let usedCalmFastPace = false;

        const isEarthOrbiter = asset.hostType === 'planet' && asset.hostId === 'earth';
        const isEarthFocused = focusedBodyId === 'earth';
        const earthDistRadii =
          isEarthOrbiter && hosts.earth
            ? typeof cameraDistanceEarthRadii === 'number' && Number.isFinite(cameraDistanceEarthRadii)
              ? cameraDistanceEarthRadii
              : camera.position.distanceTo(hosts.earth.position) /
                Math.max(1e-4, hosts.earth.visualRadius)
            : Infinity;
        const isNearEarth =
          isEarthOrbiter &&
          (isEarthFocused || earthDistRadii <= EARTH_CLOSE_CAMERA_RADIUS_MULTIPLIER);

        const absSpeed = Math.abs(simSpeedDaysPerSec);
        const periodDays = asset.orbitalPeriodDays ?? 0;
        const realLapSec =
          !reducedMotion && periodDays > 0 && absSpeed > 1e-6 ? periodDays / absSpeed : Infinity;

        let effectiveCalmLapSec = CALM_FAST_CRAFT_LAP_SECONDS;
        let useCalmFastOrbit = false;
        let displayLapSec = realLapSec;

        if (isEarthOrbiter && isNearEarth) {
          displayLapSec = earthOrbiterDisplayLapSec({
            simSpeedDaysPerSec,
            orbitalPeriodDays: asset.orbitalPeriodDays,
            earthFocused: isEarthFocused,
            cameraDistanceEarthRadii: earthDistRadii,
            reducedMotion,
          });
          if (
            Number.isFinite(displayLapSec) &&
            Number.isFinite(realLapSec) &&
            displayLapSec > realLapSec + 1e-3
          ) {
            useCalmFastOrbit = true;
            effectiveCalmLapSec = displayLapSec;
          }
        } else {
          useCalmFastOrbit = shouldUseCalmFastCraftOrbit({
            orbitalPeriodDays: asset.orbitalPeriodDays,
            simSpeedDaysPerSec,
            reducedMotion,
          });
          if (useCalmFastOrbit) {
            displayLapSec = CALM_FAST_CRAFT_LAP_SECONDS;
          }
        }

        node.realLapSec = realLapSec;
        node.displayLapSec = displayLapSec;

        const isFrozenByTouch = Boolean(frozenCraftIds?.has(asset.id));

        if (!useCalmFastOrbit && !isFrozenByTouch && hTable && asset.id === 'parker-solar-probe') {
          const pState = sampleHorizonsBodyState(hTable, 'parker-solar-probe', jd, _hCraftScratch);
          if (pState) {
            const rAU = Math.max(1e-5, Math.hypot(pState.x, pState.y, pState.z));
            const sceneR = Math.max(host.visualRadius * 1.15, mapSolarAuToSceneRadius(rAU));
            const ux = pState.x / rAU;
            const uy = pState.z / rAU;
            const uz = pState.y / rAU;
            node.orbitGroup.position.set(0, 0, 0);
            node.orbitGroup.rotation.set(0, 0, 0);
            node.orbitLine.scale.setScalar(sceneR);
            node.craftPivot.position.set(ux * sceneR, uy * sceneR, uz * sceneR);
            const ang = Math.atan2(uz, ux);
            craftPhase01 = ((ang / (Math.PI * 2)) % 1 + 1) % 1;
            usedHorizons = true;
            node.inCalmMode = false;
          }
        } else if (!useCalmFastOrbit && !isFrozenByTouch && hTable && asset.id === 'juno') {
          const jState = sampleHorizonsBodyState(hTable, 'juno', jd, _hCraftScratch);
          const jupState = sampleHorizonsBodyState(hTable, 'jupiter', jd, _hHostScratch);
          if (jState && jupState) {
            const dx = jState.x - jupState.x;
            const dy = jState.y - jupState.y;
            const dz = jState.z - jupState.z;
            const distAU = Math.hypot(dx, dy, dz);
            if (distAU > 1e-7) {
              const ux = dx / distAU;
              const uy = dz / distAU;
              const uz = dy / distAU;
              const normDist = Math.min(1.6, distAU / 0.014);
              const rScene = host.visualRadius * (1.28 + normDist * 1.1);
              node.orbitGroup.position.copy(host.position);
              node.orbitGroup.rotation.set(0, 0, 0);
              node.orbitLine.scale.setScalar(rScene);
              node.craftPivot.position.set(ux * rScene, uy * rScene, uz * rScene);
              const vLen = Math.hypot(jState.vx, jState.vz, jState.vy);
              if (vLen > 1e-9) {
                node.velDir.set(jState.vx / vLen, jState.vz / vLen, jState.vy / vLen);
              }
              const ang = Math.atan2(uz, ux);
              craftPhase01 = ((ang / (Math.PI * 2)) % 1 + 1) % 1;
              usedHorizons = true;
              node.inCalmMode = false;
            }
          }
        }

        if (!usedHorizons) {
          node.orbitGroup.rotation.set(node.baseRotX, 0, node.baseRotZ);
          const period = Math.max(1e-4, asset.orbitalPeriodDays ?? 10);
          const realAng =
            asset.hostType === 'heliocentric'
              ? computeKeplerTrailingAngleRad(host.position, simDays, period)
              : node.phaseOffsetRad + (simDays / period) * Math.PI * 2;
          let ang = realAng;

          if (isFrozenByTouch) {
            if (!node.inCalmMode) {
              node.calmAngleRad = realAng;
              node.inCalmMode = true;
            }
            // Hold exact current visual angle while touch-held without altering the sim clock.
            ang = node.calmAngleRad;
            usedCalmFastPace = true;
          } else if (useCalmFastOrbit) {
            if (!node.inCalmMode) {
              node.calmAngleRad = realAng;
              node.inCalmMode = true;
            } else if (clampedDt > 0 && Math.abs(simSpeedDaysPerSec) > 1e-6) {
              const dir = simSpeedDaysPerSec < 0 ? -1 : 1;
              node.calmAngleRad += dir * (clampedDt / effectiveCalmLapSec) * Math.PI * 2;
            }
            ang = node.calmAngleRad;
            usedCalmFastPace = true;
          } else {
            node.inCalmMode = false;
            node.calmAngleRad = realAng;
          }

          if (asset.hostType === 'heliocentric') {
            // Kepler Space Telescope: true 372.5-day Earth-trailing heliocentric orbit driven solely by simDays
            node.orbitGroup.position.set(0, 0, 0);
            const orbitR = host.orbitRadiusScene * 1.035;
            node.orbitLine.scale.setScalar(orbitR);
            craftPhase01 = ((ang / (Math.PI * 2)) % 1 + 1) % 1;
            node.craftPivot.position.set(Math.cos(ang) * orbitR, 0, Math.sin(ang) * orbitR);
            const dirSign = simSpeedDaysPerSec < 0 ? -1 : 1;
            node.velDir.set(-Math.sin(ang) * dirSign, 0, Math.cos(ang) * dirSign).normalize();
          } else {
            // Planet / star orbiters: real NASA period when slowed/paused, calm readable marker when lapping >1/10s
            node.orbitGroup.position.copy(host.position);
            const earthRadii =
              asset.hostId === 'earth' ? computeEarthOrbitRadii(host.visualRadius) : null;
            const orbitR =
              asset.id === 'hubble' && earthRadii
                ? earthRadii.hubbleRadius
                : asset.id === 'tess' && earthRadii
                  ? earthRadii.tessSemiMajor
                  : host.visualRadius * (asset.orbitRadiusFactor ?? 1.6);
            node.orbitLine.scale.setScalar(orbitR);
            craftPhase01 = ((ang / (Math.PI * 2)) % 1 + 1) % 1;
            const ecc =
              asset.id === 'parker-solar-probe'
                ? 0.32
                : asset.id === 'tess'
                  ? TESS_ORBIT_ECC
                  : 0.0;
            const r = orbitR * (1 - ecc * Math.cos(ang));
            const dr = orbitR * ecc * Math.sin(ang);
            const dirSign = simSpeedDaysPerSec < 0 ? -1 : 1;
            node.craftPivot.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
            node.velDir
              .set(
                (-Math.sin(ang) * r + Math.cos(ang) * dr) * dirSign,
                0,
                (Math.cos(ang) * r + Math.sin(ang) * dr) * dirSign
              )
              .normalize();
          }
        }

        // Read real world centre directly from craftPivot (includes orbitGroup tilt/scale/position & root transforms)
        node.craftPivot.updateWorldMatrix(true, false);
        node.craftPivot.getWorldPosition(node.worldPos);
        node.orbitGroup.getWorldPosition(node.hostPos);
        node.relPos.subVectors(node.worldPos, node.hostPos);
        node.currentOrbitRadiusScene = Math.abs(node.orbitLine.scale.x);
        if (!usedHorizons) {
          node.orbitGroup.getWorldQuaternion(_parentInvQuat);
          node.velDir.applyQuaternion(_parentInvQuat).normalize();
        }
        _tmpWorld.copy(node.worldPos);

        // Realistic spacecraft attitude orientation (driven by simDays so paused / reduced-motion craft stay still)
        if (asset.id === 'parker-solar-probe') {
          // Parker thermal protection shield faces the Sun
          node.craftPivot.lookAt(_origin);
        } else if (asset.id === 'hubble') {
          // Point Hubble's long optical axis away from Earth toward a fixed sky direction,
          // rolling around the boresight so its solar wings face the Sun.
          _hubbleAwayFromEarth.subVectors(_tmpWorld, host.position).normalize();
          _hubblePointAxis.copy(_hubbleFixedSkyDir);
          const earthDot = _hubblePointAxis.dot(_hubbleAwayFromEarth);
          if (earthDot < 0.25) {
            _hubblePointAxis
              .addScaledVector(_hubbleAwayFromEarth, 0.25 - earthDot + 0.15)
              .normalize();
          }
          _hubbleToSun.copy(_tmpWorld).negate().normalize();
          // Project Sun vector orthogonal to telescope boresight so +Y (wing normal) tracks the Sun
          _hubbleWingNormal
            .copy(_hubbleToSun)
            .addScaledVector(_hubblePointAxis, -_hubbleToSun.dot(_hubblePointAxis));
          if (_hubbleWingNormal.lengthSq() < 1e-4) {
            _hubbleWingNormal.set(0, 1, 0);
          } else {
            _hubbleWingNormal.normalize();
          }
          _hubbleWingSpan.crossVectors(_hubbleWingNormal, _hubblePointAxis).normalize();
          _hubbleWingNormal.crossVectors(_hubblePointAxis, _hubbleWingSpan).normalize();
          _hubbleRotMat.makeBasis(_hubbleWingSpan, _hubbleWingNormal, _hubblePointAxis);
          _hubbleWorldQuat.setFromRotationMatrix(_hubbleRotMat);
          node.orbitGroup.getWorldQuaternion(_parentInvQuat).invert();
          node.craftPivot.quaternion.multiplyQuaternions(_parentInvQuat, _hubbleWorldQuat);
        } else {
          node.craftPivot.lookAt(host.position);
          if (!reducedMotion) {
            const spinPeriod = Math.max(1, asset.orbitalPeriodDays ?? 10);
            node.craftPivot.rotateY((simDays / spinPeriod) * Math.PI * 0.5);
          }
        }

        const isSelected = selectedId === asset.id;
        const camDist = Math.max(1.2, camera.position.distanceTo(_tmpWorld));
        const distFactor = isSelected
          ? THREE.MathUtils.clamp(camDist * 0.045, 0.56, 1.35)
          : THREE.MathUtils.clamp(camDist * 0.015, 0.32, 1.25);
        const rawScale = asset.sceneScale * distFactor;
        const craftOrbitDist =
          asset.hostType === 'planet'
            ? node.craftPivot.position.length()
            : node.currentOrbitRadiusScene;
        const s =
          asset.hostType === 'planet'
            ? computeSafeCraftModelScale({
                desiredScale: rawScale,
                craftOrbitRadiusScene: craftOrbitDist,
                hostVisualRadius: host.visualRadius,
              })
            : rawScale;
        node.craftPivot.scale.setScalar(s);

        // Animate directional orbital pulse & highlight when focused (frozen on pause / reduced motion; calm when fast-orbiting)
        const nearBoost = THREE.MathUtils.clamp(1.2 - camDist / 72, 0.22, 1.0);
        node.orbitMat.uniforms.uOpacity.value = isSelected
          ? usedCalmFastPace
            ? 0.68
            : 0.85
          : usedCalmFastPace
            ? 0.14 + nearBoost * 0.28
            : 0.16 + nearBoost * 0.38;
        node.orbitMat.uniforms.uCraftPhase.value = craftPhase01;
        node.orbitMat.uniforms.uTime.value = reducedMotion
          ? 0
          : usedCalmFastPace
            ? node.calmAngleRad * 0.25
            : simDays * 0.25;
        node.orbitMat.uniforms.uAnimStrength.value = reducedMotion
          ? 0.0
          : usedCalmFastPace
            ? 0.45
            : 1.0;

        if (asset.hostType === 'planet' && asset.hostId === 'earth') {
          node.orbitMat.uniforms.uOcclusionEnabled.value = 1.0;
          node.orbitMat.uniforms.uHostPos.value.copy(node.hostPos);
          node.orbitMat.uniforms.uHostOccRadius.value =
            host.visualRadius * EARTH_ATMO_OCCLUSION_SCALE;
          _earthRingNormalScratch.set(0, 1, 0).applyQuaternion(node.orbitGroup.quaternion).normalize();
          _earthRingToCamScratch.subVectors(camera.position, node.hostPos).normalize();
          const absSinTilt = Math.abs(_earthRingToCamScratch.dot(_earthRingNormalScratch));
          // Fade crossing slightly more when TESS/Hubble ring is viewed near edge-on
          node.orbitMat.uniforms.uEdgeOnFactor.value =
            1.0 - THREE.MathUtils.smoothstep(absSinTilt, 0.04, 0.24);
        }

        // Fade beacon glow sprite to 0 when camera is close so no glowing halo hovers beside the spacecraft
        const modelWorldRadius = CRAFT_TARGET_RADIUS * s;
        node.pickCandidate.radiusScene = modelWorldRadius;
        if (node.slot) {
          const view = modelScreenState(node.worldPos, modelWorldRadius, camera, viewportHeight());
          node.slot.sync(isSelected, view.onScreen);
        }
        node.pickCandidate.meshRoot = node.nasaModel ?? node.placeholder;
        const beaconCloseFade = THREE.MathUtils.smoothstep(
          camDist,
          modelWorldRadius * 9.0,
          modelWorldRadius * 15.0
        );
        const baseBeaconOpacity = isSelected ? 0.85 : 0.28 + nearBoost * 0.48;
        node.beaconMat.opacity = baseBeaconOpacity * beaconCloseFade;
        node.beaconSprite.visible = node.beaconMat.opacity > 0.01;
      });
    },
    dispose: () => {
      disposed = true;
      beaconTextures.forEach((t) => t.dispose());
      nodes.forEach((node) => {
        node.orbitLine.geometry.dispose();
        node.orbitMat.dispose();
        node.beaconMat.dispose();
        disposeClonedModelTree(node.placeholder, true);
        if (node.slot) {
          node.slot.dispose();
        } else if (node.nasaModel) {
          disposeClonedModelTree(node.nasaModel, false);
        }
      });
      nodes.clear();
    },
  };
}
