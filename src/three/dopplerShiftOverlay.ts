/**
 * 3D Three.js Astrophysical Doppler Shift Visuals:
 * 1. Anisotropic Relativistic Wavefront Discs around each planet:
 *    wavefronts physically compress ahead of the orbital velocity vector (blueshift cyan-blue)
 *    and stretch behind it (redshift crimson-rose) using a custom GLSL ShaderMaterial.
 * 2. Line-of-Sight Fresnel Spectral Aura Spheres:
 *    tinted dynamically in real time by each planet's radial velocity v_r relative to the
 *    live camera position (approaching = blueshift, receding = redshift, transverse = neutral).
 * 3. Host-Star Reflex Radial-Velocity Spectrum Ring:
 *    visualizes the cumulative gravitational wobble pull (m/s) exerted by orbiting planets.
 */

import * as THREE from 'three';
import {
  BodyDopplerTelemetry,
  computeDopplerColorRgb,
  computeStarReflexRadialVelocityMS,
  evaluateBodyDopplerTelemetry,
  SystemDopplerSummary,
} from '../data/dopplerShift';
import { CelestialBodyData, StarSystemData } from '../data/systems';

export interface DopplerBodyFrameInput {
  body: CelestialBodyData;
  worldPos: THREE.Vector3;
  velUnitDir: { x: number; y: number; z: number };
  orbitalSpeedKmS: number;
}

export interface BuiltDopplerShiftOverlay {
  root: THREE.Group;
  update: (
    inputs: DopplerBodyFrameInput[],
    cameraPos: THREE.Vector3,
    focusedBodyId: string | null,
    elapsedSec: number
  ) => SystemDopplerSummary;
  dispose: () => void;
}

