import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  parseVoiceCommand,
  VOICE_COMMAND_EXAMPLES,
  VoiceCommandAction,
  VoiceCommandResult,
} from '../data/voiceCommands';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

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

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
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

interface VoiceCommandControlProps {
  onExecuteAction: (action: VoiceCommandAction) => void;
  compact?: boolean;
  variant?: 'header' | 'menu';
  initialOpen?: boolean;
  initialShowPermissionPrompt?: boolean;
}

export const VoiceCommandControl: React.FC<VoiceCommandControlProps> = ({
  onExecuteAction,
  compact = false,
  variant = 'header',
  initialOpen = false,
  initialShowPermissionPrompt = false,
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

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const continuousModeRef = useRef(continuousMode);
  const permissionModeRef = useRef(permissionMode);
  const shouldKeepListeningRef = useRef(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);

  const speechSupported = getSpeechRecognitionCtor() !== null;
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

  const runTranscript = useCallback(
    (rawText: string) => {
      const result = parseVoiceCommand(rawText);
      setLastResult(result);
      if (result.matched) {
        onExecuteAction(result.action);
        speakResponse(result.summary);
      }
    },
    [onExecuteAction, speakResponse]
  );

  const stopListening = useCallback(() => {
    shouldKeepListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      recognitionRef.current = null;
    }
  }, []);

  const startListening = useCallback(
    (overrideContinuous?: boolean) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setMicError(
          'Browser speech recognition is unavailable here. Use the command input or quick chips below.'
        );
        setPanelOpen(true);
        return;
      }

      setMicError(null);
      setPanelOpen(true);

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors
        }
        recognitionRef.current = null;
      }

      const useContinuous =
        typeof overrideContinuous === 'boolean'
          ? overrideContinuous
          : permissionModeRef.current === 'always' && continuousModeRef.current;

      const recognition = new Ctor();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.continuous = useContinuous;

      shouldKeepListeningRef.current = true;

      recognition.onstart = () => {
        setIsListening(true);
        setMicError(null);
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const phrase = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalChunk += `${phrase} `;
          } else {
            interim += phrase;
          }
        }
        setInterimTranscript(interim.trim());
        if (finalChunk.trim()) {
          setInterimTranscript('');
          runTranscript(finalChunk.trim());
          // For one-time permission, mute immediately after one command completes
          if (permissionModeRef.current === 'once') {
            shouldKeepListeningRef.current = false;
            try {
              recognition.stop();
            } catch {
              // Ignore
            }
          }
        }
      };

      recognition.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setMicError(
            'Browser microphone permission was denied. Allow mic access in browser settings or type a command below.'
          );
          shouldKeepListeningRef.current = false;
        } else if (ev.error === 'no-speech') {
          setMicError('No speech detected. Speak clearly or choose a command below.');
        } else if (ev.error === 'audio-capture') {
          setMicError('No microphone detected. You can still type or click any command below.');
          shouldKeepListeningRef.current = false;
        } else if (ev.error !== 'aborted') {
          setMicError(`Voice recognition error (${ev.error}).`);
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        if (
          shouldKeepListeningRef.current &&
          permissionModeRef.current === 'always' &&
          continuousModeRef.current
        ) {
          try {
            recognition.start();
            return;
          } catch {
            // Fall through to stopped state
          }
        }
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        setInterimTranscript('');
        recognitionRef.current = null;
        if (permissionModeRef.current === 'once') {
          setPermissionMode('unset');
        }
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch {
        setMicError('Could not start microphone capture. Try again or type a command below.');
        setIsListening(false);
        shouldKeepListeningRef.current = false;
      }
    },
    [runTranscript]
  );

  const handleAllowOneTime = () => {
    setPermissionMode('once');
    permissionModeRef.current = 'once';
    saveStoredVoicePermission('once');
    setShowPermissionPrompt(false);
    setMicError(null);
    startListening(false);
  };

  const handleAllowAlways = () => {
    setPermissionMode('always');
    permissionModeRef.current = 'always';
    saveStoredVoicePermission('always');
    setShowPermissionPrompt(false);
    setMicError(null);
    startListening();
  };

  const handleDoNotAllow = () => {
    stopListening();
    setPermissionMode('denied');
    permissionModeRef.current = 'denied';
    saveStoredVoicePermission('denied');
    setShowPermissionPrompt(false);
    setMicError('Microphone access blocked. You can still type or click any command below.');
  };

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
      startListening();
    } else if (action === 'open-and-prompt') {
      setPanelOpen(true);
      setShowPermissionPrompt(true);
    } else if (action === 'show-prompt') {
      setShowPermissionPrompt(true);
    } else {
      setPanelOpen(false);
    }
  };

  const sheet = usePhoneSheet({
    id: 'voice',
    open: panelOpen,
    onClose: () => {
      stopListening();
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
        if (!isListening) setPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    // Phones fold it on a sky tap instead (phoneSheetStack)
    if (!sheet.isPhone) window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [isListening, panelOpen, sheet.isPhone, stopListening, variant]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, []);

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
    <div className={variant === 'menu' ? 'w-full' : 'relative shrink-0'}>
      {variant === 'menu' ? (
        <button
          ref={triggerBtnRef}
          type="button"
          role="menuitem"
          aria-expanded={panelOpen}
          aria-pressed={isListening}
          onClick={handleTriggerClick}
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
          style={onPhoneSheet ? { ...phonePopoverPlacement(sheet.sideways), ...sheet.style } : undefined}
          role={variant === 'menu' && !onPhoneSheet ? 'region' : 'dialog'}
          aria-label="Voice Command Console"
          className={
            onPhoneSheet
              ? 'hud-sheet-backing rounded-xl border border-slate-700/90 text-slate-100 shadow-2xl'
              : variant === 'menu'
              ? 'mt-1.5 rounded-xl border border-slate-700/90 bg-[#070b14] text-slate-100 overflow-hidden'
              : 'absolute right-0 top-full mt-2 w-[316px] sm:w-[354px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-700/90 bg-[#0a0f1c]/98 text-slate-100 shadow-2xl overflow-hidden z-50'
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
            {showPermissionPrompt ? (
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
                    onClick={handleAllowAlways}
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
                        setShowPermissionPrompt(true);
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
                      onClick={() => setContinuousMode((c) => !c)}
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
                    <div className="text-[11px] text-slate-400 truncate">
                      “{lastResult.transcript}”
                    </div>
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
