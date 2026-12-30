import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { garage, resetState, settings } from '../../app/state';
import { createTestServices, withServices, type TestServices } from '../../app/testServices';
import type { Garage } from '../../core/model';
import { REWARDS } from '../../core/rewards/rewards';
import { GarageScreen } from './GarageScreen';
import garageCss from './GarageScreen.css?raw';

const TWO_RACES: Garage = {
  earnedRewardIds: ['stripe-yellow', 'sticker-star'],
  stripe: 'stripe-yellow',
  sticker: 'sticker-star',
  horn: 'horn-basic',
};

function renderGarage(start: Garage, services: TestServices = createTestServices()) {
  garage.value = start;
  render(withServices(<GarageScreen />, services));
  return services;
}

const tile = (id: string) => screen.getByTestId(`garage-item-${id}`);
const tileIds = () =>
  screen
    .queryAllByTestId(/^garage-item-/)
    .map((el) => el.getAttribute('data-testid')!.replace('garage-item-', ''));
const carEl = () => screen.getByTestId('garage-car');
const stripeOnCar = () =>
  carEl().querySelector('[data-testid="car-stripe"]')?.getAttribute('fill') ?? null;
const stickerOnCar = () => screen.getByTestId('car').getAttribute('data-sticker');

beforeEach(() => {
  window.history.replaceState(null, '', '#/garaza');
});

afterEach(() => {
  cleanup();
  resetState();
});

