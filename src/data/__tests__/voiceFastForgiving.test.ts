import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceCommandControl } from '../../components/VoiceCommandControl';
import { cameraArrived } from '../cameraArrival';

// There is no DOM here, so record what the component sets.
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

let recognitions: any[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  recognitions = [];
  react.sets.length = 0;
  react.effects.length = 0;
  function Recognition(this: any) {
    Object.assign(this, { start: vi.fn(), stop: vi.fn(), abort: vi.fn() });
    recognitions.push(this);
  }
  vi.stubGlobal('window', {
    // The website's web speech; the app's plugin is covered in nativeSpeech.test.ts
    location: { protocol: 'https:' },
    screen: { width: 390, height: 844 },
    localStorage: { getItem: () => 'always', setItem: vi.fn(), removeItem: vi.fn() },
    SpeechRecognition: Recognition,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(() => {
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

function tapMenuVoice() {
  // Every camera move is over at once; voiceQueue.test.ts covers the slow ones
  const onExecuteAction = vi.fn((_action?: any) => cameraArrived());
  let tree: ReactNode = null;
  const Probe = () => {
    tree = (VoiceCommandControl as (p: any) => ReactNode)({ variant: 'menu', onExecuteAction });
    return tree as ReactElement;
  };
  renderToStaticMarkup(createElement(Probe));
  findButton(tree, (p) => String(p['aria-label']).startsWith('Voice muted')).onClick();
  return onExecuteAction;
}

function listen() {
  const run = tapMenuVoice();
  vi.runAllTimers();
  return { run, rec: recognitions[0] };
}

/** A speech result event; each result is its list of guesses, best first. */
const speech = (isFinal: boolean, ...guesses: string[]) => ({
  resultIndex: 0,
  results: [Object.assign(guesses.map((transcript) => ({ transcript })), { isFinal })],
});

const bodies = (run: ReturnType<typeof vi.fn>) => run.mock.calls.map(([a]) => a.moonId ?? a.bodyId ?? a.type);
const shown = () => react.sets.map((v: any) => v?.summary).filter(Boolean);

describe('(a) forgiving matching', () => {
  it.each(['focus marks', 'focus mass', 'focus march', "focus mars's"])('"%s" goes to Mars', (heard) => {
    const { run, rec } = listen();
    rec.onresult(speech(true, heard));
    expect(bodies(run)).toEqual(['mars']);
    expect(shown()).toEqual([`Heard "${heard}", going to Mars.`]);
  });

  it.each([
    ['go to jupyter', 'jupiter'],
    ['focus venous', 'venus'],
    ['focus neptun', 'neptune'],
    ['go to satern', 'saturn'],
    ['focus mune', 'moon'],
  ])('"%s" goes to %s', (heard, id) => {
    const { run, rec } = listen();
    rec.onresult(speech(true, heard));
    expect(bodies(run)).toEqual([id]);
  });

  it('asks for 5 guesses and uses a later one when the first matches nothing', () => {
    const { run, rec } = listen();
    expect(rec.maxAlternatives).toBe(5);
    rec.onresult(speech(true, 'order a pizza', 'focus saturn'));
    expect(bodies(run)).toEqual(['saturn']);
  });

  it('lets an exact guess beat an earlier sound-alike', () => {
    const { run, rec } = listen();
    rec.onresult(speech(true, 'focus marks', 'focus venus'));
    expect(bodies(run)).toEqual(['venus']);
  });

  it.each(['to the', 'see you soon', 'all done', 'look at the stars'])('"%s" moves nothing', (heard) => {
    const { run, rec } = listen();
    rec.onresult(speech(true, heard));
    expect(run).not.toHaveBeenCalled();
  });
});

describe('(b) interim results', () => {
  it('runs a full command at once, and only once', () => {
    const { run, rec } = listen();
    expect(rec.interimResults).toBe(true);
    rec.onresult(speech(false, 'focus mars'));
    expect(bodies(run)).toEqual(['mars']);
    rec.onresult(speech(false, 'focus mars please'));
    rec.onresult(speech(true, 'focus mars please'));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs the next utterance in a continuous session', () => {
    const { run, rec } = listen();
    const first = speech(true, 'focus mars').results[0];
    rec.onresult(speech(false, 'focus mars'));
    rec.onresult({ resultIndex: 0, results: [first] });
    rec.onresult({ resultIndex: 1, results: [first, speech(false, 'focus venus').results[0]] });
    expect(bodies(run)).toEqual(['mars', 'venus']);
  });

  // Each of these starts a longer, different command
  it.each([
    'stop', 'next', 'zoom out', 'go to voyager', 'go to earth', 'go to trappist 1',
    'show solar', 'play', 'mars', 'marks',
    'soundscape', 'transit alerts', 'mars wind', 'black hole',
  ])('waits for the final result after "%s"', (heard) => {
    const { run, rec } = listen();
    rec.onresult(speech(false, heard));
    expect(run).not.toHaveBeenCalled();
  });

  it('runs the longer command once it is complete', () => {
    const { run, rec } = listen();
    rec.onresult(speech(false, 'zoom out'));
    rec.onresult(speech(true, 'zoom out all'));
    expect(run.mock.calls.map(([a]) => a.type)).toEqual(['open-galaxy-view']);
  });
});

describe('(c) the panel shows before the mic starts', () => {
  it('opens the panel in the tap and starts the mic afterwards', () => {
    tapMenuVoice();
    expect(react.sets).toContain(true);
    expect(recognitions).toHaveLength(0);
    vi.runAllTimers();
    expect(recognitions[0].start).toHaveBeenCalledTimes(1);
  });

  it('does not start the mic if the app is hidden first', () => {
    const listeners = new Map<string, () => void>();
    const doc = {
      hidden: false,
      addEventListener: (type: string, fn: () => void) => void listeners.set(type, fn),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('document', doc);
    tapMenuVoice();
    react.effects.forEach((effect) => effect());
    doc.hidden = true;
    listeners.get('visibilitychange')!();
    vi.runAllTimers();
    expect(recognitions).toHaveLength(0);
  });

  it('App does not lazy-load the Voice control', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toContain("import { VoiceCommandControl } from './components/VoiceCommandControl';");
    expect(app).not.toContain("import('./components/VoiceCommandControl')");
  });
});
