/**
 * Procedural Web Audio API Space Soundscape Engine for Celestial-Orrery.
 * Synthesizes four independently toggleable cosmic audio layers with smooth
 * gain ramping (zero clicks/pops) and orbital period-ratio sonification:
 *  - Deep Space Drone (host-star temperature tuned warm sub-harmonic pad)
 *  - Orbital Harmonics (Keplerian period-ratio crystalline overtone shimmer)
 *  - Solar Wind Texture (soft filtered pink-noise plasma breeze)
 *  - Event Chimes (subtle harmonic chime on body focus / system / event arrival)
 */

import { StarSystemData } from './systems';

export type SoundscapeLayerKey =
  | 'deepSpaceDrone'
  | 'orbitalHarmonics'
  | 'solarWind'
  | 'eventChimes';

export interface SoundscapeSettings {
  enabled: boolean;
  masterVolume: number; // 0..1
  deepSpaceDrone: boolean;
  orbitalHarmonics: boolean;
  solarWind: boolean;
  eventChimes: boolean;
}

export const DEFAULT_SOUNDSCAPE_SETTINGS: SoundscapeSettings = {
  enabled: false,
  masterVolume: 0.45,
  deepSpaceDrone: true,
  orbitalHarmonics: true,
  solarWind: true,
  eventChimes: true,
};

export interface SoundscapeLayerDescriptor {
  key: SoundscapeLayerKey;
  label: string;
  description: string;
  accentClass: string;
}

export const SOUNDSCAPE_LAYERS: readonly SoundscapeLayerDescriptor[] = [
  {
    key: 'deepSpaceDrone',
    label: 'Deep Space Drone',
    description: 'Warm sub-harmonic pad tuned to host star temperature',
    accentClass: 'text-cyan-300',
  },
  {
    key: 'orbitalHarmonics',
    label: 'Orbital Harmonics',
    description: 'Crystalline overtones mapped from planetary period ratios',
    accentClass: 'text-violet-300',
  },
  {
    key: 'solarWind',
    label: 'Solar Wind Texture',
    description: 'Filtered plasma breeze modulated by orbital speed',
    accentClass: 'text-amber-300',
  },
  {
    key: 'eventChimes',
    label: 'Event Chimes',
    description: 'Soft resonant tone when focusing worlds or arriving at events',
    accentClass: 'text-emerald-300',
  },
];

/**
 * Counts how many individual soundscape layers are enabled.
 */
export function countActiveSoundscapeLayers(settings: SoundscapeSettings): number {
  return (
    (settings.deepSpaceDrone ? 1 : 0) +
    (settings.orbitalHarmonics ? 1 : 0) +
    (settings.solarWind ? 1 : 0) +
    (settings.eventChimes ? 1 : 0)
  );
}

/**
 * Maps a star's effective surface temperature (K) to a warm fundamental drone
 * frequency in Hz (roughly C2 ~65.4 Hz for cool M-dwarfs up to G2 ~98 Hz for hot stars).
 */
export function computeStarDroneFundamentalHz(starTempK: number): number {
  const safeTemp = Number.isFinite(starTempK) ? Math.max(2200, Math.min(12000, starTempK)) : 5778;
  const t = (Math.log(safeTemp) - Math.log(2200)) / (Math.log(12000) - Math.log(2200));
  return 65.41 + t * 32.59; // 65.4 Hz .. 98.0 Hz
}

/**
 * Derives up to 4 pleasant harmonic overtone frequencies (Hz) from a star system's
 * planetary orbital periods, folded cleanly into the 220–880 Hz acoustic window.
 */
export function computeOrbitalHarmonicFrequencies(system: StarSystemData): number[] {
  const baseHz = computeStarDroneFundamentalHz(system.starTempK) * 4; // ~260–392 Hz
  if (system.planets.length === 0) return [baseHz, baseHz * 1.5];

  const innerPeriod = Math.max(0.2, system.planets[0].orbitalPeriodDays);
  const selected = system.planets.slice(0, 4);
  return selected.map((planet, idx) => {
    const ratio = Math.max(1, planet.orbitalPeriodDays / innerPeriod);
    // Fold period ratio into 1..2 octave range using log2
    const octaveFold = Math.pow(2, Math.log2(ratio) % 1);
    const freq = baseHz * octaveFold * (idx % 2 === 1 ? 1.5 : 1);
    return Math.max(196, Math.min(880, freq));
  });
}

/**
 * Procedural Web Audio synthesizer managing live soundscape playback.
 * Safe in SSR/test environments (no-ops when AudioContext is unavailable).
 */
