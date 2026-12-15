/**
 * World-Space 3D Info Card Panel for WebXR (VR & AR Passthrough)
 *
 * Renders the exact same `FormattedInfoCard` produced by `src/data/infoCardFormatter.ts`
 * onto a crisp 1024x768 CanvasTexture panel positioned ~1.22 m from the viewer, slightly
 * to the right, gently following head orientation only when the viewer turns well away.
 *
 * Legibility & ergonomics:
 * - Panel size: 0.80 m x 0.60 m in physical meters (child of `xrRig`).
 * - Minimum text size: 28 px on the 1024 px canvas (>= ~2.2 cm at 1.22 m).
 * - Interactive buttons: >= 6.4 cm tall x >= 11 cm wide, supporting trigger, pinch,
 *   and Apple Vision Pro `transient-pointer`.
 * - Canvas redraws ONLY when card content, page, hover, or click flash changes.
 */

import * as THREE from 'three';
import type { FormattedInfoCard, InfoCardActionId } from '../data/infoCardFormatter';

export type XrInfoPanelButtonId = InfoCardActionId;

export interface XrInfoPanelHit {
  buttonId: XrInfoPanelButtonId | null;
  distance: number;
  point: THREE.Vector3;
}

export interface XrInfoPanelUpdateParams {
  headPosRig: THREE.Vector3;
  headForwardRig: THREE.Vector3;
  dtSec: number;
  elapsedSec: number;
}

export type XrInfoPanelActionResult =
  | { type: 'handled-internally' }
  | { type: 'close' }
  | { type: 'go-inside'; entityKey: string }
  | { type: 'exit-inside' }
  | { type: 'prev-layer' }
  | { type: 'next-layer' }
  | { type: 'real-size'; entityKey: string }
  | { type: 'exit-real-size' }
  | { type: 'restore-speed' };

export interface BuiltXrInfoPanel {
  root: THREE.Group;
  isOpen: () => boolean;
  setCard: (card: FormattedInfoCard | null) => void;
  getEntityKey: () => string | null;
  update: (params: XrInfoPanelUpdateParams) => void;
  raycast: (worldRay: THREE.Ray) => XrInfoPanelHit | null;
  setHoveredButton: (buttonId: XrInfoPanelButtonId | null) => void;
  triggerButton: (buttonId: XrInfoPanelButtonId) => XrInfoPanelActionResult;
  dispose: () => void;
}

interface ButtonRectPx {
  id: XrInfoPanelButtonId;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  accent?: string;
  disabled?: boolean;
}

interface PageLine {
  kind: 'section' | 'fact' | 'text' | 'bullet' | 'status' | 'source' | 'spacer';
  text: string;
  label?: string;
}

const CANVAS_W = 1024;
const CANVAS_H = 768;
// Physical dimensions in meters (1 px = 0.78125 mm; 88 px button = 6.875 cm >= 6 cm)
const PANEL_W_M = 0.80;
const PANEL_H_M = 0.60;
const PANEL_DIST_M = 1.22;
const PANEL_SIDE_OFFSET_M = 0.34;
const PANEL_EYE_DROP_M = -0.05;

const _tmpRaycaster = new THREE.Raycaster();
const _tmpHits: THREE.Intersection[] = [];
const _tmpRight = new THREE.Vector3();
const _tmpFlatFwd = new THREE.Vector3();
const _tmpTargetPos = new THREE.Vector3();
const _tmpUp = new THREE.Vector3(0, 1, 0);
const _tmpToPanel = new THREE.Vector3();

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function statusBadgeColors(tone?: FormattedInfoCard['statusTone']): {
  bg: string;
  border: string;
  text: string;
} {
  if (tone === 'green') {
    return {
      bg: 'rgba(16, 185, 129, 0.22)',
      border: 'rgba(52, 211, 153, 0.72)',
      text: '#6ee7b7',
    };
  }
  if (tone === 'grey') {
    return {
      bg: 'rgba(148, 163, 184, 0.22)',
      border: 'rgba(148, 163, 184, 0.62)',
      text: '#cbd5e1',
    };
  }
  return {
    bg: 'rgba(245, 158, 11, 0.22)',
    border: 'rgba(251, 191, 36, 0.72)',
    text: '#fde68a',
  };
}

