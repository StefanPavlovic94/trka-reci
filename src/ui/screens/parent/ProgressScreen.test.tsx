import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { parentSession, resetState } from '../../../app/state';
import { createTestServices, withServices, type TestServices } from '../../../app/testServices';
import { seedDefaults } from '../../../storage/seed';
import { ProgressScreen } from './ProgressScreen';

let services: TestServices;

/** The fake clock's day (FAKE_CLOCK_START, 2026-01-15 local) and the day before. */
const TODAY = '2026-01-15';
const YESTERDAY = '2026-01-14';
const todayAt = (h: number) => new Date(2026, 0, 15, h, 0).toISOString();
const yesterdayAt = (h: number) => new Date(2026, 0, 14, h, 0).toISOString();

beforeEach(async () => {
  window.history.replaceState(null, '', '#/roditelj/napredak');
  parentSession.value = true;
  services = createTestServices();
  await seedDefaults(services.repo);
});

afterEach(() => {
  cleanup();
  resetState();
  vi.restoreAllMocks();
});

async function renderProgress() {
  const view = render(withServices(<ProgressScreen />, services));
  await screen.findByTestId('stats-row-l1-brrrm');
  return view;
}

/** [shown, recognized, confirmed, last success] of a word's row. */
const cells = (wordId: string) =>
  ['shown', 'recognized', 'confirmed', 'last-success'].map(
    (col) =>
      screen.getByTestId(`stats-row-${wordId}`).querySelector(`[data-col="${col}"]`)!.textContent,
  );

const periodButton = (name: 'Danas' | 'Ukupno') => screen.getByRole('button', { name });

async function addStats() {
  const { repo } = services;
  await repo.addStat('l1-brrrm', YESTERDAY, { shown: 2, recognized: 1 }, yesterdayAt(9));
  await repo.addStat('l1-brrrm', TODAY, { shown: 1, recognized: 1 }, todayAt(9));
  await repo.addStat('l3-mama', YESTERDAY, { shown: 3, confirmed: 2 }, yesterdayAt(8));
  await repo.addStat('l2-stop', TODAY, { shown: 1 });
}

