/**
 * Rich Color Tooltip definitions, RGB/luminance/contrast helpers, and color-encoding
 * legend specs for Celestial-Orrery swatches, planetary bodies, lighting presets,
 * and analytical visual overlays.
 */

import { LightingEnvironmentPreset } from './lightingEnvironment';
import { OrbitColorSwatch } from './orbitAppearance';
import { StarGlowPalette } from './starGlow';
import { CelestialBodyData } from './systems';

export interface ColorTooltipLegendStop {
  hex: string;
  label: string;
  detail?: string;
}

export interface ColorTooltipSpec {
  /** Primary title shown at the top of the tooltip */
  title: string;
  /** Optional concise category/role subtitle */
  subtitle?: string;
  /** Primary solid hex swatch (used when displaying a single color) */
  hex?: string;
  /** Optional secondary hex swatch (e.g., orbit path color or dual lighting swatch) */
  secondaryHex?: string;
  secondaryLabel?: string;
  /** Optional CSS linear-gradient string for continuous scales (Doppler, Albedo, Spectral) */
  gradientCss?: string;
  /** Optional discrete multi-color legend rows */
  legendStops?: ColorTooltipLegendStop[];
  /** Concise astrophysical or visual meaning */
  description: string;
  /** Optional contrast/readability cue against deep space (#05070d) */
  contrastLabel?: string;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const HEX_6_RE = /^#?([0-9a-fA-F]{6})$/;

/**
 * Parses a 6-digit hex color string into 0–255 RGB components.
 */
export function hexToRgb(hex: string): RgbColor | null {
  const match = HEX_6_RE.exec(hex.trim());
  if (!match) return null;
  const intVal = parseInt(match[1], 16);
  return {
    r: (intVal >> 16) & 255,
    g: (intVal >> 8) & 255,
    b: intVal & 255,
  };
}

export function formatRgbString(hex: string): string | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
}

/**
 * Computes WCAG 2.1 relative luminance in [0, 1] for a hex color.
 */
export function computeRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

/**
 * Evaluates contrast ratio of a color against the deep-space canvas (#05070d).
 */
export function computeSpaceContrastRatio(hex: string): number {
  const lum = computeRelativeLuminance(hex);
  const bgLum = computeRelativeLuminance('#05070d');
  const lighter = Math.max(lum, bgLum);
  const darker = Math.min(lum, bgLum);
  return (lighter + 0.05) / (darker + 0.05);
}

export function classifySpaceContrast(hex: string): string {
  const ratio = computeSpaceContrastRatio(hex);
  if (ratio >= 7) return `High contrast (${ratio.toFixed(1)}:1 on space)`;
  if (ratio >= 4.5) return `Clear contrast (${ratio.toFixed(1)}:1 on space)`;
  return `Subtle contrast (${ratio.toFixed(1)}:1 on space)`;
}

/**
 * Builds a color tooltip spec for a single orbital palette swatch.
 */
export function buildOrbitSwatchTooltipSpec(
  swatch: OrbitColorSwatch,
  planetName: string,
  isSelected: boolean
): ColorTooltipSpec {
  return {
    title: swatch.label,
    subtitle: isSelected ? `Active orbit color · ${planetName}` : `Apply to ${planetName} orbit`,
    hex: swatch.hex.toUpperCase(),
    description: `High-contrast orbital ellipse and swept trail hue tuned for deep-space legibility.`,
    contrastLabel: classifySpaceContrast(swatch.hex),
  };
}

/**
 * Builds a color tooltip spec for a planet's current custom color picker swatch.
 */
export function buildActivePlanetOrbitColorTooltipSpec(
  planet: CelestialBodyData,
  activeHex: string,
  isCustom: boolean
): ColorTooltipSpec {
  return {
    title: `${planet.name} Orbit Color`,
    subtitle: isCustom
      ? 'Custom override'
      : planet.inHabitableZone
        ? 'Habitable Zone default'
        : 'Surface swatch default',
    hex: activeHex.toUpperCase(),
    secondaryHex: planet.swatchColor.toUpperCase(),
    secondaryLabel: 'Planet Surface',
    description: isCustom
      ? `Click to pick any custom hex color for ${planet.name}'s orbit ellipse and motion trail.`
      : planet.inHabitableZone
        ? `${planet.name} lies in the Habitable Zone, defaulting to emerald orbit highlights.`
        : `Matches ${planet.name}'s signature planetary hue. Click to customize.`,
    contrastLabel: classifySpaceContrast(activeHex),
  };
}

