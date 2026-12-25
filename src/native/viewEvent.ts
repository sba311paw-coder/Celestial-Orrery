/**
 * What the web app and the native bridge tell each other. On the website nothing
 * listens, and the helpers below change nothing.
 */
export const PUBLIC_SITE_URL = 'https://celestial-orrery.pages.dev';

/** True inside the iOS app. Readable before the native bridge has loaded. */
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && window.location?.protocol === 'capacitor:';
}

/**
 * The address share links are built from: the current one, moved to the public
 * site in the app (same path, query and hash).
 */
export function shareBaseHref(): string {
  if (typeof window === 'undefined') return 'https://celestial-orrery.local/';
  if (!isNativeApp()) return window.location.href;
  const { pathname, search, hash } = new URL(window.location.href);
  return `${PUBLIC_SITE_URL}${pathname}${search}${hash}`;
}
export interface OrreryViewDetail {
  shareUrl: string;
  planetId: string | null;
  craftId: string | null;
}

declare global {
  interface Window {
    __orreryView?: OrreryViewDetail;
    /** Set only by the native bridge. */
    __orreryOpenVr?: () => void;
    /** Set only by the native bridge. */
    __orreryShare?: () => void;
  }
}

export function publishView(detail: OrreryViewDetail): void {
  window.__orreryView = detail;
  window.dispatchEvent(new CustomEvent('orrery:view', { detail }));
}
