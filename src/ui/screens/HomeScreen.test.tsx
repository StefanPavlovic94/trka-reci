import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { garage, parentSession, progress, resetState, settings, wordCounts } from '../../app/state';
import { createTestServices, withServices } from '../../app/testServices';
import { HomeScreen } from './HomeScreen';

beforeEach(() => {
  window.location.hash = '#/';
});

afterEach(() => {
  cleanup();
  resetState();
});

const levelIds = ['l1', 'l2', 'l3', 'l4'] as const;

describe('HomeScreen', () => {
  it('shows four level cards: l1 unlocked, l2–l4 locked with a padlock', () => {
    render(withServices(<HomeScreen />));
    for (const id of levelIds) {
      const card = screen.getByTestId(`level-card-${id}`);
      const locked = id !== 'l1';
      expect(card.getAttribute('data-locked')).toBe(String(locked));
      expect(card.querySelector('[data-testid="level-lock"]') !== null).toBe(locked);
      // Mini track with flags in every card.
      expect(card.querySelectorAll('[data-testid="level-map-flag"]').length).toBeGreaterThan(0);
    }
  });

  it('colors an unlocked map with the level color and a locked one grey', () => {
    render(withServices(<HomeScreen />));
    const l1 = screen.getByTestId('level-card-l1');
    const l2 = screen.getByTestId('level-card-l2');
    expect(l1.innerHTML).toContain('#FFC107');
    expect(l2.innerHTML).not.toContain('#4CAF50');
    expect(l2.innerHTML).toContain('#9E9E9E');
  });

  it('the car wears the stripe and sticker selected in the garage (garage signal)', () => {
    render(withServices(<HomeScreen />));
    expect(screen.queryByTestId('car-stripe')).toBeNull();
    act(() => {
      garage.value = {
        earnedRewardIds: ['stripe-yellow', 'sticker-star'],
        stripe: 'stripe-yellow',
        sticker: 'sticker-star',
        horn: 'horn-basic',
      };
    });
    const car = screen.getByTestId('home-car');
    expect(car.querySelector('[data-testid="car-stripe"]')?.getAttribute('fill')).toBe('#FFD600');
    expect(car.querySelector('[data-testid="car-sticker"]')?.getAttribute('data-sticker')).toBe(
      'star',
    );
  });

  it('follows the progress signal', () => {
    progress.value = { unlockedLevelIds: ['l1', 'l2'], completedRaces: 1 };
    render(withServices(<HomeScreen />));
    expect(screen.getByTestId('level-card-l2').getAttribute('data-locked')).toBe('false');
    expect(screen.getByTestId('level-card-l3').getAttribute('data-locked')).toBe('true');
  });

  it('shows a level without words as locked, even when it is unlocked', () => {
    progress.value = { unlockedLevelIds: ['l1', 'l2'], completedRaces: 1 };
    wordCounts.value = { l1: 0, l2: 0, l3: 8, l4: 5 };
    render(withServices(<HomeScreen />));
    for (const id of ['l1', 'l2']) {
      const card = screen.getByTestId(`level-card-${id}`);
      expect(card.getAttribute('data-locked')).toBe('true');
      expect(card.querySelector('[data-testid="level-lock"]')).not.toBeNull();
      fireEvent.click(card);
    }
    expect(window.location.hash).toBe('#/');
  });

  it('follows the word counts signal', () => {
    wordCounts.value = { l1: 1, l2: 6, l3: 8, l4: 5 };
    render(withServices(<HomeScreen />));
    expect(screen.getByTestId('level-card-l1').getAttribute('data-locked')).toBe('false');
  });

  it('tapping an unlocked card navigates to its track', () => {
    render(withServices(<HomeScreen />));
    fireEvent.click(screen.getByTestId('level-card-l1'));
    expect(window.location.hash).toBe('#/staza/l1');
  });

  it('tapping an unlocked card unlocks audio and warms up speech synthesis (§11.6)', () => {
    const services = createTestServices();
    render(withServices(<HomeScreen />, services));
    fireEvent.click(screen.getByTestId('level-card-l1'));
    expect(services.sfx.unlockCount).toBe(1);
    expect(services.synth.texts).toEqual(['']);
    expect(window.location.hash).toBe('#/staza/l1');
  });

  it('tapping a locked card does nothing', () => {
    const services = createTestServices();
    render(withServices(<HomeScreen />, services));
    fireEvent.click(screen.getByTestId('level-card-l3'));
    expect(window.location.hash).toBe('#/');
    expect(services.sfx.unlockCount).toBe(0);
    expect(services.synth.texts).toEqual([]);
  });

  it('tapping the car opens the garage', () => {
    render(withServices(<HomeScreen />));
    fireEvent.click(screen.getByTestId('home-car'));
    expect(window.location.hash).toBe('#/garaza');
  });

  it('shows the car with the name and number from settings, inside the garage', () => {
    settings.value = { ...settings.value, carName: 'Bobi', carNumber: 12 };
    render(withServices(<HomeScreen />));
    const homeCar = screen.getByTestId('home-car');
    expect(homeCar.getAttribute('aria-label')).toBe('Bobi, garaža');
    expect(screen.getByTestId('car-number').textContent).toBe('12');
    expect(screen.getByTestId('garage-backdrop')).toBeTruthy();
  });

  it('a tap on the parent gear does nothing; hold 3 s + PIN opens the parent area', () => {
    vi.useFakeTimers();
    try {
      render(withServices(<HomeScreen />));
      const gear = screen.getByTestId('parent-gear');
      fireEvent.click(gear);
      expect(screen.queryByTestId('pin-pad')).toBeNull();
      expect(window.location.hash).toBe('#/');

      fireEvent.pointerDown(gear, { button: 0 });
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      fireEvent.pointerUp(gear, { button: 0 });
      expect(screen.getByTestId('pin-pad')).toBeTruthy();

      for (const d of '0000') fireEvent.click(screen.getByTestId(`pin-key-${d}`));
      expect(parentSession.value).toBe(false);
      expect(window.location.hash).toBe('#/');

      for (const d of '1234') fireEvent.click(screen.getByTestId(`pin-key-${d}`));
      expect(parentSession.value).toBe(true);
      expect(window.location.hash).toBe('#/roditelj');
      expect(screen.queryByTestId('pin-pad')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('every interactive element has a Serbian aria-label', () => {
    render(withServices(<HomeScreen />));
    const buttons = screen.getByTestId('home-screen').querySelectorAll('button');
    expect(buttons.length).toBe(6); // car, gear, 4 cards
    const labels = [...buttons].map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Kiki, garaža',
      'Roditeljski deo',
      'Staza 1',
      'Staza 2, zaključana',
      'Staza 3, zaključana',
      'Staza 4, zaključana',
    ]);
  });

  it('has no visible text except the car number', () => {
    render(withServices(<HomeScreen />));
    const text = (screen.getByTestId('home-screen').textContent ?? '').replace(/\s/g, '');
    expect(text).toMatch(/^\d*$/);
  });

  it('suppresses the long-press context menu on the whole screen (architecture §11.6)', () => {
    render(withServices(<HomeScreen />));
    const root = screen.getByTestId('home-screen');
    for (const el of [root, ...root.querySelectorAll('button, svg')]) {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });
});
