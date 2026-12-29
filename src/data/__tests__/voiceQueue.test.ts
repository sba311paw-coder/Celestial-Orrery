import { createElement, type ReactElement } from 'react';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceCommandControl } from '../../components/VoiceCommandControl';
import { cameraArrived } from '../cameraArrival';
import { presentPhoneSheet, registerPhoneSheet, resetPhoneSheetsForTests } from '../phoneSheetStack';
import { matchCommands, splitCommands } from '../voiceMatch';

// There is no DOM here: run effects and hand out the ref by hand.
const react = vi.hoisted(() => ({ effects: [] as Array<() => unknown> }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => void react.effects.push(effect),
  useImperativeHandle: (ref: any, create: () => unknown) => {
    if (ref) ref.current = create();
  },
}));
// No DOM to portal into
vi.mock('react-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-dom')>()),
  createPortal: (node: unknown) => node,
}));
const native = vi.hoisted(() => ({ listeners: {} as Record<string, (data: any) => void> }));
vi.mock('@capacitor/app', () => ({
  App: { addListener: async () => ({ remove: async () => {} }) },
}));
vi.mock('@capacitor-community/speech-recognition', () => ({
  SpeechRecognition: {
    requestPermissions: async () => ({ speechRecognition: 'granted' }),
    addListener: async (name: string, fn: (data: any) => void) => {
      native.listeners[name] = fn;
      return { remove: async () => {} };
    },
    start: async () => {},
    stop: async () => {},
  },
}));

const MOVE_MS = 2000;
let log: string[] = [];
let target = '';

beforeEach(() => {
  vi.useFakeTimers();
  react.effects.length = 0;
  log = [];
  target = '';
  resetPhoneSheetsForTests();
  vi.stubGlobal('document', { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('window', {
    location: { protocol: 'capacitor:' },
    innerWidth: 390, // an upright iPhone, so the panel is a phone sheet
    innerHeight: 844,
    screen: { width: 390, height: 844 },
    setInterval,
    clearInterval,
    localStorage: { getItem: () => 'always', setItem: vi.fn(), removeItem: vi.fn() },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(async () => {
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function flush(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.dynamicImportSettled();
}

/** Says the words to the open panel. Each focus shows that body's card and flies for 2 seconds. */
async function say(words: string, { reportArrival = true, hide = false } = {}) {
  // The planet card, as HudBottomSheet registers it: a new title presents it again
  registerPhoneSheet({ id: 'card', parents: [], keep: true, fold: () => {}, close: () => {} }, false);
  const onExecuteAction = (action: any) => {
    log.push(`start ${action.bodyId}`);
    target = action.bodyId;
    // App presents the card from an effect, after it has drawn the new selection
    setTimeout(() => presentPhoneSheet('card'), 16);
    setTimeout(() => {
      log.push(`arrive ${action.bodyId}`);
      if (reportArrival) cameraArrived();
    }, MOVE_MS);
  };
  const ref: { current: any } = { current: null };
  const Probe = () =>
    (VoiceCommandControl as (p: any) => ReactElement)({ onExecuteAction, ref, variant: 'host', initialOpen: true });
  renderToStaticMarkup(createElement(Probe));
  react.effects.forEach((effect) => effect());
  ref.current.open();
  await flush(200);
  native.listeners.partialResults!({ matches: [words] });
  if (hide) {
    await flush(4000); // on the way to Jupiter
    (window.addEventListener as any).mock.calls.find(([type]: [string]) => type === 'pagehide')[1]();
  }
  await flush(30_000);
}

describe('two spoken commands in a row on the iPhone', () => {
  it.each(['focus mars then go to jupiter', 'focus mars and go to jupiter'])(
    '"%s" flies to Mars, then to Jupiter once Mars is reached',
    async (words) => {
      expect(splitCommands(words)).toEqual(['focus mars', 'go to jupiter']);
      expect(matchCommands([words]).map((m) => m.result.matched && m.result.action)).toMatchObject([
        { type: 'focus-body', bodyId: 'mars' },
        { type: 'focus-body', bodyId: 'jupiter' },
      ]);
      await say(words);
      expect(log).toEqual(['start mars', 'arrive mars', 'start jupiter', 'arrive jupiter']);
      expect(target).toBe('jupiter');
    }
  );

  it('runs three commands one after another', async () => {
    await say('focus mars then go to jupiter then focus saturn');
    expect(log).toEqual([
      'start mars', 'arrive mars', 'start jupiter', 'arrive jupiter', 'start saturn', 'arrive saturn',
    ]);
    expect(target).toBe('saturn');
  });

  it('still runs the second command if the 3D view never reports the arrival', async () => {
    await say('focus mars then go to jupiter', { reportArrival: false });
    expect(target).toBe('jupiter');
  });

  it('drops what is waiting when the app is left', async () => {
    await say('focus mars then go to jupiter then focus saturn', { hide: true });
    expect(target).toBe('jupiter');
    expect(log).not.toContain('start saturn');
  });

  it('hears about arrivals from the 3D view', () => {
    const viewport = readFileSync('src/components/OrreryViewport.tsx', 'utf8');
    expect(viewport).toMatch(/stepCameraFlightAndTracking\(\{[\s\S]{0,3000}cameraArrived\(\);/);
  });
});
