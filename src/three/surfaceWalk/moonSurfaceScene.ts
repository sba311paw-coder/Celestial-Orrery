import * as THREE from 'three';
import { StarSystemData } from '../../data/systems';
import {
  computeLunarSurfaceSkyState,
  LunarSurfaceSkyState,
} from '../../surface/surfaceAstronomy';
import { createLunarTerrainField, SurfaceTerrainField } from '../../surface/surfaceCraterField';
import {
  AstronautLocomotionState,
  createInitialAstronautState,
  evaluateDescentProfile,
  LUNAR_BOUNCE_PUSH_MS,
  LUNAR_WALK_SPEED_MS,
  stepAstronautLocomotion,
} from '../../surface/surfaceLocomotion';
import {
  formatCoordinatesLabel,
  getSurfaceSiteSpec,
} from '../../surface/surfaceSites';
import {
  SurfaceWalkCommandBridge,
  SurfaceWalkTelemetry,
} from '../../surface/surfaceTypes';
import { Apollo11HardwareHandle, buildApollo11SiteHardware } from './apollo11Hardware';
import { buildLunarSkyDome, LunarSkyDomeHandle } from './lunarSkyDome';

export interface MoonSurfaceExperienceOptions {
  system: StarSystemData;
  simDays: number;
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  environmentTexture: THREE.Texture | null;
  onTelemetry: (snapshot: SurfaceWalkTelemetry) => void;
  onCompleteExit: () => void;
}

export interface MoonSurfaceExperienceHandle {
  scene: THREE.Scene;
  commands: SurfaceWalkCommandBridge;
  updateFrame: (params: {
    dtSec: number;
    simDays: number;
    system: StarSystemData;
    isXrPresenting: boolean;
    xrSession: XRSession | null;
    xrRig: THREE.Group;
    xrCamera: THREE.Camera | null;
  }) => void;
  raycastXrAction: (ray: THREE.Ray) => 'back-to-orbit' | 'bounce' | null;
  getCameraSnapshotForDebug?: () => { x: number; y: number; z: number; phase: string };
  dispose: () => void;
}

/** Smoothly warps normalized [-1, 1] grid coordinate to [-halfExtent, +halfExtent] with ~1.3 m spacing at center. */
function warpTerrainCoord(u: number, halfExtentM: number): number {
  const linearShare = 155 / halfExtentM;
  const polyShare = 1 - linearShare;
  const u2 = u * u;
  return halfExtentM * (linearShare * u + polyShare * u * u2 * u2);
}

/** Creates high-detail tiled lunar regolith albedo + micro-bump textures (albedo ~0.12 linear). */
function createRegolithTextures(maxAnisotropy: number): {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;

  const aCtx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  if (aCtx && bCtx) {
    const aImg = aCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    let s = 196907;
    const nextRand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < size * size; i++) {
      const grain = nextRand();
      const fineSpeck = nextRand() > 0.96 ? (nextRand() - 0.5) * 32 : 0;
      // Albedo ~0.12 linear corresponds to ~#61646a sRGB (~97-106 / 255) before directional lighting
      const baseGrey = Math.max(58, Math.min(148, Math.round(92 + (grain - 0.5) * 26 + fineSpeck)));
      const bumpVal = Math.max(0, Math.min(255, Math.round(128 + (grain - 0.5) * 150 + fineSpeck * 1.4)));
      const idx = i * 4;
      aImg.data[idx] = baseGrey;
      aImg.data[idx + 1] = baseGrey + 1;
      aImg.data[idx + 2] = baseGrey + 3;
      aImg.data[idx + 3] = 255;

      bImg.data[idx] = bumpVal;
      bImg.data[idx + 1] = bumpVal;
      bImg.data[idx + 2] = bumpVal;
      bImg.data[idx + 3] = 255;
    }
    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(220, 220);
  albedoMap.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  albedoMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(220, 220);
  bumpMap.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  bumpMap.needsUpdate = true;

  return { albedoMap, bumpMap };
}

