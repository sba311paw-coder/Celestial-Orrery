import * as THREE from 'three';

/**
 * Shared GLSL shader library for C-infinity smooth pulsing gravitational velocity
 * vectors, acceleration arrows, volumetric halos, and GPU-driven helical particle
 * flow streams.
 *
 * Key design invariants:
 * - Zero `fract()` seam discontinuities on shaft/cone pulse waves (uses smooth
 *   periodic Gaussian-cosine harmonics + helical plasma filaments).
 * - Dual-harmonic golden-ratio breathing so glow feels organic and silky.
 * - 100% GPU-evaluated particle advection (`THREE.Points` with `ShaderMaterial`)
 *   with smooth `sin(pi * t)` birth/death fade and tip convergence.
 * - Full `uReducedMotion` support: smoothly calms waves and freezes particle drift
 *   into serene luminous beads along each vector.
 */

const SMOOTH_PULSE_GLSL_HELPERS = /* glsl */ `
  const float TAU = 6.28318530718;

  // C-infinity smooth dual-harmonic periodic pulse wave along axial coordinate v (0 -> 1)
  float computeSmoothAxialWave(float v, float uTime, float phase, float energy) {
    float speed = 0.58 + 0.72 * energy;
    float theta1 = TAU * (v - uTime * speed) + phase;
    float wave1 = exp(-3.4 * (1.0 - cos(theta1)));

    float theta2 = TAU * (v * 2.0 - uTime * speed * 1.45) + phase * 1.6180339;
    float wave2 = exp(-4.2 * (1.0 - cos(theta2)));

    return clamp(wave1 * 0.74 + wave2 * 0.38, 0.0, 1.0);
  }

  // Subtle helical energy filament winding smoothly around cylindrical/conical surface
  float computeHelicalShimmer(vec2 uvCoord, float uTime, float phase, float energy) {
    float speed = 0.72 + 0.85 * energy;
    float helixAngle = uvCoord.x * TAU * 2.0 - uvCoord.y * TAU * 1.5 - uTime * speed * 2.2 + phase;
    return 0.5 + 0.5 * cos(helixAngle);
  }

  // Smooth golden-ratio dual-harmonic breathing envelope
  float computeSmoothBreath(float uTime, float phase, float energy) {
    float freq = 1.55 + 1.25 * energy;
    float b1 = 0.5 - 0.5 * cos(uTime * freq + phase);
    float b2 = 0.5 - 0.5 * cos(uTime * freq * 0.6180339 + phase * 1.3 + 1.1);
    return 0.86 + (0.20 + 0.08 * energy) * (b1 * 0.68 + b2 * 0.32);
  }
`;

// ============================================================================
// 1. Single-Mesh Smooth Pulsing Glow Shader (Focused Body & Tidal Arrows)
// ============================================================================