/**
 * Builds paginated lines for a FormattedInfoCard at >= 28 px typography on a 1024 px canvas.
 */
function paginateCardContent(
  ctx: CanvasRenderingContext2D,
  card: FormattedInfoCard
): PageLine[][] {
  const allLines: PageLine[] = [];
  const textMaxW = CANVAS_W - 84;
  const bulletMaxW = CANVAS_W - 110;

  if (card.summary) {
    ctx.font = '500 30px system-ui, -apple-system, sans-serif';
    for (const line of wrapTextLines(ctx, card.summary, textMaxW)) {
      allLines.push({ kind: 'text', text: line });
    }
  }

  if (card.statusText) {
    allLines.push({ kind: 'spacer', text: '' });
    allLines.push({
      kind: 'status',
      label: card.statusLabel ?? 'Status',
      text: card.statusText,
    });
  }

  if (card.facts.length > 0) {
    allLines.push({ kind: 'spacer', text: '' });
    ctx.font = '500 28px system-ui, -apple-system, sans-serif';
    for (const fact of card.facts) {
      const prefix = `${fact.label}: `;
      const prefixW = ctx.measureText(prefix).width;
      const wrapped = wrapTextLines(ctx, fact.value, Math.max(260, textMaxW - prefixW));
      wrapped.forEach((wLine, idx) => {
        allLines.push({
          kind: 'fact',
          label: idx === 0 ? fact.label : '',
          text: wLine,
        });
      });
    }
  }

  for (const section of card.sections) {
    allLines.push({ kind: 'spacer', text: '' });
    allLines.push({ kind: 'section', text: section.heading });
    ctx.font = '500 28px system-ui, -apple-system, sans-serif';
    for (const item of section.items) {
      const wrapped = wrapTextLines(ctx, item, bulletMaxW);
      wrapped.forEach((wLine, idx) => {
        allLines.push({
          kind: 'bullet',
          label: idx === 0 ? '•' : '',
          text: wLine,
        });
      });
    }
  }

  if (card.footerCredit) {
    allLines.push({ kind: 'spacer', text: '' });
    ctx.font = '500 28px system-ui, -apple-system, sans-serif';
    for (const line of wrapTextLines(ctx, card.footerCredit, textMaxW)) {
      allLines.push({ kind: 'source', text: line });
    }
  }
  if (card.sources && card.sources.length > 0) {
    ctx.font = '500 28px system-ui, -apple-system, sans-serif';
    for (const line of wrapTextLines(
      ctx,
      `Sources: ${card.sources.join(' · ')}`,
      textMaxW
    )) {
      allLines.push({ kind: 'source', text: line });
    }
  }

  const MAX_BODY_H = 468;
  const pages: PageLine[][] = [];
  let curPage: PageLine[] = [];
  let curH = 0;

  const lineHeightFor = (line: PageLine): number => {
    switch (line.kind) {
      case 'spacer':
        return 14;
      case 'section':
        return 40;
      case 'status':
        return 52;
      case 'fact':
      case 'bullet':
      case 'source':
        return 38;
      case 'text':
      default:
        return 40;
    }
  };

  for (const line of allLines) {
    if (curPage.length === 0 && line.kind === 'spacer') continue;
    const lh = lineHeightFor(line);
    if (curPage.length > 0 && curH + lh > MAX_BODY_H) {
      pages.push(curPage);
      curPage = [];
      curH = 0;
      if (line.kind === 'spacer') continue;
    }
    curPage.push(line);
    curH += lh;
  }

  if (curPage.length > 0 || pages.length === 0) {
    pages.push(curPage);
  }

  return pages;
}

