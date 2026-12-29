import { FOLDABLE_SHORT_SIDE_MAX_PX } from '../data/phoneLayout';
import { isNativeApp } from './viewEvent';

/**
 * True in the iOS app on an iPhone, folded or unfolded. Used for native limits (memory caps, no VR), not for layout.
 * The screen, not the window, so rotation and iPad split view do not change the answer.
 */
export function isAppPhone(): boolean {
  if (typeof window === 'undefined' || !window.location || !window.screen) return false;
  if (!isNativeApp()) return false;
  return Math.min(window.screen.width, window.screen.height) <= FOLDABLE_SHORT_SIDE_MAX_PX;
}