const SINGLE_VECTOR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SINGLE_VECTOR_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uEnergy;
  uniform float uReducedMotion;
  uniform float uIsHalo;
  uniform float uIsCone;
  uniform float uBaseOpacity;
  uniform vec3 uBaseColor;
  uniform vec3 uTipColor;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  ${SMOOTH_PULSE_GLSL_HELPERS}

  void main() {
    float ndotv = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.05);

    float smoothWave = computeSmoothAxialWave(vUv.y, uTime, uPhase, uEnergy);
    float helix = computeHelicalShimmer(vUv, uTime, uPhase, uEnergy);
    float rawBreath = computeSmoothBreath(uTime, uPhase, uEnergy);

    float breath = mix(rawBreath, 0.96, uReducedMotion);
    float staticAxial = 0.28 + 0.34 * smoothstep(0.05, 0.95, vUv.y);
    float activePulse = mix(smoothWave * (0.78 + 0.22 * helix), staticAxial, uReducedMotion);

    vec3 gradCol = mix(uBaseColor, uTipColor, smoothstep(0.0, 1.0, vUv.y));
    vec3 plasmaHighlight = mix(
      gradCol,
      vec3(1.0, 0.99, 0.96),
      0.32 + 0.42 * activePulse + 0.16 * uIsCone
    );

    if (uIsHalo > 0.5) {
      float softEnv = pow(ndotv, 1.75);
      float axialFade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - 0.14 * smoothstep(0.84, 1.0, vUv.y));
      float haloGlow = softEnv * axialFade * (0.32 + 0.66 * activePulse) * breath;
      vec3 haloCol = mix(gradCol, vec3(1.0), 0.22 * activePulse) * (1.06 + 0.38 * uEnergy);
      float alpha = clamp(haloGlow * uBaseOpacity, 0.0, 0.84);
      gl_FragColor = vec4(haloCol, alpha);
      return;
    }

    float baseTaper = mix(0.76, 1.12, smoothstep(0.0, 0.85, vUv.y));
    vec3 litCol = gradCol * baseTaper * breath
      + plasmaHighlight * (0.48 * activePulse + 0.34 * fresnel + 0.18 * uIsCone * breath);

    float alpha = clamp(
      uBaseOpacity * (0.76 + 0.24 * activePulse + 0.16 * fresnel) * smoothstep(0.0, 0.06, vUv.y),
      0.0,
      1.0
    );
    gl_FragColor = vec4(litCol, alpha);
  }
`;

export function createSmoothVectorGlowMaterial(params: {
  baseColor: number;
  tipColor: number;
  isHalo: boolean;
  isCone: boolean;
  baseOpacity: number;
  phaseOffset?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPhase: { value: params.phaseOffset ?? 0 },
      uEnergy: { value: 0.55 },
      uReducedMotion: { value: 0 },
      uIsHalo: { value: params.isHalo ? 1.0 : 0.0 },
      uIsCone: { value: params.isCone ? 1.0 : 0.0 },
      uBaseOpacity: { value: params.baseOpacity },
      uBaseColor: { value: new THREE.Color(params.baseColor) },
      uTipColor: { value: new THREE.Color(params.tipColor) },
    },
    vertexShader: SINGLE_VECTOR_VERTEX,
    fragmentShader: SINGLE_VECTOR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: params.isHalo ? THREE.FrontSide : THREE.DoubleSide,
  });
}

// ============================================================================
// 2. Instanced Smooth Pulsing Glow Shader (System-Wide Vector Field)
// ============================================================================

const INSTANCED_VECTOR_VERTEX = /* glsl */ `
  attribute vec3 aInstColor;
  attribute vec3 aInstPulse; // x: phaseOffset, y: energyNorm, z: isCone (0 or 1)

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vPhase;
  varying float vEnergy;
  varying float vIsCone;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vColor = aInstColor;
    vPhase = aInstPulse.x;
    vEnergy = aInstPulse.y;
    vIsCone = aInstPulse.z;

    #ifdef USE_INSTANCING
      mat4 instMat = instanceMatrix;
    #else
      mat4 instMat = mat4(1.0);
    #endif

    vec4 worldPos = modelMatrix * instMat * vec4(position, 1.0);
    vec4 mvPos = viewMatrix * worldPos;

    vec3 colX = normalize(instMat[0].xyz + vec3(1e-6, 0.0, 0.0));
    vec3 colY = normalize(instMat[1].xyz + vec3(0.0, 1e-6, 0.0));
    vec3 colZ = normalize(instMat[2].xyz + vec3(0.0, 0.0, 1e-6));
    vec3 worldN = normalize(mat3(modelMatrix) * (colX * normal.x + colY * normal.y + colZ * normal.z));
    vViewNormal = normalize((viewMatrix * vec4(worldN, 0.0)).xyz);
    vViewDir = normalize(-mvPos.xyz);

    gl_Position = projectionMatrix * mvPos;
  }
