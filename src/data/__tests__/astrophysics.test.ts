import { describe, expect, it } from 'vitest';
import * as d3 from 'd3';
import * as THREE from 'three';
import {
  createTimeScaleEaserState,
  formatTimeScale,
  perceptualToTimeScale,
  sliderToSpeed,
  snapTimeScaleEaser,
  speedToSlider,
  stepTimeScaleEaser,
  timeScaleToPerceptual,
} from '../timeScaleEasing';
import {
  formatAlbedoValue,
  getPlanetaryAlbedoDescriptor,
  getSystemAlbedoCoverage,
  MAJOR_ALBEDO_MOON_IDS,
  MAJOR_ALBEDO_PLANET_IDS,
  PLANETARY_ALBEDO_CATALOG,
  resolveEffectiveMaterialSource,
} from '../planetaryAlbedoMaps';
import { PlanetaryAlbedoTextureManager } from '../../three/planetaryAlbedoTextures';
import {
  applyMoonSurfaceMaterial,
  applyPlanetSurfaceMaterial,
  BuiltMoon,
  BuiltPlanet,
} from '../../three/celestialModels';
import {
  computeHaloOrbitFamilies,
  computeHaloOrbitTelemetry,
  formatHaloPeriodDays,
  formatHaloSpeed,
  generateRichardsonHaloLoop,
} from '../haloOrbits';
import { buildHaloOrbitsOverlay } from '../../three/haloOrbitsOverlay';
import {
  computeLagrangePotentialSurface,
  formatPotentialDeltaV,
  formatPotentialScientific,
  formatTimescaleDays,
} from '../lagrangePotentialSurface';
import {
  computeLagrangeStabilityThresholdNorm,
  createLagrangeNotificationTracker,
  evaluateLagrangeThresholdEntries,
  evaluateSystemLagrangeThresholdEntries,
  selectNewLagrangeNotifications,
} from '../lagrangeNotifications';
import {
  buildDiscoveryCatalog,
  computeEarthSimilarityIndex,
  computeHabitabilityProfile,
  DEFAULT_DISCOVERY_FILTERS,
  isDistanceInHabitableZone,
} from '../habitability';
import {
  createRecentSearchEntry,
  formatRelativeVisitTime,
  MAX_RECENT_SEARCHES,
  RecentSearchEntry,
  recordRecentSearch,
  removeRecentSearch,
} from '../recentSearches';
import {
  buildCollisionProximityPairs,
  computeMutualHillRadiusAU,
  evaluatePairProximity,
  formatProximityDistanceAU,
  PROXIMITY_LEGEND_ITEMS,
} from '../collisionProximity';
import {
  classifyTidalPhase,
  computeMoonTidalAccelerationMs2,
  computeStarTidalAccelerationMs2,
  computeTidalVectorLength,
  evaluateNormalizedTidalBulgePotential,
  evaluateQuadrupoleFieldAtNormal,
  formatTidalAcceleration,
  pickDefaultTidalFocusPlanet,
  TIDAL_FORCE_LEGEND_ITEMS,
  TidalSourceVector,
} from '../tidalForces';
import {
  computeSunEarthLagrangePositions,
  SUN_EARTH_HILL_RADIUS_AU,
  SUN_EARTH_LAGRANGE_POINTS,
  SUN_EARTH_MASS_RATIO,
  Vec3Like,
} from '../sunEarthLagrange';
import {
  computeSpectralStarGlowPalette,
  computeStarGlowShaderParams,
  DEFAULT_STAR_GLOW_INTENSITY,
  MAX_STAR_GLOW_INTENSITY,
  MIN_STAR_GLOW_INTENSITY,
} from '../starGlow';
import {
  DEFAULT_LIGHTING_ENVIRONMENT,
  getLightingEnvironmentPreset,
  getNextLightingEnvironmentPreset,
  kelvinToHexColor,
  LIGHTING_ENVIRONMENT_PRESETS,
  resolveLightingRigTargets,
} from '../lightingEnvironment';
import {
  buildPeriodHistogramData,
  computeHarmonicReferenceLines,
  formatPeriodCompact,
  matchNearestHarmonicRatio,
} from '../periodHistogram';
import {
  buildIdealCircularOrbitPoints,
  computeApsidalDeviationMetrics,
  formatEccentricityAU,
  pickHighlightEccentricPlanet,
} from '../circularOrbitOverlay';
import { buildCircularOrbitOverlay } from '../../three/circularOrbitOverlay';
import {
  computeDraggedPhaseOffsetDeg,
  evalOrbitPointAtTrueAnomaly,
  formatSignedPhaseDeg,
  getOrbitalPlaneNormal,
  normalizePositiveDegrees,
  normalizeSignedDegrees,
  phaseOffsetDegToDays,
  worldPointToOrbitMeanAnomalyRad,
} from '../orbitalPhasing';
import {
  computeCameraAngleFlareResponse,
  computeLuminosityClassOpticalProfile,
  parseYerkesLuminosityClass,
} from '../stellarBloomOptics';
import { buildStellarLensFlarePass, MAX_FLARE_STARS } from '../../three/stellarLensFlarePass';
import {
  clearSystemOrbitColors,
  computeFadeOrbitPathAlpha,
  computeFadeOrbitTrailWeight,
  countCustomizedOrbitsInSystem,
  generateHighContrastSystemOrbitColors,
  getDefaultOrbitColorHex,
  hasCustomOrbitColor,
  ORBIT_COLOR_SWATCHES,
  resolveOrbitColorHex,
} from '../orbitAppearance';
import {
  extractStarSpectralCode,
  extractStarSpectralLetter,
  filterStarSystems,
} from '../systemSearch';
import {
  createResonanceNotificationTracker,
  evaluateResonanceApproaches,
  selectNewResonanceNotifications,
} from '../resonanceNotifications';
import {
  buildZodiacConstellationsOverlay,
  CONSTELLATION_NAMED_STARS,
  ZODIAC_CONSTELLATION_LABELS,
} from '../../three/zodiacConstellations';
import { computePlanetHillMetrics, computeStarHillMetrics } from '../hillSphereMetrics';
import {
  computeUpcomingOrbitalEvents,
  detectActiveEclipses,
  getEventLookaheadDays,
} from '../orbitalEvents';
import {
  computeResonanceArcControlPoint,
  detectSystemResonances,
  getNeighborPeriodComparisons,
  getResonanceHarmonicStyle,
  RESONANCE_MAP_LEGEND_ITEMS,
} from '../resonances';
import {
  computeKeplerianState,
  computeKeplerianVelocityDir,
  evaluateApparentRetrograde,
  getSpectralClassFromTemp,
  getStarColorFromTemperature,
  STAR_SYSTEMS,
} from '../systems';
import {
  classifyAxialOrientation,
  classifyOrbitalInclination,
  computeRetrogradeVisualMetrics,
  computeSiderealPeriodDays,
  formatMass,
  formatPeriod,
} from '../telemetryFormatters';
import {
  buildStarClusterLinks,
  CLUSTER_SHELL_MAX_RADIUS,
  CLUSTER_SHELL_MIN_RADIUS,
  computeStarRelativeLayout,
  DEFAULT_STAR_CLUSTER_FILTERS,
  equatorialToEclipticCartesianLy,
  filterStarClusterNodes,
  mapDistanceLyToSceneRadius,
} from '../starClusterCatalog';
import {
  buildStarClusterChartDataset,
  computeClassPackLayout,
  computeHRBubbleLayout,
  computeLuminosityBubbleRadius,
  formatLogLuminosityTick,
  formatSolarLuminosity,
  SPECTRAL_CLASS_SEQUENCE,
} from '../starClusterChart';
import {
  buildScaleComparisonBodies,
  computePairwiseScaleMetrics,
  formatScaleMultiplier,
  resolveDefaultComparisonPair,
  SCALE_COMPARISON_PRESETS,
} from '../scaleComparison';
import {
  buildBriefingCacheKey,
  extractDisplayDomain,
  parseBriefingBlocks,
  parseInlineBoldSegments,
} from '../astronomyBriefing';
import {
  formatAudioClock,
  getRealAudioRecordingForBody,
  REAL_SPACECRAFT_RECORDINGS,
} from '../realSpaceAudio';
import {
  computeVrFlightSpeed,
  computeVrRigYawRadians,
  getVrUnavailableReason,
} from '../../three/webXrController';
import { computeFastTravelFlightParams } from '../../three/cameraController';
import {
  buildFastTravelDestinations,
  filterFastTravelDestinations,
  formatFastTravelDistanceAU,
  formatFastTravelPeriod,
} from '../fastTravel';
import {
  buildD3TransitLightCurveGeometry,
  computeSystemLightCurveWindow,
  evaluatePlanetTransitAtEpoch,
  evaluateSystemPhotometryAtEpoch,
  findNextTransitEpoch,
  formatTransitDepthPpm,
  formatTransitHourOffset,
  formatTransitPeriodCompact,
  getDefaultPhotometryWindowDays,
} from '../transitLightCurve';
import {
  buildLagrangeManeuverCsvFilename,
  buildLagrangeManeuverTrajectoryCsv,
  computeCr3bpEffectivePotential,
  computeDepartureThrustVector,
  computeGhostManeuverGeometry,
  computeGhostManeuverTelemetry,
  computeGhostPathArrivalTelemetry,
  computeGhostPathBufferRadiusNorm,
  computeGhostPathShimmerSpec,
  computeGravityAssistManeuverGeometry,
  computeGravityAssistTelemetry,
  computeLagrangeMarkerPulse,
  computeLagrangePathGeometry,
  computeLagrangePathTelemetry,
  computeLagrangePointTooltipData,
  evaluateGhostPathBufferProximity,
  evaluateGhostPathShimmer,
  formatBufferClearanceKm,
  formatLagrangeDistanceKm,
  formatManeuverDeltaV,
  formatManeuverTofDays,
  formatMassRatioScientific,
  formatPrimaryDistanceAU,
  formatPrimaryDistanceKm,
  formatSimRealDurationSec,
  formatSimTimeScaleRate,
  formatThrustAzimuth,
  LAGRANGE_TARGET_IDS,
  pickGravityAssistBody,
  pickLagrangePathTargetPlanet,
  ROUTH_CRITICAL_MASS_RATIO,
  solveCr3bpLagrangePoints,
} from '../lagrangePath';
import { buildLagrangePathOverlay } from '../../three/lagrangePathOverlay';
import {
  computeCompositionBarChartLayout,
  formatCompositionPercent,
  getPlanetaryCompositionProfile,
} from '../planetaryComposition';
import {
  computeAtmospherePieChartLayout,
  getAtmosphericCompositionProfile,
} from '../atmosphericComposition';
import {
  computeLightTimeSeconds,
  evaluateLightTravelDelay,
  formatLightTimeCompact,
  formatLightTimeDetailed,
  LIGHT_SECONDS_PER_AU,
} from '../lightTravelDelay';

const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
const trappist1 = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
const kepler186 = STAR_SYSTEMS.find((s) => s.id === 'kepler186')!;
const cancri55 = STAR_SYSTEMS.find((s) => s.id === 'cancri55')!;
const hd189733 = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!;

describe('Keplerian orbital mechanics & stellar classification', () => {
  it('computes Earth heliocentric distance and vis-viva velocity within astronomical tolerances', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const state = computeKeplerianState(earth, 0, solarSystem.starMassSolar);

    // Earth semi-major axis = 1.000 AU, eccentricity = 0.0167 -> r in [0.983, 1.017] AU
    expect(state.distanceAU).toBeGreaterThanOrEqual(0.98);
    expect(state.distanceAU).toBeLessThanOrEqual(1.02);
    // Earth mean orbital speed is 29.78 km/s (perihelion ~30.29, aphelion ~29.29)
    expect(state.velocityKmS).toBeGreaterThan(29.0);
    expect(state.velocityKmS).toBeLessThan(30.6);
  });

  it('respects eccentricity perihelion and aphelion bounds for Mercury across a full orbit', () => {
    const mercury = solarSystem.planets.find((p) => p.id === 'mercury')!;
    const expectedPeriAU = mercury.semiMajorAxisAU * (1 - mercury.eccentricity);
    const expectedApoAU = mercury.semiMajorAxisAU * (1 + mercury.eccentricity);

    let minDist = Infinity;
    let maxDist = -Infinity;
    let maxVel = -Infinity;
    let minVel = Infinity;

    for (let step = 0; step < 36; step++) {
      const t = (step / 36) * mercury.orbitalPeriodDays;
      const st = computeKeplerianState(mercury, t, solarSystem.starMassSolar);
      minDist = Math.min(minDist, st.distanceAU);
      maxDist = Math.max(maxDist, st.distanceAU);
      minVel = Math.min(minVel, st.velocityKmS);
      maxVel = Math.max(maxVel, st.velocityKmS);
    }

    expect(minDist).toBeCloseTo(expectedPeriAU, 2);
    expect(maxDist).toBeCloseTo(expectedApoAU, 2);
    // Kepler's 2nd law: faster at perihelion than aphelion
    expect(maxVel).toBeGreaterThan(minVel * 1.4);
  });

  it('produces a unit-length 3D orbital velocity tangent vector', () => {
    const mars = solarSystem.planets.find((p) => p.id === 'mars')!;
    const out = { x: 0, y: 0, z: 0 };
    const ok = computeKeplerianVelocityDir(mars, 120, out);
    expect(ok).toBe(true);
    const mag = Math.hypot(out.x, out.y, out.z);
    expect(mag).toBeCloseTo(1.0, 5);
  });

  it('maps host star temperatures to Harvard spectral classes and color profiles', () => {
    expect(getSpectralClassFromTemp(solarSystem.starTempK)).toBe('G');
    expect(getSpectralClassFromTemp(trappist1.starTempK)).toBe('M');
    expect(getSpectralClassFromTemp(hd189733.starTempK)).toBe('K');
    expect(getSpectralClassFromTemp(35000)).toBe('O');

    const sunProfile = getStarColorFromTemperature(5778);
    expect(sunProfile.spectralClass).toBe('G');
    expect(sunProfile.baseLightIntensity).toBeGreaterThan(0);
  });
});

describe('Habitability scoring (ESI) & Discovery Mode catalog', () => {
  it('assigns ESI = 1.00 to Earth and classifies it as an Earth-like HZ world', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const esiResult = computeEarthSimilarityIndex(earth);
    expect(esiResult.esi).toBe(1.0);

    const profile = computeHabitabilityProfile(solarSystem, earth);
    expect(profile.tier).toBe('earth-like');
    expect(profile.inConservativeHZ).toBe(true);
    expect(profile.insolationEarth).toBeCloseTo(1.0, 1);
    expect(isDistanceInHabitableZone(solarSystem, 1.0)).toBe(true);
    expect(isDistanceInHabitableZone(solarSystem, 5.2)).toBe(false);
  });

  it('ranks TRAPPIST-1 e and Kepler-186 f as high-ESI habitable-zone candidates while excluding Hot Jupiters', () => {
    const t1e = trappist1.planets.find((p) => p.id === 'trappist-e')!;
    const k186f = kepler186.planets.find((p) => p.id === 'kepler186-f')!;
    const hotJup = hd189733.planets[0];

    const t1eProfile = computeHabitabilityProfile(trappist1, t1e);
    const k186fProfile = computeHabitabilityProfile(kepler186, k186f);
    const hotJupProfile = computeHabitabilityProfile(hd189733, hotJup);

    expect(t1eProfile.tier).toBe('earth-like');
    expect(t1eProfile.esi).toBeGreaterThanOrEqual(0.8);
    expect(k186fProfile.tier).toBe('earth-like');
    expect(k186fProfile.esi).toBeGreaterThanOrEqual(0.6);
    expect(hotJupProfile.tier).toBe('outside');
    expect(hotJupProfile.esi).toBeLessThan(0.35);
  });

  it('filters Discovery catalog cleanly by star spectral class and preset', () => {
    const mDwarfCatalog = buildDiscoveryCatalog(
      STAR_SYSTEMS,
      { ...DEFAULT_DISCOVERY_FILTERS, starClass: 'M', minEsi: 0.5 },
      'solar'
    );
    expect(mDwarfCatalog.candidates.length).toBeGreaterThan(0);
    expect(mDwarfCatalog.candidates.every((c) => c.starSpectralClass === 'M')).toBe(true);
    // Candidates must be sorted descending by ESI
    for (let i = 1; i < mDwarfCatalog.candidates.length; i++) {
      expect(mDwarfCatalog.candidates[i - 1].esi).toBeGreaterThanOrEqual(
        mDwarfCatalog.candidates[i].esi
      );
    }
  });
});

describe('Orbital resonance detection', () => {
  it('detects the resonant chain in TRAPPIST-1 and the 3:1 resonance in 55 Cancri', () => {
    const t1Resonances = detectSystemResonances(trappist1);
    expect(t1Resonances.length).toBeGreaterThanOrEqual(3);
    expect(t1Resonances.some((r) => r.ratioLabel === '3:2')).toBe(true);

    const c55Resonances = detectSystemResonances(cancri55);
    expect(c55Resonances.some((r) => r.ratioLabel === '3:1')).toBe(true);
  });

  it('computes immediate inner and outer neighbor period ratios', () => {
    const neighbors = getNeighborPeriodComparisons(solarSystem, 'earth');
    expect(neighbors).toHaveLength(2);
    expect(neighbors.find((n) => n.position === 'inner')?.neighbor.id).toBe('venus');
    expect(neighbors.find((n) => n.position === 'outer')?.neighbor.id).toBe('mars');
  });
});

describe('Hill sphere, Roche lobe & SOI gravitational metrics', () => {
  it('computes Earth Hill sphere radius near 0.010 AU (~1.50M km) and orders Roche < Hill', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;

    const earthHill = computePlanetHillMetrics(solarSystem, earth, 1.0);
    const jupiterHill = computePlanetHillMetrics(solarSystem, jupiter, jupiter.semiMajorAxisAU);

    expect(earthHill.hillRadiusAU).toBeCloseTo(0.01, 3);
    expect(earthHill.fluidRocheLimitKm).toBeLessThan(earthHill.rocheLobeKm);
    expect(earthHill.rocheLobeKm).toBeLessThan(earthHill.hillRadiusKm);
    expect(jupiterHill.hillRadiusAU).toBeGreaterThan(earthHill.hillRadiusAU * 30);

    const starHill = computeStarHillMetrics(solarSystem);
    expect(starHill.hillRadiusAU).toBeGreaterThan(0);
    expect(starHill.soiRadiusAU).toBeGreaterThanOrEqual(starHill.hillRadiusAU);
  });
});

describe('Orbital event & eclipse prediction', () => {
  it('predicts chronologically ordered orbital events within the system lookahead window', () => {
    const lookahead = getEventLookaheadDays(solarSystem);
    expect(lookahead).toBeGreaterThan(100);

    const events = computeUpcomingOrbitalEvents(solarSystem, 9825, 16);
    expect(events.length).toBeGreaterThan(0);

    for (let i = 1; i < events.length; i++) {
      expect(events[i].simDays).toBeGreaterThanOrEqual(events[i - 1].simDays);
    }

    // If an eclipse event is predicted, detectActiveEclipses at that epoch should detect it
    const eclipseEvent = events.find((e) => e.kind === 'eclipse');
    if (eclipseEvent) {
      const detected = detectActiveEclipses(solarSystem, eclipseEvent.simDays);
      expect(detected.length).toBeGreaterThan(0);
    }
  });
});

describe('Telemetry formatters & orientation classifiers', () => {
  it('computes Kepler third-law sidereal orbital period for Earth', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const periodDays = computeSiderealPeriodDays(earth, solarSystem.starMassSolar);
    expect(periodDays).toBeCloseTo(365.256, 1);
    expect(computeSiderealPeriodDays(solarSystem.star, solarSystem.starMassSolar)).toBe(0);
  });

  it('classifies Venus inverted retrograde spin, Uranus sideways tilt, and polar orbits', () => {
    const venus = solarSystem.planets.find((p) => p.id === 'venus')!;
    const uranus = solarSystem.planets.find((p) => p.id === 'uranus')!;
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;

    expect(classifyAxialOrientation(venus.axialTiltDeg, venus.rotationPeriodHours).tier).toBe(
      'inverted'
    );
    expect(classifyAxialOrientation(uranus.axialTiltDeg, uranus.rotationPeriodHours).tier).toBe(
      'extreme-tilt'
    );
    expect(classifyAxialOrientation(earth.axialTiltDeg, earth.rotationPeriodHours).tier).toBe(
      'standard'
    );

    expect(classifyOrbitalInclination(1.85).tier).toBe('coplanar');
    expect(classifyOrbitalInclination(7.0).tier).toBe('elevated');
    expect(classifyOrbitalInclination(90.0).tier).toBe('polar');

    expect(formatPeriod(0.5)).toBe('12.00 hr');
    expect(formatPeriod(365.25)).toBe('365.25 d');
    expect(formatMass(1.0)).toBe('1.000 M⊕');
  });
});

describe('Star Cluster View catalogue & navigational astrometry', () => {
  it('preserves Euclidean distance under J2000 equatorial-to-ecliptic transformation', () => {
    const vec = equatorialToEclipticCartesianLy(14.4953, -62.6795, 4.2465);
    const norm = Math.hypot(vec.x, vec.y, vec.z);
    expect(norm).toBeCloseTo(4.2465, 4);
  });

  it('re-centers the star catalogue around the active system with exact reciprocal distances', () => {
    const solarLayout = computeStarRelativeLayout('solar');
    const originSol = solarLayout.find((n) => n.isCurrentOrigin);
    expect(originSol?.star.linkedSystemId).toBe('solar');
    expect(originSol?.distanceFromOriginLy).toBe(0);

    const proximaFromSol = solarLayout.find((n) => n.star.id === 'cat-proxima')!;
    expect(proximaFromSol.distanceFromOriginLy).toBeCloseTo(4.2465, 3);

    const t1Layout = computeStarRelativeLayout('trappist1');
    const solFromT1 = t1Layout.find((n) => n.star.id === 'cat-sol')!;
    const t1FromSol = solarLayout.find((n) => n.star.id === 'cat-trappist1')!;
    expect(solFromT1.distanceFromOriginLy).toBeCloseTo(t1FromSol.distanceFromOriginLy, 3);
    expect(solFromT1.distanceFromOriginLy).toBeCloseTo(40.66, 2);
  });

  it('maps interstellar distances monotonically into the surrounding 3D shell and builds valid nav links', () => {
    const rNear = mapDistanceLyToSceneRadius(4.25);
    const rMid = mapDistanceLyToSceneRadius(40.66);
    const rFar = mapDistanceLyToSceneRadius(582);

    expect(rNear).toBeGreaterThanOrEqual(CLUSTER_SHELL_MIN_RADIUS);
    expect(rNear).toBeLessThan(rMid);
    expect(rMid).toBeLessThan(rFar);
    expect(rFar).toBeLessThanOrEqual(CLUSTER_SHELL_MAX_RADIUS);

    const layout = computeStarRelativeLayout('solar');
    const simulatedOnly = filterStarClusterNodes(layout, {
      ...DEFAULT_STAR_CLUSTER_FILTERS,
      shell: 'simulated',
    });
    // 5 other simulated star systems visible from Sol (including Barnard's Star)
    expect(simulatedOnly).toHaveLength(5);
    expect(simulatedOnly.every((n) => Boolean(n.star.linkedSystemId))).toBe(true);

    const links = buildStarClusterLinks(layout, 2);
    expect(links.length).toBeGreaterThan(20);
    expect(links.every((l) => l.separationLy > 0 && l.fromId !== l.toId)).toBe(true);
  });
});

