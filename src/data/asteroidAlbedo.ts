import * as THREE from 'three';

export interface AsteroidSurfaceShading {
  taxonomy: 'C-type' | 'S-type' | 'M-type' | 'unknown';
  colorHex: string;
  roughness: number;
  metalness: number;
}

function linearRgbToHex(r: number, g: number, b: number): string {
  const c = new THREE.Color().setRGB(
    Math.max(0.01, Math.min(1, r)),
    Math.max(0.01, Math.min(1, g)),
    Math.max(0.01, Math.min(1, b))
  );
  return `#${c.getHexString()}`;
}

/**
 * Maps real asteroid geometric albedo and/or taxonomic spectral type (from SBDB)
 * to realistic linear rock reflectance colors:
 * - C-type / dark carbonaceous (albedo 0.04–0.08): charcoal grey to dark brown
 * - S-type / stony silicate (albedo 0.15–0.25): muted grey-tan
 * - M-type / metallic (albedo 0.10–0.18): dark grey with faint blue tint
 * - Vesta (V-type exception): ~0.40 basaltic grey
 * - Unknown: dark matte charcoal grey
 */
export function resolveAsteroidAlbedoColor(params: {
  albedo?: number | null;
  spectralType?: string | null;
  name?: string | null;
}): AsteroidSurfaceShading {
  const spec = (params.spectralType ?? '').trim().toUpperCase();
  const albedo =
    typeof params.albedo === 'number' && Number.isFinite(params.albedo) && params.albedo >= 0
      ? params.albedo
      : null;
  const nameLower = (params.name ?? '').toLowerCase();

  const isVesta = nameLower.includes('vesta') || spec.startsWith('V');
  const isCTypeSpec = /^[CBGFDPT]/.test(spec);
  const isSTypeSpec = /^[SQAKLR]/.test(spec);
  const isMTypeSpec = /^[MEX]/.test(spec) || nameLower.includes('kleopatra');

  if (isVesta) {
    const a = albedo !== null ? Math.max(0.32, Math.min(0.42, albedo)) : 0.4;
    return {
      taxonomy: 'S-type',
      colorHex: linearRgbToHex(a * 1.01, a, a * 0.98),
      roughness: 0.94,
      metalness: 0.02,
    };
  }

  if (isMTypeSpec) {
    const a = albedo !== null ? Math.max(0.1, Math.min(0.18, albedo)) : 0.14;
    return {
      taxonomy: 'M-type',
      colorHex: linearRgbToHex(a * 0.95, a * 0.99, a * 1.05),
      roughness: 0.92,
      metalness: 0.04,
    };
  }

  if (isCTypeSpec || (albedo !== null && albedo <= 0.1 && !isSTypeSpec)) {
    const a = albedo !== null ? Math.max(0.04, Math.min(0.08, albedo)) : 0.058;
    return {
      taxonomy: 'C-type',
      colorHex: linearRgbToHex(a * 1.05, a * 0.99, a * 0.93),
      roughness: 0.96,
      metalness: 0.0,
    };
  }

  if (isSTypeSpec || (albedo !== null && albedo >= 0.14)) {
    const a = albedo !== null ? Math.max(0.15, Math.min(0.25, albedo)) : 0.2;
    return {
      taxonomy: 'S-type',
      colorHex: linearRgbToHex(a * 1.03, a * 0.99, a * 0.95),
      roughness: 0.95,
      metalness: 0.0,
    };
  }

  if (albedo !== null) {
    const a = Math.max(0.05, Math.min(0.18, albedo));
    return {
      taxonomy: 'unknown',
      colorHex: linearRgbToHex(a * 1.02, a, a * 0.97),
      roughness: 0.95,
      metalness: 0.0,
    };
  }

  // Unknown spectral type & albedo: dark matte neutral charcoal (~0.07 albedo)
  return {
    taxonomy: 'unknown',
    colorHex: linearRgbToHex(0.072, 0.07, 0.068),
    roughness: 0.96,
    metalness: 0.0,
  };
}
