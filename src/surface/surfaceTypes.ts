/**
 * Shared types for celestial surface landings & first-person exploration.
 * Designed as a reusable surface module supporting Moon first and future worlds
 * (Mars, Venus, Titan, Earth, etc.) via declarative `SurfaceSiteSpec` entries.
 */

export type SurfaceBodyId = 'moon' | 'mars' | 'venus' | 'titan';

export interface SurfaceSiteSpec {
  id: SurfaceBodyId;
  bodyName: string;
  siteName: string;
  missionName: string;
  landingDateLabel: string;
  /** Planetocentric / selenographic latitude in degrees (+N, -S). */
  latDeg: number;
  /** Planetocentric / selenographic longitude in degrees (+E, -W). */
  lonDeg: number;
  /** Mean spherical body radius in meters. */
  bodyRadiusM: number;
  /** Surface gravitational acceleration in m/s^2. */
  gravityMs2: number;
  /** Standard astronaut eye height above surface regolith in meters. */
  eyeHeightM: number;
  /** Mean surface visual geometric albedo (0..1). */
  albedo: number;
  /** Full local terrain patch width/length in meters (reaches well past horizon). */
  patchSizeM: number;
  /** Maximum walkable radius from landing origin in meters. */
  walkableRadiusM: number;
  /** Starting orbital altitude in meters (e.g., 110 km for Apollo CSM). */
  orbitAltitudeM: number;
  /** Total duration of powered descent from orbit to touchdown in seconds. */
  descentDurationSec: number;
  /** Altitude below which global orbital map crossfades into local cratered terrain. */
  blendAltitudeM: number;
  /** Sky background hex (0x000000 for airless worlds). */
  skyColorHex: number;
  /** Whether the world has an atmospheric haze/sky scattering layer. */
  hasAtmosphere: boolean;
  /** Global equirectangular texture asset used from orbit during descent. */
  globalMapUrl: string;
  /** Optional global height/elevation map used as a gentle orbital bump map. */
  globalHeightMapUrl?: string;
  /** Attribution & provenance line rendered in the surface HUD. */
  attributionLine: string;
  /** Additional crater placement attribution shown alongside main terrain provenance. */
  craterAttributionLine?: string;
  /** Optional zenith sky color hex for atmospheric worlds. */
  skyZenithHex?: number;
  /** Optional horizon sky color hex for atmospheric worlds. */
  skyHorizonHex?: number;
  /** Optional exponential dust/haze fog color hex for atmospheric worlds. */
  fogColorHex?: number;
  /** Optional exponential fog density at surface level. */
  fogDensity?: number;
  /** Optional apparent Sun disc diameter scale relative to Earth (e.g., ~0.66 on Mars). */
  sunDiskScale?: number;
  /** Optional representative surface ground albedo hex. */
  groundBaseHex?: number;
  /** Optional global map attribution line overriding the default Moon attribution. */
  globalMapAttributionLine?: string;
  /** Optional hardware distance label in HUD (defaults to 'Lander'). */
  hardwareLabel?: string;
  /** Optional honest surface terrain notice displayed in HUD. */
  surfaceNotice?: string;
  /** Optional descent header title override. */
  descentTitle?: string;
  /** Optional ascent header title override. */
  ascentTitle?: string;
}

export interface SurfaceWalkTelemetry {
  siteId: SurfaceBodyId;
  siteLabel: string;
  coordinatesLabel: string;
  landingDateLabel: string;
  attributionLine: string;
  craterAttributionLine?: string;
  phase: 'descending' | 'surface' | 'ascending';
  /** Current altitude above local ground in meters (0 when walking on surface). */
  altitudeM: number;
  /** Vertical descent/ascent speed magnitude in m/s. */
  verticalSpeedMs: number;
  /** Normalized descent progress 0..1. */
  descentProgress: number;
  /** Cumulative horizontal distance walked along the surface in meters. */
  distanceWalkedM: number;
  /** Horizontal distance in meters from the astronaut to the lander/rover hull edge. */
  landerDistanceM: number;
  /** Sun elevation angle above the local horizon in degrees. */
  sunElevationDeg: number;
  /** Sun compass azimuth clockwise from North in degrees. */
  sunAzimuthDeg: number;
  /** Illuminated fraction of Earth (or parent world) visible in the sky (0..1). */
  earthLitFraction: number;
  /** Illuminated fraction of the Moon as seen from Earth (0..1, opposite of Earth). */
  moonLitFraction: number;
  /** True when the astronaut is currently airborne during a hop/bounce. */
  isAirborne: boolean;
  /** Current stars toggle visibility in sky. */
  starsVisible: boolean;
  /** True when the user switched on the fixed ~10 deg Apollo 11 morning sun override. */
  apollo11LightActive: boolean;
  /** True when true simulation epoch puts Tranquility Base in lunar night. */
  isLunarNight: boolean;
  /** Optional entry/descent/landing stage label (e.g., 'Entry glow', 'Parachute', 'Sky crane'). */
  descentStageLabel?: string;
  /** Optional hardware label override ('Rover' on Mars vs 'Lander' on Moon). */
  hardwareLabel?: string;
  /** Optional honest surface terrain disclaimer for the HUD footer. */
  surfaceNotice?: string;
  /** Optional global orbital map attribution line for the HUD footer. */
  mapAttributionLine?: string;
  /** Optional flag to hide Moon-specific Earth phase readout in HUD. */
  hideEarthPhase?: boolean;
  /** Optional flag to show/hide Apollo 11 light button (defaults true on Moon). */
  hasLightOverride?: boolean;
  /** Optional flag to show/hide stars toggle button (defaults true on Moon). */
  hasStarsToggle?: boolean;
  /** Optional flag to hide Sun angle readout on thick overcast worlds (e.g., Venus). */
  hideSunElevation?: boolean;
  /** Optional descent HUD header title. */
  descentTitle?: string;
  /** Optional ascent HUD header title. */
  ascentTitle?: string;
}

export interface SurfaceWalkControlsInput {
  moveForward: number;
  moveRight: number;
  jumpRequested: boolean;
}

export interface SurfaceWalkCommandBridge {
  skipToSurface: () => void;
  triggerBounce: () => void;
  toggleStars: () => boolean;
  toggleApollo11Light: () => boolean;
  requestBackToOrbit: () => void;
  setTouchMoveVector: (x: number, y: number) => void;
  addLookDelta: (dxPx: number, dyPx: number) => void;
}
