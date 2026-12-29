// Fake ClipPlayer for unit tests (architecture §6): records played clips; resolves at once
// (default) or when the test calls finish().
import type { ClipPlayer } from '../ports';

export interface PlayedClip {
  blob: Blob;
  slow: boolean;
}

export class FakeClipPlayer implements ClipPlayer {
  readonly played: PlayedClip[] = [];
  stopCount = 0;
  private waiting: (() => void)[] = [];

  /** `autoResolve: false` keeps every play() pending until finish()/stop(). */
  constructor(private readonly options: { autoResolve?: boolean } = {}) {}

  get pendingCount(): number {
    return this.waiting.length;
  }

  play(blob: Blob, opts: { slow?: boolean } = {}): Promise<void> {
    this.played.push({ blob, slow: opts.slow ?? false });
    if (this.options.autoResolve ?? true) return Promise.resolve();
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  /** Resolves the oldest pending play() (as if the clip ended). */
  finish(): void {
    this.waiting.shift()?.();
  }

  /** Like the real adapter, stopping resolves what is playing. */
  stop(): void {
    this.stopCount++;
    const all = this.waiting;
    this.waiting = [];
    all.forEach((resolve) => resolve());
  }
}
