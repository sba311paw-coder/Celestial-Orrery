// Self-contained equirectangular geographic coastlines, biomes, topography, bathymetry,
// urban night-light corridors, and Martian geological provinces for scientifically accurate
// procedural planetary maps (zero external asset requests).

type LonLat = readonly [number, number];

export interface EarthRasterData {
  width: number;
  height: number;
  /** 0..1 anti-aliased land coverage */
  landMask: Float32Array;
  /** Signed coastal distance in pixels (>0 inland, <0 ocean) */
  coastDist: Float32Array;
  /** 0..1 mountain ridge & plateau prominence */
  mountainMask: Float32Array;
  /** 0..1 desert aridity belt */
  desertMask: Float32Array;
  /** 0..1 tropical rainforest prominence */
  rainforestMask: Float32Array;
  /** 0..1 polar/continental ice sheet (Antarctica, Greenland, Arctic pack ice) */
  iceSheetMask: Float32Array;
  /** 0..1 urban population density for dark-side city lights */
  cityMask: Float32Array;
}

export interface MarsRasterData {
  width: number;
  height: number;
  /** -1..+1 relative elevation (northern lowlands negative, Tharsis/highlands positive) */
  elevation: Float32Array;
  /** 0..1 dark basaltic albedo provinces (Syrtis Major, Acidalia, Mare Erythraeum) */
  basaltAlbedo: Float32Array;
  /** 0..1 Valles Marineris canyon depth */
  canyonMask: Float32Array;
  /** 0..1 bright dusty impact basin fill (Hellas, Argyre) */
  basinDust: Float32Array;
}

// ============================================================================
// REAL EARTH GEOGRAPHIC POLYGONS (WGS-84 Equirectangular Lon / Lat degrees)
// ============================================================================

