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

      // 1. True post-bloom HDR horizontal anamorphic streak convolution directly from bright pixels.
      //    Naturally respects planetary eclipse silhouettes and bloomed high-luminosity stars.
      if (uHdrConvGain > 0.003) {
        float primaryScale = uStarCount > 0 ? uStarPosData[0].w : 1.0;
        float stretchStep = mix(0.011, 0.027, clamp(primaryScale * 0.52, 0.0, 1.0));
        vec3 hdrStreak = vec3(0.0);
        float weightSum = 0.0;

        for (int i = -6; i <= 6; i++) {
          float fi = float(i);
          float normDist = abs(fi) / 6.0;
          float w = exp(-normDist * normDist * 2.0);
          vec2 off = vec2(fi * stretchStep * (0.65 + 0.55 * normDist), 0.0);
          vec3 s0 = extractBrightHdr(vUv + off, uHdrThreshold);
          vec3 sUp = extractBrightHdr(vUv + off + vec2(0.0, uTexelSize.y * 2.0), uHdrThreshold);
          vec3 sDn = extractBrightHdr(vUv + off - vec2(0.0, uTexelSize.y * 2.0), uHdrThreshold);
          hdrStreak += (s0 * 0.5 + (sUp + sDn) * 0.25) * w;
          weightSum += w;
        }
        hdrStreak /= max(weightSum, 0.001);

        vec3 tintAnchor = uStarCount > 0 ? uStarCoreColors[0] : vec3(1.0, 0.96, 0.88);
        vec3 opticalTint = mix(tintAnchor, vec3(0.46, 0.8, 1.0), 0.48);
        totalFlare += hdrStreak * opticalTint * uHdrConvGain * 0.54;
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
        float reach = mix(0.24, 1.28, clamp(flareScale * 0.68, 0.0, 1.0)) * (0.72 + 0.42 * dirBoost);

        // 2a. Soft spectral corona veil (preserves crisp photosphere center)
        float innerGuard = smoothstep(0.012 * flareScale, 0.055 * flareScale, dist);
        float wideGlow = exp(-dist * (4.4 / max(0.22, reach))) * 0.16 * (0.55 + 0.45 * dirBoost);
        float tightHalo = exp(-dist * (14.5 / max(0.2, flareScale))) * 0.22;

        // 2b. Camera-angle rotating aperture diffraction starburst (6-point primary + 12-point secondary)
        float ang = atan(delta.y, delta.x) + angleRoll;
        float spike6 = pow(abs(cos(ang * 3.0)), 28.0);
        float spike12 = pow(abs(cos(ang * 6.0 + 0.2618)), 52.0);
        // Subtle 4-point cross boost for luminous giants/supergiants (diffWeight > 1.15)
        float giantCrossAmt = smoothstep(1.1, 1.65, diffWeight);
        float spike4 = pow(abs(cos(ang * 2.0 + 0.7854)), 40.0) * giantCrossAmt * 0.55;
        float rayFalloff = exp(-dist * (5.6 / max(0.2, reach)));
        float starburst =
          (spike6 * 0.56 + spike12 * 0.26 + spike4) *
          rayFalloff *
          innerGuard *
          diffWeight;

        // 2c. Anamorphic cinema optical streak & chromatic dispersion wings
        float streakReach = reach * (0.85 + 0.35 * eclipticFactor);
        float coreLineY = exp(-abs(delta.y) * (155.0 / mix(0.7, 1.38, clamp(flareScale, 0.3, 1.5))));
        float coreLineX = exp(-abs(delta.x) * (3.1 / max(0.2, streakReach)));
        float wideWashY = exp(-abs(delta.y) * (38.0 / mix(0.65, 1.45, clamp(flareScale, 0.3, 1.5))));
        float wideWashX = exp(-abs(delta.x) * (1.5 / max(0.2, streakReach)));
        float ripple = 0.93 + 0.07 * sin(abs(delta.x) * 44.0 - uTime * 0.75 + float(s) * 1.7);

        float wingDist = max(0.0, abs(delta.x) - 0.032 * flareScale);
        float wingBand = exp(-wingDist * (2.5 / max(0.2, streakReach))) * exp(-abs(delta.y) * 58.0);
        float warmCore = exp(-abs(delta.x) * (7.2 / max(0.2, streakReach))) * exp(-abs(delta.y) * 118.0);

        vec3 coreTint = mix(coreCol, vec3(1.0), 0.42);
        vec3 wingTint = mix(flareCol, vec3(0.34, 0.78, 1.0), 0.58);

        vec3 anamorphic =
          (coreTint * (coreLineX * coreLineY * 0.54 + warmCore * 0.38) +
            wingTint * (wideWashX * wideWashY * 0.32 + wingBand * 0.2) * ripple) *
          anamWeight;

        // 2d. Chromatic optical iris halo ring (prominent on bright giants/supergiants & off-axis primary)
        vec3 chromaRing = vec3(0.0);
        if (ghostWeight > 0.02 || isPrimary > 0.5) {
          float ringR = 0.24 * (0.58 + 0.44 * clamp(flareScale, 0.3, 1.5));
          float disp = 0.032 * chromaDisp;
          float rCh = exp(-pow((dist - ringR * (1.0 + disp)) / 0.017, 2.0));
          float gCh = exp(-pow((dist - ringR) / 0.019, 2.0));
          float bCh = exp(-pow((dist - ringR * (1.0 - disp)) / 0.017, 2.0));
          float ringMask = (isPrimary > 0.5 ? (0.28 + 0.72 * ghostWeight) : ghostWeight * 0.65) * dirBoost;
          chromaRing = vec3(rCh * 1.05, gCh * 0.88, bCh * 1.15) * mix(flareCol, vec3(1.0), 0.45) * 0.095 * ringMask;
        }

        // 2e. Multi-coated internal optical lens ghosts projected across optical center
        vec3 ghosts = vec3(0.0);
        if (ghostWeight > 0.015 && (isPrimary > 0.5 || s <= 2)) {
          vec2 starP = (starUv * 2.0 - 1.0) * vec2(uAspect, 1.0);
          vec2 axis = -starP;
          float gScale = isPrimary > 0.5 ? 1.0 : 0.62;
          float dispStep = 0.018 * chromaDisp;

          // Ghost 1: tight cool reflection behind star
          ghosts += vec3(0.38, 0.74, 1.0) * softCircleGhost(screenP, starP + axis * -0.26, 0.048 * gScale) * 0.13;

          // Ghost 2: hexagonal dispersed aperture bounce
          float g2r = softHexGhost(screenP, starP + axis * (0.45 - dispStep), 0.068 * gScale, 0.24);
          float g2g = softHexGhost(screenP, starP + axis * 0.45, 0.07 * gScale, 0.24);
          float g2b = softHexGhost(screenP, starP + axis * (0.45 + dispStep), 0.072 * gScale, 0.24);
          ghosts += vec3(g2r * flareCol.r * 1.15, g2g * 0.82, g2b * 0.52) * 0.125;

          // Ghost 3: crisp teal-cyan lens element pinpoint
          ghosts += vec3(0.28, 0.86, 0.98) * softCircleGhost(screenP, starP + axis * 0.74, 0.03 * gScale) * 0.155;

          if (isPrimary > 0.5) {
            // Ghost 4: wide hexagonal mid-lens bounce
            float g4r = softHexGhost(screenP, starP + axis * (1.13 - dispStep), 0.122, 0.30);
            float g4g = softHexGhost(screenP, starP + axis * 1.13, 0.125, 0.30);
            float g4b = softHexGhost(screenP, starP + axis * (1.13 + dispStep), 0.128, 0.30);
            ghosts += vec3(g4r * 0.96, g4g * 0.76, g4b * 0.46) * 0.085;

            // Ghost 5: mirrored subtle anamorphic ghost bar opposite star
            vec2 mirrorUv = vec2(1.0 - starUv.x, 1.0 - starUv.y);
            vec2 mDelta = (vUv - mirrorUv) * vec2(uAspect, 1.0);
            float mBar = exp(-abs(mDelta.x) * 5.0) * exp(-abs(mDelta.y) * 76.0);
            ghosts += vec3(0.34, 0.78, 1.0) * mBar * 0.14 * anamWeight;

            // Ghost 6: distant emerald-cyan & outer violet optical reflections
            ghosts += vec3(0.34, 0.94, 0.78) * softCircleGhost(screenP, starP + axis * 1.48, 0.044) * 0.1;
            ghosts += vec3(0.48, 0.64, 1.0) * softHexGhost(screenP, starP + axis * 1.78, 0.155, 0.34) * 0.055;
          }

          ghosts *= ghostWeight * gScale;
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
