import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  EARTH_BLUE_MARBLE_5400_URL,
  isEarthBlueMarbleCloseTrigger,
  PlanetaryAlbedoTextureManager,
} from '../../three/planetaryAlbedoTextures';
import { IMAGE_AND_DATA_CREDITS } from '../imageAndDataCredits';

const readProjectFile = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Prompt 23b: real-colour NASA Blue Marble Earth, dark night side, single Sun ocean glint', () => {
  it('never requests the 5400 px Blue Marble map on first load or far views, and loads only when close or picking a near-Earth craft', () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'Image',
      class MockImage {
        crossOrigin = '';
        decoding = '';
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(val: string) {
          requestedUrls.push(val);
        }
      }
    );

    try {
      const mgr = new PlanetaryAlbedoTextureManager(8, { deferPhotoDownloads: true });
      // First load / far view: must NOT request Blue Marble
      expect(mgr.hasAttemptedEarthBlueMarble()).toBe(false);
      expect(mgr.hasEarthBlueMarbleLoaded()).toBe(false);
      mgr.getBundle('earth');
      expect(requestedUrls).not.toContain(EARTH_BLUE_MARBLE_5400_URL);

      // Far camera with nothing near Earth selected
      expect(
        isEarthBlueMarbleCloseTrigger({
          earthDist: 60,
          earthVisualRadius: 1.15,
          isEarthFocused: false,
          selectedCraftHostId: 'jupiter',
        })
      ).toBe(false);

      // Close camera or focusing Earth or selecting Hubble/TESS/L1/L2 craft triggers it
      expect(
        isEarthBlueMarbleCloseTrigger({
          earthDist: 8,
          earthVisualRadius: 1.15,
          isEarthFocused: false,
        })
      ).toBe(true);
      expect(
        isEarthBlueMarbleCloseTrigger({
          earthDist: 60,
          earthVisualRadius: 1.15,
          isEarthFocused: false,
          selectedCraftHostId: 'earth',
        })
      ).toBe(true);
      expect(
        isEarthBlueMarbleCloseTrigger({
          earthDist: 60,
          earthVisualRadius: 1.15,
          isEarthFocused: false,
          selectedCraftHostId: 'L2',
        })
      ).toBe(true);

      // Calling requestEarthBlueMarbleMap issues exactly one request for the 5400px file
      expect(mgr.requestEarthBlueMarbleMap()).toBe(true);
      expect(mgr.requestEarthBlueMarbleMap()).toBe(false);
      expect(requestedUrls.filter((u) => u === EARTH_BLUE_MARBLE_5400_URL)).toHaveLength(1);

      mgr.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('bypasses relief colour correction, 2048 px cap, and unsharp mask for Blue Marble while enabling mipmaps and anisotropy', () => {
    const src = readProjectFile('src/three/planetaryAlbedoTextures.ts');
    const start = src.indexOf('function buildBlueMarbleTextureBundle(');
    const end = src.indexOf('export function correctEarthAlbedoRgb(');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const fnBody = src.slice(start, end);

    expect(fnBody).not.toContain('correctEarthAlbedoRgb');
    expect(fnBody).not.toContain('sharp[');
    expect(fnBody).toContain('configureAlbedoTexture(new THREE.Texture(img), maxAnisotropy, true)');

    const configFn = src.slice(src.indexOf('function configureAlbedoTexture('), start);
    expect(configFn).toContain('tex.generateMipmaps = true');
    expect(configFn).toContain('tex.anisotropy = maxAnisotropy');

    // Credit line present
    const nasaEntry = IMAGE_AND_DATA_CREDITS.find((c) => c.id === 'nasa-3d-resources');
    expect(nasaEntry?.description).toContain(
      'Earth map: NASA Visible Earth, Blue Marble Next Generation'
    );
  });

  it('keeps Earth night side much darker than the day side and removes spacecraft PointLights that caused a second ocean glint', () => {
    const modelsSrc = readProjectFile('src/three/celestialModels.ts');
    expect(modelsSrc).toContain('reflectedLight.indirectDiffuse *= mix(0.05, 1.0, dayFillMask);');
    expect(modelsSrc).toContain('reflectedLight.indirectSpecular *= mix(0.02, 1.0, dayFillMask);');
    expect(modelsSrc).toContain(
      'reflectedLight.directSpecular *= smoothstep(-0.06, 0.08, sunFacingEnd);'
    );
    // Cloud layer softens slightly over Blue Marble so coastlines stay crisp without doubling
    expect(modelsSrc).toContain(
      'cloudMat.opacity = albedoManager?.hasEarthBlueMarbleLoaded() ? 0.48 : 0.72;'
    );

    // No spacecraft showcase PointLights remain to shine onto Earth's ocean
    expect(readProjectFile('src/three/nasaAssetLoader.ts')).not.toContain('new THREE.PointLight(');
    expect(readProjectFile('src/three/nasaMissionsOverlay.ts')).not.toContain('new THREE.PointLight(');
    expect(readProjectFile('src/three/sunEarthLagrangeOverlay.ts')).not.toContain(
      'new THREE.PointLight('
    );
  });
});
