import { CelestialBodyData } from './systems';

export const SOLAR_MASS_IN_EARTH = 332946;
export const SIDEREAL_YEAR_DAYS = 365.25636;
export const EARTH_RADIUS_KM = 6371.0;
export const EARTH_SUN_TIDAL_MS2 = 5.05e-7;

export function computeSiderealPeriodDays(body: CelestialBodyData, starMassSolar: number): number {
  if (body.kind === 'star' || body.semiMajorAxisAU <= 0 || starMassSolar <= 0) {
    return 0;
  }
  const totalMassSolar = starMassSolar + Math.max(0, body.massEarth) / SOLAR_MASS_IN_EARTH;
  const periodYears = Math.sqrt(Math.pow(body.semiMajorAxisAU, 3) / totalMassSolar);
  return periodYears * SIDEREAL_YEAR_DAYS;
}

export function formatSiderealEarthDays(days: number): string {
  if (days <= 0) return '—';
  if (days < 10) return days.toFixed(3);
  if (days < 1000) return days.toFixed(2);
  if (days < 10000) {
    return days.toLocaleString('en-US', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }
  return Math.round(days).toLocaleString('en-US');
}

export function formatPeriod(days: number): string {
  if (days <= 0) return '—';
  if (days < 2) return `${(days * 24).toFixed(2)} hr`;
  if (days > 730) return `${(days / 365.25).toFixed(2)} yr`;
  return `${days.toFixed(2)} d`;
}

export function formatPeriodSecondary(days: number): string {
  if (days <= 0) return '';
  const degPerDay = 360 / days;
  const rateStr =
    degPerDay >= 10
      ? `${degPerDay.toFixed(1)}°/d`
      : degPerDay >= 0.1
        ? `${degPerDay.toFixed(2)}°/d`
        : `${degPerDay.toFixed(3)}°/d`;
  const earthYears = days / SIDEREAL_YEAR_DAYS;
  const yrStr =
    earthYears >= 100
      ? `${earthYears.toFixed(1)} yr`
      : earthYears >= 0.1
        ? `${earthYears.toFixed(2)} yr`
        : `${earthYears.toFixed(3)} yr`;
  return `${yrStr} · ${rateStr}`;
}

export function formatRadius(km: number): string {
  return `${km.toLocaleString('en-US', { maximumFractionDigits: 0 })} km`;
}

export function formatMass(mEarth: number): string {
  if (mEarth >= 1000) return `${(mEarth / SOLAR_MASS_IN_EARTH).toFixed(3)} M☉`;
  if (mEarth >= 15) return `${mEarth.toFixed(1)} M⊕`;
  return `${mEarth.toFixed(3)} M⊕`;
}

export function formatSolarMass(mSolar: number): string {
  return mSolar < 0.1 ? mSolar.toFixed(4) : mSolar.toFixed(3);
}

/**
 * Formats surface gravity in Earth g:
 * - 2 decimals at 0.1 g and above (e.g. 1.00, 0.38, 0.17)
 * - 3 decimals from 0.01 g up to 0.1 g (e.g. 0.038, 0.079, 0.011)
 * - 2 significant digits below 0.01 g (e.g. Phobos 0.00058, Deimos 0.00030)
 */
export function formatGravityG(g: number): string {
  if (!Number.isFinite(g) || g === 0) return '0.00';
  const abs = Math.abs(g);
  if (abs >= 0.1) return g.toFixed(2);
  if (abs >= 0.01) return g.toFixed(3);
  const mag = Math.floor(Math.log10(abs));
  const decimals = Math.max(0, 1 - mag);
  return g.toFixed(decimals);
}

export function formatDistanceAU(au: number): string {
  if (au < 0.1) return au.toFixed(5);
  if (au < 10) return au.toFixed(4);
  return au.toFixed(3);
}

export function formatTidalMultiplier(rel: number): string {
  if (rel >= 100000) return `${(rel / 1000).toFixed(0)}k×`;
  if (rel >= 1000) return `${(rel / 1000).toFixed(1)}k×`;
  if (rel >= 100) return `${rel.toFixed(0)}×`;
  if (rel >= 10) return `${rel.toFixed(1)}×`;
  if (rel >= 0.1) return `${rel.toFixed(2)}×`;
  if (rel >= 0.001) return `${rel.toFixed(3)}×`;
  return `${rel.toExponential(1)}×`;
}

export function formatTidalAccel(ms2: number): string {
  if (ms2 >= 0.01) return `${ms2.toFixed(3)} m/s²`;
  if (ms2 >= 1e-4) return `${(ms2 * 1000).toFixed(2)} mm/s²`;
  if (ms2 >= 1e-7) return `${(ms2 * 1e6).toFixed(2)} µm/s²`;
  return `${(ms2 * 1e9).toFixed(2)} nm/s²`;
}

export type InclinationTier = 'coplanar' | 'elevated' | 'high' | 'polar';

export interface InclinationAdvisory {
  tier: InclinationTier;
  title: string;
  description: string;
}

export function classifyOrbitalInclination(inclinationDeg: number): InclinationAdvisory {
  const absInc = Math.abs(inclinationDeg) % 360;
  const effectiveInc = absInc > 180 ? 360 - absInc : absInc;
  if (effectiveInc >= 70 && effectiveInc <= 110) {
    return {
      tier: 'polar',
      title: 'Polar Orbit Orientation',
      description:
        'Orbits nearly perpendicular to the reference plane, driven by strong nodal precession or Kozai–Lidov dynamics.',
    };
  }
  if (effectiveInc >= 15) {
    return {
      tier: 'high',
      title: 'Highly Inclined Orbit',
      description:
        'Steep orbital tilt produces wide vertical excursions and points to gravitational scattering or past capture.',
    };
  }
  if (effectiveInc >= 5) {
    return {
      tier: 'elevated',
      title: 'Highly Inclined Orbit',
      description:
        'Notable inclination above the system reference plane (≥5°), indicating secular perturbations or close-in excitation.',
    };
  }
  return {
    tier: 'coplanar',
    title: 'Coplanar Orbit',
    description: '',
  };
}

export type AxialOrientationTier = 'standard' | 'high-tilt' | 'extreme-tilt' | 'retrograde' | 'inverted';

export interface AxialOrientationAdvisory {
  tier: AxialOrientationTier;
  tone: 'neutral' | 'amber' | 'rose';
  isRetrogradeSpin: boolean;
  title: string;
  description: string;
}

export function classifyAxialOrientation(
  axialTiltDeg: number,
  rotationPeriodHours: number
): AxialOrientationAdvisory {
  const effectiveTilt = Math.abs(axialTiltDeg) % 360;
  const normalizedTilt = effectiveTilt > 180 ? 360 - effectiveTilt : effectiveTilt;
  const isRetrogradeSpin =
    rotationPeriodHours < 0 || (normalizedTilt > 90 && normalizedTilt < 270);

  if (normalizedTilt >= 135) {
    return {
      tier: 'inverted',
      tone: 'rose',
      isRetrogradeSpin,
      title: 'Inverted Retrograde Rotation',
      description:
        'Spins clockwise on a nearly inverted axis (>135° obliquity), causing the host star to rise in the west and set in the east.',
    };
  }
  if (normalizedTilt >= 60) {
    return {
      tier: 'extreme-tilt',
      tone: 'amber',
      isRetrogradeSpin,
      title: isRetrogradeSpin
        ? 'Extreme Sideways & Retrograde Spin'
        : 'Extreme Sideways Axial Tilt',
      description:
        'Rolls nearly on its side (~90° obliquity), subjecting each pole to multi-decade continuous daylight and darkness.',
    };
  }
  if (isRetrogradeSpin) {
    return {
      tier: 'retrograde',
      tone: 'rose',
      isRetrogradeSpin: true,
      title: 'Retrograde Axial Rotation',
      description:
        'Rotates clockwise opposite its orbital motion, consistent with a past giant collision or strong tidal torque.',
    };
  }
  if (normalizedTilt >= 45) {
    return {
      tier: 'high-tilt',
      tone: 'amber',
      isRetrogradeSpin: false,
      title: 'High Non-Standard Axial Tilt',
      description:
        'Large obliquity (≥45°) produces severe seasonal insolation swings between hemispheres.',
    };
  }
  return {
    tier: 'standard',
    tone: 'neutral',
    isRetrogradeSpin: false,
    title: 'Standard Axial Spin',
    description: '',
  };
}

export interface RetrogradeVisualMetrics {
  state: 'prograde' | 'stationary' | 'retrograde';
  isRetrograde: boolean;
  isStationary: boolean;
  angularRateDegPerDay: number;
  meanRateDegPerDay: number;
  /** Signed normalized ecliptic drift in [-1 .. +1]: negative = retrograde (W), positive = prograde (E). */
  normalizedDrift: number;
  /** Horizontal gauge marker position in [6 .. 94] percent (50 = stationary zero-point). */
  markerPercent: number;
  /** Formatted angular drift rate with sign and °/d or ′/d unit. */
  formattedRate: string;
  /** Short sky-direction caption. */
  directionLabel: string;
}

/**
 * Computes visual gauge geometry and formatted labels for a planet's instantaneous
 * apparent ecliptic motion relative to its host star and reference observer frame.
 */
export function computeRetrogradeVisualMetrics(
  angularRateDegPerDay: number,
  orbitalPeriodDays: number,
  state: 'prograde' | 'stationary' | 'retrograde'
): RetrogradeVisualMetrics {
  const safeRate = Number.isFinite(angularRateDegPerDay) ? angularRateDegPerDay : 0;
  const meanRateDegPerDay = 360 / Math.max(0.1, Math.abs(orbitalPeriodDays || 365.25));
  const scale = Math.max(0.03, meanRateDegPerDay * 0.65);
  let normalizedDrift = Math.tanh(safeRate / scale);

  if (state === 'stationary') {
    normalizedDrift = Math.max(-0.1, Math.min(0.1, normalizedDrift));
  } else if (state === 'retrograde') {
    normalizedDrift = Math.min(-0.16, normalizedDrift);
  } else {
    normalizedDrift = Math.max(0.16, normalizedDrift);
  }

  const markerPercent = Math.max(6, Math.min(94, 50 + normalizedDrift * 44));
  const rateAbs = Math.abs(safeRate);
  const rateSign = safeRate < 0 ? '−' : '+';
  const formattedRate =
    rateAbs >= 10
      ? `${rateSign}${rateAbs.toFixed(1)}°/d`
      : rateAbs >= 0.05
        ? `${rateSign}${rateAbs.toFixed(2)}°/d`
        : `${rateSign}${(rateAbs * 60).toFixed(2)}′/d`;

  const directionLabel =
    state === 'retrograde'
      ? 'Westward (−λ)'
      : state === 'stationary'
        ? 'Stationary (0)'
        : 'Eastward (+λ)';

  return {
    state,
    isRetrograde: state === 'retrograde',
    isStationary: state === 'stationary',
    angularRateDegPerDay: safeRate,
    meanRateDegPerDay,
    normalizedDrift,
    markerPercent,
    formattedRate,
    directionLabel,
  };
}

