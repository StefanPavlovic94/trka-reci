// Fake SpeechRecognizer for unit tests (architecture §6): the test emits results and errors.
import type { RecognizerError, SpeechRecognizer } from '../ports';

export class FakeRecognizer implements SpeechRecognizer {
  onResult: ((alternatives: string[], isFinal: boolean) => void) | null = null;
  onError: ((e: RecognizerError) => void) | null = null;
  /** True between start() and stop(). */
  started = false;
  /** How many times start() was called (including idempotent repeats). */
  startCount = 0;
  stopCount = 0;
  ignoreCount = 0;

  constructor(readonly supported: boolean = true) {}

  start(): void {
    this.startCount++;
    if (!this.supported) {
      this.onError?.('unsupported');
      return;
    }
    this.started = true;
  }

  stop(): void {
    this.stopCount++;
    this.started = false;
  }

  ignoreCurrent(): void {
    this.ignoreCount++;
  }

  /** Emits a result (to `onResult`) as the browser would; final by default. */
  emitResult(alternatives: string | string[], isFinal = true): void {
    this.onResult?.(typeof alternatives === 'string' ? [alternatives] : alternatives, isFinal);
  }

  emitError(error: RecognizerError): void {
    this.onError?.(error);
  }
}
