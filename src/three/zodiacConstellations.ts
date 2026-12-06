import * as THREE from 'three';
import {
  CONSTELLATION_CATALOG,
  CONSTELLATION_LABELS,
  CONSTELLATION_NAMED_STARS,
  computeConstellationLabelDir,
  resolveConstellationStarDir,
  type ConstellationLabelMeta,
  type ConstellationRegion,
  type ConstellationStarLabelMeta,
} from '../data/constellations';
import { eclipticDegToSceneDir, type Vec3Dir } from '../data/celestialCoordinates';

export type ZodiacConstellationMeta = ConstellationLabelMeta;
export type { ConstellationRegion, ConstellationStarLabelMeta };

export interface ZodiacConstellationLabelAnchor extends ZodiacConstellationMeta {
  dir: THREE.Vector3;
}

export interface ConstellationStarLabelAnchor extends ConstellationStarLabelMeta {
  dir: THREE.Vector3;
}

export interface BuiltZodiacConstellationsOverlay {
  root: THREE.Group;
  labels: ZodiacConstellationLabelAnchor[];
  starLabels: ConstellationStarLabelAnchor[];
  dispose: () => void;
}

export const CONSTELLATION_SKY_RADIUS = 330;

export const ZODIAC_CONSTELLATION_LABELS: readonly ZodiacConstellationMeta[] =
  CONSTELLATION_LABELS;

export { CONSTELLATION_NAMED_STARS };

function toVec3(d: Vec3Dir): THREE.Vector3 {
  return new THREE.Vector3(d.x, d.y, d.z);
}

