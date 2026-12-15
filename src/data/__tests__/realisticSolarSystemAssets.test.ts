import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { validateAssetMagicBytes } from '../../../scripts/fetch-nasa-assets.mjs';
import { handleNasa3d } from '../../server/handlers/nasa3d';
import type { HandlerEnv } from '../../server/handlers/types';
import { buildAsteroidBelt } from '../../three/celestialModels';
import {
  createSmoothCrateredAsteroidGeometry,
  resolveAsteroidAlbedoColor,
} from '../../three/customSmallBodiesOverlay';
import { computeSafePlanetAnisotropy } from '../../three/planetaryAlbedoTextures';
import { DEFAULT_DISPLAY_SETTINGS } from '../../types/displaySettings';
import {
  buildCelestialSearchItems,
  filterCelestialSearchItems,
} from '../celestialSearch';
import { IMAGE_AND_DATA_CREDITS } from '../imageAndDataCredits';
import {
  NASA_ASTEROID_SHAPE_MODELS,
  NASA_LAGRANGE_SPACECRAFT_IDS,
  NASA_SPACECRAFT_ASSETS,
  NASA_SURFACE_MAPS,
  resolveNasaAssetUrls,
} from '../nasa3dResources';
import { resolveEffectiveMaterialSource } from '../planetaryAlbedoMaps';
import { STAR_SYSTEMS } from '../systems';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(REPO_ROOT, 'public');
const MANIFEST_PATH = path.join(PUBLIC_DIR, 'nasa', 'manifest.json');

interface NasaManifestEntry {
  id: string;
  category: 'model' | 'map' | 'shape';
  repoPath: string;
  localPath: string;
  bytes: number;
  sha256: string;
}

interface NasaManifestFile {
  count: number;
  totalBytes: number;
  assets: NasaManifestEntry[];
}

