import { isPhoneViewport } from './phoneLayout';

export const GLASS_MODES = ['clear', 'tinted', 'solid'] as const;

export type GlassMode = (typeof GLASS_MODES)[number];

export const DEFAULT_GLASS_MODE: GlassMode = 'tinted';

export const GLASS_STORAGE_KEY = 'celestial-orrery-glass-mode-v1';

export const PHONE_MAX_GLASS_BLUR_PX = 8;

export interface GlassModeConfig {
  id: GlassMode;
  label: string;
  description: string;
  /** Translucent panel surface opacity (`--glass-alpha`) */
  alpha: number;
  /** Backdrop blur on iPad & desktop in px (`--glass-blur`) */
  blurPx: number;
  /** Maximum backdrop blur on phones in px (always <= 8 px to protect frame rate) */
  phoneMaxBlurPx: number;
  /** Slightly darker scrim alpha directly behind text so Clear still meets 4.5:1 over white sky */
  textBackdropAlpha: number;
}

export const GLASS_MODE_CONFIG: Readonly<Record<GlassMode, GlassModeConfig>> = {
  clear: {
    id: 'clear',
    label: 'Clear',
    description: 'Lighter glass that shows more stars, with a darker backing behind text',
    alpha: 0.72,
    blurPx: 10,
    phoneMaxBlurPx: 6,
    textBackdropAlpha: 0.86,
  },
  tinted: {
    id: 'tinted',
    label: 'Tinted',
    description: 'Balanced dark glass with soft blur and crisp readability',
    alpha: 0.9,
    blurPx: 14,
    phoneMaxBlurPx: 8,
    textBackdropAlpha: 0.92,
  },
  solid: {
    id: 'solid',
    label: 'Solid',
    description: 'Nearly opaque panels with no blur for maximum contrast',
    alpha: 0.98,
    blurPx: 0,
    phoneMaxBlurPx: 0,
    textBackdropAlpha: 0.98,
  },
};

export function isGlassMode(value: unknown): value is GlassMode {
  return value === 'clear' || value === 'tinted' || value === 'solid';
}

export function getEffectiveGlassBlurPx(mode: GlassMode, isPhone = false): number {
  const cfg = GLASS_MODE_CONFIG[mode];
  return isPhone ? Math.min(cfg.phoneMaxBlurPx, PHONE_MAX_GLASS_BLUR_PX) : cfg.blurPx;
}

export function getGlassModeConfig(
  mode: GlassMode,
  options?: { isPhone?: boolean }
): Omit<GlassModeConfig, 'blurPx'> & { blurPx: number } {
  const cfg = GLASS_MODE_CONFIG[mode];
  return {
    ...cfg,
    blurPx: getEffectiveGlassBlurPx(mode, Boolean(options?.isPhone)),
  };
}

/**
 * Resolves the starting Glass mode:
 * 1. Returns `'solid'` whenever `(prefers-reduced-transparency: reduce)` matches.
 * 2. Otherwise returns the saved per-device choice from `localStorage` if valid.
 * 3. Otherwise falls back to `DEFAULT_GLASS_MODE` (`'tinted'`).
 */
export function getInitialGlassMode(options?: {
  storage?: Pick<Storage, 'getItem'> | null;
  matchMedia?: ((query: string) => { matches: boolean }) | null;
}): GlassMode {
  const mm =
    options?.matchMedia !== undefined
      ? options.matchMedia
      : typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia.bind(window)
        : null;

  if (mm) {
    try {
      if (mm('(prefers-reduced-transparency: reduce)').matches) {
        return 'solid';
      }
    } catch {
      // Ignore matchMedia errors
    }
  }

  const target =
    options?.storage !== undefined
      ? options.storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;

  if (target) {
    try {
      const raw = target.getItem(GLASS_STORAGE_KEY);
      if (isGlassMode(raw)) {
        return raw;
      }
    } catch {
      // Ignore storage access errors
    }
  }

  return DEFAULT_GLASS_MODE;
}

export function saveGlassMode(
  mode: GlassMode,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!target) return;
  try {
    target.setItem(GLASS_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota or restriction errors
  }
}

export function applyGlassModeToRoot(
  mode: GlassMode,
  options?: { root?: HTMLElement | null; isPhone?: boolean }
): void {
  const root =
    options?.root !== undefined
      ? options.root
      : typeof document !== 'undefined'
        ? document.documentElement
        : null;
  if (!root) return;

  const isPhone =
    options?.isPhone !== undefined
      ? options.isPhone
      : typeof window !== 'undefined'
        ? isPhoneViewport(window.innerWidth, window.innerHeight)
        : false;
  const cfg = getGlassModeConfig(mode, { isPhone });

  root.dataset.glassMode = mode;
  root.style.setProperty('--glass-alpha', String(cfg.alpha));
  root.style.setProperty('--glass-blur', `${cfg.blurPx}px`);
  root.style.setProperty('--glass-text-alpha', String(cfg.textBackdropAlpha));
}
