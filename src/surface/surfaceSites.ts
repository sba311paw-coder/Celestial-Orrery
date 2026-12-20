import { SurfaceBodyId, SurfaceSiteSpec } from './surfaceTypes';

export const TRANQUILITY_BASE_ATTRIBUTION =
  'Terrain shaped from measured crater statistics; Apollo 11 hardware placed from mission records.';

export const TRANQUILITY_BASE_CRATERS_ATTRIBUTION =
  'Little West and West craters placed from Apollo 11 maps.';

export const NASA_MOON_MAP_ATTRIBUTION =
  'Moon map and heights: NASA Scientific Visualization Studio, LRO LROC and LOLA';

export const TRANQUILITY_BASE_SITE: SurfaceSiteSpec = {
  id: 'moon',
  bodyName: 'Luna',
  siteName: 'Tranquility Base',
  missionName: 'Apollo 11',
  landingDateLabel: '20 July 1969',
  latDeg: 0.674,
  lonDeg: 23.473,
  bodyRadiusM: 1_737_400,
  gravityMs2: 1.62,
  eyeHeightM: 1.7,
  albedo: 0.12,
  patchSizeM: 6400,
  walkableRadiusM: 2250,
  orbitAltitudeM: 110_000,
  descentDurationSec: 40,
  blendAltitudeM: 2_000,
  skyColorHex: 0x000000,
  hasAtmosphere: false,
  globalMapUrl: '/nasa/maps/moon-lroc-color-2k.jpg',
  globalHeightMapUrl: '/nasa/maps/moon-lola-height-1k.jpg',
  attributionLine: TRANQUILITY_BASE_ATTRIBUTION,
  craterAttributionLine: TRANQUILITY_BASE_CRATERS_ATTRIBUTION,
};

export const JEZERO_CRATER_ATTRIBUTION =
  'Ground style from Perseverance photos; terrain shape is illustrative.';

export const NASA_MARS_MAP_ATTRIBUTION =
  'Mars global map: NASA / JPL / USGS.';

export const JEZERO_SITE: SurfaceSiteSpec = {
  id: 'mars',
  bodyName: 'Mars',
  siteName: 'Jezero Crater',
  missionName: 'Perseverance',
  landingDateLabel: '18 Feb 2021',
  latDeg: 18.445,
  lonDeg: 77.451,
  bodyRadiusM: 3_389_500,
  gravityMs2: 3.71,
  eyeHeightM: 1.7,
  albedo: 0.25,
  patchSizeM: 9600,
  walkableRadiusM: 3200,
  orbitAltitudeM: 120_000,
  descentDurationSec: 40,
  blendAltitudeM: 3_500,
  skyColorHex: 0xc89a6c,
  skyZenithHex: 0x7d5a3f,
  skyHorizonHex: 0xcfa072,
  fogColorHex: 0xc99c6e,
  fogDensity: 0.00024,
  sunDiskScale: 0.66,
  groundBaseHex: 0x9b5a3c,
  hasAtmosphere: true,
  globalMapUrl: '/nasa/maps/mars.jpg',
  attributionLine: JEZERO_CRATER_ATTRIBUTION,
  globalMapAttributionLine: NASA_MARS_MAP_ATTRIBUTION,
  hardwareLabel: 'Rover',
  surfaceNotice: JEZERO_CRATER_ATTRIBUTION,
  descentTitle: 'Perseverance Entry · Jezero Crater',
  ascentTitle: 'Returning to Mars Orbit',
};

export const VENERA13_ATTRIBUTION =
  'Ground style from Venera 13 photos; terrain shape is illustrative.';

export const NASA_VENUS_MAP_ATTRIBUTION =
  'Venus global map: NASA / JPL Magellan.';

export const VENERA13_SITE: SurfaceSiteSpec = {
  id: 'venus',
  bodyName: 'Venus',
  siteName: 'Phoebe Regio (Venera 13)',
  missionName: 'Venera 13',
  landingDateLabel: '1 March 1982',
  latDeg: -7.5,
  lonDeg: 303.0,
  bodyRadiusM: 6_051_800,
  gravityMs2: 8.87,
  eyeHeightM: 1.7,
  albedo: 0.06,
  patchSizeM: 9600,
  walkableRadiusM: 2200,
  orbitAltitudeM: 120_000,
  descentDurationSec: 40,
  blendAltitudeM: 4_500,
  skyColorHex: 0xb6691e,
  skyZenithHex: 0x7c4311,
  skyHorizonHex: 0xc97622,
  fogColorHex: 0xba6b1d,
  fogDensity: 0.00115,
  groundBaseHex: 0x3a322b,
  hasAtmosphere: true,
  globalMapUrl: '/nasa/maps/venus.jpg',
  attributionLine: VENERA13_ATTRIBUTION,
  globalMapAttributionLine: NASA_VENUS_MAP_ATTRIBUTION,
  hardwareLabel: 'Lander',
  surfaceNotice: VENERA13_ATTRIBUTION,
  descentTitle: 'Venera 13 Entry · Venus',
  ascentTitle: 'Returning to Venus Orbit',
};

export const HUYGENS_ATTRIBUTION =
  'Ground style from the Huygens surface photo; terrain shape is illustrative.';

export const NASA_TITAN_MAP_ATTRIBUTION =
  'Titan global map: NASA / JPL-Caltech / Cassini.';

export const HUYGENS_SITE: SurfaceSiteSpec = {
  id: 'titan',
  bodyName: 'Titan',
  siteName: 'Huygens Site (Adiri)',
  missionName: 'Huygens (ESA)',
  landingDateLabel: '14 January 2005',
  latDeg: -10.57,
  lonDeg: 192.34,
  bodyRadiusM: 2_574_700,
  gravityMs2: 1.35,
  eyeHeightM: 1.7,
  albedo: 0.22,
  patchSizeM: 9600,
  walkableRadiusM: 2200,
  orbitAltitudeM: 160_000,
  descentDurationSec: 40,
  blendAltitudeM: 6_000,
  skyColorHex: 0xa46224,
  skyZenithHex: 0x6b3a12,
  skyHorizonHex: 0xb97128,
  fogColorHex: 0xb97128,
  fogDensity: 0.00058,
  groundBaseHex: 0x45301f,
  hasAtmosphere: true,
  globalMapUrl: '/nasa/maps/titan.jpg',
  attributionLine: HUYGENS_ATTRIBUTION,
  globalMapAttributionLine: NASA_TITAN_MAP_ATTRIBUTION,
  hardwareLabel: 'Probe',
  surfaceNotice: HUYGENS_ATTRIBUTION,
  descentTitle: 'Huygens Descent · Titan',
  ascentTitle: 'Returning to Titan Orbit',
};

export const SURFACE_SITES: Readonly<Record<SurfaceBodyId, SurfaceSiteSpec>> = {
  moon: TRANQUILITY_BASE_SITE,
  mars: JEZERO_SITE,
  venus: VENERA13_SITE,
  titan: HUYGENS_SITE,
};

export function getSurfaceSiteSpec(id: SurfaceBodyId): SurfaceSiteSpec {
  return SURFACE_SITES[id];
}

export function formatCoordinatesLabel(latDeg: number, lonDeg: number): string {
  const latHem = latDeg >= 0 ? 'N' : 'S';
  const lonHem = lonDeg >= 0 ? 'E' : 'W';
  return `${Math.abs(latDeg).toFixed(3)}°${latHem}, ${Math.abs(lonDeg).toFixed(3)}°${lonHem}`;
}
