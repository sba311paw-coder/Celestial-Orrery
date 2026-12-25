import * as THREE from 'three';
import { apiUrl } from '../utils/apiUrl';
import { scheduleAfterFirstFrameIdle } from '../utils/lazyFeature';

/**
 * ESO Milky Way Panorama (eso0932a) — Serge Brunier / ESO, CC BY 4.0.
 * Publication JPEG (6000x3000 equirectangular, galactic coordinates).
 */
export const ESO_MILKY_WAY_PUB_URL =
  'https://cdn.eso.org/images/publicationjpg/eso0932a.jpg';
export const ESO_MILKY_WAY_SCREEN_URL =
  'https://cdn.eso.org/images/screen/eso0932a.jpg';
export const ESO_MILKY_WAY_CREDIT = 'ESO/S. Brunier (CC BY 4.0)';
export const ESO_MILKY_WAY_SOURCE_PAGE =
  'https://www.eso.org/public/images/eso0932a/';

export const REAL_SKY_SPHERE_RADIUS = 450;

export const LOCAL_SKY_IMAGE_2048_FILE = 'textures/eso-milky-way-2048.jpg';
export const LOCAL_SKY_IMAGE_4096_FILE = 'textures/eso-milky-way-4096.jpg';

/**
 * Picks the bundled local ESO Milky Way sky image URL using `import.meta.env.BASE_URL`
 * (no `/api/` proxy, no absolute `https://` URL) so it loads cleanly on web and inside
 * the Capacitor iOS app bundle.
 */
export function pickSkyImageUrl(maxWidthPx: number): string {
  const rawBase =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const file =
    maxWidthPx <= 2048 ? LOCAL_SKY_IMAGE_2048_FILE : LOCAL_SKY_IMAGE_4096_FILE;
  return `${base}${file}`;
}

/**
 * Builds the safe same-origin proxy URL for an allowlisted external space image.
 */
export function buildSpaceImageProxyUrl(rawUrl: string): string {
  return apiUrl(`/api/space-image?src=${encodeURIComponent(rawUrl)}`);
}

/**
 * Detects mobile or low-memory devices so we cap texture widths at 2048 px
 * and keep frame times smooth on phones.
 */
export function isLowMemoryOrMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) {
    return true;
  }
  const smallViewport = Math.min(window.innerWidth, window.innerHeight) <= 820;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return smallViewport || coarsePointer;
}

let xrMaxTextureWidthOverride: number | null = null;

/**
 * Sets or clears an active WebXR texture width cap (e.g. 2048 px in Smooth headset mode).
 */
export function setXrMaxTextureWidthCap(maxWidthPx: number | null): void {
  xrMaxTextureWidthOverride =
    typeof maxWidthPx === 'number' && Number.isFinite(maxWidthPx) && maxWidthPx >= 512
      ? Math.round(maxWidthPx)
      : null;
}

export function getXrMaxTextureWidthCap(): number | null {
  return xrMaxTextureWidthOverride;
}

export const PHONE_MAX_TEXTURE_PX = 2048;

/**
 * Releases a decoded `HTMLImageElement`'s backing bitmap after canvas/GPU upload
 * so Safari's WebContent process does not retain multi-megabyte raw image buffers.
 */
export function releaseImageElement(img: HTMLImageElement | null | undefined): void {
  if (!img) return;
  try {
    img.onload = null;
    img.onerror = null;
    img.src = '';
  } catch {
    // Ignore detached or mock image errors
  }
}

/**
 * Caps an `HTMLImageElement` to at most `maxPx` on its longest side on phones and
 * low-memory devices (or whenever an explicit `maxPx` smaller than the image is given).
 * Draws into a downscaled `<canvas>` and returns the original image untouched on desktop.
 */
export function capImageForDevice(
  img: HTMLImageElement,
  maxPx?: number
): HTMLCanvasElement | HTMLImageElement {
  const naturalW = img.naturalWidth || img.width || 0;
  const naturalH = img.naturalHeight || img.height || 0;
  const limit =
    typeof maxPx === 'number' && Number.isFinite(maxPx) && maxPx > 0
      ? Math.round(maxPx)
      : isLowMemoryOrMobileDevice()
        ? PHONE_MAX_TEXTURE_PX
        : Number.POSITIVE_INFINITY;

  const longest = Math.max(naturalW, naturalH);
  if (longest <= limit || longest <= 0 || typeof document === 'undefined') {
    return img;
  }

  const scale = limit / longest;
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return img;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);
  return canvas;
}

