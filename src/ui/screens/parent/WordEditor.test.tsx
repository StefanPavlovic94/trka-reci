import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { parentSession, resetState, wordCounts } from '../../../app/state';
import { createTestServices, withServices, type TestServices } from '../../../app/testServices';
import { FakeClipPlayer, FakeRecorder } from '../../../platform/fakes';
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

describe('WordEditor: a picture from a file or the camera', () => {
  let revoke: MockInstance<typeof URL.revokeObjectURL>;
  let urls: string[];

  beforeEach(() => {
    urls = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      urls.push(`blob:test/${urls.length + 1}`);
      return urls.at(-1)!;
    });
    revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  const png = () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

  /** Chooses `file` in the file input labelled `label` ("Izaberi sliku" or "Slikaj"). */
  async function choose(label: 'Izaberi sliku' | 'Slikaj', file: Blob = png()) {
    const el = input(label);
    Object.defineProperty(el, 'files', { value: [file], configurable: true });
    await act(async () => {
      fireEvent.change(el);
    });
    return file;
  }

  const picture = () => screen.getByTestId('word-picture');
  const media = async () => (await services.repo.exportAll()).media;

  async function storedPhoto(wordId: string, mediaId: string) {
    const word = (await services.repo.getWord(wordId))!;
    await services.repo.putMedia({
      id: mediaId,
      kind: 'image',
      mimeType: 'image/jpeg',
      blob: new Blob(['old'], { type: 'image/jpeg' }),
      createdAt: '2026-12-29T10:00:00.000Z',
    });
    await services.repo.saveWord({ ...word, image: { kind: 'media', mediaId } });
  }

  it('offers "Izaberi sliku" (any image) and "Slikaj" (the camera) as file inputs', async () => {
    await renderEditor({ levelId: 'l3' });
    const file = input('Izaberi sliku');
    const camera = input('Slikaj');
    expect(file.type).toBe('file');
    expect(file.accept).toBe('image/*');
    expect(file.hasAttribute('capture')).toBe(false);
    expect(camera.type).toBe('file');
    expect(camera.accept).toBe('image/*');
    expect(camera.getAttribute('capture')).toBe('environment');
    // Nothing to restore while the picture is an emoji.
    expect(screen.queryByRole('button', { name: 'Vrati emoji' })).toBeNull();
    expect(editorCss).toMatch(/\.word-editor__file-input\s*\{[^}]*position:\s*absolute/);
  });

  it('a chosen file is shrunk, previewed and saved as a MediaRecord of a new word', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    const file = await choose('Izaberi sliku');
    expect(services.imageResizer.files).toEqual([file]);
    const resized = services.imageResizer.results[0];

    expect(picture().getAttribute('data-image-kind')).toBe('media');
    await waitFor(() => expect(within(picture()).getByRole('presentation').tagName).toBe('IMG'));
    expect(within(picture()).getByTestId('word-picture-image').getAttribute('src')).toBe(urls[0]);
    expect(screen.getByRole('button', { name: 'Vrati emoji' })).toBeTruthy();
    // Nothing is written before Sačuvaj.
    expect(await media()).toEqual([]);

    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    const saved = await lastWord('l3');
    expect(saved.text).toBe('kamion');
    expect(saved.image).toEqual({ kind: 'media', mediaId: expect.stringMatching(UUID) });
    const id = saved.image.kind === 'media' ? saved.image.mediaId : '';
    expect(await services.repo.getMedia(id)).toEqual({
      id,
      kind: 'image',
      mimeType: 'image/jpeg',
      blob: resized,
      createdAt: new Date(services.clock.now()).toISOString(),
    });
    expect(await media()).toHaveLength(1);
  });

  it('"Slikaj" works the same way (camera photo)', async () => {
    await renderEditor({ wordId: 'l3-pas' });
    await choose('Slikaj');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    const image = (await services.repo.getWord('l3-pas'))!.image;
    expect(image.kind).toBe('media');
    expect(await media()).toHaveLength(1);
  });

  it('replacing a photo deletes the previous MediaRecord', async () => {
    await storedPhoto('l3-pas', 'img-old');
    await renderEditor({ wordId: 'l3-pas' });
    expect(picture().getAttribute('data-image-kind')).toBe('media');
    await choose('Izaberi sliku');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));

    const image = (await services.repo.getWord('l3-pas'))!.image;
    expect(image.kind).toBe('media');
    expect(image).not.toEqual({ kind: 'media', mediaId: 'img-old' });
    expect(await services.repo.getMedia('img-old')).toBeUndefined();
    expect((await media()).map((m) => m.id)).toEqual([image.kind === 'media' ? image.mediaId : '']);
  });

  it('a photo kept unchanged is not rewritten or deleted', async () => {
    await storedPhoto('l3-pas', 'img-old');
    await renderEditor({ wordId: 'l3-pas' });
    type('Tekst reči', 'kuca');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect((await services.repo.getWord('l3-pas'))!.image).toEqual({
      kind: 'media',
      mediaId: 'img-old',
    });
    expect((await media()).map((m) => m.id)).toEqual(['img-old']);
  });

  it("'Vrati emoji' on a stored photo deletes it from media and saves kind 'emoji'", async () => {
    await storedPhoto('l3-pas', 'img-old');
    await renderEditor({ wordId: 'l3-pas' });
    await click('Vrati emoji');
    expect(picture().getAttribute('data-image-kind')).toBe('emoji');
    expect(picture().textContent).toBe('⭐');
    expect(screen.queryByRole('button', { name: 'Vrati emoji' })).toBeNull();
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect((await services.repo.getWord('l3-pas'))!.image).toEqual({ kind: 'emoji', emoji: '⭐' });
    expect(await services.repo.getMedia('img-old')).toBeUndefined();
    expect(await media()).toEqual([]);
  });

  it("'Vrati emoji' after choosing a photo brings back the word's emoji; nothing is stored", async () => {
    await renderEditor({ wordId: 'l3-pas' });
    await choose('Izaberi sliku');
    await waitFor(() => expect(revoke).not.toHaveBeenCalled());
    await click('Vrati emoji');
    expect(picture().textContent).toBe('🐶');
    // The preview's object URL is freed.
    expect(revoke).toHaveBeenCalledWith(urls[0]);
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect((await services.repo.getWord('l3-pas'))!.image).toEqual({ kind: 'emoji', emoji: '🐶' });
    expect(await media()).toEqual([]);
  });

  it('picking an emoji after a photo drops the photo', async () => {
    await renderEditor({ wordId: 'l3-pas' });
    await choose('Izaberi sliku');
    await click('Emoji 🚗');
    expect(picture().textContent).toBe('🚗');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect((await services.repo.getWord('l3-pas'))!.image).toEqual({ kind: 'emoji', emoji: '🚗' });
    expect(await media()).toEqual([]);
  });

  it('choosing another photo before saving keeps only the last one', async () => {
    await renderEditor({ wordId: 'l3-pas' });
    await choose('Izaberi sliku');
    await choose('Slikaj');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    const stored = await media();
    expect(stored).toHaveLength(1);
    expect(stored[0].blob).toBe(services.imageResizer.results[1]);
  });

  it('Otkaži after choosing a photo writes nothing', async () => {
    const before = await services.repo.getWord('l3-pas');
    await renderEditor({ wordId: 'l3-pas' });
    await choose('Izaberi sliku');
    await click('Otkaži');
    expect(await services.repo.getWord('l3-pas')).toEqual(before);
    expect(await media()).toEqual([]);
  });

  it('a file that cannot be read shows a message and keeps the picture', async () => {
    services.imageResizer.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderEditor({ wordId: 'l3-pas' });
    await choose('Izaberi sliku', new Blob(['not an image'], { type: 'image/png' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Sliku nije moguće učitati. Izaberite drugu sliku.',
    );
    expect(picture().textContent).toBe('🐶');
    expect(saveButton().disabled).toBe(false);
    // A good file afterwards clears the message.
    services.imageResizer.fail = false;
    await choose('Izaberi sliku');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(picture().getAttribute('data-image-kind')).toBe('media');
  });

  it('while the picture is being shrunk, Sačuvaj waits', async () => {
    let finish!: (b: Blob) => void;
    vi.spyOn(services.imageResizer, 'resize').mockImplementation(
      () => new Promise<Blob>((resolve) => (finish = resolve)),
    );
    await renderEditor({ wordId: 'l3-pas' });
    await choose('Izaberi sliku');
    expect(screen.getByRole('status').textContent).toBe('Obrađujem sliku…');
    expect(saveButton().disabled).toBe(true);
    expect(input('Izaberi sliku').disabled).toBe(true);
    await act(async () => finish(new Blob(['jpeg'], { type: 'image/jpeg' })));
    expect(screen.queryByRole('status')).toBeNull();
    expect(saveButton().disabled).toBe(false);
  });

  it('a failed save removes the new photo again (no orphan in media)', async () => {
    vi.spyOn(services.repo, 'saveWord').mockRejectedValue(new Error('quota'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderEditor({ wordId: 'l3-pas' });
    await choose('Izaberi sliku');
    await click('Sačuvaj');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Čuvanje nije uspelo. Pokušajte ponovo.',
    );
    expect(await media()).toEqual([]);
  });

  it('the preview URL is freed when the editor closes', async () => {
    const view = render(withServices(<WordEditor wordId="l3-pas" />, services));
    await screen.findByLabelText('Tekst reči');
    await choose('Izaberi sliku');
    await waitFor(() => expect(urls).toHaveLength(1));
    view.unmount();
    expect(revoke).toHaveBeenCalledWith(urls[0]);
  });
});

describe('WordEditor: the recording of the parent ("Snimak glasa")', () => {
  const recordingState = () => screen.getByTestId('recording-state');
  const button = (name: string) => screen.queryByRole('button', { name: (n) => n === name });
  const audioMedia = async () =>
    (await services.repo.exportAll()).media.filter((m) => m.kind === 'audio');

  async function storedRecording(wordId: string, mediaId: string) {
    const word = (await services.repo.getWord(wordId))!;
    const blob = new Blob(['old voice'], { type: 'audio/mp4' });
    await services.repo.putMedia({
      id: mediaId,
      kind: 'audio',
      mimeType: 'audio/mp4',
      blob,
      createdAt: '2026-12-29T10:00:00.000Z',
    });
    await services.repo.saveWord({ ...word, recordingId: mediaId });
    return blob;
  }

  /** Snimi, then Stop: returns the recorded blob. */
  async function record() {
    await click('Snimi');
    await screen.findByTestId('recording-now');
    await click('Stop');
    await waitFor(() => expect(recordingState().getAttribute('data-recording')).toBe('new'));
    return services.recorder.results.at(-1)!;
  }

  it('a new word has no recording: only Snimi is offered', async () => {
    await renderEditor({ levelId: 'l3' });
    const section = screen.getByRole('group', { name: 'Snimak glasa' });
    expect(section.getAttribute('data-slot')).toBe('recording');
    expect(recordingState().getAttribute('data-recording')).toBe('none');
    expect(recordingState().textContent).toBe('Nema snimka — Kiki izgovara reč sintezom govora.');
    expect(button('Snimi')).toBeTruthy();
    expect(button('Pusti')).toBeNull();
    expect(button('Obriši snimak')).toBeNull();
  });

  it('Snimi shows that it records and offers Stop; Sačuvaj waits until it is stopped', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    await click('Snimi');
    expect(services.recorder.recording).toBe(true);
    const status = await screen.findByTestId('recording-now');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('Snimam');
    expect(button('Stop')).toBeTruthy();
    expect(button('Snimi')).toBeNull();
    expect(saveButton().disabled).toBe(true);

    await click('Stop');
    expect(services.recorder.recording).toBe(false);
    await waitFor(() => expect(recordingState().getAttribute('data-recording')).toBe('new'));
    expect(recordingState().textContent).toBe('Novi snimak — čuva se kad pritisnete Sačuvaj.');
    expect(screen.queryByTestId('recording-now')).toBeNull();
    expect(button('Snimi')).toBeTruthy();
    expect(button('Pusti')).toBeTruthy();
    expect(saveButton().disabled).toBe(false);
  });

  it('a new word with a recording is saved with a MediaRecord (kind audio) and recordingId', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    const blob = await record();
    expect(await audioMedia()).toEqual([]); // nothing written before Sačuvaj
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    const saved = await lastWord('l3');
    expect(saved.text).toBe('kamion');
    expect(saved.recordingId).toMatch(UUID);
    const [media] = await audioMedia();
    expect(media).toMatchObject({ id: saved.recordingId, kind: 'audio', mimeType: 'audio/webm' });
    expect(await media!.blob.text()).toBe(await blob.text());
    expect(media!.createdAt).toBe(new Date(services.clock.now()).toISOString());
  });

  it('Pusti plays the new recording; a status shows while it plays', async () => {
    services = createTestServices({ clipPlayer: new FakeClipPlayer({ autoResolve: false }) });
    await seedDefaults(services.repo);
    await renderEditor({ levelId: 'l3' });
    const blob = await record();
    await click('Pusti');
    expect(services.clipPlayer.played).toEqual([{ blob, slow: false }]);
    expect(screen.getByTestId('recording-playing').textContent).toBe('Puštam snimak…');
    expect((button('Pusti') as HTMLButtonElement).disabled).toBe(true);
    await act(async () => services.clipPlayer.finish());
    expect(screen.queryByTestId('recording-playing')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Pusti plays the stored recording from media', async () => {
    const blob = await storedRecording('l3-maca', 'rec-old');
    await renderEditor({ wordId: 'l3-maca' });
    expect(recordingState().getAttribute('data-recording')).toBe('stored');
    expect(recordingState().textContent).toBe('Reč ima snimak.');
    await click('Pusti');
    await waitFor(() => expect(services.clipPlayer.played).toHaveLength(1));
    expect(await services.clipPlayer.played[0]!.blob.text()).toBe(await blob.text());
  });

  it('a recording id without media says that the recording is missing', async () => {
    const word = (await services.repo.getWord('l3-maca'))!;
    await services.repo.saveWord({ ...word, recordingId: 'gone' });
    await renderEditor({ wordId: 'l3-maca' });
    await click('Pusti');
    expect((await screen.findByRole('alert')).textContent).toBe('Snimak nije pronađen.');
    expect(services.clipPlayer.played).toHaveLength(0);
  });

  it('a new recording replaces the stored one, which is deleted from media', async () => {
    await storedRecording('l3-maca', 'rec-old');
    await renderEditor({ wordId: 'l3-maca' });
    await record();
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    const saved = (await services.repo.getWord('l3-maca'))!;
    expect(saved.recordingId).toMatch(UUID);
    expect(await services.repo.getMedia('rec-old')).toBeUndefined();
    expect((await audioMedia()).map((m) => m.id)).toEqual([saved.recordingId]);
  });

  it('a stored recording kept unchanged is not rewritten or deleted', async () => {
    await storedRecording('l3-maca', 'rec-old');
    await renderEditor({ wordId: 'l3-maca' });
    type('Tekst reči', 'mače');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect((await services.repo.getWord('l3-maca'))!.recordingId).toBe('rec-old');
    expect((await audioMedia()).map((m) => m.id)).toEqual(['rec-old']);
  });

  it('Obriši snimak removes the recording from media and recordingId from the word', async () => {
    await storedRecording('l3-maca', 'rec-old');
    await renderEditor({ wordId: 'l3-maca' });
    await click('Obriši snimak');
    expect(recordingState().getAttribute('data-recording')).toBe('none');
    expect(recordingState().textContent).toBe('Snimak će biti obrisan kad pritisnete Sačuvaj.');
    expect(button('Pusti')).toBeNull();
    expect(button('Obriši snimak')).toBeNull();
    // The word itself is still there (no confirmation dialog for the word).
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    const saved = (await services.repo.getWord('l3-maca'))!;
    expect('recordingId' in saved).toBe(false);
    expect(await services.repo.getMedia('rec-old')).toBeUndefined();
  });

  it('after Obriši snimak the race uses the synthesis for the word', async () => {
    await storedRecording('l3-maca', 'rec-old');
    await renderEditor({ wordId: 'l3-maca' });
    await click('Obriši snimak');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    cleanup();
    for (const w of await services.repo.listWords('l3')) {
      if (w.id !== 'l3-maca') await services.repo.deleteWord(w.id);
    }
    const controller = createRaceController(
      { ...services, rng: mulberry32(3) },
      { levelId: 'l3', settings: { ...DEFAULT_SETTINGS } },
    );
    await controller.start();
    await new Promise((r) => setTimeout(r, 0)); // speech resolves
    expect(services.synth.spoken.map((s) => s.text)).toEqual(['maca']);
    expect(services.clipPlayer.played).toHaveLength(0);
    controller.dispose();
  });

  it('Obriši snimak on a new recording leaves the word without one', async () => {
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    await record();
    await click('Obriši snimak');
    expect(recordingState().getAttribute('data-recording')).toBe('none');
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect('recordingId' in (await lastWord('l3'))).toBe(false);
    expect(await audioMedia()).toEqual([]);
  });

  it('a denied microphone shows a message in Serbian and the editor keeps working', async () => {
    services.recorder.fail = 'not-allowed';
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderEditor({ levelId: 'l3' });
    type('Tekst reči', 'kamion');
    await click('Snimi');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Mikrofon nije dozvoljen. Dozvolite pristup mikrofonu u podešavanjima browsera, pa pokušajte ponovo.',
    );
    expect(error).not.toHaveBeenCalled();
    expect(screen.queryByTestId('recording-now')).toBeNull();
    expect(button('Snimi')).toBeTruthy();
    expect(recordingState().getAttribute('data-recording')).toBe('none');
    // The word can still be saved (without a recording).
    expect(saveButton().disabled).toBe(false);
    await click('Sačuvaj');
    await waitFor(() => expect(window.location.hash).toBe('#/roditelj/nivoi/l3'));
    expect((await lastWord('l3')).text).toBe('kamion');
  });

  it('after a denied microphone, a new try clears the message and can record', async () => {
    services.recorder.fail = 'not-allowed';
    await renderEditor({ levelId: 'l3' });
    await click('Snimi');
    await screen.findByRole('alert');
    services.recorder.fail = null;
    await record();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('another recorder failure shows a general message', async () => {
    services.recorder.fail = 'failed';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderEditor({ levelId: 'l3' });
    await click('Snimi');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Snimanje nije uspelo. Pokušajte ponovo.',
    );
  });

  it('a recorder without support says so and offers no Snimi', async () => {
    services = createTestServices({ recorder: new FakeRecorder({ supported: false }) });
    await seedDefaults(services.repo);
    await storedRecording('l3-maca', 'rec-old');
    await renderEditor({ wordId: 'l3-maca' });
    expect(screen.getByText('Ovaj browser ne podržava snimanje zvuka.')).toBeTruthy();
    expect(button('Snimi')).toBeNull();
    // A stored recording can still be played and removed.
    expect(button('Pusti')).toBeTruthy();
    expect(button('Obriši snimak')).toBeTruthy();
  });

  it('the recorder stopping by itself after 10 s keeps the recording', async () => {
    await renderEditor({ levelId: 'l3' });
    await click('Snimi');
    await screen.findByTestId('recording-now');
    await act(async () => services.recorder.autoStop());
    await waitFor(() => expect(recordingState().getAttribute('data-recording')).toBe('new'));
    expect(screen.queryByTestId('recording-now')).toBeNull();
    expect(services.recorder.results).toHaveLength(1);
  });

  it('Otkaži after recording writes nothing', async () => {
    await storedRecording('l3-maca', 'rec-old');
    await renderEditor({ wordId: 'l3-maca' });
    await record();
    await click('Otkaži');
    expect(window.location.hash).toBe('#/roditelj/nivoi/l3');
    expect((await services.repo.getWord('l3-maca'))!.recordingId).toBe('rec-old');
    expect((await audioMedia()).map((m) => m.id)).toEqual(['rec-old']);
  });

  it('a failed save removes the new recording again (no orphan in media)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await storedRecording('l3-maca', 'rec-old');
    await renderEditor({ wordId: 'l3-maca' });
    await record();
    vi.spyOn(services.repo, 'saveWord').mockRejectedValueOnce(new Error('quota'));
    await click('Sačuvaj');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Čuvanje nije uspelo. Pokušajte ponovo.',
    );
    expect((await audioMedia()).map((m) => m.id)).toEqual(['rec-old']);
    expect((await services.repo.getWord('l3-maca'))!.recordingId).toBe('rec-old');
  });

  it('leaving the editor while recording stops the recorder and the player', async () => {
    await renderEditor({ levelId: 'l3' });
    await click('Snimi');
    await screen.findByTestId('recording-now');
    expect(services.recorder.onAutoStop).not.toBeNull();
    cleanup();
    expect(services.recorder.recording).toBe(false);
    expect(services.recorder.onAutoStop).toBeNull();
    expect(services.clipPlayer.stopCount).toBeGreaterThan(0);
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
