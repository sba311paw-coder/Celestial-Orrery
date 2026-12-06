import * as THREE from 'three';
import { CelestialBodyData, StarSystemData } from '../data/systems';

export type PeriodReferenceMode = 'anchor' | 'innermost' | 'earth-year';

export const EARTH_YEAR_DAYS = 365.256;

const DEG_TO_RAD = Math.PI / 180;
const RIBBON_SEGMENTS = 96;
const INNER_LAP_SEGMENTS = 56;
const MAX_TICK_SEGMENTS = 6; // 6 segments = 12 vertices per planet

export interface PeriodReferenceInfo {
  mode: PeriodReferenceMode;
  refDays: number;
  refLabel: string;
  refBodyId: string | null;
}

export interface PeriodArcSnapshot {
  planetId: string;
  planetName: string;
  shortName: string;
  swatchColor: string;
  periodDays: number;
  lapsPerRef: number;
  sweepDeg: number;
  isReference: boolean;
  paceCategory: 'faster' | 'reference' | 'slower';
  colorHex: string;
  periodText: string;
  ratioText: string;
  arcText: string;
  labelX: number;
  labelY: number;
  labelZ: number;
}

export interface BuiltPeriodVisualizerOverlay {
  root: THREE.Group;
  snapshots: PeriodArcSnapshot[];
  update: (
    simDays: number,
    focusedBodyId: string | null,
    refMode: PeriodReferenceMode,
    elapsedSec: number
  ) => PeriodReferenceInfo;
}

interface BuiltPlanetPeriodArc {
  body: CelestialBodyData;
  ribbonGeo: THREE.BufferGeometry;
  ribbonPos: Float32Array;
  ribbonCol: Float32Array;
  ribbonMesh: THREE.Mesh;
  tickGeo: THREE.BufferGeometry;
  tickPos: Float32Array;
  tickCol: Float32Array;
  tickLines: THREE.LineSegments;
  lap1Geo: THREE.BufferGeometry;
  lap1Pos: Float32Array;
  lap1Line: THREE.Line;
  lap1Mat: THREE.LineBasicMaterial;
  lap2Geo: THREE.BufferGeometry;
  lap2Pos: Float32Array;
  lap2Line: THREE.Line;
  lap2Mat: THREE.LineBasicMaterial;
  // Precomputed orbital rotation matrix factors (zero trig per sample)
  e: number;
  eVisual: number;
  bScale: number;
  cosW: number;
  sinW: number;
  cosO: number;
  sinO: number;
  cosI: number;
  sinI: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  snapshot: PeriodArcSnapshot;
}

// Module-level scratch objects (zero per-frame GC allocations)
const _ptA = { x: 0, y: 0, z: 0 };
const _ptB = { x: 0, y: 0, z: 0 };
const _colMain = new THREE.Color();
const _colFastA = new THREE.Color('#fbbf24');
const _colFastB = new THREE.Color('#f97316');
const _colRef = new THREE.Color('#34d399');
const _colSlowA = new THREE.Color('#38bdf8');
const _colSlowB = new THREE.Color('#818cf8');

export function formatShortPlanetName(name: string): string {
  return name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^TRAPPIST-1\s+/i, 'T1-')
    .replace(/^Kepler-186\s+/i, 'K186-')
    .replace(/^55 Cancri\s+/i, '55Cnc-')
    .replace(/^HD 189733\s+/i, 'HD-')
    .trim();
}

export function formatOrbitalPeriodCompact(days: number): string {
  const abs = Math.abs(days);
  if (abs < 2) return `${abs.toFixed(2)}d`;
  if (abs < 10) return `${abs.toFixed(2)}d`;
  if (abs < 100) return `${abs.toFixed(1)}d`;
  if (abs < 600) return `${abs.toFixed(0)}d`;
  const years = abs / EARTH_YEAR_DAYS;
  if (years < 10) return `${years.toFixed(2)}y`;
  if (years < 100) return `${years.toFixed(1)}y`;
  return `${years.toFixed(0)}y`;
}