describe('Scale Comparison catalog & pairwise ratios', () => {
  it('resolves every curated preset to valid planets across all star systems', () => {
    const catalog = buildScaleComparisonBodies(STAR_SYSTEMS);
    const totalPlanets = STAR_SYSTEMS.reduce((sum, sys) => sum + sys.planets.length, 0);
    expect(catalog).toHaveLength(totalPlanets);

    const byKey = new Map(catalog.map((b) => [b.key, b]));
    for (const preset of SCALE_COMPARISON_PRESETS) {
      expect(byKey.has(preset.leftKey)).toBe(true);
      expect(byKey.has(preset.rightKey)).toBe(true);
    }
  });

  it('computes accurate diameter, volume, and orbital distance ratios for Earth vs Jupiter and Earth vs TRAPPIST-1 e', () => {
    const catalog = buildScaleComparisonBodies(STAR_SYSTEMS);
    const earth = catalog.find((b) => b.key === 'solar:earth')!;
    const jupiter = catalog.find((b) => b.key === 'solar:jupiter')!;
    const t1e = catalog.find((b) => b.key === 'trappist1:trappist-e')!;

    const ej = computePairwiseScaleMetrics(earth, jupiter);
    expect(ej.radiusRatioBtoA).toBeCloseTo(10.97, 1);
    expect(ej.volumeRatioBtoA).toBeCloseTo(Math.pow(ej.radiusRatioBtoA, 3), 2);
    expect(ej.orbitRatioBtoA).toBeCloseTo(5.2044, 3);
    expect(formatScaleMultiplier(ej.volumeRatioBtoA)).toBe('1,321×');

    const et = computePairwiseScaleMetrics(earth, t1e);
    expect(et.radiusRatioBtoA).toBeCloseTo(5860 / 6371, 3);
    expect(et.orbitRatioBtoA).toBeCloseTo(0.02925, 4);
    expect(t1e.periapsisAU).toBeLessThanOrEqual(t1e.body.semiMajorAxisAU);
    expect(t1e.apoapsisAU).toBeGreaterThanOrEqual(t1e.body.semiMajorAxisAU);
  });

  it('resolves smart default comparison pairs based on focused planet and active system', () => {
    const catalog = buildScaleComparisonBodies(STAR_SYSTEMS);

    const fromFocusedMars = resolveDefaultComparisonPair('solar', 'mars', catalog);
    expect(fromFocusedMars).toEqual({ leftKey: 'solar:earth', rightKey: 'solar:mars' });

    const fromKeplerOverview = resolveDefaultComparisonPair('kepler186', null, catalog);
    expect(fromKeplerOverview).toEqual({
      leftKey: 'solar:earth',
      rightKey: 'kepler186:kepler186-f',
    });
  });
});

describe('Google Search Grounding briefing helpers', () => {
  it('parses markdown headings, bullets, paragraphs, and bold segments safely', () => {
    const sample = [
      '## Latest JWST Results',
      'Recent **MIRI** observations constrained thermal emission.',
      '- **TRAPPIST-1 e** remains a top temperate rocky candidate.',
      '* Follow-up transit spectra are underway.',
    ].join('\n');

    const blocks = parseBriefingBlocks(sample);
    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toEqual({ type: 'heading', text: 'Latest JWST Results' });
    expect(blocks[1].type).toBe('paragraph');
    expect(blocks[2].type).toBe('bullet');
    expect(blocks[3].type).toBe('bullet');

    const segments = parseInlineBoldSegments('Recent **MIRI** data on **TRAPPIST-1 e**.');
    expect(segments).toEqual([
      { text: 'Recent ', bold: false },
      { text: 'MIRI', bold: true },
      { text: ' data on ', bold: false },
      { text: 'TRAPPIST-1 e', bold: true },
      { text: '.', bold: false },
    ]);
  });

  it('extracts safe http/https domains and normalizes cache keys', () => {
    expect(extractDisplayDomain('https://www.nasa.gov/missions/webb/trappist-1')).toBe('nasa.gov');
    expect(extractDisplayDomain('javascript:alert(1)')).toBe('');
    expect(extractDisplayDomain('not-a-url')).toBe('');

    const k1 = buildBriefingCacheKey({
      systemName: 'TRAPPIST-1',
      bodyName: 'TRAPPIST-1 e',
      topic: 'discoveries',
    });
    const k2 = buildBriefingCacheKey({
      systemName: ' trappist-1 ',
      bodyName: 'trappist-1 e',
      topic: 'discoveries',
    });
    expect(k1).toBe(k2);
  });
});

describe('Real spacecraft audio recordings catalog', () => {
  it('provides verified HTTPS mp3/wav spacecraft recordings only for recorded Solar System bodies', () => {
    expect(REAL_SPACECRAFT_RECORDINGS.length).toBeGreaterThanOrEqual(5);

    for (const rec of REAL_SPACECRAFT_RECORDINGS) {
      expect(rec.audioUrl).toMatch(/^https:\/\/.+\.(mp3|wav)$/i);
      expect(rec.sourceUrl).toMatch(/^https:\/\//i);
      expect(rec.mission.length).toBeGreaterThan(3);
    }

    const marsRec = getRealAudioRecordingForBody('solar', 'mars');
    expect(marsRec).not.toBeNull();
    expect(marsRec?.captureType).toBe('acoustic-microphone');

    const saturnRec = getRealAudioRecordingForBody('solar', 'saturn');
    expect(saturnRec).not.toBeNull();
    expect(saturnRec?.captureType).toBe('radio-plasma-wave');

    const europaRec = getRealAudioRecordingForBody('solar', 'jupiter', 'europa');
    expect(europaRec).not.toBeNull();
    expect(europaRec?.moonId).toBe('europa');

    expect(formatAudioClock(0)).toBe('0:00');
    expect(formatAudioClock(73.4)).toBe('1:13');
    expect(formatAudioClock(Number.NaN)).toBe('0:00');
  });

  it('returns null for unrecorded bodies, moons, and all exoplanet systems', () => {
    expect(getRealAudioRecordingForBody('solar', 'mercury')).toBeNull();
    expect(getRealAudioRecordingForBody('solar', 'uranus')).toBeNull();
    expect(getRealAudioRecordingForBody('solar', 'neptune')).toBeNull();
    expect(getRealAudioRecordingForBody('solar', 'jupiter', 'io')).toBeNull();
    expect(getRealAudioRecordingForBody('solar', null)).toBeNull();

    for (const sys of STAR_SYSTEMS) {
      if (sys.id === 'solar') continue;
      expect(getRealAudioRecordingForBody(sys.id, sys.star.id)).toBeNull();
      for (const planet of sys.planets) {
        expect(getRealAudioRecordingForBody(sys.id, planet.id)).toBeNull();
      }
    }
  });
});

describe('WebXR VR camera rig & locomotion helpers', () => {
  it('computes strictly horizontal rig yaw so -Z faces the target star or planet', () => {
    // Rig at +Z looking toward origin (0, 0): default -Z already faces origin -> yaw = 0
    expect(computeVrRigYawRadians({ x: 0, z: 40 }, { x: 0, z: 0 })).toBeCloseTo(0, 5);
    // Rig at +X looking toward origin: -Z rotated by +PI/2 points toward -X
    expect(computeVrRigYawRadians({ x: 40, z: 0 }, { x: 0, z: 0 })).toBeCloseTo(Math.PI / 2, 5);
    // Rig at -X looking toward origin: -Z rotated by -PI/2 points toward +X
    expect(computeVrRigYawRadians({ x: -40, z: 0 }, { x: 0, z: 0 })).toBeCloseTo(-Math.PI / 2, 5);
  });

  it('scales VR thumbstick flight speed monotonically and clamps within comfortable bounds', () => {
    const closeSpeed = computeVrFlightSpeed(2);
    const midSpeed = computeVrFlightSpeed(60);
    const farSpeed = computeVrFlightSpeed(400);

    expect(closeSpeed).toBeGreaterThanOrEqual(4.5);
    expect(midSpeed).toBeGreaterThan(closeSpeed);
    expect(farSpeed).toBeLessThanOrEqual(48);
    expect(getVrUnavailableReason('insecure-context')).toMatch(/HTTPS/i);
    expect(getVrUnavailableReason('unsupported')).toMatch(/WebXR/i);
  });
});

describe('Light-travel delay planetary position simulation', () => {
  it('computes accurate physical light-travel times scaling linearly with stellar distance', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;
    const neptune = solarSystem.planets.find((p) => p.id === 'neptune')!;

    expect(computeLightTimeSeconds(1.0)).toBeCloseTo(LIGHT_SECONDS_PER_AU, 2);
    expect(formatLightTimeCompact(computeLightTimeSeconds(1.0))).toBe('8m 19s');
    expect(formatLightTimeDetailed(computeLightTimeSeconds(30.11))).toBe('4h 10m 25s');

    const earthEval = evaluateLightTravelDelay(earth, 9825, solarSystem.starMassSolar, 'exact', 1);
    const jupiterEval = evaluateLightTravelDelay(jupiter, 9825, solarSystem.starMassSolar, 'exact', 1);
    const neptuneEval = evaluateLightTravelDelay(neptune, 9825, solarSystem.starMassSolar, 'exact', 1);

    // Light-travel time increases strictly with distance from the star
    expect(earthEval.telemetry.lightTimeSec).toBeGreaterThan(485);
    expect(earthEval.telemetry.lightTimeSec).toBeLessThan(515);
    expect(jupiterEval.telemetry.lightTimeSec).toBeGreaterThan(earthEval.telemetry.lightTimeSec * 4.5);
    expect(neptuneEval.telemetry.lightTimeSec).toBeGreaterThan(jupiterEval.telemetry.lightTimeSec * 5.0);

    // Retarded emission epoch always precedes the current observation epoch
    expect(earthEval.telemetry.retardedSimDays).toBeLessThan(9825);
    expect(neptuneEval.telemetry.retardedSimDays).toBeLessThan(earthEval.telemetry.retardedSimDays);
  });

  it('produces visible orbital lag in visual mode, preserves true 1c telemetry, and collapses to zero at blend = 0', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const visualEval = evaluateLightTravelDelay(earth, 9825, solarSystem.starMassSolar, 'visual', 1);
    const exactEval = evaluateLightTravelDelay(earth, 9825, solarSystem.starMassSolar, 'exact', 1);
    const offEval = evaluateLightTravelDelay(earth, 9825, solarSystem.starMassSolar, 'visual', 0);

    expect(visualEval.telemetry.apparentLagDeg).toBeGreaterThan(5);
    expect(visualEval.telemetry.apparentLagDeg).toBeLessThan(30);
    // Exact 1c physical telemetry remains identical regardless of visual scale mode
    expect(visualEval.telemetry.lightTimeSec).toBeCloseTo(exactEval.telemetry.lightTimeSec, 4);
    expect(visualEval.telemetry.physicalLagKm).toBeCloseTo(exactEval.telemetry.physicalLagKm, 2);

    // At blend = 0, apparent position equals true instantaneous position
    expect(offEval.apparentState.x).toBeCloseTo(offEval.trueState.x, 6);
    expect(offEval.apparentState.z).toBeCloseTo(offEval.trueState.z, 6);
    expect(offEval.telemetry.apparentLagDeg).toBeCloseTo(0, 6);
  });
});

