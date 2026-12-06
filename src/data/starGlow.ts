import { getSpectralClassFromTemp } from './systems';

export type SpectralClassLetter = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';

export interface StarGlowPalette {
  spectralClass: SpectralClassLetter;
  subclassDigit: number;
  mkCode: string;
  hueLabel: string;
  coreHex: string;
  innerGlowHex: string;
  outerGlowHex: string;
  flareHex: string;
  intrinsicGain: number;
}

export interface StarGlowShaderParams {
  photosphereRadianceBoost: number;
  photosphereLimbGlow: number;
  chromosphereIntensity: number;
  innerCoronaOpacity: number;
  innerCoronaScaleMult: number;
  outerHaloOpacity: number;
  outerHaloScaleMult: number;
  prominenceOpacity: number;
  bloomStrength: number;
  lensFlareMultiplier: number;
  anamorphicMultiplier: number;
  clusterGlowGain: number;
  starfieldBrightness: number;
}

export const DEFAULT_STAR_GLOW_INTENSITY = 1.0;
export const MIN_STAR_GLOW_INTENSITY = 0.0;
export const MAX_STAR_GLOW_INTENSITY = 2.5;

type RgbTuple = [number, number, number];

interface SpectralGlowAnchor {
  hueLabel: string;
  coreRgb: RgbTuple;
  innerGlowRgb: RgbTuple;
  outerGlowRgb: RgbTuple;
  flareRgb: RgbTuple;
  intrinsicGain: number;
  tempMinK: number;
  tempMaxK: number;
}

/**
 * Calibrated spectral-class glow anchors from hottest O-type blue-white supergiants
 * down to cool M-dwarf deep orange-red convective stars.
 */
export const SPECTRAL_GLOW_ANCHORS: Record<SpectralClassLetter, SpectralGlowAnchor> = {
  O: {
    hueLabel: 'Bright Blue-White',
    coreRgb: [242, 248, 255],
    innerGlowRgb: [142, 198, 255],
    outerGlowRgb: [56, 130, 255],
    flareRgb: [108, 178, 255],
    intrinsicGain: 1.24,
    tempMinK: 30000,
    tempMaxK: 45000,
  },
  B: {
    hueLabel: 'Luminous Blue-White',
    coreRgb: [244, 250, 255],
    innerGlowRgb: [158, 212, 255],
    outerGlowRgb: [72, 156, 255],
    flareRgb: [128, 196, 255],
    intrinsicGain: 1.16,
    tempMinK: 10000,
    tempMaxK: 30000,
  },
  A: {
    hueLabel: 'Crisp White-Blue',
    coreRgb: [252, 254, 255],
    innerGlowRgb: [210, 232, 255],
    outerGlowRgb: [132, 184, 255],
    flareRgb: [186, 218, 255],
    intrinsicGain: 1.08,
    tempMinK: 7500,
    tempMaxK: 10000,
  },
  F: {
    hueLabel: 'Warm White',
    coreRgb: [255, 253, 242],
    innerGlowRgb: [255, 242, 202],
    outerGlowRgb: [252, 218, 132],
    flareRgb: [255, 236, 180],
    intrinsicGain: 1.03,
    tempMinK: 6000,
    tempMaxK: 7500,
  },
  G: {
    hueLabel: 'Golden-Amber',
    coreRgb: [255, 248, 224],
    innerGlowRgb: [255, 208, 96],
    outerGlowRgb: [245, 148, 24],
    flareRgb: [252, 192, 68],
    intrinsicGain: 1.0,
    tempMinK: 5200,
    tempMaxK: 6000,
  },
  K: {
    hueLabel: 'Warm Orange',
    coreRgb: [255, 232, 198],
    innerGlowRgb: [255, 148, 62],
    outerGlowRgb: [232, 86, 18],
    flareRgb: [248, 128, 46],
    intrinsicGain: 0.96,
    tempMinK: 3700,
    tempMaxK: 5200,
  },
  M: {
    hueLabel: 'Deep Orange-Red',
    coreRgb: [255, 204, 162],
    innerGlowRgb: [248, 86, 36],
    outerGlowRgb: [204, 32, 22],
    flareRgb: [238, 68, 36],
    intrinsicGain: 0.94,
    tempMinK: 2300,
    tempMaxK: 3700,
  },
};

const SPECTRAL_SEQUENCE: ReadonlyArray<SpectralClassLetter> = ['O', 'B', 'A', 'F', 'G', 'K', 'M'];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mixRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  const f = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

