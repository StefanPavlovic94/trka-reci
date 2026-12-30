// Fake Recorder for unit tests (architecture §6): no microphone; stop() returns a small new blob.
import type { Recorder, RecorderError } from '../ports';

export const FAKE_RECORDING_MIME = 'audio/webm';

export class FakeRecorder implements Recorder {
  readonly supported: boolean;
  onAutoStop: (() => void) | null = null;
  /** True between a successful start() and stop() / autoStop(). */
  recording = false;
  /** Error the next start() calls reject with (`null` = they succeed). */
  fail: RecorderError | null;
  startCount = 0;
  /** Blobs returned by stop(), in order. */
  readonly results: Blob[] = [];
  /** A recording finished by autoStop() and not yet taken by stop(). */
  private stopped = false;

  /** `denied: true` makes start() reject with `Error('not-allowed')`; unsupported → 'unsupported'. */
  constructor(options: { supported?: boolean; denied?: boolean } = {}) {
    this.supported = options.supported ?? true;
    this.fail = !this.supported ? 'unsupported' : options.denied ? 'not-allowed' : null;
  }

  async start(): Promise<void> {
    this.startCount++;
    if (this.fail) throw new Error(this.fail);
    this.recording = true;
    this.stopped = false;
  }

  async stop(): Promise<{ blob: Blob; mimeType: string }> {
    if (!this.recording && !this.stopped) throw new Error('not-recording');
    this.recording = false;
    this.stopped = false;
    const blob = new Blob([`fake recording ${this.results.length + 1}`], {
      type: FAKE_RECORDING_MIME,
    });
    this.results.push(blob);
    return { blob, mimeType: FAKE_RECORDING_MIME };
  }

  /** As if the 10 s limit was reached: recording stops and onAutoStop is called. */
  autoStop(): void {
    if (!this.recording) return;
    this.recording = false;
    this.stopped = true;
    this.onAutoStop?.();
  }
}
