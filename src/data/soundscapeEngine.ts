/**
 * Natural Space Soundscape Engine for Celestial-Orrery.
 * Streams ONLY authentic, natural spacecraft recordings from official NASA / JPL / ESA
 * and University of Iowa Space Physics archives (zero synthesized oscillators, artificial
 * drones, procedural noise, or synthetic chimes):
 *  - Martian Surface Wind (NASA Perseverance SuperCam Acoustic Microphone)
 *  - Magnetosphere Chorus (NASA Polar / Van Allen & Voyager / Galileo Plasma Waves)
 *  - Solar Corona Radio Bursts (NASA / ESA Cassini RPWS)
 *  - Saturn & Europa Radio Waves (NASA / ESA Cassini SKR & NASA Juno Europa Waves)
 */

import {
  REAL_SPACECRAFT_RECORDINGS,
  SpacecraftAudioRecording,
} from './realSpaceAudio';

export type SoundscapeLayerKey =
  | 'martianWind'
  | 'planetaryChorus'
  | 'solarRadio'
  | 'saturnAuroras';

export interface SoundscapeSettings {
  enabled: boolean;
  masterVolume: number; // 0..1
  martianWind: boolean;
  planetaryChorus: boolean;
  solarRadio: boolean;
  saturnAuroras: boolean;
}

export const DEFAULT_SOUNDSCAPE_SETTINGS: SoundscapeSettings = {
  enabled: false,
  masterVolume: 0.45,
  martianWind: true,
  planetaryChorus: true,
  solarRadio: false,
  saturnAuroras: false,
};

export interface SoundscapeLayerDescriptor {
  key: SoundscapeLayerKey;
  label: string;
  description: string;
  missionLabel: string;
  captureType: 'acoustic-microphone' | 'radio-plasma-wave';
  recordingId: string;
  mixWeight: number;
  accentClass: string;
}

export const SOUNDSCAPE_LAYERS: readonly SoundscapeLayerDescriptor[] = [
  {
    key: 'martianWind',
    label: 'Martian Surface Wind',
    description: 'Direct acoustic microphone recording of wind & dust devil in Jezero Crater',
    missionLabel: 'NASA Perseverance SuperCam',
    captureType: 'acoustic-microphone',
    recordingId: 'mars-perseverance-dust-devil',
    mixWeight: 0.65,
    accentClass: 'text-teal-300',
  },
  {
    key: 'planetaryChorus',
    label: 'Magnetosphere Chorus',
    description: 'Natural rising-tone plasma waves inside Earth or Jupiter radiation belts',
    missionLabel: 'NASA Polar / Voyager PWS',
    captureType: 'radio-plasma-wave',
    recordingId: 'earth-magnetospheric-chorus',
    mixWeight: 0.48,
    accentClass: 'text-cyan-300',
  },
  {
    key: 'solarRadio',
    label: 'Solar Corona Radio Waves',
    description: 'Authentic Type III solar radio bursts sweeping through the solar corona',
    missionLabel: 'NASA / ESA Cassini RPWS',
    captureType: 'radio-plasma-wave',
    recordingId: 'sol-cassini-type-iii',
    mixWeight: 0.42,
    accentClass: 'text-amber-300',
  },
  {
    key: 'saturnAuroras',
    label: 'Saturn & Europa Waves',
    description: 'Natural polar auroral radio emissions (SKR) or Juno Europa flyby waves',
    missionLabel: 'NASA Cassini / Juno Waves',
    captureType: 'radio-plasma-wave',
    recordingId: 'saturn-cassini-skr',
    mixWeight: 0.46,
    accentClass: 'text-sky-300',
  },
];

const RECORDING_BY_ID = new Map<string, SpacecraftAudioRecording>(
  REAL_SPACECRAFT_RECORDINGS.map((rec) => [rec.id, rec])
);

/**
 * Resolves the authentic NASA / ESA spacecraft recording for a natural soundscape layer,
 * adapting planetary chorus (Earth/Jupiter) and outer-system waves (Saturn/Europa)
 * to the currently focused body when applicable.
 */
export function resolveRecordingForSoundscapeLayer(
  layer: SoundscapeLayerKey,
  focusedBodyId?: string | null,
  focusedMoonId?: string | null
): SpacecraftAudioRecording {
  if (layer === 'planetaryChorus' && focusedBodyId === 'jupiter') {
    const jovian = RECORDING_BY_ID.get('jupiter-magnetospheric-chorus');
    if (jovian) return jovian;
  }
  if (layer === 'saturnAuroras' && focusedMoonId === 'europa') {
    const europa = RECORDING_BY_ID.get('jupiter-europa-juno-waves');
    if (europa) return europa;
  }

  const descriptor =
    SOUNDSCAPE_LAYERS.find((item) => item.key === layer) ?? SOUNDSCAPE_LAYERS[0];
  return RECORDING_BY_ID.get(descriptor.recordingId) ?? REAL_SPACECRAFT_RECORDINGS[0];
}

/**
 * Counts how many individual natural soundscape layers are enabled.
 */