describe('Star Cluster D3 spectral & luminosity bubble chart', () => {
  it('anchors the active system origin star and buckets filtered neighbors across O..M classes', () => {
    const solAll = computeStarRelativeLayout('solar');
    const solFiltered = filterStarClusterNodes(solAll, DEFAULT_STAR_CLUSTER_FILTERS);
    const dataset = buildStarClusterChartDataset(solAll, solFiltered);

    expect(dataset.originNode?.star.id).toBe('cat-sol');
    expect(dataset.nodes.length).toBe(solFiltered.length + 1);
    expect(dataset.buckets.map((b) => b.spectralClass)).toEqual([...SPECTRAL_CLASS_SEQUENCE]);

    const sumBucketCounts = dataset.buckets.reduce((sum, b) => sum + b.count, 0);
    expect(sumBucketCounts).toBe(dataset.nodes.length);
    expect(dataset.logDomain[0]).toBeGreaterThan(0);
    expect(dataset.logDomain[1]).toBeGreaterThan(dataset.logDomain[0]);
    expect(dataset.logTicks.length).toBeGreaterThanOrEqual(2);

    // Switching systems re-anchors the origin node cleanly
    const trappistAll = computeStarRelativeLayout('trappist1');
    const trappistNear = filterStarClusterNodes(trappistAll, {
      ...DEFAULT_STAR_CLUSTER_FILTERS,
      shell: 'nearby-25',
    });
    const trappistDataset = buildStarClusterChartDataset(trappistAll, trappistNear);
    expect(trappistDataset.originNode?.star.id).toBe('cat-trappist1');
    expect(trappistDataset.buckets.find((b) => b.spectralClass === 'M')?.hasOrigin).toBe(true);
  });

  it('computes finite, bounded H-R and Class Pack D3 bubble layouts with monotonic luminosity radii', () => {
    const allNodes = computeStarRelativeLayout('solar');
    const filtered = filterStarClusterNodes(allNodes, DEFAULT_STAR_CLUSTER_FILTERS);
    const dataset = buildStarClusterChartDataset(allNodes, filtered);

    expect(computeLuminosityBubbleRadius(0.00055)).toBeLessThan(computeLuminosityBubbleRadius(1.0));
    expect(computeLuminosityBubbleRadius(1.0)).toBeLessThan(computeLuminosityBubbleRadius(170));
    expect(formatSolarLuminosity(0.000553)).toBe('0.00055 L☉');
    expect(formatSolarLuminosity(1.0)).toBe('1.00 L☉');
    expect(formatSolarLuminosity(20500)).toBe('20.5k L☉');
    expect(formatLogLuminosityTick(1)).toBe('1');
    expect(formatLogLuminosityTick(0.01)).toBe('10⁻²');

    const hr = computeHRBubbleLayout(dataset, 328, 178);
    expect(hr.bubbles.length).toBe(dataset.nodes.length);
    for (const b of hr.bubbles) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(hr.width);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeLessThanOrEqual(hr.height);
      expect(b.r).toBeGreaterThan(2);
    }

    const pack = computeClassPackLayout(dataset, 328, 178);
    expect(pack.bubbles.length).toBe(dataset.nodes.length);
    expect(pack.clusters.length).toBe(dataset.activeBuckets.length);
    for (const b of pack.bubbles) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      expect(b.r).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('Fast Travel destination catalog & camera flight parameters', () => {
  it('lists active-system planets in orbital order and prioritizes active system in all-systems scope', () => {
    const solarOnly = buildFastTravelDestinations(STAR_SYSTEMS, 'solar', 'current');
    expect(solarOnly.length).toBe(solarSystem.planets.length);
    expect(solarOnly[0].planetId).toBe('mercury');
    expect(solarOnly[solarOnly.length - 1].planetId).toBe('neptune');
    expect(solarOnly.find((d) => d.planetId === 'earth')?.isHabitableZone).toBe(true);
    expect(solarOnly.find((d) => d.planetId === 'saturn')?.hasRings).toBe(true);

    const allDests = buildFastTravelDestinations(STAR_SYSTEMS, 'trappist1', 'all');
    const totalPlanets = STAR_SYSTEMS.reduce((sum, s) => sum + s.planets.length, 0);
    expect(allDests.length).toBe(totalPlanets);
    expect(allDests[0].systemId).toBe('trappist1');
    expect(allDests[0].isActiveSystem).toBe(true);

    const filtered = filterFastTravelDestinations(allDests, 'kepler-186 f');
    expect(filtered.length).toBe(1);
    expect(filtered[0].planetId).toBe('kepler186-f');

    expect(formatFastTravelDistanceAU(0.02925)).toBe('0.0293 AU');
    expect(formatFastTravelDistanceAU(1.0)).toBe('1.00 AU');
    expect(formatFastTravelDistanceAU(30.11)).toBe('30.1 AU');
    expect(formatFastTravelPeriod(6.1)).toBe('6.10 d');
    expect(formatFastTravelPeriod(365.25)).toBe('365.3 d');
    expect(formatFastTravelPeriod(4332.59)).toBe('11.9 yr');
  });

  it('computes bounded smooth Fast Travel flight duration and arc height with reduced-motion support', () => {
    const nearFlight = computeFastTravelFlightParams(10, 8, false);
    const farFlight = computeFastTravelFlightParams(140, 90, false);
    const reducedFlight = computeFastTravelFlightParams(140, 90, true);

    expect(nearFlight.duration).toBeGreaterThanOrEqual(1.1);
    expect(farFlight.duration).toBeGreaterThan(nearFlight.duration);
    expect(farFlight.duration).toBeLessThanOrEqual(1.85);
    expect(farFlight.arcHeight).toBeGreaterThan(nearFlight.arcHeight);
    expect(farFlight.arcHeight).toBeLessThanOrEqual(18);
    expect(reducedFlight.duration).toBeCloseTo(0.28, 5);
    expect(reducedFlight.arcHeight).toBe(0);
  });
});

describe('MoonPhasesPanel D3 mini transit light-curve geometry', () => {
  it('generates valid D3 line/area SVG paths and scales transit duration & depth from orbital period', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;

    const earthGeom = buildD3TransitLightCurveGeometry(earth, solarSystem.star, 264, 104);
    const jupiterGeom = buildD3TransitLightCurveGeometry(jupiter, solarSystem.star, 264, 104);

    expect(earthGeom.linePath.startsWith('M')).toBe(true);
    expect(earthGeom.dipAreaPath.startsWith('M')).toBe(true);
    expect(earthGeom.points.length).toBe(81);
    expect(earthGeom.ingressX).toBeLessThan(earthGeom.midX);
    expect(earthGeom.midX).toBeLessThan(earthGeom.egressX);
    expect(earthGeom.dipFloorY).toBeGreaterThan(earthGeom.baselineY);

    // Jupiter produces a substantially deeper transit dip & longer duration than Earth
    expect(jupiterGeom.curve.depthFraction).toBeGreaterThan(earthGeom.curve.depthFraction * 80);
    expect(jupiterGeom.curve.durationHours).toBeGreaterThan(earthGeom.curve.durationHours * 1.8);
    expect(earthGeom.dutyCyclePercent).toBeGreaterThan(0);
    expect(earthGeom.dutyCyclePercent).toBeLessThan(1);

    // InvertX round-trip maps midX cleanly back to 0h
    expect(earthGeom.invertXToHours(earthGeom.midX)).toBeCloseTo(0, 4);
    expect(formatTransitHourOffset(0)).toBe('0h');
    expect(formatTransitHourOffset(-6.5)).toBe('−6.5h');
    expect(formatTransitHourOffset(0.5)).toBe('+30m');
    expect(formatTransitPeriodCompact(365.25)).toBe('365.3 d');
    expect(formatTransitPeriodCompact(4332.59)).toBe('11.86 yr');
  });
});

describe('Planetary chemical composition D3 bar chart', () => {
  it('returns normalized 100% composition profiles across every star and planet in all 5 systems', () => {
    for (const sys of STAR_SYSTEMS) {
      for (const body of [sys.star, ...sys.planets]) {
        const profile = getPlanetaryCompositionProfile(body, sys);
        const total = profile.components.reduce((sum, c) => sum + c.percent, 0);
        expect(profile.components.length).toBe(5);
        expect(total).toBeCloseTo(100, 0);
        expect(profile.dominantComponent.percent).toBeGreaterThan(25);
      }
    }

    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const mercury = solarSystem.planets.find((p) => p.id === 'mercury')!;
    const uranus = solarSystem.planets.find((p) => p.id === 'uranus')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;

    expect(getPlanetaryCompositionProfile(earth, solarSystem).dominantComponent.key).toBe('silicates');
    expect(getPlanetaryCompositionProfile(mercury, solarSystem).dominantComponent.key).toBe('metals');
    expect(getPlanetaryCompositionProfile(uranus, solarSystem).dominantComponent.key).toBe('h2o');
    expect(getPlanetaryCompositionProfile(jupiter, solarSystem).dominantComponent.key).toBe('gas');
  });

  it('computes bounded, non-overlapping D3 band bars with monotonic height scaling', () => {
    const uranus = solarSystem.planets.find((p) => p.id === 'uranus')!;
    const profile = getPlanetaryCompositionProfile(uranus, solarSystem);
    const layout = computeCompositionBarChartLayout(profile, 520, 236);

    expect(layout.bars.length).toBe(5);
    for (const bar of layout.bars) {
      expect(bar.width).toBeGreaterThan(20);
      expect(bar.x).toBeGreaterThanOrEqual(layout.margin.left);
      expect(bar.x + bar.width).toBeLessThanOrEqual(layout.width - layout.margin.right + 0.5);
      expect(bar.y).toBeGreaterThanOrEqual(layout.margin.top - 0.5);
      expect(bar.y + bar.height).toBeCloseTo(layout.baselineY, 4);
    }

    const h2oBar = layout.bars.find((b) => b.component.key === 'h2o')!;
    const metalsBar = layout.bars.find((b) => b.component.key === 'metals')!;
    expect(h2oBar.height).toBeGreaterThan(metalsBar.height * 5);
    expect(formatCompositionPercent(0)).toBe('0%');
    expect(formatCompositionPercent(0.05)).toBe('<0.1%');
    expect(formatCompositionPercent(66)).toBe('66.0%');
  });
});

describe('Apparent retrograde motion visual indicator metrics', () => {
  it('maps retrograde, stationary, and prograde drift rates onto bounded visual gauge positions', () => {
    const marsRetro = computeRetrogradeVisualMetrics(-0.38, 687, 'retrograde');
    expect(marsRetro.isRetrograde).toBe(true);
    expect(marsRetro.normalizedDrift).toBeLessThan(-0.15);
    expect(marsRetro.markerPercent).toBeGreaterThanOrEqual(6);
    expect(marsRetro.markerPercent).toBeLessThan(45);
    expect(marsRetro.formattedRate).toBe('−0.38°/d');
    expect(marsRetro.directionLabel).toMatch(/Westward/i);

    const uranusRetro = computeRetrogradeVisualMetrics(-0.0422, 30687, 'retrograde');
    expect(uranusRetro.isRetrograde).toBe(true);
    expect(uranusRetro.markerPercent).toBeLessThan(35);
    expect(uranusRetro.formattedRate).toBe('−2.53′/d');

    const stationary = computeRetrogradeVisualMetrics(-0.002, 687, 'stationary');
    expect(stationary.isStationary).toBe(true);
    expect(stationary.markerPercent).toBeGreaterThan(45);
    expect(stationary.markerPercent).toBeLessThan(55);

    const marsPrograde = computeRetrogradeVisualMetrics(0.62, 687, 'prograde');
    expect(marsPrograde.isRetrograde).toBe(false);
    expect(marsPrograde.normalizedDrift).toBeGreaterThan(0.15);
    expect(marsPrograde.markerPercent).toBeGreaterThan(55);
    expect(marsPrograde.markerPercent).toBeLessThanOrEqual(94);
    expect(marsPrograde.formattedRate).toBe('+0.62°/d');
  });

  it('detects real apparent retrograde and prograde epochs for Mars over a synodic cycle', () => {
    const mars = solarSystem.planets.find((p) => p.id === 'mars')!;
    let sawRetrograde = false;
    let sawPrograde = false;

    for (let day = 0; day <= 800; day += 5) {
      const am = evaluateApparentRetrograde(solarSystem, mars, day);
      expect(am).not.toBeNull();
      if (am?.state === 'retrograde') {
        sawRetrograde = true;
        expect(am.angularRateDegPerDay).toBeLessThan(0);
      } else if (am?.state === 'prograde') {
        sawPrograde = true;
        expect(am.angularRateDegPerDay).toBeGreaterThan(0);
      }
    }

    expect(sawRetrograde).toBe(true);
    expect(sawPrograde).toBe(true);
    expect(evaluateApparentRetrograde(solarSystem, solarSystem.star, 0)).toBeNull();
  });
});

describe('DiscoveryPanel recent searches history', () => {
  it('builds normalized exoplanet and star system entries and maps host-star focus to system', () => {
    const trappistE = createRecentSearchEntry(STAR_SYSTEMS, 'trappist1', 'trappist-e', 1_000_000);
    expect(trappistE).not.toBeNull();
    expect(trappistE?.kind).toBe('planet');
    expect(trappistE?.isExoplanet).toBe(true);
    expect(trappistE?.esi).toBeGreaterThan(0.75);
    expect(trappistE?.id).toBe('planet:trappist1:trappist-e');

    const keplerSys = createRecentSearchEntry(STAR_SYSTEMS, 'kepler186', null, 1_000_100);
    expect(keplerSys?.kind).toBe('system');
    expect(keplerSys?.id).toBe('system:kepler186');

    const keplerStar = createRecentSearchEntry(STAR_SYSTEMS, 'kepler186', 'kepler186-star', 1_000_200);
    expect(keplerStar?.kind).toBe('system');
    expect(keplerStar?.id).toBe('system:kepler186');

    expect(createRecentSearchEntry(STAR_SYSTEMS, 'unknown-sys', null)).toBeNull();
    expect(createRecentSearchEntry(STAR_SYSTEMS, 'solar', 'nonexistent-planet')).toBeNull();
  });

  it('deduplicates revisited items, promotes them to the front, and caps history at 5', () => {
    let history: RecentSearchEntry[] = [];
    const sequence: Array<[string, string | null]> = [
      ['solar', 'mars'],
      ['trappist1', 'trappist-e'],
      ['kepler186', 'kepler186-f'],
      ['cancri55', null],
      ['cancri55', 'cancri-e'],
      ['trappist1', null],
    ];

    sequence.forEach(([sysId, bodyId], idx) => {
      const entry = createRecentSearchEntry(STAR_SYSTEMS, sysId, bodyId, 10_000 + idx * 1000)!;
      expect(entry).not.toBeNull();
      history = recordRecentSearch(history, entry);
    });

    expect(history.length).toBe(MAX_RECENT_SEARCHES);
    expect(history.length).toBe(5);
    // Oldest entry (solar:mars) was evicted once the 6th unique target was focused
    expect(history.some((e) => e.id === 'planet:solar:mars')).toBe(false);
    expect(history[0].id).toBe('system:trappist1');

    // Revisiting an existing entry promotes it to index 0 without growing length
    const revisitKepler = createRecentSearchEntry(STAR_SYSTEMS, 'kepler186', 'kepler186-f', 99_000)!;
    history = recordRecentSearch(history, revisitKepler);
    expect(history.length).toBe(5);
    expect(history[0].id).toBe('planet:kepler186:kepler186-f');

    const pruned = removeRecentSearch(history, 'system:cancri55');
    expect(pruned.length).toBe(4);
    expect(pruned.some((e) => e.id === 'system:cancri55')).toBe(false);

    expect(formatRelativeVisitTime(100_000, 120_000)).toBe('now');
    expect(formatRelativeVisitTime(100_000, 100_000 + 5 * 60_000)).toBe('5m');
    expect(formatRelativeVisitTime(100_000, 100_000 + 3 * 3600_000)).toBe('3h');
    expect(formatRelativeVisitTime(100_000, 100_000 + 2 * 86400_000)).toBe('2d');
  });
});

describe('Orbital resonance map color coding and 3D harmonic arcs', () => {
  it('assigns distinct color families and stability tiers across 2:1, 3:2, 4:3, 3:1, and 5:2 resonances', () => {
    const r21 = getResonanceHarmonicStyle(2, 1, 0.3);
    const r32 = getResonanceHarmonicStyle(3, 2, 0.8);
    const r43 = getResonanceHarmonicStyle(4, 3, 1.5);
    const r31 = getResonanceHarmonicStyle(3, 1, 0.4);
    const r52 = getResonanceHarmonicStyle(5, 2, 0.7);

    expect(r21.family).toBe('2:1');
    expect(r21.stabilityTier).toBe('locked');
    expect(r32.family).toBe('3:2');
    expect(r32.stabilityTier).toBe('strong');
    expect(r43.family).toBe('tight-first');
    expect(r43.stabilityTier).toBe('near');
    expect(r31.family).toBe('second-order');
    expect(r52.family).toBe('higher-order');

    const distinctColors = new Set([r21.cssHex, r32.cssHex, r43.cssHex, r31.cssHex, r52.cssHex]);
    expect(distinctColors.size).toBe(5);
    expect(RESONANCE_MAP_LEGEND_ITEMS.length).toBe(5);
  });

  it('computes elevated, star-avoiding 3D quadratic arc control points even for antipodal planets', () => {
    const ctrlSameSide = { x: 0, y: 0, z: 0 };
    computeResonanceArcControlPoint(
      { x: 10, y: 0, z: 0 },
      { x: 18, y: 0, z: 2 },
      0,
      ctrlSameSide
    );
    expect(ctrlSameSide.y).toBeGreaterThan(1.5);
    expect(Math.hypot(ctrlSameSide.x, ctrlSameSide.z)).toBeGreaterThan(13);

    // Opposite sides of the star: straight midpoint would be near (0,0,0),
    // but star-avoiding control point must bow cleanly outside the host star
    const ctrlOpposite = { x: 0, y: 0, z: 0 };
    computeResonanceArcControlPoint(
      { x: 12, y: 0, z: 0 },
      { x: -16, y: 0, z: 0 },
      1,
      ctrlOpposite
    );
    expect(ctrlOpposite.y).toBeGreaterThan(5);
    expect(Math.hypot(ctrlOpposite.x, ctrlOpposite.z)).toBeGreaterThan(13);
  });
});

describe('Collision Proximity dynamic close-approach & instability metrics', () => {
  it('computes physical mutual Hill radii and builds valid close-approach pairs for every system', () => {
    const venus = solarSystem.planets.find((p) => p.id === 'venus')!;
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;
    const saturn = solarSystem.planets.find((p) => p.id === 'saturn')!;

    const rHVenusEarth = computeMutualHillRadiusAU(venus, earth, solarSystem.starMassSolar);
    expect(rHVenusEarth).toBeGreaterThan(0.009);
    expect(rHVenusEarth).toBeLessThan(0.012);

    const rHJupSat = computeMutualHillRadiusAU(jupiter, saturn, solarSystem.starMassSolar);
    expect(rHJupSat).toBeGreaterThan(0.5);
    expect(rHJupSat).toBeLessThan(0.62);

    for (const sys of STAR_SYSTEMS) {
      const pairs = buildCollisionProximityPairs(sys);
      expect(pairs.length).toBeGreaterThanOrEqual(1);
      for (const pair of pairs) {
        expect(pair.mutualHillAU).toBeGreaterThan(0);
        expect(pair.thresholdAU).toBeGreaterThan(pair.minExpectedGapAU * 0.9);
      }
    }

    const hdSys = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!;
    const hdPairs = buildCollisionProximityPairs(hdSys);
    expect(hdPairs.length).toBe(1);
    expect(hdPairs[0].isStarPair).toBe(true);
  });

  it('classifies close-approach severity monotonically from critical to advisory and outside threshold', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const pairs = buildCollisionProximityPairs(trappist);
    const bcPair = pairs.find((p) => p.bodyA.id === 'trappist-b' && p.bodyB.id === 'trappist-c')!;
    expect(bcPair).toBeDefined();

    const critical = evaluatePairProximity(bcPair, bcPair.minExpectedGapAU);
    expect(critical.isWithinThreshold).toBe(true);
    expect(critical.severity).toBe('critical');
    expect(critical.style.cssHex).toBe('#f43f5e');

    const outerEdge = evaluatePairProximity(bcPair, bcPair.thresholdAU * 0.99);
    expect(outerEdge.isWithinThreshold).toBe(true);

    const clear = evaluatePairProximity(bcPair, bcPair.thresholdAU * 1.45);
    expect(clear.isWithinThreshold).toBe(false);

    expect(PROXIMITY_LEGEND_ITEMS.length).toBe(3);
    expect(formatProximityDistanceAU(0.00426)).toBe('0.0043 AU');
    expect(formatProximityDistanceAU(0.278)).toBe('0.28 AU');
    expect(formatProximityDistanceAU(12.4)).toBe('12.4 AU');
  });
});

describe('Real-time tidal force vector astrophysics (primary star + nearby moons)', () => {
  it('computes accurate inverse-cube star and moon tidal accelerations matching real Solar System ratios', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const luna = earth.moons!.find((m) => m.id === 'moon')!;
    const jupiter = solarSystem.planets.find((p) => p.id === 'jupiter')!;
    const io = jupiter.moons!.find((m) => m.id === 'io')!;
    const callisto = jupiter.moons!.find((m) => m.id === 'callisto')!;

    // Earth: Solar tide ~5.05e-7 m/s^2, Lunar tide ~1.10e-6 m/s^2 (~2.18x Solar)
    const earthSunTide = computeStarTidalAccelerationMs2(solarSystem.starMassSolar, earth.radiusKm, 1.0);
    const earthMoonTide = computeMoonTidalAccelerationMs2(luna, earth);
    expect(earthSunTide).toBeGreaterThan(4.8e-7);
    expect(earthSunTide).toBeLessThan(5.3e-7);
    expect(earthMoonTide).toBeGreaterThan(1.05e-6);
    expect(earthMoonTide).toBeLessThan(1.15e-6);
    expect(earthMoonTide / earthSunTide).toBeGreaterThan(2.05);
    expect(earthMoonTide / earthSunTide).toBeLessThan(2.3);

    // Exact inverse-cube scaling: halving distance increases tidal force by 8x
    const halfDistTide = computeStarTidalAccelerationMs2(solarSystem.starMassSolar, earth.radiusKm, 0.5);
    expect(halfDistTide / earthSunTide).toBeCloseTo(8.0, 5);

    // Jupiter: Io dominates both solar tides and outer moon Callisto
    const jupSunTide = computeStarTidalAccelerationMs2(
      solarSystem.starMassSolar,
      jupiter.radiusKm,
      jupiter.semiMajorAxisAU
    );
    const jupIoTide = computeMoonTidalAccelerationMs2(io, jupiter);
    const jupCallistoTide = computeMoonTidalAccelerationMs2(callisto, jupiter);
    expect(jupIoTide).toBeGreaterThan(jupSunTide * 25);
    expect(jupIoTide).toBeGreaterThan(jupCallistoTide * 40);

    // Visual length scaling preserves relative dominance monotonically
    const maxEarth = Math.max(earthSunTide, earthMoonTide);
    expect(computeTidalVectorLength(earthMoonTide, maxEarth, earth.visualRadius)).toBeGreaterThan(
      computeTidalVectorLength(earthSunTide, maxEarth, earth.visualRadius)
    );
  });

  it('evaluates superposed quadrupole stretch/compression vectors and Spring vs Neap tidal phases', () => {
    const sources: TidalSourceVector[] = [
      { id: 'star', name: 'Sol', kind: 'star', dirX: 1, dirY: 0, dirZ: 0, accelMs2: 5.05e-7 },
      { id: 'moon', name: 'Luna', kind: 'moon', dirX: 1, dirY: 0, dirZ: 0, accelMs2: 1.1e-6 },
    ];
    const out = { x: 0, y: 0, z: 0 };

    // Aligned (Spring Tide): sub-body (+X) and anti-body (-X) experience outward stretch (+peak),
    // while quadrature (+Z) experiences inward compression (-0.5 * peak)
    const radialSub = evaluateQuadrupoleFieldAtNormal(1, 0, 0, sources, 2, out);
    expect(radialSub).toBeCloseTo(5.05e-7 + 1.1e-6, 12);
    expect(out.x).toBeGreaterThan(0);

    const radialAnti = evaluateQuadrupoleFieldAtNormal(-1, 0, 0, sources, 2, out);
    expect(radialAnti).toBeCloseTo(5.05e-7 + 1.1e-6, 12);
    expect(out.x).toBeLessThan(0);

    const radialQuad = evaluateQuadrupoleFieldAtNormal(0, 0, 1, sources, 2, out);
    expect(radialQuad).toBeCloseTo(-0.5 * (5.05e-7 + 1.1e-6), 12);
    expect(out.z).toBeLessThan(0);

    // Quadrupole bulge potential is +1 at syzygy poles and -0.5 at quadrature
    const totalPeak = 5.05e-7 + 1.1e-6;
    expect(evaluateNormalizedTidalBulgePotential(1, 0, 0, sources, 2, totalPeak)).toBeCloseTo(1.0, 5);
    expect(evaluateNormalizedTidalBulgePotential(0, 0, 1, sources, 2, totalPeak)).toBeCloseTo(-0.5, 5);

    // Phase classification
    expect(classifyTidalPhase({ x: 1, y: 0, z: 0 }, { x: -0.98, y: 0, z: 0.2 }).phase).toBe('spring');
    expect(classifyTidalPhase({ x: 1, y: 0, z: 0 }, { x: 0.1, y: 0, z: 0.995 }).phase).toBe('neap');
    expect(classifyTidalPhase({ x: 1, y: 0, z: 0 }, { x: 0.6, y: 0, z: 0.8 }).phase).toBe('intermediate');
    expect(classifyTidalPhase({ x: 1, y: 0, z: 0 }, null).phase).toBe('stellar-only');

    expect(pickDefaultTidalFocusPlanet(solarSystem)?.id).toBe('earth');
    expect(TIDAL_FORCE_LEGEND_ITEMS.length).toBe(4);
    expect(formatTidalAcceleration(1.1e-6)).toBe('1.10e-6 m/s²');
    expect(formatTidalAcceleration(0.245)).toBe('0.24 m/s²');
  });
});

describe('Atmospheric gas breakdown D3 pie chart', () => {
  it('returns normalized 100% atmospheric gas profiles across every star and exoplanet in all 5 systems', () => {
    for (const sys of STAR_SYSTEMS) {
      for (const body of [sys.star, ...sys.planets]) {
        const atmo = getAtmosphericCompositionProfile(body, sys);
        const total = atmo.gases.reduce((sum, g) => sum + g.percent, 0);
        expect(atmo.gases.length).toBeGreaterThanOrEqual(3);
        expect(total).toBeCloseTo(100, 0);
        expect(atmo.dominantGas.percent).toBeGreaterThan(25);
        expect(atmo.pressureEstimate.length).toBeGreaterThan(2);
      }
    }

    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const venus = solarSystem.planets.find((p) => p.id === 'venus')!;
    const trappistE = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!.planets.find(
      (p) => p.id === 'trappist-e'
    )!;
    const cancriE = STAR_SYSTEMS.find((s) => s.id === 'cancri55')!.planets.find(
      (p) => p.id === 'cancri-e'
    )!;
    const hdB = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!.planets[0];

    const earthAtmo = getAtmosphericCompositionProfile(earth, solarSystem);
    expect(earthAtmo.dominantGas.key).toBe('n2');
    expect(earthAtmo.gases.find((g) => g.key === 'o2')?.percent).toBeCloseTo(20.95, 1);

    expect(getAtmosphericCompositionProfile(venus, solarSystem).dominantGas.key).toBe('co2');
    expect(
      getAtmosphericCompositionProfile(
        trappistE,
        STAR_SYSTEMS.find((s) => s.id === 'trappist1')!
      ).dominantGas.key
    ).toBe('n2');
    expect(
      getAtmosphericCompositionProfile(
        cancriE,
        STAR_SYSTEMS.find((s) => s.id === 'cancri55')!
      ).dominantGas.key
    ).toBe('co');
    expect(
      getAtmosphericCompositionProfile(
        hdB,
        STAR_SYSTEMS.find((s) => s.id === 'hd189733')!
      ).dominantGas.key
    ).toBe('h2');
  });

  it('computes valid full-circle D3 pie/donut SVG arc paths sorted descending by share', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trappistE = trappist.planets.find((p) => p.id === 'trappist-e')!;
    const profile = getAtmosphericCompositionProfile(trappistE, trappist);
    const layout = computeAtmospherePieChartLayout(profile, 228);

    expect(layout.slices.length).toBe(profile.gases.length);
    let totalSpan = 0;
    for (let i = 0; i < layout.slices.length; i++) {
      const s = layout.slices[i];
      expect(s.path.startsWith('M')).toBe(true);
      expect(s.hoverPath.startsWith('M')).toBe(true);
      expect(Number.isFinite(s.centroidX)).toBe(true);
      expect(Number.isFinite(s.centroidY)).toBe(true);
      expect(s.endAngle).toBeGreaterThan(s.startAngle);
      totalSpan += s.endAngle - s.startAngle;
      if (i > 0) {
        expect(layout.slices[i - 1].gas.percent).toBeGreaterThanOrEqual(s.gas.percent);
      }
    }
    expect(totalSpan).toBeCloseTo(Math.PI * 2, 4);
  });
});

describe('Sun–Earth L1–L5 Lagrange equilibrium points (Solar System)', () => {
  it('defines accurate Sun–Earth mass ratio, Hill sphere radius, and metadata for all 5 points', () => {
    expect(SUN_EARTH_MASS_RATIO).toBeCloseTo(3.003e-6, 8);
    expect(SUN_EARTH_HILL_RADIUS_AU).toBeCloseTo(0.01001, 4);

    expect(SUN_EARTH_LAGRANGE_POINTS.length).toBe(5);
    expect(SUN_EARTH_LAGRANGE_POINTS.map((p) => p.id)).toEqual(['L1', 'L2', 'L3', 'L4', 'L5']);

    const saddles = SUN_EARTH_LAGRANGE_POINTS.filter((p) => p.stability === 'saddle');
    const stables = SUN_EARTH_LAGRANGE_POINTS.filter((p) => p.stability === 'stable');
    expect(saddles.map((p) => p.id)).toEqual(['L1', 'L2', 'L3']);
    expect(stables.map((p) => p.id)).toEqual(['L4', 'L5']);

    for (const pt of SUN_EARTH_LAGRANGE_POINTS) {
      expect(pt.distanceFromEarthLabel.length).toBeGreaterThan(4);
      expect(pt.notableOccupants.length).toBeGreaterThan(4);
    }
  });

  it('computes collinear L1–L3 with Luna orbit clearance and exact equilateral 60° L4/L5 positions', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const luna = earth.moons!.find((m) => m.id === 'moon')!;
    const state = computeKeplerianState(earth, 42.5, solarSystem.starMassSolar);
    const ahead = computeKeplerianState(earth, 42.5 + 0.365, solarSystem.starMassSolar);

    const out: Vec3Like[] = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 0 }));
    const ok = computeSunEarthLagrangePositions(
      state,
      ahead,
      earth.visualRadius,
      luna.orbitRadiusScene,
      out
    );
    expect(ok).toBe(true);

    const [pL1, pL2, pL3, pL4, pL5] = out;
    const rEarth = Math.hypot(state.x, state.y, state.z);
    const dist = (a: Vec3Like, b: Vec3Like) =>
      Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const origin: Vec3Like = { x: 0, y: 0, z: 0 };

    // L1 is sunward of Earth and outside Luna's orbit; L2 is anti-sunward and outside Luna's orbit
    const rL1 = dist(pL1, origin);
    const rL2 = dist(pL2, origin);
    expect(rL1).toBeLessThan(rEarth);
    expect(rL2).toBeGreaterThan(rEarth);
    expect(dist(pL1, state)).toBeGreaterThan(luna.orbitRadiusScene);
    expect(dist(pL2, state)).toBeGreaterThan(luna.orbitRadiusScene);

    // L3 is opposite Earth across the Sun at ~1 AU
    expect(dist(pL3, origin)).toBeCloseTo(rEarth, 2);
    const dotL3 =
      (pL3.x * state.x + pL3.y * state.y + pL3.z * state.z) / (dist(pL3, origin) * rEarth);
    expect(dotL3).toBeCloseTo(-1, 5);

    // L4 and L5 form exact equilateral triangles with the Sun and Earth
    expect(dist(pL4, origin)).toBeCloseTo(rEarth, 4);
    expect(dist(pL4, state)).toBeCloseTo(rEarth, 4);
    expect(dist(pL5, origin)).toBeCloseTo(rEarth, 4);
    expect(dist(pL5, state)).toBeCloseTo(rEarth, 4);

    // L4 leads along Earth's direction of motion while L5 trails
    const vx = ahead.x - state.x;
    const vy = ahead.y - state.y;
    const vz = ahead.z - state.z;
    const leadDotL4 = pL4.x * vx + pL4.y * vy + pL4.z * vz;
    const leadDotL5 = pL5.x * vx + pL5.y * vy + pL5.z * vz;
    expect(leadDotL4).toBeGreaterThan(0);
    expect(leadDotL5).toBeLessThan(0);
  });
});

