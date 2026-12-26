# Phone sheet rules

Every sheet, card and panel on a phone follows the same rules. Phone means the shorter side is 499px or less. Desktop and iPad are not affected.

## The rules

1. **^ and X.** Every sheet has a v fold button and an X close button, and both work upright and sideways. On phones the X is plain (no box): `ui/ModalFrame` does it for pop-ups, and a sheet that draws its own header uses `SheetCloseButton` from `SheetFold.tsx`.
2. **Folded position.** A folded sheet is a header just above the bottom row (upright: bottom; sideways: bottom right). ^ opens it, v folds it.
3. **Bottom row.** Pause, d/s, Go to, Events and More are always visible and never covered.
4. **One at a time.** Opening a sheet closes or folds the one before it. A pop-up opened from inside a sheet keeps that sheet behind it.
5. **Taps.** Tapping inside a sheet never closes it. Tapping empty sky folds the open sheet, the same way for all sheets. Tapping a planet, orbit line, spacecraft or star selects it; that is not a sky tap.
6. **Keyboard.** No keyboard opens until the search box (or another text box) is tapped, and the box stays visible above the keyboard.
7. **Labels.** Names and leader lines never show through or at the edge of a sheet, and never run off screen. Planet, probe and spacecraft names share one style (font, size, box border, padding, dot), set in `src/data/sceneLabelStyle.ts`. Moon names sit outside their planet's disc (`keepOutDisc` in `src/utils/labelDeclutter.ts`). No planet or moon name sits on another planet. A name moved away from its planet or moon draws a leader line to it. On the Sol System opening view a leader line is never longer than 50 px (the least important name hides first, dwarf planets before planets), and probe and spacecraft names are hidden until the user zooms in or opens a probe (`src/data/openingLabels.ts`).
8. **Top title.** The title matches what is shown.
9. **Opening screen and planet views.** Layer chips stay hidden on the opening screen and on planet views (a planet or one of its moons in focus). The layers themselves keep working.

## Where the behaviour lives

A new sheet should use this, not its own fold or position code.

- `src/data/phoneSheets.ts`: the list of every sheet. The menu, pop-up and self-drawn shells only accept ids from this list (a type error otherwise), and the test checks the card ids against the app.
- `src/data/phoneSheetStack.ts`: one sheet at a time, and the sky tap.
- `src/components/SheetFold.tsx`: fold button, folded header, position.
- Shells: `DockMenuPanel` (bottom-row menus), `HudBottomSheet` (cards), `ui/ModalFrame` (pop-ups). A panel that draws itself calls `usePhoneSheet`.
- `src/data/__tests__/prompt38SheetConsistency.test.ts`: loops the list in both orientations and fails for a sheet that is not registered or breaks a rule.

The tests run without a browser, so they check the shared logic, the markup and the wiring. Layout, covering and taps were checked in a browser at 430x932 and 932x430.

## The sheets (60)

