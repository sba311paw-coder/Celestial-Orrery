# Google Celestial Orrery

![Google Celestial Orrery — Angled 3D Solar System Overview](./celestial-orrery-solar-2026-12-30.png)

## Introduction

**Google Celestial Orrery** is an interactive 3D Solar System and exoplanet orbital simulator built with React, TypeScript, Tailwind CSS, and Three.js. It brings five real astronomical star systems—**Sol (Solar System)**, **TRAPPIST-1**, **Kepler-186**, **55 Cancri**, and **HD 189733**—to life directly in the browser using Newton-Raphson Keplerian orbital mechanics, procedural planetary surfaces, dynamic ray-traced lighting, and live astrophysical telemetry.

Whether you are inspecting the Earth–Moon eclipse geometry, exploring resonant exoplanet chains, visualizing L1–L5 Lagrange contours and Hill spheres, or using **Discovery Mode** to filter potentially Earth-like worlds inside each star's habitable zone, everything runs locally on the client with no external API keys required.

## Screenshots

| Edge-On Ecliptic & Solar Corona | Top-Down 360° Orrery Dial |
| :---: | :---: |
| ![Edge-On Ecliptic & Solar Corona View](./celestial-orrery-solar-2034-04-09.png) | ![Top-Down Full Orrery Dial](./celestial-orrery-solar-2035-02-04.png) |
| *Edge-on perspective highlighting orbital inclinations, solar corona, and anamorphic lens flare.* | *Overhead view of the 360° ecliptic dial, habitable zone band, and outer planet motion streaks.* |

| Wide Tilted Orrery Panorama | Zenith Helical Moon Trails & Habitable Zone |
| :---: | :---: |
| ![Wide Tilted Orrery Panorama](./celestial-orrery-solar-2027-04-10.png) | ![Zenith Helical Moon Trails & Habitable Zone](./celestial-orrery-solar-2027-06-19.png) |
| *Wide 3D panorama spanning the inner rocky worlds, main asteroid belt, and ringed outer giants.* | *Top-down close-up showcasing Earth–Moon helical trails inside the habitable zone and Jovian/Saturnian systems.* |

| Anamorphic Warp Streaks & 360° Dial | Saturn Interior Cutaway & Ring System |
| :---: | :---: |
| ![Anamorphic Warp Streaks & 360° Dial](./celestial-orrery-solar-2027-06-02.png) | ![Saturn Interior Cutaway & Ring System](./celestial-orrery-solar-2029-04-12.png) |
| *High-speed time-scale warp streaks radiating across the 360° ecliptic dial, asteroid belt, and habitable zone.* | *3D procedural cutaway of Saturn revealing atmospheric layers, metallic hydrogen mantle, and core inside its ring plane and moons.* |

| Gravity Wells & L1–L5 Contours Inside Heliopause | Full Heliopause, Gravity Wells & Trojan Labels |
| :---: | :---: |
| ![Gravity Wells & L1–L5 Contours Inside Heliopause](./celestial-orrery-solar-2031-12-19.png) | ![Full Heliopause, Gravity Wells & Trojan Labels](./celestial-orrery-solar-2028-10-06.png) |
| *Underside perspective showing spacetime curvature funnels, L1–L5 effective-potential rings, L4/L5 Trojan labels, and zodiac constellations.* | *Full system view enclosed by the outer heliopause and inner termination shock shells with gravity wells and Trojan indicators.* |

| Oblique Heliopause & Zodiac Constellations | Clean Heliosphere & Gravity Well Grid |
| :---: | :---: |
| ![Oblique Heliopause & Zodiac Constellations](./celestial-orrery-solar-2029-09-24.png) | ![Clean Heliosphere & Gravity Well Grid](./celestial-orrery-solar-2031-11-18.png) |
| *Low-angle cut-across view highlighting deep stellar and planetary gravity wells, L4/L5 Trojan labels, and celestial-sphere constellations.* | *Uncluttered isometric overview of the nested heliopause and termination shock shells framing the ecliptic grid and gravity wells.* |

