import { createElement, type ReactElement, type ReactNode, isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceCommandControl } from '../../components/VoiceCommandControl';
import { cameraArrived } from '../cameraArrival';
import { DEFAULT_SOUNDSCAPE_SETTINGS, SpaceSoundscapeEngine } from '../soundscapeEngine';

const app = vi.hoisted(() => ({
  listeners: [] as Array<(state: { isActive: boolean }) => void>,
}));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async (_name: string, fn: (state: { isActive: boolean }) => void) => {
      app.listeners.push(fn);
      return { remove: async () => void app.listeners.splice(app.listeners.indexOf(fn), 1) };
    }),
  },
}));
const setActive = (isActive: boolean) => [...app.listeners].forEach((fn) => fn({ isActive }));

// There is no DOM here: record what the component sets, run effects and hand out the ref by hand.
const react = vi.hoisted(() => ({ sets: [] as unknown[], effects: [] as Array<() => unknown> }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const [value, set] = actual.useState(initial);
      return [value, (next: unknown) => (react.sets.push(next), set(next))];
    },
    useEffect: (effect: () => void) => void react.effects.push(effect),
    useImperativeHandle: (ref: any, create: () => unknown) => {
      if (ref) ref.current = create();
    },
  };
});

// Behaves like the iOS side of the plugin: stop() says "stopped" at once, and again
// when Apple's recognition task has really finished.
const native = vi.hoisted(() => {
  const state = {
    running: false,
    permission: 'granted',
    listeners: {} as Record<string, ((data: any) => void) | undefined>,
    overlaps: 0,
    finishing: 0,
  };
  const emit = (name: string, data: unknown) => state.listeners[name]?.(data);
  const plugin = {
    requestPermissions: vi.fn(async () => ({ speechRecognition: state.permission })),
    addListener: vi.fn(async (name: string, fn: (data: any) => void) => {
      state.listeners[name] = fn;
      return { remove: async () => void delete state.listeners[name] };
    }),
    start: vi.fn(async (_options: unknown) => {
      if (state.running || state.finishing) state.overlaps++;
      state.running = true;
    }),
    stop: vi.fn(async () => {
      if (!state.running) return;
      state.running = false;
      state.finishing++;
      emit('listeningState', { status: 'stopped' });
      setTimeout(() => {
        state.finishing--;
        emit('listeningState', { status: 'stopped' });
      }, 50);
    }),
  };
  return { state, plugin, hear: (...matches: string[]) => emit('partialResults', { matches }) };
});
vi.mock('@capacitor-community/speech-recognition', () => ({ SpeechRecognition: native.plugin }));

let webRecognitions: any[] = [];
let listeners = new Map<string, () => void>();
let doc: any;