const EARTH_LAND_POLYGONS: ReadonlyArray<ReadonlyArray<LonLat>> = [
  // North & Central America
  [
    [-168.0, 65.6], [-166.2, 68.3], [-156.5, 71.3], [-141.0, 69.8], [-129.0, 70.1],
    [-117.0, 69.2], [-104.0, 68.5], [-94.0, 69.5], [-85.5, 69.8], [-82.0, 66.0],
    [-78.0, 62.6], [-72.0, 61.5], [-64.5, 60.2], [-55.6, 52.0], [-60.5, 50.1],
    [-64.5, 45.5], [-60.0, 46.5], [-66.0, 43.5], [-70.0, 41.9], [-74.0, 40.5],
    [-75.5, 37.0], [-76.0, 35.2], [-81.0, 31.2], [-80.2, 25.2], [-81.8, 25.9],
    [-82.8, 28.0], [-84.2, 30.1], [-89.2, 29.1], [-94.0, 29.6], [-97.2, 26.0],
    [-96.2, 19.2], [-91.0, 18.6], [-90.4, 21.3], [-86.8, 21.4], [-88.1, 18.2],
    [-88.3, 15.8], [-83.4, 15.0], [-83.6, 10.6], [-79.5, 9.1], [-77.3, 8.3],
    [-78.5, 7.3], [-82.8, 8.4], [-85.8, 10.8], [-87.6, 13.1], [-92.2, 14.5],
    [-97.0, 15.8], [-105.2, 19.8], [-108.5, 24.8], [-114.6, 31.6], [-112.5, 29.0],
    [-110.0, 23.0], [-112.0, 24.5], [-114.5, 28.0], [-117.1, 32.5], [-120.6, 34.5],
    [-122.5, 37.8], [-124.4, 42.8], [-124.6, 48.3], [-128.5, 51.5], [-132.0, 54.8],
    [-137.5, 58.6], [-147.0, 60.6], [-152.0, 59.5], [-162.5, 55.1], [-158.0, 58.6],
    [-162.0, 60.2], [-165.5, 62.5], [-161.5, 64.5], [-166.5, 64.6],
  ],
  // Greenland
  [
    [-44.0, 60.0], [-51.5, 64.0], [-53.5, 69.5], [-57.0, 74.5], [-68.0, 76.5],
    [-72.0, 78.8], [-60.0, 82.0], [-42.0, 83.4], [-26.0, 83.2], [-17.0, 81.3],
    [-19.5, 76.0], [-21.5, 70.5], [-33.0, 68.0], [-41.0, 63.0],
  ],
  // Baffin Island & Canadian Arctic Archipelago
  [
    [-79.0, 65.0], [-85.0, 70.0], [-83.0, 73.5], [-74.0, 72.5], [-66.0, 69.5],
    [-62.0, 66.5], [-66.0, 62.5], [-73.0, 63.8],
  ],
  [
    [-118.0, 70.5], [-116.0, 73.5], [-105.0, 73.0], [-102.0, 69.5], [-109.0, 69.0],
  ],
  [
    [-92.0, 76.5], [-86.0, 81.5], [-68.0, 83.0], [-64.0, 81.5], [-75.0, 78.0], [-81.0, 76.2],
  ],
  // Iceland
  [
    [-24.2, 65.5], [-21.5, 66.4], [-14.5, 66.2], [-13.6, 64.6], [-18.5, 63.5], [-22.8, 64.0],
  ],
  // Cuba & Hispaniola
  [
    [-84.9, 21.9], [-81.5, 23.1], [-76.0, 21.2], [-74.2, 20.2], [-77.5, 19.8], [-82.5, 21.7],
  ],
  [
    [-74.4, 18.5], [-72.8, 19.9], [-68.4, 18.6], [-71.5, 17.8],
  ],
  // South America
  [
    [-77.3, 8.3], [-75.5, 10.8], [-71.5, 12.2], [-68.0, 10.6], [-62.0, 10.6],
    [-55.0, 5.8], [-50.0, 1.4], [-44.0, -2.5], [-38.0, -4.0], [-34.8, -6.5],
    [-34.9, -9.2], [-38.8, -13.5], [-39.5, -18.5], [-41.2, -22.2], [-46.5, -24.2],
    [-48.6, -27.5], [-53.4, -33.9], [-57.0, -37.2], [-62.2, -39.5], [-65.0, -43.0],
    [-67.2, -48.5], [-68.5, -53.8], [-66.5, -55.1], [-71.5, -54.5], [-74.8, -51.5],
    [-74.5, -45.5], [-73.2, -39.5], [-71.6, -33.0], [-70.5, -23.0], [-71.5, -17.5],
    [-77.2, -12.0], [-81.3, -4.8], [-80.0, -2.2], [-79.2, 2.0], [-77.5, 6.2],
  ],
  // Great Britain & Ireland
  [
    [-5.6, 50.1], [-4.8, 51.6], [-3.2, 53.3], [-4.8, 55.0], [-6.1, 57.5],
    [-5.0, 58.6], [-2.1, 57.7], [-2.5, 56.0], [-0.8, 54.4], [1.7, 52.6],
    [1.3, 51.2], [-2.0, 50.6],
  ],
  [
    [-10.4, 51.6], [-9.9, 54.2], [-7.5, 55.3], [-5.5, 54.5], [-6.2, 52.2], [-8.8, 51.5],
  ],
  // Continental Europe & Asia (Eurasia)
  [
    [-5.6, 36.0], [-9.3, 38.7], [-9.2, 43.2], [-2.0, 43.4], [-1.3, 46.2],
    [-4.7, 48.4], [1.8, 50.9], [5.5, 53.2], [8.5, 54.1], [8.1, 57.1],
    [10.5, 57.7], [10.4, 54.2], [14.0, 54.0], [18.6, 54.5], [21.0, 56.5],
    [24.0, 57.5], [24.5, 59.5], [29.5, 60.0], [21.5, 63.0], [24.0, 65.6],
    [20.5, 63.6], [17.8, 60.4], [16.5, 56.8], [13.0, 55.4], [11.0, 59.0],
    [6.5, 58.5], [5.0, 61.5], [10.5, 64.5], [16.5, 69.2], [25.5, 71.1],
    [32.0, 69.6], [40.5, 67.0], [42.0, 65.8], [37.0, 64.2], [35.0, 66.2],
    [44.0, 66.8], [55.0, 68.5], [63.0, 69.5], [69.0, 72.5], [78.0, 73.2],
    [88.0, 73.6], [104.2, 77.7], [114.0, 74.0], [128.0, 73.2], [143.0, 71.8],
    [162.0, 69.6], [178.0, 68.0], [179.9, 66.2], [179.9, 64.4], [172.0, 60.4],
    [162.5, 57.0], [156.7, 50.9], [156.0, 57.5], [150.0, 59.5], [140.0, 55.8],
    [141.3, 52.0], [136.5, 45.5], [131.5, 42.8], [129.0, 35.1], [126.4, 37.6],
    [124.0, 39.8], [118.2, 39.0], [122.3, 37.3], [120.2, 35.6], [121.8, 31.2],
    [119.5, 25.4], [114.2, 22.3], [109.8, 20.2], [106.7, 20.8], [109.3, 13.0],
    [105.0, 8.6], [100.5, 13.5], [103.9, 1.3], [100.2, 5.4], [98.2, 8.2],
    [96.8, 16.5], [92.2, 20.8], [89.0, 22.0], [85.0, 19.6], [80.3, 13.1],
    [77.5, 8.1], [72.8, 19.0], [68.8, 23.2], [66.8, 24.9], [60.5, 25.3],
    [56.4, 27.1], [48.6, 30.0], [50.8, 26.2], [56.3, 25.2], [59.8, 22.5],
    [54.0, 17.0], [45.0, 12.8], [43.4, 12.6], [41.0, 16.5], [38.5, 22.5],
    [34.8, 28.0], [32.6, 30.8], [35.5, 33.8], [36.0, 36.8], [30.5, 36.4],
    [27.0, 37.2], [26.2, 40.3], [29.0, 41.2], [27.5, 40.8], [23.8, 38.0],
    [22.5, 36.5], [20.5, 39.2], [16.5, 43.2], [13.8, 45.6], [12.5, 44.0],
    [16.0, 41.2], [18.4, 40.1], [15.7, 38.0], [12.4, 41.8], [9.0, 44.4],
    [5.0, 43.3], [1.0, 41.0], [-2.0, 37.0],
  ],
  // Africa
  [
    [-5.8, 35.8], [3.0, 36.8], [10.4, 37.2], [11.4, 33.0], [20.2, 31.1],
    [32.5, 31.2], [32.6, 29.8], [36.0, 24.0], [40.5, 16.5], [43.3, 12.5],
    [51.3, 11.9], [49.0, 6.0], [41.5, -1.5], [40.4, -10.5], [35.0, -20.0],
    [32.8, -26.0], [28.0, -33.1], [20.0, -34.8], [18.3, -33.9], [14.6, -23.0],
    [12.0, -16.0], [12.3, -6.0], [9.4, 1.0], [8.5, 4.5], [2.5, 6.2],
    [-7.8, 4.4], [-13.6, 8.6], [-17.5, 14.7], [-16.2, 21.0], [-13.2, 27.6],
    [-9.6, 31.0],
  ],
  // Madagascar
  [
    [49.3, -12.0], [50.4, -15.5], [47.5, -24.8], [44.2, -25.5], [43.3, -21.0], [46.5, -15.5],
  ],
  // Sri Lanka
  [
    [80.2, 9.8], [81.8, 7.8], [80.6, 5.9], [79.7, 7.5],
  ],
  // Japan (Main Arc)
  [
    [130.0, 31.3], [131.0, 34.0], [135.5, 35.0], [139.8, 35.5], [141.5, 40.5],
    [145.5, 43.3], [142.0, 45.4], [140.0, 42.5], [139.5, 38.0], [136.5, 36.8],
    [132.0, 34.4], [129.6, 33.1],
  ],
  // Taiwan & Philippines
  [
    [120.2, 22.0], [121.6, 25.1], [121.9, 24.4], [120.8, 22.0],
  ],
  [
    [120.0, 14.5], [122.2, 18.4], [123.8, 13.5], [126.4, 8.5], [125.4, 5.6],
    [122.0, 6.9], [122.5, 12.0], [119.9, 13.5],
  ],
  // Sumatra, Java, Borneo, Sulawesi, New Guinea
  [
    [95.3, 5.5], [99.5, 3.5], [104.5, -1.5], [105.9, -5.8], [102.5, -4.0], [97.5, 1.5],
  ],
  [
    [105.5, -6.1], [114.5, -7.8], [114.2, -8.7], [106.0, -7.2],
  ],
  [
    [109.0, 1.5], [117.5, 6.8], [118.8, 4.5], [117.5, -3.5], [111.5, -3.2],
  ],
  [
    [119.2, -5.2], [121.0, 1.0], [125.1, 1.5], [123.0, -2.5], [121.8, -5.0],
  ],
  [
    [130.8, -1.5], [138.0, -2.0], [147.0, -6.5], [150.5, -10.3], [142.0, -9.0],
    [138.0, -8.2], [133.5, -4.2],
  ],
  // Australia & Tasmania
  [
    [113.5, -22.2], [118.5, -20.2], [123.0, -16.5], [130.5, -12.0], [136.8, -12.2],
    [136.0, -15.2], [140.5, -17.6], [142.5, -10.8], [145.6, -16.5], [150.5, -22.5],
    [153.6, -28.0], [151.3, -33.9], [149.8, -37.5], [144.8, -38.4], [138.5, -35.5],
    [135.2, -34.5], [129.0, -31.8], [121.8, -33.9], [115.2, -34.3], [115.8, -31.8],
  ],
  [
    [144.7, -40.8], [148.3, -41.0], [147.5, -43.5], [145.2, -43.0],
  ],
  // New Zealand
  [
    [172.7, -34.5], [178.5, -37.7], [175.3, -41.5], [173.8, -38.0],
  ],
  [
    [174.2, -41.3], [171.5, -44.2], [168.5, -46.6], [166.5, -45.5], [170.5, -42.5],
  ],
  // Novaya Zemlya & Sakhalin
  [
    [52.5, 71.0], [60.0, 74.0], [68.5, 76.9], [65.0, 76.5], [56.0, 73.0],
  ],
  // Antarctica (polar landmass + Antarctic Peninsula)
  [
    [-180.0, -90.5], [-180.0, -72.0], [-150.0, -77.5], [-130.0, -74.5], [-100.0, -73.0],
    [-75.0, -72.5], [-66.0, -66.5], [-57.5, -63.3], [-61.0, -66.5], [-60.0, -74.5],
    [-42.0, -77.5], [-20.0, -73.5], [0.0, -70.0], [25.0, -70.0], [50.0, -67.5],
    [72.0, -69.5], [95.0, -66.5], [125.0, -66.5], [150.0, -68.5], [170.0, -72.0],
    [168.0, -78.0], [180.0, -78.0], [180.0, -90.5],
  ],
];