| Edge-On Spacetime Funnel & Trojan Labels | Edge-On Spectral Halo & Heliosphere Cross-Section |
| :---: | :---: |
| ![Edge-On Spacetime Funnel & Trojan Labels](./celestial-orrery-solar-2029-01-27.png) | ![Edge-On Spectral Halo & Heliosphere Cross-Section](./celestial-orrery-solar-2032-02-13.png) |
| *Edge-on cross-section of Sol's spacetime curvature funnel, planetary gravity wells, L4/L5 Trojan markers, and constellation lines.* | *Crisp edge-on view featuring Sol's G-type spectral classification halo, spacetime gravity wells, and surrounding heliosphere shells.* |

| Shallow-Angle Spectral Halo & Ecliptic Gravity Wells |
| :---: |
| ![Shallow-Angle Spectral Halo & Ecliptic Gravity Wells](./celestial-orrery-solar-2033-08-30.png) |
| *Low-elevation view highlighting Sol's G-type spectral classification halo, planetary gravity wells along the ecliptic plane, and the nested termination shock and heliopause shells.* |

## Key Features

- **5 Curated Star Systems**: Solar System (Sol), TRAPPIST-1, Kepler-186, 55 Cancri, and HD 189733.
- **Keplerian Orbital Simulation**: Real-time elliptical orbits, inclination, axial tilt, sidereal spin, moons, logarithmic time-scale playback (`FWD`/`REV`), **Fast Travel** planet destination selector with smooth centered camera transitions, and UTC epoch date jumping.
- **Discovery Mode (`/`)**: Highlights star systems with habitable-zone worlds, displays 3D candidate beacons and luminous habitable-zone boundaries, and filters candidates by Earth-like/All HZ/Optimistic presets, host star spectral class (`G`/`K`/`M`), and Earth Similarity Index (ESI).
- **Star Cluster View (`\`)**: Renders a 3D navigational background layer of 50+ catalogued neighboring stars (Gaia DR3 / Hipparcos / Gliese astrometry) re-centered dynamically around the active star system, complete with light-year distance rings, vertical ecliptic drop-stems, interstellar neighborhood web, an interactive **D3 Spectral & Luminosity Bubble Chart** (switchable between H-R bubble plot and packed spectral class clusters), bearing sightlines, camera aiming, and one-click jumping into simulatable star systems.
- **Scale Comparison Overlay (`=`)**: Floating D3-powered scientific overlay comparing any two planets side-by-side or concentrically with true-scale silhouettes (including axial tilt and ring systems), a switchable logarithmic/linear AU orbital distance ruler with host habitable zones and eccentricity ranges, curated Earth-vs-exoplanet presets, and direct 3D inspection links.
- **Analytical 3D Overlays**: Habitable zone band, spacetime gravity wells, planetary interior cutaways, Hill sphere & Roche limit stability heatmaps, L1–L5 Lagrange points and stability contours, heliopause/termination shock, stellar parallax, **Light-Travel Delay (`.`)** simulating retarded planetary positions based on distance from the host star with true-position ghost rings and Keplerian photon lag arcs, orbital resonance beams, velocity vectors, zodiac constellations, spectral class halos, and day/night rotation cycles.
- **Live Telemetry & Reference Tools**: Live vis-viva velocity, radial distance, apparent retrograde detection, theoretical transit light curves, moon phase tracking, orbital events ticker, side-by-side system comparison, PNG screenshot export, persistent per-body study notes, and **Google Search Grounding** inside the Review Notes modal (`N`) for real-time scientific updates, upcoming astronomical events, active mission briefings, and verified web citations.
- **Authentic Spacecraft Audio Recordings**: When inspecting bodies with real NASA/JPL or University of Iowa spacecraft recordings (Mars Perseverance microphone, Sol Cassini solar radio burst, Earth magnetospheric chorus, Jupiter & Europa Juno/Voyager plasma waves, and Saturn Cassini auroral radio emissions), an inline audio player appears in the Telemetry Card with mission provenance and archive links. Bodies without real recordings show no audio controls.
- **Immersive WebXR VR Mode**: Toggle **VR Mode** in the bottom control dock on WebXR-compatible headsets (Meta Quest, Apple Vision Pro, PCVR) to step inside the active Three.js star system in stereoscopic 6DoF VR, with dual-controller laser body selection, grip overview reset, and thumbstick flight locomotion.

## How to Download & Run This App

### Prerequisites

- **Node.js**: v20 or newer (bundled with **npm** v10+)
- A modern browser with WebGL 2 enabled (Chrome, Edge, Firefox, or Safari)

### Option 1: Download as a ZIP (No Git Required)

1. Open the repository on GitHub: `https://github.com/sba311paw-coder/Google-Celestial-Orrery_V1`.
2. Click the green **`<> Code`** button near the top right of the repository page.
3. Select **Download ZIP** and extract the archive to a folder on your computer.
4. Open a terminal in the extracted `Google-Celestial-Orrery_V1` folder, install dependencies, and start the app:
   ```bash
   npm install
   npm run dev
   ```
5. Open **`http://localhost:3000`** in your browser.

### Option 2: Clone with Git

1. Clone the repository and enter the project directory:
   ```bash
   git clone https://github.com/sba311paw-coder/Google-Celestial-Orrery_V1.git
   cd Google-Celestial-Orrery_V1
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. *(Optional)* Copy `.env.example` to `.env` and set `GEMINI_API_KEY` if you want live **Google Search Grounding** briefings inside the Review Notes modal (the 3D orrery simulation itself runs completely offline without any keys):
   ```bash
   cp .env.example .env
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Open **`http://localhost:3000`** in your browser.

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Vite development server on `http://localhost:3000` (`0.0.0.0:3000`). |
| `npm run build` | Builds the optimized production bundle into `dist/`. |
| `npm run preview` | Serves the production build from `dist/` locally for verification. |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`). |
| `npm test` | Runs the Vitest astrophysics unit test suite (`vitest run`). |
| `npm run clean` | Removes `dist/` build artifacts. |

## Project Structure & Key Components

```text
server.ts                         # Express + Vite full-stack server exposing /api/astronomy/briefing (Gemini Google Search Grounding)
src/
├── App.tsx                       # Root state coordinator, header navigation, shortcuts, and HUD layout
├── main.tsx                      # React 19 entry point
├── index.css                     # Tailwind CSS v4 entry and custom scrollbar/slider styles
├── types/
│   └── displaySettings.ts        # Consolidated OrreryDisplaySettings state model and defaults
├── components/
│   ├── OrreryViewport.tsx        # Three.js WebGLRenderer, EffectComposer, render loop & lazy overlays
│   ├── BottomControlDock.tsx     # Collapsible unified bottom dock (body focus, camera views, time scale, overlays)
│   ├── TelemetryCard.tsx         # System/planet/moon telemetry, transit light curve, retrograde status & real spacecraft audio
│   ├── RealSpaceAudioPlayer.tsx  # Inline HTML5 player for verified NASA/JPL/UIowa spacecraft recordings
│   ├── DiscoveryPanel.tsx        # Habitable Zone Discovery Mode filters and ESI-ranked candidate explorer
│   ├── StarClusterPanel.tsx      # Star Cluster View neighboring-star catalogue navigator & bearing telemetry
│   ├── StarClusterBubbleChart.tsx# Interactive D3 bubble chart (H-R plot & class pack) for spectral classes & luminosities
│   ├── ScaleComparisonOverlay.tsx# D3-powered floating true-scale silhouette & orbital distance comparison overlay
│   ├── OrbitalEventTicker.tsx    # Bottom bar tracking upcoming conjunctions, oppositions, and active eclipses
│   ├── MoonPhasesPanel.tsx       # Satellite phase diagram, moon focus controls & mini D3 transit light curve
│   ├── MiniTransitLightCurve.tsx # Interactive D3 transit photometry dip chart driven by orbital period & duration
│   ├── ParallaxPanel.tsx         # Live stellar parallax baseline and arcsecond displacement readout
│   ├── SystemComparisonModal.tsx # Side-by-side star system and planetary comparison modal
│   ├── SolarSystemNotesModal.tsx # Reference catalog, editable field notes & live Google Search grounded updates
│   ├── ChemicalCompositionModal.tsx # D3 bar chart modal of planetary chemical composition (Silicates, Metals, H2O, Gas)
│   └── KeyboardShortcutsModal.tsx# Interactive reference for all keyboard shortcuts (?)
├── data/
│   ├── __tests__/
│   │   └── astrophysics.test.ts  # Vitest benchmarks for orbits, ESI, resonances, Hill spheres, star cluster, scale & briefing
│   ├── astronomyBriefing.ts      # Client API & safe parser for Google Search grounded astronomy briefings
│   ├── systems.ts                # Star system catalog, Planckian star color profiles, Keplerian & retrograde solvers
│   ├── habitability.ts           # Earth Similarity Index (ESI), insolation flux, and Discovery Mode filtering
│   ├── starClusterCatalog.ts     # Gaia/Hipparcos neighboring star catalogue, J2000 ecliptic projection & nav web
│   ├── starClusterChart.ts       # D3 bubble chart spectral bucketing, log-luminosity scaling & force/pack layouts
│   ├── fastTravel.ts             # Fast Travel planet destination catalog, filtering & orbital formatters
│   ├── scaleComparison.ts        # Cross-system planetary scale catalog, pairwise ratio math & comparison presets
│   ├── orbitalEvents.ts          # Conjunction, opposition, periapsis, and eclipse prediction engine
│   ├── hillSphereMetrics.ts      # Hill sphere, Roche limit, and sphere-of-influence (SOI) calculations
│   ├── resonances.ts             # Mean-motion orbital resonance detection across planet pairs
│   ├── telemetryFormatters.ts    # Pure orbital period, tidal, inclination, and axial-tilt formatters
│   ├── transitLightCurve.ts      # Theoretical transit photometry flux curve generator
│   ├── moonPhases.ts             # Lunar phase angle and illumination geometry
│   ├── lightTravelDelay.ts       # Retarded light-emission epoch solver & physical light-time telemetry
│   ├── parallax.ts               # Benchmark star catalog and parallax displacement math
│   ├── realSpaceAudio.ts         # Verified NASA/JPL & Univ. of Iowa real spacecraft audio catalog
│   ├── planetaryNotes.ts         # Reference descriptions and localStorage-backed user notes
│   └── planetaryComposition.ts   # Bulk chemical composition dataset & D3 bar chart layout helpers
└── three/
    ├── cameraController.ts       # Quintic smootherstep camera flight & orbiting-body tracking controller
    ├── webXrController.ts        # WebXR immersive-vr probing, horizon-level XR rig, laser rays & thumbstick flight
    ├── pickingController.ts      # Layer-1 raycasting & screen-space proximity celestial target picker
    ├── labelProjector.ts         # Zero-GC 3D-to-screen DOM label projection helper
    ├── starClusterLayer.ts       # Lazy-initialized 3D Star Cluster navigational background, distance rings & reticle
    ├── celestialModels.ts        # Procedural stars, planets, rings, moons, trails, beacons, dial & overlays
    ├── proceduralTextures.ts     # Canvas-generated equirectangular albedo, bump, cloud, night & lazy false-color maps
    ├── planetaryGeography.ts     # Procedural topographic and atmospheric feature synthesis
    ├── gravityWell.ts            # 3D spacetime curvature mesh deformation overlay (lazy-initialized)
    ├── lightDelayOverlay.ts      # 3D true-position ghost markers, photon lag arcs & starlight wavefronts (lazy-initialized)
    ├── lagrangeContours.ts       # Rotating-frame L1–L5 effective potential contour plots (lazy-initialized)
    ├── orbitalResonanceOverlay.ts# 3D resonance alignment arcs and conjunction pulses (lazy-initialized)
    ├── rotationCycleOverlay.ts   # Sidereal spin axis, meridian, and day/night terminator visualizer
    ├── spectralClassHalo.ts      # Color-coded stellar spectral classification halo (lazy-initialized)
    ├── zodiacConstellations.ts   # Celestial sphere constellation star map (lazy-initialized)
    ├── sunLensFlare.ts           # Procedural stellar lens flare rig
    ├── anamorphicFlarePass.ts    # Custom post-processing anamorphic streak shader pass
    └── highSpeedStreakPass.ts    # Warp/motion-streak post-processing pass at high time scales
```

## Keyboard Shortcuts

Press `?` inside the app to view all shortcuts, including `Space` (play/pause), `1`–`5` (switch star systems), `←`/`→` (cycle bodies), `/` (Discovery Mode), `\` (Star Cluster View), `=` (Scale Comparison), `.` (Light-Travel Delay), `Z` (habitable zone), `V` (camera perspective), `S` (PNG screenshot), and `H` (Zen mode).
