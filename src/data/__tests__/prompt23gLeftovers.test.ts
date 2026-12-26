import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { RealSkySphereShader } from '../../three/realSkySphere';
import { declutterScreenLabels } from '../../utils/labelDeclutter';
import { scheduleAfterFirstFrameIdle } from '../../utils/lazyFeature';

const readProjectFile = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Prompt 23g: neutral dark sky floor, far-planet label overlap culling, and post-first-frame idle prefetch', () => {
  it('keeps the real Milky Way band while neutralizing the faint off-band floor with no full-half sky tint or fallback gradient', () => {
    const frag = RealSkySphereShader.fragmentShader;
    // Pure neutral-dark floor (very close to #05070d, no warm/reddish bias)
    const m = frag.match(/mix\(vec3\(([\d.]+),([\d.]+),([\d.]+)\)/);
    expect(m).not.toBeNull();
    const [fr, fg, fb] = [Number(m![1]), Number(m![2]), Number(m![3])];
    expect(fr).toBeLessThan(0.01);
    expect(fg).toBeLessThan(0.01);
    expect(fb).toBeLessThan(0.01);
    expect(fr).toBeLessThanOrEqual(fb);

    // Shader preserves bright Milky Way band pixels while neutralizing low-luminance wash
    expect(frag).toContain('smoothstep(0.018,0.11,lum)');
    expect(frag).toContain('mix(n,t,k)');
    // No directional/half-sky tint or fallback gradient anywhere in realSkySphere.ts
    const skySrc = readProjectFile('src/three/realSkySphere.ts');
    expect(skySrc).not.toContain('linear-gradient');
    expect(skySrc).not.toContain('radial-gradient');
    expect(skySrc).not.toContain('vUv.x < 0.5');

    // Scene clear colour and fog remain neutral dark #05070d
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('renderer.setClearColor(0x05070d, 1)');
    expect(viewportSrc).toContain('const defaultSpaceBgColor = new THREE.Color(0x05070d)');
  });

  it('hides a far planet label when it would overlap or sit within 24 px of a nearer planet label, and restores it once separated', () => {
    const baseOpts = {
      paddingPx: 4,
      planetLabelClearancePx: 24,
      viewportWidth: 1280,
      viewportHeight: 720,
    };

    // Uranus directly behind/beside Earth (gap = 12 px < 24 px) -> nearer Earth wins, Uranus hidden
    const crowded = declutterScreenLabels(
      [
        { id: 'body:earth', x: 640, y: 360, width: 70, height: 22, priority: 750, distance: 35 },
        { id: 'body:uranus', x: 722, y: 360, width: 70, height: 22, priority: 750, distance: 95 },
      ],
      baseOpts
    );
    expect(crowded.get('body:earth')?.visible).toBe(true);
    expect(crowded.get('body:uranus')?.visible).toBe(false);

    // Once camera moves so boxes are separated by >= 24 px (gap = 28 px), both are visible
    const separated = declutterScreenLabels(
      [
        { id: 'body:earth', x: 640, y: 360, width: 70, height: 22, priority: 750, distance: 35 },
        { id: 'body:uranus', x: 738, y: 360, width: 70, height: 22, priority: 750, distance: 95 },
      ],
      baseOpts
    );
    expect(separated.get('body:earth')?.visible).toBe(true);
    expect(separated.get('body:uranus')?.visible).toBe(true);

    // Non-planet labels still use the existing 4 px clearance (gap = 10 px stays visible)
    const moonPair = declutterScreenLabels(
      [
        { id: 'body:earth', x: 640, y: 360, width: 70, height: 22, priority: 750, distance: 35 },
        { id: 'moon:luna', x: 720, y: 360, width: 70, height: 22, priority: 620, distance: 34 },
      ],
      baseOpts
    );
    expect(moonPair.get('body:earth')?.visible).toBe(true);
    expect(moonPair.get('moon:luna')?.visible).toBe(true);

    // Viewport wires planetLabelClearancePx: 4 (Prompt 26f15 size-priority planet label fit)
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('planetLabelClearancePx: isPhoneViewportDims(cw, ch) ? PHONE_PLANET_LABEL_CLEARANCE_PX : 4');
  });

  it('prefetches lazy surface-walk chunks only after the first frame paints when idle and never blocks start-up', () => {
    const rafQueue: Array<FrameRequestCallback> = [];
    let idleCb: IdleRequestCallback | null = null;
    const origRaf = globalThis.requestAnimationFrame;
    const origCancelRaf = globalThis.cancelAnimationFrame;
    const origRic = (globalThis as { requestIdleCallback?: unknown }).requestIdleCallback;
    const origCic = (globalThis as { cancelIdleCallback?: unknown }).cancelIdleCallback;

    try {
      globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });
      globalThis.cancelAnimationFrame = vi.fn();
      (globalThis as { requestIdleCallback?: unknown }).requestIdleCallback = vi.fn(
        (cb: IdleRequestCallback) => {
          idleCb = cb;
          return 77;
        }
      );
      (globalThis as { cancelIdleCallback?: unknown }).cancelIdleCallback = vi.fn();

      const task = vi.fn();
      const cancel = scheduleAfterFirstFrameIdle(task, 1200);

      // Must NOT run synchronously before first frame
      expect(task).not.toHaveBeenCalled();
      expect(rafQueue.length).toBe(1);

      // First animation frame queues second frame (still not run)
      rafQueue.shift()!(16);
      expect(task).not.toHaveBeenCalled();
      expect(rafQueue.length).toBe(1);

      // Second animation frame schedules idle callback (still not run)
      rafQueue.shift()!(32);
      expect(task).not.toHaveBeenCalled();
      expect(idleCb).not.toBeNull();

      // Browser becomes idle -> prefetch fires
      idleCb!({ didTimeout: false, timeRemaining: () => 50 } as IdleDeadline);
      expect(task).toHaveBeenCalledTimes(1);

      // Cancellation prevents firing
      const cancelledTask = vi.fn();
      const cancel2 = scheduleAfterFirstFrameIdle(cancelledTask, 1200);
      cancel2();
      expect(cancelledTask).not.toHaveBeenCalled();
      cancel();
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancelRaf;
      (globalThis as { requestIdleCallback?: unknown }).requestIdleCallback = origRic;
      (globalThis as { cancelIdleCallback?: unknown }).cancelIdleCallback = origCic;
    }

    // Surface-walk modules remain dynamically imported (lazy) and scheduled via scheduleAfterFirstFrameIdle
    const viewportSrc = readProjectFile('src/components/OrreryViewport.tsx');
    expect(viewportSrc).toContain('scheduleAfterFirstFrameIdle(() => {');
    expect(viewportSrc).toContain('cancelSurfacePrefetch();');
    expect(viewportSrc).toContain("import('../three/surfaceWalk/moonSurfaceScene')");
    expect(viewportSrc).toContain("import('../three/surfaceWalk/marsSurfaceScene')");
    expect(viewportSrc).toContain("import('../three/surfaceWalk/venusSurfaceScene')");
    expect(viewportSrc).toContain("import('../three/surfaceWalk/titanSurfaceScene')");
  });
});
