/**
 * Memory limits for the iOS app. A web view that grows past the iPhone's limit is killed by iOS
 * ("WebProcessProxy::processDidTerminate ... reason=Crash"), so the app loads smaller maps,
 * smaller shadow maps and releases the GPU copy of maps it is no longer looking at.
 * Nothing here changes the website: every function takes the app flag from its caller.
 */

/** The 5400 px Blue Marble decodes to 58 MB (about 78 MB with mipmaps), too much for a phone. */
export const EARTH_BLUE_MARBLE_2048_URL = '/nasa/maps/earth-blue-marble-2048.jpg';

/** Widest map the app uploads to the GPU. */
export const APP_MAX_TEXTURE_PX = 2048;

/** Widest texture inside a spacecraft or NASA 3D GLB on the iPhone (a 2048 px one costs about 22 MB). */
export const APP_MAX_GLB_TEXTURE_PX = 1024;

/** Size after scaling so neither side is over maxPx; the aspect ratio is kept. */
export function cappedTextureSize(
  widthPx: number,
  heightPx: number,
  maxPx: number
): { width: number; height: number } {
  const longest = Math.max(widthPx, heightPx);
  if (!(longest > maxPx) || !(widthPx > 0) || !(heightPx > 0)) {
    return { width: widthPx, height: heightPx };
  }
  const k = maxPx / longest;
  return { width: Math.max(1, Math.round(widthPx * k)), height: Math.max(1, Math.round(heightPx * k)) };
}

/** Pause between two body photos after a crash reload, so each upload finishes before the next decode. */
export const SERIAL_PHOTO_GAP_MS = 250;

/** Index in the queue of the next photo: the focused body first, otherwise the oldest. -1 when empty. */
export function pickNextPhotoLoad(queue: readonly string[], priorityBodyId: string | null): number {
  if (queue.length === 0) return -1;
  if (priorityBodyId) {
    const at = queue.indexOf(priorityBodyId);
    if (at >= 0) return at;
  }
  return 0;
}

/** A craft model smaller than this on screen, or outside the view, counts as off screen. */
export const APP_MODEL_MIN_ON_SCREEN_PX = 8;

export function resolveEarthBlueMarbleUrl(fullUrl: string, native: boolean): string {
  return native ? EARTH_BLUE_MARBLE_2048_URL : fullUrl;
}

export interface ShadowSettings {
  /** three.js removed PCFSoftShadowMap; the app asks for PCFShadowMap directly. */
  soft: boolean;
  directionalMapPx: number;
  pointMapPx: number;
}

/** The point light shadow is a cube map (6 faces), so it gets the smallest size. */
export function shadowSettings(appPhone: boolean): ShadowSettings {
  return appPhone
    ? { soft: false, directionalMapPx: 1024, pointMapPx: 512 }
    : { soft: true, directionalMapPx: 1024, pointMapPx: 1024 };
}

/** Bytes of GPU memory for an RGBA8 map with a full mip chain. */
export function estimateTextureMb(widthPx: number, heightPx: number): number {
  return Math.round(((widthPx * heightPx * 4 * 4) / 3 / (1024 * 1024)) * 10) / 10;
}

/**
 * How many recently focused bodies keep their maps on the GPU. A released map is uploaded again (map,
 * bump and roughness, about 33 MB per body with mip levels) the next frame its mesh is drawn, and the
 * planets stay in view while another one is focused. Releasing all of them at every tap made each tap
 * re-upload every body visited so far in one frame; only bodies visited longer ago are released.
 */
export const RECENT_BODIES_ON_GPU = 3;

/** Bodies whose maps stay on the GPU: the focused body, its host planet and the most recent ones. */
export function bodiesToKeepOnGpu(
  focusedBodyId: string | null,
  hostBodyId: string | null,
  recentBodyIds: readonly string[] = []
): Set<string> {
  const keep = new Set<string>();
  if (focusedBodyId) keep.add(focusedBodyId);
  if (hostBodyId) keep.add(hostBodyId);
  for (const id of recentBodyIds.slice(0, RECENT_BODIES_ON_GPU)) keep.add(id);
  return keep;
}

/** Most recent first, no duplicates, at most RECENT_BODIES_ON_GPU long. */
export function pushRecentBody(recent: readonly string[], bodyId: string): string[] {
  return [bodyId, ...recent.filter((id) => id !== bodyId)].slice(0, RECENT_BODIES_ON_GPU);
}