export class SpaceSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private droneFilter: BiquadFilterNode | null = null;
  private harmonicsGain: GainNode | null = null;
  private harmonicOscs: OscillatorNode[] = [];
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private disposed = false;

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. Deep Space Drone (root + fifth + soft octave through lowpass filter)
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 260;
    droneFilter.Q.value = 1.2;

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0;
    droneFilter.connect(droneGain);
    droneGain.connect(master);

    const droneRatios: Array<{ mult: number; type: OscillatorType; detune: number }> = [
      { mult: 1, type: 'sine', detune: -3 },
      { mult: 1.5, type: 'triangle', detune: 4 },
      { mult: 2, type: 'sine', detune: -2 },
    ];
    for (const cfg of droneRatios) {
      const osc = ctx.createOscillator();
      const subGain = ctx.createGain();
      osc.type = cfg.type;
      osc.frequency.value = 78 * cfg.mult;
      osc.detune.value = cfg.detune;
      subGain.gain.value = cfg.mult === 1 ? 0.36 : 0.14;
      osc.connect(subGain);
      subGain.connect(droneFilter);
      osc.start();
      this.droneOscs.push(osc);
    }
    this.droneFilter = droneFilter;
    this.droneGain = droneGain;

    // Slow breathing LFO modulating drone filter cutoff
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.08;
    lfoGain.gain.value = 75;
    lfo.connect(lfoGain);
    lfoGain.connect(droneFilter.frequency);
    lfo.start();
    this.lfoOsc = lfo;

    // 2. Orbital Harmonics (4 soft sine partials tuned to Keplerian periods)
    const harmonicsGain = ctx.createGain();
    harmonicsGain.gain.value = 0;
    harmonicsGain.connect(master);
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      const partialGain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = 261.63 * (1 + i * 0.25);
      partialGain.gain.value = 0.045 / (1 + i * 0.35);
      osc.connect(partialGain);
      partialGain.connect(harmonicsGain);
      osc.start();
      this.harmonicOscs.push(osc);
    }
    this.harmonicsGain = harmonicsGain;

    // 3. Solar Wind Texture (looped soft pink-ish noise through bandpass filter)
    const bufferLen = ctx.sampleRate * 4;
    const noiseBuffer = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.45;
    }

    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 1.6;

    const windGain = ctx.createGain();
    windGain.gain.value = 0;

    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSource.start();

    this.windSource = windSource;
    this.windFilter = windFilter;
    this.windGain = windGain;

    return ctx;
  }

  public applyState(
    settings: SoundscapeSettings,
    system: StarSystemData,
    absTimeScaleDaysPerSec: number
  ): void {
    if (this.disposed) return;
    if (!settings.enabled && !this.ctx) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.droneGain || !this.harmonicsGain || !this.windGain) {
      return;
    }

    if (settings.enabled && ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Autoplay resume will succeed on next user interaction
      });
    }

    const now = ctx.currentTime;
    const clampedVol = Math.max(0, Math.min(1, settings.masterVolume));
    const targetMaster = settings.enabled ? clampedVol * 0.65 : 0;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.12);

    this.droneGain.gain.setTargetAtTime(settings.deepSpaceDrone ? 0.55 : 0, now, 0.16);
    this.harmonicsGain.gain.setTargetAtTime(settings.orbitalHarmonics ? 0.5 : 0, now, 0.18);
    this.windGain.gain.setTargetAtTime(settings.solarWind ? 0.28 : 0, now, 0.16);

    // Retune drone & harmonics cleanly to the active star system
    const fundamental = computeStarDroneFundamentalHz(system.starTempK);
    const droneMults = [1, 1.5, 2];
    for (let i = 0; i < this.droneOscs.length; i++) {
      this.droneOscs[i].frequency.setTargetAtTime(fundamental * droneMults[i], now, 0.35);
    }

    const freqs = computeOrbitalHarmonicFrequencies(system);
    for (let i = 0; i < this.harmonicOscs.length; i++) {
      const f = freqs[i % freqs.length];
      this.harmonicOscs[i].frequency.setTargetAtTime(f, now, 0.35);
    }

    // Subtly shift solar wind bandpass frequency with orbital playback speed
    if (this.windFilter) {
      const speedNorm = Math.max(0, Math.min(1, Math.log10(Math.max(0.05, absTimeScaleDaysPerSec) * 20) / 4.2));
      const cutoff = 260 + speedNorm * 620;
      this.windFilter.frequency.setTargetAtTime(cutoff, now, 0.25);
    }
  }

  /**
   * Triggers a soft crystalline chime when focusing a body or landing on an event.
   */
  public playEventChime(settings: SoundscapeSettings, pitchHz = 528): void {
    if (this.disposed || !settings.enabled || !settings.eventChimes) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.value = Math.max(220, Math.min(1320, pitchHz));
    harmonic.type = 'triangle';
    harmonic.frequency.value = osc.frequency.value * 1.5;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.14, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    osc.connect(env);
    harmonic.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 1.2);
    harmonic.stop(now + 1.2);
  }

  public dispose(): void {
    this.disposed = true;
    for (const osc of this.droneOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    for (const osc of this.harmonicOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore
      }
    }
    try {
      this.windSource?.stop();
      this.windSource?.disconnect();
      this.lfoOsc?.stop();
      this.lfoOsc?.disconnect();
      this.droneFilter?.disconnect();
      this.windFilter?.disconnect();
      this.droneGain?.disconnect();
      this.harmonicsGain?.disconnect();
      this.windGain?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // Ignore
    }
    this.droneOscs = [];
    this.harmonicOscs = [];
    this.windSource = null;
    this.lfoOsc = null;
    this.droneFilter = null;
    this.windFilter = null;
    this.droneGain = null;
    this.harmonicsGain = null;
    this.windGain = null;
    this.masterGain = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