- **Bottom-row menus:** Go to (`DockMenuBar`), Time (`DockMenuBar`), View (`DockMenuBar`), Layers (`DockMenuBar`), More (`DockMenuBar`), Look (`LookMenuPanel`), Camera spring (`BottomControlDock`), Orbit colours (`BottomControlDock`), Speed presets (`BottomControlDock`), AR Spatial (`BottomControlDock`), VR Office (`BottomControlDock`)
- **Cards:** Sol System, planet and moon cards (`TelemetryCard`), Spacecraft cards (`NasaSpacecraftInspectorCard`), Voyager card (`VoyagerMissionPanel`), A Celestial Voyage (`CelestialVoyageOverlay`), Planet interior (`PlanetInteriorOverlay`), Bio-signatures (`BiosignatureOverlay`), Orbital perturbations (`OrbitalPerturbationOverlay`), L1–L5 potential (`LagrangePotentialSparklineOverlay`), Resonance chains (`ResonanceChainOverlay`), Period histogram (`PeriodHistogramOverlay`), Star cluster (`StarClusterPanel`), Live eclipse data (`LiveEclipsePanel`), Belt asteroid (`BeltAsteroidInspectorCard`), Galaxy explorer (`GalaxyExplorerPanel`), Discovery mode (`DiscoveryPanel`), Parallax view (`ParallaxPanel`), Moon phases (`MoonPhasesPanel`)
- **Pop-ups:** Share / QR (`ShareQrModal`), Compare systems (`SystemComparisonModal`), Light curve (`LightCurveModal`), Transit SNR (`TransitSnrOverlay`), Surface 3D (`ExoplanetSurfaceModal`), HZ chart (`HabitableZoneChartModal`), Black hole close-up (`BlackHoleCloseUpModal`), Glossary (`GlossaryModal`), Transit event log (`TransitEventLogModal`), Reference notes (`SolarSystemNotesModal`), Chemical composition (`ChemicalCompositionModal`), Exoplanet archive (`ExoplanetArchiveModal`), Keyboard shortcuts (`KeyboardShortcutsModal`), Export orbital data (`OrbitalExportModal`), Beyond the galaxies (`BeyondGalaxiesModal`), Extra dimensions (`ExtraDimensionsModal`), VR / AR setup guide (`XrSetupGuideModal`), Install guide (`PWAInstallButton`)
- **Self-drawn:** Menu (`App`), Search (`App`), Events (`OrbitalEventTicker`), Star card (`StarDetailsCard`), Fast forward (`FastForwardEventPanel`), Custom asteroids and comets (`CustomBodiesPanel`), Close approaches (`CloseApproachesPanel`), Doppler shift bar (`DopplerSpectrographBar`), Scale comparison (`ScaleComparisonOverlay`), Potential well (`LagrangePotentialOverlay`), Lighting fine-tune (`BottomControlDock`), Voice commands (`VoiceCommandControl`), NASA photo viewer (`RealAstronomyPhotoCard`), Galaxy photo viewer (`GalaxyRealImagesStrip`)

## Left off the list on purpose

| Item | Why |
|---|---|
| Soundscape controls | A section of the Menu that opens and closes under its own row. It has no window of its own. |
| 3D String Theory view, Surface Walk, planet interior full-screen scene | Full-screen views with their own exit. |
| Earlier-locations list under the title | A three-line history list. |
| Events bar filter and alert popovers | iPad and desktop only. |
| Banners, toasts, tooltips | Not sheets. |

## Results

Cell key: **F** failed before this pass and is fixed (browser). **✓** passed (browser). **c** checked in code and tests only. **–** does not apply: the sheet fills the screen above the bottom row, so there is no sky to tap.

Totals over 60 sheets x 8 rules x 2 orientations: 478 ✓, 335 F, 107 c, 40 –. No open fails.

Rule 9 (opening screen chips hidden): ✓ upright, ✓ sideways.

"c" cells, and why:
- The keyboard part of rule 6 ("box stays visible above the keyboard") cannot be run in a desktop browser for any sheet. The cells show only whether a keyboard box grabbed focus by itself. See the hand check.
- Install guide: the headless browser never offers install, and the native app hides it.
- Some cards and pop-ups were opened and checked for ^, X, position and keyboard only; their one-at-a-time, tap, label and title behaviour comes from the shared shell.
- The VR / AR setup guide is hidden in the native app; it was checked in the browser.

### Upright (430x932)

