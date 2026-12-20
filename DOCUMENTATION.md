# Celestial Orrery — Official Technical & Product Documentation

**Document ID:** CO-DOC-1.0  
**Application:** Celestial Orrery (`celestial-orrery`)  
**Live App:** [https://celestial-orrery.pages.dev](https://celestial-orrery.pages.dev) (free on Cloudflare Pages — see [`DEPLOY-CLOUDFLARE.md`](./DEPLOY-CLOUDFLARE.md))  
**Status:** Production Baseline (Verified & Code-Reviewed)  
**Test Verification:** 111 Vitest Suites · 705 Automated Tests Passing (3 skipped) · 0 TypeScript Strict Errors · `public/` 79 Files

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [System Architecture & Technology Stack](#2-system-architecture--technology-stack)
3. [Multi-Scale Universe & Verified Scientific Catalogs](#3-multi-scale-universe--verified-scientific-catalogs)
4. [Complete Feature & Simulation Capabilities](#4-complete-feature--simulation-capabilities)
5. [Backend API Specification & Public Data Integrations](#5-backend-api-specification--public-data-integrations)
6. [Application State Model, Persistence & Deep-Link Schema](#6-application-state-model-persistence--deep-link-schema)
7. [Complete Codebase & Module Reference](#7-complete-codebase--module-reference)
8. [Keyboard Shortcuts & User Controls](#8-keyboard-shortcuts--user-controls)
9. [Installation, Configuration, Build & Operations](#9-installation-configuration-build--operations)
10. [Official Code Review, Security Safeguards & Remediation Record](#10-official-code-review-security-safeguards--remediation-record)

---

## 1. Executive Summary

**Celestial Orrery** is an interactive, multi-scale 3D astronomical simulator, astrophysical visualization workbench, and spatial exploration platform running in modern web browsers (desktop, mobile, WebXR VR/AR, and Apple visionOS Quick Look).

Starting from high-precision planetary orbital mechanics in our **Solar System (Sol)** and live trajectories of **Voyager 1 & 2** crossing the heliopause, the application expands seamlessly across six orders of cosmic scale:

1. **Planetary & Lunar Scale** — 3D sidereal rotation, day/night terminators, planetary ring systems, animated 90° interior cutaways, procedural surface topography, and 11 major moons with live eclipse/phase tracking.
2. **Star System Scale** — 6 built-in star systems (**Solar System**, **TRAPPIST-1**, **Kepler-186**, **55 Cancri**, **HD 189733**, and **Barnard's Star**) plus live import of any of **6,128+ confirmed exoplanet systems** directly from the **NASA Exoplanet Archive**, along with custom asteroids, comets, and interstellar objects fetched live from the **NASA/JPL Small-Body Database (SBDB)**.
3. **Local Stellar Neighborhood (`Star Cluster View`)** — 51 nearby stars mapped in J2000 ecliptic coordinates from ESA Gaia DR3/Hipparcos with stellar parallax geometry and interactive D3 H-R/bubble exploration.
4. **Galactic Scale (`Milky Way · 100 kly`)** — 3D barred spiral Milky Way disk modeled from BeSSeL maser spiral arm parameters, **18** major galactic landmarks (Orion Spur, Galactic Bar, Carina Nebula, Omega Centauri, etc.), and **15** public-domain black holes.
5. **Extragalactic Neighborhood (`44 Galaxies · 140 Mly`)** — **44** clickable 3D galaxies across the Local Group, Sculptor, M81/M82, Centaurus A, M101, Fornax, and Virgo Cluster mapped in Cosmicflows-4 Galactic coordinates with gravitational filaments, relativistic AGN jets, ISM/metallicity data, and extragalactic planet candidates.
6. **Large-Scale Structure (`Cosmic Web · Horizon`)** — **18** Cosmic Web superclusters, attractors, cosmic voids, and JWST Cosmic Dawn landmarks (Laniakea Supercluster, Great Attractor, Shapley Supercluster, Boötes Void, JADES-GS-z14-0, etc.) with calibrated distance rings and bulk-flow streamlines.

All core 3D physics, procedural rendering, audio synthesis, and public NASA/JPL/SIMBAD astronomical queries run out-of-the-box with **no API key required**, hosted free at [https://celestial-orrery.pages.dev](https://celestial-orrery.pages.dev) on Cloudflare Pages (see [`DEPLOY-CLOUDFLARE.md`](./DEPLOY-CLOUDFLARE.md)). An optional server-side Google Search grounded astronomy briefing endpoint (`AI_BRIEFING_ENABLED=true` + `ORRERY_GEMINI_KEY`) enhances the built-in Review Notes library with live scientific discoveries and citations.

---

## 2. System Architecture & Technology Stack

### 2.1 High-Level Architecture

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                        Browser Client (React 19 SPA)                         │
│                                                                              │
│  ┌──────────────────────────────┐   ┌─────────────────────────────────────┐  │
│  │  App.tsx (State Coordinator) │◄─►│  OrreryViewport.tsx (Three.js Loop) │  │
│  │  - OrreryDisplaySettings     │   │  - WebGLRenderer + EffectComposer   │  │
│  │  - Active System / Focus     │   │  - UnrealBloom + Anamorphic Flares  │  │
│  │  - Time Scale & UTC Epoch    │   │  - 61 + 6 Surface Walk 3D Modules │  │
│  │  - Navigation History        │   │  - Raycasting & WebXR VR/AR Rig     │  │
│  │  - Celestial Voyage Tour     │   └─────────────────────────────────────┘  │
│  └──────────────┬───────────────┘                                            │
│                 │                                                            │
│  ┌──────────────▼───────────────┐   ┌─────────────────────────────────────┐  │
│  │  64 HUD, Chart & Modal Views │   │  93 Pure Astrophysics Data Modules  │  │
│  │  - TelemetryCard, BottomDock │   │  - Keplerian & CR3BP Solvers        │  │
│  │  - D3 & Recharts Overlays    │   │  - Transit Photometry & SNR         │  │
│  │  - Galaxy / Voyager / Notes  │   │  - Web Audio Soundscape Synthesizer │  │
│  │  - Export (PNG/JSON/CSV/PDF) │   │  - LocalStorage State Persistence   │  │
│  └──────────────┬───────────────┘   └─────────────────────────────────────┘  │
└─────────────────┼────────────────────────────────────────────────────────────┘
                  │  Same-Origin /api/* JSON Calls (No Client Secrets)
┌─────────────────▼────────────────────────────────────────────────────────────┐
│                   Node.js + Express 5 Backend (server.ts)                    │
│  - Strict HTTPS Upstream Allowlist (JPL, NASA IPAC, CDS SIMBAD)              │
│  - Per-IP Sliding-Window Rate Limiter (45 req/min)                           │
│  - 9s AbortController Timeouts & 512 KB Payload Guard (Header + Body)        │
│  - In-Memory Bounded TTL Caches (5–60 min)                                   │
│  - Safe ADQL Query Escaping & Input Sanitization                             │
│  - Optional Server-Side Gemini Search Grounding (/api/astronomy/briefing)    │
│  - Vite Middleware (dev) / Static dist/ SPA Serving (prod) on Port 3000      │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Core Technology Stack

| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **UI Framework** | React & React DOM | `19.0.1` | Component architecture, concurrent rendering, HUD & modals |
| **Language** | TypeScript | `7.0.2` | Strict static typing across client, 3D engine, physics, and server |
| **Build Tool** | Vite (`@vitejs/plugin-react`) | `8.3.0` (`6.1.1`) | Fast ESM bundling, production code-splitting (`dist/`) |
| **Styling** | Tailwind CSS (`@tailwindcss/vite`) | `4.3.3` | Utility-first styling, responsive HUD, smooth overlay transitions |
| **3D Graphics** | Three.js (`@types/three`) | `0.187.0` | WebGL2/WebGL1 scene graph, custom GLSL shaders, post-processing, WebXR |
| **Data Visualization** | D3.js (`d3`) & Recharts | `7.9.2` / `3.11.3` | Light curves, SNR simulation, scale comparison, HZ clustering, cluster bubble charts |
| **Icons** | Lucide React | `0.546.0` | Crisp vector iconography across navigation, telemetry, and tools |
| **Export & Sharing** | `jspdf`, `qrcode` | `4.2.1` / `1.5.4` | Orbital telemetry PDF report generation and QR deep-link sharing |
| **Hosting & Edge API** | Cloudflare Pages + Functions | Free plan | Static `dist/` CDN + shared `/api/*` handlers (`DEPLOY-CLOUDFLARE.md`) |
| **Local Dev Server** | Express (`tsx` dev runtime) | `5.3.0` | Full-stack static + API proxy server on port `3000` |
| **AI Grounding (Optional)** | `@google/genai` | `3.6.1` | Optional server-side Google Search grounded astronomy briefings |
| **Automated Testing** | Vitest | `5.1.2` | 111 unit & integration test suites (705 passed, 3 skipped) |
| **Runtime** | Node.js | `v20+` (verified `v22.24.0`) | Server execution and build toolchain |

### 2.3 3D Rendering & Post-Processing Pipeline

`OrreryViewport.tsx` constructs a dedicated WebGL scene with zero per-frame object allocation in hot paths (using pre-allocated scratch `Vector3`, `Quaternion`, `Matrix4`, and `Object3D` buffers):

- **Renderer**: `THREE.WebGLRenderer` with ACES Filmic tone mapping, adaptive device pixel ratio, software-renderer detection with WebGL1-safe GPU fence synchronization (`afterDraw`), and automatic `webglcontextlost` / `webglcontextrestored` recovery.
- **Post-Processing Chain (`EffectComposer`)**:
  1. `RenderPass` — primary 3D scene pass.
  2. `UnrealBloomPass` — dynamically modulated by stellar apparent brightness and luminosity class, with close-range bloom damping for razor-sharp core inspection (e.g., Sagittarius A*, planetary limbs).
  3. `StellarLensFlarePass` — luminosity-class optical diffraction flares.
  4. `AnamorphicFlarePass` — horizontal anamorphic streak glare for bright host stars.
  5. `HighSpeedStreakPass` — velocity-scaled relativistic/fast-travel motion streaks.
- **Custom GLSL Shaders**:
  - Pulsing and directional particle-flow shaders for gravitational velocity vectors and acceleration arrows (`src/three/vectorFlowShaders.ts`).
  - Animated Lagrange potential threshold crossing pulse rings with smooth scaling (`smoothstep` easing), custom user-adjustable glow intensity (`0.25×`–`2.5×`), and animated shockwaves (`src/three/lagrangeThresholdCrossingOverlay.ts`).
  - 3D spacetime gravity well deformation surface (`src/three/gravityWell.ts`).
  - Solar corona, spectral halos, volumetric spiral galaxy star clouds, relativistic AGN jets, and event-horizon black hole lensing rings (`src/three/galacticLayer.ts`, `src/three/celestialModels.ts`).

---

## 3. Multi-Scale Universe & Verified Scientific Catalogs

### 3.1 Built-In Star Systems (6 Systems · 30 Planets · 11 Moons)

| # | System ID | System Name | Spectral Class | Distance (ly) | Planets | Moons | Key Highlights |
| :-: | :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| 1 | `solar` | **Solar System** | `G2V` (5,772 K) | `0.0000158` | 8 | 11 | Full planetary system (Mercury–Neptune), Moon, Phobos, Deimos, Galilean moons, Titan, Enceladus, Triton, asteroid belt, Voyager 1 & 2 |
| 2 | `trappist1` | **TRAPPIST-1** | `M8V` (2,566 K) | `40.66` | 7 | 0 | Ultra-cool red dwarf with 7 compact resonant rocky worlds (b–h); d, e, f, g in/near Habitable Zone |
| 3 | `kepler186` | **Kepler-186** | `M1V` (3,755 K) | `579.0` | 5 | 0 | Home to **Kepler-186f**, the first validated Earth-size planet in the habitable zone of another star |
| 4 | `cancri55` | **55 Cancri** | `K0IV-V` (5,172 K) | `41.06` | 5 | 0 | Super-Earth **55 Cancri e (Janssen)** lava world + multi-giant architecture |
| 5 | `hd189733` | **HD 189733** | `K1-K2V` (4,875 K) | `64.5` | 1 | 0 | Deep-azure hot Jupiter **HD 189733 b** with silicate rain and intense tidal/Doppler signatures |
| 6 | `barnard` | **Barnard's Star** | `M4V` (3,195 K) | `5.963` | 4 | 0 | Closest single star to the Sun; 4 newly confirmed sub-Earth planets (**b, c, d, e**; 2024–2025 VLT/ESPRESSO & MAROON-X discoveries) |

> **Live Expansion:** Users can search and import up to **12 additional multi-planet systems** directly from the **NASA Exoplanet Archive** (`pscomppars` table, 6,128+ confirmed worlds) via the Archive Import modal, persisted in browser storage and switchable via keys `1–9`.

### 3.2 Expanded Cosmic Catalogs

| Catalog | Verified Count | Primary Scientific Data Sources | Module |
| :--- | :---: | :--- | :--- |
| **Nearby Star Cluster** | **51** stars | ESA Gaia DR3, Hipparcos, RECONS (J2000 ecliptic projection) | `src/data/starClusterCatalog.ts` |
| **Milky Way Landmarks** | **18** landmarks | BeSSeL Maser Survey, ESA Gaia, Spitzer/GLIMPSE | `src/data/galacticCatalog.ts` |
| **Extragalactic Galaxies** | **44** galaxies | Cosmicflows-4, NED, HyperLEDA, JWST, Hubble (up to 140 Mly) | `src/data/galacticCatalog.ts` |
| **Cosmic Web Nodes** | **18** structures | Cosmicflows-4 Laniakea/Bulk-Flow, SDSS, JWST JADES/CEERS | `src/data/galacticCatalog.ts` |
| **Public-Domain Black Holes** | **15** black holes | Event Horizon Telescope (EHT), Gaia BH1/BH2/BH3, Chandra, VLTI | `src/data/blackHoles.ts` |
| **Full-Sky Constellations** | **26** constellations | IAU Constellation Boundaries & Hipparcos bright stars | `src/data/constellations.ts` |
| **Surface Landing Sites** | **4** sites | Apollo 11 (NASA SVS/LRO), Perseverance (NASA/JPL-Caltech), Venera 13 (NASA NSSDCA/Magellan), Huygens (ESA/NASA/JPL-Caltech/Cassini) | `src/surface/surfaceSites.ts` |
| **Custom Small-Body Presets** | **7** presets (+ live JPL) | NASA/JPL Horizons & Small-Body Database (incl. Halley, Apophis, Bennu, 'Oumuamua, Borisov, 3I/ATLAS) | `src/data/customSmallBodies.ts` |
| **Celestial Voyage Tour** | **25** stops (5 chapters) | Curated narrative tour from Earth to Virgo & Cosmic Dawn | `src/data/celestialVoyage.ts` |
| **Astronomy Glossary** | **44** entries | NASA, ESA, IAU, JPL, EHT, and JWST official documentation | `src/data/astronomyGlossary.ts` |
| **Real Spacecraft Audio** | **6** recordings | NASA/JPL, Voyager PWS, University of Iowa, Cassini RPWS, Juno | `src/data/realSpaceAudio.ts` |
| **Transit SNR Observatories** | **5** presets | JWST, Kepler, TESS, PLATO, Ground-Based 1m | `src/data/transitSnr.ts` |
| **VR Celestial Offices** | **4** environments | Deep Space, Orbital Space Station, Mars Outpost, Lunar Observatory | `src/data/vrEnvironments.ts` |
| **Lighting Environments** | **3** presets | High Contrast, Soft Diffuse, Twilight | `src/data/lightingEnvironment.ts` |

**Key Surface Landing & Imagery Credits** (full ledger in `src/data/imageAndDataCredits.ts`):
- **Earth Map**: NASA Visible Earth, Blue Marble Next Generation (NASA Public Domain); clouds & night lights via Solar System Scope (CC BY 4.0).
- **Moon / Apollo 11 Tranquility Base**: NASA Scientific Visualization Studio, LRO LROC & LOLA.
- **Mars / Perseverance at Jezero Crater**: NASA/JPL-Caltech & USGS.
- **Venus / Venera 13**: NASA NSSDCA & NASA/JPL Magellan.
- **Titan / Huygens Site**: ESA/NASA/JPL-Caltech/Cassini.

---

## 4. Complete Feature & Simulation Capabilities

### 4.1 Orbital Mechanics & Time Engine
- **Newton–Raphson Keplerian Solver (`src/data/systems.ts`)**: Solves Kepler's equation $M = E - e \sin E$ to machine precision for elliptical, inclined, and eccentric orbits, computing 3D heliocentric coordinates, true anomaly $\nu$, vis-viva orbital velocity $v = \sqrt{\mu(2/r - 1/a)}$, and apparent retrograde motion from Earth.
- **Logarithmic Time Control & UTC Epoch Navigation**: Smooth speed control from sub-hour real-time to multi-year fast-forward in both `FWD` and `REV` directions, speed presets (`src/data/orbitSpeedPresets.ts`), UTC date picker, and smooth time-scale easing (`src/data/timeScaleEasing.ts`).
- **Eclipse-Aware Slow-Motion Dilation**: Automatically detects active solar/lunar/planetary transits and eclipses and smoothly dilates simulation speed so rapid events can be observed cleanly.
- **Fast-Forward to Orbital Event (`FastForwardEventPanel.tsx`)**: Predicts and jumps directly to upcoming conjunctions, oppositions, perihelion/aphelion passages, transits, and eclipses (`src/data/fastForwardEvent.ts`, `src/data/orbitalEvents.ts`).
- **Light-Travel Delay Simulation (`.`)**: Solves the retarded-time light-cone equation $t_{\text{ret}} = t - r(t_{\text{ret}})/c$ to compare a body's true instantaneous position against its apparent light-delayed position at both true $1c$ and exaggerated visual scale (`src/data/lightTravelDelay.ts`, `src/three/lightDelayOverlay.ts`).

### 4.2 Gravitational Dynamics, Lagrange Points & Stability Analysis
- **L1–L5 Lagrange Points & Sun–Earth Mission Markers (`G`, `Shift+G`)**: Computes collinear ($L_1, L_2, L_3$) and triangular ($L_4, L_5$) equilibrium positions in the Circular Restricted Three-Body Problem (CR3BP), with dedicated Sun–Earth mission telemetry (JWST at L2, SOHO/DSCOVR at L1, Trojan reservoirs at L4/L5).
- **Roche / CR3BP Potential Contours & Interactive 3D Surface (`J`)**: Visualizes Jacobi effective potential equipotential contours and interactive 3D/2D saddle topography (`LagrangePotentialOverlay.tsx`, `src/three/lagrangeContours.ts`).
- **Lagrange Point Path & Halo Orbits (`Shift+J`)**: Simulates Lissajous/halo trajectories and inter-Lagrange manifold transfers (`src/data/lagrangePath.ts`, `src/data/haloOrbits.ts`).
- **100-Orbit Lagrange Potential Sparklines (`Shift+K`)**: Tracks long-term Jacobi effective potential evolution across 100 orbital cycles with interactive sparkline telemetry (`LagrangePotentialSparklineOverlay.tsx`).
- **Lagrange Potential Threshold Crossing Indicators & Custom Glow**: Detects when spacecraft or bodies cross critical $L_1/L_2/L_3$ Jacobi potential thresholds, triggering smooth entrance animations, pulsing 3D rings with smooth easing, shockwave halos, toast alerts, and a user-configurable **Crossing Glow Intensity** control (`0.25×`–`2.5×`) (`src/three/lagrangeThresholdCrossingOverlay.ts`, `src/data/lagrangeNotifications.ts`).
- **Pulsing & Particle-Flow Velocity & Acceleration Vectors (`W`, `Shift+W`)**: Custom GLSL shaders render directional pulsing velocity vectors and gravitational acceleration arrows with animated energy particles along each vector shaft (`src/three/vectorFlowShaders.ts`, `src/three/allVelocityVectorsOverlay.ts`).
- **Hill Sphere, Stability Heatmap & Spacetime Gravity Well (`K`, `,`, `F`)**: Visualizes the gravitational sphere of influence $R_H = a(1-e)(m / 3M)^{1/3}$, orbital stability zones, and a dynamic 3D spacetime curvature mesh.
- **N-Body & $J_2$ Orbital Perturbations (`Shift+N`)**: Real-time analytical secular and resonant perturbation variance charts (`OrbitalPerturbationOverlay.tsx`, `src/data/orbitalPerturbations.ts`).
- **Tidal Force Vectors (`Shift+T`) & Collision Proximity (`Shift+C`)**: Displays differential tidal stretching/compression vectors and monitors close-approach corridors (`src/data/tidalForces.ts`, `src/data/collisionProximity.ts`).
- **Orbital Resonances & Period Histogram (`X`, `Shift+X`, `Shift+R`, `Shift+P`)**: Highlights integer mean-motion resonances (e.g., 2:1, 3:2, Laplace 1:2:4 in Jupiter's moons and TRAPPIST-1), 3D resonance arcs, interactive chain filtering, and harmonic histograms.
- **Gravity Assist Slingshots & Solar Ejecta**: Models spacecraft slingshot trajectories and coronal mass ejections / solar wind particle streams (`src/data/gravityAssist.ts`, `src/data/solarEjecta.ts`).

### 4.3 Exoplanet Science, Habitability & Spectroscopy
- **Habitable Zone Band & Discovery Mode (`Z`, `/`)**: Kopparapu et al. conservative and optimistic habitable zone rings, Earth Similarity Index (ESI) scoring, insolation flux, and interactive candidate filtering (`DiscoveryPanel.tsx`, `src/data/habitability.ts`).
- **Mass–Orbit Habitable Zone Clustering Chart (`Shift+H`)**: Interactive Recharts scatter/cluster analysis comparing planetary mass, semi-major axis, equilibrium temperature, and habitability across systems (`HabitableZoneChartModal.tsx`).
- **Transit Photometry Light Curves & SNR Observatory Simulator (`Shift+F`)**: Mandel–Agol-style limb-darkened transit depth curves, transit probability calculators, and noisy photometric SNR simulation across JWST, Kepler, TESS, PLATO, and ground telescopes (`LightCurveModal.tsx`, `TransitSnrOverlay.tsx`, `TransitEventLogModal.tsx`).
- **Exoplanet Atmospheric Bio-Signatures (`Shift+Z`) & Chemical Composition**: Visualizes atmospheric disequilibrium markers ($\text{CH}_4/\text{O}_2$, $\text{H}_2\text{O}$, $\text{CO}_2$, $\text{DMS}$ candidates) and full planetary bulk/atmospheric breakdowns (`BiosignatureOverlay.tsx`, `ChemicalCompositionModal.tsx`).
- **Doppler Radial Velocity & Spectrograph Bar**: Live radial velocity wobble readout and spectral shift bar (`DopplerSpectrographBar.tsx`, `src/three/dopplerShiftOverlay.ts`).

### 4.4 Planetary Inspection, Navigation & Astronomy Context
- **3D Planetary Interior Cutaway (`Shift+Q`)**: Animated 90° octant cutaway revealing inner core, outer core, mantle/metallic hydrogen, subsurface ocean, and crust layers with interactive layer highlighting (`PlanetInteriorOverlay.tsx`, `src/three/planetInteriorCutaway.ts`).
- **Exoplanet Surface Topography Viewer (`Shift+I`)**: Interactive 3D procedural terrain viewer with elevation probing, surface gravity, temperature, and albedo inspection (`ExoplanetSurfaceModal.tsx`, `src/three/surfaceTerrainMesh.ts`).
- **True-Color vs. False-Color Albedo & Custom Material Overrides (`M`)**: Switch between procedural surface textures, scientific albedo presets, and per-body overrides (`src/data/planetaryAlbedoMaps.ts`).
- **3D Constellations (`U`), Celestial Sphere RA/Dec Grid (`Shift+A`) & Stellar Parallax (`P`)**: Full-sky constellations, equatorial/galactic coordinate grids, and Earth-orbit baseline parallax measurements against benchmark stars.
- **D3 True-Scale Comparison (`=`) & Side-by-Side System Comparison (`C`)**: True-scale diameter silhouettes and logarithmic orbital spacing comparisons across systems (`ScaleComparisonOverlay.tsx`, `SystemComparisonModal.tsx`).
- **Voyager 1 & 2 Interstellar Mission Tracker**: Live NASA/JPL Horizons heliocentric distance (AU & billion km), speed, one-way light-time, and 3D trajectories piercing the termination shock and heliopause (`VoyagerMissionPanel.tsx`, `src/three/voyagerOverlay.ts`).
- **Surface Landings & Walks (`src/surface/`, `src/three/surfaceWalk/`)**: Lazy-loaded landing and walking experiences for **Moon (Apollo 11 Tranquility Base)**, **Mars (Perseverance at Jezero Crater)**, **Venus (Venera 13)**, and **Titan (Huygens at Adiri)**. Uses real mission speeds (sped up), altitude-driven stages (with visible parachute release on Mars, Venus, and Titan), a single craft handed to the ground at touchdown, soft site-accurate lighting and low dust puff on Venus, canvas-tap protection so taps never leave the walk, and **Back to orbit** (`Esc`).
- **NASA Blue Marble Earth with Real Sun Direction**: Loads NASA Visible Earth Blue Marble Next Generation with clouds, atmospheric rim scattering, dark night side, and city lights synced to the real Sun direction.
- **Spacecraft Chase Camera & Real-Order Earth Orbit Rings**: Picking any spacecraft smoothly follows it from behind along its orbit (`cameraController.ts`). Earth-orbiting craft rings (**Hubble**, **TESS**, **Luna**) sit in real distance order with hidden rear arcs and fainter/thinner front crossings (`nasaMissionsOverlay.ts`).
- **Quiet Alerts**: Orbital, transit, and Lagrange notifications surface calmly without intrusive pop-ups.
- **Navigation Breadcrumb History & Celestial Voyage Guided Tour**: Persistent back/forward jump history (`NavigationBreadcrumbBar.tsx`) and a 25-stop, 5-chapter auto-playing guided cosmic tour with shareable deep links (`CelestialVoyageOverlay.tsx`).

### 4.5 Immersive WebXR (VR / AR), Audio, Voice & Export Tools
- **WebXR Stereoscopic VR & AR (`src/three/webXrController.ts`)**:
  - **6DoF VR Mode** with dual-controller laser picking, thumbstick free-flight, and 4 switchable *Celestial Office* domes (`Deep Space`, `Space Station`, `Mars Outpost`, `Lunar Observatory`) plus desktop preview mode (`Shift+V`).
  - **Cross-Platform AR**: WebXR passthrough & hit-test placement for Meta Quest / Android XR / Google XR with tabletop, room, and observatory scale presets, plus **Apple Vision Pro / visionOS Spatial AR Quick Look (`.usdz`)** binary export.
  - Built-in **VR / visionOS Setup Guide** modal (`XrSetupGuideModal.tsx`).
- **Procedural Web Audio Space Soundscape & Real Spacecraft Audio**:
  - 4-layer procedural synthesizer (`src/data/soundscapeEngine.ts`): host-star temperature-tuned Deep Space Drone, Keplerian period-ratio Orbital Harmonics, speed-modulated pink-noise Solar Wind, and focus/event chimes.
  - Authentic NASA/JPL & University of Iowa spacecraft electromagnetic plasma-wave audio recordings (`RealSpaceAudioPlayer.tsx`).
- **Voice Command Control (`VoiceCommandControl.tsx`)**: Browser Web Speech API hands-free navigation ("focus Mars", "switch to TRAPPIST-1", "pause", "show habitable zone", etc.) with explicit user permission preference.
- **Export, Reporting & Sharing Suite**:
  - High-resolution **PNG Screenshot Compositor** (`S`) with HUD metadata watermark (`src/three/screenshotCompositor.ts`).
  - **Orbital Data Export Modal** (`Shift+S`): JSON orbital telemetry, CSV ephemeris tables, and formatted **PDF Scientific Reports** via `jsPDF` (`OrbitalExportModal.tsx`, `src/data/orbitalPdfExport.ts`).
  - **Shareable Deep-Link URLs & QR Codes**: Instant view-state URL encoding and scannable QR modal (`ShareQrModal.tsx`, `src/data/shareView.ts`).
  - **Review Notes & Grounded Briefings (`N`)**: Editable persistent planetary field notes with Markdown export and optional live Google Search grounded updates (`SolarSystemNotesModal.tsx`).

---

## 5. Backend API Specification & Public Data Integrations

All external network requests are mediated through `server.ts` on the same origin (`http://localhost:3000/api/*`). No API secrets or credentials are ever exposed to the browser bundle.

### 5.1 Endpoint Catalog

| Method | Path | Purpose | Rate Limited | Cache TTL | API Key Required |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `GET` | `/api/health` | Service health & Gemini grounding availability flag | No | None | No |
| `POST` | `/api/astronomy/briefing` | Live Google Search grounded astronomy briefing | Yes (45/min) | 5 min (max 120) | Optional (`GEMINI_API_KEY`) |
| `GET` | `/api/sbdb?q=...&simDays=...` | Live NASA/JPL Small-Body Database orbital & physical lookup | Yes (45/min) | 15 min | No |
| `GET` | `/api/exoplanets/count` | Live count of confirmed exoplanets (NASA IPAC `pscomppars`) | Yes (45/min) | 60 min | No |
| `GET` | `/api/exoplanets/search?q=...` | Live NASA Exoplanet Archive TAP host-star system search | Yes (45/min) | 15 min | No |
| `GET` | `/api/catalog/lookup?q=...` | Live CDS SIMBAD TAP deep-sky, galaxy & star catalog lookup | Yes (45/min) | 15 min | No |

### 5.2 Upstream Allowlist & Security Controls

1. **Strict HTTPS Host Allowlist**: `fetchAllowlistedJson()` permits outbound requests exclusively over `https:` with `redirect: 'error'` to three official public scientific hosts:
   - `ssd-api.jpl.nasa.gov` (NASA/JPL Small-Body Database)
   - `exoplanetarchive.ipac.caltech.edu` (NASA Exoplanet Archive / Caltech IPAC)
   - `simbad.cds.unistra.fr` (CDS SIMBAD Astronomical Database, Strasbourg)
2. **ADQL Injection Prevention**: All TAP queries constructed by `buildSafeExoplanetAdql()` and `buildSafeSimbadAdql()` in `src/data/liveAstronomy.ts` restrict input to strict alphanumeric/catalog character allowlists, escape SQL quotes, and enforce maximum query lengths.
3. **Resource & Abuse Protection**:
   - Express JSON body parser capped at `64kb`.
   - Per-IP sliding-window rate limiter (`45 requests / 60 seconds`, bounded map size `500` entries) enforced on every external proxy endpoint and `/api/astronomy/briefing`.
   - `AbortController` upstream timeout capped at `9,000 ms`.
   - Upstream response payload size guarded at `512 KB` via both upfront `Content-Length` header inspection and post-read UTF-8 byte-length validation.
   - Graceful fallback handling: upstream 5xx errors return HTTP `502`, timeouts return `504`, and `/api/exoplanets/count` degrades cleanly to a baseline verified count (`6,128`) if offline.

---

## 6. Application State Model, Persistence & Deep-Link Schema

### 6.1 Display Settings (`src/types/displaySettings.ts`)

All 72 visual, physical, lighting, overlay, and XR toggles live in a single strongly-typed `OrreryDisplaySettings` interface (`DEFAULT_DISPLAY_SETTINGS`), synchronized between React UI controls (`App.tsx`, `BottomControlDock.tsx`) and the Three.js render loop (`OrreryViewport.tsx` via `propsRef` to avoid tearing down WebGL state on UI changes).

Key groups include:
- **Orbits & Trails**: `showOrbits`, `showCircularOrbits`, `showTrails`, `fadeOrbit`, `trailFadeStrength`, `trailLengthFraction`, `depthFadeTrails`, `orbitColors`.
- **Gravity & Lagrange**: `showGravityWell`, `showLagrangePoints`, `showSunEarthLagrange`, `showL4L5Labels`, `showLagrangeContours`, `showLagrangePath`, `showLagrangeSparklines`, `lagrangeCrossingGlowIntensity`, `showHaloOrbits`, `showHillSphere`, `showStabilityHeatmap`, `showGravityAssist`.
- **Vectors & Forces**: `showVelocityVectors`, `showAllVelocityVectors`, `showTidalForces`, `showCollisionProximity`, `showDopplerShift`.
- **Resonances & Perturbations**: `showResonances`, `showResonanceMap`, `showResonanceChains`, `showPeriodHistogram`, `showPerturbationAnalysis`.
- **Astronomy & Scales**: `showHabitableZone`, `showBiosignatures`, `showOrreryDial`, `showEclipticGrid`, `showHeliopause`, `showVoyagerTrajectories`, `showSolarEjecta`, `parallaxView`, `showConstellations`, `showCelestialSphere`, `showSpectralClasses`, `starClusterView`, `galaxyView`, `lightTravelDelay`, `lightDelayScale`.
- **Appearance, Lighting & Surfaces**: `sunIntensity`, `starGlowIntensity`, `showBloomLensFlares`, `lightingEnvironment`, `ambientLightEnabled`, `dynamicLighting`, `showRings`, `showRotation`, `surfaceColorMode`, `surfaceMaterialSource`, `bodyMaterialOverrides`, `showPlanetInterior`.
- **WebXR VR/AR**: `vrEnvironment`, `vrEnvironmentDesktopPreview`, `arScalePreset`, `arHitTestPlacement`.

### 6.2 Client-Side `localStorage` Persistence Keys

All user-generated local state is persisted cleanly in browser `localStorage` with defensive schema parsing and capacity caps:

| `localStorage` Key | Module | Purpose & Cap |
| :--- | :--- | :--- |
| `celestial-orrery:nasa-imported-systems:v1` | `src/data/liveAstronomy.ts` | Live-imported NASA Exoplanet Archive systems (max 12) |
| `celestial-orrery:custom-small-bodies:v1` | `src/data/customSmallBodies.ts` | User-added custom asteroids, comets & JPL SBDB small bodies |
| `celestial-orrery:user-planet-notes:v1` | `src/data/planetaryNotes.ts` | Personal planetary & star-system field notes |
| `celestial-orrery-observed-transit-log-v1` | `src/data/transitEventLog.ts` | Observed exoplanet/solar transit session log (max 60) |
| `celestial-orrery-recent-searches-v1` | `src/data/recentSearches.ts` | Quick-access recent search history |
| `celestial-orrery-voice-permission` | `src/components/VoiceCommandControl.tsx` | User's microphone/voice command consent preference |

### 6.3 Shareable Deep-Link URL Schema (`src/data/shareView.ts`)

Celestial Orrery encodes view state into clean URL query parameters (shareable via link or QR code), supporting:
- Active star system (`sys`), focused body/moon (`body`, `moon`), simulation epoch (`epoch`), playback speed (`speed`), camera perspective (`view`), Star Cluster / Galaxy / Cosmic Web view mode (`scale`, `galaxy`), and direct **Celestial Voyage** tour stop auto-launch (`voyage`).

---

## 7. Complete Codebase & Module Reference

### 7.1 Workspace Root Files

| File | Role |
| :--- | :--- |
| `server.ts` | Express 5 + Vite middleware server; 6 `/api/*` endpoints, security allowlist, rate limiter, caching, SPA fallback |
| `index.html` | HTML5 entry point with SEO/OpenGraph metadata and webfont setup |
| `package.json` | Dependencies and npm scripts (`dev`, `start`, `build`, `preview`, `lint`, `test`, `clean`) |
| `vite.config.ts` | Vite 8 React + Tailwind CSS v4 build configuration |
| `tsconfig.json` | Strict TypeScript compiler configuration |
| `metadata.json` | Application identity metadata (`Celestial Orrery`) |
| `.env.example` | Environment variable template (optional `GEMINI_API_KEY`) |
| `README.md` | Quick-start guide and visual gallery |
| `DOCUMENTATION.md` | This official technical and product documentation |

### 7.2 React Components (`src/components/` — 64 Modules)

| Category | Components |
| :--- | :--- |
| **Core Shell & 3D Viewport** | `OrreryViewport.tsx`, `AppErrorBoundary.tsx`, `OverlayPresence.tsx`, `BottomControlDock.tsx`, `NavigationBreadcrumbBar.tsx`, `OrbitalEventTicker.tsx` |
| **Telemetry, Landings & Planetary Inspection** | `TelemetryCard.tsx`, `SurfaceWalkHud.tsx`, `MoonPhasesPanel.tsx`, `MiniTransitLightCurve.tsx`, `PlanetInteriorOverlay.tsx`, `ExoplanetSurfaceModal.tsx`, `ChemicalCompositionModal.tsx`, `ColorTooltip.tsx` |
| **Multi-Scale & Mission Explorers** | `GalaxyExplorerPanel.tsx`, `StarClusterPanel.tsx`, `StarClusterBubbleChart.tsx`, `VoyagerMissionPanel.tsx`, `CelestialVoyageOverlay.tsx`, `CustomBodiesPanel.tsx`, `ExoplanetArchiveModal.tsx` |
| **Astrophysics Overlays & Charts** | `DiscoveryPanel.tsx`, `HabitableZoneChartModal.tsx`, `ScaleComparisonOverlay.tsx`, `LightCurveModal.tsx`, `TransitSnrOverlay.tsx`, `TransitEventLogModal.tsx`, `BiosignatureOverlay.tsx`, `DopplerSpectrographBar.tsx`, `ParallaxPanel.tsx`, `LagrangePotentialOverlay.tsx`, `LagrangePotentialSparklineOverlay.tsx`, `OrbitalPerturbationOverlay.tsx`, `PeriodHistogramOverlay.tsx`, `ResonanceChainOverlay.tsx`, `ResonanceNotificationPanel.tsx`, `FastForwardEventPanel.tsx` |
| **Audio, Voice, Reference & Export** | `SoundscapeControl.tsx`, `RealSpaceAudioPlayer.tsx`, `VoiceCommandControl.tsx`, `SolarSystemNotesModal.tsx`, `SystemComparisonModal.tsx`, `GlossaryModal.tsx`, `KeyboardShortcutsModal.tsx`, `XrSetupGuideModal.tsx`, `OrbitalExportModal.tsx`, `ShareQrModal.tsx`, `QrCodeCanvas.tsx` |

### 7.3 Domain & Astrophysics Engine (`src/data/` — 93 Modules + 111 Test Suites; `src/surface/` — 6 Modules)

| Domain | Key Modules |
| :--- | :--- |
| **Star Systems & Ephemerides** | `systems.ts`, `customSmallBodies.ts`, `voyagerMissions.ts`, `moonPhases.ts`, `orbitalEvents.ts`, `orbitalPhasing.ts`, `fastForwardEvent.ts`, `fastTravel.ts`, `timeScaleEasing.ts`, `orbitSpeedPresets.ts`, `orbitalAutoTransition.ts` |
| **Surface Landings (`src/surface/`)** | `surfaceSites.ts`, `surfaceTypes.ts`, `surfaceLocomotion.ts`, `surfaceCraterField.ts`, `surfaceAstronomy.ts`, `surfaceWalkKeys.ts` |
| **Gravity, Lagrange & Dynamics** | `sunEarthLagrange.ts`, `lagrangePath.ts`, `lagrangePotentialSurface.ts`, `lagrangePotentialHistory.ts`, `lagrangeNotifications.ts`, `haloOrbits.ts`, `hillSphereMetrics.ts`, `orbitalPerturbations.ts`, `tidalForces.ts`, `velocityVectors.ts`, `collisionProximity.ts`, `gravityAssist.ts`, `resonances.ts`, `resonanceChains.ts`, `resonanceNotifications.ts`, `periodHistogram.ts`, `circularOrbitOverlay.ts`, `orbitAppearance.ts` |
| **Exoplanets, Light & Habitability** | `habitability.ts`, `biosignatures.ts`, `atmosphericComposition.ts`, `planetaryComposition.ts`, `planetaryInteriors.ts`, `planetaryAlbedoMaps.ts`, `surfaceTopography.ts`, `transitLightCurve.ts`, `transitSnr.ts`, `transitOrbitAlerts.ts`, `transitEventLog.ts`, `dopplerShift.ts`, `lightTravelDelay.ts`, `solarEjecta.ts` |
| **Stars, Galaxies & Cosmic Web** | `starClusterCatalog.ts`, `starClusterChart.ts`, `galacticCatalog.ts`, `blackHoles.ts`, `constellations.ts`, `celestialCoordinates.ts`, `parallax.ts`, `starGlow.ts`, `stellarBloomOptics.ts`, `lightingEnvironment.ts` |
| **Live APIs, Credits, Audio, Tour & Sharing** | `liveAstronomy.ts`, `imageAndDataCredits.ts`, `astronomyBriefing.ts`, `astronomyGlossary.ts`, `planetaryNotes.ts`, `celestialVoyage.ts`, `navigationHistory.ts`, `systemSearch.ts`, `recentSearches.ts`, `soundscapeEngine.ts`, `realSpaceAudio.ts`, `voiceCommands.ts`, `vrEnvironments.ts`, `scaleComparison.ts`, `telemetryFormatters.ts`, `colorTooltips.ts`, `overlayTransition.ts`, `orbitalExport.ts`, `orbitalPdfExport.ts`, `orbitPathShare.ts`, `shareView.ts` |

### 7.4 Three.js 3D Scene & Shader Modules (`src/three/` — 61 Modules + 6 in `surfaceWalk/`)

| Category | Modules |
| :--- | :--- |
| **Core Models, Textures & Camera** | `celestialModels.ts`, `realSkySphere.ts`, `proceduralTextures.ts`, `planetaryAlbedoTextures.ts`, `planetaryGeography.ts`, `planetInteriorCutaway.ts`, `surfaceTerrainMesh.ts`, `cameraController.ts`, `pickingController.ts`, `labelProjector.ts`, `interstellarTransition.ts`, `screenshotCompositor.ts` |
| **Surface Walks (`src/three/surfaceWalk/`)** | `moonSurfaceScene.ts`, `apollo11Hardware.ts`, `lunarSkyDome.ts`, `marsSurfaceScene.ts`, `venusSurfaceScene.ts`, `titanSurfaceScene.ts` |
| **Post-Processing & Lighting** | `stellarLensFlarePass.ts`, `anamorphicFlarePass.ts`, `highSpeedStreakPass.ts`, `sunLensFlare.ts`, `spectralClassHalo.ts` |
| **Multi-Scale Environments** | `galacticLayer.ts`, `starClusterLayer.ts`, `zodiacConstellations.ts`, `celestialSphereGrid.ts`, `nasaMissionsOverlay.ts`, `voyagerOverlay.ts`, `customSmallBodiesOverlay.ts` |
| **Physics & Analytical Overlays** | `gravityWell.ts`, `lagrangeContours.ts`, `lagrangePathOverlay.ts`, `lagrangeThresholdCrossingOverlay.ts`, `sunEarthLagrangeOverlay.ts`, `haloOrbitsOverlay.ts`, `allVelocityVectorsOverlay.ts`, `vectorFlowShaders.ts`, `tidalForcesOverlay.ts`, `orbitalResonanceOverlay.ts`, `resonanceMapOverlay.ts`, `resonanceChainOverlay.ts`, `periodVisualizerOverlay.ts`, `collisionProximityOverlay.ts`, `circularOrbitOverlay.ts`, `dopplerShiftOverlay.ts`, `lightDelayOverlay.ts`, `solarEjectaOverlay.ts`, `gravityAssistOverlay.ts`, `rotationCycleOverlay.ts` |
| **WebXR Spatial VR/AR** | `webXrController.ts`, `vrEnvironmentDome.ts` |

---

## 8. Keyboard Shortcuts & User Controls

Press `?` anywhere in the application to open the interactive Keyboard Shortcuts reference modal.

| Category | Shortcut | Action |
| :--- | :--- | :--- |
| **Playback & Time** | `Space` | Play / pause orbital simulation |
| | `R` | Reverse time direction (`FWD` / `REV`) |
| | `[` / `]` | Halve / double simulation speed |
| | `0` | Reset epoch to default date |
| **Navigation** | `1` – `9` | Switch active star system (6 built-in + live NASA imported systems) |
| | `←` / `→` | Focus previous / next celestial body |
| | `V` | Cycle camera perspective view |
| | `Shift+M` | Toggle Orbit Snap camera distance lock |
| | `Shift+V` | Cycle VR Celestial Office environment |
| | `\` / `Shift+\` | Toggle Star Cluster View / Expand to Milky Way, 44 Galaxies & Cosmic Web |
| | `Esc` | Leave surface walk, return to system overview, or close active modal |
| **Overlays & Physics** | `O` / `Shift+O` / `Shift+D` | Toggle orbit paths / Fade Orbit / camera-depth fade |
| | `Shift+E` / `T` / `L` | Ideal Circular Orbit / orbital trails / 3D labels |
| | `Z` / `Shift+Z` / `/` | Habitable Zone / Bio-Signatures / Discovery Mode |
| | `D` / `E` / `F` / `B` | Ecliptic dial / radial grid / gravity well / heliopause |
| | `K` / `,` | Focused planet Hill sphere / stability heatmap |
| | `G` / `Shift+G` / `J` / `Shift+J` / `Shift+K` | L1–L5 points / Sun–Earth L1–L5 / contours / Lagrange paths / 100-orbit sparklines |
| | `W` / `Shift+W` / `Shift+T` | Focused velocity vectors / all velocity vectors / tidal force vectors |
| | `X` / `Shift+X` / `Shift+R` / `Shift+P` | Resonance conjunctions / 3D resonance arcs / resonance chains / period histogram |
| | `Shift+N` / `Shift+C` / `P` / `.` | N-body perturbations / collision proximity / parallax view / light-travel delay |
| | `Q` / `Shift+Q` / `;` / `I` / `U` / `Shift+A` | Spectral halos / planetary interior cutaway / sidereal spin / rings / constellations / RA-Dec grid |
| **Lighting & Materials** | `Y` / `Shift+B` / `Shift+L` / `A` / `M` | Dynamic lighting / bloom & flares / lighting preset / ambient fill / true vs. false albedo |
| **Tools & Export** | `S` / `Shift+S` | Export PNG screenshot / Export JSON orbital telemetry |
| | `=` / `C` / `N` | D3 Scale Comparison / System Comparison / Review Notes |
| | `Shift+F` / `Shift+I` / `Shift+H` | Light Curve modal / Exoplanet Surface Viewer / Mass–Orbit HZ Chart |
| | `H` / `?` | Toggle Zen Mode (hide HUD) / Keyboard Shortcuts modal |

---

## 9. Installation, Configuration, Build & Operations

### 9.1 Local Setup

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure GEMINI_API_KEY for live Google Search briefings in Review Notes
cp .env.example .env

# 3. Start full-stack development server (Express + Vite on http://localhost:3000)
npm run dev
```

### 9.2 NPM Scripts

| Script | Command | Description |
| :--- | :--- | :--- |
| `npm run dev` | `tsx server.ts` | Starts Express + Vite middleware dev server on port `3000` |
| `npm run build` | `vite build` | Compiles optimized production SPA bundle into `dist/` |
| `npm start` | `node server.ts` | Runs production Express server serving `dist/` and `/api/*` |
| `npm run preview` | `vite preview` | Previews static bundle locally |
| `npm run lint` | `tsc --noEmit` | Full TypeScript type verification across all source & test files |
| `npm test` | `vitest run` | Executes all 111 unit/integration test suites (705 passed, 3 skipped) |
| `npm run clean` | `rm -rf dist` | Removes build output artifacts |

### 9.3 Environment Variables

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `GEMINI_API_KEY` | Optional | *(unset)* | Enables server-side live Google Search grounded briefings at `POST /api/astronomy/briefing`. Never exposed to client code. |
| `PORT` | Optional | `3000` | HTTP port bound by `server.ts`. |
| `NODE_ENV` | Optional | `development` | Set to `production` to serve pre-built assets from `dist/`. |

---

## 10. Official Code Review, Security Safeguards & Remediation Record

A comprehensive full-stack engineering review was performed across `server.ts`, `src/server/handlers/`, `functions/`, `src/components/` (64 modules), `src/data/` (93 modules), `src/surface/` (6 modules), and `src/three/` (61 modules + 6 surface-walk scenes).

### 10.1 Audit Summary

| Audit Domain | Result | Notes |
| :--- | :---: | :--- |
| **Hosting & Production Deploy** | **Live (Cloudflare Pages)** | Free tier at [https://celestial-orrery.pages.dev](https://celestial-orrery.pages.dev) (see `DEPLOY-CLOUDFLARE.md`) |
| **TypeScript Type Safety & Lint** | **Pass (0 errors)** | `tsc --noEmit` verified clean |
| **Automated Unit & Integration Suite** | **Pass (705/705, 3 skipped)** | All 111 Vitest suites passing across orbital mechanics, CR3BP, galaxies, surface walks, docs counts, live APIs, and XR |
| **Production Build & Assets** | **Pass** | Clean Vite production build; `public/` holds 79 files |

### 10.2 Issues Identified & Remediated

| # | Area | Finding | Resolution Implemented |
| :-: | :--- | :--- | :--- |
| 1 | **Backend Rate Limiting** (`server.ts`) | `POST /api/astronomy/briefing` lacked the per-IP sliding-window rate limiter enforced on the other external proxy routes. | Added `checkProxyRateLimit(req)` returning HTTP `429` when request budgets are exceeded. |
| 2 | **Backend Payload Protection** (`server.ts`) | `fetchAllowlistedJson()` checked response size only after reading the full body into memory. | Added an upfront `Content-Length` header size guard (`> 512 KB`) before reading the response stream, in addition to the UTF-8 byte-length check. |
| 3 | **Upstream Error Mapping** (`server.ts`) | `/api/sbdb` mapped upstream JPL `5xx` server errors to HTTP `404` ("not found") instead of a temporary gateway error. | Added explicit `status >= 500` handling returning HTTP `502` with a clear retry message. |
| 4 | **WebGL1 Compatibility** (`OrreryViewport.tsx`) | `afterDraw()` invoked `gl.fenceSync()` assuming WebGL2 without checking method availability on WebGL1 fallback contexts. | Added a defensive `!gl || typeof gl.fenceSync !== 'function'` fallback using a safe timeout. |
| 5 | **WebGL Compositing Performance** (`GlossaryModal.tsx`, `ExoplanetArchiveModal.tsx`, `AppErrorBoundary.tsx`) | Three modal backdrops used CSS `backdrop-blur-*` over the live WebGL canvas, which can stall software WebGL compositing. | Replaced `backdrop-blur-*` with crisp semi-opaque dark backdrops (`bg-[#020409]/85` and `bg-[#0a0f1c]/98`). |
| 6 | **Download Reliability & Link Validation** (`SolarSystemNotesModal.tsx`) | Synchronous `URL.revokeObjectURL()` immediately after `a.click()` could cancel Markdown downloads on Safari/WebKit; external grounding source links lacked a client-side protocol check. | Deferred `URL.revokeObjectURL()` by `1000 ms` and added a client-side `http:` / `https:` URL protocol guard before rendering clickable citations. |
| 7 | **Web Audio Graph Cleanup** (`soundscapeEngine.ts`) | `SpaceSoundscapeEngine.dispose()` stopped oscillators but left filter and gain nodes (`droneFilter`, `windFilter`, `droneGain`, `harmonicsGain`, `windGain`, `masterGain`) connected/referenced. | Disconnected and nulled all audio filter, gain, and source nodes during disposal. |
| 8 | **Configuration & Docs Accuracy** (`.env.example`, `KeyboardShortcutsModal.tsx`, `README.md`, `DOCUMENTATION.md`) | `.env.example` referenced in setup instructions was missing; keyboard shortcuts listed `1–5` instead of `1–9`; earlier docs cited outdated galaxy/landmark/test counts. | Created `.env.example`, updated shortcuts modal to `1–9` (built-in + NASA imported systems), synced `README.md` and `DOCUMENTATION.md` with live catalog/test counts (44 galaxies, 18 landmarks, 18 Cosmic Web nodes, 15 black holes, 51 stars, 111 test files), and added `prompt24aDocsCounts.test.ts`. |
| 9 | **Unused Locals & Imports Cleanup** (9 source/test files) | 15 unused imports and dead local variables identified under strict `--noUnusedLocals` checks (`OrreryViewport.tsx`, `BottomControlDock.tsx`, `OrbitalEventTicker.tsx`, `TelemetryCard.tsx`, `TransitSnrOverlay.tsx`, `lightTravelDelay.ts`, `celestialModels.ts`, `galacticLayer.ts`, `astrophysics.test.ts`). | Removed all 15 unused bindings cleanly while preserving full runtime behavior and passing tests. |

### 10.3 Verified Security Safeguards

- **Server-Side Secret Isolation**: All API keys (`GEMINI_API_KEY`) stay strictly on the Express server and never enter browser bundles.
- **Strict Outbound Allowlist & Safe Query Construction**: External astronomy lookups are locked to three HTTPS scientific endpoints (NASA/JPL, NASA IPAC, CDS SIMBAD) with redirects disabled, strict input sanitization, and safe query escaping.
- **Abuse & Resource Boundaries**: Rate limiting, 9-second timeouts, 64 KB request limits, and 512 KB upstream payload caps protect server availability, while client-side rendering validates external link protocols and uses safe React bindings with zero raw HTML injection.
