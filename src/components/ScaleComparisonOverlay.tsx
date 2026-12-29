import React, { useEffect, useMemo, useRef, useState } from 'react';
import { withKey } from '../native/keyHints';
import * as d3 from 'd3';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  Ruler,
  X,
} from 'lucide-react';
import {
  buildScaleComparisonBodies,
  computePairwiseScaleMetrics,
  formatOrbitalAu,
  formatOrbitalPeriodShort,
  formatScaleMultiplier,
  resolveDefaultComparisonPair,
  SCALE_COMPARISON_PRESETS,
  ScaleComparisonBody,
} from '../data/scaleComparison';
import { STAR_SYSTEMS } from '../data/systems';
import { formatGravityG } from '../data/telemetryFormatters';
import { usePhoneSheet, SheetCloseButton } from './SheetFold';

interface ScaleComparisonOverlayProps {
  isOpen: boolean;
  activeSystemId: string;
  focusedBodyId: string | null;
  onInspectBody: (systemId: string, bodyId: string) => void;
  onClose: () => void;
}

type SilhouetteLayoutMode = 'side-by-side' | 'concentric';
type OrbitScaleMode = 'log' | 'linear';

const SILHOUETTE_WIDTH = 740;
const SILHOUETTE_HEIGHT = 212;
const ORBIT_WIDTH = 740;
const ORBIT_HEIGHT = 156;

const ACCENT_A = '#38bdf8'; // sky-400
const ACCENT_B = '#fbbf24'; // amber-400

function getRingColor(palette: string): string {
  switch (palette) {
    case 'saturn':
      return '#fde68a';
    case 'uranus':
      return '#67e8f9';
    case 'neptune':
      return '#60a5fa';
    case 'jupiter':
      return '#fdba74';
    default:
      return '#cbd5e1';
  }
}

function formatSignedDeltaK(deltaK: number): string {
  const rounded = Math.round(deltaK);
  if (rounded === 0) return '0 K';
  return rounded > 0 ? `+${rounded.toLocaleString('en-US')} K` : `${rounded.toLocaleString('en-US')} K`;
}

