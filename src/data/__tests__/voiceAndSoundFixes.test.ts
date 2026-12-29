import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundscapeControl } from '../../components/SoundscapeControl';
import { VoiceCommandControl } from '../../components/VoiceCommandControl';
import { DEFAULT_SOUNDSCAPE_SETTINGS, SpaceSoundscapeEngine } from '../soundscapeEngine';

// There is no DOM here, so record what components set and run their effects by hand.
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
  };
});

const plugin = vi.hoisted(() => ({
  requestPermissions: vi.fn(async () => ({ speechRecognition: 'granted' })),
  addListener: vi.fn(async (_name: string, _fn: unknown) => ({ remove: async () => {} })),
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
}));
vi.mock('@capacitor-community/speech-recognition', () => ({ SpeechRecognition: plugin }));

/** Lets the native adapter load the plugin and call it. */
async function settle() {
  await vi.dynamicImportSettled();
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

afterEach(() => {
  vi.clearAllMocks();
  react.sets.length = 0;
  react.effects.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Device = 'web' | 'iphone' | 'ipad';

function setUp(device: Device) {
  const recognitions: any[] = [];
  function Recognition(this: any) {
    Object.assign(this, { start: vi.fn(), stop: vi.fn(), abort: vi.fn() });
    recognitions.push(this);
  }
  const listeners = new Map<string, () => void>();
  const doc = {
    hidden: false,
    addEventListener: (type: string, fn: () => void) => void listeners.set(type, fn),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal('window', {
    location: { protocol: device === 'web' ? 'https:' : 'capacitor:' },
    screen: device === 'iphone' ? { width: 390, height: 844 } : { width: 820, height: 1180 },
    SpeechRecognition: Recognition,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  const setVisibility = (hidden: boolean) => {
    doc.hidden = hidden;
    listeners.get('visibilitychange')?.();
  };
  return { recognitions, doc, setVisibility };
}

function findButton(node: ReactNode, match: (props: any) => boolean): any {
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

/** Renders the control and returns the markup and element tree, so buttons can be clicked. */
function renderVoice(props: Record<string, unknown> = {}) {
  let tree: ReactNode = null;
  const Probe = () => {
    tree = (VoiceCommandControl as (p: any) => ReactNode)({ onExecuteAction: vi.fn(), ...props });
    return tree as ReactElement;
  };
  const html = renderToStaticMarkup(createElement(Probe));
  return { html, tree: tree as ReactNode };
}

/** Taps Voice, then lets the mic start: it waits until the panel is on screen. */
function tapVoice() {
  vi.useFakeTimers();
  findButton(renderVoice().tree, (p) => String(p['aria-label']).startsWith('Voice muted')).onClick();
  vi.runAllTimers();
}

const messages = () => react.sets.filter((v): v is string => typeof v === 'string' && v.includes(' '));

describe('item 1: the app has no microphone screen of its own', () => {
  it('goes straight to the iOS prompt on tapping Voice', async () => {
    const { recognitions } = setUp('iphone');
    tapVoice();
    await settle();
    expect(plugin.requestPermissions).toHaveBeenCalledTimes(1);
    expect(recognitions).toHaveLength(0);
  });

  it('shows no Allow choices or Change link in the app', () => {
    setUp('iphone');
    const { html } = renderVoice({ initialOpen: true, initialShowPermissionPrompt: true });
    expect(html).not.toContain('Allow one time');
    expect(html).not.toContain('Do not allow');
    expect(html).not.toContain('>Change<');
    expect(html).toContain('Speak Command');
  });

  it('starts listening from Speak Command in the app', async () => {
    setUp('ipad');
    const { tree } = renderVoice({ initialOpen: true });
    findButton(tree, (p) => String(p.className).includes('flex-1 flex')).onClick();
    await settle();
    expect(plugin.start).toHaveBeenCalledTimes(1);
  });

  it('keeps the screen on the website', () => {
    const { recognitions } = setUp('web');
    tapVoice();
    expect(recognitions).toHaveLength(0);
    const { html } = renderVoice({ initialOpen: true, initialShowPermissionPrompt: true });
    expect(html).toContain('Allow one time');
  });
});

describe('item 2: soundscape on iPhone, where volume stays locked at 1', () => {
  function lockedAudio() {
    const players: any[] = [];
    vi.stubGlobal(
      'Audio',
      class {
        paused = true;
        play = vi.fn(async () => void (this.paused = false));
        pause = vi.fn(() => void (this.paused = true));
        get volume() {
          return 1;
        }
        set volume(_v: number) {}
        constructor() {
          players.push(this);
        }
      }
    );
    vi.useFakeTimers();
    vi.stubGlobal('window', { setInterval, clearInterval });
    return players;
  }
  const on = { ...DEFAULT_SOUNDSCAPE_SETTINGS, enabled: true };

  it('pauses a layer as soon as it is switched off, and no fade timer is left', () => {
    const players = lockedAudio();
    const engine = new SpaceSoundscapeEngine();
    engine.applyState(on);
    vi.advanceTimersByTime(100);
    expect(vi.getTimerCount()).toBe(0);

    engine.applyState({ ...on, martianWind: false });
    expect(players[0].pause).toHaveBeenCalled();
    expect(players[1].pause).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(vi.getTimerCount()).toBe(0);

    engine.applyState({ ...on, enabled: false });
    expect(players[1].pause).toHaveBeenCalled();
  });

  it.each([
    ['iphone', false],
    ['ipad', true],
    ['web', true],
  ] as const)('volume slider on %s: %s', (device, shown) => {
    setUp(device);
    const noop = () => {};
    const html = renderToStaticMarkup(
      createElement(SoundscapeControl, {
        initialOpen: true,
        settings: on,
        onToggleMaster: noop,
        onChangeVolume: noop,
        onToggleLayer: noop,
        onEnableAllLayers: noop,
        onMuteAll: noop,
      })
    );
    expect(html).toContain('Enable All');
    expect(html.includes('soundscape-master-volume')).toBe(shown);
  });
});

describe('item 10: voice error wording', () => {
    it('never mentions a browser in the app', async () => {
    setUp('iphone');
    plugin.requestPermissions.mockResolvedValueOnce({ speechRecognition: 'denied' });
    tapVoice();
    await settle();
    plugin.start.mockRejectedValueOnce(new Error('Unknown error occured'));
    tapVoice();
    await vi.advanceTimersByTimeAsync(2000);
    await settle();
    expect(messages()).toHaveLength(2);
    for (const message of messages()) expect(message).not.toMatch(/browser/i);
    expect(messages()[0]).toContain('Allow Microphone and Speech Recognition for Orrery in Settings');
  });

  it('keeps the browser wording on the website', () => {
    const { recognitions } = setUp('web');
    const { tree } = renderVoice({ initialOpen: true, initialShowPermissionPrompt: true });
    findButton(tree, (p) => String(p.className).includes('bg-cyan-500/18')).onClick();
    recognitions[0].onerror({ error: 'not-allowed' });
    expect(messages()[0]).toMatch(/^Browser microphone permission was denied/);
  });
});

describe('item 18: listening stops in the background', () => {
  // The app's side of this is covered in nativeSpeech.test.ts
  it('stops when hidden and stays stopped on return (web)', () => {
    const device: Device = 'web';
    const { recognitions, doc, setVisibility } = setUp(device);
    vi.stubGlobal('document', doc);
    const { tree } = renderVoice({ initialOpen: true, initialShowPermissionPrompt: true });
    const listen = findButton(tree, (p) =>
      String(p.className).includes('bg-cyan-500/18')
    );
    react.effects.forEach((effect) => effect());
    listen.onClick();

    setVisibility(true);
    expect(recognitions[0].abort).toHaveBeenCalledTimes(1); // abort, not stop: nothing more is heard
    expect(recognitions[0].onend).toBeNull(); // nothing left to restart it
    setVisibility(false);
    expect(recognitions).toHaveLength(1);
    expect(recognitions[0].start).toHaveBeenCalledTimes(1);
  });
});
