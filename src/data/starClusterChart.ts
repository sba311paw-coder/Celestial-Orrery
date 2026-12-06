import * as d3 from 'd3';
import {
  SpectralClassKey,
  StarClusterNode,
  StarClusterSpectralFilter,
} from './starClusterCatalog';

export const SPECTRAL_CLASS_SEQUENCE: readonly SpectralClassKey[] = [
  'O',
  'B',
  'A',
  'F',
  'G',
  'K',
  'M',
] as const;

export interface SpectralClassMeta {
  key: SpectralClassKey;
  label: string;
  tempHint: string;
  colorHex: string;
  filterGroup: StarClusterSpectralFilter;
}

export const SPECTRAL_CLASS_META: Record<SpectralClassKey, SpectralClassMeta> = {
  O: {
    key: 'O',
    label: 'O-type',
    tempHint: '>30,000 K',
    colorHex: '#9bb8ff',
    filterGroup: 'OBA',
  },
  B: {
    key: 'B',
    label: 'B-type',
    tempHint: '10k–30k K',
    colorHex: '#b8d0ff',
    filterGroup: 'OBA',
  },
  A: {
    key: 'A',
    label: 'A-type',
    tempHint: '7.5k–10k K',
    colorHex: '#e2ecff',
    filterGroup: 'OBA',
  },
  F: {
    key: 'F',
    label: 'F-type',
    tempHint: '6.0k–7.5k K',
    colorHex: '#fff5e0',
    filterGroup: 'FG',
  },
  G: {
    key: 'G',
    label: 'G-type',
    tempHint: '5.2k–6.0k K',
    colorHex: '#ffe3a8',
    filterGroup: 'FG',
  },
  K: {
    key: 'K',
    label: 'K-type',
    tempHint: '3.7k–5.2k K',
    colorHex: '#ffba73',
    filterGroup: 'K',
  },
  M: {
    key: 'M',
    label: 'M-type',
    tempHint: '<3,700 K',
    colorHex: '#ff7d57',
    filterGroup: 'M',
  },
};

export interface SpectralClassBucket {
  spectralClass: SpectralClassKey;
  meta: SpectralClassMeta;
  count: number;
  neighborCount: number;
  hasOrigin: boolean;
  totalLuminositySolar: number;
  meanLuminositySolar: number;
  maxLuminositySolar: number;
  nodes: StarClusterNode[];
}

export interface StarClusterChartDataset {
  originNode: StarClusterNode | null;
  nodes: StarClusterNode[];
  buckets: SpectralClassBucket[];
  activeBuckets: SpectralClassBucket[];
  minLuminosity: number;
  maxLuminosity: number;
  logDomain: [number, number];
  logTicks: number[];
  totalLuminositySolar: number;
  dominantClass: SpectralClassKey | null;
}

const MIN_LUMINOSITY_FLOOR = 1e-4;
const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

/**
 * Computes a clean, perceptible bubble radius (in SVG px) from stellar luminosity
 * across ~8 orders of magnitude (0.0005 L☉ red dwarfs up to 20,500 L☉ blue giants).
 */
export function computeLuminosityBubbleRadius(
  luminositySolar: number,
  isOrigin = false
): number {
  const safeLum = Math.max(MIN_LUMINOSITY_FLOOR, luminositySolar);
  // Map log10(L) in [-4 .. +5] smoothly onto [0 .. 1]
  const logNorm = Math.min(1, Math.max(0, (Math.log10(safeLum) + 4) / 9));
  const baseRadius = 3.4 + Math.pow(logNorm, 1.15) * 9.8;
  return isOrigin ? Math.max(6.2, baseRadius + 1.1) : baseRadius;
}

/**
 * Computes a positive weight for D3 circle packing (`d3.pack`) so faint M-dwarfs remain
 * legible and clickable alongside high-luminosity giants while preserving monotonic ordering.
 */
export function computePackLuminosityWeight(luminositySolar: number): number {
  const safeLum = Math.max(MIN_LUMINOSITY_FLOOR, luminositySolar);
  const shiftedLog = Math.max(0.45, Math.log10(safeLum) + 4.25);
  return shiftedLog * shiftedLog;
}