/**
 * Builds a color tooltip spec for a body quick-focus chip in the dock.
 */
export function buildBodyColorTooltipSpec(
  body: CelestialBodyData,
  orbitHex: string,
  starTempK?: number
): ColorTooltipSpec {
  if (body.kind === 'star') {
    const tempNote = starTempK ? `${starTempK.toLocaleString()} K` : 'Host Star';
    return {
      title: body.name,
      subtitle: `${body.spectralOrClass} · ${tempNote}`,
      hex: body.swatchColor.toUpperCase(),
      description: `Photospheric blackbody color derived from the star's effective surface temperature.`,
      contrastLabel: classifySpaceContrast(body.swatchColor),
    };
  }
  return {
    title: body.name,
    subtitle: body.inHabitableZone
      ? `${body.spectralOrClass} · Habitable Zone`
      : body.spectralOrClass,
    hex: body.swatchColor.toUpperCase(),
    secondaryHex: orbitHex.toUpperCase(),
    secondaryLabel: 'Orbit Path',
    description: body.inHabitableZone
      ? `Surface reflectance swatch paired with its active orbital path color (inside habitable zone).`
      : `Signature planetary surface swatch paired with its active orbital ellipse color.`,
  };
}

/**
 * Builds a color tooltip spec for the Star Glow spectral swatch indicator.
 */
export function buildStarGlowTooltipSpec(
  starName: string,
  starTempK: number,
  palette: StarGlowPalette
): ColorTooltipSpec {
  return {
    title: `${starName} Spectral Glow`,
    subtitle: `${palette.mkCode} · ${palette.hueLabel} · ${starTempK.toLocaleString()} K`,
    gradientCss: `linear-gradient(90deg, ${palette.coreHex} 0%, ${palette.innerGlowHex} 52%, ${palette.outerGlowHex} 100%)`,
    legendStops: [
      { hex: palette.coreHex, label: 'Photosphere Core', detail: palette.coreHex.toUpperCase() },
      { hex: palette.innerGlowHex, label: 'Inner Corona', detail: palette.innerGlowHex.toUpperCase() },
      { hex: palette.outerGlowHex, label: 'Outer Halo', detail: palette.outerGlowHex.toUpperCase() },
    ],
    description: `Blackbody corona & bloom tint physically mapped from stellar temperature.`,
  };
}

/**
 * Builds a color tooltip spec for a Lighting Environment dual-swatch preset.
 */
export function buildLightingPresetTooltipSpec(
  preset: LightingEnvironmentPreset
): ColorTooltipSpec {
  return {
    title: `${preset.label} Lighting`,
    subtitle: 'Scene illumination palette',
    hex: preset.swatchColors[0].toUpperCase(),
    secondaryHex: preset.swatchColors[1].toUpperCase(),
    secondaryLabel: 'Ambient Fill',
    description: preset.description,
  };
}

export type OverlayColorTooltipKey =
  | 'surface-true-color'
  | 'surface-false-albedo'
  | 'habitable-zone'
  | 'doppler-shift'
  | 'gravity-assist'
  | 'solar-ejecta'
  | 'ideal-circle'
  | 'resonances';

