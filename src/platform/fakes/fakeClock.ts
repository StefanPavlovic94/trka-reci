// Manually driven Clock for unit tests (architecture §6): time moves only through advance(ms).
import type { Clock } from '../ports';

interface Timer {
  id: number;
  due: number;
  fn: () => void;
}

/** 2026-01-15 10:00 local time — a fixed, readable default start. */
export const FAKE_CLOCK_START = new Date(2026, 0, 15, 10, 0, 0).getTime();

export class FakeClock implements Clock {
  private current: number;
  private nextId = 1;
  private timers: Timer[] = [];

  constructor(start: number = FAKE_CLOCK_START) {
    this.current = start;
  }

  now(): number {
    return this.current;
  }

  setTimeout(fn: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.push({ id, due: this.current + Math.max(0, ms), fn });
    return id;
  }

  clearTimeout(id: number): void {
    this.timers = this.timers.filter((t) => t.id !== id);
  }

  /** Number of scheduled, not yet fired callbacks. */
  get pendingCount(): number {
    return this.timers.length;
  }

  /**
   * Moves time forward by `ms`, firing every callback that becomes due, in order of due time
   * (ties: in scheduling order). Callbacks scheduled while advancing fire too if they fall due
   * within the window; `now()` equals each callback's due time while it runs.
   */
  advance(ms: number): void {
    const target = this.current + Math.max(0, ms);
    for (;;) {
      const next = this.nextDue(target);
      if (!next) break;
      this.timers = this.timers.filter((t) => t !== next);
      this.current = next.due;
      next.fn();
    }
    this.current = target;
  }

  private nextDue(limit: number): Timer | undefined {
    let best: Timer | undefined;
    for (const t of this.timers) {
      if (t.due <= limit && (!best || t.due < best.due)) best = t; // ties keep the earlier id
    }
    return best;
  }
}
