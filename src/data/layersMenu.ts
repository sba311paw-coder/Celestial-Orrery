import { BooleanDisplaySettingKey, OrreryDisplaySettings } from '../types/displaySettings';

export type LayerSectionId =
  | 'on-now'
  | 'orbits-labels'
  | 'planets'
  | 'gravity'
  | 'lagrange'
  | 'motion'
  | 'resonances'
  | 'sky-beyond'
  | 'missions';

export type LayerItemKind = 'toggle' | 'action' | 'slider' | 'segmented';

export type LayerActionId = 'orbit-colors' | 'custom-orbits';

export type LayerCallbackId = 'eclipseAutoSlow';

export interface LayerSectionMeta {
  id: Exclude<LayerSectionId, 'on-now'>;
  title: string;
}

export interface LayerMenuItem {
  id: string;
  label: string;
  section: Exclude<LayerSectionId, 'on-now'>;
  shortcut?: string;
  description: string;
  kind: LayerItemKind;
  settingKey?: BooleanDisplaySettingKey;
  callbackId?: LayerCallbackId;
  actionId?: LayerActionId;
  /** True for core orientation layers kept on by "Turn all off" (Orbits, Labels). */
  preserveOnTurnAllOff?: boolean;
}

/** Fixed display order of static sections inside the Layers menu (after dynamic "On now"). */
export const LAYER_SECTIONS: readonly LayerSectionMeta[] = [
  { id: 'orbits-labels', title: 'Orbits & labels' },
  { id: 'planets', title: 'Planets' },
  { id: 'gravity', title: 'Gravity' },
  { id: 'lagrange', title: 'Lagrange points' },
  { id: 'motion', title: 'Motion' },
  { id: 'resonances', title: 'Resonances' },
  { id: 'sky-beyond', title: 'Sky & beyond' },
  { id: 'missions', title: 'Missions' },
] as const;

/**
 * Single source of truth for every toggle, slider, and dialog action in the Layers menu.
 * Dynamic Lighting (Y) and Ambient Starlight (A) intentionally remain in the dock for the Look menu.
 */
