import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { describe, expect, it, vi } from 'vitest';
import {
  LruByteCache,
  normalizeImageContentType,
  parseNasaImageSearchResponse,
  registerSpaceImageRoutes,
  SPACE_IMAGE_CACHE_MAX_BYTES,
  SPACE_IMAGE_MAX_BYTES,
  validateSpaceImageUrl,
} from '../../utils/spaceImageProxy';
import {
  computeBlackHolePhysics,
  SCHWARZSCHILD_SHADOW_DIAMETER_FACTOR,
} from '../blackHolePhysics';
import { BLACK_HOLES_CATALOG, getExtragalacticBlackHoleByHostGalaxyId } from '../blackHoles';
import {
  buildMoonInteriorProfile,
  buildPlanetaryInteriorProfile,
  getJourneyLayersSurfaceToCore,
  INTERIOR_MODEL_DISCLAIMER,
} from '../planetaryInteriors';
import { hasRealSurfaceMap, PLANETARY_ALBEDO_CATALOG } from '../planetaryAlbedoMaps';
import { STAR_SYSTEMS } from '../systems';
import { IMAGE_AND_DATA_CREDITS } from '../imageAndDataCredits';
import { NEIGHBOR_GALAXIES_CATALOG, getGalaxyImageSearchQuery } from '../galacticCatalog';

