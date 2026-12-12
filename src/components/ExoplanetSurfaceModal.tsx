import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Compass,
  Cpu,
  Globe,
  Grid3x3,
  Layers,
  Loader2,
  MapPin,
  Mountain,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sun,
  X,
} from 'lucide-react';
import { CelestialBodyData, StarSystemData } from '../data/systems';
import {
  generatePlanetHeightmap,
  GeologicalArchetype,
  pickDefaultSurfacePlanet,
  PlanetHeightmapData,
  sampleHeightmapAtUV,
  SurfaceLandmark,
  SurfaceProbeSample,
  TopographyColorMode,
  TopographyGeometryMode,
} from '../data/surfaceTopography';
import {
  buildNasaTerrainScanAssembly,
  buildSurfaceTerrainAssembly,
  BuiltNasaTerrainScan,
  BuiltSurfaceTerrain,
} from '../three/surfaceTerrainMesh';
import {
  buildNasaAssetProxyUrl,
  NASA_TERRAIN_SCAN_MODELS,
  NasaTerrainScanId,
} from '../data/nasa3dResources';
import {
  CameraEasingId,
  DEFAULT_CAMERA_EASING,
} from '../data/cameraEasing';
import {
  cancelSurfaceCameraSpring,
  createSurfaceCameraSpringState,
  startSurfaceCameraSpring,
  stepSurfaceCameraSpring,
  SurfaceCameraSpringState,
} from '../three/cameraController';
import { loadNormalizedStlGeometry } from '../three/nasaAssetLoader';

type SurfaceViewMode = TopographyGeometryMode | 'nasa-scan';

interface ExoplanetSurfaceModalProps {
  isOpen: boolean;
  system: StarSystemData;
  systems: readonly StarSystemData[];
  focusedBodyId: string | null;
  cameraEasingCurve?: CameraEasingId;
  cameraSpringStiffness?: number | null;
  cameraSpringDamping?: number | null;
  onSelectPlanet: (systemId: string, bodyId: string) => void;
  onClose: () => void;
}

const EARTH_RADIUS_KM = 6371;
const SUN_ORBIT_RADIUS = 18;

// Module-level scratch vectors to avoid per-event / per-frame GC
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _sunPos = new THREE.Vector3();
const _goalPos = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();
const _probePos = new THREE.Vector3();
const _probeNormal = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _camSide = new THREE.Vector3();

function prefersReducedMotionNow(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rendererStr);
  } catch {
    return false;
  }
}

function afterDraw(done: () => void) {
  requestAnimationFrame(() => setTimeout(done, 0));
}

function formatLatLon(latDeg: number, lonDeg: number): string {
  const latDir = latDeg >= 0 ? 'N' : 'S';
  const normLon = ((lonDeg + 540) % 360) - 180;
  const lonDir = normLon >= 0 ? 'E' : 'W';
  return `${Math.abs(latDeg).toFixed(1)}°${latDir}, ${Math.abs(normLon).toFixed(1)}°${lonDir}`;
}

function formatSignedKm(km: number): string {
  const sign = km > 0 ? '+' : '';
  return `${sign}${km.toFixed(2)} km`;
}

function getColorScaleGradient(
  mode: TopographyColorMode,
  archetype: GeologicalArchetype
): string {
  if (mode === 'hypsometric') {
    return 'linear-gradient(90deg, #0f245c 0%, #0f6b9e 24%, #1ca385 45%, #c2b847 65%, #d15736 84%, #f2f5fa 100%)';
  }
  if (mode === 'slope') {
    return 'linear-gradient(90deg, #212e45 0%, #1f7a9e 28%, #eba829 60%, #f04759 86%, #fcb8c2 100%)';
  }
  switch (archetype) {
    case 'terrestrial-ocean':
      return 'linear-gradient(90deg, #0a244f 0%, #145285 42%, #427a42 56%, #757057 74%, #e8f0f7 100%)';
    case 'arid-rust':
      return 'linear-gradient(90deg, #4a2417 0%, #7d3d24 32%, #ad5933 60%, #c7784a 82%, #d9a882 100%)';
    case 'barren-cratered':
      return 'linear-gradient(90deg, #2e2e33 0%, #545459 38%, #807d7a 68%, #c7c2b8 100%)';
    case 'volcanic-lava':
      return 'linear-gradient(90deg, #f56114 0%, #d13812 24%, #291f21 34%, #423633 65%, #8a786b 100%)';
    case 'cryo-icy':
      return 'linear-gradient(90deg, #243d61 0%, #527aa3 35%, #94b8d6 65%, #edf7ff 100%)';
    case 'gas-cloud-tops':
      return 'linear-gradient(90deg, #3d4f7a 0%, #856652 32%, #c29e75 62%, #f0e6d1 100%)';
  }
}