export const LAYER_MENU_ITEMS: readonly LayerMenuItem[] = [
  // Orbits & labels (11)
  {
    id: 'orbits',
    label: 'Orbits',
    section: 'orbits-labels',
    shortcut: 'O',
    description: 'Show elliptical orbital path rings around the host star',
    kind: 'toggle',
    settingKey: 'showOrbits',
    preserveOnTurnAllOff: true,
  },
  {
    id: 'trails',
    label: 'Trails',
    section: 'orbits-labels',
    shortcut: 'T',
    description: 'Draw swept orbital motion trails behind moving bodies',
    kind: 'toggle',
    settingKey: 'showTrails',
  },
  {
    id: 'fade-orbit',
    label: 'Fade Orbit',
    section: 'orbits-labels',
    shortcut: 'Shift+O',
    description: 'Gradually fade older orbital path and trail segments',
    kind: 'toggle',
    settingKey: 'fadeOrbit',
  },
  {
    id: 'depth-fade',
    label: 'Depth Fade',
    section: 'orbits-labels',
    shortcut: 'Shift+D',
    description: 'Fade orbit trails and paths with camera distance',
    kind: 'toggle',
    settingKey: 'depthFadeTrails',
  },
  {
    id: 'labels',
    label: 'Labels',
    section: 'orbits-labels',
    shortcut: 'L',
    description: 'Show planet, star, and key landmark names in the scene',
    kind: 'toggle',
    settingKey: 'showLabels',
    preserveOnTurnAllOff: true,
  },
  {
    id: 'hz-band',
    label: 'HZ Band',
    section: 'orbits-labels',
    shortcut: 'Z',
    description: 'Highlight liquid-water habitable zone bands around the star',
    kind: 'toggle',
    settingKey: 'showHabitableZone',
  },
  {
    id: 'dial',
    label: 'Dial',
    section: 'orbits-labels',
    shortcut: 'D',
    description: 'Show the degree compass ring around the ecliptic plane',
    kind: 'toggle',
    settingKey: 'showOrreryDial',
  },
  {
    id: 'ecliptic-grid',
    label: 'Ecliptic Grid',
    section: 'orbits-labels',
    shortcut: 'E',
    description: 'Overlay the polar ecliptic reference grid and AU rings',
    kind: 'toggle',
    settingKey: 'showEclipticGrid',
  },
  {
    id: 'ideal-circle',
    label: 'Ideal Circle',
    section: 'orbits-labels',
    description: 'Overlay dashed circular reference rings to compare eccentricity',
    kind: 'toggle',
    settingKey: 'showCircularOrbits',
  },
  {
    id: 'orbit-colors',
    label: 'Orbit Colors...',
    section: 'orbits-labels',
    description: 'Customize planetary orbital path and trail colors',
    kind: 'action',
    actionId: 'orbit-colors',
  },
  {
    id: 'custom-orbits',
    label: 'Custom Orbits...',
    section: 'orbits-labels',
    description: 'Enter Keplerian elements for custom asteroids or comets',
    kind: 'action',
    actionId: 'custom-orbits',
  },

  // Planets (6)
  {
    id: 'show-rings',
    label: 'Show Rings',
    section: 'planets',
    shortcut: 'I',
    description: 'Procedural 3D ring systems for gas and ice giants',
    kind: 'toggle',
    settingKey: 'showRings',
  },
  {
    id: 'planet-interior',
    label: 'Planet Interior',
    section: 'planets',
    shortcut: 'Shift+Q',
    description: 'Cutaway core, mantle, and crust layers on selected planets',
    kind: 'toggle',
    settingKey: 'showPlanetInterior',
  },
  {
    id: 'bio-signatures',
    label: 'Bio-Signatures',
    section: 'planets',
    shortcut: 'Shift+Z',
    description: 'Atmospheric bio-signature indicators for habitable exoplanets',
    kind: 'toggle',
    settingKey: 'showBiosignatures',
  },
  {
    id: 'show-rotation',
    label: 'Show Rotation',
    section: 'planets',
    shortcut: ';',
    description: '3D sidereal spin axis and day/night terminator cycle',
    kind: 'toggle',
    settingKey: 'showRotation',
  },
  {
    id: 'show-spectral-classes',
    label: 'Show Spectral Classes',
    section: 'planets',
    shortcut: 'Q',
    description: 'Color-coded spectral classification halos around stars',
    kind: 'toggle',
    settingKey: 'showSpectralClasses',
  },
  {
    id: 'surface-color-mode',
    label: 'Surface colours',
    section: 'planets',
    shortcut: 'M',
    description: 'True colour or false colour albedo mapping on planet surfaces',
    kind: 'segmented',
  },

  // Gravity (5)
  {
    id: 'gravity-well',
    label: 'Gravity Well',
    section: 'gravity',
    shortcut: 'F',
    description: '3D spacetime curvature gravity wells around massive bodies',
    kind: 'toggle',
    settingKey: 'showGravityWell',
  },
  {
    id: 'hill-sphere',
    label: 'Hill Sphere',
    section: 'gravity',
    shortcut: 'K',
    description: 'Hill sphere, Roche lobe, and sphere-of-influence boundaries',
    kind: 'toggle',
    settingKey: 'showHillSphere',
  },
  {
    id: 'stability-heatmap',
    label: 'Stability Heatmap',
    section: 'gravity',
    shortcut: ',',
    description: 'Hill sphere stability gradient from blue basin to red Roche limit',
    kind: 'toggle',
    settingKey: 'showStabilityHeatmap',
  },
  {
    id: 'tidal-forces',
    label: 'Tidal Forces',
    section: 'gravity',
    shortcut: 'Shift+T',
    description: '3D tidal force vectors from the star and moons on the focused planet',
    kind: 'toggle',
    settingKey: 'showTidalForces',
  },
  {
    id: 'collision-proximity',
    label: 'Collision Proximity',
    section: 'gravity',
    shortcut: 'Shift+C',
    description: 'Distance markers for close-approach and instability thresholds',
    kind: 'toggle',
    settingKey: 'showCollisionProximity',
  },

  // Lagrange points (8)
  {
    id: 'lagrange-points',
    label: 'L1–L5 Points',
    section: 'lagrange',
    shortcut: 'G',
    description: 'L1–L5 Lagrange gravitational stability points',
    kind: 'toggle',
    settingKey: 'showLagrangePoints',
  },
  {
    id: 'sun-earth-lagrange',
    label: 'Sun–Earth L1–L5',
    section: 'lagrange',
    shortcut: 'Shift+G',
    description: 'Sun–Earth L1–L5 marker icons in the Solar System',
    kind: 'toggle',
    settingKey: 'showSunEarthLagrange',
  },
  {
    id: 'l4-l5-labels',
    label: 'L4/L5 Labels',
    section: 'lagrange',
    description: 'Persistent camera-facing L4 and L5 Trojan labels',
    kind: 'toggle',
    settingKey: 'showL4L5Labels',
  },
  {
    id: 'lagrange-contours',
    label: 'L1–L5 Contours',
    section: 'lagrange',
    shortcut: 'J',
    description: 'Dynamic L1–L5 stability contour plots around giants and star',
    kind: 'toggle',
    settingKey: 'showLagrangeContours',
  },
  {
    id: 'lagrange-path',
    label: 'Lagrange Path',
    section: 'lagrange',
    shortcut: 'Shift+J',
    description: 'Mission trajectory and stability regions through Lagrange points',
    kind: 'toggle',
    settingKey: 'showLagrangePath',
  },
  {
    id: 'halo-orbits',
    label: 'Halo Orbits',
    section: 'lagrange',
    shortcut: 'Shift+H',
    description: '3D Northern and Southern Halo orbits around L1, L2, and L3',
    kind: 'toggle',
    settingKey: 'showHaloOrbits',
  },
  {
    id: 'lagrange-sparklines',
    label: 'L1–L5 Sparklines',
    section: 'lagrange',
    shortcut: 'Shift+K',
    description: '100-orbit L1–L5 potential sparklines and planetary correlations',
    kind: 'toggle',
    settingKey: 'showLagrangeSparklines',
  },
  {
    id: 'crossing-glow',
    label: 'Crossing Glow',
    section: 'lagrange',
    description: 'Glow intensity for Lagrange threshold crossing indicators',
    kind: 'slider',
  },

  // Motion (5)
  {
    id: 'velocity-vectors',
    label: 'Velocity Vectors',
    section: 'motion',
    shortcut: 'W',
    description: 'Velocity vector arrow and trail for the focused planet',
    kind: 'toggle',
    settingKey: 'showVelocityVectors',
  },
  {
    id: 'all-velocity-vectors',
    label: 'All Velocity Vectors',
    section: 'motion',
    shortcut: 'Shift+W',
    description: '3D velocity vectors showing direction and speed for all bodies',
    kind: 'toggle',
    settingKey: 'showAllVelocityVectors',
  },
  {
    id: 'light-delay',
    label: 'Light Delay',
    section: 'motion',
    shortcut: '.',
    description: 'Finite light-travel delay shifting planets to apparent positions',
    kind: 'toggle',
    settingKey: 'lightTravelDelay',
  },
  {
    id: 'parallax-view',
    label: 'Parallax View',
    section: 'motion',
    shortcut: 'P',
    description: 'Stellar parallax displacement visualization',
    kind: 'toggle',
    settingKey: 'parallaxView',
  },
  {
    id: 'eclipse-slow-mo',
    label: 'Eclipse Slow-Mo',
    section: 'motion',
    description: 'Auto-slow playback during live solar or lunar eclipses',
    kind: 'toggle',
    callbackId: 'eclipseAutoSlow',
  },

  // Resonances (5)
  {
    id: 'resonances',
    label: 'Resonances',
    section: 'resonances',
    shortcut: 'X',
    description: 'Orbital resonance beams and conjunction indicators',
    kind: 'toggle',
    settingKey: 'showResonances',
  },
  {
    id: 'resonance-map',
    label: 'Resonance Map',
    section: 'resonances',
    shortcut: 'Shift+X',
    description: 'Color-coded 3D map of stable orbital resonance arcs',
    kind: 'toggle',
    settingKey: 'showResonanceMap',
  },
  {
    id: 'resonance-chains',
    label: 'Resonance Chains',
    section: 'resonances',
    shortcut: 'Shift+R',
    description: 'Animated dashed lines linking coupled resonance chains',
    kind: 'toggle',
    settingKey: 'showResonanceChains',
  },
  {
    id: 'period-histogram',
    label: 'Period Histogram',
    section: 'resonances',
    shortcut: 'Shift+P',
    description: 'Relative orbital periods and harmonic ratios overlay',
    kind: 'toggle',
    settingKey: 'showPeriodHistogram',
  },
  {
    id: 'perturbations-n-body',
    label: 'Perturbations (N-Body)',
    section: 'resonances',
    shortcut: 'Shift+N',
    description: 'N-body, J2 oblateness, and 1PN relativistic perturbations',
    kind: 'toggle',
    settingKey: 'showPerturbationAnalysis',
  },

  // Sky & beyond (6)
  {
    id: 'constellations-and-stars',
    label: 'Constellations & Stars',
    section: 'sky-beyond',
    shortcut: 'U',
    description: 'Full-sky constellation names, asterism lines, and major stars',
    kind: 'toggle',
    settingKey: 'showConstellations',
  },
  {
    id: 'celestial-sphere',
    label: 'Celestial Sphere',
    section: 'sky-beyond',
    shortcut: 'Shift+A',
    description: '3D RA/Dec celestial sphere graticule and Galactic Plane frame',
    kind: 'toggle',
    settingKey: 'showCelestialSphere',
  },
  {
    id: 'star-cluster',
    label: 'Star Cluster',
    section: 'sky-beyond',
    shortcut: '\\',
    description: 'Neighboring stars background layer for interstellar navigation',
    kind: 'toggle',
    settingKey: 'starClusterView',
  },
  {
    id: 'galaxy-local-group',
    label: 'Galaxy & Local Group',
    section: 'sky-beyond',
    shortcut: 'Shift+\\',
    description: '3D Milky Way Galaxy and neighboring galaxies view',
    kind: 'toggle',
    settingKey: 'galaxyView',
  },
  {
    id: 'heliopause',
    label: 'Heliopause',
    section: 'sky-beyond',
    shortcut: 'B',
    description: 'Heliopause and termination shock spherical boundary',
    kind: 'toggle',
    settingKey: 'showHeliopause',
  },
  {
    id: 'voyager-1-2',
    label: 'Voyager 1 & 2',
    section: 'sky-beyond',
    description: 'NASA/JPL Voyager 1 & 2 live interstellar trajectories',
    kind: 'toggle',
    settingKey: 'showVoyagerTrajectories',
  },

  // Missions (3)
  {
    id: 'solar-ejecta',
    label: 'Solar Ejecta',
    section: 'missions',
    description: 'Radial coronal mass ejection plasma shells from the host star',
    kind: 'toggle',
    settingKey: 'showSolarEjecta',
  },
  {
    id: 'gravity-assist',
    label: 'Gravity Assist',
    section: 'missions',
    description: 'Color-coded hyperbolic slingshot transfer arcs and flyby nodes',
    kind: 'toggle',
    settingKey: 'showGravityAssist',
  },
  {
    id: 'doppler-shift',
    label: 'Doppler Shift',
    section: 'missions',
    description: 'Camera line-of-sight blueshift and redshift velocity spectrum',
    kind: 'toggle',
    settingKey: 'showDopplerShift',
  },
] as const;