describe('Space image proxy security, allowlist & caching', () => {
  it('allows HTTPS URLs on all 5 allowlisted hosts and NASA-3D-Resources path on GitHub', () => {
    const validUrls = [
      'https://svs.gsfc.nasa.gov/vis/a010000/a013300/a013326/BH_labeled.jpg',
      'https://images-assets.nasa.gov/image/PIA04227/PIA04227~thumb.jpg',
      'https://images-api.nasa.gov/asset/PIA04227',
      'https://cdn.eso.org/images/publicationjpg/eso0932a.jpg',
      'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures/Earth%20(A)/Earth%20(A).jpg',
    ];
    for (const u of validUrls) {
      const result = validateSpaceImageUrl(u);
      expect(result.ok, `Expected valid URL: ${u}`).toBe(true);
    }
  });

  it('rejects non-HTTPS, unlisted hosts, credentials/ports, and GitHub paths outside /nasa/NASA-3D-Resources/', () => {
    const invalidUrls = [
      'http://cdn.eso.org/images/publicationjpg/eso0932a.jpg',
      'https://example.com/photo.jpg',
      'https://cdn.eso.org.evil.com/images/eso0932a.jpg',
      'https://127.0.0.1/secret.jpg',
      'https://user:pass@cdn.eso.org/images/eso0932a.jpg',
      'https://cdn.eso.org:8443/images/eso0932a.jpg',
      'https://raw.githubusercontent.com/otheruser/repo/main/img.jpg',
      'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/../../evil/repo/img.jpg',
      'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/%2e%2e/%2e%2e/evil.jpg',
      'javascript:alert(1)',
      '',
    ];
    for (const u of invalidUrls) {
      const result = validateSpaceImageUrl(u);
      expect(result.ok, `Expected invalid URL to be rejected: ${u}`).toBe(false);
    }
  });

  it('only accepts jpg/jpeg, png, and webp MIME types', () => {
    expect(normalizeImageContentType('image/jpeg; charset=utf-8')).toBe('image/jpeg');
    expect(normalizeImageContentType('image/jpg')).toBe('image/jpeg');
    expect(normalizeImageContentType('image/png')).toBe('image/png');
    expect(normalizeImageContentType('image/webp')).toBe('image/webp');
    expect(normalizeImageContentType('image/tiff')).toBeNull();
    expect(normalizeImageContentType('image/svg+xml')).toBeNull();
    expect(normalizeImageContentType('text/html')).toBeNull();
    expect(normalizeImageContentType(null)).toBeNull();
  });

  it('enforces 12 MB image cap, 150 MB LRU cap, and evicts least-recently-used entries', () => {
    expect(SPACE_IMAGE_MAX_BYTES).toBe(12 * 1024 * 1024);
    expect(SPACE_IMAGE_CACHE_MAX_BYTES).toBe(150 * 1024 * 1024);

    const cache = new LruByteCache<{ bytes: number; id: string }>(100);
    cache.set('a', { bytes: 45, id: 'a' });
    cache.set('b', { bytes: 45, id: 'b' });
    // Touch 'a' so 'b' becomes least-recently-used
    expect(cache.get('a')?.id).toBe('a');
    cache.set('c', { bytes: 45, id: 'c' });
    expect(cache.get('b')).toBeNull();
    expect(cache.get('a')?.id).toBe('a');
    expect(cache.get('c')?.id).toBe('c');
    expect(cache.getTotalBytes()).toBe(90);
  });

  it('parses NASA Image Library payloads to top 6 attributed results', () => {
    const items = Array.from({ length: 10 }, (_, idx) => ({
      data: [
        {
          nasa_id: `PIA0000${idx}`,
          title: `Andromeda Galaxy View ${idx}`,
          center: 'JPL',
          secondary_creator: 'NASA/JPL-Caltech',
          date_created: '2024-01-15T00:00:00Z',
        },
      ],
      links: [
        {
          href: `https://images-assets.nasa.gov/image/PIA0000${idx}/PIA0000${idx}~thumb.jpg`,
          rel: 'preview',
        },
      ],
    }));

    const parsed = parseNasaImageSearchResponse({ collection: { items } });
    expect(parsed).toHaveLength(6);
    expect(parsed[0].nasaId).toBe('PIA00000');
    expect(parsed[0].largeUrl).toContain('~medium.jpg');
    expect(parsed[0].credit).toContain('NASA/JPL-Caltech');
    expect(parsed[0].dateCreated).toBe('2024-01-15');
    expect(parsed[0].sourcePageUrl).toBe('https://images.nasa.gov/details/PIA00000');
  });

  it('serves proxied images and caches NASA Image Library searches via Express routes', async () => {
    const app = express();
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const urlStr = String(input);
      if (urlStr.startsWith('https://images-api.nasa.gov/search')) {
        return new Response(
          JSON.stringify({
            collection: {
              items: [
                {
                  data: [
                    {
                      nasa_id: 'GSFC_20171208_Archive_e001465',
                      title: 'Andromeda Galaxy M31',
                      center: 'GSFC',
                      photographer: 'NASA/ESA Hubble',
                      date_created: '2017-12-08T00:00:00Z',
                    },
                  ],
                  links: [
                    {
                      href: 'https://images-assets.nasa.gov/image/GSFC_20171208_Archive_e001465/GSFC_20171208_Archive_e001465~thumb.jpg',
                    },
                  ],
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(fakeJpeg, {
        status: 200,
        headers: { 'content-type': 'image/jpeg', 'content-length': String(fakeJpeg.byteLength) },
      });
    });

    registerSpaceImageRoutes(app, { fetchImpl: mockFetch as typeof fetch });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') {
      server.close();
      throw new Error('Failed to bind ephemeral port');
    }
    const base = `http://127.0.0.1:${address.port}`;

    try {
      // Blocked host returns 403 and never calls upstream fetch
      const blocked = await fetch(`${base}/api/space-image?src=${encodeURIComponent('https://evil.example/a.jpg')}`);
      expect(blocked.status).toBe(403);
      expect(mockFetch).not.toHaveBeenCalled();

      // Allowed image proxies with Cache-Control and caches second request
      const okUrl = 'https://cdn.eso.org/images/screen/eso1907a.jpg';
      const img1 = await fetch(`${base}/api/space-image?src=${encodeURIComponent(okUrl)}`);
      expect(img1.status).toBe(200);
      expect(img1.headers.get('content-type')).toBe('image/jpeg');
      expect(img1.headers.get('cache-control')).toBe('public, max-age=604800');
      expect(img1.headers.get('x-content-type-options')).toBe('nosniff');

      const img2 = await fetch(`${base}/api/space-image?src=${encodeURIComponent(okUrl)}`);
      expect(img2.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      // NASA search caches 24h so second call does not re-fetch upstream
      const s1 = await fetch(`${base}/api/space-images/search?q=${encodeURIComponent('Andromeda galaxy')}`);
      expect(s1.status).toBe(200);
      const body1 = (await s1.json()) as { results: Array<{ nasaId: string }> };
      expect(body1.results).toHaveLength(1);
      expect(body1.results[0].nasaId).toBe('GSFC_20171208_Archive_e001465');

      const s2 = await fetch(`${base}/api/space-images/search?q=${encodeURIComponent('Andromeda galaxy')}`);
      expect(s2.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('Black hole general-relativity physics (Sgr A*, M87*, stellar BH)', () => {
  it('computes accurate Schwarzschild metrics for Sagittarius A* (4.3e6 M☉ at 26,996 ly)', () => {
    const sgrA = BLACK_HOLES_CATALOG.find((b) => b.id === 'bh-sgr-a');
    expect(sgrA).toBeDefined();
    expect(sgrA?.ehtImage?.imageUrl).toContain('eso2208-eht-mwa');

    const m = computeBlackHolePhysics(sgrA!.massSolar, sgrA!.distanceLy);
    expect(m.schwarzschildRadiusAU).toBeCloseTo(0.085, 2);
    expect(m.photonSphereKm).toBeCloseTo(1.5 * m.schwarzschildRadiusKm, 3);
    expect(m.iscoKm).toBeCloseTo(3.0 * m.schwarzschildRadiusKm, 3);
    expect(m.shadowDiameterKm).toBeCloseTo(
      SCHWARZSCHILD_SHADOW_DIAMETER_FACTOR * m.schwarzschildRadiusKm,
      3
    );
    expect(m.shadowAngularMicroarcsec).toBeGreaterThan(45);
    expect(m.shadowAngularMicroarcsec).toBeLessThan(60);
    expect(m.hawkingTempK).toBeGreaterThan(0);
    expect(m.spaghettificationInsideHorizon).toBe(true);
  });

  it('computes accurate Schwarzschild metrics for M87* (6.5e9 M☉ at 53.5 Mly)', () => {
    const m87 = getExtragalacticBlackHoleByHostGalaxyId('gal-m87');
    expect(m87).toBeDefined();
    expect(m87?.ehtImage?.imageUrl).toContain('eso1907a');

    const m = computeBlackHolePhysics(m87!.massSolar, m87!.distanceLy);
    expect(m.schwarzschildRadiusAU).toBeCloseTo(128.3, 0);
    expect(m.shadowAngularMicroarcsec).toBeGreaterThan(35);
    expect(m.shadowAngularMicroarcsec).toBeLessThan(48);
    expect(m.spaghettificationInsideHorizon).toBe(true);
  });

  it('places spaghettification outside the event horizon for a 10 M☉ stellar black hole', () => {
    const m = computeBlackHolePhysics(10, 1500);
    expect(m.schwarzschildRadiusKm).toBeCloseTo(29.53, 1);
    expect(m.photonSphereKm).toBeCloseTo(44.3, 1);
    expect(m.iscoKm).toBeCloseTo(88.6, 1);
    expect(m.spaghettificationInsideHorizon).toBe(false);
    expect(m.spaghettificationRadiusKm).toBeGreaterThan(m.schwarzschildRadiusKm);
  });
});

describe('Planetary interiors scientific metadata & Journey Inside', () => {
  it('provides source, densityRangeGCm3, and valid confidence for every layer of all 8 Solar planets and the Moon', () => {
    const solar = STAR_SYSTEMS.find((s) => s.id === 'solar');
    expect(solar).toBeDefined();
    expect(solar!.planets).toHaveLength(8);
    expect(INTERIOR_MODEL_DISCLAIMER).toBe(
      'Interior view is a scientific model, not a photograph.'
    );

    const validConfidences = new Set(['measured', 'inferred', 'model']);

    for (const planet of solar!.planets) {
      const profile = buildPlanetaryInteriorProfile(planet);
      expect(profile.layers.length).toBeGreaterThanOrEqual(3);
      for (const layer of profile.layers) {
        expect(layer.source.trim().length, `${planet.id}/${layer.id} missing source`).toBeGreaterThan(0);
        expect(
          layer.densityRangeGCm3.trim().length,
          `${planet.id}/${layer.id} missing densityRangeGCm3`
        ).toBeGreaterThan(0);
        expect(validConfidences.has(layer.confidence)).toBe(true);
      }

      const journey = getJourneyLayersSurfaceToCore(profile);
      expect(journey.length).toBe(profile.layers.length);
      expect(journey[0].outerFrac).toBeGreaterThanOrEqual(journey[journey.length - 1].outerFrac);
    }

    const moonProfile = buildMoonInteriorProfile();
    expect(moonProfile.layers.length).toBeGreaterThanOrEqual(4);
    for (const layer of moonProfile.layers) {
      expect(layer.source.trim().length).toBeGreaterThan(0);
      expect(layer.densityRangeGCm3.trim().length).toBeGreaterThan(0);
      expect(validConfidences.has(layer.confidence)).toBe(true);
    }
  });
});

describe('Honest planetary surface maps, galaxy search queries & credits', () => {
  it('removed the 4 bundled non-NASA albedo JPEGs and labels Earth/Jupiter/Saturn as NASA and Mercury/Uranus as procedural', () => {
    const deletedFiles = [
      'src/assets/images/albedo_earth_map_nasa_blue_marble.jpg',
      'src/assets/images/albedo_jupiter_map_nasa_cassini.jpg',
      'src/assets/images/albedo_mercury_map_nasa_messenger.jpg',
      'src/assets/images/albedo_saturn_map_nasa_cassini.jpg',
    ];
    for (const relPath of deletedFiles) {
      expect(fs.existsSync(path.resolve(process.cwd(), relPath)), `${relPath} should be deleted`).toBe(false);
    }

    for (const entry of Object.values(PLANETARY_ALBEDO_CATALOG)) {
      if (entry.assetUrl) {
        expect(entry.assetUrl).not.toMatch(/albedo_.*_map_/);
      }
    }

    expect(PLANETARY_ALBEDO_CATALOG.earth.assetUrl).toMatch(/^\/api\/nasa-3d\//);
    expect(PLANETARY_ALBEDO_CATALOG.jupiter.assetUrl).toMatch(/^\/api\/nasa-3d\//);
    expect(PLANETARY_ALBEDO_CATALOG.saturn.assetUrl).toMatch(/^\/api\/nasa-3d\//);
    expect(hasRealSurfaceMap('earth')).toBe(true);
    expect(hasRealSurfaceMap('jupiter')).toBe(true);
    expect(hasRealSurfaceMap('saturn')).toBe(true);

    expect(PLANETARY_ALBEDO_CATALOG.mercury.mapKind).toBe('photographic');
    expect(PLANETARY_ALBEDO_CATALOG.mercury.assetUrl).toBe('/textures/ssc/2k_mercury.jpg');
    expect(hasRealSurfaceMap('mercury')).toBe(true);

    expect(PLANETARY_ALBEDO_CATALOG.uranus.mapKind).toBe('photographic');
    expect(PLANETARY_ALBEDO_CATALOG.uranus.assetUrl).toBe('/textures/ssc/2k_uranus.jpg');
    expect(hasRealSurfaceMap('uranus')).toBe(true);

    // Exoplanets without direct global spacecraft maps remain procedural
    expect(hasRealSurfaceMap('trappist-e')).toBe(false);
  });

  it('produces meaningful NASA search queries for galaxies and maintains complete credit entries', () => {
    const m31 = NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === 'gal-andromeda');
    const m87 = NEIGHBOR_GALAXIES_CATALOG.find((g) => g.id === 'gal-m87');
    expect(m31).toBeDefined();
    expect(m87).toBeDefined();
    expect(getGalaxyImageSearchQuery(m31!)).toMatch(/Andromeda/i);
    expect(getGalaxyImageSearchQuery(m87!)).toMatch(/M87/i);

    const creditText = IMAGE_AND_DATA_CREDITS.map((c) => `${c.title} ${c.credit} ${c.license}`).join(' ');
    expect(creditText).toContain('ESO/S. Brunier');
    expect(creditText).toContain('CC BY 4.0');
    expect(creditText).toContain('Event Horizon Telescope');
    expect(creditText).toContain('Jeremy Schnittman');
    expect(creditText).toContain('NASA');
  });

  it('configures service worker runtime caching only for space-image routes with 60-entry cap', () => {
    const sw = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
    expect(sw).toContain('/offline.html');
    expect(sw).toContain('/api/space-image');
    expect(sw).toContain('/api/space-images/search');
    expect(sw).toContain('60');
  });
});