export function formatSolarLuminosity(luminositySolar: number): string {
  if (!Number.isFinite(luminositySolar) || luminositySolar <= 0) {
    return '0 L☉';
  }
  if (luminositySolar < 0.001) {
    return `${luminositySolar.toFixed(5)} L☉`;
  }
  if (luminositySolar < 0.01) {
    return `${luminositySolar.toFixed(4)} L☉`;
  }
  if (luminositySolar < 0.1) {
    return `${luminositySolar.toFixed(3)} L☉`;
  }
  if (luminositySolar < 10) {
    return `${luminositySolar.toFixed(2)} L☉`;
  }
  if (luminositySolar < 100) {
    return `${luminositySolar.toFixed(1)} L☉`;
  }
  if (luminositySolar < 1000) {
    return `${Math.round(luminositySolar)} L☉`;
  }
  return `${(luminositySolar / 1000).toFixed(1)}k L☉`;
}

export function formatLogLuminosityTick(value: number): string {
  if (Math.abs(value - 1) < 1e-6) return '1';
  const exp = Math.round(Math.log10(value));
  const sup = String(exp)
    .split('')
    .map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch)
    .join('');
  return `10${sup}`;
}

/**
 * Builds the spectral-class & luminosity dataset for the D3 bubble chart in StarClusterPanel.
 * Always anchors the active system's origin star alongside the active filtered neighborhood.
 */
export function buildStarClusterChartDataset(
  allNodes: StarClusterNode[],
  filteredNodes: StarClusterNode[]
): StarClusterChartDataset {
  const originNode = allNodes.find((n) => n.isCurrentOrigin) ?? null;

  const seenIds = new Set<string>();
  const nodes: StarClusterNode[] = [];

  if (originNode) {
    seenIds.add(originNode.star.id);
    nodes.push(originNode);
  }

  for (const node of filteredNodes) {
    if (seenIds.has(node.star.id)) continue;
    seenIds.add(node.star.id);
    nodes.push(node);
  }

  const bucketMap = new Map<SpectralClassKey, StarClusterNode[]>();
  for (const key of SPECTRAL_CLASS_SEQUENCE) {
    bucketMap.set(key, []);
  }

  let minLum = Number.POSITIVE_INFINITY;
  let maxLum = 0;
  let totalLuminositySolar = 0;

  for (const node of nodes) {
    const list = bucketMap.get(node.star.spectralClass);
    if (list) list.push(node);
    const safeLum = Math.max(MIN_LUMINOSITY_FLOOR, node.star.luminositySolar);
    if (safeLum < minLum) minLum = safeLum;
    if (safeLum > maxLum) maxLum = safeLum;
    totalLuminositySolar += safeLum;
  }

  if (!Number.isFinite(minLum) || maxLum <= 0) {
    minLum = 0.001;
    maxLum = 100;
  }

  const buckets: SpectralClassBucket[] = SPECTRAL_CLASS_SEQUENCE.map((spectralClass) => {
    const classNodes = bucketMap.get(spectralClass) ?? [];
    const totalLum = classNodes.reduce(
      (sum, n) => sum + Math.max(MIN_LUMINOSITY_FLOOR, n.star.luminositySolar),
      0
    );
    const maxClassLum = classNodes.reduce(
      (m, n) => Math.max(m, Math.max(MIN_LUMINOSITY_FLOOR, n.star.luminositySolar)),
      0
    );
    const hasOrigin = classNodes.some((n) => n.isCurrentOrigin);
    return {
      spectralClass,
      meta: SPECTRAL_CLASS_META[spectralClass],
      count: classNodes.length,
      neighborCount: classNodes.filter((n) => !n.isCurrentOrigin).length,
      hasOrigin,
      totalLuminositySolar: totalLum,
      meanLuminositySolar: classNodes.length > 0 ? totalLum / classNodes.length : 0,
      maxLuminositySolar: maxClassLum,
      nodes: classNodes,
    };
  });

  const activeBuckets = buckets.filter((b) => b.count > 0);

  let dominantClass: SpectralClassKey | null = null;
  let maxCount = 0;
  for (const b of activeBuckets) {
    if (b.count > maxCount) {
      maxCount = b.count;
      dominantClass = b.spectralClass;
    }
  }

  const minExp = Math.min(-3, Math.floor(Math.log10(minLum)) - 0.35);
  const maxExp = Math.max(2, Math.ceil(Math.log10(maxLum)) + 0.45);
  const logDomain: [number, number] = [Math.pow(10, minExp), Math.pow(10, maxExp)];

  // Build clean decade ticks (every 2 decades if wide, every 1 decade if compact)
  const lowInt = Math.ceil(minExp);
  const highInt = Math.floor(maxExp);
  const step = highInt - lowInt > 5 ? 2 : 1;
  const logTicks: number[] = [];
  for (let e = lowInt; e <= highInt; e += step) {
    logTicks.push(Math.pow(10, e));
  }
  if (logTicks.length < 2) {
    logTicks.push(1);
  }

  return {
    originNode,
    nodes,
    buckets,
    activeBuckets,
    minLuminosity: minLum,
    maxLuminosity: maxLum,
    logDomain,
    logTicks,
    totalLuminositySolar,
    dominantClass,
  };
}

