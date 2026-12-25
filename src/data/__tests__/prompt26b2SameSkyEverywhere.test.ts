import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { IMAGE_AND_DATA_CREDITS } from '../imageAndDataCredits';
import {
  LOCAL_SKY_IMAGE_2048_FILE,
  LOCAL_SKY_IMAGE_4096_FILE,
  pickSkyImageUrl,
} from '../../three/realSkySphere';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('Prompt 26b2 — Same ESO Milky Way photo sky everywhere (web, phone & iOS bundle)', () => {
  it('(a) pickSkyImageUrl returns local 2048 file for <= 2048 px caps and local 4096 file otherwise', () => {
    expect(pickSkyImageUrl(512)).toContain(LOCAL_SKY_IMAGE_2048_FILE);
    expect(pickSkyImageUrl(1024)).toContain(LOCAL_SKY_IMAGE_2048_FILE);
    expect(pickSkyImageUrl(2048)).toContain(LOCAL_SKY_IMAGE_2048_FILE);

    expect(pickSkyImageUrl(2049)).toContain(LOCAL_SKY_IMAGE_4096_FILE);
    expect(pickSkyImageUrl(4096)).toContain(LOCAL_SKY_IMAGE_4096_FILE);
    expect(pickSkyImageUrl(8192)).toContain(LOCAL_SKY_IMAGE_4096_FILE);
  });

  it('(b) local sky paths are built from import.meta.env.BASE_URL with no /api/ proxy or https URL', () => {
    const url2048 = pickSkyImageUrl(2048);
    const url4096 = pickSkyImageUrl(4096);

    for (const url of [url2048, url4096]) {
      expect(url).not.toContain('/api/');
      expect(url).not.toMatch(/^https?:\/\//i);
      expect(url.endsWith('.jpg')).toBe(true);
    }

    const skySrc = readProjectFile('src/three/realSkySphere.ts');
    const helperStart = skySrc.indexOf('export function pickSkyImageUrl');
    expect(helperStart).toBeGreaterThan(0);
    const helperSrc = skySrc.slice(helperStart, helperStart + 550);
    expect(helperSrc).toContain('import.meta.env.BASE_URL');
    expect(helperSrc).not.toContain('apiUrl(');
    expect(helperSrc).not.toContain('/api/');
    expect(helperSrc).not.toContain('https://');
  });

  it('(c) beginLoad tries local file first, then proxied ESO publication JPEG, then proxied ESO screen JPEG, and warns once if all fail', () => {
    const skySrc = readProjectFile('src/three/realSkySphere.ts');
    const beginStart = skySrc.indexOf('const beginLoad = () =>');
    expect(beginStart).toBeGreaterThan(0);
    const beginEnd = skySrc.indexOf('const scheduleLazyLoad', beginStart);
    expect(beginEnd).toBeGreaterThan(beginStart);
    const beginSrc = skySrc.slice(beginStart, beginEnd);

    // Local URL uses pickSkyImageUrl(getMaxPlanetTextureWidth(maxWebGlTextureSize))
    expect(beginSrc).toContain(
      'pickSkyImageUrl(getMaxPlanetTextureWidth(maxWebGlTextureSize))'
    );
    expect(beginSrc).toContain('buildSpaceImageProxyUrl(ESO_MILKY_WAY_PUB_URL)');
    expect(beginSrc).toContain('buildSpaceImageProxyUrl(ESO_MILKY_WAY_SCREEN_URL)');

    // Load order: local -> pub -> screen
    const localCall = beginSrc.indexOf('loadImageUrl(localUrl, false');
    const pubCall = beginSrc.indexOf('loadImageUrl(proxiedPubUrl, true');
    const screenCall = beginSrc.indexOf('loadImageUrl(proxiedScreenUrl, true');
    expect(localCall).toBeGreaterThan(0);
    expect(pubCall).toBeGreaterThan(localCall);
    expect(screenCall).toBeGreaterThan(pubCall);

    // Keeps downscale-to-cap step and logs one console.warn on total failure
    expect(beginSrc).toContain('createBoundedSkyTexture(img, maxAnisotropy, maxWebGlTextureSize)');
    expect(beginSrc).toContain('console.warn(');
    expect(skySrc).toContain('const setTextureWidthCap =');

    // Service worker runtime-caches /textures/ cache-first for offline use
    const swSrc = readProjectFile('public/sw.js');
    expect(swSrc).toContain("url.pathname.startsWith('/textures/')");
    expect(swSrc).toContain('NASA_MEDIA_CACHE_NAME');
  });

  it('(d) public/textures/eso-milky-way-2048.jpg (< 900 KB) and 4096.jpg (< 3 MB) exist', () => {
    const stats2048 = statSync(resolve(process.cwd(), 'public/textures/eso-milky-way-2048.jpg'));
    const stats4096 = statSync(resolve(process.cwd(), 'public/textures/eso-milky-way-4096.jpg'));

    expect(stats2048.isFile()).toBe(true);
    expect(stats2048.size).toBeGreaterThan(0);
    expect(stats2048.size).toBeLessThan(900 * 1024);

    expect(stats4096.isFile()).toBe(true);
    expect(stats4096.size).toBeGreaterThan(0);
    expect(stats4096.size).toBeLessThan(3 * 1024 * 1024);
  });

  it('(e) ESO/S. Brunier credit remains listed in imageAndDataCredits.ts', () => {
    const entry = IMAGE_AND_DATA_CREDITS.find((e) => e.id === 'eso-milky-way-panorama');
    expect(entry).toBeDefined();
    expect(entry?.credit).toContain('ESO/S. Brunier');
  });
});
