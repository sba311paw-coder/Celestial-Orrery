import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceCommandControl } from '../../components/VoiceCommandControl';
import { cameraArrived } from '../cameraArrival';
import { splitCommands } from '../voiceMatch';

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

let recognitions: any[] = [];
let listeners = new Map<string, () => void>();
let doc: any;
const getUserMedia = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  recognitions = [];
  listeners = new Map();
  react.sets.length = 0;
  react.effects.length = 0;
  function Recognition(this: any) {
    Object.assign(this, { start: vi.fn(), stop: vi.fn(), abort: vi.fn() });
    recognitions.push(this);
  }
  const addEventListener = (type: string, fn: () => void) => void listeners.set(type, fn);
  doc = { hidden: false, addEventListener, removeEventListener: vi.fn() };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('window', {
    // The website's web speech; the app's plugin is covered in nativeSpeech.test.ts
    location: { protocol: 'https:' },
    screen: { width: 390, height: 844 },
    localStorage: { getItem: () => 'always', setItem: vi.fn(), removeItem: vi.fn() },
    SpeechRecognition: Recognition,
    addEventListener,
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

function render(props: Record<string, unknown> = {}) {
  // Every camera move is over at once; voiceQueue.test.ts covers the slow ones
  const run = vi.fn((_action?: any) => cameraArrived());
  const ref: { current: any } = { current: null };
  let tree: ReactNode = null;
  const Probe = () => {
    tree = (VoiceCommandControl as (p: any) => ReactNode)({ onExecuteAction: run, ref, ...props });
    return tree as ReactElement;
  };
  const html = renderToStaticMarkup(createElement(Probe));
  react.effects.forEach((effect) => effect());
  return { run, ref, html, tree: tree as ReactNode };
}

/** The panel the Menu opens, with one listening try started. */
function openFromMenu() {
  const view = render({ variant: 'host' });
  view.ref.current.open();
  vi.advanceTimersByTime(20);
  return view;
}

const result = (isFinal: boolean, transcript: string) => Object.assign([{ transcript }], { isFinal });
const hear = (rec: any, ...results: ReturnType<typeof result>[]) =>
  rec.onresult?.({ resultIndex: 0, results });
const bodies = (run: ReturnType<typeof vi.fn>) => run.mock.calls.map(([a]) => a.bodyId ?? a.type);

describe('(a) three tries in a row from the Menu', () => {
  it('runs each command on a fresh recognizer, even if the last try never ended', () => {
    const { run, ref } = openFromMenu();
    hear(recognitions[0], result(true, 'focus mars'));
    for (const [i, words] of [[1, 'go to jupiter'], [2, 'focus venus']] as const) {
      ref.current.open();
      vi.advanceTimersByTime(20);
      expect(recognitions).toHaveLength(i + 1);
      expect(recognitions[i - 1].abort).toHaveBeenCalled();
      expect(recognitions[i - 1].onresult).toBeNull();
      hear(recognitions[i], result(true, words));
    }
    expect(bodies(run)).toEqual(['mars', 'jupiter', 'venus']);
  });

  it('runs later commands that iOS adds to the same result', () => {
    const { run } = openFromMenu();
    hear(recognitions[0], result(false, 'focus mars'));
    hear(recognitions[0], result(false, 'focus mars go to jupiter'));
    hear(recognitions[0], result(false, 'focus mars go to jupiter focus venus'));
    vi.advanceTimersByTime(500);
    expect(bodies(run)).toEqual(['mars', 'jupiter', 'venus']);
  });

  it('runs commands after a Continuous restart, on a new recognizer', () => {
    const { run, tree } = render({ variant: 'host', initialOpen: true });
    findButton(tree, (p) => p.children === 'Continuous').onClick();
    vi.advanceTimersByTime(20);
    hear(recognitions[0], result(true, 'focus mars'));
    recognitions[0].onend();
    vi.advanceTimersByTime(500);
    expect(recognitions).toHaveLength(2);
    hear(recognitions[1], result(true, 'go to jupiter'));
    expect(bodies(run)).toEqual(['mars', 'jupiter']);
  });

  it('ends a try that iOS leaves open, so it does not stay on Listening', () => {
    const { run } = openFromMenu();
    hear(recognitions[0], result(false, 'mars')); // held back for a final result
    vi.advanceTimersByTime(2000);
    expect(recognitions[0].stop).toHaveBeenCalled();
    hear(recognitions[0], result(true, 'mars'));
    expect(bodies(run)).toEqual(['mars']);
    react.sets.length = 0;
    vi.advanceTimersByTime(1500);
    expect(react.sets).toContain(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('(b) two commands in one utterance', () => {
  it.each(['focus mars then go to jupiter', 'focus mars and go to jupiter', 'focus mars go to jupiter'])(
    '"%s" runs both in order, each once',
    (words) => {
      const { run } = openFromMenu();
      hear(recognitions[0], result(false, words));
      hear(recognitions[0], result(false, words));
      hear(recognitions[0], result(true, words));
      vi.advanceTimersByTime(500);
      expect(bodies(run)).toEqual(['mars', 'jupiter']);
    }
  );

  it('splits only where a command ends', () => {
    expect(splitCommands('focus mars then go to jupiter')).toEqual(['focus mars', 'go to jupiter']);
    expect(splitCommands('next stop')).toEqual(['next stop']);
    expect(splitCommands('please show labels')).toEqual(['please show labels']);
  });

  it('does not run the second command after the app is left', () => {
    const { run } = openFromMenu();
    run.mockImplementation(() => {}); // still on the way to Mars
    hear(recognitions[0], result(true, 'focus mars then go to jupiter'));
    listeners.get('pagehide')!();
    vi.advanceTimersByTime(500);
    expect(bodies(run)).toEqual(['mars']);
  });
});

describe('(c) leaving the app stops recognition fully', () => {
  it.each(['visibilitychange', 'pagehide'])('%s aborts and clears every timer', (type) => {
    openFromMenu();
    hear(recognitions[0], result(false, 'mars'));
    doc.hidden = true;
    listeners.get(type)!();
    expect(recognitions[0].abort).toHaveBeenCalledTimes(1);
    expect(recognitions[0].onend).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    // The app opens no mic track of its own, so abort() is what releases the mic
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('cancels a Continuous restart that is waiting', () => {
    const { tree } = render({ variant: 'host', initialOpen: true });
    findButton(tree, (p) => p.children === 'Continuous').onClick();
    vi.advanceTimersByTime(20);
    recognitions[0].onend();
    listeners.get('pagehide')!();
    vi.advanceTimersByTime(1000);
    expect(recognitions).toHaveLength(1);
  });
});

describe('(d) the Continuous button', () => {
  it('changes on the same tap and starts the mic after the repaint', () => {
    const { tree } = render({ variant: 'host', initialOpen: true });
    react.sets.length = 0;
    findButton(tree, (p) => p.children === 'Continuous').onClick();
    expect(react.sets).toContain(true);
    expect(recognitions).toHaveLength(0);
    vi.advanceTimersByTime(20);
    expect(recognitions[0].continuous).toBe(true);
  });
});

describe('(e) Voice in the Menu', () => {
  it('only asks the app to open Voice, without a panel inside the Menu', () => {
    const onMenuTap = vi.fn();
    const { tree } = render({ variant: 'menu', onMenuTap });
    findButton(tree, (p) => p.role === 'menuitem').onClick();
    vi.runAllTimers();
    expect(onMenuTap).toHaveBeenCalledTimes(1);
    expect(recognitions).toHaveLength(0);
    expect(react.sets).not.toContain(true);
  });

  it('closes the Menu before opening the one panel outside it', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    expect(app).toMatch(/setToolsMenuOpen\(false\);\s*voiceHostRef\.current\?\.open\(\);/);
    expect(app.match(/onMenuTap=\{openVoiceFromMenu\}/g)).toHaveLength(3);
    expect(app.match(/variant="host"/g)).toHaveLength(1);
  });

  it.each(['host', 'header'])('gives the %s panel a solid background', (variant) => {
    const { html } = render({ variant, initialOpen: true });
    expect(html).toMatch(/aria-label="Voice Command Console"/);
    expect(html).toContain('style="background-color:#070b14"');
  });
});