describe('Spectral-class star glow color & adjustable intensity parameters', () => {
  const hexToRgb = (hex: string): [number, number, number] => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];

  it('dynamically calculates blue-white glow for O-type stars and deeper orange-red glow for M-dwarfs', () => {
    const oStar = computeSpectralStarGlowPalette('O5V', 40000);
    const gStar = computeSpectralStarGlowPalette('G2V', 5772);
    const kStar = computeSpectralStarGlowPalette('K1V', 4875);
    const mEarly = computeSpectralStarGlowPalette('M1V', 3755);
    const mLate = computeSpectralStarGlowPalette('M8V', 2566);

    expect(oStar.spectralClass).toBe('O');
    expect(oStar.hueLabel).toMatch(/Blue-White/i);
    const [oR, , oB] = hexToRgb(oStar.outerGlowHex);
    const [oCoreR, oCoreG, oCoreB] = hexToRgb(oStar.coreHex);
    // O-type outer glow is strongly blue-dominant and core is bright blue-white
    expect(oB).toBeGreaterThan(oR + 100);
    expect(oCoreB).toBeGreaterThanOrEqual(oCoreR);
    expect(oCoreG).toBeGreaterThan(235);

    expect(mLate.spectralClass).toBe('M');
    expect(mLate.hueLabel).toMatch(/Orange-Red/i);
    const [mLateR, mLateG, mLateB] = hexToRgb(mLate.innerGlowHex);
    const [mEarlyR, mEarlyG] = hexToRgb(mEarly.innerGlowHex);
    // M-dwarf inner glow is deeply red-orange (R >> G > B), and M8V is deeper red-shifted than M1V
    expect(mLateR).toBeGreaterThan(220);
    expect(mLateG).toBeLessThan(90);
    expect(mLateB).toBeLessThan(50);
    expect(mLateG).toBeLessThan(mEarlyG);
    expect(mEarlyR).toBeGreaterThan(220);

    // G-type (Sol) golden-amber sits warmer than O-type and brighter/yellower than K/M stars
    const [gR, gG, gB] = hexToRgb(gStar.innerGlowHex);
    const [, kG] = hexToRgb(kStar.innerGlowHex);
    expect(gR).toBeGreaterThan(230);
    expect(gG).toBeGreaterThan(kG);
    expect(gG).toBeGreaterThan(gB + 60);
  });

  it('scales star glow shader, corona, halo, bloom, and cluster parameters monotonically with intensity', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const palette = computeSpectralStarGlowPalette(
      trappist.star.spectralOrClass,
      trappist.starTempK
    );

    const off = computeStarGlowShaderParams(MIN_STAR_GLOW_INTENSITY, 1.0, palette, 0);
    const nominal = computeStarGlowShaderParams(DEFAULT_STAR_GLOW_INTENSITY, 1.0, palette, 0);
    const max = computeStarGlowShaderParams(MAX_STAR_GLOW_INTENSITY, 1.0, palette, 0);

    expect(off.innerCoronaOpacity).toBe(0);
    expect(off.outerHaloOpacity).toBe(0);
    expect(off.chromosphereIntensity).toBe(0);
    expect(off.lensFlareMultiplier).toBe(0);

    expect(nominal.innerCoronaOpacity).toBeGreaterThan(0.4);
    expect(nominal.outerHaloOpacity).toBeGreaterThan(0.25);
    expect(nominal.chromosphereIntensity).toBeGreaterThan(0.8);
    expect(nominal.bloomStrength).toBeGreaterThan(off.bloomStrength);

    expect(max.innerCoronaOpacity).toBeGreaterThan(nominal.innerCoronaOpacity);
    expect(max.outerHaloScaleMult).toBeGreaterThan(nominal.outerHaloScaleMult);
    expect(max.chromosphereIntensity).toBeGreaterThan(nominal.chromosphereIntensity);
    expect(max.bloomStrength).toBeGreaterThan(nominal.bloomStrength);
    expect(max.clusterGlowGain).toBeGreaterThan(nominal.clusterGlowGain);
    expect(max.starfieldBrightness).toBeGreaterThan(nominal.starfieldBrightness);
  });
});

describe('Planetary orbit color customization & Fade Orbit opacity curves', () => {
  it('resolves default and custom planetary orbit colors, generates distinct system palettes, and resets per system', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const mars = solar.planets.find((p) => p.id === 'mars')!;

    // Habitable zone default is emerald; non-HZ defaults to swatchColor
    expect(getDefaultOrbitColorHex(earth)).toBe('#34d399');
    expect(resolveOrbitColorHex(earth, {})).toBe('#34d399');
    expect(resolveOrbitColorHex(mars, {})).toBe(mars.swatchColor.toLowerCase());

    // Valid custom hex overrides default; malformed values safely fall back
    const custom = { earth: '#F472B6', mars: 'not-a-color' };
    expect(resolveOrbitColorHex(earth, custom)).toBe('#f472b6');
    expect(resolveOrbitColorHex(mars, custom)).toBe(mars.swatchColor.toLowerCase());
    expect(hasCustomOrbitColor(earth, custom)).toBe(true);
    expect(hasCustomOrbitColor(mars, custom)).toBe(false);
    expect(countCustomizedOrbitsInSystem(solar, custom)).toBe(1);

    // High-contrast auto-palette assigns distinct swatches to all planets in TRAPPIST-1
    // while preserving overrides from Solar System
    const withTrappist = generateHighContrastSystemOrbitColors(trappist, { earth: '#f472b6' });
    const trappistHexes = trappist.planets.map((p) => withTrappist[p.id]);
    expect(new Set(trappistHexes).size).toBe(
      Math.min(trappist.planets.length, ORBIT_COLOR_SWATCHES.length)
    );
    expect(withTrappist.earth).toBe('#f472b6');
    expect(countCustomizedOrbitsInSystem(trappist, withTrappist)).toBeGreaterThan(0);

    // Clearing TRAPPIST-1 leaves Solar System customization intact
    const afterClear = clearSystemOrbitColors(trappist, withTrappist);
    expect(countCustomizedOrbitsInSystem(trappist, afterClear)).toBe(0);
    expect(afterClear.earth).toBe('#f472b6');
  });

  it('decays older orbital path and trail segments smoothly when Fade Orbit is enabled and provides normalized eccentric anomaly', () => {
    // Disabled Fade Orbit keeps uniform full alpha along the orbital ellipse
    expect(computeFadeOrbitPathAlpha(0, false)).toBe(1);
    expect(computeFadeOrbitPathAlpha(0.5, false)).toBe(1);
    expect(computeFadeOrbitPathAlpha(0.95, false)).toBe(1);

    // Enabled Fade Orbit is brightest at the planet (age=0) and monotonically fades behind it
    const a0 = computeFadeOrbitPathAlpha(0.0, true);
    const aQuarter = computeFadeOrbitPathAlpha(0.25, true);
    const aHalf = computeFadeOrbitPathAlpha(0.5, true);
    const aOldest = computeFadeOrbitPathAlpha(0.95, true);
    expect(a0).toBeCloseTo(1.0, 6);
    expect(aQuarter).toBeLessThan(a0);
    expect(aHalf).toBeLessThan(aQuarter);
    expect(aOldest).toBeLessThan(aHalf);
    expect(aOldest).toBeGreaterThan(0.04);
    expect(aOldest).toBeLessThan(0.12);

    // Wrap-around continuity across phase boundaries
    expect(computeFadeOrbitPathAlpha(-0.25, true)).toBeCloseTo(
      computeFadeOrbitPathAlpha(0.75, true),
      6
    );

    // Swept motion trail fades older segments all the way to 0 when Fade Orbit is active
    expect(computeFadeOrbitTrailWeight(0, true)).toBe(0);
    expect(computeFadeOrbitTrailWeight(1, true)).toBe(1);
    expect(computeFadeOrbitTrailWeight(0.4, true)).toBeLessThan(
      computeFadeOrbitTrailWeight(0.4, false)
    );
    expect(computeFadeOrbitTrailWeight(0.8, true)).toBeGreaterThan(
      computeFadeOrbitTrailWeight(0.4, true)
    );

    // Keplerian solver exposes normalized eccentricAnomalyRad in [0, 2π)
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const mercury = solar.planets.find((p) => p.id === 'mercury')!;
    const state = computeKeplerianState(mercury, 42.5, solar.starMassSolar);
    expect(state.eccentricAnomalyRad).toBeGreaterThanOrEqual(0);
    expect(state.eccentricAnomalyRad).toBeLessThan(Math.PI * 2);
  });
});

describe('Star system switcher search & spectral class filtering', () => {
  it('extracts spectral codes and filters star systems accurately by name or spectral class', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const hd = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!;

    expect(extractStarSpectralCode(solar)).toBe('G2V');
    expect(extractStarSpectralLetter(solar)).toBe('G');
    expect(extractStarSpectralCode(trappist)).toBe('M8V');
    expect(extractStarSpectralLetter(trappist)).toBe('M');
    expect(extractStarSpectralCode(hd)).toBe('K2V');

    // Empty query returns full catalog
    expect(filterStarSystems(STAR_SYSTEMS, '   ').length).toBe(STAR_SYSTEMS.length);

    // Filtering by single spectral letter M matches M-dwarfs without false-matching "Sol Syste[m]"
    const mClass = filterStarSystems(STAR_SYSTEMS, 'M');
    expect(mClass.map((s) => s.id)).toEqual(['trappist1', 'kepler186', 'barnard']);

    // Filtering by natural spectral class phrases ("class g", "m-dwarf", "K2V", "orange")
    expect(filterStarSystems(STAR_SYSTEMS, 'class g').map((s) => s.id)).toEqual([
      'solar',
      'cancri55',
    ]);
    expect(filterStarSystems(STAR_SYSTEMS, 'm-dwarf').map((s) => s.id)).toEqual([
      'trappist1',
      'kepler186',
      'barnard',
    ]);
    expect(filterStarSystems(STAR_SYSTEMS, 'K2V').map((s) => s.id)).toEqual(['hd189733']);
    expect(filterStarSystems(STAR_SYSTEMS, 'orange').map((s) => s.id)).toEqual(['hd189733']);

    // Filtering by name (including space/hyphen-insensitive matching)
    expect(filterStarSystems(STAR_SYSTEMS, 'trappist 1').map((s) => s.id)).toEqual(['trappist1']);
    expect(filterStarSystems(STAR_SYSTEMS, 'hd189733').map((s) => s.id)).toEqual(['hd189733']);
    expect(filterStarSystems(STAR_SYSTEMS, 'kepler').map((s) => s.id)).toEqual(['kepler186']);
    expect(filterStarSystems(STAR_SYSTEMS, 'cancri').map((s) => s.id)).toEqual(['cancri55']);

    // Unmatched query returns empty array cleanly
    expect(filterStarSystems(STAR_SYSTEMS, 'O5V')).toEqual([]);
  });
});

describe('Bottom-right orbital resonance approach notification engine', () => {
  it('detects approaching orbital resonance points with ratios and groups simultaneous multi-planet chains', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

    // Scan TRAPPIST-1 over 25 days to verify real resonance ratios (3:2, 4:3, 2:1) & 3+ body chains trigger
    const seenRatios = new Set<string>();
    let sawMultiBody = false;
    let sawTwoToOne = false;
    for (let day = 0; day <= 25; day += 0.25) {
      const events = evaluateResonanceApproaches(trappist, day);
      for (const ev of events) {
        seenRatios.add(ev.ratioLabel);
        expect(ev.bodies.length).toBeGreaterThanOrEqual(2);
        expect(ev.separationDeg).toBeLessThanOrEqual(14.0);
        if (ev.ratioLabel.includes('2:1')) sawTwoToOne = true;
        if (ev.isMultiBodyChain) {
          sawMultiBody = true;
          expect(ev.bodies.length).toBeGreaterThanOrEqual(3);
        }
      }
    }
    expect(seenRatios.size).toBeGreaterThan(0);
    expect([...seenRatios].some((r) => r.includes('3:2') || r.includes('4:3'))).toBe(true);
    expect(sawTwoToOne).toBe(true);
    expect(sawMultiBody).toBe(true);

    // Scan Solar System over a Jupiter–Saturn synodic cycle (~20 years) to verify 5:2 / 8:5 resonances trigger
    let sawSolarResonance = false;
    for (let day = 0; day <= 7500; day += 25) {
      const events = evaluateResonanceApproaches(solar, day, { prevSimDays: day - 25 });
      if (events.some((ev) => ev.ratioLabel === '5:2' || ev.ratioLabel === '8:5' || ev.ratioLabel === '2:1')) {
        sawSolarResonance = true;
        break;
      }
    }
    expect(sawSolarResonance).toBe(true);
  });

  it('enforces exit hysteresis and per-resonance cooldown so notifications remain brief and non-intrusive', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    let sampleEvents = evaluateResonanceApproaches(trappist, 0);
    for (let day = 0; day <= 15 && sampleEvents.length === 0; day += 0.2) {
      sampleEvents = evaluateResonanceApproaches(trappist, day);
    }
    expect(sampleEvents.length).toBeGreaterThan(0);

    const tracker = createResonanceNotificationTracker();
    const firstBatch = selectNewResonanceNotifications(sampleEvents, tracker, 1000, {
      cooldownMs: 10_000,
    });
    expect(firstBatch.length).toBeGreaterThan(0);

    // Still inside the same approach window -> must NOT re-emit
    const duplicateBatch = selectNewResonanceNotifications(sampleEvents, tracker, 2000, {
      cooldownMs: 10_000,
    });
    expect(duplicateBatch).toEqual([]);

    // Exits window then re-enters before cooldown expires -> suppressed by cooldown
    selectNewResonanceNotifications([], tracker, 3000, { cooldownMs: 10_000 });
    const cooledDownBatch = selectNewResonanceNotifications(sampleEvents, tracker, 5000, {
      cooldownMs: 10_000,
    });
    expect(cooledDownBatch).toEqual([]);

    // Exits window and re-enters after cooldown expires -> triggers again cleanly
    selectNewResonanceNotifications([], tracker, 11500, { cooldownMs: 10_000 });
    const rearmedBatch = selectNewResonanceNotifications(sampleEvents, tracker, 12000, {
      cooldownMs: 10_000,
    });
    expect(rearmedBatch.length).toBe(firstBatch.length);
  });
});

describe('3D Constellation lines and named star labels overlay', () => {
  it('provides 12 ecliptic zodiac and 14 major full-sky constellations with unit-normalized 3D anchors', () => {
    expect(ZODIAC_CONSTELLATION_LABELS.length).toBe(26);
    expect(
      ZODIAC_CONSTELLATION_LABELS.filter((c) => c.region === 'ecliptic').length
    ).toBe(12);
    expect(CONSTELLATION_NAMED_STARS.length).toBeGreaterThanOrEqual(40);

    const starNames = new Set(CONSTELLATION_NAMED_STARS.map((s) => s.name));
    expect(starNames.has('Aldebaran')).toBe(true);
    expect(starNames.has('Regulus')).toBe(true);
    expect(starNames.has('Spica')).toBe(true);
    expect(starNames.has('Antares')).toBe(true);
    expect(starNames.has('Castor')).toBe(true);
    expect(starNames.has('Pollux')).toBe(true);
    expect(starNames.has('Hamal')).toBe(true);
    expect(starNames.has('Polaris')).toBe(true);
    expect(starNames.has('Sirius')).toBe(true);
    expect(starNames.has('Betelgeuse')).toBe(true);
    expect(starNames.has('Vega')).toBe(true);
    expect(starNames.has('Acrux')).toBe(true);

    const overlay = buildZodiacConstellationsOverlay();
    expect(overlay.labels.length).toBe(26);
    expect(overlay.starLabels.length).toBe(CONSTELLATION_NAMED_STARS.length);
    for (const s of overlay.starLabels) {
      expect(s.dir.length()).toBeCloseTo(1.0, 5);
    }
    overlay.dispose();
  });
});