| Sheet | R1 ^ and X | R2 Folded position | R3 Bottom row clear | R4 One at a time | R5 Taps | R6 Keyboard | R7 Labels | R8 Top title |
|---|---|---|---|---|---|---|---|---|
| Go to | ✓ | ✓ | F | F | F | F | ✓ | ✓ |
| Time | ✓ | ✓ | F | F | F | ✓ | ✓ | ✓ |
| View | ✓ | ✓ | F | F | F | ✓ | ✓ | ✓ |
| Layers | ✓ | ✓ | F | F | F | F | ✓ | ✓ |
| More | ✓ | ✓ | F | F | F | ✓ | ✓ | ✓ |
| Look | ✓ | ✓ | F | F | F | ✓ | ✓ | ✓ |
| Camera spring | F | F | F | F | F | ✓ | ✓ | ✓ |
| Orbit colours | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Speed presets | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| AR Spatial | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| VR Office | F | F | F | F | F | ✓ | ✓ | ✓ |
| Sol System, planet and moon cards | ✓ | ✓ | F | F | F | ✓ | ✓ | ✓ |
| Spacecraft cards | ✓ | ✓ | ✓ | F | F | F | ✓ | F |
| Voyager card | ✓ | ✓ | ✓ | F | F | ✓ | ✓ | ✓ |
| A Celestial Voyage | ✓ | ✓ | ✓ | F | F | ✓ | ✓ | ✓ |
| Planet interior | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Bio-signatures | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Orbital perturbations | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| L1–L5 potential | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Resonance chains | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Period histogram | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Star cluster | ✓ | ✓ | ✓ | F | F | ✓ | ✓ | ✓ |
| Live eclipse data | ✓ | ✓ | ✓ | F | F | ✓ | ✓ | ✓ |
| Belt asteroid | ✓ | ✓ | ✓ | c | c | ✓ | c | F |
| Galaxy explorer | ✓ | ✓ | ✓ | F | F | ✓ | F | ✓ |
| Discovery mode | ✓ | ✓ | ✓ | F | F | ✓ | F | ✓ |
| Parallax view | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Moon phases | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Share / QR | F | F | F | F | – | ✓ | F | ✓ |
| Compare systems | F | F | F | F | – | ✓ | F | ✓ |
| Light curve | F | F | F | F | – | ✓ | F | ✓ |
| Transit SNR | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| Surface 3D | F | F | F | F | F | ✓ | F | ✓ |
| HZ chart | F | F | F | F | – | ✓ | F | ✓ |
| Black hole close-up | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| Glossary | F | F | F | F | – | ✓ | F | ✓ |
| Transit event log | F | F | F | F | – | ✓ | F | ✓ |
| Reference notes | F | F | F | F | – | ✓ | F | ✓ |
| Chemical composition | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| Exoplanet archive | F | F | F | F | – | ✓ | F | ✓ |
| Keyboard shortcuts | F | F | F | F | – | ✓ | F | ✓ |
| Export orbital data | F | F | F | F | – | ✓ | F | ✓ |
| Beyond the galaxies | F | F | F | F | – | ✓ | F | ✓ |
| Extra dimensions | ✓ | ✓ | ✓ | c | – | ✓ | c | c |
| VR / AR setup guide | ✓ | ✓ | ✓ | c | – | ✓ | c | c |
| Install guide | c | c | c | c | – | c | c | c |
| Menu | F | F | ✓ | ✓ | F | ✓ | ✓ | ✓ |
| Search | F | F | ✓ | ✓ | ✓ | F | ✓ | ✓ |
| Events | ✓ | ✓ | ✓ | F | F | ✓ | ✓ | ✓ |
| Star card | ✓ | ✓ | ✓ | F | F | ✓ | ✓ | ✓ |
| Fast forward | F | F | ✓ | F | F | ✓ | F | ✓ |
| Custom asteroids and comets | F | F | ✓ | F | – | ✓ | F | ✓ |
| Close approaches | F | F | ✓ | F | – | ✓ | F | ✓ |
| Doppler shift bar | F | F | ✓ | F | F | ✓ | F | ✓ |
| Scale comparison | F | F | ✓ | F | F | ✓ | F | ✓ |
| Potential well | F | F | ✓ | F | F | ✓ | F | ✓ |
| Lighting fine-tune | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Voice commands | F | F | F | c | ✓ | ✓ | c | c |
| NASA photo viewer | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| Galaxy photo viewer | ✓ | ✓ | ✓ | c | – | c | c | c |

### Sideways (932x430)

