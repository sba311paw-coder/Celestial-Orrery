import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const MAX_FLARE_STARS = 8;

export interface StellarFlareEmitter {
  /** Projected UV coordinate [0..1] */
  uvX: number;
  uvY: number;
  /** Final luminance-class & camera-angle flare brightness [0..2.2] */
  brightness: number;
  /** Apparent angular + luminosity-class reach scale [0.28..1.85] */
  flareScale: number;
  /** Aperture diffraction starburst gain */
  diffractionWeight: number;
  /** Horizontal anamorphic streak gain */
  anamorphicWeight: number;
  /** Off-axis hexagonal/circular internal optical ghost gain */
  ghostWeight: number;
  /** Chromatic RGB iris dispersion amount */
  chromaticDispersion: number;
  /** Camera-angle starburst rotation angle (radians) */
  angleRoll: number;
  /** Camera forward alignment dot product [0..1] */
  alignment: number;
  /** Ecliptic grazing factor [0.4..1.0] */
  eclipticFactor: number;
  /** 1.0 for host star (full ghost train + halo), 0.0 for cluster stars */
  isPrimary: number;
  /** Spectral core hex color */
  coreHex: string;
  /** Spectral flare/corona hex color */
  flareHex: string;
}

export interface StellarLensFlarePassUpdate {
  enabled: boolean;
  aspect: number;
  texelWidth: number;
  texelHeight: number;
  timeSec: number;
  /** Strength of true post-bloom HDR horizontal anamorphic streak convolution [0..2] */
  hdrConvolutionGain: number;
  /** Primary star HDR threshold for horizontal streak extraction */
  hdrStreakThreshold: number;
  /** Active luminous star emitters (up to MAX_FLARE_STARS, zero-GC pre-allocated array) */
  emitters: readonly StellarFlareEmitter[];
  emitterCount: number;
}

export interface BuiltStellarLensFlarePass {
  pass: ShaderPass;
  update: (params: StellarLensFlarePassUpdate) => void;
  dispose: () => void;
}

function createInitialVec4Array(): THREE.Vector4[] {
  return Array.from({ length: MAX_FLARE_STARS }, () => new THREE.Vector4(0.5, 0.5, 0, 1));
}

function createInitialColorArray(hex: string): THREE.Color[] {
  return Array.from({ length: MAX_FLARE_STARS }, () => new THREE.Color(hex));
}

