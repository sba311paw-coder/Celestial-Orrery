# Celestial-Orrery

**Try it:** [https://celestial-orrery.pages.dev](https://celestial-orrery.pages.dev) — free in your web browser, hosted on Cloudflare Pages (updates on every push to `main`). · [Privacy](https://celestial-orrery.pages.dev/privacy.html)

![Galaxy panorama spanning 140 million light-years](./celestial-orrery-36-galaxies-2029-02-09.png)

## What does Celestial Orrery mean?

Celestial means "of the sky": the Sun, Moon, planets, stars and galaxies.

An orrery is a model of the solar system that shows the planets moving around the Sun. The first ones were made of brass and gears in the early 1700s. The name comes from Charles Boyle, the 4th Earl of Orrery, who had one built around 1713.

So Celestial Orrery is a moving model of the sky that runs in your web browser. You can watch the planets go round the Sun, visit real spacecraft, land on the Moon, Mars, Venus and Titan, and travel out to other stars and galaxies. No science background needed.

## Introduction

**Celestial-Orrery** is an interactive, multi-scale 3D astronomical simulator built with React, TypeScript, Tailwind CSS, and Three.js. Starting from the **Solar System (Sol)** and **Voyager 1 & 2** crossing the heliopause, it expands outward through nearby exoplanet systems (**TRAPPIST-1**, **Kepler-186**, **55 Cancri**, **HD 189733**, **Barnard's Star**, plus live imports from the **NASA Exoplanet Archive**), the **51-star** local neighborhood, the **Milky Way Galaxy (100 kly)** with **18 landmarks** and **15 public-domain black holes**, **44 clickable neighboring galaxies spanning 140 million light-years**, and **18 Cosmic Web superclusters, voids, and JWST Cosmic Dawn landmarks**.

Every orbital position, stellar coordinate, black hole record, spacecraft trajectory, and extragalactic map is grounded in publicly available scientific data (NASA/JPL Horizons & SBDB, NASA Exoplanet Archive, NASA NSSDCA, CDS SIMBAD, ESA Gaia DR3, Cosmicflows-4, Event Horizon Telescope, JWST, Hubble, and Chandra), running directly in the browser with Newton–Raphson Keplerian mechanics and no external API keys required for the 3D simulation.

> **Official Documentation:** For the complete engineering architecture, scientific catalog tables, API specification, state model, module directory, and official code review record, see [`DOCUMENTATION.md`](./DOCUMENTATION.md).

## Visual Tour: From the Solar System to 44 Galaxies & the Cosmic Web

### 1. Solar System & Inner Planetary Architecture

| Solar System Overview & 360° Ecliptic Orrery Dial | Inner Solar System, G2V Spectral Halo & Asteroid Belt |
| :---: | :---: |
| ![Solar System Overview and Ecliptic Polar Grid](./celestial-orrery-solar-2026-12-13.png) | ![Inner Solar System Spectral Halo and Asteroid Belt](./celestial-orrery-solar-2027-02-13.png) |
| *Full Solar System overview with calibrated 360° ecliptic polar dial, instanced main asteroid belt, outer gas and ice giants, and solar diffraction flare.* | *Inner Solar System perspective highlighting the Sun's golden G2V spectral halo, green habitable zone with Earth and the Moon, Mars, and surrounding asteroid belt.* |

### 2. Heliopause, Spacetime Gravity Wells & Voyager 1 & 2

| Spacetime Gravity Well, Heliopause & Constellations | Voyager 1 & 2 Interstellar Trajectories Piercing the Heliopause |
| :---: | :---: |
| ![Edge-On Gravity Well and Heliopause](./celestial-orrery-solar-2030-05-06.png) | ![Voyager 1 and 2 Interstellar Trajectories and Heliopause](./celestial-orrery-solar-2027-02-14-voyager.png) |
| *Side-on view inside the translucent heliopause and termination shock revealing the 3D spacetime gravity well beneath the Sun and outer planets alongside zodiac constellations.* | *Live NASA/JPL Horizons trajectories of Voyager 1 (~172 AU) and Voyager 2 (~144 AU) piercing through the termination shock and heliopause into interstellar space.* |

### 3. Exoplanet Systems & the Milky Way Galaxy

| TRAPPIST-1 (M8V Red Dwarf) & Tidally Locked Worlds | Milky Way & Magellanic Satellite System (LMC & SMC) |
| :---: | :---: |
| ![TRAPPIST-1 Red Dwarf Spectral Halo and Exoplanets](./celestial-orrery-trappist1-2000-02-09.png) | ![Milky Way and Magellanic Clouds Satellite System](./celestial-orrery-solar-2028-08-07.png) |
| *Close-up of TRAPPIST-1 displaying its crimson M8V spectral halo, habitable-zone band, zodiac constellations, and closely orbiting tidally locked rocky exoplanets.* | *3D Milky Way barred spiral disk anchored at the Local Group origin, linked via gravitational filaments to the Large and Small Magellanic Clouds and nearby dwarf satellites.* |

### 4. Andromeda (M31) & Local Group Filaments

| Andromeda Galaxy (M31) — 3D Spiral Structure | Local Group Structure & Milky Way–Andromeda Bridge |
| :---: | :---: |
| ![Andromeda Galaxy M31 3D Spiral Structure](./celestial-orrery-solar-2028-02-20.png) | ![Local Group Filaments and Andromeda Merger Bridge](./celestial-orrery-solar-2028-01-15.png) |
| *Interactive 3D model of Andromeda (2.54 Mly, ~1 trillion stars) with authentic inclination, spiral arms, luminous core bulge, and clickable planetary/spectroscopic telemetry.* | *3D Local Group map showing the Milky Way, Magellanic satellites, Triangulum (M33), and the dashed gravitational approach bridge toward Andromeda.* |

### 5. Milky Way Fermi & eROSITA Bubbles & Cosmic Web Horizon

| Milky Way — Fermi & eROSITA Bubbles, Black Holes & Halo Clusters | Cosmic Web — Laniakea, Supervoids & JWST Cosmic Dawn (z = 14.44) |
| :---: | :---: |
| ![Milky Way Fermi and eROSITA Bubbles with Black Holes and Halo Clusters](./celestial-orrery-milky-way-2029-01-20.png) | ![Cosmic Web Superclusters, Voids, and JWST Cosmic Dawn Frontier](./celestial-orrery-cosmic-web-2030-06-05.png) |
| *Edge-on 100 kly Milky Way view showcasing the bipolar Fermi gamma-ray and eROSITA X-ray bubbles rising from Sagittarius A\*, alongside Gaia BH1/BH3, V404 Cygni, Westerlund 1, 47 Tucanae, and Rubin-GC1.* | *Large-scale Cosmic Web panorama mapping Laniakea, Virgo, Fornax, Great Attractor, Shapley Concentration, Coma Wall, Boötes Supervoid, Local Void, Abell 3128, and JWST Cosmic Dawn records (`MoM-z14`, `LAP1-B / AMORE6`).* |

### 6. Galaxy Panorama — Local Group to Fornax, Virgo & NGC 4993 (140 Mly)

![Galaxy panorama spanning 140 million light-years](./celestial-orrery-36-galaxies-2031-02-16.png)
*Wide 140-million-light-year galaxy panorama framing the Local Group, ultra-faint Rubin/UNIONS dwarfs (Aquarius IV, Leo VI, Ursa Major III), Sculptor, M81/M82, Centaurus A, Pinwheel (M101), Whirlpool (M51), Sombrero (M104), Fornax A, Virgo A (M87), and the GW170817 kilonova host NGC 4993 with calibrated distance rings, vertical drop-stems, and relativistic AGN jets.*

## Latest Application Updates

- **Land and Walk on the Moon, Mars, Venus and Titan**: Four lazy-loaded landing and surface-walk experiences at real mission sites — **Apollo 11** at Tranquility Base (Moon), **Perseverance** at Jezero Crater (Mars), **Venera 13** at Phoebe Regio (Venus), and **Huygens** at Adiri (Titan). Each features a sped-up descent using real mission speeds and altitude-driven stages (including visible parachute release on Mars, Venus, and Titan), a single craft handed cleanly to the ground at touchdown, soft site-accurate lighting and terrain, drag-to-look walking, canvas-tap protection so taps never leave the walk, and **Back to orbit** (`Esc`) to return.
- **NASA Blue Marble Earth with Real Sun Direction**: Earth renders the **NASA Visible Earth Blue Marble Next Generation** map with clouds, atmospheric rim scattering, a dark night side, and city lights aligned dynamically to the live Sun direction.
- **Spacecraft Chase Camera**: Picking a spacecraft smoothly moves the camera to follow it from behind along its orbit so you can inspect the craft and its view of Earth or the planets.
- **Earth Orbit Rings in Real Order (Hubble, TESS, Luna)**: Earth-orbiting craft rings sit in real distance order around the planet; parts behind Earth or its atmosphere shell are hidden, and parts passing across Earth's front disk draw fainter and thinner.
- **Quiet Alerts**: Orbital, transit, and Lagrange notifications stay calm and unobtrusive so you can explore without distracting pop-ups.
- **Real Milky Way Sky Panorama (ESO/S. Brunier, CC BY 4.0) & Open-Space VR Dome**: Replaces the default starfield backdrop with the lazily proxied `eso0932a` 360° all-sky panorama aligned to Galactic coordinates (keeping faint off-band sky neutral dark and the procedural starfield as an instant fallback while loading or offline), with a persisted **Sky: Real photo / Simple stars** toggle in the bottom settings dock and matching open-space VR dome.
- **Real Galaxy Photographs via NASA Image Library**: Every galaxy in the Galaxy Explorer displays a lazily fetched **Real images** strip via `/api/space-images/search` (cached 24 h) and `/api/space-image` (allowlisted, 150 MB LRU cache), complete with per-image credits and NASA source links; hides quietly when offline.
- **Verified NASA Planetary Maps & Honest Procedural Labels**: Earth, Jupiter, Saturn, Mars, Venus, Neptune, and the Moon load public-domain **NASA 3D Resources** mosaics via `/api/nasa-3d/` with mobile/desktop texture width caps (2048 px / 4096 px) and calibrated atmospheric rim scattering. Mercury, Uranus, and exoplanets are explicitly labelled **"Procedural (artist's model)"** rather than NASA mosaics.
- **Guided "Journey Inside" Planetary Cutaways**: Step-by-step surface-to-core planetary descent (`Back` / `Next` / `Exit`, keyboard arrows, smooth desktop camera and WebXR rig descent) backed by published interior models (**PREM** seismic Earth, **NASA InSight** Mars, **Apollo/GRAIL** Moon, **NASA Juno** Jupiter, **Cassini** ring seismology Saturn, and NASA fact sheets) with per-layer density ranges, data source, confidence badges (`Measured` / `Inferred` / `Model`), and a permanent notice that interior views are scientific models, not photographs.
- **General-Relativity Black Hole Physics, EHT Radio Images & Close-Up Shader**: Computes Schwarzschild radius ($R_s$ in km & AU), photon sphere ($1.5\,R_s$), ISCO ($3\,R_s$), optical shadow ($\approx 5.2\,R_s$ and apparent µas), Hawking temperature, and spaghettification tidal radius. Displays real **Event Horizon Telescope** radio images for **M87\*** (`eso1907a`) and **Sagittarius A\*** (`eso2208-eht-mwa`), an interactive **"See it up close"** GR ray-bending simulation modal (clearly labelled *"Simulation (based on general relativity), not a photo"*), and NASA's **SVS 13326** annotated visual guide (*"How this image is made"*).
- **44-Galaxy Extragalactic, Milky Way & Cosmic Web Explorer (`Shift+\`)**: Seamless scale switching between the **Milky Way (100 kly)** (BeSSeL spiral arms, bipolar Fermi & eROSITA bubbles, **18 landmarks**, and **15 public-domain black holes**), **44 Neighboring Galaxies (140 Mly)** mapped in Cosmicflows-4 Galactic coordinates with clickable 3D selection, gravitational filaments, and relativistic AGN jets, and the **18-Node Cosmic Web** reaching superclusters, supervoids, and JWST Cosmic Dawn landmarks.
- **Interactive Galaxy Rotation, 3D Spin & Refined Zoom Gestures**: Toggle disk rotation (`Rotation: On / Off`), adjust rotation speed (`0.5×–4×`), enable 3D turntable spin, and zoom smoothly across scales via wheel/pinch gestures, `−`/`+` controls, logarithmic zoom slider, and one-click **Zoom Out All**.
- **Planets, Atmospheric & ISM Spectroscopy Data per Galaxy**: Clicking any galaxy displays scientifically grounded planetary status (confirmed Milky Way exoplanets, peer-reviewed extragalactic planet candidates `M51-ULS-1b` and `PA-99-N2 b`, JWST metal-poor protoplanetary disks in the SMC/LMC) alongside metallicity and spectroscopic species data.
- **Public-Domain Black Holes & Voyager 1 & 2 Interstellar Tracker**: Visualizes **15 public-domain Milky Way and extragalactic black holes** (**Sagittarius A\***, **Gaia BH1**, **Gaia BH2**, **Gaia BH3**, **Cygnus X-1**, **Omega Centauri IMBH**, **M87\***, **Centaurus A**, and more) with high-resolution event-horizon shadows and Schwarzschild radius metrics, plus a dedicated **Voyager 1 & 2** tab tracking live heliocentric AU, velocity, and one-way light-time across the heliopause.
- **A Celestial Voyage (25-Stop Guided Tour) & Shareable Deep Links**: Launches an automated, narratively briefed journey from **Earth** across **5 cosmic chapters** (*Solar System → Nearby Stars → Milky Way → Local Group → Nearby Groups & Virgo*), complete with a built-in **Share** drawer to copy deep links or summaries for the current stop or full journey and auto-launch shared URLs.
- **Focus Sun Quick Action & Navigation History Breadcrumb Bar**: Includes a dedicated **Focus Sun** button in the bottom dock to return directly to the Sun from any star system, cluster, or galaxy view, alongside a persistent breadcrumb bar below the top header for one-click backward/forward jumps.
- **WebXR VR/AR & Apple visionOS Compliance + Setup Guide**: Full WebXR stereoscopic VR/AR and Apple Vision Pro USDZ Quick Look support with a built-in **VR / visionOS Setup Guide** modal detailing compatible hardware, Safari/WebXR flags, and spatial gestures.
- **Astronomy Glossary & Public-Domain Resource Library**: Accessible under **Tools**, offering **44 searchable, categorized terminology definitions** with direct links to NASA, ESA, JPL, EHT, and JWST reference pages, plus cross-links from Celestial Voyage stops.

## Image & Data Credits

All real photographs and mosaics are loaded lazily at $0 cost with attribution; every procedural texture, cutaway, or general-relativity visualization is explicitly labelled as a simulation or scientific model:

- **Earth Blue Marble Map**: NASA Visible Earth, Blue Marble Next Generation — [NASA Public Domain](https://github.com/nasa/NASA-3D-Resources); cloud cover & night-side city lights via [Solar System Scope](https://www.solarsystemscope.com/textures) (CC BY 4.0).
- **Apollo 11 Tranquility Base & Moon Maps**: NASA Scientific Visualization Studio, LRO LROC and LOLA (Moon map and heights; Apollo 11 hardware placed from mission records).
- **Perseverance & Jezero Crater (Mars)**: NASA/JPL-Caltech and USGS (Mars global map; ground style from Perseverance photos, terrain shape illustrative).
- **Venera 13 Landing Site (Venus)**: NASA NSSDCA and NASA/JPL Magellan (Venus global map; ground style from Venera 13 photos, terrain shape illustrative).
- **Huygens Landing Site & Titan Map**: ESA/NASA/JPL-Caltech/Cassini (Titan global map; ground style from the Huygens surface photo, terrain shape illustrative).
- **Milky Way 360° Sky Panorama (`eso0932a`)**: ESO/S. Brunier — [CC BY 4.0](https://www.eso.org/public/images/eso0932a/)
- **M87\* Radio Image (`eso1907a`) & Sagittarius A\* Radio Image (`eso2208-eht-mwa`)**: Event Horizon Telescope Collaboration — [CC BY 4.0](https://www.eso.org/public/images/eso1907a/)
- **Black Hole Visualization Guide (`BH_labeled.jpg`, SVS 13326)**: NASA's Goddard Space Flight Center/Jeremy Schnittman — [NASA Public Domain](https://svs.gsfc.nasa.gov/13326)
- **Planetary & Lunar Surface Mosaics & 3D Assets**: [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources) (NASA Public Domain); Mercury, Uranus, and exoplanets use procedural artist models.
- **Galaxy Photographs**: [NASA Image and Video Library](https://images.nasa.gov/) (credited per asset to NASA, ESA, Hubble, JWST, Chandra, Spitzer, and respective centers).
- **Planetary Interior Data**: PREM Seismic Model (Earth), NASA InSight SEIS (Mars), NASA Apollo Passive Seismic Experiment & GRAIL (Moon), NASA Juno Gravity (Jupiter), NASA Cassini Ring Seismology (Saturn), and NASA Planetary Fact Sheets.

## Key Features

- **Multi-Scale Universe**: **6 built-in star systems** (**Sol**, **TRAPPIST-1**, **Kepler-186**, **55 Cancri**, **HD 189733**, **Barnard's Star**) + live **NASA Exoplanet Archive** imports, **51 nearby stars** in **Star Cluster View (`\`)**, the **Milky Way (100 kly)** with **18 landmarks** and **15 black holes**, **44 neighboring galaxies (140 Mly)**, and **18 Cosmic Web & JWST Cosmic Dawn structures**.
- **Surface Landings & Walks**: Land and walk at Apollo 11 Tranquility Base (Moon), Perseverance at Jezero Crater (Mars), Venera 13 (Venus), and Huygens (Titan) with altitude-driven descents, real mission speeds (sped up), one craft visible at a time, and **Back to orbit**.
- **Keplerian Orbital Simulation, Orbit Snap (`Shift+M`) & Fast Travel**: Real-time elliptical orbits, inclination, axial tilt, sidereal spin, moons, logarithmic time-scale playback (`FWD`/`REV`), UTC epoch jumping, spacecraft chase camera, real-order Earth orbit rings (Hubble, TESS, Luna), quiet alerts, and smooth interstellar transitions.
- **3D Planetary Interior Cutaway (`Shift+Q`) & Exoplanet Surface Viewer (`Shift+I`)**: Animated 90° octant interior cross-sections (core, mantle, metallic hydrogen, oceans, crust) and interactive 3D procedural surface terrain probing.
- **Discovery Mode (`/`), Mass–Orbit HZ Chart (`Shift+H`) & Bio-Signatures (`Shift+Z`)**: ESI habitable-zone filtering, Recharts Mass–Orbit clustering chart, and atmospheric disequilibrium spectroscopy overlays.
- **Analytical 3D Overlays**: Habitable zone band, spacetime gravity wells, Hill sphere & Roche stability heatmaps, L1–L5 Lagrange contours, N-body perturbations (`Shift+N`), heliopause/termination shock, stellar parallax (`P`), light-travel delay (`.`), orbital resonance beams, velocity vectors (`Shift+W`), zodiac constellations (`U`), spectral halos, and scale comparison (`=`).
- **Eclipse-Aware Playback, Live Telemetry & Real Spacecraft Audio**: Automatic eclipse slow-motion dilation, vis-viva telemetry, theoretical transit light curves, moon phase tracker, orbital events ticker, PNG screenshot export (`S`), Google Search grounded Review Notes (`N`), and authentic NASA/JPL & University of Iowa spacecraft recordings.
- **Immersive WebXR VR & Cross-Platform AR**: Stereoscopic 6DoF VR Mode with switchable *Celestial Office* environments plus Augmented Reality support for Android XR / Google XR, Meta Quest Passthrough, and Apple Vision Pro (USDZ Quick Look).

## How to Download & Run This App

### Prerequisites

- **Node.js**: v20 or newer (bundled with **npm** v10+)
- A modern browser with WebGL 2 enabled (Chrome, Edge, Firefox, or Safari)

### Option 1: Download as a ZIP (No Git Required)

1. Open the repository on GitHub: `https://github.com/sba311paw-coder/Celestial-Orrery`.
2. Click the green **`<> Code`** button near the top right of the repository page.
3. Select **Download ZIP** and extract the archive to a folder on your computer.
4. Open a terminal in the extracted `Celestial-Orrery` folder, install dependencies, and start the app:
   ```bash
   npm install
   npm run dev
   ```
5. Open **`http://localhost:3000`** in your browser.

### Option 2: Clone with Git

1. Clone the repository and enter the project directory:
   ```bash
   git clone https://github.com/sba311paw-coder/Celestial-Orrery.git
   cd Celestial-Orrery
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. *(Optional)* Copy `.env.example` to `.env` if you want to configure optional settings (`ALLOWED_ORIGINS`, `ANDROID_SHA256_FINGERPRINTS`, or local-only Express AI briefing via `AI_BRIEFING_ENABLED=true` + `ORRERY_GEMINI_KEY`). The 3D simulation and all NASA/JPL/SIMBAD/ESO proxies run with zero API keys:
   ```bash
   cp .env.example .env
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Open **`http://localhost:3000`** in your browser.

## Hosting for $0 on Cloudflare Pages

Celestial Orrery is live at **[https://celestial-orrery.pages.dev](https://celestial-orrery.pages.dev)** on **Cloudflare Pages' free plan** (automatically deployed on every push to `main`):
- Static app files (`dist/`) are served with unlimited traffic, security headers (`public/_headers`), offline PWA caching, and no single asset over Cloudflare's 25 MiB file limit.
- All `/api/*` proxies and `/.well-known/assetlinks.json` run as **Cloudflare Pages Functions** (`functions/api/[[path]].ts` and `functions/.well-known/assetlinks.json.ts`) sharing the same runtime-neutral handlers (`src/server/handlers/*.ts`) used by `server.ts`, with Cloudflare Cache API (`caches.default`) caching and streaming 12 MB image caps.
- See **[`DEPLOY-CLOUDFLARE.md`](./DEPLOY-CLOUDFLARE.md)** for the full step-by-step setup guide, free-plan limits (~100,000 API calls/day with graceful fallback), and environment variables (`NODE_VERSION=22`, `ANDROID_SHA256_FINGERPRINTS`, optional `ALLOWED_ORIGINS`).

## Android app

Celestial Orrery is ready to be packaged as a full-screen Android **Trusted Web Activity (TWA)** using [PWABuilder](https://www.pwabuilder.com/) against your deployed site URL (Cloudflare Pages or Express).

After generating the Android signing key in PWABuilder (or Play App Signing), configure these environment variables so `GET /.well-known/assetlinks.json` verifies the app and removes the browser address bar:

- `ANDROID_PACKAGE_NAME` *(optional)* — Android application ID (defaults to `com.sba311paw.celestialorrery`).
- `ANDROID_SHA256_FINGERPRINTS` — Comma-separated SHA-256 certificate fingerprints from your signing key(s). When empty, `/.well-known/assetlinks.json` returns `404`.

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Vite + Express development server on `http://localhost:3000` (`0.0.0.0:3000`). |
| `npm run build` | Builds the optimized production bundle into `dist/`. |
| `npm run preview` | Serves the production build from `dist/` locally for verification. |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`). |
| `npm test` | Runs the Vitest unit test suite (111 test files / 705 tests passed, 3 skipped). |
| `npm run clean` | Removes `dist/` build artifacts. |

## Project Structure & Key Components

```text
server.ts                            # Express + Vite full-stack server exposing /api/* endpoints
functions/                           # Cloudflare Pages Functions sharing src/server/handlers/*
src/
├── App.tsx                          # Root state coordinator, top bar, Navigation History, Celestial Voyage & HUD
├── main.tsx                         # React 19 entry point
├── index.css                        # Tailwind CSS v4 entry and custom scrollbar/slider styles
├── types/
│   └── displaySettings.ts           # Consolidated OrreryDisplaySettings state model (72 toggles) and defaults
├── surface/                         # Shared landing-site specs, locomotion, crater field, astronomy & key helpers (6 modules)
├── components/
│   ├── OrreryViewport.tsx           # Three.js WebGLRenderer, EffectComposer, camera flights, galaxy zoom & picking
│   ├── GalaxyExplorerPanel.tsx      # Milky Way & 44-Galaxy explorer, rotation toggle, zoom slider & planetary/BH data
│   ├── SurfaceWalkHud.tsx           # Lazy-loaded descent & surface-walk HUD for Moon, Mars, Venus & Titan
│   ├── CelestialVoyageOverlay.tsx   # 25-stop, 5-chapter guided cosmic tour overlay with auto-play & itinerary
│   ├── VoyagerMissionPanel.tsx      # Live NASA/JPL Voyager 1 & 2 interstellar mission tracker
│   ├── NavigationBreadcrumbBar.tsx  # Persistent navigation history breadcrumb bar with back/forward traversal
│   ├── GlossaryModal.tsx            # Searchable Astronomy Glossary (44 entries) with public-domain resource links
│   ├── BottomControlDock.tsx        # Collapsible unified bottom dock (body focus, camera views, time scale, overlays)
│   ├── TelemetryCard.tsx            # System/planet/moon telemetry, landing triggers, transit curve & spacecraft audio
│   ├── DiscoveryPanel.tsx           # Habitable Zone Discovery Mode filters and ESI-ranked candidate explorer
│   ├── StarClusterPanel.tsx         # Star Cluster View neighboring-star catalogue navigator & D3 bubble chart
│   ├── ScaleComparisonOverlay.tsx   # D3-powered true-scale silhouette & orbital distance comparison overlay
│   ├── OrbitalEventTicker.tsx       # Bottom bar tracking upcoming conjunctions, oppositions, and active eclipses
│   ├── MoonPhasesPanel.tsx          # Satellite phase diagram, moon focus controls & mini D3 transit light curve
│   ├── ParallaxPanel.tsx            # Live stellar parallax baseline and arcsecond displacement readout
│   ├── SystemComparisonModal.tsx    # Side-by-side star system and planetary comparison modal
│   ├── SolarSystemNotesModal.tsx    # Reference catalog, editable field notes & live Google Search grounded updates
│   └── KeyboardShortcutsModal.tsx   # Interactive reference for all keyboard shortcuts (?)
├── data/
│   ├── __tests__/                   # 111 Vitest suites (705 tests passed, 3 skipped)
│   ├── galacticCatalog.ts           # Milky Way spiral arms, 18 landmarks, 44-galaxy & 18-node Cosmic Web catalog
│   ├── blackHoles.ts                # Public-domain Milky Way & extragalactic black hole catalog (15 records)
│   ├── voyagerMissions.ts           # NASA/JPL Horizons Voyager 1 & 2 ephemeris & heliopause trajectory solver
│   ├── celestialVoyage.ts           # 25-stop, 5-chapter guided tour itinerary from Earth to the 44-galaxy panorama
│   ├── navigationHistory.ts         # Immutable breadcrumb history stack with deduplication & back/forward steps
│   ├── astronomyGlossary.ts         # Categorized astronomy terminology catalog (44 entries) & public-domain links
│   ├── imageAndDataCredits.ts       # Attribution ledger for real photographs, NASA/ESA datasets & models
│   ├── systems.ts                   # 6 built-in star systems, Planckian star profiles, Keplerian & retrograde solvers
│   ├── habitability.ts              # Earth Similarity Index (ESI), insolation flux, and Discovery Mode filtering
│   ├── starClusterCatalog.ts        # Gaia/Hipparcos neighboring star catalogue (51 stars) & J2000 ecliptic projection
│   └── ...                          # Perturbations, resonances, Hill spheres, light delay, audio, topography & XR
└── three/
    ├── surfaceWalk/                 # Lazy-loaded Moon, Mars, Venus & Titan surface scenes + Apollo 11 & lunar sky (6 files)
    ├── galacticLayer.ts             # 3D Milky Way & 44-galaxy procedural star clouds, toggleable rotation & BH shadows
    ├── nasaMissionsOverlay.ts       # 3D NASA spacecraft markers, real-order Earth orbit rings & occlusion shaders
    ├── voyagerOverlay.ts            # 3D Voyager 1 & 2 spacecraft markers, trajectory arcs & heliopause intersection
    ├── starClusterLayer.ts          # 3D Star Cluster navigational background, distance rings & reticle
    ├── realSkySphere.ts             # Lazy ESO/S. Brunier Milky Way all-sky panorama with neutral dark floor
    ├── cameraController.ts          # Smooth camera flight, spacecraft chase & orbiting-body tracking controller
    ├── celestialModels.ts           # Procedural stars, planets, rings, moons, trails, beacons, dial & overlays
    ├── webXrController.ts           # WebXR VR/AR rig, laser pointers, thumbstick flight & USDZ Quick Look export
    └── ...                          # Gravity well, Lagrange contours, light delay, constellations, flares & shaders
```

## Keyboard Shortcuts

Press `?` inside the app to view all shortcuts, including `Space` (play/pause), `1`–`9` (switch built-in & NASA imported star systems), `←`/`→` (cycle bodies), `Shift+\` (Galaxy, 44-Galaxy & Cosmic Web Explorer), `\` (Star Cluster View), `Shift+Q` (Planetary Interior Cutaway), `Shift+I` (Exoplanet Surface Viewer), `Shift+H` (Mass–Orbit HZ Chart), `Shift+M` (Orbit Snap lock), `Shift+Z` (Bio-Signatures), `Shift+N` (N-Body Perturbations), `Shift+W` (All Velocity Vectors), `U` (Constellations), `/` (Discovery Mode), `=` (Scale Comparison), `.` (Light-Travel Delay), `Z` (habitable zone), `V` (camera perspective), `S` (PNG screenshot), `H` (Zen mode), and `Esc` (leave surface walk / close modal / return to overview).
