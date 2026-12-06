export type YerkesLuminosityClass =
  | 'Ia+'
  | 'Ia'
  | 'Ib'
  | 'II'
  | 'III'
  | 'IV'
  | 'V'
  | 'VI'
  | 'VII';

export interface LuminosityClassOpticalProfile {
  luminosityClass: YerkesLuminosityClass;
  className: string;
  shortLabel: string;
  /** Multiplier applied to UnrealBloomPass strength for this luminosity class */
  bloomStrengthMult: number;
  /** Base UnrealBloomPass spread radius [0.36..0.92] */
  bloomRadius: number;
  /** Base UnrealBloomPass luminance threshold [0.64..0.96] (lower = richer halation) */
  bloomThreshold: number;
  /** Intrinsic optical lens flare brightness multiplier */
  flareIntensityGain: number;
  /** Angular reach multiplier for diffraction spikes & anamorphic wings */
  flareReachScale: number;
  /** Aperture starburst spike prominence */
  diffractionSpikeGain: number;
  /** Horizontal anamorphic streak prominence */
  anamorphicStreakGain: number;
  /** Multi-coated hexagonal & circular internal lens ghost prominence */
  ghostRingGain: number;
  /** Spectral RGB chromatic dispersion across iris halo & lens ghosts */
  chromaticDispersion: number;
}

export interface CameraAngleFlareInput {
  /** Dot product between camera forward unit vector and camera->star unit vector [0..1] */
  alignment: number;
  /** Projected star NDC coordinates in [-1..1] */
  ndcX: number;
  ndcY: number;
  /** True when star lies in front of the camera frustum near plane */
  inFront: boolean;
  /** Apparent angular radius of the star in radians: atan2(visualRadius, distance) */
  angularRadiusRad: number;
  /** Absolute Y component of camera->star unit direction [0..1] (0 = ecliptic plane) */
  elevationAbs: number;
  /** Analytic planetary eclipse occlusion factor [0 = eclipsed .. 1 = unobscured] */
  occlusionFactor: number;
  /** Optical profile derived from the star's Yerkes luminosity class */
  opticalProfile: LuminosityClassOpticalProfile;
  /** User starGlowIntensity setting [0..2.5] */
  starGlowIntensity: number;
  /** User sunIntensity setting [0..2.5] */
  sunIntensity: number;
  /** Extra temporal stress bloom intensity [0..1] */
  stressIntensity?: number;
  /** Focus dimming when inspecting the star disc directly [0..1] */
  starFocusDim?: number;
  /** Master toggle for post-processing bloom & dynamic lens flares */
  enabled?: boolean;
}

export interface CameraAngleFlareResponse {
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  flareBrightness: number;
  flareScale: number;
  diffractionWeight: number;
  anamorphicWeight: number;
  ghostWeight: number;
  chromaticDispersion: number;
  eclipticFactor: number;
  edgeFade: number;
}

interface LuminosityClassAnchor {
  className: string;
  shortLabel: string;
  bloomStrengthMult: number;
  bloomRadius: number;
  bloomThreshold: number;
  flareIntensityGain: number;
  flareReachScale: number;
  diffractionSpikeGain: number;
  anamorphicStreakGain: number;
  ghostRingGain: number;
  chromaticDispersion: number;
}

/**
 * Calibrated optical response anchors across the Morgan–Keenan / Yerkes
 * stellar luminosity sequence from hypergiants (Ia+) to white dwarfs (VII).
 */
