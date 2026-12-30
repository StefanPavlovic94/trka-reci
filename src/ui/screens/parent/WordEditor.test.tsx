import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { parentSession, resetState, wordCounts } from '../../../app/state';
import { createTestServices, withServices, type TestServices } from '../../../app/testServices';
import type { LevelId, Word } from '../../../core/model';
import { DEFAULT_PROGRESS, isPlayable, setUnlocked } from '../../../core/progress/progress';
import { TIMING } from '../../../core/race/raceMachine';
import { mulberry32 } from '../../../core/race/rng';
import { DEFAULT_SETTINGS } from '../../../core/settings/settings';
import { createRaceController } from '../../../game/raceController';
import { seedDefaults } from '../../../storage/seed';
import { WordEditor, type WordEditorProps } from './WordEditor';
import editorCss from './WordEditor.css?raw';

let services: TestServices;

beforeEach(async () => {
  window.history.replaceState(null, '', '#/roditelj');
  parentSession.value = true;
  services = createTestServices();
  await seedDefaults(services.repo);
});

afterEach(() => {
  cleanup();
  resetState();
  vi.restoreAllMocks();
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function renderEditor(props: WordEditorProps) {
  render(withServices(<WordEditor {...props} />, services));
  return (await screen.findByLabelText('Tekst reči')) as HTMLInputElement;
}

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const saveButton = () => screen.getByRole('button', { name: 'Sačuvaj' }) as HTMLButtonElement;
const type = (label: string, value: string) => fireEvent.input(input(label), { target: { value } });

async function click(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

const lastWord = async (levelId: LevelId) => (await services.repo.listWords(levelId)).at(-1)!;

describe('WordEditor: a new word', () => {
  it('shows an empty form with Sačuvaj disabled and no Obriši', async () => {
    const text = await renderEditor({ levelId: 'l3' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nova reč');
    expect(screen.getByText('Nivo: Reči sa slike')).toBeTruthy();
    expect(text.value).toBe('');
    expect(text.maxLength).toBe(40);
    expect(saveButton().disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Obriši' })).toBeNull();
    // No error before the parent touches the field.
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('an empty text disables saving and shows a message (role="alert")', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    expect(saveButton().disabled).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();

    type('Tekst reči', '   ');
    expect(saveButton().disabled).toBe(true);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Unesite tekst reči.');
    expect(input('Tekst reči').getAttribute('aria-invalid')).toBe('true');
    expect(input('Tekst reči').getAttribute('aria-describedby')).toBe(alert.id);

    // Submitting the form anyway (Enter) writes nothing.
    await act(async () => {
      fireEvent.submit(input('Tekst reči').form!);
    });
    expect(await services.repo.listWords('l3')).toHaveLength(8);
  });

  it('leaving the empty field (blur) also shows the message', async () => {
    const text = await renderEditor({ levelId: 'l3' });
    fireEvent.blur(text);
    expect(screen.getByRole('alert').textContent).toBe('Unesite tekst reči.');
  });

  it('a text longer than 40 characters cannot be saved', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'a'.repeat(41));
    expect(screen.getByRole('alert').textContent).toBe('Tekst može imati najviše 40 znakova.');
    expect(saveButton().disabled).toBe(true);
    type('Tekst reči', 'a'.repeat(40));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(saveButton().disabled).toBe(false);
  });

  it("saves 'kamion' with 'kamio, amion' and 🚚 at the end of the level", async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', '  kamion ');
    type('Dovoljno za prolaz', 'kamio, amion');
    await click('Emoji 🚚');
    expect(screen.getByRole('button', { name: 'Emoji 🚚' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByTestId('word-picture').textContent).toBe('🚚');
    await click('Sačuvaj');

    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    const words = await services.repo.listWords('l3');
    expect(words).toHaveLength(9);
    const saved = words.at(-1)!;
    expect(saved).toEqual({
      id: expect.stringMatching(UUID),
      levelId: 'l3',
      text: 'kamion',
      passPhrases: ['kamio', 'amion'],
      order: 8,
      image: { kind: 'emoji', emoji: '🚚' },
    });
    expect(words.map((w) => w.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(wordCounts.value.l3).toBe(9);
  });

  it('every new word gets its own id (crypto.randomUUID)', async () => {
    const spy = vi.spyOn(crypto, 'randomUUID');
    await renderEditor({ levelId: 'l1' });
    type('Tekst reči', 'vrrr');
    await click('Sačuvaj');
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    await waitFor(async () => expect((await lastWord('l1')).id).toBe(spy.mock.results[0].value));
  });

  it("the list ' au , , ato ' is shown as chips and saved as ['au', 'ato']", async () => {
    await renderEditor({ levelId: 'l2' });
    expect(screen.getByText('Lista je prazna — prolazi samo cela reč.')).toBeTruthy();
    type('Tekst reči', 'auto');
    type('Dovoljno za prolaz', ' au , , ato ');
    const chips = within(screen.getByRole('list', { name: 'Stavke liste za prolaz' }));
    expect(chips.getAllByRole('listitem').map((c) => c.textContent)).toEqual(['au', 'ato']);
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l2'));
    expect((await lastWord('l2')).passPhrases).toEqual(['au', 'ato']);
  });

  it('a new word starts with the default emoji ⭐', async () => {
    await renderEditor({ levelId: 'l4' });
    expect(screen.getByTestId('word-picture').textContent).toBe('⭐');
    type('Tekst reči', 'auto stoji');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l4'));
    expect((await lastWord('l4')).image).toEqual({ kind: 'emoji', emoji: '⭐' });
  });

  it('one free emoji can be entered; anything else shows a message and blocks saving', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'žirafa');
    type('Drugi emoji', 'ab');
    expect(screen.getByRole('alert').textContent).toBe(
      'Unesite tačno jedan emoji (bez slova i brojeva).',
    );
    expect(saveButton().disabled).toBe(true);
    type('Drugi emoji', '🚗💨');
    expect(saveButton().disabled).toBe(true);

    type('Drugi emoji', ' 🦒 ');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('word-picture').textContent).toBe('🦒');
    expect(saveButton().disabled).toBe(false);
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect((await lastWord('l3')).image).toEqual({ kind: 'emoji', emoji: '🦒' });
  });

  it('picking from the palette clears the free entry', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Drugi emoji', 'x');
    expect(saveButton().disabled).toBe(true);
    await click('Emoji 🐶');
    expect(input('Drugi emoji').value).toBe('');
    expect(screen.getByTestId('word-picture').textContent).toBe('🐶');
  });

  it('Otkaži goes back to the word list without saving', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    await click('Otkaži');
    expect(window.location.hash).toBe('#/roditelj/nivoi/l3');
    expect(await services.repo.listWords('l3')).toHaveLength(8);
  });

  it('the back arrow goes to the word list of the level', async () => {
    await renderEditor({ levelId: 'l2' });
    fireEvent.click(screen.getByTestId('back'));
    expect(window.location.hash).toBe('#/roditelj/nivoi/l2');
  });

  it('a failed write shows a message and stays in the editor', async () => {
    vi.spyOn(services.repo, 'saveWord').mockRejectedValue(new Error('quota'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    await click('Sačuvaj');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Čuvanje nije uspelo. Pokušajte ponovo.',
    );
    expect(window.location.hash).toBe('#/roditelj');
    expect(saveButton().disabled).toBe(false);
  });

  it('has places for the photo (T-025) and the recording (T-026)', async () => {
    await renderEditor({ levelId: 'l3' });
    const section = screen.getByTestId('word-editor');
    expect(section.querySelector('[data-slot="image-media"]')).toBeTruthy();
    expect(section.querySelector('[data-slot="recording"]')).toBeTruthy();
  });
});

describe('WordEditor: an existing word', () => {
  it('shows the stored text, list and emoji', async () => {
    const text = await renderEditor({ wordId: 'l2-auto' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Izmena reči');
    expect(screen.getByText('Nivo: Slogovi i kratke reči')).toBeTruthy();
    expect(text.value).toBe('auto');
    expect(input('Dovoljno za prolaz').value).toBe('au, ato, aut, ao');
    expect(screen.getByTestId('word-picture').textContent).toBe('🚗');
    expect(screen.getByRole('button', { name: 'Emoji 🚗' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'Obriši' })).toBeTruthy();
  });

  it('a changed text is saved and keeps id, level, order and recording', async () => {
    const before = (await services.repo.getWord('l3-maca'))!;
    await services.repo.saveWord({ ...before, recordingId: 'rec-1' });
    await renderEditor({ wordId: 'l3-maca' });
    type('Tekst reči', ' mače ');
    type('Dovoljno za prolaz', 'mace, ače');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect(await services.repo.getWord('l3-maca')).toEqual({
      ...before,
      recordingId: 'rec-1',
      text: 'mače',
      passPhrases: ['mace', 'ače'],
    });
    expect(await services.repo.listWords('l3')).toHaveLength(8);
  });

  it('a stored text longer than 40 characters says why it cannot be saved', async () => {
    const word = (await services.repo.getWord('l3-pas'))!;
    await services.repo.saveWord({ ...word, text: 'p'.repeat(45) });
    await renderEditor({ wordId: 'l3-pas' });
    expect(screen.getByRole('alert').textContent).toBe('Tekst može imati najviše 40 znakova.');
    expect(saveButton().disabled).toBe(true);
  });

  it('Otkaži does not change the word', async () => {
    const before = await services.repo.getWord('l3-maca');
    await renderEditor({ wordId: 'l3-maca' });
    type('Tekst reči', 'nešto drugo');
    await click('Emoji 🐮');
    await click('Otkaži');
    expect(window.location.hash).toBe('#/roditelj/nivoi/l3');
    expect(await services.repo.getWord('l3-maca')).toEqual(before);
  });

  it('a word with two emoji (l4) keeps them when saved unchanged', async () => {
    await renderEditor({ wordId: 'l4-autoide' });
    expect(screen.getByTestId('word-picture').textContent).toBe('🚗💨');
    expect(saveButton().disabled).toBe(false);
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l4'));
    expect((await services.repo.getWord('l4-autoide'))!.image).toEqual({
      kind: 'emoji',
      emoji: '🚗💨',
    });
  });

  it('a photo stays unless an emoji is picked; then the photo is deleted from media', async () => {
    const word = (await services.repo.getWord('l3-pas'))!;
    const photo: Word = { ...word, image: { kind: 'media', mediaId: 'img-1' } };
    await services.repo.saveWord(photo);
    await services.repo.putMedia({
      id: 'img-1',
      kind: 'image',
      mimeType: 'image/jpeg',
      blob: new Blob(['x'], { type: 'image/jpeg' }),
      createdAt: '2026-12-30T10:00:00.000Z',
    });

    await renderEditor({ wordId: 'l3-pas' });
    expect(screen.getByTestId('word-picture').getAttribute('data-image-kind')).toBe('media');
    type('Tekst reči', 'kuca');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect((await services.repo.getWord('l3-pas'))!.image).toEqual(photo.image);
    expect(await services.repo.getMedia('img-1')).toBeDefined();
    cleanup();

    await renderEditor({ wordId: 'l3-pas' });
    await click('Emoji 🐶');
    await click('Sačuvaj');
    await waitFor(async () =>
      expect((await services.repo.getWord('l3-pas'))!.image).toEqual({
        kind: 'emoji',
        emoji: '🐶',
      }),
    );
    expect(await services.repo.getMedia('img-1')).toBeUndefined();
  });

  it('Obriši asks for confirmation; Otkaži keeps the word', async () => {
    await renderEditor({ wordId: 'l3-pas' });
    await click('Obriši');
    const dialog = screen.getByRole('alertdialog', { name: 'Brisanje reči' });
    expect(dialog.textContent).toContain('„pas“');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Otkaži' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(await services.repo.getWord('l3-pas')).toBeDefined();
  });

  it('confirmed Obriši deletes the word and goes back to the list', async () => {
    await renderEditor({ wordId: 'l3-pas' });
    await click('Obriši');
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Obriši' }),
      );
    });
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect(await services.repo.getWord('l3-pas')).toBeUndefined();
    expect(wordCounts.value.l3).toBe(7);
  });

  it('an unknown word id shows a message and no form', async () => {
    render(withServices(<WordEditor wordId="nema-je" />, services));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Reč nije pronađena. Možda je obrisana.',
    );
    expect(screen.queryByLabelText('Tekst reči')).toBeNull();
    fireEvent.click(screen.getByTestId('back'));
    expect(window.location.hash).toBe('#/roditelj/nivoi');
  });

  it('a failed read shows a message', async () => {
    vi.spyOn(services.repo, 'getWord').mockRejectedValue(new Error('idb'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(withServices(<WordEditor wordId="l3-pas" />, services));
    expect((await screen.findByRole('alert')).textContent).toBe('Reč nije moguće učitati.');
  });
});

describe('WordEditor: the new word in the game', () => {
  async function addKamion() {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    type('Dovoljno za prolaz', 'kamio, amion');
    await click('Emoji 🚚');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    cleanup();
    return lastWord('l3');
  }

  function controllerFor(levelId: LevelId) {
    return createRaceController(
      { ...services, rng: mulberry32(3) },
      { levelId, settings: { ...DEFAULT_SETTINGS } },
    );
  }

  it('after unlocking l3 the new word is picked for a race (fewest successes first)', async () => {
    const kamion = await addKamion();
    expect(isPlayable(setUnlocked(DEFAULT_PROGRESS, 'l3', true), 'l3', wordCounts.value.l3)).toBe(
      true,
    );
    // Every default word of l3 already has a success: the new word (0 successes) comes first.
    for (const w of await services.repo.listWords('l3')) {
      if (w.id !== kamion.id) await services.repo.addStat(w.id, '2026-12-29', { recognized: 1 });
    }
    const controller = controllerFor('l3');
    await controller.start();
    expect(controller.raceState.value.words.map((w) => w.id)).toContain(kamion.id);
    controller.dispose();
  });

  it('on a level whose only word is the new one, the race says it and its list lets it pass', async () => {
    const kamion = await addKamion();
    for (const w of await services.repo.listWords('l3')) {
      if (w.id !== kamion.id) await services.repo.deleteWord(w.id);
    }
    const controller = controllerFor('l3');
    await controller.start();
    expect(controller.raceState.value.words.map((w) => w.text)).toEqual(Array(5).fill('kamion'));
    await new Promise((r) => setTimeout(r, 0)); // speech resolves
    expect(services.synth.spoken.map((s) => s.text)).toContain('kamion');
    services.clock.advance(TIMING.gapMs);
    expect(controller.raceState.value.phase).toBe('listening');
    services.recognizer.emitResult('amion');
    expect(controller.raceState.value).toMatchObject({
      phase: 'advancing',
      lastOutcome: 'recognized',
    });
    controller.dispose();
  });
});

describe('WordEditor styles', () => {
  it('inputs and emoji buttons are at least 48 px', () => {
    expect(editorCss).toMatch(
      /\.word-editor__input\s*\{[^}]*min-height:\s*var\(--touch-min-parent\)/,
    );
    expect(editorCss).toMatch(
      /\.word-editor__emoji\s*\{[^}]*min-height:\s*var\(--touch-min-parent\)[^}]*\}/,
    );
    expect(editorCss).toMatch(
      /\.word-editor__emoji\s*\{[^}]*min-width:\s*var\(--touch-min-parent\)/,
    );
  });
});
