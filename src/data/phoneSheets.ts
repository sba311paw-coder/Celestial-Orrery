/**
 * Every sheet, card and panel that can open on a phone. docs/phone-sheet-rules.md has the rules.
 * The ids are typed into the shells, so a new sheet must be listed here before it compiles, and
 * prompt38SheetConsistency.test.ts then checks it.
 *
 * shell: 'dock' = DockMenuPanel, 'card' = the HudBottomSheet cards (ids match App's panel ids),
 * 'modal' = ModalFrame, 'own' = draws itself and uses usePhoneSheet.
 */
export type PhoneSheetShell = 'dock' | 'card' | 'modal' | 'own';

const sheets = <S extends PhoneSheetShell, I extends string>(
  shell: S,
  list: readonly (readonly [I, string, string])[]
) => list.map(([id, label, file]) => ({ id, label, file, shell }));

const DOCK = sheets('dock', [
  ['goto', 'Go to', 'DockMenuBar'],
  ['time', 'Time', 'DockMenuBar'],
  ['view', 'View', 'DockMenuBar'],
  ['layers', 'Layers', 'DockMenuBar'],
  ['more', 'More', 'DockMenuBar'],
  ['look', 'Look', 'LookMenuPanel'],
  ['cameraSpring', 'Camera spring', 'BottomControlDock'],
  ['orbitColors', 'Orbit colours', 'BottomControlDock'],
  ['speedPresets', 'Speed presets', 'BottomControlDock'],
  ['arHub', 'AR Spatial', 'BottomControlDock'],
  ['vrEnv', 'VR Office', 'BottomControlDock'],
]);

const CARD = sheets('card', [
  ['telemetry', 'Sol System, planet and moon cards', 'TelemetryCard'],
  ['nasaCraft', 'Spacecraft cards', 'NasaSpacecraftInspectorCard'],
  ['voyager', 'Voyager card', 'VoyagerMissionPanel'],
  ['voyage', 'A Celestial Voyage', 'CelestialVoyageOverlay'],
  ['interior', 'Planet interior', 'PlanetInteriorOverlay'],
  ['biosignatures', 'Bio-signatures', 'BiosignatureOverlay'],
  ['perturbation', 'Orbital perturbations', 'OrbitalPerturbationOverlay'],
  ['lagrangeSparklines', 'L1–L5 potential', 'LagrangePotentialSparklineOverlay'],
  ['resonanceChains', 'Resonance chains', 'ResonanceChainOverlay'],
  ['periodHistogram', 'Period histogram', 'PeriodHistogramOverlay'],
  ['starCluster', 'Star cluster', 'StarClusterPanel'],
  ['liveEclipse', 'Live eclipse data', 'LiveEclipsePanel'],
  ['beltAsteroid', 'Belt asteroid', 'BeltAsteroidInspectorCard'],
  ['galaxy', 'Galaxy explorer', 'GalaxyExplorerPanel'],
  ['discovery', 'Discovery mode', 'DiscoveryPanel'],
  ['parallax', 'Parallax view', 'ParallaxPanel'],
  ['moonPhases', 'Moon phases', 'MoonPhasesPanel'],
]);

const MODAL = sheets('modal', [
  ['shareQr', 'Share / QR', 'ShareQrModal'],
  ['compare', 'Compare systems', 'SystemComparisonModal'],
  ['lightCurve', 'Light curve', 'LightCurveModal'],
  ['transitSnr', 'Transit SNR', 'TransitSnrOverlay'],
  ['surface3d', 'Surface 3D', 'ExoplanetSurfaceModal'],
  ['hzChart', 'HZ chart', 'HabitableZoneChartModal'],
  ['blackHole', 'Black hole close-up', 'BlackHoleCloseUpModal'],
  ['glossary', 'Glossary', 'GlossaryModal'],
  ['transitLog', 'Transit event log', 'TransitEventLogModal'],
  ['notes', 'Reference notes', 'SolarSystemNotesModal'],
  ['chemicalComposition', 'Chemical composition', 'ChemicalCompositionModal'],
  ['exoplanetArchive', 'Exoplanet archive', 'ExoplanetArchiveModal'],
  ['shortcuts', 'Keyboard shortcuts', 'KeyboardShortcutsModal'],
  ['exportData', 'Export orbital data', 'OrbitalExportModal'],
  ['beyondGalaxies', 'Beyond the galaxies', 'BeyondGalaxiesModal'],
  ['extraDimensions', 'Extra dimensions', 'ExtraDimensionsModal'],
  ['xrGuide', 'VR / AR setup guide', 'XrSetupGuideModal'],
  ['installGuide', 'Install guide', 'PWAInstallButton'],
]);

const OWN = sheets('own', [
  ['menu', 'Menu', 'App'],
  ['search', 'Search', 'App'],
  ['events', 'Events', 'OrbitalEventTicker'],
  ['starCard', 'Star card', 'StarDetailsCard'],
  ['fastForward', 'Fast forward', 'FastForwardEventPanel'],
  ['customBodies', 'Custom asteroids and comets', 'CustomBodiesPanel'],
  ['closeApproaches', 'Close approaches', 'CloseApproachesPanel'],
  ['doppler', 'Doppler shift bar', 'DopplerSpectrographBar'],
  ['scaleComparison', 'Scale comparison', 'ScaleComparisonOverlay'],
  ['potentialWell', 'Potential well', 'LagrangePotentialOverlay'],
  ['lightingFineTune', 'Lighting fine-tune', 'BottomControlDock'],
  ['voice', 'Voice commands', 'VoiceCommandControl'],
  ['photoViewer', 'NASA photo viewer', 'RealAstronomyPhotoCard'],
  ['galleryViewer', 'Galaxy photo viewer', 'GalaxyRealImagesStrip'],
  ['romanViewer', 'Roman image viewer', 'RomanFirstImages'],
]);

export const PHONE_SHEETS = [...DOCK, ...CARD, ...MODAL, ...OWN];

type IdOf<T extends readonly { id: string }[]> = T[number]['id'];
export type DockSheetId = IdOf<typeof DOCK>;
export type ModalSheetId = IdOf<typeof MODAL>;
export type OwnSheetId = IdOf<typeof OWN>;
