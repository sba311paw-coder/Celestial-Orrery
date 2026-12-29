import React, { useEffect, useMemo, useRef, useState } from 'react';
import { withKey } from '../native/keyHints';
import * as d3 from 'd3';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Mountain,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  computeLagrangePotentialSurface,
  formatPotentialDeltaV,
  formatPotentialScientific,
  formatTimescaleDays,
  PotentialSurfaceCell,
} from '../data/lagrangePotentialSurface';
import {
  formatLagrangeDistanceKm,
  formatMassRatioScientific,
  LAGRANGE_TARGET_IDS,
  LagrangeTargetId,
  pickLagrangePathTargetPlanet,
} from '../data/lagrangePath';
import { StarSystemData } from '../data/systems';
import {
  clampLagrangeGlowIntensity,
  DEFAULT_LAGRANGE_GLOW_INTENSITY,
  LagrangeThresholdEntryEvent,
  MAX_LAGRANGE_GLOW_INTENSITY,
  MIN_LAGRANGE_GLOW_INTENSITY,
} from '../data/lagrangeNotifications';
import { usePhoneSheet, SheetCloseButton } from './SheetFold';

export interface LagrangePotentialOverlayProps {
  isOpen: boolean;
  system: StarSystemData;
  focusedBodyId: string | null;
  initialPointId?: LagrangeTargetId;
  activeLagrangeCrossings?: ReadonlyArray<LagrangeThresholdEntryEvent>;
  crossingGlowIntensity?: number;
  onChangeCrossingGlowIntensity?: (value: number) => void;
  onInspectInOrrery: (bodyId: string, enableLagrangePath: boolean) => void;
  onClose: () => void;
}

type SurfaceViewMode = 'surface-3d' | 'contours-2d';

const SURFACE_WIDTH = 740;
const SURFACE_HEIGHT = 312;
const SLICE_WIDTH = 740;
const SLICE_HEIGHT = 136;

const DEFAULT_YAW_DEG = -38;
const DEFAULT_PITCH_DEG = 34;

// Calibrated scientific perceptually-ordered ramp:
// deep gravity well (-1) -> cobalt -> teal equilibrium (0) -> warm amber rim (+1)
const POTENTIAL_COLOR_INTERPOLATOR = d3.interpolateRgbBasis([
  '#090e26',
  '#172b6e',
  '#0284c7',
  '#14b8a6',
  '#f59e0b',
  '#fef08a',
]);

function mapDisplayZToColor(displayZ: number): string {
  const t = Math.max(0, Math.min(1, (displayZ + 1) * 0.5));
  return POTENTIAL_COLOR_INTERPOLATOR(t);
}

interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
}

function projectIso3D(
  u: number,
  v: number,
  z: number,
  yawRad: number,
  pitchRad: number,
  cx: number,
  cy: number,
  scaleXY: number,
  scaleZ: number
): ProjectedPoint {
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  // Rotate in the horizontal orbital plane (u = dXi, v = dEta)
  const rx = u * cosY - v * sinY;
  const ry = u * sinY + v * cosY;

  // Tilt by camera pitch angle so vertical z (potential elevation) rises upward on screen
  const screenX = cx + rx * scaleXY;
  const screenY = cy + ry * sinP * scaleXY - z * cosP * scaleZ;
  const depth = ry * cosP + z * sinP;
  return { x: screenX, y: screenY, depth };
}

const EMPTY_LAGRANGE_CROSSINGS: LagrangeThresholdEntryEvent[] = [];

