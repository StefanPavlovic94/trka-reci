import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup } from '../../../core/backup/backupFormat';
import type { MediaRecord, Settings, StatBucket, Word } from '../../../core/model';
import { DEFAULT_SETTINGS } from '../../../core/settings/settings';
import { MemoryRepository } from '../../../storage/memoryRepository';
import type { RepositorySnapshot } from '../../../storage/repository';
import { createSettingsStore, type KeyValueStorage } from '../../../storage/settingsStore';
import { MISSING_IMAGE_EMOJI } from '../../components/WordImage';
import { applyBackup, backupFileName, backupToSnapshot, snapshotToBackup } from './backupTransfer';

const bytesOf = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

const PHOTO = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], { type: 'image/jpeg' });
const VOICE = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 9])], { type: 'audio/webm' });

function media(id: string, kind: MediaRecord['kind'], blob: Blob): MediaRecord {
  return { id, kind, mimeType: blob.type, blob, createdAt: '2026-12-01T10:00:00.000Z' };
}

const photoWord: Word = {
  id: 'w-photo',
  levelId: 'l3',
  text: 'kuca',
  passPhrases: ['kuc', 'uca'],
  order: 0,
  image: { kind: 'media', mediaId: 'm-photo' },
  recordingId: 'm-voice',
};
const emojiWord: Word = {
  id: 'w-emoji',
  levelId: 'l1',
  text: 'brrrm',
  passPhrases: [],
  order: 0,
  image: { kind: 'emoji', emoji: '🚗' },
};
const stat: StatBucket = {
  wordId: 'w-photo',
  date: '2026-12-29',
  shown: 3,
  recognized: 2,
  confirmed: 1,
  lastSuccessAt: '2026-12-29T09:00:00.000Z',
};

function snapshot(overrides: Partial<RepositorySnapshot> = {}): RepositorySnapshot {
  return {
    words: [emojiWord, photoWord],
    media: [media('m-photo', 'image', PHOTO), media('m-voice', 'audio', VOICE)],
    stats: [stat],
    progress: { unlockedLevelIds: ['l1', 'l2'], completedRaces: 4 },
    garage: {
      earnedRewardIds: ['stripe-red'],
      stripe: 'stripe-red',
      sticker: null,
      horn: 'horn-basic',
    },
    ...overrides,
  };
}

/** A settings store over an in-memory map; `failWrites` makes `setItem` throw (quota). */
function memoryStore(initial?: Settings) {
  const data = new Map<string, string>();
  const storage = { failWrites: false } as KeyValueStorage & { failWrites: boolean };
  storage.getItem = (k) => data.get(k) ?? null;
  storage.setItem = (k, v) => {
    if (storage.failWrites) throw new Error('QuotaExceededError');
    data.set(k, v);
  };
  const store = createSettingsStore(() => storage);
  if (initial) store.save(initial);
  return { store, storage };
}

describe('backupFileName', () => {
  it('is trka-reci-YYYY-MM-DD.trka.json for the local day', () => {
    expect(backupFileName(new Date(2026, 11, 30, 23, 59).getTime())).toBe(
      'trka-reci-2026-12-30.trka.json',
    );
    expect(backupFileName(new Date(2027, 0, 5, 0, 1).getTime())).toBe(
      'trka-reci-2027-01-05.trka.json',
    );
  });
});

describe('snapshotToBackup', () => {
  it('inlines the photo and the recording as data URLs, keeps emoji words as they are', async () => {
    const out = await snapshotToBackup(snapshot());
    expect(out.words).toHaveLength(2);
    expect(out.words[0]).toEqual({
      id: 'w-emoji',
      levelId: 'l1',
      text: 'brrrm',
      passPhrases: [],
      order: 0,
      image: { kind: 'emoji', emoji: '🚗' },
      audioDataUrl: null,
    });
    const word = out.words[1];
    expect(word.image.kind).toBe('dataUrl');
    expect(word.image.kind === 'dataUrl' && word.image.dataUrl).toMatch(
      /^data:image\/jpeg;base64,/,
    );
    expect(word.audioDataUrl).toMatch(/^data:audio\/webm;base64,/);
    expect(word).not.toHaveProperty('recordingId');
    expect(out.stats).toEqual([stat]);
    expect(out.progress).toEqual({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 4 });
  });

  it('a missing photo becomes the 🖼️ emoji and a missing recording null', async () => {
    const out = await snapshotToBackup(snapshot({ media: [] }));
    expect(out.words[1].image).toEqual({ kind: 'emoji', emoji: MISSING_IMAGE_EMOJI });
    expect(out.words[1].audioDataUrl).toBeNull();
  });

  it("a Blob without a type is exported with the record's MIME type", async () => {
    const untyped = new Blob([new Uint8Array([1, 2])]);
    const out = await snapshotToBackup(
      snapshot({
        media: [
          media('m-photo', 'image', PHOTO),
          { ...media('m-voice', 'audio', untyped), mimeType: 'audio/mp4' },
        ],
      }),
    );
    expect(out.words[1].audioDataUrl).toBe('data:audio/mp4;base64,AQI=');
  });
});

