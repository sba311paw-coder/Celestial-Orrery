import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const AnamorphicFlareShader = {
  name: 'AnamorphicFlareShader',

  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uAspect: { value: 16 / 9 },
    uStarUv: { value: new THREE.Vector2(0.5, 0.5) },
    uStarInFront: { value: 1.0 },
    uApparentBrightness: { value: 0.0 },
    uFlareScale: { value: 1.0 },
    uEclipticFactor: { value: 0.8 },
    uCoreColor: { value: new THREE.Color('#fff5d6') },
    uCoronaColor: { value: new THREE.Color('#fbbf24') },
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
    uniform vec2 uTexelSize;
    uniform float uAspect;
    uniform vec2 uStarUv;
    uniform float uStarInFront;
    uniform float uApparentBrightness;
    uniform float uFlareScale;
    uniform float uEclipticFactor;
    uniform vec3 uCoreColor;
    uniform vec3 uCoronaColor;
    uniform float uTime;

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

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);

      if (uApparentBrightness <= 0.002) {
        gl_FragColor = base;
        return;
      }

      // 1. True HDR horizontal anamorphic smear directly from high-luminance buffer pixels
      //    Naturally respects planetary eclipses, star angular size & bright speculars.
      float stretchStep = mix(0.012, 0.028, clamp(uFlareScale * 0.55, 0.0, 1.0));
      float hdrThreshold = 0.86;
      vec3 hdrStreak = vec3(0.0);
      float weightSum = 0.0;

      for (int i = -7; i <= 7; i++) {
        float fi = float(i);
        float normDist = abs(fi) / 7.0;
        float w = exp(-normDist * normDist * 2.1);
        vec2 off = vec2(fi * stretchStep * (0.65 + 0.55 * normDist), 0.0);
        // Sample slight vertical neighbors to prevent thin single-pixel flicker
        vec3 s0 = extractBrightHdr(vUv + off, hdrThreshold);
        vec3 sUp = extractBrightHdr(vUv + off + vec2(0.0, uTexelSize.y * 2.0), hdrThreshold);
        vec3 sDn = extractBrightHdr(vUv + off - vec2(0.0, uTexelSize.y * 2.0), hdrThreshold);
        hdrStreak += (s0 * 0.5 + (sUp + sDn) * 0.25) * w;
        weightSum += w;
      }
      hdrStreak /= max(weightSum, 0.001);

      // Cool optical anamorphic coating tint blended with stellar hue
      vec3 lensBlueTint = mix(uCoreColor, vec3(0.42, 0.78, 1.0), 0.62);
      vec3 convFlare = hdrStreak * lensBlueTint * (0.28 + 0.58 * uApparentBrightness);

      // 2. Analytic HDR optical anamorphic streak & dual-wing diffraction bar anchored on star
      vec3 analyticFlare = vec3(0.0);
      if (uStarInFront > 0.5) {
        vec2 delta = (vUv - uStarUv) * vec2(uAspect, 1.0);
        float reach = mix(0.38, 1.35, clamp(uApparentBrightness * 0.72 + uFlareScale * 0.22, 0.0, 1.0));

        // Ultra-crisp hot horizontal optical filament + wider silky cyan anamorphic wash
        float coreLineY = exp(-abs(delta.y) * (155.0 / mix(0.75, 1.35, uFlareScale)));
        float coreLineX = exp(-abs(delta.x) * (3.2 / reach));
        float wideWashY = exp(-abs(delta.y) * (38.0 / mix(0.7, 1.45, uFlareScale)));
        float wideWashX = exp(-abs(delta.x) * (1.55 / reach));

        // Subtle horizontal optical interference ripples along the anamorphic bar
        float ripple = 0.92 + 0.08 * sin(abs(delta.x) * 44.0 - uTime * 0.75);

        // Chromatic wing accents (subtle warm-amber inner + cool-cyan outer dispersion)
        float wingDist = max(0.0, abs(delta.x) - 0.04 * uFlareScale);
        float blueWings = exp(-wingDist * (2.6 / reach)) * exp(-abs(delta.y) * 58.0);
        float warmCore = exp(-abs(delta.x) * (7.5 / reach)) * exp(-abs(delta.y) * 115.0);

        // Soft vertical falloff & ecliptic boost
        float eclipticWeight = 0.65 + 0.35 * uEclipticFactor;
        vec3 coreTint = mix(uCoreColor, vec3(1.0), 0.45);
        vec3 wingTint = mix(uCoronaColor, vec3(0.32, 0.76, 1.0), 0.72);

        analyticFlare =
          (coreTint * (coreLineX * coreLineY * 0.62 + warmCore * 0.45) +
            wingTint * (wideWashX * wideWashY * 0.36 + blueWings * 0.22) * ripple) *
          uApparentBrightness *
          eclipticWeight;

        // Subtle secondary mirrored optical ghost bar across frame center
        vec2 ghostUv = vec2(1.0 - uStarUv.x, 1.0 - uStarUv.y);
        vec2 gDelta = (vUv - ghostUv) * vec2(uAspect, 1.0);
        float gMask = clamp(length(uStarUv - 0.5) * 2.2, 0.0, 1.0);
        float gBar = exp(-abs(gDelta.x) * 5.2) * exp(-abs(gDelta.y) * 76.0);
        analyticFlare += vec3(0.34, 0.76, 1.0) * gBar * 0.14 * gMask * uApparentBrightness;
      }

      // Soft HDR highlight compression on added flare so planets stay readable behind streaks
      vec3 totalFlare = convFlare + analyticFlare;
      totalFlare = totalFlare / (1.0 + totalFlare * 0.22);

      gl_FragColor = vec4(base.rgb + totalFlare, base.a);
    }
  `,
};

export interface AnamorphicFlareUpdateParams {
  starUvX: number;
  starUvY: number;
  starInFront: boolean;
  aspect: number;
  texelWidth: number;
  texelHeight: number;
  apparentBrightness: number;
  flareScale: number;
  eclipticFactor: number;
  coreHex: string;
  coronaHex: string;
  timeSec: number;
}

export interface BuiltAnamorphicFlarePass {
  pass: ShaderPass;
  setStarColors: (coreHex: string, coronaHex: string) => void;
  update: (params: AnamorphicFlareUpdateParams) => void;
  dispose: () => void;
}

export function buildAnamorphicFlarePass(
  coreHex: string,
  coronaHex: string
): BuiltAnamorphicFlarePass {
  const pass = new ShaderPass(AnamorphicFlareShader);
  (pass.uniforms.uCoreColor.value as THREE.Color).set(coreHex);
  (pass.uniforms.uCoronaColor.value as THREE.Color).set(coronaHex);

  return {
    pass,
    setStarColors: (nextCoreHex: string, nextCoronaHex: string) => {
      (pass.uniforms.uCoreColor.value as THREE.Color).set(nextCoreHex);
      (pass.uniforms.uCoronaColor.value as THREE.Color).set(nextCoronaHex);
    },
    update: ({
      starUvX,
      starUvY,
      starInFront,
      aspect,
      texelWidth,
      texelHeight,
      apparentBrightness,
      flareScale,
      eclipticFactor,
      timeSec,
    }) => {
      (pass.uniforms.uStarUv.value as THREE.Vector2).set(starUvX, starUvY);
      pass.uniforms.uStarInFront.value = starInFront ? 1.0 : 0.0;
      pass.uniforms.uAspect.value = Math.max(0.25, aspect);
      (pass.uniforms.uTexelSize.value as THREE.Vector2).set(texelWidth, texelHeight);
      pass.uniforms.uApparentBrightness.value = apparentBrightness;
      pass.uniforms.uFlareScale.value = flareScale;
      pass.uniforms.uEclipticFactor.value = eclipticFactor;
      pass.uniforms.uTime.value = timeSec;
    },
    dispose: () => {
      pass.dispose();
    },
  };
}
