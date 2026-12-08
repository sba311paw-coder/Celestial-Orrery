/**
 * 3D Three.js Solar Ejecta Visuals:
 * 1. Magnetic Prominence Loops (animated GLSL plasma arches anchored to active latitudes)
 * 2. Expanding Coronal Mass Ejection (CME) Shockwave Shells (Fresnel plasma fronts)
 * 3. High-Velocity Ionized Ejecta Particle Streams (Parker-spiral curved plasma plumes)
 */

import * as THREE from 'three';
import {
  buildCmeWaveSpecs,
  buildProminenceSpecs,
  computeSolarEjectaProfile,
  evaluateParkerEjectaPosition,
  SolarEjectaProfile,
} from '../data/solarEjecta';
import { StarSystemData } from '../data/systems';

export interface BuiltSolarEjectaOverlay {
  root: THREE.Group;
  profile: SolarEjectaProfile;
  update: (elapsedSec: number, dt: number, sunIntensity: number) => void;
  dispose: () => void;
}

const PROMINENCE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PROMINENCE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uIntensity;
  uniform vec3 uCoreColor;
  uniform vec3 uMidColor;
  uniform vec3 uOuterColor;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    // Taper visibility smoothly at footpoints anchored in the photosphere
    float archMask = sin(vUv.x * 3.14159265);
    float flow1 = 0.5 + 0.5 * sin(vUv.x * 18.0 - uTime * 2.6 + uPhase);
    float flow2 = 0.5 + 0.5 * sin(vUv.x * 31.0 + uTime * 3.8 - uPhase * 1.4 + vUv.y * 6.2831);
    float filament = mix(0.45, 1.0, flow1 * 0.65 + flow2 * 0.35);

    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float coreGlow = pow(clamp(ndv, 0.0, 1.0), 1.35);

    vec3 col = mix(uOuterColor, uMidColor, clamp(filament * 0.85, 0.0, 1.0));
    col = mix(col, uCoreColor, coreGlow * 0.72);

    float pulse = 0.78 + 0.22 * sin(uTime * 1.55 + uPhase);
    float alpha = pow(archMask, 0.72) * (0.28 + 0.62 * coreGlow) * filament * pulse * uIntensity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

const CME_SHOCK_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CME_SHOCK_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uIntensity;
  uniform vec3 uCoreColor;
  uniform vec3 uMidColor;
  uniform vec3 uOuterColor;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    // vUv.y = 0 at apex of shock cap, 1 at skirt rim
    float capFade = smoothstep(1.0, 0.12, vUv.y);
    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float rim = pow(1.0 - clamp(ndv, 0.0, 1.0), 1.45);

    float ripple = 0.72 + 0.28 * sin(vUv.x * 25.1327 + uTime * 2.4 + vUv.y * 10.0);
    float lifecycle = smoothstep(0.0, 0.14, uProgress) * pow(1.0 - clamp(uProgress, 0.0, 1.0), 1.35);

    vec3 col = mix(uCoreColor, uMidColor, clamp(uProgress * 1.15, 0.0, 1.0));
    col = mix(col, uOuterColor, clamp(vUv.y * 0.75 + uProgress * 0.45, 0.0, 1.0));

    float alpha = capFade * (0.22 + 0.78 * rim) * ripple * lifecycle * 0.62 * uIntensity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));
  }
`;

const EJECTA_POINTS_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;

  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.5, -mvPos.z);
    gl_PointSize = clamp(aSize * (210.0 / dist), 1.5, 22.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const EJECTA_POINTS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uIntensity;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d);
    if (r > 0.5) discard;
    float glow = pow(1.0 - r * 2.0, 1.85);
    gl_FragColor = vec4(vColor, clamp(glow * vAlpha * uIntensity, 0.0, 0.9));
  }
`;

// Reusable module-scope scratch vectors (zero GC inside animation loop)
const _scratchDir = new THREE.Vector3();
const _scratchUp = new THREE.Vector3(0, 1, 0);
const _scratchQuat = new THREE.Quaternion();
const _scratchColor = new THREE.Color();