function setUp(protocol: 'capacitor:' | 'https:') {
  function Recognition(this: any) {
    Object.assign(this, { start: vi.fn(), stop: vi.fn(), abort: vi.fn() });
    webRecognitions.push(this);
  }
  const addEventListener = (type: string, fn: () => void) => void listeners.set(type, fn);
  doc = { hidden: false, addEventListener, removeEventListener: vi.fn() };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {
    location: { protocol },
    screen: { width: 390, height: 844 },
    setInterval,
    clearInterval,
    localStorage: { getItem: () => 'always', setItem: vi.fn(), removeItem: vi.fn() },
    SpeechRecognition: Recognition,
    addEventListener,
    removeEventListener: vi.fn(),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  webRecognitions = [];
  listeners = new Map();
  react.sets.length = 0;
  react.effects.length = 0;
  app.listeners.length = 0;
  Object.assign(native.state, { running: false, permission: 'granted', listeners: {}, overlaps: 0, finishing: 0 });
  setUp('capacitor:');
});
afterEach(async () => {
  listeners.get('pagehide')?.();
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function findButton(node: ReactNode, match: (p: any) => boolean): any {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButton(child, match);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const el = node as ReactElement<any>;
  if (el.type === 'button' && match(el.props)) return el.props;
  return findButton(el.props.children, match);
}

function render(props: Record<string, unknown> = {}) {
  // Every camera move is over at once; voiceQueue.test.ts covers the slow ones
  const run = vi.fn((_action?: any) => cameraArrived());
  const ref: { current: any } = { current: null };
  let tree: ReactNode = null;
  const Probe = () => {
    tree = (VoiceCommandControl as (p: any) => ReactNode)({ onExecuteAction: run, ref, ...props });
    return tree as ReactElement;
  };
  renderToStaticMarkup(createElement(Probe));
  react.effects.forEach((effect) => effect());
  return { run, ref, tree: tree as ReactNode };
}

async function flush(ms = 200) {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(ms);
}

const bodies = (run: ReturnType<typeof vi.fn>) => run.mock.calls.map(([a]) => a.bodyId ?? a.type);
const texts = () => react.sets.filter((v): v is string => typeof v === 'string');

async function openFromMenu() {
  const view = render({ variant: 'host' });
  view.ref.current.open();
  await flush();
  return view;
}

describe('the Menu Voice row icon', () => {
  const row = () => renderToStaticMarkup(
    createElement(VoiceCommandControl, { variant: 'menu', onExecuteAction: vi.fn() })
  );
  const stored = (value: string | null) => ((window as any).localStorage.getItem = () => value);
  const plain = /lucide-mic(?!-off)/;

  it.each([
    ['Ready', 'always', '>Ready<'],
    ['not asked yet', null, '>Mic<'],
  ])('shows a plain mic when %s', (_name, value, text) => {
    stored(value);
    expect(row()).toContain(text);
    expect(row()).toMatch(plain);
    expect(row()).not.toContain('lucide-mic-off');
  });

  it('shows a crossed-out mic when denied on the website screen', () => {
    stored('denied');
    expect(row()).toContain('lucide-mic-off');
  });

  it('shows a crossed-out mic when speech is unsupported', () => {
    setUp('https:');
    delete (window as any).SpeechRecognition;
    expect(row()).toContain('lucide-mic-off');
  });

  it('uses the same rule on the top-bar button', async () => {
    const bar = () => renderToStaticMarkup(
      createElement(VoiceCommandControl, { onExecuteAction: vi.fn() })
    );
    for (const value of ['always', null]) {
      stored(value);
      expect(bar()).toMatch(plain);
      expect(bar()).not.toContain('lucide-mic-off');
    }
    stored('denied');
    expect(bar()).toContain('lucide-mic-off');
    stored('always');
    native.state.permission = 'denied';
    await openFromMenu();
    expect(bar()).toContain('lucide-mic-off');
    native.state.permission = 'granted';
    await openFromMenu();
    setUp('https:');
    delete (window as any).SpeechRecognition;
    expect(bar()).toContain('lucide-mic-off');
  });

  it('shows a crossed-out mic after iOS refuses, until a try starts again', async () => {
    native.state.permission = 'denied';
    await openFromMenu();
    expect(row()).toContain('lucide-mic-off');
    native.state.permission = 'granted';
    await openFromMenu();
    expect(row()).not.toContain('lucide-mic-off');
  });
});

describe('(a) the app uses the native plugin, never web speech', () => {
  it('asks permission, then starts the plugin with partial results', async () => {
    await openFromMenu();
    expect(native.plugin.requestPermissions).toHaveBeenCalled();
    expect(native.plugin.start).toHaveBeenCalledWith(
      expect.objectContaining({ partialResults: true, language: 'en-US', popup: false })
    );
    expect(webRecognitions).toHaveLength(0);
    expect(react.sets).toContain(true);
  });

  it('shows the Settings wording when permission is denied, without starting', async () => {
    native.state.permission = 'denied';
    await openFromMenu();
    expect(native.plugin.start).not.toHaveBeenCalled();
    expect(texts()).toContain(
      'Allow Microphone and Speech Recognition for Orrery in Settings, then try again, or type a command below.'
    );
    expect(webRecognitions).toHaveLength(0);
  });

  it('stops by itself after 2 seconds of silence', async () => {
    await openFromMenu();
    native.hear('order a pizza');
    await vi.advanceTimersByTimeAsync(1900);
    expect(native.state.running).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(native.state.running).toBe(false);
  });

  it('waits 1.5 seconds for more words after a command, then runs it and stops', async () => {
    const { run } = await openFromMenu();
    native.hear('focus mars');
    await vi.advanceTimersByTimeAsync(1400);
    expect(native.state.running).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(bodies(run)).toEqual(['mars']);
    expect(native.state.running).toBe(false);
    expect(native.state.listeners).toEqual({});
  });

  it('gives up if nothing is ever said', async () => {
    await openFromMenu();
    await vi.advanceTimersByTimeAsync(9000);
    expect(native.state.running).toBe(false);
  });
});

describe('(b) five tries in a row from the Menu', () => {
  it('runs each command, releasing the plugin before the next try', async () => {
    const { run, ref } = render({ variant: 'host' });
    // "stop" waits for the end of the try, the others run on a partial result
    for (const words of ['focus mars', 'go to jupiter', 'focus venus', 'stop', 'focus saturn']) {
      ref.current.open();
      await flush();
      native.hear(words);
      await flush(1500);
    }
    expect(run).toHaveBeenCalledTimes(5);
    expect(bodies(run).filter((b) => ['mars', 'jupiter', 'venus', 'saturn'].includes(b))).toEqual([
      'mars', 'jupiter', 'venus', 'saturn',
    ]);
    expect(native.plugin.start).toHaveBeenCalledTimes(5);
    expect(native.state.overlaps).toBe(0);
  });

  it('also works when the next tap comes before the last try ended', async () => {
    const { run, ref } = render({ variant: 'host' });
    for (const words of ['focus mars', 'go to jupiter', 'focus venus', 'go to saturn', 'focus neptune']) {
      ref.current.open();
      await flush();
      native.hear(words);
    }
    await flush(1500); // no next tap after the last one, so it waits for the speech to end
    expect(bodies(run)).toEqual(['mars', 'jupiter', 'venus', 'saturn', 'neptune']);
    expect(native.state.overlaps).toBe(0);
  });

  it('restarts cleanly in Continuous mode', async () => {
    const { run, tree } = render({ variant: 'host', initialOpen: true });
    findButton(tree, (p) => p.children === 'Continuous').onClick();
    await flush();
    native.hear('focus mars');
    await flush(1500);
    native.hear('go to jupiter');
    await flush(1500);
    expect(bodies(run)).toEqual(['mars', 'jupiter']);
    expect(native.state.overlaps).toBe(0);
  });
});

describe('(c) two commands in one utterance', () => {
  it.each(['focus mars then go to jupiter', 'focus mars and go to jupiter', 'focus mars go to jupiter'])(
    '"%s" runs both in order, once each',
    async (words) => {
      const { run } = await openFromMenu();
      native.hear('focus mars');
      await vi.advanceTimersByTimeAsync(400);
      native.hear(words);
      native.hear(words);
      await flush(1500);
      expect(bodies(run)).toEqual(['mars', 'jupiter']);
    }
  );
});

describe('(d) leaving the app stops native listening', () => {
  it.each(['visibilitychange', 'pagehide'])('%s stops the plugin and ignores what follows', async (type) => {
    const { run } = await openFromMenu();
    const late = native.state.listeners.partialResults!;
    doc.hidden = true;
    listeners.get(type)!();
    await flush();
    expect(native.plugin.stop).toHaveBeenCalled();
    expect(native.state.running).toBe(false);
    expect(native.state.listeners).toEqual({});
    late({ matches: ['focus mars'] });
    expect(run).not.toHaveBeenCalled();
  });

  it('never starts the mic if the app is left while permission is pending', async () => {
    let answer!: (v: { speechRecognition: string }) => void;
    native.plugin.requestPermissions.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve))
    );
    await openFromMenu();
    listeners.get('pagehide')!();
    answer({ speechRecognition: 'granted' });
    await flush();
    expect(native.plugin.start).not.toHaveBeenCalled();
  });

  it('does not restart Continuous mode', async () => {
    const { tree } = render({ variant: 'host', initialOpen: true });
    findButton(tree, (p) => p.children === 'Continuous').onClick();
    await flush();
    listeners.get('pagehide')!();
    await flush(2000);
    expect(native.plugin.start).toHaveBeenCalledTimes(1);
  });
});

