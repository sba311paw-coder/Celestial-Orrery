# Google Celestial Orrery

![Google Celestial Orrery — 3D Solar System Overview & Ecliptic Polar Grid](./celestial-orrery-solar-2026-12-13.png)

## Introduction

**Google Celestial Orrery** is an interactive 3D Solar System and exoplanet orbital simulator built with React, TypeScript, Tailwind CSS, and Three.js. It brings five real astronomical star systems—**Sol (Solar System)**, **TRAPPIST-1**, **Kepler-186**, **55 Cancri**, and **HD 189733**—to life directly in the browser using Newton-Raphson Keplerian orbital mechanics, procedural planetary surfaces, dynamic ray-traced lighting, and live astrophysical telemetry.

Whether you are inspecting the Earth–Moon eclipse geometry, exploring resonant exoplanet chains, visualizing L1–L5 Lagrange contours and Hill spheres, or using **Discovery Mode** to filter potentially Earth-like worlds inside each star's habitable zone, everything runs locally on the client with no external API keys required.

## Screenshots

### TRAPPIST-1 (M8V Ultra-Cool Red Dwarf) — Spectral Halo & Tidally Locked Worlds

![TRAPPIST-1 Red Dwarf Spectral Halo and Exoplanets](./celestial-orrery-trappist1-2000-02-09.png)
*Close-up of TRAPPIST-1 displaying its crimson M8V spectral classification halo, convective photosphere, habitable-zone band, background zodiac constellations, and closely orbiting tidally locked exoplanets with 3D sidereal rotation axes and meridians.*

### Exoplanet Systems, Spectral Halos & Hill Sphere Stability

| TRAPPIST-1 Astrosphere & Habitable Zone | Neptune Hill Sphere & Roche Stability Heatmap |
| :---: | :---: |
| ![TRAPPIST-1 Astrosphere and Habitable Zone](./celestial-orrery-trappist1-2000-01-05.png) | ![Neptune Hill Sphere and Orbital Stability Heatmap](./celestial-orrery-solar-2033-01-03.png) |
| *Full-system overview of TRAPPIST-1 inside its translucent astrosphere and termination shock, framing the green habitable-zone band and 360° orrery dial.* | *Close-up of Neptune's translucent 3D Hill sphere and multi-band orbital stability heatmap enclosing Triton along the outer orrery dial against the heliopause wall.* |

| Inner Solar System, G2V Spectral Halo & Asteroid Belt | Sun Spectral Class Halo, Mercury & Venus |
| :---: | :---: |
| ![Inner Solar System Spectral Halo and Asteroid Belt](./celestial-orrery-solar-2027-02-13.png) | ![Sun Spectral Halo with Mercury and Venus](./celestial-orrery-solar-2027-02-14.png) |
| *Inner Solar System perspective showcasing the Sun's golden G2V spectral halo, green habitable zone with Earth and the Moon, Mars, and the instanced main asteroid belt.* | *Close-up solar portrait highlighting the golden G2V spectral classification reticle, inner rocky orbits of Mercury and Venus, and the surrounding asteroid belt.* |

### Heliopause, Spacetime Curvature & Orbital Stability Heatmaps

| Solar System Stability Heatmaps & Orrery Dial | Full Heliopause Bubble & Outer Giant Resonance Fields |
| :---: | :---: |
| ![Solar System Stability Heatmaps and Orrery Dial](./celestial-orrery-solar-2027-02-18.png) | ![Full Heliopause Bubble and Resonance Fields](./celestial-orrery-solar-2027-02-19.png) |
| *Wide panoramic view inside the termination shock balancing the central solar spectral halo, asteroid belt, and color-coded orbital stability heatmaps around Jupiter, Saturn, Uranus, and Neptune.* | *Elevated full-sphere view of the cyan heliopause and teal termination shock enclosing concentric planetary resonance rings and stability wave fields.* |

| Edge-On Gravity Well, Heliopause & Constellations | Nested Heliopause, Termination Shock & Motion Trails |
| :---: | :---: |
| ![Edge-On Gravity Well and Heliopause](./celestial-orrery-solar-2030-05-06.png) | ![Nested Heliopause and Planetary Motion Trails](./celestial-orrery-solar-2032-07-25.png) |
| *Side-on view inside the heliopause bubble revealing the warped 3D spacetime gravity well beneath the Sun and outer planets alongside zodiac constellation lines.* | *High-angle 3/4 view through the translucent heliopause and termination shock showing the 360° orrery dial, outer giants, and subtle orbital motion trails.* |

### Stellar Parallax, Constellations & Ecliptic Perspectives

| Stellar Parallax Ellipses & Solar Diffraction Flare | Heliopause, Resonance Rings, Constellations & Parallax |
| :---: | :---: |
| ![Stellar Parallax Ellipses and Solar Flare](./celestial-orrery-solar-2029-06-24.png) | ![Heliopause with Constellations and Parallax Stars](./celestial-orrery-solar-2027-02-26.png) |
| *Wide deep-space view centered on the Solar System with anamorphic flare, surrounded by nearby benchmark stars tracing annual cyan parallax ellipses and displacement vectors.* | *Combined analytical view pairing the nested heliopause and planetary resonance rings with foreground zodiac constellations and spectrally coded parallax benchmark stars.* |

| Edge-On Ecliptic, Zodiac Constellations & Celestial Grid | Low-Angle Ecliptic Skim, Asteroid Belt & Jupiter |
| :---: | :---: |
| ![Edge-On Ecliptic and Zodiac Constellations](./celestial-orrery-solar-2028-10-17.png) | ![Low-Angle Ecliptic Skim with Jupiter and Asteroid Belt](./celestial-orrery-solar-2027-10-10.png) |
| *Razor-thin edge-on profile of the Solar System framed against the celestial sphere coordinate meridians and surrounding zodiac constellations.* | *Dramatic grazing-angle perspective across the 360° orrery dial (`210°`) looking past the instanced asteroid belt and banded Jupiter toward nearby parallax ellipses.* |