| Sheet | R1 ^ and X | R2 Folded position | R3 Bottom row clear | R4 One at a time | R5 Taps | R6 Keyboard | R7 Labels | R8 Top title |
|---|---|---|---|---|---|---|---|---|
| Go to | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Time | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| View | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Layers | ✓ | F | F | F | F | F | ✓ | ✓ |
| More | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Look | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Camera spring | F | F | F | F | F | ✓ | ✓ | ✓ |
| Orbit colours | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Speed presets | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| AR Spatial | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| VR Office | F | F | F | F | F | ✓ | ✓ | ✓ |
| Sol System, planet and moon cards | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Spacecraft cards | ✓ | F | F | F | F | F | ✓ | F |
| Voyager card | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| A Celestial Voyage | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Planet interior | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Bio-signatures | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Orbital perturbations | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| L1–L5 potential | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Resonance chains | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Period histogram | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Star cluster | ✓ | F | F | F | F | ✓ | F | ✓ |
| Live eclipse data | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Belt asteroid | ✓ | ✓ | ✓ | c | c | ✓ | c | F |
| Galaxy explorer | ✓ | F | F | F | F | ✓ | F | ✓ |
| Discovery mode | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Parallax view | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Moon phases | ✓ | ✓ | ✓ | c | c | ✓ | c | c |
| Share / QR | F | F | F | F | – | ✓ | F | ✓ |
| Compare systems | F | F | F | F | – | ✓ | F | ✓ |
| Light curve | F | F | F | F | – | ✓ | F | ✓ |
| Transit SNR | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| Surface 3D | F | F | F | F | F | ✓ | F | ✓ |
| HZ chart | F | F | F | F | – | ✓ | F | ✓ |
| Black hole close-up | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| Glossary | F | F | F | F | – | ✓ | F | ✓ |
| Transit event log | F | F | F | F | – | ✓ | F | ✓ |
| Reference notes | F | F | F | F | – | ✓ | F | ✓ |
| Chemical composition | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| Exoplanet archive | F | F | F | F | – | ✓ | F | ✓ |
| Keyboard shortcuts | F | F | F | F | – | ✓ | F | ✓ |
| Export orbital data | F | F | F | F | – | ✓ | F | ✓ |
| Beyond the galaxies | F | F | F | F | – | ✓ | F | ✓ |
| Extra dimensions | ✓ | ✓ | ✓ | c | – | ✓ | c | c |
| VR / AR setup guide | ✓ | ✓ | ✓ | c | – | ✓ | c | c |
| Install guide | c | c | c | c | – | c | c | c |
| Menu | F | F | F | ✓ | F | ✓ | ✓ | ✓ |
| Search | F | F | ✓ | ✓ | ✓ | F | ✓ | ✓ |
| Events | ✓ | F | F | F | F | ✓ | ✓ | ✓ |
| Star card | ✓ | F | ✓ | F | F | ✓ | ✓ | ✓ |
| Fast forward | F | F | ✓ | F | F | ✓ | F | ✓ |
| Custom asteroids and comets | F | F | F | F | F | ✓ | F | ✓ |
| Close approaches | F | F | F | F | F | ✓ | F | ✓ |
| Doppler shift bar | F | F | ✓ | F | F | ✓ | F | ✓ |
| Scale comparison | F | F | F | F | F | ✓ | F | ✓ |
| Potential well | F | F | F | F | F | ✓ | F | ✓ |
| Lighting fine-tune | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Voice commands | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| NASA photo viewer | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| Galaxy photo viewer | ✓ | ✓ | ✓ | c | – | c | c | c |

## Every fail, and its fix

"Before" means the build without this pass (prompts 28 to 37 included).

