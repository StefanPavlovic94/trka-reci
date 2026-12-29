import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { progress, resetState, settings } from '../../app/state';
import { RaceScreen } from './RaceScreen';
import raceCss from './RaceScreen.css?raw';

beforeEach(() => {
  window.history.replaceState(null, '', '#/staza/l1');
});

afterEach(() => {
  cleanup();
  resetState();
});

describe('RaceScreen', () => {
  it('shows the track with 5 lowered flags, the finish and the car', () => {
    render(<RaceScreen levelId="l1" />);
    const root = screen.getByTestId('race-screen');
    expect(root.getAttribute('aria-label')).toBe('Staza 1');
    expect(root.getAttribute('data-level-id')).toBe('l1');
    expect(root.querySelector('[data-testid="track"]')).toBeTruthy();
    for (let n = 1; n <= 5; n++) {
      expect(screen.getByTestId(`flag-${n}`).getAttribute('data-raised')).toBe('false');
    }
    expect(screen.getByTestId('finish-line')).toBeTruthy();
    expect(screen.getByTestId('car').getAttribute('data-state')).toBe('idle');
  });

  it('shows the race stage (camera over the track world) with the car at the start', () => {
    render(<RaceScreen levelId="l1" />);
    const root = screen.getByTestId('race-screen');
    const viewport = screen.getByTestId('race-viewport');
    expect(root.contains(viewport)).toBe(true);
    expect(viewport.contains(screen.getByTestId('race-world'))).toBe(true);
    const car = screen.getByTestId('race-car');
    expect(car.getAttribute('data-position')).toBe('0');
    expect(car.contains(screen.getByTestId('car'))).toBe(true);
    expect(screen.queryByTestId('race-bubble')).toBeNull();
  });

  it('shows the car with the name and number from settings', () => {
    settings.value = { ...settings.value, carName: 'Bobi', carNumber: 12 };
    render(<RaceScreen levelId="l1" />);
    expect(screen.getByTestId('car').getAttribute('aria-label')).toBe('Bobi');
    expect(screen.getByTestId('car-number').textContent).toBe('12');
  });

  it('a locked level renders nothing and redirects to #/ without a history entry', () => {
    const before = window.history.length;
    render(<RaceScreen levelId="l3" />);
    expect(screen.queryByTestId('race-screen')).toBeNull();
    expect(window.location.hash).toBe('#/');
    expect(window.history.length).toBe(before);
  });

  it('an unlocked level other than l1 is shown', () => {
    progress.value = { unlockedLevelIds: ['l1', 'l2', 'l3'], completedRaces: 2 };
    window.history.replaceState(null, '', '#/staza/l3');
    render(<RaceScreen levelId="l3" />);
    expect(screen.getByTestId('race-screen').getAttribute('aria-label')).toBe('Staza 3');
    expect(window.location.hash).toBe('#/staza/l3');
  });

  it('all graphics are inline SVG and there is no visible text except the car number', () => {
    const { container } = render(<RaceScreen levelId="l1" />);
    expect(container.querySelectorAll('img, image, picture, canvas, video')).toHaveLength(0);
    expect(container.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2); // track + car
    const text = (screen.getByTestId('race-screen').textContent ?? '').replace(/\s/g, '');
    expect(text).toBe('7');
    expect(raceCss).not.toMatch(/url\(/i);
  });

  it('covers the whole screen without overflow (the stage is positioned inside it)', () => {
    expect(raceCss).toMatch(/\.race\s*\{[^}]*overflow:\s*hidden/);
    expect(raceCss).toMatch(/\.race\s*\{[^}]*position:\s*relative/);
    expect(raceCss).toMatch(/\.race\s*\{[^}]*height:\s*100dvh/);
  });
});