export interface HRBubbleDatum {
  node: StarClusterNode;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  r: number;
}

export interface HRPlotGeometry {
  width: number;
  height: number;
  margin: { top: number; right: number; bottom: number; left: number };
  xPositions: Record<SpectralClassKey, number>;
  yTicks: Array<{ value: number; y: number; label: string }>;
  bubbles: HRBubbleDatum[];
}

/**
 * Computes a deterministic, collision-free D3 H-R bubble plot layout
 * (X = Harvard Spectral Class O..M, Y = Log Luminosity L☉, R = Luminosity scale).
 */
export function computeHRBubbleLayout(
  dataset: StarClusterChartDataset,
  width = 328,
  height = 178
): HRPlotGeometry {
  const margin = { top: 14, right: 14, bottom: 26, left: 34 };
  const innerLeft = margin.left;
  const innerRight = width - margin.right;
  const innerTop = margin.top;
  const innerBottom = height - margin.bottom;

  const xScale = d3
    .scalePoint<SpectralClassKey>()
    .domain([...SPECTRAL_CLASS_SEQUENCE])
    .range([innerLeft + 10, innerRight - 8])
    .padding(0.15);

  const yScale = d3
    .scaleLog()
    .domain(dataset.logDomain)
    .range([innerBottom - 6, innerTop + 6])
    .clamp(true);

  const xPositions = {} as Record<SpectralClassKey, number>;
  for (const key of SPECTRAL_CLASS_SEQUENCE) {
    xPositions[key] = xScale(key) ?? innerLeft;
  }

  const yTicks = dataset.logTicks.map((value) => ({
    value,
    y: yScale(value),
    label: formatLogLuminosityTick(value),
  }));

  interface SimNode extends d3.SimulationNodeDatum {
    node: StarClusterNode;
    targetX: number;
    targetY: number;
    r: number;
  }

  const simNodes: SimNode[] = dataset.nodes.map((node, index) => {
    const baseX = xPositions[node.star.spectralClass] ?? innerLeft;
    const baseY = yScale(Math.max(MIN_LUMINOSITY_FLOOR, node.star.luminositySolar));
    // Deterministic tiny seed offset prevents collinear lockups in forceCollide
    const seedJitter = ((index % 5) - 2) * 0.45;
    return {
      node,
      targetX: baseX,
      targetY: baseY,
      x: baseX + seedJitter,
      y: baseY,
      r: computeLuminosityBubbleRadius(node.star.luminositySolar, node.isCurrentOrigin),
    };
  });

  if (simNodes.length > 1) {
    const sim = d3
      .forceSimulation<SimNode>(simNodes)
      .force('x', d3.forceX<SimNode>((d) => d.targetX).strength(0.32))
      .force('y', d3.forceY<SimNode>((d) => d.targetY).strength(0.78))
      .force(
        'collide',
        d3
          .forceCollide<SimNode>((d) => d.r + 1.35)
          .strength(0.92)
          .iterations(3)
      )
      .stop();

    for (let i = 0; i < 85; i++) {
      sim.tick();
    }
  }

  const bubbles: HRBubbleDatum[] = simNodes.map((s) => {
    const pad = s.r + 2;
    const clampedX = Math.max(innerLeft + pad * 0.6, Math.min(innerRight - pad * 0.6, s.x ?? s.targetX));
    const clampedY = Math.max(innerTop + pad * 0.6, Math.min(innerBottom - pad * 0.6, s.y ?? s.targetY));
    return {
      node: s.node,
      x: clampedX,
      y: clampedY,
      targetX: s.targetX,
      targetY: s.targetY,
      r: s.r,
    };
  });

  // Sort smaller & origin bubbles last so they always paint on top and stay easy to click
  bubbles.sort((a, b) => {
    if (a.node.isCurrentOrigin !== b.node.isCurrentOrigin) {
      return a.node.isCurrentOrigin ? 1 : -1;
    }
    return b.r - a.r;
  });

  return {
    width,
    height,
    margin,
    xPositions,
    yTicks,
    bubbles,
  };
}

