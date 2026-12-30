// BrowserClock (architecture §6, §11.3, ADR-0004): real time, with every wait multiplied by
// `window.__TRKA_E2E__.timeScale` when the Playwright init script sets it — the only test hook in
// production code.
import type { Clock } from './ports';

/** E2E configuration set only by the Playwright init script (e2e/support/fakes.ts). */
export interface TrkaE2EConfig {
  timeScale?: number;
}

declare global {
  interface Window {
    __TRKA_E2E__?: TrkaE2EConfig;
  }
}

/** The e2e time scale, or 1 when absent or invalid (not a finite number > 0). */
export function readTimeScale(win: Window | undefined): number {
  const scale = win?.__TRKA_E2E__?.timeScale;
  return typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : 1;
}

export class BrowserClock implements Clock {
  constructor(private readonly win: Window = window) {}

  now(): number {
    return Date.now();
  }

  setTimeout(fn: () => void, ms: number): number {
    return this.win.setTimeout(fn, ms * readTimeScale(this.win));
  }

  clearTimeout(id: number): void {
    this.win.clearTimeout(id);
  }
}
