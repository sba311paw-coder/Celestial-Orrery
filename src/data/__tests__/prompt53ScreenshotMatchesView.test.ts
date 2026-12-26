import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compositeWebGlAndLabelsToDataUrl } from '../../three/screenshotCompositor';
import { computeLabelLeaderLine, declutterScreenLabels, type DeclutterLabelCandidate } from '../../utils/labelDeclutter';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const DPR = 3;

type Rect = { left: number; top: number; width: number; height: number; right: number; bottom: number };
const rect = (left: number, top: number, width: number, height: number): Rect => ({
  left, top, width, height, right: left + width, bottom: top + height,
});

interface FakeEl {
  nodeType: number;
  style: Record<string, string>;
  computed: Record<string, string>;
  childNodes: unknown[];
  children: unknown[];
  hasAttribute: (name: string) => boolean;
  getBoundingClientRect: () => Rect;
}
const element = (box: () => Rect, computed: Record<string, string> = {}, childNodes: unknown[] = [], attrs: string[] = []): FakeEl => ({
  nodeType: 1,
  style: {},
  computed,
  childNodes,
  children: childNodes.filter((n) => (n as FakeEl).nodeType === 1),
  hasAttribute: (name) => attrs.includes(name),
  getBoundingClientRect: box,
});

/** Records what the compositor paints, in canvas pixels. */
function fakeContext() {
  const texts: { text: string; x: number; y: number }[] = [];
  const arcs: { x: number; y: number }[] = [];
  const segments: { from: [number, number]; to: [number, number] }[] = [];
  let pen: [number, number] = [0, 0];
  let pathPoints: [number, number][] = [];
  const noop = () => {};
  const ctx = {
    drawImage: noop, save: noop, restore: noop, closePath: noop, fill: noop, quadraticCurveTo: noop,
    beginPath: () => { pathPoints = []; },
    moveTo: (x: number, y: number) => { pen = [x, y]; pathPoints = [pen]; },
    lineTo: (x: number, y: number) => { pathPoints.push([x, y]); },
    stroke: () => { if (pathPoints.length === 2) segments.push({ from: pathPoints[0], to: pathPoints[1] }); },
    arc: (x: number, y: number) => { arcs.push({ x, y }); },
    fillText: (text: string, x: number, y: number) => { texts.push({ text, x, y }); },
    measureText: () => ({ width: 0 }),
    globalAlpha: 1,
  };
  return { ctx, texts, arcs, segments };
}

let painted: ReturnType<typeof fakeContext>;
let output: { width: number; height: number };

