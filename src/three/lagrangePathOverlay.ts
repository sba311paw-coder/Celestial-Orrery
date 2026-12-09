import * as THREE from 'three';
import {
  computeDepartureThrustVector,
  computeGhostManeuverGeometry,
  computeGhostPathBufferRadiusNorm,
  computeGhostPathShimmerSpec,
  computeGravityAssistManeuverGeometry,
  computeLagrangeMarkerPulse,
  computeLagrangePathGeometry,
  computeVisualMassRatio,
  Cr3bpPoint2D,
  Cr3bpPoint3D,
  DepartureThrustVectorSpec,
  evaluateGhostPathBufferProximity,
  evaluateGhostPathShimmer,
  GhostBufferCandidateBody,
  GhostBufferSeverity,
  GhostPathProximityAlert,
  GhostPathShimmerSpec,
  GravityAssistManeuverGeometry,
  GravityAssistTelemetry,
  LagrangePathCurve,
  LagrangePathFilterMode,
  LagrangePathGeometryData,
  LagrangeTargetId,
} from '../data/lagrangePath';
import { dampScalar } from '../data/velocityVectors';

export interface LagrangePathMarkerWorldSnapshot {
  id: LagrangeTargetId;
  visible: boolean;
  position: THREE.Vector3;
}

export interface GhostPathWorldSnapshot {
  active: boolean;
  targetId: LagrangeTargetId | null;
  progress01: number;
  sampleCount: number;
  worldPoints: ReadonlyArray<THREE.Vector3>;
  craftWorldPos: THREE.Vector3;
}

export interface GhostThrustVectorSnapshot {
  active: boolean;
  targetId: LagrangeTargetId | null;
  originWorld: THREE.Vector3;
  tipWorld: THREE.Vector3;
  departureDeltaVKmS: number;
  azimuthDeg: number;
  pitchDeg: number;
  orientationLabel: string;
  magnitudeTier: 'Low-Energy' | 'Moderate' | 'High-Impulse';
  accentHex: string;
  visualLengthNorm: number;
}

export interface GhostGravityAssistSnapshot {
  active: boolean;
  targetId: LagrangeTargetId | null;
  assistBodyName: string;
  assistRole: string;
  assistKind: 'moon' | 'planet' | 'oberth';
  flybyWorld: THREE.Vector3;
  periapsisWorld: THREE.Vector3;
  deltaVSavedKmS: number;
  deltaVSavedPct: number;
  deflectionAngleDeg: number;
  accentHex: string;
}

export interface GhostPathProximitySnapshot {
  active: boolean;
  bufferRadiusNorm: number;
  bufferRadiusScene: number;
  highestSeverity: GhostBufferSeverity | null;
  alertCount: number;
  alerts: ReadonlyArray<GhostPathProximityAlert>;
}

export interface BuiltLagrangePathOverlay {
  root: THREE.Group;
  markerSnapshots: ReadonlyArray<LagrangePathMarkerWorldSnapshot>;
  ghostSnapshot: GhostPathWorldSnapshot;
  thrustVectorSnapshot: GhostThrustVectorSnapshot;
  gravityAssistSnapshot: GhostGravityAssistSnapshot;
  proximitySnapshot: GhostPathProximitySnapshot;
  update: (params: {
    configKey: string;
    muPhys: number;
    visualHillRatio: number;
    planetPos: { x: number; y: number; z: number };
    planetAheadPos: { x: number; y: number; z: number };
    filterMode: LagrangePathFilterMode;
    elapsedSec: number;
    reducedMotion?: boolean;
    selectedTargetId?: LagrangeTargetId | null;
    hoveredMarkerId?: LagrangeTargetId | null;
    hoveredGhostPath?: boolean;
    planetVisualRadiusNorm?: number;
    departureDeltaVKmS?: number;
    gravityAssistEnabled?: boolean;
    gravityAssistTelemetry?: GravityAssistTelemetry | null;
    proximityCandidates?: ReadonlyArray<GhostBufferCandidateBody>;
    excludeBodyId?: string | null;
    separationAU?: number;
    /** Optional per-point max penetration [0..1] when spacecraft/bodies cross L1-L5 potential thresholds */
    activeThresholdPenetrations?: Readonly<Partial<Record<LagrangeTargetId, number>>>;
    /** Custom glow intensity multiplier [0.25..2.25] for active Lagrange crossing pulses */
    crossingGlowIntensity?: number;
    /** Frame delta in seconds for smooth exponential damping */
    dt?: number;
  }) => void;
  dispose: () => void;
}

interface TracerTrack {
  points: Cr3bpPoint3D[];
  speed: number;
  phaseOffset: number;
  kind: 'stable-manifold' | 'unstable-manifold' | 'halo' | 'tadpole';
  color: THREE.Color;
}

interface PulsingLagrangeMarker {
  id: 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
  pointIndex: number;
  stability: 'saddle' | 'stable';
  group: THREE.Group;
  core: THREE.Mesh;
  reticle: THREE.Line;
  reticleMat: THREE.LineBasicMaterial;
  outerRingMat: THREE.LineBasicMaterial | null;
  echoRing: THREE.Line;
  echoMat: THREE.LineBasicMaterial;
  halo: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  baseHaloScale: number;
  thresholdBoost: number;
}

// Module-scope scratch vectors & matrices (zero GC allocations per animation frame)
const _uVec = new THREE.Vector3();
const _aheadVec = new THREE.Vector3();
const _nVec = new THREE.Vector3();
const _tVec = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _beadPos = new THREE.Vector3();
const _beadQuat = new THREE.Quaternion();
const _beadScale = new THREE.Vector3();
const _beadMat = new THREE.Matrix4();
const _craftPos = new THREE.Vector3();
const _craftNext = new THREE.Vector3();
const _craftDir = new THREE.Vector3();
const _craftDefaultForward = new THREE.Vector3(0, 1, 0);
const _thrustDirVec = new THREE.Vector3();

const COLOR_STABLE_BASIN = 0x10b981; // Emerald stable Trojan wells
const COLOR_TADPOLE_LINE = 0x34d399; // Bright emerald Tadpole boundaries
const COLOR_HORSESHOE_LINE = 0x2dd4bf; // Teal-emerald Horseshoe co-orbital corridor
const COLOR_STABLE_MANIFOLD = 0x38bdf8; // Calibrated sky-cyan W^s ballistic approach
const COLOR_UNSTABLE_MANIFOLD = 0xfb7185; // Coral-rose W^u departure manifold
const COLOR_HALO_ORBIT = 0xfbbf24; // Telemetry amber 3D L1/L2 Halo orbits
const COLOR_UNSTABLE_ZONE = 0xf43f5e; // Coral-rose saddle instability zones
const COLOR_CAPTURE_RING = 0x67e8f9; // Subtle cyan Hill/capture boundary
const COLOR_GHOST_PATH = 0xe0f2fe; // Luminous ice-white dashed ghost maneuver path
const COLOR_GHOST_GLOW = 0x38bdf8; // Calibrated cyan holographic underlay & departure burn
const COLOR_GHOST_INSERT = 0xfef08a; // Crisp telemetry gold insertion burn & lock ring
const COLOR_ASSIST_PATH = 0xa7f3d0; // Mint-ice luminous gravity-assist slingshot path
const COLOR_ASSIST_GLOW = 0x10b981; // Emerald-teal gravity-assist slingshot conduit
const COLOR_ASSIST_BOOST = 0x2dd4bf; // Bright teal hyperbolic flyby deflection vector
const COLOR_ASSIST_DIRECT_REF = 0x7dd3fc; // Faint sky-blue unassisted baseline comparison path
const COLOR_BUFFER_NOMINAL = 0x38bdf8; // Quiet nominal safety buffer rim tint
const COLOR_BUFFER_WATCH = 0x22d3ee; // Buffer watch advisory cyan
const COLOR_BUFFER_CAUTION = 0xf59e0b; // Caution amber intrusion highlight
const COLOR_BUFFER_CRITICAL = 0xf43f5e; // Critical collision proximity rose-red
const MAX_GHOST_PROXIMITY_ALERTS = 6;
const _proxColor = new THREE.Color();

/**
 * Builds a translucent horizontal planar mesh from a normalized 2D (x radial, z tangential) polygon.
 */
function buildPlanarPolygonMesh(
  outline: Cr3bpPoint2D[],
  colorHex: number,
  opacity: number,
  yOffset: number,
  renderOrder: number
): THREE.Mesh | null {
  if (outline.length < 3) return null;
  const shape = new THREE.Shape();
  // ShapeGeometry sits in XY; rotating by +PI/2 around X maps (shapeX, shapeY) -> (x, 0, z)
  shape.moveTo(outline[0].x, outline[0].z);
  for (let i = 1; i < outline.length; i++) {
    shape.lineTo(outline[i].x, outline[i].z);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 1);
  geo.rotateX(Math.PI / 2);

  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = yOffset;
  mesh.renderOrder = renderOrder;
  return mesh;
}

/**
 * Builds a vertex-color-graded polyline for invariant manifold branches so approach curves (W^s)
 * brighten toward the saddle and departure curves (W^u) taper gracefully outward.
 */
function buildGradedCurveLine(
  curve: LagrangePathCurve,
  hexColor: number,
  opacity: number,
  brightAtEnd: boolean,
  renderOrder: number
): THREE.Line {
  const n = curve.points.length;
  const posArr = new Float32Array(n * 3);
  const colArr = new Float32Array(n * 3);
  const baseColor = new THREE.Color(hexColor);

  for (let i = 0; i < n; i++) {
    const p = curve.points[i];
    posArr[i * 3] = p.x;
    posArr[i * 3 + 1] = p.y;
    posArr[i * 3 + 2] = p.z;

    const u = n > 1 ? i / (n - 1) : 1;
    // Fade outer ends smoothly while keeping saddle neck crisp
    const weight = brightAtEnd
      ? 0.24 + 0.76 * Math.pow(u, 0.75)
      : 0.24 + 0.76 * Math.pow(1 - u, 0.75);
    colArr[i * 3] = baseColor.r * weight;
    colArr[i * 3 + 1] = baseColor.g * weight;
    colArr[i * 3 + 2] = baseColor.b * weight;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));

  const mat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const line = new THREE.Line(geo, mat);
  line.renderOrder = renderOrder;
  return line;
}