export function buildZodiacConstellationsOverlay(): BuiltZodiacConstellationsOverlay {
  const root = new THREE.Group();
  root.name = 'zodiac-constellations-sphere';
  root.visible = false;

  const R = CONSTELLATION_SKY_RADIUS;

  // 1. Subtle Ecliptic Great Circle Band (0..360 deg around XZ plane)
  const eclipticSegments = 180;
  const eclipticVerts = new Float32Array((eclipticSegments + 1) * 3);
  for (let i = 0; i <= eclipticSegments; i++) {
    const a = (i / eclipticSegments) * Math.PI * 2;
    eclipticVerts[i * 3] = Math.cos(a) * R;
    eclipticVerts[i * 3 + 1] = 0;
    eclipticVerts[i * 3 + 2] = Math.sin(a) * R;
  }
  const eclipticGeo = new THREE.BufferGeometry();
  eclipticGeo.setAttribute('position', new THREE.BufferAttribute(eclipticVerts, 3));
  const eclipticLine = new THREE.LineLoop(
    eclipticGeo,
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      fog: false,
    })
  );
  eclipticLine.renderOrder = -2;
  root.add(eclipticLine);

  // 2. 30-degree Zodiac House Meridian Ticks (+/- 14 deg ecliptic latitude)
  const tickCoords: number[] = [];
  for (let house = 0; house < 12; house++) {
    const lon = house * 30;
    const pLow = eclipticDegToSceneDir(lon, -14);
    const pHigh = eclipticDegToSceneDir(lon, 14);
    tickCoords.push(pLow.x * R, pLow.y * R, pLow.z * R, pHigh.x * R, pHigh.y * R, pHigh.z * R);
  }
  const tickGeo = new THREE.BufferGeometry();
  tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickCoords, 3));
  const tickLines = new THREE.LineSegments(
    tickGeo,
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      fog: false,
    })
  );
  tickLines.renderOrder = -2;
  root.add(tickLines);

  // 3. Constellation Asterism Stick-Figures & Anchor Stars (Ecliptic + Full-Sky Major)
  const eclipticLinePositions: number[] = [];
  const majorSkyLinePositions: number[] = [];
  const starPositions: number[] = [];
  const starColors: number[] = [];
  const starSizes: number[] = [];
  const labels: ZodiacConstellationLabelAnchor[] = [];
  const starLabels: ConstellationStarLabelAnchor[] = [];

  const warmColor = new THREE.Color('#fde68a');
  const coolColor = new THREE.Color('#bae6fd');
  const whiteColor = new THREE.Color('#f1f5f9');

  for (const cDef of CONSTELLATION_CATALOG) {
    const starDirs: Vec3Dir[] = [];
    const starVecs: THREE.Vector3[] = [];

    for (let sIdx = 0; sIdx < cDef.stars.length; sIdx++) {
      const s = cDef.stars[sIdx];
      const dir = resolveConstellationStarDir(s);
      starDirs.push(dir);
      const pos = new THREE.Vector3(dir.x * R, dir.y * R, dir.z * R);
      starVecs.push(pos);
      starPositions.push(pos.x, pos.y, pos.z);

      const col = s.hue === 'warm' ? warmColor : s.hue === 'cool' ? coolColor : whiteColor;
      const brightness = THREE.MathUtils.clamp(1.24 - s.mag * 0.14, 0.55, 1.38);
      starColors.push(col.r * brightness, col.g * brightness, col.b * brightness);
      // Scale visual star point radius smoothly by apparent visual magnitude
      starSizes.push(THREE.MathUtils.clamp(6.8 - s.mag * 1.1, 2.4, 7.6));

      if (s.labelStar) {
        starLabels.push({
          id: `${cDef.id}-star-${sIdx}`,
          name: s.name,
          constellationId: cDef.id,
          constellationName: cDef.name,
          mag: s.mag,
          hue: s.hue ?? 'white',
          dir: toVec3(dir).normalize(),
        });
      }
    }

    const targetLines =
      cDef.region === 'ecliptic' ? eclipticLinePositions : majorSkyLinePositions;
    for (const [a, b] of cDef.segments) {
      const va = starVecs[a];
      const vb = starVecs[b];
      if (!va || !vb) continue;
      targetLines.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
    }

    const labelDir = computeConstellationLabelDir(starDirs);
    labels.push({
      id: cDef.id,
      name: cDef.name,
      symbol: cDef.symbol,
      eclipticLonRange: cDef.eclipticLonRange,
      region: cDef.region,
      dir: toVec3(labelDir),
    });
  }

  // Ecliptic Zodiac asterism stick-figures (sky-cyan)
  const eclipticAsterismGeo = new THREE.BufferGeometry();
  eclipticAsterismGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(eclipticLinePositions, 3)
  );
  const eclipticAsterismLines = new THREE.LineSegments(
    eclipticAsterismGeo,
    new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      fog: false,
    })
  );
  eclipticAsterismLines.renderOrder = -2;
  root.add(eclipticAsterismLines);

  // Major Northern, Equatorial & Southern Sky asterism stick-figures (indigo-periwinkle)
  const majorSkyAsterismGeo = new THREE.BufferGeometry();
  majorSkyAsterismGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(majorSkyLinePositions, 3)
  );
  const majorSkyAsterismLines = new THREE.LineSegments(
    majorSkyAsterismGeo,
    new THREE.LineBasicMaterial({
      color: 0xa5b4fc,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      fog: false,
    })
  );
  majorSkyAsterismLines.renderOrder = -2;
  root.add(majorSkyAsterismLines);

  // Soft circular star nodes shader so stars render cleanly with halo instead of square points
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  starsGeo.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
  starsGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(starSizes, 1));

  const starsMat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: {
        value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, 2),
      },
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 color;
      varying vec3 vColor;
      uniform float uPixelRatio;
      void main() {
        vColor = color;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * 2.2;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float core = smoothstep(0.24, 0.0, d);
        float halo = pow(clamp(1.0 - d * 2.0, 0.0, 1.0), 2.2) * 0.75;
        float alpha = clamp(core + halo, 0.0, 1.0);
        gl_FragColor = vec4(vColor * (0.9 + core * 0.6), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const starPoints = new THREE.Points(starsGeo, starsMat);
  starPoints.renderOrder = -1;
  root.add(starPoints);

  const dispose = () => {
    root.traverse((obj) => {
      if (
        obj instanceof THREE.Line ||
        obj instanceof THREE.LineSegments ||
        obj instanceof THREE.LineLoop ||
        obj instanceof THREE.Points
      ) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    root,
    labels,
    starLabels,
    dispose,
  };
}
