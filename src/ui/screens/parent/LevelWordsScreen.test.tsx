import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { parentSession, resetState, wordCounts } from '../../../app/state';
import { createTestServices, withServices, type TestServices } from '../../../app/testServices';
import { seedDefaults } from '../../../storage/seed';
import { strings } from '../../strings';
import { LevelWordsScreen, moveId, wordEditHash } from './LevelWordsScreen';
import wordsCss from './LevelWordsScreen.css?raw';

let services: TestServices;

beforeEach(async () => {
  window.history.replaceState(null, '', '#/roditelj/nivoi/l2');
  parentSession.value = true;
  services = createTestServices();
  await seedDefaults(services.repo);
});

afterEach(() => {
  cleanup();
  resetState();
  vi.restoreAllMocks();
});

const L2 = ['l2-ide', 'l2-stop', 'l2-gas', 'l2-bum', 'l2-auto', 'l2-ajde'];

async function renderLevel(levelId: 'l1' | 'l2' | 'l3' | 'l4' = 'l2') {
  const view = render(withServices(<LevelWordsScreen levelId={levelId} />, services));
  await screen.findByRole('list');
  return view;
}

const rowIds = () =>
  screen.getAllByTestId(/^word-row-/).map((r) => r.getAttribute('data-testid')!.slice(9));
const storedIds = async (levelId: 'l2' = 'l2') =>
  (await services.repo.listWords(levelId)).map((w) => w.id);

