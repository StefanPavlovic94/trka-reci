import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { parentSession, progress, resetState, wordCounts } from '../../../app/state';
import { createTestServices, withServices, type TestServices } from '../../../app/testServices';
import { seedDefaults } from '../../../storage/seed';
import { LevelsScreen } from './LevelsScreen';
import levelsCss from './LevelsScreen.css?raw';
import parentCss from './parent.css?raw';
import { strings } from '../../strings';

let services: TestServices;

beforeEach(async () => {
  window.history.replaceState(null, '', '#/roditelj/nivoi');
  parentSession.value = true;
  services = createTestServices();
  await seedDefaults(services.repo);
});

afterEach(() => {
  cleanup();
  resetState();
  vi.restoreAllMocks();
});

const card = (id: string) => screen.getByTestId(`parent-level-${id}`);
const lockSwitch = (name: string) =>
  screen.getByRole('switch', { name: `Otključan: ${name}` }) as HTMLInputElement;

describe('strings.parentLevels.wordCount', () => {
  it('uses the Serbian plural of "reč"', () => {
    const f = strings.parentLevels.wordCount;
    expect([0, 1, 2, 5, 11, 21, 25, 101, 111].map(f)).toEqual([
      '0 reči',
      '1 reč',
      '2 reči',
      '5 reči',
      '11 reči',
      '21 reč',
      '25 reči',
      '101 reč',
      '111 reči',
    ]);
  });
});

describe('LevelsScreen', () => {
  it('lists the 4 levels with their name, word count and a link to their words', async () => {
    render(withServices(<LevelsScreen />, services));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nivoi i reči');
    const items = within(screen.getByRole('list', { name: 'Nivoi' })).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    const expected = [
      ['l1', 'Zvuci auta', '6 reči'],
      ['l2', 'Slogovi i kratke reči', '6 reči'],
      ['l3', 'Reči sa slike', '8 reči'],
      ['l4', 'Dve reči', '5 reči'],
    ];
    for (const [id, name, count] of expected) {
      const link = within(card(id)).getByRole('link');
      expect(link.getAttribute('href')).toBe(`#/roditelj/nivoi/${id}`);
      expect(link.textContent).toContain(name);
      await waitFor(() =>
        expect(within(card(id)).getByTestId('word-count').textContent).toBe(count),
      );
    }
  });

  it('re-reads the word counts from the repository on entry', async () => {
    await services.repo.deleteWord('l4-autoide');
    render(withServices(<LevelsScreen />, services));
    await waitFor(() =>
      expect(within(card('l4')).getByTestId('word-count').textContent).toBe('4 reči'),
    );
    expect(wordCounts.value.l4).toBe(4);
  });

  it('shows the lock state; l1 is always unlocked and its switch is disabled', () => {
    progress.value = { unlockedLevelIds: ['l1', 'l2'], completedRaces: 1 };
    render(withServices(<LevelsScreen />, services));
    const l1 = lockSwitch('Zvuci auta');
    expect(l1.checked).toBe(true);
    expect(l1.disabled).toBe(true);
    expect(card('l1').textContent).toContain('Prvi nivo je uvek otključan.');
    expect(lockSwitch('Slogovi i kratke reči').checked).toBe(true);
    expect(lockSwitch('Reči sa slike').checked).toBe(false);
    expect(lockSwitch('Reči sa slike').disabled).toBe(false);
  });

  it('unlocking a level saves the progress and updates the signal; locking it again too', async () => {
    render(withServices(<LevelsScreen />, services));
    await act(async () => {
      fireEvent.click(lockSwitch('Reči sa slike'));
    });
    await waitFor(() => expect(progress.value.unlockedLevelIds).toEqual(['l1', 'l3']));
    expect((await services.repo.getProgress()).unlockedLevelIds).toEqual(['l1', 'l3']);
    await waitFor(() => expect(lockSwitch('Reči sa slike').checked).toBe(true));

    await act(async () => {
      fireEvent.click(lockSwitch('Reči sa slike'));
    });
    await waitFor(() => expect(progress.value.unlockedLevelIds).toEqual(['l1']));
    expect((await services.repo.getProgress()).unlockedLevelIds).toEqual(['l1']);
  });

  it('keeps the stored completedRaces when toggling', async () => {
    await services.repo.saveProgress({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 3 });
    render(withServices(<LevelsScreen />, services));
    await act(async () => {
      fireEvent.click(lockSwitch('Dve reči'));
    });
    await waitFor(() =>
      expect(progress.value).toEqual({ unlockedLevelIds: ['l1', 'l2', 'l4'], completedRaces: 3 }),
    );
  });

  it('a failed save shows an alert and keeps the progress', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(services.repo, 'saveProgress').mockRejectedValue(new Error('quota'));
    render(withServices(<LevelsScreen />, services));
    await act(async () => {
      fireEvent.click(lockSwitch('Reči sa slike'));
    });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Čuvanje nije uspelo. Pokušajte ponovo.',
    );
    expect(progress.value.unlockedLevelIds).toEqual(['l1']);
    await waitFor(() => expect(lockSwitch('Reči sa slike').checked).toBe(false));
  });

  it('marks a level without words as not playable', async () => {
    for (const w of await services.repo.listWords('l2')) await services.repo.deleteWord(w.id);
    render(withServices(<LevelsScreen />, services));
    await waitFor(() =>
      expect(card('l2').textContent).toContain('Nema reči — nivo se ne može igrati.'),
    );
    expect(within(card('l2')).getByTestId('word-count').textContent).toBe('0 reči');
    expect(card('l3').textContent).not.toContain('Nema reči');
  });

  it('the back arrow goes to the parent menu', () => {
    render(withServices(<LevelsScreen />, services));
    fireEvent.click(screen.getByTestId('back'));
    expect(window.location.hash).toBe('#/roditelj');
  });

  it('switches and links are at least 48 px high', () => {
    expect(levelsCss).toMatch(
      /\.parent-levels__switch\s*\{[^}]*min-height:\s*var\(--touch-min-parent\)/,
    );
    expect(levelsCss).toMatch(
      /\.parent-levels__link\s*\{[^}]*min-height:\s*var\(--touch-min-parent\)/,
    );
    expect(parentCss).toMatch(
      /\.parent-screen__button\s*\{[^}]*min-height:\s*var\(--touch-min-parent\)/,
    );
  });
});
