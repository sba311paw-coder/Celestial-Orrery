import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  resolveSscTextureUrl,
  SSC_ATTRIBUTION_LINE,
  SSC_TEXTURE_KEYS,
  SSC_TEXTURES,
} from '../solarSystemScopeTextures';
import {
  hasRealSurfaceMap,
  PLANETARY_ALBEDO_CATALOG,
} from '../planetaryAlbedoMaps';
import { PlanetaryAlbedoTextureManager } from '../../three/planetaryAlbedoTextures';
import { applyRadialRingUVs } from '../../three/celestialModels';
import { IMAGE_AND_DATA_CREDITS } from '../imageAndDataCredits';
import {
  blackbodyKelvinToRgb,
  computeBlackHolePhysics,
  computeCircularOrbitBeta,
  computeGaussianSigmaPxForFwhm,
  computeNovikovThorneTempNormalized,
  computeObservedDiskIntensityFactor,
  computeSchwarzschildShiftFactor,
  computeSimulationHalfSpanRs,
  EHT_BEAM_FWHM_UAS,
  NOVIKOV_THORNE_PEAK_RS,
  SCHWARZSCHILD_ISCO_RS,
  selectBlackHoleRaySteps,
} from '../blackHolePhysics';
import {
  BLACK_HOLES_CATALOG,
  getBlackHoleDefaultInclination,
  getExtragalacticBlackHoleByHostGalaxyId,
  NASA_SVS_BLACK_HOLE_GUIDE,
  resolveEhtImageUrls,
} from '../blackHoles';
import {
  BLACK_HOLE_SIMULATION_LABEL,
  buildBlackHoleFragmentShader,
} from '../../components/BlackHoleCloseUpModal';

describe('Solar System Scope textures, radial Saturn ring UVs, and credits', () => {
  it('defines all 7 Solar System Scope texture paths with local-only resolution and no proxy fallback', () => {
    expect(SSC_TEXTURE_KEYS).toHaveLength(7);

    const expectedPaths: Record<string, string> = {
      sun: '/textures/ssc/2k_sun.jpg',
      mercury: '/textures/ssc/2k_mercury.jpg',
      uranus: '/textures/ssc/2k_uranus.jpg',
      saturnRing: '/textures/ssc/2k_saturn_ring_alpha.png',
      venusAtmosphere: '/textures/ssc/2k_venus_atmosphere.jpg',
      earthNight: '/textures/ssc/2k_earth_nightmap.jpg',
      earthClouds: '/textures/ssc/2k_earth_clouds.jpg',
    };

    for (const [key, expectedPath] of Object.entries(expectedPaths)) {
      const typedKey = key as keyof typeof SSC_TEXTURES;
      expect(SSC_TEXTURES[typedKey].localPath).toBe(expectedPath);
      const resolved = resolveSscTextureUrl(typedKey);
      expect(resolved.primaryUrl).toBe(expectedPath);
      expect(resolved.fallbackUrl).toBeNull();
    }

    // Mercury & Uranus point directly to local SSC textures with no proxy fallback
    expect(hasRealSurfaceMap('mercury')).toBe(true);
    expect(hasRealSurfaceMap('uranus')).toBe(true);
    expect(PLANETARY_ALBEDO_CATALOG.mercury.assetUrl).toBe('/textures/ssc/2k_mercury.jpg');
    expect(PLANETARY_ALBEDO_CATALOG.uranus.assetUrl).toBe('/textures/ssc/2k_uranus.jpg');

    // Graceful procedural fallback when SSC texture cannot load / is unavailable
    const mgr = new PlanetaryAlbedoTextureManager(4);
    expect(mgr.getSscAuxiliaryTexture('sun')).toBeNull();
    expect(mgr.getSscAuxiliaryTexture('saturnRing')).toBeNull();
    expect(mgr.getSscAuxiliaryTexture('earthClouds')).toBeNull();
    mgr.dispose();

    // Credit text states CC BY 4.0 and that the 7 textures are actively used (not optional)
    expect(SSC_ATTRIBUTION_LINE).toBe('Textures: Solar System Scope, CC BY 4.0');
    const sscCredit = IMAGE_AND_DATA_CREDITS.find((c) => c.id === 'solar-system-scope-textures');
    expect(sscCredit).toBeDefined();
    expect(sscCredit?.license).toBe('CC BY 4.0');
    expect(sscCredit?.description).toContain('7');
    expect(sscCredit?.description.toLowerCase()).not.toContain('optional');
  });

  it('maps Saturn RingGeometry UVs radially with u = (r - inner) / (outer - inner)', () => {
    const innerR = 1.24; // ~74,658 km / 60,268 km
    const outerR = 2.27; // ~136,775 km / 60,268 km
    const geo = new THREE.RingGeometry(innerR, outerR, 64, 4);
    applyRadialRingUVs(geo, innerR, outerR);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    let sawInner = false;
    let sawOuter = false;
    let sawMiddle = false;

    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      const expectedU = THREE.MathUtils.clamp((r - innerR) / (outerR - innerR), 0, 1);
      const u = uv.getX(i);
      const v = uv.getY(i);
      expect(u).toBeCloseTo(expectedU, 5);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      if (expectedU < 0.01) sawInner = true;
      if (expectedU > 0.99) sawOuter = true;
      if (expectedU > 0.4 && expectedU < 0.6) sawMiddle = true;
    }

    expect(sawInner).toBe(true);
    expect(sawOuter).toBe(true);
    expect(sawMiddle).toBe(true);
    geo.dispose();
  });
});

