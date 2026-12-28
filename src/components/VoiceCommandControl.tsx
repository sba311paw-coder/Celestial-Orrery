import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { unfoldPhoneSheet } from '../data/phoneSheetStack';
import { phonePopoverPlacement, usePhoneSheet } from './SheetFold';
import {
  CheckCircle2,
  CornerDownLeft,
  Mic,
  MicOff,
  Radio,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  canRunEarly,
  describeHeard,
  endsWithJoiner,
  matchCommands,
  type SpokenMatch,
} from '../data/voiceMatch';
import {
  parseVoiceCommand,
  VOICE_COMMAND_EXAMPLES,
  VoiceCommandAction,
  VoiceCommandResult,
} from '../data/voiceCommands';
import {
  createSpeechSession,
  isSpeechAvailable,
  onAppInactive,
  whenMicReleased,
  type SpeechResult,
  type SpeechSession,
} from '../native/speechAdapter';
import { holdSoundscape, releaseSoundscape } from '../data/soundscapeEngine';
import { afterCameraMove } from '../data/cameraArrival';
import { isNativeApp } from '../native/viewEvent';

export type VoicePermissionPreference = 'unset' | 'once' | 'always' | 'denied';

const VOICE_PERMISSION_STORAGE_KEY = 'celestial-orrery-voice-permission';

function loadStoredVoicePermission(): VoicePermissionPreference {
  if (typeof window === 'undefined') return 'unset';
  try {
    const raw = window.localStorage.getItem(VOICE_PERMISSION_STORAGE_KEY);
    if (raw === 'always' || raw === 'denied') return raw;
  } catch {
    // Ignore storage restrictions
  }
  return 'unset';
}