describe('Three.js Lighting Environment presets (High Contrast, Soft Diffuse, Realistic Twilight)', () => {
  it('exposes all three presets with valid Kelvin color temperatures and distinct ambient/directional lighting balance', () => {
    expect(LIGHTING_ENVIRONMENT_PRESETS.map((p) => p.id)).toEqual([
      'high-contrast',
      'soft-diffuse',
      'realistic-twilight',
    ]);
    expect(LIGHTING_ENVIRONMENT_PRESETS.map((p) => p.label)).toEqual([
      'High Contrast',
      'Soft Diffuse',
      'Realistic Twilight',
    ]);
    expect(getLightingEnvironmentPreset(DEFAULT_LIGHTING_ENVIRONMENT).id).toBe(
      'realistic-twilight'
    );

    // Cycling loops cleanly across all three presets
    expect(getNextLightingEnvironmentPreset('high-contrast')).toBe('soft-diffuse');
    expect(getNextLightingEnvironmentPreset('soft-diffuse')).toBe('realistic-twilight');
    expect(getNextLightingEnvironmentPreset('realistic-twilight')).toBe('high-contrast');

    // Kelvin blackbody conversion produces warm amber at 3400K and cool blue-white at 10000K
    const warmHex = kelvinToHexColor(3400);
    const coolHex = kelvinToHexColor(10000);
    expect(warmHex).toMatch(/^#[0-9a-f]{6}$/);
    expect(coolHex).toMatch(/^#[0-9a-f]{6}$/);
    const warmR = parseInt(warmHex.slice(1, 3), 16);
    const warmB = parseInt(warmHex.slice(5, 7), 16);
    const coolR = parseInt(coolHex.slice(1, 3), 16);
    const coolB = parseInt(coolHex.slice(5, 7), 16);
    expect(warmR).toBeGreaterThan(warmB + 60);
    expect(coolB).toBeGreaterThan(coolR + 30);

    // Resolve targets for all three presets with ambient enabled
    const highContrast = resolveLightingRigTargets('high-contrast', true, 1.0, 3.6);
    const softDiffuse = resolveLightingRigTargets('soft-diffuse', true, 1.0, 3.6);
    const twilight = resolveLightingRigTargets('realistic-twilight', true, 1.0, 3.6);

    // High Contrast: lowest ambient fill, strongest directional & star key
    expect(highContrast.ambientIntensity).toBeLessThan(twilight.ambientIntensity);
    expect(twilight.ambientIntensity).toBeLessThan(softDiffuse.ambientIntensity);
    expect(highContrast.directionalIntensity).toBeGreaterThan(twilight.directionalIntensity);
    expect(twilight.directionalIntensity).toBeGreaterThan(softDiffuse.directionalIntensity);
    expect(highContrast.starPointIntensity).toBeGreaterThan(softDiffuse.starPointIntensity);

    // Realistic Twilight: warm low-angle directional ray paired with cooler ambient scatter
    const twilightPreset = getLightingEnvironmentPreset('realistic-twilight');
    expect(twilightPreset.directionalTempK).toBeLessThan(4000);
    expect(twilightPreset.ambientTempK).toBeGreaterThan(9000);
    expect(twilight.directionalPosition[1]).toBeLessThan(highContrast.directionalPosition[1]);

    // Disabling Ambient Starlight reduces ambient, hemisphere, and IBL intensities cleanly
    const twilightMuted = resolveLightingRigTargets('realistic-twilight', false, 1.0, 3.6);
    expect(twilightMuted.ambientIntensity).toBeLessThan(twilight.ambientIntensity);
    expect(twilightMuted.hemiIntensity).toBeLessThan(twilight.hemiIntensity);
    expect(twilightMuted.environmentIntensity).toBeLessThan(twilight.environmentIntensity);
    expect(twilightMuted.directionalIntensity).toBeCloseTo(twilight.directionalIntensity, 6);
  });
});

describe('Orbital Period Histogram & harmonic relationship analysis', () => {
  it('sorts system bodies by orbital period, detects TRAPPIST-1 harmonic chains, and resolves satellite Laplace resonances', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;

    // TRAPPIST-1 planet histogram should be strictly ascending by orbital period
    const t1Data = buildPeriodHistogramData(trappist, 'planets', 'trappist-d');
    expect(t1Data.entries.length).toBe(7);
    expect(t1Data.hasMoons).toBe(false);
    expect(t1Data.referenceEntry?.id).toBe('trappist-d');
    for (let i = 1; i < t1Data.entries.length; i++) {
      expect(t1Data.entries[i].periodDays).toBeGreaterThan(t1Data.entries[i - 1].periodDays);
    }

    // TRAPPIST-1 displays rich low-order harmonic links (3:2, 4:3, 5:3, 8:5)
    const t1Ratios = new Set(t1Data.harmonicLinks.map((l) => l.ratioLabel));
    expect(t1Ratios.has('3:2')).toBe(true);
    expect(t1Ratios.has('4:3')).toBe(true);
    for (const link of t1Data.harmonicLinks) {
      expect(link.innerIndex).toBeLessThan(link.outerIndex);
      expect(link.lane).toBeGreaterThanOrEqual(0);
    }

    // Solar System with moons includes positive periods for retrograde Triton and detects Io-Europa 2:1 lock
    const solarAll = buildPeriodHistogramData(solar, 'all-bodies', 'jupiter:io');
    expect(solarAll.hasMoons).toBe(true);
    expect(solarAll.entries.length).toBeGreaterThan(solar.planets.length);
    const tritonEntry = solarAll.entries.find((e) => e.moonId === 'triton');
    expect(tritonEntry).toBeDefined();
    expect(tritonEntry!.periodDays).toBeGreaterThan(0);
    expect(tritonEntry!.isRetrograde).toBe(true);
    expect(
      solarAll.harmonicLinks.some(
        (l) => l.kind === 'moon-pair' && l.ratioLabel === '2:1' && l.innerName === 'Io'
      )
    ).toBe(true);

    // Harmonic reference lines relative to reference body stay strictly within the visible domain
    const refLines = computeHarmonicReferenceLines(4.049, 0.8, 25);
    expect(refLines.some((l) => l.isReference && l.multiplier === 1)).toBe(true);
    expect(refLines.some((l) => l.id === '3:2')).toBe(true);
    expect(refLines.some((l) => l.id === '2:1')).toBe(true);
    for (const line of refLines) {
      expect(line.periodDays).toBeGreaterThan(0.8);
      expect(line.periodDays).toBeLessThan(25);
    }

    // Compact formatting & harmonic matcher sanity
    expect(formatPeriodCompact(365.256)).toBe('365 d');
    expect(formatPeriodCompact(4332.59)).toContain('yr');
    expect(matchNearestHarmonicRatio(1.505)?.ratioLabel).toBe('3:2');
    expect(matchNearestHarmonicRatio(2.01)?.ratioLabel).toBe('2:1');
  });
});

describe('Ideal circular orbit (e = 0) vs. Keplerian elliptical orbit eccentricity overlay', () => {
  it('generates exact constant-radius circular vertices in the inclined orbital plane and accurate apsidal deviation vectors', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const mercury = solar.planets.find((p) => p.id === 'mercury')!;
    const pts = buildIdealCircularOrbitPoints(mercury, 160);
    expect(pts.length).toBe((160 + 1) * 3);

    // Every point on the ideal circular reference orbit has exact radius = orbitRadiusScene
    for (let i = 0; i <= 160; i++) {
      const r = Math.hypot(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
      expect(r).toBeCloseTo(mercury.orbitRadiusScene, 4);
    }
    // Closed loop: start point matches end point
    expect(pts[0]).toBeCloseTo(pts[160 * 3], 4);
    expect(pts[1]).toBeCloseTo(pts[160 * 3 + 1], 4);
    expect(pts[2]).toBeCloseTo(pts[160 * 3 + 2], 4);

    // Apsidal metrics: Mercury perihelion < a < aphelion, with exact radial offset r * eVisual
    const metrics = computeApsidalDeviationMetrics(mercury);
    expect(metrics.eccentricityTier).toBe('highly-eccentric');
    expect(metrics.perihelionAU).toBeCloseTo(
      mercury.semiMajorAxisAU * (1 - mercury.eccentricity),
      5
    );
    expect(metrics.aphelionAU).toBeCloseTo(
      mercury.semiMajorAxisAU * (1 + mercury.eccentricity),
      5
    );
    const rPeriEllipse = Math.hypot(...metrics.perihelionEllipse);
    const rPeriCircle = Math.hypot(...metrics.perihelionCircle);
    const rAphEllipse = Math.hypot(...metrics.aphelionEllipse);
    const rAphCircle = Math.hypot(...metrics.aphelionCircle);
    expect(rPeriCircle).toBeCloseTo(mercury.orbitRadiusScene, 4);
    expect(rAphCircle).toBeCloseTo(mercury.orbitRadiusScene, 4);
    expect(rPeriCircle - rPeriEllipse).toBeCloseTo(
      mercury.orbitRadiusScene * metrics.eVisual,
      4
    );
    expect(rAphEllipse - rAphCircle).toBeCloseTo(
      mercury.orbitRadiusScene * metrics.eVisual,
      4
    );
    expect(formatEccentricityAU(metrics.perihelionAU)).toContain('AU');

    // Highlight picker returns focused planet or highest-eccentricity planet by default
    expect(pickHighlightEccentricPlanet(solar, null)?.id).toBe('mercury');
    expect(pickHighlightEccentricPlanet(solar, 'mars')?.id).toBe('mars');

    // Three.js overlay constructs dashed lines and handles focus transitions cleanly
    const overlay = buildCircularOrbitOverlay(solar);
    expect(overlay.root.children.length).toBeGreaterThanOrEqual(solar.planets.length);
    expect(() => overlay.updateFocus('mercury')).not.toThrow();
    expect(() => overlay.updateFocus(null)).not.toThrow();
  });
});

describe('Interactive orbit-path longitudinal phasing & inverse Keplerian projection', () => {
  it('computes unit-length orbital plane normals orthogonal to inclined orbits and round-trips Keplerian mean anomaly', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const mercury = solar.planets.find((p) => p.id === 'mercury')!;
    const mars = solar.planets.find((p) => p.id === 'mars')!;

    for (const body of [mercury, mars]) {
      const normal = getOrbitalPlaneNormal(body);
      expect(Math.hypot(normal.x, normal.y, normal.z)).toBeCloseTo(1.0, 6);

      // Every sampled point on the inclined elliptical orbit lies strictly in the normal plane
      const testDays = [0, 17.5, 44.2, 81.9, 133.7, 320.4];
      for (const day of testDays) {
        const kState = computeKeplerianState(body, day, solar.starMassSolar);
        const dot = kState.x * normal.x + kState.y * normal.y + kState.z * normal.z;
        expect(Math.abs(dot)).toBeLessThan(1e-4);

        // Inverse Keplerian projection recovers the exact mean anomaly M0 + (2π/P)*day (mod 2π)
        const recoveredM = worldPointToOrbitMeanAnomalyRad(body, kState.x, kState.y, kState.z);
        const expectedM =
          ((((body.meanAnomalyEpochDeg * Math.PI) / 180 +
            (day / body.orbitalPeriodDays) * Math.PI * 2) %
            (Math.PI * 2)) +
            Math.PI * 2) %
          (Math.PI * 2);
        const angularDiff = Math.abs(
          normalizeSignedDegrees(((recoveredM - expectedM) * 180) / Math.PI)
        );
        expect(angularDiff).toBeLessThan(0.15);
      }

      // evalOrbitPointAtTrueAnomaly stays on the inclined orbital plane for all true anomalies
      const pt = { x: 0, y: 0, z: 0 };
      for (let deg = 0; deg < 360; deg += 45) {
        evalOrbitPointAtTrueAnomaly(body, (deg * Math.PI) / 180, pt);
        const dot = pt.x * normal.x + pt.y * normal.y + pt.z * normal.z;
        expect(Math.abs(dot)).toBeLessThan(1e-4);
      }
    }
  });

  it('applies grab-anchored incremental phase dragging, magnetic zero snap, and exact epoch day shifts', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solar.planets.find((p) => p.id === 'earth')!;

    expect(normalizePositiveDegrees(-30)).toBeCloseTo(330, 6);
    expect(normalizeSignedDegrees(270)).toBeCloseTo(-90, 6);
    expect(formatSignedPhaseDeg(0.02)).toBe('0.0°');
    expect(formatSignedPhaseDeg(45.25)).toBe('+45.3°');
    expect(formatSignedPhaseDeg(-12.4)).toBe('−12.4°');

    // Grab-anchored delta wraps cleanly across the ±180° seam
    const wrapped = computeDraggedPhaseOffsetDeg({
      basePhaseOffsetDeg: 170,
      dragStartMeanAnomalyRad: (350 * Math.PI) / 180,
      dragCurrentMeanAnomalyRad: (20 * Math.PI) / 180,
    });
    expect(wrapped).toBeCloseTo(-160, 4);

    // Magnetic zero snap returns exact 0° within ±0.4°
    const snapped = computeDraggedPhaseOffsetDeg({
      basePhaseOffsetDeg: 15,
      dragStartMeanAnomalyRad: (100 * Math.PI) / 180,
      dragCurrentMeanAnomalyRad: (85.2 * Math.PI) / 180,
    });
    expect(snapped).toBe(0);

    // Phase-offset day conversion shifts Earth by a quarter orbit (90°) cleanly
    const quarterDays = phaseOffsetDegToDays(earth.orbitalPeriodDays, 90);
    expect(quarterDays).toBeCloseTo(earth.orbitalPeriodDays / 4, 6);
    const baseState = computeKeplerianState(earth, 10, solar.starMassSolar);
    const shiftedState = computeKeplerianState(earth, 10 + quarterDays, solar.starMassSolar);
    const baseM = worldPointToOrbitMeanAnomalyRad(earth, baseState.x, baseState.y, baseState.z);
    const shiftedM = worldPointToOrbitMeanAnomalyRad(
      earth,
      shiftedState.x,
      shiftedState.y,
      shiftedState.z
    );
    const deltaDeg = normalizeSignedDegrees(((shiftedM - baseM) * 180) / Math.PI);
    expect(deltaDeg).toBeCloseTo(90, 1);
  });
});

describe('Post-processing bloom & luminosity-class camera-angle dynamic lens flares', () => {
  it('parses Morgan–Keenan / Yerkes luminosity classes accurately across supergiants, giants, subgiants, main sequence, and compact dwarfs', () => {
    expect(parseYerkesLuminosityClass('B8Ia', 120000)).toBe('Ia');
    expect(parseYerkesLuminosityClass('M1-2Ia-ab', 90000)).toBe('Ia');
    expect(parseYerkesLuminosityClass('O9Ib', 45000)).toBe('Ib');
    expect(parseYerkesLuminosityClass('G2II', 850)).toBe('II');
    expect(parseYerkesLuminosityClass('K5III', 439)).toBe('III');
    expect(parseYerkesLuminosityClass('B1III-IV', 20500)).toBe('III');
    expect(parseYerkesLuminosityClass('G8III + G0III', 156)).toBe('III');
    expect(parseYerkesLuminosityClass('B8IVn', 316)).toBe('IV');
    expect(parseYerkesLuminosityClass('F5IV-V', 6.93)).toBe('IV');
    expect(parseYerkesLuminosityClass('G2V Yellow Dwarf', 1.0)).toBe('V');
    expect(parseYerkesLuminosityClass('M8V Ultra-Cool Dwarf', 0.000553)).toBe('V');
    expect(parseYerkesLuminosityClass('sdM2', 0.01)).toBe('VI');
    expect(parseYerkesLuminosityClass('DA2', 0.026)).toBe('VII');

    // Optical bloom & flare profiles scale monotonically from White Dwarf -> M8V -> Sol G2V -> Giant III -> Supergiant Ia
    const supergiant = computeLuminosityClassOpticalProfile('B8Ia', 120000);
    const giant = computeLuminosityClassOpticalProfile('K5III', 439);
    const subgiant = computeLuminosityClassOpticalProfile('F5IV-V', 6.93);
    const sol = computeLuminosityClassOpticalProfile('G2V Yellow Dwarf', 1.0);
    const trappist = computeLuminosityClassOpticalProfile('M8V Ultra-Cool Dwarf', 0.000553);
    const whiteDwarf = computeLuminosityClassOpticalProfile('DA2', 0.026);

    expect(supergiant.flareIntensityGain).toBeGreaterThan(giant.flareIntensityGain);
    expect(giant.flareIntensityGain).toBeGreaterThan(subgiant.flareIntensityGain);
    expect(subgiant.flareIntensityGain).toBeGreaterThan(sol.flareIntensityGain);
    expect(sol.flareIntensityGain).toBeGreaterThan(trappist.flareIntensityGain);
    expect(sol.bloomStrengthMult).toBeGreaterThan(whiteDwarf.bloomStrengthMult);
    expect(supergiant.bloomRadius).toBeGreaterThan(sol.bloomRadius);
    expect(supergiant.bloomThreshold).toBeLessThan(sol.bloomThreshold);
    expect(giant.diffractionSpikeGain).toBeGreaterThan(trappist.diffractionSpikeGain);
  });

  it('modulates bloom and lens flare response dynamically by camera alignment, off-axis angle, apparent scale, and eclipse occlusion', () => {
    const giantOptics = computeLuminosityClassOpticalProfile('B1III-IV', 20500);
    const dwarfOptics = computeLuminosityClassOpticalProfile('M8V', 0.000553);

    // Direct camera alignment produces stronger bloom & flare intensity than oblique angle
    const directView = computeCameraAngleFlareResponse({
      alignment: 0.98,
      ndcX: 0.05,
      ndcY: 0.02,
      inFront: true,
      angularRadiusRad: 0.14,
      elevationAbs: 0.1,
      occlusionFactor: 1.0,
      opticalProfile: giantOptics,
      starGlowIntensity: 1.0,
      sunIntensity: 1.0,
    });
    const obliqueView = computeCameraAngleFlareResponse({
      alignment: 0.25,
      ndcX: 0.62,
      ndcY: 0.15,
      inFront: true,
      angularRadiusRad: 0.14,
      elevationAbs: 0.1,
      occlusionFactor: 1.0,
      opticalProfile: giantOptics,
      starGlowIntensity: 1.0,
      sunIntensity: 1.0,
    });
    expect(directView.bloomStrength).toBeGreaterThan(obliqueView.bloomStrength);
    expect(directView.flareBrightness).toBeGreaterThan(obliqueView.flareBrightness);
    // Off-axis camera angle activates internal optical lens ghosts significantly more than dead-center
    expect(obliqueView.ghostWeight).toBeGreaterThan(directView.ghostWeight * 2);

    // Closer apparent angular scale amplifies flare scale & bloom radius for sense of scale
    const closeView = computeCameraAngleFlareResponse({
      alignment: 0.95,
      ndcX: 0.15,
      ndcY: 0.05,
      inFront: true,
      angularRadiusRad: 0.32,
      elevationAbs: 0.1,
      occlusionFactor: 1.0,
      opticalProfile: giantOptics,
      starGlowIntensity: 1.0,
      sunIntensity: 1.0,
    });
    const farView = computeCameraAngleFlareResponse({
      alignment: 0.95,
      ndcX: 0.15,
      ndcY: 0.05,
      inFront: true,
      angularRadiusRad: 0.03,
      elevationAbs: 0.1,
      occlusionFactor: 1.0,
      opticalProfile: giantOptics,
      starGlowIntensity: 1.0,
      sunIntensity: 1.0,
    });
    expect(closeView.flareScale).toBeGreaterThan(farView.flareScale);
    expect(closeView.bloomRadius).toBeGreaterThan(farView.bloomRadius);

    // Giant luminosity class outshines ultra-cool M8V dwarf under identical camera framing
    const dwarfSameView = computeCameraAngleFlareResponse({
      alignment: 0.95,
      ndcX: 0.15,
      ndcY: 0.05,
      inFront: true,
      angularRadiusRad: 0.14,
      elevationAbs: 0.1,
      occlusionFactor: 1.0,
      opticalProfile: dwarfOptics,
      starGlowIntensity: 1.0,
      sunIntensity: 1.0,
    });
    expect(directView.flareBrightness).toBeGreaterThan(dwarfSameView.flareBrightness);

    // Full planetary eclipse suppresses flare cleanly
    const eclipsed = computeCameraAngleFlareResponse({
      alignment: 0.98,
      ndcX: 0.0,
      ndcY: 0.0,
      inFront: true,
      angularRadiusRad: 0.14,
      elevationAbs: 0.1,
      occlusionFactor: 0.0,
      opticalProfile: giantOptics,
      starGlowIntensity: 1.0,
      sunIntensity: 1.0,
    });
    expect(eclipsed.flareBrightness).toBe(0);

    // Multi-star post-processing ShaderPass initializes 8 emitter slots and updates cleanly
    const flarePass = buildStellarLensFlarePass();
    expect(MAX_FLARE_STARS).toBe(8);
    expect(() =>
      flarePass.update({
        enabled: true,
        aspect: 16 / 9,
        texelWidth: 1 / 1280,
        texelHeight: 1 / 720,
        timeSec: 1.25,
        hdrConvolutionGain: 0.85,
        hdrStreakThreshold: 0.82,
        emitters: [
          {
            uvX: 0.5,
            uvY: 0.5,
            brightness: directView.flareBrightness,
            flareScale: directView.flareScale,
            diffractionWeight: directView.diffractionWeight,
            anamorphicWeight: directView.anamorphicWeight,
            ghostWeight: directView.ghostWeight,
            chromaticDispersion: directView.chromaticDispersion,
            angleRoll: 0.4,
            alignment: 0.98,
            eclipticFactor: directView.eclipticFactor,
            isPrimary: 1.0,
            coreHex: '#fff5d6',
            flareHex: '#fbbf24',
          },
        ],
        emitterCount: 1,
      })
    ).not.toThrow();
    expect(flarePass.pass.uniforms.uStarCount.value).toBe(1);
    flarePass.dispose();
  });
});

describe('Live Exoplanet Transit Photometry & Multi-Planet Light Curve', () => {
  it('locates exact mid-transit epochs and computes physical limb-darkened flux drops', () => {
    const hd189733 = STAR_SYSTEMS.find((s) => s.id === 'hd189733')!;
    const hdPlanet = hd189733.planets[0];
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trappistB = trappist.planets[0];
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;

    for (const [sys, planet] of [
      [hd189733, hdPlanet],
      [trappist, trappistB],
      [solarSystem, earth],
    ] as const) {
      const midTransit = findNextTransitEpoch(sys, planet, 0);
      expect(midTransit).toBeGreaterThanOrEqual(0);
      expect(midTransit).toBeLessThanOrEqual(planet.orbitalPeriodDays * 1.1);

      const atMid = evaluatePlanetTransitAtEpoch(planet, sys.star, sys.starMassSolar, midTransit);
      expect(atMid.isTransiting).toBe(true);
      expect(atMid.fluxDrop).toBeGreaterThan(0);
      expect(atMid.flux).toBeLessThan(1);
      expect(atMid.flux).toBeCloseTo(1 - atMid.fluxDrop, 8);
    }

    // HD 189733 b produces a canonical ~2.4%-3.0% Hot Jupiter transit dip at mid-transit
    const hdMid = findNextTransitEpoch(hd189733, hdPlanet, 0);
    const hdSnapAtMid = evaluateSystemPhotometryAtEpoch(hd189733, hdMid);
    expect(hdSnapAtMid.activeTransits.length).toBe(1);
    expect(hdSnapAtMid.totalDropFraction).toBeGreaterThan(0.02);
    expect(hdSnapAtMid.totalDropFraction).toBeLessThan(0.035);
    expect(hdSnapAtMid.combinedFlux).toBeCloseTo(1 - hdSnapAtMid.totalDropFraction, 8);

    // Half an orbit later the planet is behind the star with baseline flux = 1.0
    const hdSnapOff = evaluateSystemPhotometryAtEpoch(
      hd189733,
      hdMid + hdPlanet.orbitalPeriodDays * 0.5
    );
    expect(hdSnapOff.activeTransits.length).toBe(0);
    expect(hdSnapOff.combinedFlux).toBe(1);

    // Planet isolation filter excludes disabled planets cleanly
    const filteredSnap = evaluateSystemPhotometryAtEpoch(hd189733, hdMid, new Set());
    expect(filteredSnap.combinedFlux).toBe(1);
    expect(filteredSnap.activeTransits.length).toBe(0);

    expect(formatTransitDepthPpm(0.0241)).toBe('24,100 ppm');
    expect(formatTransitDepthPpm(0.000084)).toBe('84 ppm');
  });

  it('builds non-aliased adaptive multi-planet light-curve windows with ordered samples and synthetic scatter', () => {
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trappistSpan = getDefaultPhotometryWindowDays(trappist);
    const solarSpan = getDefaultPhotometryWindowDays(solarSystem);

    expect(trappistSpan).toBeGreaterThan(1);
    expect(trappistSpan).toBeLessThan(15);
    expect(solarSpan).toBeGreaterThan(100);

    const window = computeSystemLightCurveWindow(trappist, 0, trappistSpan, null, 140);

    expect(window.samples.length).toBeGreaterThan(140);
    expect(window.events.length).toBeGreaterThanOrEqual(2);
    expect(window.minFlux).toBeLessThan(0.996);
    expect(window.maxDropFraction).toBeGreaterThan(0.004);

    // Samples must be strictly non-decreasing in time with finite clean & noisy flux
    for (let i = 1; i < window.samples.length; i++) {
      expect(window.samples[i].simDays).toBeGreaterThanOrEqual(window.samples[i - 1].simDays);
      expect(Number.isFinite(window.samples[i].flux)).toBe(true);
      expect(Number.isFinite(window.samples[i].noisyFlux)).toBe(true);
      expect(Math.abs(window.samples[i].noisyFlux - window.samples[i].flux)).toBeLessThan(0.01);
    }

    // Every detected transit event should lie within the window and have positive depth
    for (const ev of window.events) {
      expect(ev.simDays).toBeGreaterThanOrEqual(window.startSimDays - 0.5);
      expect(ev.simDays).toBeLessThanOrEqual(window.endSimDays + 0.5);
      expect(ev.depthFraction).toBeGreaterThan(0);
    }
  });
});

