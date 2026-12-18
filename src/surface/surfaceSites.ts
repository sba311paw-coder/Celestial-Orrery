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

export const SURFACE_SITES: Readonly<Record<SurfaceBodyId, SurfaceSiteSpec>> = {
  moon: TRANQUILITY_BASE_SITE,
};

export function getSurfaceSiteSpec(id: SurfaceBodyId): SurfaceSiteSpec {
  return SURFACE_SITES[id];
}

export function formatCoordinatesLabel(latDeg: number, lonDeg: number): string {
  const latHem = latDeg >= 0 ? 'N' : 'S';
  const lonHem = lonDeg >= 0 ? 'E' : 'W';
  return `${Math.abs(latDeg).toFixed(3)}°${latHem}, ${Math.abs(lonDeg).toFixed(3)}°${lonHem}`;
}
