import * as THREE from 'three';
import { getStarColorFromTemperature, StarSystemData, StellarColorProfile } from '../data/systems';

export type SpectralClassKey = StellarColorProfile['spectralClass'];

export interface SpectralClassSpec {
  key: SpectralClassKey;
  typeTag: string;
  classificationLabel: string;
  tempRange: string;
  colorHex: string;
  accentHex: string;
  badgeBorderClass: string;
  badgeTextClass: string;
}

export const SPECTRAL_CLASS_ORDER: ReadonlyArray<SpectralClassKey> = [
  'O',
  'B',
  'A',
  'F',
  'G',
  'K',
  'M',
];

export const SPECTRAL_CLASS_SPECS: Record<SpectralClassKey, SpectralClassSpec> = {
  O: {
    key: 'O',
    typeTag: 'O-Type',
    classificationLabel: 'Blue Supergiant',
    tempRange: '≥30,000 K',
    colorHex: '#3b82f6',
    accentHex: '#93c5fd',
    badgeBorderClass: 'border-blue-400/70',
    badgeTextClass: 'text-blue-200',
  },
  B: {
    key: 'B',
    typeTag: 'B-Type',
    classificationLabel: 'Blue-White Star',
    tempRange: '10k–30k K',
    colorHex: '#38bdf8',
    accentHex: '#bae6fd',
    badgeBorderClass: 'border-sky-400/70',
    badgeTextClass: 'text-sky-200',
  },
  A: {
    key: 'A',
    typeTag: 'A-Type',
    classificationLabel: 'White-Blue Star',
    tempRange: '7.5k–10k K',
    colorHex: '#e0f2fe',
    accentHex: '#ffffff',
    badgeBorderClass: 'border-slate-200/70',
    badgeTextClass: 'text-slate-100',
  },
  F: {
    key: 'F',
    typeTag: 'F-Type',
    classificationLabel: 'Yellow-White Star',
    tempRange: '6k–7.5k K',
    colorHex: '#fef08a',
    accentHex: '#fef9c3',
    badgeBorderClass: 'border-yellow-200/70',
    badgeTextClass: 'text-yellow-100',
  },
  G: {
    key: 'G',
    typeTag: 'G-Type',
    classificationLabel: 'Yellow Dwarf',
    tempRange: '5.2k–6k K',
    colorHex: '#facc15',
    accentHex: '#fde047',
    badgeBorderClass: 'border-yellow-400/75',
    badgeTextClass: 'text-yellow-200',
  },
  K: {
    key: 'K',
    typeTag: 'K-Type',
    classificationLabel: 'Orange Dwarf',
    tempRange: '3.7k–5.2k K',
    colorHex: '#fb923c',
    accentHex: '#fdba74',
    badgeBorderClass: 'border-orange-400/75',
    badgeTextClass: 'text-orange-200',
  },
  M: {
    key: 'M',
    typeTag: 'M-Dwarf',
    classificationLabel: 'Red Dwarf',
    tempRange: '<3,700 K',
    colorHex: '#ef4444',
    accentHex: '#fca5a5',
    badgeBorderClass: 'border-red-400/75',
    badgeTextClass: 'text-red-200',
  },
};

export interface ResolvedSpectralInfo {
  spec: SpectralClassSpec;
  mkCode: string;
}

export function resolveSpectralClassification(
  spectralDesignation: string,
  tempK = 5772
): ResolvedSpectralInfo {
  const trimmed = spectralDesignation.trim();
  const mkMatch = /^([OBAFGKM][0-9.]*[IVa-e]*)/i.exec(trimmed);
  const letterMatch = /^([OBAFGKM])/i.exec(trimmed);

  const key: SpectralClassKey = letterMatch
    ? (letterMatch[1].toUpperCase() as SpectralClassKey)
    : getStarColorFromTemperature(tempK).spectralClass;

  const spec = SPECTRAL_CLASS_SPECS[key];
  const mkCode = mkMatch ? mkMatch[1] : `${key}V`;
  return { spec, mkCode };
}

export interface BuiltHostStarSpectralHalo {
  root: THREE.Group;
  info: ResolvedSpectralInfo;
  update: (camera: THREE.Camera, elapsedSec: number) => void;
}

