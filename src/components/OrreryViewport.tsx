import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  computeVisualBaselineFactor,
  getObserverPlanet,
  PARALLAX_BENCHMARK_STARS,
  ParallaxLiveTelemetry,
  ParallaxStarTelemetry,
} from '../data/parallax';
import {
  ActiveEclipseTelemetry,
  evaluatePlanetMoonEclipse,
} from '../data/orbitalEvents';
import {
  buildOrbitCurvePoints,
  CelestialBodyData,
  computeKeplerianState,
  computeKeplerianVelocityDir,
  getStarColorFromTemperature,
  KeplerianState,
  StarSystemData,
} from '../data/systems';
import {
  appendOrbitalTrailPoint,
  applyPlanetSurfaceColorMode,
  buildAsteroidBelt,
  buildEclipticGridGroup,
  buildHeliosphereBoundaryGroup,
  buildHillSphereOverlayGroup,
  buildLagrangeOverlayGroup,
  buildOrreryDialGroup,
  buildParallaxOverlayGroup,
  buildPlanetGroup,
  buildStarfield,
  buildStarGroup,
  buildVelocityVectorOverlayGroup,
  BuiltAsteroidBelt,
  BuiltHeliosphereBoundary,
  BuiltHillSphereOverlay,
  BuiltLagrangeOverlay,
  BuiltParallaxOverlay,
  BuiltPlanet,
  BuiltStar,
  BuiltVelocityVectorOverlay,
  computeVisualHillRadius,
  LAGRANGE_POINT_META,
  PARALLAX_ELLIPSE_SEGMENTS,
  PARALLAX_SKY_RADIUS,
  PARALLAX_VISUAL_GAIN,
  resetOrbitalTrail,
} from '../three/celestialModels';
import { ProceduralTextureLibrary, SurfaceColorMode } from '../three/proceduralTextures';
import { buildAnamorphicFlarePass, BuiltAnamorphicFlarePass } from '../three/anamorphicFlarePass';
import { buildGravityWellOverlay, BuiltGravityWellOverlay } from '../three/gravityWell';
import {
  buildLagrangeContoursOverlay,
  BuiltLagrangeContoursOverlay,
  LagrangeContourPlanetSnapshot,
} from '../three/lagrangeContours';
import { buildHighSpeedStreakPass, BuiltHighSpeedStreakPass } from '../three/highSpeedStreakPass';
import { buildSunLensFlare, BuiltSunLensFlare } from '../three/sunLensFlare';

export type CameraViewMode = 'system-follow' | 'top-down' | 'isometric';

export interface LiveBodyTelemetry {
  trueAnomalyDeg: number;
  distanceAU: number;
  velocityKmS: number;
  transitPhaseNorm?: number | null;
  activeEclipse?: ActiveEclipseTelemetry | null;
}

export interface OrreryViewportProps {
  system: StarSystemData;
  focusedBodyId: string | null;
  focusedMoonId?: string | null;
  onSelectBody: (bodyId: string | null) => void;
  onSelectMoon?: (bodyId: string, moonId: string) => void;
  isPlaying: boolean;
  timeScaleDaysPerSec: number;
  simDaysRef: React.MutableRefObject<number>;
  showOrbits: boolean;
  showTrails: boolean;
  showLabels: boolean;
  showHabitableZone: boolean;
  showOrreryDial: boolean;
  showEclipticGrid: boolean;
  showGravityWell: boolean;
  showLagrangePoints: boolean;
  showLagrangeContours: boolean;
  showLagrangeLabels: boolean;
  showHillSphere: boolean;
  showHillSphereLabels: boolean;
  showHeliopause: boolean;
  showHeliopauseLabels: boolean;
  parallaxView: boolean;
  showParallaxLabels: boolean;
  sunIntensity: number;
  ambientLightEnabled: boolean;
  dynamicLighting: boolean;
  showVelocityVectors: boolean;
  surfaceColorMode: SurfaceColorMode;
  cameraViewMode: CameraViewMode;
  cameraViewSignal: number;
  overviewSignal: number;
  focusSignal?: number;
  resetTrailsSignal: number;
  captureScreenshotRef?: React.MutableRefObject<((filename?: string) => boolean) | null>;
  onTelemetryUpdate: (
    simDays: number,
    telemetry: Record<string, LiveBodyTelemetry>,
    activeEclipses: ActiveEclipseTelemetry[]
  ) => void;
  onParallaxUpdate?: (telemetry: ParallaxLiveTelemetry) => void;
}

// Pre-allocated scratch math helpers (Zero GC inside render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _vec3D = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();
const _goalPos = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _projAxisX = new THREE.Vector3();
const _projAxisZ = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _velDir = { x: 0, y: 0, z: 0 };
const _velTip = new THREE.Vector3();