export const LUMINOSITY_CLASS_ANCHORS: Record<YerkesLuminosityClass, LuminosityClassAnchor> = {
  'Ia+': {
    className: 'Hypergiant',
    shortLabel: 'Class Ia+ Hypergiant',
    bloomStrengthMult: 1.66,
    bloomRadius: 0.9,
    bloomThreshold: 0.65,
    flareIntensityGain: 1.82,
    flareReachScale: 1.65,
    diffractionSpikeGain: 1.75,
    anamorphicStreakGain: 1.7,
    ghostRingGain: 1.65,
    chromaticDispersion: 1.45,
  },
  Ia: {
    className: 'Luminous Supergiant',
    shortLabel: 'Class Ia Supergiant',
    bloomStrengthMult: 1.56,
    bloomRadius: 0.85,
    bloomThreshold: 0.69,
    flareIntensityGain: 1.68,
    flareReachScale: 1.54,
    diffractionSpikeGain: 1.62,
    anamorphicStreakGain: 1.58,
    ghostRingGain: 1.52,
    chromaticDispersion: 1.35,
  },
  Ib: {
    className: 'Supergiant',
    shortLabel: 'Class Ib Supergiant',
    bloomStrengthMult: 1.46,
    bloomRadius: 0.8,
    bloomThreshold: 0.72,
    flareIntensityGain: 1.54,
    flareReachScale: 1.42,
    diffractionSpikeGain: 1.48,
    anamorphicStreakGain: 1.45,
    ghostRingGain: 1.38,
    chromaticDispersion: 1.25,
  },
  II: {
    className: 'Bright Giant',
    shortLabel: 'Class II Bright Giant',
    bloomStrengthMult: 1.36,
    bloomRadius: 0.74,
    bloomThreshold: 0.76,
    flareIntensityGain: 1.4,
    flareReachScale: 1.3,
    diffractionSpikeGain: 1.35,
    anamorphicStreakGain: 1.32,
    ghostRingGain: 1.25,
    chromaticDispersion: 1.15,
  },
  III: {
    className: 'Giant',
    shortLabel: 'Class III Giant',
    bloomStrengthMult: 1.26,
    bloomRadius: 0.68,
    bloomThreshold: 0.8,
    flareIntensityGain: 1.28,
    flareReachScale: 1.2,
    diffractionSpikeGain: 1.24,
    anamorphicStreakGain: 1.2,
    ghostRingGain: 1.14,
    chromaticDispersion: 1.05,
  },
  IV: {
    className: 'Subgiant',
    shortLabel: 'Class IV Subgiant',
    bloomStrengthMult: 1.14,
    bloomRadius: 0.62,
    bloomThreshold: 0.84,
    flareIntensityGain: 1.14,
    flareReachScale: 1.08,
    diffractionSpikeGain: 1.12,
    anamorphicStreakGain: 1.08,
    ghostRingGain: 1.02,
    chromaticDispersion: 0.94,
  },
  V: {
    className: 'Main Sequence',
    shortLabel: 'Class V Main Sequence',
    bloomStrengthMult: 1.0,
    bloomRadius: 0.56,
    bloomThreshold: 0.89,
    flareIntensityGain: 1.0,
    flareReachScale: 0.96,
    diffractionSpikeGain: 0.98,
    anamorphicStreakGain: 0.95,
    ghostRingGain: 0.9,
    chromaticDispersion: 0.84,
  },
  VI: {
    className: 'Subdwarf',
    shortLabel: 'Class VI Subdwarf',
    bloomStrengthMult: 0.86,
    bloomRadius: 0.48,
    bloomThreshold: 0.93,
    flareIntensityGain: 0.82,
    flareReachScale: 0.78,
    diffractionSpikeGain: 0.8,
    anamorphicStreakGain: 0.76,
    ghostRingGain: 0.7,
    chromaticDispersion: 0.68,
  },
  VII: {
    className: 'White Dwarf',
    shortLabel: 'Class VII White Dwarf',
    bloomStrengthMult: 0.78,
    bloomRadius: 0.42,
    bloomThreshold: 0.95,
    flareIntensityGain: 0.72,
    flareReachScale: 0.66,
    diffractionSpikeGain: 0.72,
    anamorphicStreakGain: 0.64,
    ghostRingGain: 0.58,
    chromaticDispersion: 0.62,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(x: number, edge0: number, edge1: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Parses a Morgan–Keenan / Yerkes luminosity class from a stellar designation
 * such as "G2V Yellow Dwarf", "B1III-IV", "K5III", "B8Ia", "M1-2Ia-ab",
 * "F5IV-V", "sdM2", or "DA2". Falls back smoothly using solar luminosity when
 * no explicit class token is present.
 */
export function parseYerkesLuminosityClass(
  spectralDesignation: string,
  luminositySolar = 1.0
): YerkesLuminosityClass {
  const primaryToken = spectralDesignation.trim().split(/[\s+/]+/)[0] ?? '';

  // Compact white dwarf prefix (DA, DB, DC, DO, DQ, DZ, D)
  if (/^D[ABCOQZ]?[0-9.]*/i.test(primaryToken)) {
    return 'VII';
  }
  // Subdwarf prefix (sdO, sdB, sdM, etc.)
  if (/^sd[OBAFGKM]/i.test(primaryToken)) {
    return 'VI';
  }

  // Extract luminosity class suffix after OBAFGKM spectral letter + optional subclass digits
  const mkMatch = /^[OBAFGKM][0-9]*(?:\.[0-9]+)?(?:-[0-9]+(?:\.[0-9]+)?)?(.*)/i.exec(
    primaryToken
  );
  const suffix = mkMatch ? mkMatch[1] : primaryToken;

  if (/Ia\+|Ia0|0\b/i.test(suffix)) return 'Ia+';
  if (/Ia/i.test(suffix)) return 'Ia';
  if (/Ib/i.test(suffix)) return 'Ib';
  if (/VII/.test(suffix)) return 'VII';
  if (/VI/.test(suffix)) return 'VI';
  if (/IV/.test(suffix) && !/III/.test(suffix)) return 'IV';
  if (/III/.test(suffix)) return 'III';
  if (/II/.test(suffix)) return 'II';
  if (/V/.test(suffix)) return 'V';
  if (/I(?![a-z])/i.test(suffix)) return 'Ib';

  // Luminosity fallback when only a rough description or temperature exists
  if (luminositySolar >= 25000) return 'Ia';
  if (luminositySolar >= 3000) return 'Ib';
  if (luminositySolar >= 450) return 'II';
  if (luminositySolar >= 30) return 'III';
  if (luminositySolar >= 4) return 'IV';
  if (luminositySolar <= 0.0002) return 'VII';
  return 'V';
}

/**
 * Computes a physically grounded optical bloom & lens-flare profile for any star
 * from its Yerkes luminosity class and continuous bolometric luminosity (L☉).
 */
export function computeLuminosityClassOpticalProfile(
  spectralDesignation: string,
  luminositySolar = 1.0
): LuminosityClassOpticalProfile {
  const luminosityClass = parseYerkesLuminosityClass(spectralDesignation, luminositySolar);
  const anchor = LUMINOSITY_CLASS_ANCHORS[luminosityClass];

  // Continuous logarithmic bolometric modulation centered at 1 L☉ so stars within the
  // same class (e.g., Sirius A1V at 25.4 L☉ vs. Sol G2V at 1 L☉ vs. TRAPPIST-1 M8V at 0.00055 L☉)
  // exhibit realistic relative radiance and sense of scale.
  const logLum = Math.log10(Math.max(0.0004, luminositySolar));
  const lumNorm = clamp(logLum / 4.2, -0.82, 1.0); // ~ -0.78 (M8V) .. 0 (Sol) .. +1.0 (Spica/Supergiant)
  const continuousScale = clamp(1.0 + lumNorm * 0.24, 0.78, 1.32);

  return {
    luminosityClass,
    className: anchor.className,
    shortLabel: anchor.shortLabel,
    bloomStrengthMult: clamp(anchor.bloomStrengthMult * (0.94 + 0.12 * continuousScale), 0.68, 1.85),
    bloomRadius: clamp(anchor.bloomRadius + lumNorm * 0.06, 0.36, 0.94),
    bloomThreshold: clamp(anchor.bloomThreshold - lumNorm * 0.045, 0.62, 0.96),
    flareIntensityGain: clamp(anchor.flareIntensityGain * continuousScale, 0.56, 2.25),
    flareReachScale: clamp(anchor.flareReachScale * (0.9 + 0.14 * continuousScale), 0.52, 1.85),
    diffractionSpikeGain: clamp(anchor.diffractionSpikeGain * continuousScale, 0.55, 2.1),
    anamorphicStreakGain: clamp(anchor.anamorphicStreakGain * continuousScale, 0.52, 2.05),
    ghostRingGain: clamp(anchor.ghostRingGain * (0.92 + 0.12 * continuousScale), 0.48, 1.9),
    chromaticDispersion: clamp(anchor.chromaticDispersion * (0.94 + 0.1 * continuousScale), 0.52, 1.6),
  };
}

/**
 * Evaluates frame-by-frame camera-angle & apparent-scale bloom and dynamic lens-flare
 * optics for a star, writing into an optional pre-allocated scratch object (zero GC).
 */
export function computeCameraAngleFlareResponse(
  input: CameraAngleFlareInput,
  out?: CameraAngleFlareResponse
): CameraAngleFlareResponse {
  const target: CameraAngleFlareResponse = out ?? {
    bloomStrength: 0,
    bloomRadius: 0.56,
    bloomThreshold: 0.89,
    flareBrightness: 0,
    flareScale: 0.5,
    diffractionWeight: 0,
    anamorphicWeight: 0,
    ghostWeight: 0,
    chromaticDispersion: 0.8,
    eclipticFactor: 0.7,
    edgeFade: 0,
  };

  const {
    alignment,
    ndcX,
    ndcY,
    inFront,
    angularRadiusRad,
    elevationAbs,
    occlusionFactor,
    opticalProfile,
    starGlowIntensity,
    sunIntensity,
    stressIntensity = 0,
    starFocusDim = 1.0,
    enabled = true,
  } = input;

  const stress = clamp(stressIntensity, 0, 1);
  if (!enabled) {
    target.bloomStrength = stress > 0.01 ? clamp(0.22 * stress, 0, 0.45) : 0;
    target.bloomRadius = opticalProfile.bloomRadius;
    target.bloomThreshold = 0.94;
    target.flareBrightness = 0;
    target.flareScale = 0.4;
    target.diffractionWeight = 0;
    target.anamorphicWeight = 0;
    target.ghostWeight = 0;
    target.chromaticDispersion = opticalProfile.chromaticDispersion;
    target.eclipticFactor = 0.6;
    target.edgeFade = 0;
    return target;
  }

  const g = clamp(starGlowIntensity, 0, 2.5);
  const sun = clamp(sunIntensity, 0, 2.5);
  const occ = clamp(occlusionFactor, 0, 1);
  const align = inFront ? clamp(alignment, 0, 1) : 0;

  // Smooth viewport edge roll-off so flares glide past screen borders naturally
  const maxEdge = Math.max(Math.abs(ndcX), Math.abs(ndcY));
  const edgeFade = inFront ? 1 - smoothstep(maxEdge, 0.86, 1.32) : 0;

  // Apparent angular scale: flying closer to a star enlarges the optical flare & bloom halation
  const angNorm = clamp(Math.pow(Math.max(0.002, angularRadiusRad) / 0.28, 0.44), 0.26, 1.38);
  const flareScale = clamp(angNorm * opticalProfile.flareReachScale, 0.28, 1.85);

  // Camera sightline grazing vs. polar angle: ecliptic views amplify anamorphic streaks
  const eclipticFactor = clamp(1.0 - 0.5 * clamp(elevationAbs, 0, 1), 0.44, 1.0);

  // Direct camera sightline alignment swells photographic bloom & diffraction spikes
  const alignCurve = Math.pow(align, 1.45);
  const angleBloomBoost = 0.78 + 0.38 * alignCurve * edgeFade * occ;

  // Off-axis optical angle drives internal multi-coated lens ghosts across screen center
  const radialNdc = Math.hypot(ndcX, ndcY);
  const offAxisBell = smoothstep(radialNdc, 0.05, 0.34) * (1 - smoothstep(radialNdc, 0.95, 1.38));

  // Post-processing UnrealBloomPass dynamic targets (luminosity class + camera angle + angular scale)
  const baseGlow = g <= 0.001 ? 0 : Math.pow(g, 0.88);
  const rawBloom =
    (0.05 + 0.36 * baseGlow * opticalProfile.bloomStrengthMult + 0.07 * sun) *
      angleBloomBoost +
    0.22 * stress;

  target.bloomStrength = clamp(rawBloom, 0.04, 1.38);
  target.bloomRadius = clamp(
    opticalProfile.bloomRadius + 0.14 * alignCurve * edgeFade * occ + 0.08 * (angNorm - 0.6),
    0.34,
    0.96
  );
  target.bloomThreshold = clamp(
    opticalProfile.bloomThreshold - 0.09 * alignCurve * edgeFade * occ - 0.04 * Math.min(g, 1.5),
    0.58,
    0.96
  );

  // Final dynamic lens flare brightness
  const intensityDriver = baseGlow * (0.28 + 0.72 * Math.min(sun, 2.2));
  const alignBrightness = 0.34 + 0.66 * alignCurve;
  target.flareBrightness =
    inFront && intensityDriver > 0.004 && occ > 0.004
      ? clamp(
          edgeFade *
            occ *
            intensityDriver *
            opticalProfile.flareIntensityGain *
            alignBrightness *
            (0.68 + 0.44 * angNorm) *
            clamp(starFocusDim, 0.2, 1.0),
          0,
          2.2
        )
      : 0;

  target.flareScale = flareScale;
  target.diffractionWeight = clamp(
    opticalProfile.diffractionSpikeGain * (0.58 + 0.52 * alignCurve),
    0,
    2.2
  );
  target.anamorphicWeight = clamp(
    opticalProfile.anamorphicStreakGain * (0.52 + 0.48 * eclipticFactor) * (0.62 + 0.38 * alignCurve),
    0,
    2.2
  );
  target.ghostWeight = clamp(
    opticalProfile.ghostRingGain * offAxisBell * (0.45 + 0.55 * alignCurve) * eclipticFactor,
    0,
    1.85
  );
  target.chromaticDispersion = opticalProfile.chromaticDispersion;
  target.eclipticFactor = eclipticFactor;
  target.edgeFade = edgeFade;

  return target;
}
