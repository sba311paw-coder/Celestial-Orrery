import { CelestialBodyData, StarSystemData } from './systems';

export interface ParallaxStarSpec {
  id: string;
  name: string;
  spectral: string;
  distancePc: number;
  azDeg: number;
  elDeg: number;
  color: string;
}

export interface ParallaxStarTelemetry {
  id: string;
  name: string;
  spectral: string;
  distancePc: number;
  color: string;
  annualParallaxArcsec: number;
  instantShiftArcsec: number;
}

export interface ParallaxLiveTelemetry {
  observerId: string;
  observerName: string;
  observerDistanceAU: number;
  observerSemiMajorAU: number;
  orbitalPeriodDays: number;
  stars: ParallaxStarTelemetry[];
}

export const PARALLAX_BENCHMARK_STARS: ParallaxStarSpec[] = [
  {
    id: 'px-proxima',
    name: 'Proxima Cen',
    spectral: 'M5.5Ve',
    distancePc: 1.30,
    azDeg: 24,
    elDeg: 18,
    color: '#fca5a5',
  },
  {
    id: 'px-barnard',
    name: "Barnard's Star",
    spectral: 'M4Ve',
    distancePc: 1.83,
    azDeg: 142,
    elDeg: 28,
    color: '#fdba74',
  },
  {
    id: 'px-sirius',
    name: 'Sirius A',
    spectral: 'A1V',
    distancePc: 2.64,
    azDeg: -48,
    elDeg: -16,
    color: '#bae6fd',
  },
  {
    id: 'px-epseri',
    name: 'Epsilon Eri',
    spectral: 'K2V',
    distancePc: 3.22,
    azDeg: -112,
    elDeg: 22,
    color: '#fed7aa',
  },
  {
    id: 'px-tauceti',
    name: 'Tau Ceti',
    spectral: 'G8V',
    distancePc: 3.65,
    azDeg: 78,
    elDeg: -24,
    color: '#fde68a',
  },
  {
    id: 'px-altair',
    name: 'Altair',
    spectral: 'A7V',
    distancePc: 5.13,
    azDeg: -162,
    elDeg: 34,
    color: '#e0f2fe',
  },
  {
    id: 'px-vega',
    name: 'Vega',
    spectral: 'A0Va',
    distancePc: 7.68,
    azDeg: 196,
    elDeg: 52,
    color: '#bfdbfe',
  },
  {
    id: 'px-arcturus',
    name: 'Arcturus',
    spectral: 'K1.5III',
    distancePc: 11.26,
    azDeg: -12,
    elDeg: 44,
    color: '#fbbf24',
  },
  {
    id: 'px-aldebaran',
    name: 'Aldebaran',
    spectral: 'K5III',
    distancePc: 20.04,
    azDeg: 112,
    elDeg: -12,
    color: '#fb923c',
  },
  {
    id: 'px-polaris',
    name: 'Polaris',
    spectral: 'F7Ib',
    distancePc: 132.6,
    azDeg: -78,
    elDeg: 68,
    color: '#fef3c7',
  },
];

export function getObserverPlanet(
  system: StarSystemData,
  focusedBodyId: string | null
): CelestialBodyData | null {
  if (focusedBodyId) {
    const match = system.planets.find((p) => p.id === focusedBodyId);
    if (match) return match;
  }
  if (system.id === 'solar') {
    return system.planets.find((p) => p.id === 'earth') ?? system.planets[0] ?? null;
  }
  return (
    system.planets.find((p) => p.inHabitableZone) ??
    system.planets[Math.min(1, system.planets.length - 1)] ??
    system.planets[0] ??
    null
  );
}

/**
 * Normalizes a planet's AU baseline into a visually readable 3D parallax amplitude
 * while preserving exact inverse-distance (1 / d_pc) proportionality across stars.
 */
export function computeVisualBaselineFactor(
  system: StarSystemData,
  observer: CelestialBodyData,
  currentDistanceAU: number
): number {
  const refAU =
    system.id === 'solar' ? 1.0 : Math.max(0.005, observer.semiMajorAxisAU);
  const ratio = currentDistanceAU / refAU;
  // Gentle compression for very distant outer giants (e.g. Neptune at 30 AU)
  // so their parallax ellipses stay legible on the celestial sphere.
  const scaled = ratio <= 1.8 ? ratio : 1.8 + Math.log2(ratio / 1.8) * 1.15;
  return Math.min(3.6, scaled);
}