export const ExoplanetSurfaceModal: React.FC<ExoplanetSurfaceModalProps> = ({
  isOpen,
  system,
  systems,
  focusedBodyId,
  cameraEasingCurve = DEFAULT_CAMERA_EASING,
  cameraSpringStiffness = null,
  cameraSpringDamping = null,
  onSelectPlanet,
  onClose,
}) => {
  const [geometryMode, setGeometryMode] =
    useState<SurfaceViewMode>('terrain-block');
  const [selectedNasaScanId, setSelectedNasaScanId] =
    useState<NasaTerrainScanId>('moon-aristarchus');
  const [nasaScanLoading, setNasaScanLoading] = useState<boolean>(false);
  const [nasaScanError, setNasaScanError] = useState<string | null>(null);
  const [colorMode, setColorMode] = useState<TopographyColorMode>('true-color');
  const [exaggeration, setExaggeration] = useState<number>(2.2);
  const [sunElevationDeg, setSunElevationDeg] = useState<number>(32);
  const [sunAzimuthDeg, setSunAzimuthDeg] = useState<number>(42);
  const [showContours, setShowContours] = useState<boolean>(true);
  const [showWireframe, setShowWireframe] = useState<boolean>(false);
  const [autoOrbit, setAutoOrbit] = useState<boolean>(false);
  const [seedOffset, setSeedOffset] = useState<number>(0);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [hoverProbe, setHoverProbe] = useState<SurfaceProbeSample | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const terrainRef = useRef<BuiltSurfaceTerrain | null>(null);
  const nasaScanRef = useRef<BuiltNasaTerrainScan | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const startSpringLoopRef = useRef<() => void>(() => {});
  const isSoftwareGlRef = useRef<boolean>(false);
  const cameraSpringRef = useRef<SurfaceCameraSpringState>(
    createSurfaceCameraSpringState()
  );
  const hasFramedInitialSceneRef = useRef<boolean>(false);
  const springConfigRef = useRef<{
    easingCurve: CameraEasingId;
    stiffness: number | null;
    damping: number | null;
  }>({
    easingCurve: cameraEasingCurve,
    stiffness: cameraSpringStiffness,
    damping: cameraSpringDamping,
  });
  springConfigRef.current = {
    easingCurve: cameraEasingCurve,
    stiffness: cameraSpringStiffness,
    damping: cameraSpringDamping,
  };

  // Resolve the active planet being inspected
  const activePlanet: CelestialBodyData | null = useMemo(() => {
    return pickDefaultSurfacePlanet(system, focusedBodyId);
  }, [system, focusedBodyId]);

  const activeNasaScan = useMemo(() => {
    return (
      NASA_TERRAIN_SCAN_MODELS.find((s) => s.id === selectedNasaScanId) ??
      NASA_TERRAIN_SCAN_MODELS[0]
    );
  }, [selectedNasaScanId]);

  // Auto-align default NASA scan when opening on Mars vs Earth/other bodies
  useEffect(() => {
    if (!activePlanet) return;
    if (activePlanet.id === 'mars') {
      setSelectedNasaScanId((prev) =>
        prev === 'mars-gale-crater' ? prev : 'mars-valles-marineris'
      );
    } else if (activePlanet.id === 'earth') {
      setSelectedNasaScanId('moon-aristarchus');
    }
  }, [activePlanet]);

  const planetRadiusKm = activePlanet
    ? Math.max(500, activePlanet.radiusKm)
    : EARTH_RADIUS_KM;

  const surfaceGravityG = activePlanet ? Math.max(0.05, activePlanet.gravityG) : 1;

  // Generate deterministic procedural heightmap for the selected planet & sector
  const heightmap: PlanetHeightmapData | null = useMemo(() => {
    if (!isOpen || !activePlanet) return null;
    return generatePlanetHeightmap(activePlanet, 112, seedOffset);
  }, [isOpen, activePlanet, seedOffset]);

  // Keep latest values in refs for event listeners without rebuilding WebGL context
  const heightmapRef = useRef<PlanetHeightmapData | null>(heightmap);
  heightmapRef.current = heightmap;
  const geometryModeRef = useRef<SurfaceViewMode>(geometryMode);
  geometryModeRef.current = geometryMode;
  const planetRadiusKmRef = useRef<number>(planetRadiusKm);
  planetRadiusKmRef.current = planetRadiusKm;
  const autoOrbitRef = useRef<boolean>(autoOrbit);
  autoOrbitRef.current = autoOrbit;

  // Reset hover & selected landmark when planet or sector changes
  useEffect(() => {
    setHoverProbe(null);
    setSelectedLandmarkId(heightmap?.landmarks[0]?.id ?? null);
  }, [heightmap]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const resetCameraForMode = useCallback(
    (mode: SurfaceViewMode, immediate = false) => {
      const cam = cameraRef.current;
      const controls = controlsRef.current;
      if (!cam || !controls) return;
      if (mode === 'terrain-block' || mode === 'nasa-scan') {
        _goalPos.set(8.8, 7.4, 9.4);
        _goalTarget.set(0, -0.1, 0);
        controls.minDistance = 4.2;
        controls.maxDistance = 26;
        controls.maxPolarAngle = Math.PI * 0.49;
      } else {
        _goalPos.set(0, 2.4, 8.6);
        _goalTarget.set(0, 0, 0);
        controls.minDistance = 4.6;
        controls.maxDistance = 18;
        controls.maxPolarAngle = Math.PI * 0.96;
      }

      const cfg = springConfigRef.current;
      const started = startSurfaceCameraSpring({
        state: cameraSpringRef.current,
        camera: cam,
        controls,
        goalPos: _goalPos,
        goalTarget: _goalTarget,
        easingCurve: cfg.easingCurve,
        springStiffness: cfg.stiffness,
        springDamping: cfg.damping,
        prefersReducedMotion: prefersReducedMotionNow(),
        immediate,
      });
      if (started) {
        startSpringLoopRef.current();
      } else {
        requestRenderRef.current();
      }
    },
    []
  );

  const updateSunLight = useCallback((elevDeg: number, azimDeg: number) => {
    const sun = sunLightRef.current;
    if (!sun) return;
    const elevRad = THREE.MathUtils.degToRad(elevDeg);
    const azimRad = THREE.MathUtils.degToRad(azimDeg);
    const horiz = Math.cos(elevRad) * SUN_ORBIT_RADIUS;
    _sunPos.set(
      Math.cos(azimRad) * horiz,
      Math.sin(elevRad) * SUN_ORBIT_RADIUS,
      Math.sin(azimRad) * horiz
    );
    sun.position.copy(_sunPos);
    // Warm up light slightly at low grazing solar elevation angles
    const grazing = 1 - Math.min(1, (elevDeg - 8) / 45);
    sun.color.setRGB(1.0, 0.96 - grazing * 0.14, 0.92 - grazing * 0.24);
    sun.intensity = 2.1 + (1 - grazing) * 0.55;
    requestRenderRef.current();
  }, []);

  // Initialize Three.js WebGL context once per modal open
  useEffect(() => {
    if (!isOpen) return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    setWebglError(null);
    const isSoftwareGl = detectSoftwareWebGL();
    isSoftwareGlRef.current = isSoftwareGl;
    if (isSoftwareGl) {
      setAutoOrbit(false);
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('WebGL context could not be initialized in this browser.');
      return;
    }

    const width = Math.max(1, mount.clientWidth);
    const height = Math.max(1, mount.clientHeight);
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1.25 : 2)
    );
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050811);
    scene.fog = new THREE.FogExp2(0x050811, 0.014);
    sceneRef.current = scene;

    // Studio reflection environment for realistic liquid/ice/basalt specular response
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 160);
    camera.position.set(8.8, 7.4, 9.4);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.enablePan = true;
    controls.panSpeed = 0.7;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.9;
    controls.target.set(0, -0.1, 0);
    controls.minDistance = 4.5;
    controls.maxDistance = 26;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 1.1;
    controls.update();
    controlsRef.current = controls;

    // Lighting rig: directional solar terminator key, cool skylight hemisphere, subtle rim fill
    const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.45);
    sunLight.position.set(11.5, 9.6, 10.4);
    scene.add(sunLight);
    sunLightRef.current = sunLight;

    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0b1220, 0.48);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.32);
    rimLight.position.set(-12, 5, -10);
    scene.add(rimLight);

    // Coalesced on-demand renderer + spring-physics camera transition loop
    let disposed = false;
    let rafId = 0;
    let dirty = false;
    let busy = false;
    let continuousId = 0;
    let springRafId = 0;
    let lastSpringTs = 0;

    const flushRender = () => {
      if (disposed) return;
      if (controls.enableDamping || controls.autoRotate) {
        controls.update();
      }
      renderer.render(scene, camera);
    };

    const requestRender = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        if (busy) {
          dirty = true;
          return;
        }
        busy = true;
        flushRender();
        afterDraw(() => {
          busy = false;
          if (dirty && !disposed) {
            dirty = false;
            requestRender();
          }
        });
      } else {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          flushRender();
        });
      }
    };
    requestRenderRef.current = requestRender;

    const stepSpringFrame = (now: number) => {
      springRafId = 0;
      if (disposed || !cameraSpringRef.current.active) return;

      const dt =
        lastSpringTs > 0
          ? Math.min(Math.max((now - lastSpringTs) / 1000, 1 / 240), 0.05)
          : 1 / 60;
      lastSpringTs = now;

      const cfg = springConfigRef.current;
      const stillActive = stepSurfaceCameraSpring({
        state: cameraSpringRef.current,
        camera,
        controls,
        dt,
        isSoftwareGl,
        easingCurve: cfg.easingCurve,
        springStiffness: cfg.stiffness,
        springDamping: cfg.damping,
      });

      renderer.render(scene, camera);

      if (stillActive && !disposed) {
        if (isSoftwareGl) {
          afterDraw(() => {
            if (!disposed && cameraSpringRef.current.active) {
              stepSpringFrame(performance.now());
            }
          });
        } else {
          springRafId = requestAnimationFrame(stepSpringFrame);
        }
      } else {
        lastSpringTs = 0;
      }
    };

    const startSpringLoop = () => {
      if (disposed || !cameraSpringRef.current.active) return;
      if (springRafId) return;
      lastSpringTs = performance.now();
      if (isSoftwareGl) {
        afterDraw(() => {
          if (!disposed && cameraSpringRef.current.active) {
            stepSpringFrame(performance.now());
          }
        });
      } else {
        springRafId = requestAnimationFrame(stepSpringFrame);
      }
    };
    startSpringLoopRef.current = startSpringLoop;

    // Lightweight continuous loop ONLY when user explicitly enables auto-orbit on hardware GPU
    const tickAutoOrbit = () => {
      if (disposed) return;
      if (autoOrbitRef.current && !isSoftwareGl) {
        if (!cameraSpringRef.current.active) {
          controls.autoRotate = true;
          controls.update();
          renderer.render(scene, camera);
        }
        continuousId = requestAnimationFrame(tickAutoOrbit);
      } else {
        controls.autoRotate = false;
        continuousId = 0;
      }
    };

    const startAutoOrbitIfNeeded = () => {
      if (!continuousId && autoOrbitRef.current && !isSoftwareGl) {
        continuousId = requestAnimationFrame(tickAutoOrbit);
      }
    };
    (controls as unknown as { __startAutoOrbit?: () => void }).__startAutoOrbit =
      startAutoOrbitIfNeeded;

    // Cancel any active spring transition immediately when the user grabs or zooms OrbitControls
    const onControlsStart = () => {
      if (cameraSpringRef.current.active) {
        cancelSurfaceCameraSpring(cameraSpringRef.current);
        controls.enableDamping = !isSoftwareGl;
      }
      if (springRafId) {
        cancelAnimationFrame(springRafId);
        springRafId = 0;
      }
      lastSpringTs = 0;
    };

    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('change', requestRender);

    // Pointer hover raycasting against terrain surface (throttled ~28ms, layer 1 only)
    let isDragging = false;
    let lastProbeTime = 0;

    const onPointerDown = () => {
      isDragging = true;
    };
    const onPointerUp = () => {
      isDragging = false;
    };
    const onPointerLeave = () => {
      isDragging = false;
      setHoverProbe(null);
      // Restore probe to active landmark if one is selected
      const hm = heightmapRef.current;
      const terrain = terrainRef.current;
      if (hm && terrain && hm.landmarks[0]) {
        const lm = hm.landmarks[0];
        const uForProbe = geometryModeRef.current === 'globe' ? lm.u * 0.5 : lm.u;
        terrain.setProbeAtUV(uForProbe, lm.v);
        requestRender();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) return;
      const now = performance.now();
      if (now - lastProbeTime < 28) return;
      lastProbeTime = now;

      const terrain = terrainRef.current;
      const hm = heightmapRef.current;
      if (!terrain || !hm) return;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      _pointerNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      _raycaster.layers.set(1);
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObject(terrain.raycastTarget, false);

      if (hits.length > 0 && hits[0].uv) {
        const rawU = hits[0].uv.x;
        const rawV = 1 - hits[0].uv.y;
        const isGlobe = geometryModeRef.current === 'globe';
        const sampleU = isGlobe ? (rawU <= 0.5 ? rawU * 2 : (1 - rawU) * 2) : rawU;
        const sample = sampleHeightmapAtUV(
          hm,
          sampleU,
          rawV,
          planetRadiusKmRef.current
        );
        if (isGlobe) {
          sample.latDeg = Number(((0.5 - rawV) * 180).toFixed(1));
          sample.lonDeg = Number(((rawU - 0.5) * 360).toFixed(1));
        }
        setHoverProbe(sample);
        terrain.setProbeAtUV(rawU, rawV);
        requestRender();
      } else {
        setHoverProbe(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // Responsive ResizeObserver
    const ro = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      }
    });
    ro.observe(mount);

    return () => {
      disposed = true;
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      if (continuousId) cancelAnimationFrame(continuousId);
      if (springRafId) cancelAnimationFrame(springRafId);
      cancelSurfaceCameraSpring(cameraSpringRef.current);
      hasFramedInitialSceneRef.current = false;
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);

      if (terrainRef.current) {
        scene.remove(terrainRef.current.root);
        terrainRef.current.dispose();
        terrainRef.current = null;
      }
      if (nasaScanRef.current) {
        scene.remove(nasaScanRef.current.root);
        nasaScanRef.current.dispose();
        nasaScanRef.current = null;
      }
      scene.environment = null;
      envTarget.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      sunLightRef.current = null;
      requestRenderRef.current = () => {};
      startSpringLoopRef.current = () => {};
    };
  }, [isOpen]);

  // Build or rebuild terrain assembly when heightmap, geometry mode, or NASA STL scan changes
  useEffect(() => {
    if (!isOpen || !heightmap) return;
    const scene = sceneRef.current;
    if (!scene) return;

    let cancelled = false;

    const clearCurrentMeshes = () => {
      if (terrainRef.current) {
        scene.remove(terrainRef.current.root);
        terrainRef.current.dispose();
        terrainRef.current = null;
      }
      if (nasaScanRef.current) {
        scene.remove(nasaScanRef.current.root);
        nasaScanRef.current.dispose();
        nasaScanRef.current = null;
      }
    };

    if (geometryMode === 'nasa-scan') {
      clearCurrentMeshes();
      setHoverProbe(null);
      setNasaScanError(null);
      setNasaScanLoading(true);
      requestRenderRef.current();

      const stlUrl = buildNasaAssetProxyUrl(activeNasaScan.repoPath);
      void loadNormalizedStlGeometry(stlUrl, { rotateFlatUp: true }).then((geo) => {
        if (cancelled || sceneRef.current !== scene) {
          geo?.dispose();
          return;
        }
        setNasaScanLoading(false);
        if (!geo) {
          setNasaScanError(
            `Unable to stream ${activeNasaScan.name} STL from NASA 3D Resources. Check network connectivity or choose another scan.`
          );
          return;
        }
        const builtScan = buildNasaTerrainScanAssembly(
          geo,
          activeNasaScan,
          exaggeration,
          colorMode,
          showContours,
          showWireframe
        );
        scene.add(builtScan.root);
        nasaScanRef.current = builtScan;
        resetCameraForMode('nasa-scan');
        updateSunLight(sunElevationDeg, sunAzimuthDeg);
        requestRenderRef.current();
      });

      return () => {
        cancelled = true;
      };
    }

    setNasaScanLoading(false);
    setNasaScanError(null);
    clearCurrentMeshes();

    const built = buildSurfaceTerrainAssembly(
      heightmap,
      geometryMode,
      exaggeration,
      colorMode,
      showContours,
      showWireframe
    );
    scene.add(built.root);
    terrainRef.current = built;

    // Position the initial 3D survey probe pin at the primary landmark
    const primaryLm = heightmap.landmarks[0];
    if (primaryLm) {
      const uForProbe = geometryMode === 'globe' ? primaryLm.u * 0.5 : primaryLm.u;
      built.setProbeAtUV(uForProbe, primaryLm.v);
    }

    const shouldSnapInitial = !hasFramedInitialSceneRef.current;
    hasFramedInitialSceneRef.current = true;
    resetCameraForMode(geometryMode, shouldSnapInitial);
    updateSunLight(sunElevationDeg, sunAzimuthDeg);
    requestRenderRef.current();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, heightmap, geometryMode, activeNasaScan]);

  // In-place updates for exaggeration, colors, contours, wireframe, lighting, auto-orbit
  useEffect(() => {
    if (!isOpen) return;
    if (terrainRef.current) {
      terrainRef.current.updateVerticalExaggeration(exaggeration);
      requestRenderRef.current();
    } else if (nasaScanRef.current) {
      nasaScanRef.current.updateVerticalExaggeration(exaggeration);
      requestRenderRef.current();
    }
  }, [isOpen, exaggeration]);

  useEffect(() => {
    if (!isOpen) return;
    if (terrainRef.current) {
      terrainRef.current.updateColors(colorMode, showContours);
      requestRenderRef.current();
    } else if (nasaScanRef.current) {
      nasaScanRef.current.updateColors(colorMode, showContours);
      requestRenderRef.current();
    }
  }, [isOpen, colorMode, showContours]);

  useEffect(() => {
    if (!isOpen) return;
    if (terrainRef.current) {
      terrainRef.current.setWireframeVisible(showWireframe);
      requestRenderRef.current();
    } else if (nasaScanRef.current) {
      nasaScanRef.current.setWireframeVisible(showWireframe);
      requestRenderRef.current();
    }
  }, [isOpen, showWireframe]);

  useEffect(() => {
    if (!isOpen) return;
    updateSunLight(sunElevationDeg, sunAzimuthDeg);
  }, [isOpen, sunElevationDeg, sunAzimuthDeg, updateSunLight]);

  useEffect(() => {
    if (!isOpen) return;
    const controls = controlsRef.current;
    if (!controls) return;
    if (autoOrbit && !isSoftwareGlRef.current) {
      controls.autoRotate = true;
      const starter = (
        controls as unknown as { __startAutoOrbit?: () => void }
      ).__startAutoOrbit;
      starter?.();
    } else {
      controls.autoRotate = false;
      requestRenderRef.current();
    }
  }, [isOpen, autoOrbit]);

  const handleSelectLandmark = useCallback(
    (landmark: SurfaceLandmark) => {
      setSelectedLandmarkId(landmark.id);
      setHoverProbe(null);
      const terrain = terrainRef.current;
      if (!terrain) return;

      const uForProbe =
        geometryMode === 'globe' ? landmark.u * 0.5 : landmark.u;
      terrain.setProbeAtUV(uForProbe, landmark.v);

      const cam = cameraRef.current;
      const controls = controlsRef.current;
      if (cam && controls && terrain.getProbeWorldPosition(_probePos)) {
        if (geometryMode === 'globe') {
          _probeNormal.copy(_probePos).normalize();
          if (_probeNormal.lengthSq() < 1e-4) _probeNormal.set(0, 0, 1);
          _camSide.crossVectors(_worldUp, _probeNormal);
          if (_camSide.lengthSq() < 1e-4) {
            _camSide.set(1, 0, 0);
          } else {
            _camSide.normalize();
          }
          _goalTarget.copy(_probePos).multiplyScalar(0.18);
          _goalPos
            .copy(_probeNormal)
            .multiplyScalar(7.6)
            .addScaledVector(_camSide, 0.95);
          _goalPos.y = THREE.MathUtils.clamp(_goalPos.y + 0.65, -7.2, 7.2);
        } else {
          _goalTarget.copy(_probePos);
          // Frame the landmark obliquely from the front-right elevation quadrant
          const signX = _probePos.x >= 0 ? 1 : -1;
          const signZ = _probePos.z >= 0 ? 1 : -1;
          _goalPos.set(
            _probePos.x + (signX * 3.8 + 1.4),
            Math.max(_probePos.y + 4.4, 3.6),
            _probePos.z + (signZ * 4.0 + 1.6)
          );
        }

        const cfg = springConfigRef.current;
        const started = startSurfaceCameraSpring({
          state: cameraSpringRef.current,
          camera: cam,
          controls,
          goalPos: _goalPos,
          goalTarget: _goalTarget,
          easingCurve: cfg.easingCurve,
          springStiffness: cfg.stiffness,
          springDamping: cfg.damping,
          prefersReducedMotion: prefersReducedMotionNow(),
        });
        if (started) {
          startSpringLoopRef.current();
          return;
        }
      }

      requestRenderRef.current();
    },
    [geometryMode]
  );

  const handlePlanetDropdownChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const [sysId, bodyId] = e.target.value.split('::');
    if (sysId && bodyId) {
      setSeedOffset(0);
      onSelectPlanet(sysId, bodyId);
    }
  };

  if (!isOpen || !activePlanet || !heightmap) return null;

  const activeLandmark =
    heightmap.landmarks.find((l) => l.id === selectedLandmarkId) ??
    heightmap.landmarks[0] ??
    null;

  const readoutLabel = hoverProbe
    ? 'Cursor Probe'
    : activeLandmark
      ? activeLandmark.name
      : 'Survey Datum';
  const readoutLat = hoverProbe?.latDeg ?? activeLandmark?.latDeg ?? heightmap.centerLatDeg;
  const readoutLon = hoverProbe?.lonDeg ?? activeLandmark?.lonDeg ?? heightmap.centerLonDeg;
  const readoutElevKm = hoverProbe?.elevationKm ?? activeLandmark?.elevationKm ?? 0;
  const readoutSlopeDeg = hoverProbe?.slopeDeg ?? activeLandmark?.slopeDeg ?? 0;
  const readoutUnit = hoverProbe
    ? hoverProbe.geologicalUnit
    : activeLandmark
      ? activeLandmark.classification
      : heightmap.archetypeLabel;

  const scaleGradient = getColorScaleGradient(colorMode, heightmap.archetype);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="surface-viewer-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020409]/88 p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-xl border border-slate-800 bg-[#0a0f1c] text-slate-100 shadow-2xl overflow-hidden">
        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-slate-800 shrink-0 bg-[#080d18]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Mountain className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2
                id="surface-viewer-title"
                className="font-display text-sm sm:text-base font-semibold text-white truncate"
              >
                Exoplanet Surface Viewer
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {system.name} · {activePlanet.name} · {heightmap.archetypeLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Planet Selector */}
            <label className="sr-only" htmlFor="surface-planet-select">
              Select planet to inspect surface topography
            </label>
            <select
              id="surface-planet-select"
              value={`${system.id}::${activePlanet.id}`}
              onChange={handlePlanetDropdownChange}
              className="h-8 px-2.5 rounded-lg border border-slate-700/90 bg-slate-900 text-xs text-slate-100 focus:outline-none focus:border-cyan-400/70 cursor-pointer max-w-[185px]"
            >
              {systems.map((sys) => (
                <optgroup key={sys.id} label={sys.name}>
                  {sys.planets.map((p) => (
                    <option key={p.id} value={`${sys.id}::${p.id}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {/* Geometry Mode Segmented Switch */}
            <div
              role="group"
              aria-label="Topography geometry projection"
              className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5"
            >
              <button
                type="button"
                aria-pressed={geometryMode === 'terrain-block'}
                onClick={() => setGeometryMode('terrain-block')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  geometryMode === 'terrain-block'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Relief Block</span>
              </button>
              <button
                type="button"
                aria-pressed={geometryMode === 'globe'}
                onClick={() => setGeometryMode('globe')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  geometryMode === 'globe'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>3D Globe</span>
              </button>
              <button
                type="button"
                aria-pressed={geometryMode === 'nasa-scan'}
                onClick={() => setGeometryMode('nasa-scan')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  geometryMode === 'nasa-scan'
                    ? 'bg-teal-500/20 text-teal-200 border border-teal-400/45'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>NASA 3D Scans</span>
              </button>
            </div>

            {/* New Survey Sector */}
            {geometryMode !== 'nasa-scan' && (
              <button
                type="button"
                onClick={() => setSeedOffset((s) => s + 1)}
                title="Generate procedural heightmap for a new planetary survey quadrangle"
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">New Sector</span>
              </button>
            )}

            {/* Reset Camera View */}
            <button
              type="button"
              onClick={() => resetCameraForMode(geometryMode)}
              title="Reset 3D terrain camera orientation"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Reset</span>
            </button>

            {/* Close */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Exoplanet Surface Viewer"
              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Workspace: 3D Terrain Viewport + Controls Sidebar */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* 3D Terrain Viewport */}
          <div className="relative flex-1 min-h-[340px] sm:min-h-[460px] lg:min-h-[540px] bg-[#050811] overflow-hidden">
            {/* Dedicated Empty Mount Container for WebGL Canvas */}
            <div
              ref={canvasMountRef}
              className="w-full h-full cursor-grab active:cursor-grabbing"
              aria-label={`Interactive 3D procedural heightmap terrain of ${activePlanet.name}`}
            />

            {webglError && (
              <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#050811] text-center">
                <p className="text-sm text-rose-300 max-w-md">{webglError}</p>
              </div>
            )}

            {geometryMode === 'nasa-scan' && nasaScanLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#050811]/75 text-center px-6">
                <Loader2 className="w-6 h-6 text-teal-300 animate-spin" />
                <div className="text-xs font-medium text-slate-100">
                  Streaming NASA Orbital Elevation Mesh ({activeNasaScan.approxSizeMB.toFixed(1)} MB)
                </div>
                <div className="text-[11px] text-slate-400">
                  {activeNasaScan.name} · {activeNasaScan.instrument}
                </div>
              </div>
            )}

            {geometryMode === 'nasa-scan' && nasaScanError && !nasaScanLoading && (
              <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#050811]/85 text-center">
                <p className="text-xs text-rose-300 max-w-md">{nasaScanError}</p>
              </div>
            )}

            {/* Top-left coordinate & interaction metadata */}
            <div className="pointer-events-none absolute top-3 left-3 max-w-[78%] px-2.5 py-1.5 rounded-md border border-slate-800/90 bg-[#060912]/90">
              {geometryMode === 'nasa-scan' ? (
                <>
                  <div className="text-[11px] font-mono-tabular text-slate-200 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-teal-300 font-medium">
                      NASA 3D STL Scan
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      |
                    </span>
                    <span>{activeNasaScan.name}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {activeNasaScan.instrument} · {activeNasaScan.coordinatesLabel}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[11px] font-mono-tabular text-slate-200 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-cyan-300 font-medium">
                      Sector #{seedOffset + 1}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      |
                    </span>
                    <span>
                      Center {formatLatLon(heightmap.centerLatDeg, heightmap.centerLonDeg)}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      |
                    </span>
                    <span>
                      {geometryMode === 'terrain-block'
                        ? `${Math.round(heightmap.regionSpanKm).toLocaleString()} × ${Math.round(heightmap.regionSpanKm).toLocaleString()} km`
                        : `Global Relief · R = ${Math.round(planetRadiusKm).toLocaleString()} km`}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Drag to rotate · Scroll to zoom · Right-drag to pan · Hover surface to probe elevation
                  </div>
                </>
              )}
            </div>

            {/* Top-right Auto-Orbit Button */}
            <div className="absolute top-3 right-3">
              <button
                type="button"
                aria-pressed={autoOrbit}
                onClick={() => setAutoOrbit((a) => !a)}
                title="Toggle slow turntable rotation"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  autoOrbit
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                    : 'border-slate-800/90 bg-[#060912]/90 text-slate-300 hover:text-white hover:border-slate-700'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Auto-Orbit</span>
              </button>
            </div>

            {/* Bottom-left Live Terrain Probe Readout */}
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-[560px] px-3 py-2 rounded-md border border-slate-800/90 bg-[#060912]/92">
              {geometryMode === 'nasa-scan' ? (
                <div className="text-[11px] text-slate-200 leading-relaxed">
                  <span className="text-teal-300 font-medium">{activeNasaScan.bodyName}: </span>
                  {activeNasaScan.summary}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Compass className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="font-medium text-white truncate">
                      {readoutLabel}
                    </span>
                    <span className="text-slate-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-cyan-300 truncate">{readoutUnit}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono-tabular text-slate-200 shrink-0">
                    <span>{formatLatLon(readoutLat, readoutLon)}</span>
                    <span className="text-emerald-300 font-medium">
                      {formatSignedKm(readoutElevKm)}
                    </span>
                    <span className="text-amber-300">
                      {readoutSlopeDeg.toFixed(1)}° slope
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Geophysical Controls & Telemetry Sidebar */}
          <aside className="w-full lg:w-[320px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800 bg-[#080d18] overflow-y-auto orrery-scroll p-4 space-y-4">
            {/* NASA 3D Orbital Terrain Scans Selector */}
            {geometryMode === 'nasa-scan' && (
              <section className="space-y-2 pb-3.5 border-b border-slate-800/80">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-teal-300">
                    NASA 3D Elevation Scans
                  </h3>
                  <span className="text-[10px] font-mono-tabular text-slate-500">
                    4 Real STL Meshes
                  </span>
                </div>
                <div className="space-y-1.5">
                  {NASA_TERRAIN_SCAN_MODELS.map((scan) => {
                    const active = scan.id === activeNasaScan.id;
                    return (
                      <button
                        key={scan.id}
                        type="button"
                        onClick={() => setSelectedNasaScanId(scan.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'border-teal-400/60 bg-teal-500/14'
                            : 'border-slate-800/90 bg-[#0b1120] hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-white truncate">
                            {scan.name}
                          </span>
                          <span className="text-[10px] font-mono-tabular text-teal-300 shrink-0">
                            {scan.approxSizeMB.toFixed(1)} MB
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {scan.instrument}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Shading Mode + Color Scale Legend */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Surface Shading
                </h3>
                <span className="text-[11px] text-slate-500 font-mono-tabular">
                  {geometryMode === 'nasa-scan' ? 'NASA STL Mesh' : `${heightmap.gridSize}² DEM`}
                </span>
              </div>

              <div
                role="group"
                aria-label="Surface shading colormap"
                className="grid grid-cols-3 gap-1"
              >
                {(
                  [
                    { id: 'true-color', label: 'True Color' },
                    { id: 'hypsometric', label: 'Hypsometric' },
                    { id: 'slope', label: 'Slope °' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={colorMode === item.id}
                    onClick={() => setColorMode(item.id)}
                    className={`px-2 py-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      colorMode === item.id
                        ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                        : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Scale Legend Bar */}
              <div className="space-y-1 pt-0.5">
                <div
                  className="h-2 w-full rounded-sm border border-slate-800"
                  style={{ background: scaleGradient }}
                />
                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400">
                  {colorMode === 'slope' ? (
                    <>
                      <span>0° Flat</span>
                      <span>19° Scarp</span>
                      <span>38°+ Cliff</span>
                    </>
                  ) : (
                    <>
                      <span>{formatSignedKm(heightmap.minElevationKm)}</span>
                      <span>{heightmap.datumLabel}</span>
                      <span>{formatSignedKm(heightmap.maxElevationKm)}</span>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Terrain Relief & Solar Lighting Sliders */}
            <section className="space-y-3 border-t border-slate-800/80 pt-3.5">
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Relief & Terminator Lighting
              </h3>

              {/* Vertical Exaggeration */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="surface-exag-slider" className="text-slate-300">
                    Vertical Exaggeration
                  </label>
                  <span className="font-mono-tabular text-cyan-300">
                    {exaggeration.toFixed(1)}×
                  </span>
                </div>
                <input
                  id="surface-exag-slider"
                  type="range"
                  min={1.0}
                  max={5.5}
                  step={0.1}
                  value={exaggeration}
                  onChange={(e) => setExaggeration(Number(e.target.value))}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
              </div>

              {/* Sun Elevation */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="surface-sun-elev-slider"
                    className="inline-flex items-center gap-1.5 text-slate-300"
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>Solar Elevation</span>
                  </label>
                  <span className="font-mono-tabular text-amber-300">
                    {sunElevationDeg}°
                  </span>
                </div>
                <input
                  id="surface-sun-elev-slider"
                  type="range"
                  min={8}
                  max={78}
                  step={1}
                  value={sunElevationDeg}
                  onChange={(e) => setSunElevationDeg(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              {/* Sun Azimuth */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="surface-sun-azim-slider" className="text-slate-300">
                    Solar Azimuth
                  </label>
                  <span className="font-mono-tabular text-slate-300">
                    {sunAzimuthDeg}°
                  </span>
                </div>
                <input
                  id="surface-sun-azim-slider"
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  value={sunAzimuthDeg}
                  onChange={(e) => setSunAzimuthDeg(Number(e.target.value))}
                  className="w-full accent-slate-400 cursor-pointer"
                />
              </div>

              {/* Mesh Overlays */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  aria-pressed={showContours}
                  onClick={() => setShowContours((c) => !c)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                    showContours
                      ? 'border-cyan-400/55 bg-cyan-500/18 text-cyan-100'
                      : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Contours</span>
                </button>
                <button
                  type="button"
                  aria-pressed={showWireframe}
                  onClick={() => setShowWireframe((w) => !w)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                    showWireframe
                      ? 'border-cyan-400/55 bg-cyan-500/18 text-cyan-100'
                      : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Grid3x3 className="w-3.5 h-3.5" />
                  <span>Wireframe</span>
                </button>
              </div>
            </section>

            {/* Geophysical Topography Metrics */}
            <section className="space-y-2 border-t border-slate-800/80 pt-3.5">
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Topographic Telemetry
              </h3>
              <div className="grid grid-cols-2 gap-px bg-slate-800/80 border border-slate-800 rounded-md overflow-hidden">
                <div className="bg-[#0b1120] p-2.5">
                  <div className="text-[10px] text-slate-400">Total Relief</div>
                  <div className="text-xs font-mono-tabular font-semibold text-white mt-0.5">
                    {heightmap.reliefKm.toFixed(2)} km
                  </div>
                </div>
                <div className="bg-[#0b1120] p-2.5">
                  <div className="text-[10px] text-slate-400">Surface Gravity</div>
                  <div className="text-xs font-mono-tabular font-semibold text-white mt-0.5">
                    {surfaceGravityG.toFixed(2)} g
                  </div>
                </div>
                <div className="bg-[#0b1120] p-2.5">
                  <div className="text-[10px] text-slate-400">Max / Mean Slope</div>
                  <div className="text-xs font-mono-tabular font-semibold text-amber-300 mt-0.5">
                    {heightmap.maxSlopeDeg.toFixed(1)}° / {heightmap.meanSlopeDeg.toFixed(1)}°
                  </div>
                </div>
                <div className="bg-[#0b1120] p-2.5">
                  <div className="text-[10px] text-slate-400">
                    {heightmap.datumNorm !== null
                      ? `${heightmap.datumLabel} Cover`
                      : 'Mean Elevation'}
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-cyan-300 mt-0.5">
                    {heightmap.datumNorm !== null
                      ? `${heightmap.datumCoveragePct.toFixed(1)}%`
                      : formatSignedKm(heightmap.meanElevationKm)}
                  </div>
                </div>
              </div>
            </section>

            {/* Hypsometric Distribution Histogram */}
            <section className="space-y-1.5 border-t border-slate-800/80 pt-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Hypsometric Distribution
                </h3>
                <span className="text-[10px] font-mono-tabular text-slate-500">
                  Basin → Peak
                </span>
              </div>
              <div className="p-2 rounded-md border border-slate-800 bg-[#0b1120]">
                <svg
                  viewBox="0 0 160 44"
                  className="w-full h-11 overflow-visible"
                  role="img"
                  aria-label="Hypsometric elevation distribution histogram"
                >
                  {heightmap.hypsometricBins.map((val, idx) => {
                    const barH = Math.max(2, Math.round(val * 38));
                    const x = idx * 10 + 1;
                    const normPos = (idx + 0.5) / heightmap.hypsometricBins.length;
                    const belowDatum =
                      heightmap.datumNorm !== null && normPos <= heightmap.datumNorm;
                    return (
                      <rect
                        key={idx}
                        x={x}
                        y={42 - barH}
                        width={7.5}
                        height={barH}
                        rx={1}
                        fill={
                          belowDatum
                            ? heightmap.archetype === 'volcanic-lava'
                              ? '#f97316'
                              : '#0ea5e9'
                            : '#38bdf8'
                        }
                        fillOpacity={belowDatum ? 0.6 : 0.85}
                      />
                    );
                  })}
                  {heightmap.datumNorm !== null && (
                    <line
                      x1={heightmap.datumNorm * 160}
                      y1={0}
                      x2={heightmap.datumNorm * 160}
                      y2={43}
                      stroke="#f8fafc"
                      strokeOpacity={0.55}
                      strokeDasharray="2 2"
                      strokeWidth={1}
                    />
                  )}
                </svg>
              </div>
            </section>

            {/* Survey Landmarks */}
            <section className="space-y-2 border-t border-slate-800/80 pt-3.5">
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Survey Landmarks
              </h3>
              <div className="space-y-1.5">
                {heightmap.landmarks.map((lm) => {
                  const isSelected = activeLandmark?.id === lm.id && !hoverProbe;
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => handleSelectLandmark(lm)}
                      className={`w-full text-left px-2.5 py-2 rounded-md border transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-cyan-400/60 bg-cyan-500/12'
                          : 'border-slate-800/90 bg-[#0b1120] hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white truncate">
                          <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                          <span className="truncate">{lm.name}</span>
                        </span>
                        <span className="text-[11px] font-mono-tabular text-emerald-300 shrink-0">
                          {formatSignedKm(lm.elevationKm)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 mt-0.5 font-mono-tabular">
                        <span className="truncate font-sans">{lm.classification}</span>
                        <span className="shrink-0">
                          {lm.slopeDeg.toFixed(1)}° · {formatLatLon(lm.latDeg, lm.lonDeg)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
};