// Inland seas & major freshwater lakes carved out of landmasses
const EARTH_WATER_CUTOUTS: ReadonlyArray<ReadonlyArray<LonLat>> = [
  // Hudson Bay
  [
    [-94.5, 64.2], [-84.0, 64.0], [-78.5, 62.3], [-77.2, 57.5], [-79.2, 51.4],
    [-82.2, 52.0], [-87.5, 56.2], [-94.5, 59.0],
  ],
  // Great Lakes
  [
    [-92.2, 46.8], [-88.0, 48.8], [-84.2, 46.5], [-82.0, 45.8], [-82.5, 43.0],
    [-85.5, 41.7], [-88.0, 41.8], [-87.5, 45.5], [-90.5, 46.7],
  ],
  // Black Sea
  [
    [27.6, 42.2], [30.0, 46.2], [36.5, 46.0], [41.6, 42.2], [38.0, 41.0], [29.1, 41.2],
  ],
  // Caspian Sea
  [
    [47.0, 45.5], [52.5, 46.8], [54.2, 41.0], [53.8, 37.0], [50.0, 36.7], [48.5, 40.0],
  ],
  // Baltic Sea inner basin
  [
    [12.5, 54.4], [19.8, 54.5], [24.0, 58.0], [28.2, 60.1], [21.5, 65.3], [17.8, 60.5], [14.5, 55.6],
  ],
];