export const OVERLAY_COLOR_TOOLTIPS: Record<OverlayColorTooltipKey, ColorTooltipSpec> = {
  'surface-true-color': {
    title: 'True Surface Color',
    subtitle: 'Natural optical reflectance',
    gradientCss: 'linear-gradient(90deg, #94a3b8 0%, #3b82f6 35%, #d96b43 70%, #eab308 100%)',
    description:
      'Renders each planet in its authentic visible-light surface and atmospheric hues.',
  },
  'surface-false-albedo': {
    title: 'False Color Albedo Mapping',
    subtitle: 'Reflectivity & geological scale',
    gradientCss:
      'linear-gradient(90deg, #1e1b4b 0%, #0d9488 35%, #f59e0b 70%, #f8fafc 100%)',
    legendStops: [
      { hex: '#1e1b4b', label: 'Dark Basalt / Oceans', detail: 'Albedo < 0.15' },
      { hex: '#0d9488', label: 'Silicate Regolith', detail: 'Albedo 0.15–0.40' },
      { hex: '#f59e0b', label: 'Highland Dust / Haze', detail: 'Albedo 0.40–0.65' },
      { hex: '#f8fafc', label: 'Ice Caps & Bright Clouds', detail: 'Albedo > 0.65' },
    ],
    description:
      'Remaps planetary surface albedo into high-contrast geological reflectance bands.',
  },
  'habitable-zone': {
    title: 'Habitable Zone Color Key',
    subtitle: 'Liquid-water insolation bands',
    legendStops: [
      { hex: '#10b981', label: 'Conservative HZ', detail: 'Runaway → Max Greenhouse' },
      { hex: '#34d399', label: 'HZ Planet Orbit', detail: 'Default emerald highlight' },
      { hex: '#f59e0b', label: 'Optimistic Edge', detail: 'Recent Venus / Early Mars' },
    ],
    description:
      'Highlights stellar flux boundaries where liquid water can persist on a rocky world.',
  },
  'doppler-shift': {
    title: 'Doppler Radial-Velocity Spectrum',
    subtitle: 'Camera line-of-sight shift',
    gradientCss: 'linear-gradient(90deg, #2563eb 0%, #38bdf8 25%, #cbd5e1 50%, #fb7185 75%, #e11d48 100%)',
    legendStops: [
      { hex: '#38bdf8', label: 'Blueshift (-v_r)', detail: 'Approaching observer' },
      { hex: '#cbd5e1', label: 'Transverse (0 km/s)', detail: 'Perpendicular motion' },
      { hex: '#fb7185', label: 'Redshift (+v_r)', detail: 'Receding from observer' },
    ],
    description:
      'Compressed cyan-blue wavefronts lead approaching motion while stretched crimson wakes trail receding worlds.',
  },
  'gravity-assist': {
    title: 'Gravity Assist Trajectories',
    subtitle: 'Slingshot transfer color key',
    legendStops: [
      { hex: '#38bdf8', label: 'Approach Transfer Arc', detail: 'Inbound Hohmann leg' },
      { hex: '#f59e0b', label: 'Periapsis Flyby Node', detail: 'Peak Δv deflection' },
      { hex: '#34d399', label: 'Boosted Escape Leg', detail: 'Prograde energy gain' },
    ],
    description:
      'Color-codes hyperbolic slingshot flyby legs and energy gain vectors around massive worlds.',
  },
  'solar-ejecta': {
    title: 'Solar Ejecta & CME Plasma',
    subtitle: 'Coronal mass ejection bands',
    gradientCss: 'linear-gradient(90deg, #fef08a 0%, #f59e0b 45%, #f97316 75%, #ef4444 100%)',
    legendStops: [
      { hex: '#fef08a', label: 'Inner Flare Core', detail: 'High-energy XUV plasma' },
      { hex: '#f97316', label: 'Expanding CME Front', detail: 'Magnetized shockwave' },
      { hex: '#ef4444', label: 'Outer Solar Wind Tail', detail: 'Dispersing particles' },
    ],
    description:
      'Visualizes radial coronal mass ejection shells propagating outward from the host star.',
  },
  'ideal-circle': {
    title: 'Eccentricity Comparison Key',
    subtitle: 'Circular vs. Keplerian ellipse',
    legendStops: [
      { hex: '#fbbf24', label: 'Ideal Circle (e = 0)', detail: 'Dashed reference ring' },
      { hex: '#38bdf8', label: 'Actual Elliptical Orbit', detail: 'True Keplerian path' },
    ],
    description:
      'Overlays a dashed amber circular orbit to reveal orbital eccentricity and focal offset.',
  },
  resonances: {
    title: 'Orbital Resonance Links',
    subtitle: 'Mean-motion period ratios',
    legendStops: [
      { hex: '#38bdf8', label: '2:1 / 3:2 Resonance Arc', detail: 'Harmonic conjunction chord' },
      { hex: '#a78bfa', label: 'Laplace Multi-Body Chain', detail: 'Coupled resonance lock' },
    ],
    description:
      'Highlights integer orbital period ratios linking synchronized neighboring planets.',
  },
};
