import { useEffect, useState } from 'react';
import { isPhoneLandscapeViewport, isPhoneViewport } from '../data/phoneLayout';

export interface PhoneViewportState {
  isPhone: boolean;
  isPhoneLandscape: boolean;
}

function readPhoneViewportState(): PhoneViewportState {
  if (typeof window === 'undefined') {
    return { isPhone: false, isPhoneLandscape: false };
  }
  return {
    isPhone: isPhoneViewport(window.innerWidth, window.innerHeight),
    isPhoneLandscape: isPhoneLandscapeViewport(window.innerWidth, window.innerHeight),
  };
}

/**
 * React hook backed by the single `isPhoneViewport(w, h)` rule (short side < 500 px).
 * Updates on both `resize` and `orientationchange` so landscape phones switch cleanly.
 */
export function useIsPhoneViewport(): PhoneViewportState {
  const [state, setState] = useState<PhoneViewportState>(readPhoneViewportState);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      const next = readPhoneViewportState();
      setState((prev) =>
        prev.isPhone === next.isPhone && prev.isPhoneLandscape === next.isPhoneLandscape
          ? prev
          : next
      );
    };
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);

  return state;
}
