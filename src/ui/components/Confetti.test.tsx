import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/preact';
import {
  CONFETTI_FALL_MS,
  CONFETTI_MAX_MS,
  CONFETTI_MS,
  CONFETTI_PIECES,
  Confetti,
} from './Confetti';
import confettiCss from './Confetti.css?raw';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Confetti', () => {
  it('shows nothing before the first burst', () => {
    render(<Confetti burst={0} />);
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('a burst shows SVG pieces for ~1 s and then disappears', () => {
    const { rerender } = render(<Confetti burst={0} />);
    rerender(<Confetti burst={1} />);
    const confetti = screen.getByTestId('confetti');
    expect(confetti.getAttribute('aria-hidden')).toBe('true');
    expect(confetti.querySelectorAll('svg')).toHaveLength(CONFETTI_PIECES);
    expect(confetti.textContent).toBe('');
    expect(CONFETTI_MS).toBe(1000);

    act(() => {
      vi.advanceTimersByTime(CONFETTI_MS - 1);
    });
    expect(screen.queryByTestId('confetti')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('every new burst starts again (a fresh element, a fresh 1 s)', () => {
    const { rerender } = render(<Confetti burst={1} />);
    const first = screen.getByTestId('confetti');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    rerender(<Confetti burst={2} />);
    const second = screen.getByTestId('confetti');
    expect(second).not.toBe(first);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.queryByTestId('confetti')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('is gone within 1.5 s: every piece finishes its fall before the burst is removed (T-038)', () => {
    expect(CONFETTI_MAX_MS).toBeLessThanOrEqual(1500);
    expect(CONFETTI_MS).toBeLessThanOrEqual(CONFETTI_MAX_MS);
    expect(confettiCss).toMatch(
      new RegExp(`animation:\\s*confetti-fall ${CONFETTI_FALL_MS / 1000}s[^;]*forwards`),
    );
    render(<Confetti burst={1} />);
    const delays = [...screen.getByTestId('confetti').querySelectorAll('svg')].map((piece) =>
      parseFloat((piece as SVGElement).style.animationDelay),
    );
    expect(delays).toHaveLength(CONFETTI_PIECES);
    expect(Math.max(...delays) + CONFETTI_FALL_MS).toBeLessThanOrEqual(CONFETTI_MS);
  });

  it('is CSS-animated (transform/opacity) and ignores touches', () => {
    expect(confettiCss).toMatch(/\.confetti\s*\{[^}]*pointer-events:\s*none/);
    expect(confettiCss).toMatch(/@keyframes confetti-fall/);
    expect(confettiCss).not.toMatch(/url\(/i);
    const keyframes = confettiCss.match(/@keyframes confetti-fall\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
    const props = [...keyframes.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    expect(new Set(props)).toEqual(new Set(['opacity', 'transform']));
  });

  it('is turned off for prefers-reduced-motion (T-038)', () => {
    const reduced = confettiCss.match(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*)\}\s*$/,
    );
    expect(reduced, 'Confetti.css ends with a prefers-reduced-motion block').not.toBeNull();
    expect(reduced?.[1]).toMatch(/\.confetti\s*\{[^}]*display:\s*none/);
  });
});
