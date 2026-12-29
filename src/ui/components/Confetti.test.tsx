import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/preact';
import { CONFETTI_MS, CONFETTI_PIECES, Confetti } from './Confetti';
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

  it('is CSS-animated (transform/opacity), ignores touches and respects reduced motion', () => {
    expect(confettiCss).toMatch(/\.confetti\s*\{[^}]*pointer-events:\s*none/);
    expect(confettiCss).toMatch(/@keyframes confetti-fall/);
    expect(confettiCss).toMatch(/animation:\s*confetti-fall 0\.8s/);
    expect(confettiCss).toMatch(/prefers-reduced-motion:\s*reduce/);
    expect(confettiCss).not.toMatch(/url\(/i);
  });
});
