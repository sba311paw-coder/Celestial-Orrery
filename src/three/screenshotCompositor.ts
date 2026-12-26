/**
 * Composites the live Three.js WebGL canvas together with all currently visible
 * projected 2D DOM celestial labels (planets, moons, Voyager probes, Lagrange points,
 * constellations, stars, Milky Way landmarks, black holes, and neighboring galaxies)
 * into a single crisp high-DPI PNG data URL.
 */

export interface CompositeScreenshotOptions {
  /** Include DOM labels that are currently visible on screen (default true) */
  includeLabels?: boolean;
  /** Optional subtle bottom-left observatory caption (e.g. system name & epoch) */
  caption?: string;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function isTransparentCssColor(color: string | null | undefined): boolean {
  if (!color) return true;
  const trimmed = color.trim().toLowerCase();
  if (trimmed === 'transparent' || trimmed === 'none') return true;
  const rgbaMatch = /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/.exec(trimmed);
  if (rgbaMatch && parseFloat(rgbaMatch[1]) <= 0.01) return true;
  return false;
}

function parseEffectiveLabelOpacity(el: HTMLElement, computed: CSSStyleDeclaration): number {
  const inlineOp = el.style.opacity;
  if (inlineOp !== '' && inlineOp !== undefined) {
    const parsed = parseFloat(inlineOp);
    if (Number.isFinite(parsed)) return Math.max(0, Math.min(1, parsed));
  }
  const compOp = parseFloat(computed.opacity || '1');
  return Number.isFinite(compOp) ? Math.max(0, Math.min(1, compOp)) : 1;
}

/**
 * A leader line is a rotated 1 px span, so its bounding box says nothing about its shape.
 * Draw it from the start, length and angle the declutter pass gave it.
 */
function paintLeaderLine(
  ctx: CanvasRenderingContext2D,
  line: HTMLElement,
  style: CSSStyleDeclaration,
  label: HTMLElement,
  mountRect: DOMRect,
  scaleX: number,
  scaleY: number
): void {
  const rotate = /rotate\((-?[\d.]+)deg\)/.exec(line.style.transform);
  const length = parseFloat(line.style.width);
  if (!rotate || !(length > 0)) return;
  const labelRect = label.getBoundingClientRect();
  const labelStyle = window.getComputedStyle(label);
  const thickness = parseFloat(style.height) || 1;
  // Positioned inside the label's border; it turns about the middle of its left end.
  const x = labelRect.left - mountRect.left + (parseFloat(labelStyle.borderLeftWidth) || 0) + (parseFloat(line.style.left) || 0);
  const y =
    labelRect.top - mountRect.top + (parseFloat(labelStyle.borderTopWidth) || 0) + (parseFloat(line.style.top) || 0) + thickness / 2;
  const angle = (parseFloat(rotate[1]) * Math.PI) / 180;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x * scaleX, y * scaleY);
  ctx.lineTo((x + Math.cos(angle) * length) * scaleX, (y + Math.sin(angle) * length) * scaleY);
  ctx.lineWidth = thickness * (scaleX + scaleY) * 0.5;
  ctx.strokeStyle = style.backgroundColor;
  ctx.stroke();
  ctx.restore();
}

/**
 * Recursively renders visual children (color swatch dots, rings, text spans) of a
 * projected DOM label onto the 2D canvas at their exact computed screen coordinates.
 */
