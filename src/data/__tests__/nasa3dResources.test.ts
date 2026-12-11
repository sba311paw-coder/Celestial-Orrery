import { describe, expect, it } from 'vitest';
import {
  buildNasaAssetProxyUrl,
  getNasaSupernovaAssetByLandmarkId,
  matchNasaAsteroidShape,
  NASA_ASTEROID_SHAPE_MODELS,
  NASA_ORBITING_FLEET_IDS,
  NASA_SPACECRAFT_ASSETS,
  NASA_SUPERNOVA_REMNANTS,
  NASA_SURFACE_MAPS,
  NASA_TERRAIN_SCAN_MODELS,
} from '../nasa3dResources';
import { PLANETARY_ALBEDO_CATALOG } from '../planetaryAlbedoMaps';
import { MILKY_WAY_LANDMARKS } from '../galacticCatalog';
import { getBeltAsteroidProfile } from '../asteroidBeltCatalog';

describe('NASA 3D Resources Integration Manifest', () => {
  it('encodes NASA 3D proxy URLs safely segment-by-segment', () => {
    const url = buildNasaAssetProxyUrl(
      '3D Models/James Webb Space Telescope (B)/James Webb Space Telescope (B).glb'
    );
    expect(url).toBe(
      '/api/nasa-3d/3D%20Models/James%20Webb%20Space%20Telescope%20(B)/James%20Webb%20Space%20Telescope%20(B).glb'
    );
    expect(url.startsWith('/api/nasa-3d/')).toBe(true);
    expect(url).not.toContain(' ');
  });

  it('registers Voyager, JWST, DSCOVR, and all 6 orbiting Solar System NASA spacecraft', () => {
    expect(NASA_SPACECRAFT_ASSETS['voyager-probe'].repoPath).toMatch(/\.glb$/);
    expect(NASA_SPACECRAFT_ASSETS.jwst.hostId).toBe('L2');
    expect(NASA_SPACECRAFT_ASSETS.dscovr.hostId).toBe('L1');
    expect(NASA_ORBITING_FLEET_IDS).toEqual([
      'parker-solar-probe',
      'hubble',
      'tess',
      'kepler',
      'juno',
      'cassini-huygens',
    ]);
    for (const id of NASA_ORBITING_FLEET_IDS) {
      const asset = NASA_SPACECRAFT_ASSETS[id];
      expect(asset).toBeDefined();
      expect(asset.repoPath).toMatch(/^3D Models\/.+\.glb$/);
    }
  });

  it('covers NASA photographic albedo maps for Mars, Venus, Neptune, and all 11 simulated Solar moons', () => {
    const expectedBodies = [
      'venus',
      'mars',
      'neptune',
      'moon',
      'phobos',
      'deimos',
      'io',
      'europa',
      'ganymede',
      'callisto',
      'enceladus',
      'titan',
      'titania',
      'triton',
    ];
    for (const bodyId of expectedBodies) {
      expect(NASA_SURFACE_MAPS[bodyId]).toBeDefined();
      expect(NASA_SURFACE_MAPS[bodyId].repoPath).toMatch(/^Images and Textures\/.+\.jpg$/);
      expect(PLANETARY_ALBEDO_CATALOG[bodyId]).toBeDefined();
      expect(PLANETARY_ALBEDO_CATALOG[bodyId].assetUrl).toContain('/api/nasa-3d/');
    }
  });

  it('matches famous Solar asteroids to NASA 3D STL shape models without false positives', () => {
    expect(matchNasaAsteroidShape('(101955) Bennu')?.id).toBe('bennu');
    expect(matchNasaAsteroidShape('216 Kleopatra (3D)')?.id).toBe('kleopatra');
    expect(matchNasaAsteroidShape('(4179) Toutatis')?.id).toBe('toutatis');
    expect(matchNasaAsteroidShape('(433) Eros')?.id).toBe('eros');
    expect(matchNasaAsteroidShape('(25143) Itokawa')?.id).toBe('itokawa');
    expect(matchNasaAsteroidShape('(4) Vesta')?.id).toBe('vesta');
    expect(matchNasaAsteroidShape('(1) Ceres')).toBeNull();
    expect(matchNasaAsteroidShape('43300 Random Rock')).toBeNull();
    expect(Object.keys(NASA_ASTEROID_SHAPE_MODELS).length).toBe(6);

    // Verify belt asteroid catalog automatically wires NASA STL shapes for curated entries (index 1 = Vesta)
    const vestaProfile = getBeltAsteroidProfile({
      instanceId: 1,
      systemId: 'solar',
      systemName: 'Solar System',
      starMassSolar: 1,
      sceneRadius: 24,
      innerSceneR: 22,
      outerSceneR: 27,
    });
    expect(vestaProfile.designation).toContain('Vesta');
    expect(vestaProfile.nasaShapeModel?.id).toBe('vesta');
  });

  it('provides 4 NASA orbital STL terrain/crater scans for the 3D Surface Viewer', () => {
    expect(NASA_TERRAIN_SCAN_MODELS.length).toBe(4);
    for (const scan of NASA_TERRAIN_SCAN_MODELS) {
      expect(scan.repoPath).toMatch(/^3D Printing\/.+\.stl$/);
      expect(scan.approxSizeMB).toBeGreaterThan(0);
    }
  });

  it('links all 3 NASA volumetric 3D supernova remnants to real Milky Way landmarks', () => {
    const landmarkIds = new Set(MILKY_WAY_LANDMARKS.map((lm) => lm.id));
    const remnants = Object.values(NASA_SUPERNOVA_REMNANTS);
    expect(remnants.length).toBe(3);

    for (const sn of remnants) {
      expect(sn.repoPath).toMatch(/^3D Models\/.+\.glb$/);
      expect(landmarkIds.has(sn.landmarkId)).toBe(true);
      expect(getNasaSupernovaAssetByLandmarkId(sn.landmarkId)?.id).toBe(sn.id);
    }
    expect(getNasaSupernovaAssetByLandmarkId('mw-solar-system')).toBeNull();
  });
});