describe('Self-hosted NASA assets, manifest, and URL fallback resolution', () => {
  it('verifies manifest lists 29 bundled assets that exist on disk with valid hashes and magic bytes', () => {
    expect(fs.existsSync(MANIFEST_PATH)).toBe(true);
    const manifest = JSON.parse(
      fs.readFileSync(MANIFEST_PATH, 'utf8')
    ) as NasaManifestFile;

    expect(manifest.count).toBe(29);
    expect(manifest.assets).toHaveLength(29);
    expect(manifest.totalBytes).toBeGreaterThan(0);
    expect(manifest.totalBytes).toBeLessThan(30 * 1024 * 1024);

    let summedBytes = 0;
    for (const entry of manifest.assets) {
      expect(entry.localPath.startsWith('/nasa/')).toBe(true);
      const diskPath = path.join(PUBLIC_DIR, entry.localPath.slice(1));
      expect(fs.existsSync(diskPath)).toBe(true);

      const bytes = new Uint8Array(fs.readFileSync(diskPath));
      expect(bytes.byteLength).toBe(entry.bytes);
      expect(bytes.byteLength).toBeLessThan(25 * 1024 * 1024);

      const digest = crypto.createHash('sha256').update(bytes).digest('hex');
      expect(digest).toBe(entry.sha256);

      const kind =
        entry.category === 'model' ? 'glb' : entry.category === 'map' ? 'jpg' : 'stl';
      expect(validateAssetMagicBytes(kind, bytes, entry.id)).toBe(true);
      summedBytes += bytes.byteLength;
    }

    expect(summedBytes).toBe(manifest.totalBytes);

    // Three.js glTF Draco decoder files are self-hosted alongside the GLB models
    for (const decoderFile of [
      'draco_decoder.js',
      'draco_decoder.wasm',
      'draco_wasm_wrapper.js',
    ]) {
      const decoderPath = path.join(PUBLIC_DIR, 'nasa', 'draco', decoderFile);
      expect(fs.existsSync(decoderPath)).toBe(true);
      expect(fs.statSync(decoderPath).size).toBeGreaterThan(1024);
    }
  });

  it('resolves bundled NASA assets local-first with /api/nasa-3d/* fallback, and non-bundled assets via proxy', () => {
    expect(NASA_SPACECRAFT_ASSETS.hubble.repoPath).toBeTruthy();
    const hubbleUrls = resolveNasaAssetUrls(NASA_SPACECRAFT_ASSETS.hubble.repoPath!);
    expect(hubbleUrls.primaryUrl).toBe('/nasa/models/hubble.glb');
    expect(hubbleUrls.fallbackUrl).toMatch(/^\/api\/nasa-3d\/3D%20Models\//);

    const earthUrls = resolveNasaAssetUrls(NASA_SURFACE_MAPS.earth.repoPath);
    expect(earthUrls.primaryUrl).toBe('/nasa/maps/earth.jpg');
    expect(earthUrls.fallbackUrl).toMatch(/^\/api\/nasa-3d\/Images%20and%20Textures\//);

    const bennuUrls = resolveNasaAssetUrls(NASA_ASTEROID_SHAPE_MODELS.bennu.repoPath);
    expect(bennuUrls.primaryUrl).toBe('/nasa/shapes/bennu.stl');
    expect(bennuUrls.fallbackUrl).toMatch(/^\/api\/nasa-3d\/3D%20Printing\//);

    // Non-bundled asset (e.g. Eros) still resolves to the proxy cleanly
    const erosUrls = resolveNasaAssetUrls(NASA_ASTEROID_SHAPE_MODELS.eros.repoPath);
    expect(erosUrls.primaryUrl).toMatch(/^\/api\/nasa-3d\//);
    expect(erosUrls.fallbackUrl).toBeNull();
  });
});

describe('Asset magic-byte validator', () => {
  it('accepts valid GLB, JPEG, and binary/ASCII STL headers and rejects broken payloads', () => {
    // Valid minimal GLB header ('glTF', version 2, length 20)
    const validGlb = new Uint8Array(20);
    validGlb.set([0x67, 0x6c, 0x54, 0x46], 0);
    new DataView(validGlb.buffer).setUint32(4, 2, true);
    new DataView(validGlb.buffer).setUint32(8, 20, true);
    expect(validateAssetMagicBytes('glb', validGlb, 'test-glb')).toBe(true);

    // Valid JPEG SOI header
    const validJpg = new Uint8Array(32);
    validJpg.set([0xff, 0xd8, 0xff, 0xe0], 0);
    expect(validateAssetMagicBytes('jpg', validJpg, 'test-jpg')).toBe(true);

    // Valid binary STL (84 + 1 * 50 = 134 bytes)
    const validBinStl = new Uint8Array(134);
    new DataView(validBinStl.buffer).setUint32(80, 1, true);
    expect(validateAssetMagicBytes('stl', validBinStl, 'test-bin-stl')).toBe(true);

    // Valid ASCII STL
    const validAsciiStl = new TextEncoder().encode('solid test\nendsolid test\n');
    expect(validateAssetMagicBytes('stl', validAsciiStl, 'test-ascii-stl')).toBe(true);

    // Reject HTML challenge page disguised as JPEG/GLB/STL
    const htmlPayload = new TextEncoder().encode(
      '<!doctype html><html><body>Just a moment...</body></html>'
    );
    expect(() => validateAssetMagicBytes('glb', htmlPayload, 'html-glb')).toThrow(
      /invalid GLB magic bytes/i
    );
    expect(() => validateAssetMagicBytes('jpg', htmlPayload, 'html-jpg')).toThrow(
      /invalid JPEG magic bytes/i
    );
    expect(() => validateAssetMagicBytes('stl', htmlPayload, 'html-stl')).toThrow(
      /invalid STL payload/i
    );

    // Reject truncated GLB where declared length exceeds actual buffer
    const truncatedGlb = new Uint8Array(20);
    truncatedGlb.set([0x67, 0x6c, 0x54, 0x46], 0);
    new DataView(truncatedGlb.buffer).setUint32(4, 2, true);
    new DataView(truncatedGlb.buffer).setUint32(8, 4096, true);
    expect(() => validateAssetMagicBytes('glb', truncatedGlb, 'trunc-glb')).toThrow(
      /declared length/i
    );
  });
});

describe('Cloudflare-like /api/nasa-3d/* handler test (offline mocked fetch + caches.default)', () => {
  it('streams valid GLB bytes with model/gltf-binary content-type and caches via waitUntil', async () => {
    const keplerBytes = new Uint8Array(
      fs.readFileSync(path.join(PUBLIC_DIR, 'nasa', 'models', 'kepler.glb'))
    );
    const cacheStore = new Map<string, Response>();
    const waitUntilPromises: Promise<unknown>[] = [];

    const edgeCache = {
      match: vi.fn(async (req: Request) => {
        const hit = cacheStore.get(req.url);
        return hit ? hit.clone() : undefined;
      }),
      put: vi.fn(async (req: Request, res: Response) => {
        cacheStore.set(req.url, res.clone());
      }),
    };

    const fetchImpl = vi.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(keplerBytes);
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(keplerBytes.byteLength),
        },
      });
    });

    const env: HandlerEnv = {
      RUNTIME: 'cloudflare',
      cache: edgeCache,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      waitUntil: (p: Promise<unknown>) => {
        waitUntilPromises.push(p);
      },
    };

    const req = new Request(
      'https://celestial-orrery.pages.dev/api/nasa-3d/3D%20Models/Kepler/Kepler.glb'
    );
    const res = await handleNasa3d(req, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('model/gltf-binary');
    expect(res.headers.get('cache-control')).toBe('public, max-age=604800');

    const bodyBytes = new Uint8Array(await res.arrayBuffer());
    expect(bodyBytes.byteLength).toBe(keplerBytes.byteLength);
    expect(validateAssetMagicBytes('glb', bodyBytes, 'proxy-kepler')).toBe(true);

    await Promise.all(waitUntilPromises);
    expect(edgeCache.put).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // Second request should be served from Cloudflare edge cache without refetching upstream
    const cachedRes = await handleNasa3d(req, env);
    expect(cachedRes.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('Real planet maps by default, anisotropy cap, Saturn rings, and procedural fallback', () => {
  it('defaults surfaceMaterialSource to albedo-map while preserving procedural fallback and anisotropy caps', () => {
    expect(DEFAULT_DISPLAY_SETTINGS.surfaceMaterialSource).toBe('albedo-map');
    expect(resolveEffectiveMaterialSource('earth', 'albedo-map', {})).toBe('albedo-map');
    expect(resolveEffectiveMaterialSource('earth', 'procedural', {})).toBe('procedural');
    expect(
      resolveEffectiveMaterialSource('earth', 'albedo-map', { earth: 'procedural' })
    ).toBe('procedural');

    // Desktop caps anisotropy at 8; phones cap at 4
    expect(computeSafePlanetAnisotropy(16, false)).toBe(8);
    expect(computeSafePlanetAnisotropy(4, false)).toBe(4);
    expect(computeSafePlanetAnisotropy(16, true)).toBe(4);
    expect(computeSafePlanetAnisotropy(2, true)).toBe(2);

    // Saturn ring inner/outer radii match 74,658 km to 136,775 km (normalized by 60,268 km)
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar');
    const saturn = solar?.planets.find((p) => p.id === 'saturn');
    expect(saturn?.rings).toBeDefined();
    expect(saturn!.rings!.innerScale).toBeCloseTo(74658 / 60268, 3);
    expect(saturn!.rings!.outerScale).toBeCloseTo(136775 / 60268, 3);
  });
});

describe('Nancy Grace Roman Space Telescope catalog, search, and credits', () => {
  it('includes Roman at Sun-Earth L2 labelled Simplified model with accurate mission facts and search support', () => {
    expect(NASA_LAGRANGE_SPACECRAFT_IDS).toContain('roman');

    const roman = NASA_SPACECRAFT_ASSETS.roman;
    expect(roman).toBeDefined();
    expect(roman.hostType).toBe('lagrange');
    expect(roman.hostId).toBe('L2');
    expect(roman.procedural).toBe(true);
    expect(roman.modelSourceLabel).toBe('Simplified model');

    const combinedText = `${roman.missionSummary} ${(roman.missionFacts ?? []).join(' ')}`;
    expect(combinedText).toMatch(/30 August 2026/i);
    expect(combinedText).toMatch(/Falcon Heavy/i);
    expect(combinedText).toMatch(/L2/i);
    expect(combinedText).toMatch(/2\.4 m/i);
    expect(combinedText).toMatch(/100/i);
    expect(combinedText).toMatch(/300-megapixel|300 MP/i);
    expect(combinedText).toMatch(/Coronagraph/i);
    expect(combinedText).toMatch(/7 December 2026/i);
    expect(combinedText).toMatch(/Carina Nebula/i);
    expect(combinedText).toMatch(/Cosmic Cliffs/i);
    expect(combinedText).toMatch(/1\.3-billion-pixel/i);
    expect(combinedText).toMatch(/300 million stars/i);
    expect(combinedText).toMatch(/January 2027/i);

    const searchItems = buildCelestialSearchItems(STAR_SYSTEMS);
    const hits = filterCelestialSearchItems(searchItems, 'Roman');
    const romanHit = hits.find((h) => h.spacecraftId === 'roman');
    expect(romanHit).toBeDefined();
    expect(romanHit?.badge).toBe('Simplified model');

    // Attribution ledger includes both Solar System Scope CC BY 4.0 and Roman entries
    expect(
      IMAGE_AND_DATA_CREDITS.some(
        (c) => c.id === 'solar-system-scope-textures' && c.credit.includes('CC BY 4.0')
      )
    ).toBe(true);
    expect(
      IMAGE_AND_DATA_CREDITS.some((c) => c.id === 'nasa-roman-space-telescope-facts')
    ).toBe(true);
    expect(
      IMAGE_AND_DATA_CREDITS.some((c) => c.id === 'nasa-roman-space-telescope-model')
    ).toBe(true);
  });
});

describe('Realistic asteroid albedo shading, smooth cratered geometry, and single-draw-call Main Belt', () => {
  it('maps C-type, S-type, M-type, and unknown asteroids to realistic low-saturation rocky tones', () => {
    const cShade = resolveAsteroidAlbedoColor({ albedo: 0.04, spectralType: 'C' });
    const sShade = resolveAsteroidAlbedoColor({ albedo: 0.22, spectralType: 'S' });
    const mShade = resolveAsteroidAlbedoColor({ albedo: 0.16, spectralType: 'M' });
    const uShade = resolveAsteroidAlbedoColor({});

    expect(cShade.taxonomy).toBe('C-type');
    expect(sShade.taxonomy).toBe('S-type');
    expect(mShade.taxonomy).toBe('M-type');

    const cType = new THREE.Color(cShade.colorHex);
    const sType = new THREE.Color(sShade.colorHex);
    const mType = new THREE.Color(mShade.colorHex);
    const unknown = new THREE.Color(uShade.colorHex);

    const cHsl = { h: 0, s: 0, l: 0 };
    const sHsl = { h: 0, s: 0, l: 0 };
    const mHsl = { h: 0, s: 0, l: 0 };
    const uHsl = { h: 0, s: 0, l: 0 };
    cType.getHSL(cHsl);
    sType.getHSL(sHsl);
    mType.getHSL(mHsl);
    unknown.getHSL(uHsl);

    // C-type is darker than S-type, and none have green or high-saturation pastel/tan tints
    expect(cHsl.l).toBeLessThan(sHsl.l);
    expect(cHsl.l).toBeLessThan(0.32);
    expect(uHsl.l).toBeLessThan(0.36);
    for (const hsl of [cHsl, sHsl, mHsl, uHsl]) {
      expect(hsl.s).toBeLessThan(0.22);
      // No green dominance
      expect(hsl.h < 0.2 || hsl.h > 0.45 || hsl.s < 0.05).toBe(true);
    }
  });

  it('builds smooth cratered asteroid geometry at detail 4 (and lighter detail 2 for Smooth/XR)', () => {
    const highGeo = createSmoothCrateredAsteroidGeometry(1.0, 'bennu-test', 4);
    const lowGeo = createSmoothCrateredAsteroidGeometry(1.0, 'bennu-test', 2);

    const highPos = highGeo.getAttribute('position');
    const lowPos = lowGeo.getAttribute('position');
    const highNormals = highGeo.getAttribute('normal');

    expect(highPos.count).toBeGreaterThan(lowPos.count);
    expect(highNormals).toBeDefined();
    expect(highNormals.count).toBe(highPos.count);

    // Verify vertices are displaced smoothly around unit radius (irregular + craters, not a uniform sphere)
    let minR = Infinity;
    let maxR = 0;
    for (let i = 0; i < highPos.count; i++) {
      const r = Math.hypot(highPos.getX(i), highPos.getY(i), highPos.getZ(i));
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }
    expect(maxR - minR).toBeGreaterThan(0.18);
    expect(minR).toBeGreaterThan(0.35);

    highGeo.dispose();
    lowGeo.dispose();
  });

  it('renders the Main Asteroid Belt across 8-12 smooth-shaded InstancedMesh shape batches', () => {
    const belt = buildAsteroidBelt(26.8, 32.5, 550);
    expect(belt.mesh).toBeInstanceOf(THREE.InstancedMesh);
    expect(belt.mesh.isInstancedMesh).toBe(true);
    expect(belt.rockMeshes.length).toBeGreaterThanOrEqual(8);
    expect(belt.rockMeshes.length).toBeLessThanOrEqual(12);
    const totalRocks = belt.rockMeshes.reduce((sum, m) => sum + m.count, 0);
    expect(totalRocks).toBe(550);
    expect(belt.mesh.instanceColor).not.toBeNull();

    const mat = belt.mesh.material as THREE.MeshStandardMaterial;
    expect(mat.flatShading).toBe(false);

    belt.dispose();
  });
});
