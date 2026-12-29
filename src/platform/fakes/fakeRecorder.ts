// Fake Recorder for unit tests (architecture §6): no microphone; stop() returns a small blob.
import type { Recorder } from '../ports';

export const FAKE_RECORDING_MIME = 'audio/webm';

export class FakeRecorder implements Recorder {
  readonly supported: boolean;
  /** True between a successful start() and stop(). */
  recording = false;
  private readonly denied: boolean;

  /** `denied: true` makes start() reject with `Error('not-allowed')`. */
  constructor(options: { supported?: boolean; denied?: boolean } = {}) {
    this.supported = options.supported ?? true;
    this.denied = options.denied ?? false;
  }

  async start(): Promise<void> {
    if (this.denied) throw new Error('not-allowed');
    this.recording = true;
  }

  async stop(): Promise<{ blob: Blob; mimeType: string }> {
    this.recording = false;
    return {
      blob: new Blob(['fake recording'], { type: FAKE_RECORDING_MIME }),
      mimeType: FAKE_RECORDING_MIME,
    };
  }
}