describe('GarageScreen', () => {
  it('without earned rewards shows only the car and the basic horn', () => {
    renderGarage({ earnedRewardIds: [], stripe: null, sticker: null, horn: 'horn-basic' });
    expect(carEl()).toBeTruthy();
    expect(tileIds()).toEqual(['horn-basic']);
    expect(tile('horn-basic').getAttribute('data-selected')).toBe('true');
    expect(screen.queryByTestId('car-stripe')).toBeNull();
    expect(screen.getByTestId('car').hasAttribute('data-sticker')).toBe(false);
    // The only other control is the back arrow.
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.getByTestId('back')).toBeTruthy();
  });

  it('after two races shows the yellow stripe and the star (worn) with the empty-slot tiles', () => {
    renderGarage(TWO_RACES);
    expect(tileIds()).toEqual([
      'no-stripe',
      'stripe-yellow',
      'no-sticker',
      'sticker-star',
      'horn-basic',
    ]);
    expect(tile('stripe-yellow').getAttribute('data-selected')).toBe('true');
    expect(tile('sticker-star').getAttribute('data-selected')).toBe('true');
    expect(tile('no-stripe').getAttribute('data-selected')).toBe('false');
    expect(
      tile('stripe-yellow').querySelector('[data-testid="garage-stripe"]')?.getAttribute('fill'),
    ).toBe('#FFD600');
    expect(stripeOnCar()).toBe('#FFD600');
    expect(stickerOnCar()).toBe('star');
  });

  it('"no stripe" takes the stripe off; the stripe tile puts it back (signal and repository)', async () => {
    const services = renderGarage(TWO_RACES);
    fireEvent.click(tile('no-stripe'));
    expect(stripeOnCar()).toBeNull();
    expect(tile('no-stripe').getAttribute('data-selected')).toBe('true');
    expect(tile('no-stripe').getAttribute('aria-pressed')).toBe('true');
    expect(tile('stripe-yellow').getAttribute('data-selected')).toBe('false');
    expect(garage.value.stripe).toBeNull();
    await waitFor(async () => expect((await services.repo.getGarage()).stripe).toBeNull());

    fireEvent.click(tile('stripe-yellow'));
    expect(stripeOnCar()).toBe('#FFD600');
    await waitFor(async () => expect(await services.repo.getGarage()).toEqual({ ...TWO_RACES }));
  });

  it('"no sticker" takes the sticker off; the star puts it back', async () => {
    const services = renderGarage(TWO_RACES);
    fireEvent.click(tile('no-sticker'));
    expect(screen.getByTestId('car').hasAttribute('data-sticker')).toBe(false);
    expect(garage.value.sticker).toBeNull();
    fireEvent.click(tile('sticker-star'));
    expect(stickerOnCar()).toBe('star');
    await waitFor(async () =>
      expect((await services.repo.getGarage()).sticker).toBe('sticker-star'),
    );
  });

  it('saves in tap order: the last tap stays stored', async () => {
    const services = renderGarage(TWO_RACES);
    const save = vi.spyOn(services.repo, 'saveGarage');
    fireEvent.click(tile('no-stripe'));
    fireEvent.click(tile('stripe-yellow'));
    fireEvent.click(tile('no-stripe'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
    expect((await services.repo.getGarage()).stripe).toBeNull();
  });

  it('tapping the already selected tile does not save again', async () => {
    const services = renderGarage(TWO_RACES);
    const save = vi.spyOn(services.repo, 'saveGarage');
    fireEvent.click(tile('stripe-yellow'));
    await act(async () => {});
    expect(save).not.toHaveBeenCalled();
  });

  it('a failing save keeps the choice on screen (no error shown to the child)', async () => {
    const services = renderGarage(TWO_RACES);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(services.repo, 'saveGarage').mockRejectedValue(new Error('disk full'));
    fireEvent.click(tile('no-stripe'));
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(stripeOnCar()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    error.mockRestore();
  });

  it('a horn tile selects the horn and plays it; tapping the car plays the selected horn', async () => {
    const services = renderGarage({
      ...TWO_RACES,
      earnedRewardIds: [...TWO_RACES.earnedRewardIds, 'horn-high'],
    });
    expect(tileIds().slice(-2)).toEqual(['horn-basic', 'horn-high']);

    fireEvent.click(carEl());
    expect(services.sfx.played).toEqual(['horn-basic']);

    fireEvent.click(tile('horn-high'));
    expect(services.sfx.played).toEqual(['horn-basic', 'horn-high']);
    expect(tile('horn-high').getAttribute('data-selected')).toBe('true');
    expect(tile('horn-basic').getAttribute('data-selected')).toBe('false');
    expect(garage.value.horn).toBe('horn-high');
    await waitFor(async () => expect((await services.repo.getGarage()).horn).toBe('horn-high'));

    fireEvent.click(carEl());
    expect(services.sfx.played.at(-1)).toBe('horn-high');

    // The basic horn tile goes back to the basic horn (and plays it).
    fireEvent.click(tile('horn-basic'));
    expect(services.sfx.played.at(-1)).toBe('horn-basic');
    expect(garage.value.horn).toBe('horn-basic');
    fireEvent.click(carEl());
    expect(services.sfx.played.at(-1)).toBe('horn-basic');
    // Audio is unlocked by every tap that plays (iOS).
    expect(services.sfx.unlockCount).toBe(5);
  });

  it('tapping the selected horn plays it again without saving', async () => {
    const services = renderGarage(TWO_RACES);
    const save = vi.spyOn(services.repo, 'saveGarage');
    fireEvent.click(tile('horn-basic'));
    fireEvent.click(tile('horn-basic'));
    expect(services.sfx.played).toEqual(['horn-basic', 'horn-basic']);
    await act(async () => {});
    expect(save).not.toHaveBeenCalled();
  });

  it('a failing horn does not break the screen', async () => {
    const services = renderGarage(TWO_RACES);
    vi.spyOn(services.sfx, 'play').mockRejectedValue(new Error('no audio'));
    fireEvent.click(carEl());
    await act(async () => {});
    expect(carEl()).toBeTruthy();
  });

  it('a full garage: every earned reward has a tile, the number sticker shows the car number', () => {
    settings.value = { ...settings.value, carNumber: 42 };
    renderGarage({
      earnedRewardIds: REWARDS.map((r) => r.id),
      stripe: 'stripe-blue',
      sticker: 'sticker-number',
      horn: 'horn-melody',
    });
    expect(tileIds()).toHaveLength(REWARDS.length + 3);
    expect(tile('sticker-number').textContent).toContain('42');
    expect(stickerOnCar()).toBe('number');
    expect(tile('horn-melody').getAttribute('data-selected')).toBe('true');
  });

  it('has no visible text: only digits of the number sticker; every control has an aria-label', () => {
    renderGarage({
      earnedRewardIds: REWARDS.map((r) => r.id),
      stripe: 'stripe-blue',
      sticker: 'sticker-number',
      horn: 'horn-low',
    });
    const root = screen.getByTestId('garage-screen');
    expect(root.textContent ?? '').not.toMatch(/\p{L}/u);
    for (const button of screen.getAllByRole('button')) {
      expect(button.getAttribute('aria-label')?.trim()).toBeTruthy();
    }
    expect(tile('stripe-yellow').getAttribute('aria-label')).toBe('Žuta traka');
    expect(tile('no-stripe').getAttribute('aria-label')).toBe('Bez trake');
    expect(tile('horn-basic').getAttribute('aria-label')).toBe('Obična truba');
    expect(carEl().getAttribute('aria-label')).toBe('Kiki, zatrubi');
  });

  it('tiles and the car are at least the touch minimum (64 px) in CSS', () => {
    const rule = (selector: string) => {
      const match = garageCss.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`));
      return match?.[1] ?? '';
    };
    for (const selector of ['.garage__tile', '.garage__car']) {
      expect(rule(selector)).toContain('min-width: var(--touch-min)');
      expect(rule(selector)).toContain('min-height: var(--touch-min)');
    }
    expect(garageCss).toMatch(/--garage-tile:\s*clamp\(var\(--touch-min\)/);
  });

  it('the back arrow goes home', () => {
    renderGarage(TWO_RACES);
    fireEvent.click(screen.getByTestId('back'));
    expect(window.location.hash).toBe('#/');
  });

  it('suppresses the long-press context menu on the whole screen (architecture §11.6)', () => {
    renderGarage(TWO_RACES);
    const root = screen.getByTestId('garage-screen');
    for (const el of [root, ...root.querySelectorAll('button, svg')]) {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });
});
