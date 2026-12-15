import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const HighSpeedStreakShader = {
  name: 'HighSpeedStreakShader',

  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uAspect: { value: 16 / 9 },
    uStarUv: { value: new THREE.Vector2(0.5, 0.5) },
    uAxisX: { value: new THREE.Vector2(0.1, 0.0) },
    uAxisZ: { value: new THREE.Vector2(0.0, -0.1) },
    uStreakIntensity: { value: 0.0 },
    uStressIntensity: { value: 0.0 },
    uDirectionSign: { value: 1.0 },
    uTime: { value: 0.0 },
  },

  vertexShader: /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tDiffuse;
    uniform float uAspect;
    uniform vec2 uStarUv;
    uniform vec2 uAxisX;
    uniform vec2 uAxisZ;
    uniform float uStreakIntensity;
    uniform float uStressIntensity;
    uniform float uDirectionSign;
    uniform float uTime;

    varying vec2 vUv;

    float hdrLum(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    vec3 temporalStressPalette(float t) {
      // Smooth temporal cycling: cyan -> violet -> crimson-magenta -> amber -> cyan
      vec3 a = vec3(0.55, 0.42, 0.62);
      vec3 b = vec3(0.45, 0.42, 0.38);
      vec3 c = vec3(1.0, 1.0, 1.0);
      vec3 d = vec3(0.12, 0.58, 0.85);
      return clamp(a + b * cos(6.2831853 * (c * t + d)), vec3(0.08), vec3(1.25));
    }

    vec2 computeProjectedOrbitalTangent(vec2 deltaUv) {
      // M = [uAxisX, uAxisZ] maps ecliptic (x, z) -> screen UV offset around uStarUv
      float det = uAxisX.x * uAxisZ.y - uAxisX.y * uAxisZ.x;
      vec2 fallbackAxis = length(uAxisX) >= length(uAxisZ) ? uAxisX : uAxisZ;
      vec2 safeFallback = length(fallbackAxis) > 0.0001
        ? normalize(fallbackAxis)
        : vec2(1.0, 0.0);

      // Inverse-adjugate mapping (scaled by sign(det) to preserve orbital handedness)
      float signDet = det >= 0.0 ? 1.0 : -1.0;
      vec2 eclXZ = vec2(
        uAxisZ.y * deltaUv.x - uAxisZ.x * deltaUv.y,
        -uAxisX.y * deltaUv.x + uAxisX.x * deltaUv.y
      ) * signDet;

      // Forward Keplerian tangent in (x, z) is (-z, x)
      vec2 velScreen = uAxisX * (-eclXZ.y) + uAxisZ * eclXZ.x;
      float vLen = length(velScreen);

      // Blend cleanly to ecliptic axis when camera views plane nearly edge-on
      float planeOpen = smoothstep(0.00008, 0.0006, abs(det));
      vec2 tangentDir = vLen > 0.00001 ? velScreen / vLen : safeFallback;
      return normalize(mix(safeFallback, tangentDir, planeOpen)) * uDirectionSign;
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);

      if (uStreakIntensity <= 0.003 && uStressIntensity <= 0.003) {
        gl_FragColor = base;
        return;
      }

      vec2 deltaStar = vUv - uStarUv;
      vec2 deltaAspect = deltaStar * vec2(uAspect, 1.0);
      float distFromStar = length(deltaAspect);

      // Keep central star core crisp while planets, rings & orbital trails streak vividly
      float coreProtect = smoothstep(0.025, 0.11, distFromStar);
      vec2 orbTangent = computeProjectedOrbitalTangent(deltaStar);

      // Aspect-correct streak length scales with orbital radius, speed intensity, and >500x stress overdrive
      float radiusGain = clamp(0.45 + distFromStar * 1.45, 0.45, 1.35);
      float maxStep = (0.018 + 0.048 * uStreakIntensity + 0.026 * uStressIntensity) * radiusGain * (0.28 + 0.72 * coreProtect);

      vec3 streakAccum = vec3(0.0);
      float weightAccum = 0.0;

      // 12 directional taps: 10 trailing wake behind motion (-orbTangent), 2 slight forward smear (+orbTangent)
      for (int i = -2; i <= 9; i++) {
        float fi = float(i);
        float tNorm = fi < 0.0 ? abs(fi) / 2.5 : fi / 9.0;
        vec2 sampleUv = clamp(vUv - orbTangent * (fi / 9.0) * maxStep, vec2(0.001), vec2(0.999));
        vec3 tap = texture2D(tDiffuse, sampleUv).rgb;

        float lum = hdrLum(tap);
        // Emphasize illuminated planetary crescents, moons, orbital trails & bright stars
        float brightGate = smoothstep(0.07, 0.48, lum);
        float falloff = exp(-tNorm * (fi < 0.0 ? 2.6 : 1.75));
        float w = falloff * (0.25 + 1.35 * brightGate);

        streakAccum += tap * w;
        weightAccum += w;
      }

      vec3 blurredOrbital = streakAccum / max(weightAccum, 0.001);

      // Subtle peripheral radial star-warp streaks at extreme playback speeds (> 0.5)
      vec2 centerDelta = vUv - vec2(0.5);
      float edgeMask = smoothstep(0.22, 0.68, length(centerDelta * vec2(uAspect, 1.0)));
      float radialStrength = smoothstep(0.42, 1.0, uStreakIntensity) * edgeMask;
      vec3 radialAccum = vec3(0.0);
      if (radialStrength > 0.01) {
        vec2 radDir = normalize(centerDelta + vec2(0.0001));
        for (int r = 1; r <= 4; r++) {
          float fr = float(r) / 4.0;
          vec2 rUv = clamp(vUv - radDir * fr * 0.024 * radialStrength, vec2(0.001), vec2(0.999));
          vec3 rTap = texture2D(tDiffuse, rUv).rgb;
          float rLum = smoothstep(0.22, 0.85, hdrLum(rTap));
          radialAccum += rTap * rLum * (1.0 - fr * 0.65);
        }
        radialAccum *= 0.28 * radialStrength;
      }

      // Cool cyan-electric time-warp accent on high-intensity trails
      vec3 trailBoost = max(vec3(0.0), blurredOrbital - base.rgb) * vec3(0.88, 0.96, 1.12);
      float blendAmt = clamp(uStreakIntensity * (0.35 + 0.45 * coreProtect), 0.0, 0.78);
      vec3 finalRgb = mix(base.rgb, blurredOrbital, blendAmt * 0.68) + trailBoost * (0.42 * uStreakIntensity) + radialAccum;

      // Temporal Color-Shifting Stress Bloom (activates specifically > 500x playback speed)
      if (uStressIntensity > 0.003) {
        vec2 perp = vec2(-orbTangent.y, orbTangent.x);
        float disp = (0.003 + 0.0085 * uStressIntensity) * (0.35 + 0.65 * coreProtect);

        // Chromatic shearing along stressed orbital tangents
        vec3 shearR = texture2D(tDiffuse, clamp(vUv - orbTangent * disp * 1.4 + perp * disp * 0.45, vec2(0.001), vec2(0.999))).rgb;
        vec3 shearB = texture2D(tDiffuse, clamp(vUv + orbTangent * disp * 1.1 - perp * disp * 0.45, vec2(0.001), vec2(0.999))).rgb;

        // Multi-tap soft orthogonal trajectory bloom halo
        vec3 halo = vec3(0.0);
        for (int h = -2; h <= 2; h++) {
          float fh = float(h);
          vec2 hUv = clamp(vUv + perp * fh * (0.0022 + 0.004 * uStressIntensity), vec2(0.001), vec2(0.999));
          vec3 hTap = texture2D(tDiffuse, hUv).rgb;
          float hGate = smoothstep(0.04, 0.34, hdrLum(hTap));
          halo += hTap * hGate * exp(-fh * fh * 0.42);
        }
        halo /= 2.8;

        // Traveling temporal stress wave around orbital azimuth and radius
        float azim = atan(deltaAspect.y, deltaAspect.x) / 6.2831853;
        float phase = uTime * (0.42 + 0.35 * uStressIntensity)
          + distFromStar * 1.45
          - azim * 1.5 * uDirectionSign;
        vec3 stressHue = temporalStressPalette(phase);
        vec3 secondaryHue = temporalStressPalette(phase + 0.36);

        // Isolate orbital trajectories, trailing wakes, and moving planetary highlights
        float trajLum = max(hdrLum(blurredOrbital), hdrLum(halo));
        float trajMask = smoothstep(0.032, 0.28, trajLum) * (0.25 + 0.75 * coreProtect);
        float shearDiff = length(shearR - shearB);

        vec3 stressBloom =
          (halo * stressHue * 1.35 +
            max(vec3(0.0), blurredOrbital - base.rgb * 0.5) * secondaryHue * 0.95 +
            vec3(shearR.r, 0.0, shearB.b) * secondaryHue * (0.45 + 0.55 * shearDiff)) *
          trajMask *
          uStressIntensity *
          0.95;

        // Soft HDR compression before OutputPass ACESFilmic tone-mapping
        finalRgb += stressBloom / (1.0 + stressBloom * 0.25);
      }

      gl_FragColor = vec4(finalRgb, base.a);
    }
  `,
};

export interface HighSpeedStreakUpdateParams {
  aspect: number;
  starUvX: number;
  starUvY: number;
  axisX: number;
  axisXy: number;
  axisZ: number;
  axisZy: number;
  streakIntensity: number;
  stressIntensity: number;
  directionSign: number;
  timeSec: number;
}

export interface HighSpeedStreakTargetParams {
  /** High-speed streaks are ONLY allowed during the Fast Forward event warp feature. */
  fastForwardActive: boolean;
  /** Suppress streaks in non-system views (Galaxy, Star Cluster, Real size, Interior dive). */
  suppressed?: boolean;
  /** Instantaneous simulation rate in days/sec during Fast Forward warp. */
  absSpeedDaysPerSec: number;
  /** Shortest planetary orbital period in the active system (days). */
  minSystemPeriodDays: number;
}

export interface HighSpeedStreakTargetResult {
  allowed: boolean;
  targetStreak: number;
  targetStress: number;
}

/**
 * Pure policy rule for the high-speed orbital streak post-processing pass.
 * Streaks MUST ONLY activate during Fast Forward warp — never after Restore speed
 * or during ordinary simulation playback.
 */
export function computeHighSpeedStreakTargets(
  params: HighSpeedStreakTargetParams
): HighSpeedStreakTargetResult {
  if (!params.fastForwardActive || params.suppressed) {
    return { allowed: false, targetStreak: 0, targetStress: 0 };
  }
  const absSpeed = Math.abs(params.absSpeedDaysPerSec);
  if (!Number.isFinite(absSpeed) || absSpeed <= 1e-3) {
    return { allowed: false, targetStreak: 0, targetStress: 0 };
  }
  const revPerSec = absSpeed / Math.max(0.2, params.minSystemPeriodDays);
  const sysSpeedNorm = THREE.MathUtils.smoothstep(revPerSec, 0.35, 3.2);
  const absSpeedNorm = THREE.MathUtils.smoothstep(absSpeed, 35, 320);
  const targetStreak = Math.max(sysSpeedNorm, absSpeedNorm * 0.85);
  const targetStress =
    absSpeed > 500
      ? THREE.MathUtils.clamp(0.28 + 0.72 * THREE.MathUtils.smoothstep(absSpeed, 500, 700), 0, 1)
      : 0;
  return {
    allowed: targetStreak > 0.004 || targetStress > 0.004,
    targetStreak,
    targetStress,
  };
}

export interface BuiltHighSpeedStreakPass {
  pass: ShaderPass;
  update: (params: HighSpeedStreakUpdateParams) => void;
  dispose: () => void;
}

export function buildHighSpeedStreakPass(): BuiltHighSpeedStreakPass {
  const pass = new ShaderPass(HighSpeedStreakShader);

  return {
    pass,
    update: ({
      aspect,
      starUvX,
      starUvY,
      axisX,
      axisXy,
      axisZ,
      axisZy,
      streakIntensity,
      stressIntensity,
      directionSign,
      timeSec,
    }) => {
      pass.uniforms.uAspect.value = Math.max(0.25, aspect);
      (pass.uniforms.uStarUv.value as THREE.Vector2).set(starUvX, starUvY);
      (pass.uniforms.uAxisX.value as THREE.Vector2).set(axisX, axisXy);
      (pass.uniforms.uAxisZ.value as THREE.Vector2).set(axisZ, axisZy);
      pass.uniforms.uStreakIntensity.value = streakIntensity;
      pass.uniforms.uStressIntensity.value = stressIntensity;
      pass.uniforms.uDirectionSign.value = directionSign;
      pass.uniforms.uTime.value = timeSec;
    },
    dispose: () => {
      pass.dispose();
    },
  };
}