export interface PackClassCluster {
  spectralClass: SpectralClassKey;
  colorHex: string;
  count: number;
  x: number;
  y: number;
  r: number;
}

export interface PackStarBubble {
  node: StarClusterNode;
  x: number;
  y: number;
  r: number;
}

export interface ClassPackGeometry {
  width: number;
  height: number;
  clusters: PackClassCluster[];
  bubbles: PackStarBubble[];
}

interface PackTreeDatum {
  id: string;
  spectralClass?: SpectralClassKey;
  colorHex?: string;
  node?: StarClusterNode;
  value?: number;
  children?: PackTreeDatum[];
}

/**
 * Computes a D3 hierarchical circle-packing layout (`d3.pack`) grouping stars by
 * spectral class, with bubble size monotonically weighted by stellar luminosity.
 */
export function computeClassPackLayout(
  dataset: StarClusterChartDataset,
  width = 328,
  height = 178
): ClassPackGeometry {
  const rootData: PackTreeDatum = {
    id: 'root',
    children: dataset.activeBuckets.map((bucket) => ({
      id: `class-${bucket.spectralClass}`,
      spectralClass: bucket.spectralClass,
      colorHex: bucket.meta.colorHex,
      children: bucket.nodes.map((node) => ({
        id: node.star.id,
        spectralClass: bucket.spectralClass,
        colorHex: node.colorHex,
        node,
        value: computePackLuminosityWeight(node.star.luminositySolar),
      })),
    })),
  };

  if (!rootData.children || rootData.children.length === 0) {
    return { width, height, clusters: [], bubbles: [] };
  }

  const hierarchy = d3
    .hierarchy<PackTreeDatum>(rootData)
    .sum((d) => d.value ?? 0)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

  const packLayout = d3
    .pack<PackTreeDatum>()
    .size([width - 12, height - 12])
    .padding((node) => (node.depth === 0 ? 7 : 2.2));

  const packed = packLayout(hierarchy);
  const offsetX = 6;
  const offsetY = 6;

  const clusters: PackClassCluster[] = [];
  const bubbles: PackStarBubble[] = [];

  for (const desc of packed.descendants()) {
    if (desc.depth === 1 && desc.data.spectralClass) {
      clusters.push({
        spectralClass: desc.data.spectralClass,
        colorHex: desc.data.colorHex ?? '#94a3b8',
        count: desc.children?.length ?? 0,
        x: desc.x + offsetX,
        y: desc.y + offsetY,
        r: desc.r,
      });
    } else if (desc.depth === 2 && desc.data.node) {
      bubbles.push({
        node: desc.data.node,
        x: desc.x + offsetX,
        y: desc.y + offsetY,
        r: Math.max(3, desc.r),
      });
    }
  }

  bubbles.sort((a, b) => {
    if (a.node.isCurrentOrigin !== b.node.isCurrentOrigin) {
      return a.node.isCurrentOrigin ? 1 : -1;
    }
    return b.r - a.r;
  });

  return { width, height, clusters, bubbles };
}
