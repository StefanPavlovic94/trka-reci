import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import {
  garage,
  parentSession,
  progress,
  resetState,
  settings,
  wordCounts,
} from '../../../app/state';
import { createTestServices, withServices, type TestServices } from '../../../app/testServices';
import { buildBackup, type BackupFile } from '../../../core/backup/backupFormat';
import type { Settings, Word } from '../../../core/model';
import { DEFAULT_SETTINGS } from '../../../core/settings/settings';
import { MemoryRepository } from '../../../storage/memoryRepository';
import { seedDefaults } from '../../../storage/seed';
import {
  SETTINGS_KEY,
  createSettingsStore,
  type KeyValueStorage,
} from '../../../storage/settingsStore';
import { BackupScreen } from './BackupScreen';
import { snapshotToBackup } from './backupTransfer';

let data: Map<string, string>;
let services: TestServices;

const memoryStorage = (): KeyValueStorage => ({
  getItem: (k) => data.get(k) ?? null,
  setItem: (k, v) => {
    data.set(k, v);
  },
});

const PHOTO = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 7])], { type: 'image/jpeg' });
const VOICE = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: 'audio/webm' });

const MY_SETTINGS: Settings = { ...DEFAULT_SETTINGS, carNumber: 42, childName: 'Dete Test' };

/** Current data: the default words, one photo word with a recording, a stat, custom settings. */
async function seedCurrent() {
  await seedDefaults(services.repo);
  await services.repo.putMedia({
    id: 'm-photo',
    kind: 'image',
    mimeType: 'image/jpeg',
    blob: PHOTO,
    createdAt: '2026-01-10T10:00:00.000Z',
  });
  await services.repo.putMedia({
    id: 'm-voice',
    kind: 'audio',
    mimeType: 'audio/webm',
    blob: VOICE,
    createdAt: '2026-01-10T10:00:00.000Z',
  });
  const word: Word = {
    id: 'w-kuca',
    levelId: 'l3',
    text: 'kuca',
    passPhrases: ['kuc'],
    order: 99,
    image: { kind: 'media', mediaId: 'm-photo' },
    recordingId: 'm-voice',
  };
  await services.repo.saveWord(word);
  await services.repo.addStat('w-kuca', '2026-01-14', { shown: 2, recognized: 1 }, 'x');
  settings.value = services.settingsStore.save(MY_SETTINGS);
}

/** A valid backup of another device: one l2 word, l1+l2 unlocked, a reward, other settings. */
async function otherBackup(): Promise<BackupFile> {
  const other = new MemoryRepository();
  await other.replaceAll({
    words: [
      {
        id: 'w-other',
        levelId: 'l2',
        text: 'bum',
        passPhrases: [],
        order: 0,
        image: { kind: 'emoji', emoji: '💥' },
      },
    ],
    media: [],
    stats: [
      {
        wordId: 'w-other',
        date: '2026-01-01',
        shown: 5,
        recognized: 4,
        confirmed: 0,
        lastSuccessAt: null,
      },
    ],
    progress: { unlockedLevelIds: ['l1', 'l2'], completedRaces: 7 },
    garage: {
      earnedRewardIds: ['stripe-red'],
      stripe: 'stripe-red',
      sticker: null,
      horn: 'horn-basic',
    },
  });
  return buildBackup(
    await snapshotToBackup(await other.exportAll()),
    { ...DEFAULT_SETTINGS, carName: 'Munja', carNumber: 3 },
    0,
  );
}

beforeEach(async () => {
  window.history.replaceState(null, '', '#/roditelj/backup');
  parentSession.value = true;
  data = new Map();
  services = createTestServices({ settingsStore: createSettingsStore(memoryStorage) });
  await seedCurrent();
});

afterEach(() => {
  cleanup();
  resetState();
  vi.restoreAllMocks();
});

const renderScreen = () => render(withServices(<BackupScreen />, services));
const fileInput = () => screen.getByLabelText('Uvezi') as HTMLInputElement;
/** The "Backup" section (the screen also has the "Uvoz iz Govornog trenera" section). */
const backupSection = () =>
  screen.getByRole('heading', { level: 2, name: 'Backup' }).closest('section') as HTMLElement;
const backupStatus = () => within(backupSection()).getByRole('status');
const alerts = () => screen.queryAllByRole('alert').map((a) => a.textContent);
const dialog = () => screen.queryByTestId('confirm-import');
const storedSettings = () => JSON.parse(data.get(SETTINGS_KEY)!) as Settings;
const wordIds = async () => (await services.repo.exportAll()).words.map((w) => w.id).sort();