export function buildHostStarSpectralHalo(
  system: StarSystemData
): BuiltHostStarSpectralHalo {
  const info = resolveSpectralClassification(system.star.spectralOrClass, system.starTempK);
  const { spec } = info;
  const R = Math.max(0.6, system.star.visualRadius);

  const root = new THREE.Group();
  root.name = `spectral-class-halo-${system.id}`;
  root.visible = false;

  const primaryColor = new THREE.Color(spec.colorHex);
  const accentColor = new THREE.Color(spec.accentHex);

  // 1. Camera-facing radial volumetric spectral classification aura
  const billboardGeo = new THREE.PlaneGeometry(R * 6.4, R * 6.4);
  const billboardMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: primaryColor.clone() },
      uAccent: { value: accentColor.clone() },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uAccent;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);
        float pulse = 0.92 + 0.08 * sin(uTime * 1.8);

        // Soft outer classification glow peaking outside the photosphere (r ~ 0.42..0.72)
        float innerCut = smoothstep(0.24, 0.38, r);
        float outerFade = 1.0 - smoothstep(0.45, 0.98, r);
        float aura = innerCut * outerFade * 0.56;

        // Crisp concentric spectral diagnostic rings
        float ring1 = exp(-pow((r - 0.56) / 0.022, 2.0)) * 0.85;
        float ring2 = exp(-pow((r - 0.70) / 0.015, 2.0)) * 0.55;

        // Subtle azimuthal graduation shimmer on outer ring
        float ticks = 0.8 + 0.2 * cos(angle * 12.0 + uTime * 0.35);

        vec3 col = uColor * (aura + ring1 * 0.95) + uAccent * (ring2 * ticks);
        float alpha = clamp((aura * 0.78 + ring1 * 0.75 + ring2 * 0.52) * pulse, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const haloBillboard = new THREE.Mesh(billboardGeo, billboardMat);
  haloBillboard.renderOrder = 4;
  root.add(haloBillboard);

  // 2. Ecliptic equatorial spectral collar ring
  const collarGeo = new THREE.RingGeometry(R * 1.72, R * 1.84, 72);
  const collarMat = new THREE.MeshBasicMaterial({
    color: primaryColor,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const collarRing = new THREE.Mesh(collarGeo, collarMat);
  collarRing.rotation.x = -Math.PI / 2;
  root.add(collarRing);

  // 3. Astrometric graduation ticks around the ecliptic collar (24 ticks, cardinal emphasis)
  const tickCount = 24;
  const tickVerts = new Float32Array(tickCount * 2 * 3);
  for (let i = 0; i < tickCount; i++) {
    const theta = (i / tickCount) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const isCardinal = i % 6 === 0;
    const r0 = R * 1.88;
    const r1 = R * (isCardinal ? 2.26 : 2.06);
    const idx = i * 6;
    tickVerts[idx] = cos * r0;
    tickVerts[idx + 1] = 0;
    tickVerts[idx + 2] = sin * r0;
    tickVerts[idx + 3] = cos * r1;
    tickVerts[idx + 4] = 0;
    tickVerts[idx + 5] = sin * r1;
  }
  const tickGeo = new THREE.BufferGeometry();
  tickGeo.setAttribute('position', new THREE.BufferAttribute(tickVerts, 3));
  const tickMat = new THREE.LineBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const tickSegments = new THREE.LineSegments(tickGeo, tickMat);
  root.add(tickSegments);

  // 4. Inclined meridian classification halo ring for 3D depth at low camera angles
  const meridianGeo = new THREE.TorusGeometry(R * 1.94, Math.max(0.022, R * 0.015), 8, 72);
  const meridianMat = new THREE.MeshBasicMaterial({
    color: primaryColor,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const meridianRing = new THREE.Mesh(meridianGeo, meridianMat);
  meridianRing.rotation.x = Math.PI * 0.34;
  meridianRing.rotation.z = Math.PI * 0.14;
  root.add(meridianRing);

  const update = (camera: THREE.Camera, elapsedSec: number) => {
    billboardMat.uniforms.uTime.value = elapsedSec;
    haloBillboard.quaternion.copy(camera.quaternion);
    meridianRing.rotation.y = elapsedSec * 0.16;
    tickSegments.rotation.y = -elapsedSec * 0.05;
  };

  return {
    root,
    info,
    update,
  };
}