`;

const INSTANCED_VECTOR_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uReducedMotion;
  uniform float uIsHalo;
  uniform float uBaseOpacity;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vPhase;
  varying float vEnergy;
  varying float vIsCone;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  ${SMOOTH_PULSE_GLSL_HELPERS}

  void main() {
    float ndotv = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.05);

    float smoothWave = computeSmoothAxialWave(vUv.y, uTime, vPhase, vEnergy);
    float helix = computeHelicalShimmer(vUv, uTime, vPhase, vEnergy);
    float rawBreath = computeSmoothBreath(uTime, vPhase, vEnergy);

    float breath = mix(rawBreath, 0.96, uReducedMotion);
    float staticAxial = 0.28 + 0.34 * smoothstep(0.05, 0.95, vUv.y);
    float activePulse = mix(smoothWave * (0.80 + 0.20 * helix), staticAxial, uReducedMotion);

    float axialGrad = mix(0.76, 1.16, smoothstep(0.0, 1.0, vUv.y));
    vec3 coreHighlight = mix(
      vColor,
      vec3(1.0, 0.98, 0.94),
      0.28 + 0.38 * activePulse + 0.16 * vIsCone
    );

    if (uIsHalo > 0.5) {
      float softEnv = pow(ndotv, 1.75);
      float axialFade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - 0.16 * smoothstep(0.84, 1.0, vUv.y));
      float haloGlow = softEnv * axialFade * (0.30 + 0.64 * activePulse) * breath;
      vec3 haloColor = mix(vColor, vec3(1.0), 0.22 * activePulse) * (1.04 + 0.42 * vEnergy);
      float alpha = clamp(haloGlow * uBaseOpacity, 0.0, 0.80);
      gl_FragColor = vec4(haloColor, alpha);
      return;
    }

    vec3 litColor = vColor * axialGrad * breath
      + coreHighlight * (0.44 * activePulse + 0.32 * fresnel + 0.16 * vIsCone * breath);

    float alpha = clamp(
      uBaseOpacity * (0.76 + 0.24 * activePulse + 0.16 * fresnel) * smoothstep(0.0, 0.05, vUv.y),
      0.0,
      1.0
    );
    gl_FragColor = vec4(litColor, alpha);
  }
`;

export function createInstancedSmoothVectorMaterial(
  isHalo: boolean,
  baseOpacity: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReducedMotion: { value: 0 },
      uIsHalo: { value: isHalo ? 1.0 : 0.0 },
      uBaseOpacity: { value: baseOpacity },
    },
    vertexShader: INSTANCED_VECTOR_VERTEX,
    fragmentShader: INSTANCED_VECTOR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: isHalo ? THREE.FrontSide : THREE.DoubleSide,
  });
}

// ============================================================================
// 3. Local-Axis GPU Particle Flow Shader (Focused Body & Tidal Arrows)
//    Streams luminous energy particles along local +Z (from uStartZ -> uStartZ + uLength)
//    or local +Y depending on uAxisMode (0.0 = +Z, 1.0 = +Y).
// ============================================================================