export const OrreryViewport: React.FC<OrreryViewportProps> = ({
  system,
  focusedBodyId,
  focusedMoonId = null,
  onSelectBody,
  onSelectMoon,
  isPlaying,
  timeScaleDaysPerSec,
  simDaysRef,
  showOrbits,
  showTrails,
  showLabels,
  showHabitableZone,
  showOrreryDial,
  showEclipticGrid,
  showGravityWell,
  showLagrangePoints,
  showLagrangeContours,
  showLagrangeLabels,
  showHillSphere,
  showHillSphereLabels,
  showHeliopause,
  showHeliopauseLabels,
  parallaxView,
  showParallaxLabels,
  sunIntensity,
  ambientLightEnabled,
  dynamicLighting,
  showVelocityVectors,
  surfaceColorMode,
  cameraViewMode,
  cameraViewSignal,
  overviewSignal,
  focusSignal = 0,
  resetTrailsSignal,
  captureScreenshotRef,
  onTelemetryUpdate,
  onParallaxUpdate,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const moonLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const parallaxLabelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lagrangeLabelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const heliopauseLabelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const hillSphereLabelRef = useRef<HTMLDivElement | null>(null);
  const hillRadiusTextRef = useRef<HTMLSpanElement | null>(null);
  const velocityLabelRef = useRef<HTMLDivElement | null>(null);
  const velocityTextRef = useRef<HTMLSpanElement | null>(null);
  const labelPointerHandledRef = useRef<boolean>(false);
  const captureHandlerRef = useRef(captureScreenshotRef);
  captureHandlerRef.current = captureScreenshotRef;
  const [contextLost, setContextLost] = useState(false);

  // Latest props mirrored in refs so WebGL scene never tears down on UI state changes
  const propsRef = useRef({
    system,
    focusedBodyId,
    focusedMoonId,
    onSelectBody,
    onSelectMoon,
    isPlaying,
    timeScaleDaysPerSec,
    showOrbits,
    showTrails,
    showLabels,
    showHabitableZone,
    showOrreryDial,
    showEclipticGrid,
    showGravityWell,
    showLagrangePoints,
    showLagrangeContours,
    showLagrangeLabels,
    showHillSphere,
    showHillSphereLabels,
    showHeliopause,
    showHeliopauseLabels,
    parallaxView,
    showParallaxLabels,
    sunIntensity,
    ambientLightEnabled,
    dynamicLighting,
    showVelocityVectors,
    surfaceColorMode,
    cameraViewMode,
    onTelemetryUpdate,
    onParallaxUpdate,
  });
  propsRef.current = {
    system,
    focusedBodyId,
    focusedMoonId,
    onSelectBody,
    onSelectMoon,
    isPlaying,
    timeScaleDaysPerSec,
    showOrbits,
    showTrails,
    showLabels,
    showHabitableZone,
    showOrreryDial,
    showEclipticGrid,
    showGravityWell,
    showLagrangePoints,
    showLagrangeContours,
    showLagrangeLabels,
    showHillSphere,
    showHillSphereLabels,
    showHeliopause,
    showHeliopauseLabels,
    parallaxView,
    showParallaxLabels,
    sunIntensity,
    ambientLightEnabled,
    dynamicLighting,
    showVelocityVectors,
    surfaceColorMode,
    cameraViewMode,
    onTelemetryUpdate,
    onParallaxUpdate,
  };

  // Trigger flags read by the animation loop
  const systemChangeRef = useRef<StarSystemData | null>(null);
  const resetTrailsPendingRef = useRef<boolean>(false);
  const cameraFlightRef = useRef({
    pendingInit: false,
    active: false,
    progress: 0,
    duration: 1.2,
    arcHeight: 0,
    startPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
  });

  const prevSystemIdRef = useRef<string>(system.id);
  const prevFocusedIdRef = useRef<string | null>(focusedBodyId);
  const prevFocusedMoonIdRef = useRef<string | null>(focusedMoonId);
  const prevOverviewSignalRef = useRef<number>(overviewSignal);
  const prevFocusSignalRef = useRef<number>(focusSignal);
  const prevCameraViewModeRef = useRef<CameraViewMode>(cameraViewMode);
  const prevCameraViewSignalRef = useRef<number>(cameraViewSignal);
  const prevResetTrailsSignalRef = useRef<number>(resetTrailsSignal);
  const prevShowTrailsRef = useRef<boolean>(showTrails);
  const prevShowHillSphereRef = useRef<boolean>(showHillSphere);
  const prevShowHeliopauseRef = useRef<boolean>(showHeliopause);
  const prevShowVelocityVectorsRef = useRef<boolean>(showVelocityVectors);

  useEffect(() => {
    if (prevSystemIdRef.current !== system.id) {
      prevSystemIdRef.current = system.id;
      systemChangeRef.current = system;
      cameraFlightRef.current.pendingInit = true;
    }
  }, [system]);

  useEffect(() => {
    if (
      prevFocusedIdRef.current !== focusedBodyId ||
      prevFocusedMoonIdRef.current !== focusedMoonId ||
      prevFocusSignalRef.current !== focusSignal
    ) {
      prevFocusedIdRef.current = focusedBodyId;
      prevFocusedMoonIdRef.current = focusedMoonId;
      prevFocusSignalRef.current = focusSignal;
      cameraFlightRef.current.pendingInit = true;
    }
  }, [focusedBodyId, focusedMoonId, focusSignal]);

  useEffect(() => {
    if (prevOverviewSignalRef.current !== overviewSignal) {
      prevOverviewSignalRef.current = overviewSignal;
      cameraFlightRef.current.pendingInit = true;
    }
  }, [overviewSignal]);

  useEffect(() => {
    if (
      prevCameraViewModeRef.current !== cameraViewMode ||
      prevCameraViewSignalRef.current !== cameraViewSignal
    ) {
      prevCameraViewModeRef.current = cameraViewMode;
      prevCameraViewSignalRef.current = cameraViewSignal;
      cameraFlightRef.current.pendingInit = true;
    }
  }, [cameraViewMode, cameraViewSignal]);

  useEffect(() => {
    if (prevResetTrailsSignalRef.current !== resetTrailsSignal) {
      prevResetTrailsSignalRef.current = resetTrailsSignal;
      resetTrailsPendingRef.current = true;
    }
  }, [resetTrailsSignal]);

  useEffect(() => {
    if (!prevShowTrailsRef.current && showTrails) {
      resetTrailsPendingRef.current = true;
    }
    prevShowTrailsRef.current = showTrails;
  }, [showTrails]);

  useEffect(() => {
    if (prevShowHillSphereRef.current !== showHillSphere) {
      prevShowHillSphereRef.current = showHillSphere;
      if (focusedBodyId && focusedBodyId !== system.star.id) {
        cameraFlightRef.current.pendingInit = true;
      }
    }
  }, [showHillSphere, focusedBodyId, system.star.id]);

  useEffect(() => {
    if (prevShowHeliopauseRef.current !== showHeliopause) {
      prevShowHeliopauseRef.current = showHeliopause;
      if (!focusedBodyId) {
        cameraFlightRef.current.pendingInit = true;
      }
    }
  }, [showHeliopause, focusedBodyId]);

  useEffect(() => {
    if (prevShowVelocityVectorsRef.current !== showVelocityVectors) {
      prevShowVelocityVectorsRef.current = showVelocityVectors;
      if (focusedBodyId && focusedBodyId !== system.star.id) {
        cameraFlightRef.current.pendingInit = true;
      }
    }
  }, [showVelocityVectors, focusedBodyId, system.star.id]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software WebGL probe
    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Renderer setup
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl && propsRef.current.dynamicLighting;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // 3. Scene, Environment, Fog & Camera
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070d);
    scene.fog = new THREE.FogExp2(0x05070d, 0.0012);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      900
    );
    camera.position.set(...propsRef.current.system.defaultCameraPos);

    // 3b. HDR Bloom Post-Processing Pipeline (bypassed on software WebGL or if half-float FBO unsupported)
    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);
    const glCtx = renderer.getContext();
    const canRenderHalfFloat = renderer.capabilities.isWebGL2
      ? Boolean(
          glCtx.getExtension('EXT_color_buffer_float') ||
            glCtx.getExtension('EXT_color_buffer_half_float')
        )
      : Boolean(glCtx.getExtension('EXT_color_buffer_half_float'));

    const initialStarProfile = getStarColorFromTemperature(propsRef.current.system.starTempK);

    let composer: EffectComposer | null = null;
    let renderPass: RenderPass | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let anamorphicFlare: BuiltAnamorphicFlarePass | null = null;
    let highSpeedStreaks: BuiltHighSpeedStreakPass | null = null;
    let outputPass: OutputPass | null = null;

    if (!isSoftwareGl && canRenderHalfFloat) {
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(initW, initH);

      renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.44, 0.56, 0.92);
      composer.addPass(bloomPass);

      anamorphicFlare = buildAnamorphicFlarePass(
        initialStarProfile.coreHex,
        initialStarProfile.coronaHex
      );
      composer.addPass(anamorphicFlare.pass);

      highSpeedStreaks = buildHighSpeedStreakPass();
      composer.addPass(highSpeedStreaks.pass);

      outputPass = new OutputPass();
      composer.addPass(outputPass);
    }

    // 4. OrbitControls with smooth exponential damping
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 1.5;
    controls.maxDistance = 270;
    controls.maxPolarAngle = Math.PI * 0.92;
    controls.minPolarAngle = 0.01;
    controls.target.set(0, 0, 0);

    const cancelTransitionOnUserDrag = () => {
      cameraFlightRef.current.pendingInit = false;
      cameraFlightRef.current.active = false;
      controls.enableDamping = !isSoftwareGl;
    };
    controls.addEventListener('start', cancelTransitionOnUserDrag);

    // 5. Studio + Astrophysical Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.65);
    scene.add(hemiLight);

    const keyDirLight = new THREE.DirectionalLight(0xfff1d6, 0.85);
    keyDirLight.position.set(22, 42, 24);
    if (!isSoftwareGl) {
      keyDirLight.castShadow = propsRef.current.dynamicLighting;
      keyDirLight.shadow.mapSize.width = 1024;
      keyDirLight.shadow.mapSize.height = 1024;
      const d = 45;
      keyDirLight.shadow.camera.left = -d;
      keyDirLight.shadow.camera.right = d;
      keyDirLight.shadow.camera.top = d;
      keyDirLight.shadow.camera.bottom = -d;
      keyDirLight.shadow.camera.near = 1;
      keyDirLight.shadow.camera.far = 140;
      keyDirLight.shadow.bias = -0.0005;
      keyDirLight.shadow.normalBias = 0.02;
    }
    scene.add(keyDirLight);

    const starPointLight = new THREE.PointLight(0xffedd5, 3.6, 0, 0);
    starPointLight.position.set(0, 0, 0);
    if (!isSoftwareGl) {
      starPointLight.castShadow = propsRef.current.dynamicLighting;
      starPointLight.shadow.mapSize.width = 1024;
      starPointLight.shadow.mapSize.height = 1024;
      starPointLight.shadow.camera.near = 2;
      starPointLight.shadow.camera.far = 260;
      starPointLight.shadow.bias = -0.002;
    }
    scene.add(starPointLight);

    // 6. Persistent Starfield & Texture Library
    const textures = new ProceduralTextureLibrary(renderer.capabilities.getMaxAnisotropy());
    const starfield = buildStarfield(2600);
    scene.add(starfield);

    const parallaxOverlay: BuiltParallaxOverlay = buildParallaxOverlayGroup(textures);
    scene.add(parallaxOverlay.root);
    const lagrangeOverlay: BuiltLagrangeOverlay = buildLagrangeOverlayGroup(textures);
    scene.add(lagrangeOverlay.root);
    const hillSphereOverlay: BuiltHillSphereOverlay = buildHillSphereOverlayGroup();
    scene.add(hillSphereOverlay.root);
    const velocityVectorOverlay: BuiltVelocityVectorOverlay = buildVelocityVectorOverlayGroup();
    scene.add(velocityVectorOverlay.root);
    const sunLensFlare: BuiltSunLensFlare = buildSunLensFlare(
      initialStarProfile.coreHex,
      initialStarProfile.coronaHex
    );
    scene.add(sunLensFlare.mesh);
    let prevDynamicLighting = propsRef.current.dynamicLighting;
    let lastParallaxKey = '';
    const parallaxStarTelemetry: ParallaxStarTelemetry[] = PARALLAX_BENCHMARK_STARS.map((s) => ({
      id: s.id,
      name: s.name,
      spectral: s.spectral,
      distancePc: s.distancePc,
      color: s.color,
      annualParallaxArcsec: 1 / s.distancePc,
      instantShiftArcsec: 1 / s.distancePc,
    }));

    // Active System Group container
    const systemRoot = new THREE.Group();
    scene.add(systemRoot);

    let builtStar: BuiltStar | null = null;
    let baseStarIntensity = 3.8;
    let minSystemPeriodDays = 88;
    let builtPlanets: BuiltPlanet[] = [];
    let builtBelt: BuiltAsteroidBelt | null = null;
    let builtHeliosphere: BuiltHeliosphereBoundary | null = null;
    let dialGroup: THREE.Group | null = null;
    let hzMesh: THREE.Mesh | null = null;
    let eclipticGridGroup: THREE.Group | null = null;
    let gravityWellOverlay: BuiltGravityWellOverlay | null = null;
    let gravityPosScratch: Array<{ id: string; x: number; y: number; z: number }> = [];
    let lagrangeContoursOverlay: BuiltLagrangeContoursOverlay | null = null;
    let lagrangeContourScratch: LagrangeContourPlanetSnapshot[] = [];
    let rayTargets: THREE.Object3D[] = [];
    const prevPlanetPos = new Map<string, THREE.Vector3>();
    const prevMoonPos = new Map<string, THREE.Vector3>();
    const liveTelemetry: Record<string, LiveBodyTelemetry> = {};

    function disposeObjectTree(obj: THREE.Object3D) {
      obj.traverse((child) => {
        if (
          child instanceof THREE.Mesh ||
          child instanceof THREE.Line ||
          child instanceof THREE.Points
        ) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m.dispose());
          } else {
            child.material.dispose();
          }
        } else if (child instanceof THREE.Sprite) {
          child.material.dispose();
        }
      });
    }

    function loadSystemScene(sys: StarSystemData) {
      // Clear previous system objects cleanly
      while (systemRoot.children.length > 0) {
        const child = systemRoot.children[0];
        systemRoot.remove(child);
        disposeObjectTree(child);
      }
      prevPlanetPos.clear();
      prevMoonPos.clear();
      Object.keys(liveTelemetry).forEach((key) => {
        delete liveTelemetry[key];
      });
      rayTargets = [];

      // Adjust point light hue & base intensity from star effective temperature
      const starColorProfile = getStarColorFromTemperature(sys.starTempK);
      starPointLight.color.set(starColorProfile.pointLightHex);
      baseStarIntensity = starColorProfile.baseLightIntensity;
      starPointLight.intensity = baseStarIntensity * propsRef.current.sunIntensity;
      sunLensFlare.setStarColors(starColorProfile.coreHex, starColorProfile.coronaHex);
      anamorphicFlare?.setStarColors(starColorProfile.coreHex, starColorProfile.coronaHex);
      minSystemPeriodDays = sys.planets.reduce(
        (minP, p) => (p.orbitalPeriodDays > 0 ? Math.min(minP, p.orbitalPeriodDays) : minP),
        88
      );

      // Build Star
      builtStar = buildStarGroup(sys.star, textures);
      systemRoot.add(builtStar.root);
      rayTargets.push(builtStar.rayProxy);

      // Build Orrery Dial & Habitable Zone
      const dialAssets = buildOrreryDialGroup(sys, textures);
      dialGroup = dialAssets.dialGroup;
      hzMesh = dialAssets.hzMesh;
      systemRoot.add(dialGroup);
      systemRoot.add(hzMesh);

      // Build Translucent Radial Ecliptic Reference Grid Plane
      eclipticGridGroup = buildEclipticGridGroup(sys);
      systemRoot.add(eclipticGridGroup);

      // Build Spacetime Curvature / Gravity Well Distortion Overlay
      gravityWellOverlay = buildGravityWellOverlay(sys);
      systemRoot.add(gravityWellOverlay.root);
      gravityPosScratch = sys.planets.map((p) => ({ id: p.id, x: 0, y: 0, z: 0 }));

      // Build Dynamic L1-L5 Lagrange Stability Contour Plot Overlay
      lagrangeContoursOverlay = buildLagrangeContoursOverlay(sys);
      systemRoot.add(lagrangeContoursOverlay.root);
      lagrangeContourScratch = sys.planets.map((p) => ({
        id: p.id,
        x: 0,
        y: 0,
        z: 0,
        tanX: 0,
        tanZ: 1,
      }));

      // Build Heliopause & Termination Shock Spherical Boundary
      builtHeliosphere = buildHeliosphereBoundaryGroup(sys);
      systemRoot.add(builtHeliosphere.root);

      // Build Asteroid Belt if present
      builtBelt = sys.hasAsteroidBelt
        ? buildAsteroidBelt(
            sys.hasAsteroidBelt.innerScene,
            sys.hasAsteroidBelt.outerScene,
            sys.hasAsteroidBelt.count
          )
        : null;
      if (builtBelt) {
        systemRoot.add(builtBelt.mesh);
      }

      // Build Planets & Orbits
      builtPlanets = sys.planets.map((pData, idx) => {
        const built = buildPlanetGroup(pData, textures, idx, isSoftwareGl);
        applyPlanetSurfaceColorMode(built, propsRef.current.surfaceColorMode);
        // Populate orbital curve geometry
        const pts = buildOrbitCurvePoints(pData, 160);
        const posAttr = built.orbitLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.array.set(pts);
        posAttr.needsUpdate = true;

        // Initial Keplerian position
        const kState = computeKeplerianState(pData, simDaysRef.current, sys.starMassSolar);
        built.root.position.set(kState.x, kState.y, kState.z);
        built.ringShadowPosUniform?.value.set(kState.x, kState.y, kState.z);
        built.armatureGroup.visible = false;
        prevPlanetPos.set(pData.id, new THREE.Vector3(kState.x, kState.y, kState.z));
        resetOrbitalTrail(built.trail, kState.x, kState.y, kState.z);

        liveTelemetry[pData.id] = {
          trueAnomalyDeg: THREE.MathUtils.radToDeg(kState.trueAnomalyRad),
          distanceAU: kState.distanceAU,
          velocityKmS: kState.velocityKmS,
        };

        systemRoot.add(built.orbitLine);
        systemRoot.add(built.trail.line);
        systemRoot.add(built.root);
        if (built.moons.length > 0) {
          built.root.updateMatrixWorld(true);
          for (let m = 0; m < built.moons.length; m++) {
            const bm = built.moons[m];
            bm.pivot.rotation.y = (simDaysRef.current / bm.spec.orbitalPeriodDays) * Math.PI * 2;
            built.root.updateMatrixWorld(true);
            bm.mesh.getWorldPosition(_vec3A);
            prevMoonPos.set(bm.spec.id, new THREE.Vector3(_vec3A.x, _vec3A.y, _vec3A.z));
            resetOrbitalTrail(bm.trail, _vec3A.x, _vec3A.y, _vec3A.z);
            systemRoot.add(bm.trail.line);
            rayTargets.push(bm.rayProxy);
          }
        }
        rayTargets.push(built.rayProxy);
        return built;
      });

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    }

    loadSystemScene(propsRef.current.system);

    // 7. Pointer Picking & Hover Raycasting (Layer 1 + Screen-Space Proximity Fallback)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let pointerDownActive = false;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverCheck = 0;

    const updatePointerNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      return rect;
    };

    const pickCelestialObjectAtPointer = (
      e: PointerEvent
    ): { bodyId: string; moonId?: string } | null => {
      const rect = updatePointerNdc(e);
      const curFocus = propsRef.current.focusedBodyId;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(rayTargets, false);

      if (hits.length > 0) {
        // When zoomed in near a planet (or already focused on it), prioritize direct moon hits
        const moonHit = hits.find((h) => {
          const mId = h.object.userData.moonId as string | undefined;
          const bId = h.object.userData.bodyId as string | undefined;
          if (!mId || !bId) return false;
          return curFocus === bId || h.distance < 22;
        });
        if (moonHit) {
          return {
            bodyId: moonHit.object.userData.bodyId as string,
            moonId: moonHit.object.userData.moonId as string,
          };
        }

        const planetOrStarHit = hits.find((h) => !h.object.userData.moonId && h.object.userData.bodyId);
        if (planetOrStarHit) {
          return { bodyId: planetOrStarHit.object.userData.bodyId as string };
        }

        const firstBodyId = hits[0].object.userData.bodyId as string | undefined;
        if (firstBodyId) {
          return { bodyId: firstBodyId };
        }
      }

      // Screen-space proximity fallback so orbiting planets & moons remain effortless to click
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;

      // Check focused planet's moons first in screen-space so clicking small moons is accurate
      if (curFocus) {
        const curBp = builtPlanets.find((bp) => bp.data.id === curFocus);
        if (curBp && curBp.moons.length > 0) {
          curBp.root.updateMatrixWorld(true);
          let bestMoonId: string | null = null;
          let bestMoonDistPx = Infinity;
          for (let m = 0; m < curBp.moons.length; m++) {
            const bm = curBp.moons[m];
            bm.mesh.getWorldPosition(_vec3C);
            _projVec.copy(_vec3C).project(camera);
            if (_projVec.z < -1 || _projVec.z > 1) continue;
            const sx = ((_projVec.x + 1) / 2) * rect.width;
            const sy = ((-_projVec.y + 1) / 2) * rect.height;
            const dPx = Math.hypot(clickX - sx, clickY - sy);
            const camDist = Math.max(0.5, camera.position.distanceTo(_vec3C));
            const pxPerUnit =
              rect.height / (2 * camDist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
            const hitR = Math.max(18, bm.spec.radiusScene * pxPerUnit * 2.1 + 8);
            if (dPx <= hitR && dPx < bestMoonDistPx) {
              bestMoonDistPx = dPx;
              bestMoonId = bm.spec.id;
            }
          }
          if (bestMoonId) {
            return { bodyId: curBp.data.id, moonId: bestMoonId };
          }
        }
      }

      let bestId: string | null = null;
      let bestDistPx = Infinity;

      const testCandidate = (id: string, wx: number, wy: number, wz: number, visRadius: number) => {
        _projVec.set(wx, wy, wz);
        _projVec.project(camera);
        if (_projVec.z < -1 || _projVec.z > 1) return;

        const sx = ((_projVec.x + 1) / 2) * rect.width;
        const sy = ((-_projVec.y + 1) / 2) * rect.height;
        const dPx = Math.hypot(clickX - sx, clickY - sy);

        const camDist = Math.max(0.5, camera.position.distanceTo(_vec3C.set(wx, wy, wz)));
        const pxPerUnit =
          rect.height / (2 * camDist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
        const hitRadiusPx = Math.max(24, visRadius * pxPerUnit * 1.65 + 10);

        if (dPx <= hitRadiusPx && dPx < bestDistPx) {
          bestDistPx = dPx;
          bestId = id;
        }
      };

      for (let i = 0; i < builtPlanets.length; i++) {
        const bp = builtPlanets[i];
        const p = bp.root.position;
        testCandidate(bp.data.id, p.x, p.y, p.z, bp.data.visualRadius);
      }
      if (builtStar) {
        testCandidate(builtStar.data.id, 0, 0, 0, builtStar.data.visualRadius);
      }

      return bestId ? { bodyId: bestId } : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      pointerDownActive = true;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDownActive || e.button !== 0) return;
      pointerDownActive = false;
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 12) return; // Was an orbit drag, not a click

      const hit = pickCelestialObjectAtPointer(e);
      if (hit) {
        if (hit.moonId && propsRef.current.onSelectMoon) {
          propsRef.current.onSelectMoon(hit.bodyId, hit.moonId);
        } else {
          propsRef.current.onSelectBody(hit.bodyId);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;

      const hit = pickCelestialObjectAtPointer(e);
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // 8. Resize Handling
    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (composer) {
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
      }
    };
    window.addEventListener('resize', onResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => onResize()) : null;
    resizeObserver?.observe(container);

    // 9. Animation & Keplerian Simulation Loop
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let lastTelemetryPush = 0;
    let lastEclipseSignature = '';
    let smoothedApparentBrightness = 0.65;
    let smoothedStreakIntensity = 0;
    let smoothedStressIntensity = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateProjectedLabel(
      bodyId: string,
      worldX: number,
      worldY: number,
      worldZ: number,
      visualRadius: number,
      visible: boolean,
      width: number,
      height: number
    ) {
      const el = labelRefs.current[bodyId];
      if (!el) return;
      if (!visible) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        return;
      }

      _projVec.set(worldX, worldY + visualRadius * 1.35 + 0.35, worldZ);
      _projVec.project(camera);

      // Behind camera check
      if (_projVec.z > 1 || _projVec.z < -1) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        return;
      }

      const sx = ((_projVec.x + 1) / 2) * width;
      const sy = ((-_projVec.y + 1) / 2) * height;

      if (sx < -60 || sx > width + 60 || sy < 40 || sy > height - 40) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        return;
      }

      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }

    function updateProjectedParallaxLabel(
      starId: string,
      worldX: number,
      worldY: number,
      worldZ: number,
      visible: boolean,
      width: number,
      height: number
    ) {
      const el = parallaxLabelRefs.current[starId];
      if (!el) return;
      if (!visible) {
        el.style.opacity = '0';
        return;
      }

      _projVec.set(worldX, worldY + 2.4, worldZ);
      _projVec.project(camera);
      if (_projVec.z > 1 || _projVec.z < -1) {
        el.style.opacity = '0';
        return;
      }

      const sx = ((_projVec.x + 1) / 2) * width;
      const sy = ((-_projVec.y + 1) / 2) * height;
      if (sx < -60 || sx > width + 60 || sy < 44 || sy > height - 44) {
        el.style.opacity = '0';
        return;
      }

      el.style.opacity = '1';
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }

    function updateProjectedLagrangeLabel(
      pointId: string,
      worldX: number,
      worldY: number,
      worldZ: number,
      visible: boolean,
      width: number,
      height: number
    ) {
      const el = lagrangeLabelRefs.current[pointId];
      if (!el) return;
      if (!visible) {
        el.style.opacity = '0';
        return;
      }

      _projVec.set(worldX, worldY + 1.05, worldZ);
      _projVec.project(camera);
      if (_projVec.z > 1 || _projVec.z < -1) {
        el.style.opacity = '0';
        return;
      }

      const sx = ((_projVec.x + 1) / 2) * width;
      const sy = ((-_projVec.y + 1) / 2) * height;
      if (sx < -40 || sx > width + 40 || sy < 40 || sy > height - 40) {
        el.style.opacity = '0';
        return;
      }

      el.style.opacity = '1';
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }

    function updateProjectedHeliosphereLabel(
      key: string,
      worldX: number,
      worldY: number,
      worldZ: number,
      visible: boolean,
      width: number,
      height: number
    ) {
      const el = heliopauseLabelRefs.current[key];
      if (!el) return;
      if (!visible) {
        el.style.opacity = '0';
        return;
      }

      _projVec.set(worldX, worldY, worldZ);
      _projVec.project(camera);
      if (_projVec.z > 1 || _projVec.z < -1) {
        el.style.opacity = '0';
        return;
      }

      const sx = ((_projVec.x + 1) / 2) * width;
      const sy = ((-_projVec.y + 1) / 2) * height;
      if (sx < 40 || sx > width - 40 || sy < 54 || sy > height - 60) {
        el.style.opacity = '0';
        return;
      }

      el.style.opacity = '1';
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }

    function updateParallaxEllipseGeometry(
      sys: StarSystemData,
      observer: CelestialBodyData
    ) {
      const period = Math.max(0.01, observer.orbitalPeriodDays);
      const invOrbitR = 1 / Math.max(0.001, observer.orbitRadiusScene);
      const baselineScale = computeVisualBaselineFactor(
        sys,
        observer,
        observer.semiMajorAxisAU
      );

      for (let b = 0; b < parallaxOverlay.benchmarks.length; b++) {
        const bm = parallaxOverlay.benchmarks[b];
        const posAttr = bm.ellipseLoop.geometry.getAttribute(
          'position'
        ) as THREE.BufferAttribute;
        const amp = PARALLAX_VISUAL_GAIN / bm.spec.distancePc;

        for (let s = 0; s < PARALLAX_ELLIPSE_SEGMENTS; s++) {
          const sampleDays = (s / PARALLAX_ELLIPSE_SEGMENTS) * period;
          const st = computeKeplerianState(observer, sampleDays, sys.starMassSolar);
          const bx = st.x * invOrbitR * baselineScale;
          const by = st.y * invOrbitR * baselineScale;
          const bz = st.z * invOrbitR * baselineScale;

          _vec3D
            .set(
              bm.baseDir.x - bx * amp,
              bm.baseDir.y - by * amp,
              bm.baseDir.z - bz * amp
            )
            .normalize()
            .multiplyScalar(PARALLAX_SKY_RADIUS);
          posAttr.setXYZ(s, _vec3D.x, _vec3D.y, _vec3D.z);
        }
        posAttr.needsUpdate = true;
      }
    }

    function tick() {
      if (disposed) return;

      // Handle star system swap if triggered
      if (systemChangeRef.current) {
        loadSystemScene(systemChangeRef.current);
        systemChangeRef.current = null;
        lastParallaxKey = '';
      }

      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      const {
        system: curSys,
        focusedBodyId: curFocus,
        focusedMoonId: curMoonFocus,
        isPlaying: playing,
        timeScaleDaysPerSec: speed,
        showOrbits: orbitsVis,
        showTrails: trailsVis,
        showLabels: labelsVis,
        showHabitableZone: hzVis,
        showOrreryDial: dialVis,
        showEclipticGrid: eclipticGridVis,
        showGravityWell: gravityWellVis,
        showLagrangePoints: curShowLagrange,
        showLagrangeContours: lagrangeContoursVis,
        showLagrangeLabels: curShowLagrangeLabels,
        showHillSphere: curShowHillSphere,
        showHillSphereLabels: curShowHillSphereLabels,
        showHeliopause: curShowHeliopause,
        showHeliopauseLabels: curShowHeliopauseLabels,
        parallaxView: curParallaxView,
        showParallaxLabels: curParallaxLabels,
        sunIntensity: curSunIntensity,
        ambientLightEnabled: curAmbientEnabled,
        dynamicLighting: curDynamicLighting,
        showVelocityVectors: curShowVelocityVectors,
        surfaceColorMode: curSurfaceColorMode,
        cameraViewMode: viewMode,
        onTelemetryUpdate: pushTelemetry,
        onParallaxUpdate: pushParallax,
      } = propsRef.current;

      const prevSimDays = simDaysRef.current;
      if (playing) {
        simDaysRef.current += dt * speed;
      }
      const simDays = simDaysRef.current;
      const shouldResetTrails = resetTrailsPendingRef.current;
      resetTrailsPendingRef.current = false;

      // Global scene lighting & dynamic ray-traced shadow controls
      starPointLight.intensity = baseStarIntensity * 1.18 * curSunIntensity;
      hemiLight.intensity = curAmbientEnabled ? 0.26 : 0.03;
      keyDirLight.intensity = curAmbientEnabled ? 0.1 : 0;
      scene.environmentIntensity = curAmbientEnabled ? 0.14 : 0.02;

      if (curDynamicLighting !== prevDynamicLighting) {
        prevDynamicLighting = curDynamicLighting;
        const shadowsOn = !isSoftwareGl && curDynamicLighting;
        renderer.shadowMap.enabled = shadowsOn;
        renderer.shadowMap.needsUpdate = true;
        starPointLight.castShadow = shadowsOn;
        keyDirLight.castShadow = shadowsOn;
      }

      // Visibility toggles
      if (dialGroup) dialGroup.visible = dialVis;
      if (hzMesh) hzMesh.visible = hzVis;
      if (eclipticGridGroup) eclipticGridGroup.visible = eclipticGridVis;
      if (gravityWellOverlay) gravityWellOverlay.root.visible = gravityWellVis;
      if (lagrangeContoursOverlay) lagrangeContoursOverlay.root.visible = lagrangeContoursVis;
      if (builtHeliosphere) builtHeliosphere.root.visible = curShowHeliopause;

      // Update Star shader, corona & spin
      if (builtStar) {
        builtStar.photosphereMaterial.uniforms.uTime.value = elapsed;
        builtStar.photosphereMaterial.uniforms.uRadiance.value = THREE.MathUtils.clamp(
          0.84 + 0.44 * curSunIntensity,
          0.35,
          2.1
        );
        builtStar.photosphere.rotation.y = elapsed * 0.04;
        builtStar.prominenceGroup.rotation.y = elapsed * 0.04;
        builtStar.focusRing.visible = curFocus === builtStar.data.id;
        const coronaMat = builtStar.coronaSprite.material as THREE.SpriteMaterial;
        coronaMat.opacity = THREE.MathUtils.clamp(0.16 + 0.52 * curSunIntensity, 0.08, 0.98);
        const coronaScale =
          builtStar.data.visualRadius * (3.9 + 0.95 * Math.min(curSunIntensity, 1.8));
        builtStar.coronaSprite.scale.set(coronaScale, coronaScale, 1);
      }
      if (bloomPass) {
        bloomPass.strength = THREE.MathUtils.clamp(
          0.16 + 0.28 * curSunIntensity + 0.22 * smoothedStressIntensity,
          0.08,
          0.92
        );
      }

      // Observer sightline unit vector in XZ plane (defaults to +Z when top-down)
      const viewX = camera.position.x - controls.target.x;
      const viewZ = camera.position.z - controls.target.z;
      const viewHoriz = Math.hypot(viewX, viewZ);
      const sightX = viewHoriz > 1.5 ? viewX / viewHoriz : 0;
      const sightZ = viewHoriz > 1.5 ? viewZ / viewHoriz : 1;
      const starVisR = builtStar?.data.visualRadius ?? 4.0;

      // Update Planets, Axial Spin, Moons, Persistent Trails, Transit/Occultation & Focus Reticles
      let focusedPlanet: BuiltPlanet | null = null;
      const frameEclipses: ActiveEclipseTelemetry[] = [];
      const absSpeedForEclipses = Math.max(0.001, Math.abs(speed));
      for (let i = 0; i < builtPlanets.length; i++) {
        const bp = builtPlanets[i];
        applyPlanetSurfaceColorMode(bp, curSurfaceColorMode);
        bp.orbitLine.visible = orbitsVis;
        bp.trail.line.visible = trailsVis;
        bp.armatureGroup.visible = false;

        // Subdivide trail samples when simulation moves quickly across an orbit
        const deltaDays = simDays - prevSimDays;
        if (trailsVis && !shouldResetTrails && playing && Math.abs(deltaDays) > 0) {
          const maxStepDays = Math.max(0.05, bp.data.orbitalPeriodDays / 90);
          const subSteps = Math.min(8, Math.max(1, Math.ceil(Math.abs(deltaDays) / maxStepDays)));
          if (subSteps > 1) {
            for (let s = 1; s < subSteps; s++) {
              const subDay = prevSimDays + (deltaDays * s) / subSteps;
              const subState = computeKeplerianState(bp.data, subDay, curSys.starMassSolar);
              appendOrbitalTrailPoint(bp.trail, subState.x, subState.y, subState.z);
            }
          }
        }

        const kState: KeplerianState = computeKeplerianState(
          bp.data,
          simDays,
          curSys.starMassSolar
        );
        bp.root.position.set(kState.x, kState.y, kState.z);
        bp.ringShadowPosUniform?.value.set(kState.x, kState.y, kState.z);
        if (bp.ringDynamicLightingUniform) {
          bp.ringDynamicLightingUniform.value = curDynamicLighting ? 1.0 : 0.0;
        }
        if (bp.ringStarRadiusUniform) {
          bp.ringStarRadiusUniform.value = starVisR;
        }
        bp.planetShadowUniforms.uDynamicLighting.value = curDynamicLighting ? 1.0 : 0.0;
        bp.planetShadowUniforms.uStarRadius.value = starVisR;
        bp.planetShadowUniforms.uPlanetPos.value.set(kState.x, kState.y, kState.z);

        // Subtle orbital-path Transit / Occultation indicator relative to star & observer sightline
        const horizDist = Math.hypot(kState.x, kState.z);
        let transitPhaseNorm: number | null = null;
        if (horizDist > 0.1) {
          const ux = kState.x / horizDist;
          const uz = kState.z / horizDist;
          const dot = ux * sightX + uz * sightZ;
          const signedSinDelta = ux * sightZ - uz * sightX;
          const sinDelta = Math.abs(signedSinDelta);
          const threshold = THREE.MathUtils.clamp((starVisR * 1.25) / horizDist, 0.09, 0.21);

          if (dot > 0.72 && sinDelta < threshold * 1.85) {
            transitPhaseNorm = THREE.MathUtils.clamp(signedSinDelta / threshold, -1.85, 1.85);
          }

          if (sinDelta < threshold && Math.abs(dot) > 0.85) {
            const factor = THREE.MathUtils.smoothstep(threshold - sinDelta, 0, threshold);
            if (factor > 0.02) {
              const isTransit = dot > 0;
              const markerColor = isTransit ? 0x22d3ee : 0xfb7185;
              const dist3D = Math.hypot(kState.x, kState.y, kState.z);

              bp.alignmentGroup.visible = true;
              bp.alignmentGroup.lookAt(0, 0, 0);

              const reticleMat = bp.alignmentReticle.material as THREE.MeshBasicMaterial;
              reticleMat.color.setHex(markerColor);
              reticleMat.opacity = (isTransit ? 0.78 : 0.66) * factor;
              bp.alignmentReticle.rotation.y = isTransit ? 0 : Math.PI / 4;

              const rayMat = bp.alignmentRay.material as THREE.LineBasicMaterial;
              rayMat.color.setHex(markerColor);
              rayMat.opacity = (isTransit ? 0.42 : 0.28) * factor;

              const rayPos = bp.alignmentRay.geometry.getAttribute('position') as THREE.BufferAttribute;
              const startZ = bp.data.visualRadius * 1.38;
              const endZ = Math.max(startZ + 0.1, dist3D - starVisR * 1.06);
              rayPos.setXYZ(0, 0, 0, startZ);
              rayPos.setXYZ(1, 0, 0, endZ);
              rayPos.needsUpdate = true;
            } else {
              bp.alignmentGroup.visible = false;
            }
          } else {
            bp.alignmentGroup.visible = false;
          }
        } else {
          bp.alignmentGroup.visible = false;
        }

        if (shouldResetTrails) {
          resetOrbitalTrail(bp.trail, kState.x, kState.y, kState.z);
        } else if (trailsVis && playing) {
          appendOrbitalTrailPoint(bp.trail, kState.x, kState.y, kState.z);
        }

        // Axial spin (scaled smoothly so planets visibly turn without dizzying strobe)
        const spinDir = bp.data.rotationPeriodHours < 0 ? -1 : 1;
        const spinRate = 0.25 + (24 / Math.max(8, Math.abs(bp.data.rotationPeriodHours))) * 0.35;
        bp.surfaceMesh.rotation.y = (elapsed * spinRate * spinDir) % (Math.PI * 2);
        if (bp.cloudMesh) {
          bp.cloudMesh.rotation.y = bp.surfaceMesh.rotation.y * 1.15;
        }

        // Moons, world-space moon trails, moon/planet eclipse shadow uniforms & live eclipse detector
        const moonOccSlots = bp.planetShadowUniforms.uMoonOccluders.value;
        for (let slot = 0; slot < moonOccSlots.length; slot++) {
          moonOccSlots[slot].set(0, 0, 0, 0);
        }
        let planetActiveEclipse: ActiveEclipseTelemetry | null = null;
        if (bp.moons.length > 0) {
          for (let m = 0; m < bp.moons.length; m++) {
            const bm = bp.moons[m];
            const moonPeriod = bm.spec.orbitalPeriodDays;
            const moonAngle = (simDays / moonPeriod) * Math.PI * 2;
            bm.pivot.rotation.y = moonAngle;
            bm.trail.line.visible = trailsVis;
            bm.shadowUniforms.uDynamicLighting.value = curDynamicLighting ? 1.0 : 0.0;
            bm.shadowUniforms.uStarRadius.value = starVisR;
          }
          bp.root.updateMatrixWorld(true);
          for (let m = 0; m < bp.moons.length; m++) {
            const bm = bp.moons[m];
            bm.mesh.getWorldPosition(_vec3A);
            if (curDynamicLighting && m < moonOccSlots.length) {
              moonOccSlots[m].set(_vec3A.x, _vec3A.y, _vec3A.z, bm.spec.radiusScene);
            }
            if (trailsVis && (playing || shouldResetTrails)) {
              if (shouldResetTrails) {
                resetOrbitalTrail(bm.trail, _vec3A.x, _vec3A.y, _vec3A.z);
              } else {
                appendOrbitalTrailPoint(bm.trail, _vec3A.x, _vec3A.y, _vec3A.z);
              }
            }

            // Skip hyper-fast sub-frame moon strobing during rapid playback; evaluate all moons when paused or readable
            const moonOrbitRealSec = Math.abs(bm.spec.orbitalPeriodDays) / absSpeedForEclipses;
            if (!playing || moonOrbitRealSec >= 0.25) {
              const detected = evaluatePlanetMoonEclipse(
                bp.data.id,
                bp.data.name,
                bp.data.visualRadius,
                kState.x,
                kState.y,
                kState.z,
                bm.spec.id,
                bm.spec.name,
                bm.spec.radiusScene,
                _vec3A.x,
                _vec3A.y,
                _vec3A.z,
                simDays
              );
              if (detected) {
                frameEclipses.push(detected);
                if (!planetActiveEclipse || detected.impactParam < planetActiveEclipse.impactParam) {
                  planetActiveEclipse = detected;
                }
              }
            }
          }
        }

        const isFocused = curFocus === bp.data.id;
        bp.focusRing.visible = isFocused && !curMoonFocus;
        if (isFocused) {
          focusedPlanet = bp;
        }
        if (bp.moons.length > 0) {
          for (let m = 0; m < bp.moons.length; m++) {
            const bm = bp.moons[m];
            bm.focusRing.visible = isFocused && curMoonFocus === bm.spec.id;
          }
        }

        // Store live telemetry
        const tEntry = liveTelemetry[bp.data.id];
        if (tEntry) {
          tEntry.trueAnomalyDeg = THREE.MathUtils.radToDeg(kState.trueAnomalyRad);
          tEntry.distanceAU = kState.distanceAU;
          tEntry.velocityKmS = kState.velocityKmS;
          tEntry.transitPhaseNorm = transitPhaseNorm;
          tEntry.activeEclipse = planetActiveEclipse;
        } else {
          liveTelemetry[bp.data.id] = {
            trueAnomalyDeg: THREE.MathUtils.radToDeg(kState.trueAnomalyRad),
            distanceAU: kState.distanceAU,
            velocityKmS: kState.velocityKmS,
            transitPhaseNorm,
            activeEclipse: planetActiveEclipse,
          };
        }

        if (gravityWellVis && i < gravityPosScratch.length) {
          gravityPosScratch[i].x = kState.x;
          gravityPosScratch[i].y = kState.y;
          gravityPosScratch[i].z = kState.z;
        }
        if (lagrangeContoursVis && i < lagrangeContourScratch.length) {
          const snap = lagrangeContourScratch[i];
          snap.x = kState.x;
          snap.y = kState.y;
          snap.z = kState.z;
          if (computeKeplerianVelocityDir(bp.data, simDays, _velDir)) {
            snap.tanX = _velDir.x;
            snap.tanZ = _velDir.z;
          } else {
            snap.tanX = -kState.z;
            snap.tanZ = kState.x;
          }
        }
      }

      if (gravityWellVis && gravityWellOverlay) {
        gravityWellOverlay.update(gravityPosScratch, elapsed);
      }
      if (lagrangeContoursVis && lagrangeContoursOverlay) {
        lagrangeContoursOverlay.update(lagrangeContourScratch, curFocus, elapsed);
      }

      // Update Instanced Asteroid Belt
      if (builtBelt) {
        const beltStep = playing ? dt * Math.max(0.15, Math.min(speed, 120)) * 0.12 : 0;
        for (let i = 0; i < builtBelt.count; i++) {
          builtBelt.angles[i] += builtBelt.speeds[i] * (beltStep > 0 ? beltStep * 4 : 0);
          const ang = builtBelt.angles[i];
          const r = builtBelt.radii[i];
          _dummy.position.set(Math.cos(ang) * r, builtBelt.heights[i], Math.sin(ang) * r);
          _dummy.rotation.set(
            builtBelt.rotations[i * 3] + elapsed * 0.08,
            builtBelt.rotations[i * 3 + 1] + elapsed * 0.06,
            builtBelt.rotations[i * 3 + 2]
          );
          _dummy.scale.set(
            builtBelt.scales[i * 3],
            builtBelt.scales[i * 3 + 1],
            builtBelt.scales[i * 3 + 2]
          );
          _dummy.updateMatrix();
          builtBelt.mesh.setMatrixAt(i, _dummy.matrix);
        }
        if (beltStep > 0) {
          builtBelt.mesh.instanceMatrix.needsUpdate = true;
        }
      }

      // Resolve focused moon if active
      const focusedMoon =
        focusedPlanet && curMoonFocus
          ? focusedPlanet.moons.find((m) => m.spec.id === curMoonFocus) ?? null
          : null;
      if (focusedMoon && focusedPlanet) {
        focusedPlanet.root.updateMatrixWorld(true);
      }

      // Helper to compute live destination target & camera framing position
      const computeGoalPose = () => {
        if (focusedPlanet && focusedMoon && !curShowHillSphere) {
          focusedMoon.mesh.getWorldPosition(_goalTarget);
          const mDist = Math.max(focusedMoon.spec.radiusScene * 9.5, 2.15);
          if (viewMode === 'top-down') {
            _goalPos.set(_goalTarget.x, _goalTarget.y + mDist * 1.45, _goalTarget.z + 0.01);
          } else if (viewMode === 'isometric') {
            _goalPos.set(
              _goalTarget.x + mDist * 0.82,
              _goalTarget.y + mDist * 0.68,
              _goalTarget.z + mDist * 0.82
            );
          } else {
            _vec3A.copy(_goalTarget).normalize();
            if (_vec3A.lengthSq() < 0.001) _vec3A.set(0, 0, 1);
            _vec3B.set(-_vec3A.z, 0, _vec3A.x).normalize();
            _goalPos
              .copy(_goalTarget)
              .addScaledVector(_vec3A, mDist * 0.62)
              .addScaledVector(_vec3B, mDist * 0.72);
            _goalPos.y += mDist * 0.34;
          }
        } else if (focusedPlanet) {
          const curPos = focusedPlanet.root.position;
          _goalTarget.copy(curPos);

          const ringFactor = focusedPlanet.data.rings
            ? focusedPlanet.data.rings.outerScale * 1.15
            : 1.0;
          const baseDist = Math.max(focusedPlanet.data.visualRadius * 3.8 * ringFactor, 3.1);
          const rCur = Math.hypot(curPos.x, curPos.y, curPos.z);
          const hillR =
            curShowHillSphere && rCur > 0.2
              ? computeVisualHillRadius(
                  focusedPlanet.data,
                  curSys.starMassSolar,
                  rCur,
                  starVisR
                )
              : 0;
          const velDistMin = curShowVelocityVectors
            ? focusedPlanet.data.visualRadius * 3.2 + 5.8
            : 0;
          const dist = Math.max(baseDist, hillR * 2.85, velDistMin);

          if (viewMode === 'top-down') {
            _goalPos.set(curPos.x, curPos.y + dist * 1.45, curPos.z + 0.01);
          } else if (viewMode === 'isometric') {
            _goalPos.set(
              curPos.x + dist * 0.82,
              curPos.y + dist * 0.72,
              curPos.z + dist * 0.82
            );
          } else {
            _vec3A.copy(curPos).normalize();
            if (_vec3A.lengthSq() < 0.001) _vec3A.set(0, 0, 1);
            // Tangent offset for dramatic terminator/crescent illumination from host star
            _vec3B.set(-_vec3A.z, 0, _vec3A.x).normalize();

            _goalPos
              .copy(curPos)
              .addScaledVector(_vec3A, dist * 0.65)
              .addScaledVector(_vec3B, dist * 0.72);
            _goalPos.y += dist * 0.36;
          }
        } else if (curFocus && builtStar && curFocus === builtStar.data.id) {
          _goalTarget.set(0, 0, 0);
          const starDist = builtStar.data.visualRadius * 4.6;
          if (viewMode === 'top-down') {
            _goalPos.set(0, starDist * 1.35, 0.01);
          } else if (viewMode === 'isometric') {
            _goalPos.set(starDist * 0.74, starDist * 0.64, starDist * 0.74);
          } else {
            _goalPos.set(0, starDist * 0.42, starDist);
          }
        } else {
          _goalTarget.set(0, 0, 0);
          const hpR = curSys.heliosphere.heliopauseScene;
          if (viewMode === 'top-down') {
            const topY = curShowHeliopause
              ? Math.max(curSys.orreryOuterRadius * 1.85, hpR * 2.95)
              : curSys.orreryOuterRadius * 1.85;
            _goalPos.set(0, topY, 0.01);
          } else if (viewMode === 'isometric') {
            const isoDist = curShowHeliopause
              ? Math.max(curSys.orreryOuterRadius * 0.98, hpR * 1.68)
              : curSys.orreryOuterRadius * 0.98;
            _goalPos.set(isoDist, isoDist * 0.82, isoDist);
          } else {
            const [dx, dy, dz] = curSys.defaultCameraPos;
            if (curShowHeliopause) {
              const baseLen = Math.max(1, Math.hypot(dx, dy, dz));
              const scale = Math.max(1.25, (hpR * 2.85) / baseLen);
              _goalPos.set(dx * scale, dy * scale, dz * scale);
            } else {
              _goalPos.set(dx, dy, dz);
            }
          }
        }
      };

      // Eased Quintic Lerp Flight & Moving-Planet Tracking
      const flight = cameraFlightRef.current;
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (flight.pendingInit) {
        flight.pendingInit = false;
        computeGoalPose();
        flight.startPos.copy(camera.position);
        flight.startTarget.copy(controls.target);
        const travelDist = flight.startPos.distanceTo(_goalPos);
        const targetShift = flight.startTarget.distanceTo(_goalTarget);

        if (travelDist < 0.05 && targetShift < 0.05) {
          flight.active = false;
        } else {
          flight.active = true;
          flight.progress = 0;
          flight.duration = prefersReducedMotion
            ? 0.25
            : THREE.MathUtils.clamp(0.85 + travelDist * 0.011, 0.95, 1.75);
          // Gentle elevation arc when flying across distant targets so camera glides clear of the star
          flight.arcHeight =
            prefersReducedMotion || targetShift < 4 ? 0 : Math.min(travelDist * 0.14, 14);
        }
      }

      if (flight.active) {
        computeGoalPose();
        flight.progress = Math.min(1, flight.progress + dt / flight.duration);
        const t = flight.progress;
        // C2-continuous quintic smootherstep easing
        const eased = t * t * t * (t * (t * 6 - 15) + 10);

        controls.target.lerpVectors(flight.startTarget, _goalTarget, eased);
        camera.position.lerpVectors(flight.startPos, _goalPos, eased);
        if (flight.arcHeight > 0) {
          camera.position.y += Math.sin(Math.PI * eased) * flight.arcHeight;
        }

        // Suspend OrbitControls inertia during scripted flight so it never fights the lerp
        controls.enableDamping = false;
        controls.update();

        if (t >= 1) {
          flight.active = false;
          controls.enableDamping = !isSoftwareGl;
        }
      } else {
        if (focusedMoon && focusedPlanet && !curShowHillSphere) {
          focusedMoon.mesh.getWorldPosition(_vec3B);
          const prevM = prevMoonPos.get(focusedMoon.spec.id);
          if (prevM) {
            _vec3A.copy(_vec3B).sub(prevM);
            controls.target.add(_vec3A);
            camera.position.add(_vec3A);
          }
        } else if (focusedPlanet) {
          const curPos = focusedPlanet.root.position;
          const prev = prevPlanetPos.get(focusedPlanet.data.id);
          if (prev) {
            // Track orbiting planet smoothly by applying its orbital displacement delta
            _vec3A.copy(curPos).sub(prev);
            controls.target.add(_vec3A);
            camera.position.add(_vec3A);
          }
        }
        controls.enableDamping = !isSoftwareGl;
        controls.update();
      }

      // Sync previous planet & moon positions after camera delta
      for (let i = 0; i < builtPlanets.length; i++) {
        const bp = builtPlanets[i];
        const prev = prevPlanetPos.get(bp.data.id);
        if (prev) prev.copy(bp.root.position);
        if (bp.moons.length > 0) {
          bp.root.updateMatrixWorld(true);
          for (let m = 0; m < bp.moons.length; m++) {
            const bm = bp.moons[m];
            const pm = prevMoonPos.get(bm.spec.id);
            if (pm) {
              bm.mesh.getWorldPosition(_vec3C);
              pm.copy(_vec3C);
            }
          }
        }
      }

      // Update Stellar Parallax Visualization (only when Parallax View is enabled)
      const observerPlanet = curParallaxView
        ? getObserverPlanet(curSys, curFocus)
        : null;
      parallaxOverlay.root.visible = curParallaxView && observerPlanet !== null;
      let observerDistAU = 0;

      if (curParallaxView && observerPlanet) {
        const parallaxKey = `${curSys.id}|${observerPlanet.id}`;
        if (lastParallaxKey !== parallaxKey) {
          lastParallaxKey = parallaxKey;
          updateParallaxEllipseGeometry(curSys, observerPlanet);
        }

        const obsState = computeKeplerianState(
          observerPlanet,
          simDays,
          curSys.starMassSolar
        );
        observerDistAU = obsState.distanceAU;

        const basePosAttr = parallaxOverlay.baselineLine.geometry.getAttribute(
          'position'
        ) as THREE.BufferAttribute;
        basePosAttr.setXYZ(0, 0, 0, 0);
        basePosAttr.setXYZ(1, obsState.x, obsState.y, obsState.z);
        basePosAttr.needsUpdate = true;

        const invOrbitR = 1 / Math.max(0.001, observerPlanet.orbitRadiusScene);
        const baselineFactor = computeVisualBaselineFactor(
          curSys,
          observerPlanet,
          obsState.distanceAU
        );
        const bx = obsState.x * invOrbitR * baselineFactor;
        const by = obsState.y * invOrbitR * baselineFactor;
        const bz = obsState.z * invOrbitR * baselineFactor;

        _vec3C.set(obsState.x, obsState.y, obsState.z).normalize();

        for (let b = 0; b < parallaxOverlay.benchmarks.length; b++) {
          const bm = parallaxOverlay.benchmarks[b];
          const amp = PARALLAX_VISUAL_GAIN / bm.spec.distancePc;
          bm.apparentPos
            .set(
              bm.baseDir.x - bx * amp,
              bm.baseDir.y - by * amp,
              bm.baseDir.z - bz * amp
            )
            .normalize()
            .multiplyScalar(PARALLAX_SKY_RADIUS);

          bm.apparentMarker.position.copy(bm.apparentPos);
          bm.apparentHalo.position.copy(bm.apparentPos);

          const dispAttr = bm.displacementLine.geometry.getAttribute(
            'position'
          ) as THREE.BufferAttribute;
          dispAttr.setXYZ(
            0,
            bm.anchorPos.x,
            bm.anchorPos.y,
            bm.anchorPos.z
          );
          dispAttr.setXYZ(
            1,
            bm.apparentPos.x,
            bm.apparentPos.y,
            bm.apparentPos.z
          );
          dispAttr.needsUpdate = true;

          // Compute exact physical parallax projection sin(psi) = |u x r_hat|
          _vec3D.copy(bm.baseDir).cross(_vec3C);
          const sinPsi = _vec3D.length();
          const annualArcsec = obsState.distanceAU / bm.spec.distancePc;
          parallaxStarTelemetry[b].annualParallaxArcsec = annualArcsec;
          parallaxStarTelemetry[b].instantShiftArcsec = annualArcsec * sinPsi;
        }

        // Update depth-layered foreground parallax starfield points
        const fieldPosAttr = parallaxOverlay.fieldPoints.geometry.getAttribute(
          'position'
        ) as THREE.BufferAttribute;
        for (let i = 0; i < parallaxOverlay.fieldCount; i++) {
          const idx = i * 3;
          const amp =
            PARALLAX_VISUAL_GAIN / parallaxOverlay.fieldDistancesPc[i];
          const radius = parallaxOverlay.fieldRadii[i];
          _vec3D
            .set(
              parallaxOverlay.fieldBaseDirs[idx] - bx * amp,
              parallaxOverlay.fieldBaseDirs[idx + 1] - by * amp,
              parallaxOverlay.fieldBaseDirs[idx + 2] - bz * amp
            )
            .normalize()
            .multiplyScalar(radius);
          fieldPosAttr.setXYZ(i, _vec3D.x, _vec3D.y, _vec3D.z);
        }
        fieldPosAttr.needsUpdate = true;
      }

      // Update L1-L5 Lagrange Points Overlay (for focused planet or system reference planet)
      const lagrangePlanet = curShowLagrange ? getObserverPlanet(curSys, curFocus) : null;
      lagrangeOverlay.root.visible = curShowLagrange && lagrangePlanet !== null;

      if (curShowLagrange && lagrangePlanet) {
        const lState = computeKeplerianState(lagrangePlanet, simDays, curSys.starMassSolar);
        const lAhead = computeKeplerianState(
          lagrangePlanet,
          simDays + Math.max(0.01, lagrangePlanet.orbitalPeriodDays) * 0.001,
          curSys.starMassSolar
        );

        const rScene = Math.hypot(lState.x, lState.y, lState.z);
        if (rScene > 0.2) {
          _vec3A.set(lState.x, lState.y, lState.z).normalize(); // u: radial star -> planet
          _vec3D.set(lAhead.x, lAhead.y, lAhead.z);
          _vec3B.copy(_vec3A).cross(_vec3D).normalize(); // orbital plane normal
          _vec3C.copy(_vec3B).cross(_vec3A).normalize(); // t: leading tangent along motion

          const starMassEarth = Math.max(1, curSys.starMassSolar * 332946);
          const mu = lagrangePlanet.massEarth / (starMassEarth + lagrangePlanet.massEarth);
          const hillOffset = computeVisualHillRadius(
            lagrangePlanet,
            curSys.starMassSolar,
            rScene,
            starVisR
          );

          const pL1 = lagrangeOverlay.points[0];
          const pL2 = lagrangeOverlay.points[1];
          const pL3 = lagrangeOverlay.points[2];
          const pL4 = lagrangeOverlay.points[3];
          const pL5 = lagrangeOverlay.points[4];

          // L1 (sunward saddle) & L2 (anti-stellar saddle)
          pL1.position
            .set(lState.x, lState.y, lState.z)
            .addScaledVector(_vec3A, -hillOffset * 0.96);
          pL2.position
            .set(lState.x, lState.y, lState.z)
            .addScaledVector(_vec3A, hillOffset * 1.04);

          // L3 (anti-orbital collinear saddle)
          const r3 = rScene * (1 - (7 / 12) * mu);
          pL3.position.copy(_vec3A).multiplyScalar(-r3);

          // L4 (+60 deg leading Trojan) & L5 (-60 deg trailing Trojan)
          const cos60 = 0.5;
          const sin60 = 0.8660254037844386;
          pL4.position
            .copy(_vec3A)
            .multiplyScalar(cos60 * rScene)
            .addScaledVector(_vec3C, sin60 * rScene);
          pL5.position
            .copy(_vec3A)
            .multiplyScalar(cos60 * rScene)
            .addScaledVector(_vec3C, -sin60 * rScene);

          for (let k = 0; k < lagrangeOverlay.points.length; k++) {
            const pt = lagrangeOverlay.points[k];
            pt.group.position.copy(pt.position);
            pt.group.lookAt(camera.position);
          }

          // Update collinear axis (L3 -> Star -> L1 -> Planet -> L2)
          const colAttr = lagrangeOverlay.collinearLine.geometry.getAttribute(
            'position'
          ) as THREE.BufferAttribute;
          colAttr.setXYZ(0, pL3.position.x, pL3.position.y, pL3.position.z);
          colAttr.setXYZ(1, 0, 0, 0);
          colAttr.setXYZ(2, pL1.position.x, pL1.position.y, pL1.position.z);
          colAttr.setXYZ(3, lState.x, lState.y, lState.z);
          colAttr.setXYZ(4, pL2.position.x, pL2.position.y, pL2.position.z);
          colAttr.needsUpdate = true;

          // Update equilateral Trojan triangles (Star->L4, L4->Planet, Star->L5, L5->Planet)
          const triAttr = lagrangeOverlay.triangleSegments.geometry.getAttribute(
            'position'
          ) as THREE.BufferAttribute;
          triAttr.setXYZ(0, 0, 0, 0);
          triAttr.setXYZ(1, pL4.position.x, pL4.position.y, pL4.position.z);
          triAttr.setXYZ(2, pL4.position.x, pL4.position.y, pL4.position.z);
          triAttr.setXYZ(3, lState.x, lState.y, lState.z);
          triAttr.setXYZ(4, 0, 0, 0);
          triAttr.setXYZ(5, pL5.position.x, pL5.position.y, pL5.position.z);
          triAttr.setXYZ(6, pL5.position.x, pL5.position.y, pL5.position.z);
          triAttr.setXYZ(7, lState.x, lState.y, lState.z);
          triAttr.needsUpdate = true;
        }
      }

      // Update Focused Planet Hill Sphere Boundary
      let activeHillRadiusScene = 0;
      let activeHillRadiusAU = 0;
      if (curShowHillSphere && focusedPlanet) {
        const fpPos = focusedPlanet.root.position;
        const rScene = Math.hypot(fpPos.x, fpPos.y, fpPos.z);
        if (rScene > 0.2) {
          activeHillRadiusScene = computeVisualHillRadius(
            focusedPlanet.data,
            curSys.starMassSolar,
            rScene,
            starVisR
          );
          hillSphereOverlay.root.visible = true;
          hillSphereOverlay.root.position.copy(fpPos);
          hillSphereOverlay.root.scale.setScalar(activeHillRadiusScene);

          const fpTele = liveTelemetry[focusedPlanet.data.id];
          const distAU = fpTele ? fpTele.distanceAU : focusedPlanet.data.semiMajorAxisAU;
          const starMassEarth = Math.max(1, curSys.starMassSolar * 332946);
          const mu = focusedPlanet.data.massEarth / (starMassEarth + focusedPlanet.data.massEarth);
          activeHillRadiusAU = distAU * Math.cbrt(mu / 3);
        } else {
          hillSphereOverlay.root.visible = false;
        }
      } else {
        hillSphereOverlay.root.visible = false;
      }

      // Update Camera-Angle & Scale Responsive Sun Lens Flare
      camera.updateMatrixWorld();
      const cw = container?.clientWidth ?? window.innerWidth;
      const ch = Math.max(1, container?.clientHeight ?? window.innerHeight);
      _projVec.set(0, 0, 0).project(camera);
      const sunInFront = _projVec.z >= -1 && _projVec.z <= 1;
      _vec3A.set(0, 0, 0).sub(camera.position);
      const camDistToSun = _vec3A.length();

      let alignment = 0;
      let eclipticFactor = 0.6;
      let angleRoll = 0;
      let scaleFactor = 0.5;
      let occlusionFactor = 1.0;

      if (camDistToSun > 0.001 && sunInFront) {
        _vec3A.divideScalar(camDistToSun);
        camera.getWorldDirection(_vec3B);
        alignment = THREE.MathUtils.clamp(_vec3B.dot(_vec3A), 0, 1);
        eclipticFactor = THREE.MathUtils.clamp(1.0 - 0.52 * Math.abs(_vec3A.y), 0.42, 1.0);
        angleRoll = Math.atan2(camera.position.x, camera.position.z) * 0.65 + _vec3A.y * 0.85;
        const angularScale = Math.atan2(starVisR, Math.max(0.5, camDistToSun));
        scaleFactor = THREE.MathUtils.clamp(Math.pow(angularScale / 0.32, 0.42), 0.32, 1.05);

        // Analytic ray-sphere solar eclipse occlusion by planets between camera and Sun
        for (let i = 0; i < builtPlanets.length; i++) {
          const bp = builtPlanets[i];
          _vec3C.copy(bp.root.position).sub(camera.position);
          const projT = _vec3C.dot(_vec3A);
          if (projT > 0.05 && projT < camDistToSun - starVisR * 0.4) {
            const perpDist = Math.sqrt(Math.max(0, _vec3C.lengthSq() - projT * projT));
            const planetR = bp.data.visualRadius;
            const starProjR = starVisR * (projT / camDistToSun) * 0.38;
            const occ = THREE.MathUtils.smoothstep(
              perpDist,
              Math.max(0.01, planetR * 0.88),
              planetR + starProjR + 0.12
            );
            occlusionFactor = Math.min(occlusionFactor, occ);
          }
        }
      }

      const starFocusDim = curFocus && builtStar && curFocus === builtStar.data.id ? 0.45 : 1.0;
      sunLensFlare.update({
        sunNdcX: _projVec.x,
        sunNdcY: _projVec.y,
        sunInFront,
        aspect: cw / ch,
        alignment,
        angleRoll,
        scaleFactor,
        eclipticFactor,
        occlusionFactor,
        sunIntensity: curSunIntensity,
        starFocusDim,
        hasPostAnamorphic: Boolean(anamorphicFlare),
      });

      if (anamorphicFlare) {
        const starUvX = (_projVec.x + 1) * 0.5;
        const starUvY = (_projVec.y + 1) * 0.5;
        const maxEdge = Math.max(Math.abs(_projVec.x), Math.abs(_projVec.y));
        const edgeFade = sunInFront ? 1 - THREE.MathUtils.smoothstep(maxEdge, 0.85, 1.28) : 0;
        const lumFactor = THREE.MathUtils.clamp(
          Math.pow(Math.max(0.0005, curSys.starLuminositySolar), 0.16),
          0.48,
          1.35
        );
        const alignBoost = 0.36 + 0.64 * Math.pow(alignment, 1.35);
        const apparentAngFactor = THREE.MathUtils.clamp(
          Math.pow(scaleFactor, 0.85) * 1.15,
          0.28,
          1.45
        );
        const targetBrightness =
          sunInFront && curSunIntensity > 0.01
            ? edgeFade *
              occlusionFactor *
              lumFactor *
              apparentAngFactor *
              alignBoost *
              THREE.MathUtils.clamp(Math.pow(curSunIntensity, 0.9), 0, 2.2) *
              (curFocus && builtStar && curFocus === builtStar.data.id ? 0.52 : 1.0)
            : 0;
        smoothedApparentBrightness = THREE.MathUtils.damp(
          smoothedApparentBrightness,
          targetBrightness,
          10,
          Math.max(0.001, dt)
        );

        const pxRatio = renderer.getPixelRatio();
        const starColorProf = getStarColorFromTemperature(curSys.starTempK);
        anamorphicFlare.update({
          starUvX,
          starUvY,
          starInFront: sunInFront,
          aspect: cw / ch,
          texelWidth: 1 / Math.max(1, cw * pxRatio),
          texelHeight: 1 / Math.max(1, ch * pxRatio),
          apparentBrightness: smoothedApparentBrightness,
          flareScale: THREE.MathUtils.clamp(scaleFactor * 1.05, 0.35, 1.35),
          eclipticFactor,
          coreHex: starColorProf.coreHex,
          coronaHex: starColorProf.coronaHex,
          timeSec: elapsed,
        });
      }

      if (highSpeedStreaks) {
        const absSpeed = Math.abs(speed);
        const revPerSec = absSpeed / Math.max(0.2, minSystemPeriodDays);
        const sysSpeedNorm = THREE.MathUtils.smoothstep(revPerSec, 0.35, 3.2);
        const absSpeedNorm = THREE.MathUtils.smoothstep(absSpeed, 35, 320);
        const targetStreak = playing ? Math.max(sysSpeedNorm, absSpeedNorm * 0.85) : 0;
        smoothedStreakIntensity = THREE.MathUtils.damp(
          smoothedStreakIntensity,
          targetStreak,
          9,
          Math.max(0.001, dt)
        );

        // Temporal color-shifting stress bloom triggers specifically when playback speed exceeds 500x (500 d/s)
        const targetStress =
          playing && absSpeed > 500
            ? THREE.MathUtils.clamp(0.28 + 0.72 * THREE.MathUtils.smoothstep(absSpeed, 500, 700), 0, 1)
            : 0;
        smoothedStressIntensity = THREE.MathUtils.damp(
          smoothedStressIntensity,
          targetStress,
          8,
          Math.max(0.001, dt)
        );

        const basisStep = Math.max(0.5, camera.position.distanceTo(controls.target) * 0.08);
        _vec3D.copy(controls.target).project(camera);
        _projAxisX
          .set(controls.target.x + basisStep, controls.target.y, controls.target.z)
          .project(camera);
        _projAxisZ
          .set(controls.target.x, controls.target.y, controls.target.z + basisStep)
          .project(camera);

        highSpeedStreaks.update({
          aspect: cw / ch,
          starUvX: (_projVec.x + 1) * 0.5,
          starUvY: (_projVec.y + 1) * 0.5,
          axisX: (_projAxisX.x - _vec3D.x) * 0.5,
          axisXy: (_projAxisX.y - _vec3D.y) * 0.5,
          axisZ: (_projAxisZ.x - _vec3D.x) * 0.5,
          axisZy: (_projAxisZ.y - _vec3D.y) * 0.5,
          streakIntensity: smoothedStreakIntensity,
          stressIntensity: smoothedStressIntensity,
          directionSign: speed < 0 ? -1.0 : 1.0,
          timeSec: elapsed,
        });
      }

      // Update Velocity Vector Overlay for currently focused planetary body
      let activeVelocityKmS = 0;
      let velocityVectorActive = false;
      if (curShowVelocityVectors && focusedPlanet) {
        const fpTele = liveTelemetry[focusedPlanet.data.id];
        activeVelocityKmS = fpTele ? fpTele.velocityKmS : 0;
        const hasDir = computeKeplerianVelocityDir(focusedPlanet.data, simDays, _velDir);
        if (hasDir && activeVelocityKmS > 0.001) {
          const fpPos = focusedPlanet.root.position;
          velocityVectorOverlay.update({
            visible: true,
            posX: fpPos.x,
            posY: fpPos.y,
            posZ: fpPos.z,
            dirX: _velDir.x,
            dirY: _velDir.y,
            dirZ: _velDir.z,
            bodyRadius: focusedPlanet.data.visualRadius,
            velocityKmS: activeVelocityKmS,
            tipWorldOut: _velTip,
          });
          velocityVectorActive = true;
        } else {
          velocityVectorOverlay.update({
            visible: false,
            posX: 0,
            posY: 0,
            posZ: 0,
            dirX: 0,
            dirY: 0,
            dirZ: 1,
            bodyRadius: 1,
            velocityKmS: 0,
          });
        }
      } else {
        velocityVectorOverlay.update({
          visible: false,
          posX: 0,
          posY: 0,
          posZ: 0,
          dirX: 0,
          dirY: 0,
          dirZ: 1,
          bodyRadius: 1,
          velocityKmS: 0,
        });
      }

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Update projected 3D DOM labels directly via style.transform (zero React re-renders!)
      if (builtStar) {
        updateProjectedLabel(
          builtStar.data.id,
          0,
          0,
          0,
          builtStar.data.visualRadius,
          labelsVis,
          cw,
          ch
        );
      }
      for (let i = 0; i < builtPlanets.length; i++) {
        const bp = builtPlanets[i];
        const p = bp.root.position;
        updateProjectedLabel(bp.data.id, p.x, p.y, p.z, bp.data.visualRadius, labelsVis, cw, ch);
        if (bp.moons.length > 0) {
          const showMoonsForPlanet = labelsVis && curFocus === bp.data.id;
          if (showMoonsForPlanet) {
            bp.root.updateMatrixWorld(true);
          }
          for (let m = 0; m < bp.moons.length; m++) {
            const bm = bp.moons[m];
            const mEl = moonLabelRefs.current[bm.spec.id];
            if (!mEl) continue;
            if (!showMoonsForPlanet) {
              mEl.style.opacity = '0';
              mEl.style.pointerEvents = 'none';
              continue;
            }
            bm.mesh.getWorldPosition(_vec3C);
            _projVec.set(_vec3C.x, _vec3C.y + bm.spec.radiusScene * 1.45 + 0.14, _vec3C.z);
            _projVec.project(camera);
            if (_projVec.z > 1 || _projVec.z < -1) {
              mEl.style.opacity = '0';
              mEl.style.pointerEvents = 'none';
              continue;
            }
            const msx = ((_projVec.x + 1) / 2) * cw;
            const msy = ((-_projVec.y + 1) / 2) * ch;
            if (msx < -40 || msx > cw + 40 || msy < 40 || msy > ch - 40) {
              mEl.style.opacity = '0';
              mEl.style.pointerEvents = 'none';
              continue;
            }
            mEl.style.opacity = '1';
            mEl.style.pointerEvents = 'auto';
            mEl.style.transform = `translate3d(${msx.toFixed(1)}px, ${msy.toFixed(1)}px, 0) translate(-50%, -100%)`;
          }
        }
      }
      for (let b = 0; b < parallaxOverlay.benchmarks.length; b++) {
        const bm = parallaxOverlay.benchmarks[b];
        updateProjectedParallaxLabel(
          bm.spec.id,
          bm.apparentPos.x,
          bm.apparentPos.y,
          bm.apparentPos.z,
          curParallaxView && curParallaxLabels && observerPlanet !== null,
          cw,
          ch
        );
      }
      for (let k = 0; k < lagrangeOverlay.points.length; k++) {
        const lp = lagrangeOverlay.points[k];
        updateProjectedLagrangeLabel(
          lp.meta.id,
          lp.position.x,
          lp.position.y,
          lp.position.z,
          curShowLagrange && curShowLagrangeLabels && lagrangePlanet !== null,
          cw,
          ch
        );
      }

      if (builtHeliosphere) {
        const hpVis = curShowHeliopause && curShowHeliopauseLabels;
        const rightX = sightZ;
        const rightZ = -sightX;
        const hpR = builtHeliosphere.heliopauseRadius;
        const tsR = builtHeliosphere.terminationShockRadius;
        updateProjectedHeliosphereLabel(
          'heliopause',
          (rightX * 0.94 + sightX * 0.34) * hpR,
          hpR * 0.14,
          (rightZ * 0.94 + sightZ * 0.34) * hpR,
          hpVis,
          cw,
          ch
        );
        updateProjectedHeliosphereLabel(
          'termination-shock',
          (-rightX * 0.9 + sightX * 0.44) * tsR,
          0,
          (-rightZ * 0.9 + sightZ * 0.44) * tsR,
          hpVis,
          cw,
          ch
        );
      }

      const hillEl = hillSphereLabelRef.current;
      if (hillEl) {
        if (
          curShowHillSphere &&
          curShowHillSphereLabels &&
          focusedPlanet &&
          activeHillRadiusScene > 0
        ) {
          const fpPos = focusedPlanet.root.position;
          const rightX = sightZ;
          const rightZ = -sightX;
          _projVec.set(
            fpPos.x + (rightX * 0.88 + sightX * 0.47) * activeHillRadiusScene,
            fpPos.y + activeHillRadiusScene * 0.28,
            fpPos.z + (rightZ * 0.88 + sightZ * 0.47) * activeHillRadiusScene
          );
          _projVec.project(camera);
          if (_projVec.z <= 1 && _projVec.z >= -1) {
            const sx = ((_projVec.x + 1) / 2) * cw;
            const sy = ((-_projVec.y + 1) / 2) * ch;
            if (sx >= 30 && sx <= cw - 30 && sy >= 48 && sy <= ch - 52) {
              hillEl.style.opacity = '1';
              hillEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
              if (hillRadiusTextRef.current) {
                const au = activeHillRadiusAU;
                hillRadiusTextRef.current.textContent =
                  au >= 0.1
                    ? `${au.toFixed(3)} AU`
                    : au >= 0.001
                      ? `${au.toFixed(4)} AU`
                      : `${Math.round(au * 149597870).toLocaleString('en-US')} km`;
              }
            } else {
              hillEl.style.opacity = '0';
            }
          } else {
            hillEl.style.opacity = '0';
          }
        } else {
          hillEl.style.opacity = '0';
        }
      }

      const velEl = velocityLabelRef.current;
      if (velEl) {
        if (velocityVectorActive && labelsVis) {
          if (velocityTextRef.current) {
            velocityTextRef.current.textContent = `v = ${activeVelocityKmS.toFixed(2)} km/s`;
          }
          _projVec.copy(_velTip);
          _projVec.y += 0.35;
          _projVec.project(camera);
          if (_projVec.z <= 1 && _projVec.z >= -1) {
            const sx = ((_projVec.x + 1) / 2) * cw;
            const sy = ((-_projVec.y + 1) / 2) * ch;
            if (sx >= 30 && sx <= cw - 30 && sy >= 44 && sy <= ch - 48) {
              velEl.style.opacity = '1';
              velEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
            } else {
              velEl.style.opacity = '0';
            }
          } else {
            velEl.style.opacity = '0';
          }
        } else {
          velEl.style.opacity = '0';
        }
      }

      // Sort detected active eclipses (focused planet first, then central alignment)
      if (frameEclipses.length > 1) {
        frameEclipses.sort((a, b) => {
          const aFocused = curFocus === a.planetId ? 0 : 1;
          const bFocused = curFocus === b.planetId ? 0 : 1;
          if (aFocused !== bFocused) return aFocused - bFocused;
          return a.impactParam - b.impactParam;
        });
      }
      const eclipseSignature =
        frameEclipses.length > 0 ? frameEclipses.map((e) => e.id).join('|') : '';

      // Throttled telemetry push (~10Hz), or immediate on active eclipse transition / epoch jump
      const nowMs = performance.now();
      if (
        lastTelemetryPush === 0 ||
        shouldResetTrails ||
        eclipseSignature !== lastEclipseSignature ||
        nowMs - lastTelemetryPush >= 100
      ) {
        lastTelemetryPush = nowMs;
        lastEclipseSignature = eclipseSignature;
        pushTelemetry(simDays, { ...liveTelemetry }, frameEclipses);
        if (curParallaxView && observerPlanet && pushParallax) {
          pushParallax({
            observerId: observerPlanet.id,
            observerName: observerPlanet.name,
            observerDistanceAU: observerDistAU,
            observerSemiMajorAU: observerPlanet.semiMajorAxisAU,
            orbitalPeriodDays: observerPlanet.orbitalPeriodDays,
            stars: parallaxStarTelemetry.map((s) => ({ ...s })),
          });
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (captureHandlerRef.current) {
      captureHandlerRef.current.current = (filename?: string): boolean => {
        if (disposed) return false;
        if (composer) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
        const dataUrl = renderer.domElement.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = filename || `celestial-orrery-${Date.now()}.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return true;
      };
    }

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      if (captureHandlerRef.current) {
        captureHandlerRef.current.current = null;
      }
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      controls.removeEventListener('start', cancelTransitionOnUserDrag);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderPass?.dispose();
      bloomPass?.dispose();
      anamorphicFlare?.dispose();
      highSpeedStreaks?.dispose();
      outputPass?.dispose();
      composer?.dispose();
      disposeObjectTree(scene);
      envTarget.dispose();
      textures.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [simDaysRef]);

  const allBodies: CelestialBodyData[] = [system.star, ...system.planets];
  const focusedPlanetMoons =
    system.planets.find((p) => p.id === focusedBodyId)?.moons?.map((m) => ({
      parentBodyId: focusedBodyId!,
      moon: m,
    })) ?? [];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#05070d]">
      {/* Isolated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Projected 3D Celestial Labels Layer */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {allBodies.map((body) => {
          const isFocused = focusedBodyId === body.id;
          return (
            <button
              key={body.id}
              ref={(el) => {
                labelRefs.current[body.id] = el;
              }}
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.button === 0) {
                  labelPointerHandledRef.current = true;
                  onSelectBody(body.id);
                }
              }}
              onClick={() => {
                if (labelPointerHandledRef.current) {
                  labelPointerHandledRef.current = false;
                  return;
                }
                onSelectBody(body.id);
              }}
              style={{ opacity: 0, left: 0, top: 0 }}
              className={`absolute flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium tracking-wide whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 ${
                isFocused
                  ? 'bg-[#0b1220]/95 text-cyan-300 border border-cyan-400/60'
                  : 'bg-[#070b14]/80 text-slate-200 border border-slate-700/60 hover:border-cyan-400/50 hover:text-white'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: body.swatchColor }}
              />
              <span>{body.name}</span>
              {body.inHabitableZone && (
                <span className="text-[10px] font-mono-tabular text-emerald-400 ml-0.5">HZ</span>
              )}
            </button>
          );
        })}

        {focusedPlanetMoons.map(({ parentBodyId, moon }) => {
          const isMoonSelected = focusedMoonId === moon.id;
          return (
            <button
              key={moon.id}
              ref={(el) => {
                moonLabelRefs.current[moon.id] = el;
              }}
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.button === 0 && onSelectMoon) {
                  labelPointerHandledRef.current = true;
                  onSelectMoon(parentBodyId, moon.id);
                }
              }}
              onClick={() => {
                if (labelPointerHandledRef.current) {
                  labelPointerHandledRef.current = false;
                  return;
                }
                if (onSelectMoon) onSelectMoon(parentBodyId, moon.id);
              }}
              style={{ opacity: 0, left: 0, top: 0 }}
              className={`absolute flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 ${
                isMoonSelected
                  ? 'bg-[#0b1220]/95 text-sky-300 border border-sky-400/70'
                  : 'bg-[#070b14]/82 text-slate-300 border border-slate-700/60 hover:border-sky-400/60 hover:text-white'
              }`}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: moon.color }}
              />
              <span>{moon.name}</span>
            </button>
          );
        })}

        {PARALLAX_BENCHMARK_STARS.map((star) => (
          <div
            key={star.id}
            ref={(el) => {
              parallaxLabelRefs.current[star.id] = el;
            }}
            style={{ opacity: 0, left: 0, top: 0 }}
            className="pointer-events-none absolute flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#070b14]/85 border border-cyan-500/35 text-[10px] whitespace-nowrap"
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: star.color }}
            />
            <span className="font-medium text-slate-100">{star.name}</span>
            <span className="font-mono-tabular text-cyan-300">
              {star.distancePc.toFixed(star.distancePc < 10 ? 2 : 1)} pc
            </span>
          </div>
        ))}

        {LAGRANGE_POINT_META.map((pt) => (
          <div
            key={pt.id}
            ref={(el) => {
              lagrangeLabelRefs.current[pt.id] = el;
            }}
            title={pt.title}
            style={{ opacity: 0, left: 0, top: 0 }}
            className={`pointer-events-none absolute flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#070b14]/88 text-[10px] font-mono-tabular whitespace-nowrap border ${
              pt.stable
                ? 'border-emerald-400/50 text-emerald-200'
                : 'border-amber-400/45 text-amber-200'
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: pt.color }}
            />
            <span className="font-semibold">{pt.id}</span>
            <span className="text-[9px] text-slate-400">
              {pt.stable ? 'Stable' : 'Saddle'}
            </span>
          </div>
        ))}

        <div
          ref={(el) => {
            heliopauseLabelRefs.current['heliopause'] = el;
          }}
          style={{ opacity: 0, left: 0, top: 0 }}
          className="pointer-events-none absolute flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#070b14]/88 border border-sky-400/45 text-[10px] font-mono-tabular whitespace-nowrap text-sky-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
          <span className="font-semibold">Heliopause</span>
          <span className="text-sky-300">~{system.heliosphere.heliopauseAU} AU</span>
        </div>

        <div
          ref={(el) => {
            heliopauseLabelRefs.current['termination-shock'] = el;
          }}
          style={{ opacity: 0, left: 0, top: 0 }}
          className="pointer-events-none absolute flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#070b14]/88 border border-teal-400/45 text-[10px] font-mono-tabular whitespace-nowrap text-teal-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-teal-400 shrink-0" />
          <span className="font-semibold">Term. Shock</span>
          <span className="text-teal-300">~{system.heliosphere.terminationShockAU} AU</span>
        </div>

        <div
          ref={hillSphereLabelRef}
          style={{ opacity: 0, left: 0, top: 0 }}
          className="pointer-events-none absolute flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#070b14]/88 border border-indigo-400/50 text-[10px] font-mono-tabular whitespace-nowrap text-indigo-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
          <span className="font-semibold">Hill Sphere</span>
          <span ref={hillRadiusTextRef} className="text-indigo-300" />
        </div>

        <div
          ref={velocityLabelRef}
          style={{ opacity: 0, left: 0, top: 0 }}
          className="pointer-events-none absolute flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#070b14]/90 border border-emerald-400/55 text-[10px] font-mono-tabular whitespace-nowrap text-emerald-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
          <span ref={velocityTextRef} className="font-semibold" />
        </div>
      </div>

      {/* Graceful WebGL Context Loss Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#05070d]/95 p-6">
          <div className="max-w-md border border-slate-800 bg-[#0c1220] p-6 text-center rounded-xl">
            <h2 className="font-display text-lg font-semibold text-slate-100">
              3D Viewport Paused
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              WebGL rendering context was temporarily interrupted by the browser. Waiting for GPU
              restoration.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