describe('ProgressScreen', () => {
  it('starts with "Danas" pressed and shows every word grouped by level, with zeros and "—"', async () => {
    await renderProgress();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Napredak');
    expect(periodButton('Danas').getAttribute('aria-pressed')).toBe('true');
    expect(periodButton('Ukupno').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('parent-progress').getAttribute('data-period')).toBe('today');

    const tables = screen.getAllByRole('table');
    expect(tables.map((t) => t.getAttribute('data-testid'))).toEqual([
      'stats-level-l1',
      'stats-level-l2',
      'stats-level-l3',
      'stats-level-l4',
    ]);
    expect(within(tables[0]).getByText('Zvuci auta — danas')).toBeTruthy();
    const headers = within(tables[0])
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual(['Reč', 'Prikazano', 'Prepoznato', 'Potvrđeno', 'Poslednji uspeh']);
    expect(screen.getAllByTestId(/^stats-row-/)).toHaveLength(25);
    expect(
      within(screen.getByTestId('stats-row-l1-bibip')).getByRole('rowheader').textContent,
    ).toBe('bi-bip');
    expect(cells('l1-bibip')).toEqual(['0', '0', '0', '—']);
  });

  it('"Danas" shows only today; "Ukupno" sums all days with the latest success date', async () => {
    await addStats();
    await renderProgress();
    expect(cells('l1-brrrm')).toEqual(['1', '1', '0', '15.01.2026.']);
    expect(cells('l3-mama')).toEqual(['0', '0', '0', '—']);
    // Shown without a success: no date.
    expect(cells('l2-stop')).toEqual(['1', '0', '0', '—']);

    fireEvent.click(periodButton('Ukupno'));
    expect(periodButton('Ukupno').getAttribute('aria-pressed')).toBe('true');
    expect(periodButton('Danas').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Zvuci auta — ukupno')).toBeTruthy();
    expect(cells('l1-brrrm')).toEqual(['3', '2', '0', '15.01.2026.']);
    expect(cells('l3-mama')).toEqual(['3', '0', '2', '14.01.2026.']);
    expect(cells('l2-stop')).toEqual(['1', '0', '0', '—']);

    fireEvent.click(periodButton('Danas'));
    expect(cells('l1-brrrm')).toEqual(['1', '1', '0', '15.01.2026.']);
  });

  it('"today" is the local day of the services clock', async () => {
    await addStats();
    services.clock.advance(24 * 60 * 60 * 1000);
    await renderProgress();
    // A day later nothing happened "today" yet.
    expect(cells('l1-brrrm')).toEqual(['0', '0', '0', '—']);
  });

  it('a level without words is left out', async () => {
    for (const w of await services.repo.listWords('l4')) await services.repo.deleteWord(w.id);
    await renderProgress();
    expect(screen.queryByTestId('stats-level-l4')).toBeNull();
    expect(screen.getAllByRole('table')).toHaveLength(3);
  });

  it('"Obriši statistiku" asks first; "Otkaži" and Escape delete nothing', async () => {
    await addStats();
    const clear = vi.spyOn(services.repo, 'clearStats');
    await renderProgress();
    fireEvent.click(screen.getByRole('button', { name: 'Obriši statistiku' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.getAttribute('data-testid')).toBe('confirm-clear-stats');
    expect(within(dialog).getByRole('heading').textContent).toBe('Brisanje statistike');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Otkaži' }));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Otkaži' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Obriši statistiku' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();

    expect(clear).not.toHaveBeenCalled();
    expect(await services.repo.listStats()).toHaveLength(4);
    expect(cells('l1-brrrm')).toEqual(['1', '1', '0', '15.01.2026.']);
  });

  it('confirming clears the statistics (repo.clearStats) and shows zeros', async () => {
    await addStats();
    await renderProgress();
    fireEvent.click(screen.getByRole('button', { name: 'Obriši statistiku' }));
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Obriši' }),
      );
    });
    await screen.findByRole('status');
    expect(screen.getByRole('status').textContent).toBe('Statistika je obrisana.');
    expect(await services.repo.listStats()).toEqual([]);
    expect(cells('l1-brrrm')).toEqual(['0', '0', '0', '—']);
    fireEvent.click(periodButton('Ukupno'));
    expect(cells('l1-brrrm')).toEqual(['0', '0', '0', '—']);
    expect(cells('l3-mama')).toEqual(['0', '0', '0', '—']);
    // The words stay.
    expect(screen.getAllByTestId(/^stats-row-/)).toHaveLength(25);
  });

  it('a failed clear shows an alert and keeps the table', async () => {
    await addStats();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(services.repo, 'clearStats').mockRejectedValue(new Error('quota'));
    await renderProgress();
    fireEvent.click(screen.getByRole('button', { name: 'Obriši statistiku' }));
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Obriši' }),
      );
    });
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Brisanje nije uspelo. Pokušajte ponovo.'),
    );
    expect(cells('l1-brrrm')).toEqual(['1', '1', '0', '15.01.2026.']);
    expect(
      (screen.getByRole('button', { name: 'Obriši statistiku' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it('a failed read shows an alert', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(services.repo, 'listStats').mockRejectedValue(new Error('broken'));
    render(withServices(<ProgressScreen />, services));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Statistiku nije moguće učitati.'),
    );
    expect(screen.queryAllByRole('table')).toHaveLength(0);
    expect(
      (screen.getByRole('button', { name: 'Obriši statistiku' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('the back arrow goes to the parent menu', async () => {
    await renderProgress();
    fireEvent.click(screen.getByTestId('back'));
    expect(window.location.hash).toBe('#/roditelj');
  });
});