export function buildSolarEjectaOverlay(system: StarSystemData): BuiltSolarEjectaOverlay {
  const profile = computeSolarEjectaProfile(system);
  const starR = system.star.visualRadius;

  const root = new THREE.Group();
  root.name = `solar-ejecta-${system.id}`;

  const coreColor = new THREE.Color(profile.coreColorHex);
  const midColor = new THREE.Color(profile.midColorHex);
  const outerColor = new THREE.Color(profile.outerColorHex);

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];

  // ── 1. Magnetic Prominence Loops ───────────────────────────────────────────
  const prominenceSpecs = buildProminenceSpecs(profile.prominenceCount, system.id.length * 13 + 7);
  const prominenceMaterials: THREE.ShaderMaterial[] = [];

  for (const spec of prominenceSpecs) {
    const halfSpan = spec.spanRad * 0.5;
    const pts: THREE.Vector3[] = [];
    const steps = 22;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0..1 along arch
      const az = spec.azimuthRad + (t - 0.5) * spec.spanRad;
      const lat = spec.latitudeRad + Math.sin(t * Math.PI) * Math.sin(spec.tiltRad) * halfSpan * 0.65;
      const archLift = Math.sin(t * Math.PI);
      const r = starR * (0.98 + archLift * spec.archHeightScale);
      const cosLat = Math.cos(lat);
      pts.push(new THREE.Vector3(r * cosLat * Math.cos(az), r * Math.sin(lat), r * cosLat * Math.sin(az)));
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeRadius = Math.max(0.055, starR * 0.026);
    const tubeGeo = new THREE.TubeGeometry(curve, 44, tubeRadius, 8, false);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: spec.phaseOffset },
        uIntensity: { value: 1.0 },
        uCoreColor: { value: coreColor.clone() },
        uMidColor: { value: midColor.clone() },
        uOuterColor: { value: outerColor.clone() },
      },
      vertexShader: PROMINENCE_VERTEX_SHADER,
      fragmentShader: PROMINENCE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(tubeGeo, mat);
    mesh.renderOrder = 14;
    root.add(mesh);
    disposableGeometries.push(tubeGeo);
    disposableMaterials.push(mat);
    prominenceMaterials.push(mat);
  }

  // ── 2. Expanding CME Bow-Shock Wavefronts ──────────────────────────────────
  const cmeSpecs = buildCmeWaveSpecs(profile.cmeWaveCount, system.id.length * 19 + 29);
  const cmeWaves: Array<{
    mesh: THREE.Mesh;
    material: THREE.ShaderMaterial;
    azimuthRad: number;
    latitudeRad: number;
    phaseOffset: number;
    cycleSeconds: number;
  }> = [];

  for (const spec of cmeSpecs) {
    // Spherical cap oriented along +Y, then rotated to active region direction
    const capGeo = new THREE.SphereGeometry(
      1.0,
      28,
      16,
      0,
      Math.PI * 2,
      0,
      spec.coneHalfAngleRad
    );
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: spec.phaseOffset },
        uIntensity: { value: 1.0 },
        uCoreColor: { value: coreColor.clone() },
        uMidColor: { value: midColor.clone() },
        uOuterColor: { value: outerColor.clone() },
      },
      vertexShader: CME_SHOCK_VERTEX_SHADER,
      fragmentShader: CME_SHOCK_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(capGeo, mat);
    const cosLat = Math.cos(spec.latitudeRad);
    _scratchDir
      .set(
        cosLat * Math.cos(spec.azimuthRad),
        Math.sin(spec.latitudeRad),
        cosLat * Math.sin(spec.azimuthRad)
      )
      .normalize();
    _scratchQuat.setFromUnitVectors(_scratchUp, _scratchDir);
    mesh.quaternion.copy(_scratchQuat);
    mesh.renderOrder = 15;
    root.add(mesh);

    disposableGeometries.push(capGeo);
    disposableMaterials.push(mat);
    cmeWaves.push({
      mesh,
      material: mat,
      azimuthRad: spec.azimuthRad,
      latitudeRad: spec.latitudeRad,
      phaseOffset: spec.phaseOffset,
      cycleSeconds: spec.cycleSeconds,
    });
  }

  // ── 3. Parker-Spiral High-Velocity Plasma Ejecta Particle Streams ──────────
  const count = profile.particleCount;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);

  const particleMeta: Array<{
    azimuthRad: number;
    latitudeRad: number;
    speedMul: number;
    phaseOffset: number;
    baseSize: number;
    twistRad: number;
  }> = [];

  for (let i = 0; i < count; i++) {
    // Cluster 70% of particles into eruptive CME streams and 30% into ambient coronal wind
    const inStream = i % 10 < 7;
    const hostWave = cmeSpecs[i % cmeSpecs.length];
    const spreadAz = ((Math.sin(i * 19.31) * 43758.5453) % 1);
    const spreadLat = ((Math.sin(i * 37.73) * 24634.6345) % 1);
    const seedPhase = Math.abs((Math.sin(i * 71.17) * 19191.191) % 1);

    const azimuthRad = inStream
      ? hostWave.azimuthRad + spreadAz * 0.42
      : (i / count) * Math.PI * 2 + spreadAz * 0.25;
    const latitudeRad = inStream
      ? hostWave.latitudeRad + spreadLat * 0.28
      : spreadLat * 0.55;

    particleMeta.push({
      azimuthRad,
      latitudeRad,
      speedMul: inStream ? 0.85 + Math.abs(spreadAz) * 0.45 : 0.55 + Math.abs(spreadLat) * 0.35,
      phaseOffset: seedPhase,
      baseSize: inStream ? 1.45 + Math.abs(spreadLat) * 1.9 : 1.0 + Math.abs(spreadAz) * 1.1,
      twistRad: 0.42 + Math.abs(spreadAz) * 0.28,
    });
  }

  const particleGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  particleGeo.setAttribute('position', posAttr);
  particleGeo.setAttribute('aColor', colAttr);
  particleGeo.setAttribute('aSize', sizeAttr);
  particleGeo.setAttribute('aAlpha', alphaAttr);

  const particleMat = new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 1.0 },
    },
    vertexShader: EJECTA_POINTS_VERTEX_SHADER,
    fragmentShader: EJECTA_POINTS_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const particlePoints = new THREE.Points(particleGeo, particleMat);
  particlePoints.frustumCulled = false;
  particlePoints.renderOrder = 16;
  root.add(particlePoints);
  disposableGeometries.push(particleGeo);
  disposableMaterials.push(particleMat);

  let localTime = 0;

  const update = (_elapsedSec: number, dt: number, sunIntensity: number) => {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    localTime += safeDt * profile.activityFactor;
    const visualGain = Math.max(0.45, Math.min(1.5, 0.72 + sunIntensity * 0.36));

    // Gently rotate magnetic active regions with stellar rotation
    root.rotation.y = localTime * 0.055;

    for (const mat of prominenceMaterials) {
      mat.uniforms.uTime.value = localTime;
      mat.uniforms.uIntensity.value = visualGain;
    }

    for (const wave of cmeWaves) {
      const progress = ((localTime / wave.cycleSeconds) + wave.phaseOffset) % 1;
      const eased = Math.pow(progress, 0.78);
      const radius = starR * 1.05 + (profile.maxReachScene - starR * 1.05) * eased;
      wave.mesh.scale.setScalar(radius);
      wave.material.uniforms.uTime.value = localTime;
      wave.material.uniforms.uProgress.value = progress;
      wave.material.uniforms.uIntensity.value = visualGain;
    }

    particleMat.uniforms.uIntensity.value = visualGain;

    for (let i = 0; i < count; i++) {
      const m = particleMeta[i];
      const u = ((localTime * 0.11 * m.speedMul) + m.phaseOffset) % 1;
      const [px, py, pz] = evaluateParkerEjectaPosition(
        u,
        starR,
        profile.maxReachScene,
        m.azimuthRad,
        m.latitudeRad,
        m.twistRad
      );

      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;

      // Color shifts from incandescent core -> mid plasma -> deep crimson/amber tail
      if (u < 0.32) {
        _scratchColor.copy(coreColor).lerp(midColor, u / 0.32);
      } else {
        _scratchColor.copy(midColor).lerp(outerColor, (u - 0.32) / 0.68);
      }
      colors[i * 3] = _scratchColor.r;
      colors[i * 3 + 1] = _scratchColor.g;
      colors[i * 3 + 2] = _scratchColor.b;

      const lifeAlpha = Math.sin(Math.min(1, u * 5.5) * Math.PI * 0.5) * Math.pow(1 - u, 1.35);
      alphas[i] = lifeAlpha * 0.85;
      sizes[i] = m.baseSize * (0.75 + u * 1.35);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  };

  // Seed initial geometry frame immediately
  update(0, 0.016, 1.0);

  const dispose = () => {
    for (const geo of disposableGeometries) geo.dispose();
    for (const mat of disposableMaterials) mat.dispose();
  };

  return { root, profile, update, dispose };
}
