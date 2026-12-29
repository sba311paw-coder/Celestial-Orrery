/**
 * One listening try. In the iOS app this is Apple's speech recognition, through the
 * native plugin; on the website it is the browser's SpeechRecognition.
 */
import { registerPlugin } from '@capacitor/core';
import { isNativeApp } from './viewEvent';

/** The guesses for one stretch of speech, best first. */
export type SpeechResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };

export interface SpeechHandlers {
  onStart: () => void;
  onResult: (results: SpeechResult[]) => void;
  /** The web speech error codes, plus 'start-failed'. */
  onError: (error: string) => void;
  onEnd: () => void;
}

export interface SpeechSession {
  /** Throws on the website if the mic cannot be started. */
  start: () => void;
  /** Finishes the try: the final result, if any, then onEnd. */
  stop: () => void;
  /** Lets go of the mic at once. No handler is called afterwards. */
  abort: () => void;
}

interface WebRecognition {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onresult: ((ev: { results: ArrayLike<SpeechResult> }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const LANGUAGE = 'en-US';
const MAX_GUESSES = 5;
// How long to wait for Apple to say it has finished, before moving on regardless
const FINISH_WAIT_MS = 1000;

function webRecognitionCtor(): (new () => WebRecognition) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => WebRecognition;
    webkitSpeechRecognition?: new () => WebRecognition;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechAvailable(): boolean {
  return isNativeApp() || webRecognitionCtor() !== null;
}

/** Null when this browser has no speech recognition. */
export function createSpeechSession(
  handlers: SpeechHandlers,
  options: { continuous: boolean }
): SpeechSession | null {
  if (isNativeApp()) return nativeSession(handlers);
  const Ctor = webRecognitionCtor();
  return Ctor ? webSession(new Ctor(), handlers, options.continuous) : null;
}

function webSession(
  recognition: WebRecognition,
  handlers: SpeechHandlers,
  continuous: boolean
): SpeechSession {
  recognition.lang = LANGUAGE;
  recognition.interimResults = true;
  recognition.maxAlternatives = MAX_GUESSES;
  recognition.continuous = continuous;
  recognition.onstart = () => handlers.onStart();
  // iOS may keep adding to one result, so pass them all on, whatever resultIndex says
  recognition.onresult = (event) =>
    handlers.onResult(Array.from({ length: event.results.length }, (_, i) => event.results[i]));
  recognition.onerror = (event) => handlers.onError(event.error);
  recognition.onend = () => handlers.onEnd();

  return {
    start: () => recognition.start(),
    stop: () => recognition.stop(),
    abort: () => {
      recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
      recognition.abort();
    },
  };
}

// The next try waits for this, so two never hold the plugin at once
let released: Promise<void> = Promise.resolve();

/** Resolves once the last try has let go of the mic. */
export const whenMicReleased = (): Promise<void> => released;

// iOS marks the app inactive while its own permission prompt is up
let askingPermission = false;

/** Calls back when the iOS app stops being active. Returns the way to stop watching. */
export function onAppInactive(leave: () => void): () => void {
  let stopped = false;
  let remove: (() => Promise<void>) | undefined;
  void import('@capacitor/app')
    .then(async ({ App }) => {
      const handle = await App.addListener('appStateChange', ({ isActive }) => {
        if (!stopped && !isActive && !askingPermission) leave();
      });
      if (stopped) await handle.remove();
      else remove = () => handle.remove();
    })
    .catch(() => {});
  return () => {
    stopped = true;
    void remove?.();
  };
}

// Our own plugin, in SceneDelegate.swift
const AudioMode = registerPlugin<{ playback: () => Promise<void> }>('AudioMode');

/**
 * The plugin keeps listening until told to stop and never says which result is the
 * last one, so the latest words become the final result when the try ends.
 */
function nativeSession(handlers: SpeechHandlers): SpeechSession {
  let cancelled = false; // aborted: say nothing more
  let finishing = false;
  let heard: string[] = [];
  // After a pause iOS may send only the new words, so what came before is kept here
  let before = '';
  let lastWords = '';
  let taskDone = false; // Apple's recognition task has ended
  let stopsSeen = 0;
  let onTaskDone = () => {};
  let started: Promise<void> = Promise.resolve();
  let release: Promise<void> | null = null;
  let stopPlugin: (() => Promise<void>) | null = null;
  const handles: { remove: () => Promise<void> }[] = [];

  /** Stops the plugin, waits until it has really finished, then stops listening to it. */
  const letGo = (): Promise<void> => {
    if (release) return release;
    release = started
      .then(async () => {
        if (stopPlugin && !taskDone) {
          // stop() reports "stopped" itself; the second report is the task finishing
          const done = new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, FINISH_WAIT_MS);
            onTaskDone = () => {
              clearTimeout(timer);
              resolve();
            };
          });
          await stopPlugin();
          await done;
        }
        await Promise.all(handles.splice(0).map((handle) => handle.remove()));
        // The plugin leaves iOS in its recording mode, which changes how audio plays
        if (stopPlugin) await AudioMode.playback().catch(() => {});
      })
      .catch(() => {});
    released = release;
    return release;
  };

