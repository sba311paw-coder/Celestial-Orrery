import * as THREE from 'three';
import { LunarSurfaceSkyState } from '../../surface/surfaceAstronomy';
import { capTextureForDevice } from '../realSkySphere';

export interface LunarSkyDomeHandle {
  root: THREE.Group;
  update: (skyState: LunarSurfaceSkyState, anchorPos: THREE.Vector3, starsVisible: boolean) => void;
  dispose: () => void;
}

const EARTH_SKY_DISTANCE_M = 14_000;
const STAR_DOME_RADIUS_M = 18_500;

/**
 * Builds the airless lunar sky:
 *  - Pure black sky (no fog / haze)
 *  - Toggleable starfield (hidden by default while bright regolith is in view)
 *  - Earth sphere placed at its real direction and ~1.9° angular width, shaded with
 *    a dedicated solar phase shader so it always exhibits the opposite phase to the Moon.
 */
export function buildLunarSkyDome(
  earthTextureUrl: string,
  maxAnisotropy: number
): LunarSkyDomeHandle {
  const root = new THREE.Group();
  root.name = 'LunarSurfaceSky';

  // 1. Toggleable crisp starfield sphere
  const starCount = 1500;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  let seed = 421969;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < starCount; i++) {
    const u = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const sinTheta = Math.sqrt(Math.max(0, 1 - u * u));
    starPositions[i * 3] = STAR_DOME_RADIUS_M * sinTheta * Math.cos(phi);
    starPositions[i * 3 + 1] = STAR_DOME_RADIUS_M * u;
    starPositions[i * 3 + 2] = STAR_DOME_RADIUS_M * sinTheta * Math.sin(phi);

    const tintRoll = rand();
    const brightness = 0.55 + rand() * 0.45;
    if (tintRoll < 0.22) {
      starColors[i * 3] = brightness * 0.85;
      starColors[i * 3 + 1] = brightness * 0.92;
      starColors[i * 3 + 2] = brightness;
    } else if (tintRoll < 0.38) {
      starColors[i * 3] = brightness;
      starColors[i * 3 + 1] = brightness * 0.92;
      starColors[i * 3 + 2] = brightness * 0.78;
    } else {
      starColors[i * 3] = brightness;
      starColors[i * 3 + 1] = brightness;
      starColors[i * 3 + 2] = brightness;
    }
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 28,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: false,
    depthWrite: false,
    fog: false,
  });
  const starsPoints = new THREE.Points(starGeo, starMat);
  starsPoints.visible = false;
  starsPoints.frustumCulled = false;
  root.add(starsPoints);

  // 2. Earth in the sky at ~1.9° angular diameter with custom opposite-phase solar terminator shader
  const loader = new THREE.TextureLoader();
  const earthTex = loader.load(earthTextureUrl, (loaded) => {
    capTextureForDevice(loaded);
  });
  earthTex.colorSpace = THREE.SRGBColorSpace;
  earthTex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));

  const earthUniforms = {
    uMap: { value: earthTex },
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
  };

  const earthMat = new THREE.ShaderMaterial({
    uniforms: earthUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 albedo = texture2D(uMap, vUv).rgb;
        vec3 n = normalize(vWorldNormal);
        float ndl = dot(n, normalize(uSunDir));
        float day = smoothstep(-0.08, 0.14, ndl);
        float limb = pow(max(0.0, 1.0 - max(0.0, dot(n, normalize(vViewDir)))), 3.2);
        vec3 earthDay = albedo * (0.25 + 1.05 * max(0.0, ndl));
        vec3 atmosLimb = vec3(0.36, 0.66, 1.0) * limb * (0.28 + 0.72 * day);
        vec3 nightGlow = albedo * 0.025 + vec3(0.02, 0.04, 0.08) * limb;
        vec3 col = mix(nightGlow, earthDay, day) + atmosLimb;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthWrite: true,
    fog: false,
  });

  // Base unit sphere scaled dynamically from earthAngularDiameterDeg (~1.90 deg -> r ~ 232 m at 14 km)
  const earthGeo = new THREE.SphereGeometry(1, 48, 32);
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  earthMesh.frustumCulled = false;
  // Slight axial tilt for realistic geographic presentation from lunar orbit
  earthMesh.rotation.set(0.35, -1.1, 0.22);
  root.add(earthMesh);

  const update = (
    skyState: LunarSurfaceSkyState,
    anchorPos: THREE.Vector3,
    starsVisible: boolean
  ) => {
    root.position.copy(anchorPos);
    starsPoints.visible = starsVisible;

    const halfAngleRad = ((skyState.earthAngularDiameterDeg * 0.5) * Math.PI) / 180;
    const earthRadiusM = Math.max(12, EARTH_SKY_DISTANCE_M * Math.tan(halfAngleRad));
    earthMesh.position.set(
      skyState.earthDirLocal.x * EARTH_SKY_DISTANCE_M,
      skyState.earthDirLocal.y * EARTH_SKY_DISTANCE_M,
      skyState.earthDirLocal.z * EARTH_SKY_DISTANCE_M
    );
    earthMesh.scale.setScalar(earthRadiusM);
    earthUniforms.uSunDir.value
      .set(
        skyState.sunFromEarthDirLocal.x,
        skyState.sunFromEarthDirLocal.y,
        skyState.sunFromEarthDirLocal.z
      )
      .normalize();
  };

  return {
    root,
    update,
    dispose: () => {
      starGeo.dispose();
      starMat.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      earthTex.dispose();
    },
  };
}