function buildSolidOrDashedCurve(
  curve: LagrangePathCurve,
  hexColor: number,
  opacity: number,
  dashed: boolean,
  dashSize: number,
  gapSize: number,
  renderOrder: number
): THREE.Line {
  const n = curve.points.length;
  const posArr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    posArr[i * 3] = curve.points[i].x;
    posArr[i * 3 + 1] = curve.points[i].y;
    posArr[i * 3 + 2] = curve.points[i].z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));

  const mat = dashed
    ? new THREE.LineDashedMaterial({
        color: hexColor,
        transparent: true,
        opacity,
        dashSize,
        gapSize,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    : new THREE.LineBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

  const line = new THREE.Line(geo, mat);
  if (dashed) {
    line.computeLineDistances();
  }
  line.renderOrder = renderOrder;
  return line;
}

/**
 * Builds the primary ghost maneuver trajectory line with a custom GLSL shader that renders
 * forward-marching dashes, subtle directional shimmer waves, and a luminous spacecraft wake
 * traveling continuously from the secondary body toward the target Lagrange point.
 */
function buildGhostTravelLine(
  points: Cr3bpPoint3D[],
  spec: GhostPathShimmerSpec,
  renderOrder: number,
  palette?: { baseHex: number; dashHex: number }
): { line: THREE.Line; material: THREE.ShaderMaterial; totalArcLen: number } {
  const n = points.length;
  const posArr = new Float32Array(n * 3);
  const progressArr = new Float32Array(n);
  const arcDistArr = new Float32Array(n);

  let cumDist = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    posArr[i * 3] = p.x;
    posArr[i * 3 + 1] = p.y;
    posArr[i * 3 + 2] = p.z;
    progressArr[i] = n > 1 ? i / (n - 1) : 1;
    if (i > 0) {
      const prev = points[i - 1];
      cumDist += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
    }
    arcDistArr[i] = cumDist;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('aProgress', new THREE.BufferAttribute(progressArr, 1));
  geo.setAttribute('aArcDist', new THREE.BufferAttribute(arcDistArr, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProbeU: { value: 0.5 },
      uDashPeriod: { value: spec.dashPeriod },
      uDashDuty: { value: spec.dashDuty },
      uDashSpeed: { value: spec.dashSpeedNorm },
      uWaveCount: { value: spec.shimmerWaveCount },
      uWaveSpeed: { value: spec.shimmerSpeed },
      uHover: { value: 0 },
      uReducedMotion: { value: 0 },
      uColorBase: { value: new THREE.Color(palette?.baseHex ?? COLOR_GHOST_GLOW) },
      uColorDash: { value: new THREE.Color(palette?.dashHex ?? COLOR_GHOST_PATH) },
      uColorCrest: { value: new THREE.Color(COLOR_GHOST_INSERT) },
    },
    vertexShader: `
      attribute float aProgress;
      attribute float aArcDist;
      varying float vProgress;
      varying float vArcDist;

      void main() {
        vProgress = aProgress;
        vArcDist = aArcDist;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uProbeU;
      uniform float uDashPeriod;
      uniform float uDashDuty;
      uniform float uDashSpeed;
      uniform float uWaveCount;
      uniform float uWaveSpeed;
      uniform float uHover;
      uniform float uReducedMotion;
      uniform vec3 uColorBase;
      uniform vec3 uColorDash;
      uniform vec3 uColorCrest;

      varying float vProgress;
      varying float vArcDist;

      void main() {
        float t = mix(uTime, 0.0, uReducedMotion);

        // Forward-marching soft dashes traveling toward the Lagrange point (u = 0 -> 1)
        float dashPhase = fract((vArcDist - t * uDashSpeed) / max(0.001, uDashPeriod));
        float dashIn = smoothstep(0.0, 0.14, dashPhase);
        float dashOut = 1.0 - smoothstep(uDashDuty - 0.10, uDashDuty + 0.06, dashPhase);
        float dashMask = dashIn * dashOut;

        // Subtle asymmetric directional shimmer wave (soft trailing tail, crisp leading crest)
        float peakPos = 0.82;
        float shimmerPhase = fract(vProgress * uWaveCount - t * uWaveSpeed);
        float leadMask = 1.0 - smoothstep(peakPos, 1.0, shimmerPhase);
        float tailMask = pow(smoothstep(0.0, peakPos, shimmerPhase), 2.3);
        float shimmer = mix(
          leadMask * tailMask,
          0.35 * (0.5 + 0.5 * sin(vProgress * 3.14159265)),
          uReducedMotion
        );

        // Luminous wake trailing directly behind the gliding ghost spacecraft probe
        float behind = uProbeU - vProgress;
        float ahead = vProgress - uProbeU;
        float wakeTail = step(0.0, behind) * pow(clamp(1.0 - behind / 0.24, 0.0, 1.0), 2.0);
        float probeHalo = step(0.0, ahead) * pow(clamp(1.0 - ahead / 0.055, 0.0, 1.0), 2.0) * 0.55;
        float wake = max(wakeTail, probeHalo);

        float grad = 0.42 + 0.58 * pow(vProgress, 0.65);
        float endFade = smoothstep(0.0, 0.025, vProgress) * smoothstep(1.0, 0.975, vProgress);

        vec3 col = mix(uColorBase, uColorDash, clamp(dashMask * 0.85 + wake * 0.45, 0.0, 1.0));
        float goldGlint = clamp(
          shimmer * 0.55 + wake * 0.32 + smoothstep(0.84, 1.0, vProgress) * 0.42,
          0.0,
          1.0
        );
        col = mix(col, uColorCrest, goldGlint * 0.45);

        float hoverBoost = mix(1.0, 1.20, uHover);
        float brightness = (0.56 + 0.44 * dashMask + 0.34 * shimmer + 0.40 * wake) * hoverBoost;
        float alpha = clamp(
          (0.24 + 0.52 * dashMask + 0.22 * shimmer + 0.20 * wake) *
            (0.45 + 0.55 * grad) *
            (0.40 + 0.60 * endFade) *
            mix(1.0, 1.15, uHover),
          0.0,
          1.0
        );

        gl_FragColor = vec4(col * brightness, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const line = new THREE.Line(geo, material);
  line.renderOrder = renderOrder;
  return { line, material, totalArcLen: cumDist };
}

/**
 * Builds a slender additive holographic shimmer conduit around the ghost maneuver trajectory
 * with soft cylindrical Fresnel falloff and forward-propagating light ripples.
 */
function buildGhostShimmerTube(
  points: Cr3bpPoint3D[],
  spec: GhostPathShimmerSpec,
  renderOrder: number,
  palette?: { baseHex: number; dashHex: number }
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } | null {
  if (points.length < 3) return null;
  const vecs = points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal');
  const tubularSegs = Math.min(112, Math.max(48, points.length));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, spec.haloRadiusNorm, 6, false);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProbeU: { value: 0.5 },
      uWaveCount: { value: spec.shimmerWaveCount },
      uWaveSpeed: { value: spec.shimmerSpeed },
      uHover: { value: 0 },
      uReducedMotion: { value: 0 },
      uColorGlow: { value: new THREE.Color(palette?.baseHex ?? COLOR_GHOST_GLOW) },
      uColorCore: { value: new THREE.Color(palette?.dashHex ?? COLOR_GHOST_PATH) },
      uColorCrest: { value: new THREE.Color(COLOR_GHOST_INSERT) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uProbeU;
      uniform float uWaveCount;
      uniform float uWaveSpeed;
      uniform float uHover;
      uniform float uReducedMotion;
      uniform vec3 uColorGlow;
      uniform vec3 uColorCore;
      uniform vec3 uColorCrest;

      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        float u = vUv.x;
        float t = mix(uTime, 0.0, uReducedMotion);

        // Soft cylindrical core falloff so the conduit reads as a subtle luminous halo
        float coreFalloff = pow(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 1.35);

        // Forward-traveling directional shimmer packets (departure -> Lagrange point)
        float peakPos = 0.82;
        float phase = fract(u * uWaveCount - t * uWaveSpeed);
        float leadMask = 1.0 - smoothstep(peakPos, 1.0, phase);
        float tailMask = pow(smoothstep(0.0, peakPos, phase), 2.5);
        float shimmer = mix(
          leadMask * tailMask,
          0.32 * (0.5 + 0.5 * sin(u * 3.14159265)),
          uReducedMotion
        );

        // Secondary delicate harmonic sparkle riding inside the shimmer envelope
        float microGlint = mix(
          0.5 + 0.5 * sin(u * 28.0 - t * 4.2),
          0.5,
          uReducedMotion
        );

        // Spacecraft trailing wake glow
        float behind = uProbeU - u;
        float ahead = u - uProbeU;
        float wakeTail = step(0.0, behind) * pow(clamp(1.0 - behind / 0.24, 0.0, 1.0), 2.0);
        float probeHalo = step(0.0, ahead) * pow(clamp(1.0 - ahead / 0.055, 0.0, 1.0), 2.0) * 0.55;
        float wake = max(wakeTail, probeHalo);

        float endFade = smoothstep(0.0, 0.04, u) * smoothstep(1.0, 0.96, u);
        float hoverGain = mix(1.0, 1.55, uHover);

        vec3 col = mix(uColorGlow, uColorCore, clamp(shimmer * 0.65 + wake * 0.55, 0.0, 1.0));
        col = mix(col, uColorCrest, clamp(shimmer * 0.42 + smoothstep(0.82, 1.0, u) * 0.35, 0.0, 1.0) * 0.45);

        float alpha = (0.075 + 0.26 * shimmer * (0.78 + 0.22 * microGlint) + 0.24 * wake) *
          coreFalloff *
          endFade *
          hoverGain;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.62));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = renderOrder;
  return { mesh, material };
}

/**
 * Builds a grazing-Fresnel cylindrical safety buffer corridor around the ghost maneuver path
 * so users can inspect the exact collision-proximity buffer zone and immediately spot when
 * an intruding moon, planet, or star breaches the corridor.
 */
function buildGhostBufferEnvelopeTube(
  points: Cr3bpPoint3D[],
  bufferRadiusNorm: number,
  renderOrder: number
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } | null {
  if (points.length < 3 || bufferRadiusNorm <= 0.002) return null;
  const vecs = points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal');
  const tubularSegs = Math.min(96, Math.max(44, points.length));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, bufferRadiusNorm, 14, false);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlertLevel: { value: 0 },
      uHover: { value: 0 },
      uReducedMotion: { value: 0 },
      uColorNominal: { value: new THREE.Color(COLOR_BUFFER_NOMINAL) },
      uColorAlert: { value: new THREE.Color(COLOR_BUFFER_CAUTION) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAlertLevel;
      uniform float uHover;
      uniform float uReducedMotion;
      uniform vec3 uColorNominal;
      uniform vec3 uColorAlert;

      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewDir;

      void main() {
        float u = vUv.x;
        float t = mix(uTime, 0.0, uReducedMotion);

        // Edge-only grazing Fresnel silhouette so the buffer corridor never occludes interior bodies
        float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
        float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.15);

        // Subtle longitudinal range-corridor scan rings
        float ringWave = pow(0.5 + 0.5 * sin(u * 44.0 - t * 2.1), 5.0);
        float alertPulse = mix(1.0, 0.86 + 0.14 * sin(t * 4.4), step(0.1, uAlertLevel) * (1.0 - uReducedMotion));

        float endFade = smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.94, u);
        vec3 col = mix(uColorNominal, uColorAlert, clamp(uAlertLevel, 0.0, 1.0));

        float baseRim = mix(0.055, 0.22, uAlertLevel) * mix(1.0, 1.35, uHover);
        float ringAlpha = mix(0.018, 0.10, uAlertLevel) * ringWave;
        float alpha = (rim * baseRim + ringAlpha * (0.35 + 0.65 * rim)) * endFade * alertPulse;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.36));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'ghost-buffer-corridor';
  mesh.renderOrder = renderOrder;
  return { mesh, material };
}

interface PooledProximityAlertRig {
  group: THREE.Group;
  bodyRig: THREE.Group;
  eqRing: THREE.Line;
  eqRingMat: THREE.LineBasicMaterial;
  tiltRing: THREE.Line;
  tiltRingMat: THREE.LineBasicMaterial;
  pulseRing: THREE.Line;
  pulseRingMat: THREE.LineBasicMaterial;
  shellMesh: THREE.Mesh;
  shellMat: THREE.MeshBasicMaterial;
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  connectorLine: THREE.Line;
  connectorMat: THREE.LineBasicMaterial;
  interceptMarker: THREE.Mesh;
  interceptMat: THREE.MeshBasicMaterial;
}

function createPooledProximityAlertRig(
  slotIndex: number,
  glowTexture: THREE.Texture | null
): PooledProximityAlertRig {
  const group = new THREE.Group();
  group.name = `ghost-proximity-alert-${slotIndex}`;
  group.visible = false;

  const bodyRig = new THREE.Group();
  group.add(bodyRig);

  const eqGeo = new THREE.BufferGeometry();
  eqGeo.setAttribute('position', new THREE.BufferAttribute(createLocalRingVerts(1.62, 40), 3));
  const eqRingMat = new THREE.LineBasicMaterial({
    color: COLOR_BUFFER_CAUTION,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const eqRing = new THREE.Line(eqGeo, eqRingMat);
  eqRing.renderOrder = 10;
  bodyRig.add(eqRing);

  const tiltGeo = new THREE.BufferGeometry();
  tiltGeo.setAttribute('position', new THREE.BufferAttribute(createLocalRingVerts(1.88, 40), 3));
  const tiltRingMat = new THREE.LineBasicMaterial({
    color: COLOR_BUFFER_CAUTION,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const tiltRing = new THREE.Line(tiltGeo, tiltRingMat);
  tiltRing.rotation.x = Math.PI * 0.32;
  tiltRing.renderOrder = 10;
  bodyRig.add(tiltRing);

  const pulseGeo = new THREE.BufferGeometry();
  pulseGeo.setAttribute('position', new THREE.BufferAttribute(createLocalRingVerts(1.7, 36), 3));
  const pulseRingMat = new THREE.LineBasicMaterial({
    color: COLOR_BUFFER_CAUTION,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pulseRing = new THREE.Line(pulseGeo, pulseRingMat);
  pulseRing.renderOrder = 10;
  bodyRig.add(pulseRing);

  const shellGeo = new THREE.IcosahedronGeometry(1.28, 1);
  const shellMat = new THREE.MeshBasicMaterial({
    color: COLOR_BUFFER_CAUTION,
    wireframe: true,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  shellMesh.renderOrder = 9;
  bodyRig.add(shellMesh);

  const haloMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: COLOR_BUFFER_CAUTION,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.scale.set(4.2, 4.2, 1);
  haloSprite.renderOrder = 8;
  bodyRig.add(haloSprite);

  const connGeo = new THREE.BufferGeometry();
  const connAttr = new THREE.BufferAttribute(new Float32Array(6), 3);
  connAttr.setUsage(THREE.DynamicDrawUsage);
  connGeo.setAttribute('position', connAttr);
  const connectorMat = new THREE.LineBasicMaterial({
    color: COLOR_BUFFER_CAUTION,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const connectorLine = new THREE.Line(connGeo, connectorMat);
  connectorLine.frustumCulled = false;
  connectorLine.renderOrder = 11;
  group.add(connectorLine);

  const interceptGeo = new THREE.OctahedronGeometry(1, 0);
  const interceptMat = new THREE.MeshBasicMaterial({
    color: COLOR_BUFFER_CAUTION,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const interceptMarker = new THREE.Mesh(interceptGeo, interceptMat);
  interceptMarker.renderOrder = 11;
  group.add(interceptMarker);

  return {
    group,
    bodyRig,
    eqRing,
    eqRingMat,
    tiltRing,
    tiltRingMat,
    pulseRing,
    pulseRingMat,
    shellMesh,
    shellMat,
    haloSprite,
    haloMat,
    connectorLine,
    connectorMat,
    interceptMarker,
    interceptMat,
  };
}

interface BuiltThrustVectorParts {
  group: THREE.Group;
  shaftMat: THREE.MeshBasicMaterial;
  headMat: THREE.MeshBasicMaterial;
  ticksMat: THREE.LineBasicMaterial;
  arcMat: THREE.LineBasicMaterial;
  pulseRing: THREE.Line;
  pulseRingMat: THREE.LineBasicMaterial;
  ignitionGlow: THREE.Sprite;
  ignitionGlowMat: THREE.SpriteMaterial;
  shaftLen: number;
}

/**
 * Builds a composite 3D directional thrust maneuver vector anchored at the starting body's
 * departure burn point, displaying orientation (via shaft, arrowhead, and prograde azimuth arc)
 * and Δv magnitude (via log-scaled length and calibrated graduation ticks).
 */
function buildDepartureThrustVectorGroup(
  spec: DepartureThrustVectorSpec,
  glowTexture: THREE.Texture | null
): BuiltThrustVectorParts {
  const group = new THREE.Group();
  group.name = `ghost-departure-thrust-${spec.targetId}`;
  group.position.set(spec.origin.x, spec.origin.y, spec.origin.z);

  const accentColor = new THREE.Color(spec.accentHex);
  const headColor = new THREE.Color(0xfef08a).lerp(accentColor, 0.38);

  const totalLen = spec.visualLengthNorm;
  const headLen = Math.min(0.032, Math.max(0.02, totalLen * 0.28));
  const shaftLen = Math.max(0.035, totalLen - headLen);

  // 1. Orbital-plane reference gimbal ring + local Prograde (+Z) guide tick + azimuth sweep arc
  const gimbalGeo = new THREE.BufferGeometry();
  gimbalGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(createLocalRingVerts(0.022, 28), 3)
  );
  const gimbalMat = new THREE.LineBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const gimbalRing = new THREE.Line(gimbalGeo, gimbalMat);
  gimbalRing.renderOrder = 9;
  group.add(gimbalRing);

  // Prograde (+Z) reference axis needle so burn azimuth angle is visually anchored
  const progradeRefGeo = new THREE.BufferGeometry();
  progradeRefGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 0.038]), 3)
  );
  const progradeRefMat = new THREE.LineBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const progradeRefLine = new THREE.Line(progradeRefGeo, progradeRefMat);
  progradeRefLine.renderOrder = 9;
  group.add(progradeRefLine);

  // In-plane azimuth arc from local Prograde (+Z) to the projected thrust vector direction
  const azRad = (spec.azimuthDeg * Math.PI) / 180;
  const arcSegs = Math.max(8, Math.round(Math.abs(spec.azimuthDeg) / 7));
  const arcRadius = 0.03;
  const arcVerts = new Float32Array((arcSegs + 1) * 3);
  for (let i = 0; i <= arcSegs; i++) {
    const a = (i / arcSegs) * azRad;
    arcVerts[i * 3] = Math.sin(a) * arcRadius;
    arcVerts[i * 3 + 1] = 0;
    arcVerts[i * 3 + 2] = Math.cos(a) * arcRadius;
  }
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcVerts, 3));
  const arcMat = new THREE.LineBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const arcLine = new THREE.Line(arcGeo, arcMat);
  arcLine.renderOrder = 9;
  group.add(arcLine);

  // 2. Oriented 3D thrust vector sub-group aligned along spec.direction
  const arrowGroup = new THREE.Group();
  _thrustDirVec.set(spec.direction.x, spec.direction.y, spec.direction.z);
  if (_thrustDirVec.lengthSq() > 1e-10) {
    _thrustDirVec.normalize();
    arrowGroup.quaternion.setFromUnitVectors(_craftDefaultForward, _thrustDirVec);
  }
  group.add(arrowGroup);

  // Tapered thrust shaft cylinder
  const shaftGeo = new THREE.CylinderGeometry(0.0026, 0.0044, shaftLen, 8, 1, false);
  const shaftMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
  shaftMesh.position.y = shaftLen * 0.5;
  shaftMesh.renderOrder = 10;
  arrowGroup.add(shaftMesh);

  // Precision arrowhead cone pointing along departure Δv direction
  const headGeo = new THREE.ConeGeometry(0.0108, headLen, 10, 1, false);
  const headMat = new THREE.MeshBasicMaterial({
    color: headColor,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.position.y = shaftLen + headLen * 0.5;
  headMesh.renderOrder = 11;
  arrowGroup.add(headMesh);

  // Calibrated magnitude graduation ticks along the shaft
  const tickCoords: number[] = [];
  const tickHalfW = 0.0072;
  for (let i = 1; i <= spec.tickCount; i++) {
    const ty = (i / (spec.tickCount + 0.65)) * shaftLen;
    tickCoords.push(-tickHalfW, ty, 0, tickHalfW, ty, 0);
    tickCoords.push(0, ty, -tickHalfW, 0, ty, tickHalfW);
  }
  const ticksGeo = new THREE.BufferGeometry();
  ticksGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tickCoords), 3));
  const ticksMat = new THREE.LineBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ticksMesh = new THREE.LineSegments(ticksGeo, ticksMat);
  ticksMesh.renderOrder = 10;
  arrowGroup.add(ticksMesh);

  // Animated thrust impulse collar gliding along the shaft toward the arrowhead
  const collarVerts = createLocalRingVerts(0.009, 18);
  const collarGeo = new THREE.BufferGeometry();
  collarGeo.setAttribute('position', new THREE.BufferAttribute(collarVerts, 3));
  const pulseRingMat = new THREE.LineBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pulseRing = new THREE.Line(collarGeo, pulseRingMat);
  pulseRing.position.y = shaftLen * 0.5;
  pulseRing.renderOrder = 11;
  arrowGroup.add(pulseRing);

  // Soft radial burn-ignition glow anchored at the departure origin
  const ignitionGlowMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: accentColor,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ignitionGlow = new THREE.Sprite(ignitionGlowMat);
  ignitionGlow.scale.set(0.062, 0.062, 1);
  ignitionGlow.renderOrder = 9;
  group.add(ignitionGlow);

  return {
    group,
    shaftMat,
    headMat,
    ticksMat,
    arcMat,
    pulseRing,
    pulseRingMat,
    ignitionGlow,
    ignitionGlowMat,
    shaftLen,
  };
}

interface BuiltGravityAssistParts {
  group: THREE.Group;
  soiPulseRing: THREE.Line;
  soiPulseMat: THREE.LineBasicMaterial;
  glowSprite: THREE.Sprite;
  glowSpriteMat: THREE.SpriteMaterial;
  directLineMat: THREE.LineDashedMaterial;
  boostShaftMat: THREE.MeshBasicMaterial;
  boostHeadMat: THREE.MeshBasicMaterial;
}

/**
 * Builds the 3D Gravity Assist encounter visualization:
 * 1. Faint dashed direct-transfer baseline trajectory for immediate visual comparison
 * 2. Encounter body holographic marker + Sphere-of-Influence (SOI) capture rings & gravity-well glow
 * 3. Hyperbolic slingshot velocity deflection vector anchored at periapsis
 */
function buildGravityAssistEncounterGroup(
  assistPlan: GravityAssistManeuverGeometry,
  glowTexture: THREE.Texture | null
): BuiltGravityAssistParts {
  const group = new THREE.Group();
  group.name = `ghost-gravity-assist-${assistPlan.assistBody.id}`;

  // 1. Faint dashed direct-transfer baseline curve so the user sees how the flyby bends the path
  const directPts = assistPlan.directPoints;
  const directVerts = new Float32Array(directPts.length * 3);
  for (let i = 0; i < directPts.length; i++) {
    directVerts[i * 3] = directPts[i].x;
    directVerts[i * 3 + 1] = directPts[i].y;
    directVerts[i * 3 + 2] = directPts[i].z;
  }
  const directGeo = new THREE.BufferGeometry();
  directGeo.setAttribute('position', new THREE.BufferAttribute(directVerts, 3));
  const directLineMat = new THREE.LineDashedMaterial({
    color: COLOR_ASSIST_DIRECT_REF,
    transparent: true,
    opacity: 0.34,
    dashSize: 0.022,
    gapSize: 0.022,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const directLine = new THREE.Line(directGeo, directLineMat);
  directLine.computeLineDistances();
  directLine.renderOrder = 6;
  group.add(directLine);

  // 2. Encounter body holographic beacon + SOI capture boundary at flybyBodyPos
  const encounterGroup = new THREE.Group();
  encounterGroup.position.set(
    assistPlan.flybyBodyPos.x,
    assistPlan.flybyBodyPos.y,
    assistPlan.flybyBodyPos.z
  );
  group.add(encounterGroup);

  const bodyColor = new THREE.Color(assistPlan.assistBody.swatchColor || '#cbd5e1');
  const coreRadius = Math.max(0.011, assistPlan.soiRadiusNorm * 0.24);
  const coreGeo = new THREE.SphereGeometry(coreRadius, 14, 14);
  const coreMat = new THREE.MeshBasicMaterial({
    color: bodyColor,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.renderOrder = 9;
  encounterGroup.add(coreMesh);

  // Wireframe holographic shell around encounter body
  const shellGeo = new THREE.SphereGeometry(coreRadius * 1.38, 10, 8);
  const shellMat = new THREE.MeshBasicMaterial({
    color: COLOR_ASSIST_BOOST,
    wireframe: true,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  shellMesh.renderOrder = 9;
  encounterGroup.add(shellMesh);

  // Primary Sphere-of-Influence (SOI) capture ring
  const soiGeo = new THREE.BufferGeometry();
  soiGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(createLocalRingVerts(assistPlan.soiRadiusNorm, 40), 3)
  );
  const soiMat = new THREE.LineBasicMaterial({
    color: COLOR_ASSIST_GLOW,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const soiRing = new THREE.Line(soiGeo, soiMat);
  soiRing.renderOrder = 8;
  encounterGroup.add(soiRing);

  // Inner periapsis altitude reference ring
  const periDist = Math.hypot(
    assistPlan.periapsisPos.x - assistPlan.flybyBodyPos.x,
    assistPlan.periapsisPos.y - assistPlan.flybyBodyPos.y,
    assistPlan.periapsisPos.z - assistPlan.flybyBodyPos.z
  );
  const innerRingGeo = new THREE.BufferGeometry();
  innerRingGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      createLocalRingVerts(Math.max(coreRadius * 1.5, periDist), 32),
      3
    )
  );
  const innerRingMat = new THREE.LineDashedMaterial({
    color: COLOR_ASSIST_BOOST,
    transparent: true,
    opacity: 0.48,
    dashSize: 0.012,
    gapSize: 0.01,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const innerRing = new THREE.Line(innerRingGeo, innerRingMat);
  innerRing.computeLineDistances();
  innerRing.renderOrder = 8;
  encounterGroup.add(innerRing);

  // Subtle expanding gravity-well pulse ring
  const soiPulseGeo = new THREE.BufferGeometry();
  soiPulseGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(createLocalRingVerts(assistPlan.soiRadiusNorm * 1.08, 40), 3)
  );
  const soiPulseMat = new THREE.LineBasicMaterial({
    color: COLOR_ASSIST_BOOST,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const soiPulseRing = new THREE.Line(soiPulseGeo, soiPulseMat);
  soiPulseRing.renderOrder = 8;
  encounterGroup.add(soiPulseRing);

  // Soft gravitational well glow sprite
  const glowSpriteMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: COLOR_ASSIST_GLOW,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowSprite = new THREE.Sprite(glowSpriteMat);
  const glowScale = Math.max(0.095, assistPlan.soiRadiusNorm * 2.5);
  glowSprite.scale.set(glowScale, glowScale, 1);
  glowSprite.renderOrder = 7;
  encounterGroup.add(glowSprite);

  // Radial closest-approach strut connecting flyby body center -> periapsis point
  const strutGeo = new THREE.BufferGeometry();
  strutGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        assistPlan.flybyBodyPos.x,
        assistPlan.flybyBodyPos.y,
        assistPlan.flybyBodyPos.z,
        assistPlan.periapsisPos.x,
        assistPlan.periapsisPos.y,
        assistPlan.periapsisPos.z,
      ]),
      3
    )
  );
  const strutMat = new THREE.LineBasicMaterial({
    color: COLOR_ASSIST_PATH,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const strutLine = new THREE.Line(strutGeo, strutMat);
  strutLine.renderOrder = 9;
  group.add(strutLine);

  // 3. Hyperbolic gravitational deflection / slingshot boost arrow anchored at periapsis
  const boostGroup = new THREE.Group();
  boostGroup.position.set(
    assistPlan.periapsisPos.x,
    assistPlan.periapsisPos.y,
    assistPlan.periapsisPos.z
  );
  _thrustDirVec.set(assistPlan.boostDir.x, assistPlan.boostDir.y, assistPlan.boostDir.z);
  if (_thrustDirVec.lengthSq() > 1e-10) {
    _thrustDirVec.normalize();
    boostGroup.quaternion.setFromUnitVectors(_craftDefaultForward, _thrustDirVec);
  }
  const boostTotalLen = Math.max(0.058, Math.min(0.115, assistPlan.soiRadiusNorm * 1.45));
  const boostHeadLen = Math.min(0.024, boostTotalLen * 0.32);
  const boostShaftLen = Math.max(0.025, boostTotalLen - boostHeadLen);

  const boostShaftGeo = new THREE.CylinderGeometry(0.0022, 0.0036, boostShaftLen, 8, 1, false);
  const boostShaftMat = new THREE.MeshBasicMaterial({
    color: COLOR_ASSIST_BOOST,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const boostShaft = new THREE.Mesh(boostShaftGeo, boostShaftMat);
  boostShaft.position.y = boostShaftLen * 0.5;
  boostShaft.renderOrder = 10;
  boostGroup.add(boostShaft);

  const boostHeadGeo = new THREE.ConeGeometry(0.0086, boostHeadLen, 10, 1, false);
  const boostHeadMat = new THREE.MeshBasicMaterial({
    color: COLOR_ASSIST_PATH,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const boostHead = new THREE.Mesh(boostHeadGeo, boostHeadMat);
  boostHead.position.y = boostShaftLen + boostHeadLen * 0.5;
  boostHead.renderOrder = 10;
  boostGroup.add(boostHead);

  group.add(boostGroup);

  return {
    group,
    soiPulseRing,
    soiPulseMat,
    glowSprite,
    glowSpriteMat,
    directLineMat,
    boostShaftMat,
    boostHeadMat,
  };
}

/**
 * Builds crisp vertical projection struts from a 3D Halo orbit onto the orbital plane (y = 0)
 * so its out-of-plane vertical amplitude is immediately legible from any 3D angle.
 */
function buildHaloVerticalStruts(halo: LagrangePathCurve): THREE.LineSegments {
  const stride = 8;
  const coords: number[] = [];
  for (let i = 0; i < halo.points.length - 1; i += stride) {
    const p = halo.points[i];
    if (Math.abs(p.y) < 0.002) continue;
    coords.push(p.x, 0, p.z, p.x, p.y, p.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(coords), 3));
  const mat = new THREE.LineBasicMaterial({
    color: COLOR_HALO_ORBIT,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const segs = new THREE.LineSegments(geo, mat);
  segs.renderOrder = 5;
  return segs;
}

/**
 * Creates a small procedural soft radial glow texture if no shared glow texture is supplied.
 */
function createFallbackMarkerGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.52)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLocalDiamondVerts(radius: number): Float32Array {
  return new Float32Array([
    radius, 0, 0,
    0, 0, radius,
    -radius, 0, 0,
    0, 0, -radius,
    radius, 0, 0,
  ]);
}

function createLocalRingVerts(radius: number, segs: number): Float32Array {
  const verts = new Float32Array((segs + 1) * 3);
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * Math.PI * 2;
    verts[s * 3] = Math.cos(a) * radius;
    verts[s * 3 + 1] = 0;
    verts[s * 3 + 2] = Math.sin(a) * radius;
  }
  return verts;
}

/**
 * Builds pulsing 3D equilibrium markers at L1–L5 inside the normalized rotating frame:
 * - Unstable collinear saddles (L1–L3): amber diamond reticle + glowing core + expanding diamond echo + soft halo
 * - Stable Trojan wells (L4–L5): emerald concentric rings + glowing core + expanding circular echo + soft halo
 */
function buildPulsingEquilibriumMarkers(
  data: LagrangePathGeometryData,
  glowTexture: THREE.Texture | null
): {
  saddleGroup: THREE.Group;
  stableGroup: THREE.Group;
  markers: PulsingLagrangeMarker[];
} {
  const saddleGroup = new THREE.Group();
  const stableGroup = new THREE.Group();
  const markers: PulsingLagrangeMarker[] = [];

  const defs: ReadonlyArray<{
    id: 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
    pointIndex: number;
    stability: 'saddle' | 'stable';
    pt: Cr3bpPoint2D;
    color: number;
  }> = [
    { id: 'L1', pointIndex: 0, stability: 'saddle', pt: data.points.l1, color: COLOR_HALO_ORBIT },
    { id: 'L2', pointIndex: 1, stability: 'saddle', pt: data.points.l2, color: COLOR_HALO_ORBIT },
    { id: 'L3', pointIndex: 2, stability: 'saddle', pt: data.points.l3, color: COLOR_UNSTABLE_MANIFOLD },
    { id: 'L4', pointIndex: 3, stability: 'stable', pt: data.points.l4, color: COLOR_TADPOLE_LINE },
    { id: 'L5', pointIndex: 4, stability: 'stable', pt: data.points.l5, color: COLOR_TADPOLE_LINE },
  ];

  const ringSegs = 32;

  for (const def of defs) {
    const markerGroup = new THREE.Group();
    markerGroup.position.set(def.pt.x, 0.004, def.pt.z);

    // 1. Luminous center nucleus sphere
    const coreGeo = new THREE.SphereGeometry(0.0085, 10, 10);
    const coreMat = new THREE.MeshBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.renderOrder = 8;
    markerGroup.add(core);

    // 2. Primary geometric reticle (diamond for L1-L3, inner + outer rings for L4-L5)
    const primaryVerts =
      def.stability === 'saddle'
        ? createLocalDiamondVerts(0.023)
        : createLocalRingVerts(0.021, ringSegs);
    const reticleGeo = new THREE.BufferGeometry();
    reticleGeo.setAttribute('position', new THREE.BufferAttribute(primaryVerts, 3));
    const reticleMat = new THREE.LineBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const reticle = new THREE.Line(reticleGeo, reticleMat);
    reticle.renderOrder = 7;
    markerGroup.add(reticle);

    let outerRingMat: THREE.LineBasicMaterial | null = null;
    if (def.stability === 'stable') {
      const outerGeo = new THREE.BufferGeometry();
      outerGeo.setAttribute('position', new THREE.BufferAttribute(createLocalRingVerts(0.036, ringSegs), 3));
      outerRingMat = new THREE.LineBasicMaterial({
        color: def.color,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const outerRing = new THREE.Line(outerGeo, outerRingMat);
      outerRing.renderOrder = 7;
      markerGroup.add(outerRing);
    }

    // 3. Subtle expanding pulse echo ring for clear distinction against background stars
    const echoVerts =
      def.stability === 'saddle'
        ? createLocalDiamondVerts(0.025)
        : createLocalRingVerts(0.024, ringSegs);
    const echoGeo = new THREE.BufferGeometry();
    echoGeo.setAttribute('position', new THREE.BufferAttribute(echoVerts, 3));
    const echoMat = new THREE.LineBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const echoRing = new THREE.Line(echoGeo, echoMat);
    echoRing.renderOrder = 7;
    markerGroup.add(echoRing);

    // 4. Soft additive radial glow sprite halo
    const baseHaloScale = def.stability === 'stable' ? 0.115 : 0.105;
    const haloMat = new THREE.SpriteMaterial({
      map: glowTexture,
      color: def.color,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(baseHaloScale, baseHaloScale, 1);
    halo.renderOrder = 6;
    markerGroup.add(halo);

    if (def.stability === 'saddle') {
      saddleGroup.add(markerGroup);
    } else {
      stableGroup.add(markerGroup);
    }

    markers.push({
      id: def.id,
      pointIndex: def.pointIndex,
      stability: def.stability,
      group: markerGroup,
      core,
      reticle,
      reticleMat,
      outerRingMat,
      echoRing,
      echoMat,
      halo,
      haloMat,
      baseHaloScale,
      thresholdBoost: 0,
    });
  }

  return { saddleGroup, stableGroup, markers };
}

function samplePolylineAt(points: Cr3bpPoint3D[], t01: number, out: THREE.Vector3): void {
  const n = points.length;
  if (n === 0) {
    out.set(0, 0, 0);
    return;
  }
  if (n === 1) {
    out.set(points[0].x, points[0].y, points[0].z);
    return;
  }
  const f = (((t01 % 1) + 1) % 1) * (n - 1);
  const idx = Math.min(n - 2, Math.floor(f));
  const frac = f - idx;
  const p0 = points[idx];
  const p1 = points[idx + 1];
  out.set(
    p0.x + (p1.x - p0.x) * frac,
    p0.y + (p1.y - p0.y) * frac,
    p0.z + (p1.z - p0.z) * frac
  );
}

function disposeGroupContents(group: THREE.Group): void {
  group.traverse((child) => {
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Line ||
      child instanceof THREE.LineSegments ||
      child instanceof THREE.InstancedMesh
    ) {
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        m.dispose();
      }
    } else if (child instanceof THREE.Sprite) {
      child.material.dispose();
    }
  });
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

/**
 * Builds the toggleable 3D co-rotating Lagrange Point Path mission trajectory & stability regions
 * overlay. All normalized CR3BP curves and stability region meshes are generated once per active
 * Primary–Secondary pair and transformed each frame via a single zero-GC orthonormal basis matrix.
 */
export function buildLagrangePathOverlay(
  sharedGlowTexture?: THREE.Texture | null
): BuiltLagrangePathOverlay {
  const root = new THREE.Group();
  root.name = 'lagrange-point-path-overlay';
  root.visible = false;

  const ownsGlowTexture = !sharedGlowTexture;
  const glowTexture = sharedGlowTexture ?? createFallbackMarkerGlowTexture();

  // Sub-groups for clean mission-planner filtering (All / L1-L2 Transfer / L4-L5 Stable)
  const frameGroup = new THREE.Group();
  frameGroup.matrixAutoUpdate = false;
  root.add(frameGroup);

  const stableZonesGroup = new THREE.Group();
  const manifoldsGroup = new THREE.Group();
  const haloGroup = new THREE.Group();
  const unstableZonesGroup = new THREE.Group();
  const guidesGroup = new THREE.Group();
  const ghostManeuverGroup = new THREE.Group();
  const proximityAlertsGroup = new THREE.Group();
  proximityAlertsGroup.name = 'ghost-collision-proximity-alerts';
  root.add(proximityAlertsGroup);

  const proximityAlertRigs: PooledProximityAlertRig[] = Array.from(
    { length: MAX_GHOST_PROXIMITY_ALERTS },
    (_, idx) => {
      const rig = createPooledProximityAlertRig(idx, glowTexture);
      proximityAlertsGroup.add(rig.group);
      return rig;
    }
  );

  frameGroup.add(
    stableZonesGroup,
    unstableZonesGroup,
    manifoldsGroup,
    haloGroup,
    guidesGroup,
    ghostManeuverGroup
  );

  // Composite 3-part procedural Ghost Spacecraft Probe gliding along the hypothetical transfer path
  const ghostCraftGroup = new THREE.Group();
  ghostCraftGroup.visible = false;
  const craftHullMat = new THREE.MeshBasicMaterial({
    color: COLOR_GHOST_PATH,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const craftWingMat = new THREE.MeshBasicMaterial({
    color: COLOR_GHOST_GLOW,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const craftPlumeMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: COLOR_GHOST_GLOW,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  // Nose cone aligned along local +Y (setFromUnitVectors aligns +Y with velocity tangent)
  const craftHull = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.036, 6), craftHullMat);
  craftHull.renderOrder = 10;
  // Twin translucent solar-array wings extending along local X
  const craftWings = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.012), craftWingMat);
  craftWings.position.y = -0.004;
  craftWings.renderOrder = 10;
  // Soft ion thruster exhaust plume sprite trailing at -Y
  const craftPlume = new THREE.Sprite(craftPlumeMat);
  craftPlume.position.y = -0.022;
  craftPlume.scale.set(0.048, 0.048, 1);
  craftPlume.renderOrder = 9;
  ghostCraftGroup.add(craftHull, craftWings, craftPlume);
  frameGroup.add(ghostCraftGroup);

  // Reusable instanced directional tracer beads flowing along manifolds, Halo orbits, and Tadpole paths
  const MAX_TRACERS = 40;
  const beadGeo = new THREE.SphereGeometry(0.0115, 10, 10);
  const beadMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const tracerMesh = new THREE.InstancedMesh(beadGeo, beadMat, MAX_TRACERS);
  tracerMesh.frustumCulled = false;
  tracerMesh.renderOrder = 9;
  tracerMesh.count = 0;
  frameGroup.add(tracerMesh);

  const markerSnapshots: LagrangePathMarkerWorldSnapshot[] = [
    { id: 'L1', visible: false, position: new THREE.Vector3() },
    { id: 'L2', visible: false, position: new THREE.Vector3() },
    { id: 'L3', visible: false, position: new THREE.Vector3() },
    { id: 'L4', visible: false, position: new THREE.Vector3() },
    { id: 'L5', visible: false, position: new THREE.Vector3() },
  ];

  const GHOST_HIT_SAMPLES = 33;
  const ghostWorldPoints: THREE.Vector3[] = Array.from(
    { length: GHOST_HIT_SAMPLES },
    () => new THREE.Vector3()
  );
  const ghostSnapshot: GhostPathWorldSnapshot = {
    active: false,
    targetId: null,
    progress01: 0,
    sampleCount: 0,
    worldPoints: ghostWorldPoints,
    craftWorldPos: new THREE.Vector3(),
  };

  const thrustVectorSnapshot: GhostThrustVectorSnapshot = {
    active: false,
    targetId: null,
    originWorld: new THREE.Vector3(),
    tipWorld: new THREE.Vector3(),
    departureDeltaVKmS: 0,
    azimuthDeg: 0,
    pitchDeg: 0,
    orientationLabel: '',
    magnitudeTier: 'Low-Energy',
    accentHex: '#fbbf24',
    visualLengthNorm: 0,
  };

  const gravityAssistSnapshot: GhostGravityAssistSnapshot = {
    active: false,
    targetId: null,
    assistBodyName: '',
    assistRole: '',
    assistKind: 'moon',
    flybyWorld: new THREE.Vector3(),
    periapsisWorld: new THREE.Vector3(),
    deltaVSavedKmS: 0,
    deltaVSavedPct: 0,
    deflectionAngleDeg: 0,
    accentHex: '#34d399',
  };

  const proximitySnapshot: GhostPathProximitySnapshot = {
    active: false,
    bufferRadiusNorm: 0,
    bufferRadiusScene: 0,
    highestSeverity: null,
    alertCount: 0,
    alerts: [],
  };

  let cachedKey = '';
  let cachedMuVis = 0;
  let cachedGhostKey = '';
  let tracerTracks: TracerTrack[] = [];
  let pulsingMarkers: PulsingLagrangeMarker[] = [];
  let ghostPoints: Cr3bpPoint3D[] = [];
  let ghostTotalArcLen = 0.1;
  let ghostBufferRadiusNorm = 0.08;
  let ghostTravelLineMat: THREE.ShaderMaterial | null = null;
  let ghostShimmerTubeMat: THREE.ShaderMaterial | null = null;
  let ghostBufferEnvelopeMat: THREE.ShaderMaterial | null = null;
  let ghostBurnNodes: Array<{
    u: number;
    arcDist: number;
    baseOpacity: number;
    mat: THREE.MeshBasicMaterial;
  }> = [];
  let ghostTargetLockRing: THREE.Line | null = null;
  let ghostTargetLockMat: THREE.LineBasicMaterial | null = null;
  let ghostThrustSpec: DepartureThrustVectorSpec | null = null;
  let ghostThrustParts: BuiltThrustVectorParts | null = null;
  let ghostAssistPlan: GravityAssistManeuverGeometry | null = null;
  let ghostAssistTelemetry: GravityAssistTelemetry | null = null;
  let ghostAssistParts: BuiltGravityAssistParts | null = null;

  function rebuildGhostManeuver(
    muVis: number,
    targetId: LagrangeTargetId | null,
    departureRadiusNorm: number,
    departureDeltaVKmS: number,
    gravityAssistEnabled: boolean,
    gravityAssistTelemetry: GravityAssistTelemetry | null
  ): void {
    disposeGroupContents(ghostManeuverGroup);
    ghostPoints = [];
    ghostTotalArcLen = 0.1;
    ghostBufferRadiusNorm = 0.08;
    ghostTravelLineMat = null;
    ghostShimmerTubeMat = null;
    ghostBufferEnvelopeMat = null;
    ghostBurnNodes = [];
    ghostTargetLockRing = null;
    ghostTargetLockMat = null;
    ghostThrustSpec = null;
    ghostThrustParts = null;
    ghostAssistPlan = null;
    ghostAssistTelemetry = null;
    ghostAssistParts = null;

    if (!targetId) {
      ghostCraftGroup.visible = false;
      ghostSnapshot.active = false;
      ghostSnapshot.targetId = null;
      ghostSnapshot.sampleCount = 0;
      ghostSnapshot.progress01 = 0;
      thrustVectorSnapshot.active = false;
      thrustVectorSnapshot.targetId = null;
      gravityAssistSnapshot.active = false;
      gravityAssistSnapshot.targetId = null;
      proximitySnapshot.active = false;
      proximitySnapshot.alertCount = 0;
      proximitySnapshot.alerts = [];
      proximitySnapshot.highestSeverity = null;
      for (let i = 0; i < proximityAlertRigs.length; i++) {
        proximityAlertRigs[i].group.visible = false;
      }
      return;
    }

    const useAssist = Boolean(gravityAssistEnabled && gravityAssistTelemetry);
    const assistPlan =
      useAssist && gravityAssistTelemetry
        ? computeGravityAssistManeuverGeometry({
            muVisInput: muVis,
            targetId,
            assistBody: gravityAssistTelemetry.assistBody,
            departureRadiusNorm,
            segments: 96,
          })
        : null;
    const plan =
      assistPlan ?? computeGhostManeuverGeometry(muVis, targetId, departureRadiusNorm, 96);
    ghostPoints = plan.points;

    const pathPalette = useAssist
      ? { baseHex: COLOR_ASSIST_GLOW, dashHex: COLOR_ASSIST_PATH }
      : { baseHex: COLOR_GHOST_GLOW, dashHex: COLOR_GHOST_PATH };

    // Tint the gliding ghost spacecraft wings & ion exhaust to match active transfer mode
    craftWingMat.color.setHex(useAssist ? COLOR_ASSIST_GLOW : COLOR_GHOST_GLOW);
    craftPlumeMat.color.setHex(useAssist ? COLOR_ASSIST_BOOST : COLOR_GHOST_GLOW);

    let totalArcLen = 0;
    for (let i = 1; i < plan.points.length; i++) {
      const a = plan.points[i - 1];
      const b = plan.points[i];
      totalArcLen += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    }
    ghostTotalArcLen = Math.max(0.04, totalArcLen);
    ghostBufferRadiusNorm = computeGhostPathBufferRadiusNorm(targetId, muVis);
    const shimmerSpec = computeGhostPathShimmerSpec(ghostTotalArcLen, targetId);

    // 0. Translucent Fresnel safety buffer corridor envelope for automated collision proximity
    const bufferTube = buildGhostBufferEnvelopeTube(plan.points, ghostBufferRadiusNorm, 6);
    if (bufferTube) {
      ghostBufferEnvelopeMat = bufferTube.material;
      ghostManeuverGroup.add(bufferTube.mesh);
    }

    // 1. Slender holographic shimmer conduit with directional traveling light ripples & probe wake
    const shimmerTube = buildGhostShimmerTube(plan.points, shimmerSpec, 7, pathPalette);
    if (shimmerTube) {
      ghostShimmerTubeMat = shimmerTube.material;
      ghostManeuverGroup.add(shimmerTube.mesh);
    }

    // 2. Crisp animated dashed primary ghost trajectory path
    const travelLine = buildGhostTravelLine(plan.points, shimmerSpec, 8, pathPalette);
    ghostTravelLineMat = travelLine.material;
    ghostManeuverGroup.add(travelLine.line);

    // 2b. Optional Gravity Assist encounter SOI beacon, hyperbolic slingshot vector & direct baseline
    if (assistPlan && gravityAssistTelemetry) {
      ghostAssistPlan = assistPlan;
      ghostAssistTelemetry = gravityAssistTelemetry;
      const assistParts = buildGravityAssistEncounterGroup(assistPlan, glowTexture);
      ghostAssistParts = assistParts;
      ghostManeuverGroup.add(assistParts.group);
    }

    // 3. Burn waypoint nodes (Departure, Mid-Course / Flyby Periapsis, Insertion)
    for (const burn of plan.burns) {
      const isIns = burn.id === 'insertion';
      const isDep = burn.id === 'departure';
      const nodeColor = isIns
        ? COLOR_GHOST_INSERT
        : isDep
          ? pathPalette.baseHex
          : useAssist
            ? COLOR_ASSIST_BOOST
            : COLOR_GHOST_PATH;
      const nodeSize = isIns ? 0.014 : isDep ? 0.013 : useAssist ? 0.012 : 0.0085;
      const baseOpacity = isIns ? 0.88 : isDep ? 0.84 : useAssist ? 0.92 : 0.66;
      const nodeGeo = new THREE.OctahedronGeometry(nodeSize, 0);
      const nodeMat = new THREE.MeshBasicMaterial({
        color: nodeColor,
        wireframe: !isDep && !(useAssist && burn.id === 'midcourse'),
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const nodeMesh = new THREE.Mesh(nodeGeo, nodeMat);
      nodeMesh.position.set(burn.position.x, burn.position.y, burn.position.z);
      nodeMesh.renderOrder = 9;
      ghostManeuverGroup.add(nodeMesh);

      const nodeU = isDep
        ? 0.02
        : isIns
          ? 0.98
          : assistPlan && plan.points.length > 1
            ? assistPlan.flybyIndex / (plan.points.length - 1)
            : 0.5;
      ghostBurnNodes.push({
        u: nodeU,
        arcDist: nodeU * ghostTotalArcLen,
        baseOpacity,
        mat: nodeMat,
      });
    }

    // 4. Target-lock orbital reticle around the destination Lagrange insertion point
    const lockVerts = createLocalRingVerts(0.044, 36);
    const lockGeo = new THREE.BufferGeometry();
    lockGeo.setAttribute('position', new THREE.BufferAttribute(lockVerts, 3));
    const lockMat = new THREE.LineBasicMaterial({
      color: COLOR_GHOST_INSERT,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lockRing = new THREE.Line(lockGeo, lockMat);
    lockRing.position.set(plan.targetPoint.x, plan.targetPoint.y, plan.targetPoint.z);
    lockRing.renderOrder = 8;
    ghostManeuverGroup.add(lockRing);
    ghostTargetLockRing = lockRing;
    ghostTargetLockMat = lockMat;

    // 5. Directional departure thrust maneuver vector overlay at the starting body
    const thrustSpec = computeDepartureThrustVector({
      points: plan.points,
      targetId,
      departureDeltaVKmS,
    });
    ghostThrustSpec = thrustSpec;
    const thrustParts = buildDepartureThrustVectorGroup(thrustSpec, glowTexture);
    ghostThrustParts = thrustParts;
    ghostManeuverGroup.add(thrustParts.group);

    ghostCraftGroup.visible = ghostPoints.length >= 2;
  }

  function rebuildForConfig(muVis: number): void {
    disposeGroupContents(stableZonesGroup);
    disposeGroupContents(manifoldsGroup);
    disposeGroupContents(haloGroup);
    disposeGroupContents(unstableZonesGroup);
    disposeGroupContents(guidesGroup);
    tracerTracks = [];
    pulsingMarkers = [];

    const data = computeLagrangePathGeometry(muVis);

    // 1. Stable Region Polygons (L4/L5 Tadpole Basins & Horseshoe Zone)
    for (const poly of data.stableRegions) {
      const isBasin = poly.kind === 'stable-basin';
      const mesh = buildPlanarPolygonMesh(
        poly.outline,
        isBasin ? COLOR_STABLE_BASIN : COLOR_HORSESHOE_LINE,
        isBasin ? 0.145 : 0.042,
        isBasin ? -0.002 : -0.004,
        2
      );
      if (mesh) stableZonesGroup.add(mesh);
    }

    // 2. Tadpole Libration Curves & Horseshoe Co-Orbital Corridor
    for (const curve of data.tadpolePaths) {
      const isOuter = curve.id.includes('outer');
      const line = buildSolidOrDashedCurve(
        curve,
        COLOR_TADPOLE_LINE,
        isOuter ? 0.72 : 0.42,
        !isOuter,
        0.032,
        0.022,
        4
      );
      stableZonesGroup.add(line);

      if (isOuter && curve.points.length > 8) {
        for (let b = 0; b < 2; b++) {
          tracerTracks.push({
            points: curve.points,
            speed: 0.065,
            phaseOffset: b * 0.5,
            kind: 'tadpole',
            color: new THREE.Color(COLOR_TADPOLE_LINE),
          });
        }
      }
    }

    if (data.horseshoePath.points.length >= 4) {
      const horseshoeLine = buildSolidOrDashedCurve(
        data.horseshoePath,
        COLOR_HORSESHOE_LINE,
        0.34,
        true,
        0.048,
        0.034,
        3
      );
      stableZonesGroup.add(horseshoeLine);
    }

    // 3. Bound Capture Envelopes around M1 & M2
    for (const cap of data.captureBoundaries) {
      const capLine = buildSolidOrDashedCurve(
        cap,
        COLOR_CAPTURE_RING,
        cap.anchor === 'M2' ? 0.45 : 0.2,
        true,
        0.024,
        0.02,
        3
      );
      guidesGroup.add(capLine);
    }

    // 4. Unstable Saddle Zones (L1, L2, L3)
    for (const zone of data.unstableZones) {
      const isL3 = zone.anchor === 'L3';
      const mesh = buildPlanarPolygonMesh(
        zone.outline,
        COLOR_UNSTABLE_ZONE,
        isL3 ? 0.075 : 0.135,
        -0.001,
        3
      );
      if (mesh) unstableZonesGroup.add(mesh);

      // Crisp dashed saddle boundary contour
      const closed3D: Cr3bpPoint3D[] = zone.outline.map((p) => ({ x: p.x, y: 0.001, z: p.z }));
      if (closed3D.length > 0) closed3D.push({ ...closed3D[0] });
      const outlineLine = buildSolidOrDashedCurve(
        {
          id: `${zone.id}-outline`,
          label: zone.id,
          kind: 'unstable-manifold',
          anchor: zone.anchor,
          closed: true,
          points: closed3D,
        },
        COLOR_UNSTABLE_MANIFOLD,
        isL3 ? 0.36 : 0.56,
        true,
        0.02,
        0.016,
        4
      );
      unstableZonesGroup.add(outlineLine);
    }

    // 5. Invariant Manifolds: Stable Approach (W^s, Cyan) & Unstable Departure (W^u, Coral-Rose)
    for (const ws of data.stableManifolds) {
      const line = buildGradedCurveLine(ws, COLOR_STABLE_MANIFOLD, 0.84, true, 5);
      manifoldsGroup.add(line);
      if (ws.points.length > 6) {
        for (let b = 0; b < 2; b++) {
          tracerTracks.push({
            points: ws.points,
            speed: 0.16,
            phaseOffset: b * 0.5,
            kind: 'stable-manifold',
            color: new THREE.Color(COLOR_STABLE_MANIFOLD),
          });
        }
      }
    }

    for (const wu of data.unstableManifolds) {
      const line = buildGradedCurveLine(wu, COLOR_UNSTABLE_MANIFOLD, 0.78, false, 5);
      manifoldsGroup.add(line);
      if (wu.points.length > 6) {
        for (let b = 0; b < 2; b++) {
          tracerTracks.push({
            points: wu.points,
            speed: 0.15,
            phaseOffset: b * 0.5 + 0.25,
            kind: 'unstable-manifold',
            color: new THREE.Color(COLOR_UNSTABLE_MANIFOLD),
          });
        }
      }
    }

    // 6. 3D Out-of-Plane Halo Orbits at L1 & L2 + vertical projection struts
    for (const halo of data.haloOrbits) {
      const haloLine = buildSolidOrDashedCurve(halo, COLOR_HALO_ORBIT, 0.92, false, 0, 0, 6);
      haloGroup.add(haloLine);
      haloGroup.add(buildHaloVerticalStruts(halo));

      for (let b = 0; b < 2; b++) {
        tracerTracks.push({
          points: halo.points,
          speed: 0.32,
          phaseOffset: b * 0.5,
          kind: 'halo',
          color: new THREE.Color(COLOR_HALO_ORBIT),
        });
      }
    }

    // 7. Primary–Secondary Syzygy Axis & L1–L5 Equilibrium Reticles
    const syzygyVerts = new Float32Array([
      data.points.l3.x, 0.002, 0,
      0, 0.002, 0,
      data.points.l1.x, 0.002, 0,
      1, 0.002, 0,
      data.points.l2.x, 0.002, 0,
    ]);
    const syzygyGeo = new THREE.BufferGeometry();
    syzygyGeo.setAttribute('position', new THREE.BufferAttribute(syzygyVerts, 3));
    const syzygyLine = new THREE.Line(
      syzygyGeo,
      new THREE.LineDashedMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.34,
        dashSize: 0.035,
        gapSize: 0.025,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    syzygyLine.computeLineDistances();
    syzygyLine.renderOrder = 3;
    guidesGroup.add(syzygyLine);

    const { saddleGroup, stableGroup, markers } = buildPulsingEquilibriumMarkers(
      data,
      glowTexture
    );
    unstableZonesGroup.add(saddleGroup);
    stableZonesGroup.add(stableGroup);
    pulsingMarkers = markers;

    // Apply per-instance colors for directional mission tracer beads
    const activeCount = Math.min(MAX_TRACERS, tracerTracks.length);
    tracerMesh.count = activeCount;
    for (let i = 0; i < activeCount; i++) {
      tracerMesh.setColorAt(i, tracerTracks[i].color);
    }
    if (tracerMesh.instanceColor) {
      tracerMesh.instanceColor.needsUpdate = true;
    }
  }

  const update: BuiltLagrangePathOverlay['update'] = ({
    configKey,
    muPhys,
    visualHillRatio,
    planetPos,
    planetAheadPos,
    filterMode,
    elapsedSec,
    reducedMotion = false,
    selectedTargetId = null,
    hoveredMarkerId = null,
    hoveredGhostPath = false,
    planetVisualRadiusNorm = 0.032,
    departureDeltaVKmS,
    gravityAssistEnabled = false,
    gravityAssistTelemetry = null,
    proximityCandidates,
    excludeBodyId = null,
    separationAU = 1.0,
    activeThresholdPenetrations,
    crossingGlowIntensity = 1.0,
    dt = 0.016,
  }) => {
    const rScene = Math.hypot(planetPos.x, planetPos.y, planetPos.z);
    if (rScene < 0.25) {
      root.visible = false;
      ghostSnapshot.active = false;
      ghostSnapshot.sampleCount = 0;
      thrustVectorSnapshot.active = false;
      thrustVectorSnapshot.targetId = null;
      gravityAssistSnapshot.active = false;
      gravityAssistSnapshot.targetId = null;
      proximitySnapshot.active = false;
      proximitySnapshot.alertCount = 0;
      proximitySnapshot.alerts = [];
      proximitySnapshot.highestSeverity = null;
      for (let i = 0; i < proximityAlertRigs.length; i++) {
        proximityAlertRigs[i].group.visible = false;
      }
      for (let i = 0; i < markerSnapshots.length; i++) {
        markerSnapshots[i].visible = false;
      }
      return;
    }

    const muVis = computeVisualMassRatio(muPhys, visualHillRatio);
    const configChanged = configKey !== cachedKey || Math.abs(muVis - cachedMuVis) > 0.0025;
    if (configChanged) {
      cachedKey = configKey;
      cachedMuVis = muVis;
      rebuildForConfig(muVis);
    }

    const depNorm = Math.max(0.028, planetVisualRadiusNorm * 1.45);
    const fallbackDv =
      selectedTargetId === 'L1'
        ? 0.085
        : selectedTargetId === 'L2'
          ? 0.095
          : selectedTargetId === 'L4' || selectedTargetId === 'L5'
            ? 0.78
            : 1.65;
    const effDepartureDv =
      departureDeltaVKmS !== undefined && Number.isFinite(departureDeltaVKmS) && departureDeltaVKmS > 0
        ? departureDeltaVKmS
        : fallbackDv;
    const assistKey =
      gravityAssistEnabled && gravityAssistTelemetry
        ? `ga:${gravityAssistTelemetry.assistBody.id}`
        : 'direct';
    const ghostKey = `${cachedKey}:${selectedTargetId ?? 'none'}:${depNorm.toFixed(3)}:${effDepartureDv.toFixed(2)}:${assistKey}`;
    if (configChanged || ghostKey !== cachedGhostKey) {
      cachedGhostKey = ghostKey;
      rebuildGhostManeuver(
        muVis,
        selectedTargetId,
        depNorm,
        effDepartureDv,
        gravityAssistEnabled,
        gravityAssistTelemetry
      );
    }

    // Build orthonormal co-rotating basis: X = radial u (M1 -> M2), Y = orbital normal n, Z = prograde tangent t
    _uVec.set(planetPos.x, planetPos.y, planetPos.z).divideScalar(rScene);
    _aheadVec.set(planetAheadPos.x, planetAheadPos.y, planetAheadPos.z);
    _nVec.copy(_uVec).cross(_aheadVec);
    if (_nVec.lengthSq() < 1e-8) {
      _nVec.set(0, 1, 0);
    } else {
      _nVec.normalize();
    }
    _tVec.copy(_nVec).cross(_uVec).normalize();

    // Scale basis vectors uniformly by instantaneous Primary-Secondary separation rScene
    _basisMat.makeBasis(
      _uVec.multiplyScalar(rScene),
      _nVec.multiplyScalar(rScene),
      _tVec.multiplyScalar(rScene)
    );
    frameGroup.matrix.copy(_basisMat);
    frameGroup.matrixWorldNeedsUpdate = true;

    // Apply mission-planning filter visibility cleanly without rebuilding buffers
    const showStable = filterMode === 'all' || filterMode === 'stable-zones';
    const showManifolds = filterMode === 'all' || filterMode === 'manifolds';
    stableZonesGroup.visible = showStable;
    manifoldsGroup.visible = showManifolds;
    haloGroup.visible = showManifolds;
    unstableZonesGroup.visible = showManifolds;
    guidesGroup.visible = true;

    // Animate directional mission tracer beads along visible paths
    const count = Math.min(MAX_TRACERS, tracerTracks.length);
    for (let i = 0; i < count; i++) {
      const tr = tracerTracks[i];
      const beadVisible =
        tr.kind === 'tadpole' ? showStable : showManifolds;

      if (!beadVisible) {
        _beadScale.set(0, 0, 0);
        _beadMat.compose(_beadPos.set(0, 0, 0), _beadQuat, _beadScale);
        tracerMesh.setMatrixAt(i, _beadMat);
        continue;
      }

      const t = (elapsedSec * tr.speed + tr.phaseOffset) % 1;
      samplePolylineAt(tr.points, t, _beadPos);
      // Smooth fade-in/out scale envelope at ends of open manifold branches
      const isOpen = tr.kind === 'stable-manifold' || tr.kind === 'unstable-manifold';
      const edgeScale = isOpen ? Math.sin(t * Math.PI) : 1.0;
      const s = Math.max(0.001, (tr.kind === 'halo' ? 1.15 : 0.95) * edgeScale);
      _beadScale.set(s, s, s);
      _beadMat.compose(_beadPos, _beadQuat, _beadScale);
      tracerMesh.setMatrixAt(i, _beadMat);
    }
    if (count > 0) {
      tracerMesh.instanceMatrix.needsUpdate = true;
    }

    // Subtle pulsing animation + hover highlight + smooth threshold-crossing bloom + world position snapshot
    const clampedCrossingGlow = Math.max(
      0.25,
      Math.min(2.25, Number.isFinite(crossingGlowIntensity) ? crossingGlowIntensity : 1.0)
    );
    const glowScaleFactor = 0.6 + 0.4 * clampedCrossingGlow;
    const glowOpacityFactor = Math.pow(clampedCrossingGlow, 0.78);

    for (let i = 0; i < pulsingMarkers.length; i++) {
      const m = pulsingMarkers[i];
      const isHovered = hoveredMarkerId === m.id;
      const targetPen = activeThresholdPenetrations?.[m.id] ?? 0;
      const targetBoost = targetPen > 0 ? 0.32 + 0.68 * targetPen : 0;
      m.thresholdBoost = reducedMotion
        ? targetBoost
        : dampScalar(m.thresholdBoost, targetBoost, 6.8, dt);

      const pulse = computeLagrangeMarkerPulse(
        elapsedSec,
        m.pointIndex,
        m.stability,
        reducedMotion
      );
      let crossWave = 0.5;
      if (m.thresholdBoost > 0.008 && !reducedMotion) {
        const cw1 = 0.5 - 0.5 * Math.cos(elapsedSec * 3.4 + m.pointIndex * 1.1);
        const cw2 = 0.5 - 0.5 * Math.cos(elapsedSec * 3.4 * 0.6180339 + m.pointIndex * 1.7 + 0.8);
        crossWave = cw1 * 0.68 + cw2 * 0.32;
      }
      const crossBoost = m.thresholdBoost * (0.76 + 0.24 * crossWave);
      const crossGlowBoost = crossBoost * glowOpacityFactor;
      const crossScaleBoost = crossBoost * glowScaleFactor;
      const hoverScaleBoost = (isHovered ? 1.32 : 1.0) * (1 + 0.36 * crossScaleBoost);

      m.core.scale.setScalar(
        pulse.coreScale * (isHovered ? 1.35 : 1.0) * (1 + 0.42 * crossScaleBoost)
      );
      m.reticle.scale.setScalar(pulse.reticleScale * hoverScaleBoost);
      m.reticleMat.opacity = Math.min(
        1.0,
        (isHovered ? 1.0 : pulse.reticleOpacity) + 0.28 * crossGlowBoost
      );
      if (m.outerRingMat) {
        m.outerRingMat.opacity = Math.min(
          0.99,
          (isHovered ? 0.92 : 0.32 + (pulse.reticleOpacity - 0.72) * 0.85) +
            0.44 * crossGlowBoost
        );
      }
      m.echoRing.scale.setScalar(
        pulse.echoScale * (isHovered ? 1.18 : 1.0) * (1 + 0.48 * crossScaleBoost)
      );
      m.echoMat.opacity = Math.min(
        0.95,
        (isHovered ? Math.min(0.65, pulse.echoOpacity + 0.24) : pulse.echoOpacity) +
          0.44 * crossGlowBoost
      );
      const haloS =
        m.baseHaloScale *
        pulse.haloScale *
        (isHovered ? 1.45 : 1.0) *
        (1 + 0.68 * crossScaleBoost);
      m.halo.scale.set(haloS, haloS, 1);
      m.haloMat.opacity = Math.min(
        0.98,
        (isHovered ? Math.min(0.85, pulse.haloOpacity + 0.32) : pulse.haloOpacity) +
          0.48 * crossGlowBoost
      );

      const snap = markerSnapshots[m.pointIndex];
      if (snap) {
        snap.visible = m.stability === 'stable' ? showStable : showManifolds;
        snap.position.copy(m.group.position).applyMatrix4(frameGroup.matrix);
      }
    }

    // Animate hypothetical ghost spacecraft probe & destination lock ring along the ghost maneuver path
    if (selectedTargetId && ghostPoints.length >= 2) {
      ghostManeuverGroup.visible = true;
      ghostCraftGroup.visible = true;

      // Smooth cruise cycle (~6.4s for L1/L2, ~9.2s for L3/L4/L5) or steady mid-arc under reduced motion
      const isLongArc = selectedTargetId === 'L3' || selectedTargetId === 'L4' || selectedTargetId === 'L5';
      const cycleSec = isLongArc ? 9.2 : 6.4;
      const rawPhase = reducedMotion ? 0.52 : ((elapsedSec / cycleSec) % 1 + 1) % 1;
      // Smooth ease-in-out cruise profile (accelerates after departure burn, decelerates into insertion burn)
      const u = rawPhase * rawPhase * (3 - 2 * rawPhase);
      samplePolylineAt(ghostPoints, u, _craftPos);
      samplePolylineAt(ghostPoints, Math.min(0.999, u + 0.015), _craftNext);
      _craftDir.copy(_craftNext).sub(_craftPos);
      if (_craftDir.lengthSq() > 1e-10) {
        _craftDir.normalize();
        ghostCraftGroup.quaternion.setFromUnitVectors(_craftDefaultForward, _craftDir);
      }
      ghostCraftGroup.position.copy(_craftPos);

      // Gentle holographic fade-in at departure & fade-out right at insertion wrap
      const edgeFade = reducedMotion
        ? 1.0
        : Math.min(1, rawPhase / 0.08) * Math.min(1, (1 - rawPhase) / 0.1);
      craftHullMat.opacity = (hoveredGhostPath ? 1.0 : 0.92) * edgeFade;
      craftWingMat.opacity = (hoveredGhostPath ? 0.88 : 0.66) * edgeFade;
      craftPlumeMat.opacity =
        ((hoveredGhostPath ? 0.68 : 0.48) + 0.18 * Math.sin(elapsedSec * 9.0)) * edgeFade;

      const hoverFloat = hoveredGhostPath ? 1.0 : 0.0;
      const reducedFloat = reducedMotion ? 1.0 : 0.0;

      if (ghostTravelLineMat) {
        ghostTravelLineMat.uniforms.uTime.value = elapsedSec;
        ghostTravelLineMat.uniforms.uProbeU.value = u;
        ghostTravelLineMat.uniforms.uHover.value = hoverFloat;
        ghostTravelLineMat.uniforms.uReducedMotion.value = reducedFloat;
      }
      if (ghostShimmerTubeMat) {
        ghostShimmerTubeMat.uniforms.uTime.value = elapsedSec;
        ghostShimmerTubeMat.uniforms.uProbeU.value = u;
        ghostShimmerTubeMat.uniforms.uHover.value = hoverFloat;
        ghostShimmerTubeMat.uniforms.uReducedMotion.value = reducedFloat;
      }

      for (let b = 0; b < ghostBurnNodes.length; b++) {
        const bn = ghostBurnNodes[b];
        const sample = evaluateGhostPathShimmer({
          progress01: bn.u,
          arcDistNorm: bn.arcDist,
          totalArcLenNorm: ghostTotalArcLen,
          targetId: selectedTargetId,
          elapsedSec,
          probeProgress01: u,
          reducedMotion,
          hovered: hoveredGhostPath,
        });
        bn.mat.opacity = Math.min(
          1.0,
          bn.baseOpacity + 0.14 * sample.shimmerPulse + 0.16 * sample.probeWake
        );
      }

      if (ghostTargetLockRing && ghostTargetLockMat) {
        const lockBreath = reducedMotion
          ? hoveredGhostPath
            ? 1.15
            : 1.0
          : (hoveredGhostPath ? 1.16 : 1.0) + 0.12 * Math.sin(elapsedSec * 3.1);
        ghostTargetLockRing.scale.setScalar(lockBreath);
        ghostTargetLockMat.opacity = hoveredGhostPath
          ? 0.98
          : reducedMotion
            ? 0.76
            : 0.58 + 0.28 * (0.5 + 0.5 * Math.sin(elapsedSec * 3.1));
      }

      if (ghostThrustParts && ghostThrustSpec) {
        // Animate subtle thrust impulse collar gliding along the vector toward the arrowhead
        const pulsePhase = reducedMotion ? 0.52 : ((elapsedSec * 0.85) % 1 + 1) % 1;
        ghostThrustParts.pulseRing.position.y =
          ghostThrustParts.shaftLen * (0.08 + 0.86 * pulsePhase);
        const collarScale = 0.86 + 0.32 * Math.sin(pulsePhase * Math.PI);
        ghostThrustParts.pulseRing.scale.set(collarScale, 1, collarScale);
        ghostThrustParts.pulseRingMat.opacity = reducedMotion
          ? hoveredGhostPath
            ? 0.82
            : 0.56
          : Math.sin(pulsePhase * Math.PI) * (hoveredGhostPath ? 0.96 : 0.78);

        ghostThrustParts.shaftMat.opacity = hoveredGhostPath ? 1.0 : 0.86;
        ghostThrustParts.headMat.opacity = hoveredGhostPath ? 1.0 : 0.94;
        ghostThrustParts.ticksMat.opacity = hoveredGhostPath ? 0.92 : 0.68;
        ghostThrustParts.arcMat.opacity = hoveredGhostPath ? 0.84 : 0.58;

        const ignBreath = reducedMotion ? 0 : 0.14 * Math.sin(elapsedSec * 3.8);
        const ignScale = (hoveredGhostPath ? 0.078 : 0.062) * (1 + ignBreath);
        ghostThrustParts.ignitionGlow.scale.set(ignScale, ignScale, 1);
        ghostThrustParts.ignitionGlowMat.opacity =
          (hoveredGhostPath ? 0.74 : 0.52) + (reducedMotion ? 0 : 0.12 * Math.sin(elapsedSec * 3.8));

        // Update zero-GC world-space thrust vector snapshot for projected HUD label
        thrustVectorSnapshot.active = true;
        thrustVectorSnapshot.targetId = selectedTargetId;
        thrustVectorSnapshot.originWorld
          .set(ghostThrustSpec.origin.x, ghostThrustSpec.origin.y, ghostThrustSpec.origin.z)
          .applyMatrix4(frameGroup.matrix);
        thrustVectorSnapshot.tipWorld
          .set(ghostThrustSpec.tip.x, ghostThrustSpec.tip.y, ghostThrustSpec.tip.z)
          .applyMatrix4(frameGroup.matrix);
        thrustVectorSnapshot.departureDeltaVKmS = ghostThrustSpec.departureDeltaVKmS;
        thrustVectorSnapshot.azimuthDeg = ghostThrustSpec.azimuthDeg;
        thrustVectorSnapshot.pitchDeg = ghostThrustSpec.pitchDeg;
        thrustVectorSnapshot.orientationLabel = ghostThrustSpec.orientationLabel;
        thrustVectorSnapshot.magnitudeTier = ghostThrustSpec.magnitudeTier;
        thrustVectorSnapshot.accentHex = ghostThrustSpec.accentHex;
        thrustVectorSnapshot.visualLengthNorm = ghostThrustSpec.visualLengthNorm;
      } else {
        thrustVectorSnapshot.active = false;
        thrustVectorSnapshot.targetId = null;
      }

      if (ghostAssistParts && ghostAssistPlan && ghostAssistTelemetry) {
        const soiPhase = reducedMotion ? 0.38 : ((elapsedSec * 0.55) % 1 + 1) % 1;
        const soiScale = 1.0 + 0.45 * soiPhase;
        ghostAssistParts.soiPulseRing.scale.set(soiScale, 1, soiScale);
        ghostAssistParts.soiPulseMat.opacity = reducedMotion
          ? hoveredGhostPath
            ? 0.5
            : 0.32
          : (1 - soiPhase) * (hoveredGhostPath ? 0.62 : 0.42);
        ghostAssistParts.glowSpriteMat.opacity =
          (hoveredGhostPath ? 0.58 : 0.38) +
          (reducedMotion ? 0 : 0.1 * Math.sin(elapsedSec * 2.8));
        ghostAssistParts.directLineMat.opacity = hoveredGhostPath ? 0.52 : 0.32;
        ghostAssistParts.boostShaftMat.opacity = hoveredGhostPath ? 1.0 : 0.86;
        ghostAssistParts.boostHeadMat.opacity = hoveredGhostPath ? 1.0 : 0.94;

        // Zero-GC world-space gravity-assist flyby snapshot for projected HUD badge
        gravityAssistSnapshot.active = true;
        gravityAssistSnapshot.targetId = selectedTargetId;
        gravityAssistSnapshot.assistBodyName = ghostAssistPlan.assistBody.name;
        gravityAssistSnapshot.assistRole = ghostAssistPlan.assistBody.assistRole;
        gravityAssistSnapshot.assistKind = ghostAssistPlan.assistBody.kind;
        gravityAssistSnapshot.flybyWorld
          .set(
            ghostAssistPlan.flybyBodyPos.x,
            ghostAssistPlan.flybyBodyPos.y,
            ghostAssistPlan.flybyBodyPos.z
          )
          .applyMatrix4(frameGroup.matrix);
        gravityAssistSnapshot.periapsisWorld
          .set(
            ghostAssistPlan.periapsisPos.x,
            ghostAssistPlan.periapsisPos.y,
            ghostAssistPlan.periapsisPos.z
          )
          .applyMatrix4(frameGroup.matrix);
        gravityAssistSnapshot.deltaVSavedKmS = ghostAssistTelemetry.deltaVSavedKmS;
        gravityAssistSnapshot.deltaVSavedPct = ghostAssistTelemetry.deltaVSavedPct;
        gravityAssistSnapshot.deflectionAngleDeg = ghostAssistTelemetry.deflectionAngleDeg;
        gravityAssistSnapshot.accentHex = '#34d399';
      } else {
        gravityAssistSnapshot.active = false;
        gravityAssistSnapshot.targetId = null;
      }

      // Populate zero-GC world-space curve samples for screen-space hover & automated buffer proximity scan
      ghostSnapshot.active = true;
      ghostSnapshot.targetId = selectedTargetId;
      ghostSnapshot.progress01 = u;
      ghostSnapshot.sampleCount = GHOST_HIT_SAMPLES;
      ghostSnapshot.craftWorldPos.copy(_craftPos).applyMatrix4(frameGroup.matrix);
      const lastIdx = ghostPoints.length - 1;
      for (let i = 0; i < GHOST_HIT_SAMPLES; i++) {
        const pt = ghostPoints[Math.round((i / (GHOST_HIT_SAMPLES - 1)) * lastIdx)];
        ghostWorldPoints[i].set(pt.x, pt.y, pt.z).applyMatrix4(frameGroup.matrix);
      }

      // Automated Collision Proximity scan against the ghost path's 3D safety buffer zone
      const bufferEval = evaluateGhostPathBufferProximity({
        pathWorldPoints: ghostWorldPoints,
        sampleCount: GHOST_HIT_SAMPLES,
        candidates: proximityCandidates ?? [],
        excludeBodyId,
        bufferRadiusNorm: ghostBufferRadiusNorm,
        rScene,
        separationAU,
      });

      proximitySnapshot.active = true;
      proximitySnapshot.bufferRadiusNorm = bufferEval.bufferRadiusNorm;
      proximitySnapshot.bufferRadiusScene = bufferEval.bufferRadiusScene;
      proximitySnapshot.highestSeverity = bufferEval.highestSeverity;
      proximitySnapshot.alertCount = bufferEval.alerts.length;
      proximitySnapshot.alerts = bufferEval.alerts;

      if (ghostBufferEnvelopeMat) {
        const alertLevel =
          bufferEval.highestSeverity === 'critical'
            ? 1.0
            : bufferEval.highestSeverity === 'caution'
              ? 0.68
              : bufferEval.highestSeverity === 'advisory'
                ? 0.36
                : 0.0;
        const alertColorHex =
          bufferEval.highestSeverity === 'critical'
            ? COLOR_BUFFER_CRITICAL
            : bufferEval.highestSeverity === 'caution'
              ? COLOR_BUFFER_CAUTION
              : COLOR_BUFFER_WATCH;
        ghostBufferEnvelopeMat.uniforms.uTime.value = elapsedSec;
        ghostBufferEnvelopeMat.uniforms.uAlertLevel.value = alertLevel;
        ghostBufferEnvelopeMat.uniforms.uHover.value = hoverFloat;
        ghostBufferEnvelopeMat.uniforms.uReducedMotion.value = reducedFloat;
        (ghostBufferEnvelopeMat.uniforms.uColorAlert.value as THREE.Color).setHex(alertColorHex);
      }

      // Update pooled 3D intruding-body hazard highlight rigs in world space (zero GC)
      const activeAlerts = Math.min(proximityAlertRigs.length, bufferEval.alerts.length);
      for (let i = 0; i < proximityAlertRigs.length; i++) {
        const rig = proximityAlertRigs[i];
        if (i >= activeAlerts) {
          rig.group.visible = false;
          continue;
        }
        const alert = bufferEval.alerts[i];
        rig.group.visible = true;

        const severityHex =
          alert.severity === 'critical'
            ? COLOR_BUFFER_CRITICAL
            : alert.severity === 'caution'
              ? COLOR_BUFFER_CAUTION
              : COLOR_BUFFER_WATCH;
        _proxColor.setHex(severityHex);

        rig.bodyRig.position.set(alert.bodyPos.x, alert.bodyPos.y, alert.bodyPos.z);
        const bodyScale = Math.max(0.18, alert.visualRadius);
        rig.bodyRig.scale.setScalar(bodyScale);

        const spinRate = alert.severity === 'critical' ? 1.55 : 0.95;
        rig.eqRing.rotation.y = reducedMotion ? 0 : elapsedSec * spinRate;
        rig.tiltRing.rotation.z = reducedMotion ? 0.45 : -elapsedSec * spinRate * 0.72;
        rig.shellMesh.rotation.y = reducedMotion ? 0 : elapsedSec * 0.45;

        const echoPhase = reducedMotion ? 0.35 : ((elapsedSec * (alert.severity === 'critical' ? 1.05 : 0.65) + i * 0.27) % 1 + 1) % 1;
        const echoScale = 1.0 + 0.52 * echoPhase;
        rig.pulseRing.scale.setScalar(echoScale);

        rig.eqRingMat.color.copy(_proxColor);
        rig.eqRingMat.opacity = 0.72 + 0.24 * alert.intrusion01;
        rig.tiltRingMat.color.copy(_proxColor);
        rig.tiltRingMat.opacity = 0.48 + 0.28 * alert.intrusion01;
        rig.pulseRingMat.color.copy(_proxColor);
        rig.pulseRingMat.opacity = reducedMotion
          ? 0.38
          : (1 - echoPhase) * (0.45 + 0.35 * alert.intrusion01);
        rig.shellMat.color.copy(_proxColor);
        rig.shellMat.opacity = 0.18 + 0.22 * alert.intrusion01;
        rig.haloMat.color.copy(_proxColor);
        rig.haloMat.opacity = 0.34 + 0.32 * alert.intrusion01;

        const connAttr = rig.connectorLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        connAttr.setXYZ(0, alert.bodyPos.x, alert.bodyPos.y, alert.bodyPos.z);
        connAttr.setXYZ(
          1,
          alert.closestPathPoint.x,
          alert.closestPathPoint.y,
          alert.closestPathPoint.z
        );
        connAttr.needsUpdate = true;
        rig.connectorMat.color.copy(_proxColor);
        rig.connectorMat.opacity = 0.68 + 0.28 * alert.intrusion01;

        rig.interceptMarker.position.set(
          alert.closestPathPoint.x,
          alert.closestPathPoint.y,
          alert.closestPathPoint.z
        );
        const markerSize = Math.max(0.1, Math.min(0.42, rScene * 0.012));
        rig.interceptMarker.scale.setScalar(markerSize);
        rig.interceptMarker.rotation.y = reducedMotion ? 0 : elapsedSec * 2.1;
        rig.interceptMat.color.copy(_proxColor);
        rig.interceptMat.opacity = 0.88;
      }
    } else {
      ghostManeuverGroup.visible = false;
      ghostCraftGroup.visible = false;
      ghostSnapshot.active = false;
      ghostSnapshot.targetId = null;
      ghostSnapshot.sampleCount = 0;
      ghostSnapshot.progress01 = 0;
      thrustVectorSnapshot.active = false;
      thrustVectorSnapshot.targetId = null;
      gravityAssistSnapshot.active = false;
      gravityAssistSnapshot.targetId = null;
      proximitySnapshot.active = false;
      proximitySnapshot.alertCount = 0;
      proximitySnapshot.alerts = [];
      proximitySnapshot.highestSeverity = null;
      for (let i = 0; i < proximityAlertRigs.length; i++) {
        proximityAlertRigs[i].group.visible = false;
      }
    }
  };

  const dispose = () => {
    disposeGroupContents(stableZonesGroup);
    disposeGroupContents(manifoldsGroup);
    disposeGroupContents(haloGroup);
    disposeGroupContents(unstableZonesGroup);
    disposeGroupContents(guidesGroup);
    disposeGroupContents(ghostManeuverGroup);
    disposeGroupContents(proximityAlertsGroup);
    craftHull.geometry.dispose();
    craftWings.geometry.dispose();
    craftHullMat.dispose();
    craftWingMat.dispose();
    craftPlumeMat.dispose();
    beadGeo.dispose();
    beadMat.dispose();
    if (ownsGlowTexture && glowTexture) {
      glowTexture.dispose();
    }
  };

  return {
    root,
    markerSnapshots,
    ghostSnapshot,
    thrustVectorSnapshot,
    gravityAssistSnapshot,
    proximitySnapshot,
    update,
    dispose,
  };
}
