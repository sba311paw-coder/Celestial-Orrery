import { CelestialBodyData, MoonSpec, StarSystemData } from './systems';

export interface BodyFieldNote {
  trueColorFeatures: string;
  falseAlbedoInterpretation: string;
  atmosphereAndRings: string;
  scienceHighlights: string;
  moonCountLabel: string;
}

export interface MoonPhysicalDetail {
  id: string;
  parentBodyId: string;
  name: string;
  classification: string;
  radiusKm: number;
  massEarth: number;
  semiMajorAxisKm: number;
  gravityG: number;
  meanTempK: number;
  discoveryInfo: string;
  features: string;
}

export const MOON_DETAILS: Record<string, MoonPhysicalDetail> = {
  moon: {
    id: 'moon',
    parentBodyId: 'earth',
    name: 'Luna (The Moon)',
    classification: 'Tidally Locked Silicate Satellite',
    radiusKm: 1737.4,
    massEarth: 0.0123,
    semiMajorAxisKm: 384400,
    gravityG: 0.165,
    meanTempK: 220,
    discoveryInfo: 'Apollo / LRO Reference · Synchronous 27.32 d Orbit',
    features:
      'Dark basaltic Lunar Maria (Imbrium, Serenitatis, Tranquillitatis, Oceanus Procellarum) contrast against bright anorthositic cratered highlands and bright ray ejecta (Tycho, Copernicus).',
  },
  phobos: {
    id: 'phobos',
    parentBodyId: 'mars',
    name: 'Phobos',
    classification: 'Inner Martian Capture / Rubble-Pile Moon',
    radiusKm: 11.27,
    massEarth: 1.78e-9,
    semiMajorAxisKm: 9376,
    gravityG: 0.00058,
    meanTempK: 233,
    discoveryInfo: 'Asaph Hall · 1877 · Sub-Synchronous 7.66 h Orbit',
    features:
      'Orbits Mars faster than Mars rotates, rising in the west and setting in the east. Dominated by the Stickney impact crater and parallel tidal-stress grooves.',
  },
  deimos: {
    id: 'deimos',
    parentBodyId: 'mars',
    name: 'Deimos',
    classification: 'Outer Martian Carbonaceous Moon',
    radiusKm: 6.2,
    massEarth: 2.47e-10,
    semiMajorAxisKm: 23463,
    gravityG: 0.0003,
    meanTempK: 233,
    discoveryInfo: 'Asaph Hall · 1877 · 30.3 h Orbit',
    features:
      'Smooth regolith-blanketed C-type body slowly spiraling outward from Mars, showing subdued craters filled by fine dust.',
  },
  io: {
    id: 'io',
    parentBodyId: 'jupiter',
    name: 'Io',
    classification: 'Tidally Heated Volcanic Galilean Moon',
    radiusKm: 1821.6,
    massEarth: 0.01496,
    semiMajorAxisKm: 421700,
    gravityG: 0.183,
    meanTempK: 110,
    discoveryInfo: 'Galileo Galilei · 1610 · 4:2:1 Laplace Resonance',
    features:
      'Most volcanically active world in the Solar System, mottled in yellow-orange sulfur frosts and dark silicate calderas driven by Laplace resonance tidal flexing with Europa and Ganymede.',
  },
  europa: {
    id: 'europa',
    parentBodyId: 'jupiter',
    name: 'Europa',
    classification: 'Subsurface-Ocean Icy Galilean Moon',
    radiusKm: 1560.8,
    massEarth: 0.00804,
    semiMajorAxisKm: 671034,
    gravityG: 0.134,
    meanTempK: 102,
    discoveryInfo: 'Galileo Galilei · 1610 · Prime Astrobiology Target',
    features:
      'Bright water-ice crust crisscrossed by reddish-brown hydrated salt lineae ridges flexing over a global liquid saltwater ocean.',
  },
  ganymede: {
    id: 'ganymede',
    parentBodyId: 'jupiter',
    name: 'Ganymede',
    classification: 'Magnetized Icy-Silicate Moon',
    radiusKm: 2634.1,
    massEarth: 0.0248,
    semiMajorAxisKm: 1070412,
    gravityG: 0.146,
    meanTempK: 110,
    discoveryInfo: 'Galileo Galilei · 1610 · Largest Solar Moon',
    features:
      'Larger than Mercury and the only moon with an intrinsic dipole magnetosphere, displaying dark ancient cratered regions alongside bright grooved tectonic terrain.',
  },
  callisto: {
    id: 'callisto',
    parentBodyId: 'jupiter',
    name: 'Callisto',
    classification: 'Ancient Cratered Outer Galilean Moon',
    radiusKm: 2410.3,
    massEarth: 0.018,
    semiMajorAxisKm: 1882709,
    gravityG: 0.126,
    meanTempK: 134,
    discoveryInfo: 'Galileo Galilei · 1610 · Valhalla Multi-Ring Basin',
    features:
      'One of the oldest, most heavily cratered surfaces in the Solar System, mixing dark carbonaceous dust with bright excavated water-ice rims.',
  },
  enceladus: {
    id: 'enceladus',
    parentBodyId: 'saturn',
    name: 'Enceladus',
    classification: 'Cryovolcanic E-Ring Ocean Moon',
    radiusKm: 252.1,
    massEarth: 1.8e-5,
    semiMajorAxisKm: 237948,
    gravityG: 0.0113,
    meanTempK: 75,
    discoveryInfo: 'William Herschel · 1789 · Cassini Plume Discovery',
    features:
      'Highest albedo body in the Solar System (~0.81), venting hydrothermal water-ice plumes from warm cyan-tinted south-polar "tiger stripe" fractures.',
  },
  titan: {
    id: 'titan',
    parentBodyId: 'saturn',
    name: 'Titan',
    classification: 'Dense-Atmosphere Hydrocarbon World',
    radiusKm: 2574.7,
    massEarth: 0.0225,
    semiMajorAxisKm: 1221870,
    gravityG: 0.138,
    meanTempK: 94,
    discoveryInfo: 'Christiaan Huygens · 1655 · 1.45 bar N₂/CH₄ Air',
    features:
      'Enveloped in golden-orange photochemical tholin haze concealing liquid methane/ethane seas (Kraken Mare, Ligeia Mare) and water-ice bedrock. Plains have two organic layers, a light “fluffy snow” top over a denser ground layer (JGR Planets, Apr 2026). The surface is young, about 300 to 340 million years (GRL 2026). JWST found an unknown 5.11 µm surface signal on Titan and Pluto (A&A, Jul 2026).',
  },
  titania: {
    id: 'titania',
    parentBodyId: 'uranus',
    name: 'Titania',
    classification: 'Largest Uranian Ice-Rock Moon',
    radiusKm: 788.4,
    massEarth: 5.9e-4,
    semiMajorAxisKm: 435910,
    gravityG: 0.038,
    meanTempK: 70,
    discoveryInfo: 'William Herschel · 1787 · Messina Chasmata',
    features:
      'Equal parts water ice and rocky silicate core fractured by Messina Chasmata—a 1,500 km canyon formed as its interior froze and expanded.',
  },
  triton: {
    id: 'triton',
    parentBodyId: 'neptune',
    name: 'Triton',
    classification: 'Retrograde Captured Kuiper Belt Object',
    radiusKm: 1353.4,
    massEarth: 0.00359,
    semiMajorAxisKm: 354759,
    gravityG: 0.079,
    meanTempK: 38,
    discoveryInfo: 'William Lassell · 1846 · Retrograde 156.9° Orbit',
    features:
      'Orbits Neptune backward on an inclined path; exhibits pink nitrogen-methane frost, "cantaloupe" diapir terrain, and active nitrogen-ice geysers.',
  },
};

