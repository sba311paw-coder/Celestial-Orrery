import * as THREE from 'three';
import {
  buildSystemResonanceChains,
  computeChainLinkControlPoint,
  ResonanceChainFilterMode,
  ResonanceChainLink,
  SystemResonanceChainAnalysis,
} from '../data/resonanceChains';
import { StarSystemData } from '../data/systems';
import { ResonancePlanetCoord } from './orbitalResonanceOverlay';

export interface ResonanceChainLinkSnapshot {
  id: string;
  link: ResonanceChainLink;
  visible: boolean;
  emphasis: number;
  separationDeg: number;
  midX: number;
  midY: number;
  midZ: number;
}

export interface ResonanceChainUpdateOptions {
  filterMode: ResonanceChainFilterMode;
  selectedLinkId: string | null;
  hoveredLinkId: string | null;
  focusedBodyId: string | null;
  elapsedSec: number;
}

export interface BuiltResonanceChainOverlay {
  root: THREE.Group;
  analysis: SystemResonanceChainAnalysis;
  links: ReadonlyArray<ResonanceChainLinkSnapshot>;
  update: (
    planetPositions: ReadonlyArray<ResonancePlanetCoord>,
    options: ResonanceChainUpdateOptions
  ) => void;
  dispose: () => void;
}

const CHAIN_CURVE_SEGMENTS = 48;