describe('Lagrange Point Path CR3BP mission trajectory & stability regions', () => {
  it('solves exact CR3BP L1–L5 equilibria, Jacobi ordering, and Routh L4/L5 stability criterion', () => {
    const muSunEarth = 1 / (332_946.0487 + 1);
    const pts = solveCr3bpLagrangePoints(muSunEarth);

    // Sun–Earth L1/L2 lie ~0.010 AU sunward / anti-sunward from Earth (x = 1)
    expect(1 - pts.l1.x).toBeCloseTo(0.00997, 4);
    expect(pts.l2.x - 1).toBeCloseTo(0.01004, 4);
    expect(pts.l3.x).toBeCloseTo(-1.0, 4);
    expect(pts.l4.x).toBeCloseTo(0.5, 6);
    expect(pts.l4.z).toBeCloseTo(Math.sqrt(3) * 0.5, 6);
    expect(pts.l5.z).toBeCloseTo(-Math.sqrt(3) * 0.5, 6);

    // Strict CR3BP Jacobi constant hierarchy: C(L1) > C(L2) > C(L3) > C(L4/L5)
    expect(pts.jacobi.l1).toBeGreaterThan(pts.jacobi.l2);
    expect(pts.jacobi.l2).toBeGreaterThan(pts.jacobi.l3);
    expect(pts.jacobi.l3).toBeGreaterThan(pts.jacobi.l45);
    expect(pts.isL4L5Stable).toBe(true);

    // Routh stability limit switches to unstable above mu_crit ≈ 0.03852
    expect(ROUTH_CRITICAL_MASS_RATIO).toBeCloseTo(0.0385209, 6);
    expect(solveCr3bpLagrangePoints(0.05).isL4L5Stable).toBe(false);

    // Potential at L1 is a true radial stationary point (dOmega/dx ≈ 0)
    const eps = 1e-6;
    const dOmega =
      (computeCr3bpEffectivePotential(pts.baryX.l1 + eps, 0, muSunEarth) -
        computeCr3bpEffectivePotential(pts.baryX.l1 - eps, 0, muSunEarth)) /
      (2 * eps);
    expect(Math.abs(dOmega)).toBeLessThan(1e-5);
  });

  it('generates RK4 invariant manifolds, 3D Halo orbits, Tadpole wells, Horseshoe corridor, and updates Three.js overlay cleanly', () => {
    const geom = computeLagrangePathGeometry(0.014);

    expect(geom.stableManifolds.length).toBe(4);
    expect(geom.unstableManifolds.length).toBe(4);
    expect(geom.haloOrbits.length).toBe(2);
    expect(geom.tadpolePaths.length).toBe(4);
    expect(geom.stableRegions.length).toBe(3); // L4 basin, L5 basin, Horseshoe zone
    expect(geom.unstableZones.length).toBe(3); // L1, L2, L3 saddle zones
    expect(geom.horseshoePath.points.length).toBeGreaterThan(40);

    // 3D Halo orbits exhibit genuine out-of-plane vertical amplitude (y != 0)
    for (const halo of geom.haloOrbits) {
      const maxAbsY = halo.points.reduce((m, p) => Math.max(m, Math.abs(p.y)), 0);
      expect(maxAbsY).toBeGreaterThan(0.02);
    }

    // Physical mission telemetry matches real Sun–Earth L1/L2 (~1.49M–1.50M km)
    const earth = pickLagrangePathTargetPlanet(solarSystem, null)!;
    expect(earth.id).toBe('earth');
    const telemetry = computeLagrangePathTelemetry(solarSystem, earth);
    expect(telemetry.l1DistanceKm).toBeGreaterThan(1.4e6);
    expect(telemetry.l1DistanceKm).toBeLessThan(1.55e6);
    expect(telemetry.isL4L5Stable).toBe(true);
    expect(formatLagrangeDistanceKm(telemetry.l1DistanceKm)).toMatch(/M km$/);
    expect(formatMassRatioScientific(telemetry.muPhys)).toMatch(/×10⁻/);

    // Three.js overlay builds, updates across filter modes, and disposes cleanly
    const overlay = buildLagrangePathOverlay();
    expect(() =>
      overlay.update({
        configKey: 'solar:earth',
        muPhys: telemetry.muPhys,
        visualHillRatio: 0.17,
        planetPos: { x: 21, y: 0, z: 0 },
        planetAheadPos: { x: 20.99, y: 0, z: 0.4 },
        filterMode: 'all',
        elapsedSec: 1.5,
      })
    ).not.toThrow();
    expect(() =>
      overlay.update({
        configKey: 'solar:earth',
        muPhys: telemetry.muPhys,
        visualHillRatio: 0.17,
        planetPos: { x: 21, y: 0, z: 0 },
        planetAheadPos: { x: 20.99, y: 0, z: 0.4 },
        filterMode: 'manifolds',
        elapsedSec: 2.0,
        reducedMotion: true,
      })
    ).not.toThrow();
    expect(() => overlay.dispose()).not.toThrow();
  });

  it('computes subtle staggered pulsing envelopes for L1–L5 markers with reduced-motion fallback', () => {
    const p0 = computeLagrangeMarkerPulse(0.2, 0, 'saddle', false);
    const p1 = computeLagrangeMarkerPulse(1.3, 0, 'saddle', false);
    const pL4 = computeLagrangeMarkerPulse(0.2, 3, 'stable', false);
    const reducedA = computeLagrangeMarkerPulse(0.2, 0, 'saddle', true);
    const reducedB = computeLagrangeMarkerPulse(1.9, 3, 'stable', true);

    // Bounded, calm subtle pulsation ranges
    for (const s of [p0, p1, pL4]) {
      expect(s.coreScale).toBeGreaterThanOrEqual(0.93);
      expect(s.coreScale).toBeLessThanOrEqual(1.2);
      expect(s.reticleScale).toBeGreaterThanOrEqual(0.95);
      expect(s.reticleScale).toBeLessThanOrEqual(1.12);
      expect(s.reticleOpacity).toBeGreaterThanOrEqual(0.7);
      expect(s.reticleOpacity).toBeLessThanOrEqual(1.0);
      expect(s.echoScale).toBeGreaterThanOrEqual(1.0);
      expect(s.echoScale).toBeLessThanOrEqual(2.3);
      expect(s.echoOpacity).toBeGreaterThanOrEqual(0);
      expect(s.echoOpacity).toBeLessThanOrEqual(0.45);
    }

    // Smooth variation over time and organic phase stagger between points
    expect(Math.abs(p0.coreScale - p1.coreScale)).toBeGreaterThan(0.02);
    expect(Math.abs(p0.reticleOpacity - pL4.reticleOpacity)).toBeGreaterThan(0.005);

    // Reduced-motion mode holds steady, calm static values across timestamps
    expect(reducedA).toEqual(reducedB);
    expect(reducedA.reticleScale).toBe(1.0);
  });

  it('computes 3D ghost spacecraft maneuver trajectories, burn nodes, Δv/ToF telemetry, and updates overlay cleanly for L1–L5', () => {
    const muVis = 0.014;
    for (const targetId of LAGRANGE_TARGET_IDS) {
      const plan = computeGhostManeuverGeometry(muVis, targetId, 0.036, 72);
      expect(plan.targetId).toBe(targetId);
      expect(plan.points.length).toBe(73);
      expect(plan.burns.length).toBe(3);
      expect(plan.burns.map((b) => b.id)).toEqual(['departure', 'midcourse', 'insertion']);

      for (const pt of plan.points) {
        expect(Number.isFinite(pt.x)).toBe(true);
        expect(Number.isFinite(pt.y)).toBe(true);
        expect(Number.isFinite(pt.z)).toBe(true);
      }

      // Trajectory departs outside the secondary body's visual center (1, 0, 0)
      const start = plan.points[0];
      const distFromM2 = Math.hypot(start.x - 1, start.y, start.z);
      expect(distFromM2).toBeGreaterThan(0.02);

      // Trajectory terminates exactly at the planned target point
      const end = plan.points[plan.points.length - 1];
      expect(end.x).toBeCloseTo(plan.targetPoint.x, 5);
      expect(end.y).toBeCloseTo(plan.targetPoint.y, 5);
      expect(end.z).toBeCloseTo(plan.targetPoint.z, 5);
    }

    // Physical mission telemetry for Earth -> L1..L5 preserves expected energy & cruise ordering
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const tL1 = computeGhostManeuverTelemetry(solarSystem, earth, 'L1');
    const tL2 = computeGhostManeuverTelemetry(solarSystem, earth, 'L2');
    const tL3 = computeGhostManeuverTelemetry(solarSystem, earth, 'L3');
    const tL4 = computeGhostManeuverTelemetry(solarSystem, earth, 'L4');
    const tL5 = computeGhostManeuverTelemetry(solarSystem, earth, 'L5');

    // Earth -> L2 takes ~29–30 days and costs ~125 m/s post-escape
    expect(tL2.tofDays).toBeGreaterThan(25);
    expect(tL2.tofDays).toBeLessThan(35);
    expect(tL2.totalDeltaVKmS).toBeGreaterThan(0.08);
    expect(tL2.totalDeltaVKmS).toBeLessThan(0.25);

    // Opposite-side L3 > Trojan L4/L5 > collinear L1/L2 in Δv and cruise duration
    expect(tL3.totalDeltaVKmS).toBeGreaterThan(tL4.totalDeltaVKmS);
    expect(tL4.totalDeltaVKmS).toBeGreaterThan(tL2.totalDeltaVKmS);
    expect(tL5.totalDeltaVKmS).toBeGreaterThan(tL1.totalDeltaVKmS);
    expect(tL3.tofDays).toBeGreaterThan(tL4.tofDays);
    expect(tL4.tofDays).toBeGreaterThan(tL2.tofDays);

    // Compact formatters
    expect(formatManeuverDeltaV(0.128)).toBe('128 m/s');
    expect(formatManeuverDeltaV(3.28)).toBe('3.28 km/s');
    expect(formatManeuverTofDays(1.2)).toBe('28.8 h');
    expect(formatManeuverTofDays(29.6)).toBe('30 d');
    expect(formatManeuverTofDays(210)).toBe('6.9 mo');
    expect(formatManeuverTofDays(820)).toBe('2.25 yr');

    // Three.js overlay handles switching targets (L2 -> L4 -> null) and reduced motion cleanly
    const overlay = buildLagrangePathOverlay();
    const baseInput = {
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 21, y: 0, z: 0 },
      planetAheadPos: { x: 20.99, y: 0, z: 0.4 },
      filterMode: 'all' as const,
      planetVisualRadiusNorm: 0.04,
    };

    expect(() =>
      overlay.update({ ...baseInput, elapsedSec: 1.2, selectedTargetId: 'L2', reducedMotion: false })
    ).not.toThrow();
    expect(() =>
      overlay.update({ ...baseInput, elapsedSec: 2.4, selectedTargetId: 'L4', reducedMotion: false })
    ).not.toThrow();
    expect(() =>
      overlay.update({ ...baseInput, elapsedSec: 3.1, selectedTargetId: 'L3', reducedMotion: true })
    ).not.toThrow();
    expect(() =>
      overlay.update({ ...baseInput, elapsedSec: 3.8, selectedTargetId: null, reducedMotion: false })
    ).not.toThrow();
    expect(() => overlay.dispose()).not.toThrow();
  });

  it('computes accurate hover tooltip stability type, distance from primary body, and exposes world marker snapshots', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;

    const l1 = computeLagrangePointTooltipData(solarSystem, earth, 'L1', 1.0);
    const l2 = computeLagrangePointTooltipData(solarSystem, earth, 'L2', 1.0);
    const l3 = computeLagrangePointTooltipData(solarSystem, earth, 'L3', 1.0);
    const l4 = computeLagrangePointTooltipData(solarSystem, earth, 'L4', 1.0);
    const l5 = computeLagrangePointTooltipData(solarSystem, earth, 'L5', 1.0);

    // Collinear L1–L3 are Unstable; Trojan L4/L5 are Stable for Sun–Earth
    expect(l1.stabilityType).toBe('Unstable');
    expect(l2.stabilityType).toBe('Unstable');
    expect(l3.stabilityType).toBe('Unstable');
    expect(l4.stabilityType).toBe('Stable');
    expect(l5.stabilityType).toBe('Stable');

    // Distance from primary (Sun): L1 < 1.00 AU < L2, while L3/L4/L5 sit at ~1.00 AU
    expect(l1.distanceFromPrimaryAU).toBeCloseTo(0.99, 3);
    expect(l2.distanceFromPrimaryAU).toBeCloseTo(1.01, 3);
    expect(l3.distanceFromPrimaryAU).toBeCloseTo(1.0, 4);
    expect(l4.distanceFromPrimaryAU).toBeCloseTo(1.0, 6);
    expect(l5.distanceFromPrimaryAU).toBeCloseTo(1.0, 6);
    expect(l1.distanceFromPrimaryKm).toBeLessThan(l4.distanceFromPrimaryKm);
    expect(l2.distanceFromPrimaryKm).toBeGreaterThan(l4.distanceFromPrimaryKm);

    // Formatters preserve clear distinction across scales
    expect(formatPrimaryDistanceAU(l1.distanceFromPrimaryAU)).toBe('0.9900 AU');
    expect(formatPrimaryDistanceAU(l2.distanceFromPrimaryAU)).toBe('1.0100 AU');
    expect(formatPrimaryDistanceAU(30.069)).toBe('30.069 AU');
    expect(formatPrimaryDistanceKm(148_100_000)).toBe('148.10M km');
    expect(formatPrimaryDistanceKm(4_500_000_000)).toBe('4.50B km');

    // Lagrange path overlay exposes finite world positions & respects filter visibility + hover highlight
    const overlay = buildLagrangePathOverlay();
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'manifolds',
      elapsedSec: 1.0,
      hoveredMarkerId: 'L2',
    });

    const snapL2 = overlay.markerSnapshots.find((s) => s.id === 'L2')!;
    const snapL4 = overlay.markerSnapshots.find((s) => s.id === 'L4')!;
    expect(snapL2.visible).toBe(true);
    expect(snapL4.visible).toBe(false); // hidden under 'manifolds' filter
    expect(snapL2.position.x).toBeGreaterThan(20); // anti-solar beyond planet
    expect(Number.isFinite(snapL2.position.z)).toBe(true);
    overlay.dispose();
  });

  it('computes ghost path time-to-arrival from current orbital velocity and simulated time scale, and populates world ghost samples', () => {
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;
    const mercury = solarSystem.planets.find((p) => p.id === 'mercury')!;

    // Earth -> L2 at 1 d/s vs 10 d/s scales real-time arrival duration inversely by 10x
    const at1ds = computeGhostPathArrivalTelemetry({
      system: solarSystem,
      planet: earth,
      targetId: 'L2',
      currentOrbitalVelocityKmS: 29.78,
      timeScaleDaysPerSec: 1,
      isPlaying: true,
      progress01: 0.4,
    });
    const at10ds = computeGhostPathArrivalTelemetry({
      system: solarSystem,
      planet: earth,
      targetId: 'L2',
      currentOrbitalVelocityKmS: 29.78,
      timeScaleDaysPerSec: 10,
      isPlaying: true,
      progress01: 0.4,
    });

    expect(at1ds.missionTofDays).toBeGreaterThan(25);
    expect(at1ds.missionTofDays).toBeLessThan(35);
    expect(at1ds.simRealSecondsTotal).toBeCloseTo(at1ds.missionTofDays, 3);
    expect(at10ds.simRealSecondsTotal).toBeCloseTo(at1ds.simRealSecondsTotal / 10, 4);
    expect(at1ds.simRealSecondsRemaining).toBeCloseTo(at1ds.simRealSecondsTotal * 0.6, 4);
    expect(at1ds.remainingMissionDays).toBeCloseTo(at1ds.missionTofDays * 0.6, 4);

    // Eccentric orbit velocity responsiveness: Mercury at perihelion (~59 km/s) arrives faster than at aphelion (~38.9 km/s)
    const mercPeri = computeGhostPathArrivalTelemetry({
      system: solarSystem,
      planet: mercury,
      targetId: 'L4',
      currentOrbitalVelocityKmS: 58.98,
      timeScaleDaysPerSec: 1,
      isPlaying: true,
      progress01: 0,
    });
    const mercApo = computeGhostPathArrivalTelemetry({
      system: solarSystem,
      planet: mercury,
      targetId: 'L4',
      currentOrbitalVelocityKmS: 38.86,
      timeScaleDaysPerSec: 1,
      isPlaying: true,
      progress01: 0,
    });
    expect(mercPeri.missionTofDays).toBeLessThan(mercApo.missionTofDays);
    expect(mercPeri.simRealSecondsTotal).toBeLessThan(mercApo.simRealSecondsTotal);

    // Formatters
    expect(formatSimRealDurationSec(0.02)).toBe('<0.1 s');
    expect(formatSimRealDurationSec(29.6)).toBe('29.6 s');
    expect(formatSimRealDurationSec(125)).toBe('2m 05s');
    expect(formatSimRealDurationSec(3720)).toBe('1h 02m');
    expect(formatSimTimeScaleRate(1)).toBe('1 d/s');
    expect(formatSimTimeScaleRate(0.25)).toBe('0.25 d/s');
    expect(formatSimTimeScaleRate(3650)).toBe('10.0 yr/s');

    // Overlay ghostSnapshot exposes valid finite world points & progress when ghost target is active
    const overlay = buildLagrangePathOverlay();
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 2.2,
      selectedTargetId: 'L2',
      hoveredGhostPath: true,
    });
    expect(overlay.ghostSnapshot.active).toBe(true);
    expect(overlay.ghostSnapshot.targetId).toBe('L2');
    expect(overlay.ghostSnapshot.sampleCount).toBeGreaterThan(10);
    expect(overlay.ghostSnapshot.progress01).toBeGreaterThanOrEqual(0);
    expect(overlay.ghostSnapshot.progress01).toBeLessThanOrEqual(1);
    for (let i = 0; i < overlay.ghostSnapshot.sampleCount; i++) {
      const p = overlay.ghostSnapshot.worldPoints[i];
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(Number.isFinite(p.z)).toBe(true);
    }
    overlay.dispose();
  });

  it('builds RFC 4180 maneuver trajectory CSV and clean filenames for external flight analysis', () => {
    const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;

    expect(buildLagrangeManeuverCsvFilename('solar', 'earth', 'L2')).toBe(
      'solar-earth-to-l2-trajectory.csv'
    );
    expect(buildLagrangeManeuverCsvFilename('TRAPPIST-1', 'trappist-1e', 'L4')).toBe(
      'trappist-1-trappist-1e-to-l4-trajectory.csv'
    );

    const segments = 48;
    const csv = buildLagrangeManeuverTrajectoryCsv({
      system: solarSystem,
      planet: earth,
      targetId: 'L2',
      instantaneousSeparationAU: 1.0,
      currentOrbitalVelocityKmS: 29.78,
      timeScaleDaysPerSec: 2,
      isPlaying: true,
      segments,
    });

    const lines = csv.split('\n');
    // Header + (segments + 1) data rows
    expect(lines.length).toBe(segments + 2);

    const headers = lines[0].split(',');
    expect(headers.length).toBe(26);
    expect(headers[0]).toBe('step');
    expect(headers[5]).toBe('phase_event');
    expect(headers[15]).toBe('dist_primary_au');
    expect(headers[18]).toBe('rel_transfer_speed_kms');
    expect(headers[19]).toBe('burn_delta_v_kms');
    expect(headers[23]).toBe('target_lagrange_point');
    expect(headers[24]).toBe('stability_type');

    const firstRow = lines[1].split(',');
    const midRow = lines[1 + Math.floor((segments + 1) * 0.5)].split(',');
    const lastRow = lines[lines.length - 1].split(',');

    expect(firstRow[0]).toBe('0');
    expect(firstRow[5]).toBe('Departure Burn');
    expect(Number(firstRow[19])).toBeGreaterThan(0);
    expect(midRow[5]).toBe('Mid-Course Correction');
    expect(Number(midRow[19])).toBeGreaterThan(0);
    expect(lastRow[0]).toBe(String(segments));
    expect(lastRow[5]).toBe('L2 Insertion');
    expect(Number(lastRow[19])).toBeGreaterThan(0);
    expect(lastRow[23]).toBe('L2');
    expect(lastRow[24]).toBe('Unstable');

    // Numeric integrity across all trajectory samples
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',');
      expect(cols.length).toBe(26);
      const distPrimaryAU = Number(cols[15]);
      const relSpeedKmS = Number(cols[18]);
      expect(Number.isFinite(distPrimaryAU)).toBe(true);
      expect(distPrimaryAU).toBeGreaterThan(0.5);
      expect(Number.isFinite(relSpeedKmS)).toBe(true);
      expect(relSpeedKmS).toBeGreaterThan(0);
    }

    // RFC 4180 quoting for names containing commas
    const commaSys = { ...solarSystem, name: 'Solar, Local' };
    const quotedCsv = buildLagrangeManeuverTrajectoryCsv({
      system: commaSys,
      planet: earth,
      targetId: 'L4',
      segments: 8,
    });
    expect(quotedCsv).toContain('"Solar, Local"');
    expect(quotedCsv).toContain(',L4,Stable,');
  });

  it('animates ghost trajectory shimmer forward toward the Lagrange point and syncs shader uniforms', () => {
    const shortSpec = computeGhostPathShimmerSpec(0.14, 'L2');
    const longSpec = computeGhostPathShimmerSpec(1.25, 'L4');
    expect(shortSpec.shimmerWaveCount).toBeLessThan(longSpec.shimmerWaveCount);
    expect(shortSpec.dashPeriod).toBeLessThan(longSpec.dashPeriod);
    expect(shortSpec.haloRadiusNorm).toBeGreaterThan(0);

    // Find the peak progress u at t = 0 and verify it advances forward (higher u) at t = 0.25s
    const findPeakU = (elapsedSec: number) => {
      let bestU = 0;
      let bestVal = -1;
      for (let i = 0; i <= 200; i++) {
        const u = i / 200;
        const sample = evaluateGhostPathShimmer({
          progress01: u,
          arcDistNorm: u * 0.2,
          totalArcLenNorm: 0.2,
          targetId: 'L2',
          elapsedSec,
          probeProgress01: 0.99,
        });
        if (u < 0.55 && sample.shimmerPulse > bestVal) {
          bestVal = sample.shimmerPulse;
          bestU = u;
        }
      }
      return bestU;
    };
    const peakT0 = findPeakU(0.0);
    const peakT1 = findPeakU(0.25);
    expect(peakT1).toBeGreaterThan(peakT0);

    // Probe wake illuminates directly behind probeProgress01 more strongly than far away
    const behindProbe = evaluateGhostPathShimmer({
      progress01: 0.45,
      arcDistNorm: 0.45,
      totalArcLenNorm: 1.0,
      targetId: 'L4',
      elapsedSec: 1.0,
      probeProgress01: 0.5,
    });
    const farAhead = evaluateGhostPathShimmer({
      progress01: 0.85,
      arcDistNorm: 0.85,
      totalArcLenNorm: 1.0,
      targetId: 'L4',
      elapsedSec: 1.0,
      probeProgress01: 0.5,
    });
    expect(behindProbe.probeWake).toBeGreaterThan(0.5);
    expect(farAhead.probeWake).toBe(0);

    // Reduced motion freezes time-based animation cleanly
    const rmA = evaluateGhostPathShimmer({
      progress01: 0.4,
      arcDistNorm: 0.4,
      totalArcLenNorm: 1.0,
      targetId: 'L2',
      elapsedSec: 0.5,
      probeProgress01: 0.52,
      reducedMotion: true,
    });
    const rmB = evaluateGhostPathShimmer({
      progress01: 0.4,
      arcDistNorm: 0.4,
      totalArcLenNorm: 1.0,
      targetId: 'L2',
      elapsedSec: 4.5,
      probeProgress01: 0.52,
      reducedMotion: true,
    });
    expect(rmA.dashMask).toBeCloseTo(rmB.dashMask, 6);
    expect(rmA.shimmerPulse).toBeCloseTo(rmB.shimmerPulse, 6);

    // Overlay builds ShaderMaterials for the ghost travel line & shimmer conduit and updates uTime
    const overlay = buildLagrangePathOverlay();
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 3.75,
      selectedTargetId: 'L2',
      hoveredGhostPath: true,
    });
    let shaderCount = 0;
    overlay.root.traverse((obj) => {
      const mat = (obj as { material?: { isShaderMaterial?: boolean; uniforms?: Record<string, { value: number }> } }).material;
      if (mat?.isShaderMaterial && mat.uniforms?.uTime) {
        shaderCount += 1;
        expect(mat.uniforms.uTime.value).toBeCloseTo(3.75, 5);
        expect(mat.uniforms.uHover.value).toBe(1);
        expect(mat.uniforms.uReducedMotion.value).toBe(0);
      }
    });
    expect(shaderCount).toBe(3);
    overlay.dispose();
  });

  it('computes directional departure thrust vector orientation, magnitude scaling, and world snapshot', () => {
    const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;

    const l1Geom = computeGhostManeuverGeometry(0.014, 'L1', 0.032, 64);
    const l2Geom = computeGhostManeuverGeometry(0.014, 'L2', 0.032, 64);
    const l4Geom = computeGhostManeuverGeometry(0.014, 'L4', 0.032, 64);
    const l3Geom = computeGhostManeuverGeometry(0.014, 'L3', 0.032, 64);

    const l1Tele = computeGhostManeuverTelemetry(solarSystem, earth, 'L1');
    const l2Tele = computeGhostManeuverTelemetry(solarSystem, earth, 'L2');
    const l4Tele = computeGhostManeuverTelemetry(solarSystem, earth, 'L4');
    const l3Tele = computeGhostManeuverTelemetry(solarSystem, earth, 'L3');

    const vL1 = computeDepartureThrustVector({
      points: l1Geom.points,
      targetId: 'L1',
      departureDeltaVKmS: l1Tele.departureDeltaVKmS,
    });
    const vL2 = computeDepartureThrustVector({
      points: l2Geom.points,
      targetId: 'L2',
      departureDeltaVKmS: l2Tele.departureDeltaVKmS,
    });
    const vL4 = computeDepartureThrustVector({
      points: l4Geom.points,
      targetId: 'L4',
      departureDeltaVKmS: l4Tele.departureDeltaVKmS,
    });
    const vL3 = computeDepartureThrustVector({
      points: l3Geom.points,
      targetId: 'L3',
      departureDeltaVKmS: l3Tele.departureDeltaVKmS,
    });

    // Unit-length 3D direction vectors
    for (const v of [vL1, vL2, vL4, vL3]) {
      const mag = Math.hypot(v.direction.x, v.direction.y, v.direction.z);
      expect(mag).toBeCloseTo(1, 5);
      expect(v.orientationLabel.length).toBeGreaterThan(2);
    }

    // L1 departs sunward (radial < 0) while L2 departs anti-solar (radial > 0)
    expect(vL1.rtn.radial).toBeLessThan(0);
    expect(vL2.rtn.radial).toBeGreaterThan(0);

    // Visual vector magnitude scales monotonically with departure Δv (L2 < L4 < L3)
    expect(vL2.visualLengthNorm).toBeLessThan(vL4.visualLengthNorm);
    expect(vL4.visualLengthNorm).toBeLessThan(vL3.visualLengthNorm);
    expect(vL2.magnitudeTier).toBe('Low-Energy');
    expect(vL4.magnitudeTier).toBe('Moderate');
    expect(vL3.magnitudeTier).toBe('High-Impulse');
    expect(vL3.tickCount).toBeGreaterThanOrEqual(vL2.tickCount);

    // Azimuth formatting
    expect(formatThrustAzimuth(0)).toBe('0°');
    expect(formatThrustAzimuth(42.4)).toBe('+42°');
    expect(formatThrustAzimuth(-118.6)).toBe('-119°');

    // Three.js overlay builds directional thrust group and exposes finite world origin & tip
    const overlay = buildLagrangePathOverlay();
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 1.5,
      selectedTargetId: 'L2',
      departureDeltaVKmS: l2Tele.departureDeltaVKmS,
    });

    expect(overlay.thrustVectorSnapshot.active).toBe(true);
    expect(overlay.thrustVectorSnapshot.targetId).toBe('L2');
    expect(overlay.thrustVectorSnapshot.departureDeltaVKmS).toBeCloseTo(
      l2Tele.departureDeltaVKmS,
      5
    );
    const worldLen = overlay.thrustVectorSnapshot.tipWorld.distanceTo(
      overlay.thrustVectorSnapshot.originWorld
    );
    expect(worldLen).toBeCloseTo(overlay.thrustVectorSnapshot.visualLengthNorm * 20, 3);
    expect(overlay.root.getObjectByName('ghost-departure-thrust-L2')).toBeTruthy();

    // Clearing selectedTargetId deactivates thrust vector snapshot cleanly
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 2.0,
      selectedTargetId: null,
    });
    expect(overlay.thrustVectorSnapshot.active).toBe(false);
    overlay.dispose();
  });

  it('computes gravity-assist flyby selection, delta-v reduction, slingshot geometry, CSV export, and 3D encounter overlay', () => {
    const solarSystem = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solarSystem.planets.find((p) => p.id === 'earth')!;

    // Earth -> L2 picks its secondary moon; Earth -> L4 picks inner neighbor Venus; Earth -> L5 picks outer neighbor Mars
    const l2AssistBody = pickGravityAssistBody(solarSystem, earth, 'L2');
    expect(l2AssistBody.kind).toBe('moon');
    expect(l2AssistBody.name).toBe('Luna');

    const l4AssistBody = pickGravityAssistBody(solarSystem, earth, 'L4');
    expect(l4AssistBody.kind).toBe('planet');
    expect(l4AssistBody.id).toBe('venus');

    const l5AssistBody = pickGravityAssistBody(solarSystem, earth, 'L5');
    expect(l5AssistBody.kind).toBe('planet');
    expect(l5AssistBody.id).toBe('mars');

    // Gravity assist strictly reduces propellant Δv while modestly extending Time of Flight
    const l2Ga = computeGravityAssistTelemetry(solarSystem, earth, 'L2');
    const l4Ga = computeGravityAssistTelemetry(solarSystem, earth, 'L4');
    for (const ga of [l2Ga, l4Ga]) {
      expect(ga.assistedTotalDeltaVKmS).toBeLessThan(ga.directTotalDeltaVKmS);
      expect(ga.assistedDepartureDeltaVKmS).toBeLessThan(ga.directDepartureDeltaVKmS);
      expect(ga.deltaVSavedKmS).toBeGreaterThan(0);
      expect(ga.deltaVSavedPct).toBeGreaterThan(10);
      expect(ga.deltaVSavedPct).toBeLessThan(50);
      expect(ga.assistedTofDays).toBeGreaterThan(ga.directTofDays);
      expect(ga.deflectionAngleDeg).toBeGreaterThan(10);
      expect(ga.flybySpeedGainKmS).toBeGreaterThan(0);
    }

    // Arrival telemetry honors gravityAssistEnabled
    const arrivalDirect = computeGhostPathArrivalTelemetry({
      system: solarSystem,
      planet: earth,
      targetId: 'L2',
      timeScaleDaysPerSec: 10,
      isPlaying: true,
      progress01: 0.25,
      gravityAssistEnabled: false,
    });
    const arrivalAssist = computeGhostPathArrivalTelemetry({
      system: solarSystem,
      planet: earth,
      targetId: 'L2',
      timeScaleDaysPerSec: 10,
      isPlaying: true,
      progress01: 0.25,
      gravityAssistEnabled: true,
    });
    expect(arrivalAssist.totalDeltaVKmS).toBeLessThan(arrivalDirect.totalDeltaVKmS);
    expect(arrivalAssist.missionTofDays).toBeGreaterThan(arrivalDirect.missionTofDays);
    expect(arrivalAssist.maneuverLabel).toContain('Luna');

    // Slingshot trajectory geometry passes smoothly through periapsis and carries direct comparison baseline
    const slingshotGeom = computeGravityAssistManeuverGeometry({
      muVisInput: 0.014,
      targetId: 'L2',
      assistBody: l2AssistBody,
      departureRadiusNorm: 0.032,
      segments: 80,
    });
    expect(slingshotGeom.points.length).toBeGreaterThan(60);
    expect(slingshotGeom.directPoints.length).toBeGreaterThan(60);
    const periPt = slingshotGeom.points[slingshotGeom.flybyIndex];
    expect(periPt.x).toBeCloseTo(slingshotGeom.periapsisPos.x, 5);
    expect(periPt.y).toBeCloseTo(slingshotGeom.periapsisPos.y, 5);
    expect(periPt.z).toBeCloseTo(slingshotGeom.periapsisPos.z, 5);
    const endPt = slingshotGeom.points[slingshotGeom.points.length - 1];
    expect(endPt.x).toBeCloseTo(slingshotGeom.targetPoint.x, 5);
    expect(endPt.z).toBeCloseTo(slingshotGeom.targetPoint.z, 5);
    expect(
      Math.hypot(slingshotGeom.boostDir.x, slingshotGeom.boostDir.y, slingshotGeom.boostDir.z)
    ).toBeCloseTo(1, 5);

    // CSV export with gravityAssistEnabled includes the slingshot flyby phase and lower Δv
    const csvAssist = buildLagrangeManeuverTrajectoryCsv({
      system: solarSystem,
      planet: earth,
      targetId: 'L2',
      muVis: 0.014,
      gravityAssistEnabled: true,
    });
    expect(csvAssist).toContain('Luna Gravity Assist');
    expect(csvAssist).toContain('Luna Flyby');

    // Three.js overlay builds encounter beacon, shortens departure thrust vector, and populates gravityAssistSnapshot
    const overlay = buildLagrangePathOverlay();
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 1.0,
      selectedTargetId: 'L2',
      departureDeltaVKmS: l2Ga.directDepartureDeltaVKmS,
      gravityAssistEnabled: false,
      gravityAssistTelemetry: null,
    });
    const directVecLen = overlay.thrustVectorSnapshot.visualLengthNorm;
    expect(overlay.gravityAssistSnapshot.active).toBe(false);

    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 2.0,
      selectedTargetId: 'L2',
      departureDeltaVKmS: l2Ga.assistedDepartureDeltaVKmS,
      gravityAssistEnabled: true,
      gravityAssistTelemetry: l2Ga,
    });
    expect(overlay.gravityAssistSnapshot.active).toBe(true);
    expect(overlay.gravityAssistSnapshot.assistBodyName).toBe('Luna');
    expect(overlay.gravityAssistSnapshot.deltaVSavedPct).toBeCloseTo(l2Ga.deltaVSavedPct, 4);
    expect(overlay.thrustVectorSnapshot.visualLengthNorm).toBeLessThan(directVecLen);
    expect(overlay.root.getObjectByName(`ghost-gravity-assist-${l2AssistBody.id}`)).toBeTruthy();

    // Toggling off clears gravityAssistSnapshot cleanly
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 2.5,
      selectedTargetId: 'L2',
      departureDeltaVKmS: l2Ga.directDepartureDeltaVKmS,
      gravityAssistEnabled: false,
      gravityAssistTelemetry: null,
    });
    expect(overlay.gravityAssistSnapshot.active).toBe(false);
    overlay.dispose();
  });

  it('automatically detects bodies inside the ghost path buffer zone and highlights them in 3D', () => {
    // Buffer radius scales cleanly by target class
    const l2Buf = computeGhostPathBufferRadiusNorm('L2', 0.014);
    const l4Buf = computeGhostPathBufferRadiusNorm('L4', 0.014);
    expect(l2Buf).toBeGreaterThan(0.05);
    expect(l2Buf).toBeLessThanOrEqual(0.115);
    expect(l4Buf).toBeGreaterThanOrEqual(l2Buf);

    // Build a straight reference ghost path segment from (20, 0, 0) to (24, 0, 0) with rScene = 20
    const pathPts = [
      { x: 20, y: 0, z: 0 },
      { x: 22, y: 0, z: 0 },
      { x: 24, y: 0, z: 0 },
    ];
    const bufferNorm = 0.1; // bufferRadiusScene = 2.0
    const evalResult = evaluateGhostPathBufferProximity({
      pathWorldPoints: pathPts,
      candidates: [
        // Departure body should be excluded
        {
          id: 'earth',
          name: 'Earth',
          kind: 'planet',
          colorHex: '#3b82f6',
          visualRadius: 0.6,
          scenePos: { x: 20, y: 0, z: 0 },
        },
        // Moon grazing right inside the corridor -> Critical
        {
          id: 'earth:luna',
          name: 'Luna',
          kind: 'moon',
          parentPlanetId: 'earth',
          colorHex: '#cbd5e1',
          visualRadius: 0.25,
          scenePos: { x: 21.5, y: 0, z: 0.55 }, // clearance = 0.30 -> intrusion = 0.85 (critical)
        },
        // Neighboring planet inside mid-buffer -> Caution
        {
          id: 'venus',
          name: 'Venus',
          kind: 'planet',
          colorHex: '#f59e0b',
          visualRadius: 0.5,
          scenePos: { x: 22.8, y: 0, z: 1.6 }, // clearance = 1.1 -> intrusion = 0.45 (caution)
        },
        // Outer body well outside buffer -> ignored
        {
          id: 'jupiter',
          name: 'Jupiter',
          kind: 'planet',
          colorHex: '#d97706',
          visualRadius: 1.2,
          scenePos: { x: 50, y: 0, z: 30 },
        },
      ],
      excludeBodyId: 'earth',
      bufferRadiusNorm: bufferNorm,
      rScene: 20,
      separationAU: 1.0,
    });

    expect(evalResult.bufferRadiusScene).toBeCloseTo(2.0, 5);
    expect(evalResult.alerts.length).toBe(2);
    expect(evalResult.highestSeverity).toBe('critical');
    expect(evalResult.alerts[0].bodyName).toBe('Luna');
    expect(evalResult.alerts[0].severity).toBe('critical');
    expect(evalResult.alerts[0].closestPathPoint.x).toBeCloseTo(21.5, 4);
    expect(evalResult.alerts[0].closestPathPoint.z).toBeCloseTo(0, 4);
    expect(evalResult.alerts[0].clearanceKm).toBeGreaterThan(0);

    expect(evalResult.alerts[1].bodyName).toBe('Venus');
    expect(evalResult.alerts[1].severity).toBe('caution');

    expect(formatBufferClearanceKm(450)).toBe('450 km');
    expect(formatBufferClearanceKm(384_400)).toBe('384k km');
    expect(formatBufferClearanceKm(2_500_000)).toBe('2.50M km');

    // Three.js overlay automatically builds buffer corridor, highlights intruding bodies, and clears cleanly
    const overlay = buildLagrangePathOverlay();
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 1.2,
      selectedTargetId: 'L2',
      proximityCandidates: [
        {
          id: 'earth:luna',
          name: 'Luna',
          kind: 'moon',
          parentPlanetId: 'earth',
          colorHex: '#cbd5e1',
          visualRadius: 0.25,
          scenePos: { x: 21.8, y: 0, z: 0.25 },
        },
      ],
      excludeBodyId: 'earth',
      separationAU: 1.0,
    });

    expect(overlay.root.getObjectByName('ghost-buffer-corridor')).toBeTruthy();
    expect(overlay.root.getObjectByName('ghost-collision-proximity-alerts')).toBeTruthy();
    expect(overlay.proximitySnapshot.active).toBe(true);
    expect(overlay.proximitySnapshot.alertCount).toBe(1);
    expect(overlay.proximitySnapshot.alerts[0].bodyName).toBe('Luna');
    expect(overlay.root.getObjectByName('ghost-proximity-alert-0')?.visible).toBe(true);
    expect(overlay.root.getObjectByName('ghost-proximity-alert-1')?.visible).toBe(false);

    // Moving body far away clears alerts and hides pooled 3D alert rigs automatically
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 1.8,
      selectedTargetId: 'L2',
      proximityCandidates: [
        {
          id: 'earth:luna',
          name: 'Luna',
          kind: 'moon',
          parentPlanetId: 'earth',
          colorHex: '#cbd5e1',
          visualRadius: 0.25,
          scenePos: { x: 80, y: 0, z: 80 },
        },
      ],
      excludeBodyId: 'earth',
      separationAU: 1.0,
    });
    expect(overlay.proximitySnapshot.alertCount).toBe(0);
    expect(overlay.proximitySnapshot.highestSeverity).toBeNull();
    expect(overlay.root.getObjectByName('ghost-proximity-alert-0')?.visible).toBe(false);
    overlay.dispose();
  });
});