/** Builds a crisp 3D spatial "Back to orbit" button inside XR rig space for headset ray/pinch exit. */
function buildXrBackToOrbitButton(maxAnisotropy: number): {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'XrSurfaceBackToOrbitButton';
  group.visible = false;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b1324';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '600 44px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Back to orbit', 256, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));

  const geo = new THREE.PlaneGeometry(0.42, 0.105);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    side: THREE.DoubleSide,
  });
  const hitMesh = new THREE.Mesh(geo, mat);
  hitMesh.userData = { surfaceXrAction: 'back-to-orbit' };
  group.add(hitMesh);

  // Comfortable wrist/lower-left HUD position at 1:1 scale
  group.position.set(-0.34, 1.02, -1.15);
  group.rotation.set(-0.32, 0.22, 0);

  return {
    group,
    hitMesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

/**
 * Creates the full lazy-loaded Moon Landing & Surface Walk 3D experience.
 * Reusable pattern: takes site configuration from `SURFACE_SITES['moon']`,
 * builds orbital descent globe + 6.4 km cratered horizon patch + Apollo 11 site +
 * airless sky + Earth phase sphere + 1.62 m/s^2 locomotion + WebXR 'local-floor' rig.
 */
export function createMoonSurfaceExperience(
  options: MoonSurfaceExperienceOptions
): MoonSurfaceExperienceHandle {
  const site = getSurfaceSiteSpec('moon');
  const enableShadows = !options.isSoftwareGl;

  const scene = new THREE.Scene();
  scene.name = 'LunarSurfaceWalkScene';
  scene.background = new THREE.Color(site.skyColorHex);
  // Airless world: explicitly no atmospheric fog or horizon haze
  scene.fog = null;
  if (options.environmentTexture) {
    scene.environment = options.environmentTexture;
    scene.environmentIntensity = 0.22;
  }

  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Terrain Field & 6.4 km Watertight Radial-Warped Mesh
  const halfExtentM = site.patchSizeM * 0.5;
  const terrain: SurfaceTerrainField = createLunarTerrainField(site.bodyRadiusM, halfExtentM);
  const segments = options.isSoftwareGl ? 150 : 220;
  const terrainGeo = new THREE.BufferGeometry();
  const vertCountPerSide = segments + 1;
  const positions = new Float32Array(vertCountPerSide * vertCountPerSide * 3);
  const uvs = new Float32Array(vertCountPerSide * vertCountPerSide * 2);
  const colors = new Float32Array(vertCountPerSide * vertCountPerSide * 3);
  const indices = new Uint32Array(segments * segments * 6);

  let vi = 0;
  let ui = 0;
  for (let iz = 0; iz <= segments; iz++) {
    const vz = (iz / segments) * 2 - 1;
    const wz = warpTerrainCoord(vz, halfExtentM);
    for (let ix = 0; ix <= segments; ix++) {
      const ux = (ix / segments) * 2 - 1;
      const wx = warpTerrainCoord(ux, halfExtentM);
      const wy = terrain.groundHeightAt(wx, wz);

      positions[vi] = wx;
      positions[vi + 1] = wy;
      positions[vi + 2] = wz;

      // Subtle regolith shading: crater interiors slightly cooler/darker, rims slightly brighter
      const relief = terrain.localReliefAt(wx, wz);
      const shade = THREE.MathUtils.clamp(0.92 + relief * 0.035, 0.72, 1.12);
      colors[vi] = shade;
      colors[vi + 1] = shade;
      colors[vi + 2] = shade * 1.01;
      vi += 3;

      uvs[ui] = wx / site.patchSizeM + 0.5;
      uvs[ui + 1] = wz / site.patchSizeM + 0.5;
      ui += 2;
    }
  }

  let ii = 0;
  for (let iz = 0; iz < segments; iz++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = iz * vertCountPerSide + ix;
      const b = a + 1;
      const c = (iz + 1) * vertCountPerSide + ix;
      const d = c + 1;
      indices[ii++] = a;
      indices[ii++] = c;
      indices[ii++] = b;
      indices[ii++] = b;
      indices[ii++] = c;
      indices[ii++] = d;
    }
  }
  terrainGeo.setIndex(new THREE.BufferAttribute(indices, 1));
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  disposables.push(terrainGeo);

  const { albedoMap: regolithAlbedo, bumpMap: regolithBump } = createRegolithTextures(
    options.maxAnisotropy
  );
  disposables.push(regolithAlbedo, regolithBump);

  const terrainMat = new THREE.MeshStandardMaterial({
    map: regolithAlbedo,
    bumpMap: regolithBump,
    bumpScale: 0.045,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.02,
    envMapIntensity: 0.08,
    transparent: true,
    opacity: 0,
  });
  disposables.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = enableShadows;
  terrainMesh.castShadow = false;
  terrainMesh.visible = false;
  scene.add(terrainMesh);

  // 2. Scattered Lunar Rocks (InstancedMesh)
  const rockCount = options.isSoftwareGl ? 240 : 480;
  const rockGeo = new THREE.DodecahedronGeometry(0.18, 0);
  // Slightly perturb rock vertices once for angular basalt look
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const px = rPos.getX(i);
    const py = rPos.getY(i);
    const pz = rPos.getZ(i);
    const k = 0.85 + 0.3 * Math.abs(Math.sin(px * 19.3 + py * 7.1 + pz * 13.7));
    rPos.setXYZ(i, px * k, py * (0.65 + 0.25 * k), pz * k);
  }
  rockGeo.computeVertexNormals();
  disposables.push(rockGeo);

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x5d6066,
    roughness: 0.94,
    metalness: 0.04,
    envMapIntensity: 0.1,
  });
  disposables.push(rockMat);

  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = enableShadows;
  rockInst.receiveShadow = enableShadows;
  {
    let rSeed = 20190720;
    const rRand = () => {
      rSeed = (rSeed * 1664525 + 1013904223) >>> 0;
      return rSeed / 4294967296;
    };
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rockCount; i++) {
      const ang = rRand() * Math.PI * 2;
      const dist = 4.8 + Math.pow(rRand(), 1.45) * 260;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      const gy = terrain.groundHeightAt(rx, rz);
      const scaleBase = rRand() < 0.82 ? 0.22 + rRand() * 0.65 : 0.9 + rRand() * 1.9;
      dummy.position.set(rx, gy + scaleBase * 0.04, rz);
      dummy.rotation.set(rRand() * 0.6, rRand() * Math.PI * 2, rRand() * 0.6);
      dummy.scale.set(
        scaleBase * (0.8 + rRand() * 0.5),
        scaleBase * (0.55 + rRand() * 0.5),
        scaleBase * (0.8 + rRand() * 0.5)
      );
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    rockInst.instanceMatrix.needsUpdate = true;
  }
  rockInst.visible = false;
  scene.add(rockInst);

  // 3. Real Sun + Earth Sky Dome (Earth computed at ~1.9 deg, opposite phase)
  const initialSky: LunarSurfaceSkyState = computeLunarSurfaceSkyState(
    options.system,
    options.simDays,
    site.latDeg,
    site.lonDeg
  );
  const skyDome: LunarSkyDomeHandle = buildLunarSkyDome(
    '/nasa/maps/earth.jpg',
    options.maxAnisotropy
  );
  disposables.push(skyDome);
  scene.add(skyDome.root);

  // 4. Apollo 11 Hardware (LM Eagle Descent Stage, Flag, LRRR, PSEP, Bootprints)
  const hardware: Apollo11HardwareHandle = buildApollo11SiteHardware(
    terrain,
    initialSky.earthDirLocal,
    options.maxAnisotropy,
    enableShadows
  );
  disposables.push(hardware);
  hardware.root.visible = false;
  scene.add(hardware.root);

  // 5. Orbital Descent Moon Globe (/nasa/maps/moon.jpg) tangent beneath (0, 0, 0)
  const texLoader = new THREE.TextureLoader();
  const moonOrbitalTex = texLoader.load(site.globalMapUrl);
  moonOrbitalTex.colorSpace = THREE.SRGBColorSpace;
  moonOrbitalTex.anisotropy = Math.min(8, Math.max(1, options.maxAnisotropy));
  disposables.push(moonOrbitalTex);

  const orbitalMoonGeo = new THREE.SphereGeometry(site.bodyRadiusM, 96, 64);
  disposables.push(orbitalMoonGeo);
  const orbitalMoonMat = new THREE.MeshStandardMaterial({
    map: moonOrbitalTex,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.05,
    transparent: true,
    opacity: 1,
  });
  disposables.push(orbitalMoonMat);

  // Wrap orbital sphere inside a pivot centered at (0, -R, 0) rotated so Tranquility Base
  // (0.674°N, 23.473°E) sits cleanly at the top apex (0, 0, 0) underneath the descending craft.
  const orbitalPivot = new THREE.Group();
  orbitalPivot.position.set(0, -site.bodyRadiusM, 0);
  const orbitalMesh = new THREE.Mesh(orbitalMoonGeo, orbitalMoonMat);
  // Standard Three.js SphereGeometry UV u=0.5 is +X; align lon=23.473E and lat=0.674N to +Y apex
  const latRad = (site.latDeg * Math.PI) / 180;
  const lonRad = (site.lonDeg * Math.PI) / 180;
  orbitalMesh.rotation.order = 'ZYX';
  orbitalMesh.rotation.set(0, -lonRad - Math.PI / 2, -Math.PI / 2 + latRad);
  orbitalPivot.add(orbitalMesh);
  scene.add(orbitalPivot);

  // 6. Lighting: Crisp Sunlight + Hard Shadows + Subtle Ground Bounce / Night Earthshine
  const sunLight = new THREE.DirectionalLight(0xfffdf8, 3.25);
  sunLight.castShadow = enableShadows;
  sunLight.shadow.mapSize.set(enableShadows ? 2048 : 512, enableShadows ? 2048 : 512);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.camera.left = -45;
  sunLight.shadow.camera.right = 45;
  sunLight.shadow.camera.top = 45;
  sunLight.shadow.camera.bottom = -45;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Extremely subtle regolith self-bounce only (zero blue atmospheric ambient!)
  const bounceLight = new THREE.HemisphereLight(0x000000, 0x1a1c21, 0.2);
  scene.add(bounceLight);

  // 7. WebXR spatial "Back to orbit" button attached to xrRig when presenting
  const xrBackButton = buildXrBackToOrbitButton(options.maxAnisotropy);
  disposables.push(xrBackButton);

  // 8. State machine: descending (40s from 110 km) -> surface -> ascending (quick ~1s lift)
  let phase: 'descending' | 'surface' | 'ascending' = 'descending';
  let descentElapsedSec = 0;
  let ascentElapsedSec = 0;
  let starsVisible = false;
  let exitDispatched = false;
  const astronaut: AstronautLocomotionState = createInitialAstronautState(
    0,
    11.5,
    0, // facing -Z (directly toward Lunar Module Eagle's ladder & porch!)
    -0.05
  );

  // Input trackers (desktop keyboard + pointer drag + touch thumbstick)
  const keysDown = new Set<string>();
  let jumpQueued = false;
  let touchMoveX = 0;
  let touchMoveY = 0;
  let isPointerDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let activeDragPointerId: number | null = null;
  let xrJumpHeld = false;
  let xrSnapTurnCooldown = 0;
  let lastTelemetryPushMs = 0;

  const applyLookDelta = (dxPx: number, dyPx: number) => {
    const sensitivity = 0.0032;
    astronaut.yawRad -= dxPx * sensitivity;
    astronaut.pitchRad = THREE.MathUtils.clamp(
      astronaut.pitchRad - dyPx * sensitivity,
      -1.35,
      1.42
    );
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    const target = ev.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    if (
      ev.code === 'KeyW' ||
      ev.code === 'KeyA' ||
      ev.code === 'KeyS' ||
      ev.code === 'KeyD' ||
      ev.code === 'ArrowUp' ||
      ev.code === 'ArrowDown' ||
      ev.code === 'ArrowLeft' ||
      ev.code === 'ArrowRight' ||
      ev.code === 'Space'
    ) {
      keysDown.add(ev.code);
      if (ev.code === 'Space') {
        jumpQueued = true;
        ev.preventDefault();
      }
    }
  };

  const onKeyUp = (ev: KeyboardEvent) => {
    keysDown.delete(ev.code);
  };

  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    isPointerDragging = true;
    activeDragPointerId = ev.pointerId;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
  };

  const onPointerMove = (ev: PointerEvent) => {
    if (!isPointerDragging || ev.pointerId !== activeDragPointerId) return;
    const dx = ev.clientX - lastPointerX;
    const dy = ev.clientY - lastPointerY;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    if (phase === 'surface') {
      applyLookDelta(dx, dy);
    }
  };

  const onPointerUp = (ev: PointerEvent) => {
    if (ev.pointerId === activeDragPointerId) {
      isPointerDragging = false;
      activeDragPointerId = null;
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  options.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  const touchStartLanding = () => {
    if (phase === 'surface') return;
    phase = 'surface';
    orbitalPivot.visible = false;
    terrainMesh.visible = true;
    terrainMat.transparent = false;
    terrainMat.opacity = 1;
    rockInst.visible = true;
    hardware.root.visible = true;
    options.camera.near = 0.15;
    options.camera.far = 25_000;
    options.camera.updateProjectionMatrix();
  };

  const commands: SurfaceWalkCommandBridge = {
    skipToSurface: () => {
      touchStartLanding();
    },
    triggerBounce: () => {
      if (phase === 'surface') {
        jumpQueued = true;
      }
    },
    toggleStars: () => {
      starsVisible = !starsVisible;
      return starsVisible;
    },
    requestBackToOrbit: () => {
      if (phase === 'ascending' || exitDispatched) return;
      if (phase === 'descending') {
        // Immediate return if still descending from orbit
        exitDispatched = true;
        options.onCompleteExit();
        return;
      }
      phase = 'ascending';
      ascentElapsedSec = 0;
    },
    setTouchMoveVector: (x: number, y: number) => {
      touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
      touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
    },
    addLookDelta: (dxPx: number, dyPx: number) => {
      if (phase === 'surface') {
        applyLookDelta(dxPx, dyPx);
      }
    },
  };

  // Pre-allocated scratch vectors for tick loop (zero per-frame allocations)
  const _skyAnchor = new THREE.Vector3();
  const _xrFwd = new THREE.Vector3();
  const _xrRight = new THREE.Vector3();
  const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _xrRaycaster = new THREE.Raycaster();
  const _worldUp = new THREE.Vector3(0, 1, 0);

  const updateLightingAndSky = (
    skyState: LunarSurfaceSkyState,
    anchorX: number,
    anchorY: number,
    anchorZ: number
  ) => {
    const sunUp = skyState.sunElevationDeg > 0.5;
    if (sunUp) {
      sunLight.color.setHex(0xfffdf8);
      // Smoothly lift low-sun grazing intensity while preserving long dramatic shadows
      const grazingBoost = skyState.sunElevationDeg < 6 ? 2.5 : 3.25;
      sunLight.intensity = grazingBoost;
      sunLight.position.set(
        anchorX + skyState.sunDirLocal.x * 110,
        anchorY + Math.max(4, skyState.sunDirLocal.y * 110),
        anchorZ + skyState.sunDirLocal.z * 110
      );
      bounceLight.intensity = 0.22;
    } else {
      // Lunar night at current simDays: honest cool Earthshine from Earth's sky direction
      sunLight.color.setHex(0x9fbce8);
      sunLight.intensity = 0.85 * Math.max(0.35, skyState.earthLitFraction);
      sunLight.position.set(
        anchorX + skyState.earthDirLocal.x * 110,
        anchorY + Math.max(18, skyState.earthDirLocal.y * 110),
        anchorZ + skyState.earthDirLocal.z * 110
      );
      bounceLight.intensity = 0.34;
    }
    sunLight.target.position.set(anchorX, anchorY, anchorZ);
    sunLight.target.updateMatrixWorld();

    _skyAnchor.set(anchorX, anchorY, anchorZ);
    skyDome.update(skyState, _skyAnchor, starsVisible);
  };

  const updateFrame: MoonSurfaceExperienceHandle['updateFrame'] = ({
    dtSec,
    simDays,
    system,
    isXrPresenting,
    xrSession,
    xrRig,
    xrCamera,
  }) => {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    const skyState = computeLunarSurfaceSkyState(system, simDays, site.latDeg, site.lonDeg);

    let telemetryAltitudeM = 0;
    let telemetryVerticalSpeedMs = 0;
    let telemetryDescentProgress = 1;

    if (phase === 'descending') {
      if (isXrPresenting) {
        // In WebXR jump directly onto the surface at 1:1 scale to prevent motion sickness
        touchStartLanding();
      } else {
        descentElapsedSec += dt;
        const sample = evaluateDescentProfile(
          descentElapsedSec,
          site.descentDurationSec,
          site.orbitAltitudeM
        );
        telemetryAltitudeM = sample.altitudeM;
        telemetryVerticalSpeedMs = sample.verticalSpeedMs;
        telemetryDescentProgress = sample.progress;

        // Crossfade orbital Moon globe into local cratered terrain below 2,000 m
        if (sample.altitudeM > site.blendAltitudeM) {
          orbitalPivot.visible = true;
          orbitalMoonMat.opacity = 1;
          terrainMesh.visible = false;
          rockInst.visible = false;
          hardware.root.visible = false;
        } else {
          const blendT = THREE.MathUtils.clamp(
            (sample.altitudeM - 350) / (site.blendAltitudeM - 350),
            0,
            1
          );
          orbitalPivot.visible = blendT > 0.01;
          orbitalMoonMat.opacity = blendT;
          terrainMesh.visible = true;
          terrainMat.transparent = blendT > 0.01;
          terrainMat.opacity = 1 - blendT;
          rockInst.visible = blendT < 0.72;
          hardware.root.visible = blendT < 0.85;
        }

        // Dynamic depth precision from 110 km orbit down to 1.7 m eye height
        const targetNear = THREE.MathUtils.clamp(sample.altitudeM * 0.02, 0.15, 320);
        const targetFar = sample.altitudeM > 2000 ? 4_200_000 : 25_000;
        if (
          Math.abs(options.camera.near - targetNear) > targetNear * 0.15 ||
          Math.abs(options.camera.far - targetFar) > 500
        ) {
          options.camera.near = targetNear;
          options.camera.far = targetFar;
          options.camera.updateProjectionMatrix();
        }

        const groundY = terrain.groundHeightAt(astronaut.x, astronaut.z);
        const camY = groundY + site.eyeHeightM + sample.altitudeM;
        const camZ = astronaut.z + sample.downrangeOffsetM;
        options.camera.position.set(astronaut.x, camY, camZ);
        _camEuler.set(-sample.pitchDownRad, astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_camEuler);

        updateLightingAndSky(skyState, astronaut.x, groundY, astronaut.z);

        if (sample.progress >= 1) {
          touchStartLanding();
        }
      }
    }

    if (phase === 'surface') {
      // Ensure clean opaque surface rendering
      if (terrainMat.transparent) {
        terrainMat.transparent = false;
        terrainMat.opacity = 1;
      }
      terrainMesh.visible = true;
      orbitalPivot.visible = false;
      rockInst.visible = true;
      hardware.root.visible = true;

      if (isXrPresenting) {
        // Attach 3D "Back to orbit" button inside XR rig
        if (xrBackButton.group.parent !== xrRig) {
          xrRig.add(xrBackButton.group);
        }
        xrBackButton.group.visible = true;

        // Read headset forward/right + WebXR controller thumbsticks
        let moveFwd = touchMoveY;
        let moveRight = touchMoveX;
        let jumpNow = jumpQueued;
        jumpQueued = false;

        if (xrSession) {
          xrSnapTurnCooldown = Math.max(0, xrSnapTurnCooldown - dt);
          for (const src of xrSession.inputSources) {
            const gp = src.gamepad;
            if (!gp) continue;
            const axX = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] ?? 0;
            const axY = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] ?? 0;
            if (src.handedness === 'right') {
              if (Math.abs(axX) > 0.65 && xrSnapTurnCooldown <= 0) {
                xrRig.rotation.y -= Math.sign(axX) * (Math.PI / 6);
                xrSnapTurnCooldown = 0.28;
              }
            } else {
              if (Math.abs(axY) > 0.15) moveFwd += -axY;
              if (Math.abs(axX) > 0.15) moveRight += axX;
            }
            const jumpBtn = Boolean(gp.buttons[4]?.pressed || gp.buttons[5]?.pressed);
            if (jumpBtn && !xrJumpHeld) {
              jumpNow = true;
            }
            xrJumpHeld = jumpBtn;
          }
        }

        // Sync astronaut yaw with XR headset horizontal gaze for locomotion
        if (xrCamera) {
          xrCamera.getWorldDirection(_xrFwd);
          _xrFwd.y = 0;
          if (_xrFwd.lengthSq() > 1e-4) {
            _xrFwd.normalize();
            astronaut.yawRad = Math.atan2(-_xrFwd.x, -_xrFwd.z);
          }
        }

        stepAstronautLocomotion(astronaut, {
          dtSec: dt,
          gravityMs2: site.gravityMs2,
          walkSpeedMs: LUNAR_WALK_SPEED_MS,
          jumpPushVelocityMs: LUNAR_BOUNCE_PUSH_MS,
          moveForward: moveFwd,
          moveRight,
          jumpRequested: jumpNow,
          walkableRadiusM: site.walkableRadiusM,
          lmCenter: hardware.lmCenter,
        });

        const groundY = terrain.groundHeightAt(astronaut.x, astronaut.z);
        // 'local-floor' puts physical floor at y=0, so user's real head height IS eye height above ground!
        xrRig.scale.set(1, 1, 1);
        xrRig.position.set(astronaut.x, groundY + astronaut.airborneOffsetM, astronaut.z);
        updateLightingAndSky(skyState, astronaut.x, groundY, astronaut.z);
      } else {
        xrBackButton.group.visible = false;
        let moveFwd = touchMoveY;
        let moveRight = touchMoveX;
        if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) moveFwd += 1;
        if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) moveFwd -= 1;
        if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) moveRight += 1;
        if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) moveRight -= 1;

        const jumpNow = jumpQueued;
        jumpQueued = false;

        stepAstronautLocomotion(astronaut, {
          dtSec: dt,
          gravityMs2: site.gravityMs2,
          walkSpeedMs: LUNAR_WALK_SPEED_MS,
          jumpPushVelocityMs: LUNAR_BOUNCE_PUSH_MS,
          moveForward: moveFwd,
          moveRight,
          jumpRequested: jumpNow,
          walkableRadiusM: site.walkableRadiusM,
          lmCenter: hardware.lmCenter,
        });

        const groundY = terrain.groundHeightAt(astronaut.x, astronaut.z);
        const eyeY = groundY + site.eyeHeightM + astronaut.airborneOffsetM;
        options.camera.position.set(astronaut.x, eyeY, astronaut.z);
        _camEuler.set(astronaut.pitchRad, astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_camEuler);
        updateLightingAndSky(skyState, astronaut.x, groundY, astronaut.z);
      }
    }

    if (phase === 'ascending') {
      xrBackButton.group.visible = false;
      if (isXrPresenting) {
        if (!exitDispatched) {
          exitDispatched = true;
          options.onCompleteExit();
        }
      } else {
        ascentElapsedSec += dt;
        const t = Math.min(1, ascentElapsedSec / 1.05);
        const ascentAltM = 2_600 * (t * t * t);
        telemetryAltitudeM = ascentAltM;
        telemetryVerticalSpeedMs = (2_600 * 3 * t * t) / 1.05;
        const groundY = terrain.groundHeightAt(astronaut.x, astronaut.z);
        options.camera.position.set(
          astronaut.x,
          groundY + site.eyeHeightM + ascentAltM,
          astronaut.z + t * 320
        );
        _camEuler.set(-0.62 * t + astronaut.pitchRad * (1 - t), astronaut.yawRad, 0, 'YXZ');
        options.camera.quaternion.setFromEuler(_camEuler);
        updateLightingAndSky(skyState, astronaut.x, groundY, astronaut.z);
        if (t >= 1 && !exitDispatched) {
          exitDispatched = true;
          options.onCompleteExit();
        }
      }
    }

    // Throttle React HUD telemetry updates to ~15 Hz to keep rendering buttery
    const nowMs = performance.now();
    if (nowMs - lastTelemetryPushMs >= 65 || phase === 'descending') {
      lastTelemetryPushMs = nowMs;
      options.onTelemetry({
        siteId: site.id,
        siteLabel: site.siteName,
        coordinatesLabel: formatCoordinatesLabel(site.latDeg, site.lonDeg),
        landingDateLabel: site.landingDateLabel,
        attributionLine: site.attributionLine,
        phase,
        altitudeM: telemetryAltitudeM,
        verticalSpeedMs: telemetryVerticalSpeedMs,
        descentProgress: telemetryDescentProgress,
        distanceWalkedM: astronaut.distanceWalkedM,
        sunElevationDeg: skyState.sunElevationDeg,
        sunAzimuthDeg: skyState.sunAzimuthDeg,
        earthLitFraction: skyState.earthLitFraction,
        moonLitFraction: skyState.moonLitFraction,
        isAirborne: !astronaut.grounded,
        starsVisible,
      });
    }
  };

  const raycastXrAction: MoonSurfaceExperienceHandle['raycastXrAction'] = (ray) => {
    if (!xrBackButton.group.visible) return null;
    xrBackButton.group.updateMatrixWorld(true);
    _xrRaycaster.ray.copy(ray);
    const hits = _xrRaycaster.intersectObject(xrBackButton.hitMesh, false);
    if (hits.length > 0) {
      return 'back-to-orbit';
    }
    return null;
  };

  const dispose = () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    options.domElement.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    if (xrBackButton.group.parent) {
      xrBackButton.group.parent.remove(xrBackButton.group);
    }
    scene.clear();
    for (const d of disposables) {
      d.dispose();
    }
  };

  // Silence unused lint on helper vectors reserved for XR frame orientation
  void _xrRight;
  void _worldUp;

  return {
    scene,
    commands,
    updateFrame,
    raycastXrAction,
    getCameraSnapshotForDebug: () => ({
      x: astronaut.x,
      y: terrain.groundHeightAt(astronaut.x, astronaut.z) + site.eyeHeightM + astronaut.airborneOffsetM,
      z: astronaut.z,
      phase,
    }),
    dispose,
  };
}