export const BODY_FIELD_NOTES: Record<string, BodyFieldNote> = {
  // ==========================================================================
  // SOLAR SYSTEM
  // ==========================================================================
  sol: {
    trueColorFeatures:
      'G2V photosphere (~5,772 K) with boiling convection granules, mid-latitude dark sunspot active regions, magnetic faculae, solar limb darkening, and magnetic prominence loops.',
    falseAlbedoInterpretation:
      'Host star emission drives directional day/night illumination, planetary ring shadows, and Rayleigh atmospheric crescents across the Solar System.',
    atmosphereAndRings: 'Chromosphere Fresnel rim and volumetric solar corona (~3.828 × 10²⁶ W luminosity).',
    scienceHighlights: 'Contains 99.86% of total Solar System mass; 25.4-day equatorial rotation period.',
    moonCountLabel: '8 Major Planets',
  },
  mercury: {
    trueColorFeatures:
      'MESSENGER-faithful warm grey-taupe silicate regolith featuring the smooth volcanic Caloris Basin, overlapping impact craters, bright ray ejecta, and thrust-fault scarps.',
    falseAlbedoInterpretation:
      'Indigo/cobalt marks low-reflectance basaltic basins; emerald/amber highlights intermediate plains; bright yellow traces fresh crater rims and ejecta rays.',
    atmosphereAndRings: 'Ultra-thin surface-bounded exosphere (O₂, Na, H₂, He, K). No rings.',
    scienceHighlights: 'Locked in a 3:2 spin-orbit resonance (3 rotations per 2 Mercury years) with an oversized iron core (~85% of planetary radius).',
    moonCountLabel: '0 Moons',
  },
  venus: {
    trueColorFeatures:
      'Bright ivory-cream sulfuric acid cloud decks sculpted into equatorial Y/V chevron waves and polar collars over a crushing 92-bar CO₂ atmosphere.',
    falseAlbedoInterpretation:
      'Cloud deck becomes translucent to expose Magellan-style radar topography: cobalt volcanic lowlands, crimson rift zones, and amber-gold Ishtar & Aphrodite Terra highlands.',
    atmosphereAndRings: 'Dense CO₂ + H₂SO₄ clouds; retrograde spin (−5,832.5 h) at 177.36° obliquity.',
    scienceHighlights: 'Hottest Solar System planet (737 K) due to runaway greenhouse trapping; solar day lasts 116.75 Earth days.',
    moonCountLabel: '0 Moons',
  },
  earth: {
    trueColorFeatures:
      'Geographically accurate WGS-84 continents (Americas, Africa, Eurasia, Australia, Greenland, Antarctica), Sahara/Gobi/Outback deserts, Amazon/Congo rainforests, Himalayan/Andean ranges, turquoise continental shelves, cyclone cloud belts, and dark-side urban night lights.',
    falseAlbedoInterpretation:
      'Abyssal indigo-to-cyan ocean bathymetry paired with hypsometric emerald lowlands, amber cratons, and crimson-magenta orogenic mountain belts across real landmasses.',
    atmosphereAndRings: '78% N₂, 21% O₂ Rayleigh-scattered sunlit crescent limb. No rings.',
    scienceHighlights: 'Only confirmed habitable ocean world with active plate tectonics, dipolar magnetic shielding, and stabilizing Luna.',
    moonCountLabel: '1 Moon (Luna)',
  },
  mars: {
    trueColorFeatures:
      'True Martian geography: dark Syrtis Major & Acidalia basaltic plains, Olympus Mons & Tharsis Montes shield volcanoes, Valles Marineris rift canyon, Hellas & Argyre basins, impact craters, and spiral-troughed polar ice caps.',
    falseAlbedoInterpretation:
      'MOLA laser-altimetry elevation ramp: cobalt Vastitas Borealis northern lowlands, teal/lime mid-plains, amber/magenta Tharsis & Olympus Mons rises, and cyan Valles Marineris canyon.',
    atmosphereAndRings: 'Thin ~6-millibar CO₂ atmosphere with dusty amber limb haze. No rings.',
    scienceHighlights: 'Exhibits a 5+ km hemispheric crustal dichotomy and seasonal CO₂ polar cap sublimation.',
    moonCountLabel: '2 Moons (Phobos, Deimos)',
  },
  jupiter: {
    trueColorFeatures:
      'Alternating cream ammonia zones and russet/ochre belts (NEB, SEB, NTB, STB), bluish equatorial festoons, polar slate haze, and the swirling anticyclonic Great Red Spot at 22°S.',
    falseAlbedoInterpretation:
      'UV/IR band contrast: indigo cyclonic belts, cyan shear boundaries, lime-gold reflective ammonia clouds, and crimson Great Red Spot storm core.',
    atmosphereAndRings: 'H₂/He envelope + faint gossamer dust rings; 9.93 h spin induces noticeable equatorial oblateness.',
    scienceHighlights: 'At 317.8 M⊕, sculpts the Asteroid Belt Kirkwood gaps and binds Io, Europa, and Ganymede in a 4:2:1 Laplace resonance.',
    moonCountLabel: '101 Known Moons (4 Galilean modeled)',
  },
  saturn: {
    trueColorFeatures:
      'Butterscotch-champagne banded atmosphere, north polar hexagonal jet-stream vortex (~78°N), and multi-band icy rings (C, B, Cassini Division, A, Encke Gap, F) casting a real-time planetary shadow cone.',
    falseAlbedoInterpretation:
      'Enhances subtle zonal wind shear and isolates the north polar hexagonal storm cell in crimson against indigo/teal/gold latitude bands.',
    atmosphereAndRings: 'H₂/He envelope (~0.687 g/cm³ mean density); water-ice ring system at 26.73° axial tilt.',
    scienceHighlights: 'Most oblate major planet (~10% equatorial bulge) with iconic seasonal ring plane illumination.',
    moonCountLabel: '285 Known Moons (Enceladus, Titan modeled)',
  },
  uranus: {
    trueColorFeatures:
      'Smooth pale aquamarine methane-tinted atmosphere with subtle seasonal polar hood brightening oriented sideways on a 97.77° retrograde tilt, encircled by 13 narrow dark rings.',
    falseAlbedoInterpretation:
      'Amplifies faint zonal methane-haze banding from deep cobalt to cyan and lime across its sideways rolling hemispheres.',
    atmosphereAndRings: 'H₂/He + ~2.3% methane atmosphere + narrow charcoal-dark ring system.',
    scienceHighlights: 'Extreme 97.77° axial obliquity subjects each pole to 42 continuous years of sunlight followed by 42 years of darkness.',
    moonCountLabel: '29 Known Moons (Titania modeled)',
  },
  neptune: {
    trueColorFeatures:
      'Vivid azure-cerulean methane atmosphere streaked with bright high-altitude methane-ice cirrus streaks and a dark anticyclonic Great Dark Spot vortex.',
    falseAlbedoInterpretation:
      'Highlights supersonic zonal wind bands (>2,000 km/h), cyan-to-gold shear strata, and crimson storm vortex contrast.',
    atmosphereAndRings: 'H₂/He + methane; 5 faint dusty rings and captured retrograde moon Triton.',
    scienceHighlights: 'Radiates 2.6× more internal thermal energy than it receives from the Sun, powering the Solar System’s fastest winds.',
    moonCountLabel: '16 Known Moons (Triton modeled)',
  },

  // ==========================================================================
  // TRAPPIST-1 SYSTEM
  // ==========================================================================
  'trappist-star': {
    trueColorFeatures:
      'M8V ultra-cool red dwarf photosphere (~2,566 K) glowing deep crimson-amber with large convective granules and magnetic flare spots.',
    falseAlbedoInterpretation:
      'Peak emission sits in the near-infrared, compacting the conservative habitable zone to just 0.024–0.049 AU.',
    atmosphereAndRings: 'Fully convective M8V interior; ~8.98% solar mass and ~11.9% solar radius (Jupiter-sized).',
    scienceHighlights: 'Hosts seven tidally locked Earth-sized rocky planets locked in the longest known resonant chain.',
    moonCountLabel: '7 Resonant Worlds',
  },
  'trappist-b': {
    trueColorFeatures:
      'Tidally locked dark basaltic world with scorched silicate plains and glowing tectonic magma fissures along sub-stellar tidal fracture zones.',
    falseAlbedoInterpretation:
      'Separates cooled dark basaltic crust (deep indigo/cyan) from hot volcanic rifts and thermal hotspots (amber/crimson).',
    atmosphereAndRings: 'Airless or ultra-tenuous exosphere confirmed by JWST MIRI 15 µm thermal emission (~400 K dayside).',
    scienceHighlights: 'Receives 4.2× Earth irradiance in a 1.51-day orbit; sits in an ~8:5 resonance with TRAPPIST-1 c.',
    moonCountLabel: '0 Modeled Moons',
  },
  'trappist-c': {
    trueColorFeatures:
      'Heavily cratered dark silicate regolith and fractured volcanic plains warmed to ~342 K under intense red-dwarf irradiation.',
    falseAlbedoInterpretation:
      'Maps ancient impact basins in cobalt/teal against raised highland rims and bright impact ejecta rays in gold.',
    atmosphereAndRings: 'JWST MIRI secondary-eclipse measurements rule out a thick Venus-like CO₂ atmosphere.',
    scienceHighlights: 'Completes an orbit every 2.42 days in a 5:3 mean-motion resonance with TRAPPIST-1 d.',
    moonCountLabel: '0 Modeled Moons',
  },
  'trappist-d': {
    trueColorFeatures:
      'Arid ferric-ochre rocky terrain with darkened volcanic lowlands and high-relief tectonic ridges straddling the inner habitable zone edge.',
    falseAlbedoInterpretation:
      'Reveals crustal elevation contrasts from low basalt basins (indigo/cyan) to uplifted highlands (amber/rose).',
    atmosphereAndRings: 'Thin volatile or desiccated atmosphere (~288 K equilibrium); subtle amber Rayleigh limb.',
    scienceHighlights: 'Lowest-mass inner planet (0.388 M⊕), sitting near the runaway greenhouse threshold at 0.0223 AU.',
    moonCountLabel: '0 Modeled Moons',
  },
  'trappist-e': {
    trueColorFeatures:
      'Deep oceanic basins, olive-emerald landmasses, polar ice caps, and subtle water-vapor cloud decks illuminated by warm M-dwarf starlight.',
    falseAlbedoInterpretation:
      'Separates deep ocean bathymetry (cobalt/cyan) from continental elevations and volcanic island arcs (emerald/amber/crimson).',
    atmosphereAndRings: 'High-priority N₂/CO₂ secondary atmosphere candidate with soft azure Rayleigh scattering limb.',
    scienceHighlights: 'Dense iron-core world (0.692 M⊕, 0.92 R⊕) in the middle of the habitable zone—widely ranked the top TRAPPIST-1 ocean target.',
    moonCountLabel: '0 Modeled Moons',
  },
  'trappist-f': {
    trueColorFeatures:
      'Ocean-ice transitional world with expansive glacial polar sheets, temperate ocean corridors, and fractured coastal archipelagos.',
    falseAlbedoInterpretation:
      'Highlights deep oceanic troughs vs continental ice margins and tectonic ridges across a volatile-rich crust.',
    atmosphereAndRings: 'Likely requires a ~1–2 bar CO₂ greenhouse envelope to keep its global surface ocean liquid at 219 K equilibrium.',
    scienceHighlights: 'Participates in a 3:2 outer resonance chain with TRAPPIST-1 e and 4:3 with TRAPPIST-1 g.',
    moonCountLabel: '0 Modeled Moons',
  },
  'trappist-g': {
    trueColorFeatures:
      'Bright fractured ice-shell continents, dark open sub-stellar ocean leads, and icy pressure ridges at the outer habitable zone boundary.',
    falseAlbedoInterpretation:
      'Highlights icy lineae fractures in warm orange-amber against dense cobalt/cyan ice plains.',
    atmosphereAndRings: 'Dense N₂/CO₂/H₂O envelope candidate (~199 K equilibrium) with pale blue limb scattering.',
    scienceHighlights: 'Largest planet in the TRAPPIST-1 system (1.13 R⊕, 1.32 M⊕), locked in a 4:3 resonance with TRAPPIST-1 f.',
    moonCountLabel: '0 Modeled Moons',
  },
  'trappist-h': {
    trueColorFeatures:
      'Cryogenic snowball crust laced with bright tectonic frost ridges and dark cryovolcanic troughs beyond the frost line.',
    falseAlbedoInterpretation:
      'Separates thick ice plateaus (cyan/emerald) from tectonic fracture lineae (orange/amber).',
    atmosphereAndRings: 'Frozen or tenuous N₂/CH₄ frost-vapor exosphere at ~173 K equilibrium.',
    scienceHighlights: 'Its 18.77-day period was famously predicted mathematically from 3-body Laplace resonances before transit confirmation.',
    moonCountLabel: '0 Modeled Moons',
  },

  // ==========================================================================
  // KEPLER-186 SYSTEM
  // ==========================================================================
  'kepler186-star': {
    trueColorFeatures:
      'M1V warm orange-red dwarf photosphere (~3,755 K) with active magnetic sunspot belts and soft coronal glow.',
    falseAlbedoInterpretation:
      'Radiates 5.5% of the Sun’s luminosity, placing the habitable zone between 0.23 and 0.46 AU.',
    atmosphereAndRings: 'K/M-transition dwarf (~0.544 M☉); ~579 light-years distant in Cygnus.',
    scienceHighlights: 'Milestone host star where Kepler-186 f proved Earth-sized habitable-zone worlds exist beyond our Sun.',
    moonCountLabel: '5 Known Planets',
  },
  'kepler186-b': {
    trueColorFeatures:
      'Scorched dark basalt crust veined with incandescent silicate magma rifts from intense stellar irradiation (579 K).',
    falseAlbedoInterpretation:
      'Contrasts cooled volcanic shields (indigo/teal) against active molten crust fractures (amber/crimson).',
    atmosphereAndRings: 'Stripped rocky world or tenuous silicate-vapor atmosphere; 3.89-day orbit.',
    scienceHighlights: 'Innermost planet in Kepler-186, orbiting 10× closer to its star than Mercury orbits the Sun.',
    moonCountLabel: '0 Modeled Moons',
  },
  'kepler186-c': {
    trueColorFeatures:
      'Dense sulfurous yellow-cream haze layers sculpted into super-rotating chevron bands over a ~470 K greenhouse crust.',
    falseAlbedoInterpretation:
      'Pierces the upper haze to highlight high-altitude plateaus and equatorial rift belts.',
    atmosphereAndRings: 'Thick CO₂/SO₂ super-Venus envelope (~1.25 R⊕) at 0.057 AU.',
    scienceHighlights: 'Forms a compact inner resonant architecture alongside Kepler-186 b, d, and e.',
    moonCountLabel: '0 Modeled Moons',
  },
  'kepler186-d': {
    trueColorFeatures:
      'Rust-amber rocky super-Earth plateau terrain with extensive volcanic plains and fractured silicate highlands.',
    falseAlbedoInterpretation:
      'Iso-elevation ramp clearly separates low sedimentary basins (cobalt/cyan) from massive super-Earth shields (amber/rose).',
    atmosphereAndRings: 'Possible steam-rich or dense CO₂ atmosphere (~384 K equilibrium) with warm peach limb haze.',
    scienceHighlights: 'Largest world in the Kepler-186 system (~1.40 R⊕), right near the rocky-to-gaseous Fulton radius valley.',
    moonCountLabel: '0 Modeled Moons',
  },
  'kepler186-e': {
    trueColorFeatures:
      'Warm dusty ochre and iron-oxide plains with darker volcanic provinces orbiting just interior to the habitable zone.',
    falseAlbedoInterpretation:
      'Hypsometric topography reveals hemispheric elevation asymmetry and deep canyon rifts.',
    atmosphereAndRings: 'Likely desiccated rocky terrestrial or thin CO₂ atmosphere at ~323 K.',
    scienceHighlights: 'Completes an orbit every 22.41 days at 0.122 AU.',
    moonCountLabel: '0 Modeled Moons',
  },
  'kepler186-f': {
    trueColorFeatures:
      'Temperate oceans, dark-green continental landmasses under red-shifted M1 light, extensive polar ice caps, and cyclone cloud bands.',
    falseAlbedoInterpretation:
      'Highlights deep abyssal ocean basins (indigo/blue) vs coastal shelves, lowlands, and alpine ridges (emerald/gold/rose).',
    atmosphereAndRings: 'Requires a ~1–5 bar CO₂/N₂ greenhouse atmosphere to sustain liquid oceans at ~188 K equilibrium.',
    scienceHighlights: 'Historic first validated Earth-size planet (1.17 R⊕) discovered inside another star’s habitable zone (Quintana et al. 2014).',
    moonCountLabel: '0 Modeled Moons',
  },

  // ==========================================================================
  // 55 CANCRI (COPERNICUS) SYSTEM
  // ==========================================================================
  'cancri55-star': {
    trueColorFeatures:
      'G8V metal-rich yellow-orange main-sequence photosphere (~5,172 K) with granulated convection and active starspot belts.',
    falseAlbedoInterpretation:
      'Drives extreme thermal contrast from ultra-hot magma daysides at 0.015 AU to icy-cold outer gas giants at 5.77 AU.',
    atmosphereAndRings: '0.905 M☉ primary star in a wide binary pair with red dwarf 55 Cancri B.',
    scienceHighlights: 'One of the earliest known multi-planet exoplanet architectures, spanning five orders of magnitude in orbital period.',
    moonCountLabel: '5 Known Planets',
  },
  'cancri-e': {
    trueColorFeatures:
      'Glowing global silicate magma ocean (>2,500 K) on the tidally locked dayside transitioning into dark fractured crust near the terminator.',
    falseAlbedoInterpretation:
      'Thermal/compositional mapping highlights superheated lava seas in white-rose against cooler solidified basalt plates in indigo.',
    atmosphereAndRings: 'Transient CO₂/CO/SiO rock-vapor atmosphere detected via JWST NIRCam/MIRI phase curves.',
    scienceHighlights: 'Completes a full year in just 17.7 hours—one of the best-studied ultra-short-period rocky super-Earths.',
    moonCountLabel: '0 Modeled Moons',
  },
  'cancri-b': {
    trueColorFeatures:
      'Warm Jupiter-mass gas giant banded in golden-ochre silicate/alkali cloud decks with turbulent equatorial shear.',
    falseAlbedoInterpretation:
      'Enhances zonal jet boundaries and deep atmospheric hot spots across its tidally synchronized envelope.',
    atmosphereAndRings: 'Hydrogen-helium envelope heated to ~700 K; orbits every 14.65 days.',
    scienceHighlights: 'Discovered in 1996 (Galileo), locked near a 3:1 mean-motion resonance with outer companion Brahe (55 Cancri c).',
    moonCountLabel: '0 Modeled Moons',
  },
  'cancri-c': {
    trueColorFeatures:
      'Soft butterscotch-amber sub-Saturn gas giant with smooth zonal ammonia/alkali cloud strata.',
    falseAlbedoInterpretation:
      'Amplifies subtle mid-latitude wind-band contrasts and polar darkening.',
    atmosphereAndRings: 'H₂/He envelope (~54.4 M⊕) orbiting at 0.241 AU every 44.4 days.',
    scienceHighlights: 'Shares a 3:1 orbital resonance with 55 Cancri b, exchanging angular momentum over secular cycles.',
    moonCountLabel: '0 Modeled Moons',
  },
  'cancri-f': {
    trueColorFeatures:
      'Aquamarine-cyan temperate gas giant banded by high-altitude water-vapor clouds inside the star’s habitable zone.',
    falseAlbedoInterpretation:
      'Separates reflective water-cloud belts from deeper methane-absorbing atmospheric troughs.',
    atmosphereAndRings: '44.8 M⊕ temperate sub-Saturn (~278 K) with gentle cyan Rayleigh atmospheric limb.',
    scienceHighlights: 'Orbits right inside 55 Cancri’s habitable zone (0.788 AU); any massive rocky exomoons could host liquid water.',
    moonCountLabel: '0 Modeled Moons',
  },
  'cancri-d': {
    trueColorFeatures:
      'Massive deep-cobalt super-Jupiter (3.87 M_J) encircled by a dusty faint ring system at 5.77 AU.',
    falseAlbedoInterpretation:
      'Highlights intense deep-belt storm bands and cold polar cloud decks across its high-gravity atmosphere.',
    atmosphereAndRings: 'Dense H₂/He giant (~105 K) with a translucent silicate/ice dust ring system.',
    scienceHighlights: 'Plays a Jupiter-like dynamical anchor role in the outer 55 Cancri system on a 13.2-year orbit.',
    moonCountLabel: '0 Modeled Moons',
  },

  // ==========================================================================
  // HD 189733 SYSTEM
  // ==========================================================================
  'hd189733-star': {
    trueColorFeatures:
      'Active K2V orange dwarf photosphere (~5,052 K) showing strong magnetic starspots and intense chromospheric prominence arcs.',
    falseAlbedoInterpretation:
      'High UV and X-ray flux heats and gradually photo-evaporates HD 189733 b’s upper hydrogen exosphere.',
    atmosphereAndRings: '0.846 M☉ active K-dwarf in Vulpecula, 64.5 light-years away.',
    scienceHighlights: 'Iconic benchmark target for exoplanet transmission spectroscopy and Hubble/Spitzer thermal weather maps.',
    moonCountLabel: '1 Known Planet',
  },
  'hd189733-b': {
    trueColorFeatures:
      'Deep cobalt-azure hot Jupiter caused by Rayleigh scattering off suspended silicate-glass droplets, streaked with bright supersonic cloud plumes.',
    falseAlbedoInterpretation:
      'Exposes 8,700 km/h equatorial jet-stream bands and sharp thermal hotspot offsets eastward of the substellar point.',
    atmosphereAndRings: 'H₂/He envelope (~1,201 K) with thick azure Rayleigh haze and sideways molten-glass rain.',
    scienceHighlights: 'First exoplanet whose visible optical color (deep cobalt blue) was directly measured via Hubble eclipse polarimetry.',
    moonCountLabel: '0 Modeled Moons',
  },
};