export const ScaleComparisonOverlay: React.FC<ScaleComparisonOverlayProps> = ({
  isOpen,
  activeSystemId,
  focusedBodyId,
  onInspectBody,
  onClose,
}) => {
  const sheet = usePhoneSheet({ id: 'scaleComparison', open: isOpen, onClose });
  const catalog = useMemo(() => buildScaleComparisonBodies(STAR_SYSTEMS), []);
  const catalogByKey = useMemo(() => {
    const map = new Map<string, ScaleComparisonBody>();
    for (const item of catalog) {
      map.set(item.key, item);
    }
    return map;
  }, [catalog]);

  const groupedBySystem = useMemo(() => {
    return STAR_SYSTEMS.map((sys) => ({
      system: sys,
      bodies: catalog.filter((b) => b.system.id === sys.id),
    }));
  }, [catalog]);

  const [leftKey, setLeftKey] = useState<string>('solar:earth');
  const [rightKey, setRightKey] = useState<string>('trappist1:trappist-e');
  const [layoutMode, setLayoutMode] = useState<SilhouetteLayoutMode>('side-by-side');
  const [orbitScaleMode, setOrbitScaleMode] = useState<OrbitScaleMode>('log');
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [hoveredSlot, setHoveredSlot] = useState<'A' | 'B' | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  // Sync sensible default pair when transitioning from closed -> open
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const pair = resolveDefaultComparisonPair(activeSystemId, focusedBodyId, catalog);
      setLeftKey(pair.leftKey);
      setRightKey(pair.rightKey);
      setCollapsed(false);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, activeSystemId, focusedBodyId, catalog]);

  const leftBody = catalogByKey.get(leftKey) ?? catalog[2] ?? catalog[0];
  const rightBody = catalogByKey.get(rightKey) ?? catalog[11] ?? catalog[1] ?? catalog[0];

  const metrics = useMemo(
    () => computePairwiseScaleMetrics(leftBody, rightBody),
    [leftBody, rightBody]
  );

  const focusedCatalogBody = useMemo(() => {
    if (!focusedBodyId) return null;
    return catalogByKey.get(`${activeSystemId}:${focusedBodyId}`) ?? null;
  }, [activeSystemId, focusedBodyId, catalogByKey]);

  const silhouetteSvgRef = useRef<SVGSVGElement | null>(null);
  const orbitSvgRef = useRef<SVGSVGElement | null>(null);

  // =========================================================================
  // D3 VISUALIZATION 1: True-to-Scale Planetary Silhouettes
  // =========================================================================
  useEffect(() => {
    if (!isOpen || collapsed || !silhouetteSvgRef.current) return;

    const svg = d3.select(silhouetteSvgRef.current);
    const maxKm = Math.max(leftBody.body.radiusKm, rightBody.body.radiusKm, 1);

    // Reserve outer horizontal margin if either planet has wide rings
    const ringFactorA = leftBody.body.rings ? leftBody.body.rings.outerScale : 1;
    const ringFactorB = rightBody.body.rings ? rightBody.body.rings.outerScale : 1;
    const effectiveRadiusScaleMax = Math.max(
      leftBody.body.radiusKm * Math.min(ringFactorA, 1.55),
      rightBody.body.radiusKm * Math.min(ringFactorB, 1.55),
      maxKm
    );

    const maxPxR = 66;
    const rScale = d3.scaleLinear().domain([0, effectiveRadiusScaleMax]).range([0, maxPxR]);
    const rawR_A = rScale(leftBody.body.radiusKm);
    const rawR_B = rScale(rightBody.body.radiusKm);
    const rA = Math.max(2.5, rawR_A);
    const rB = Math.max(2.5, rawR_B);

    const centerY = 104;
    const cxA = layoutMode === 'concentric' ? SILHOUETTE_WIDTH / 2 : 196;
    const cxB = layoutMode === 'concentric' ? SILHOUETTE_WIDTH / 2 : SILHOUETTE_WIDTH - 196;

    // Ensure static structural layers exist once
    if (svg.select('defs').empty()) {
      const defs = svg.append('defs');

      // Subtle atmospheric & dark silhouette gradients for Body A and Body B
      const gradA = defs
        .append('radialGradient')
        .attr('id', 'scale-sil-grad-a')
        .attr('cx', '35%')
        .attr('cy', '32%')
        .attr('r', '70%');
      gradA.append('stop').attr('class', 'stop-0').attr('offset', '0%');
      gradA.append('stop').attr('class', 'stop-1').attr('offset', '62%');
      gradA.append('stop').attr('class', 'stop-2').attr('offset', '100%');

      const gradB = defs
        .append('radialGradient')
        .attr('id', 'scale-sil-grad-b')
        .attr('cx', '35%')
        .attr('cy', '32%')
        .attr('r', '70%');
      gradB.append('stop').attr('class', 'stop-0').attr('offset', '0%');
      gradB.append('stop').attr('class', 'stop-1').attr('offset', '62%');
      gradB.append('stop').attr('class', 'stop-2').attr('offset', '100%');

      // Glow filter for atmospheric limb halo
      const glow = defs
        .append('filter')
        .attr('id', 'scale-limb-glow')
        .attr('x', '-35%')
        .attr('y', '-35%')
        .attr('width', '170%')
        .attr('height', '170%');
      glow.append('feGaussianBlur').attr('stdDeviation', '3.5').attr('result', 'blur');
      const merge = glow.append('feMerge');
      merge.append('feMergeNode').attr('in', 'blur');
      merge.append('feMergeNode').attr('in', 'SourceGraphic');

      // Backdrop drafting grid layer
      const gridLayer = svg.append('g').attr('class', 'grid-layer');
      const gridStep = 28;
      for (let x = gridStep; x < SILHOUETTE_WIDTH; x += gridStep) {
        gridLayer
          .append('line')
          .attr('x1', x)
          .attr('y1', 8)
          .attr('x2', x)
          .attr('y2', SILHOUETTE_HEIGHT - 8)
          .attr('stroke', '#131d33')
          .attr('stroke-width', 1);
      }
      for (let y = 20; y < SILHOUETTE_HEIGHT; y += gridStep) {
        gridLayer
          .append('line')
          .attr('x1', 12)
          .attr('y1', y)
          .attr('x2', SILHOUETTE_WIDTH - 12)
          .attr('y2', y)
          .attr('stroke', '#131d33')
          .attr('stroke-width', 1);
      }

      // Equatorial reference baseline
      gridLayer
        .append('line')
        .attr('x1', 20)
        .attr('y1', centerY)
        .attr('x2', SILHOUETTE_WIDTH - 20)
        .attr('y2', centerY)
        .attr('stroke', '#1e293b')
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '4,4');

      // Center vertical divider (visible in side-by-side mode)
      gridLayer
        .append('line')
        .attr('class', 'center-divider')
        .attr('x1', SILHOUETTE_WIDTH / 2)
        .attr('y1', 18)
        .attr('x2', SILHOUETTE_WIDTH / 2)
        .attr('y2', SILHOUETTE_HEIGHT - 22)
        .attr('stroke', '#1e293b')
        .attr('stroke-width', 1);

      svg.append('g').attr('class', 'bodies-layer');
      svg.append('g').attr('class', 'calipers-layer');
      svg.append('g').attr('class', 'annotations-layer');
    }

    // Update radial gradient stops to reflect each planet's genuine palette in a crisp silhouette style
    const updateGradient = (gradId: string, body: ScaleComparisonBody, accent: string) => {
      const baseColor = d3.color(body.body.swatchColor) ?? d3.color(accent)!;
      const lighter = baseColor.brighter(0.55).formatHex();
      const darker = d3.interpolateRgb(baseColor.formatHex(), '#060a14')(0.68);
      const deepShadow = '#060a14';

      svg.select(`#${gradId} .stop-0`).attr('stop-color', lighter).attr('stop-opacity', 0.92);
      svg.select(`#${gradId} .stop-1`).attr('stop-color', darker).attr('stop-opacity', 0.96);
      svg.select(`#${gradId} .stop-2`).attr('stop-color', deepShadow).attr('stop-opacity', 1);
    };

    updateGradient('scale-sil-grad-a', leftBody, ACCENT_A);
    updateGradient('scale-sil-grad-b', rightBody, ACCENT_B);

    const t = d3.transition().duration(460).ease(d3.easeCubicOut);

    svg
      .select('.center-divider')
      .transition(t)
      .attr('opacity', layoutMode === 'side-by-side' ? 0.75 : 0);

    // Order bodies so in concentric mode the smaller planet always renders on top
    interface BodyDatum {
      slot: 'A' | 'B';
      item: ScaleComparisonBody;
      cx: number;
      cy: number;
      r: number;
      accent: string;
      gradId: string;
      isSmallerInConcentric: boolean;
    }

    const datumA: BodyDatum = {
      slot: 'A',
      item: leftBody,
      cx: cxA,
      cy: centerY,
      r: rA,
      accent: ACCENT_A,
      gradId: 'scale-sil-grad-a',
      isSmallerInConcentric: layoutMode === 'concentric' && rA <= rB,
    };

    const datumB: BodyDatum = {
      slot: 'B',
      item: rightBody,
      cx: cxB,
      cy: centerY,
      r: rB,
      accent: ACCENT_B,
      gradId: 'scale-sil-grad-b',
      isSmallerInConcentric: layoutMode === 'concentric' && rB < rA,
    };

    const orderedData =
      layoutMode === 'concentric' && rA < rB ? [datumB, datumA] : [datumA, datumB];

    const bodiesLayer = svg.select<SVGGElement>('.bodies-layer');
    const bodyGroups = bodiesLayer
      .selectAll<SVGGElement, BodyDatum>('g.planet-silhouette')
      .data(orderedData, (d) => d.slot);

    const enterGroups = bodyGroups
      .enter()
      .append('g')
      .attr('class', 'planet-silhouette')
      .style('cursor', 'pointer')
      .attr('transform', (d) => `translate(${d.cx}, ${d.cy})`);

    enterGroups.append('ellipse').attr('class', 'ring-back').attr('fill', 'none');
    enterGroups.append('circle').attr('class', 'atmos-halo').attr('fill', 'none');
    enterGroups.append('circle').attr('class', 'planet-disk');
    enterGroups.append('line').attr('class', 'axial-rod');
    enterGroups.append('path').attr('class', 'ring-front').attr('fill', 'none');
    enterGroups.append('circle').attr('class', 'tiny-reticle').attr('fill', 'none');

    const mergedGroups = enterGroups.merge(bodyGroups);
    mergedGroups.order();

    mergedGroups
      .on('mouseenter', (_event, d) => setHoveredSlot(d.slot))
      .on('mouseleave', () => setHoveredSlot(null))
      .on('click', (_event, d) => onInspectBody(d.item.system.id, d.item.body.id));

    mergedGroups.transition(t).attr('transform', (d) => `translate(${d.cx}, ${d.cy})`);

    // Atmospheric limb halo
    mergedGroups
      .select<SVGCircleElement>('circle.atmos-halo')
      .transition(t)
      .attr('r', (d) => d.r + 2.2)
      .attr('stroke', (d) => d.item.body.atmosphereColor ?? d.accent)
      .attr('stroke-width', (d) => (d.item.body.atmosphereColor ? 2.4 : 1.1))
      .attr('stroke-opacity', (d) => (d.item.body.atmosphereColor ? 0.45 : 0.22))
      .attr('filter', 'url(#scale-limb-glow)');

    // Main planetary silhouette disk
    mergedGroups
      .select<SVGCircleElement>('circle.planet-disk')
      .transition(t)
      .attr('r', (d) => d.r)
      .attr('fill', (d) => `url(#${d.gradId})`)
      .attr('fill-opacity', (d) => (d.isSmallerInConcentric ? 0.88 : 0.96))
      .attr('stroke', (d) => d.accent)
      .attr('stroke-width', (d) => (d.isSmallerInConcentric ? 1.8 : 1.35))
      .attr('stroke-dasharray', (d) => (d.isSmallerInConcentric ? '4,2.5' : 'none'));

    // Subtle pointer reticle when planet is tiny (< 7px radius, e.g., Earth vs Jupiter)
    mergedGroups
      .select<SVGCircleElement>('circle.tiny-reticle')
      .transition(t)
      .attr('r', (d) => (d.r < 8 ? d.r + 7 : d.r + 2))
      .attr('stroke', (d) => d.accent)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2,3')
      .attr('stroke-opacity', (d) => (d.r < 8 ? 0.65 : 0));

    // Axial tilt axis line (rotated by planet obliquity)
    mergedGroups
      .select<SVGLineElement>('line.axial-rod')
      .transition(t)
      .attr('x1', 0)
      .attr('y1', (d) => -(d.r + 9))
      .attr('x2', 0)
      .attr('y2', (d) => d.r + 9)
      .attr('transform', (d) => {
        const tilt = Math.min(180, Math.abs(d.item.body.axialTiltDeg));
        return `rotate(${tilt.toFixed(1)})`;
      })
      .attr('stroke', (d) => d.accent)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2.5,2.5')
      .attr('stroke-opacity', (d) => (d.r >= 10 ? 0.45 : 0));

    // Ring silhouettes (back ellipse + front lower arc)
    mergedGroups.each(function (d) {
      const g = d3.select(this);
      const ring = d.item.body.rings;
      const ringBack = g.select<SVGEllipseElement>('ellipse.ring-back');
      const ringFront = g.select<SVGPathElement>('path.ring-front');

      if (!ring || d.r < 6) {
        ringBack.transition(t).attr('opacity', 0).attr('rx', 0).attr('ry', 0);
        ringFront.transition(t).attr('opacity', 0).attr('d', '');
        return;
      }

      const midScale = (ring.innerScale + ring.outerScale) * 0.5;
      const rx = d.r * midScale;
      const ry = rx * 0.26;
      const strokeW = Math.max(1.5, d.r * (ring.outerScale - ring.innerScale) * 0.55);
      const tilt = Math.max(-28, Math.min(28, d.item.body.axialTiltDeg > 45 ? 78 : d.item.body.axialTiltDeg * 0.8));
      const ringColor = getRingColor(ring.palette);
      const ringOpacity = Math.min(0.82, Math.max(0.28, ring.opacity * 0.8));

      ringBack
        .transition(t)
        .attr('rx', rx)
        .attr('ry', ry)
        .attr('transform', `rotate(${(-tilt).toFixed(1)})`)
        .attr('stroke', ringColor)
        .attr('stroke-width', strokeW)
        .attr('opacity', ringOpacity * 0.55);

      const frontPath = `M ${-rx} 0 A ${rx} ${ry} 0 0 0 ${rx} 0`;
      ringFront
        .attr('d', frontPath)
        .transition(t)
        .attr('transform', `rotate(${(-tilt).toFixed(1)})`)
        .attr('stroke', ringColor)
        .attr('stroke-width', strokeW)
        .attr('opacity', ringOpacity);
    });

    // Calipers & scientific dimension labels
    const calipersLayer = svg.select<SVGGElement>('.calipers-layer');
    calipersLayer.selectAll('*').remove();

    const drawCaliper = (d: BodyDatum, side: 'left' | 'right') => {
      const g = calipersLayer.append('g');

      if (layoutMode === 'side-by-side') {
        const yBottom = centerY + Math.max(d.r, 14) + 18;
        const spanHalf = Math.max(d.r, 10);

        // Horizontal diameter caliper below body
        g.append('line')
          .attr('x1', d.cx - spanHalf)
          .attr('y1', yBottom)
          .attr('x2', d.cx + spanHalf)
          .attr('y2', yBottom)
          .attr('stroke', d.accent)
          .attr('stroke-opacity', 0.65)
          .attr('stroke-width', 1);

        g.append('line')
          .attr('x1', d.cx - spanHalf)
          .attr('y1', yBottom - 4)
          .attr('x2', d.cx - spanHalf)
          .attr('y2', yBottom + 4)
          .attr('stroke', d.accent)
          .attr('stroke-opacity', 0.75)
          .attr('stroke-width', 1);

        g.append('line')
          .attr('x1', d.cx + spanHalf)
          .attr('y1', yBottom - 4)
          .attr('x2', d.cx + spanHalf)
          .attr('y2', yBottom + 4)
          .attr('stroke', d.accent)
          .attr('stroke-opacity', 0.75)
          .attr('stroke-width', 1);

        // Name & system header above silhouette
        g.append('text')
          .attr('x', d.cx)
          .attr('y', 22)
          .attr('text-anchor', 'middle')
          .attr('fill', '#f8fafc')
          .attr('font-size', 12)
          .attr('font-weight', 600)
          .text(`${d.slot} · ${d.item.body.name}`);

        g.append('text')
          .attr('x', d.cx)
          .attr('y', 36)
          .attr('text-anchor', 'middle')
          .attr('fill', '#94a3b8')
          .attr('font-size', 10)
          .text(`${d.item.system.shortLabel} · ${d.item.body.spectralOrClass}`);

        // Diameter telemetry below caliper
        g.append('text')
          .attr('x', d.cx)
          .attr('y', Math.min(SILHOUETTE_HEIGHT - 6, yBottom + 15))
          .attr('text-anchor', 'middle')
          .attr('fill', d.accent)
          .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
          .attr('font-size', 10.5)
          .text(
            `⌀ ${Math.round(d.item.diameterKm).toLocaleString('en-US')} km (${d.item.radiusEarth.toFixed(2)} R⊕)`
          );
      } else {
        // Concentric mode: left & right callout leader lines pointing to each body's limb
        const dir = side === 'left' ? -1 : 1;
        const limbX = d.cx + dir * d.r;
        const anchorX = side === 'left' ? 124 : SILHOUETTE_WIDTH - 124;
        const labelY = side === 'left' ? 68 : 142;

        g.append('polyline')
          .attr('points', `${limbX},${centerY} ${d.cx + dir * (Math.max(rA, rB) + 28)},${labelY} ${anchorX},${labelY}`)
          .attr('fill', 'none')
          .attr('stroke', d.accent)
          .attr('stroke-opacity', 0.65)
          .attr('stroke-width', 1);

        g.append('circle')
          .attr('cx', limbX)
          .attr('cy', centerY)
          .attr('r', 2.5)
          .attr('fill', d.accent);

        g.append('text')
          .attr('x', anchorX)
          .attr('y', labelY - 6)
          .attr('text-anchor', side === 'left' ? 'start' : 'end')
          .attr('fill', '#f8fafc')
          .attr('font-size', 11.5)
          .attr('font-weight', 600)
          .text(`${d.slot} · ${d.item.shortLabel}`);

        g.append('text')
          .attr('x', anchorX)
          .attr('y', labelY + 11)
          .attr('text-anchor', side === 'left' ? 'start' : 'end')
          .attr('fill', d.accent)
          .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
          .attr('font-size', 10.5)
          .text(`${d.item.radiusEarth.toFixed(2)} R⊕ · ⌀ ${Math.round(d.item.diameterKm).toLocaleString('en-US')} km`);
      }
    };

    drawCaliper(datumA, 'left');
    drawCaliper(datumB, 'right');

    // Center ratio annotation
    const annotationsLayer = svg.select<SVGGElement>('.annotations-layer');
    annotationsLayer.selectAll('*').remove();

    const ratioBadgeY = layoutMode === 'side-by-side' ? centerY : 24;
    const ratioLabel = `B / A = ${formatScaleMultiplier(metrics.radiusRatioBtoA)} dia`;
    const volLabel = `${formatScaleMultiplier(metrics.volumeRatioBtoA)} vol`;

    if (layoutMode === 'side-by-side') {
      annotationsLayer
        .append('rect')
        .attr('x', SILHOUETTE_WIDTH / 2 - 64)
        .attr('y', ratioBadgeY - 22)
        .attr('width', 128)
        .attr('height', 42)
        .attr('rx', 6)
        .attr('fill', '#080d19')
        .attr('stroke', '#1e293b')
        .attr('stroke-width', 1);

      annotationsLayer
        .append('text')
        .attr('x', SILHOUETTE_WIDTH / 2)
        .attr('y', ratioBadgeY - 5)
        .attr('text-anchor', 'middle')
        .attr('fill', '#e2e8f0')
        .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
        .attr('font-size', 11)
        .attr('font-weight', 600)
        .text(ratioLabel);

      annotationsLayer
        .append('text')
        .attr('x', SILHOUETTE_WIDTH / 2)
        .attr('y', ratioBadgeY + 11)
        .attr('text-anchor', 'middle')
        .attr('fill', '#94a3b8')
        .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
        .attr('font-size', 10)
        .text(volLabel);
    } else {
      annotationsLayer
        .append('text')
        .attr('x', SILHOUETTE_WIDTH / 2)
        .attr('y', ratioBadgeY)
        .attr('text-anchor', 'middle')
        .attr('fill', '#cbd5e1')
        .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
        .attr('font-size', 11)
        .text(`Concentric Scale Overlay · ${ratioLabel} · ${volLabel}`);
    }
  }, [isOpen, collapsed, leftBody, rightBody, layoutMode, metrics, onInspectBody]);

  // =========================================================================
  // D3 VISUALIZATION 2: Orbital Distance & Habitable Zone Ruler
  // =========================================================================
  useEffect(() => {
    if (!isOpen || collapsed || !orbitSvgRef.current) return;

    const svg = d3.select(orbitSvgRef.current);
    const margin = { left: 108, right: 26, top: 20, bottom: 34 };
    const innerWidth = ORBIT_WIDTH - margin.left - margin.right;

    const trackAY = 50;
    const trackBY = 98;
    const axisY = ORBIT_HEIGHT - margin.bottom;

    const minDataAU = Math.min(
      leftBody.periapsisAU,
      rightBody.periapsisAU,
      leftBody.system.habitableZoneAU[0],
      rightBody.system.habitableZoneAU[0]
    );
    const maxDataAU = Math.max(
      leftBody.apoapsisAU,
      rightBody.apoapsisAU,
      leftBody.system.habitableZoneAU[1],
      rightBody.system.habitableZoneAU[1],
      1.15
    );

    const xScale =
      orbitScaleMode === 'log'
        ? d3
            .scaleLog()
            .domain([Math.min(0.008, minDataAU * 0.72), Math.max(1.6, maxDataAU * 1.45)])
            .range([margin.left, margin.left + innerWidth])
            .clamp(true)
        : d3
            .scaleLinear()
            .domain([0, maxDataAU * 1.12])
            .range([margin.left, margin.left + innerWidth])
            .nice();

    const t = d3.transition().duration(440).ease(d3.easeCubicOut);

    if (svg.select('g.orbit-root').empty()) {
      const root = svg.append('g').attr('class', 'orbit-root');
      root.append('g').attr('class', 'orbit-grid');
      root.append('g').attr('class', 'orbit-axis').attr('transform', `translate(0, ${axisY})`);
      root.append('g').attr('class', 'orbit-tracks');
      root.append('g').attr('class', 'orbit-connector');
    }

    const root = svg.select<SVGGElement>('g.orbit-root');

    // Configure D3 bottom axis
    const logTickValues = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30].filter(
      (v) => v >= xScale.domain()[0] * 0.99 && v <= xScale.domain()[1] * 1.01
    );

    const axisGen =
      orbitScaleMode === 'log'
        ? d3
            .axisBottom(xScale)
            .tickValues(logTickValues)
            .tickFormat((d) => `${Number(d) < 1 ? Number(d) : Number(d).toFixed(0)} AU`)
            .tickSize(5)
        : d3
            .axisBottom(xScale)
            .ticks(6)
            .tickFormat((d) => `${Number(d) < 1 && Number(d) > 0 ? Number(d).toFixed(2) : Number(d).toFixed(1)} AU`)
            .tickSize(5);

    const axisG = root.select<SVGGElement>('g.orbit-axis');
    axisG.call(axisGen);
    axisG.selectAll('path, line').attr('stroke', '#334155');
    axisG
      .selectAll('text')
      .attr('fill', '#94a3b8')
      .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
      .attr('font-size', 10);

    // Vertical gridlines + 1 AU Earth reference line
    const gridG = root.select<SVGGElement>('g.orbit-grid');
    gridG.selectAll('*').remove();

    const ticksForGrid = orbitScaleMode === 'log' ? logTickValues : xScale.ticks(6);
    gridG
      .selectAll('line.v-grid')
      .data(ticksForGrid)
      .enter()
      .append('line')
      .attr('class', 'v-grid')
      .attr('x1', (d) => xScale(d))
      .attr('y1', margin.top)
      .attr('x2', (d) => xScale(d))
      .attr('y2', axisY)
      .attr('stroke', (d) => (Math.abs(d - 1) < 0.001 ? '#0ea5e9' : '#131d33'))
      .attr('stroke-opacity', (d) => (Math.abs(d - 1) < 0.001 ? 0.35 : 0.9))
      .attr('stroke-dasharray', (d) => (Math.abs(d - 1) < 0.001 ? '3,3' : 'none'))
      .attr('stroke-width', 1);

    if (1 >= xScale.domain()[0] && 1 <= xScale.domain()[1]) {
      gridG
        .append('text')
        .attr('x', xScale(1) + 4)
        .attr('y', margin.top + 8)
        .attr('fill', '#38bdf8')
        .attr('fill-opacity', 0.7)
        .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
        .attr('font-size', 9.5)
        .text('1 AU (Earth)');
    }

    // Track data for Body A and Body B
    const trackRows = [
      { slot: 'A' as const, item: leftBody, y: trackAY, accent: ACCENT_A },
      { slot: 'B' as const, item: rightBody, y: trackBY, accent: ACCENT_B },
    ];

    const tracksG = root.select<SVGGElement>('g.orbit-tracks');
    const rowSel = tracksG
      .selectAll<SVGGElement, (typeof trackRows)[number]>('g.orbit-track-row')
      .data(trackRows, (d) => d.slot);

    const rowEnter = rowSel.enter().append('g').attr('class', 'orbit-track-row');
    rowEnter.append('text').attr('class', 'track-label-name');
    rowEnter.append('text').attr('class', 'track-label-sys');
    rowEnter.append('line').attr('class', 'track-baseline');
    rowEnter.append('rect').attr('class', 'hz-band');
    rowEnter.append('text').attr('class', 'hz-tag');
    rowEnter.append('line').attr('class', 'orbit-span-line');
    rowEnter.append('line').attr('class', 'ecc-bar');
    rowEnter.append('circle').attr('class', 'host-star-dot');
    rowEnter.append('circle').attr('class', 'planet-marker-halo');
    rowEnter.append('circle').attr('class', 'planet-marker');
    rowEnter.append('text').attr('class', 'planet-au-label');

    const rowMerged = rowEnter.merge(rowSel);

    rowMerged
      .select<SVGTextElement>('text.track-label-name')
      .attr('x', 12)
      .attr('y', (d) => d.y - 2)
      .attr('fill', (d) => d.accent)
      .attr('font-size', 11)
      .attr('font-weight', 600)
      .text((d) => `${d.slot} · ${d.item.shortLabel}`);

    rowMerged
      .select<SVGTextElement>('text.track-label-sys')
      .attr('x', 12)
      .attr('y', (d) => d.y + 11)
      .attr('fill', '#64748b')
      .attr('font-size', 9.5)
      .text((d) => d.item.system.shortLabel);

    rowMerged
      .select<SVGLineElement>('line.track-baseline')
      .attr('x1', margin.left)
      .attr('y1', (d) => d.y)
      .attr('x2', margin.left + innerWidth)
      .attr('y2', (d) => d.y)
      .attr('stroke', '#1e293b')
      .attr('stroke-width', 1.5);

    // Habitable Zone translucent emerald band
    rowMerged
      .select<SVGRectElement>('rect.hz-band')
      .transition(t)
      .attr('x', (d) => xScale(Math.max(xScale.domain()[0], d.item.system.habitableZoneAU[0])))
      .attr('y', (d) => d.y - 10)
      .attr('width', (d) => {
        const x0 = xScale(Math.max(xScale.domain()[0], d.item.system.habitableZoneAU[0]));
        const x1 = xScale(Math.min(xScale.domain()[1], d.item.system.habitableZoneAU[1]));
        return Math.max(3, x1 - x0);
      })
      .attr('height', 20)
      .attr('rx', 2)
      .attr('fill', '#10b981')
      .attr('fill-opacity', 0.16)
      .attr('stroke', '#34d399')
      .attr('stroke-opacity', 0.35)
      .attr('stroke-width', 0.8);

    rowMerged
      .select<SVGTextElement>('text.hz-tag')
      .transition(t)
      .attr('x', (d) => {
        const x0 = xScale(Math.max(xScale.domain()[0], d.item.system.habitableZoneAU[0]));
        const x1 = xScale(Math.min(xScale.domain()[1], d.item.system.habitableZoneAU[1]));
        return (x0 + x1) / 2;
      })
      .attr('y', (d) => d.y - 13)
      .attr('text-anchor', 'middle')
      .attr('fill', '#34d399')
      .attr('fill-opacity', 0.75)
      .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
      .attr('font-size', 8.5)
      .text('HZ');

    // Host star dot at axis origin
    rowMerged
      .select<SVGCircleElement>('circle.host-star-dot')
      .attr('cx', margin.left)
      .attr('cy', (d) => d.y)
      .attr('r', 4)
      .attr('fill', (d) => d.item.system.star.swatchColor)
      .attr('stroke', '#0f172a')
      .attr('stroke-width', 1);

    // Distance span from star to planet semi-major axis
    rowMerged
      .select<SVGLineElement>('line.orbit-span-line')
      .transition(t)
      .attr('x1', margin.left + 4)
      .attr('y1', (d) => d.y)
      .attr('x2', (d) => xScale(d.item.body.semiMajorAxisAU))
      .attr('y2', (d) => d.y)
      .attr('stroke', (d) => d.accent)
      .attr('stroke-opacity', 0.55)
      .attr('stroke-width', 2);

    // Periapsis–Apoapsis eccentricity swing bar
    rowMerged
      .select<SVGLineElement>('line.ecc-bar')
      .transition(t)
      .attr('x1', (d) => xScale(d.item.periapsisAU))
      .attr('y1', (d) => d.y)
      .attr('x2', (d) => xScale(d.item.apoapsisAU))
      .attr('y2', (d) => d.y)
      .attr('stroke', (d) => d.accent)
      .attr('stroke-width', 5)
      .attr('stroke-linecap', 'round')
      .attr('stroke-opacity', 0.4);

    // Planet marker halo & core dot
    rowMerged
      .select<SVGCircleElement>('circle.planet-marker-halo')
      .transition(t)
      .attr('cx', (d) => xScale(d.item.body.semiMajorAxisAU))
      .attr('cy', (d) => d.y)
      .attr('r', 8)
      .attr('fill', (d) => d.accent)
      .attr('fill-opacity', 0.16);

    rowMerged
      .select<SVGCircleElement>('circle.planet-marker')
      .transition(t)
      .attr('cx', (d) => xScale(d.item.body.semiMajorAxisAU))
      .attr('cy', (d) => d.y)
      .attr('r', 4.5)
      .attr('fill', (d) => d.item.body.swatchColor)
      .attr('stroke', (d) => d.accent)
      .attr('stroke-width', 1.6);

    // Distance & period label placed cleanly to avoid right-edge clipping
    rowMerged
      .select<SVGTextElement>('text.planet-au-label')
      .transition(t)
      .attr('x', (d) => {
        const px = xScale(d.item.body.semiMajorAxisAU);
        return px > margin.left + innerWidth - 135 ? px - 10 : px + 10;
      })
      .attr('y', (d) => d.y + 4)
      .attr('text-anchor', (d) => {
        const px = xScale(d.item.body.semiMajorAxisAU);
        return px > margin.left + innerWidth - 135 ? 'end' : 'start';
      })
      .attr('fill', '#e2e8f0')
      .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
      .attr('font-size', 10)
      .text(
        (d) =>
          `${formatOrbitalAu(d.item.body.semiMajorAxisAU)} · ${formatOrbitalPeriodShort(
            d.item.body.orbitalPeriodDays
          )}`
      );

    // Connector line between Track A planet and Track B planet showing relative orbital separation
    const connectorG = root.select<SVGGElement>('g.orbit-connector');
    connectorG.selectAll('*').remove();

    const xA = xScale(leftBody.body.semiMajorAxisAU);
    const xB = xScale(rightBody.body.semiMajorAxisAU);
    const midY = (trackAY + trackBY) / 2;

    connectorG
      .append('polyline')
      .attr('points', `${xA},${trackAY + 6} ${xA},${midY} ${xB},${midY} ${xB},${trackBY - 6}`)
      .attr('fill', 'none')
      .attr('stroke', '#94a3b8')
      .attr('stroke-opacity', 0.45)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '3,2');

    const ratioText =
      metrics.orbitRatioBtoA >= 1
        ? `B orbits ${formatScaleMultiplier(metrics.orbitRatioBtoA)} wider`
        : `B orbits ${formatScaleMultiplier(1 / metrics.orbitRatioBtoA)} closer`;

    const midX = Math.max(margin.left + 84, Math.min(margin.left + innerWidth - 84, (xA + xB) / 2));

    connectorG
      .append('rect')
      .attr('x', midX - 66)
      .attr('y', midY - 9)
      .attr('width', 132)
      .attr('height', 18)
      .attr('rx', 4)
      .attr('fill', '#0a0f1c')
      .attr('stroke', '#1e293b')
      .attr('stroke-width', 1);

    connectorG
      .append('text')
      .attr('x', midX)
      .attr('y', midY + 3.5)
      .attr('text-anchor', 'middle')
      .attr('fill', '#cbd5e1')
      .attr('font-family', 'JetBrains Mono, ui-monospace, monospace')
      .attr('font-size', 9.5)
      .text(ratioText);
  }, [isOpen, collapsed, leftBody, rightBody, orbitScaleMode, metrics]);

  if (!isOpen) return null;

  const hoveredBody =
    hoveredSlot === 'A' ? leftBody : hoveredSlot === 'B' ? rightBody : null;

  const handleSwap = () => {
    setLeftKey(rightKey);
    setRightKey(leftKey);
  };

  const handleUseFocused = () => {
    if (!focusedCatalogBody) return;
    if (focusedCatalogBody.key === leftKey) {
      setLeftKey(rightKey);
      setRightKey(focusedCatalogBody.key);
    } else {
      setRightKey(focusedCatalogBody.key);
    }
  };

  return (
    <section
      {...sheet.rootProps}
      style={sheet.style}
      aria-label="Planetary Scale Comparison Overlay"
      className="pointer-events-auto fixed top-[var(--hud-top,94px)] left-1/2 -translate-x-1/2 z-30 w-[min(780px,calc(100vw-1.25rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] max-h-[calc(100dvh-var(--hud-top,94px)-var(--hud-bottom,68px)-env(safe-area-inset-bottom,0px))] flex flex-col rounded-xl border border-cyan-400/40 bg-[#0a0f1c]/97 text-slate-100 shadow-2xl overflow-hidden"
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90">
        <div className="flex items-center gap-2.5 min-w-0">
          <Ruler className="w-4 h-4 text-cyan-400 shrink-0" />
          <h2 className="font-display text-sm font-semibold text-white whitespace-nowrap shrink-0">
            Scale Comparison
          </h2>
          <span className="hidden sm:inline font-mono-tabular text-[11px] text-slate-400 truncate">
            {leftBody.shortLabel} vs {rightBody.shortLabel} · {formatScaleMultiplier(metrics.radiusRatioBtoA)} R ·{' '}
            {formatScaleMultiplier(metrics.orbitRatioBtoA)} AU
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Silhouette Layout Mode Toggle */}
          {!collapsed && (
            <div
              role="group"
              aria-label="Silhouette layout mode"
              className="hidden md:flex items-center rounded-md border border-slate-800 bg-slate-950/90 p-0.5 text-[11px]"
            >
              <button
                type="button"
                onClick={() => setLayoutMode('side-by-side')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  layoutMode === 'side-by-side'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Side-by-Side
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('concentric')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  layoutMode === 'concentric'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Concentric
              </button>
            </div>
          )}

          {/* Orbit Axis Scale Mode Toggle */}
          {!collapsed && (
            <div
              role="group"
              aria-label="Orbital distance axis scale"
              className="hidden md:flex items-center rounded-md border border-slate-800 bg-slate-950/90 p-0.5 text-[11px]"
            >
              <button
                type="button"
                onClick={() => setOrbitScaleMode('log')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  orbitScaleMode === 'log'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Log AU
              </button>
              <button
                type="button"
                onClick={() => setOrbitScaleMode('linear')}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  orbitScaleMode === 'linear'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                    : 'text-slate-400 border border-transparent hover:text-slate-200'
                }`}
              >
                Linear AU
              </button>
            </div>
          )}

          {sheet.foldButton}
          {!sheet.isPhone && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand scale comparison' : 'Collapse scale comparison'}
              title={collapsed ? 'Expand overlay' : 'Collapse overlay'}
              className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          )}

          <SheetCloseButton
            type="button"
            onClick={onClose}
            aria-label="Close scale comparison overlay"
            title={withKey('Close', '=')}
            className="p-1 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </SheetCloseButton>
        </div>
      </div>

      {!collapsed && (
        <div className="min-h-0 flex-1 overflow-y-auto orrery-scroll">
          {/* Body Selectors + Quick Presets */}
          <div className="px-3.5 py-2.5 border-b border-slate-800/80 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {/* Body A Selector */}
              <label className="flex items-center gap-1.5 flex-1 min-w-[180px] text-xs">
                <span className="font-mono-tabular text-[11px] font-semibold text-sky-400 shrink-0">
                  A
                </span>
                <select
                  aria-label="Select Body A for scale comparison"
                  value={leftBody.key}
                  onChange={(e) => setLeftKey(e.target.value)}
                  className="w-full rounded-md border border-sky-400/35 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-sky-400 cursor-pointer"
                >
                  {groupedBySystem.map((group) => (
                    <optgroup key={group.system.id} label={group.system.name}>
                      {group.bodies.map((b) => (
                        <option key={b.key} value={b.key}>
                          {b.body.name} ({b.radiusEarth.toFixed(2)} R⊕ · {formatOrbitalAu(b.body.semiMajorAxisAU)})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>

              {/* Swap Button */}
              <button
                type="button"
                onClick={handleSwap}
                title="Swap Body A and Body B"
                aria-label="Swap Body A and Body B"
                className="p-1.5 rounded-md border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>

              {/* Body B Selector */}
              <label className="flex items-center gap-1.5 flex-1 min-w-[180px] text-xs">
                <span className="font-mono-tabular text-[11px] font-semibold text-amber-400 shrink-0">
                  B
                </span>
                <select
                  aria-label="Select Body B for scale comparison"
                  value={rightBody.key}
                  onChange={(e) => setRightKey(e.target.value)}
                  className="w-full rounded-md border border-amber-400/35 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-amber-400 cursor-pointer"
                >
                  {groupedBySystem.map((group) => (
                    <optgroup key={group.system.id} label={group.system.name}>
                      {group.bodies.map((b) => (
                        <option key={b.key} value={b.key}>
                          {b.body.name} ({b.radiusEarth.toFixed(2)} R⊕ · {formatOrbitalAu(b.body.semiMajorAxisAU)})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>

              {/* Use Focused 3D Planet Button */}
              {focusedCatalogBody && focusedCatalogBody.key !== rightBody.key && (
                <button
                  type="button"
                  onClick={handleUseFocused}
                  title={`Compare against currently focused 3D planet (${focusedCatalogBody.body.name})`}
                  className="flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-400/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-[11px] font-medium text-cyan-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Use {focusedCatalogBody.shortLabel}</span>
                </button>
              )}
            </div>

            {/* Preset Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto orrery-scroll pb-0.5">
              {SCALE_COMPARISON_PRESETS.map((preset) => {
                const isActive =
                  leftBody.key === preset.leftKey && rightBody.key === preset.rightKey;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setLeftKey(preset.leftKey);
                      setRightKey(preset.rightKey);
                    }}
                    className={`px-2 py-0.5 rounded-md border text-[11px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-cyan-400/60 bg-cyan-500/18 text-cyan-100'
                        : 'border-slate-800/90 bg-slate-950/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}

              {/* Compact mode toggles for smaller screens */}
              <div className="flex md:hidden items-center gap-1 ml-auto shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setLayoutMode((m) => (m === 'side-by-side' ? 'concentric' : 'side-by-side'))
                  }
                  className="px-2 py-0.5 rounded-md border border-cyan-400/40 bg-cyan-500/15 text-[11px] text-cyan-200 whitespace-nowrap"
                >
                  {layoutMode === 'side-by-side' ? 'Side-by-Side' : 'Concentric'}
                </button>
                <button
                  type="button"
                  onClick={() => setOrbitScaleMode((m) => (m === 'log' ? 'linear' : 'log'))}
                  className="px-2 py-0.5 rounded-md border border-amber-400/40 bg-amber-500/15 text-[11px] text-amber-200 whitespace-nowrap"
                >
                  {orbitScaleMode === 'log' ? 'Log AU' : 'Linear AU'}
                </button>
              </div>
            </div>
          </div>

          {/* D3 Stage 1: Relative Planetary Size Silhouettes */}
          <div className="relative px-3 pt-2 pb-1 border-b border-slate-800/80 bg-[#070b15]">
            <div className="flex items-center justify-between text-[11px] px-1 mb-1">
              <span className="text-slate-400 font-medium">
                True-Scale Planetary Silhouettes (Diameter &amp; Axial Tilt)
              </span>
              <span className="font-mono-tabular text-slate-400">
                {hoveredBody
                  ? `${hoveredBody.body.name}: ${hoveredBody.body.massEarth.toFixed(2)} M⊕ · ${formatGravityG(hoveredBody.body.gravityG)} g · ${hoveredBody.body.meanTempK} K · ESI ${hoveredBody.esi.toFixed(2)}`
                  : 'Click a silhouette to inspect in 3D'}
              </span>
            </div>
            <svg
              ref={silhouetteSvgRef}
              viewBox={`0 0 ${SILHOUETTE_WIDTH} ${SILHOUETTE_HEIGHT}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label={`True-scale silhouette comparison of ${leftBody.body.name} and ${rightBody.body.name}`}
            />
          </div>

          {/* D3 Stage 2: Orbital Distance & Habitable Zone Ruler */}
          <div className="px-3 pt-2 pb-1.5 border-b border-slate-800/80 bg-[#080d19]">
            <div className="flex items-center justify-between text-[11px] px-1 mb-0.5">
              <span className="text-slate-400 font-medium">
                Orbital Semi-Major Axis, Eccentricity Range &amp; Host Habitable Zone
              </span>
              <span className="font-mono-tabular text-slate-400">
                {orbitScaleMode === 'log' ? 'Logarithmic AU scale' : 'Linear AU scale'} · Green band = Host HZ
              </span>
            </div>
            <svg
              ref={orbitSvgRef}
              viewBox={`0 0 ${ORBIT_WIDTH} ${ORBIT_HEIGHT}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label={`Orbital distance comparison of ${leftBody.body.name} at ${leftBody.body.semiMajorAxisAU} AU and ${rightBody.body.name} at ${rightBody.body.semiMajorAxisAU} AU`}
            />
          </div>

          {/* 4-Column Quantitative Telemetry Delta Strip + 3D Inspect Footer */}
          <div className="px-3.5 py-2.5 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-caption-2 text-slate-400">Diameter Ratio (B / A)</div>
                <div className="font-mono-tabular text-sm font-semibold text-white">
                  {formatScaleMultiplier(metrics.radiusRatioBtoA)}
                </div>
                <div className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  {leftBody.radiusEarth.toFixed(2)} vs {rightBody.radiusEarth.toFixed(2)} R⊕
                </div>
              </div>

              <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-caption-2 text-slate-400">Volume &amp; Mass (B / A)</div>
                <div className="font-mono-tabular text-sm font-semibold text-white">
                  {formatScaleMultiplier(metrics.volumeRatioBtoA)} vol
                </div>
                <div className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  {formatScaleMultiplier(metrics.massRatioBtoA)} mass
                </div>
              </div>

              <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-caption-2 text-slate-400">Orbital Distance (B / A)</div>
                <div className="font-mono-tabular text-sm font-semibold text-amber-300">
                  {formatScaleMultiplier(metrics.orbitRatioBtoA)}
                </div>
                <div className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  {formatScaleMultiplier(metrics.periodRatioBtoA)} period
                </div>
              </div>

              <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-2.5 py-1.5">
                <div className="text-caption-2 text-slate-400">Gravity &amp; Temp Δ</div>
                <div className="font-mono-tabular text-sm font-semibold text-cyan-300">
                  {formatScaleMultiplier(metrics.gravityRatioBtoA)} g
                </div>
                <div className="font-mono-tabular text-caption-2 text-slate-400 truncate">
                  {formatSignedDeltaK(metrics.tempDeltaK)} · ESI {leftBody.esi.toFixed(2)} vs {rightBody.esi.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="text-[11px] text-slate-400">
                Inspect either world directly in the live 3D orrery:
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onInspectBody(leftBody.system.id, leftBody.body.id)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-sky-400/45 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-medium text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Inspect {leftBody.shortLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onInspectBody(rightBody.system.id, rightBody.body.id)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 text-xs font-medium text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Inspect {rightBody.shortLabel}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {sheet.foldedBar}
    </section>
  );
};