describe('Automated Lagrange stability-threshold notification engine', () => {
  it('detects spacecraft and celestial bodies entering L1–L5 stability thresholds with Routh stability classification', () => {
    const rScene = 20;
    const muPhys = 3e-6; // Sun–Earth: L4/L5 linearly stable under Routh limit
    const muVis = 0.015;
    const markers = [
      { id: 'L1' as const, visible: true, position: { x: 16.8, y: 0, z: 0 } },
      { id: 'L2' as const, visible: true, position: { x: 23.4, y: 0, z: 0 } },
      { id: 'L3' as const, visible: true, position: { x: -20.0, y: 0, z: 0 } },
      { id: 'L4' as const, visible: true, position: { x: 10.0, y: 0, z: 17.32 } },
      { id: 'L5' as const, visible: true, position: { x: 10.0, y: 0, z: -17.32 } },
    ];

    expect(computeLagrangeStabilityThresholdNorm('L4', muVis)).toBeGreaterThan(
      computeLagrangeStabilityThresholdNorm('L1', muVis)
    );

    // Spacecraft approaching L2 late in its maneuver + a moon entering L1 + a planet deep inside L4
    const entries = evaluateLagrangeThresholdEntries({
      systemId: 'solar',
      primaryName: 'Sun',
      secondaryBodyId: 'earth',
      secondaryName: 'Earth',
      muPhys,
      muVis,
      rScene,
      separationAU: 1.0,
      markers,
      entities: [
        // Secondary body itself must be excluded
        {
          id: 'earth',
          name: 'Earth',
          kind: 'planet',
          colorHex: '#3b82f6',
          visualRadius: 0.5,
          scenePos: { x: 20, y: 0, z: 0 },
        },
        // Ghost spacecraft arriving near L2
        {
          id: 'ghost-spacecraft',
          name: 'Ghost Spacecraft',
          kind: 'spacecraft',
          colorHex: '#38bdf8',
          visualRadius: 0.15,
          targetPointId: 'L2',
          progress01: 0.94,
          scenePos: { x: 23.25, y: 0, z: 0.1 },
        },
        // Moon grazing L1 threshold
        {
          id: 'earth:luna',
          name: 'Luna',
          kind: 'moon',
          parentPlanetId: 'earth',
          colorHex: '#cbd5e1',
          visualRadius: 0.2,
          scenePos: { x: 17.8, y: 0, z: 0.15 },
        },
        // Body well inside L4 Trojan stability well
        {
          id: 'trojan-asteroid',
          name: 'Trojan 2010 TK7',
          kind: 'planet',
          colorHex: '#34d399',
          visualRadius: 0.15,
          scenePos: { x: 10.2, y: 0, z: 17.2 },
        },
      ],
    });

    expect(entries.length).toBe(3);
    // Spacecraft alerts are prioritized first
    expect(entries[0].entityKind).toBe('spacecraft');
    expect(entries[0].pointId).toBe('L2');
    expect(entries[0].stabilityClass).toBe('Unstable');
    expect(entries[0].stabilityLabel).toBe('Unstable Saddle');
    expect(entries[0].phase).toBe('captured');

    const l4Entry = entries.find((e) => e.pointId === 'L4');
    expect(l4Entry).toBeDefined();
    expect(l4Entry!.stabilityClass).toBe('Stable');
    expect(l4Entry!.stabilityLabel).toBe('Stable Well');
    expect(l4Entry!.accentHex).toBe('#34d399');

    const lunaEntry = entries.find((e) => e.entityId === 'earth:luna');
    expect(lunaEntry).toBeDefined();
    expect(lunaEntry!.pointId).toBe('L1');
    expect(lunaEntry!.parentPlanetId).toBe('earth');

    // Early spacecraft departure (progress01 < 0.62) must NOT trigger premature arrival alerts
    const earlyEntries = evaluateLagrangeThresholdEntries({
      systemId: 'solar',
      primaryName: 'Sun',
      secondaryBodyId: 'earth',
      secondaryName: 'Earth',
      muPhys,
      muVis,
      rScene,
      separationAU: 1.0,
      markers,
      entities: [
        {
          id: 'ghost-spacecraft',
          name: 'Ghost Spacecraft',
          kind: 'spacecraft',
          colorHex: '#38bdf8',
          visualRadius: 0.15,
          targetPointId: 'L2',
          progress01: 0.25,
          scenePos: { x: 23.4, y: 0, z: 0 },
        },
      ],
    });
    expect(earlyEntries).toEqual([]);
  });

  it('enforces exit hysteresis and cooldown tracking and integrates with Three.js ghost spacecraft world snapshot', () => {
    const tracker = createLagrangeNotificationTracker();
    const overlay = buildLagrangePathOverlay();

    // Advance ghost spacecraft near arrival (cycleSec=6.4s for L2, elapsedSec=5.85s -> near insertion)
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3e-6,
      visualHillRatio: 0.17,
      planetPos: { x: 20, y: 0, z: 0 },
      planetAheadPos: { x: 19.99, y: 0, z: 0.4 },
      filterMode: 'all',
      elapsedSec: 5.85,
      selectedTargetId: 'L2',
      separationAU: 1.0,
    });

    expect(overlay.ghostSnapshot.active).toBe(true);
    expect(overlay.ghostSnapshot.progress01).toBeGreaterThan(0.85);
    expect(Number.isFinite(overlay.ghostSnapshot.craftWorldPos.x)).toBe(true);

    const liveEntries = evaluateLagrangeThresholdEntries({
      systemId: 'solar',
      primaryName: 'Sun',
      secondaryBodyId: 'earth',
      secondaryName: 'Earth',
      muPhys: 3e-6,
      muVis: 0.015,
      rScene: 20,
      separationAU: 1.0,
      markers: overlay.markerSnapshots,
      entities: [
        {
          id: 'ghost-spacecraft',
          name: 'Ghost Spacecraft',
          kind: 'spacecraft',
          colorHex: '#38bdf8',
          visualRadius: 0.2,
          targetPointId: overlay.ghostSnapshot.targetId,
          progress01: overlay.ghostSnapshot.progress01,
          scenePos: overlay.ghostSnapshot.craftWorldPos,
        },
      ],
    });
    expect(liveEntries.length).toBe(1);
    expect(liveEntries[0].pointId).toBe('L2');

    const first = selectNewLagrangeNotifications(liveEntries, tracker, 1000, {
      cooldownMs: 10_000,
    });
    expect(first.length).toBe(1);
    expect(first[0].toastId).toContain('lag-1-');

    // Staying inside threshold must not re-fire
    expect(
      selectNewLagrangeNotifications(liveEntries, tracker, 2000, { cooldownMs: 10_000 })
    ).toEqual([]);

    // Exiting and re-entering before cooldown expires must stay suppressed
    selectNewLagrangeNotifications([], tracker, 3000, { cooldownMs: 10_000 });
    expect(
      selectNewLagrangeNotifications(liveEntries, tracker, 6000, { cooldownMs: 10_000 })
    ).toEqual([]);

    // Exiting and re-entering after cooldown expires re-arms cleanly
    selectNewLagrangeNotifications([], tracker, 11_500, { cooldownMs: 10_000 });
    const rearmed = selectNewLagrangeNotifications(liveEntries, tracker, 12_000, {
      cooldownMs: 10_000,
    });
    expect(rearmed.length).toBe(1);

    // Pure Keplerian fallback evaluator runs cleanly without throwing on compact multi-planet systems
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const fallbackEntries = evaluateSystemLagrangeThresholdEntries(trappist, 'trappist-d', 1.25);
    expect(Array.isArray(fallbackEntries)).toBe(true);

    overlay.dispose();
  });
});

