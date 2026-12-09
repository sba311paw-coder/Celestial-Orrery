import * as THREE from 'three';
import {
  clampLagrangeGlowIntensity,
  computeLagrangeThresholdCrossingPulse,
  computeThresholdExitProgress,
  DEFAULT_LAGRANGE_GLOW_INTENSITY,
  LagrangeThresholdEntryEvent,
  LagrangeThresholdPhase,
} from '../data/lagrangeNotifications';
import { dampScalar } from '../data/velocityVectors';

const MAX_THRESHOLD_CROSSING_RIGS = 6;
const TETHER_SEGMENTS = 24;

// ============================================================================
// Custom GLSL Shaders: C-infinity Smooth Potential Threshold Ripples & Tethers
// ============================================================================

const THRESHOLD_DISC_VERTEX = /* glsl */ `
  varying vec2 vLocalUv;
  void main() {
    vLocalUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const THRESHOLD_DISC_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPenetration;
  uniform float uCaptured;
  uniform float uReducedMotion;
  uniform float uGlowIntensity;
  uniform vec3 uAccentColor;
  uniform vec3 uEntityColor;

  varying vec2 vLocalUv;

  const float TAU = 6.28318530718;

  void main() {
    float r = length(vLocalUv);
    if (r > 1.0) discard;

    float angle = atan(vLocalUv.y, vLocalUv.x);
    float glow = clamp(uGlowIntensity, 0.25, 2.25);
    float glowSoft = clamp((glow - 0.25) / 2.0, 0.0, 1.0);

    // Smooth dual-harmonic expanding equipotential waves (eased radial warp + zero fract seam)
    float rEased = pow(r, 0.88);
    float speed = 0.56 + 0.48 * uPenetration + 0.22 * uCaptured;
    float waveTheta1 = TAU * (rEased * 2.15 - uTime * speed);
    float wave1 = exp(-4.4 * (1.0 - cos(waveTheta1)));

    float waveTheta2 = TAU * (rEased * 3.45 - uTime * speed * 1.38 + 0.35);
    float wave2 = exp(-5.6 * (1.0 - cos(waveTheta2)));

    float radialMask = smoothstep(0.05, 0.20, r) * (1.0 - smoothstep(0.74, 1.0, r));
    float dynamicWaves = (wave1 * 0.72 + wave2 * 0.36) * radialMask;
    float staticWaves = (exp(-pow((r - 0.42) * 8.5, 2.0)) * 0.55 + exp(-pow((r - 0.72) * 9.5, 2.0)) * 0.42) * radialMask;
    float waves = mix(dynamicWaves, staticWaves, uReducedMotion);

    // Crisp outer threshold boundary ring with soft glow aura & calibrated rotating ticks
    float outerRing = exp(-pow((r - 0.88) / 0.028, 2.0));
    float outerHalo = exp(-pow((r - 0.88) / mix(0.065, 0.11, glowSoft), 2.0)) * 0.32 * glow;
    float rotAngle = angle + mix(uTime * 0.40, 0.0, uReducedMotion);
    float tickDash = 0.58 + 0.42 * smoothstep(-0.15, 0.25, cos(rotAngle * 12.0));
    float boundaryGlow = (outerRing * tickDash + outerHalo * 0.65) * (0.72 + 0.28 * uPenetration);

    // Soft central equilibrium bloom expanding gently with custom glow intensity
    float coreFalloff = mix(15.0, 8.5, glowSoft);
    float coreGlow = exp(-r * r * coreFalloff) * (0.38 + 0.34 * uCaptured) * (0.65 + 0.48 * glow);

    // Dual-harmonic organic breathing (golden-ratio detuned)
    float b1 = 0.5 - 0.5 * cos(uTime * (2.1 + 1.05 * uPenetration));
    float b2 = 0.5 - 0.5 * cos(uTime * (2.1 + 1.05 * uPenetration) * 0.6180339 + 1.05);
    float breath = mix(0.84 + 0.22 * (b1 * 0.68 + b2 * 0.32), 0.96, uReducedMotion);

    vec3 col = mix(uAccentColor, uEntityColor, clamp(0.18 + 0.26 * coreGlow, 0.0, 0.44));
    float whiteMix = clamp(boundaryGlow * 0.28 + coreGlow * 0.38 * glow, 0.0, 0.68);
    col = mix(col, vec3(1.0, 0.99, 0.96), whiteMix);

    float intensity = (waves * (0.55 + 0.45 * uPenetration) + boundaryGlow * 0.92 + coreGlow) * breath;
    float glowGain = pow(glow, 0.78);
    float alpha = clamp(intensity * uOpacity * glowGain, 0.0, 0.95);
    if (alpha < 0.005) discard;

    float hdrBoost = (0.78 + 0.42 * glow) * (1.0 + 0.28 * uCaptured);
    gl_FragColor = vec4(col * hdrBoost, alpha);
  }
`;