function saveStoredVoicePermission(pref: VoicePermissionPreference): void {
  if (typeof window === 'undefined') return;
  try {
    if (pref === 'always' || pref === 'denied') {
      window.localStorage.setItem(VOICE_PERMISSION_STORAGE_KEY, pref);
    } else {
      window.localStorage.removeItem(VOICE_PERMISSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export type VoiceTriggerAction =
  | 'stop'
  | 'open-and-listen'
  | 'open-and-prompt'
  | 'show-prompt'
  | 'close';

export function resolveVoiceTriggerClickAction(state: {
  isListening: boolean;
  panelOpen: boolean;
  permissionMode: VoicePermissionPreference;
  showPermissionPrompt: boolean;
  speechSupported: boolean;
}): VoiceTriggerAction {
  if (state.isListening) return 'stop';
  if (!state.panelOpen) {
    if (state.permissionMode === 'always' && state.speechSupported) {
      return 'open-and-listen';
    }
    return 'open-and-prompt';
  }
  if (state.permissionMode !== 'always' && !state.showPermissionPrompt) {
    return 'show-prompt';
  }
  return 'close';
}

// Silence after speech before a try is closed: iOS does not always end one itself
const QUIET_MS = 2000;
// Time for the final result to arrive once asked to stop
const FINAL_WAIT_MS = 1500;
const RESTART_MS = 250;
// In the app, how long to wait for more words after a command before running what was said
const AFTER_COMMAND_MS = 1500;
// In the app, how long to wait for the first word
const NO_SPEECH_MS = 8000;
// Lets the app apply one command before the next one in the same utterance
const NEXT_COMMAND_MS = 100;
// Longer than any camera move, for when the 3D view never reports the arrival
const ARRIVAL_WAIT_MS = 8000;
const movesCamera = ({ type }: VoiceCommandAction) =>
  type.startsWith('focus-') ||
  ['select-system', 'reset-overview', 'open-galaxy-view', 'center-galaxy-position'].includes(type);

// Only one voice panel may be open, whichever button opened it
const openPanels = new Set<() => void>();

export interface VoiceCommandHandle {
  /** Shows the panel and starts a new try. */
  open: () => void;
}

interface VoiceCommandControlProps {
  onExecuteAction: (action: VoiceCommandAction) => void;
  compact?: boolean;
  /** 'menu' is a Menu row, 'host' is the panel that row opens, with no button of its own. */
  variant?: 'header' | 'menu' | 'host';
  ref?: React.Ref<VoiceCommandHandle>;
  /** Menu row only: the app closes the Menu and opens the host panel. */
  onMenuTap?: () => void;
  initialOpen?: boolean;
  initialShowPermissionPrompt?: boolean;
}

export const VoiceCommandControl: React.FC<VoiceCommandControlProps> = ({
  onExecuteAction,
  compact = false,
  variant = 'header',
  initialOpen = false,
  initialShowPermissionPrompt = false,
  ref,
  onMenuTap,
}) => {
  const [panelOpen, setPanelOpen] = useState(initialOpen);
  const [permissionMode, setPermissionMode] = useState<VoicePermissionPreference>(() =>
    loadStoredVoicePermission()
  );
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(initialShowPermissionPrompt);
  const [isListening, setIsListening] = useState(false);
  const [continuousMode, setContinuousMode] = useState(false);
  const [spokenFeedback, setSpokenFeedback] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [typedCommand, setTypedCommand] = useState('');
  const [lastResult, setLastResult] = useState<VoiceCommandResult | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechSession | null>(null);
  const continuousModeRef = useRef(continuousMode);
  const permissionModeRef = useRef(permissionMode);
  const shouldKeepListeningRef = useRef(false);
  const cancelPendingStartRef = useRef<(() => void) | null>(null);
  const quietTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Commands waiting their turn, and how to stop waiting for the one that just ran
  const queueRef = useRef<{ action: VoiceCommandAction; summary: string }[]>([]);
  const stopWaitingRef = useRef<(() => void) | null>(null);
  // In the app: runs the commands heard so far that are waiting for the speech to end
  const runWaitingRef = useRef<(() => void) | null>(null);
  const soundscapeOwnerRef = useRef({});
  // A session outlives renders, so it calls the handlers of the latest one
  const executeRef = useRef<(action: VoiceCommandAction, summary: string) => void>(() => {});
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);

  const speechSupported = isSpeechAvailable();
  // In the app iOS asks for the microphone itself, so there is no screen of ours first
  const inApp = isNativeApp();
  const isMuted = !isListening;

  useEffect(() => {
    continuousModeRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    permissionModeRef.current = permissionMode;
  }, [permissionMode]);

  const speakResponse = useCallback(
    (text: string) => {
      if (!spokenFeedback || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore TTS restrictions
      }
    },
    [spokenFeedback]
  );

  /** Forgets the commands still waiting their turn. */
  const clearQueue = useCallback(() => {
    queueRef.current = [];
    stopWaitingRef.current?.();
    stopWaitingRef.current = null;
  }, []);

  /** Runs the next waiting command; the one after starts once this one's camera move is over. */
  const runNext = useCallback(() => {
    if (stopWaitingRef.current) return;
    const next = queueRef.current.shift();
    if (!next) return;
    const done = () => {
      stopWaitingRef.current = null;
      runNext();
    };
    // Start waiting first, so an instant arrival is not missed
    if (movesCamera(next.action)) {
      stopWaitingRef.current = afterCameraMove(done, ARRIVAL_WAIT_MS);
    } else {
      const timer = setTimeout(done, NEXT_COMMAND_MS);
      stopWaitingRef.current = () => clearTimeout(timer);
    }
    executeRef.current(next.action, next.summary);
  }, []);

  const runTranscript = useCallback(
    (rawText: string) => {
      clearQueue();
      const result = parseVoiceCommand(rawText);
      setLastResult(result);
      if (result.matched) {
        onExecuteAction(result.action);
        speakResponse(result.summary);
      }
    },
    [clearQueue, onExecuteAction, speakResponse]
  );

  executeRef.current = (action, summary) => {
    onExecuteAction(action);
    speakResponse(summary);
  };

  const cancelPendingStart = useCallback(() => {
    cancelPendingStartRef.current?.();
    cancelPendingStartRef.current = null;
  }, []);

  /**
   * Starting the mic can hold up the page for a moment, so let the panel paint first:
   * the frame callback runs just before the paint, the timeout just after it.
   */
  const startAfterPanelShows = (start: () => void) => {
    cancelPendingStart();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      timer = setTimeout(start, 0);
    };
    const frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(later) : undefined;
    if (frame === undefined) later();
    cancelPendingStartRef.current = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  };

  /** Runs the matched commands in order and says what was heard. */
  const runSpoken = useCallback((matches: SpokenMatch[]) => {
    const first = matches[0].result;
    if (!first.matched) return;
    setLastResult({ ...first, transcript: '', summary: matches.map(describeHeard).join(' ') });
    for (const { result } of matches) {
      if (result.matched) queueRef.current.push({ action: result.action, summary: result.summary });
    }
    runNext();
  }, [runNext]);

  /** Lets go of the recognizer: nothing it says afterwards is heard, and the mic is released. */
  const dropRecognizer = useCallback(() => {
    clearTimeout(quietTimerRef.current);
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (!recognition) return;
    try {
      recognition.abort();
    } catch {
      // Ignore already-stopped recognition
    }
  }, []);

  /** Lets the soundscape back once the mic is free, unless another try has begun. */
  const releaseSound = useCallback(() => {
    void whenMicReleased().then(() => {
      if (!shouldKeepListeningRef.current) releaseSoundscape(soundscapeOwnerRef.current);
    });
  }, []);

  /** `keepQueue`: the panel was put away by another sheet, so what was said still runs. */
  const stopListening = useCallback((keepQueue = false) => {
    cancelPendingStart();
    runWaitingRef.current = null;
    if (!keepQueue) clearQueue();
    shouldKeepListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');
    dropRecognizer();
    releaseSound();
  }, [cancelPendingStart, clearQueue, dropRecognizer, releaseSound]);

  const startListening = useCallback(
    (overrideContinuous?: boolean, isRestart = false) => {
      if (!isSpeechAvailable()) {
        setMicError(
          isNativeApp()
            ? 'Speech recognition is unavailable on this device. Use the command input or quick chips below.'
            : 'Browser speech recognition is unavailable here. Use the command input or quick chips below.'
        );
        setPanelOpen(true);
        return;
      }

      setMicError(null);
      setPanelOpen(true);

      // A new tap replaces what is still waiting its turn
      if (!isRestart) clearQueue();
      // A new tap must not lose what was already said
      runWaitingRef.current?.();
      runWaitingRef.current = null;
      // Every try starts clean, on a recognizer of its own
      dropRecognizer();
      holdSoundscape(soundscapeOwnerRef.current);
      setInterimTranscript('');
      if (!isRestart) {
        setIsListening(false);
        setLastResult(null);
      }

      const useContinuous =
        typeof overrideContinuous === 'boolean'
          ? overrideContinuous
          : permissionModeRef.current === 'always' && continuousModeRef.current;

      const native = isNativeApp();
      shouldKeepListeningRef.current = true;

      // How many commands this recognizer has already run, so none runs twice
      let ran = 0;
      // Set once a quiet session has been asked to stop
      let stopping = false;
      let heardAnything = false;
      let recognition: SpeechSession | null = null;

      /** Ends the try after this much silence. */
      const stopAfter = (ms: number) => {
        clearTimeout(quietTimerRef.current);
        quietTimerRef.current = setTimeout(() => {
          stopping = true;
          runWaitingRef.current?.();
          runWaitingRef.current = null;
          try {
            recognition?.stop();
          } catch {
            // Ignore
          }
          // The app's adapter always reports the end itself
          if (!native) quietTimerRef.current = setTimeout(end, FINAL_WAIT_MS);
        }, ms);
      };

      const onStart = () => {
        setIsListening(true);
        setMicError(null);
        if (native && !heardAnything) stopAfter(NO_SPEECH_MS);
      };

      /** The session is over: restart it in continuous mode, otherwise go quiet. */
      const end = () => {
        dropRecognizer();
        setInterimTranscript('');
        if (
          shouldKeepListeningRef.current &&
          permissionModeRef.current === 'always' &&
          continuousModeRef.current
        ) {
          cancelPendingStart();
          const timer = setTimeout(() => startListening(true, true), RESTART_MS);
          cancelPendingStartRef.current = () => clearTimeout(timer);
          return;
        }
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        releaseSound();
        if (permissionModeRef.current === 'once') {
          setPermissionMode('unset');
        }
      };

      const onResult = (results: SpeechResult[]) => {
        heardAnything = true;
        const finals = results.filter((r) => r.isFinal);
        const interims = results.filter((r) => !r.isFinal);
        // The k-th guess for a set of results, falling back to each one's best
        const guesses = (group: typeof results) =>
          Array.from({ length: Math.max(0, ...group.map((r) => r.length ?? 1)) }, (_, k) =>
            group
              .map((r) => (r[k] ?? r[0])?.transcript ?? '')
              .join(' ')
              .trim()
          ).filter(Boolean);
        // Each finished result is its own utterance; the unfinished parts make up one more
        const heard = [...finals.map((r) => guesses([r])), guesses(interims)];
        const commands = heard.flatMap((group, g) =>
          matchCommands(group).map((match) => ({ match, final: g < finals.length }))
        );
        const matched = commands.filter((c) => c.match.result.matched);
        const trailing = endsWithJoiner(heard.flatMap((group) => group.slice(0, 1)).join(' '));

        const ready: SpokenMatch[] = [];
        // The app runs commands only when the speech has ended
        const waiting = native && interims.length > 0;
        runWaitingRef.current = waiting
          ? () => {
              const rest = matched.slice(ran).map((c) => c.match);
              ran = matched.length;
              if (!rest.length) return;
              setInterimTranscript('');
              runSpoken(rest);
            }
          : null;
        while (!waiting && ran < matched.length) {
          const { match, final } = matched[ran];
          // The last command may still be being spoken
          if (!final && ran === matched.length - 1 && !trailing && !canRunEarly(match)) break;
          ready.push(match);
          ran++;
        }

        const endsOnCommand = commands[commands.length - 1]?.match.result.matched && !trailing;
        if (!stopping) stopAfter(native && endsOnCommand ? AFTER_COMMAND_MS : QUIET_MS);

        setInterimTranscript(guesses(interims)[0] ?? '');
        if (ready.length) {
          setInterimTranscript('');
          runSpoken(ready);
        } else if (!interims.length && !matched.length && commands.length) {
          setLastResult(commands[0].match.result);
        }
        // For one-time permission, mute once the utterance is complete
        if (permissionModeRef.current === 'once' && ran && !interims.length) {
          shouldKeepListeningRef.current = false;
          end();
        }
      };

      const onError = (error: string) => {
        if (error === 'not-allowed' || error === 'service-not-allowed') {
          setMicError(
            isNativeApp()
              ? 'Allow Microphone and Speech Recognition for Orrery in Settings, then try again, or type a command below.'
              : 'Browser microphone permission was denied. Allow mic access in browser settings or type a command below.'
          );
          shouldKeepListeningRef.current = false;
        } else if (error === 'no-speech') {
          setMicError('No speech detected. Speak clearly or choose a command below.');
        } else if (error === 'start-failed') {
          setMicError('Could not start microphone capture. Try again or type a command below.');
          shouldKeepListeningRef.current = false;
        } else if (error === 'audio-capture') {
          setMicError('No microphone detected. You can still type or click any command below.');
          shouldKeepListeningRef.current = false;
        } else if (error !== 'aborted') {
          setMicError(`Voice recognition error (${error}).`);
        }
        setIsListening(false);
      };

      recognition = createSpeechSession(
        { onStart, onResult, onError, onEnd: end },
        { continuous: useContinuous }
      );
      recognitionRef.current = recognition;
      try {
        recognition?.start();
      } catch {
        setMicError('Could not start microphone capture. Try again or type a command below.');
        setIsListening(false);
        shouldKeepListeningRef.current = false;
        releaseSound();
      }
    },
    [cancelPendingStart, clearQueue, dropRecognizer, releaseSound, runSpoken]
  );

  const handleAllowOneTime = () => {
    setPermissionMode('once');
    permissionModeRef.current = 'once';
    saveStoredVoicePermission('once');
    setShowPermissionPrompt(false);
    setMicError(null);
    startListening(false);
  };

  const handleAllowAlways = (start: () => void = startListening) => {
    setPermissionMode('always');
    permissionModeRef.current = 'always';
    saveStoredVoicePermission('always');
    setShowPermissionPrompt(false);
    setMicError(null);
    start();
  };

  /** The website asks with its own screen; the app goes straight to the iOS prompt. */
  const requestPermission = (start?: () => void) => {
    if (inApp) handleAllowAlways(start);
    else setShowPermissionPrompt(true);
  };

  const handleDoNotAllow = () => {
    stopListening();
    setPermissionMode('denied');
    permissionModeRef.current = 'denied';
    saveStoredVoicePermission('denied');
    setShowPermissionPrompt(false);
    setMicError('Microphone access blocked. You can still type or click any command below.');
  };

  useImperativeHandle(ref, () => ({
    open: () => {
      unfoldPhoneSheet('voice');
      setPanelOpen(true);
      setShowPermissionPrompt(false);
      const start = () => startAfterPanelShows(() => startListening());
      if (permissionModeRef.current === 'always' && speechSupported) start();
      else requestPermission(start);
    },
  }));

  const handleTriggerClick = () => {
    if (unfoldPhoneSheet('voice')) return;
    const action = resolveVoiceTriggerClickAction({
      isListening,
      panelOpen,
      permissionMode,
      showPermissionPrompt,
      speechSupported,
    });
    if (action === 'stop') {
      stopListening();
    } else if (action === 'open-and-listen') {
      setPanelOpen(true);
      setShowPermissionPrompt(false);
      startAfterPanelShows(() => startListening());
    } else if (action === 'open-and-prompt') {
      setPanelOpen(true);
      requestPermission(() => startAfterPanelShows(() => startListening()));
    } else if (action === 'show-prompt') {
      requestPermission();
    } else {
      cancelPendingStart();
      setPanelOpen(false);
    }
  };

  const sheet = usePhoneSheet({
    id: 'voice',
    open: panelOpen,
    // The planet card of the first command closes this sheet, before the second has run
    onClose: () => {
      stopListening(true);
      setPanelOpen(false);
    },
  });
  const onPhoneSheet = sheet.isPhone;
  // The top bar would trap a fixed sheet inside itself, so phones portal it out
  const portalOnPhone = (node: React.ReactElement) =>
    onPhoneSheet && typeof document !== 'undefined' ? createPortal(node, document.body) : node;

  // Close popover on outside click (if not actively listening) or Escape
  useEffect(() => {
    if (!panelOpen || variant === 'menu') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopListening();
        setPanelOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        popoverRef.current &&
        target &&
        !popoverRef.current.contains(target) &&
        triggerBtnRef.current &&
        !triggerBtnRef.current.contains(target)
      ) {
        if (!isListening) {
          cancelPendingStart();
          setPanelOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    // Phones fold it on a sky tap instead (phoneSheetStack)
    if (!sheet.isPhone) window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [cancelPendingStart, isListening, panelOpen, sheet.isPhone, stopListening, variant]);

  // Stop listening when the app or tab goes to the background; only a tap starts it again
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const leave = () => {
      continuousModeRef.current = false;
      setContinuousMode(false);
      stopListening();
    };
    const onVisibilityChange = () => {
      if (document.hidden) leave();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', leave);
    const unwatch = isNativeApp() ? onAppInactive(leave) : undefined;
    return () => {
      unwatch?.();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', leave);
    };
  }, [stopListening]);

  // Opening one voice panel closes any other
  useEffect(() => {
    if (!panelOpen) return;
    const close = () => {
      stopListening();
      setPanelOpen(false);
    };
    openPanels.forEach((closeOther) => closeOther());
    openPanels.add(close);
    return () => void openPanels.delete(close);
  }, [panelOpen, stopListening]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelPendingStartRef.current?.();
      clearQueue();
      shouldKeepListeningRef.current = false;
      dropRecognizer();
      releaseSound();
    };
  }, [clearQueue, dropRecognizer, releaseSound]);

  const toggleContinuous = () => {
    const next = !continuousModeRef.current;
    continuousModeRef.current = next;
    setContinuousMode(next);
    // The button repaints first; starting the mic can hold the page up
    if (next) startAfterPanelShows(() => startListening(true));
    else stopListening();
  };

  const handleSubmitTyped = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedCommand.trim()) return;
    runTranscript(typedCommand.trim());
    setTypedCommand('');
  };

  const permissionStatusLabel =
    isListening
      ? permissionMode === 'once'
        ? 'Listening (one time)…'
        : 'Listening for command…'
      : permissionMode === 'always'
        ? 'Muted · Allowed always'
        : permissionMode === 'denied'
          ? 'Muted · Microphone blocked'
          : 'Muted · Permission required';

  return (
    <div className={variant === 'menu' ? 'w-full' : variant === 'host' ? 'contents' : 'relative shrink-0'}>
      {variant === 'host' ? null : variant === 'menu' ? (
        <button
          ref={triggerBtnRef}
          type="button"
          role="menuitem"
          aria-expanded={panelOpen}
          aria-pressed={isListening}
          onClick={onMenuTap ?? handleTriggerClick}
          aria-label={isListening ? 'Mute voice commands' : 'Voice muted — open voice permissions'}
          className={`hud-touch-target w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
            isListening
              ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
              : permissionMode === 'denied'
                ? 'text-slate-200 hover:bg-slate-800/80 hover:text-rose-200'
                : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2">
            {isMuted ? (
              <MicOff
                className={`w-3.5 h-3.5 shrink-0 ${
                  permissionMode === 'denied' ? 'text-rose-400' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
            ) : (
              <Mic className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
            )}
            <span>{isListening ? 'Listening…' : 'Voice'}</span>
          </span>
          <span className="font-mono-tabular text-caption-2 text-slate-400">
            {isListening ? 'Live' : permissionMode === 'always' ? 'Ready' : 'Mic'}
          </span>
        </button>
      ) : (
        <button
          ref={triggerBtnRef}
          type="button"
          aria-expanded={panelOpen}
          aria-pressed={isListening}
          onClick={handleTriggerClick}
          title={
            isListening
              ? 'Voice: listening — click to mute (Mic)'
              : permissionMode === 'denied'
                ? 'Voice muted — microphone blocked (Mic)'
                : 'Voice commands (Mic)'
          }
          aria-label={isListening ? 'Mute voice commands' : 'Voice muted — open voice permissions'}
          className={`hud-touch-target flex items-center justify-center gap-1.5 ${
            compact
              ? 'min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] p-1.5'
              : 'px-2.5 py-1.5'
          } rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${
            isListening
              ? 'border-cyan-400/80 bg-cyan-500/25 text-cyan-100'
              : permissionMode === 'denied'
                ? 'border-rose-500/40 bg-[#0a0f1c]/95 text-slate-300 hover:text-white hover:border-rose-400/60'
                : panelOpen
                  ? 'border-cyan-400/55 bg-cyan-500/15 text-cyan-100'
                  : 'border-slate-800/90 bg-[#0a0f1c]/95 text-slate-300 hover:text-white hover:border-cyan-500/45'
          }`}
        >
          {isMuted ? (
            <MicOff
              className={`w-3.5 h-3.5 shrink-0 ${
                permissionMode === 'denied' ? 'text-rose-400' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
          ) : (
            <Mic className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
          )}
          {!compact && <span className="hidden sm:inline">{isListening ? 'Listening…' : 'Voice'}</span>}
        </button>
      )}

      {sheet.foldedBar}
      {panelOpen && portalOnPhone(
        <div
          ref={popoverRef}
          {...sheet.rootProps}
          // Solid, so nothing behind it shows through
          style={{
            backgroundColor: '#070b14',
            ...(onPhoneSheet ? { ...phonePopoverPlacement(sheet.sideways), ...sheet.style } : {}),
          }}
          role={variant === 'menu' && !onPhoneSheet ? 'region' : 'dialog'}
          aria-label="Voice Command Console"
          className={
            onPhoneSheet
              ? 'hud-sheet-backing rounded-xl border border-slate-700/90 text-slate-100 shadow-2xl'
              : variant === 'menu'
              ? 'mt-1.5 rounded-xl border border-slate-700/90 text-slate-100 overflow-hidden'
              : variant === 'host'
              ? 'pointer-events-auto fixed right-3 top-[var(--hud-top,90px)] w-[354px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-var(--hud-top,90px)-1rem)] overflow-y-auto orrery-scroll rounded-xl border border-slate-700/90 text-slate-100 shadow-2xl z-50'
              : 'absolute right-0 top-full mt-2 w-[316px] sm:w-[354px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-700/90 text-slate-100 shadow-2xl overflow-hidden z-50'
          }
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#070b14]">
            <div className="flex items-center gap-2 min-w-0">
              <Radio
                className={`w-3.5 h-3.5 shrink-0 ${isListening ? 'text-cyan-400' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">Voice Commands</div>
                <div className="text-caption-2 text-slate-400 truncate">{permissionStatusLabel}</div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSpokenFeedback((v) => !v)}
                title={spokenFeedback ? 'Mute spoken confirmations' : 'Enable spoken confirmations'}
                aria-label={
                  spokenFeedback ? 'Mute spoken confirmations' : 'Enable spoken confirmations'
                }
                aria-pressed={spokenFeedback}
                className={`p-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                  spokenFeedback
                    ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                    : 'border-transparent text-slate-400 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                {spokenFeedback ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>
              {sheet.foldButton}
              <button
                type="button"
                onClick={() => {
                  stopListening();
                  setPanelOpen(false);
                }}
                aria-label="Close voice console"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-3.5 space-y-3">
            {/* Explicit Microphone Permission Selector */}
            {showPermissionPrompt && !inApp ? (
              <div className="rounded-lg border border-slate-700/90 bg-[#070b14] p-3 space-y-2.5">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">
                      Allow microphone for voice commands?
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-400 mt-0.5">
                      Choose how Celestial-Orrery should use your microphone for spoken navigation.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={handleAllowOneTime}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-cyan-400/55 bg-cyan-500/18 text-cyan-100 hover:bg-cyan-500/28 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <span>Allow one time</span>
                    <span className="text-caption-2 text-cyan-300">Single command</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAllowAlways()}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-700/90 bg-slate-900/90 text-slate-100 hover:border-cyan-400/50 hover:text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <span>Allow always</span>
                    <span className="text-caption-2 text-slate-400">Remember choice</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDoNotAllow}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-800 bg-slate-950/80 text-slate-300 hover:border-rose-500/50 hover:text-rose-200 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <span>Do not allow</span>
                    <span className="text-caption-2 text-slate-400">Keep muted</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Primary Listen / Mute Controls + Permission Switcher */
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (isListening) {
                        stopListening();
                      } else if (permissionMode === 'always') {
                        startListening();
                      } else {
                        requestPermission();
                      }
                    }}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      isListening
                        ? 'border-rose-400/60 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                        : 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                    }`}
                  >
                    {isListening ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" />
                        <span>Mute Microphone</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        <span>
                          {permissionMode === 'denied' ? 'Enable Microphone' : 'Speak Command'}
                        </span>
                      </>
                    )}
                  </button>

                  {speechSupported && permissionMode === 'always' && (
                    <button
                      type="button"
                      onClick={toggleContinuous}
                      aria-pressed={continuousMode}
                      title="Keep listening continuously after each command"
                      className={`px-2.5 py-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        continuousMode
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Continuous
                    </button>
                  )}
                </div>

                {!inApp && (
                  <div className="flex items-center justify-between text-caption-2 text-slate-400 px-0.5">
                    <span>
                      Mic preference:{' '}
                      <span className="text-slate-200 font-medium">
                        {permissionMode === 'always'
                          ? 'Allow always'
                          : permissionMode === 'once'
                            ? 'Allow one time'
                            : permissionMode === 'denied'
                              ? 'Do not allow'
                              : 'Ask every time'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        stopListening();
                        setShowPermissionPrompt(true);
                      }}
                      className="text-cyan-300 hover:text-cyan-200 underline underline-offset-2 cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Live Transcript / Status Readout */}
            {interimTranscript && (
              <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/30 px-3 py-2 text-xs text-cyan-100">
                <span className="text-caption-2 uppercase tracking-wider text-cyan-400 block mb-0.5">
                  Hearing
                </span>
                “{interimTranscript}”
              </div>
            )}

            {micError && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                {micError}
              </div>
            )}

            {lastResult && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  lastResult.matched
                    ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-100'
                    : 'border-slate-700/80 bg-slate-900/70 text-slate-300'
                }`}
              >
                <div className="flex items-start gap-1.5">
                  {lastResult.matched && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    {lastResult.transcript && (
                      <div className="text-[11px] text-slate-400 truncate">
                        “{lastResult.transcript}”
                      </div>
                    )}
                    <div className="font-medium mt-0.5">
                      {lastResult.matched ? lastResult.summary : lastResult.suggestion}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Direct Command Input Fallback */}
            <form onSubmit={handleSubmitTyped} className="flex items-center gap-1.5">
              <input
                type="text"
                value={typedCommand}
                onChange={(e) => setTypedCommand(e.target.value)}
                placeholder='Type command (e.g. "Focus Mars")'
                aria-label="Type a voice command"
                className="flex-1 min-w-0 rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-cyan-400/60"
              />
              <button
                type="submit"
                aria-label="Run command"
                className="p-1.5 rounded-lg border border-slate-700/90 bg-slate-900/80 text-slate-300 hover:text-white hover:border-cyan-400/50 transition-colors cursor-pointer shrink-0"
              >
                <CornerDownLeft className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* Quick Clickable Example Commands */}
            <div className="space-y-2 pt-1 border-t border-slate-800/80 max-h-44 overflow-y-auto orrery-scroll">
              {VOICE_COMMAND_EXAMPLES.map((group) => (
                <div key={group.category} className="space-y-1">
                  <div className="text-caption-2 font-medium text-slate-400">{group.category}</div>
                  <div className="flex flex-wrap gap-1">
                    {group.commands.map((cmd) => (
                      <button
                        key={cmd}
                        type="button"
                        onClick={() => runTranscript(cmd)}
                        className="px-2 py-1 rounded-md border border-slate-800 bg-slate-900/80 text-[11px] text-slate-300 hover:text-cyan-100 hover:border-cyan-400/50 hover:bg-cyan-500/10 transition-colors cursor-pointer"
                      >
                        {cmd}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
