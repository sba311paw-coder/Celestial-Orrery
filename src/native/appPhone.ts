import { isNativeApp } from './viewEvent';

/** iPhones are at most 440 points on their short side; the smallest iPad is 744. */
const PHONE_MAX_SHORT_SIDE_PT = 500;

/**
 * True in the iOS app on an iPhone. Used for native limits (memory caps, no VR), not for layout.
 * The screen, not the window, so rotation and iPad split view do not change the answer.
 */
export function isAppPhone(): boolean {
  if (typeof window === 'undefined' || !window.location || !window.screen) return false;
  if (!isNativeApp()) return false;
  return Math.min(window.screen.width, window.screen.height) < PHONE_MAX_SHORT_SIDE_PT;
}