| Sheet | Rule | Orientation | Result |
|---|---|---|---|
| Menu | ^ and X | sideways | FAIL (no ^ and no X) -> fixed (^ and X) |
| Camera spring, VR Office, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies, Search, Fast forward, Custom asteroids and comets, Close approaches, Doppler shift bar, Scale comparison, Potential well | ^ and X | sideways | FAIL (no ^) -> fixed (^ and X) |
| Menu | ^ and X | upright | FAIL (no ^ and no X) -> fixed (^ and X) |
| Voice commands | ^ and X | upright | FAIL (no ^ when opened from the Menu) -> fixed (^ and X) |
| Camera spring, VR Office, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies, Search, Fast forward, Custom asteroids and comets, Close approaches, Doppler shift bar, Scale comparison, Potential well | ^ and X | upright | FAIL (no ^) -> fixed (^ and X) |
| Camera spring, VR Office, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies, Menu, Search, Fast forward, Custom asteroids and comets, Close approaches, Doppler shift bar, Scale comparison, Potential well | Folded position | sideways | FAIL (could not fold) -> fixed (header bottom right, on the bottom row) |
| Go to, Time, View, Layers, More, Look, Sol System, planet and moon cards, Spacecraft cards, Voyager card, A Celestial Voyage, Star cluster, Live eclipse data, Galaxy explorer, Discovery mode, Events, Star card | Folded position | sideways | FAIL (header overlapped the bottom row by 9px) -> fixed (bottom right, on the bottom row) |
| Camera spring, VR Office, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies, Menu, Search, Fast forward, Custom asteroids and comets, Close approaches, Doppler shift bar, Scale comparison, Potential well, Voice commands | Folded position | upright | FAIL (could not fold) -> fixed (header on the bottom row) |
| Go to, Time, View, Layers, More, Look, Camera spring, VR Office, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies | Bottom row clear | sideways | FAIL (covered 6 bottom-row buttons) -> fixed (stops above the row) |
| Sol System, planet and moon cards | Bottom row clear | sideways | FAIL (overlapped the bottom row by 41px) -> fixed (stops above the row) |
| Menu | Bottom row clear | sideways | FAIL (overlapped the bottom row by 43px) -> fixed (stops above the row) |
| Spacecraft cards, Voyager card, A Celestial Voyage, Star cluster, Live eclipse data, Galaxy explorer, Discovery mode, Events, Custom asteroids and comets, Close approaches, Scale comparison, Potential well | Bottom row clear | sideways | FAIL (overlapped the bottom row by 9px) -> fixed (stops above the row) |
| Voice commands | Bottom row clear | upright | FAIL (box inside the Menu ran off the bottom of the screen) -> fixed (stops above the row) |
| Go to, Time, View, Layers, More, Look, Camera spring, VR Office, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies | Bottom row clear | upright | FAIL (covered 5 bottom-row buttons) -> fixed (stops above the row) |
| Sol System, planet and moon cards | Bottom row clear | upright | FAIL (overlapped the bottom row by 33px) -> fixed (stops above the row) |
| Go to, Time, View, Layers, More, Look, Camera spring, VR Office, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies | One at a time | sideways | FAIL (nothing else could be opened) -> fixed (the row stays usable) |
| Sol System, planet and moon cards, Spacecraft cards, Voyager card, A Celestial Voyage, Star cluster, Live eclipse data, Galaxy explorer, Discovery mode, Events, Star card, Fast forward, Custom asteroids and comets, Close approaches, Doppler shift bar, Scale comparison, Potential well | One at a time | sideways | FAIL (stayed open beside the next sheet) -> fixed (closed or folded) |
| Go to, Time, View, Layers, More, Look, Camera spring, VR Office, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies | One at a time | upright | FAIL (nothing else could be opened) -> fixed (the row stays usable) |
| Sol System, planet and moon cards, Spacecraft cards, Voyager card, A Celestial Voyage, Star cluster, Live eclipse data, Galaxy explorer, Discovery mode, Events, Star card, Fast forward, Custom asteroids and comets, Close approaches, Doppler shift bar, Scale comparison, Potential well | One at a time | upright | FAIL (stayed open beside the next sheet) -> fixed (closed or folded) |
| Surface 3D, Custom asteroids and comets, Close approaches | Taps | sideways | FAIL (sky or backdrop tap did nothing) -> fixed (backdrop tap folds; no sky left showing) |
| Sol System, planet and moon cards, Spacecraft cards, Voyager card, A Celestial Voyage, Star cluster, Live eclipse data, Galaxy explorer, Discovery mode, Events, Star card, Fast forward, Doppler shift bar, Scale comparison, Potential well | Taps | sideways | FAIL (sky or backdrop tap did nothing) -> fixed (folds) |
| Go to, Time, View, Layers, More, Look, Camera spring, VR Office, Menu | Taps | sideways | FAIL (sky tap closed it) -> fixed (folds like the rest) |
| Surface 3D | Taps | upright | FAIL (sky or backdrop tap did nothing) -> fixed (backdrop tap folds; no sky left showing) |
| Sol System, planet and moon cards, Spacecraft cards, Voyager card, A Celestial Voyage, Star cluster, Live eclipse data, Galaxy explorer, Discovery mode, Events, Star card, Fast forward, Doppler shift bar, Scale comparison, Potential well | Taps | upright | FAIL (sky or backdrop tap did nothing) -> fixed (folds) |
| Go to, Time, View, Layers, More, Look, Camera spring, VR Office, Menu | Taps | upright | FAIL (sky tap closed it) -> fixed (folds like the rest) |
| Layers, Spacecraft cards, Search | Keyboard | sideways | FAIL (keyboard opened or stayed up by itself) -> fixed (only when the box is tapped) |
| Go to, Layers, Spacecraft cards, Search | Keyboard | upright | FAIL (keyboard opened or stayed up by itself) -> fixed (only when the box is tapped) |
| Star cluster, Galaxy explorer, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies, Fast forward, Custom asteroids and comets, Close approaches, Doppler shift bar, Scale comparison, Potential well | Labels | sideways | FAIL (names showed under or at the sheet) -> fixed (hidden or kept inside) |
| Discovery mode, Doppler shift bar | Labels | upright | FAIL (a name ran off screen) -> fixed (hidden or kept inside) |
| Galaxy explorer, Share / QR, Compare systems, Light curve, Surface 3D, HZ chart, Glossary, Transit event log, Reference notes, Exoplanet archive, Keyboard shortcuts, Export orbital data, Beyond the galaxies, Fast forward, Custom asteroids and comets, Close approaches, Scale comparison, Potential well | Labels | upright | FAIL (names showed under or at the sheet) -> fixed (hidden or kept inside) |
| Spacecraft cards | Top title | sideways | FAIL (said Sol System with a spacecraft on screen) -> fixed (names the spacecraft) |
| Belt asteroid | Top title | sideways | FAIL (said Sol System with an asteroid on screen) -> fixed (names the asteroid) |
| Spacecraft cards | Top title | upright | FAIL (said Sol System with a spacecraft on screen) -> fixed (names the spacecraft) |
| Belt asteroid | Top title | upright | FAIL (said Sol System with an asteroid on screen) -> fixed (names the asteroid) |