describe('D3 Lagrange stability potential surface & well depth engine', () => {
  it('computes saddle curvature at L1/L2, Trojan well depth at L4/L5, and valid d3.contours() grids', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const jupiter = solar.planets.find((p) => p.id === 'jupiter')!;
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trappistE = trappist.planets.find((p) => p.id === 'trappist-e')!;

    // 1. Sun–Earth L2 collinear saddle
    const earthL2 = computeLagrangePotentialSurface(solar, earth, 'L2', 25);
    expect(earthL2.gridSize).toBe(25);
    expect(earthL2.cells.length).toBe(25 * 25);
    expect(earthL2.contourValues.length).toBe(25 * 25);
    expect(earthL2.isStable).toBe(false);
    expect(earthL2.stabilityLabel).toBe('Unstable Saddle');
    // Saddle Hessian signature: concave down radially, concave up tangentially
    expect(earthL2.curvatureRadial).toBeLessThan(0);
    expect(earthL2.curvatureTangential).toBeGreaterThan(0);
    // Sun–Earth L2 linear e-folding drift timescale is ~23 days
    expect(earthL2.timescaleLabel).toBe('e-Folding Drift');
    expect(earthL2.timescaleDays).toBeGreaterThan(18);
    expect(earthL2.timescaleDays).toBeLessThan(28);
    // Center cell sits exactly at L2 (deltaU === 0, displayZ === 0)
    const midIdx = Math.floor(earthL2.gridSize / 2);
    const centerCell = earthL2.cells[midIdx * earthL2.gridSize + midIdx];
    expect(centerCell.deltaU).toBeCloseTo(0, 10);
    expect(centerCell.displayZ).toBeCloseTo(0, 10);
    // Earth (M2) sits inside the zoomed L2 Hill window
    const m2Marker = earthL2.bodyMarkers.find((b) => b.id === 'M2')!;
    expect(m2Marker.inWindow).toBe(true);

    // Verify d3.contours() ingests contourValues cleanly
    const contours = d3
      .contours()
      .size([earthL2.gridSize, earthL2.gridSize])
      .thresholds([-0.5, 0, 0.5])(earthL2.contourValues);
    expect(contours.length).toBe(3);

    // 2. Sun–Earth vs Sun–Jupiter L4 Trojan stability well depth
    const earthL4 = computeLagrangePotentialSurface(solar, earth, 'L4', 25);
    const jupiterL4 = computeLagrangePotentialSurface(solar, jupiter, 'L4', 25);
    expect(earthL4.isStable).toBe(true);
    expect(earthL4.stabilityLabel).toBe('Stable Well');
    expect(earthL4.timescaleLabel).toBe('Libration Period');
    expect(earthL4.wellDepthDeltaCJ).toBeGreaterThan(0);
    expect(jupiterL4.wellDepthDeltaCJ).toBeGreaterThan(earthL4.wellDepthDeltaCJ * 10);
    expect(jupiterL4.wellDepthDeltaVKmS).toBeGreaterThan(earthL4.wellDepthDeltaVKmS);
    expect(earthL4.comparisonPoints.length).toBe(5);

    // 3. Compact exoplanet system (TRAPPIST-1e L1) produces finite cross-sections & telemetry
    const trapL1 = computeLagrangePotentialSurface(trappist, trappistE, 'L1', 21);
    expect(trapL1.radialProfile.length).toBe(65);
    expect(trapL1.tangentialProfile.length).toBe(65);
    for (const s of trapL1.radialProfile) {
      expect(Number.isFinite(s.displayZ)).toBe(true);
      expect(s.displayZ).toBeGreaterThanOrEqual(-1);
      expect(s.displayZ).toBeLessThanOrEqual(1);
    }

    // 4. Formatting helpers
    expect(formatPotentialDeltaV(0.42)).toContain('m/s');
    expect(formatPotentialDeltaV(3.25)).toContain('km/s');
    expect(formatTimescaleDays(23.2)).toBe('23.2 d');
    expect(formatTimescaleDays(900)).toContain('yr');
    expect(formatPotentialScientific(0.000123)).toContain('e-');
  });
});

describe('CR3BP 3D Halo Orbit trajectories & Three.js overlay layer', () => {
  it('generates symmetric Northern/Southern 3-tier Richardson halo families around L1, L2, and L3', () => {
    const family = computeHaloOrbitFamilies(0.015);

    // 3 collinear equilibrium anchors + 18 closed 3D loops (3 points × 2 hemispheres × 3 tiers)
    expect(family.anchors.map((a) => a.pointId)).toEqual(['L1', 'L2', 'L3']);
    expect(family.orbits.length).toBe(18);

    // Verify each point has Northern (+Y apex) & Southern (-Y apex) symmetry and strictly nested tiers
    for (const pointId of ['L1', 'L2', 'L3'] as const) {
      const northInner = family.orbits.find(
        (o) => o.pointId === pointId && o.hemisphere === 'northern' && o.tier === 'inner'
      )!;
      const northNominal = family.orbits.find(
        (o) => o.pointId === pointId && o.hemisphere === 'northern' && o.tier === 'nominal'
      )!;
      const northOuter = family.orbits.find(
        (o) => o.pointId === pointId && o.hemisphere === 'northern' && o.tier === 'outer'
      )!;
      const southNominal = family.orbits.find(
        (o) => o.pointId === pointId && o.hemisphere === 'southern' && o.tier === 'nominal'
      )!;

      expect(northOuter.azNorm).toBeGreaterThan(northNominal.azNorm);
      expect(northNominal.azNorm).toBeGreaterThan(northInner.azNorm);
      expect(northNominal.apexPoint.y).toBeGreaterThan(0);
      expect(southNominal.apexPoint.y).toBeLessThan(0);
      expect(northNominal.apexPoint.y).toBeCloseTo(-southNominal.apexPoint.y, 6);

      // Loop closure & flat ecliptic footprint
      const firstPt = northNominal.points[0];
      const lastPt = northNominal.points[northNominal.points.length - 1];
      expect(lastPt.x).toBeCloseTo(firstPt.x, 6);
      expect(lastPt.y).toBeCloseTo(firstPt.y, 6);
      expect(lastPt.z).toBeCloseTo(firstPt.z, 6);
      for (const fp of northNominal.footprintPoints) {
        expect(fp.y).toBe(0);
        expect(Number.isFinite(fp.x)).toBe(true);
        expect(Number.isFinite(fp.z)).toBe(true);
      }
    }

    // Direct Richardson generator obeys custom segment count
    const custom = generateRichardsonHaloLoop({
      pointId: 'L2',
      muVis: 0.012,
      hemisphere: 'northern',
      tier: 'nominal',
      segments: 48,
    });
    expect(custom.points.length).toBe(49);
    expect(custom.footprintPoints.length).toBe(49);
  });

  it('computes physically realistic halo telemetry across star systems and formats readouts', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earth = solar.planets.find((p) => p.id === 'earth')!;
    const jupiter = solar.planets.find((p) => p.id === 'jupiter')!;
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const trappistE = trappist.planets.find((p) => p.id === 'trappist-e')!;

    const earthTel = computeHaloOrbitTelemetry(solar, earth);
    // Sun–Earth L1/L2 nominal Halo period is ~175–185 days (JWST/SOHO class)
    expect(earthTel.points.L2.periodDays).toBeGreaterThan(165);
    expect(earthTel.points.L2.periodDays).toBeLessThan(190);
    expect(earthTel.points.L1.periodDays).toBeGreaterThan(165);
    expect(earthTel.points.L1.periodDays).toBeLessThan(190);
    expect(earthTel.points.L2.azAmplitudeKm).toBeGreaterThan(200_000);
    expect(earthTel.points.L2.characteristicSpeedMs).toBeGreaterThan(50);

    const jupiterTel = computeHaloOrbitTelemetry(solar, jupiter);
    expect(jupiterTel.hillRadiusKm).toBeGreaterThan(earthTel.hillRadiusKm * 10);
    expect(jupiterTel.points.L2.periodDays).toBeGreaterThan(earthTel.points.L2.periodDays * 5);

    const trapTel = computeHaloOrbitTelemetry(trappist, trappistE);
    for (const ptId of ['L1', 'L2', 'L3'] as const) {
      const p = trapTel.points[ptId];
      expect(Number.isFinite(p.periodDays) && p.periodDays > 0).toBe(true);
      expect(Number.isFinite(p.azAmplitudeKm) && p.azAmplitudeKm > 0).toBe(true);
      expect(Number.isFinite(p.characteristicSpeedMs) && p.characteristicSpeedMs > 0).toBe(true);
      expect(Number.isFinite(p.stationKeepingMsYr) && p.stationKeepingMsYr > 0).toBe(true);
    }

    expect(formatHaloSpeed(340)).toBe('340 m/s');
    expect(formatHaloSpeed(1520)).toBe('1.52 km/s');
    expect(formatHaloPeriodDays(178.4)).toBe('178.4 d');
    expect(formatHaloPeriodDays(0.5)).toBe('12.0 hr');
    expect(formatHaloPeriodDays(900)).toContain('yr');
  });

  it('builds, filters by point & hemisphere, updates world anchors without NaNs, and disposes cleanly', () => {
    const overlay = buildHaloOrbitsOverlay(null);
    overlay.root.visible = true;

    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3.003e-6,
      visualHillRatio: 0.14,
      planetPos: { x: 24, y: 0, z: 0 },
      planetAheadPos: { x: 23.98, y: 0, z: 0.8 },
      pointFilter: 'all',
      familyBranch: 'both',
      elapsedSec: 2.5,
    });

    // All three equilibrium anchors should be visible with finite world coordinates
    expect(overlay.anchorSnapshots.length).toBe(3);
    for (const snap of overlay.anchorSnapshots) {
      expect(snap.visible).toBe(true);
      expect(Number.isFinite(snap.position.x)).toBe(true);
      expect(Number.isFinite(snap.position.y)).toBe(true);
      expect(Number.isFinite(snap.position.z)).toBe(true);
    }

    // Filter down to L2 Northern family only
    overlay.update({
      configKey: 'solar:earth',
      muPhys: 3.003e-6,
      visualHillRatio: 0.14,
      planetPos: { x: 24, y: 0, z: 0 },
      planetAheadPos: { x: 23.98, y: 0, z: 0.8 },
      pointFilter: 'L2',
      familyBranch: 'northern',
      elapsedSec: 3.0,
    });

    const snapL1 = overlay.anchorSnapshots.find((a) => a.pointId === 'L1')!;
    const snapL2 = overlay.anchorSnapshots.find((a) => a.pointId === 'L2')!;
    const snapL3 = overlay.anchorSnapshots.find((a) => a.pointId === 'L3')!;
    expect(snapL1.visible).toBe(false);
    expect(snapL2.visible).toBe(true);
    expect(snapL3.visible).toBe(false);

    const l2NorthBucket = overlay.root.getObjectByName('halo-bucket-L2-northern');
    const l2SouthBucket = overlay.root.getObjectByName('halo-bucket-L2-southern');
    const l1NorthBucket = overlay.root.getObjectByName('halo-bucket-L1-northern');
    expect(l2NorthBucket?.visible).toBe(true);
    expect(l2SouthBucket?.visible).toBe(false);
    expect(l1NorthBucket?.visible).toBe(false);

    expect(() => overlay.dispose()).not.toThrow();
  });
});

describe('Dynamic surface material system (Procedural vs. Real-World Planetary Albedo Maps)', () => {
  it('registers all 8 Solar System planets and 11 major moons with calibrated albedo telemetry', () => {
    expect(MAJOR_ALBEDO_PLANET_IDS.length).toBe(8);
    expect(MAJOR_ALBEDO_MOON_IDS.length).toBe(11);

    for (const id of [...MAJOR_ALBEDO_PLANET_IDS, ...MAJOR_ALBEDO_MOON_IDS]) {
      const desc = getPlanetaryAlbedoDescriptor(id);
      expect(desc).not.toBeNull();
      expect(desc!.geometricAlbedo).toBeGreaterThan(0);
      expect(desc!.bondAlbedo).toBeGreaterThan(0);
      expect(desc!.missionSource.length).toBeGreaterThan(5);
      expect(desc!.pbrCalibration.roughness).toBeGreaterThan(0);
      expect(desc!.pbrCalibration.roughness).toBeLessThanOrEqual(1);
    }

    // Real NASA-3D-Resources photographic equirectangular maps for Earth, Jupiter, Saturn (no bundled non-NASA files)
    for (const photoId of ['earth', 'jupiter', 'saturn']) {
      const desc = PLANETARY_ALBEDO_CATALOG[photoId];
      expect(desc.mapKind).toBe('photographic');
      expect(desc.assetUrl).toMatch(/^\/api\/nasa-3d\//);
    }
    // Mercury & Uranus use self-hosted Solar System Scope CC BY 4.0 textures (local-first, procedural fallback if missing)
    for (const sscId of ['mercury', 'uranus']) {
      const desc = PLANETARY_ALBEDO_CATALOG[sscId];
      expect(desc.mapKind).toBe('photographic');
      expect(desc.assetUrl).toBe(`/textures/ssc/2k_${sscId}.jpg`);
      expect(desc.missionSource).toContain('CC BY 4.0');
    }

    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const trappist = STAR_SYSTEMS.find((s) => s.id === 'trappist1')!;
    const solarCov = getSystemAlbedoCoverage(solar);
    expect(solarCov.supportedPlanets).toBe(8);
    expect(solarCov.supportedMoons).toBe(11);
    expect(solarCov.supportedCount).toBe(19);

    const trapCov = getSystemAlbedoCoverage(trappist);
    expect(trapCov.supportedCount).toBe(0);

    expect(formatAlbedoValue(0.367)).toBe('0.367');
    expect(formatAlbedoValue(Number.NaN)).toBe('—');
  });

  it('resolves global material source, per-body overrides, and exoplanet procedural fallback', () => {
    expect(resolveEffectiveMaterialSource('earth', 'procedural', {})).toBe('procedural');
    expect(resolveEffectiveMaterialSource('earth', 'albedo-map', {})).toBe('albedo-map');
    expect(resolveEffectiveMaterialSource('moon', 'albedo-map', {})).toBe('albedo-map');

    // Per-body overrides win for supported Solar System bodies
    expect(
      resolveEffectiveMaterialSource('earth', 'albedo-map', { earth: 'procedural' })
    ).toBe('procedural');
    expect(
      resolveEffectiveMaterialSource('mars', 'procedural', { mars: 'albedo-map' })
    ).toBe('albedo-map');

    // Exoplanets always fall back to procedural even when global or override requests albedo-map
    expect(resolveEffectiveMaterialSource('trappist-e', 'albedo-map', {})).toBe('procedural');
    expect(
      resolveEffectiveMaterialSource('kepler186-f', 'albedo-map', {
        'kepler186-f': 'albedo-map',
      })
    ).toBe('procedural');
  });

  it('dynamically swaps planet and moon Three.js PBR materials between procedural, albedo-map, and false-albedo cleanly', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar')!;
    const earthData = solar.planets.find((p) => p.id === 'earth')!;
    const moonSpec = earthData.moons![0];

    const procMap = new THREE.DataTexture(new Uint8Array([10, 20, 30, 255]), 1, 1);
    const procBump = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    const procRough = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);
    const falseMap = new THREE.DataTexture(new Uint8Array([255, 80, 40, 255]), 1, 1);
    const moonProcMap = new THREE.DataTexture(new Uint8Array([160, 160, 160, 255]), 1, 1);

    const surfaceMat = new THREE.MeshStandardMaterial({
      map: procMap,
      bumpMap: procBump,
      bumpScale: 0.045,
      roughnessMap: procRough,
      roughness: 1.0,
      metalness: 0.0,
    });
    const cloudMat = new THREE.MeshStandardMaterial({ opacity: 0.56, transparent: true });
    const atmoMat = new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: 0.42 } } });
    const nightUniform = { value: 1.0 };

    const mockPlanet = {
      data: earthData,
      surfaceMesh: new THREE.Mesh(new THREE.BufferGeometry(), surfaceMat),
      cloudMesh: new THREE.Mesh(new THREE.BufferGeometry(), cloudMat),
      atmosphereMesh: new THREE.Mesh(new THREE.BufferGeometry(), atmoMat),
      trueColorMap: procMap,
      proceduralBumpMap: procBump,
      proceduralRoughnessMap: procRough,
      getFalseAlbedoMap: () => falseMap,
      baseBumpScale: 0.045,
      baseRoughness: 1.0,
      baseMetalness: 0.0,
      baseCloudOpacity: 0.56,
      baseAtmosphereOpacity: 0.42,
      baseEmissiveIntensity: 0,
      isLava: false,
      appliedSurfaceMode: 'true-color' as const,
      appliedMaterialSource: 'procedural' as const,
      appliedAlbedoVersion: -1,
      nightLightsUniform: nightUniform,
    } as unknown as BuiltPlanet;

    const moonMat = new THREE.MeshStandardMaterial({ map: moonProcMap, roughness: 0.9, metalness: 0 });
    const mockMoon = {
      spec: moonSpec,
      mesh: new THREE.Mesh(new THREE.BufferGeometry(), moonMat),
      proceduralMap: moonProcMap,
      baseRoughness: 0.9,
      appliedMaterialSource: 'procedural' as const,
      appliedAlbedoVersion: -1,
    } as unknown as BuiltMoon;

    const manager = new PlanetaryAlbedoTextureManager(4);

    // 1. Switch Earth & Luna to Real-World Planetary Albedo Map
    applyPlanetSurfaceMaterial(mockPlanet, 'true-color', 'albedo-map', manager);
    expect(surfaceMat.map).not.toBe(procMap);
    expect(surfaceMat.bumpMap).not.toBe(procBump);
    expect(surfaceMat.roughnessMap).not.toBe(procRough);
    expect(cloudMat.opacity).toBeCloseTo(
      0.56 * PLANETARY_ALBEDO_CATALOG.earth.pbrCalibration.cloudOpacityFactor,
      5
    );
    expect(nightUniform.value).toBe(1.0);

    applyMoonSurfaceMaterial(mockMoon, 'albedo-map', manager);
    expect(moonMat.map).not.toBe(moonProcMap);
    expect(moonMat.bumpMap).not.toBeNull();
    expect(moonMat.roughnessMap).not.toBeNull();

    // 2. False-color albedo mode temporarily overrides surface & suppresses night lights
    applyPlanetSurfaceMaterial(mockPlanet, 'false-albedo', 'albedo-map', manager);
    expect(surfaceMat.map).toBe(falseMap);
    expect(nightUniform.value).toBe(0.0);

    // 3. Returning to procedural restores exact original procedural textures & base properties
    applyPlanetSurfaceMaterial(mockPlanet, 'true-color', 'procedural', manager);
    expect(surfaceMat.map).toBe(procMap);
    expect(surfaceMat.bumpMap).toBe(procBump);
    expect(surfaceMat.roughnessMap).toBe(procRough);
    expect(surfaceMat.bumpScale).toBeCloseTo(0.045, 6);
    expect(cloudMat.opacity).toBeCloseTo(0.56, 6);
    expect(nightUniform.value).toBe(1.0);

    applyMoonSurfaceMaterial(mockMoon, 'procedural', manager);
    expect(moonMat.map).toBe(moonProcMap);
    expect(moonMat.bumpMap).toBeNull();
    expect(moonMat.roughnessMap).toBeNull();
    expect(moonMat.roughness).toBeCloseTo(0.9, 6);

    expect(() => manager.dispose()).not.toThrow();
    procMap.dispose();
    procBump.dispose();
    procRough.dispose();
    falseMap.dispose();
    moonProcMap.dispose();
    surfaceMat.dispose();
    cloudMat.dispose();
    atmoMat.dispose();
    moonMat.dispose();
  });
});

describe('Perceptual critically-damped time-scale easing engine', () => {
  it('round-trips signed speeds through asinh perceptual space and logarithmic slider mapping', () => {
    for (const v of [0, 0.05, -0.05, 0.2, 1, -10, 60, 365.25, -730]) {
      expect(perceptualToTimeScale(timeScaleToPerceptual(v))).toBeCloseTo(v, 8);
    }
    for (const s of [0.05, 0.2, 1, 10, 60, 365.25, 730]) {
      expect(sliderToSpeed(speedToSlider(s))).toBeCloseTo(s, 6);
    }
    expect(formatTimeScale(0.2)).toBe('0.20 d/s');
    expect(formatTimeScale(5.0)).toBe('5.0 d/s');
    expect(formatTimeScale(60)).toBe('60 d/s');
    expect(formatTimeScale(365.25)).toBe('1.0 yr/s');
    expect(formatTimeScale(-365.25)).toBe('-1.0 yr/s');
  });

  it('accelerates smoothly across orders of magnitude without frame-1 lurch or overshoot', () => {
    const easer = createTimeScaleEaserState(0.2);
    const dt = 1 / 60;
    const samples: number[] = [];

    for (let i = 0; i < 120; i++) {
      samples.push(stepTimeScaleEaser(easer, 365.25, dt));
    }

    // Frame 1 from rest has gentle C1 acceleration (never jumping to 30+ d/s like linear lerp)
    expect(samples[0]).toBeGreaterThan(0.2);
    expect(samples[0]).toBeLessThan(0.35);

    // Strictly monotonic, zero overshoot
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1] - 1e-9);
      expect(samples[i]).toBeLessThanOrEqual(365.25 + 1e-9);
    }

    // Converges cleanly to exact target within 2 seconds
    expect(easer.isSettled).toBe(true);
    expect(easer.currentSpeed).toBe(365.25);
  });

  it('smoothly reverses direction through zero, coasts to pause, and honors reducedMotion', () => {
    // Forward -> Reverse (+60 d/s -> -60 d/s) passes monotonically through 0 without overshoot
    const revEaser = createTimeScaleEaserState(60);
    let prev = 60;
    let crossedZero = false;
    for (let i = 0; i < 160; i++) {
      const next = stepTimeScaleEaser(revEaser, -60, 1 / 60);
      expect(next).toBeLessThanOrEqual(prev + 1e-9);
      expect(next).toBeGreaterThanOrEqual(-60 - 1e-9);
      if (prev > 0 && next <= 0) crossedZero = true;
      prev = next;
    }
    expect(crossedZero).toBe(true);
    expect(revEaser.isSettled).toBe(true);
    expect(revEaser.currentSpeed).toBe(-60);

    // Pause coasting (+60 d/s -> 0) smoothly brakes to exact zero
    const pauseEaser = createTimeScaleEaserState(60);
    const firstBrake = stepTimeScaleEaser(pauseEaser, 0, 1 / 60, { smoothTimeSec: 0.13 });
    expect(firstBrake).toBeGreaterThan(20);
    expect(firstBrake).toBeLessThan(60);
    for (let i = 0; i < 120; i++) {
      stepTimeScaleEaser(pauseEaser, 0, 1 / 60, { smoothTimeSec: 0.13 });
    }
    expect(pauseEaser.isSettled).toBe(true);
    expect(pauseEaser.currentSpeed).toBe(0);

    // Reduced-motion mode and explicit snapTimeScaleEaser settle immediately
    const rmEaser = createTimeScaleEaserState(1);
    const snapped = stepTimeScaleEaser(rmEaser, 365.25, 1 / 60, { reducedMotion: true });
    expect(snapped).toBe(365.25);
    expect(rmEaser.isSettled).toBe(true);

    snapTimeScaleEaser(rmEaser, 0);
    expect(rmEaser.currentSpeed).toBe(0);
    expect(rmEaser.velocityU).toBe(0);
  });
});