describe('(e) the website still uses web speech', () => {
  it('starts SpeechRecognition with the same settings and never touches the plugin', async () => {
    setUp('https:');
    const { run } = await openFromMenu();
    expect(webRecognitions).toHaveLength(1);
    expect(webRecognitions[0]).toMatchObject({
      lang: 'en-US', interimResults: true, maxAlternatives: 5, continuous: false,
    });
    expect(webRecognitions[0].start).toHaveBeenCalledTimes(1);
    webRecognitions[0].onresult({
      resultIndex: 0,
      results: [Object.assign([{ transcript: 'focus mars' }], { isFinal: true })],
    });
    expect(bodies(run)).toEqual(['mars']);
    for (const call of Object.values(native.plugin)) expect(call).not.toHaveBeenCalled();
  });
});

describe('two commands with a pause between them', () => {
  it.each([
    ['all the words so far', 'focus mars then go to jupiter'],
    ['only the words after the pause', 'then go to jupiter'],
  ])('runs both in order, once each, when iOS sends %s', async (_name, second) => {
    const { run } = await openFromMenu();
    native.hear('focus mars');
    await vi.advanceTimersByTimeAsync(1300);
    native.hear(second.replace(' go to jupiter', ''));
    await vi.advanceTimersByTimeAsync(1800);
    native.hear(second);
    native.hear(second);
    await flush(1500);
    expect(bodies(run)).toEqual(['mars', 'jupiter']);
    expect(native.state.running).toBe(false);
  });
});

