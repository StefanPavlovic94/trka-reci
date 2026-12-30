import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { HOLD_MS, HoldButton } from './HoldButton';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup() {
  const onHold = vi.fn();
  render(
    <HoldButton onHold={onHold} label="Roditeljski deo" testId="hold">
      x
    </HoldButton>,
  );
  return { onHold, button: screen.getByTestId('hold') };
}

describe('HoldButton', () => {
  it('holds for 3000 ms of real time by default', () => {
    expect(HOLD_MS).toBe(3000);
  });

  it('released after 2.9 s does not fire', () => {
    const { onHold, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(2900);
    fireEvent.pointerUp(button, { button: 0 });
    vi.advanceTimersByTime(10_000);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('held for 3.0 s fires exactly once', () => {
    const { onHold, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(2999);
    expect(onHold).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onHold).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    fireEvent.pointerUp(button, { button: 0 });
    vi.advanceTimersByTime(10_000);
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('a short tap (click) does nothing', () => {
    const { onHold, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    fireEvent.pointerUp(button, { button: 0 });
    fireEvent.click(button);
    vi.advanceTimersByTime(10_000);
    expect(onHold).not.toHaveBeenCalled();
  });

  it.each(['pointerLeave', 'pointerCancel'] as const)('%s before 3 s cancels the hold', (ev) => {
    const { onHold, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(2000);
    fireEvent[ev](button);
    vi.advanceTimersByTime(10_000);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('a new hold after a cancelled one needs the full 3 s again', () => {
    const { onHold, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(2500);
    fireEvent.pointerUp(button, { button: 0 });
    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(2500);
    expect(onHold).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('a second pointer during the hold does not restart or double the timer', () => {
    const { onHold, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(1000);
    fireEvent.pointerDown(button, { button: 0 });
    vi.advanceTimersByTime(2000);
    expect(onHold).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('ignores non-primary buttons', () => {
    const { onHold, button } = setup();
    fireEvent.pointerDown(button, { button: 2 });
    vi.advanceTimersByTime(5000);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('every hold of 3 s fires once', () => {
    const { onHold, button } = setup();
    for (let i = 1; i <= 2; i++) {
      fireEvent.pointerDown(button, { button: 0 });
      vi.advanceTimersByTime(3000);
      fireEvent.pointerUp(button, { button: 0 });
      expect(onHold).toHaveBeenCalledTimes(i);
    }
  });

  it('prevents the long-press context menu', () => {
    const { button } = setup();
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('unmounting during the hold cancels it', () => {
    const { onHold, button } = setup();
    fireEvent.pointerDown(button, { button: 0 });
    cleanup();
    vi.advanceTimersByTime(5000);
    expect(onHold).not.toHaveBeenCalled();
  });

  it('is a labelled button with the given class', () => {
    const onHold = vi.fn();
    render(<HoldButton onHold={onHold} label="Roditeljski deo" testId="hold" class="gear" />);
    const button = screen.getByTestId('hold');
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-label')).toBe('Roditeljski deo');
    expect(button.className).toBe('hold-button gear');
  });

  it('uses a custom hold time', () => {
    const onHold = vi.fn();
    render(<HoldButton onHold={onHold} label="x" testId="hold" holdMs={500} />);
    fireEvent.pointerDown(screen.getByTestId('hold'), { button: 0 });
    vi.advanceTimersByTime(500);
    expect(onHold).toHaveBeenCalledTimes(1);
  });
});