describe('General-relativity accretion disk physics & EHT black hole measurements', () => {
  it('sets ISCO at 3 R_s and computes Novikov-Thorne temperature peaking at 49/12 ≈ 4.083 R_s', () => {
    expect(SCHWARZSCHILD_ISCO_RS).toBe(3.0);
    expect(NOVIKOV_THORNE_PEAK_RS).toBeCloseTo(49 / 12, 6);

    // Zero at and inside ISCO (3 R_s)
    expect(computeNovikovThorneTempNormalized(2.5)).toBe(0);
    expect(computeNovikovThorneTempNormalized(3.0)).toBe(0);

    // Peaks at 1.0 near 4.0833 R_s and falls off on both sides
    const atPeak = computeNovikovThorneTempNormalized(NOVIKOV_THORNE_PEAK_RS);
    const innerSide = computeNovikovThorneTempNormalized(3.3);
    const outerSide = computeNovikovThorneTempNormalized(6.0);
    const farOuter = computeNovikovThorneTempNormalized(10.0);

    expect(atPeak).toBeCloseTo(1.0, 6);
    expect(innerSide).toBeGreaterThan(0);
    expect(innerSide).toBeLessThan(atPeak);
    expect(outerSide).toBeLessThan(atPeak);
    expect(farOuter).toBeLessThan(outerSide);

    // Shader embeds R_ISCO = 3.0 and Novikov-Thorne equation
    const shader = buildBlackHoleFragmentShader(160);
    expect(shader).toContain('const float R_ISCO = 3.0;');
    expect(shader).toContain('for (int i = 0; i < 160; i++)');
    expect(BLACK_HOLE_SIMULATION_LABEL).toBe(
      'Simulation: non-spinning black hole light paths (general relativity), not a photo'
    );
  });

  it('computes exact Schwarzschild circular-orbit g-factor at r = 6 R_s (receding < 1, approaching > 1, 90° = sqrt(1 - 1.5/r))', () => {
    const r = 6.0;
    const expectedBeta = Math.sqrt(1 / (2 * (r - 1))); // sqrt(0.1) ≈ 0.31623
    expect(computeCircularOrbitBeta(r)).toBeCloseTo(expectedBeta, 6);

    const gReceding = computeSchwarzschildShiftFactor(r, -1);
    const gTransverse = computeSchwarzschildShiftFactor(r, 0);
    const gApproaching = computeSchwarzschildShiftFactor(r, 1);

    expect(gReceding).toBeLessThan(1.0);
    expect(gApproaching).toBeGreaterThan(1.0);
    expect(gTransverse).toBeCloseTo(Math.sqrt(1 - 1.5 / r), 6);

    // Observed brightness scales as g^4
    expect(computeObservedDiskIntensityFactor(gApproaching)).toBeCloseTo(
      Math.pow(gApproaching, 4),
      6
    );
    expect(computeObservedDiskIntensityFactor(gApproaching)).toBeGreaterThan(
      computeObservedDiskIntensityFactor(gReceding)
    );

    // Blackbody colors shift from deep red (cool) -> white -> blue-white (hot)
    const [rCool, gCool, bCool] = blackbodyKelvinToRgb(1600);
    const [rHot, gHot, bHot] = blackbodyKelvinToRgb(15000);
    expect(rCool).toBeGreaterThan(bCool);
    expect(bHot).toBeGreaterThan(rHot);
    expect(gCool).toBeLessThan(rCool);
    expect(gHot).toBeGreaterThan(0.7);
  });

  it('matches predicted shadow sizes for M87* (~39.7 µas) and Sgr A* (~53.3 µas) within 2% and carries latest EHT 2025 measurements', () => {
    const m87 = getExtragalacticBlackHoleByHostGalaxyId('gal-m87');
    const sgrA = BLACK_HOLES_CATALOG.find((b) => b.id === 'bh-sgr-a');
    const cygX1 = BLACK_HOLES_CATALOG.find((b) => b.id === 'bh-cygnus-x1');
    expect(m87).toBeDefined();
    expect(sgrA).toBeDefined();
    expect(cygX1).toBeDefined();

    const m87Phys = computeBlackHolePhysics(m87!.massSolar, m87!.distanceLy);
    const sgrAPhys = computeBlackHolePhysics(sgrA!.massSolar, sgrA!.distanceLy);

    // Within 2% of published predicted Schwarzschild shadow diameters
    expect(Math.abs(m87Phys.shadowAngularMicroarcsec - 39.7) / 39.7).toBeLessThan(0.02);
    expect(Math.abs(sgrAPhys.shadowAngularMicroarcsec - 53.3) / 53.3).toBeLessThan(0.02);

    // Latest EHT measured ring labels & M87* 2025 news line
    expect(m87!.ehtImage?.measuredRingUas).toContain('43.9 ± 0.6');
    expect(m87!.ehtImage?.measuredRingUas).toContain('42 ± 3');
    expect(m87!.newsLine).toContain('magnetic-field');
    expect(m87!.newsLine).toContain('jet');
    expect(sgrA!.ehtImage?.measuredRingUas).toContain('51.8 ± 2.3');

    // Viewing inclinations: M87* = 17°, Sgr A* = 25° (model-favoured), others = 60°
    expect(getBlackHoleDefaultInclination(m87!).deg).toBe(17);
    const sgrInc = getBlackHoleDefaultInclination(sgrA!);
    expect(sgrInc.deg).toBe(25);
    expect(sgrInc.label).toContain('model-favoured');
    expect(getBlackHoleDefaultInclination(cygX1!).deg).toBe(60);
  });

  it('uses self-hosted local-first EHT and NASA SVS image URLs with proxy fallback and files present on disk', () => {
    const m87 = getExtragalacticBlackHoleByHostGalaxyId('gal-m87')!;
    const sgrA = BLACK_HOLES_CATALOG.find((b) => b.id === 'bh-sgr-a')!;

    const m87Urls = resolveEhtImageUrls(m87.ehtImage!.localImageUrl, m87.ehtImage!.imageUrl);
    const sgrUrls = resolveEhtImageUrls(sgrA.ehtImage!.localImageUrl, sgrA.ehtImage!.imageUrl);
    const svsUrls = resolveEhtImageUrls(
      NASA_SVS_BLACK_HOLE_GUIDE.localImageUrl,
      NASA_SVS_BLACK_HOLE_GUIDE.imageUrl
    );

    expect(m87Urls.primaryUrl).toBe('/textures/eht/m87-eht.jpg');
    expect(m87Urls.fallbackUrl).toMatch(/^\/api\/space-image\?src=/);
    expect(sgrUrls.primaryUrl).toBe('/textures/eht/sgra-eht.jpg');
    expect(sgrUrls.fallbackUrl).toMatch(/^\/api\/space-image\?src=/);
    expect(svsUrls.primaryUrl).toBe('/textures/eht/nasa-svs-13326-bh-labeled.jpg');
    expect(svsUrls.fallbackUrl).toMatch(/^\/api\/space-image\?src=/);

    for (const rel of [
      'public/textures/eht/m87-eht.jpg',
      'public/textures/eht/sgra-eht.jpg',
      'public/textures/eht/nasa-svs-13326-bh-labeled.jpg',
    ]) {
      const fullPath = path.resolve(process.cwd(), rel);
      expect(fs.existsSync(fullPath), `${rel} should be self-hosted on disk`).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(10_000);
    }
  });

  it('selects geodesic ray-marching step counts by device class and converts 20 µas EHT FWHM to pixel blur sigma', () => {
    expect(selectBlackHoleRaySteps({ isMobile: false, isXr: false, variant: 'modal' })).toBe(160);
    expect(selectBlackHoleRaySteps({ isMobile: true, isXr: false, variant: 'modal' })).toBe(64);
    expect(selectBlackHoleRaySteps({ isMobile: false, isXr: true, variant: 'modal' })).toBe(64);
    expect(selectBlackHoleRaySteps({ isMobile: false, isXr: false, variant: 'in-place' })).toBe(48);
    expect(selectBlackHoleRaySteps({ isMobile: true, isXr: false, variant: 'in-place' })).toBe(32);

    // 20 µas FWHM on a 100 µas wide, 300px canvas => sigma = (20 / 2.35482) / 100 * 300 ≈ 25.48 px
    const sigmaPx = computeGaussianSigmaPxForFwhm(EHT_BEAM_FWHM_UAS, 100, 300);
    expect(sigmaPx).toBeCloseTo((20 / (2 * Math.sqrt(2 * Math.LN2))) * 3, 4);

    // Matched half-span for M87* (100 µas width, ~39.7 µas shadow) => ~6.54 R_s
    const halfSpan = computeSimulationHalfSpanRs(100, 39.7);
    expect(halfSpan).toBeGreaterThan(6.0);
    expect(halfSpan).toBeLessThan(7.0);
  });
});
