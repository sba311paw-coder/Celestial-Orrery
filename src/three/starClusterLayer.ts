import * as THREE from 'three';
import {
  buildStarClusterLinks,
  CLUSTER_DISTANCE_RINGS_LY,
  CLUSTER_SHELL_MAX_RADIUS,
  CLUSTER_SHELL_MIN_RADIUS,
  computeStarRelativeLayout,
  mapDistanceLyToSceneRadius,
  StarClusterNode,
} from '../data/starClusterCatalog';
import { computeSpectralStarGlowPalette } from '../data/starGlow';

export interface StarClusterFrameUpdate {
  elapsed: number;
  camera: THREE.Camera;
  selectedStarId: string | null;
  visibleStarIds: Set<string> | null;
  showNetworkLines: boolean;
  showDropStems: boolean;
  showDistanceRings: boolean;
  opacity: number;
  starGlowIntensity?: number;
}

export interface BuiltStarClusterLayer {
  root: THREE.Group;
  getNodes: () => StarClusterNode[];
  getNodeById: (id: string) => StarClusterNode | undefined;
  setOriginSystem: (systemId: string) => void;
  update: (params: StarClusterFrameUpdate) => void;
  dispose: () => void;
}

// Deterministic LCG PRNG for reproducible background star cluster dust
function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Pre-allocated scratch helpers (zero GC inside render loop)
const _colorScratch = new THREE.Color();
const _targetPosScratch = new THREE.Vector3();

function buildDistanceRingsGroup(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'star-cluster-distance-rings';

  // Calibrated light-year concentric ecliptic rings (10, 25, 50, 100 ly)
  const segments = 144;
  for (let rIdx = 0; rIdx < CLUSTER_DISTANCE_RINGS_LY.length; rIdx++) {
    const distLy = CLUSTER_DISTANCE_RINGS_LY[rIdx];
    const radius = mapDistanceLyToSceneRadius(distLy);
    const verts = new Float32Array((segments + 1) * 3);
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      verts[i * 3] = Math.cos(a) * radius;
      verts[i * 3 + 1] = 0;
      verts[i * 3 + 2] = Math.sin(a) * radius;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: rIdx === 0 ? 0x38bdf8 : 0x64748b,
      transparent: true,
      opacity: rIdx === 0 ? 0.24 : 0.14,
      depthWrite: false,
      fog: false,
    });
    const ring = new THREE.LineLoop(geo, mat);
    ring.userData.baseOpacity = rIdx === 0 ? 0.24 : 0.14;
    ring.renderOrder = -4;
    group.add(ring);
  }

  // Subtle 30-degree navigational bearing spokes across the distance shell
  const spokeCoords: number[] = [];
  const rInner = CLUSTER_SHELL_MIN_RADIUS * 0.92;
  const rOuter = mapDistanceLyToSceneRadius(100);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    spokeCoords.push(ca * rInner, 0, sa * rInner, ca * rOuter, 0, sa * rOuter);
  }
  const spokeGeo = new THREE.BufferGeometry();
  spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(spokeCoords, 3));
  const spokeMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
    fog: false,
  });
  const spokes = new THREE.LineSegments(spokeGeo, spokeMat);
  spokes.userData.baseOpacity = 0.11;
  spokes.renderOrder = -4;
  group.add(spokes);

  // Subtle tilted Galactic Equator reference circle (60.2 deg inclination to ecliptic)
  const galVerts = new Float32Array((segments + 1) * 3);
  const galRadius = CLUSTER_SHELL_MAX_RADIUS * 0.98;
  const galTilt = (60.19 * Math.PI) / 180;
  const galNode = (282.25 * Math.PI) / 180;
  const cosT = Math.cos(galTilt);
  const sinT = Math.sin(galTilt);
  const cosN = Math.cos(galNode);
  const sinN = Math.sin(galNode);

  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const gx = Math.cos(a) * galRadius;
    const gz = Math.sin(a) * galRadius;
    // Tilt around X, then rotate by ascending node around Y
    const ty = gz * sinT;
    const tz = gz * cosT;
    const fx = gx * cosN - tz * sinN;
    const fz = gx * sinN + tz * cosN;
    galVerts[i * 3] = fx;
    galVerts[i * 3 + 1] = ty;
    galVerts[i * 3 + 2] = fz;
  }
  const galGeo = new THREE.BufferGeometry();
  galGeo.setAttribute('position', new THREE.BufferAttribute(galVerts, 3));
  const galMat = new THREE.LineBasicMaterial({
    color: 0x818cf8,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    fog: false,
  });
  const galRing = new THREE.LineLoop(galGeo, galMat);
  galRing.userData.baseOpacity = 0.16;
  galRing.renderOrder = -4;
  group.add(galRing);

  return group;
}