const LOCAL_PARTICLE_FLOW_VERTEX = /* glsl */ `
  attribute vec4 aFlowSeed; // x: seedT [0,1), y: radialAngle, z: radialFactor [0,1], w: sizeScale

  uniform float uTime;
  uniform float uPhase;
  uniform float uEnergy;
  uniform float uReducedMotion;
  uniform float uStartOffset;
  uniform float uFlowLength;
  uniform float uSwirlRadius;
  uniform float uPointSize;
  uniform float uAxisMode; // 0.0 -> flows along +Z, 1.0 -> flows along +Y
  uniform vec3 uBaseColor;
  uniform vec3 uTipColor;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float flowSpeed = 0.48 + 0.62 * uEnergy;
    float t = mix(
      fract(aFlowSeed.x + uTime * flowSpeed + uPhase * 0.15915494),
      aFlowSeed.x,
      uReducedMotion
    );

    // Smooth birth & death envelope (0 at base & tip, silky peak through shaft)
    float sinEnv = sin(t * 3.14159265);
    float fade = pow(max(0.0, sinEnv), 0.72);

    // Aerodynamic tip convergence + gentle helical drift
    float tipConv = 1.0 - 0.68 * t * t;
    float swirlAngle = aFlowSeed.y + mix(
      t * 4.4 - uTime * (1.6 + 1.4 * uEnergy),
      t * 3.1,
      uReducedMotion
    );
    float rad = uSwirlRadius * aFlowSeed.z * tipConv * (0.35 + 0.65 * sinEnv);
    float cA = cos(swirlAngle) * rad;
    float sA = sin(swirlAngle) * rad;
    float axialDist = uStartOffset + uFlowLength * t;

    vec3 localPos = mix(
      vec3(cA, sA, axialDist),
      vec3(cA, axialDist, sA),
      uAxisMode
    );

    vec4 mvPos = modelViewMatrix * vec4(localPos, 1.0);
    float dist = max(1.0, -mvPos.z);

    float sizeEnv = (0.62 + 0.58 * sinEnv * (0.85 + 0.30 * uEnergy)) * aFlowSeed.w;
    gl_PointSize = clamp((uPointSize * sizeEnv * 28.0) / dist, 2.2, 22.0);

    // Brighten subtly as particle nears the arrowhead tip
    vec3 col = mix(uBaseColor, uTipColor, smoothstep(0.08, 0.92, t));
    vColor = mix(col, vec3(1.0, 0.99, 0.96), 0.25 * smoothstep(0.45, 0.96, t));
    vAlpha = fade * (0.72 + 0.28 * uEnergy);

    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FLOW_FRAGMENT = /* glsl */ `
  uniform float uOpacity;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float r2 = dot(centered, centered) * 4.0;
    if (r2 > 1.0) discard;

    // Hot pinpoint stellar core + soft additive bloom aura
    float core = exp(-r2 * 9.5);
    float halo = exp(-r2 * 2.8) * 0.62;
    float mask = clamp(core + halo, 0.0, 1.0) * (1.0 - smoothstep(0.72, 1.0, r2));

    vec3 finalCol = mix(vColor, vec3(1.0, 0.99, 0.97), core * 0.68);
    float alpha = clamp(mask * vAlpha * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

/**
 * Builds a deterministic, zero-GC local-space GPU particle flow stream (`THREE.Points`)
 * that advects glowing particles along either `+Z` or `+Y` inside a vector arrow group.
 */
export function buildLocalVectorParticleStream(params: {
  particleCount: number;
  baseColor: number;
  tipColor: number;
  pointSize: number;
  opacity?: number;
  axis?: 'z' | 'y';
  phaseOffset?: number;
}): {
  points: THREE.Points;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
} {
  const count = Math.max(4, params.particleCount);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);

  // Deterministic golden-angle quasi-random distribution for even, clump-free streaming
  const goldenRatio = 0.61803398875;
  const goldenAngle = 2.399963229728653;
  for (let i = 0; i < count; i++) {
    const seedT = (i / count + (i * goldenRatio) % 1) * 0.5;
    const angle = i * goldenAngle;
    const radialFactor = 0.28 + 0.72 * (((i * 0.381966 + 0.17) % 1 + 1) % 1);
    const sizeScale = 0.72 + 0.56 * (((i * 0.754877 + 0.31) % 1 + 1) % 1);

    seeds[i * 4] = (seedT % 1 + 1) % 1;
    seeds[i * 4 + 1] = angle;
    seeds[i * 4 + 2] = radialFactor;
    seeds[i * 4 + 3] = sizeScale;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aFlowSeed', new THREE.BufferAttribute(seeds, 4));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPhase: { value: params.phaseOffset ?? 0 },
      uEnergy: { value: 0.55 },
      uReducedMotion: { value: 0 },
      uStartOffset: { value: 1.0 },
      uFlowLength: { value: 2.0 },
      uSwirlRadius: { value: 0.14 },
      uPointSize: { value: params.pointSize },
      uAxisMode: { value: params.axis === 'y' ? 1.0 : 0.0 },
      uBaseColor: { value: new THREE.Color(params.baseColor) },
      uTipColor: { value: new THREE.Color(params.tipColor) },
      uOpacity: { value: params.opacity ?? 0.92 },
    },
    vertexShader: LOCAL_PARTICLE_FLOW_VERTEX,
    fragmentShader: PARTICLE_FLOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 11;
  return { points, geometry, material };
}