const DASHED_LINE_VERTEX_SHADER = /* glsl */ `
  attribute float aLineDist;
  attribute float aCurveT;
  varying float vLineDist;
  varying float vCurveT;

  void main() {
    vLineDist = aLineDist;
    vCurveT = aCurveT;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DASHED_LINE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uAccentColor;
  uniform float uOpacity;
  uniform float uDashSize;
  uniform float uGapSize;
  uniform float uDashOffset;
  uniform float uBoost;

  varying float vLineDist;
  varying float vCurveT;

  void main() {
    float cycle = max(0.05, uDashSize + uGapSize);
    float phase = mod(vLineDist - uDashOffset, cycle);
    if (phase < 0.0) phase += cycle;

    // Anti-aliased dash mask with crisp leading & trailing edges
    float edgeSoft = min(0.08, uDashSize * 0.16);
    float inDash = smoothstep(0.0, edgeSoft, phase) *
                   (1.0 - smoothstep(uDashSize - edgeSoft, uDashSize, phase));
    if (inDash <= 0.02) discard;

    // Brighten the leading head of each dash for intuitive harmonic flow direction
    float headFactor = smoothstep(uDashSize * 0.45, uDashSize, phase);
    // Gentle endpoint fade right at planet centers so dashes emerge cleanly from node rings
    float endMask = smoothstep(0.0, 0.06, vCurveT) * smoothstep(1.0, 0.94, vCurveT);

    vec3 finalColor = mix(uColor, uAccentColor, headFactor * 0.65 + uBoost * 0.25);
    float alpha = inDash * endMask * uOpacity * (0.85 + 0.15 * headFactor);
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

interface BuiltChainLinkVisual {
  link: ResonanceChainLink;
  linkIndex: number;
  innerIndex: number;
  outerIndex: number;
  group: THREE.Group;
  primaryLine: THREE.Line;
  primaryPosAttr: THREE.BufferAttribute;
  primaryDistAttr: THREE.BufferAttribute;
  primaryMat: THREE.ShaderMaterial;
  highlightLine: THREE.Line;
  highlightPosAttr: THREE.BufferAttribute;
  highlightDistAttr: THREE.BufferAttribute;
  highlightMat: THREE.ShaderMaterial;
  midpointDiamond: THREE.Mesh;
  midpointMat: THREE.MeshBasicMaterial;
  snapshot: ResonanceChainLinkSnapshot;
}

interface BuiltChainNodeVisual {
  planetIndex: number;
  planetId: string;
  group: THREE.Group;
  outerRing: THREE.Mesh;
  outerRingMat: THREE.MeshBasicMaterial;
  innerRing: THREE.Mesh;
  innerRingMat: THREE.MeshBasicMaterial;
  baseColor: THREE.Color;
}

// Reusable scratch objects (zero GC per frame)
const _pIn = { x: 0, y: 0, z: 0 };
const _pOut = { x: 0, y: 0, z: 0 };
const _ctrl = { x: 0, y: 0, z: 0 };

function evalQuadBezier(p0: number, p1: number, p2: number, t: number): number {
  const inv = 1 - t;
  return inv * inv * p0 + 2 * inv * t * p1 + t * t * p2;
}

function createDashedLineMaterial(
  colorHex: number,
  accentHex: number,
  dashSize: number,
  gapSize: number,
  opacity: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: DASHED_LINE_VERTEX_SHADER,
    fragmentShader: DASHED_LINE_FRAGMENT_SHADER,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uAccentColor: { value: new THREE.Color(accentHex) },
      uOpacity: { value: opacity },
      uDashSize: { value: dashSize },
      uGapSize: { value: gapSize },
      uDashOffset: { value: 0 },
      uBoost: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function createDashedCurveGeometry(): {
  geometry: THREE.BufferGeometry;
  posAttr: THREE.BufferAttribute;
  distAttr: THREE.BufferAttribute;
} {
  const vertexCount = CHAIN_CURVE_SEGMENTS + 1;
  const positions = new Float32Array(vertexCount * 3);
  const lineDists = new Float32Array(vertexCount);
  const curveTs = new Float32Array(vertexCount);
  for (let s = 0; s <= CHAIN_CURVE_SEGMENTS; s++) {
    curveTs[s] = s / CHAIN_CURVE_SEGMENTS;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const distAttr = new THREE.BufferAttribute(lineDists, 1);
  distAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aLineDist', distAttr);
  geometry.setAttribute('aCurveT', new THREE.BufferAttribute(curveTs, 1));
  return { geometry, posAttr, distAttr };
}

/**
 * Builds an interactive 3D Orbital Resonance Chains overlay connecting resonant planets
 * with dynamic, animated dashed harmonic lines, planetary lock rings, and midpoint anchors.
 */
export function buildResonanceChainOverlay(
  system: StarSystemData
): BuiltResonanceChainOverlay {
  const root = new THREE.Group();
  root.name = 'orbital-resonance-chains-overlay';

  const analysis = buildSystemResonanceChains(system, 2.2);
  const planetIndexById = new Map<string, number>();
  system.planets.forEach((p, idx) => planetIndexById.set(p.id, idx));

  const builtLinks: BuiltChainLinkVisual[] = [];
  const snapshots: ResonanceChainLinkSnapshot[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  // Track unique participating planets and their strongest harmonic color
  const nodeColorByPlanetId = new Map<string, number>();

  analysis.allLinks.forEach((link, linkIndex) => {
    const innerIndex = planetIndexById.get(link.innerId) ?? -1;
    const outerIndex = planetIndexById.get(link.outerId) ?? -1;
    if (innerIndex === -1 || outerIndex === -1) return;

    if (!nodeColorByPlanetId.has(link.innerId) || link.isAdjacent) {
      nodeColorByPlanetId.set(link.innerId, link.style.colorHex);
    }
    if (!nodeColorByPlanetId.has(link.outerId) || link.isAdjacent) {
      nodeColorByPlanetId.set(link.outerId, link.style.colorHex);
    }

    const group = new THREE.Group();

    // 1. Primary dynamic dashed connector line
    const primaryData = createDashedCurveGeometry();
    const primaryMat = createDashedLineMaterial(
      link.style.colorHex,
      link.style.accentHex,
      link.dashSize,
      link.gapSize,
      0.92
    );
    const primaryLine = new THREE.Line(primaryData.geometry, primaryMat);
    primaryLine.frustumCulled = false;
    primaryLine.renderOrder = 4;
    group.add(primaryLine);
    disposables.push(primaryData.geometry, primaryMat);

    // 2. Parallel emphasis highlight dashed rail (shown strongly on hover/selection/focus)
    const highlightData = createDashedCurveGeometry();
    const highlightMat = createDashedLineMaterial(
      link.style.accentHex,
      0xffffff,
      link.dashSize * 0.95,
      link.gapSize * 1.05,
      0.55
    );
    const highlightLine = new THREE.Line(highlightData.geometry, highlightMat);
    highlightLine.frustumCulled = false;
    highlightLine.renderOrder = 5;
    group.add(highlightLine);
    disposables.push(highlightData.geometry, highlightMat);

    // 3. Midpoint harmonic lock diamond beacon
    const avgRadius = (link.resonance.innerBody.visualRadius + link.resonance.outerBody.visualRadius) * 0.5;
    const diamondRadius = THREE.MathUtils.clamp(avgRadius * 0.24, 0.18, 0.44);
    const diamondGeo = new THREE.OctahedronGeometry(diamondRadius, 0);
    const midpointMat = new THREE.MeshBasicMaterial({
      color: link.style.accentHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const midpointDiamond = new THREE.Mesh(diamondGeo, midpointMat);
    midpointDiamond.renderOrder = 6;
    group.add(midpointDiamond);
    disposables.push(diamondGeo, midpointMat);

    root.add(group);

    const snapshot: ResonanceChainLinkSnapshot = {
      id: link.id,
      link,
      visible: true,
      emphasis: 1,
      separationDeg: 0,
      midX: 0,
      midY: 0,
      midZ: 0,
    };

    snapshots.push(snapshot);
    builtLinks.push({
      link,
      linkIndex,
      innerIndex,
      outerIndex,
      group,
      primaryLine,
      primaryPosAttr: primaryData.posAttr,
      primaryDistAttr: primaryData.distAttr,
      primaryMat,
      highlightLine,
      highlightPosAttr: highlightData.posAttr,
      highlightDistAttr: highlightData.distAttr,
      highlightMat,
      midpointDiamond,
      midpointMat,
      snapshot,
    });
  });

  // 4. Planetary resonance-chain node collars (one per participating planet)
  const builtNodes: BuiltChainNodeVisual[] = [];
  nodeColorByPlanetId.forEach((colorHex, planetId) => {
    const planetIndex = planetIndexById.get(planetId) ?? -1;
    const planet = system.planets[planetIndex];
    if (!planet || planetIndex === -1) return;

    const group = new THREE.Group();
    const visR = planet.visualRadius;
    const ringClear = planet.rings ? planet.rings.outerScale * 1.1 : 1.0;
    const baseR = visR * Math.max(1.52, ringClear * 1.12);

    const outerGeo = new THREE.RingGeometry(baseR, baseR * 1.14, 48);
    outerGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(outerGeo, outerRingMat);
    outerRing.renderOrder = 3;
    group.add(outerRing);

    const innerGeo = new THREE.RingGeometry(baseR * 1.24, baseR * 1.3, 48);
    innerGeo.rotateX(-Math.PI / 2);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerRing = new THREE.Mesh(innerGeo, innerRingMat);
    innerRing.renderOrder = 3;
    group.add(innerRing);

    disposables.push(outerGeo, outerRingMat, innerGeo, innerRingMat);
    root.add(group);

    builtNodes.push({
      planetIndex,
      planetId,
      group,
      outerRing,
      outerRingMat,
      innerRing,
      innerRingMat,
      baseColor: new THREE.Color(colorHex),
    });
  });

  // Scratch map to track max emphasis per planet node each frame (zero allocation after init)
  const nodeEmphasisByIndex = new Float32Array(system.planets.length);

  const update = (
    planetPositions: ReadonlyArray<ResonancePlanetCoord>,
    options: ResonanceChainUpdateOptions
  ) => {
    const { filterMode, selectedLinkId, hoveredLinkId, focusedBodyId, elapsedSec } = options;
    nodeEmphasisByIndex.fill(0);

    const activeInspectId = hoveredLinkId ?? selectedLinkId;

    for (let i = 0; i < builtLinks.length; i++) {
      const item = builtLinks[i];
      const { link } = item;

      // Apply interactive filter mode
      const passesFilter =
        filterMode === 'all' ||
        (filterMode === 'chain-adjacent' && link.isAdjacent) ||
        (filterMode === 'first-order' && link.order === 1);

      const pIn = planetPositions[item.innerIndex];
      const pOut = planetPositions[item.outerIndex];

      if (!passesFilter || !pIn || !pOut) {
        item.group.visible = false;
        item.snapshot.visible = false;
        item.snapshot.emphasis = 0;
        continue;
      }

      const lenIn = Math.hypot(pIn.x, pIn.z);
      const lenOut = Math.hypot(pOut.x, pOut.z);
      if (lenIn < 0.05 || lenOut < 0.05) {
        item.group.visible = false;
        item.snapshot.visible = false;
        item.snapshot.emphasis = 0;
        continue;
      }

      item.group.visible = true;
      item.snapshot.visible = true;

      // Angular separation for subtle conjunction resonance boost
      const cosSep = THREE.MathUtils.clamp(
        (pIn.x * pOut.x + pIn.z * pOut.z) / (lenIn * lenOut),
        -1,
        1
      );
      const sepDeg = Math.acos(cosSep) * (180 / Math.PI);
      item.snapshot.separationDeg = sepDeg;
      const conjunctionBoost = THREE.MathUtils.clamp(1 - sepDeg / 35, 0, 1);

      // Compute emphasis based on interactive selection / hover / planet focus
      const isDirectlyInspected = activeInspectId === link.id;
      const isFocusedPair =
        focusedBodyId !== null &&
        (focusedBodyId === link.innerId || focusedBodyId === link.outerId);

      let emphasis: number;
      if (activeInspectId !== null) {
        emphasis = isDirectlyInspected ? 1.0 : 0.18;
      } else if (focusedBodyId !== null) {
        emphasis = isFocusedPair ? 1.0 : 0.28;
      } else {
        emphasis = link.isAdjacent ? 0.96 : 0.62;
      }
      item.snapshot.emphasis = emphasis;

      if (emphasis > nodeEmphasisByIndex[item.innerIndex]) {
        nodeEmphasisByIndex[item.innerIndex] = emphasis;
      }
      if (emphasis > nodeEmphasisByIndex[item.outerIndex]) {
        nodeEmphasisByIndex[item.outerIndex] = emphasis;
      }

      _pIn.x = pIn.x;
      _pIn.y = pIn.y;
      _pIn.z = pIn.z;
      _pOut.x = pOut.x;
      _pOut.y = pOut.y;
      _pOut.z = pOut.z;

      computeChainLinkControlPoint(_pIn, _pOut, item.linkIndex, link.isAdjacent, _ctrl);

      // Update primary dashed curve & cumulative world arc-length
      let accumDist = 0;
      let prevX = _pIn.x;
      let prevY = _pIn.y;
      let prevZ = _pIn.z;

      const highlightOffsetY = isDirectlyInspected ? 0.22 : 0.14;

      for (let s = 0; s <= CHAIN_CURVE_SEGMENTS; s++) {
        const t = s / CHAIN_CURVE_SEGMENTS;
        const x = evalQuadBezier(_pIn.x, _ctrl.x, _pOut.x, t);
        const y = evalQuadBezier(_pIn.y, _ctrl.y, _pOut.y, t);
        const z = evalQuadBezier(_pIn.z, _ctrl.z, _pOut.z, t);

        if (s > 0) {
          accumDist += Math.hypot(x - prevX, y - prevY, z - prevZ);
        }
        prevX = x;
        prevY = y;
        prevZ = z;

        item.primaryPosAttr.setXYZ(s, x, y, z);
        item.primaryDistAttr.setX(s, accumDist);

        const railLift = highlightOffsetY * Math.sin(t * Math.PI);
        item.highlightPosAttr.setXYZ(s, x, y + railLift, z);
        item.highlightDistAttr.setX(s, accumDist);
      }
      item.primaryPosAttr.needsUpdate = true;
      item.primaryDistAttr.needsUpdate = true;
      item.highlightPosAttr.needsUpdate = true;
      item.highlightDistAttr.needsUpdate = true;

      // Scale dash sizing mildly with span so long outer-planet chains (Uranus-Neptune) stay legible
      const spanScale = THREE.MathUtils.clamp(accumDist / 14, 0.72, 2.6);
      const dashSize = link.dashSize * spanScale;
      const gapSize = link.gapSize * spanScale;
      const flowOffset = elapsedSec * link.dashFlowSpeed * spanScale;

      item.primaryMat.uniforms.uDashSize.value = dashSize;
      item.primaryMat.uniforms.uGapSize.value = gapSize;
      item.primaryMat.uniforms.uDashOffset.value = flowOffset;
      item.primaryMat.uniforms.uOpacity.value =
        THREE.MathUtils.clamp((0.76 + conjunctionBoost * 0.22) * emphasis, 0.12, 0.98);
      item.primaryMat.uniforms.uBoost.value = isDirectlyInspected
        ? 0.85
        : conjunctionBoost * 0.6;

      // Highlight parallel dashed rail reinforces selected/hovered/conjunction links
      const showHighlightRail = isDirectlyInspected || isFocusedPair || conjunctionBoost > 0.35;
      item.highlightLine.visible = showHighlightRail;
      if (showHighlightRail) {
        item.highlightMat.uniforms.uDashSize.value = dashSize * 0.92;
        item.highlightMat.uniforms.uGapSize.value = gapSize * 1.08;
        item.highlightMat.uniforms.uDashOffset.value = flowOffset;
        item.highlightMat.uniforms.uOpacity.value = isDirectlyInspected
          ? 0.68
          : (0.28 + conjunctionBoost * 0.35) * emphasis;
        item.highlightMat.uniforms.uBoost.value = isDirectlyInspected ? 1.0 : 0.45;
      }

      // Midpoint anchor for 3D lock diamond & projected ratio badge
      const midX = evalQuadBezier(_pIn.x, _ctrl.x, _pOut.x, 0.5);
      const midY = evalQuadBezier(_pIn.y, _ctrl.y, _pOut.y, 0.5);
      const midZ = evalQuadBezier(_pIn.z, _ctrl.z, _pOut.z, 0.5);
      item.snapshot.midX = midX;
      item.snapshot.midY = midY;
      item.snapshot.midZ = midZ;

      item.midpointDiamond.position.set(midX, midY, midZ);
      item.midpointDiamond.rotation.y = elapsedSec * (isDirectlyInspected ? 2.4 : 1.15);
      const diamondScale = isDirectlyInspected
        ? 1.38
        : 0.85 + conjunctionBoost * 0.35;
      item.midpointDiamond.scale.setScalar(diamondScale);
      item.midpointMat.opacity = THREE.MathUtils.clamp(
        (0.62 + conjunctionBoost * 0.35) * emphasis,
        0.12,
        0.96
      );
    }

    // Update planetary chain node collar rings
    for (let n = 0; n < builtNodes.length; n++) {
      const node = builtNodes[n];
      const emph = nodeEmphasisByIndex[node.planetIndex] ?? 0;
      const pos = planetPositions[node.planetIndex];
      if (!pos || emph <= 0.05) {
        node.group.visible = false;
        continue;
      }
      node.group.visible = true;
      node.group.position.set(pos.x, pos.y, pos.z);
      const scalePulse = 1 + 0.04 * Math.sin(elapsedSec * 2.6 + node.planetIndex);
      node.outerRing.scale.setScalar(scalePulse);
      node.outerRingMat.opacity = THREE.MathUtils.clamp(0.68 * emph, 0.14, 0.9);
      node.innerRingMat.opacity = THREE.MathUtils.clamp(0.28 * emph, 0.06, 0.52);
    }
  };

  const dispose = () => {
    for (let i = 0; i < disposables.length; i++) {
      disposables[i].dispose();
    }
  };

  return {
    root,
    analysis,
    links: snapshots,
    update,
    dispose,
  };
}
