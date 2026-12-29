import React, { useEffect, useRef, useState } from 'react';
import { hereName } from '../native/keyHints';
import {
  ExternalLink,
  Loader2,
  Mic,
  Pause,
  Play,
  Radio,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatAudioClock, SpacecraftAudioRecording } from '../data/realSpaceAudio';

interface RealSpaceAudioPlayerProps {
  recording: SpacecraftAudioRecording;
}

export const RealSpaceAudioPlayer: React.FC<RealSpaceAudioPlayerProps> = ({ recording }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Stop & reset cleanly whenever the user switches to another recorded body or moon
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.load();
    }
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
    setDuration(0);
    setErrorMessage(null);
  }, [recording.id]);

  // Keep native element volume/muted synced
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = isMuted;
  }, [volume, isMuted]);

  // Ensure playback halts on unmount
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
      }
    };
  }, []);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    setErrorMessage(null);
    setIsLoading(true);
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      setErrorMessage(`Could not stream the archive clip in ${hereName()}.`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSeek = (nextSec: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(duration) || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, nextSec));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleToggleMute = () => {
    setIsMuted((prev) => !prev);
  };

  const isAcoustic = recording.captureType === 'acoustic-microphone';
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <section
      aria-label={`Real spacecraft audio recording: ${recording.title}`}
      className={`rounded-lg border p-2.5 space-y-2 ${
        isAcoustic
          ? 'border-emerald-500/40 bg-emerald-950/20'
          : 'border-cyan-500/35 bg-cyan-950/15'
      }`}
    >
      {/* Hidden native HTML5 audio element (zero download until user clicks Play) */}
      <audio
        ref={audioRef}
        src={recording.audioUrl}
        preload="none"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration)) {
            setDuration(el.duration);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onWaiting={() => setIsLoading(true)}
        onPlaying={() => {
          setIsLoading(false);
          setIsPlaying(true);
          setErrorMessage(null);
        }}
        onPause={() => {
          setIsPlaying(false);
          setIsLoading(false);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setIsLoading(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setIsPlaying(false);
          setIsLoading(false);
          setErrorMessage('Archive audio stream unavailable right now.');
        }}
      />

      {/* Header & Authentic Capture Type Badge */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {isAcoustic ? (
              <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <Radio className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
            )}
            <span
              className={`text-caption-2 font-semibold uppercase tracking-wider ${
                isAcoustic ? 'text-emerald-300' : 'text-cyan-300'
              }`}
            >
              Real Recording · {recording.captureLabel}
            </span>
          </div>
          <h3 className="text-xs font-semibold text-white leading-snug mt-0.5">
            {recording.title}
          </h3>
        </div>
      </div>

      {/* Controls Bar: Play/Pause, Scrub Timeline, Mute & Volume */}
      <div className="flex items-center gap-2 rounded-md border border-slate-800/90 bg-[#060a14] px-2 py-1.5">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? `Pause ${recording.title}` : `Play ${recording.title}`}
          className={`flex items-center justify-center w-7 h-7 rounded-md font-medium transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
            isAcoustic
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 focus-visible:ring-emerald-300'
              : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 focus-visible:ring-cyan-300'
          }`}
        >
          {isLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : isPlaying ? (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Play className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
          )}
        </button>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 1}
              step={0.1}
              value={duration > 0 ? Math.min(currentTime, duration) : 0}
              disabled={duration <= 0}
              aria-label="Audio playback position"
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="orrery-slider w-full disabled:opacity-50"
            />
          </div>
          <div className="flex items-center justify-between text-caption-2 font-mono-tabular text-slate-400">
            <span>{formatAudioClock(currentTime)}</span>
            <span className="text-slate-400">
              {duration > 0 ? formatAudioClock(duration) : isLoading ? 'Loading…' : 'Ready'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-slate-800/90">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted || volume === 0 ? 'Unmute recording' : 'Mute recording'}
            className="p-1 rounded text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={isMuted ? 0 : volume}
            aria-label="Spacecraft recording volume"
            onChange={(e) => {
              const nextVol = Number(e.target.value);
              setVolume(nextVol);
              if (nextVol > 0 && isMuted) setIsMuted(false);
            }}
            className="orrery-slider w-10"
          />
        </div>
      </div>

      {/* Progress hairline feedback when active */}
      {isPlaying && duration > 0 && (
        <div className="h-0.5 w-full rounded-full bg-slate-800/80 overflow-hidden" aria-hidden="true">
          <div
            className={`h-full transition-[width] duration-150 ${
              isAcoustic ? 'bg-emerald-400' : 'bg-cyan-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}

      {errorMessage && (
        <div role="status" className="text-[11px] text-amber-300 leading-snug">
          {errorMessage}{' '}
          <a
            href={recording.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 text-cyan-300 hover:text-cyan-200"
          >
            Open official archive
          </a>
        </div>
      )}

      {/* Scientific Context & Official Mission Attribution */}
      <p className="text-[11px] text-slate-300 leading-relaxed">{recording.summary}</p>

      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/70 text-caption-2 text-slate-400">
        <span className="truncate" title={`${recording.mission} · ${recording.instrument}`}>
          {recording.mission} · {recording.recordedDate}
        </span>
        <a
          href={recording.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={`Source archive: ${recording.credit}`}
          className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 whitespace-nowrap shrink-0"
        >
          <span>Archive</span>
          <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
};