const LOCK_RING_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPenetration;
  uniform float uReducedMotion;
  uniform float uGlowIntensity;
  uniform vec3 uAccentColor;

  varying vec2 vLocalUv;

  void main() {
    float r = length(vLocalUv);
    if (r > 1.0 || r < 0.50) discard;

    float glow = clamp(uGlowIntensity, 0.25, 2.25);
    float glowSoft = clamp((glow - 0.25) / 2.0, 0.0, 1.0);

    float angle = atan(vLocalUv.y, vLocalUv.x);
    float ringBand = exp(-pow((r - 0.82) / 0.052, 2.0));
    float innerEdge = exp(-pow((r - 0.67) / 0.026, 2.0)) * 0.46;
    float auraHalo = exp(-pow((r - 0.82) / mix(0.095, 0.155, glowSoft), 2.0)) * 0.32 * glow;

    // 4-quadrant precision orbital lock brackets rotating smoothly
    float spin = mix(-uTime * (0.82 + 0.62 * uPenetration), 0.0, uReducedMotion);
    float bracket = smoothstep(-0.25, 0.15, cos((angle + spin) * 4.0));
    float mask = ringBand * (0.42 + 0.58 * bracket) + innerEdge + auraHalo * (0.55 + 0.45 * bracket);

    vec3 col = mix(uAccentColor, vec3(1.0, 0.99, 0.96), clamp(0.24 * ringBand * bracket * glow, 0.0, 0.58));
    float alpha = clamp(mask * uOpacity * pow(glow, 0.68), 0.0, 0.96);
    if (alpha < 0.005) discard;

    gl_FragColor = vec4(col * (0.86 + 0.36 * glow), alpha);
  }
`;

const TETHER_VERTEX = /* glsl */ `
  attribute float aLineT;
  varying float vLineT;
  void main() {
    vLineT = aLineT;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TETHER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPenetration;
  uniform float uReducedMotion;
  uniform float uGlowIntensity;
  uniform vec3 uEntityColor;
  uniform vec3 uAccentColor;

  varying float vLineT;

  const float TAU = 6.28318530718;

  void main() {
    float glow = clamp(uGlowIntensity, 0.25, 2.25);
    float speed = 0.82 + 0.82 * uPenetration;
    float theta = TAU * (vLineT * 1.5 - uTime * speed);
    float pulse = mix(exp(-3.4 * (1.0 - cos(theta))), 0.38, uReducedMotion);

    // Smooth fade at endpoints so the tether melts cleanly into the entity and L-point
    float endFade = smoothstep(0.0, 0.12, vLineT) * smoothstep(1.0, 0.88, vLineT);
    vec3 col = mix(uEntityColor, uAccentColor, vLineT);
    col = mix(col, vec3(1.0, 0.99, 0.96), clamp(0.32 * pulse * glow, 0.0, 0.62));

    float alpha = clamp((0.26 + 0.68 * pulse) * endFade * uOpacity * pow(glow, 0.72), 0.0, 0.96);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col * (0.82 + 0.32 * glow), alpha);
  }
