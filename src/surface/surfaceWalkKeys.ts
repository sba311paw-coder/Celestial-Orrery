import type { SurfaceBodyId } from './surfaceTypes';

export const SURFACE_WALK_MOVEMENT_CODES: ReadonlySet<string> = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyF',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

export function isSurfaceWalkMovementCode(code: string): boolean {
  return SURFACE_WALK_MOVEMENT_CODES.has(code);
}

/**
 * Shared guard used by global Orrery keyboard shortcut handlers:
 * while a surface walk is open, pause every global shortcut except Escape.
 */
export function isGlobalShortcutPausedDuringSurfaceWalk(
  surfaceWalkBodyId: SurfaceBodyId | string | null | undefined,
  key: string
): boolean {
  return Boolean(surfaceWalkBodyId) && key !== 'Escape';
}
