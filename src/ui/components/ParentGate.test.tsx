import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { resetState, settings } from '../../app/state';
import { ParentGate } from './ParentGate';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  resetState();
});

function hold(ms: number) {
  const gear = screen.getByTestId('parent-gear');
  fireEvent.pointerDown(gear, { button: 0 });
  act(() => {
    vi.advanceTimersByTime(ms);
  });
  fireEvent.pointerUp(gear, { button: 0 });
}

const type = (digits: string) => {
  for (const d of digits) fireEvent.click(screen.getByTestId(`pin-key-${d}`));
};

describe('ParentGate', () => {
  it('renders the gear as a labelled button with the given class, no pin pad', () => {
    render(<ParentGate onUnlock={() => {}} class="home__gear" />);
    const gear = screen.getByTestId('parent-gear');
    expect(gear.getAttribute('aria-label')).toBe('Roditeljski deo');
    expect(gear.classList.contains('home__gear')).toBe(true);
    expect(gear.querySelector('svg')).not.toBeNull();
    expect(screen.queryByTestId('pin-pad')).toBeNull();
  });

  it('a short tap or a hold shorter than 3 s does not open the pin pad', () => {
    render(<ParentGate onUnlock={() => {}} />);
    fireEvent.click(screen.getByTestId('parent-gear'));
    hold(2900);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByTestId('pin-pad')).toBeNull();
  });

  it('holding 3 s opens the pin pad; the right PIN from settings unlocks and closes it', () => {
    settings.value = { ...settings.value, pin: '4321' };
    const onUnlock = vi.fn();
    render(<ParentGate onUnlock={onUnlock} />);
    hold(3000);
    expect(screen.getByTestId('pin-pad')).toBeTruthy();
    type('1234');
    expect(onUnlock).not.toHaveBeenCalled();
    expect(screen.getByTestId('pin-pad')).toBeTruthy();
    type('4321');
    expect(onUnlock).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('pin-pad')).toBeNull();
  });

  it('cancel closes the pin pad; the next entry needs the hold again', () => {
    const onUnlock = vi.fn();
    render(<ParentGate onUnlock={onUnlock} />);
    hold(3000);
    fireEvent.click(screen.getByTestId('pin-cancel'));
    expect(screen.queryByTestId('pin-pad')).toBeNull();
    fireEvent.click(screen.getByTestId('parent-gear'));
    expect(screen.queryByTestId('pin-pad')).toBeNull();
    hold(3000);
    type('1234');
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });
});