  const finish = () => {
    if (finishing || cancelled) return;
    finishing = true;
    void letGo().then(() => {
      if (cancelled) return;
      if (heard.length) {
        const guesses = heard.map((transcript) => ({ transcript }));
        handlers.onResult([Object.assign(guesses, { isFinal: true })]);
      } else {
        handlers.onError('no-speech');
      }
      // The result may have closed this session already
      if (!cancelled) handlers.onEnd();
    });
  };

  const fail = (error: string) => {
    if (cancelled) return;
    handlers.onError(error);
    void letGo();
    if (!cancelled) handlers.onEnd();
  };

  const run = async (previous: Promise<void>) => {
    await previous;
    if (cancelled) return;
    // Returned from an async function the plugin would be taken for a promise, so keep it here
    const { SpeechRecognition } = await import('@capacitor-community/speech-recognition');
    askingPermission = true;
    const permission = await SpeechRecognition.requestPermissions().finally(() => {
      askingPermission = false;
    });
    if (cancelled) return;
    if (permission.speechRecognition !== 'granted') throw new Error('denied');

    handles.push(
      await SpeechRecognition.addListener('partialResults', ({ matches }) => {
        if (cancelled || !matches?.length) return;
        const joined = /^\s*(then|and)\b/i;
        if (!joined.test(matches[0])) before = '';
        else if (!before && !joined.test(lastWords)) before = lastWords;
        lastWords = matches[0];
        heard = before ? matches.map((words) => `${before} ${words}`) : matches;
        if (finishing) return;
        const guesses = heard.map((transcript) => ({ transcript }));
        handlers.onResult([Object.assign(guesses, { isFinal: false })]);
      }),
      await SpeechRecognition.addListener('listeningState', ({ status }) => {
        if (status !== 'stopped') return;
        if (finishing || cancelled) {
          if (++stopsSeen === 2) onTaskDone();
        } else {
          // Apple ended the try by itself
          taskDone = true;
          finish();
        }
      })
    );
    if (cancelled) return;

    stopPlugin = () => SpeechRecognition.stop();
    await SpeechRecognition.start({
      language: LANGUAGE,
      maxResults: MAX_GUESSES,
      partialResults: true,
      popup: false,
    });
    if (!cancelled && !finishing) handlers.onStart();
  };

  return {
    start: () => {
      const running = run(released);
      started = running.catch(() => {});
      running.catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        fail(/denied|permission/i.test(message) ? 'not-allowed' : 'start-failed');
      });
    },
    stop: finish,
    abort: () => {
      if (cancelled) return;
      cancelled = true;
      void letGo();
    },
  };
}