export function formatRelativePace(laps: number, isReference: boolean): string {
  if (isReference) return '1.00×';
  if (laps >= 100) return `${Math.round(laps)}×`;
  if (laps >= 10) return `${laps.toFixed(1)}×`;
  if (laps >= 1) return `${laps.toFixed(2)}×`;
  if (laps >= 0.1) return `${laps.toFixed(2)}×`;
  if (laps >= 0.01) return `${laps.toFixed(3)}×`;
  return `${laps.toFixed(4)}×`;
}

export function formatSweepAngle(laps: number, isReference: boolean): string {
  if (isReference) return '360°';
  if (laps > 1.015) {
    if (laps >= 100) return `${Math.round(laps)} laps`;
    if (laps >= 10) return `${laps.toFixed(1)} laps`;
    return `${laps.toFixed(2)} laps`;
  }
  const deg = laps * 360;
  if (deg >= 10) return `${Math.round(deg)}°`;
  if (deg >= 1) return `${deg.toFixed(1)}°`;
  return `${deg.toFixed(2)}°`;
}

export function resolvePeriodReference(
  system: StarSystemData,
  focusedBodyId: string | null,
  mode: PeriodReferenceMode
): PeriodReferenceInfo {
  const validPlanets = system.planets.filter((p) => p.orbitalPeriodDays > 0);

  if (mode === 'earth-year' || validPlanets.length === 0) {
    const earth = validPlanets.find((p) => p.id === 'earth');
    return {
      mode: 'earth-year',
      refDays: EARTH_YEAR_DAYS,
      refLabel: '1 Earth Yr',
      refBodyId: earth ? earth.id : null,
    };
  }

  if (mode === 'innermost') {
    let fastest = validPlanets[0];
    for (let i = 1; i < validPlanets.length; i++) {
      if (validPlanets[i].orbitalPeriodDays < fastest.orbitalPeriodDays) {
        fastest = validPlanets[i];
      }
    }
    return {
      mode: 'innermost',
      refDays: fastest.orbitalPeriodDays,
      refLabel: formatShortPlanetName(fastest.name),
      refBodyId: fastest.id,
    };
  }

  // 'anchor' mode: focused planet if one is focused, otherwise a representative system anchor
  if (focusedBodyId) {
    const focused = validPlanets.find((p) => p.id === focusedBodyId);
    if (focused) {
      return {
        mode: 'anchor',
        refDays: focused.orbitalPeriodDays,
        refLabel: formatShortPlanetName(focused.name),
        refBodyId: focused.id,
      };
    }
  }

  // Default system anchor: Earth for Solar System, habitable-zone median planet, or middle planet
  const earth = validPlanets.find((p) => p.id === 'earth');
  if (earth) {
    return {
      mode: 'anchor',
      refDays: earth.orbitalPeriodDays,
      refLabel: formatShortPlanetName(earth.name),
      refBodyId: earth.id,
    };
  }

  const hzPlanets = validPlanets.filter((p) => p.inHabitableZone);
  if (hzPlanets.length > 0) {
    const pick = hzPlanets[Math.floor(hzPlanets.length / 2)];
    return {
      mode: 'anchor',
      refDays: pick.orbitalPeriodDays,
      refLabel: formatShortPlanetName(pick.name),
      refBodyId: pick.id,
    };
  }

  const mid = validPlanets[Math.floor(validPlanets.length / 2)];
  return {
    mode: 'anchor',
    refDays: mid.orbitalPeriodDays,
    refLabel: formatShortPlanetName(mid.name),
    refBodyId: mid.id,
  };
}