/**
 * Case-insensitive search across label, description, and keyboard shortcut.
 */
export function filterLayerItems(
  items: readonly LayerMenuItem[],
  query: string
): LayerMenuItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...items];
  return items.filter((item) => {
    const labelMatch = item.label.toLowerCase().includes(normalized);
    const descMatch = item.description.toLowerCase().includes(normalized);
    const shortcutMatch = item.shortcut
      ? item.shortcut.toLowerCase().includes(normalized)
      : false;
    return labelMatch || descMatch || shortcutMatch;
  });
}

export function isLayerItemActive(
  item: LayerMenuItem,
  settings: OrreryDisplaySettings,
  eclipseAutoSlow = false
): boolean {
  if (item.kind === 'segmented' && item.id === 'surface-color-mode') {
    return settings.surfaceColorMode === 'false-albedo';
  }
  if (item.kind !== 'toggle') return false;
  if (item.settingKey) return Boolean(settings[item.settingKey]);
  if (item.callbackId === 'eclipseAutoSlow') return eclipseAutoSlow;
  return false;
}

export function countActiveLayers(
  settings: OrreryDisplaySettings,
  options?: { eclipseAutoSlow?: boolean; hasEclipseAutoSlow?: boolean; hasCustomBodies?: boolean }
): number {
  let count = 0;
  for (const item of LAYER_MENU_ITEMS) {
    if (item.kind === 'segmented' && item.id === 'surface-color-mode') {
      if (settings.surfaceColorMode === 'false-albedo') count += 1;
      continue;
    }
    if (item.kind !== 'toggle') continue;
    if (item.callbackId === 'eclipseAutoSlow' && options?.hasEclipseAutoSlow === false) continue;
    if (isLayerItemActive(item, settings, Boolean(options?.eclipseAutoSlow))) {
      count += 1;
    }
  }
  return count;
}

/**
 * Build a partial displaySettings patch turning off every optional boolean layer
 * while preserving core orientation layers (Orbits and Labels).
 */
export function getTurnAllOffPatch(): Partial<OrreryDisplaySettings> {
  const patch: Partial<OrreryDisplaySettings> = {};
  for (const item of LAYER_MENU_ITEMS) {
    if (item.kind === 'segmented' && item.id === 'surface-color-mode') {
      patch.surfaceColorMode = 'true-color';
      continue;
    }
    if (item.kind !== 'toggle' || !item.settingKey) continue;
    if (item.preserveOnTurnAllOff) continue;
    patch[item.settingKey] = false;
  }
  return patch;
}