/**
 * Ensures a loaded `THREE.Texture` (e.g. from `THREE.TextureLoader`) does not exceed
 * `maxPx` on phones/low-memory devices, replacing its image with a capped canvas and
 * releasing the decoded source `HTMLImageElement`.
 */
export function capTextureForDevice(
  texture: THREE.Texture,
  maxPx?: number
): THREE.Texture {
  const rawImg = texture.image as HTMLImageElement | undefined;
  if (!rawImg) return texture;
  const isImgElement =
    typeof HTMLImageElement !== 'undefined' && rawImg instanceof HTMLImageElement;
  const capped = capImageForDevice(rawImg, maxPx);
  if (capped !== rawImg) {
    texture.image = capped;
    texture.needsUpdate = true;
    if (isImgElement) {
      releaseImageElement(rawImg);
    }
  } else if (isImgElement && isLowMemoryOrMobileDevice()) {
    const prevOnUpdate = texture.onUpdate;
    texture.onUpdate = (tex) => {
      texture.onUpdate = prevOnUpdate;
      if (typeof prevOnUpdate === 'function') prevOnUpdate(tex);
      releaseImageElement(rawImg);
    };
  }
  return texture;
}

/**
 * Maximum equirectangular texture width for planetary maps & sky panoramas:
 * 2048 px on phones/low-memory devices or XR Smooth mode, 4096 px on desktop.
 */
export function getMaxPlanetTextureWidth(maxWebGlTextureSize = 4096): number {
  const baseCap = isLowMemoryOrMobileDevice() ? PHONE_MAX_TEXTURE_PX : 4096;
  const effectiveCap =
    xrMaxTextureWidthOverride !== null
      ? Math.min(baseCap, xrMaxTextureWidthOverride)
      : baseCap;
  return Math.min(effectiveCap, Math.max(512, maxWebGlTextureSize));
}

/**
 * Computes the galactic-plane orientation quaternion for the sky sphere.
 * In `eso0932a`, the Milky Way equator sits at v = 0.5, North Galactic Pole at +Y,
 * and Galactic Center (l = 0°, b = 0°) at u = 0.5.
 * In `galacticCatalog.ts`, Galactic Center is along +X, North Galactic Pole is +Y,
 * and l = 90° is +Z.
 * In Solar System view (ecliptic = XZ), the Galactic plane is tilted by 60.19°
 * relative to the ecliptic (J2000 North Galactic Pole at λ ≈ 180.02°, β ≈ +29.81°).
 */
const GALACTIC_VIEW_QUAT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(0, Math.PI, 0, 'YXZ')
);
const ECLIPTIC_VIEW_QUAT = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(
    THREE.MathUtils.degToRad(60.19),
    Math.PI + THREE.MathUtils.degToRad(32.93),
    THREE.MathUtils.degToRad(-28.0),
    'YXZ'
  )
);

export interface BuiltRealSkySphere {
  root: THREE.Group;
  update: (
    dt: number,
    enabled: boolean,
    galaxyBlend: number,
    anchorPos: THREE.Vector3,
    brightness: number,
    isArPassthrough: boolean
  ) => void;
  setTextureWidthCap: (capPx: number | null) => void;
  getCurrentOpacity: () => number;
  isLoaded: () => boolean;
  dispose: () => void;
}

/**
 * Lazily resizes a loaded sky image to stay within the device's texture budget
 * (max 2048 px wide on phones, 4096 px on desktop) so mobile GPUs never stall.
 */