function rgbToHex(rgb: RgbTuple): string {
  const ch = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${ch(rgb[0])}${ch(rgb[1])}${ch(rgb[2])}`;
}

/**
 * Dynamically calculates a star's multi-layer glow palette from its Morgan–Keenan
 * spectral class, subclass digit (0–9), and effective photospheric temperature.
 * Late M-dwarfs shift into deeper ember orange-red, while early O-type stars blaze
 * intense bright blue-white.
 */
export function computeSpectralStarGlowPalette(
  spectralDesignation: string,
  tempK = 5772
): StarGlowPalette {
  const trimmed = spectralDesignation.trim();
  const mkMatch = /^([OBAFGKM])([0-9](?:\.[0-9]+)?)?([IVa-e]*)/i.exec(trimmed);

  const spectralClass: SpectralClassLetter = mkMatch
    ? (mkMatch[1].toUpperCase() as SpectralClassLetter)
    : getSpectralClassFromTemp(tempK);

  const anchor = SPECTRAL_GLOW_ANCHORS[spectralClass];

  // Determine subclass position 0 (hottest in class) -> 9 (coolest in class)
  let subclassDigit: number;
  if (mkMatch && mkMatch[2] !== undefined) {
    subclassDigit = clamp(parseFloat(mkMatch[2]), 0, 9.5);
  } else {
    const tempSpan = Math.max(100, anchor.tempMaxK - anchor.tempMinK);
    const coolFraction = clamp((anchor.tempMaxK - tempK) / tempSpan, 0, 1);
    subclassDigit = Math.round(coolFraction * 9 * 10) / 10;
  }

  const mkCode = mkMatch
    ? `${spectralClass}${mkMatch[2] ?? ''}${mkMatch[3] || 'V'}`
    : `${spectralClass}${Math.round(subclassDigit)}V`;

  const idx = SPECTRAL_SEQUENCE.indexOf(spectralClass);
  const coolerNeighbor =
    idx < SPECTRAL_SEQUENCE.length - 1 ? SPECTRAL_GLOW_ANCHORS[SPECTRAL_SEQUENCE[idx + 1]] : null;
  const hotterNeighbor = idx > 0 ? SPECTRAL_GLOW_ANCHORS[SPECTRAL_SEQUENCE[idx - 1]] : null;

  let coreRgb: RgbTuple = [...anchor.coreRgb];
  let innerGlowRgb: RgbTuple = [...anchor.innerGlowRgb];
  let outerGlowRgb: RgbTuple = [...anchor.outerGlowRgb];
  let flareRgb: RgbTuple = [...anchor.flareRgb];
  let intrinsicGain = anchor.intrinsicGain;

  // Smooth intra-class interpolation toward adjacent spectral classes
  const centeredSub = (subclassDigit - 4.5) / 4.5; // -1 (hotter end) .. +1 (cooler end)
  if (centeredSub > 0 && coolerNeighbor) {
    const blend = centeredSub * 0.34;
    coreRgb = mixRgb(coreRgb, coolerNeighbor.coreRgb, blend);
    innerGlowRgb = mixRgb(innerGlowRgb, coolerNeighbor.innerGlowRgb, blend);
    outerGlowRgb = mixRgb(outerGlowRgb, coolerNeighbor.outerGlowRgb, blend);
    flareRgb = mixRgb(flareRgb, coolerNeighbor.flareRgb, blend);
    intrinsicGain += (coolerNeighbor.intrinsicGain - intrinsicGain) * blend;
  } else if (centeredSub < 0 && hotterNeighbor) {
    const blend = -centeredSub * 0.3;
    coreRgb = mixRgb(coreRgb, hotterNeighbor.coreRgb, blend);
    innerGlowRgb = mixRgb(innerGlowRgb, hotterNeighbor.innerGlowRgb, blend);
    outerGlowRgb = mixRgb(outerGlowRgb, hotterNeighbor.outerGlowRgb, blend);
    flareRgb = mixRgb(flareRgb, hotterNeighbor.flareRgb, blend);
    intrinsicGain += (hotterNeighbor.intrinsicGain - intrinsicGain) * blend;
  }

  // Ultra-cool late M-dwarfs (M5–M9, e.g., TRAPPIST-1 at 2,566 K) deepen into ember crimson-orange
  if (spectralClass === 'M' && subclassDigit > 4.5) {
    const lateM = clamp((subclassDigit - 4.5) / 4.5, 0, 1);
    coreRgb = mixRgb(coreRgb, [255, 174, 126], lateM * 0.52);
    innerGlowRgb = mixRgb(innerGlowRgb, [236, 58, 24], lateM * 0.6);
    outerGlowRgb = mixRgb(outerGlowRgb, [172, 18, 16], lateM * 0.65);
    flareRgb = mixRgb(flareRgb, [220, 44, 24], lateM * 0.55);
  }

  // Earliest O-type stars (O2–O5, >= 38,000 K) push brighter blue-white
  if (spectralClass === 'O' && subclassDigit < 5) {
    const earlyO = clamp((5 - subclassDigit) / 5, 0, 1);
    coreRgb = mixRgb(coreRgb, [248, 252, 255], earlyO * 0.5);
    innerGlowRgb = mixRgb(innerGlowRgb, [176, 218, 255], earlyO * 0.45);
    outerGlowRgb = mixRgb(outerGlowRgb, [84, 152, 255], earlyO * 0.4);
  }

  return {
    spectralClass,
    subclassDigit,
    mkCode,
    hueLabel: anchor.hueLabel,
    coreHex: rgbToHex(coreRgb),
    innerGlowHex: rgbToHex(innerGlowRgb),
    outerGlowHex: rgbToHex(outerGlowRgb),
    flareHex: rgbToHex(flareRgb),
    intrinsicGain: Math.round(intrinsicGain * 1000) / 1000,
  };
}

/**
 * Computes bounded, zero-allocation GPU shader, corona sprite, bloom, and flare
 * parameters from the user's adjustable Star Glow Intensity setting [0..2.5].
 */
export function computeStarGlowShaderParams(
  starGlowIntensity: number,
  sunIntensity: number,
  palette: StarGlowPalette,
  stressIntensity = 0,
  out?: StarGlowShaderParams
): StarGlowShaderParams {
  const g = clamp(starGlowIntensity, MIN_STAR_GLOW_INTENSITY, MAX_STAR_GLOW_INTENSITY);
  const sun = clamp(sunIntensity, 0, 2.5);
  const gain = palette.intrinsicGain;
  const effG = g * gain;

  const target = out ?? {
    photosphereRadianceBoost: 0,
    photosphereLimbGlow: 0,
    chromosphereIntensity: 0,
    innerCoronaOpacity: 0,
    innerCoronaScaleMult: 0,
    outerHaloOpacity: 0,
    outerHaloScaleMult: 0,
    prominenceOpacity: 0,
    bloomStrength: 0,
    lensFlareMultiplier: 0,
    anamorphicMultiplier: 0,
    clusterGlowGain: 0,
    starfieldBrightness: 1,
  };

  // Photosphere stays crisp even at 0% glow, lifting cleanly as glow rises
  target.photosphereRadianceBoost = clamp(
    0.72 + 0.34 * sun + 0.24 * effG,
    0.35,
    2.45
  );
  target.photosphereLimbGlow = clamp(effG * 0.58, 0, 1.85);
  target.chromosphereIntensity = clamp(effG * 1.18, 0, 3.1);

  // Inner corona & wider outer spectral halo scale smoothly from 0 (off) to lush radiance
  target.innerCoronaOpacity = g <= 0.001 ? 0 : clamp(0.62 * Math.pow(effG, 0.85), 0, 0.98);
  target.innerCoronaScaleMult = clamp(2.85 + 1.55 * Math.min(effG, 2.2), 2.5, 6.4);

  target.outerHaloOpacity = g <= 0.001 ? 0 : clamp(0.42 * Math.pow(effG, 0.92), 0, 0.92);
  target.outerHaloScaleMult = clamp(4.6 + 3.2 * Math.min(effG, 2.3), 4.2, 12.2);

  target.prominenceOpacity = clamp(0.22 + 0.44 * effG, 0.14, 0.95);

  // HDR Bloom responds cleanly to star glow intensity while respecting stress bloom
  target.bloomStrength = clamp(
    0.04 + 0.38 * effG + 0.08 * sun + 0.22 * clamp(stressIntensity, 0, 1),
    0.04,
    1.18
  );

  // Optical lens flare & anamorphic streak follow both star glow and sun intensity
  const glowCurve = g <= 0.001 ? 0 : Math.pow(g, 0.88);
  target.lensFlareMultiplier = clamp(glowCurve * (0.28 + 0.72 * Math.min(sun, 2.2)), 0, 2.4);
  target.anamorphicMultiplier = clamp(glowCurve * (0.24 + 0.76 * Math.min(sun, 2.2)), 0, 2.4);

  // Neighboring catalog stars (Star Cluster View) and background starfield glow response
  target.clusterGlowGain = clamp(0.18 + 0.82 * g, 0.15, 2.45);
  target.starfieldBrightness = clamp(0.66 + 0.34 * g, 0.62, 1.52);

  return target;
}