export const LagrangePotentialOverlay: React.FC<LagrangePotentialOverlayProps> = ({
  isOpen,
  system,
  focusedBodyId,
  initialPointId = 'L2',
  activeLagrangeCrossings = EMPTY_LAGRANGE_CROSSINGS,
  crossingGlowIntensity = DEFAULT_LAGRANGE_GLOW_INTENSITY,
  onChangeCrossingGlowIntensity,
  onInspectInOrrery,
  onClose,
}) => {
  const sheet = usePhoneSheet({ id: 'potentialWell', open: isOpen, onClose });
  const clampedGlow = clampLagrangeGlowIntensity(crossingGlowIntensity);
  const glowOpacity = Math.min(1.25, Math.pow(clampedGlow, 0.72));
  const [selectedPlanetId, setSelectedPlanetId] = useState<string>('');
  const [selectedPointId, setSelectedPointId] = useState<LagrangeTargetId>(initialPointId);
  const [viewMode, setViewMode] = useState<SurfaceViewMode>('surface-3d');
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [yawDeg, setYawDeg] = useState<number>(DEFAULT_YAW_DEG);
  const [pitchDeg, setPitchDeg] = useState<number>(DEFAULT_PITCH_DEG);
  const [hoveredCell, setHoveredCell] = useState<PotentialSurfaceCell | null>(null);
  const [hoveredSliceIdx, setHoveredSliceIdx] = useState<number | null>(null);

  const wasOpenRef = useRef<boolean>(false);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startYaw: number;
    startPitch: number;
  }>({ active: false, startX: 0, startY: 0, startYaw: DEFAULT_YAW_DEG, startPitch: DEFAULT_PITCH_DEG });

  const surfaceSvgRef = useRef<SVGSVGElement | null>(null);
  const sliceSvgRef = useRef<SVGSVGElement | null>(null);

  // Keep selected planet synced when opening or switching star systems
  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    const defaultPlanet = pickLagrangePathTargetPlanet(system, focusedBodyId);
    if (defaultPlanet) {
      setSelectedPlanetId((prev) => {
        const stillValid = system.planets.some((p) => p.id === prev);
        if (!stillValid || justOpened) {
          return defaultPlanet.id;
        }
        return prev;
      });
    }
    if (justOpened) {
      setSelectedPointId(initialPointId);
      setCollapsed(false);
    }
  }, [isOpen, system, focusedBodyId, initialPointId]);

  const activePlanet = useMemo(() => {
    return (
      system.planets.find((p) => p.id === selectedPlanetId) ??
      pickLagrangePathTargetPlanet(system, focusedBodyId) ??
      system.planets[0] ??
      null
    );
  }, [system, selectedPlanetId, focusedBodyId]);

  const surfaceData = useMemo(() => {
    if (!isOpen || !activePlanet) return null;
    return computeLagrangePotentialSurface(system, activePlanet, selectedPointId, 33);
  }, [isOpen, system, activePlanet, selectedPointId]);

  const activeCrossingsByPoint = useMemo(() => {
    const map: Partial<Record<LagrangeTargetId, LagrangeThresholdEntryEvent[]>> = {};
    for (const c of activeLagrangeCrossings) {
      if (c.systemId !== system.id) continue;
      if (activePlanet && c.secondaryBodyId !== activePlanet.id) continue;
      const list = map[c.pointId] ?? [];
      list.push(c);
      map[c.pointId] = list;
    }
    return map;
  }, [activeLagrangeCrossings, system.id, activePlanet]);

  const hasSelectedPointCrossing = (activeCrossingsByPoint[selectedPointId]?.length ?? 0) > 0;

  // Clear stale hover cells when switching system, planet, or Lagrange point
  useEffect(() => {
    setHoveredCell(null);
    setHoveredSliceIdx(null);
  }, [system.id, selectedPlanetId, selectedPointId, viewMode]);

  // =========================================================================
  // D3 VISUALIZATION 1: 3D Isometric Potential Surface OR 2D d3.contours() Map
  // =========================================================================
  useEffect(() => {
    if (!isOpen || collapsed || !surfaceData || !surfaceSvgRef.current) return;

    const svg = d3.select(surfaceSvgRef.current);
    svg.selectAll('*').remove();

    const { gridSize, cells, contourValues, pointId, isStable, bodyMarkers } = surfaceData;
    const accentHex = isStable ? '#34d399' : pointId === 'L3' ? '#fb7185' : '#fbbf24';
    const glowFilterId = `lagrange-crossing-glow-${pointId}`;

    // Shared SVG glow filter scaled smoothly by custom glow intensity
    const defs = svg.append('defs');
    const glowFilter = defs
      .append('filter')
      .attr('id', glowFilterId)
      .attr('x', '-80%')
      .attr('y', '-80%')
      .attr('width', '260%')
      .attr('height', '260%');
    glowFilter
      .append('feGaussianBlur')
      .attr('in', 'SourceGraphic')
      .attr('stdDeviation', (1.8 * clampedGlow).toFixed(2))
      .attr('result', 'blur');
    const merge = glowFilter.append('feMerge');
    merge.append('feMergeNode').attr('in', 'blur');
    merge.append('feMergeNode').attr('in', 'SourceGraphic');

    // Background technical frame
    svg
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', SURFACE_WIDTH)
      .attr('height', SURFACE_HEIGHT)
      .attr('fill', '#060a14');

    if (viewMode === 'surface-3d') {
      const yawRad = (yawDeg * Math.PI) / 180;
      const pitchRad = (pitchDeg * Math.PI) / 180;
      const cx = SURFACE_WIDTH * 0.5;
      const cy = SURFACE_HEIGHT * 0.54;
      const scaleXY = 148;
      const scaleZ = 78;
      const baseFloorZ = -1.12;

      const project = (u: number, v: number, z: number) =>
        projectIso3D(u, v, z, yawRad, pitchRad, cx, cy, scaleXY, scaleZ);

      // 1. Base Coordinate Reference Plane (at z = baseFloorZ)
      const floorGroup = svg.append('g').attr('class', 'floor-grid');
      const gridTicks = [-1, -0.5, 0, 0.5, 1];
      for (const t of gridTicks) {
        const a1 = project(t, -1, baseFloorZ);
        const a2 = project(t, 1, baseFloorZ);
        floorGroup
          .append('line')
          .attr('x1', a1.x)
          .attr('y1', a1.y)
          .attr('x2', a2.x)
          .attr('y2', a2.y)
          .attr('stroke', t === 0 ? '#334155' : '#1e293b')
          .attr('stroke-width', t === 0 ? 1.1 : 0.7)
          .attr('stroke-dasharray', t === 0 ? '3,3' : null);

        const b1 = project(-1, t, baseFloorZ);
        const b2 = project(1, t, baseFloorZ);
        floorGroup
          .append('line')
          .attr('x1', b1.x)
          .attr('y1', b1.y)
          .attr('x2', b2.x)
          .attr('y2', b2.y)
          .attr('stroke', t === 0 ? '#334155' : '#1e293b')
          .attr('stroke-width', t === 0 ? 1.1 : 0.7)
          .attr('stroke-dasharray', t === 0 ? '3,3' : null);
      }

      // Vertical depth scale pillar on back-left corner (-1, -1)
      const pillarBot = project(-1, -1, baseFloorZ);
      const pillarMid = project(-1, -1, 0);
      const pillarTop = project(-1, -1, 1.0);
      floorGroup
        .append('line')
        .attr('x1', pillarBot.x)
        .attr('y1', pillarBot.y)
        .attr('x2', pillarTop.x)
        .attr('y2', pillarTop.y)
        .attr('stroke', '#334155')
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '2,2');
      floorGroup
        .append('circle')
        .attr('cx', pillarMid.x)
        .attr('cy', pillarMid.y)
        .attr('r', 2)
        .attr('fill', '#94a3b8');
      floorGroup
        .append('text')
        .attr('x', pillarTop.x - 6)
        .attr('y', pillarTop.y + 3)
        .attr('text-anchor', 'end')
        .attr('fill', '#94a3b8')
        .attr('font-size', 9)
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text('+δU');
      floorGroup
        .append('text')
        .attr('x', pillarBot.x - 6)
        .attr('y', pillarBot.y + 3)
        .attr('text-anchor', 'end')
        .attr('fill', '#60a5fa')
        .attr('font-size', 9)
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text('−δU (well)');

      // Axis labels on floor edges
      const radLabelPos = project(1.18, 0, baseFloorZ);
      const tanLabelPos = project(0, 1.18, baseFloorZ);
      floorGroup
        .append('text')
        .attr('x', radLabelPos.x)
        .attr('y', radLabelPos.y + 3)
        .attr('text-anchor', 'middle')
        .attr('fill', '#38bdf8')
        .attr('font-size', 9.5)
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text('+Δξ Radial');
      floorGroup
        .append('text')
        .attr('x', tanLabelPos.x)
        .attr('y', tanLabelPos.y + 3)
        .attr('text-anchor', 'middle')
        .attr('fill', '#34d399')
        .attr('font-size', 9.5)
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text('+Δη Tangential');

      // 2. Pre-project all mesh vertices
      const projectedVerts: ProjectedPoint[] = new Array(cells.length);
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const u = (c.col / (gridSize - 1)) * 2 - 1;
        const v = (c.row / (gridSize - 1)) * 2 - 1;
        projectedVerts[i] = project(u, v, c.displayZ);
      }

      // 3. Build depth-sorted surface quads (Painter's Algorithm)
      interface SurfaceQuad {
        pointsStr: string;
        depth: number;
        avgZ: number;
        cell: PotentialSurfaceCell;
        crossesZero: boolean;
      }
      const quads: SurfaceQuad[] = [];
      for (let r = 0; r < gridSize - 1; r++) {
        for (let c = 0; c < gridSize - 1; c++) {
          const i00 = r * gridSize + c;
          const i10 = r * gridSize + (c + 1);
          const i11 = (r + 1) * gridSize + (c + 1);
          const i01 = (r + 1) * gridSize + c;

          const p00 = projectedVerts[i00];
          const p10 = projectedVerts[i10];
          const p11 = projectedVerts[i11];
          const p01 = projectedVerts[i01];

          const z00 = cells[i00].displayZ;
          const z10 = cells[i10].displayZ;
          const z11 = cells[i11].displayZ;
          const z01 = cells[i01].displayZ;

          const avgZ = 0.25 * (z00 + z10 + z11 + z01);
          const minZ = Math.min(z00, z10, z11, z01);
          const maxZ = Math.max(z00, z10, z11, z01);
          const crossesZero = minZ <= 0 && maxZ >= 0;

          quads.push({
            pointsStr: `${p00.x.toFixed(1)},${p00.y.toFixed(1)} ${p10.x.toFixed(1)},${p10.y.toFixed(1)} ${p11.x.toFixed(1)},${p11.y.toFixed(1)} ${p01.x.toFixed(1)},${p01.y.toFixed(1)}`,
            depth: 0.25 * (p00.depth + p10.depth + p11.depth + p01.depth),
            avgZ,
            cell: cells[i00],
            crossesZero,
          });
        }
      }

      // Draw far-to-near (larger depth is closer or farther depending on basis; in our projection ry*cosP+z*sinP,
      // smaller depth is further away in screen Y so sort ascending)
      quads.sort((a, b) => a.depth - b.depth);

      const meshGroup = svg.append('g').attr('class', 'potential-mesh');
      meshGroup
        .selectAll('polygon')
        .data(quads)
        .enter()
        .append('polygon')
        .attr('points', (d) => d.pointsStr)
        .attr('fill', (d) => mapDisplayZToColor(d.avgZ))
        .attr('fill-opacity', 0.92)
        .attr('stroke', (d) =>
          d.crossesZero ? 'rgba(255,255,255,0.52)' : 'rgba(15,23,42,0.48)'
        )
        .attr('stroke-width', (d) => (d.crossesZero ? 1.05 : 0.55))
        .style('cursor', 'crosshair')
        .on('mouseenter', function (_, d) {
          d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1.6);
          setHoveredCell(d.cell);
        })
        .on('mouseleave', function (_, d) {
          d3.select(this)
            .attr('stroke', d.crossesZero ? 'rgba(255,255,255,0.52)' : 'rgba(15,23,42,0.48)')
            .attr('stroke-width', d.crossesZero ? 1.05 : 0.55);
        });

      // 4. Overlay principal radial (dEta=0) and tangential (dXi=0) curves right on top of the 3D surface
      const midIdx = Math.floor(gridSize / 2);
      const radialPts: string[] = [];
      const tanPts: string[] = [];
      for (let i = 0; i < gridSize; i++) {
        const rp = projectedVerts[midIdx * gridSize + i];
        radialPts.push(`${rp.x.toFixed(1)},${rp.y.toFixed(1)}`);
        const tp = projectedVerts[i * gridSize + midIdx];
        tanPts.push(`${tp.x.toFixed(1)},${tp.y.toFixed(1)}`);
      }
      svg
        .append('polyline')
        .attr('points', radialPts.join(' '))
        .attr('fill', 'none')
        .attr('stroke', '#38bdf8')
        .attr('stroke-width', 1.8)
        .attr('stroke-opacity', 0.9)
        .attr('pointer-events', 'none');
      svg
        .append('polyline')
        .attr('points', tanPts.join(' '))
        .attr('fill', 'none')
        .attr('stroke', '#34d399')
        .attr('stroke-width', 1.6)
        .attr('stroke-dasharray', '4,3')
        .attr('stroke-opacity', 0.9)
        .attr('pointer-events', 'none');

      // 5. Equilibrium Drop-Pin & Label at L_k (0, 0, 0)
      const eqFloor = project(0, 0, baseFloorZ);
      const eqSurface = project(0, 0, 0);
      const pinGroup = svg.append('g').attr('pointer-events', 'none');
      pinGroup
        .append('line')
        .attr('x1', eqFloor.x)
        .attr('y1', eqFloor.y)
        .attr('x2', eqSurface.x)
        .attr('y2', eqSurface.y)
        .attr('stroke', accentHex)
        .attr('stroke-width', 1.3)
        .attr('stroke-dasharray', '3,2');
      if (hasSelectedPointCrossing) {
        pinGroup
          .append('circle')
          .attr('cx', eqSurface.x)
          .attr('cy', eqSurface.y)
          .attr('r', 10)
          .attr('fill', 'none')
          .attr('stroke', accentHex)
          .attr('stroke-width', 1.6 + 0.35 * clampedGlow)
          .attr('filter', `url(#${glowFilterId})`)
          .attr('class', 'lagrange-svg-ring-pulse');
        pinGroup
          .append('circle')
          .attr('cx', eqSurface.x)
          .attr('cy', eqSurface.y)
          .attr('r', 10)
          .attr('fill', 'none')
          .attr('stroke', accentHex)
          .attr('stroke-width', 1.15 + 0.25 * clampedGlow)
          .attr('filter', `url(#${glowFilterId})`)
          .attr('class', 'lagrange-svg-ring-pulse-delayed');
      }
      pinGroup
        .append('circle')
        .attr('cx', eqSurface.x)
        .attr('cy', eqSurface.y)
        .attr('r', 5)
        .attr('fill', '#0a0f1c')
        .attr('stroke', accentHex)
        .attr('stroke-width', 2)
        .attr('filter', hasSelectedPointCrossing ? `url(#${glowFilterId})` : null);
      pinGroup
        .append('text')
        .attr('x', eqSurface.x + 10)
        .attr('y', eqSurface.y - 8)
        .attr('fill', accentHex)
        .attr('font-size', 11)
        .attr('font-weight', 700)
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text(`${pointId} (δU = 0)`);

      // 6. Nearby Body Gravity Funnel Marker (e.g. Planet M2 plunging into well beside L1/L2)
      for (const bm of bodyMarkers) {
        if (!bm.inWindow) continue;
        const clampedU = Math.max(-0.96, Math.min(0.96, bm.u));
        const clampedV = Math.max(-0.96, Math.min(0.96, bm.v));
        const bPos = project(clampedU, clampedV, -0.96);
        pinGroup
          .append('circle')
          .attr('cx', bPos.x)
          .attr('cy', bPos.y)
          .attr('r', 5.5)
          .attr('fill', bm.color)
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 1.2);
        pinGroup
          .append('text')
          .attr('x', bPos.x)
          .attr('y', bPos.y + 15)
          .attr('text-anchor', 'middle')
          .attr('fill', '#e2e8f0')
          .attr('font-size', 9.5)
          .attr('font-weight', 600)
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
          .text(`${bm.name} (${bm.id})`);
      }
    } else {
      // =====================================================================
      // MODE 2: 2D Topographic Iso-Potential Contour Map via d3.contours()
      // =====================================================================
      const margin = { top: 20, right: 24, bottom: 38, left: 66 };
      const plotSize = Math.min(
        SURFACE_WIDTH - margin.left - margin.right - 170,
        SURFACE_HEIGHT - margin.top - margin.bottom
      );
      const plotLeft = Math.round((SURFACE_WIDTH - plotSize) * 0.5);
      const plotTop = margin.top;

      const thresholds = d3.range(-0.95, 0.96, 0.11);
      const contourGen = d3.contours().size([gridSize, gridSize]).thresholds(thresholds);
      const contours = contourGen(contourValues);

      // Scale grid coordinates [0..gridSize] -> [0..plotSize] with y flipped (+eta upward)
      const cellScale = plotSize / gridSize;
      const projection = d3.geoTransform({
        point(x, y) {
          this.stream.point(plotLeft + x * cellScale, plotTop + (gridSize - y) * cellScale);
        },
      });
      const pathGen = d3.geoPath(projection);

      // Clip path to crisp plot square
      const clipId = `lagrange-contour-clip-${pointId}`;
      svg
        .append('defs')
        .append('clipPath')
        .attr('id', clipId)
        .append('rect')
        .attr('x', plotLeft)
        .attr('y', plotTop)
        .attr('width', plotSize)
        .attr('height', plotSize);

      // Base well color fill under contours
      svg
        .append('rect')
        .attr('x', plotLeft)
        .attr('y', plotTop)
        .attr('width', plotSize)
        .attr('height', plotSize)
        .attr('fill', mapDisplayZToColor(-1));

      const contourGroup = svg.append('g').attr('clip-path', `url(#${clipId})`);
      contourGroup
        .selectAll('path.band')
        .data(contours)
        .enter()
        .append('path')
        .attr('class', 'band')
        .attr('d', (d) => pathGen(d) ?? '')
        .attr('fill', (d) => mapDisplayZToColor(d.value))
        .attr('stroke', 'rgba(15,23,42,0.52)')
        .attr('stroke-width', 0.65);

      // Exact critical equilibrium contour (deltaU = 0 / C_J = C_J(L_k))
      const zeroContour = d3.contours().size([gridSize, gridSize]).thresholds([0])(contourValues);
      contourGroup
        .selectAll('path.zero-sep')
        .data(zeroContour)
        .enter()
        .append('path')
        .attr('class', 'zero-sep')
        .attr('d', (d) => pathGen(d) ?? '')
        .attr('fill', 'none')
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 1.65)
        .attr('stroke-dasharray', '4,3')
        .attr('stroke-opacity', 0.92);

      // Principal cross-section reference axes
      const xScale = d3
        .scaleLinear()
        .domain([-surfaceData.windowHalfSpan, surfaceData.windowHalfSpan])
        .range([plotLeft, plotLeft + plotSize]);
      const yScale = d3
        .scaleLinear()
        .domain([-surfaceData.windowHalfSpan, surfaceData.windowHalfSpan])
        .range([plotTop + plotSize, plotTop]);

      const cxPx = xScale(0);
      const cyPx = yScale(0);
      contourGroup
        .append('line')
        .attr('x1', plotLeft)
        .attr('y1', cyPx)
        .attr('x2', plotLeft + plotSize)
        .attr('y2', cyPx)
        .attr('stroke', '#38bdf8')
        .attr('stroke-opacity', 0.55)
        .attr('stroke-width', 1);
      contourGroup
        .append('line')
        .attr('x1', cxPx)
        .attr('y1', plotTop)
        .attr('x2', cxPx)
        .attr('y2', plotTop + plotSize)
        .attr('stroke', '#34d399')
        .attr('stroke-opacity', 0.55)
        .attr('stroke-dasharray', '3,3')
        .attr('stroke-width', 1);

      // Equilibrium reticle at center (with pulsing threshold wave when crossed)
      if (hasSelectedPointCrossing) {
        contourGroup
          .append('circle')
          .attr('cx', cxPx)
          .attr('cy', cyPx)
          .attr('r', 11)
          .attr('fill', 'none')
          .attr('stroke', accentHex)
          .attr('stroke-width', 1.6 + 0.35 * clampedGlow)
          .attr('filter', `url(#${glowFilterId})`)
          .attr('class', 'lagrange-svg-ring-pulse');
        contourGroup
          .append('circle')
          .attr('cx', cxPx)
          .attr('cy', cyPx)
          .attr('r', 11)
          .attr('fill', 'none')
          .attr('stroke', accentHex)
          .attr('stroke-width', 1.15 + 0.25 * clampedGlow)
          .attr('filter', `url(#${glowFilterId})`)
          .attr('class', 'lagrange-svg-ring-pulse-delayed');
      }
      contourGroup
        .append('circle')
        .attr('cx', cxPx)
        .attr('cy', cyPx)
        .attr('r', 5)
        .attr('fill', '#0a0f1c')
        .attr('stroke', accentHex)
        .attr('stroke-width', 2)
        .attr('filter', hasSelectedPointCrossing ? `url(#${glowFilterId})` : null);
      contourGroup
        .append('text')
        .attr('x', cxPx + 8)
        .attr('y', cyPx - 7)
        .attr('fill', accentHex)
        .attr('font-size', 11)
        .attr('font-weight', 700)
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text(pointId);

      // Nearby body markers inside window
      for (const bm of bodyMarkers) {
        if (!bm.inWindow) continue;
        const bx = xScale(bm.u * surfaceData.windowHalfSpan);
        const by = yScale(bm.v * surfaceData.windowHalfSpan);
        contourGroup
          .append('circle')
          .attr('cx', bx)
          .attr('cy', by)
          .attr('r', 5.5)
          .attr('fill', bm.color)
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 1.2);
        contourGroup
          .append('text')
          .attr('x', bx)
          .attr('y', by - 9)
          .attr('text-anchor', 'middle')
          .attr('fill', '#f8fafc')
          .attr('font-size', 9.5)
          .attr('font-weight', 600)
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
          .text(bm.name);
      }

      // Outer border & D3 Axes
      svg
        .append('rect')
        .attr('x', plotLeft)
        .attr('y', plotTop)
        .attr('width', plotSize)
        .attr('height', plotSize)
        .attr('fill', 'none')
        .attr('stroke', '#334155')
        .attr('stroke-width', 1);

      const xAxis = d3
        .axisBottom(xScale)
        .ticks(5)
        .tickFormat((d) => `${Number(d) >= 0 ? '+' : ''}${Number(d).toFixed(surfaceData.windowHalfSpan < 0.05 ? 3 : 2)}`);
      const yAxis = d3
        .axisLeft(yScale)
        .ticks(5)
        .tickFormat((d) => `${Number(d) >= 0 ? '+' : ''}${Number(d).toFixed(surfaceData.windowHalfSpan < 0.05 ? 3 : 2)}`);

      const xAxisG = svg
        .append('g')
        .attr('transform', `translate(0,${plotTop + plotSize})`)
        .call(xAxis);
      xAxisG.selectAll('text').attr('fill', '#94a3b8').attr('font-size', 9).attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
      xAxisG.selectAll('path, line').attr('stroke', '#334155');

      const yAxisG = svg.append('g').attr('transform', `translate(${plotLeft},0)`).call(yAxis);
      yAxisG.selectAll('text').attr('fill', '#94a3b8').attr('font-size', 9).attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
      yAxisG.selectAll('path, line').attr('stroke', '#334155');

      svg
        .append('text')
        .attr('x', plotLeft + plotSize * 0.5)
        .attr('y', SURFACE_HEIGHT - 6)
        .attr('text-anchor', 'middle')
        .attr('fill', '#38bdf8')
        .attr('font-size', 9.5)
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text(`Δξ Radial Offset (±${formatLagrangeDistanceKm(surfaceData.windowHalfSpanKm)})`);

      svg
        .append('text')
        .attr('transform', `translate(${plotLeft - 48},${plotTop + plotSize * 0.5}) rotate(-90)`)
        .attr('text-anchor', 'middle')
        .attr('fill', '#34d399')
        .attr('font-size', 9.5)
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
        .text('Δη Tangential (a = 1)');

      // Interactive crosshair hover overlay
      const hoverV = svg
        .append('line')
        .attr('y1', plotTop)
        .attr('y2', plotTop + plotSize)
        .attr('stroke', '#e2e8f0')
        .attr('stroke-width', 0.8)
        .attr('stroke-dasharray', '2,2')
        .style('opacity', 0)
        .attr('pointer-events', 'none');
      const hoverH = svg
        .append('line')
        .attr('x1', plotLeft)
        .attr('x2', plotLeft + plotSize)
        .attr('stroke', '#e2e8f0')
        .attr('stroke-width', 0.8)
        .attr('stroke-dasharray', '2,2')
        .style('opacity', 0)
        .attr('pointer-events', 'none');

      svg
        .append('rect')
        .attr('x', plotLeft)
        .attr('y', plotTop)
        .attr('width', plotSize)
        .attr('height', plotSize)
        .attr('fill', 'transparent')
        .style('cursor', 'crosshair')
        .on('mousemove', function (event: MouseEvent) {
          const [mx, my] = d3.pointer(event, this);
          const normX = Math.max(0, Math.min(1, (mx - plotLeft) / plotSize));
          const normY = Math.max(0, Math.min(1, 1 - (my - plotTop) / plotSize));
          const col = Math.min(gridSize - 1, Math.max(0, Math.round(normX * (gridSize - 1))));
          const row = Math.min(gridSize - 1, Math.max(0, Math.round(normY * (gridSize - 1))));
          const cell = cells[row * gridSize + col];
          if (cell) {
            hoverV.attr('x1', mx).attr('x2', mx).style('opacity', 0.75);
            hoverH.attr('y1', my).attr('y2', my).style('opacity', 0.75);
            setHoveredCell(cell);
          }
        })
        .on('mouseleave', () => {
          hoverV.style('opacity', 0);
          hoverH.style('opacity', 0);
          setHoveredCell(null);
        });
    }
  }, [
    isOpen,
    collapsed,
    surfaceData,
    viewMode,
    yawDeg,
    pitchDeg,
    hasSelectedPointCrossing,
    clampedGlow,
  ]);

  // =========================================================================
  // D3 VISUALIZATION 2: Radial (ξ) vs. Tangential (η) Depth Cross-Section
  // =========================================================================
  useEffect(() => {
    if (!isOpen || collapsed || !surfaceData || !sliceSvgRef.current) return;

    const svg = d3.select(sliceSvgRef.current);
    svg.selectAll('*').remove();

    const margin = { top: 16, right: 20, bottom: 26, left: 52 };
    const innerW = SLICE_WIDTH - margin.left - margin.right;
    const innerH = SLICE_HEIGHT - margin.top - margin.bottom;

    svg
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', SLICE_WIDTH)
      .attr('height', SLICE_HEIGHT)
      .attr('fill', '#060a14');

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const xScale = d3.scaleLinear().domain([-1, 1]).range([0, innerW]);
    const yScale = d3.scaleLinear().domain([-1.05, 1.05]).range([innerH, 0]);

    // Horizontal gridlines
    const yTicks = [-1, -0.5, 0, 0.5, 1];
    g.selectAll('line.hgrid')
      .data(yTicks)
      .enter()
      .append('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', (d) => (d === 0 ? '#475569' : '#1e293b'))
      .attr('stroke-width', (d) => (d === 0 ? 1.1 : 0.7))
      .attr('stroke-dasharray', (d) => (d === 0 ? '4,3' : null));

    // Vertical centerline at L_k (t = 0)
    g.append('line')
      .attr('x1', xScale(0))
      .attr('x2', xScale(0))
      .attr('y1', 0)
      .attr('y2', innerH)
      .attr('stroke', '#334155')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2,2');

    // Area under radial well drop-off relative to equilibrium level (y = 0)
    const radialArea = d3
      .area<typeof surfaceData.radialProfile[number]>()
      .x((d) => xScale(d.t))
      .y0(yScale(0))
      .y1((d) => yScale(d.displayZ))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(surfaceData.radialProfile)
      .attr('d', radialArea)
      .attr('fill', 'rgba(56, 189, 248, 0.12)');

    // Radial slice line (solid sky-400)
    const lineGen = d3
      .line<typeof surfaceData.radialProfile[number]>()
      .x((d) => xScale(d.t))
      .y((d) => yScale(d.displayZ))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(surfaceData.radialProfile)
      .attr('d', lineGen)
      .attr('fill', 'none')
      .attr('stroke', '#38bdf8')
      .attr('stroke-width', 2);

    // Tangential slice line (dashed emerald-400)
    g.append('path')
      .datum(surfaceData.tangentialProfile)
      .attr('d', lineGen)
      .attr('fill', 'none')
      .attr('stroke', '#34d399')
      .attr('stroke-width', 1.8)
      .attr('stroke-dasharray', '5,3');

    // Equilibrium point dot at (0, 0)
    const eqAccent = surfaceData.isStable
      ? '#34d399'
      : surfaceData.pointId === 'L3'
        ? '#fb7185'
        : '#fbbf24';
    g.append('circle')
      .attr('cx', xScale(0))
      .attr('cy', yScale(0))
      .attr('r', 4)
      .attr('fill', '#0a0f1c')
      .attr('stroke', eqAccent)
      .attr('stroke-width', 1.8);

    // Axes
    const xAxis = d3
      .axisBottom(xScale)
      .tickValues([-1, -0.5, 0, 0.5, 1])
      .tickFormat((d) => {
        const v = Number(d);
        if (v === 0) return surfaceData.pointId;
        const km = Math.abs(v * surfaceData.windowHalfSpanKm);
        return `${v < 0 ? '−' : '+'}${formatLagrangeDistanceKm(km)}`;
      });
    const xAxisG = g.append('g').attr('transform', `translate(0,${innerH})`).call(xAxis);
    xAxisG
      .selectAll('text')
      .attr('fill', '#94a3b8')
      .attr('font-size', 9)
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
    xAxisG.selectAll('path, line').attr('stroke', '#334155');

    const yAxis = d3
      .axisLeft(yScale)
      .tickValues([-1, 0, 1])
      .tickFormat((d) => (Number(d) === 0 ? 'L eq' : Number(d) < 0 ? 'Well' : 'Rim'));
    const yAxisG = g.append('g').call(yAxis);
    yAxisG
      .selectAll('text')
      .attr('fill', '#94a3b8')
      .attr('font-size', 9)
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
    yAxisG.selectAll('path, line').attr('stroke', '#334155');

    // Interactive vertical hover cursor
    const cursorLine = g
      .append('line')
      .attr('y1', 0)
      .attr('y2', innerH)
      .attr('stroke', '#e2e8f0')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2,2')
      .style('opacity', 0)
      .attr('pointer-events', 'none');
    const dotRad = g
      .append('circle')
      .attr('r', 3.5)
      .attr('fill', '#38bdf8')
      .style('opacity', 0)
      .attr('pointer-events', 'none');
    const dotTan = g
      .append('circle')
      .attr('r', 3.5)
      .attr('fill', '#34d399')
      .style('opacity', 0)
      .attr('pointer-events', 'none');

    g.append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', function (event: MouseEvent) {
        const [mx] = d3.pointer(event, this);
        const t = Math.max(-1, Math.min(1, xScale.invert(mx)));
        const idx = Math.round(((t + 1) * 0.5) * (surfaceData.radialProfile.length - 1));
        const rPt = surfaceData.radialProfile[idx];
        const tPt = surfaceData.tangentialProfile[idx];
        if (rPt && tPt) {
          const px = xScale(rPt.t);
          cursorLine.attr('x1', px).attr('x2', px).style('opacity', 0.8);
          dotRad.attr('cx', px).attr('cy', yScale(rPt.displayZ)).style('opacity', 1);
          dotTan.attr('cx', px).attr('cy', yScale(tPt.displayZ)).style('opacity', 1);
          setHoveredSliceIdx(idx);
        }
      })
      .on('mouseleave', () => {
        cursorLine.style('opacity', 0);
        dotRad.style('opacity', 0);
        dotTan.style('opacity', 0);
        setHoveredSliceIdx(null);
      });
  }, [isOpen, collapsed, surfaceData]);

  if (!isOpen || !surfaceData || !activePlanet) return null;

  const handlePointerDown3D = (e: React.PointerEvent<SVGSVGElement>) => {
    if (viewMode !== 'surface-3d' || e.button !== 0) return;
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startYaw: yawDeg,
      startPitch: pitchDeg,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture unavailable
    }
  };

  const handlePointerMove3D = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    setYawDeg(dragStateRef.current.startYaw + dx * 0.45);
    setPitchDeg(Math.max(12, Math.min(76, dragStateRef.current.startPitch + dy * 0.35)));
  };

  const handlePointerUp3D = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
  };

  const hoveredSliceRad =
    hoveredSliceIdx !== null ? surfaceData.radialProfile[hoveredSliceIdx] : null;
  const hoveredSliceTan =
    hoveredSliceIdx !== null ? surfaceData.tangentialProfile[hoveredSliceIdx] : null;

  const stabilityGlyph = surfaceData.isStable ? '●' : '◆';
  const stabilityColorClass = surfaceData.isStable
    ? 'text-emerald-300'
    : surfaceData.pointId === 'L3'
      ? 'text-rose-300'
      : 'text-amber-300';

  return (
    <section
      {...sheet.rootProps}
      style={sheet.style}
      aria-label="Lagrange Stability Potential Surface Visualization"
      className="pointer-events-auto fixed top-[var(--hud-top,94px)] left-1/2 -translate-x-1/2 z-30 w-[min(780px,calc(100vw-1.25rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] max-h-[calc(100dvh-var(--hud-top,94px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-slate-800/95 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden"
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90">
        <div className="flex items-center gap-2.5 min-w-0">
          <Mountain className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-white whitespace-nowrap shrink-0">
            Lagrange Potential Surface
          </h2>
          <span className="hidden sm:inline font-mono-tabular text-[11px] text-slate-400 truncate">
            {surfaceData.primaryName} – {surfaceData.secondaryName} · {surfaceData.pointId} · μ=
            {formatMassRatioScientific(surfaceData.muPhys)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!collapsed && (
            <div
              role="group"
              aria-label="Potential surface projection mode"
              className="flex items-center rounded-md border border-slate-800 bg-slate-950/90 p-0.5 text-[11px]"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'surface-3d'}
                onClick={() => setViewMode('surface-3d')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 ${
                  viewMode === 'surface-3d'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                3D Well Surface
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'contours-2d'}
                onClick={() => setViewMode('contours-2d')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 ${
                  viewMode === 'contours-2d'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                2D Contours
              </button>
            </div>
          )}

          {sheet.foldButton}
          {!sheet.isPhone && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand potential surface' : 'Collapse potential surface'}
              title={collapsed ? 'Expand overlay' : 'Collapse overlay'}
              className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70"
            >
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          )}

          <SheetCloseButton
            type="button"
            onClick={onClose}
            aria-label="Close Lagrange potential surface overlay"
            title={withKey('Close', 'Shift+U')}
            className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70"
          >
            <X className="w-3.5 h-3.5" />
          </SheetCloseButton>
        </div>
      </div>

      {!collapsed && (
        <div className="min-h-0 flex-1 overflow-y-auto orrery-scroll">
          {/* Controls Strip: Secondary Planet Selector + L1–L5 Target Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800/80 bg-slate-950/60">
            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="lagrange-potential-planet-select"
                className="text-[11px] text-slate-400 whitespace-nowrap"
              >
                Primary Pair:
              </label>
              <span className="font-mono-tabular text-[11px] text-amber-200 whitespace-nowrap">
                {system.star.name} –
              </span>
              <select
                id="lagrange-potential-planet-select"
                value={activePlanet.id}
                onChange={(e) => setSelectedPlanetId(e.target.value)}
                className="rounded-md border border-slate-700/90 bg-slate-900 px-2 py-1 text-xs font-medium text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 cursor-pointer"
              >
                {system.planets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.semiMajorAxisAU.toFixed(2)} AU)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Select Lagrange point to plot stability potential surface"
                className="flex items-center gap-1 font-mono-tabular"
              >
                {LAGRANGE_TARGET_IDS.map((lId) => {
                  const active = selectedPointId === lId;
                  const isEquilateral = lId === 'L4' || lId === 'L5';
                  const crossingCount = activeCrossingsByPoint[lId]?.length ?? 0;
                  const accentColor = isEquilateral
                    ? '#34d399'
                    : lId === 'L3'
                      ? '#fb7185'
                      : '#fbbf24';
                  return (
                    <button
                      key={lId}
                      type="button"
                      aria-pressed={active}
                      aria-label={
                        crossingCount > 0
                          ? `${lId} — ${crossingCount} active potential threshold crossing`
                          : lId
                      }
                      onClick={() => setSelectedPointId(lId)}
                      className={`relative inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 ${
                        active
                          ? isEquilateral
                            ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                            : 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                          : crossingCount > 0
                            ? 'border-cyan-400/60 bg-cyan-500/12 text-white'
                            : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-100 hover:border-slate-600'
                      }`}
                    >
                      {crossingCount > 0 && (
                        <span
                          className="relative inline-flex items-center justify-center w-2 h-2 shrink-0"
                          aria-hidden="true"
                          style={
                            {
                              '--lagrange-glow-intensity': String(clampedGlow),
                              '--lagrange-glow-opacity': String(glowOpacity),
                            } as React.CSSProperties
                          }
                        >
                          <span
                            className="absolute inset-0 rounded-full border lagrange-threshold-ring-pulse"
                            style={{
                              borderColor: accentColor,
                              boxShadow: `0 0 ${Math.round(3 + clampedGlow * 4)}px ${accentColor}`,
                            }}
                          />
                          <span
                            className="w-1.5 h-1.5 rounded-full lagrange-core-breathe"
                            style={{
                              backgroundColor: accentColor,
                              boxShadow: `0 0 ${Math.round(2 + clampedGlow * 3.5)}px ${accentColor}`,
                            }}
                          />
                        </span>
                      )}
                      <span>{lId}</span>
                    </button>
                  );
                })}
              </div>

              {onChangeCrossingGlowIntensity && (
                <label
                  htmlFor="potential-overlay-crossing-glow-slider"
                  className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-800/90 bg-slate-900/80 text-caption-2 text-slate-300 whitespace-nowrap shrink-0"
                  title="Customize Lagrange crossing pulse glow intensity"
                >
                  <span className="text-slate-400">Pulse Glow</span>
                  <input
                    id="potential-overlay-crossing-glow-slider"
                    type="range"
                    min={MIN_LAGRANGE_GLOW_INTENSITY}
                    max={MAX_LAGRANGE_GLOW_INTENSITY}
                    step={0.05}
                    value={clampedGlow}
                    aria-label="Lagrange crossing pulse glow intensity"
                    onChange={(e) => onChangeCrossingGlowIntensity(Number(e.target.value))}
                    className="orrery-slider w-12"
                  />
                  <button
                    type="button"
                    onDoubleClick={() =>
                      onChangeCrossingGlowIntensity(DEFAULT_LAGRANGE_GLOW_INTENSITY)
                    }
                    title="Double-click to reset pulse glow to 100%"
                    className="font-mono-tabular text-caption-2 font-semibold text-amber-300 w-8 text-right cursor-pointer hover:underline"
                  >
                    {Math.round(clampedGlow * 100)}%
                  </button>
                </label>
              )}

              {viewMode === 'surface-3d' &&
                (Math.abs(yawDeg - DEFAULT_YAW_DEG) > 1 ||
                  Math.abs(pitchDeg - DEFAULT_PITCH_DEG) > 1) && (
                  <button
                    type="button"
                    onClick={() => {
                      setYawDeg(DEFAULT_YAW_DEG);
                      setPitchDeg(DEFAULT_PITCH_DEG);
                    }}
                    title="Reset 3D surface camera angle"
                    className="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700/80 bg-slate-900 text-caption-2 text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset Angle</span>
                  </button>
                )}
            </div>
          </div>

          {/* Smoothly entering Live Threshold Crossing Alert Strip when spacecraft/body crosses selected L_k */}
          {hasSelectedPointCrossing && activeCrossingsByPoint[selectedPointId] && (
            <div
              role="status"
              aria-live="polite"
              style={
                {
                  '--lagrange-glow-intensity': String(clampedGlow),
                  '--lagrange-glow-opacity': String(glowOpacity),
                } as React.CSSProperties
              }
              className="lagrange-crossing-banner-enter flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 border-b border-slate-800/85 bg-slate-900/85 text-[11px]"
            >
              {activeCrossingsByPoint[selectedPointId]!.slice(0, 1).map((crossing) => (
                <React.Fragment key={crossing.key}>
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="relative inline-flex items-center justify-center w-3 h-3 shrink-0"
                      aria-hidden="true"
                    >
                      <span
                        className="absolute inset-0 rounded-full border lagrange-threshold-ring-pulse"
                        style={{
                          borderColor: crossing.accentHex,
                          boxShadow: `0 0 ${Math.round(3 + clampedGlow * 4.5)}px ${crossing.accentHex}`,
                        }}
                      />
                      <span
                        className="absolute inset-0 rounded-full border lagrange-threshold-ring-pulse-delayed"
                        style={{
                          borderColor: crossing.accentHex,
                        }}
                      />
                      <span
                        className="w-1.5 h-1.5 rounded-full lagrange-core-breathe"
                        style={{
                          backgroundColor: crossing.accentHex,
                          boxShadow: `0 0 ${Math.round(2 + clampedGlow * 3.5)}px ${crossing.accentHex}`,
                        }}
                      />
                    </span>
                    <span className="font-semibold text-white truncate">
                      {crossing.entityName}
                    </span>
                    <span className="text-slate-400 whitespace-nowrap">
                      {crossing.phase === 'captured'
                        ? `captured inside ${crossing.pointId} well`
                        : `crossing ${crossing.pointId} potential threshold`}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-caption-2 text-slate-300 whitespace-nowrap">
                    Depth {crossing.potentialCrossingPct}% · {formatLagrangeDistanceKm(crossing.distanceKm)}
                  </div>
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Primary D3 Potential Surface Viewport */}
          <div
            className="relative border-b border-slate-800/85"
            style={
              {
                '--lagrange-glow-intensity': String(clampedGlow),
                '--lagrange-glow-opacity': String(glowOpacity),
              } as React.CSSProperties
            }
          >
            <svg
              ref={surfaceSvgRef}
              viewBox={`0 0 ${SURFACE_WIDTH} ${SURFACE_HEIGHT}`}
              onPointerDown={handlePointerDown3D}
              onPointerMove={handlePointerMove3D}
              onPointerUp={handlePointerUp3D}
              onPointerCancel={handlePointerUp3D}
              className="w-full h-auto block select-none touch-none"
              role="img"
              aria-label={`D3 stability potential surface around ${surfaceData.pointId} in ${surfaceData.primaryName} and ${surfaceData.secondaryName}`}
            />

            {/* Top-left floating coordinate & probe telemetry readout */}
            <div className="pointer-events-none absolute top-2.5 left-3 flex flex-col gap-0.5 text-caption-2 font-mono-tabular">
              <div className="flex items-center gap-1.5 text-slate-200">
                <span className={`font-semibold ${stabilityColorClass}`}>
                  {stabilityGlyph} {surfaceData.stabilityLabel}
                </span>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-400">
                  Window ±{formatLagrangeDistanceKm(surfaceData.windowHalfSpanKm)}
                </span>
              </div>
              {hoveredCell ? (
                <div className="text-cyan-200">
                  Δξ {hoveredCell.dXi >= 0 ? '+' : ''}
                  {hoveredCell.dXi.toFixed(4)} · Δη {hoveredCell.dEta >= 0 ? '+' : ''}
                  {hoveredCell.dEta.toFixed(4)} · Cⱼ {hoveredCell.jacobiC.toFixed(5)} · Δv{' '}
                  {formatPotentialDeltaV(hoveredCell.signedDeltaVKmS)}
                </div>
              ) : (
                <div className="text-slate-400">
                  {viewMode === 'surface-3d'
                    ? 'Drag surface to orbit · Hover mesh to sample U_eff(ξ, η)'
                    : 'Hover contour field to sample local Jacobi Cⱼ and Δv depth'}
                </div>
              )}
            </div>

            {/* Calibrated Color Ramp Legend Bar */}
            <div className="flex items-center justify-between gap-3 px-3.5 py-1.5 bg-[#070b15] border-t border-slate-800/80 text-caption-2 font-mono-tabular text-slate-400">
              <span className="whitespace-nowrap text-sky-300">
                Deep Gravity Well (−δU)
              </span>
              <div className="flex-1 max-w-[300px] flex flex-col gap-0.5">
                <div
                  className="h-2 w-full rounded-xs border border-slate-800"
                  style={{
                    background:
                      'linear-gradient(90deg, #090e26 0%, #172b6e 22%, #0284c7 40%, #14b8a6 50%, #f59e0b 78%, #fef08a 100%)',
                  }}
                />
                <div className="flex items-center justify-between text-caption-2 text-slate-400">
                  <span>{formatPotentialDeltaV(-surfaceData.wellDepthDeltaVKmS)}</span>
                  <span className="text-slate-300">{surfaceData.pointId} (δU = 0)</span>
                  <span>+{formatPotentialDeltaV(surfaceData.wellDepthDeltaVKmS)}</span>
                </div>
              </div>
              <span className="whitespace-nowrap text-amber-300">
                Potential Ridge (+δU)
              </span>
            </div>
          </div>

          {/* Companion D3 Cross-Section Profile (Radial vs Tangential Slice through L_k) */}
          <div className="border-b border-slate-800/85">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 bg-slate-950/70 border-b border-slate-800/70 text-caption-2">
              <div className="flex items-center gap-2 font-medium text-slate-200">
                <span>Principal Cross-Section Profile through {surfaceData.pointId}</span>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-tabular text-sky-300">— Radial (Δξ)</span>
                <span className="font-mono-tabular text-emerald-300">- - Tangential (Δη)</span>
              </div>
              <div className="font-mono-tabular text-slate-400">
                {hoveredSliceRad && hoveredSliceTan ? (
                  <span>
                    Offset {hoveredSliceRad.offsetKm >= 0 ? '+' : '−'}
                    {formatLagrangeDistanceKm(Math.abs(hoveredSliceRad.offsetKm))} · Radial δU{' '}
                    <span className="text-sky-300">
                      {formatPotentialScientific(hoveredSliceRad.deltaU)}
                    </span>{' '}
                    · Tangential δU{' '}
                    <span className="text-emerald-300">
                      {formatPotentialScientific(hoveredSliceTan.deltaU)}
                    </span>
                  </span>
                ) : (
                  <span>Hover slice to inspect radial vs. tangential curvature</span>
                )}
              </div>
            </div>
            <svg
              ref={sliceSvgRef}
              viewBox={`0 0 ${SLICE_WIDTH} ${SLICE_HEIGHT}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label={`Radial and tangential potential cross-section through ${surfaceData.pointId}`}
            />
          </div>

          {/* 4-Column Quantitative Well Telemetry Strip + System Depth Comparison */}
          <div className="px-3.5 py-2.5 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-caption-2 text-slate-400">Stability Topology</div>
                <div className={`font-mono-tabular text-sm font-semibold ${stabilityColorClass}`}>
                  {stabilityGlyph} {surfaceData.stabilityLabel}
                </div>
                <div className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  μ / μ_Routh = {(surfaceData.routhRatio * 100).toFixed(2)}%
                </div>
              </div>

              <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-caption-2 text-slate-400">Potential Well Depth</div>
                <div className="font-mono-tabular text-sm font-semibold text-cyan-300">
                  {formatPotentialDeltaV(surfaceData.wellDepthDeltaVKmS)}
                </div>
                <div className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  ΔCⱼ {formatPotentialScientific(surfaceData.wellDepthDeltaCJ)}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-caption-2 text-slate-400">Jacobi Constant (Cⱼ)</div>
                <div className="font-mono-tabular text-sm font-semibold text-white">
                  {surfaceData.centerJacobiC.toFixed(5)}
                </div>
                <div className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  Hill r_H {formatLagrangeDistanceKm(surfaceData.hillRadiusKm)}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-caption-2 text-slate-400">{surfaceData.timescaleLabel}</div>
                <div className="font-mono-tabular text-sm font-semibold text-amber-300">
                  {formatTimescaleDays(surfaceData.timescaleDays)}
                </div>
                <div className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  κ_ξ {surfaceData.curvatureRadial.toFixed(2)} · κ_η{' '}
                  {surfaceData.curvatureTangential.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <p className="text-[11px] text-slate-400 leading-snug max-w-[520px]">
                {surfaceData.topologyDescription}
              </p>
              <button
                type="button"
                onClick={() => onInspectInOrrery(activePlanet.id, true)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-medium text-emerald-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400/70"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Inspect {activePlanet.name} in 3D</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {sheet.foldedBar}
    </section>
  );
};