function createBoundedSkyTexture(
  img: HTMLImageElement,
  maxAnisotropy: number,
  maxWebGlTextureSize: number,
  explicitMaxWidth?: number
): THREE.Texture {
  const maxWidth =
    typeof explicitMaxWidth === 'number'
      ? Math.min(explicitMaxWidth, getMaxPlanetTextureWidth(maxWebGlTextureSize))
      : getMaxPlanetTextureWidth(maxWebGlTextureSize);
  const capped = capImageForDevice(img, maxWidth);
  const texture =
    capped !== img ? new THREE.CanvasTexture(capped as HTMLCanvasElement) : new THREE.Texture(img);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export const RealSkySphereShader = {
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader: `uniform sampler2D uMap;uniform float uHasMap,uBrightness,uOpacity;varying vec2 vUv;void main(){if(uHasMap<0.5)discard;vec3 t=texture2D(uMap,vUv).rgb;float lum=dot(t,vec3(0.2126,0.7152,0.0722));float k=smoothstep(0.018,0.11,lum);vec3 n=mix(vec3(0.002,0.003,0.006),vec3(lum*0.72),k);gl_FragColor=vec4(mix(n,t,k)*uBrightness,uOpacity);}`,
};

/**
 * Builds the real ESO Milky Way equirectangular sky sphere (`eso0932a`).
 * Loads lazily after initial paint from the bundled local `/textures/eso-milky-way-*.jpg`
 * panorama (falling back to `/api/space-image` if unavailable) while the procedural
 * `buildStarfield` provides instant stars at frame 0 and offline fallback.
 */
export function buildRealSkySphere(
  maxAnisotropy = 4,
  maxWebGlTextureSize = 4096
): BuiltRealSkySphere {
  const root = new THREE.Group();
  root.name = 'eso-milky-way-real-sky';
  root.visible = false;

  const geo = new THREE.SphereGeometry(REAL_SKY_SPHERE_RADIUS, 64, 32);
  geo.scale(-1, 1, 1);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null },
      uHasMap: { value: 0 },
      uBrightness: { value: 1 },
      uOpacity: { value: 0 },
    },
    vertexShader: RealSkySphereShader.vertexShader,
    fragmentShader: RealSkySphereShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'eso-milky-way-sky-mesh';
  mesh.renderOrder = -15;
  mesh.frustumCulled = false;
  root.add(mesh);

  let loadedTexture: THREE.Texture | null = null;
  let cappedTexture: THREE.Texture | null = null;
  let loadedSourceImage: HTMLImageElement | null = null;
  let activeWidthCap: number | null = null;
  let loadRequested = false;
  let loadFailed = false;
  let disposed = false;
  let smoothedOpacity = 0;
  let cancelIdle: (() => void) | null = null;

  const _interpQuat = new THREE.Quaternion();

  const applyActiveSkyTexture = () => {
    if (!loadedTexture) return;
    if (activeWidthCap !== null && loadedSourceImage) {
      const fullW =
        (loadedTexture.image as { width?: number } | undefined)?.width ??
        loadedSourceImage.naturalWidth ??
        0;
      if (fullW > activeWidthCap) {
        if (!cappedTexture) {
          cappedTexture = createBoundedSkyTexture(
            loadedSourceImage,
            maxAnisotropy,
            maxWebGlTextureSize,
            activeWidthCap
          );
        }
        if (mat.uniforms.uMap.value !== cappedTexture) {
          mat.uniforms.uMap.value = cappedTexture;
          mat.uniforms.uHasMap.value = 1;
        }
        return;
      }
    }
    if (mat.uniforms.uMap.value !== loadedTexture) {
      mat.uniforms.uMap.value = loadedTexture;
      mat.uniforms.uHasMap.value = 1;
    }
  };

  const setTextureWidthCap = (capPx: number | null) => {
    const normalized =
      typeof capPx === 'number' && Number.isFinite(capPx) && capPx >= 512
        ? Math.round(capPx)
        : null;
    if (normalized === activeWidthCap) return;
    if (cappedTexture) {
      cappedTexture.dispose();
      cappedTexture = null;
    }
    activeWidthCap = normalized;
    applyActiveSkyTexture();
  };

  const beginLoad = () => {
    if (loadRequested || loadFailed || disposed || typeof Image === 'undefined') return;
    loadRequested = true;

    const loadImageUrl = (
      srcUrl: string,
      useCrossOrigin: boolean,
      onFail?: () => void
    ) => {
      const img = new Image();
      if (useCrossOrigin) {
        img.crossOrigin = 'anonymous';
      }
      img.decoding = 'async';
      img.onload = () => {
        if (disposed) {
          releaseImageElement(img);
          return;
        }
        const tex = createBoundedSkyTexture(img, maxAnisotropy, maxWebGlTextureSize);
        if (isLowMemoryOrMobileDevice()) {
          // On phones the sky texture is already capped at 2048px; release raw bitmap immediately.
          loadedSourceImage = null;
          if (tex.image !== img) {
            releaseImageElement(img);
          } else {
            const prevOnUpdate = tex.onUpdate;
            tex.onUpdate = (t) => {
              tex.onUpdate = prevOnUpdate;
              if (typeof prevOnUpdate === 'function') prevOnUpdate(t);
              releaseImageElement(img);
            };
          }
        } else {
          loadedSourceImage = img;
        }
        if (loadedTexture) loadedTexture.dispose();
        if (cappedTexture) {
          cappedTexture.dispose();
          cappedTexture = null;
        }
        loadedTexture = tex;
        applyActiveSkyTexture();
      };
      img.onerror = () => {
        releaseImageElement(img);
        if (disposed) return;
        if (onFail) {
          onFail();
        } else {
          loadFailed = true;
          console.warn(
            '[Sky] Could not load ESO Milky Way panorama from local bundle or fallback sources; keeping procedural stars.'
          );
        }
      };
      img.src = srcUrl;
    };

    const localUrl = pickSkyImageUrl(getMaxPlanetTextureWidth(maxWebGlTextureSize));
    const proxiedPubUrl = buildSpaceImageProxyUrl(ESO_MILKY_WAY_PUB_URL);
    const proxiedScreenUrl = buildSpaceImageProxyUrl(ESO_MILKY_WAY_SCREEN_URL);

    // Load bundled local sky first (same-origin on web, bundled in iOS Capacitor
    // with no CORS requirement), then fall back to proxied ESO publication & screen JPEGs.
    loadImageUrl(localUrl, false, () => {
      loadImageUrl(proxiedPubUrl, true, () => {
        loadImageUrl(proxiedScreenUrl, true);
      });
    });
  };

  const scheduleLazyLoad = () => {
    if (loadRequested || loadFailed || disposed || cancelIdle || typeof window === 'undefined') return;
    cancelIdle = scheduleAfterFirstFrameIdle(() => {
      cancelIdle = null;
      beginLoad();
    }, 600);
  };

  const update = (
    dt: number,
    enabled: boolean,
    galaxyBlend: number,
    anchorPos: THREE.Vector3,
    brightness: number,
    isArPassthrough: boolean
  ) => {
    if (enabled && !loadRequested && !loadFailed && !isArPassthrough) {
      scheduleLazyLoad();
    }

    const ready = enabled && !isArPassthrough && loadedTexture !== null;
    const targetOpacity = ready ? 0.94 : 0;
    const clampedDt = Math.min(0.1, Math.max(0.001, dt));
    smoothedOpacity = THREE.MathUtils.damp(smoothedOpacity, targetOpacity, 3.8, clampedDt);

    if (smoothedOpacity < 0.004 && targetOpacity === 0) {
      smoothedOpacity = 0;
      root.visible = false;
      return;
    }

    root.visible = true;
    root.position.copy(anchorPos);

    // Smoothly align between true ecliptic inclination (60.19°) and flat Galactic view
    const clampedGalBlend = THREE.MathUtils.clamp(galaxyBlend, 0, 1);
    _interpQuat.copy(ECLIPTIC_VIEW_QUAT).slerp(GALACTIC_VIEW_QUAT, clampedGalBlend);
    mesh.quaternion.copy(_interpQuat);

    // Slightly dim the photo backdrop when viewing full 3D Milky Way / Cosmic Web so foreground structures pop
    const modeDim = THREE.MathUtils.lerp(0.84, 0.52, clampedGalBlend);
    const tintScalar = THREE.MathUtils.clamp(brightness * modeDim, 0.35, 1.15);
    mat.uniforms.uBrightness.value = tintScalar;
    mat.uniforms.uOpacity.value = smoothedOpacity;
  };

  const dispose = () => {
    disposed = true;
    cancelIdle?.();
    cancelIdle = null;
    geo.dispose();
    mat.dispose();
    if (loadedTexture) {
      loadedTexture.dispose();
      loadedTexture = null;
    }
    if (cappedTexture) {
      cappedTexture.dispose();
      cappedTexture = null;
    }
    releaseImageElement(loadedSourceImage);
    loadedSourceImage = null;
  };

  return {
    root,
    update,
    setTextureWidthCap,
    getCurrentOpacity: () => smoothedOpacity,
    isLoaded: () => loadedTexture !== null,
    dispose,
  };
}