function paintLabelChildren(
  ctx: CanvasRenderingContext2D,
  parent: HTMLElement,
  mountRect: DOMRect,
  scaleX: number,
  scaleY: number
): void {
  const avgScale = (scaleX + scaleY) * 0.5;
  const childNodes = Array.from(parent.childNodes);

  for (const node of childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      const style = window.getComputedStyle(parent);
      const fontSizePx = Math.max(8, (parseFloat(style.fontSize) || 11) * avgScale);
      const fontWeight = style.fontWeight || '500';
      const fontFamily = style.fontFamily || 'sans-serif';

      ctx.save();
      ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
      ctx.fillStyle = style.color || '#e2e8f0';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.shadowColor = 'rgba(2, 4, 9, 0.92)';
      ctx.shadowBlur = 3 * avgScale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 1 * avgScale;
      const drawX = (rect.left - mountRect.left) * scaleX;
      const drawY = (rect.top - mountRect.top + rect.height * 0.52) * scaleY;
      ctx.fillText(text, drawX, drawY);
      ctx.restore();
      continue;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const childEl = node as HTMLElement;
    const style = window.getComputedStyle(childEl);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const childOp = parseFloat(style.opacity || '1');
    if (Number.isFinite(childOp) && childOp <= 0.02) continue;

    if (childEl.hasAttribute('data-leader-line')) {
      paintLeaderLine(ctx, childEl, style, parent, mountRect, scaleX, scaleY);
      continue;
    }

    const rect = childEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;

    const hasDirectText = Array.from(childEl.childNodes).some(
      (n) => n.nodeType === Node.TEXT_NODE && Boolean(n.textContent?.trim())
    );
    const hasElementChildren = childEl.children.length > 0;

    // Color swatch dot or small black-hole ring indicator (empty span with bg or box-shadow)
    if (!hasDirectText && !hasElementChildren) {
      const bg = style.backgroundColor;
      const borderWidth = parseFloat(style.borderTopWidth) || 0;
      const borderColor = style.borderTopColor;
      const cx = (rect.left - mountRect.left + rect.width * 0.5) * scaleX;
      const cy = (rect.top - mountRect.top + rect.height * 0.5) * scaleY;
      const r = Math.max(1.5, Math.min(rect.width, rect.height) * 0.5 * avgScale);

      ctx.save();
      ctx.globalAlpha *= Number.isFinite(childOp) ? childOp : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (!isTransparentCssColor(bg)) {
        ctx.fillStyle = bg;
        ctx.fill();
      }
      if (borderWidth > 0 && !isTransparentCssColor(borderColor)) {
        ctx.lineWidth = Math.max(1, borderWidth * avgScale);
        ctx.strokeStyle = borderColor;
        ctx.stroke();
      } else if (style.boxShadow && style.boxShadow !== 'none') {
        // Parse ring highlight color from box-shadow (e.g., black hole marker rings)
        const rgbMatch = /rgba?\([^)]+\)/.exec(style.boxShadow);
        if (rgbMatch) {
          ctx.lineWidth = Math.max(1.2, 1.5 * avgScale);
          ctx.strokeStyle = rgbMatch[0];
          ctx.stroke();
        }
      }
      ctx.restore();
      continue;
    }

    // Nested badge or text span
    ctx.save();
    ctx.globalAlpha *= Number.isFinite(childOp) ? childOp : 1;

    const childBg = style.backgroundColor;
    const childBorderW = parseFloat(style.borderTopWidth) || 0;
    const childBorderColor = style.borderTopColor;
    if (
      !isTransparentCssColor(childBg) ||
      (childBorderW > 0 && !isTransparentCssColor(childBorderColor))
    ) {
      const rx = (rect.left - mountRect.left) * scaleX;
      const ry = (rect.top - mountRect.top) * scaleY;
      const rw = rect.width * scaleX;
      const rh = rect.height * scaleY;
      const br = (parseFloat(style.borderRadius) || 3) * avgScale;
      drawRoundedRectPath(ctx, rx, ry, rw, rh, br);
      if (!isTransparentCssColor(childBg)) {
        ctx.fillStyle = childBg;
        ctx.fill();
      }
      if (childBorderW > 0 && !isTransparentCssColor(childBorderColor)) {
        ctx.lineWidth = Math.max(0.75, childBorderW * avgScale);
        ctx.strokeStyle = childBorderColor;
        ctx.stroke();
      }
    }

    paintLabelChildren(ctx, childEl, mountRect, scaleX, scaleY);
    ctx.restore();
  }
}

/**
 * Composites the WebGL frame and all visible projected DOM labels onto a single PNG data URL.
 */
