import * as THREE from 'three';

export interface BuiltSunLensFlare {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setStarColors: (coreHex: string, coronaHex: string) => void;
  update: (params: {
    sunNdcX: number;
    sunNdcY: number;
    sunInFront: boolean;
    aspect: number;
    alignment: number;
    angleRoll: number;
    scaleFactor: number;
    eclipticFactor: number;
    occlusionFactor: number;
    sunIntensity: number;
    starFocusDim: number;
    hasPostAnamorphic?: boolean;
    hasPostStellarFlare?: boolean;
    diffractionGain?: number;
    ghostGain?: number;
  }) => void;
}

const LENS_FLARE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Render directly in NDC screen space, bypassing camera transform
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const LENS_FLARE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec2 uSunNdc;
  uniform float uAspect;
  uniform float uOpacity;
  uniform float uAlignment;
  uniform float uAngleRoll;
  uniform float uScaleFactor;
  uniform float uEclipticFactor;
  uniform float uStarFocusDim;
  uniform float uAnamorphicScale;
  uniform float uDiffractionGain;
  uniform float uGhostGain;
  uniform vec3 uCoreColor;
  uniform vec3 uCoronaColor;

  varying vec2 vUv;

  float hexDist(vec2 p) {
    p = abs(p);
    return max(p.x * 0.8660254 + p.y * 0.5, p.y);
  }

  float softHexGhost(vec2 p, vec2 center, float radius, float edgeSoftness) {
    vec2 q = (p - center) / max(0.0001, radius);
    float d = hexDist(q);
    float body = 1.0 - smoothstep(1.0 - edgeSoftness, 1.0, d);
    float rim = smoothstep(0.68, 0.94, d) * (1.0 - smoothstep(0.94, 1.02, d));
    return body * 0.45 + rim * 0.65;
  }

  float softCircleGhost(vec2 p, vec2 center, float radius) {
    float d = length(p - center) / max(0.0001, radius);
    float core = exp(-d * d * 2.8);
    float ring = smoothstep(0.72, 0.92, d) * (1.0 - smoothstep(0.92, 1.06, d));
    return core * 0.35 + ring * 0.45;
  }

  void main() {
    if (uOpacity <= 0.001) {
      discard;
    }

    vec2 p = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0);
    vec2 sunP = uSunNdc * vec2(uAspect, 1.0);
    vec2 d = p - sunP;
    float dist = length(d);

    // Angle-dependent intensity modulation (stronger when facing the Sun or near ecliptic plane)
    float dirBoost = mix(0.32, 1.0, pow(clamp(uAlignment, 0.0, 1.0), 1.6));
    float offCenterAmt = clamp(length(uSunNdc) * 0.95, 0.0, 1.0);

    // 1. Primary soft corona veil around star disc (keeps photosphere center crisp)
    float innerGuard = smoothstep(0.018 * uScaleFactor, 0.085 * uScaleFactor, dist);
    float wideGlow = exp(-dist * (5.2 / mix(0.45, 0.95, uScaleFactor))) * 0.16;
    float coreHalo = exp(-dist * (13.0 / mix(0.4, 0.95, uScaleFactor))) * 0.28 * uStarFocusDim;

    // 2. Subtle compact aperture diffraction starburst (kept short so rays never cover belt or planets)
    float ang = atan(d.y, d.x) + uAngleRoll;
    float spike6 = pow(abs(cos(ang * 3.0)), 32.0);
    float spike12 = pow(abs(cos(ang * 6.0 + 0.2618)), 56.0);
    float rayReach = mix(0.24, 0.56, uScaleFactor) * (0.72 + 0.32 * dirBoost);
    float rayFalloff = exp(-dist * (8.6 / rayReach));
    float starburst = (spike6 * 0.28 + spike12 * 0.12) * rayFalloff * innerGuard * uStarFocusDim * uDiffractionGain;

    // 3. Restrained horizontal optical streak
    float streakX = exp(-abs(d.x) * (3.6 / (0.45 + 0.45 * uScaleFactor * dirBoost)));
    float streakY = exp(-abs(d.y) * (58.0 / (0.65 + 0.35 * uScaleFactor)));
    float streakCore = exp(-abs(d.y) * 160.0) * exp(-abs(d.x) * 6.2);
    float anamorphic = (streakX * streakY * 0.15 + streakCore * 0.14) * uEclipticFactor * dirBoost * uStarFocusDim * uAnamorphicScale;

    // 4. Very faint chromatic iris halo ring
    float ringR = 0.22 * (0.62 + 0.35 * uScaleFactor);
    float ringArg = (dist - ringR) / 0.02;
    float ringRArg = (dist - ringR * 1.03) / 0.018;
    float ringBArg = (dist - ringR * 0.96) / 0.018;
    float ringBand = exp(-(ringArg * ringArg)) * 0.035 * dirBoost * (0.35 + 0.65 * offCenterAmt);
    float ringR_ch = exp(-(ringRArg * ringRArg));
    float ringB_ch = exp(-(ringBArg * ringBArg));
    vec3 chromaRingCol = vec3(ringR_ch * 1.0, ringBand * 6.5, ringB_ch * 1.15) * 0.022 * dirBoost * (0.25 + 0.75 * offCenterAmt) * uGhostGain;

    // 5. Very subtle restrained optical lens ghosts (kept dim and small so hexagons never wash over planets/belt)
    vec2 axis = -sunP;
    float ghostVis = offCenterAmt * (0.32 + 0.52 * dirBoost) * uEclipticFactor * uGhostGain * 0.22;
    vec3 ghosts = vec3(0.0);

    if (ghostVis > 0.005) {
      ghosts += vec3(0.38, 0.72, 1.0) * softCircleGhost(p, sunP + axis * -0.24, 0.036 * (0.6 + 0.4 * uScaleFactor)) * 0.08;

      float g2r = softHexGhost(p, sunP + axis * 0.40, 0.044, 0.32);
      float g2g = softHexGhost(p, sunP + axis * 0.415, 0.045, 0.32);
      float g2b = softHexGhost(p, sunP + axis * 0.43, 0.046, 0.32);
      ghosts += vec3(g2r * uCoronaColor.r * 1.05, g2g * 0.78, g2b * 0.48) * 0.065;

      ghosts += vec3(0.28, 0.85, 0.98) * softCircleGhost(p, sunP + axis * 0.68, 0.022) * 0.08;

      float g4r = softHexGhost(p, sunP + axis * 0.96, 0.068, 0.38);
      float g4g = softHexGhost(p, sunP + axis * 0.975, 0.069, 0.38);
      float g4b = softHexGhost(p, sunP + axis * 0.99, 0.070, 0.38);
      ghosts += vec3(g4r * 0.95, g4g * 0.74, g4b * 0.44) * 0.04;
    }

    vec3 streakTint = mix(uCoreColor, vec3(0.55, 0.86, 1.0), 0.48);
    vec3 col =
      uCoronaColor * wideGlow * (0.45 + 0.55 * dirBoost) +
      uCoreColor * coreHalo +
      mix(uCoreColor, vec3(1.0), 0.35) * starburst +
      streakTint * anamorphic +
      chromaRingCol +
      ghosts * ghostVis;

    col *= uOpacity;

    // Gentle HDR roll-off so additive blend never clips harshly
    col = col / (1.0 + col * 0.45);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function buildSunLensFlare(coreHex: string, coronaHex: string): BuiltSunLensFlare {
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSunNdc: { value: new THREE.Vector2(0, 0) },
      uAspect: { value: 16 / 9 },
      uOpacity: { value: 0 },
      uAlignment: { value: 1 },
      uAngleRoll: { value: 0 },
      uScaleFactor: { value: 0.7 },
      uEclipticFactor: { value: 0.8 },
      uStarFocusDim: { value: 1 },
      uAnamorphicScale: { value: 1.0 },
      uDiffractionGain: { value: 1.0 },
      uGhostGain: { value: 1.0 },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uCoronaColor: { value: new THREE.Color(coronaHex) },
    },
    vertexShader: LENS_FLARE_VERTEX_SHADER,
    fragmentShader: LENS_FLARE_FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sun-lens-flare';
  mesh.frustumCulled = false;
  mesh.renderOrder = 100;
  mesh.visible = false;

  return {
    mesh,
    material,
    setStarColors: (nextCoreHex: string, nextCoronaHex: string) => {
      material.uniforms.uCoreColor.value.set(nextCoreHex);
      material.uniforms.uCoronaColor.value.set(nextCoronaHex);
    },
    update: ({
      sunNdcX,
      sunNdcY,
      sunInFront,
      aspect,
      alignment,
      angleRoll,
      scaleFactor,
      eclipticFactor,
      occlusionFactor,
      sunIntensity,
      starFocusDim,
      hasPostAnamorphic = false,
      hasPostStellarFlare = false,
      diffractionGain = 1.0,
      ghostGain = 1.0,
    }) => {
      if (hasPostStellarFlare || !sunInFront || sunIntensity <= 0.01 || occlusionFactor <= 0.005) {
        material.uniforms.uOpacity.value = 0;
        mesh.visible = false;
        return;
      }

      const maxEdge = Math.max(Math.abs(sunNdcX), Math.abs(sunNdcY));
      // Smooth fade just beyond viewport edges so flare glides off-screen naturally
      const edgeFade = 1 - THREE.MathUtils.smoothstep(maxEdge, 0.88, 1.32);
      const intensityNorm = THREE.MathUtils.clamp(sunIntensity, 0, 2.5);
      const finalOpacity = edgeFade * occlusionFactor * Math.pow(intensityNorm, 0.85);

      if (finalOpacity <= 0.003) {
        material.uniforms.uOpacity.value = 0;
        mesh.visible = false;
        return;
      }

      mesh.visible = true;
      material.uniforms.uSunNdc.value.set(sunNdcX, sunNdcY);
      material.uniforms.uAspect.value = Math.max(0.25, aspect);
      material.uniforms.uOpacity.value = finalOpacity;
      material.uniforms.uAlignment.value = alignment;
      material.uniforms.uAngleRoll.value = angleRoll;
      material.uniforms.uScaleFactor.value = scaleFactor;
      material.uniforms.uEclipticFactor.value = eclipticFactor;
      material.uniforms.uStarFocusDim.value = starFocusDim;
      material.uniforms.uAnamorphicScale.value = hasPostAnamorphic ? 0.16 : 1.0;
      material.uniforms.uDiffractionGain.value = diffractionGain;
      material.uniforms.uGhostGain.value = ghostGain;
    },
  };
}
