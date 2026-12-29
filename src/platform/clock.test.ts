// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserClock, readTimeScale } from './clock';

afterEach(() => {
  delete window.__TRKA_E2E__;
  vi.restoreAllMocks();
});

describe('BrowserClock', () => {
  it('setTimeout multiplies ms by window.__TRKA_E2E__.timeScale when it exists', () => {
    window.__TRKA_E2E__ = { timeScale: 0.05 };
    const spy = vi.spyOn(window, 'setTimeout');
    const fn = () => {};
    new BrowserClock().setTimeout(fn, 8000);
    expect(spy).toHaveBeenCalledWith(fn, 400);
  });

  it('setTimeout uses scale 1 without window.__TRKA_E2E__', () => {
    const spy = vi.spyOn(window, 'setTimeout');
    const fn = () => {};
    new BrowserClock().setTimeout(fn, 600);
    expect(spy).toHaveBeenCalledWith(fn, 600);
  });

  it('reads the scale on every call (set after construction)', () => {
    const clock = new BrowserClock();
    window.__TRKA_E2E__ = { timeScale: 0.5 };
    const spy = vi.spyOn(window, 'setTimeout');
    clock.setTimeout(() => {}, 1000);
    expect(spy).toHaveBeenLastCalledWith(expect.any(Function), 500);
  });

  it('really fires the callback after the scaled time', async () => {
    window.__TRKA_E2E__ = { timeScale: 0.01 };
    const fired = await new Promise<number>((resolve) => {
      const start = Date.now();
      new BrowserClock().setTimeout(() => resolve(Date.now() - start), 1000);
    });
    expect(fired).toBeLessThan(500);
  });

  it('clearTimeout cancels the callback', async () => {
    const clock = new BrowserClock();
    const fn = vi.fn();
    const id = clock.setTimeout(fn, 5);
    clock.clearTimeout(id);
    await new Promise((r) => setTimeout(r, 20));
    expect(fn).not.toHaveBeenCalled();
  });

  it('now() is real time and never scaled', () => {
    window.__TRKA_E2E__ = { timeScale: 0.05 };
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    expect(new BrowserClock().now()).toBe(1_700_000_000_000);
  });
});

describe('readTimeScale', () => {
  it.each([
    [undefined, 1],
    [{}, 1],
    [{ timeScale: 0 }, 1],
    [{ timeScale: -2 }, 1],
    [{ timeScale: Number.NaN }, 1],
    [{ timeScale: Number.POSITIVE_INFINITY }, 1],
    [{ timeScale: '0.05' as unknown as number }, 1],
    [{ timeScale: 0.05 }, 0.05],
    [{ timeScale: 2 }, 2],
  ])('%j → %d', (config, expected) => {
    window.__TRKA_E2E__ = config;
    expect(readTimeScale(window)).toBe(expected);
  });
});