// ============================================================================
// 4. World-Space Multi-Vector GPU Particle Flow Shader (All-Body Field Overlay)
//    Renders hundreds of streaming particles across all planets & moons in 1 draw call.
// ============================================================================

const FIELD_PARTICLE_FLOW_VERTEX = /* glsl */ `
  attribute vec3 aAxisVec;      // direction * totalFlowLength
  attribute vec3 aColor;        // per-vector smoothed RGB
  attribute vec4 aParticleSeed; // x: seedT, y: radialAngle, z: swirlRadius, w: sizeScale
  attribute vec2 aVectorMeta;   // x: phaseOffset, y: energyNorm

  uniform float uTime;
  uniform float uReducedMotion;
  uniform float uPointSize;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float phase = aVectorMeta.x;
    float energy = aVectorMeta.y;
    float flowSpeed = 0.48 + 0.62 * energy;

    float t = mix(
      fract(aParticleSeed.x + uTime * flowSpeed + phase * 0.15915494),
      aParticleSeed.x,
      uReducedMotion
    );

    float sinEnv = sin(t * 3.14159265);
    float fade = pow(max(0.0, sinEnv), 0.72);

    float axisLen = max(length(aAxisVec), 1e-5);
    vec3 dir = aAxisVec / axisLen;

    // Construct stable orthonormal perpendicular basis around vector direction
    vec3 refUp = abs(dir.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tangentA = normalize(cross(dir, refUp));
    vec3 tangentB = cross(dir, tangentA);

    float tipConv = 1.0 - 0.68 * t * t;
    float swirlAngle = aParticleSeed.y + mix(
      t * 4.2 - uTime * (1.5 + 1.3 * energy),
      t * 3.0,
      uReducedMotion
    );
    float rad = aParticleSeed.z * tipConv * (0.35 + 0.65 * sinEnv);

    vec3 worldPos = position
      + aAxisVec * t
      + (tangentA * cos(swirlAngle) + tangentB * sin(swirlAngle)) * rad;

    vec4 mvPos = viewMatrix * modelMatrix * vec4(worldPos, 1.0);
    float dist = max(1.0, -mvPos.z);

    float sizeEnv = (0.60 + 0.56 * sinEnv * (0.85 + 0.30 * energy)) * aParticleSeed.w;
    gl_PointSize = clamp((uPointSize * sizeEnv * 30.0) / dist, 1.8, 18.0);

    vColor = mix(aColor, vec3(1.0, 0.99, 0.96), 0.26 * smoothstep(0.42, 0.95, t));
    vAlpha = fade * (0.68 + 0.32 * energy);

    gl_Position = projectionMatrix * mvPos;
  }
`;

