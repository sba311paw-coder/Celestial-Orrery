import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type StringTheoryPresetId =
  | 'brane-bulk'
  | 'calabi-yau'
  | 'open-closed'
  | 'm-theory-branes'
  | 'ads-cft';

export interface StringTheorySceneState {
  preset: StringTheoryPresetId;
  harmonicMode: number; // 1..6
  oscillationSpeed: number; // 0.2..2.5
  compactificationScale: number; // 0.4..1.8
  showCalabiYau: boolean;
  showClosedGravitons: boolean;
  showShadowBrane: boolean;
  showAdsCftShell: boolean;
  paused: boolean;
}

export interface StringTheoryPresetInfo {
  id: StringTheoryPresetId;
  label: string;
  shortNote: string;
  cameraPos: [number, number, number];
  targetPos: [number, number, number];
}

export const STRING_THEORY_PRESETS: StringTheoryPresetInfo[] = [
  {
    id: 'brane-bulk',
    label: '3-Brane & Bulk',
    shortNote:
      'Open Standard-Model strings stay pinned to our 3+1D brane while closed graviton loops drift through the higher-dimensional bulk.',
    cameraPos: [9.2, 5.4, 10.6],
    targetPos: [0, 0.8, 0],
  },
  {
    id: 'calabi-yau',
    label: 'Calabi–Yau 6D',
    shortNote:
      '3D cross-section of a 6D quintic Calabi–Yau manifold (z₁⁵ + z₂⁵ = 1). Its curled topology dictates allowed string vibration harmonics.',
    cameraPos: [0.6, 3.6, 5.2],
    targetPos: [0, 2.35, 0],
  },
  {
    id: 'open-closed',
    label: 'Open vs. Closed',
    shortNote:
      'Compare anchored open-string harmonics (gauge bosons & matter) with closed-loop spin-2 graviton excitations escaping off the sheet.',
    cameraPos: [5.4, 2.1, 6.2],
    targetPos: [0, 0.35, 0],
  },
  {
    id: 'm-theory-branes',
    label: '11D M-Theory',
    shortNote:
      'Two parallel 3-branes separated across the 11th bulk dimension, bridged only by closed graviton loops and bulk duality threads.',
    cameraPos: [10.8, 3.8, 8.8],
    targetPos: [0, 2.2, 0],
  },
  {
    id: 'ads-cft',
    label: 'AdS / CFT Shell',
    shortNote:
      'Holographic duality schematic: bulk gravitational string dynamics encoded mathematically on a lower-dimensional quantum boundary.',
    cameraPos: [13.5, 6.2, 13.5],
    targetPos: [0, 1.4, 0],
  },
];

// Reusable module-scope scratch objects to avoid per-frame allocations
const _scratchPos = new THREE.Vector3();
const _scratchTarget = new THREE.Vector3();
const _scratchMatrix = new THREE.Matrix4();
const _scratchQuat = new THREE.Quaternion();
const _scratchScale = new THREE.Vector3(1, 1, 1);

interface OpenStringRecord {
  line: THREE.Line;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  start: THREE.Vector3;
  end: THREE.Vector3;
  peakHeight: number;
  phaseOffset: number;
  twistAngle: number;
  segments: number;
}

interface ClosedGravitonRecord {
  line: THREE.Line;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  center: THREE.Vector3;
  baseY: number;
  radius: number;
  driftAmp: number;
  driftSpeed: number;
  phase: number;
  tiltX: number;
  tiltZ: number;
  segments: number;
}

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = dbg
    ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
    : String(gl.getParameter(gl.RENDERER) || '');
  return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rendererName);
}

/**
 * Generates a real mathematical 3D projection of a 6D quintic Calabi–Yau manifold
 * cross-section defined by z1^n + z2^n = 1 in C^2 (with n = 5).
 */