describe('backupToSnapshot', () => {
  it('turns data URLs back into new media records with the same bytes and MIME type', async () => {
    const file = buildBackup(await snapshotToBackup(snapshot()), DEFAULT_SETTINGS, 0);
    const ids = ['id-1', 'id-2'];
    const out = backupToSnapshot(file, {
      now: Date.UTC(2026, 11, 30, 12),
      newId: () => ids.shift()!,
    });
    expect(out.words[0]).toEqual(emojiWord);
    expect(out.words[1]).toEqual({
      ...photoWord,
      image: { kind: 'media', mediaId: 'id-1' },
      recordingId: 'id-2',
    });
    expect(out.media.map((m) => [m.id, m.kind, m.mimeType, m.createdAt])).toEqual([
      ['id-1', 'image', 'image/jpeg', '2026-12-30T12:00:00.000Z'],
      ['id-2', 'audio', 'audio/webm', '2026-12-30T12:00:00.000Z'],
    ]);
    expect(await bytesOf(out.media[0].blob)).toEqual(await bytesOf(PHOTO));
    expect(await bytesOf(out.media[1].blob)).toEqual(await bytesOf(VOICE));
    expect(out.stats).toEqual([stat]);
    expect(out.garage).toEqual(snapshot().garage);
  });

  it('uses crypto.randomUUID by default (distinct ids)', async () => {
    const file = buildBackup(await snapshotToBackup(snapshot()), DEFAULT_SETTINGS, 0);
    const out = backupToSnapshot(file, { now: 0 });
    expect(new Set(out.media.map((m) => m.id)).size).toBe(2);
  });

  it('throws on a data URL that cannot be decoded (broken base64)', () => {
    const text = JSON.stringify({
      ...buildBackup({ ...snapshot(), words: [] }, DEFAULT_SETTINGS, 0),
      words: [
        {
          ...emojiWord,
          image: { kind: 'dataUrl', dataUrl: 'data:image/png;base64,***' },
          audioDataUrl: null,
        },
      ],
    });
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(() => backupToSnapshot(parsed.data, { now: 0 })).toThrow();
  });
});

describe('export → JSON → parse → import', () => {
  it('restores words with media, stats, progress, garage and settings into another repository', async () => {
    const source = new MemoryRepository();
    await source.replaceAll(snapshot());
    const mySettings: Settings = { ...DEFAULT_SETTINGS, carNumber: 42, childName: 'Dete Test' };
    const text = JSON.stringify(
      buildBackup(await snapshotToBackup(await source.exportAll()), mySettings, 0),
    );

    const parsed = parseBackup(text);
    if (!parsed.ok) throw new Error(parsed.error);
    const target = new MemoryRepository();
    await target.saveWord({ ...emojiWord, id: 'old', text: 'stara' });
    const { store } = memoryStore();
    const stored = await applyBackup(
      { repo: target, settingsStore: store },
      backupToSnapshot(parsed.data, { now: 0 }),
      parsed.data.settings,
    );

    expect(stored).toEqual(mySettings);
    expect(store.load()).toEqual(mySettings);
    expect(await target.getWord('old')).toBeUndefined();
    const word = (await target.getWord('w-photo'))!;
    expect(word.text).toBe('kuca');
    const photo = await target.getMedia((word.image as { mediaId: string }).mediaId);
    const voice = await target.getMedia(word.recordingId!);
    expect(await bytesOf(photo!.blob)).toEqual(await bytesOf(PHOTO));
    expect(await bytesOf(voice!.blob)).toEqual(await bytesOf(VOICE));
    expect(await target.listStats()).toEqual([stat]);
    expect(await target.getProgress()).toEqual(snapshot().progress);
    expect(await target.getGarage()).toEqual(snapshot().garage);
  });
});

describe('applyBackup', () => {
  const before: Settings = { ...DEFAULT_SETTINGS, carNumber: 5 };
  const next: Settings = { ...DEFAULT_SETTINGS, carNumber: 9 };

  it('a failing repository write restores the previous settings and rethrows', async () => {
    const repo = new MemoryRepository();
    await repo.saveWord(emojiWord);
    const { store } = memoryStore(before);
    // A word without an id is rejected by replaceAll (all or nothing).
    const broken = snapshot({ words: [{ ...emojiWord, id: undefined as unknown as string }] });
    await expect(applyBackup({ repo, settingsStore: store }, broken, next)).rejects.toThrow();
    expect(store.load()).toEqual(before);
    expect(await repo.getWord('w-emoji')).toEqual(emojiWord);
  });

  it('a failing settings write leaves the repository untouched', async () => {
    const repo = new MemoryRepository();
    await repo.saveWord(emojiWord);
    const { store, storage } = memoryStore(before);
    storage.failWrites = true;
    await expect(applyBackup({ repo, settingsStore: store }, snapshot(), next)).rejects.toThrow(
      'QuotaExceededError',
    );
    expect(store.load()).toEqual(before);
    expect((await repo.exportAll()).words).toEqual([emojiWord]);
  });
});