function evalPlanetScenePoint(
  arc: BuiltPlanetPeriodArc,
  simDays: number,
  radiusScale: number,
  out: { x: number; y: number; z: number }
): void {
  const body = arc.body;
  const n = (2 * Math.PI) / body.orbitalPeriodDays;
  const M0 = body.meanAnomalyEpochDeg * DEG_TO_RAD;
  const M = (((M0 + n * simDays) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const e = arc.e;
  let E = M + e * Math.sin(M);
  for (let iter = 0; iter < 5; iter++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    E -= f / fp;
  }

  const rScene = body.orbitRadiusScene * radiusScale;
  const xOrb = rScene * (Math.cos(E) - arc.eVisual);
  const zOrb = rScene * arc.bScale * Math.sin(E);

  const x1 = xOrb * arc.cosW - zOrb * arc.sinW;
  const z1 = xOrb * arc.sinW + zOrb * arc.cosW;
  const y2 = z1 * arc.sinI;
  const z2 = z1 * arc.cosI;

  out.x = x1 * arc.cosO - z2 * arc.sinO;
  out.y = y2;
  out.z = x1 * arc.sinO + z2 * arc.cosO;
}

function resolvePaceColor(laps: number, isReference: boolean, outColor: THREE.Color): 'faster' | 'reference' | 'slower' {
  if (isReference) {
    outColor.copy(_colRef);
    return 'reference';
  }
  if (laps > 1.015) {
    const t = THREE.MathUtils.clamp(Math.log10(laps) / 1.4, 0, 1);
    outColor.copy(_colFastA).lerp(_colFastB, t);
    return 'faster';
  }
  const t = THREE.MathUtils.clamp(Math.log10(1 / Math.max(1e-4, laps)) / 1.8, 0, 1);
  outColor.copy(_colSlowA).lerp(_colSlowB, t);
  return 'slower';
}

export function buildPeriodVisualizerOverlay(system: StarSystemData): BuiltPeriodVisualizerOverlay {
  const root = new THREE.Group();
  root.name = 'period-visualizer-overlay';
  root.visible = false;

  const arcs: BuiltPlanetPeriodArc[] = [];
  const snapshots: PeriodArcSnapshot[] = [];

  for (let pIdx = 0; pIdx < system.planets.length; pIdx++) {
    const body = system.planets[pIdx];
    if (body.orbitalPeriodDays <= 0 || body.orbitRadiusScene <= 0) continue;

    const e = Math.min(body.eccentricity, 0.85);
    const eVisual = Math.min(e, 0.28);
    const bScale = Math.sqrt(Math.max(0, 1 - eVisual * eVisual));
    const iRad = body.inclinationDeg * DEG_TO_RAD;
    const omegaRad = body.argPeriapsisDeg * DEG_TO_RAD;
    const bigOmegaRad = body.longitudeAscendingNodeDeg * DEG_TO_RAD;

    const cosW = Math.cos(omegaRad);
    const sinW = Math.sin(omegaRad);
    const cosO = Math.cos(bigOmegaRad);
    const sinO = Math.sin(bigOmegaRad);
    const cosI = Math.cos(iRad);
    const sinI = Math.sin(iRad);

    // Orbital plane unit normal (transform of local +Y by inclination & ascending node)
    const normalX = sinI * sinO;
    const normalY = cosI;
    const normalZ = -sinI * cosO;

    // 1. Pre-allocate indexed ribbon BufferGeometry (2 vertices per sample -> RIBBON_SEGMENTS quads)
    const vertCount = (RIBBON_SEGMENTS + 1) * 2;
    const ribbonPos = new Float32Array(vertCount * 3);
    const ribbonCol = new Float32Array(vertCount * 3);
    const indices = new Uint16Array(RIBBON_SEGMENTS * 6);
    for (let s = 0; s < RIBBON_SEGMENTS; s++) {
      const i0 = s * 2;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const i3 = i0 + 3;
      const base = s * 6;
      indices[base] = i0;
      indices[base + 1] = i1;
      indices[base + 2] = i2;
      indices[base + 3] = i2;
      indices[base + 4] = i1;
      indices[base + 5] = i3;
    }

    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPos, 3));
    ribbonGeo.setAttribute('color', new THREE.BufferAttribute(ribbonCol, 3));
    ribbonGeo.setIndex(new THREE.BufferAttribute(indices, 1));

    const ribbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbonMesh.frustumCulled = false;
    ribbonMesh.renderOrder = 4;
    root.add(ribbonMesh);

    // 2. Pre-allocate radial cap / graduation ticks (LineSegments)
    const tickPos = new Float32Array(MAX_TICK_SEGMENTS * 2 * 3);
    const tickCol = new Float32Array(MAX_TICK_SEGMENTS * 2 * 3);
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute('position', new THREE.BufferAttribute(tickPos, 3));
    tickGeo.setAttribute('color', new THREE.BufferAttribute(tickCol, 3));
    const tickMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tickLines = new THREE.LineSegments(tickGeo, tickMat);
    tickLines.frustumCulled = false;
    tickLines.renderOrder = 5;
    root.add(tickLines);

    // 3. Two inner concentric lap indicator arcs for fast inner worlds (>1 lap per ref period)
    const lap1Pos = new Float32Array((INNER_LAP_SEGMENTS + 1) * 3);
    const lap1Geo = new THREE.BufferGeometry();
    lap1Geo.setAttribute('position', new THREE.BufferAttribute(lap1Pos, 3));
    const lap1Mat = new THREE.LineBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lap1Line = new THREE.Line(lap1Geo, lap1Mat);
    lap1Line.frustumCulled = false;
    lap1Line.visible = false;
    lap1Line.renderOrder = 5;
    root.add(lap1Line);

    const lap2Pos = new Float32Array((INNER_LAP_SEGMENTS + 1) * 3);
    const lap2Geo = new THREE.BufferGeometry();
    lap2Geo.setAttribute('position', new THREE.BufferAttribute(lap2Pos, 3));
    const lap2Mat = new THREE.LineBasicMaterial({
      color: '#f97316',
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lap2Line = new THREE.Line(lap2Geo, lap2Mat);
    lap2Line.frustumCulled = false;
    lap2Line.visible = false;
    lap2Line.renderOrder = 5;
    root.add(lap2Line);

    const snapshot: PeriodArcSnapshot = {
      planetId: body.id,
      planetName: body.name,
      shortName: formatShortPlanetName(body.name),
      swatchColor: body.swatchColor,
      periodDays: body.orbitalPeriodDays,
      lapsPerRef: 1,
      sweepDeg: 360,
      isReference: false,
      paceCategory: 'reference',
      colorHex: '#34d399',
      periodText: formatOrbitalPeriodCompact(body.orbitalPeriodDays),
      ratioText: '1.00×',
      arcText: '360°',
      labelX: 0,
      labelY: 0,
      labelZ: 0,
    };

    snapshots.push(snapshot);
    arcs.push({
      body,
      ribbonGeo,
      ribbonPos,
      ribbonCol,
      ribbonMesh,
      tickGeo,
      tickPos,
      tickCol,
      tickLines,
      lap1Geo,
      lap1Pos,
      lap1Line,
      lap1Mat,
      lap2Geo,
      lap2Pos,
      lap2Line,
      lap2Mat,
      e,
      eVisual,
      bScale,
      cosW,
      sinW,
      cosO,
      sinO,
      cosI,
      sinI,
      normalX,
      normalY,
      normalZ,
      snapshot,
    });
  }

  function writeTickSegment(
    arc: BuiltPlanetPeriodArc,
    segIdx: number,
    tDays: number,
    innerOffset: number,
    outerOffset: number,
    r: number,
    g: number,
    b: number
  ) {
    evalPlanetScenePoint(arc, tDays, 1.0, _ptA);
    const len = Math.hypot(_ptA.x, _ptA.y, _ptA.z) || 1;
    const rx = _ptA.x / len;
    const ry = _ptA.y / len;
    const rz = _ptA.z / len;
    const lift = 0.055;

    const v0 = segIdx * 6;
    arc.tickPos[v0] = _ptA.x - rx * innerOffset + arc.normalX * lift;
    arc.tickPos[v0 + 1] = _ptA.y - ry * innerOffset + arc.normalY * lift;
    arc.tickPos[v0 + 2] = _ptA.z - rz * innerOffset + arc.normalZ * lift;

    arc.tickPos[v0 + 3] = _ptA.x + rx * outerOffset + arc.normalX * lift;
    arc.tickPos[v0 + 4] = _ptA.y + ry * outerOffset + arc.normalY * lift;
    arc.tickPos[v0 + 5] = _ptA.z + rz * outerOffset + arc.normalZ * lift;

    arc.tickCol[v0] = r * 0.72;
    arc.tickCol[v0 + 1] = g * 0.72;
    arc.tickCol[v0 + 2] = b * 0.72;

    arc.tickCol[v0 + 3] = r;
    arc.tickCol[v0 + 4] = g;
    arc.tickCol[v0 + 5] = b;
  }

  function update(
    simDays: number,
    focusedBodyId: string | null,
    refMode: PeriodReferenceMode,
    elapsedSec: number
  ): PeriodReferenceInfo {
    const refInfo = resolvePeriodReference(system, focusedBodyId, refMode);
    const refDays = Math.max(0.01, refInfo.refDays);

    for (let i = 0; i < arcs.length; i++) {
      const arc = arcs[i];
      const body = arc.body;
      const period = body.orbitalPeriodDays;
      const laps = refDays / period;
      const isRef =
        (refInfo.refBodyId !== null && refInfo.refBodyId === body.id) ||
        Math.abs(laps - 1) <= 0.015;
      const isFocused = focusedBodyId === body.id;

      const paceCategory = resolvePaceColor(laps, isRef, _colMain);
      const baseR = _colMain.r;
      const baseG = _colMain.g;
      const baseB = _colMain.b;

      // Exact angular span of 1 reference window; clamp visual ribbon minimum to ~4.5 deg so outer giants remain legible
      const rawFrac = Math.min(1, laps);
      const visualFrac = isRef || laps >= 1 ? 1.0 : Math.max(0.0125, rawFrac);
      const spanDays = visualFrac * period;

      // Ribbon half-width scales harmoniously with orbital radius
      const baseHalfW = THREE.MathUtils.clamp(body.orbitRadiusScene * 0.022, 0.14, 0.95);
      const halfW = baseHalfW * (isFocused ? 1.38 : isRef ? 1.2 : 1.0);
      const intensityBoost = isFocused ? 1.0 : isRef ? 0.92 : focusedBodyId ? 0.62 : 0.82;
      const yLift = 0.035 + i * 0.004;

      // Update main proportional arc ribbon
      const pulsePhase = (elapsedSec * 0.72) % 1;
      for (let s = 0; s <= RIBBON_SEGMENTS; s++) {
        const u = s / RIBBON_SEGMENTS;
        const sampleDays = simDays + u * spanDays;
        evalPlanetScenePoint(arc, sampleDays, 1.0, _ptA);

        const rLen = Math.hypot(_ptA.x, _ptA.y, _ptA.z) || 1;
        const rx = _ptA.x / rLen;
        const ry = _ptA.y / rLen;
        const rz = _ptA.z / rLen;

        // Slightly taper ribbon width from trailing start to crisp leading edge
        const widthProfile = visualFrac >= 0.999 ? 1.0 : 0.62 + 0.38 * Math.pow(u, 0.55);
        const hw = halfW * widthProfile;

        const vInner = s * 6;
        const vOuter = vInner + 3;

        arc.ribbonPos[vInner] = _ptA.x - rx * hw + arc.normalX * yLift;
        arc.ribbonPos[vInner + 1] = _ptA.y - ry * hw + arc.normalY * yLift;
        arc.ribbonPos[vInner + 2] = _ptA.z - rz * hw + arc.normalZ * yLift;

        arc.ribbonPos[vOuter] = _ptA.x + rx * hw + arc.normalX * yLift;
        arc.ribbonPos[vOuter + 1] = _ptA.y + ry * hw + arc.normalY * yLift;
        arc.ribbonPos[vOuter + 2] = _ptA.z + rz * hw + arc.normalZ * yLift;

        // Smooth directional ramp + gentle traveling pulse toward forward end
        const baseFade =
          visualFrac >= 0.999
            ? 0.24 + 0.34 * Math.pow(u, 0.7)
            : 0.16 + 0.76 * Math.pow(u, 0.85);
        const distToPulse = Math.min(
          Math.abs(u - pulsePhase),
          1 - Math.abs(u - pulsePhase)
        );
        const pulseGlow = Math.exp(-distToPulse * distToPulse * 55) * 0.24;
        const brightness = THREE.MathUtils.clamp((baseFade + pulseGlow) * intensityBoost, 0, 1.15);

        // Inner edge slightly softer than crisp outer rim
        arc.ribbonCol[vInner] = baseR * brightness * 0.62;
        arc.ribbonCol[vInner + 1] = baseG * brightness * 0.62;
        arc.ribbonCol[vInner + 2] = baseB * brightness * 0.62;

        arc.ribbonCol[vOuter] = baseR * brightness;
        arc.ribbonCol[vOuter + 1] = baseG * brightness;
        arc.ribbonCol[vOuter + 2] = baseB * brightness;
      }

      (arc.ribbonGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (arc.ribbonGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;

      // Update radial ticks (start marker, end marker, and quarter-orbit or lap graduations)
      let usedTicks = 0;
      const tickIn = halfW * 1.15;
      const tickOut = halfW * 1.65;

      // Tick 0: Start marker at current planet position (simDays)
      writeTickSegment(
        arc,
        usedTicks++,
        simDays,
        tickIn * 0.85,
        tickOut * 0.9,
        baseR * 0.75 * intensityBoost,
        baseG * 0.75 * intensityBoost,
        baseB * 0.75 * intensityBoost
      );

      if (isRef) {
        // Quarter-year graduation ticks (90°, 180°, 270°) along the reference orbit
        for (let q = 1; q <= 3; q++) {
          writeTickSegment(
            arc,
            usedTicks++,
            simDays + (q / 4) * period,
            tickIn * 1.1,
            tickOut * 1.35,
            baseR * intensityBoost,
            baseG * intensityBoost,
            baseB * intensityBoost
          );
        }
      } else if (laps < 1.0) {
        // Prominent leading-edge arc cap at the exact proportional arc endpoint
        writeTickSegment(
          arc,
          usedTicks++,
          simDays + spanDays,
          tickIn * 1.35,
          tickOut * 1.85,
          Math.min(1, baseR * 1.25) * intensityBoost,
          Math.min(1, baseG * 1.25) * intensityBoost,
          Math.min(1, baseB * 1.25) * intensityBoost
        );
        // Optional midpoint graduation for arcs > 90 deg
        if (visualFrac > 0.25) {
          writeTickSegment(
            arc,
            usedTicks++,
            simDays + spanDays * 0.5,
            tickIn * 0.7,
            tickOut * 0.9,
            baseR * 0.7 * intensityBoost,
            baseG * 0.7 * intensityBoost,
            baseB * 0.7 * intensityBoost
          );
        }
      } else {
        // Fast multi-lap planet: draw up to 4 radial lap notches evenly distributed around orbit
        const notchCount = Math.min(4, Math.max(1, Math.floor(laps) - 1));
        for (let n = 1; n <= notchCount; n++) {
          writeTickSegment(
            arc,
            usedTicks++,
            simDays + (n / (notchCount + 1)) * period,
            tickIn * 1.2,
            tickOut * 1.4,
            baseR * intensityBoost,
            baseG * intensityBoost,
            baseB * intensityBoost
          );
        }
      }

      arc.tickGeo.setDrawRange(0, usedTicks * 2);
      (arc.tickGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (arc.tickGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;

      // Update inner concentric multi-lap arcs for faster worlds (>1.05 laps)
      const extraLap1 = laps > 1.05 ? Math.min(1, laps - 1) : 0;
      const extraLap2 = laps > 2.05 ? Math.min(1, laps - 2) : 0;

      if (extraLap1 > 0.01) {
        arc.lap1Line.visible = true;
        arc.lap1Mat.color.copy(_colMain);
        arc.lap1Mat.opacity = 0.72 * intensityBoost;
        const innerScale1 = Math.max(0.76, 1 - (halfW * 2.1) / Math.max(1, body.orbitRadiusScene));
        const lapSpan1 = extraLap1 * period;
        for (let s = 0; s <= INNER_LAP_SEGMENTS; s++) {
          const u = s / INNER_LAP_SEGMENTS;
          evalPlanetScenePoint(arc, simDays + u * lapSpan1, innerScale1, _ptB);
          arc.lap1Pos[s * 3] = _ptB.x + arc.normalX * (yLift + 0.015);
          arc.lap1Pos[s * 3 + 1] = _ptB.y + arc.normalY * (yLift + 0.015);
          arc.lap1Pos[s * 3 + 2] = _ptB.z + arc.normalZ * (yLift + 0.015);
        }
        (arc.lap1Geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      } else {
        arc.lap1Line.visible = false;
      }

      if (extraLap2 > 0.01) {
        arc.lap2Line.visible = true;
        arc.lap2Mat.color.copy(_colFastB);
        arc.lap2Mat.opacity = 0.58 * intensityBoost;
        const innerScale2 = Math.max(0.68, 1 - (halfW * 3.4) / Math.max(1, body.orbitRadiusScene));
        const lapSpan2 = extraLap2 * period;
        for (let s = 0; s <= INNER_LAP_SEGMENTS; s++) {
          const u = s / INNER_LAP_SEGMENTS;
          evalPlanetScenePoint(arc, simDays + u * lapSpan2, innerScale2, _ptB);
          arc.lap2Pos[s * 3] = _ptB.x + arc.normalX * (yLift + 0.02);
          arc.lap2Pos[s * 3 + 1] = _ptB.y + arc.normalY * (yLift + 0.02);
          arc.lap2Pos[s * 3 + 2] = _ptB.z + arc.normalZ * (yLift + 0.02);
        }
        (arc.lap2Geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      } else {
        arc.lap2Line.visible = false;
      }

      // Anchor 3D label along the arc (away from the planet body itself to minimize label overlap)
      const labelPhaseFrac =
        visualFrac >= 0.999
          ? 0.25 + (i % 3) * 0.14 // Stagger full-orbit labels around the ring
          : Math.max(0.55, Math.min(0.92, 0.72));
      evalPlanetScenePoint(arc, simDays + labelPhaseFrac * spanDays, 1.0, _ptA);
      const anchorLen = Math.hypot(_ptA.x, _ptA.y, _ptA.z) || 1;
      const radialPad = halfW * 1.9 + 0.35;

      const snap = arc.snapshot;
      snap.lapsPerRef = laps;
      snap.sweepDeg = laps * 360;
      snap.isReference = isRef;
      snap.paceCategory = paceCategory;
      snap.colorHex = `#${_colMain.getHexString()}`;
      snap.periodText = formatOrbitalPeriodCompact(period);
      snap.ratioText = formatRelativePace(laps, isRef);
      snap.arcText = formatSweepAngle(laps, isRef);
      snap.labelX = _ptA.x + (_ptA.x / anchorLen) * radialPad + arc.normalX * 0.25;
      snap.labelY = _ptA.y + (_ptA.y / anchorLen) * radialPad + arc.normalY * 0.25;
      snap.labelZ = _ptA.z + (_ptA.z / anchorLen) * radialPad + arc.normalZ * 0.25;
    }

    return refInfo;
  }

  return {
    root,
    snapshots,
    update,
  };
}
