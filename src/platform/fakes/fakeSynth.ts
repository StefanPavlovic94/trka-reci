// Fake SpeechSynth for unit tests (architecture §6): records what was spoken; resolves at once
// (default) or when the test calls finish().
import type { SpeakOptions, SpeechSynth } from '../ports';

export interface SpokenEntry {
  text: string;
  opts: SpeakOptions;
}

export class FakeSynth implements SpeechSynth {
  readonly spoken: SpokenEntry[] = [];
  cancelCount = 0;
  private waiting: (() => void)[] = [];

  /** `autoResolve: false` keeps every speak() pending until finish()/finishAll()/cancel(). */
  constructor(private readonly options: { autoResolve?: boolean } = {}) {}

  /** Texts passed to speak(), in call order. */
  get texts(): string[] {
    return this.spoken.map((s) => s.text);
  }

  /** Number of speak() calls not yet resolved (manual mode). */
  get pendingCount(): number {
    return this.waiting.length;
  }

  speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    this.spoken.push({ text, opts });
    if (this.options.autoResolve ?? true) return Promise.resolve();
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  /** Resolves the oldest pending speak(). */
  finish(): void {
    this.waiting.shift()?.();
  }

  finishAll(): void {
    const all = this.waiting;
    this.waiting = [];
    all.forEach((resolve) => resolve());
  }

  /** Like the real adapter, cancelling resolves everything pending. */
  cancel(): void {
    this.cancelCount++;
    this.finishAll();
  }
}