function buildCalabiYauGeometry(n = 5, uSteps = 12, vSteps = 12): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const alpha = 0.72; // projection phase mixing Im(z1) and Im(z2)
  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);
  const color = new THREE.Color();

  let vertexOffset = 0;

  for (let k1 = 0; k1 < n; k1++) {
    for (let k2 = 0; k2 < n; k2++) {
      const phase1 = (2 * Math.PI * k1) / n;
      const phase2 = (2 * Math.PI * k2) / n;

      for (let iu = 0; iu <= uSteps; iu++) {
        const x = -0.92 + (1.84 * iu) / uSteps; // Re(zeta)
        for (let iv = 0; iv <= vSteps; iv++) {
          const y = (Math.PI / 2) * (iv / vSteps); // Im(zeta)

          // cos(x + i y) = cos(x)cosh(y) - i sin(x)sinh(y)
          const cosRe = Math.cos(x) * Math.cosh(y);
          const cosIm = -Math.sin(x) * Math.sinh(y);
          const r1 = Math.hypot(cosRe, cosIm);
          const t1 = Math.atan2(cosIm, cosRe);
          const r1Pow = Math.pow(Math.max(r1, 1e-5), 2 / n);
          const a1 = (2 * t1) / n + phase1;
          const z1Re = r1Pow * Math.cos(a1);
          const z1Im = r1Pow * Math.sin(a1);

          // sin(x + i y) = sin(x)cosh(y) + i cos(x)sinh(y)
          const sinRe = Math.sin(x) * Math.cosh(y);
          const sinIm = Math.cos(x) * Math.sinh(y);
          const r2 = Math.hypot(sinRe, sinIm);
          const t2 = Math.atan2(sinIm, sinRe);
          const r2Pow = Math.pow(Math.max(r2, 1e-5), 2 / n);
          const a2 = (2 * t2) / n + phase2;
          const z2Re = r2Pow * Math.cos(a2);
          const z2Im = r2Pow * Math.sin(a2);

          // 3D projection of (Re z1, Re z2, cos(a)*Im z1 + sin(a)*Im z2)
          const px = z1Re * 0.85;
          const py = z2Re * 0.85;
          const pz = (cosA * z1Im + sinA * z2Im) * 0.85;

          positions.push(px, py, pz);

          // Smooth harmonic spectral color mapped to complex sheet phase
          const hue = (0.54 + 0.34 * ((k1 * n + k2) / (n * n)) + 0.08 * (iv / vSteps)) % 1;
          color.setHSL(hue, 0.78, 0.62);
          colors.push(color.r, color.g, color.b);
        }
      }

      const stride = vSteps + 1;
      for (let iu = 0; iu < uSteps; iu++) {
        for (let iv = 0; iv < vSteps; iv++) {
          const a = vertexOffset + iu * stride + iv;
          const b = vertexOffset + (iu + 1) * stride + iv;
          const c = vertexOffset + (iu + 1) * stride + (iv + 1);
          const d = vertexOffset + iu * stride + (iv + 1);
          indices.push(a, b, d, b, c, d);
        }
      }

      vertexOffset += (uSteps + 1) * (vSteps + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildBraneSheet(
  yPosition: number,
  primaryHex: number,
  gridHex: number,
  labelOpacity: number,
): THREE.Group {
  const group = new THREE.Group();
  group.position.y = yPosition;

  // Translucent spacetime brane membrane
  const sheetGeo = new THREE.PlaneGeometry(14, 14, 28, 28);
  sheetGeo.rotateX(-Math.PI / 2);
  const posAttr = sheetGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const r = Math.hypot(x, z);
    // Subtle gravitational curvature dip near center
    const dip = -0.32 * Math.exp(-(r * r) / 14);
    posAttr.setY(i, dip);
  }
  sheetGeo.computeVertexNormals();

  const sheetMat = new THREE.MeshPhysicalMaterial({
    color: primaryHex,
    emissive: primaryHex,
    emissiveIntensity: 0.14,
    roughness: 0.35,
    metalness: 0.18,
    transparent: true,
    opacity: labelOpacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const sheetMesh = new THREE.Mesh(sheetGeo, sheetMat);
  group.add(sheetMesh);

  // Subtle spacetime coordinate wireframe overlay
  const wireMat = new THREE.MeshBasicMaterial({
    color: gridHex,
    wireframe: true,
    transparent: true,
    opacity: 0.19,
    depthWrite: false,
  });
  const wireMesh = new THREE.Mesh(sheetGeo, wireMat);
  wireMesh.position.y = 0.008;
  group.add(wireMesh);

  // Outer perimeter ring framing the brane slice
  const rimGeo = new THREE.RingGeometry(6.85, 7.0, 96);
  rimGeo.rotateX(-Math.PI / 2);
  const rimMat = new THREE.MeshBasicMaterial({
    color: gridHex,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.y = 0.012;
  group.add(rim);

  return group;
}

export interface StringTheorySceneController {
  updateState: (next: StringTheorySceneState) => void;
  focusPreset: (presetId: StringTheoryPresetId) => void;
  resize: () => void;
  dispose: () => void;
}

export function createStringTheoryScene(
  container: HTMLElement,
  initialState: StringTheorySceneState,
): StringTheorySceneController {
  let state: StringTheorySceneState = { ...initialState };

  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 240);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  const gl = renderer.getContext();
  const isSoftwareGl = detectSoftwareGl(gl);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040711);
  scene.fog = new THREE.FogExp2(0x040711, 0.022);

  // Studio environment lighting via PMREMGenerator + RoomEnvironment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 140);
  const startPreset =
    STRING_THEORY_PRESETS.find((p) => p.id === state.preset) ??
    STRING_THEORY_PRESETS[0];
  camera.position.set(...startPreset.cameraPos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 2.6;
  controls.maxDistance = 30;
  controls.target.set(...startPreset.targetPos);
  controls.update();

  let transitioningCamera = false;
  const desiredCamPos = new THREE.Vector3(...startPreset.cameraPos);
  const desiredTarget = new THREE.Vector3(...startPreset.targetPos);

  const cancelTransition = () => {
    transitioningCamera = false;
  };
  controls.addEventListener('start', cancelTransition);

  // Three-point + rim lighting tailored for obsidian space & iridescent manifold
  scene.add(new THREE.HemisphereLight(0x88b8ff, 0x120c24, 0.65));
  const keyLight = new THREE.DirectionalLight(0xe6f2ff, 1.85);
  keyLight.position.set(10, 14, 9);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xa78bfa, 1.15);
  rimLight.position.set(-11, 6, -10);
  scene.add(rimLight);
  const warmAccent = new THREE.PointLight(0x38bdf8, 1.4, 24, 1.6);
  warmAccent.position.set(0, 2.5, 0);
  scene.add(warmAccent);

  // 1. Primary Observable 3-Brane Sheet
  const observableBrane = buildBraneSheet(0, 0x0c3452, 0x38bdf8, 0.18);
  scene.add(observableBrane);

  // Instanced quantum anchor nodes on the 3-brane
  const anchorGeo = new THREE.SphereGeometry(0.085, 14, 14);
  const anchorMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.9,
    roughness: 0.2,
    metalness: 0.4,
  });
  const anchorCount = 24;
  const anchorInstanced = new THREE.InstancedMesh(anchorGeo, anchorMat, anchorCount);
  scene.add(anchorInstanced);

  // 2. Open Strings pinned to the Observable 3-Brane
  const openStrings: OpenStringRecord[] = [];
  const openStringColors = [0x38bdf8, 0x67e8f9, 0x818cf8, 0xf472b6, 0x34d399, 0xfbbf24];
  const openSegments = 48;

  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + 0.15;
    const rStart = 1.6 + (i % 3) * 1.1;
    const rEnd = rStart + 1.45 + (i % 2) * 0.6;
    const spanAngle = angle + (i % 2 === 0 ? 0.55 : -0.48);

    const sx = Math.cos(angle) * rStart;
    const sz = Math.sin(angle) * rStart;
    const ex = Math.cos(spanAngle) * rEnd;
    const ez = Math.sin(spanAngle) * rEnd;

    const startY = -0.32 * Math.exp(-(sx * sx + sz * sz) / 14);
    const endY = -0.32 * Math.exp(-(ex * ex + ez * ez) / 14);

    // Populate instanced anchor endpoints (2 per string)
    _scratchPos.set(sx, startY + 0.03, sz);
    _scratchMatrix.compose(_scratchPos, _scratchQuat, _scratchScale);
    anchorInstanced.setMatrixAt(i * 2, _scratchMatrix);
    _scratchPos.set(ex, endY + 0.03, ez);
    _scratchMatrix.compose(_scratchPos, _scratchQuat, _scratchScale);
    anchorInstanced.setMatrixAt(i * 2 + 1, _scratchMatrix);

    const positions = new Float32Array((openSegments + 1) * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.LineBasicMaterial({
      color: openStringColors[i % openStringColors.length],
      transparent: true,
      opacity: 0.92,
    });
    const line = new THREE.Line(geometry, mat);
    scene.add(line);

    openStrings.push({
      line,
      geometry,
      positions,
      start: new THREE.Vector3(sx, startY, sz),
      end: new THREE.Vector3(ex, endY, ez),
      peakHeight: 0.65 + (i % 4) * 0.32,
      phaseOffset: i * 0.75,
      twistAngle: (i % 2 === 0 ? 1 : -1) * 0.45,
      segments: openSegments,
    });
  }
  anchorInstanced.instanceMatrix.needsUpdate = true;

  // 3. Closed Graviton String Loops drifting in the Higher-Dimensional Bulk
  const gravitonGroup = new THREE.Group();
  scene.add(gravitonGroup);
  const closedGravitons: ClosedGravitonRecord[] = [];
  const loopSegments = 64;

  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2 + 0.4;
    const radial = 2.4 + (i % 3) * 1.35;
    const baseY = 1.15 + (i % 4) * 0.72;
    const positions = new Float32Array((loopSegments + 1) * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.LineBasicMaterial({
      color: i % 2 === 0 ? 0xc084fc : 0xf59e0b,
      transparent: true,
      opacity: 0.88,
    });
    const line = new THREE.Line(geometry, mat);
    gravitonGroup.add(line);

    closedGravitons.push({
      line,
      geometry,
      positions,
      center: new THREE.Vector3(Math.cos(theta) * radial, baseY, Math.sin(theta) * radial),
      baseY,
      radius: 0.44 + (i % 3) * 0.14,
      driftAmp: 0.55 + (i % 2) * 0.35,
      driftSpeed: 0.55 + (i % 3) * 0.18,
      phase: i * 1.1,
      tiltX: 0.35 + (i % 3) * 0.22,
      tiltZ: -0.25 + (i % 2) * 0.5,
      segments: loopSegments,
    });
  }

  // 4. Compactified 6D Calabi–Yau Quintic Projection Manifold
  const calabiGroup = new THREE.Group();
  calabiGroup.position.set(0, 2.35, 0);
  scene.add(calabiGroup);

  const calabiGeo = buildCalabiYauGeometry(5, isSoftwareGl ? 8 : 12, isSoftwareGl ? 8 : 12);
  const calabiMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.32,
    clearcoat: 0.75,
    clearcoatRoughness: 0.18,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  });
  const calabiMesh = new THREE.Mesh(calabiGeo, calabiMat);
  calabiGroup.add(calabiMesh);

  const calabiWireMat = new THREE.MeshBasicMaterial({
    color: 0xe9d5ff,
    wireframe: true,
    transparent: true,
    opacity: 0.16,
  });
  const calabiWire = new THREE.Mesh(calabiGeo, calabiWireMat);
  calabiWire.scale.setScalar(1.005);
  calabiGroup.add(calabiWire);

  // Calabi–Yau projection tether down to a point on the 3-brane
  const tetherGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -0.32, 0),
    new THREE.Vector3(0, 1.35, 0),
  ]);
  const tetherMat = new THREE.LineDashedMaterial({
    color: 0xa78bfa,
    dashSize: 0.14,
    gapSize: 0.1,
    transparent: true,
    opacity: 0.55,
  });
  const calabiTether = new THREE.Line(tetherGeo, tetherMat);
  calabiTether.computeLineDistances();
  scene.add(calabiTether);

  // 5. Parallel 11D M-Theory Shadow 3-Brane + Bulk Duality Filaments
  const shadowBraneGroup = new THREE.Group();
  const shadowSheet = buildBraneSheet(4.85, 0x3b1764, 0xc084fc, 0.14);
  shadowBraneGroup.add(shadowSheet);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rad = 4.2;
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    const bridgeGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x, 0, z),
      new THREE.Vector3(x, 4.85, z),
    ]);
    const bridgeMat = new THREE.LineBasicMaterial({
      color: 0x818cf8,
      transparent: true,
      opacity: 0.24,
    });
    shadowBraneGroup.add(new THREE.Line(bridgeGeo, bridgeMat));
  }
  scene.add(shadowBraneGroup);

  // 6. Toggleable AdS/CFT Holographic Boundary Shell
  const adsGroup = new THREE.Group();
  adsGroup.position.set(0, 1.9, 0);
  const adsGeo = new THREE.IcosahedronGeometry(8.8, 3);
  const adsWireMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    wireframe: true,
    transparent: true,
    opacity: 0.14,
  });
  const adsShell = new THREE.Mesh(adsGeo, adsWireMat);
  adsGroup.add(adsShell);
  scene.add(adsGroup);

  // 7. Ambient Quantum Bulk Dust Field
  const dustCount = isSoftwareGl ? 240 : 520;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = 4.5 + Math.random() * 14;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    dustPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    dustPositions[i * 3 + 1] = r * Math.cos(phi) + 1.8;
    dustPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0x93c5fd,
    size: 0.06,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  const applyVisibilityAndScale = () => {
    calabiGroup.visible = state.showCalabiYau;
    calabiTether.visible = state.showCalabiYau;
    calabiGroup.scale.setScalar(state.compactificationScale);
    gravitonGroup.visible = state.showClosedGravitons;
    shadowBraneGroup.visible = state.showShadowBrane;
    adsGroup.visible = state.showAdsCftShell;
  };
  applyVisibilityAndScale();

  // Dynamic animation update (zero allocations per frame)
  let simTime = 0;
  let lastTimestamp = performance.now();
  let disposed = false;
  let rafId = 0;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const updateOpenStrings = (t: number, mode: number) => {
    const freq = 2.6 + mode * 0.65;
    for (let s = 0; s < openStrings.length; s++) {
      const rec = openStrings[s];
      const { start, end, positions, segments, peakHeight, phaseOffset, twistAngle } = rec;
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const len = Math.max(Math.hypot(dx, dz), 0.001);
      const perpX = -dz / len;
      const perpZ = dx / len;

      for (let i = 0; i <= segments; i++) {
        const u = i / segments;
        const baseX = start.x + dx * u;
        const baseY = start.y + (end.y - start.y) * u;
        const baseZ = start.z + dz * u;

        const arch = Math.sin(Math.PI * u) * peakHeight;
        // Standing wave harmonic vibration pinned at u = 0 and u = 1
        const harmonic =
          Math.sin(mode * Math.PI * u) *
          Math.cos(t * freq + phaseOffset) *
          (0.16 + 0.03 * mode);
        const lateral =
          Math.sin(Math.PI * u) *
          Math.sin(mode * Math.PI * u + t * (freq * 0.85) + phaseOffset) *
          0.14 *
          Math.cos(twistAngle);

        const idx = i * 3;
        positions[idx] = baseX + perpX * lateral;
        positions[idx + 1] = baseY + arch + harmonic;
        positions[idx + 2] = baseZ + perpZ * lateral;
      }
      (rec.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  };

  const updateClosedGravitons = (t: number, mode: number) => {
    if (!state.showClosedGravitons) return;
    const harmonicN = Math.max(2, mode + 1);
    for (let g = 0; g < closedGravitons.length; g++) {
      const rec = closedGravitons[g];
      const { center, baseY, radius, driftAmp, driftSpeed, phase, tiltX, tiltZ, segments, positions } =
        rec;
      const cy = baseY + Math.sin(t * driftSpeed + phase) * driftAmp;
      const cosTX = Math.cos(tiltX + t * 0.25);
      const sinTX = Math.sin(tiltX + t * 0.25);
      const cosTZ = Math.cos(tiltZ + t * 0.18);
      const sinTZ = Math.sin(tiltZ + t * 0.18);

      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const ripple =
          radius +
          Math.sin(harmonicN * a - t * 3.1 + phase) * 0.085 +
          Math.cos((harmonicN + 1) * a + t * 2.2) * 0.035;
        const lx = Math.cos(a) * ripple;
        const ly = Math.sin(harmonicN * a + t * 2.5 + phase) * 0.08;
        const lz = Math.sin(a) * ripple;

        // Rotate by tiltX then tiltZ
        const y1 = ly * cosTX - lz * sinTX;
        const z1 = ly * sinTX + lz * cosTX;
        const x2 = lx * cosTZ - y1 * sinTZ;
        const y2 = lx * sinTZ + y1 * cosTZ;

        const idx = i * 3;
        positions[idx] = center.x + x2;
        positions[idx + 1] = cy + y2;
        positions[idx + 2] = center.z + z1;
      }
      (rec.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  };

  const afterDraw = (nextTick: () => void) => {
    if (disposed) return;
    if (!isSoftwareGl) {
      rafId = requestAnimationFrame(nextTick);
      return;
    }
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        gl.flush();
        const poll = () => {
          if (disposed) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
            gl.deleteSync(sync);
            timeoutId = setTimeout(nextTick, 80);
          } else {
            timeoutId = setTimeout(poll, 16);
          }
        };
        timeoutId = setTimeout(poll, 16);
        return;
      }
    }
    timeoutId = setTimeout(nextTick, 90);
  };

  const tick = () => {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min((now - lastTimestamp) / 1000, 0.1);
    lastTimestamp = now;

    if (!state.paused) {
      simTime += dt * state.oscillationSpeed;
      calabiGroup.rotation.y += dt * 0.28 * state.oscillationSpeed;
      calabiGroup.rotation.x = Math.sin(simTime * 0.45) * 0.24;
      adsGroup.rotation.y -= dt * 0.08 * state.oscillationSpeed;
      dustPoints.rotation.y += dt * 0.025;
    }

    updateOpenStrings(simTime, state.harmonicMode);
    updateClosedGravitons(simTime, state.harmonicMode);

    if (transitioningCamera) {
      const lambda = 4.8;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, lambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, lambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, lambda, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.x, lambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.y, lambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.z, lambda, dt);

      _scratchPos.copy(camera.position).sub(desiredCamPos);
      _scratchTarget.copy(controls.target).sub(desiredTarget);
      if (_scratchPos.lengthSq() < 0.002 && _scratchTarget.lengthSq() < 0.002) {
        camera.position.copy(desiredCamPos);
        controls.target.copy(desiredTarget);
        transitioningCamera = false;
      }
    }

    controls.update();
    renderer.render(scene, camera);
    afterDraw(tick);
  };

  // Initial pose render & loop kickoff
  updateOpenStrings(0, state.harmonicMode);
  updateClosedGravitons(0, state.harmonicMode);
  tick();

  return {
    updateState(next: StringTheorySceneState) {
      const presetChanged = next.preset !== state.preset;
      state = { ...next };
      applyVisibilityAndScale();
      if (presetChanged) {
        const preset = STRING_THEORY_PRESETS.find((p) => p.id === next.preset);
        if (preset) {
          desiredCamPos.set(...preset.cameraPos);
          desiredTarget.set(...preset.targetPos);
          transitioningCamera = true;
        }
      }
    },
    focusPreset(presetId: StringTheoryPresetId) {
      const preset = STRING_THEORY_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      state = { ...state, preset: presetId };
      desiredCamPos.set(...preset.cameraPos);
      desiredTarget.set(...preset.targetPos);
      transitioningCamera = true;
    },
    resize() {
      if (disposed) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 240);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (timeoutId !== null) clearTimeout(timeoutId);
      controls.removeEventListener('start', cancelTransition);
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();

      scene.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh ||
          obj instanceof THREE.Line ||
          obj instanceof THREE.Points
        ) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });

      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