async function choose(content: string, name = 'backup.trka.json') {
  const file = new File([content], name, { type: 'application/json' });
  const el = fileInput();
  Object.defineProperty(el, 'files', { value: [file], configurable: true });
  await act(async () => {
    fireEvent.change(el);
  });
  await waitFor(() => expect(screen.queryByTestId('backup-busy')).toBeNull());
}

describe('BackupScreen', () => {
  it('shows the Backup section with Izvezi and a .json/.trka.json file input', () => {
    renderScreen();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Backup i uvoz');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Backup',
      'Uvoz iz Govornog trenera',
    ]);
    expect(screen.getByRole('button', { name: 'Izvezi' })).toBeTruthy();
    expect(fileInput().type).toBe('file');
    expect(fileInput().accept).toBe('.json,.trka.json');
    expect(dialog()).toBeNull();
  });

  describe('Izvezi', () => {
    it('downloads trka-reci-YYYY-MM-DD.trka.json with app, version 1 and media as data URLs', async () => {
      let blob: Blob | null = null;
      vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
        blob = b as Blob;
        return 'blob:test/1';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      const clicked: { href: string; download: string }[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        clicked.push({ href: this.href, download: this.download });
      });
      renderScreen();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Izvezi' }));
      });
      await waitFor(() => expect(clicked).toHaveLength(1));
      // FAKE_CLOCK_START is 2026-01-15 (local).
      expect(clicked[0]).toEqual({
        href: 'blob:test/1',
        download: 'trka-reci-2026-01-15.trka.json',
      });
      expect(backupStatus().textContent).toBe(
        'Backup je sačuvan kao „trka-reci-2026-01-15.trka.json“.',
      );

      expect(blob!.type).toBe('application/json');
      const file = JSON.parse(await blob!.text()) as BackupFile;
      expect(file.app).toBe('trka-reci');
      expect(file.format).toBe('trka-backup');
      expect(file.version).toBe(1);
      expect(file.settings).toEqual(MY_SETTINGS);
      const word = file.words.find((w) => w.id === 'w-kuca')!;
      expect(word.image).toEqual({ kind: 'dataUrl', dataUrl: 'data:image/jpeg;base64,/9j/Bw==' });
      expect(word.audioDataUrl).toBe('data:audio/webm;base64,GkXfow==');
      expect(file.words.find((w) => w.id === 'l1-brrrm')!.image.kind).toBe('emoji');
      expect(file.stats).toHaveLength(1);
      expect(file.words).toHaveLength(26);
      // No anchor left in the document.
      expect(document.querySelectorAll('a[download]')).toHaveLength(0);
    });

    it('a failing export shows an inline message', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(services.repo, 'exportAll').mockRejectedValue(new Error('idb'));
      renderScreen();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Izvezi' }));
      });
      await waitFor(() => expect(alerts()).toEqual(['Izvoz nije uspeo. Pokušajte ponovo.']));
    });
  });

  describe('Uvezi', () => {
    it('asks first; confirming replaces all data and refreshes the signals', async () => {
      const backup = await otherBackup();
      renderScreen();
      await choose(JSON.stringify(backup));

      const confirm = dialog()!;
      expect(confirm.getAttribute('role')).toBe('alertdialog');
      expect(confirm.textContent).toContain('Ovo će zameniti sve postojeće podatke');
      // Nothing changes before the confirmation.
      expect(await wordIds()).toContain('w-kuca');
      expect(storedSettings()).toEqual(MY_SETTINGS);

      await act(async () => {
        fireEvent.click(within(confirm).getByRole('button', { name: 'Zameni' }));
      });
      await waitFor(() => expect(backupStatus().textContent).toBe('Backup je uvezen (1 reč).'));
      expect(dialog()).toBeNull();
      expect(await wordIds()).toEqual(['w-other']);
      expect(await services.repo.listStats()).toEqual(backup.stats);
      expect(storedSettings()).toEqual(backup.settings);
      expect(settings.value).toEqual(backup.settings);
      expect(progress.value).toEqual({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 7 });
      expect(garage.value.earnedRewardIds).toEqual(['stripe-red']);
      expect(wordCounts.value).toEqual({ l1: 0, l2: 1, l3: 0, l4: 0 });
      expect(alerts()).toEqual([]);
    });

    it('restores the photo and the recording of an exported word', async () => {
      const exported = buildBackup(
        await snapshotToBackup(await services.repo.exportAll()),
        MY_SETTINGS,
        0,
      );
      await services.repo.deleteWord('w-kuca');
      renderScreen();
      await choose(JSON.stringify(exported));
      await act(async () => {
        fireEvent.click(within(dialog()!).getByRole('button', { name: 'Zameni' }));
      });
      await waitFor(() => expect(backupStatus().textContent).toContain('uvezen'));
      const word = (await services.repo.getWord('w-kuca'))!;
      expect(word.image.kind).toBe('media');
      const photo = await services.repo.getMedia((word.image as { mediaId: string }).mediaId);
      const voice = await services.repo.getMedia(word.recordingId!);
      expect([...new Uint8Array(await photo!.blob.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 7]);
      expect(voice!.mimeType).toBe('audio/webm');
      expect(await services.repo.listStats()).toHaveLength(1);
    });

    it('"Otkaži" closes the confirmation and changes nothing', async () => {
      const before = await services.repo.exportAll();
      renderScreen();
      await choose(JSON.stringify(await otherBackup()));
      const confirm = dialog()!;
      // The safe choice has the focus.
      expect(document.activeElement?.textContent).toBe('Otkaži');
      await act(async () => {
        fireEvent.click(within(confirm).getByRole('button', { name: 'Otkaži' }));
      });
      expect(dialog()).toBeNull();
      expect(backupStatus().textContent).toBe('Uvoz je otkazan. Podaci nisu promenjeni.');
      expect(await services.repo.exportAll()).toEqual(before);
      expect(storedSettings()).toEqual(MY_SETTINGS);
      expect(settings.value).toEqual(MY_SETTINGS);
    });

    it('Escape cancels the confirmation too', async () => {
      renderScreen();
      await choose(JSON.stringify(await otherBackup()));
      await act(async () => {
        fireEvent.keyDown(window, { key: 'Escape' });
      });
      expect(dialog()).toBeNull();
      expect(await wordIds()).toContain('w-kuca');
    });

    it.each([
      ['not JSON', '{ broken', 'Fajl nije ispravan JSON.'],
      ['another app', JSON.stringify({ app: 'govorni-trener' }), 'Ovo nije backup igre Trka reči.'],
    ])(
      '%s: shows the parser message, no confirmation, nothing changes',
      async (_, text, message) => {
        const before = await services.repo.exportAll();
        renderScreen();
        await choose(text);
        expect(alerts()).toEqual([message]);
        expect(dialog()).toBeNull();
        expect(await services.repo.exportAll()).toEqual(before);
        expect(storedSettings()).toEqual(MY_SETTINGS);
      },
    );

    it('a word with an unknown level is reported by its number', async () => {
      const backup = await otherBackup();
      backup.words[0] = { ...backup.words[0], levelId: 'l5' as never };
      renderScreen();
      await choose(JSON.stringify(backup));
      expect(alerts()).toEqual(['Reč br. 1 ima nepoznat nivo „l5“.']);
      expect(dialog()).toBeNull();
    });

    it('a data URL that cannot be decoded is reported before the confirmation', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const backup = await otherBackup();
      backup.words[0] = {
        ...backup.words[0],
        image: { kind: 'dataUrl', dataUrl: 'data:image/png;base64,***' },
      };
      renderScreen();
      await choose(JSON.stringify(backup));
      expect(alerts()).toEqual([
        'Backup je oštećen: slika ili snimak nije ispravan. Podaci nisu promenjeni.',
      ]);
      expect(dialog()).toBeNull();
      expect(await wordIds()).toContain('w-kuca');
    });

    it('a failing repository write shows a message and keeps the settings', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(services.repo, 'replaceAll').mockRejectedValue(new Error('idb'));
      renderScreen();
      await choose(JSON.stringify(await otherBackup()));
      await act(async () => {
        fireEvent.click(within(dialog()!).getByRole('button', { name: 'Zameni' }));
      });
      await waitFor(() => expect(alerts()).toEqual(['Uvoz nije uspeo. Podaci nisu promenjeni.']));
      expect(storedSettings()).toEqual(MY_SETTINGS);
      expect(settings.value).toEqual(MY_SETTINGS);
      expect(await wordIds()).toContain('w-kuca');
    });

    it('an unreadable file shows a message', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      renderScreen();
      const file = new File(['x'], 'a.trka.json');
      vi.spyOn(file, 'text').mockRejectedValue(new Error('NotReadableError'));
      const el = fileInput();
      Object.defineProperty(el, 'files', { value: [file], configurable: true });
      await act(async () => {
        fireEvent.change(el);
      });
      await waitFor(() => expect(alerts()).toEqual(['Fajl nije moguće pročitati.']));
    });

    it('the input is cleared so the same file can be chosen again', async () => {
      renderScreen();
      await choose('{ broken');
      expect(fileInput().value).toBe('');
    });
  });
});