function buildDeepClusterField(): { points: THREE.Points; material: THREE.ShaderMaterial } {
  const rng = createSeededRng(20261129);
  const count = 780;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const palette = [
    new THREE.Color('#bfdbfe'), // B/A blue-white
    new THREE.Color('#e0f2fe'), // A/F cool white
    new THREE.Color('#fef3c7'), // G warm white
    new THREE.Color('#fed7aa'), // K soft orange
    new THREE.Color('#fca5a5'), // M faint red dwarf
  ];

  // Tilt matrix for galactic plane concentration (~45% of faint cluster dust near galactic plane)
  const galTilt = (60.19 * Math.PI) / 180;
  const galNode = (282.25 * Math.PI) / 180;
  const cosT = Math.cos(galTilt);
  const sinT = Math.sin(galTilt);
  const cosN = Math.cos(galNode);
  const sinN = Math.sin(galNode);

  for (let i = 0; i < count; i++) {
    const r =
      CLUSTER_SHELL_MIN_RADIUS +
      18 +
      Math.pow(rng(), 0.7) * (CLUSTER_SHELL_MAX_RADIUS - CLUSTER_SHELL_MIN_RADIUS + 26);

    let x: number;
    let y: number;
    let z: number;

    if (i < count * 0.48) {
      // Concentrated along the inclined Galactic Band
      const lon = rng() * Math.PI * 2;
      const lat = (rng() + rng() - 1) * 0.24; // Gaussian-like band around galactic equator
      const cosLat = Math.cos(lat);
      const gx = r * cosLat * Math.cos(lon);
      const gy = r * Math.sin(lat);
      const gz = r * cosLat * Math.sin(lon);
      const ty = gy * cosT + gz * sinT;
      const tz = -gy * sinT + gz * cosT;
      x = gx * cosN - tz * sinN;
      y = ty;
      z = gx * sinN + tz * cosN;
    } else {
      // Isotropic 3D local neighborhood shell
      const u = rng() * 2 - 1;
      const phi = rng() * Math.PI * 2;
      const sinTheta = Math.sqrt(Math.max(0, 1 - u * u));
      x = r * sinTheta * Math.cos(phi);
      y = r * u;
      z = r * sinTheta * Math.sin(phi);
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const c = palette[Math.floor(rng() * palette.length)];
    const lum = 0.45 + rng() * 0.55;
    colors[i * 3] = c.r * lum;
    colors[i * 3 + 1] = c.g * lum;
    colors[i * 3 + 2] = c.b * lum;
    sizes[i] = 1.6 + Math.pow(rng(), 2.2) * 3.1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2) },
      uOpacity: { value: 0 },
      uGlowIntensity: { value: 1.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 color;
      varying vec3 vColor;
      uniform float uPixelRatio;
      uniform float uGlowIntensity;
      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float glowSizeBoost = mix(0.75, 1.38, clamp(uGlowIntensity / 2.5, 0.0, 1.0));
        gl_PointSize = clamp(aSize * glowSizeBoost * uPixelRatio * (260.0 / max(80.0, -mvPosition.z)), 1.5, 12.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      uniform float uOpacity;
      uniform float uGlowIntensity;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float core = smoothstep(0.28, 0.0, d);
        float halo = pow(clamp(1.0 - d * 2.0, 0.0, 1.0), 2.4) * (0.55 * uGlowIntensity);
        float alpha = clamp(core + halo, 0.0, 1.0) * 0.65 * uOpacity;
        gl_FragColor = vec4(vColor * (0.85 + 0.35 * uGlowIntensity), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const points = new THREE.Points(geo, material);
  points.name = 'star-cluster-deep-field';
  points.frustumCulled = false;
  points.renderOrder = -3;
  return { points, material };
}

export function buildStarClusterLayer(initialOriginSystemId: string): BuiltStarClusterLayer {
  const root = new THREE.Group();
  root.name = 'star-cluster-navigational-layer';
  root.visible = false;

  // 1. Distance rings + bearing spokes + galactic plane arc
  const distanceRingsGroup = buildDistanceRingsGroup();
  root.add(distanceRingsGroup);

  // 2. Faint deep neighboring cluster dust field
  const deepField = buildDeepClusterField();
  root.add(deepField.points);

  // 3. Catalogued Neighboring Stars (interactive shader points)
  let nodes: StarClusterNode[] = [];
  let nodeById = new Map<string, StarClusterNode>();
  let currentOriginSystemId = '';

  const maxStars = 64;
  const starPositions = new Float32Array(maxStars * 3);
  const starColors = new Float32Array(maxStars * 3);
  const starGlowColors = new Float32Array(maxStars * 3);
  const starSizes = new Float32Array(maxStars);
  const starEmphases = new Float32Array(maxStars); // 0 = dimmed, 1 = normal, 1.5 = simulated system, 2.2 = selected target
  const starVis = new Float32Array(maxStars);

  const catalogGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(starPositions, 3);
  const colAttr = new THREE.BufferAttribute(starColors, 3);
  const glowColAttr = new THREE.BufferAttribute(starGlowColors, 3);
  const sizeAttr = new THREE.BufferAttribute(starSizes, 1);
  const emphAttr = new THREE.BufferAttribute(starEmphases, 1);
  const visAttr = new THREE.BufferAttribute(starVis, 1);

  catalogGeo.setAttribute('position', posAttr);
  catalogGeo.setAttribute('color', colAttr);
  catalogGeo.setAttribute('aGlowColor', glowColAttr);
  catalogGeo.setAttribute('aSize', sizeAttr);
  catalogGeo.setAttribute('aEmphasis', emphAttr);
  catalogGeo.setAttribute('aVisible', visAttr);

  const catalogMat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2) },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uGlowIntensity: { value: 1.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aEmphasis;
      attribute float aVisible;
      attribute vec3 color;
      attribute vec3 aGlowColor;
      varying vec3 vColor;
      varying vec3 vGlowColor;
      varying float vEmphasis;
      varying float vVisible;
      uniform float uPixelRatio;
      uniform float uTime;
      uniform float uGlowIntensity;
      void main() {
        vColor = color;
        vGlowColor = aGlowColor;
        vEmphasis = aEmphasis;
        vVisible = aVisible;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float pulse = aEmphasis > 1.8 ? (1.0 + 0.12 * sin(uTime * 3.4)) : 1.0;
        float glowScale = mix(0.76, 1.55, clamp(uGlowIntensity / 2.5, 0.0, 1.0));
        float distScale = 270.0 / max(75.0, -mvPosition.z);
        gl_PointSize = clamp(aSize * glowScale * uPixelRatio * distScale * pulse, 4.0, 58.0) * step(0.05, aVisible);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying vec3 vGlowColor;
      varying float vEmphasis;
      varying float vVisible;
      uniform float uOpacity;
      uniform float uGlowIntensity;
      void main() {
        if (vVisible < 0.05) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;

        float core = smoothstep(0.18, 0.0, d);
        float innerGlow = pow(clamp(1.0 - d * 2.15, 0.0, 1.0), 2.0) * (0.85 * uGlowIntensity);
        float outerHalo = pow(clamp(1.0 - d * 2.0, 0.0, 1.0), 3.3) * (0.58 * uGlowIntensity);

        // Subtle optical diffraction cross-spikes for bright, linked, or targeted catalog stars
        float spikeStrength = clamp((vEmphasis - 0.8) * 0.45, 0.0, 0.72) * clamp(uGlowIntensity, 0.1, 1.8);
        float spikeX = exp(-abs(uv.y) * 28.0) * smoothstep(0.48, 0.04, abs(uv.x));
        float spikeY = exp(-abs(uv.x) * 28.0) * smoothstep(0.48, 0.04, abs(uv.y));
        float spikes = (spikeX + spikeY) * spikeStrength;

        // Thin navigational ring around simulatable systems (vEmphasis >= 1.4)
        float ring = 0.0;
        if (vEmphasis >= 1.35) {
          float ringR = vEmphasis > 1.8 ? 0.36 : 0.31;
          ring = smoothstep(0.045, 0.01, abs(d - ringR)) * (vEmphasis > 1.8 ? 0.85 : 0.5);
        }

        vec3 spectralGlowCol = mix(vColor, vGlowColor, clamp(smoothstep(0.08, 0.42, d), 0.0, 1.0));
        vec3 tint = mix(spectralGlowCol, vec3(0.45, 0.88, 1.0), clamp(ring * 0.65, 0.0, 0.65));
        float alpha = clamp(core + innerGlow + outerHalo + spikes + ring, 0.0, 1.0) * vVisible * uOpacity;
        gl_FragColor = vec4(tint * (0.92 + core * 0.85 + innerGlow * 0.25), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const catalogPoints = new THREE.Points(catalogGeo, catalogMat);
  catalogPoints.name = 'star-cluster-catalog-points';
  catalogPoints.frustumCulled = false;
  catalogPoints.renderOrder = -1;
  root.add(catalogPoints);

  // 4. Vertical Drop-Stems from catalog stars down to ecliptic plane y = 0
  const maxStemVerts = maxStars * 2;
  const stemPositions = new Float32Array(maxStemVerts * 3);
  const stemColors = new Float32Array(maxStemVerts * 3);
  const stemGeo = new THREE.BufferGeometry();
  const stemPosAttr = new THREE.BufferAttribute(stemPositions, 3);
  const stemColAttr = new THREE.BufferAttribute(stemColors, 3);
  stemGeo.setAttribute('position', stemPosAttr);
  stemGeo.setAttribute('color', stemColAttr);
  const stemMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    fog: false,
  });
  const stemLines = new THREE.LineSegments(stemGeo, stemMat);
  stemLines.name = 'star-cluster-drop-stems';
  stemLines.frustumCulled = false;
  stemLines.renderOrder = -3;
  root.add(stemLines);

  // 5. Interstellar Nearest-Neighbor Navigational Web
  const maxNetworkSegments = maxStars * 3;
  const netPositions = new Float32Array(maxNetworkSegments * 2 * 3);
  const netColors = new Float32Array(maxNetworkSegments * 2 * 3);
  const netGeo = new THREE.BufferGeometry();
  const netPosAttr = new THREE.BufferAttribute(netPositions, 3);
  const netColAttr = new THREE.BufferAttribute(netColors, 3);
  netGeo.setAttribute('position', netPosAttr);
  netGeo.setAttribute('color', netColAttr);
  const netMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    fog: false,
  });
  const networkLines = new THREE.LineSegments(netGeo, netMat);
  networkLines.name = 'star-cluster-network-web';
  networkLines.frustumCulled = false;
  networkLines.renderOrder = -3;
  root.add(networkLines);

  // 6. Active Bearing Sightline (origin -> selected neighbor star) + Camera-Facing Target Reticle
  const sightVerts = new Float32Array(6);
  const sightGeo = new THREE.BufferGeometry();
  const sightPosAttr = new THREE.BufferAttribute(sightVerts, 3);
  sightGeo.setAttribute('position', sightPosAttr);
  const sightMat = new THREE.LineDashedMaterial({
    color: 0x38bdf8,
    dashSize: 5.5,
    gapSize: 3.2,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
  });
  const sightLine = new THREE.Line(sightGeo, sightMat);
  sightLine.name = 'star-cluster-bearing-sightline';
  sightLine.visible = false;
  sightLine.frustumCulled = false;
  sightLine.renderOrder = -1;
  root.add(sightLine);

  // Target reticle around selected neighboring star (dual crisp wireframe rings + corner ticks)
  const reticleGroup = new THREE.Group();
  reticleGroup.name = 'star-cluster-target-reticle';
  reticleGroup.visible = false;

  const outerReticleGeo = new THREE.RingGeometry(5.6, 6.2, 48);
  const outerReticleMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    fog: false,
  });
  const outerReticle = new THREE.Mesh(outerReticleGeo, outerReticleMat);
  reticleGroup.add(outerReticle);

  const diamondVerts = new Float32Array([
    0, 8.6, 0, 8.6, 0, 0,
    8.6, 0, 0, 0, -8.6, 0,
    0, -8.6, 0, -8.6, 0, 0,
    -8.6, 0, 0, 0, 8.6, 0,
  ]);
  const diamondGeo = new THREE.BufferGeometry();
  diamondGeo.setAttribute('position', new THREE.BufferAttribute(diamondVerts, 3));
  const diamondMat = new THREE.LineBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    fog: false,
  });
  const diamondReticle = new THREE.LineSegments(diamondGeo, diamondMat);
  reticleGroup.add(diamondReticle);
  reticleGroup.renderOrder = 0;
  root.add(reticleGroup);

  let cachedLinks: Array<{ aIdx: number; bIdx: number; sepNorm: number }> = [];
  let lastFilterSignature = '';
  let lastSelectedId: string | null = null;

  function rebuildOriginLayout(systemId: string) {
    currentOriginSystemId = systemId;
    nodes = computeStarRelativeLayout(systemId);
    nodeById = new Map();
    const indexById = new Map<string, number>();

    const count = Math.min(nodes.length, maxStars);
    for (let i = 0; i < count; i++) {
      const n = nodes[i];
      nodeById.set(n.star.id, n);
      indexById.set(n.star.id, i);

      starPositions[i * 3] = n.sceneX;
      starPositions[i * 3 + 1] = n.sceneY;
      starPositions[i * 3 + 2] = n.sceneZ;

      const glowPalette = computeSpectralStarGlowPalette(n.star.spectralType, n.star.tempK);
      _colorScratch.set(glowPalette.coreHex);
      starColors[i * 3] = _colorScratch.r;
      starColors[i * 3 + 1] = _colorScratch.g;
      starColors[i * 3 + 2] = _colorScratch.b;

      _colorScratch.set(glowPalette.innerGlowHex);
      starGlowColors[i * 3] = _colorScratch.r;
      starGlowColors[i * 3 + 1] = _colorScratch.g;
      starGlowColors[i * 3 + 2] = _colorScratch.b;

      // Apparent brightness + linked system priority determines base star point scale
      const magBoost = THREE.MathUtils.clamp(1.25 - (n.star.absMag - 2) * 0.04, 0.65, 1.45);
      const linkedBoost = n.star.linkedSystemId ? 1.45 : 1.0;
      starSizes[i] = 7.4 * magBoost * linkedBoost;
      starEmphases[i] = n.star.linkedSystemId ? 1.5 : 1.0;
      starVis[i] = n.isCurrentOrigin ? 0 : 1;
    }

    catalogGeo.setDrawRange(0, count);
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    glowColAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    emphAttr.needsUpdate = true;
    visAttr.needsUpdate = true;

    const rawLinks = buildStarClusterLinks(nodes, 2);
    cachedLinks = [];
    for (let i = 0; i < rawLinks.length && cachedLinks.length < maxNetworkSegments; i++) {
      const link = rawLinks[i];
      const aIdx = indexById.get(link.fromId);
      const bIdx = indexById.get(link.toId);
      if (aIdx === undefined || bIdx === undefined) continue;
      cachedLinks.push({
        aIdx,
        bIdx,
        sepNorm: THREE.MathUtils.clamp(1 - link.separationLy / 95, 0.25, 1.0),
      });
    }

    lastFilterSignature = '__dirty__';
  }

  function syncFilteredGeometry(
    visibleStarIds: Set<string> | null,
    selectedStarId: string | null
  ) {
    const count = Math.min(nodes.length, maxStars);
    let stemVertCount = 0;

    for (let i = 0; i < count; i++) {
      const n = nodes[i];
      if (n.isCurrentOrigin) {
        starVis[i] = 0;
        starEmphases[i] = 0;
        continue;
      }

      const isSelected = selectedStarId !== null && n.star.id === selectedStarId;
      const isMatch = visibleStarIds === null || visibleStarIds.has(n.star.id);

      // Keep unmatched stars softly visible as faint spatial context unless hidden
      starVis[i] = isSelected ? 1.0 : isMatch ? 0.96 : 0.22;
      starEmphases[i] = isSelected
        ? 2.2
        : n.star.linkedSystemId
          ? isMatch
            ? 1.5
            : 0.75
          : isMatch
            ? 1.05
            : 0.45;

      if (isMatch || isSelected) {
        const base = stemVertCount * 3;
        stemPositions[base] = n.sceneX;
        stemPositions[base + 1] = n.sceneY;
        stemPositions[base + 2] = n.sceneZ;
        stemPositions[base + 3] = n.sceneX;
        stemPositions[base + 4] = 0;
        stemPositions[base + 5] = n.sceneZ;

        _colorScratch.set(isSelected ? '#38bdf8' : n.colorHex);
        const topGain = isSelected ? 0.95 : 0.48;
        const botGain = isSelected ? 0.35 : 0.1;
        stemColors[base] = _colorScratch.r * topGain;
        stemColors[base + 1] = _colorScratch.g * topGain;
        stemColors[base + 2] = _colorScratch.b * topGain;
        stemColors[base + 3] = _colorScratch.r * botGain;
        stemColors[base + 4] = _colorScratch.g * botGain;
        stemColors[base + 5] = _colorScratch.b * botGain;
        stemVertCount += 2;
      }
    }

    emphAttr.needsUpdate = true;
    visAttr.needsUpdate = true;
    stemGeo.setDrawRange(0, stemVertCount);
    stemPosAttr.needsUpdate = true;
    stemColAttr.needsUpdate = true;

    let netVertCount = 0;
    for (let i = 0; i < cachedLinks.length; i++) {
      const link = cachedLinks[i];
      const na = nodes[link.aIdx];
      const nb = nodes[link.bIdx];
      if (!na || !nb || na.isCurrentOrigin || nb.isCurrentOrigin) continue;

      const aVis = visibleStarIds === null || visibleStarIds.has(na.star.id);
      const bVis = visibleStarIds === null || visibleStarIds.has(nb.star.id);
      if (!aVis && !bVis) continue;

      const touchesSelected =
        selectedStarId !== null &&
        (na.star.id === selectedStarId || nb.star.id === selectedStarId);

      const base = netVertCount * 3;
      netPositions[base] = na.sceneX;
      netPositions[base + 1] = na.sceneY;
      netPositions[base + 2] = na.sceneZ;
      netPositions[base + 3] = nb.sceneX;
      netPositions[base + 4] = nb.sceneY;
      netPositions[base + 5] = nb.sceneZ;

      const gain = touchesSelected ? 0.95 : aVis && bVis ? 0.42 * link.sepNorm : 0.16;
      const r = touchesSelected ? 0.22 * gain : 0.45 * gain;
      const g = touchesSelected ? 0.78 * gain : 0.72 * gain;
      const b = touchesSelected ? 0.98 * gain : 0.96 * gain;

      netColors[base] = r;
      netColors[base + 1] = g;
      netColors[base + 2] = b;
      netColors[base + 3] = r;
      netColors[base + 4] = g;
      netColors[base + 5] = b;
      netVertCount += 2;
    }

    netGeo.setDrawRange(0, netVertCount);
    netPosAttr.needsUpdate = true;
    netColAttr.needsUpdate = true;
  }

  rebuildOriginLayout(initialOriginSystemId);

  return {
    root,
    getNodes: () => nodes,
    getNodeById: (id: string) => nodeById.get(id),
    setOriginSystem: (systemId: string) => {
      if (systemId !== currentOriginSystemId) {
        rebuildOriginLayout(systemId);
      }
    },
    update: ({
      elapsed,
      camera,
      selectedStarId,
      visibleStarIds,
      showNetworkLines,
      showDropStems,
      showDistanceRings,
      opacity,
      starGlowIntensity = 1.0,
    }) => {
      const clampedOpacity = THREE.MathUtils.clamp(opacity, 0, 1);
      root.visible = clampedOpacity > 0.005;
      if (!root.visible) return;

      const filterSig =
        visibleStarIds === null
          ? 'ALL'
          : `${visibleStarIds.size}:${Array.from(visibleStarIds).join(',')}`;
      if (filterSig !== lastFilterSignature || selectedStarId !== lastSelectedId) {
        lastFilterSignature = filterSig;
        lastSelectedId = selectedStarId;
        syncFilteredGeometry(visibleStarIds, selectedStarId);
      }

      const glowGain = THREE.MathUtils.clamp(starGlowIntensity, 0.05, 2.5);
      catalogMat.uniforms.uTime.value = elapsed;
      catalogMat.uniforms.uOpacity.value = clampedOpacity;
      catalogMat.uniforms.uGlowIntensity.value = glowGain;
      deepField.material.uniforms.uOpacity.value = clampedOpacity;
      deepField.material.uniforms.uGlowIntensity.value = glowGain;

      distanceRingsGroup.visible = showDistanceRings;
      if (showDistanceRings) {
        for (let i = 0; i < distanceRingsGroup.children.length; i++) {
          const child = distanceRingsGroup.children[i] as THREE.Line;
          const baseOp = typeof child.userData.baseOpacity === 'number' ? child.userData.baseOpacity : 0.16;
          (child.material as THREE.LineBasicMaterial).opacity = baseOp * clampedOpacity;
        }
      }

      stemLines.visible = showDropStems;
      stemMat.opacity = 0.34 * clampedOpacity;

      networkLines.visible = showNetworkLines;
      netMat.opacity = 0.28 * clampedOpacity;

      const targetNode = selectedStarId ? nodeById.get(selectedStarId) : undefined;
      if (targetNode && !targetNode.isCurrentOrigin) {
        sightLine.visible = true;
        reticleGroup.visible = true;

        sightVerts[0] = 0;
        sightVerts[1] = 0;
        sightVerts[2] = 0;
        sightVerts[3] = targetNode.sceneX;
        sightVerts[4] = targetNode.sceneY;
        sightVerts[5] = targetNode.sceneZ;
        sightPosAttr.needsUpdate = true;
        sightLine.computeLineDistances();
        sightMat.opacity = 0.68 * clampedOpacity;

        _targetPosScratch.set(targetNode.sceneX, targetNode.sceneY, targetNode.sceneZ);
        reticleGroup.position.copy(_targetPosScratch);
        reticleGroup.quaternion.copy(camera.quaternion);
        diamondReticle.rotation.z = elapsed * 0.45;
        const pulseScale = 1.0 + 0.08 * Math.sin(elapsed * 3.0);
        outerReticle.scale.setScalar(pulseScale);
        outerReticleMat.opacity = 0.78 * clampedOpacity;
        diamondMat.opacity = 0.65 * clampedOpacity;
      } else {
        sightLine.visible = false;
        reticleGroup.visible = false;
      }
    },
    dispose: () => {
      root.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh ||
          obj instanceof THREE.Line ||
          obj instanceof THREE.Points
        ) {
          obj.geometry.dispose();
          const mat = obj.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => m.dispose());
          } else {
            mat.dispose();
          }
        }
      });
    },
  };
}
