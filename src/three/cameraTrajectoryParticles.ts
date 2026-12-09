import * as THREE from 'three';

export type TrajectoryParticleMode = 'interplanetary' | 'scale-shift' | 'interstellar';

export interface CameraTrajectoryParticleUpdate {
  cameraPos: THREE.Vector3;
  /** Normalized camera travel tangent (or forward view vector) */
  travelDir: THREE.Vector3;
  /** Instantaneous normalized trajectory intensity [0..1] driven by easing curve velocity */
  intensity: number;
  /** Normalized flight progress [0..1] */
  progress: number;
  /** Frame delta time in seconds */
  dt: number;
  /** Elapsed shader clock time in seconds */
  elapsed: number;
  /** Mode adjusts corridor radius, spiral swirl, particle size, and filament stretch */
  mode: TrajectoryParticleMode;
  /** Origin tint hex (planet swatch or host star color) */
  fromColorHex: string;
  /** Destination tint hex (target planet swatch or destination star color) */
  toColorHex: string;
  /** Color blend factor [0..1] from origin to destination */
  tintMix: number;
}

export interface BuiltCameraTrajectoryParticles {
  root: THREE.Group;
  points: THREE.Points;
  filaments: THREE.LineSegments;
  update: (params: CameraTrajectoryParticleUpdate) => void;
  hide: () => void;
  dispose: () => void;
}

// Pre-allocated scratch math helpers (Zero GC inside render loop)
const _worldUp = new THREE.Vector3(0, 1, 0);
const _altUp = new THREE.Vector3(1, 0, 0);
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _colorMix = new THREE.Color();

/**
 * Procedural 3D camera trajectory particle system rendered in world space along the camera's
 * instantaneous flight corridor during interplanetary, scale-shift, and interstellar transitions.
 *
 * Consists of two coordinated GPU layers:
 *  1. Glowing stardust bokeh particles (THREE.Points + custom ShaderMaterial) spiraling gently
 *     around the camera trajectory tunnel with velocity-reactive pulse and spectral color blend.
 *  2. Peripheral velocity micro-filaments (THREE.LineSegments) that elongate proportionally to
 *     the active custom easing curve's instantaneous speed, leaving the central sightline crisp.
 */
