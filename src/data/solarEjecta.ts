/**
 * Physically calibrated Coronal Mass Ejection (CME), solar prominence,
 * and Parker-spiral ionized plasma ejecta parameters for each host star.
 */

import { StarSystemData } from './systems';

export interface SolarEjectaProfile {
  systemId: string;
  starName: string;
  flareClassLabel: string;
  cmeSpeedKmS: number;
  maxReachScene: number;
  prominenceCount: number;
  cmeWaveCount: number;
  particleCount: number;
  activityFactor: number;
  coreColorHex: string;
  midColorHex: string;
  outerColorHex: string;
}

export interface ProminenceAnchorSpec {
  azimuthRad: number;
  latitudeRad: number;
  spanRad: number;
  archHeightScale: number;
  tiltRad: number;
  phaseOffset: number;
}

export interface CmeWaveSpec {
  azimuthRad: number;
  latitudeRad: number;
  coneHalfAngleRad: number;
  phaseOffset: number;
  cycleSeconds: number;
}

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Computes stellar coronal mass ejection (CME) and magnetic prominence parameters
 * scaled to the host star's effective temperature, mass, and spectral activity.
 */
export function computeSolarEjectaProfile(system: StarSystemData): SolarEjectaProfile {
  const tempK = system.starTempK;
  const starR = system.star.visualRadius;

  // Reach extends gracefully across the inner planetary system without obscuring outer planets
  const firstPlanetR = system.planets[0]?.orbitRadiusScene ?? starR * 3.0;
  const thirdPlanetR = system.planets[Math.min(2, system.planets.length - 1)]?.orbitRadiusScene ?? firstPlanetR * 2.2;
  const maxReachScene = Math.max(starR * 3.4, Math.min(system.orreryOuterRadius * 0.42, thirdPlanetR * 1.18));

  // Red dwarfs (M-type like TRAPPIST-1 & Kepler-186) exhibit higher flare frequency & crimson-orange plasma
  if (tempK < 3200) {
    return {
      systemId: system.id,
      starName: system.star.name,
      flareClassLabel: 'X-Class M-Dwarf Superflares',
      cmeSpeedKmS: 1450,
      maxReachScene,
      prominenceCount: 6,
      cmeWaveCount: 3,
      particleCount: 480,
      activityFactor: 1.35,
      coreColorHex: '#fff0d6',
      midColorHex: '#ff5e3a',
      outerColorHex: '#d91e41',
    };
  }

  if (tempK < 4500) {
    return {
      systemId: system.id,
      starName: system.star.name,
      flareClassLabel: 'M/X-Class Active Flare Loops',
      cmeSpeedKmS: 1180,
      maxReachScene,
      prominenceCount: 5,
      cmeWaveCount: 3,
      particleCount: 440,
      activityFactor: 1.15,
      coreColorHex: '#fff3d6',
      midColorHex: '#ff7b2e',
      outerColorHex: '#e63b2e',
    };
  }

  if (tempK < 5300) {
    return {
      systemId: system.id,
      starName: system.star.name,
      flareClassLabel: 'K-Type Magnetic CME Plumes',
      cmeSpeedKmS: 1060,
      maxReachScene,
      prominenceCount: 5,
      cmeWaveCount: 3,
      particleCount: 440,
      activityFactor: 1.1,
      coreColorHex: '#fff6de',
      midColorHex: '#ff9436',
      outerColorHex: '#eb4b28',
    };
  }

  // G2V Sol & Sun-like stars
  return {
    systemId: system.id,
    starName: system.star.name,
    flareClassLabel: 'G2V Coronal Mass Ejections (CME)',
    cmeSpeedKmS: 920,
    maxReachScene,
    prominenceCount: 5,
    cmeWaveCount: 3,
    particleCount: 460,
    activityFactor: 1.0,
    coreColorHex: '#fffbe6',
    midColorHex: '#ff9d2e',
    outerColorHex: '#f24b1d',
  };
}

/**
 * Generates deterministic magnetic active-region prominence loops anchored
 * around mid-latitude solar active belts (±10° to ±38°).
 */
export function buildProminenceSpecs(count: number, seedBase = 17): ProminenceAnchorSpec[] {
  const specs: ProminenceAnchorSpec[] = [];
  for (let i = 0; i < count; i++) {
    const baseAz = (i / Math.max(1, count)) * Math.PI * 2;
    const jitter = (seededNoise(seedBase + i * 3.1) - 0.5) * 0.45;
    const hemisphere = i % 2 === 0 ? 1 : -1;
    const latitudeRad = hemisphere * (0.18 + seededNoise(seedBase + i * 5.7) * 0.46);
    specs.push({
      azimuthRad: baseAz + jitter,
      latitudeRad,
      spanRad: 0.32 + seededNoise(seedBase + i * 7.3) * 0.24,
      archHeightScale: 0.38 + seededNoise(seedBase + i * 11.1) * 0.38,
      tiltRad: (seededNoise(seedBase + i * 13.7) - 0.5) * 0.65,
      phaseOffset: i * 1.37,
    });
  }
  return specs;
}

/**
 * Generates staggered radial CME wavefront specs distributed around the star.
 */
export function buildCmeWaveSpecs(count: number, seedBase = 41): CmeWaveSpec[] {
  const specs: CmeWaveSpec[] = [];
  for (let i = 0; i < count; i++) {
    const azimuthRad = (i / Math.max(1, count)) * Math.PI * 2 + seededNoise(seedBase + i * 4.3) * 0.5;
    const latitudeRad = (seededNoise(seedBase + i * 9.1) - 0.5) * 0.45;
    specs.push({
      azimuthRad,
      latitudeRad,
      coneHalfAngleRad: 0.34 + seededNoise(seedBase + i * 6.7) * 0.16,
      phaseOffset: i / Math.max(1, count),
      cycleSeconds: 10.5 + i * 1.9,
    });
  }
  return specs;
}

/**
 * Evaluates a curved Parker-spiral radial ejecta position at normalized progress u in [0, 1].
 */
export function evaluateParkerEjectaPosition(
  u: number,
  starRadius: number,
  maxReach: number,
  azimuthRad: number,
  latitudeRad: number,
  spiralTwistRad = 0.52
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, u));
  // Smooth fast launch near photosphere with gradual deceleration in interplanetary space
  const eased = Math.pow(clamped, 0.82);
  const r = starRadius * 1.02 + (maxReach - starRadius * 1.02) * eased;
  const az = azimuthRad - spiralTwistRad * eased;
  const cosLat = Math.cos(latitudeRad);
  const x = r * cosLat * Math.cos(az);
  const y = r * Math.sin(latitudeRad);
  const z = r * cosLat * Math.sin(az);
  return [x, y, z];
}
