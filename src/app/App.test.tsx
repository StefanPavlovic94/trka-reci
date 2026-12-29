import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { App } from './App';
import { navigate } from './router';
import { withServices } from './testServices';

async function goTo(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new Event('hashchange'));
  });
}

beforeEach(() => {
  window.history.replaceState(null, '', '#/');
});

afterEach(cleanup);

describe('App', () => {
  it('renders the home screen inside the app shell on #/', () => {
    render(withServices(<App />));
    const shell = screen.getByTestId('app-shell');
    expect(shell.tagName).toBe('MAIN');
    expect(shell.getAttribute('data-route')).toBe('home');
    expect(screen.getByTestId('home-screen')).toBeTruthy();
  });

  it.each([
    ['#/garaza', 'garage'],
    ['#/roditelj', 'parentHome'],
    ['#/roditelj/nivoi/l2', 'parentLevelWords'],
    ['#/roditelj/o-igri', 'parentAbout'],
  ])('maps %s to a placeholder screen for %s', async (hash, name) => {
    render(withServices(<App />));
    await goTo(hash);
    expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe(name);
    expect(screen.getByTestId(`placeholder-${name}`)).toBeTruthy();
    expect(screen.queryByTestId('home-screen')).toBeNull();
  });

  it('renders the race screen on #/staza/l1', async () => {
    render(withServices(<App />));
    await goTo('#/staza/l1');
    expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('race');
    expect(screen.getByTestId('race-screen')).toBeTruthy();
    expect(screen.queryByTestId('home-screen')).toBeNull();
  });

  it.each(['#/staza/l9', '#/staza/l3'])('redirects %s (invalid or locked) to #/', async (hash) => {
    render(withServices(<App />));
    await goTo(hash);
    expect(window.location.hash).toBe('#/');
    expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('home');
    expect(screen.getByTestId('home-screen')).toBeTruthy();
    expect(screen.queryByTestId('race-screen')).toBeNull();
  });

  it('follows navigation from the home screen and back', async () => {
    render(withServices(<App />));
    await act(async () => {
      fireEvent.click(screen.getByTestId('home-car'));
      window.dispatchEvent(new Event('hashchange'));
    });
    expect(screen.getByTestId('placeholder-garage')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByTestId('back'));
      window.dispatchEvent(new Event('hashchange'));
    });
    expect(window.location.hash).toBe('#/');
    expect(screen.getByTestId('home-screen')).toBeTruthy();
  });

  it('shows home for an unknown route and normalizes the hash to #/', async () => {
    render(withServices(<App />));
    await goTo('#/nepoznato');
    expect(screen.getByTestId('home-screen')).toBeTruthy();
    expect(window.location.hash).toBe('#/');
  });

  it('navigate with replace updates the route without a new history entry', async () => {
    render(withServices(<App />));
    const before = window.history.length;
    await act(async () => navigate('#/garaza', { replace: true }));
    expect(window.location.hash).toBe('#/garaza');
    expect(window.history.length).toBe(before);
    expect(screen.getByTestId('placeholder-garage')).toBeTruthy();
  });
});
