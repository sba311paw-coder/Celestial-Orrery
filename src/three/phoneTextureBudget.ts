import type * as THREE from 'three';

/** Maximum estimated GPU texture memory budget (counting mipmaps) on phones / low-memory devices. */
export const PHONE_MAX_TEXTURE_MEMORY_MB = 192;
export const PHONE_MAX_TEXTURE_MEMORY_BYTES = PHONE_MAX_TEXTURE_MEMORY_MB * 1024 * 1024;

/** Lightweight base-map dimensions for non-focused bodies on phones. */
export const PHONE_BASE_PLANET_WIDTH = 512;
export const PHONE_BASE_MOON_WIDTH = 256;

const MIPMAP_FACTOR = 4 / 3;

/**
 * Estimates RGBA8 GPU texture memory in bytes, including mipmap chain when enabled
 * (`width * height * 4 * (4/3)`).
 */
export function estimateTextureMemoryBytes(
  width: number,
  height: number,
  hasMipmaps = true
): number {
  const w = Number.isFinite(width) ? Math.max(0, Math.floor(width)) : 0;
  const h = Number.isFinite(height) ? Math.max(0, Math.floor(height)) : 0;
  if (w === 0 || h === 0) return 0;
  return Math.round(w * h * 4 * (hasMipmaps ? MIPMAP_FACTOR : 1));
}

export function estimateTextureBytesFromTexture(
  tex: Pick<THREE.Texture, 'image' | 'generateMipmaps'> | null | undefined
): number {
  if (!tex || !tex.image) return 0;
  const img = tex.image as {
    width?: number;
    height?: number;
    naturalWidth?: number;
    naturalHeight?: number;
  };
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  return estimateTextureMemoryBytes(w, h, tex.generateMipmaps !== false);
}

export function estimateTextureBundleMemoryBytes(bundle: {
  map?: Pick<THREE.Texture, 'image' | 'generateMipmaps'> | null;
  bumpMap?: Pick<THREE.Texture, 'image' | 'generateMipmaps'> | null;
  roughnessMap?: Pick<THREE.Texture, 'image' | 'generateMipmaps'> | null;
}): number {
  return (
    estimateTextureBytesFromTexture(bundle.map) +
    estimateTextureBytesFromTexture(bundle.bumpMap) +
    estimateTextureBytesFromTexture(bundle.roughnessMap)
  );
}

export interface PhoneTextureBudgetEntry {
  bodyId: string;
  isHighRes: boolean;
  bytes: number;
  lastFocusedAt: number;
  /** Estimated bytes of the lightweight base bundle that replaces this entry when evicted. */
  baseBytes?: number;
}

export interface PhoneTextureBudgetPlan {
  evictHighResIds: string[];
  keptHighResId: string | null;
  estimatedTotalBytes: number;
  estimatedTotalMb: number;
  budgetMb: number;
  withinBudget: boolean;
}

/**
 * Pure phone texture budget planner:
 * - Keeps at most ONE body's high-resolution bundle (the currently focused body).
 * - Schedules every other high-resolution bundle for disposal and downgrade to base maps.
 * - Counts mipmapped bytes plus any extra GPU textures (sky, sun, clouds, night lights, procedural fallbacks)
 *   against the 192 MB phone texture budget.
 */
export function planPhoneTextureBudgetEvictions(params: {
  entries: ReadonlyArray<PhoneTextureBudgetEntry>;
  focusedBodyId: string | null;
  extraTextureBytes?: number;
  budgetBytes?: number;
}): PhoneTextureBudgetPlan {
  const budgetBytes = params.budgetBytes ?? PHONE_MAX_TEXTURE_MEMORY_BYTES;
  const extraBytes = Math.max(0, params.extraTextureBytes ?? 0);
  const focusedId = params.focusedBodyId;

  const evictHighResIds: string[] = [];
  let keptHighResId: string | null = null;
  let totalBytes = extraBytes;

  // Keep at most one high-res bundle: the focused body itself (if high-res).
  for (const entry of params.entries) {
    if (entry.isHighRes) {
      if (focusedId && entry.bodyId === focusedId && keptHighResId === null) {
        keptHighResId = entry.bodyId;
        totalBytes += Math.max(0, entry.bytes);
      } else {
        evictHighResIds.push(entry.bodyId);
        totalBytes += Math.max(0, entry.baseBytes ?? 0);
      }
    } else {
      totalBytes += Math.max(0, entry.bytes);
    }
  }

  // If even the focused high-res bundle pushes total memory over budget, evict it too.
  if (totalBytes > budgetBytes && keptHighResId !== null) {
    const kept = params.entries.find((e) => e.bodyId === keptHighResId);
    if (kept) {
      totalBytes -= Math.max(0, kept.bytes);
      totalBytes += Math.max(0, kept.baseBytes ?? 0);
      evictHighResIds.push(keptHighResId);
      keptHighResId = null;
    }
  }

  const estimatedTotalMb = Math.round((totalBytes / (1024 * 1024)) * 10) / 10;
  const budgetMb = Math.round((budgetBytes / (1024 * 1024)) * 10) / 10;

  return {
    evictHighResIds,
    keptHighResId,
    estimatedTotalBytes: totalBytes,
    estimatedTotalMb,
    budgetMb,
    withinBudget: totalBytes <= budgetBytes,
  };
}

/** Formats the compact `?fitdebug=1` memory diagnostic line. */
export function formatFitDebugMemoryLine(params: {
  textures: number;
  geometries: number;
  estimatedTextureBytes: number;
}): string {
  const estMb = Math.round(Math.max(0, params.estimatedTextureBytes) / (1024 * 1024));
  return `mem: textures ${params.textures}, geom ${params.geometries}, est ${estMb} MB`;
}
