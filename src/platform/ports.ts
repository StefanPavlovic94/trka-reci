// Ports (architecture §6): every browser API the game needs sits behind one of these interfaces.
// Concrete adapters live next to this file and are created only in main.tsx; unit tests use
// src/platform/fakes/.
import type { RecognizerError, SfxName } from '../core/model';

// Both are defined in core because the reducer uses them (ADR-0012).
export type { RecognizerError, SfxName };

/** Time source. Every game wait goes through `setTimeout` so e2e can scale it (ADR-0004). */
export interface Clock {
  /** Current time in ms (epoch). Never scaled. */
  now(): number;
  /** Schedules `fn` after `ms`; `BrowserClock` multiplies `ms` by the e2e `timeScale`. */
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

/** Speech recognition ('sr-RS', continuous, interim results, 5 alternatives). */
export interface SpeechRecognizer {
  readonly supported: boolean;
  /** Idempotent; when unsupported, immediately emits `onError('unsupported')`. */
  start(): void;
  /** Idempotent; turns automatic restart off. */
  stop(): void;
  /**
   * Drops what was heard so far: the utterance in progress (e.g. the car's own voice) and any that
   * starts within a short grace period never reaches `onResult`. Recognition keeps running.
   */
  ignoreCurrent(): void;
  onResult: ((alternatives: string[], isFinal: boolean) => void) | null;
  onError: ((e: RecognizerError) => void) | null;
}

export interface SpeakOptions {
  /** Slower speech (rate 0.6 instead of 0.9) — last attempt. */
  slow?: boolean;
  /** Stretch the word for levels 1–2 ("brrrm" → "brrrrrm", "bum" → "buuum"). */
  stretch?: boolean;
}

/** Speech synthesis. */
export interface SpeechSynth {
  /** Resolves when speech ends, on an error or after a timeout; never rejects. */
  speak(text: string, opts?: SpeakOptions): Promise<void>;
  cancel(): void;
}

/** Plays the parent's recordings. */
export interface ClipPlayer {
  /** Resolves on 'ended' (or an error / `stop()`); never rejects. */
  play(blob: Blob, opts?: { slow?: boolean }): Promise<void>;
  stop(): void;
}

/** Generated sound effects (Web Audio). */
export interface Sfx {
  play(name: SfxName): Promise<void>;
  /** Resumes the audio context; called on the first user gesture (iOS). */
  unlock(): void;
}

/** Why a recording could not start (the message of the `Error` the recorder rejects with). */
export type RecorderError = 'not-allowed' | 'unsupported' | 'failed';

/** Voice recording (MediaRecorder), at most 10 s. */
export interface Recorder {
  readonly supported: boolean;
  /**
   * Starts recording (idempotent while recording). Rejects with `Error('not-allowed')` when microphone
   * permission is denied, `Error('unsupported')` without MediaRecorder/getUserMedia, else `Error('failed')`.
   */
  start(): Promise<void>;
  /** Stops (if still recording) and returns the recording; rejects when nothing was started. */
  stop(): Promise<{ blob: Blob; mimeType: string }>;
  /** Called when the recorder stopped by itself after 10 s; `stop()` then returns that recording. */
  onAutoStop: (() => void) | null;
}

/** Picture of a word from a file or the camera (canvas), architecture §6. */
export interface ImageResizer {
  /** The picture as JPEG, at most 512 px on the longer side; rejects when it cannot be decoded. */
  resize(file: Blob): Promise<Blob>;
}