export interface FieldParticleFlowCloud {
  points: THREE.Points;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  particlesPerVector: number;
  writeVector: (
    vectorIdx: number,
    startX: number,
    startY: number,
    startZ: number,
    axisX: number,
    axisY: number,
    axisZ: number,
    swirlRadius: number,
    r: number,
    g: number,
    b: number,
    phaseOffset: number,
    energyNorm: number
  ) => void;
  commit: (activeVectorCount: number, elapsedSec: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

/**
 * Builds a pre-allocated, zero-GC world-space GPU particle flow cloud supporting
 * up to `maxVectors * particlesPerVector` particles in a single WebGL draw call.
 */
export function buildFieldParticleFlowCloud(params: {
  maxVectors: number;
  particlesPerVector: number;
  pointSize: number;
  opacity?: number;
}): FieldParticleFlowCloud {
  const { maxVectors, particlesPerVector, pointSize } = params;
  const totalParticles = maxVectors * particlesPerVector;

  const posArr = new Float32Array(totalParticles * 3);
  const axisArr = new Float32Array(totalParticles * 3);
  const colArr = new Float32Array(totalParticles * 3);
  const seedArr = new Float32Array(totalParticles * 4);
  const metaArr = new Float32Array(totalParticles * 2);

  // Pre-seed per-slot quasi-random offsets once (zero runtime Math.random)
  const goldenAngle = 2.399963229728653;
  for (let v = 0; v < maxVectors; v++) {
    for (let p = 0; p < particlesPerVector; p++) {
      const idx = v * particlesPerVector + p;
      const seedT = (p + 0.35 * ((v * 0.6180339) % 1)) / particlesPerVector;
      const angle = (p + v * 1.7) * goldenAngle;
      const sizeScale = 0.72 + 0.52 * (((p * 0.754877 + v * 0.31) % 1 + 1) % 1);
      seedArr[idx * 4] = (seedT % 1 + 1) % 1;
      seedArr[idx * 4 + 1] = angle;
      seedArr[idx * 4 + 2] = 0.08; // overwritten per vector with scaled swirlRadius
      seedArr[idx * 4 + 3] = sizeScale;
    }
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(posArr, 3);
  const axisAttr = new THREE.BufferAttribute(axisArr, 3);
  const colAttr = new THREE.BufferAttribute(colArr, 3);
  const seedAttr = new THREE.BufferAttribute(seedArr, 4);
  const metaAttr = new THREE.BufferAttribute(metaArr, 2);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  axisAttr.setUsage(THREE.DynamicDrawUsage);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  seedAttr.setUsage(THREE.DynamicDrawUsage);
  metaAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aAxisVec', axisAttr);
  geometry.setAttribute('aColor', colAttr);
  geometry.setAttribute('aParticleSeed', seedAttr);
  geometry.setAttribute('aVectorMeta', metaAttr);
  geometry.setDrawRange(0, 0);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReducedMotion: { value: 0 },
      uPointSize: { value: pointSize },
      uOpacity: { value: params.opacity ?? 0.88 },
    },
    vertexShader: FIELD_PARTICLE_FLOW_VERTEX,
    fragmentShader: PARTICLE_FLOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 11;

  return {
    points,
    geometry,
    material,
    particlesPerVector,
    writeVector(
      vectorIdx,
      startX,
      startY,
      startZ,
      axisX,
      axisY,
      axisZ,
      swirlRadius,
      r,
      g,
      b,
      phaseOffset,
      energyNorm
    ) {
      if (vectorIdx < 0 || vectorIdx >= maxVectors) return;
      const baseP = vectorIdx * particlesPerVector;
      for (let p = 0; p < particlesPerVector; p++) {
        const i = baseP + p;
        const i3 = i * 3;
        const i4 = i * 4;
        const i2 = i * 2;
        posArr[i3] = startX;
        posArr[i3 + 1] = startY;
        posArr[i3 + 2] = startZ;

        axisArr[i3] = axisX;
        axisArr[i3 + 1] = axisY;
        axisArr[i3 + 2] = axisZ;

        colArr[i3] = r;
        colArr[i3 + 1] = g;
        colArr[i3 + 2] = b;

        const radWeight = 0.35 + 0.65 * (((p * 0.381966 + 0.2) % 1 + 1) % 1);
        seedArr[i4 + 2] = swirlRadius * radWeight;

        metaArr[i2] = phaseOffset;
        metaArr[i2 + 1] = energyNorm;
      }
    },
    commit(activeVectorCount, elapsedSec, reducedMotion) {
      const clampedCount = Math.max(0, Math.min(activeVectorCount, maxVectors));
      material.uniforms.uTime.value = elapsedSec;
      material.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
      geometry.setDrawRange(0, clampedCount * particlesPerVector);
      if (clampedCount > 0) {
        posAttr.needsUpdate = true;
        axisAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        seedAttr.needsUpdate = true;
        metaAttr.needsUpdate = true;
      }
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
