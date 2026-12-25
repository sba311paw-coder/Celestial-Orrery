export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface RgbaColor extends RgbColor {
  a: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, n));
}

function clampUnit(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/**
 * Parses a hex (`#rgb`, `#rrggbb`, `#rrggbbaa`) or CSS `rgb()`/`rgba()` colour string
 * into normalized 0-255 RGBA components.
 */
export function parseColorToRgba(input: string): RgbaColor {
  const s = input.trim().toLowerCase();

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if ([r, g, b, a].every(Number.isFinite)) {
        return { r, g, b, a: clampUnit(a) };
      }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].every(Number.isFinite)) {
        return { r, g, b, a: clampUnit(a) };
      }
    }
  }

  const rgbMatch = s.match(
    /^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)(?:\s*[,/]\s*([0-9.]+))?\s*\)$/
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    const a = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    if ([r, g, b, a].every(Number.isFinite)) {
      return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a: clampUnit(a) };
    }
  }

  throw new Error(`Unsupported colour format: "${input}"`);
}

/**
 * Composites a foreground RGBA colour over an opaque RGB backdrop.
 */
export function compositeOver(foreground: string | RgbaColor, backdrop: string | RgbColor): RgbColor {
  const fg = typeof foreground === 'string' ? parseColorToRgba(foreground) : foreground;
  const bg = typeof backdrop === 'string' ? parseColorToRgba(backdrop) : backdrop;
  const a = clampUnit(fg.a);
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  };
}

function channelToLinear(byteValue: number): number {
  const s = clampByte(byteValue) / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * Computes WCAG 2.1 relative luminance in `[0, 1]` for an opaque RGB colour.
 */
export function relativeLuminance(color: string | RgbColor): number {
  const rgb = typeof color === 'string' ? parseColorToRgba(color) : color;
  const r = channelToLinear(rgb.r);
  const g = channelToLinear(rgb.g);
  const b = channelToLinear(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes WCAG 2.1 contrast ratio (`1` to `21`) between two colours.
 * If `foreground` has alpha < 1, it is composited over `background` first.
 */
export function contrastRatio(foreground: string, background: string): number {
  const fgRgba = parseColorToRgba(foreground);
  const bgRgba = parseColorToRgba(background);
  const effectiveFg = fgRgba.a < 1 ? compositeOver(fgRgba, bgRgba) : fgRgba;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(bgRgba);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Returns the WCAG contrast ratio of `foreground` against a translucent `surface`
 * that has been composited over an arbitrary `behind` sky colour (e.g. `#ffffff`).
 */
export function contrastRatioOverSky(
  foreground: string,
  surface: string,
  behind: string
): number {
  const effectiveBg = compositeOver(surface, behind);
  const fgRgba = parseColorToRgba(foreground);
  const effectiveFg = fgRgba.a < 1 ? compositeOver(fgRgba, effectiveBg) : fgRgba;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(effectiveBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