interface GeoFeature {
  lon: number;
  lat: number;
  rx: number;
  ry: number;
  weight: number;
  angleDeg?: number;
}

const EARTH_MOUNTAINS: ReadonlyArray<GeoFeature> = [
  // Himalayas & Tibetan Plateau
  { lon: 86.0, lat: 32.5, rx: 16.0, ry: 5.8, weight: 1.0, angleDeg: -14 },
  // Karakoram / Pamir / Hindu Kush / Tian Shan
  { lon: 73.0, lat: 37.5, rx: 9.5, ry: 4.5, weight: 0.92, angleDeg: 22 },
  // Andes Spine (South America West Coast)
  { lon: -70.5, lat: -14.0, rx: 3.4, ry: 18.0, weight: 0.95, angleDeg: -8 },
  { lon: -71.5, lat: -36.0, rx: 2.6, ry: 15.0, weight: 0.85, angleDeg: 5 },
  // Rocky Mountains & Sierra Nevada / Alaska Range
  { lon: -114.0, lat: 46.0, rx: 6.2, ry: 14.5, weight: 0.84, angleDeg: -22 },
  { lon: -105.0, lat: 31.0, rx: 4.5, ry: 9.0, weight: 0.72, angleDeg: -18 },
  { lon: -148.0, lat: 62.5, rx: 10.0, ry: 2.6, weight: 0.82, angleDeg: 8 },
  // European Alps, Pyrenees, Carpathians, Caucasus, Zagros, Urals
  { lon: 10.5, lat: 46.5, rx: 6.0, ry: 2.2, weight: 0.78, angleDeg: 10 },
  { lon: 44.5, lat: 42.2, rx: 5.0, ry: 1.8, weight: 0.74, angleDeg: -24 },
  { lon: 50.0, lat: 33.0, rx: 6.0, ry: 2.5, weight: 0.72, angleDeg: -38 },
  { lon: 59.5, lat: 59.0, rx: 2.5, ry: 9.5, weight: 0.56, angleDeg: 4 },
  // Ethiopian & East African Rift Highlands
  { lon: 39.0, lat: 9.0, rx: 4.5, ry: 5.0, weight: 0.72 },
  { lon: 35.5, lat: -2.0, rx: 3.5, ry: 6.0, weight: 0.62 },
  // Atlas Mountains
  { lon: -3.0, lat: 32.5, rx: 6.5, ry: 1.8, weight: 0.65, angleDeg: 18 },
];