beforeEach(() => {
  painted = fakeContext();
  output = { width: 0, height: 0 };
  vi.stubGlobal('Node', { TEXT_NODE: 3, ELEMENT_NODE: 1 });
  vi.stubGlobal('window', {
    getComputedStyle: (el: FakeEl) => ({ display: 'block', visibility: 'visible', opacity: '1', ...el.computed }),
  });
  vi.stubGlobal('document', {
    createElement: () => Object.assign(output, { getContext: () => painted.ctx, toDataURL: () => 'data:image/png;base64,x' }),
    createRange: () => {
      let node: { box: () => Rect };
      return { selectNodeContents: (n: typeof node) => { node = n; }, getBoundingClientRect: () => node.box() };
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

/** Lays the planet names out with the real declutter pass, as the viewport applies it to the DOM. */
function liveLabels(w: number, h: number) {
  const dots: Record<string, { x: number; y: number }> = {
    Mercury: { x: w * 0.5, y: h * 0.5 },
    Venus: { x: w * 0.5 + 12, y: h * 0.5 + 6 },
    Earth: { x: w * 0.5 - 10, y: h * 0.5 + 10 },
    Mars: { x: w * 0.3, y: h * 0.55 },
    Jupiter: { x: w * 0.28, y: h * 0.56 },
    Neptune: { x: w * 0.85, y: h * 0.52 },
  };
  const candidates: DeclutterLabelCandidate[] = Object.entries(dots).map(([id, dot], i) => ({
    id, x: dot.x, y: dot.y - 14, width: 70, height: 24, priority: 100 - i, leaderTo: dot, distance: 0,
  }));
  const placements = declutterScreenLabels(candidates, {
    viewportWidth: w, viewportHeight: h, hudTopPx: 44, hudBottomPx: 44,
    // The Sun's glow pushes the inner names away, so they draw leader lines.
    keepOutCircles: [{ x: w * 0.5, y: h * 0.5, radius: 48 }],
  });
  const labels = candidates.map((c) => {
    const p = placements.get(c.id)!;
    const box = p.box ?? { left: 0, top: 0, right: c.width, bottom: c.height };
    const at = () => rect(box.left, box.top, c.width, c.height);
    const textAt = () => rect(box.left + 20, box.top + 4, 40, 16);
    const line = p.visible && p.box ? computeLabelLeaderLine(dots[c.id], p.box) : null;
    const swatch = element(() => rect(box.left + 8, box.top + 8, 8, 8), { backgroundColor: 'rgb(1, 2, 3)' });
    const name = element(textAt, {}, [{ nodeType: 3, textContent: c.id, box: textAt }]);
    // A rotated 1 px line has a tall, wide bounding box.
    const leader = element(
      () => rect(box.left, box.top, 20, 20),
      { backgroundColor: 'rgba(203, 213, 225, 0.6)', display: line ? 'block' : 'none', height: '1px' },
      [],
      ['data-leader-line']
    );
    if (line) {
      Object.assign(leader.style, {
        left: `${line.left}px`, top: `${line.top}px`, width: `${line.lengthPx}px`, transform: `rotate(${line.angleDeg}deg)`,
      });
    }
    const el = element(at, {}, [swatch, name, leader]);
    el.style.opacity = p.visible ? '1' : '0';
    return { id: c.id, visible: p.visible, el, textAt, line, dot: dots[c.id] };
  });
  return labels;
}

function capture(w: number, h: number, labels: ReturnType<typeof liveLabels>, layerStyle: Record<string, string> = {}) {
  const canvas = { width: w * DPR, height: h * DPR, getBoundingClientRect: () => rect(0, 0, w, h), toDataURL: () => '' };
  const layer = element(() => rect(0, 0, w, h), layerStyle, labels.map((l) => l.el));
  compositeWebGlAndLabelsToDataUrl(canvas as unknown as HTMLCanvasElement, layer as unknown as HTMLElement);
}

describe('prompt 53: the saved picture matches the screen', () => {
  for (const [w, h] of [[430, 932], [932, 430]]) {
    it(`keeps the live framing, names, positions and leader lines at ${w}x${h}`, () => {
      const labels = liveLabels(w, h);
      const shown = labels.filter((l) => l.visible);
      expect(shown.length).toBeGreaterThan(3);
      expect(shown.some((l) => l.line)).toBe(true);
      capture(w, h, labels);

      expect(output.width / output.height).toBeCloseTo(w / h, 6);
      expect(painted.texts.map((t) => t.text).sort()).toEqual(shown.map((l) => l.id).sort());
      for (const label of shown) {
        const text = painted.texts.find((t) => t.text === label.id)!;
        const live = label.textAt();
        expect(Math.abs(text.x / DPR - live.left), label.id).toBeLessThanOrEqual(4);
        expect(Math.abs(text.y / DPR - (live.top + live.height / 2)), label.id).toBeLessThanOrEqual(4);
      }
      // Only the colour swatches are round: a leader line is a line, never a gray ball.
      expect(painted.arcs).toHaveLength(shown.length);
      for (const label of shown.filter((l) => l.line)) {
        const reaches = painted.segments.some((s) => Math.hypot(s.to[0] / DPR - label.dot.x, s.to[1] / DPR - label.dot.y) <= 4);
        expect(reaches, `${label.id} line reaches its planet`).toBe(true);
      }
    });
  }

  it('draws no names when the label layer is hidden on screen', () => {
    for (const style of [{ opacity: '0' }, { visibility: 'hidden' }] as Record<string, string>[]) {
      painted = fakeContext();
      capture(430, 932, liveLabels(430, 932), style);
      expect(painted.texts).toEqual([]);
    }
  });

  it('closes the phone Menu and lays the names out again before the picture is taken', () => {
    const app = read('src/App.tsx');
    expect(app).toMatch(/const closePhoneMenuForCapture = useCallback\(\(\) => \{\s*if \(isPhone\) flushSync\(\(\) => setToolsMenuOpen\(false\)\);/);
    expect(app).toMatch(/closePhoneMenuForCapture\(\);\s*if \(capture\(filename\)/);
    expect(app).toMatch(/closePhoneMenuForCapture\(\);\s*window\.__orreryShare\(snapshotDataUrlRef/);

    const viewport = read('src/components/OrreryViewport.tsx');
    const body = viewport.slice(viewport.indexOf('const captureCompositedPng'), viewport.indexOf('compositeWebGlAndLabelsToDataUrl(\n'));
    expect(body).toMatch(/lastKeepOutMeasureMs = -Infinity;\s*cancelAnimationFrame\(frameId\);\s*tick\(\);/);
  });
});