export function compositeWebGlAndLabelsToDataUrl(
  webglCanvas: HTMLCanvasElement,
  labelsContainer: HTMLElement | null,
  options: CompositeScreenshotOptions = {}
): string {
  const includeLabels = options.includeLabels !== false;
  const width = webglCanvas.width;
  const height = webglCanvas.height;

  if (!includeLabels && !options.caption) {
    return webglCanvas.toDataURL('image/png');
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    return webglCanvas.toDataURL('image/png');
  }

  // 1. Copy the rendered WebGL frame verbatim at native pixel resolution
  ctx.drawImage(webglCanvas, 0, 0, width, height);

  const mountRect = webglCanvas.getBoundingClientRect();
  const scaleX = mountRect.width > 0 ? width / mountRect.width : 1;
  const scaleY = mountRect.height > 0 ? height / mountRect.height : 1;
  const avgScale = (scaleX + scaleY) * 0.5;

  // 2. Paint all visible projected celestial labels from the overlay layer
  // The whole layer is hidden with the HUD (zen mode) or behind a close-up; then no name is on screen.
  const layerStyle = includeLabels && labelsContainer ? window.getComputedStyle(labelsContainer) : null;
  const layerOnScreen =
    layerStyle !== null && layerStyle.visibility !== 'hidden' && parseFloat(layerStyle.opacity || '1') > 0.04;

  if (layerOnScreen && labelsContainer && mountRect.width > 0 && mountRect.height > 0) {
    const labelNodes = Array.from(labelsContainer.children) as HTMLElement[];
    for (const el of labelNodes) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      const opacity = parseEffectiveLabelOpacity(el, style);
      if (opacity <= 0.04) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;

      // Skip labels projected outside the canvas bounds
      if (
        rect.right < mountRect.left ||
        rect.left > mountRect.right ||
        rect.bottom < mountRect.top ||
        rect.top > mountRect.bottom
      ) {
        continue;
      }

      const x = (rect.left - mountRect.left) * scaleX;
      const y = (rect.top - mountRect.top) * scaleY;
      const w = rect.width * scaleX;
      const h = rect.height * scaleY;
      const borderRadius = (parseFloat(style.borderRadius) || 4) * avgScale;
      const bgColor = style.backgroundColor;
      const borderWidth = parseFloat(style.borderTopWidth) || 0;
      const borderColor = style.borderTopColor;

      ctx.save();
      ctx.globalAlpha = opacity;

      // Label background pill / box
      if (
        !isTransparentCssColor(bgColor) ||
        (borderWidth > 0 && !isTransparentCssColor(borderColor))
      ) {
        drawRoundedRectPath(ctx, x, y, w, h, borderRadius);
        if (!isTransparentCssColor(bgColor)) {
          ctx.fillStyle = bgColor;
          ctx.fill();
        }
        if (borderWidth > 0 && !isTransparentCssColor(borderColor)) {
          ctx.lineWidth = Math.max(0.85, borderWidth * avgScale);
          ctx.strokeStyle = borderColor;
          ctx.stroke();
        }
      }

      // Label swatch dots & crisp text spans
      paintLabelChildren(ctx, el, mountRect, scaleX, scaleY);
      ctx.restore();
    }
  }

  // 3. Optional subtle observatory caption watermark in bottom-left corner
  if (options.caption) {
    const padX = 14 * avgScale;
    const padY = 12 * avgScale;
    const fontSize = Math.max(10, 11 * avgScale);
    ctx.save();
    ctx.font = `500 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    const metrics = ctx.measureText(options.caption);
    const boxW = metrics.width + 18 * avgScale;
    const boxH = fontSize + 10 * avgScale;
    const bx = padX;
    const by = height - padY - boxH;
    drawRoundedRectPath(ctx, bx, by, boxW, boxH, 5 * avgScale);
    ctx.fillStyle = 'rgba(7, 11, 20, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = Math.max(1, avgScale);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.caption, bx + 9 * avgScale, by + boxH * 0.52);
    ctx.restore();
  }

  return outCanvas.toDataURL('image/png');
}