const EARTH_DESERTS: ReadonlyArray<GeoFeature> = [
  // Sahara
  { lon: 11.0, lat: 23.0, rx: 24.0, ry: 8.5, weight: 1.0 },
  // Arabian Desert
  { lon: 45.5, lat: 22.0, rx: 9.5, ry: 7.0, weight: 0.96 },
  // Iranian / Thar / Karakum
  { lon: 58.0, lat: 32.0, rx: 9.0, ry: 5.5, weight: 0.84 },
  // Gobi & Taklamakan
  { lon: 94.0, lat: 41.5, rx: 16.0, ry: 4.5, weight: 0.88 },
  // Australian Outback
  { lon: 131.0, lat: -24.5, rx: 12.5, ry: 6.0, weight: 0.94 },
  // Kalahari & Namib
  { lon: 18.5, lat: -24.0, rx: 5.5, ry: 5.5, weight: 0.82 },
  // Sonoran / Mojave / Chihuahuan
  { lon: -110.5, lat: 31.5, rx: 6.5, ry: 5.0, weight: 0.82 },
  // Atacama
  { lon: -69.5, lat: -23.0, rx: 2.2, ry: 5.5, weight: 0.85 },
];

const EARTH_RAINFORESTS: ReadonlyArray<GeoFeature> = [
  // Amazon Basin
  { lon: -61.5, lat: -4.0, rx: 12.5, ry: 7.5, weight: 1.0 },
  // Congo Basin
  { lon: 21.0, lat: 0.0, rx: 8.5, ry: 5.5, weight: 0.96 },
  // Maritime Southeast Asia
  { lon: 115.0, lat: 0.0, rx: 22.0, ry: 7.5, weight: 0.92 },
];

const EARTH_CITY_CENTERS: ReadonlyArray<GeoFeature> = [
  // US Northeast / Midwest
  { lon: -74.5, lat: 40.7, rx: 6.5, ry: 3.5, weight: 1.0 },
  { lon: -84.0, lat: 38.0, rx: 9.5, ry: 5.5, weight: 0.72 },
  // California & Texas
  { lon: -119.5, lat: 35.5, rx: 3.5, ry: 4.0, weight: 0.88 },
  { lon: -96.8, lat: 31.5, rx: 4.5, ry: 3.5, weight: 0.78 },
  // Western & Central Europe + Northern Italy
  { lon: 4.5, lat: 49.5, rx: 11.0, ry: 5.2, weight: 1.0 },
  { lon: 12.0, lat: 44.5, rx: 5.5, ry: 3.5, weight: 0.84 },
  // Nile Valley & Cairo Delta
  { lon: 31.2, lat: 29.8, rx: 2.0, ry: 3.2, weight: 0.98 },
  // Persian Gulf
  { lon: 51.0, lat: 26.5, rx: 5.5, ry: 3.5, weight: 0.85 },
  // India & Ganges Plain
  { lon: 78.5, lat: 23.5, rx: 8.5, ry: 7.5, weight: 0.95 },
  // Eastern China, Korea & Japan
  { lon: 116.5, lat: 33.5, rx: 9.0, ry: 7.5, weight: 1.0 },
  { lon: 127.5, lat: 36.8, rx: 2.5, ry: 2.5, weight: 0.92 },
  { lon: 138.0, lat: 35.8, rx: 4.0, ry: 2.8, weight: 0.98 },
  // Java / SE Asia
  { lon: 109.5, lat: -7.0, rx: 4.5, ry: 1.8, weight: 0.88 },
  // SE Brazil / Rio / Sao Paulo / Buenos Aires
  { lon: -45.5, lat: -22.5, rx: 4.2, ry: 3.2, weight: 0.86 },
  { lon: -58.5, lat: -34.5, rx: 2.5, ry: 2.0, weight: 0.8 },
  // SE Australia
  { lon: 149.5, lat: -35.5, rx: 3.5, ry: 3.0, weight: 0.75 },
];