export function getBodyFieldNote(body: CelestialBodyData): BodyFieldNote {
  const existing = BODY_FIELD_NOTES[body.id];
  if (existing) return existing;

  if (body.kind === 'star') {
    return {
      trueColorFeatures: `Planckian photosphere at ${body.meanTempK} K with boiling convection cells, sunspot belts, limb darkening, and coronal halo.`,
      falseAlbedoInterpretation:
        'Primary radiation source governing planetary illumination and habitable zone irradiance.',
      atmosphereAndRings: body.spectralOrClass,
      scienceHighlights: body.summary,
      moonCountLabel: 'Host Star',
    };
  }

  return {
    trueColorFeatures: body.summary,
    falseAlbedoInterpretation:
      'Hypsometric and compositional false-color albedo ramp highlighting elevation ridges, basins, tectonic rifts, and zonal banding.',
    atmosphereAndRings: body.rings
      ? `Ringed ${body.spectralOrClass} (${body.rings.palette} palette)`
      : body.atmosphereColor
        ? `Directional Rayleigh atmosphere limb · ${body.spectralOrClass}`
        : body.spectralOrClass,
    scienceHighlights: body.discoveryInfo,
    moonCountLabel:
      body.moons && body.moons.length > 0
        ? `${body.moons.length} Modeled Moon${body.moons.length > 1 ? 's' : ''}`
        : '0 Modeled Moons',
  };
}

