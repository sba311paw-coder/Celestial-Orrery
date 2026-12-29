import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initNativeBridge, type NativeBridgeDeps } from '../../native/nativeBridge';
import { RENDER_RESUME_EVENT, isRenderPaused, setRenderPaused } from '../../native/renderPause';
import {
  RETURN_GRACE_MS,
  showsStoppedCard,
  watchViewReturn,
  type ViewState,
} from '../../native/viewReturn';

/** The app around a stand-in draw loop that stops and restarts the way OrreryViewport's does. */
function setup() {
  const win = Object.assign(new EventTarget(), {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    fetch: async () => ({}),
    location: { href: 'capacitor://localhost/' },
    localStorage: { getItem: () => null, setItem: () => {} },
    HTMLImageElement: class {},
  }) as unknown as Window & typeof globalThis;
  const doc = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    getElementById: () => null,
  }) as unknown as Document & { visibilityState: string };

  let frames = 0;
  let stopped = false;
  const view = { lost: false, broken: false, state: 'ok' as ViewState };
  const frame = (): void => {
    if (view.broken || doc.visibilityState === 'hidden') return;
    if (isRenderPaused()) stopped = true;
    else if (!stopped) frames += 1;
  };
  const loop = setInterval(frame, 16);
  win.addEventListener(RENDER_RESUME_EVENT, () => (stopped = false));

  const restartView = vi.fn(() => {
    view.lost = false;
  });
  const dispose = watchViewReturn({
    win,
    doc,
    frameCount: () => frames,
    isContextLost: () => view.lost,
    restartView,
    onState: (next) => (view.state = next),
  });

  const listeners: Record<string, (arg?: any) => void> = {};
  const plugin = () => ({
    addListener: vi.fn(async (name: string, fn: (arg?: any) => void) => {
      listeners[name] = fn;
    }),
  });
  initNativeBridge({
    win,
    doc,
    haptics: { impact: async () => {} },
    share: { share: async () => ({}) },
    splash: { hide: async () => {} },
    statusBar: { setStyle: async () => {} },
    network: { getStatus: async () => ({ connected: true }) },
    browser: { open: vi.fn(async () => {}), ...plugin() },
    app: plugin(),
  } as unknown as NativeBridgeDeps);

  const visibility = (next: 'hidden' | 'visible'): void => {
    doc.visibilityState = next;
    doc.dispatchEvent(new Event('visibilitychange'));
  };
  return {
    doc,
    view,
    restartView,
    listeners,
    visibility,
    frames: () => frames,
    openLink: () => (win as Window).__orreryOpenVr!(),
    touch: () => doc.dispatchEvent(new Event('pointerdown')),
    card: () => showsStoppedCard(view.state, view.lost),
    end: () => {
      dispose();
      clearInterval(loop);
    },
  };
}

describe('coming back to the 3D view', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    vi.useFakeTimers();
    t = setup();
    vi.advanceTimersByTime(100);
  });
  afterEach(() => {
    t.end();
    setRenderPaused(false, { dispatchEvent: () => true });
    vi.useRealTimers();
  });

  function expectDrawingAgain(): void {
    const before = t.frames();
    vi.advanceTimersByTime(RETURN_GRACE_MS * 2);
    expect(t.frames()).toBeGreaterThan(before + 10);
    expect(t.card()).toBe(false);
  }

  it('shows no card while an external page is open', () => {
    t.openLink();
    vi.advanceTimersByTime(60_000);
    expect(isRenderPaused()).toBe(true);
    expect(t.card()).toBe(false);
  });

  it.each([
    ['browserFinished', () => t.listeners.browserFinished()],
    ['the page becoming visible', () => t.visibility('visible')],
    ['the app becoming active', () => t.listeners.appStateChange({ isActive: true })],
    ['a touch on the app', () => t.touch()],
  ])('resumes by itself on %s', (_name, comeBack) => {
    t.openLink();
    vi.advanceTimersByTime(20_000);
    comeBack();
    expectDrawingAgain();
  });

  it('resumes when browserFinished never arrives', () => {
    t.openLink();
    t.visibility('hidden');
    vi.advanceTimersByTime(20_000);
    t.visibility('visible');
    expectDrawingAgain();
  });

  it('stays paused when the app becomes active with the page still on top', () => {
    t.openLink();
    t.visibility('hidden');
    t.listeners.appStateChange({ isActive: true });
    expect(isRenderPaused()).toBe(true);
  });

  it('resumes after the app was hidden', () => {
    t.visibility('hidden');
    vi.advanceTimersByTime(600_000);
    expect(t.card()).toBe(false);
    t.visibility('visible');
    expectDrawingAgain();
    expect(t.restartView).not.toHaveBeenCalled();
  });

  it('restarts the view once, without the card, when the 3D context was lost while away', () => {
    t.visibility('hidden');
    t.view.lost = true;
    expect(t.card()).toBe(false);
    t.visibility('visible');
    expect(t.card()).toBe(false);
    vi.advanceTimersByTime(RETURN_GRACE_MS * 2);
    expect(t.restartView).toHaveBeenCalledTimes(1);
    expect(t.card()).toBe(false);
  });

  it('shows the card when the restart does not bring the context back', () => {
    t.restartView.mockImplementation(() => {});
    t.visibility('hidden');
    t.view.lost = true;
    t.visibility('visible');
    vi.advanceTimersByTime(RETURN_GRACE_MS);
    expect(t.restartView).toHaveBeenCalledTimes(1);
    expect(t.card()).toBe(true);
  });

  it('shows the card only after the wait when no frames come back', () => {
    t.visibility('hidden');
    t.view.broken = true;
    t.visibility('visible');
    vi.advanceTimersByTime(RETURN_GRACE_MS - 1);
    expect(t.card()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(t.card()).toBe(true);
  });

  it('shows the card at once when the context is lost while in use', () => {
    t.view.lost = true;
    expect(t.card()).toBe(true);
  });
});