describe('moveId', () => {
  it('swaps with the neighbour and ignores moves past the ends', () => {
    expect(moveId(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveId(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveId(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveId(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
    expect(moveId(['a'], 5, 1)).toEqual(['a']);
  });
});

describe('wordEditHash', () => {
  it('encodes the word id', () => {
    expect(wordEditHash('l3-kuca')).toBe('#/roditelj/rec/l3-kuca');
    expect(wordEditHash('a/b c')).toBe('#/roditelj/rec/a%2Fb%20c');
  });
});

describe('LevelWordsScreen', () => {
  it('shows the level name and its words in order with picture and text', async () => {
    await renderLevel();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Slogovi i kratke reči');
    expect(rowIds()).toEqual(L2);
    const row = screen.getByTestId('word-row-l2-stop');
    expect(row.textContent).toContain('stop');
    expect(row.textContent).toContain('🛑');
    expect(within(row).queryByTestId('has-recording')).toBeNull();
  });

  it('marks a word that has a recording and shows a placeholder for a photo', async () => {
    const word = (await services.repo.getWord('l2-gas'))!;
    await services.repo.saveWord({
      ...word,
      recordingId: 'rec-1',
      image: { kind: 'media', mediaId: 'img-1' },
    });
    await renderLevel();
    const row = screen.getByTestId('word-row-l2-gas');
    expect(within(row).getByRole('img', { name: 'ima snimak' })).toBeTruthy();
    expect(row.textContent).toContain('🖼️');
  });

  it('shows the stored photo of a word (WordImage) and frees its URL when leaving', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test/gas');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const blob = new Blob(['jpeg'], { type: 'image/jpeg' });
    await services.repo.putMedia({
      id: 'img-gas',
      kind: 'image',
      mimeType: 'image/jpeg',
      blob,
      createdAt: '2026-12-30T10:00:00.000Z',
    });
    const word = (await services.repo.getWord('l2-gas'))!;
    await services.repo.saveWord({ ...word, image: { kind: 'media', mediaId: 'img-gas' } });
    const view = await renderLevel();
    const row = screen.getByTestId('word-row-l2-gas');
    await waitFor(() => expect(within(row).getByTestId('word-image').tagName).toBe('IMG'));
    expect(within(row).getByTestId('word-image').getAttribute('src')).toBe('blob:test/gas');
    expect(create).toHaveBeenCalledWith(blob);
    view.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:test/gas');
  });

  it('a row links to the word editor', async () => {
    await renderLevel();
    const link = within(screen.getByTestId('word-row-l2-auto')).getByRole('link');
    expect(link.getAttribute('href')).toBe('#/roditelj/rec/l2-auto');
  });

  it('"Dodaj reč" links to the editor of a new word in this level', async () => {
    await renderLevel();
    expect(screen.getByRole('link', { name: 'Dodaj reč' }).getAttribute('href')).toBe(
      '#/roditelj/nivoi/l2/nova',
    );
  });

  it('up is disabled for the first word and down for the last one', async () => {
    await renderLevel();
    const btn = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
    expect(btn('Pomeri gore: ide').disabled).toBe(true);
    expect(btn('Pomeri dole: ide').disabled).toBe(false);
    expect(btn('Pomeri dole: ajde').disabled).toBe(true);
    expect(btn('Pomeri gore: ajde').disabled).toBe(false);
  });

  it('moving a word down/up reorders the list and the repository', async () => {
    await renderLevel();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Pomeri dole: ide' }));
    });
    await waitFor(() => expect(rowIds()).toEqual(['l2-stop', 'l2-ide', ...L2.slice(2)]));
    expect(await storedIds()).toEqual(['l2-stop', 'l2-ide', ...L2.slice(2)]);
    const orders = (await services.repo.listWords('l2')).map((w) => w.order);
    expect(orders).toEqual([0, 1, 2, 3, 4, 5]);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Pomeri gore: ajde' }));
    });
    await waitFor(() =>
      expect(rowIds()).toEqual(['l2-stop', 'l2-ide', 'l2-gas', 'l2-bum', 'l2-ajde', 'l2-auto']),
    );
  });

  it('delete asks for confirmation; cancel keeps the word', async () => {
    await renderLevel();
    fireEvent.click(screen.getByRole('button', { name: 'Obriši: gas' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Brisanje reči' });
    expect(dialog.textContent).toContain('„gas“');
    expect(document.activeElement?.textContent).toBe('Otkaži');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Otkaži' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(rowIds()).toEqual(L2);
    expect(await storedIds()).toEqual(L2);
  });

  it('Escape closes the confirmation without deleting', async () => {
    await renderLevel();
    fireEvent.click(screen.getByRole('button', { name: 'Obriši: gas' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(await storedIds()).toEqual(L2);
  });

  it('confirming deletes the word and refreshes the word counts', async () => {
    const deleteWord = vi.spyOn(services.repo, 'deleteWord');
    await renderLevel();
    fireEvent.click(screen.getByRole('button', { name: 'Obriši: gas' }));
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Obriši' }),
      );
    });
    await waitFor(() => expect(screen.queryByTestId('word-row-l2-gas')).toBeNull());
    expect(deleteWord).toHaveBeenCalledWith('l2-gas');
    expect(await storedIds()).toEqual(L2.filter((id) => id !== 'l2-gas'));
    expect(wordCounts.value.l2).toBe(5);
  });

  it('deleting every word shows the empty message and counts 0 words', async () => {
    await renderLevel('l4');
    for (const id of rowIds()) {
      const text = (await services.repo.getWord(id))!.text;
      fireEvent.click(screen.getByRole('button', { name: `Obriši: ${text}` }));
      await act(async () => {
        fireEvent.click(
          within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Obriši' }),
        );
      });
      await waitFor(() => expect(screen.queryByTestId(`word-row-${id}`)).toBeNull());
    }
    expect(screen.getByText(strings.parentWords.empty)).toBeTruthy();
    expect(wordCounts.value.l4).toBe(0);
    expect(await services.repo.listWords('l4')).toEqual([]);
  });

  it('a failed change shows an alert and keeps the list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(services.repo, 'reorderWords').mockRejectedValue(new Error('boom'));
    await renderLevel();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Pomeri dole: ide' }));
    });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Čuvanje nije uspelo. Pokušajte ponovo.',
    );
    expect(rowIds()).toEqual(L2);
  });

  it('a failed load shows an alert', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(services.repo, 'listWords').mockRejectedValue(new Error('boom'));
    render(withServices(<LevelWordsScreen levelId="l2" />, services));
    expect((await screen.findByRole('alert')).textContent).toBe('Reči nije moguće učitati.');
  });

  it('buttons are disabled while a change is being saved', async () => {
    let release!: () => void;
    vi.spyOn(services.repo, 'reorderWords').mockImplementation(
      () => new Promise<void>((r) => (release = r)),
    );
    await renderLevel();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Pomeri dole: ide' }));
    });
    expect(
      (screen.getByRole('button', { name: 'Pomeri dole: stop' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Obriši: stop' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await act(async () => release());
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Obriši: stop' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
  });

  it('the back arrow goes to the level list', async () => {
    await renderLevel();
    fireEvent.click(screen.getByTestId('back'));
    expect(window.location.hash).toBe('#/roditelj/nivoi');
  });

  it('row links are at least 48 px high', () => {
    expect(wordsCss).toMatch(
      /\.parent-words__link\s*\{[^}]*min-height:\s*var\(--touch-min-parent\)/,
    );
  });
});
