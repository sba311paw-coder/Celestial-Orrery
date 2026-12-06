# Google Celestial Orrery

![Google Celestial Orrery — Angled 3D Solar System Overview](./celestial-orrery-solar-2026-12-30.png)

## Introduction

**Google Celestial Orrery** is an interactive 3D Solar System and exoplanet orbital simulator built with React, TypeScript, Tailwind CSS, and Three.js. It brings five real astronomical star systems—**Sol (Solar System)**, **TRAPPIST-1**, **Kepler-186**, **55 Cancri**, and **HD 189733**—to life directly in the browser using Newton-Raphson Keplerian orbital mechanics, procedural planetary surfaces, dynamic ray-traced lighting, and live astrophysical telemetry.

Whether you are inspecting the Earth–Moon eclipse geometry, exploring resonant exoplanet chains, visualizing L1–L5 Lagrange contours and Hill spheres, or using **Discovery Mode** to filter potentially Earth-like worlds inside each star's habitable zone, everything runs locally on the client with no external API keys required.

## Screenshots

### 3D Planetary Interior Cutaway (Saturn Close-Up Visit)

![Saturn 3D Planetary Interior Cutaway](./celestial-orrery-solar-2029-04-12.png)
*Selecting any planet flies the camera into close orbit and opens a 90° octant cutaway revealing its concentric internal structure—shown here on ringed Saturn with its fuzzy rock/ice core, electric-blue liquid metallic hydrogen mantle, molecular hydrogen envelope, cloud deck, rings, and Titan.*

### Heliopause, Spacetime Curvature & Lagrange Dynamics

| Lagrange L4/L5 Trojan Points & Gravity Well Underside | Heliopause, Gravity Well & Trojan Panorama |
| :---: | :---: |
| ![Lagrange L4/L5 Trojan Points & Gravity Well Underside](./celestial-orrery-solar-2031-12-19.png) | ![Heliopause, Gravity Well & Trojan Panorama](./celestial-orrery-solar-2028-10-06.png) |
| *Low-angle view through the translucent Heliopause showing solar rays, deep planetary gravity funnels, labeled `L4 +60°` / `L5 -60°` Trojan markers, and outer constellations.* | *Angled panorama inside the nested Heliopause and Termination Shock spheres highlighting warped spacetime contours and Trojan stability points.* |

| Edge-On Spacetime Gravity Well & Heliopause Profile | Heliopause, Spacetime Curvature & Constellations |
| :---: | :---: |
| ![Edge-On Spacetime Gravity Well & Heliopause Profile](./celestial-orrery-solar-2029-01-27.png) | ![Heliopause, Spacetime Curvature & Constellations](./celestial-orrery-solar-2029-09-24.png) |
| *Side-on cross-section inside the Heliopause bubble visualizing the gravitational potential funnel of the Sun and outer planets.* | *3/4 view inside the Termination Shock showcasing individual gravity-well dimples for Jupiter, Saturn, Uranus, and Neptune alongside constellation lines.* |

| Nested Heliopause & Concentric Gravity Wells | Full Heliopause Sphere & Edge-On Funnel |
| :---: | :---: |
| ![Nested Heliopause & Concentric Gravity Wells](./celestial-orrery-solar-2031-11-18.png) | ![Full Heliopause Sphere & Edge-On Funnel](./celestial-orrery-solar-2032-02-13.png) |
| *Elevated overview of the complete cyan/teal Heliopause and Termination Shock shells with concentric gravity-well contour rings across the Solar System.* | *Symmetrical side-on portrait of the full Heliopause bubble framing the razor-thin ecliptic plane and central solar spacetime funnel.* |

| Heliopause Horizon & Multi-Planet Gravity Dimples | Star Cluster View & Neighboring-Star Flares |
| :---: | :---: |
| ![Heliopause Horizon & Multi-Planet Gravity Dimples](./celestial-orrery-solar-2033-08-30.png) | ![Star Cluster View & Neighboring-Star Flares](./celestial-orrery-solar-2027-06-02.png) |
| *Full-sphere deep-space view balancing the central solar corona rings with distinct gravitational wells along the outer-planet ecliptic.* | *Tilted Solar System overview with neighboring-star diffraction flares, vertical ecliptic drop-stems, asteroid belt, habitable zone, and 360° orrery dial.* |

### Ecliptic Views, Orrery Dial & Moon Trails

| Edge-On Ecliptic & Solar Corona | Top-Down 360° Orrery Dial |
| :---: | :---: |
| ![Edge-On Ecliptic & Solar Corona View](./celestial-orrery-solar-2034-04-09.png) | ![Top-Down Full Orrery Dial](./celestial-orrery-solar-2035-02-04.png) |
| *Edge-on perspective highlighting orbital inclinations, solar corona, and anamorphic lens flare.* | *Overhead view of the 360° ecliptic dial, habitable zone band, and outer planet motion streaks.* |

| Wide Tilted Orrery Panorama | Zenith Helical Moon Trails & Habitable Zone |
| :---: | :---: |
| ![Wide Tilted Orrery Panorama](./celestial-orrery-solar-2027-04-10.png) | ![Zenith Helical Moon Trails & Habitable Zone](./celestial-orrery-solar-2027-06-19.png) |
| *Wide 3D panorama spanning the inner rocky worlds, main asteroid belt, and ringed outer giants.* | *Top-down close-up showcasing Earth–Moon helical trails inside the habitable zone and Jovian/Saturnian systems.* |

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
