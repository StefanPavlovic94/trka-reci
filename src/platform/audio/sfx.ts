// Generated sound effects (architecture §6): every sound is synthesized with Web Audio oscillators
// from the note table below (no audio files). All sounds go through one master gain of 0.3 on the
// shared AudioContext. Only cheerful sounds: no melody or pitch ramp ever goes down.
import { TIMING } from '../../core/race/raceMachine';
import type { Clock, Sfx, SfxName } from '../ports';
import type { AudioContextProvider } from './audioContext';

/** Master volume of all generated sounds ("moderate" volume, PRD §6). */
export const MASTER_GAIN = 0.3;
/** Sounds are scheduled slightly ahead of `currentTime` so the first note is not clipped. */
export const START_DELAY_S = 0.02;
/** Gain the envelope starts from and fades to (exponential ramps cannot reach 0). */
const SILENT = 0.0001;
/** The engine rises for exactly as long as the car drives to the next flag (T-038). */
export const ENGINE_DUR_S = TIMING.driveMs / 1000;

/** One oscillator of a sound. Times in seconds from the start of the sound. */
export interface Note {
  wave: OscillatorType;
  /** Frequency at the start of the note (Hz). */
  freq: number;
  /** When set, the frequency ramps (exponentially) to this value by the end of the note (Hz). */
  to?: number;
  start: number;
  dur: number;
  /** Envelope peak (0–1), before the master gain. */
  peak: number;
  /** Lowpass filter cutoff (Hz), to soften bright waves. */
  lowpass?: number;
  /** Volume wobble that makes the engine "brrr": rate in Hz, depth 0–0.5. */
  tremolo?: { rate: number; depth: number };
}

// Notes (Hz)
const G3 = 196;
const D4 = 293.66;
const G4 = 392;
const B4 = 493.88;
const C5 = 523.25;
const E5 = 659.25;
const D5 = 587.33;
const G5 = 783.99;
const C6 = 1046.5;
const E6 = 1318.51;

/** Sound table: every `SfxName` (the garage horns horn-high, horn-low and horn-melody since T-030). */
export const SOUNDS: { readonly [K in SfxName]?: readonly Note[] } = {
  // Motor "brrrm": rising sawtooth through a lowpass, with a rattle; lasts the whole drive.
  engine: [
    {
      wave: 'sawtooth',
      freq: 60,
      to: 180,
      start: 0,
      dur: ENGINE_DUR_S,
      peak: 0.8,
      lowpass: 900,
      tremolo: { rate: 28, depth: 0.3 },
    },
  ],
  // Softer motor after the last attempt: rising sine at half the engine's volume (a 60 Hz sine
  // would be inaudible on a phone speaker, hence the higher range).
  engineSoft: [
    {
      wave: 'sine',
      freq: 110,
      to: 330,
      start: 0,
      dur: ENGINE_DUR_S,
      peak: 0.4,
      tremolo: { rate: 20, depth: 0.15 },
    },
  ],
  // Flag reached: a short high "tink".
  tink: [{ wave: 'sine', freq: 1800, start: 0, dur: 0.18, peak: 0.6 }],
  // Joy: three rising tones (C major arpeggio).
  joy: [
    { wave: 'triangle', freq: C5, start: 0, dur: 0.14, peak: 0.6 },
    { wave: 'triangle', freq: E5, start: 0.12, dur: 0.14, peak: 0.6 },
    { wave: 'triangle', freq: G5, start: 0.24, dur: 0.3, peak: 0.6 },
  ],
  // Finish line: a short rising four-note fanfare, last note held.
  fanfare: [
    { wave: 'square', freq: G4, start: 0, dur: 0.14, peak: 0.35, lowpass: 2500 },
    { wave: 'square', freq: C5, start: 0.15, dur: 0.14, peak: 0.35, lowpass: 2500 },
    { wave: 'square', freq: E5, start: 0.3, dur: 0.14, peak: 0.35, lowpass: 2500 },
    { wave: 'square', freq: G5, start: 0.45, dur: 0.5, peak: 0.35, lowpass: 2500 },
  ],
  // Basic horn: "beep-beep" of a major third (two oscillators together).
  'horn-basic': [
    { wave: 'square', freq: G4, start: 0, dur: 0.18, peak: 0.3, lowpass: 1800 },
    { wave: 'square', freq: B4, start: 0, dur: 0.18, peak: 0.3, lowpass: 1800 },
    { wave: 'square', freq: G4, start: 0.25, dur: 0.3, peak: 0.3, lowpass: 1800 },
    { wave: 'square', freq: B4, start: 0.25, dur: 0.3, peak: 0.3, lowpass: 1800 },
  ],
  // High horn (reward): three quick bright "bip" beeps of a high major third C6+E6.
  'horn-high': [0, 0.15, 0.3].flatMap((start) => [
    { wave: 'triangle' as const, freq: C6, start, dur: 0.1, peak: 0.4 },
    { wave: 'triangle' as const, freq: E6, start, dur: 0.1, peak: 0.4 },
  ]),
  // Low horn (reward): two long, round "tuuut" honks of a low fifth G3+D4.
  'horn-low': [0, 0.5].flatMap((start) => [
    { wave: 'square' as const, freq: G3, start, dur: 0.4, peak: 0.35, lowpass: 900 },
    { wave: 'square' as const, freq: D4, start, dur: 0.4, peak: 0.35, lowpass: 900 },
  ]),
  // Melody horn (reward): a cheerful rising tune C5-D5-E5-G5-C6, last note held.
  'horn-melody': [
    { wave: 'triangle', freq: C5, start: 0, dur: 0.12, peak: 0.55 },
    { wave: 'triangle', freq: D5, start: 0.13, dur: 0.12, peak: 0.55 },
    { wave: 'triangle', freq: E5, start: 0.26, dur: 0.12, peak: 0.55 },
    { wave: 'triangle', freq: G5, start: 0.39, dur: 0.12, peak: 0.55 },
    { wave: 'triangle', freq: C6, start: 0.52, dur: 0.35, peak: 0.55 },
  ],
};