`;

interface PooledCrossingRig {
  group: THREE.Group;
  // Equipotential ripple disc anchored at the Lagrange point
  rippleDisc: THREE.Mesh;
  rippleMat: THREE.ShaderMaterial;
  // Entity lock reticle + tilted ring + dual staggered expanding wave rings anchored at crossing entity
  entityRig: THREE.Group;
  lockRing: THREE.Mesh;
  lockMat: THREE.ShaderMaterial;
  tiltRing: THREE.Mesh;
  tiltMat: THREE.ShaderMaterial;
  waveRing: THREE.Line;
  waveMat: THREE.LineBasicMaterial;
  secondaryWaveRing: THREE.Line;
  secondaryWaveMat: THREE.LineBasicMaterial;
  // Smooth glowing tether linking entity <-> Lagrange point
  tetherLine: THREE.Line;
  tetherMat: THREE.ShaderMaterial;
  tetherPosAttr: THREE.BufferAttribute;

  // Persistent lifecycle state for smooth entrance & exit animations (zero GC)
  activeKey: string | null;
  exiting: boolean;
  entranceAgeSec: number;
  exitAgeSec: number;
  smoothedPenetration: number;
  smoothedThresholdRadius: number;
  smoothedEntityVisualRadius: number;
  phase: LagrangeThresholdPhase;
  accentColor: THREE.Color;
  entityColor: THREE.Color;
  markerPos: THREE.Vector3;
  entityPos: THREE.Vector3;
  thresholdRadiusScene: number;
  entityVisualRadius: number;
}

export interface BuiltLagrangeThresholdCrossingOverlay {
  root: THREE.Group;
  update: (params: {
    entries: ReadonlyArray<LagrangeThresholdEntryEvent>;
    rScene: number;
    separationAU: number;
    elapsedSec: number;
    dt: number;
    reducedMotion?: boolean;
    glowIntensity?: number;
  }) => void;
  clear: () => void;
  dispose: () => void;
}

function createUnitCircleLineGeometry(segments = 64): THREE.BufferGeometry {
  const verts = new Float32Array((segments + 1) * 3);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    verts[i * 3] = Math.cos(a);
    verts[i * 3 + 1] = 0;
    verts[i * 3 + 2] = Math.sin(a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  return geo;
}

function createPooledCrossingRig(
  discGeo: THREE.PlaneGeometry,
  ringGeo: THREE.PlaneGeometry,
  waveCircleGeo: THREE.BufferGeometry
): PooledCrossingRig {
  const group = new THREE.Group();
  group.visible = false;

  const rippleMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPenetration: { value: 0.4 },
      uCaptured: { value: 0 },
      uReducedMotion: { value: 0 },
      uGlowIntensity: { value: DEFAULT_LAGRANGE_GLOW_INTENSITY },
      uAccentColor: { value: new THREE.Color('#fbbf24') },
      uEntityColor: { value: new THREE.Color('#38bdf8') },
    },
    vertexShader: THRESHOLD_DISC_VERTEX,
    fragmentShader: THRESHOLD_DISC_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const rippleDisc = new THREE.Mesh(discGeo, rippleMat);
  rippleDisc.rotation.x = -Math.PI / 2;
  rippleDisc.renderOrder = 8;
  group.add(rippleDisc);

  const entityRig = new THREE.Group();
  group.add(entityRig);

  const lockMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPenetration: { value: 0.4 },
      uReducedMotion: { value: 0 },
      uGlowIntensity: { value: DEFAULT_LAGRANGE_GLOW_INTENSITY },
      uAccentColor: { value: new THREE.Color('#fbbf24') },
    },
    vertexShader: THRESHOLD_DISC_VERTEX,
    fragmentShader: LOCK_RING_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const lockRing = new THREE.Mesh(ringGeo, lockMat);
  lockRing.rotation.x = -Math.PI / 2;
  lockRing.renderOrder = 10;
  entityRig.add(lockRing);

  const tiltMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPenetration: { value: 0.4 },
      uReducedMotion: { value: 0 },
      uGlowIntensity: { value: DEFAULT_LAGRANGE_GLOW_INTENSITY },
      uAccentColor: { value: new THREE.Color('#fbbf24') },
    },
    vertexShader: THRESHOLD_DISC_VERTEX,
    fragmentShader: LOCK_RING_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const tiltRing = new THREE.Mesh(ringGeo, tiltMat);
  tiltRing.rotation.set(-Math.PI / 2 + 0.66, 0.35, 0);
  tiltRing.renderOrder = 10;
  entityRig.add(tiltRing);

  const waveMat = new THREE.LineBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const waveRing = new THREE.Line(waveCircleGeo, waveMat);
  waveRing.renderOrder = 10;
  entityRig.add(waveRing);

  const secondaryWaveMat = new THREE.LineBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const secondaryWaveRing = new THREE.Line(waveCircleGeo, secondaryWaveMat);
  secondaryWaveRing.renderOrder = 10;
  entityRig.add(secondaryWaveRing);

  // Curved glowing flux tether with normalized aLineT attribute [0..1]
  const tetherVerts = new Float32Array((TETHER_SEGMENTS + 1) * 3);
  const tetherTs = new Float32Array(TETHER_SEGMENTS + 1);
  for (let i = 0; i <= TETHER_SEGMENTS; i++) {
    tetherTs[i] = i / TETHER_SEGMENTS;
  }
  const tetherGeo = new THREE.BufferGeometry();
  const tetherPosAttr = new THREE.BufferAttribute(tetherVerts, 3);
  tetherPosAttr.setUsage(THREE.DynamicDrawUsage);
  tetherGeo.setAttribute('position', tetherPosAttr);
  tetherGeo.setAttribute('aLineT', new THREE.BufferAttribute(tetherTs, 1));

  const tetherMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPenetration: { value: 0.4 },
      uReducedMotion: { value: 0 },
      uGlowIntensity: { value: DEFAULT_LAGRANGE_GLOW_INTENSITY },
      uEntityColor: { value: new THREE.Color('#38bdf8') },
      uAccentColor: { value: new THREE.Color('#fbbf24') },
    },
    vertexShader: TETHER_VERTEX,
    fragmentShader: TETHER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const tetherLine = new THREE.Line(tetherGeo, tetherMat);
  tetherLine.frustumCulled = false;
  tetherLine.renderOrder = 9;
  group.add(tetherLine);

  return {
    group,
    rippleDisc,
    rippleMat,
    entityRig,
    lockRing,
    lockMat,
    tiltRing,
    tiltMat,
    waveRing,
    waveMat,
    secondaryWaveRing,
    secondaryWaveMat,
    tetherLine,
    tetherMat,
    tetherPosAttr,
    activeKey: null,
    exiting: false,
    entranceAgeSec: 0,
    exitAgeSec: 0,
    smoothedPenetration: 0,
    smoothedThresholdRadius: 1,
    smoothedEntityVisualRadius: 0.35,
    phase: 'entering',
    accentColor: new THREE.Color('#fbbf24'),
    entityColor: new THREE.Color('#38bdf8'),
    markerPos: new THREE.Vector3(),
    entityPos: new THREE.Vector3(),
    thresholdRadiusScene: 1,
    entityVisualRadius: 0.35,
  };
}

/**
 * Builds the world-space 3D overlay that renders smooth entrance/exit transition animations
 * and pulsing equipotential threshold indicators whenever spacecraft or celestial bodies
 * cross a Lagrange point (L1–L5) stability threshold.
 */
export function buildLagrangeThresholdCrossingOverlay(): BuiltLagrangeThresholdCrossingOverlay {
  const root = new THREE.Group();
  root.name = 'lagrange-threshold-crossing-overlay';
  root.visible = true;

  const sharedDiscGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
  const sharedRingGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
  const sharedWaveGeo = createUnitCircleLineGeometry(64);

  const rigs: PooledCrossingRig[] = [];
  for (let i = 0; i < MAX_THRESHOLD_CROSSING_RIGS; i++) {
    const rig = createPooledCrossingRig(sharedDiscGeo, sharedRingGeo, sharedWaveGeo);
    root.add(rig.group);
    rigs.push(rig);
  }

  // Pre-allocated lookup sets & scratch color (zero GC per frame)
  const seenKeys = new Set<string>();
  const matchedEntries = new Map<string, LagrangeThresholdEntryEvent>();
  const scratchWaveColor = new THREE.Color();
  const whiteColor = new THREE.Color(1, 0.99, 0.96);
  let smoothedGlowIntensity = DEFAULT_LAGRANGE_GLOW_INTENSITY;

  const update: BuiltLagrangeThresholdCrossingOverlay['update'] = ({
    entries,
    rScene,
    separationAU,
    elapsedSec,
    dt,
    reducedMotion = false,
    glowIntensity = DEFAULT_LAGRANGE_GLOW_INTENSITY,
  }) => {
    const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0.016));
    const safeSepAU = Math.max(1e-4, Number.isFinite(separationAU) ? separationAU : 1);
    const auKm = 149_597_870.7;
    const reducedFloat = reducedMotion ? 1.0 : 0.0;
    const targetGlow = clampLagrangeGlowIntensity(glowIntensity);
    smoothedGlowIntensity = reducedMotion
      ? targetGlow
      : dampScalar(smoothedGlowIntensity, targetGlow, 9.0, safeDt);

    seenKeys.clear();
    matchedEntries.clear();

    const capped = Math.min(entries.length, MAX_THRESHOLD_CROSSING_RIGS);
    for (let i = 0; i < capped; i++) {
      const e = entries[i];
      if (!e.markerScenePos || !e.entityScenePos) continue;
      seenKeys.add(e.key);
      matchedEntries.set(e.key, e);
    }

    // 1. Update existing rigs (either continuing active crossings or transitioning smoothly out)
    for (let i = 0; i < rigs.length; i++) {
      const rig = rigs[i];
      if (!rig.activeKey) continue;

      const live = matchedEntries.get(rig.activeKey);
      if (live && live.markerScenePos && live.entityScenePos) {
        rig.exiting = false;
        rig.exitAgeSec = 0;
        rig.entranceAgeSec += safeDt;
        rig.smoothedPenetration = dampScalar(
          rig.smoothedPenetration,
          live.penetration01,
          8.0,
          safeDt
        );
        rig.phase = live.phase;
        rig.accentColor.set(live.accentHex);
        rig.entityColor.set(live.entityColor);
        rig.markerPos.set(live.markerScenePos.x, live.markerScenePos.y, live.markerScenePos.z);
        rig.entityPos.set(live.entityScenePos.x, live.entityScenePos.y, live.entityScenePos.z);
        const threshScene = (live.thresholdKm / (safeSepAU * auKm)) * Math.max(0.25, rScene);
        rig.thresholdRadiusScene = Math.max(0.55, Math.min(rScene * 0.24, threshScene));
        rig.entityVisualRadius = Math.max(0.14, live.entityVisualRadius ?? 0.3);
        rig.smoothedThresholdRadius = reducedMotion
          ? rig.thresholdRadiusScene
          : dampScalar(rig.smoothedThresholdRadius, rig.thresholdRadiusScene, 9.5, safeDt);
        rig.smoothedEntityVisualRadius = reducedMotion
          ? rig.entityVisualRadius
          : dampScalar(rig.smoothedEntityVisualRadius, rig.entityVisualRadius, 9.5, safeDt);
        matchedEntries.delete(rig.activeKey);
      } else {
        rig.exiting = true;
        rig.exitAgeSec += safeDt;
      }
    }

    // 2. Claim free (or furthest-along exiting) rigs for any newly crossed thresholds
    for (const live of matchedEntries.values()) {
      if (!live.markerScenePos || !live.entityScenePos) continue;
      let targetRig: PooledCrossingRig | null = null;
      for (let i = 0; i < rigs.length; i++) {
        if (!rigs[i].activeKey) {
          targetRig = rigs[i];
          break;
        }
      }
      if (!targetRig) {
        let bestExitAge = -1;
        for (let i = 0; i < rigs.length; i++) {
          if (rigs[i].exiting && rigs[i].exitAgeSec > bestExitAge) {
            bestExitAge = rigs[i].exitAgeSec;
            targetRig = rigs[i];
          }
        }
      }
      if (!targetRig) break;

      targetRig.activeKey = live.key;
      targetRig.exiting = false;
      targetRig.entranceAgeSec = 0;
      targetRig.exitAgeSec = 0;
      targetRig.smoothedPenetration = live.penetration01;
      targetRig.phase = live.phase;
      targetRig.accentColor.set(live.accentHex);
      targetRig.entityColor.set(live.entityColor);
      targetRig.markerPos.set(live.markerScenePos.x, live.markerScenePos.y, live.markerScenePos.z);
      targetRig.entityPos.set(live.entityScenePos.x, live.entityScenePos.y, live.entityScenePos.z);
      const threshScene = (live.thresholdKm / (safeSepAU * auKm)) * Math.max(0.25, rScene);
      targetRig.thresholdRadiusScene = Math.max(0.55, Math.min(rScene * 0.24, threshScene));
      targetRig.entityVisualRadius = Math.max(0.14, live.entityVisualRadius ?? 0.3);
      targetRig.smoothedThresholdRadius = targetRig.thresholdRadiusScene;
      targetRig.smoothedEntityVisualRadius = targetRig.entityVisualRadius;
    }

    // 3. Render active and gracefully exiting rigs with smooth entrance/exit & dual-wave scaling
    for (let i = 0; i < rigs.length; i++) {
      const rig = rigs[i];
      if (!rig.activeKey) {
        rig.group.visible = false;
        continue;
      }

      const pulse = computeLagrangeThresholdCrossingPulse(
        elapsedSec + i * 0.37,
        rig.smoothedPenetration,
        rig.entranceAgeSec,
        rig.phase,
        reducedMotion,
        smoothedGlowIntensity
      );

      let lifecycleScale = pulse.entranceScale;
      let lifecycleOpacity = pulse.entrance01;
      if (rig.exiting) {
        const exitState = computeThresholdExitProgress(rig.exitAgeSec, 0.42, reducedMotion);
        if (exitState.finished) {
          rig.activeKey = null;
          rig.exiting = false;
          rig.group.visible = false;
          continue;
        }
        lifecycleScale *= exitState.scale;
        lifecycleOpacity *= exitState.opacity;
      }

      rig.group.visible = true;

      // 3a. Lagrange Equipotential Threshold Ripple Disc at the crossed L-point
      rig.rippleDisc.position.set(rig.markerPos.x, rig.markerPos.y + 0.03, rig.markerPos.z);
      const discBreathScale = 1 + (pulse.coreScale - 1) * 0.45;
      const discRadius = rig.smoothedThresholdRadius * lifecycleScale * discBreathScale;
      rig.rippleDisc.scale.set(discRadius, discRadius, 1);

      rig.rippleMat.uniforms.uTime.value = elapsedSec + i * 0.45;
      rig.rippleMat.uniforms.uOpacity.value = 0.72 * lifecycleOpacity;
      rig.rippleMat.uniforms.uPenetration.value = rig.smoothedPenetration;
      rig.rippleMat.uniforms.uCaptured.value = rig.phase === 'captured' ? 1.0 : 0.0;
      rig.rippleMat.uniforms.uReducedMotion.value = reducedFloat;
      rig.rippleMat.uniforms.uGlowIntensity.value = smoothedGlowIntensity;
      (rig.rippleMat.uniforms.uAccentColor.value as THREE.Color).copy(rig.accentColor);
      (rig.rippleMat.uniforms.uEntityColor.value as THREE.Color).copy(rig.entityColor);

      // 3b. Crossing Body / Spacecraft Lock Beacon Rings & Overlapping Eased-Out Wave Rings
      rig.entityRig.position.copy(rig.entityPos);
      const baseLockR =
        Math.max(0.38, rig.smoothedEntityVisualRadius * 2.15) * lifecycleScale * pulse.coreScale;
      rig.lockRing.scale.set(baseLockR, baseLockR, 1);
      rig.lockMat.uniforms.uTime.value = elapsedSec;
      rig.lockMat.uniforms.uOpacity.value =
        0.85 * lifecycleOpacity * Math.min(1.22, pulse.beaconGlow / Math.max(0.45, smoothedGlowIntensity));
      rig.lockMat.uniforms.uPenetration.value = rig.smoothedPenetration;
      rig.lockMat.uniforms.uReducedMotion.value = reducedFloat;
      rig.lockMat.uniforms.uGlowIntensity.value = smoothedGlowIntensity;
      (rig.lockMat.uniforms.uAccentColor.value as THREE.Color).copy(rig.accentColor);

      const tiltScale = baseLockR * (1.1 + (pulse.coreScale - 1) * 0.35);
      rig.tiltRing.scale.set(tiltScale, tiltScale, 1);
      rig.tiltRing.rotation.z = reducedMotion ? 0.35 : elapsedSec * 0.45 + i;
      rig.tiltMat.uniforms.uTime.value = elapsedSec + 1.2;
      rig.tiltMat.uniforms.uOpacity.value = 0.56 * lifecycleOpacity;
      rig.tiltMat.uniforms.uPenetration.value = rig.smoothedPenetration;
      rig.tiltMat.uniforms.uReducedMotion.value = reducedFloat;
      rig.tiltMat.uniforms.uGlowIntensity.value = smoothedGlowIntensity;
      (rig.tiltMat.uniforms.uAccentColor.value as THREE.Color).copy(rig.accentColor);

      const waveBaseR = Math.max(0.38, rig.smoothedEntityVisualRadius * 2.15) * lifecycleScale * 0.86;
      const whiteTint = Math.max(0, Math.min(0.42, (smoothedGlowIntensity - 1.0) * 0.28));
      scratchWaveColor.copy(rig.accentColor).lerp(whiteColor, whiteTint);

      const waveR = waveBaseR * pulse.waveScale;
      rig.waveRing.scale.set(waveR, 1, waveR);
      rig.waveMat.color.copy(scratchWaveColor);
      rig.waveMat.opacity = Math.min(0.98, pulse.waveOpacity * lifecycleOpacity * 0.94);

      const secondaryWaveR = waveBaseR * pulse.secondaryWaveScale;
      rig.secondaryWaveRing.scale.set(secondaryWaveR, 1, secondaryWaveR);
      rig.secondaryWaveMat.color.copy(scratchWaveColor);
      rig.secondaryWaveMat.opacity = Math.min(
        0.92,
        pulse.secondaryWaveOpacity * lifecycleOpacity * 0.82
      );

      // 3c. Arching Potential Flux Tether linking crossing entity <-> Lagrange equilibrium
      const dist = rig.entityPos.distanceTo(rig.markerPos);
      const archLift = Math.min(2.2, Math.max(0.18, dist * 0.16)) * lifecycleScale;
      for (let s = 0; s <= TETHER_SEGMENTS; s++) {
        const t = s / TETHER_SEGMENTS;
        const x = rig.entityPos.x + (rig.markerPos.x - rig.entityPos.x) * t;
        const y =
          rig.entityPos.y +
          (rig.markerPos.y - rig.entityPos.y) * t +
          Math.sin(t * Math.PI) * archLift;
        const z = rig.entityPos.z + (rig.markerPos.z - rig.entityPos.z) * t;
        rig.tetherPosAttr.setXYZ(s, x, y, z);
      }
      rig.tetherPosAttr.needsUpdate = true;

      rig.tetherMat.uniforms.uTime.value = elapsedSec + i * 0.3;
      rig.tetherMat.uniforms.uOpacity.value = 0.88 * lifecycleOpacity;
      rig.tetherMat.uniforms.uPenetration.value = rig.smoothedPenetration;
      rig.tetherMat.uniforms.uReducedMotion.value = reducedFloat;
      rig.tetherMat.uniforms.uGlowIntensity.value = smoothedGlowIntensity;
      (rig.tetherMat.uniforms.uEntityColor.value as THREE.Color).copy(rig.entityColor);
      (rig.tetherMat.uniforms.uAccentColor.value as THREE.Color).copy(rig.accentColor);
    }
  };

  const clear = () => {
    for (let i = 0; i < rigs.length; i++) {
      rigs[i].activeKey = null;
      rigs[i].exiting = false;
      rigs[i].entranceAgeSec = 0;
      rigs[i].exitAgeSec = 0;
      rigs[i].group.visible = false;
    }
  };

  const dispose = () => {
    sharedDiscGeo.dispose();
    sharedRingGeo.dispose();
    sharedWaveGeo.dispose();
    for (let i = 0; i < rigs.length; i++) {
      rigs[i].rippleMat.dispose();
      rigs[i].lockMat.dispose();
      rigs[i].tiltMat.dispose();
      rigs[i].waveMat.dispose();
      rigs[i].secondaryWaveMat.dispose();
      rigs[i].tetherLine.geometry.dispose();
      rigs[i].tetherMat.dispose();
    }
  };

  return { root, update, clear, dispose };
}
