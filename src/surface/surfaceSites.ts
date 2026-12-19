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

export const SURFACE_SITES: Readonly<Record<SurfaceBodyId, SurfaceSiteSpec>> = {
  moon: TRANQUILITY_BASE_SITE,
  mars: JEZERO_SITE,
};

export function getSurfaceSiteSpec(id: SurfaceBodyId): SurfaceSiteSpec {
  return SURFACE_SITES[id];
}

export function formatCoordinatesLabel(latDeg: number, lonDeg: number): string {
  const latHem = latDeg >= 0 ? 'N' : 'S';
  const lonHem = lonDeg >= 0 ? 'E' : 'W';
  return `${Math.abs(latDeg).toFixed(3)}°${latHem}, ${Math.abs(lonDeg).toFixed(3)}°${lonHem}`;
}