export const StellarLensFlareShader = {
  name: 'StellarLensFlareShader',

  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uAspect: { value: 16 / 9 },
    uTime: { value: 0.0 },
    uStarCount: { value: 0 },
    uHdrConvGain: { value: 0.0 },
    uHdrThreshold: { value: 0.84 },
    uStarPosData: { value: createInitialVec4Array() },
    uStarOpticsData: { value: createInitialVec4Array() },
    uStarAngleData: { value: createInitialVec4Array() },
    uStarCoreColors: { value: createInitialColorArray('#fff5d6') },
    uStarFlareColors: { value: createInitialColorArray('#fbbf24') },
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

    #define MAX_FLARE_STARS 8

    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform float uAspect;
    uniform float uTime;
    uniform int uStarCount;
    uniform float uHdrConvGain;
    uniform float uHdrThreshold;

    // x: uvX, y: uvY, z: brightness, w: flareScale
    uniform vec4 uStarPosData[MAX_FLARE_STARS];
    // x: diffractionWeight, y: anamorphicWeight, z: ghostWeight, w: chromaticDispersion
    uniform vec4 uStarOpticsData[MAX_FLARE_STARS];
    // x: angleRoll, y: alignment, z: eclipticFactor, w: isPrimary
    uniform vec4 uStarAngleData[MAX_FLARE_STARS];
    uniform vec3 uStarCoreColors[MAX_FLARE_STARS];
    uniform vec3 uStarFlareColors[MAX_FLARE_STARS];

    varying vec2 vUv;

    float hdrLuminance(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    vec3 extractBrightHdr(vec2 sampleUv, float threshold) {
      vec2 clamped = clamp(sampleUv, vec2(0.001), vec2(0.999));
      vec3 c = texture2D(tDiffuse, clamped).rgb;
      float lum = hdrLuminance(c);
      float excess = max(0.0, lum - threshold);
      float scale = excess / max(lum, 0.0001);
      return c * scale;
    }

    float hexDist(vec2 p) {
      p = abs(p);
      return max(p.x * 0.8660254 + p.y * 0.5, p.y);
    }

    float softHexGhost(vec2 p, vec2 center, float radius, float edgeSoftness) {
      vec2 q = (p - center) / max(0.0001, radius);
      float d = hexDist(q);
      float body = 1.0 - smoothstep(1.0 - edgeSoftness, 1.0, d);
      float rim = smoothstep(0.68, 0.94, d) * (1.0 - smoothstep(0.94, 1.02, d));
      return body * 0.42 + rim * 0.62;
    }

    float softCircleGhost(vec2 p, vec2 center, float radius) {
      float d = length(p - center) / max(0.0001, radius);
      float core = exp(-d * d * 2.8);
      float ring = smoothstep(0.72, 0.92, d) * (1.0 - smoothstep(0.92, 1.06, d));
      return core * 0.34 + ring * 0.44;
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);

      if (uStarCount <= 0 && uHdrConvGain <= 0.002) {
        gl_FragColor = base;
        return;
      }

      vec3 totalFlare = vec3(0.0);

      // 1. Soft, star-gated post-bloom HDR horizontal streak convolution.
      //    Uses a tight 25-tap Gaussian kernel (small UV step) and ignores non-star bright
      //    pixels (sunlit planet limbs, ocean glint) so no row of separate blobs appears.
      if (uHdrConvGain > 0.003 && uStarCount > 0 && uStarAngleData[0].w > 0.5) {
        vec2 primaryUv = uStarPosData[0].xy;
        float primaryScale = uStarPosData[0].w;
        float stretchStep = mix(0.0022, 0.0038, clamp(primaryScale * 0.52, 0.0, 1.0));
        float starInnerR = 0.035 * max(0.35, primaryScale);
        float starOuterR = 0.11 * max(0.35, primaryScale);
        vec3 hdrStreak = vec3(0.0);
        float weightSum = 0.0;

        for (int i = -12; i <= 12; i++) {
          float fi = float(i);
          float normDist = abs(fi) / 12.0;
          float w = exp(-normDist * normDist * 2.4);
          vec2 sampleUv = vUv + vec2(fi * stretchStep, 0.0);
          vec2 starDelta = (sampleUv - primaryUv) * vec2(uAspect, 1.0);
          float starMask = 1.0 - smoothstep(starInnerR, starOuterR, length(starDelta));
          if (starMask > 0.001) {
            vec3 s0 = extractBrightHdr(sampleUv, uHdrThreshold);
            vec3 sUp = extractBrightHdr(sampleUv + vec2(0.0, uTexelSize.y * 1.5), uHdrThreshold);
            vec3 sDn = extractBrightHdr(sampleUv - vec2(0.0, uTexelSize.y * 1.5), uHdrThreshold);
            hdrStreak += (s0 * 0.5 + (sUp + sDn) * 0.25) * (w * starMask);
          }
          weightSum += w;
        }
        hdrStreak /= max(weightSum, 0.001);

        vec3 tintAnchor = uStarCoreColors[0];
        vec3 opticalTint = mix(tintAnchor, vec3(0.46, 0.8, 1.0), 0.42);
        totalFlare += hdrStreak * opticalTint * uHdrConvGain * 0.09;
      }

      // 2. Per-star dynamic lens flares driven by Yerkes luminosity class & camera angle
      vec2 screenP = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0);

      for (int s = 0; s < MAX_FLARE_STARS; s++) {
        if (s >= uStarCount) break;

        vec4 posData = uStarPosData[s];
        float brightness = posData.z;
        if (brightness <= 0.003) continue;

        vec2 starUv = posData.xy;
        float flareScale = posData.w;
        vec4 optics = uStarOpticsData[s];
        float diffWeight = optics.x;
        float anamWeight = optics.y;
        float ghostWeight = optics.z;
        float chromaDisp = optics.w;

        vec4 angleData = uStarAngleData[s];
        float angleRoll = angleData.x;
        float alignment = angleData.y;
        float eclipticFactor = angleData.z;
        float isPrimary = angleData.w;

        vec3 coreCol = uStarCoreColors[s];
        vec3 flareCol = uStarFlareColors[s];

        vec2 delta = (vUv - starUv) * vec2(uAspect, 1.0);
        float dist = length(delta);

        float dirBoost = mix(0.36, 1.0, pow(clamp(alignment, 0.0, 1.0), 1.45));
        float reach = mix(0.18, 0.62, clamp(flareScale * 0.62, 0.0, 1.0)) * (0.72 + 0.34 * dirBoost);

        // 2a. Soft spectral corona veil (preserves crisp photosphere center)
        float innerGuard = smoothstep(0.012 * flareScale, 0.055 * flareScale, dist);
        float wideGlow = exp(-dist * (5.6 / max(0.22, reach))) * 0.12 * (0.55 + 0.45 * dirBoost);
        float tightHalo = exp(-dist * (15.5 / max(0.2, flareScale))) * 0.2;

        // 2b. Compact aperture diffraction starburst (short rays so belt and planets stay clear)
        float ang = atan(delta.y, delta.x) + angleRoll;
        float spike6 = pow(abs(cos(ang * 3.0)), 32.0);
        float spike12 = pow(abs(cos(ang * 6.0 + 0.2618)), 58.0);
        float giantCrossAmt = smoothstep(1.1, 1.65, diffWeight);
        float spike4 = pow(abs(cos(ang * 2.0 + 0.7854)), 46.0) * giantCrossAmt * 0.32;
        float rayFalloff = exp(-dist * (8.4 / max(0.18, reach)));
        float starburst =
          (spike6 * 0.26 + spike12 * 0.11 + spike4) *
          rayFalloff *
          innerGuard *
          diffWeight;

        // 2c. Restrained horizontal optical streak
        float streakReach = reach * (0.68 + 0.25 * eclipticFactor);
        float coreLineY = exp(-abs(delta.y) * (175.0 / mix(0.7, 1.25, clamp(flareScale, 0.3, 1.5))));
        float coreLineX = exp(-abs(delta.x) * (5.2 / max(0.18, streakReach)));
        float wideWashY = exp(-abs(delta.y) * (56.0 / mix(0.65, 1.25, clamp(flareScale, 0.3, 1.5))));
        float wideWashX = exp(-abs(delta.x) * (3.2 / max(0.18, streakReach)));
        float ripple = 0.94 + 0.06 * sin(abs(delta.x) * 44.0 - uTime * 0.75 + float(s) * 1.7);

        float wingDist = max(0.0, abs(delta.x) - 0.032 * flareScale);
        float wingBand = exp(-wingDist * (4.4 / max(0.18, streakReach))) * exp(-abs(delta.y) * 76.0);
        float warmCore = exp(-abs(delta.x) * (9.5 / max(0.18, streakReach))) * exp(-abs(delta.y) * 138.0);

        vec3 coreTint = mix(coreCol, vec3(1.0), 0.42);
        vec3 wingTint = mix(flareCol, vec3(0.34, 0.78, 1.0), 0.58);

        vec3 anamorphic =
          (coreTint * (coreLineX * coreLineY * 0.22 + warmCore * 0.16) +
            wingTint * (wideWashX * wideWashY * 0.11 + wingBand * 0.08) * ripple) *
          anamWeight;

        // 2d. Very faint chromatic optical iris halo ring
        vec3 chromaRing = vec3(0.0);
        if (ghostWeight > 0.02 || isPrimary > 0.5) {
          float ringR = 0.20 * (0.58 + 0.38 * clamp(flareScale, 0.3, 1.5));
          float disp = 0.028 * chromaDisp;
          float rArg = (dist - ringR * (1.0 + disp)) / 0.017;
          float gArg = (dist - ringR) / 0.019;
          float bArg = (dist - ringR * (1.0 - disp)) / 0.017;
          float rCh = exp(-(rArg * rArg));
          float gCh = exp(-(gArg * gArg));
          float bCh = exp(-(bArg * bArg));
          float ringMask = (isPrimary > 0.5 ? (0.24 + 0.65 * ghostWeight) : ghostWeight * 0.5) * dirBoost;
          chromaRing = vec3(rCh * 1.05, gCh * 0.88, bCh * 1.15) * mix(flareCol, vec3(1.0), 0.45) * 0.024 * ringMask;
        }

        // 2e. Subtle, dim internal optical lens ghosts (keeps belt and planets unobstructed in wide view)
        vec3 ghosts = vec3(0.0);
        if (ghostWeight > 0.015 && (isPrimary > 0.5 || s <= 2)) {
          vec2 starP = (starUv * 2.0 - 1.0) * vec2(uAspect, 1.0);
          vec2 axis = -starP;
          float gScale = isPrimary > 0.5 ? 0.72 : 0.48;
          float dispStep = 0.014 * chromaDisp;

          ghosts += vec3(0.38, 0.74, 1.0) * softCircleGhost(screenP, starP + axis * -0.24, 0.036 * gScale) * 0.07;

          float g2r = softHexGhost(screenP, starP + axis * (0.42 - dispStep), 0.048 * gScale, 0.32);
          float g2g = softHexGhost(screenP, starP + axis * 0.42, 0.050 * gScale, 0.32);
          float g2b = softHexGhost(screenP, starP + axis * (0.42 + dispStep), 0.052 * gScale, 0.32);
          ghosts += vec3(g2r * flareCol.r * 1.05, g2g * 0.80, g2b * 0.52) * 0.065;

          ghosts += vec3(0.28, 0.86, 0.98) * softCircleGhost(screenP, starP + axis * 0.68, 0.022 * gScale) * 0.08;

          if (isPrimary > 0.5) {
            float g4r = softHexGhost(screenP, starP + axis * (1.02 - dispStep), 0.078, 0.36);
            float g4g = softHexGhost(screenP, starP + axis * 1.02, 0.080, 0.36);
            float g4b = softHexGhost(screenP, starP + axis * (1.02 + dispStep), 0.082, 0.36);
            ghosts += vec3(g4r * 0.94, g4g * 0.74, g4b * 0.46) * 0.038;
          }

          ghosts *= ghostWeight * gScale * 0.22;
        }

        vec3 starContribution =
          flareCol * wideGlow +
          coreCol * tightHalo +
          coreTint * starburst +
          anamorphic +
          chromaRing +
          ghosts;

        totalFlare += starContribution * brightness;
      }

      // Soft HDR highlight roll-off so planets, labels & rings remain crisp behind intense flares
      totalFlare = totalFlare / (1.0 + totalFlare * 0.24);
      gl_FragColor = vec4(base.rgb + totalFlare, base.a);
    }
  `,
};

export function buildStellarLensFlarePass(): BuiltStellarLensFlarePass {
  const pass = new ShaderPass(StellarLensFlareShader);

  return {
    pass,
    update: ({
      enabled,
      aspect,
      texelWidth,
      texelHeight,
      timeSec,
      hdrConvolutionGain,
      hdrStreakThreshold,
      emitters,
      emitterCount,
    }) => {
      pass.enabled = enabled;
      if (!enabled) {
        pass.uniforms.uStarCount.value = 0;
        pass.uniforms.uHdrConvGain.value = 0;
        return;
      }

      const count = Math.max(0, Math.min(MAX_FLARE_STARS, emitterCount, emitters.length));
      pass.uniforms.uStarCount.value = count;
      pass.uniforms.uAspect.value = Math.max(0.25, aspect);
      (pass.uniforms.uTexelSize.value as THREE.Vector2).set(texelWidth, texelHeight);
      pass.uniforms.uTime.value = timeSec;
      pass.uniforms.uHdrConvGain.value = Math.max(0, hdrConvolutionGain);
      pass.uniforms.uHdrThreshold.value = hdrStreakThreshold;

      const posArr = pass.uniforms.uStarPosData.value as THREE.Vector4[];
      const optArr = pass.uniforms.uStarOpticsData.value as THREE.Vector4[];
      const angArr = pass.uniforms.uStarAngleData.value as THREE.Vector4[];
      const coreArr = pass.uniforms.uStarCoreColors.value as THREE.Color[];
      const flareArr = pass.uniforms.uStarFlareColors.value as THREE.Color[];

      for (let i = 0; i < count; i++) {
        const em = emitters[i];
        posArr[i].set(em.uvX, em.uvY, em.brightness, em.flareScale);
        optArr[i].set(
          em.diffractionWeight,
          em.anamorphicWeight,
          em.ghostWeight,
          em.chromaticDispersion
        );
        angArr[i].set(em.angleRoll, em.alignment, em.eclipticFactor, em.isPrimary);
        coreArr[i].set(em.coreHex);
        flareArr[i].set(em.flareHex);
      }
    },
    dispose: () => {
      pass.dispose();
    },
  };
}