export function countActiveSoundscapeLayers(settings: SoundscapeSettings): number {
  return (
    (settings.martianWind ? 1 : 0) +
    (settings.planetaryChorus ? 1 : 0) +
    (settings.solarRadio ? 1 : 0) +
    (settings.saturnAuroras ? 1 : 0)
  );
}

// Voice controls that are listening right now; the soundscape stays quiet until none are
const voiceHolds = new Set<object>();
const engines = new Set<SpaceSoundscapeEngine>();

export function holdSoundscape(owner: object): void {
  voiceHolds.add(owner);
  engines.forEach((engine) => engine.pauseForVoice());
}

export function releaseSoundscape(owner: object): void {
  if (!voiceHolds.delete(owner) || voiceHolds.size) return;
  engines.forEach((engine) => engine.resumeAfterVoice());
}

/**
 * Natural spacecraft audio player managing looped playback of verified NASA / ESA
 * archive recordings with smooth volume fades. Never generates synthetic audio.
 * Safe in SSR/test environments (no-ops cleanly when HTMLAudioElement / Audio is unavailable).
 */
export class SpaceSoundscapeEngine {
  private tracks = new Map<
    SoundscapeLayerKey,
    { audio: HTMLAudioElement; recordingId: string; targetVolume: number }
  >();
  private fadeTimer: number | null = null;
  private disposed = false;

  constructor() {
    engines.add(this);
  }

  public pauseForVoice(): void {
    for (const entry of this.tracks.values()) entry.audio.pause();
  }

  public resumeAfterVoice(): void {
    for (const entry of this.tracks.values()) {
      if (entry.targetVolume > 0 && entry.audio.paused) entry.audio.play().catch(() => {});
    }
  }

  private ensureTrack(
    layer: SoundscapeLayerKey,
    recording: SpacecraftAudioRecording
  ): { audio: HTMLAudioElement; recordingId: string; targetVolume: number } | null {
    if (this.disposed || typeof Audio === 'undefined') return null;

    const existing = this.tracks.get(layer);
    if (existing && existing.recordingId === recording.id) {
      return existing;
    }

    if (existing) {
      try {
        existing.audio.pause();
        existing.audio.src = '';
      } catch {
        // Ignore cleanup errors
      }
      this.tracks.delete(layer);
    }

    const audio = new Audio(recording.audioUrl);
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = 0;

    const entry = { audio, recordingId: recording.id, targetVolume: 0 };
    this.tracks.set(layer, entry);
    return entry;
  }

  private scheduleFadeLoop(): void {
    if (this.disposed || this.fadeTimer !== null || typeof window === 'undefined') return;
    this.fadeTimer = window.setInterval(() => {
      let anyMoving = false;
      for (const entry of this.tracks.values()) {
        if (entry.targetVolume <= 0.001) continue; // switched off and already paused
        const before = entry.audio.volume;
        const diff = entry.targetVolume - before;
        if (Math.abs(diff) <= 0.015) {
          entry.audio.volume = Math.max(0, Math.min(1, entry.targetVolume));
        } else {
          entry.audio.volume = Math.max(0, Math.min(1, before + diff * 0.25));
          // A locked volume never moves, so it must not keep the timer running
          if (entry.audio.volume !== before) anyMoving = true;
        }
      }
      if (!anyMoving && this.fadeTimer !== null) {
        window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
    }, 35);
  }

  public applyState(
    settings: SoundscapeSettings,
    focusedBodyId?: string | null,
    focusedMoonId?: string | null
  ): void {
    if (this.disposed || typeof Audio === 'undefined') return;
    if (!settings.enabled && this.tracks.size === 0) return;

    const masterVol = Math.max(0, Math.min(1, settings.masterVolume));

    for (const layer of SOUNDSCAPE_LAYERS) {
      const layerEnabled = settings.enabled && settings[layer.key] && masterVol > 0;
      const recording = resolveRecordingForSoundscapeLayer(
        layer.key,
        focusedBodyId,
        focusedMoonId
      );

      if (!layerEnabled) {
        const existing = this.tracks.get(layer.key);
        if (existing) {
          existing.targetVolume = 0;
          // Pause now: iPhone locks volume at 1, so a fade down to 0 would never finish
          existing.audio.pause();
          if (this.fadeTimer !== null) {
            window.clearInterval(this.fadeTimer);
            this.fadeTimer = null;
          }
        }
        continue;
      }

      const entry = this.ensureTrack(layer.key, recording);
      if (!entry) continue;

      entry.targetVolume = Math.max(0, Math.min(1, masterVol * layer.mixWeight));
      if (entry.audio.paused && !voiceHolds.size) {
        entry.audio.play().catch(() => {
          // Autoplay will resume cleanly on the next user gesture
        });
      }
    }

    this.scheduleFadeLoop();
  }

  public dispose(): void {
    this.disposed = true;
    engines.delete(this);
    if (this.fadeTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    for (const entry of this.tracks.values()) {
      try {
        entry.audio.pause();
        entry.audio.src = '';
      } catch {
        // Ignore cleanup errors
      }
    }
    this.tracks.clear();
  }
}