export function buildCameraTrajectoryParticles(
  particleCount = 260,
  filamentCount = 110
): BuiltCameraTrajectoryParticles {
  const root = new THREE.Group();
  root.name = 'camera-trajectory-particles';
  root.visible = false;

  // Deterministic PRNG so visuals are repeatable across runs & tests
  let seed = 81379;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // --- Layer 1: Custom Shader Bokeh Stardust Stream ---
  const pPositions = new Float32Array(particleCount * 3);
  const pSeeds = new Float32Array(particleCount);
  const pSizes = new Float32Array(particleCount);
  const pColorMixes = new Float32Array(particleCount);

  const pAngles = new Float32Array(particleCount);
  const pRadii = new Float32Array(particleCount);
  const pZOffsets = new Float32Array(particleCount);
  const pSpeeds = new Float32Array(particleCount);
  const pSwirls = new Float32Array(particleCount);

  const P_SPAN = 115;
  const P_BACK = -16;

  for (let i = 0; i < particleCount; i++) {
    pAngles[i] = rand() * Math.PI * 2;
    // Hollow core corridor so central target body stays completely unobstructed
    pRadii[i] = 4.6 + Math.pow(rand(), 0.78) * 34;
    pZOffsets[i] = P_BACK + rand() * P_SPAN;
    pSpeeds[i] = 0.65 + rand() * 0.95;
    pSwirls[i] = (rand() - 0.5) * 0.65;
    pSeeds[i] = rand();
    pSizes[i] = 5.5 + rand() * 11.5;
    pColorMixes[i] = rand();
  }

  const pointsGeo = new THREE.BufferGeometry();
  const pPosAttr = new THREE.BufferAttribute(pPositions, 3);
  pPosAttr.setUsage(THREE.DynamicDrawUsage);
  pointsGeo.setAttribute('position', pPosAttr);
  pointsGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeeds, 1));
  pointsGeo.setAttribute('aSize', new THREE.BufferAttribute(pSizes, 1));
  pointsGeo.setAttribute('aColorMix', new THREE.BufferAttribute(pColorMixes, 1));

  const pointsMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uPixelRatio: { value: 1 },
      uFromColor: { value: new THREE.Color('#38bdf8') },
      uToColor: { value: new THREE.Color('#fef3c7') },
      uTintMix: { value: 0.5 },
      uModeScale: { value: 1.0 },
    },
    vertexShader: `
      attribute float aSeed;
      attribute float aSize;
      attribute float aColorMix;

      uniform float uTime;
      uniform float uIntensity;
      uniform float uPixelRatio;
      uniform float uModeScale;

      varying float vAlpha;
      varying float vColorMix;
      varying float vSparkle;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float depth = max(2.5, -mvPosition.z);

        float twinkle = 0.74 + 0.26 * sin(uTime * (4.0 + aSeed * 5.0) + aSeed * 31.4159);
        float nearFade = smoothstep(2.2, 10.0, depth);
        float farFade = 1.0 - smoothstep(68.0, 118.0, depth);

        vAlpha = uIntensity * nearFade * farFade * twinkle;
        vColorMix = aColorMix;
        vSparkle = twinkle;

        float sizePx = aSize * uModeScale * (0.72 + uIntensity * 0.68) * (46.0 / depth) * uPixelRatio;
        gl_PointSize = clamp(sizePx, 1.5, 28.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uFromColor;
      uniform vec3 uToColor;
      uniform float uTintMix;

      varying float vAlpha;
      varying float vColorMix;
      varying float vSparkle;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float r = length(uv);
        if (r > 0.5) discard;

        // Soft glowing core + subtle stellar halo
        float core = exp(-r * r * 26.0);
        float halo = pow(max(0.0, 1.0 - r * 2.0), 2.4) * 0.58;
        float glow = core + halo;

        vec3 blended = mix(uFromColor, uToColor, clamp(uTintMix * 0.7 + vColorMix * 0.3, 0.0, 1.0));
        vec3 finalCol = mix(blended, vec3(0.96, 0.99, 1.0), core * 0.65 * vSparkle);

        float alpha = clamp(glow * vAlpha, 0.0, 0.92);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(pointsGeo, pointsMat);
  points.frustumCulled = false;
  points.renderOrder = 34;
  root.add(points);

  // --- Layer 2: Tangential Trajectory Velocity Filaments ---
  const fPositions = new Float32Array(filamentCount * 2 * 3);
  const fColors = new Float32Array(filamentCount * 2 * 3);

  const fAngles = new Float32Array(filamentCount);
  const fRadii = new Float32Array(filamentCount);
  const fZOffsets = new Float32Array(filamentCount);
  const fSpeeds = new Float32Array(filamentCount);
  const fColorMixes = new Float32Array(filamentCount);

  const F_SPAN = 128;
  const F_BACK = -18;

  for (let i = 0; i < filamentCount; i++) {
    fAngles[i] = rand() * Math.PI * 2;
    fRadii[i] = 6.2 + Math.pow(rand(), 0.72) * 38;
    fZOffsets[i] = F_BACK + rand() * F_SPAN;
    fSpeeds[i] = 0.8 + rand() * 0.9;
    fColorMixes[i] = rand();
  }

  const filamentsGeo = new THREE.BufferGeometry();
  const fPosAttr = new THREE.BufferAttribute(fPositions, 3);
  fPosAttr.setUsage(THREE.DynamicDrawUsage);
  const fColAttr = new THREE.BufferAttribute(fColors, 3);
  fColAttr.setUsage(THREE.DynamicDrawUsage);
  filamentsGeo.setAttribute('position', fPosAttr);
  filamentsGeo.setAttribute('color', fColAttr);

  const filamentsMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });

  const filaments = new THREE.LineSegments(filamentsGeo, filamentsMat);
  filaments.frustumCulled = false;
  filaments.renderOrder = 33;
  root.add(filaments);

  const hide = () => {
    root.visible = false;
    pointsMat.uniforms.uIntensity.value = 0;
    filamentsMat.opacity = 0;
  };

  const update: BuiltCameraTrajectoryParticles['update'] = ({
    cameraPos,
    travelDir,
    intensity,
    progress,
    dt,
    elapsed,
    mode,
    fromColorHex,
    toColorHex,
    tintMix,
  }) => {
    const clampedIntensity = THREE.MathUtils.clamp(intensity, 0, 1);
    if (clampedIntensity < 0.012) {
      hide();
      return;
    }

    root.visible = true;

    _fwd.copy(travelDir);
    if (_fwd.lengthSq() < 1e-6) {
      _fwd.set(0, 0, -1);
    } else {
      _fwd.normalize();
    }
    const refUp = Math.abs(_fwd.dot(_worldUp)) > 0.92 ? _altUp : _worldUp;
    _right.crossVectors(_fwd, refUp).normalize();
    _up.crossVectors(_right, _fwd).normalize();

    _colorA.set(fromColorHex || '#38bdf8');
    _colorB.set(toColorHex || '#fef3c7');
    _colorMix.copy(_colorA).lerp(_colorB, THREE.MathUtils.clamp(tintMix, 0, 1));

    const isInterstellar = mode === 'interstellar';
    const isScaleShift = mode === 'scale-shift';
    const radiusScale = isInterstellar ? 1.18 : isScaleShift ? 1.05 : 0.72;
    const modeSpeedBase = isInterstellar ? 145 : isScaleShift ? 78 : 42;
    const modeStreakLen = isInterstellar ? 16.5 : isScaleShift ? 7.8 : 3.8;
    const swirlRate = isInterstellar ? 0.55 : isScaleShift ? 0.42 : 0.28;

    // Update shader uniforms
    pointsMat.uniforms.uTime.value = elapsed;
    pointsMat.uniforms.uIntensity.value = clampedIntensity * (isInterstellar ? 0.92 : 0.72);
    pointsMat.uniforms.uPixelRatio.value =
      typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    (pointsMat.uniforms.uFromColor.value as THREE.Color).copy(_colorA);
    (pointsMat.uniforms.uToColor.value as THREE.Color).copy(_colorB);
    pointsMat.uniforms.uTintMix.value = THREE.MathUtils.clamp(tintMix, 0, 1);
    pointsMat.uniforms.uModeScale.value = isInterstellar ? 1.18 : isScaleShift ? 1.0 : 0.86;

    // Advance stardust particles along the curved flight corridor
    const pAdvance = (modeSpeedBase * 0.55 + clampedIntensity * modeSpeedBase) * dt;
    const swirlTwist = progress * Math.PI * 0.45 * swirlRate;

    for (let i = 0; i < particleCount; i++) {
      let z = pZOffsets[i] - pAdvance * pSpeeds[i];
      if (z < P_BACK) z += P_SPAN;
      else if (z > P_BACK + P_SPAN) z -= P_SPAN;
      pZOffsets[i] = z;

      const ang = pAngles[i] + swirlTwist * pSwirls[i] + elapsed * 0.14 * pSwirls[i];
      const r = pRadii[i] * radiusScale * (0.92 + 0.16 * Math.sin(z * 0.045 + pSeeds[i] * 6.28));
      const rx = Math.cos(ang) * r;
      const ry = Math.sin(ang) * r;

      const idx = i * 3;
      pPositions[idx] = cameraPos.x + _right.x * rx + _up.x * ry + _fwd.x * z;
      pPositions[idx + 1] = cameraPos.y + _right.y * rx + _up.y * ry + _fwd.y * z;
      pPositions[idx + 2] = cameraPos.z + _right.z * rx + _up.z * ry + _fwd.z * z;
    }
    pPosAttr.needsUpdate = true;

    // Advance peripheral trajectory velocity filaments
    filamentsMat.opacity = clampedIntensity * (isInterstellar ? 0.62 : isScaleShift ? 0.46 : 0.34);
    const fAdvance = (modeSpeedBase * 0.72 + clampedIntensity * modeSpeedBase * 1.35) * dt;
    const streakLen = 1.1 + clampedIntensity * modeStreakLen;

    for (let i = 0; i < filamentCount; i++) {
      let z = fZOffsets[i] - fAdvance * fSpeeds[i];
      if (z < F_BACK) z += F_SPAN;
      else if (z > F_BACK + F_SPAN) z -= F_SPAN;
      fZOffsets[i] = z;

      const ang = fAngles[i] + swirlTwist * 0.3;
      const r = fRadii[i] * radiusScale;
      const rx = Math.cos(ang) * r;
      const ry = Math.sin(ang) * r;

      const ox = cameraPos.x + _right.x * rx + _up.x * ry;
      const oy = cameraPos.y + _right.y * rx + _up.y * ry;
      const oz = cameraPos.z + _right.z * rx + _up.z * ry;

      const tailZ = z + streakLen * fSpeeds[i];
      const idx = i * 6;

      fPositions[idx] = ox + _fwd.x * z;
      fPositions[idx + 1] = oy + _fwd.y * z;
      fPositions[idx + 2] = oz + _fwd.z * z;

      fPositions[idx + 3] = ox + _fwd.x * tailZ;
      fPositions[idx + 4] = oy + _fwd.y * tailZ;
      fPositions[idx + 5] = oz + _fwd.z * tailZ;

      const tone = fColorMixes[i];
      const hr = THREE.MathUtils.lerp(0.75, _colorMix.r * 0.72 + 0.28, tone);
      const hg = THREE.MathUtils.lerp(0.88, _colorMix.g * 0.72 + 0.28, tone);
      const hb = THREE.MathUtils.lerp(1.0, _colorMix.b * 0.72 + 0.28, tone);

      fColors[idx] = hr;
      fColors[idx + 1] = hg;
      fColors[idx + 2] = hb;

      fColors[idx + 3] = hr * 0.12;
      fColors[idx + 4] = hg * 0.18;
      fColors[idx + 5] = hb * 0.3;
    }
    fPosAttr.needsUpdate = true;
    fColAttr.needsUpdate = true;
  };

  const dispose = () => {
    pointsGeo.dispose();
    pointsMat.dispose();
    filamentsGeo.dispose();
    filamentsMat.dispose();
  };

  return { root, points, filaments, update, hide, dispose };
}