Found while checking, after the first round of fixes, and fixed (each has a test):

| Sheet | Rule | Result |
|---|---|---|
| All cards at a planet or spacecraft view | Taps | FAIL (a tap on the sky beside a large planet selected the planet, so nothing folded) -> fixed (beside a large world is sky) |
| Voice commands, opened from the Menu, upright | ^ and X | FAIL (no ^, ran off the bottom) -> fixed (normal sheet) |
| Chemical composition, Transit SNR | One at a time | FAIL (opening it would have closed the sheet it came from) -> fixed (that sheet stays behind) |
| Menu, sideways | Bottom row clear | FAIL (reached over the row) -> fixed (stops above it) |

## iPhone hand check (10 minutes, one pass)

Upright, about 6 minutes:

1. Open the app. No layer chips, no keyboard.
2. Tap **Go to**, then v, then ^, then X. The folded header sits on the bottom row and all five buttons stay usable.
3. Open **Time**, then **More**. Only one is open at a time.
4. Go to **Mars**. Tap the black sky beside Mars: the card folds. ^ opens it. The title says Mars.
5. Tap the search icon. No keyboard yet. Tap the box: the box stays visible above the keyboard. Type "Hubble", pick it. Keyboard and box go away, title says Hubble. Tap sky beside Earth: the card folds.
6. **Menu** > Review & Reference Notes > a Composition button. Fold it (the notes are still behind), then close both.
7. **Menu** > Voice. It has ^ and X and stops above the bottom row. Close it.
8. **Menu** > Share Orbit Path & QR Code. ^, then X.
9. Look at the edges of any open sheet: no planet names or lines showing through, none cut off at the screen edge.
10. Tap a star, then the Events button. The star card gets out of the way.

Turn sideways, about 4 minutes:

11. Repeat step 2. The folded header is at the bottom right.
12. **Menu**: it stops above the bottom row. Fold and close it.
13. Open a planet card, fold it (bottom right), tap ^, then X.
14. Menu > Fast Forward, then Menu > Doppler Shift: each has ^ and X, folds to the bottom right, and a sky tap folds it.
15. Open search and type: the box stays visible above the keyboard.
16. Nothing sits under the home indicator or the notch in either direction.