## Key Features

- **5 Curated Star Systems**: Solar System (Sol), TRAPPIST-1, Kepler-186, 55 Cancri, and HD 189733.
- **Keplerian Orbital Simulation, Orbit Snap (`Shift+M`) & Automatic Planet Visit**: Real-time elliptical orbits, inclination, axial tilt, sidereal spin, moons, logarithmic time-scale playback (`FWD`/`REV`), **Orbit Snap** camera distance locking relative to semi-major axis, **Fast Travel** planet destination selector, and UTC epoch date jumping.
- **3D Planetary Interior Cutaway (`Shift+Q`)**: Selecting any planet flies the camera into close inspection and smoothly opens an animated 90° octant cutaway revealing physically grounded concentric layers (core, mantle, metallic hydrogen, magma/ice oceans, crust) paired with an interactive interior legend overlay.
- **Exoplanet Surface Viewer (`Shift+I`)**: Interactive 3D terrain inspection modal using procedurally generated heightmaps, selectable color/topography modes, geological landmarks, and hover elevation/slope probing.
- **Discovery Mode (`/`), Mass–Orbit HZ Chart (`Shift+H`) & Atmospheric Bio-Signatures (`Shift+Z`)**: Highlights habitable-zone worlds with 3D candidate beacons, ESI filtering, a Recharts-powered Mass–Orbit Habitable Zone clustering chart modal, and an atmospheric bio-signature overlay visualizing CH₄/O₂/CO₂/H₂O disequilibrium ratios.
- **N-Body Perturbations (`Shift+N`)**: Real-time line-chart overlay quantifying secular J₂ oblateness and inter-planetary gravitational perturbations against a pure Keplerian reference orbit.
- **Star Cluster View (`\`)**: Renders a 3D navigational background layer of 50+ catalogued neighboring stars (Gaia DR3 / Hipparcos / Gliese astrometry) re-centered dynamically around the active star system, complete with light-year distance rings, vertical ecliptic drop-stems, interstellar neighborhood web, an interactive **D3 Spectral & Luminosity Bubble Chart**, bearing sightlines, and one-click jumping into simulatable star systems.
- **Scale Comparison Overlay (`=`)**: Floating D3-powered scientific overlay comparing any two planets side-by-side or concentrically with true-scale silhouettes and a switchable logarithmic/linear AU orbital distance ruler.
- **Analytical 3D Overlays**: Habitable zone band, spacetime gravity wells, Hill sphere & Roche limit stability heatmaps, L1–L5 Lagrange points and stability contours, heliopause/termination shock, clickable stellar parallax star zoom (`P`), **Light-Travel Delay (`.`)**, orbital resonance beams, live velocity vectors (`Shift+W`), constellations & night-sky star lines (`U`), spectral class halos, and day/night rotation cycles.
- **Eclipse-Aware Playback, Live Telemetry & Spacecraft Audio**: Automatic slow-motion time dilation and live progress/obscuration banner during active solar & lunar eclipses, live vis-viva velocity, radial distance, apparent retrograde detection, theoretical transit light curves, moon phase tracking, orbital events ticker, PNG screenshot export, **Google Search Grounding** inside Review Notes (`N`), and authentic NASA/JPL & University of Iowa spacecraft audio recordings.
- **Immersive WebXR VR & Cross-Platform AR**: Enter stereoscopic 6DoF **VR Mode** with switchable *Celestial Office* environments (Deep-Space Observatory, Deep-Space Station, Martian Surface Simulation) or launch **Augmented Reality** across Android XR / Google XR, Meta Quest Passthrough, and Apple Vision Pro (USDZ Quick Look).

## How to Download & Run This App

### Prerequisites

- **Node.js**: v20 or newer (bundled with **npm** v10+)
- A modern browser with WebGL 2 enabled (Chrome, Edge, Firefox, or Safari)

### Option 1: Download as a ZIP (No Git Required)

1. Open the repository on GitHub: `https://github.com/sba311paw-coder/Google-Celestial-Orrery`.
2. Click the green **`<> Code`** button near the top right of the repository page.
3. Select **Download ZIP** and extract the archive to a folder on your computer.
4. Open a terminal in the extracted `Google-Celestial-Orrery` folder, install dependencies, and start the app:
   ```bash
   npm install
   npm run dev
   ```
5. Open **`http://localhost:3000`** in your browser.

### Option 2: Clone with Git

1. Clone the repository and enter the project directory:
   ```bash
   git clone https://github.com/sba311paw-coder/Google-Celestial-Orrery.git
   cd Google-Celestial-Orrery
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

Press `?` inside the app to view all shortcuts, including `Space` (play/pause), `1`–`5` (switch star systems), `←`/`→` (cycle bodies), `Shift+Q` (Planetary Interior Cutaway), `Shift+I` (Exoplanet Surface Viewer), `Shift+H` (Mass–Orbit HZ Chart), `Shift+M` (Orbit Snap lock), `Shift+Z` (Bio-Signatures), `Shift+N` (N-Body Perturbations), `Shift+W` (All Velocity Vectors), `U` (Constellations), `/` (Discovery Mode), `\` (Star Cluster View), `=` (Scale Comparison), `.` (Light-Travel Delay), `Z` (habitable zone), `V` (camera perspective), `S` (PNG screenshot), and `H` (Zen mode).