describe('leaving and returning', () => {
  async function continuous() {
    const view = render({ variant: 'host', initialOpen: true });
    findButton(view.tree, (p) => p.children === 'Continuous').onClick();
    await flush();
    return view;
  }

  it('stops the mic, turns Continuous off and starts nothing on return', async () => {
    const { run } = await continuous();
    native.hear('focus mars');
    react.sets.length = 0;
    setActive(false);
    await flush();
    expect(react.sets).toContain(false);
    expect(native.state.running).toBe(false);
    expect(native.state.listeners).toEqual({});
    expect(vi.getTimerCount()).toBe(0);
    setActive(true);
    await flush(3000);
    expect(native.plugin.start).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it('cancels a Continuous restart that is waiting', async () => {
    await continuous();
    native.hear('focus mars');
    await vi.advanceTimersByTimeAsync(1650); // ended, restart not yet started
    setActive(false);
    setActive(true);
    await flush(3000);
    expect(native.plugin.start).toHaveBeenCalledTimes(1);
  });

  it('is not stopped by the iOS permission prompt, which makes the app inactive', async () => {
    let answer!: (v: { speechRecognition: string }) => void;
    native.plugin.requestPermissions.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve))
    );
    await openFromMenu();
    setActive(false);
    setActive(true);
    answer({ speechRecognition: 'granted' });
    await flush();
    expect(native.state.running).toBe(true);
  });
});

describe('the soundscape while the mic listens', () => {
  function soundscape(enabled: boolean) {
    const players: { paused: boolean }[] = [];
    vi.stubGlobal(
      'Audio',
      class {
        paused = true;
        volume = 0;
        play = async () => void (this.paused = false);
        pause = () => void (this.paused = true);
        constructor() {
          players.push(this);
        }
      }
    );
    const engine = new SpaceSoundscapeEngine();
    engine.applyState({ ...DEFAULT_SOUNDSCAPE_SETTINGS, enabled });
    return { engine, playing: () => players.filter((p) => !p.paused).length };
  }

  it('pauses, stays paused through a settings change, and resumes after', async () => {
    const { engine, playing } = soundscape(true);
    expect(playing()).toBe(2);
    await openFromMenu();
    expect(playing()).toBe(0);
    engine.applyState({ ...DEFAULT_SOUNDSCAPE_SETTINGS, enabled: true }, 'jupiter');
    expect(playing()).toBe(0);
    native.hear('focus mars');
    await flush(1500);
    expect(playing()).toBe(2);
    engine.dispose();
  });

  it('resumes when the app is left', async () => {
    const { engine, playing } = soundscape(true);
    await openFromMenu();
    setActive(false);
    await flush();
    expect(playing()).toBe(2);
    engine.dispose();
  });

  it('stays paused between Continuous tries', async () => {
    const { engine, playing } = soundscape(true);
    const view = render({ variant: 'host', initialOpen: true });
    findButton(view.tree, (p) => p.children === 'Continuous').onClick();
    await flush();
    native.hear('focus mars');
    await flush(1500);
    expect(native.plugin.start.mock.calls.length).toBeGreaterThan(1);
    expect(playing()).toBe(0);
    engine.dispose();
  });

  it('stays off if it was off before', async () => {
    const { engine, playing } = soundscape(false);
    await openFromMenu();
    native.hear('focus mars');
    await flush(1500);
    expect(playing()).toBe(0);
    engine.dispose();
  });
});