/** Length of a sound in seconds (end of its last note); 0 for an unknown sound. */
export function soundDuration(name: SfxName): number {
  const notes = SOUNDS[name] ?? [];
  return notes.reduce((end, n) => Math.max(end, n.start + n.dur), 0);
}

export interface SfxDeps {
  /** Shared AudioContext (`createAudioContextProvider`). */
  audio: AudioContextProvider;
  /** Resolves `play()` when the sound is over (scaled in e2e, ADR-0004). */
  clock: Clock;
}

export function createSfx(deps: SfxDeps): Sfx {
  let master: GainNode | null = null;

  function masterGain(ctx: AudioContext): GainNode {
    if (!master) {
      master = ctx.createGain();
      master.gain.value = MASTER_GAIN;
      master.connect(ctx.destination);
    }
    return master;
  }

  function scheduleNote(ctx: AudioContext, out: AudioNode, note: Note, t0: number): void {
    const start = t0 + note.start;
    const end = start + note.dur;
    const nodes: AudioNode[] = [];

    const osc = ctx.createOscillator();
    osc.type = note.wave;
    osc.frequency.setValueAtTime(note.freq, start);
    if (note.to !== undefined) osc.frequency.exponentialRampToValueAtTime(note.to, end);
    nodes.push(osc);
    let last: AudioNode = osc;

    if (note.lowpass !== undefined) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = note.lowpass;
      last = last.connect(filter);
      nodes.push(filter);
    }

    let lfo: OscillatorNode | null = null;
    if (note.tremolo) {
      // Gain wobbles between 1 - 2·depth and 1: base value plus an LFO of ±depth.
      const trem = ctx.createGain();
      trem.gain.value = 1 - note.tremolo.depth;
      lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = note.tremolo.rate;
      const depth = ctx.createGain();
      depth.gain.value = note.tremolo.depth;
      lfo.connect(depth).connect(trem.gain);
      last = last.connect(trem);
      nodes.push(trem, lfo, depth);
    }

    const env = ctx.createGain();
    const attack = Math.min(0.02, note.dur / 4);
    const release = Math.min(0.08, note.dur / 3);
    env.gain.value = SILENT;
    env.gain.setValueAtTime(SILENT, start);
    env.gain.linearRampToValueAtTime(note.peak, start + attack);
    env.gain.setValueAtTime(note.peak, end - release);
    env.gain.exponentialRampToValueAtTime(SILENT, end);
    last.connect(env).connect(out);
    nodes.push(env);

    // Free the nodes once the note is over.
    osc.onended = () => {
      for (const node of nodes) node.disconnect();
    };
    osc.start(start);
    osc.stop(end);
    lfo?.start(start);
    lfo?.stop(end);
  }

  return {
    play(name: SfxName): Promise<void> {
      const notes = SOUNDS[name];
      const ctx = deps.audio.get();
      if (!ctx || !notes) return Promise.resolve();
      try {
        const out = masterGain(ctx);
        const t0 = ctx.currentTime + START_DELAY_S;
        for (const note of notes) scheduleNote(ctx, out, note, t0);
      } catch (error) {
        console.error('Sound effect failed', error);
        return Promise.resolve();
      }
      const ms = Math.ceil((START_DELAY_S + soundDuration(name)) * 1000);
      return new Promise<void>((resolve) => {
        deps.clock.setTimeout(resolve, ms);
      });
    },

    unlock(): void {
      deps.audio.unlock();
    },
  };
}