// ============================================================================
// SCANLINE POLYGON RASTERIZER & FEATURE EVALUATOR
// ============================================================================

function rasterizePolygonList(
  polygons: ReadonlyArray<ReadonlyArray<LonLat>>,
  w: number,
  h: number,
  target: Float32Array,
  fillValue: number
): void {
  const xs: number[] = [];
  for (let p = 0; p < polygons.length; p++) {
    const poly = polygons[p];
    const n = poly.length;
    if (n < 3) continue;

    let minY = h;
    let maxY = 0;
    const px = new Float32Array(n);
    const py = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      px[i] = ((poly[i][0] + 180) / 360) * w;
      py[i] = ((90 - poly[i][1]) / 180) * (h - 1);
      if (py[i] < minY) minY = py[i];
      if (py[i] > maxY) maxY = py[i];
    }

    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(h - 1, Math.ceil(maxY));

    for (let y = y0; y <= y1; y++) {
      const scanY = y + 0.5;
      xs.length = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const yA = py[i];
        const yB = py[j];
        if ((yA <= scanY && yB > scanY) || (yB <= scanY && yA > scanY)) {
          const xInt = px[i] + ((scanY - yA) / (yB - yA)) * (px[j] - px[i]);
          xs.push(xInt);
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      const rowOffset = y * w;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xStart = Math.max(0, Math.ceil(xs[k]));
        const xEnd = Math.min(w - 1, Math.floor(xs[k + 1]));
        for (let x = xStart; x <= xEnd; x++) {
          target[rowOffset + x] = fillValue;
        }
      }
    }
  }
}

function splatFeatures(
  features: ReadonlyArray<GeoFeature>,
  w: number,
  h: number,
  out: Float32Array
): void {
  for (let f = 0; f < features.length; f++) {
    const feat = features[f];
    const ang = ((feat.angleDeg ?? 0) * Math.PI) / 180;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const bound = Math.max(feat.rx, feat.ry) * 2.2;

    const minY = Math.max(0, Math.floor(((90 - (feat.lat + bound)) / 180) * (h - 1)));
    const maxY = Math.min(h - 1, Math.ceil(((90 - (feat.lat - bound)) / 180) * (h - 1)));
    const minX = Math.floor(((feat.lon - bound + 180) / 360) * w);
    const maxX = Math.ceil(((feat.lon + bound + 180) / 360) * w);

    for (let y = minY; y <= maxY; y++) {
      const lat = 90 - (y / (h - 1)) * 180;
      const dLat = lat - feat.lat;
      const rowOffset = y * w;
      for (let rx = minX; rx <= maxX; rx++) {
        const x = ((rx % w) + w) % w;
        let dLon = ((x / w) * 360 - 180) - feat.lon;
        if (dLon > 180) dLon -= 360;
        if (dLon < -180) dLon += 360;

        const uRot = dLon * cosA + dLat * sinA;
        const vRot = -dLon * sinA + dLat * cosA;
        const normSq = (uRot * uRot) / (feat.rx * feat.rx) + (vRot * vRot) / (feat.ry * feat.ry);
        if (normSq < 4.5) {
          const val = Math.exp(-normSq * 0.95) * feat.weight;
          const idx = rowOffset + x;
          if (val > out[idx]) out[idx] = val;
        }
      }
    }
  }
}