export function buildXrInfoPanel(): BuiltXrInfoPanel {
  const root = new THREE.Group();
  root.name = 'xr-info-panel';
  root.visible = false;

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const panelGeo = new THREE.PlaneGeometry(PANEL_W_M, PANEL_H_M);
  const panelMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const panelMesh = new THREE.Mesh(panelGeo, panelMat);
  panelMesh.name = 'xr-info-panel-surface';
  panelMesh.renderOrder = 216;
  root.add(panelMesh);

  const hitGeo = new THREE.PlaneGeometry(1, 1);
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.0,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const buttonHitMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 7; i += 1) {
    const m = new THREE.Mesh(hitGeo, hitMat);
    m.visible = false;
    m.position.z = 0.004;
    m.renderOrder = 218;
    root.add(m);
    buttonHitMeshes.push(m);
  }

  let currentCard: FormattedInfoCard | null = null;
  let pages: PageLine[][] = [[]];
  let pageIndex = 0;
  let activeButtons: ButtonRectPx[] = [];
  let hoveredButtonId: XrInfoPanelButtonId | null = null;
  let flashButtonId: XrInfoPanelButtonId | null = null;
  let flashRemainingSec = 0;
  let lastRenderKey = '';
  let hasAnchored = false;

  function computeButtons(card: FormattedInfoCard): ButtonRectPx[] {
    const btns: ButtonRectPx[] = [];

    // Top-right Close button: 148x84 px = 11.5 cm x 6.5 cm (>= 6 cm)
    btns.push({
      id: 'close',
      label: 'Close',
      x: CANVAS_W - 180,
      y: 26,
      w: 148,
      h: 84,
      accent: '#94a3b8',
    });

    const bottomY = CANVAS_H - 116;
    const btnH = 88; // 88 px = 6.875 cm (>= 6 cm)
    let cursorX = 36;

    const hasAction = (id: InfoCardActionId) => card.actions.find((a) => a.id === id);

    if (card.category === 'interior-layer') {
      const prevL = hasAction('prev-layer');
      const nextL = hasAction('next-layer');
      btns.push({
        id: 'prev-layer',
        label: 'Shallower',
        x: cursorX,
        y: bottomY,
        w: 204,
        h: btnH,
        accent: '#38bdf8',
        disabled: !prevL,
      });
      cursorX += 218;
      btns.push({
        id: 'next-layer',
        label: 'Deeper',
        x: cursorX,
        y: bottomY,
        w: 196,
        h: btnH,
        accent: '#f59e0b',
        disabled: !nextL,
      });
      btns.push({
        id: 'exit-inside',
        label: 'Exit inside',
        x: CANVAS_W - 252,
        y: bottomY,
        w: 216,
        h: btnH,
        accent: '#fb7185',
      });
      return btns;
    }

    if (pages.length > 1) {
      btns.push({
        id: 'prev-page',
        label: 'Prev',
        x: cursorX,
        y: bottomY,
        w: 152,
        h: btnH,
        disabled: pageIndex <= 0,
      });
      cursorX += 166;
      btns.push({
        id: 'next-page',
        label: 'Next',
        x: cursorX,
        y: bottomY,
        w: 152,
        h: btnH,
        disabled: pageIndex >= pages.length - 1,
      });
    }

    const goInside = hasAction('go-inside');
    const realSize = hasAction('real-size');
    const exitRealSize = hasAction('exit-real-size');
    const restoreSpeed = hasAction('restore-speed');

    if (goInside) {
      btns.push({
        id: 'go-inside',
        label: goInside.label,
        x: CANVAS_W - 276,
        y: bottomY,
        w: 240,
        h: btnH,
        accent: goInside.accentHex ?? '#f59e0b',
      });
    } else if (exitRealSize) {
      btns.push({
        id: 'exit-real-size',
        label: exitRealSize.label,
        x: CANVAS_W - 296,
        y: bottomY,
        w: 260,
        h: btnH,
        accent: exitRealSize.accentHex ?? '#10b981',
      });
    } else if (realSize) {
      const realSizeW = restoreSpeed ? 210 : 240;
      const realSizeX = CANVAS_W - 36 - realSizeW;
      if (restoreSpeed) {
        btns.push({
          id: 'restore-speed',
          label: restoreSpeed.label,
          x: realSizeX - 246,
          y: bottomY,
          w: 232,
          h: btnH,
          accent: restoreSpeed.accentHex ?? '#22d3ee',
        });
      }
      btns.push({
        id: 'real-size',
        label: realSize.label,
        x: realSizeX,
        y: bottomY,
        w: realSizeW,
        h: btnH,
        accent: realSize.accentHex ?? '#38bdf8',
      });
    } else if (restoreSpeed) {
      btns.push({
        id: 'restore-speed',
        label: restoreSpeed.label,
        x: CANVAS_W - 276,
        y: bottomY,
        w: 240,
        h: btnH,
        accent: restoreSpeed.accentHex ?? '#22d3ee',
      });
    }

    return btns;
  }

  function syncHitMeshes(buttons: ButtonRectPx[]) {
    for (let i = 0; i < buttonHitMeshes.length; i += 1) {
      const m = buttonHitMeshes[i];
      const b = buttons[i];
      if (!b || b.disabled) {
        m.visible = false;
        m.userData.xrInfoButtonId = null;
        continue;
      }
      const wM = (b.w / CANVAS_W) * PANEL_W_M;
      const hM = (b.h / CANVAS_H) * PANEL_H_M;
      const cxM = ((b.x + b.w * 0.5) / CANVAS_W - 0.5) * PANEL_W_M;
      const cyM = (0.5 - (b.y + b.h * 0.5) / CANVAS_H) * PANEL_H_M;
      m.position.set(cxM, cyM, 0.004);
      m.scale.set(wM, hM, 1);
      m.visible = true;
      m.userData.xrInfoButtonId = b.id;
    }
  }

  function redrawIfNeeded(force = false) {
    if (!currentCard) return;
    const actionKey = currentCard.actions.map((a) => a.id).join(',');
    const renderKey = [
      currentCard.entityKey,
      currentCard.title,
      currentCard.subtitle,
      actionKey,
      pageIndex,
      hoveredButtonId ?? '',
      flashButtonId ?? '',
    ].join('|');

    if (!force && renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    const card = currentCard;
    const accent = card.accentHex || '#38bdf8';
    activeButtons = computeButtons(card);
    syncHitMeshes(activeButtons);

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // High-contrast dark translucent slate backdrop (readable in both VR & bright AR)
    drawRoundedRect(ctx, 8, 8, CANVAS_W - 16, CANVAS_H - 16, 28);
    ctx.fillStyle = 'rgba(7, 13, 25, 0.93)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
    ctx.stroke();

    // Top accent bar
    drawRoundedRect(ctx, 36, 26, 12, 86, 6);
    ctx.fillStyle = accent;
    ctx.fill();

    // Title (>= 40 px) & subtitle (>= 28 px)
    const headerMaxW = CANVAS_W - 260;
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 40px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    let titleText = card.title;
    while (titleText.length > 6 && ctx.measureText(titleText).width > headerMaxW) {
      titleText = `${titleText.slice(0, -2)}…`;
    }
    ctx.fillText(titleText, 64, 24);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 28px system-ui, -apple-system, sans-serif';
    let subText = card.subtitle;
    while (subText.length > 6 && ctx.measureText(subText).width > headerMaxW) {
      subText = `${subText.slice(0, -2)}…`;
    }
    ctx.fillText(subText, 64, 76);

    // Header divider
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(36, 128);
    ctx.lineTo(CANVAS_W - 36, 128);
    ctx.stroke();

    // Render current page lines (strictly >= 28 px text)
    const lines = pages[Math.min(pageIndex, pages.length - 1)] ?? [];
    let y = 148;
    for (const line of lines) {
      if (line.kind === 'spacer') {
        y += 14;
        continue;
      }
      if (line.kind === 'section') {
        ctx.fillStyle = accent;
        ctx.font = '700 28px system-ui, -apple-system, sans-serif';
        ctx.fillText(line.text.toUpperCase(), 42, y);
        y += 40;
        continue;
      }
      if (line.kind === 'status') {
        const colors = statusBadgeColors(card.statusTone);
        drawRoundedRect(ctx, 42, y, CANVAS_W - 84, 46, 12);
        ctx.fillStyle = colors.bg;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = colors.border;
        ctx.stroke();

        ctx.fillStyle = colors.text;
        ctx.font = '700 28px system-ui, -apple-system, sans-serif';
        let statusStr = `${line.label ?? 'Status'}: ${line.text}`;
        while (statusStr.length > 10 && ctx.measureText(statusStr).width > CANVAS_W - 116) {
          statusStr = `${statusStr.slice(0, -2)}…`;
        }
        ctx.fillText(statusStr, 58, y + 8);
        y += 52;
        continue;
      }
      if (line.kind === 'fact') {
        ctx.font = '700 28px system-ui, -apple-system, sans-serif';
        let xOff = 42;
        if (line.label) {
          const labelStr = `${line.label}: `;
          ctx.fillStyle = '#94a3b8';
          ctx.fillText(labelStr, xOff, y);
          xOff += ctx.measureText(labelStr).width;
        }
        ctx.font = '500 28px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#f1f5f9';
        ctx.fillText(line.text, xOff, y);
        y += 38;
        continue;
      }
      if (line.kind === 'bullet') {
        ctx.font = '500 28px system-ui, -apple-system, sans-serif';
        if (line.label) {
          ctx.fillStyle = accent;
          ctx.fillText('•', 44, y);
        }
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(line.text, 70, y);
        y += 38;
        continue;
      }
      if (line.kind === 'source') {
        ctx.font = '500 28px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(line.text, 42, y);
        y += 38;
        continue;
      }
      ctx.font = '500 30px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(line.text, 42, y);
      y += 40;
    }

    // Bottom divider
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(36, CANVAS_H - 134);
    ctx.lineTo(CANVAS_W - 36, CANVAS_H - 134);
    ctx.stroke();

    // Page indicator in bottom middle (shifts left when Restore speed button occupies center-right)
    if (card.category !== 'interior-layer' && pages.length > 1) {
      const hasRestore = card.actions.some((a) => a.id === 'restore-speed');
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 28px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${pageIndex + 1} / ${pages.length}`, hasRestore ? 430 : 540, CANVAS_H - 84);
      ctx.textAlign = 'left';
    }

    // Render interactive buttons (>= 6.4 cm tall on panel, >= 28 px labels)
    for (const btn of activeButtons) {
      const isHovered = hoveredButtonId === btn.id && !btn.disabled;
      const isFlash = flashButtonId === btn.id;
      drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);

      if (btn.disabled) {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.28)';
      } else if (isFlash) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.48)';
        ctx.strokeStyle = '#7dd3fc';
      } else if (isHovered) {
        ctx.fillStyle = btn.accent ? `${btn.accent}44` : 'rgba(56, 189, 248, 0.28)';
        ctx.strokeStyle = btn.accent ?? '#38bdf8';
      } else {
        ctx.fillStyle = btn.accent ? `${btn.accent}24` : 'rgba(30, 41, 59, 0.85)';
        ctx.strokeStyle = btn.accent ?? 'rgba(148, 163, 184, 0.55)';
      }
      ctx.fill();
      ctx.lineWidth = isHovered || isFlash ? 4 : 2.5;
      ctx.stroke();

      ctx.fillStyle = btn.disabled ? '#64748b' : '#f8fafc';
      ctx.font = '700 28px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(btn.label, btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 1);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    texture.needsUpdate = true;
  }

  return {
    root,
    isOpen: () => currentCard !== null && root.visible,
    getEntityKey: () => currentCard?.entityKey ?? null,
    setCard: (card) => {
      if (!card) {
        currentCard = null;
        root.visible = false;
        hoveredButtonId = null;
        flashButtonId = null;
        lastRenderKey = '';
        hasAnchored = false;
        return;
      }
      const isSameEntity = currentCard?.entityKey === card.entityKey;
      currentCard = card;
      pages = paginateCardContent(ctx, card);
      if (!isSameEntity) {
        pageIndex = 0;
        hoveredButtonId = null;
      } else {
        pageIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
      }
      root.visible = true;
      redrawIfNeeded(true);
    },
    update: ({ headPosRig, headForwardRig, dtSec }) => {
      if (!root.visible || !currentCard) return;

      if (flashRemainingSec > 0) {
        flashRemainingSec = Math.max(0, flashRemainingSec - dtSec);
        if (flashRemainingSec === 0 && flashButtonId !== null) {
          flashButtonId = null;
          redrawIfNeeded();
        }
      }

      _tmpFlatFwd.set(headForwardRig.x, headForwardRig.y * 0.35, headForwardRig.z);
      if (_tmpFlatFwd.lengthSq() < 1e-4) {
        _tmpFlatFwd.set(0, 0, -1);
      } else {
        _tmpFlatFwd.normalize();
      }
      _tmpRight.crossVectors(_tmpFlatFwd, _tmpUp);
      if (_tmpRight.lengthSq() < 1e-4) {
        _tmpRight.set(1, 0, 0);
      } else {
        _tmpRight.normalize();
      }

      _tmpTargetPos
        .copy(headPosRig)
        .addScaledVector(_tmpFlatFwd, PANEL_DIST_M)
        .addScaledVector(_tmpRight, PANEL_SIDE_OFFSET_M);
      _tmpTargetPos.y += PANEL_EYE_DROP_M;

      if (!hasAnchored) {
        root.position.copy(_tmpTargetPos);
        root.lookAt(headPosRig);
        hasAnchored = true;
        return;
      }

      _tmpToPanel.subVectors(root.position, headPosRig);
      const dist = _tmpToPanel.length();
      const cosAngle =
        dist > 1e-4 ? _tmpToPanel.dot(_tmpFlatFwd) / dist : 1;
      const shouldDrift = cosAngle < 0.84 || Math.abs(dist - PANEL_DIST_M) > 0.65;
      if (shouldDrift) {
        const lerpAlpha = 1 - Math.exp(-Math.min(0.1, dtSec) * 3.4);
        root.position.lerp(_tmpTargetPos, lerpAlpha);
      }
      root.lookAt(headPosRig);
    },
    raycast: (worldRay) => {
      if (!root.visible || !currentCard) return null;
      _tmpRaycaster.ray.copy(worldRay);

      _tmpHits.length = 0;
      for (let i = 0; i < buttonHitMeshes.length; i += 1) {
        const m = buttonHitMeshes[i];
        if (!m.visible) continue;
        _tmpRaycaster.intersectObject(m, false, _tmpHits);
      }
      if (_tmpHits.length > 0) {
        _tmpHits.sort((a, b) => a.distance - b.distance);
        const top = _tmpHits[0];
        return {
          buttonId: (top.object.userData.xrInfoButtonId as XrInfoPanelButtonId) ?? null,
          distance: top.distance,
          point: top.point.clone(),
        };
      }

      _tmpHits.length = 0;
      _tmpRaycaster.intersectObject(panelMesh, false, _tmpHits);
      if (_tmpHits.length > 0) {
        return {
          buttonId: null,
          distance: _tmpHits[0].distance,
          point: _tmpHits[0].point.clone(),
        };
      }
      return null;
    },
    setHoveredButton: (buttonId) => {
      if (hoveredButtonId === buttonId) return;
      hoveredButtonId = buttonId;
      redrawIfNeeded();
    },
    triggerButton: (buttonId) => {
      flashButtonId = buttonId;
      flashRemainingSec = 0.14;
      redrawIfNeeded();

      if (!currentCard) return { type: 'handled-internally' };
      if (buttonId === 'close') {
        return { type: 'close' };
      }
      if (buttonId === 'prev-layer') {
        return { type: 'prev-layer' };
      }
      if (buttonId === 'next-layer') {
        return { type: 'next-layer' };
      }
      if (buttonId === 'exit-inside') {
        return { type: 'exit-inside' };
      }
      if (buttonId === 'go-inside') {
        return { type: 'go-inside', entityKey: currentCard.entityKey };
      }
      if (buttonId === 'real-size') {
        return { type: 'real-size', entityKey: currentCard.entityKey };
      }
      if (buttonId === 'exit-real-size') {
        return { type: 'exit-real-size' };
      }
      if (buttonId === 'restore-speed') {
        return { type: 'restore-speed' };
      }
      if (buttonId === 'prev-page') {
        if (pageIndex > 0) {
          pageIndex -= 1;
          redrawIfNeeded(true);
        }
        return { type: 'handled-internally' };
      }
      if (buttonId === 'next-page') {
        if (pageIndex < pages.length - 1) {
          pageIndex += 1;
          redrawIfNeeded(true);
        }
        return { type: 'handled-internally' };
      }
      return { type: 'handled-internally' };
    },
    dispose: () => {
      panelGeo.dispose();
      panelMat.dispose();
      hitGeo.dispose();
      hitMat.dispose();
      texture.dispose();
    },
  };
}
