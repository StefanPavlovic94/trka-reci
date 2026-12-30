import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { App } from './App';
import { navigate } from './router';
import { parentSession, resetState } from './state';
import { createTestServices, withServices } from './testServices';
import { seedDefaults } from '../storage/seed';

async function goTo(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new Event('hashchange'));
  });
}

beforeEach(() => {
  window.history.replaceState(null, '', '#/');
});

afterEach(() => {
  cleanup();
  resetState();
});

describe('App', () => {
  it('renders the home screen inside the app shell on #/', () => {
    render(withServices(<App />));
    const shell = screen.getByTestId('app-shell');
    expect(shell.tagName).toBe('MAIN');
    expect(shell.getAttribute('data-route')).toBe('home');
    expect(screen.getByTestId('home-screen')).toBeTruthy();
  });

  it('maps #/garaza to the garage screen', async () => {
    render(withServices(<App />));
    await goTo('#/garaza');
    expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('garage');
    expect(screen.getByTestId('garage-screen')).toBeTruthy();
    expect(screen.queryByTestId('home-screen')).toBeNull();
  });

  describe('parent routes', () => {
    it.each([
      '#/roditelj',
      '#/roditelj/nivoi',
      '#/roditelj/nivoi/l2',
      '#/roditelj/nivoi/l2/nova',
      '#/roditelj/rec/w1',
      '#/roditelj/podesavanja',
      '#/roditelj/napredak',
      '#/roditelj/backup',
      '#/roditelj/o-igri',
    ])('without the parent session %s redirects to #/', async (hash) => {
      render(withServices(<App />));
      await goTo(hash);
      expect(window.location.hash).toBe('#/');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('home');
      expect(screen.getByTestId('home-screen')).toBeTruthy();
    });

    it('a direct load of a parent route without the session shows home', async () => {
      window.history.replaceState(null, '', '#/roditelj/podesavanja');
      render(withServices(<App />));
      await act(async () => {});
      expect(window.location.hash).toBe('#/');
      expect(screen.getByTestId('home-screen')).toBeTruthy();
    });

    it('moving between two guarded routes keeps redirecting', async () => {
      render(withServices(<App />));
      await goTo('#/roditelj/napredak');
      expect(window.location.hash).toBe('#/');
      await goTo('#/roditelj/backup');
      expect(window.location.hash).toBe('#/');
      expect(screen.getByTestId('home-screen')).toBeTruthy();
    });

    it('with the session #/roditelj shows the parent menu', async () => {
      render(withServices(<App />));
      parentSession.value = true;
      await goTo('#/roditelj');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('parentHome');
      expect(screen.getByTestId('parent-home')).toBeTruthy();
    });

    it('with the session #/roditelj/podesavanja shows the settings; the back arrow goes to the menu', async () => {
      render(withServices(<App />));
      parentSession.value = true;
      await goTo('#/roditelj/podesavanja');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('parentSettings');
      expect(screen.getByTestId('parent-settings')).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Podešavanja');
      await act(async () => {
        fireEvent.click(screen.getByTestId('back'));
        window.dispatchEvent(new Event('hashchange'));
      });
      expect(window.location.hash).toBe('#/roditelj');
      expect(screen.getByTestId('parent-home')).toBeTruthy();
      expect(parentSession.value).toBe(true);
    });

    it('with the session #/roditelj/o-igri shows "O igri"; the back arrow goes to the menu', async () => {
      render(withServices(<App />));
      parentSession.value = true;
      await goTo('#/roditelj/o-igri');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('parentAbout');
      expect(screen.getByTestId('parent-about')).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('O igri');
      await act(async () => {
        fireEvent.click(screen.getByTestId('back'));
        window.dispatchEvent(new Event('hashchange'));
      });
      expect(window.location.hash).toBe('#/roditelj');
      expect(screen.getByTestId('parent-home')).toBeTruthy();
      expect(parentSession.value).toBe(true);
    });

    it('with the session #/roditelj/backup shows "Backup i uvoz"; the back arrow goes to the menu', async () => {
      render(withServices(<App />));
      parentSession.value = true;
      await goTo('#/roditelj/backup');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('parentBackup');
      expect(screen.getByTestId('parent-backup')).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Backup i uvoz');
      await act(async () => {
        fireEvent.click(screen.getByTestId('back'));
        window.dispatchEvent(new Event('hashchange'));
      });
      expect(window.location.hash).toBe('#/roditelj');
      expect(screen.getByTestId('parent-home')).toBeTruthy();
      expect(parentSession.value).toBe(true);
    });

    it('with the session #/roditelj/napredak shows the progress; the back arrow goes to the menu', async () => {
      render(withServices(<App />));
      parentSession.value = true;
      await goTo('#/roditelj/napredak');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('parentProgress');
      expect(screen.getByTestId('parent-progress')).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Napredak');
      await act(async () => {
        fireEvent.click(screen.getByTestId('back'));
        window.dispatchEvent(new Event('hashchange'));
      });
      expect(window.location.hash).toBe('#/roditelj');
      expect(screen.getByTestId('parent-home')).toBeTruthy();
    });

    it('with the session #/roditelj/nivoi shows the levels and #/roditelj/nivoi/l2 the words', async () => {
      render(withServices(<App />));
      parentSession.value = true;
      await goTo('#/roditelj/nivoi');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('parentLevels');
      expect(screen.getByTestId('parent-levels')).toBeTruthy();
      await goTo('#/roditelj/nivoi/l2');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('parentLevelWords');
      expect(screen.getByTestId('parent-level-words').getAttribute('data-level-id')).toBe('l2');
      await act(async () => {
        fireEvent.click(screen.getByTestId('back'));
        window.dispatchEvent(new Event('hashchange'));
      });
      expect(window.location.hash).toBe('#/roditelj/nivoi');
      expect(screen.getByTestId('parent-levels')).toBeTruthy();
      await act(async () => {
        fireEvent.click(screen.getByTestId('back'));
        window.dispatchEvent(new Event('hashchange'));
      });
      expect(window.location.hash).toBe('#/roditelj');
      expect(parentSession.value).toBe(true);
    });

    it('with the session …/nova and #/roditelj/rec/:wordId show the word editor', async () => {
      const services = createTestServices();
      await seedDefaults(services.repo);
      render(withServices(<App />, services));
      parentSession.value = true;
      await goTo('#/roditelj/nivoi/l2/nova');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('wordNew');
      expect(screen.getByTestId('word-editor').getAttribute('data-mode')).toBe('new');
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nova reč');

      await goTo('#/roditelj/rec/l2-auto');
      expect(screen.getByTestId('app-shell').getAttribute('data-route')).toBe('wordEdit');
      expect(screen.getByTestId('word-editor').getAttribute('data-mode')).toBe('edit');
      expect(((await screen.findByLabelText('Tekst reči')) as HTMLInputElement).value).toBe('auto');
      await act(async () => {
        fireEvent.click(screen.getByTestId('back'));
        window.dispatchEvent(new Event('hashchange'));
      });
      expect(window.location.hash).toBe('#/roditelj/nivoi/l2');
      expect(screen.getByTestId('parent-level-words')).toBeTruthy();
    });

    it('"Nazad na igru" goes home and the parent routes are guarded again', async () => {
      render(withServices(<App />));
      parentSession.value = true;
      await goTo('#/roditelj');
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Nazad na igru' }));
        window.dispatchEvent(new Event('hashchange'));
      });
      expect(window.location.hash).toBe('#/');
      expect(screen.getByTestId('home-screen')).toBeTruthy();
      expect(parentSession.value).toBe(false);
      await goTo('#/roditelj');
      expect(window.location.hash).toBe('#/');
      expect(screen.getByTestId('home-screen')).toBeTruthy();
    });

    it('leaving the parent area for a child route (e.g. back gesture) ends the session', async () => {
      render(withServices(<App />));
      parentSession.value = true;
      await goTo('#/roditelj');
      await goTo('#/');
      expect(parentSession.value).toBe(false);
      await goTo('#/roditelj');
      expect(window.location.hash).toBe('#/');
      expect(screen.getByTestId('home-screen')).toBeTruthy();
    });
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
    expect(screen.getByTestId('garage-screen')).toBeTruthy();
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
    expect(screen.getByTestId('garage-screen')).toBeTruthy();
  });
});