function computeSignedCoastDistance(mask: Float32Array, w: number, h: number, maxDist = 28): Float32Array {
  const n = w * h;
  const landDist = new Float32Array(n);
  const seaDist = new Float32Array(n);
  const INF = 9999;

  for (let i = 0; i < n; i++) {
    const isLand = mask[i] > 0.5;
    landDist[i] = isLand ? INF : 0;
    seaDist[i] = isLand ? 0 : INF;
  }

  // Forward pass (chamfer 1 / 1.414)
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const xm = x > 0 ? x - 1 : w - 1;
      if (landDist[i] > 0) {
        let d = Math.min(landDist[i], landDist[row + xm] + 1);
        if (y > 0) {
          const up = (y - 1) * w;
          d = Math.min(d, landDist[up + x] + 1, landDist[up + xm] + 1.414);
        }
        landDist[i] = Math.min(maxDist, d);
      }
      if (seaDist[i] > 0) {
        let d = Math.min(seaDist[i], seaDist[row + xm] + 1);
        if (y > 0) {
          const up = (y - 1) * w;
          d = Math.min(d, seaDist[up + x] + 1, seaDist[up + xm] + 1.414);
        }
        seaDist[i] = Math.min(maxDist, d);
      }
    }
  }

  // Backward pass
  const signed = new Float32Array(n);
  for (let y = h - 1; y >= 0; y--) {
    const row = y * w;
    for (let x = w - 1; x >= 0; x--) {
      const i = row + x;
      const xp = x < w - 1 ? x + 1 : 0;
      if (landDist[i] > 0) {
        let d = Math.min(landDist[i], landDist[row + xp] + 1);
        if (y < h - 1) {
          const dn = (y + 1) * w;
          d = Math.min(d, landDist[dn + x] + 1, landDist[dn + xp] + 1.414);
        }
        landDist[i] = Math.min(maxDist, d);
      }
      if (seaDist[i] > 0) {
        let d = Math.min(seaDist[i], seaDist[row + xp] + 1);
        if (y < h - 1) {
          const dn = (y + 1) * w;
          d = Math.min(d, seaDist[dn + x] + 1, seaDist[dn + xp] + 1.414);
        }
        seaDist[i] = Math.min(maxDist, d);
      }
      signed[i] = mask[i] > 0.5 ? landDist[i] : -seaDist[i];
    }
  }

  return signed;
}

const earthCache = new Map<string, EarthRasterData>();

export function getEarthGeography(w: number, h: number): EarthRasterData {
  const key = `${w}x${h}`;
  const existing = earthCache.get(key);
  if (existing) return existing;

  const n = w * h;
  const rawLand = new Float32Array(n);
  rasterizePolygonList(EARTH_LAND_POLYGONS, w, h, rawLand, 1.0);
  rasterizePolygonList(EARTH_WATER_CUTOUTS, w, h, rawLand, 0.0);

  // Smooth anti-aliased coastlines
  const landMask = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const yUp = Math.max(0, y - 1) * w;
    const yMid = y * w;
    const yDn = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : w - 1;
      const xp = x < w - 1 ? x + 1 : 0;
      const sum =
        rawLand[yMid + x] * 4 +
        rawLand[yMid + xm] +
        rawLand[yMid + xp] +
        rawLand[yUp + x] +
        rawLand[yDn + x] +
        (rawLand[yUp + xm] + rawLand[yUp + xp] + rawLand[yDn + xm] + rawLand[yDn + xp]) * 0.5;
      landMask[yMid + x] = sum / 10;
    }
  }

  const coastDist = computeSignedCoastDistance(rawLand, w, h, Math.max(24, Math.round(w * 0.018)));
  const mountainMask = new Float32Array(n);
  const desertMask = new Float32Array(n);
  const rainforestMask = new Float32Array(n);
  const cityMask = new Float32Array(n);

  splatFeatures(EARTH_MOUNTAINS, w, h, mountainMask);
  splatFeatures(EARTH_DESERTS, w, h, desertMask);
  splatFeatures(EARTH_RAINFORESTS, w, h, rainforestMask);
  splatFeatures(EARTH_CITY_CENTERS, w, h, cityMask);

  // Ice sheet mask (Antarctica + interior Greenland)
  const iceSheetMask = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const lat = 90 - (y / (h - 1)) * 180;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * 360 - 180;
      const idx = row + x;
      let ice = 0;
      if (lat < -64 && rawLand[idx] > 0.5) {
        ice = Math.min(1, (-lat - 63) / 6);
      } else if (lat > 62 && lon > -62 && lon < -18 && rawLand[idx] > 0.5) {
        const inland = Math.min(1, coastDist[idx] / (w * 0.004));
        ice = inland * Math.min(1, (lat - 61) / 6);
      }
      iceSheetMask[idx] = ice;
    }
  }

  const data: EarthRasterData = {
    width: w,
    height: h,
    landMask,
    coastDist,
    mountainMask,
    desertMask,
    rainforestMask,
    iceSheetMask,
    cityMask,
  };
  earthCache.set(key, data);
  return data;
}