export function getMoonDetail(spec: MoonSpec, parentBodyId: string): MoonPhysicalDetail {
  const detail = MOON_DETAILS[spec.id];
  if (detail) return detail;
  return {
    id: spec.id,
    parentBodyId,
    name: spec.name,
    classification: 'Natural Satellite',
    radiusKm: Math.round(spec.radiusScene * 6200),
    massEarth: 0.001,
    semiMajorAxisKm: Math.round(spec.orbitRadiusScene * 150000),
    gravityG: 0.08,
    meanTempK: 110,
    discoveryInfo: 'Natural Satellite',
    features: `Orbits its host planet every ${Math.abs(spec.orbitalPeriodDays).toFixed(2)} days at ${spec.inclinationDeg.toFixed(1)}° inclination.`,
  };
}

export function buildAllSystemsSummaryStats(systems: StarSystemData[]): {
  totalStars: number;
  totalPlanets: number;
  totalMoons: number;
} {
  let totalPlanets = 0;
  let totalMoons = 0;
  for (const s of systems) {
    totalPlanets += s.planets.length;
    for (const p of s.planets) {
      totalMoons += p.moons?.length ?? 0;
    }
  }
  return {
    totalStars: systems.length,
    totalPlanets,
    totalMoons,
  };
}

const USER_NOTES_STORAGE_KEY = 'celestial-orrery:user-planet-notes:v1';

export function loadUserPlanetNotes(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(USER_NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim().length > 0) {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveUserPlanetNote(bodyId: string, note: string): Record<string, string> {
  const current = loadUserPlanetNotes();
  const next = { ...current };
  if (note.trim().length === 0) {
    delete next[bodyId];
  } else {
    next[bodyId] = note;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(USER_NOTES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy mode failures gracefully
    }
  }
  return next;
}