const WAVEFRONT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vLocalUv;
  void main() {
    vLocalUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WAVEFRONT_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uBetaVisual;
  uniform float uOpacity;
  uniform vec3 uBlueColor;
  uniform vec3 uRedColor;
  uniform vec3 uNeutralColor;

  varying vec2 vLocalUv;

  void main() {
    float r = length(vLocalUv);
    if (r < 0.18 || r > 1.0) discard;

    // Direction cosine along +X (aligned with planet instantaneous orbital velocity)
    float cosTheta = vLocalUv.x / max(r, 0.0001);

    // Classic Doppler wavefront compression: waves pile up ahead (+X, cosTheta > 0)
    // and stretch out behind (-X, cosTheta < 0).
    float phaseRadius = r * (1.0 + uBetaVisual * cosTheta);
    float wavePhase = phaseRadius * 28.0 - uTime * 4.2;
    float crest = pow(0.5 + 0.5 * cos(wavePhase), 4.0);

    // Smooth radial envelope fading inside planet disk and toward outer boundary
    float innerFade = smoothstep(0.18, 0.34, r);
    float outerFade = pow(1.0 - smoothstep(0.32, 1.0, r), 1.35);

    // Leading hemisphere (+X) = blueshifted compressed waves; trailing (-X) = redshifted stretched waves
    float shiftMix = clamp(cosTheta * (0.45 + uBetaVisual * 1.1), -1.0, 1.0);
    vec3 col = shiftMix >= 0.0
      ? mix(uNeutralColor, uBlueColor, shiftMix)
      : mix(uNeutralColor, uRedColor, -shiftMix);

    float alpha = crest * innerFade * outerFade * uOpacity * (0.55 + 0.45 * abs(cosTheta));
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
  }
`;

const FRESNEL_AURA_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRESNEL_AURA_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uShiftColor;
  uniform float uIntensity;
  uniform float uTime;

  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float rim = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.1);
    float shimmer = 0.88 + 0.12 * sin(uTime * 2.8);
    float alpha = rim * uIntensity * shimmer;
    gl_FragColor = vec4(uShiftColor, clamp(alpha, 0.0, 0.82));
  }
`;

const STAR_REFLEX_VERTEX_SHADER = /* glsl */ `
  varying vec2 vLocalUv;
  void main() {
    vLocalUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STAR_REFLEX_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;

  varying vec2 vLocalUv;

  void main() {
    float r = length(vLocalUv);
    if (r < 0.56 || r > 1.0) discard;
    float ringBand = smoothstep(0.56, 0.72, r) * (1.0 - smoothstep(0.84, 1.0, r));
    float ripple = 0.5 + 0.5 * sin(r * 32.0 - uTime * 3.4);
    float alpha = ringBand * (0.35 + 0.65 * ripple) * uOpacity;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.72));
  }
`;

interface PlanetDopplerRig {
  bodyId: string;
  group: THREE.Group;
  waveMesh: THREE.Mesh;
  waveMaterial: THREE.ShaderMaterial;
  auraMesh: THREE.Mesh;
  auraMaterial: THREE.ShaderMaterial;
  sightLine: THREE.Line;
  sightLineGeom: THREE.BufferGeometry;
  sightLineMat: THREE.LineBasicMaterial;
}

// Reusable scratch math objects (zero per-frame allocations)
const _velVec = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _sideVec = new THREE.Vector3();
const _normalVec = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _losDir = new THREE.Vector3();
const _tipPos = new THREE.Vector3();

export function buildDopplerShiftOverlay(system: StarSystemData): BuiltDopplerShiftOverlay {
  const root = new THREE.Group();
  root.name = `doppler-shift-overlay-${system.id}`;

  const sharedPlaneGeom = new THREE.PlaneGeometry(2, 2, 1, 1);
  // Rotate plane into X-Z orbital plane so local +X aligns directly with orbital velocity
  sharedPlaneGeom.rotateX(-Math.PI / 2);
  const sharedAuraGeom = new THREE.SphereGeometry(1, 24, 18);

  const blueColor = new THREE.Color('#38bdf8');
  const redColor = new THREE.Color('#fb7185');
  const neutralColor = new THREE.Color('#cbd5e1');

  const rigs = new Map<string, PlanetDopplerRig>();

  for (const planet of system.planets) {
    const group = new THREE.Group();
    group.name = `doppler-rig-${planet.id}`;

    const waveRadius = Math.max(1.35, planet.visualRadius * 4.4);
    const waveMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBetaVisual: { value: 0.36 },
        uOpacity: { value: 0.62 },
        uBlueColor: { value: blueColor.clone() },
        uRedColor: { value: redColor.clone() },
        uNeutralColor: { value: neutralColor.clone() },
      },
      vertexShader: WAVEFRONT_VERTEX_SHADER,
      fragmentShader: WAVEFRONT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const waveMesh = new THREE.Mesh(sharedPlaneGeom, waveMaterial);
    waveMesh.scale.setScalar(waveRadius);
    waveMesh.renderOrder = 6;
    group.add(waveMesh);

    const auraMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uShiftColor: { value: neutralColor.clone() },
        uIntensity: { value: 0.55 },
        uTime: { value: 0 },
      },
      vertexShader: FRESNEL_AURA_VERTEX_SHADER,
      fragmentShader: FRESNEL_AURA_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
    const auraMesh = new THREE.Mesh(sharedAuraGeom, auraMaterial);
    auraMesh.scale.setScalar(Math.max(0.24, planet.visualRadius * 1.48));
    auraMesh.renderOrder = 7;
    group.add(auraMesh);

    // Line-of-sight radial velocity indicator segment radiating toward/away from observer
    const linePositions = new Float32Array(6);
    const sightLineGeom = new THREE.BufferGeometry();
    sightLineGeom.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const sightLineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const sightLine = new THREE.Line(sightLineGeom, sightLineMat);
    sightLine.frustumCulled = false;
    sightLine.renderOrder = 7;
    root.add(sightLine);

    root.add(group);
    rigs.set(planet.id, {
      bodyId: planet.id,
      group,
      waveMesh,
      waveMaterial,
      auraMesh,
      auraMaterial,
      sightLine,
      sightLineGeom,
      sightLineMat,
    });
  }

  // Host star radial-velocity reflex spectrum halo ring
  const starRingGeom = new THREE.PlaneGeometry(2, 2, 1, 1);
  starRingGeom.rotateX(-Math.PI / 2);
  const starRingMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: neutralColor.clone() },
      uOpacity: { value: 0.45 },
    },
    vertexShader: STAR_REFLEX_VERTEX_SHADER,
    fragmentShader: STAR_REFLEX_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const starRingMesh = new THREE.Mesh(starRingGeom, starRingMat);
  starRingMesh.scale.setScalar(Math.max(1.8, system.star.visualRadius * 2.55));
  starRingMesh.renderOrder = 5;
  root.add(starRingMesh);

  const update = (
    inputs: DopplerBodyFrameInput[],
    cameraPos: THREE.Vector3,
    focusedBodyId: string | null,
    elapsedSec: number
  ): SystemDopplerSummary => {
    let maxOrbitalSpeedKmS = 12;
    for (const item of inputs) {
      if (item.orbitalSpeedKmS > maxOrbitalSpeedKmS) {
        maxOrbitalSpeedKmS = item.orbitalSpeedKmS;
      }
    }

    const bodyTelemetries: BodyDopplerTelemetry[] = [];

    for (const item of inputs) {
      const rig = rigs.get(item.body.id);
      const telemetry = evaluateBodyDopplerTelemetry(
        item.body,
        item.worldPos,
        item.velUnitDir,
        item.orbitalSpeedKmS,
        cameraPos,
        maxOrbitalSpeedKmS
      );
      bodyTelemetries.push(telemetry);

      if (!rig) continue;

      rig.group.position.copy(item.worldPos);

      // Orient wavefront disc so local +X points along instantaneous orbital velocity
      _velVec.set(item.velUnitDir.x, item.velUnitDir.y, item.velUnitDir.z);
      if (_velVec.lengthSq() > 1e-6) {
        _velVec.normalize();
        _sideVec.crossVectors(_upVec, _velVec);
        if (_sideVec.lengthSq() < 1e-5) {
          _sideVec.set(0, 0, 1);
        } else {
          _sideVec.normalize();
        }
        _normalVec.crossVectors(_velVec, _sideVec).normalize();
        _rotMat.makeBasis(_velVec, _normalVec, _sideVec);
        rig.waveMesh.quaternion.setFromRotationMatrix(_rotMat);
      }

      const isFocused = focusedBodyId === item.body.id;
      const speedNorm = Math.min(1, item.orbitalSpeedKmS / Math.max(12, maxOrbitalSpeedKmS));
      rig.waveMaterial.uniforms.uTime.value = elapsedSec;
      rig.waveMaterial.uniforms.uBetaVisual.value = 0.22 + speedNorm * 0.36;
      rig.waveMaterial.uniforms.uOpacity.value = isFocused ? 0.78 : focusedBodyId ? 0.34 : 0.56;

      // Dynamic line-of-sight Fresnel spectral tint
      const rgb = computeDopplerColorRgb(telemetry.normalizedShift);
      rig.auraMaterial.uniforms.uShiftColor.value.setRGB(rgb.r, rgb.g, rgb.b);
      rig.auraMaterial.uniforms.uTime.value = elapsedSec;
      const shiftMag = Math.abs(telemetry.normalizedShift);
      rig.auraMaterial.uniforms.uIntensity.value =
        (isFocused ? 0.72 : 0.48) * (0.28 + 0.72 * shiftMag);

      // Line-of-sight radial velocity pointer segment (approaching points toward camera; receding away)
      const showSightLine = shiftMag > 0.08 && (!focusedBodyId || isFocused);
      rig.sightLine.visible = showSightLine;
      if (showSightLine) {
        _losDir.subVectors(item.worldPos, cameraPos);
        if (_losDir.lengthSq() > 1e-6) {
          _losDir.normalize();
          const sign = telemetry.radialVelocityKmS >= 0 ? 1 : -1;
          const beamLen =
            Math.max(1.1, item.body.visualRadius * 2.2) + shiftMag * (isFocused ? 3.2 : 2.1);
          _tipPos.copy(item.worldPos).addScaledVector(_losDir, sign * beamLen);
          const posAttr = rig.sightLineGeom.getAttribute('position') as THREE.BufferAttribute;
          posAttr.setXYZ(0, item.worldPos.x, item.worldPos.y, item.worldPos.z);
          posAttr.setXYZ(1, _tipPos.x, _tipPos.y, _tipPos.z);
          posAttr.needsUpdate = true;
          rig.sightLineMat.color.setRGB(rgb.r, rgb.g, rgb.b);
          rig.sightLineMat.opacity = isFocused ? 0.85 : 0.52;
        }
      }
    }

    const starReflexRvMS = computeStarReflexRadialVelocityMS(system, bodyTelemetries);
    const starNormShift = Math.max(-1, Math.min(1, starReflexRvMS / 15));
    const starRgb = computeDopplerColorRgb(starNormShift);
    starRingMat.uniforms.uTime.value = elapsedSec;
    starRingMat.uniforms.uColor.value.setRGB(starRgb.r, starRgb.g, starRgb.b);
    starRingMat.uniforms.uOpacity.value = 0.28 + Math.min(0.42, Math.abs(starNormShift) * 0.42);

    // Choose featured body: focused planet if present, otherwise strongest |v_r| planet
    let featured: BodyDopplerTelemetry | null = null;
    if (focusedBodyId) {
      featured = bodyTelemetries.find((b) => b.bodyId === focusedBodyId) ?? null;
    }
    if (!featured && bodyTelemetries.length > 0) {
      featured = bodyTelemetries.reduce((best, cur) =>
        Math.abs(cur.radialVelocityKmS) > Math.abs(best.radialVelocityKmS) ? cur : best
      );
    }

    return {
      featured,
      bodies: bodyTelemetries,
      starReflexRvMS,
      maxOrbitalSpeedKmS,
    };
  };

  const dispose = () => {
    sharedPlaneGeom.dispose();
    sharedAuraGeom.dispose();
    starRingGeom.dispose();
    starRingMat.dispose();
    for (const rig of rigs.values()) {
      rig.waveMaterial.dispose();
      rig.auraMaterial.dispose();
      rig.sightLineGeom.dispose();
      rig.sightLineMat.dispose();
    }
    rigs.clear();
  };

  return { root, update, dispose };
}