// ============================================================================
// REAL MARTIAN TOPOGRAPHY & ALBEDO PROVINCES
// ============================================================================

const marsCache = new Map<string, MarsRasterData>();

function gaussianMars(lon: number, lat: number, cx: number, cy: number, rx: number, ry: number): number {
  let dLon = lon - cx;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  const dLat = lat - cy;
  const distSq = (dLon * dLon) / (rx * rx) + (dLat * dLat) / (ry * ry);
  return distSq < 6 ? Math.exp(-distSq) : 0;
}

export function getMarsGeography(w: number, h: number): MarsRasterData {
  const key = `${w}x${h}`;
  const existing = marsCache.get(key);
  if (existing) return existing;

  const n = w * h;
  const elevation = new Float32Array(n);
  const basaltAlbedo = new Float32Array(n);
  const canyonMask = new Float32Array(n);
  const basinDust = new Float32Array(n);

  for (let y = 0; y < h; y++) {
    const lat = 90 - (y / (h - 1)) * 180;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const lon = (x / w) * 360 - 180;
      const idx = row + x;

      // Global Martian crustal dichotomy: low northern plains (Vastitas Borealis) vs cratered southern highlands
      const dichotomyShift = 8 * Math.sin(((lon + 40) * Math.PI) / 180);
      const dichotomy = Math.tanh((-(lat - dichotomyShift) + 5) / 18) * 0.48;

      // Tharsis Bulge + Olympus Mons + Tharsis Montes
      const tharsis = gaussianMars(lon, lat, -108, -2, 34, 24) * 0.55;
      const olympus = gaussianMars(lon, lat, -134, 18.6, 5.2, 4.8) * 0.68;
      const ascraeus = gaussianMars(lon, lat, -104, 11.9, 3.0, 2.8) * 0.45;
      const pavonis = gaussianMars(lon, lat, -113, 1.5, 2.8, 2.6) * 0.42;
      const arsia = gaussianMars(lon, lat, -120, -8.3, 3.2, 3.0) * 0.45;
      const elysium = gaussianMars(lon, lat, 147, 25, 16, 12) * 0.42;

      // Hellas Planitia & Argyre Planitia deep basins
      const hellas = gaussianMars(lon, lat, 70, -42.4, 22, 16);
      const argyre = gaussianMars(lon, lat, -43, -49.7, 11, 9);

      // Valles Marineris curved rift system (~96W, 7S to 42W, 15S)
      let canyon = 0;
      if (lon > -99 && lon < -40 && lat > -22 && lat < 0) {
        const t = (lon + 99) / 59;
        const centerLat = -6.8 - t * 8.2 + Math.sin(t * Math.PI * 2.2) * 1.4;
        const dLat = Math.abs(lat - centerLat);
        const halfWidth = 1.6 + Math.sin(t * Math.PI) * 1.9;
        if (dLat < halfWidth) {
          canyon = (1 - dLat / halfWidth) * Math.sin(t * Math.PI);
        }
      }

      // Dark Basaltic Albedo Provinces: Syrtis Major (69E, 8N), Acidalia (35W, 45N), Mare Erythraeum/Sirenum
      const syrtis = gaussianMars(lon, lat, 69, 8.5, 10, 14) * 0.95;
      const acidalia = gaussianMars(lon, lat, -28, 46, 26, 16) * 0.72;
      const erythraeum = gaussianMars(lon, lat, -38, -22, 30, 12) * 0.65;
      const cimmeria = gaussianMars(lon, lat, 148, -28, 32, 11) * 0.58;
      const sirenum = gaussianMars(lon, lat, -155, -30, 26, 9) * 0.55;

      const elev = Math.max(
        -1,
        Math.min(
          1,
          dichotomy + tharsis + olympus + ascraeus + pavonis + arsia + elysium - hellas * 0.85 - argyre * 0.55 - canyon * 0.78
        )
      );

      elevation[idx] = elev;
      basaltAlbedo[idx] = Math.min(1, Math.max(syrtis, acidalia, erythraeum, cimmeria, sirenum));
      canyonMask[idx] = canyon;
      basinDust[idx] = Math.min(1, hellas * 0.95 + argyre * 0.7);
    }
  }

  const data: MarsRasterData = {
    width: w,
    height: h,
    elevation,
    basaltAlbedo,
    canyonMask,
    basinDust,
  };
  marsCache.set(key, data);
  return data;
}
