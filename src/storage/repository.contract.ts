// Shared contract tests for every Repository implementation (architecture §5.4). Not a test file by
// itself: memoryRepository.test.ts and idbRepository.test.ts run it against their implementation.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MediaRecord, StatBucket, Word } from '../core/model';
import { DEFAULT_PROGRESS } from '../core/progress/progress';
import { DEFAULT_GARAGE, type Repository, type RepositorySnapshot } from './repository';

export interface RepositoryHandle {
  repo: Repository;
  /** Called after each test (close the database…). */
  dispose?: () => Promise<void> | void;
}

export type RepositoryFactory = () => Promise<RepositoryHandle>;

export function makeWord(overrides: Partial<Word> & Pick<Word, 'id'>): Word {
  return {
    levelId: 'l3',
    text: overrides.id,
    passPhrases: [],
    order: 0,
    image: { kind: 'emoji', emoji: '🐶' },
    ...overrides,
  };
}

export function makeMedia(
  id: string,
  kind: MediaRecord['kind'] = 'image',
  content = id,
): MediaRecord {
  const mimeType = kind === 'image' ? 'image/jpeg' : 'audio/webm';
  return {
    id,
    kind,
    mimeType,
    blob: new Blob([content], { type: mimeType }),
    createdAt: '2026-01-02T10:00:00.000Z',
  };
}

/** Media records with the blob replaced by its text, for equality checks. */
async function readable(records: MediaRecord[]) {
  return Promise.all(
    records.map(async (m) => ({ ...m, blob: { type: m.blob.type, text: await m.blob.text() } })),
  );
}

const byId = <T extends { id: string }>(xs: T[]) =>
  [...xs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const byStatKey = (xs: StatBucket[]) =>
  [...xs].sort((a, b) => (a.wordId + a.date < b.wordId + b.date ? -1 : 1));

async function normalizedSnapshot(repo: Repository) {
  const s = await repo.exportAll();
  return {
    ...s,
    words: byId(s.words),
    media: await readable(byId(s.media)),
    stats: byStatKey(s.stats),
  };
}

export function runRepositoryContract(name: string, factory: RepositoryFactory): void {
  describe(`Repository contract: ${name}`, () => {
    let handle: RepositoryHandle;
    let repo: Repository;

    beforeEach(async () => {
      handle = await factory();
      repo = handle.repo;
    });

    afterEach(async () => {
      await handle.dispose?.();
    });

    describe('empty store', () => {
      it('has no words, media or stats', async () => {
        expect(await repo.listWords('l1')).toEqual([]);
        expect(await repo.getWord('nope')).toBeUndefined();
        expect(await repo.getMedia('nope')).toBeUndefined();
        expect(await repo.listStats()).toEqual([]);
      });

      it('returns the default progress and garage', async () => {
        expect(await repo.getProgress()).toEqual({ unlockedLevelIds: ['l1'], completedRaces: 0 });
        expect(await repo.getProgress()).toEqual(DEFAULT_PROGRESS);
        expect(await repo.getGarage()).toEqual({
          earnedRewardIds: [],
          stripe: null,
          sticker: null,
          horn: 'horn-basic',
        });
        expect(await repo.getGarage()).toEqual(DEFAULT_GARAGE);
      });

      it('returns mutable copies of the defaults', async () => {
        const p = await repo.getProgress();
        p.unlockedLevelIds.push('l2');
        const g = await repo.getGarage();
        g.earnedRewardIds.push('stripe-yellow');
        expect(await repo.getProgress()).toEqual(DEFAULT_PROGRESS);
        expect(await repo.getGarage()).toEqual(DEFAULT_GARAGE);
      });
    });

    describe('words', () => {
      it('saveWord inserts and getWord reads it back', async () => {
        const word = makeWord({
          id: 'w1',
          text: 'pas',
          passPhrases: ['pa', 'as'],
          image: { kind: 'media', mediaId: 'img-1' },
          recordingId: 'rec-1',
        });
        await repo.saveWord(word);
        expect(await repo.getWord('w1')).toEqual(word);
      });

      it('saveWord updates an existing word', async () => {
        await repo.saveWord(makeWord({ id: 'w1', text: 'pas' }));
        await repo.saveWord(makeWord({ id: 'w1', text: 'maca', passPhrases: ['ma'] }));
        expect(await repo.getWord('w1')).toMatchObject({ text: 'maca', passPhrases: ['ma'] });
        expect(await repo.listWords('l3')).toHaveLength(1);
      });

      it('listWords returns only the level words, sorted by order', async () => {
        await repo.saveWord(makeWord({ id: 'c', order: 2 }));
        await repo.saveWord(makeWord({ id: 'a', order: 0 }));
        await repo.saveWord(makeWord({ id: 'x', levelId: 'l4', order: 0 }));
        await repo.saveWord(makeWord({ id: 'b', order: 1 }));
        expect((await repo.listWords('l3')).map((w) => w.id)).toEqual(['a', 'b', 'c']);
        expect((await repo.listWords('l4')).map((w) => w.id)).toEqual(['x']);
        expect(await repo.listWords('l1')).toEqual([]);
      });

      it('moving a word to another level moves it between lists', async () => {
        await repo.saveWord(makeWord({ id: 'a', levelId: 'l3' }));
        await repo.saveWord(makeWord({ id: 'a', levelId: 'l2' }));
        expect(await repo.listWords('l3')).toEqual([]);
        expect((await repo.listWords('l2')).map((w) => w.id)).toEqual(['a']);
      });

      it('does not share objects with the caller', async () => {
        const word = makeWord({ id: 'w1', passPhrases: ['pa'] });
        await repo.saveWord(word);
        word.passPhrases.push('changed');
        word.text = 'changed';
        const read = (await repo.getWord('w1'))!;
        expect(read.passPhrases).toEqual(['pa']);
        read.passPhrases.push('again');
        (await repo.listWords('l3'))[0].passPhrases.push('again');
        expect((await repo.getWord('w1'))!.passPhrases).toEqual(['pa']);
        expect((await repo.getWord('w1'))!.text).toBe('w1');
      });

      it('deleteWord removes the word; deleting a missing id is a no-op', async () => {
        await repo.saveWord(makeWord({ id: 'a', order: 0 }));
        await repo.saveWord(makeWord({ id: 'b', order: 1 }));
        await repo.deleteWord('a');
        await repo.deleteWord('missing');
        expect(await repo.getWord('a')).toBeUndefined();
        expect((await repo.listWords('l3')).map((w) => w.id)).toEqual(['b']);
      });

      it('deleteWord also deletes its image, its recording and its statistics', async () => {
        await repo.saveWord(
          makeWord({
            id: 'a',
            image: { kind: 'media', mediaId: 'img-a' },
            recordingId: 'rec-a',
          }),
        );
        await repo.saveWord(
          makeWord({ id: 'b', image: { kind: 'media', mediaId: 'img-b' }, recordingId: 'rec-b' }),
        );
        for (const id of ['img-a', 'img-b']) await repo.putMedia(makeMedia(id, 'image'));
        for (const id of ['rec-a', 'rec-b']) await repo.putMedia(makeMedia(id, 'audio'));
        await repo.addStat('a', '2026-01-01', { shown: 1 });
        await repo.addStat('a', '2026-01-02', { shown: 2, recognized: 1 }, '2026-01-02T10:00:00Z');
        await repo.addStat('b', '2026-01-01', { shown: 1 });

        await repo.deleteWord('a');

        expect(await repo.getMedia('img-a')).toBeUndefined();
        expect(await repo.getMedia('rec-a')).toBeUndefined();
        expect(await repo.getMedia('img-b')).toBeDefined();
        expect(await repo.getMedia('rec-b')).toBeDefined();
        expect((await repo.listStats()).map((s) => s.wordId)).toEqual(['b']);
      });

      it('reorderWords sets a dense order following the given ids', async () => {
        for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) {
          await repo.saveWord(makeWord({ id, order: i }));
        }
        await repo.saveWord(makeWord({ id: 'other', levelId: 'l4', order: 0 }));
        await repo.reorderWords('l3', ['c', 'a', 'd', 'b']);
        const words = await repo.listWords('l3');
        expect(words.map((w) => w.id)).toEqual(['c', 'a', 'd', 'b']);
        expect(words.map((w) => w.order)).toEqual([0, 1, 2, 3]);
        expect((await repo.getWord('other'))!.order).toBe(0);
      });

      it('reorderWords keeps missing words after the listed ones and ignores foreign ids', async () => {
        for (const [i, id] of ['a', 'b', 'c', 'd'].entries()) {
          await repo.saveWord(makeWord({ id, order: i }));
        }
        await repo.saveWord(makeWord({ id: 'other', levelId: 'l4', order: 5 }));
        await repo.reorderWords('l3', ['d', 'unknown', 'other', 'b', 'd']);
        const words = await repo.listWords('l3');
        expect(words.map((w) => w.id)).toEqual(['d', 'b', 'a', 'c']);
        expect(words.map((w) => w.order)).toEqual([0, 1, 2, 3]);
        expect((await repo.getWord('other'))!).toMatchObject({ levelId: 'l4', order: 5 });
      });
    });

    describe('media', () => {
      it('putMedia stores the blob, getMedia reads it back, deleteMedia removes it', async () => {
        const rec = makeMedia('m1', 'audio', 'snimak');
        await repo.putMedia(rec);
        const read = (await repo.getMedia('m1'))!;
        expect(read).toMatchObject({
          id: 'm1',
          kind: 'audio',
          mimeType: 'audio/webm',
          createdAt: rec.createdAt,
        });
        expect(read.blob).toBeInstanceOf(Blob);
        expect(read.blob.type).toBe('audio/webm');
        expect(await read.blob.text()).toBe('snimak');

        await repo.deleteMedia('m1');
        await repo.deleteMedia('missing');
        expect(await repo.getMedia('m1')).toBeUndefined();
      });

      it('putMedia replaces a record with the same id', async () => {
        await repo.putMedia(makeMedia('m1', 'image', 'first'));
        await repo.putMedia(makeMedia('m1', 'image', 'second'));
        expect(await (await repo.getMedia('m1'))!.blob.text()).toBe('second');
      });
    });

    describe('progress and garage', () => {
      it('saveProgress / getProgress', async () => {
        const p = { unlockedLevelIds: ['l1', 'l2'] as const, completedRaces: 3 };
        await repo.saveProgress({ ...p, unlockedLevelIds: [...p.unlockedLevelIds] });
        expect(await repo.getProgress()).toEqual({
          unlockedLevelIds: ['l1', 'l2'],
          completedRaces: 3,
        });
      });

      it('saveGarage / getGarage', async () => {
        const g = {
          earnedRewardIds: ['stripe-yellow', 'sticker-star'],
          stripe: 'stripe-yellow',
          sticker: 'sticker-star',
          horn: 'horn-basic',
        };
        await repo.saveGarage(g);
        g.earnedRewardIds.push('changed');
        expect(await repo.getGarage()).toEqual({
          earnedRewardIds: ['stripe-yellow', 'sticker-star'],
          stripe: 'stripe-yellow',
          sticker: 'sticker-star',
          horn: 'horn-basic',
        });
      });
    });

    describe('statistics', () => {
      it('addStat accumulates counters per (wordId, date)', async () => {
        await repo.addStat('a', '2026-01-01', { shown: 1 });
        await repo.addStat(
          'a',
          '2026-01-01',
          { shown: 1, recognized: 1 },
          '2026-01-01T09:00:00.000Z',
        );
        await repo.addStat('a', '2026-01-01', { confirmed: 2 });
        await repo.addStat('a', '2026-01-02', { shown: 1 });
        await repo.addStat('b', '2026-01-01', { shown: 3 });
        expect(byStatKey(await repo.listStats())).toEqual([
          {
            wordId: 'a',
            date: '2026-01-01',
            shown: 2,
            recognized: 1,
            confirmed: 2,
            lastSuccessAt: '2026-01-01T09:00:00.000Z',
          },
          {
            wordId: 'a',
            date: '2026-01-02',
            shown: 1,
            recognized: 0,
            confirmed: 0,
            lastSuccessAt: null,
          },
          {
            wordId: 'b',
            date: '2026-01-01',
            shown: 3,
            recognized: 0,
            confirmed: 0,
            lastSuccessAt: null,
          },
        ]);
      });

      it('addStat sets lastSuccessAt and keeps the later timestamp', async () => {
        await repo.addStat('a', '2026-01-01', { recognized: 1 }, '2026-01-01T10:00:00.000Z');
        await repo.addStat('a', '2026-01-01', { confirmed: 1 }, '2026-01-01T12:00:00.000Z');
        await repo.addStat('a', '2026-01-01', { confirmed: 1 }, '2026-01-01T11:00:00.000Z');
        await repo.addStat('a', '2026-01-01', { shown: 1 });
        const [bucket] = await repo.listStats();
        expect(bucket.lastSuccessAt).toBe('2026-01-01T12:00:00.000Z');
        expect(bucket).toMatchObject({ shown: 1, recognized: 1, confirmed: 2 });
      });

      it('clearStats deletes every bucket', async () => {
        await repo.addStat('a', '2026-01-01', { shown: 1 });
        await repo.addStat('b', '2026-01-02', { shown: 1 });
        await repo.clearStats();
        expect(await repo.listStats()).toEqual([]);
        await repo.addStat('a', '2026-01-01', { shown: 1 });
        expect((await repo.listStats())[0].shown).toBe(1);
      });
    });

    describe('backup: exportAll / replaceAll', () => {
      const snapshot = (): RepositorySnapshot => ({
        words: [
          makeWord({
            id: 'n1',
            levelId: 'l2',
            order: 0,
            image: { kind: 'media', mediaId: 'img-n1' },
          }),
          makeWord({ id: 'n2', levelId: 'l2', order: 1, recordingId: 'rec-n2' }),
        ],
        media: [makeMedia('img-n1', 'image', 'slika'), makeMedia('rec-n2', 'audio', 'glas')],
        stats: [
          {
            wordId: 'n1',
            date: '2026-02-01',
            shown: 4,
            recognized: 2,
            confirmed: 1,
            lastSuccessAt: '2026-02-01T08:00:00.000Z',
          },
        ],
        progress: { unlockedLevelIds: ['l1', 'l2', 'l3'], completedRaces: 7 },
        garage: {
          earnedRewardIds: ['stripe-yellow'],
          stripe: 'stripe-yellow',
          sticker: null,
          horn: 'horn-basic',
        },
      });

      async function fillOldData() {
        await repo.saveWord(makeWord({ id: 'old', levelId: 'l2', recordingId: 'rec-old' }));
        await repo.putMedia(makeMedia('rec-old', 'audio', 'stari glas'));
        await repo.addStat('old', '2026-01-01', { shown: 1 });
        await repo.saveProgress({ unlockedLevelIds: ['l1', 'l4'], completedRaces: 1 });
        await repo.saveGarage({
          earnedRewardIds: [],
          stripe: null,
          sticker: null,
          horn: 'horn-basic',
        });
      }

      it('exportAll returns everything that is stored', async () => {
        await fillOldData();
        const s = await normalizedSnapshot(repo);
        expect(s.words.map((w) => w.id)).toEqual(['old']);
        expect(s.media).toEqual([
          expect.objectContaining({
            id: 'rec-old',
            blob: { type: 'audio/webm', text: 'stari glas' },
          }),
        ]);
        expect(s.stats).toHaveLength(1);
        expect(s.progress).toEqual({ unlockedLevelIds: ['l1', 'l4'], completedRaces: 1 });
        expect(s.garage).toEqual(DEFAULT_GARAGE);
      });

      it('replaceAll replaces all data; exportAll returns exactly the snapshot', async () => {
        await fillOldData();
        await repo.replaceAll(snapshot());
        expect(await repo.getWord('old')).toBeUndefined();
        expect(await repo.getMedia('rec-old')).toBeUndefined();
        const expected = snapshot();
        expect(await normalizedSnapshot(repo)).toEqual({
          ...expected,
          media: await readable(expected.media),
        });
        expect((await repo.listWords('l2')).map((w) => w.id)).toEqual(['n1', 'n2']);
      });

      it('replaceAll is atomic: a failing write keeps the previous data intact', async () => {
        await fillOldData();
        const before = await normalizedSnapshot(repo);
        const broken = snapshot();
        // The last record of the transaction has no valid key → the write fails mid-transaction.
        broken.stats.push({ wordId: 'n2' } as unknown as StatBucket);
        await expect(repo.replaceAll(broken)).rejects.toThrow();
        expect(await normalizedSnapshot(repo)).toEqual(before);
      });

      it('replaceAll marks the store as seeded (the first-run seed never overwrites a backup)', async () => {
        await repo.replaceAll(snapshot());
        const seeded = await repo.seedOnce({
          words: [makeWord({ id: 'default' })],
          progress: { unlockedLevelIds: ['l1'], completedRaces: 0 },
          garage: { ...DEFAULT_GARAGE, earnedRewardIds: [] },
        });
        expect(seeded).toBe(false);
        expect(await repo.getWord('default')).toBeUndefined();
        expect((await repo.getProgress()).completedRaces).toBe(7);
      });
    });

    describe('importWords', () => {
      async function fillExisting() {
        await repo.saveWord(
          makeWord({ id: 'old', order: 0, image: { kind: 'media', mediaId: 'img-old' } }),
        );
        await repo.putMedia(makeMedia('img-old', 'image', 'stara slika'));
        await repo.addStat('old', '2026-01-01', { shown: 2 });
      }

      const imported = () => ({
        words: [
          makeWord({ id: 'g1', order: 1, image: { kind: 'media', mediaId: 'img-g1' } }),
          makeWord({ id: 'g2', order: 2, passPhrases: ['iba'], recordingId: 'rec-g2' }),
        ],
        media: [makeMedia('img-g1', 'image', 'sunce'), makeMedia('rec-g2', 'audio', 'riba')],
      });

      it('adds the words and their media; existing data stays as it was', async () => {
        await fillExisting();
        const { words, media } = imported();
        await repo.importWords(words, media);
        expect((await repo.listWords('l3')).map((w) => w.id)).toEqual(['old', 'g1', 'g2']);
        expect(await repo.getWord('g2')).toEqual(imported().words[1]);
        expect(await (await repo.getMedia('img-g1'))!.blob.text()).toBe('sunce');
        expect((await repo.getMedia('rec-g2'))!.kind).toBe('audio');
        expect(await (await repo.getMedia('img-old'))!.blob.text()).toBe('stara slika');
        expect(await repo.listStats()).toHaveLength(1);
      });

      it('does not share objects with the caller', async () => {
        const { words, media } = imported();
        await repo.importWords(words, media);
        words[0].passPhrases.push('x');
        words[0].text = 'promenjeno';
        expect(await repo.getWord('g1')).toEqual(imported().words[0]);
      });

      it('accepts empty lists', async () => {
        await fillExisting();
        const before = await normalizedSnapshot(repo);
        await repo.importWords([], []);
        expect(await normalizedSnapshot(repo)).toEqual(before);
      });

      it('is atomic: a record without a valid key writes nothing', async () => {
        await fillExisting();
        const before = await normalizedSnapshot(repo);
        const { words, media } = imported();
        words.push({ ...words[0], id: undefined } as unknown as Word);
        await expect(repo.importWords(words, media)).rejects.toThrow();
        expect(await normalizedSnapshot(repo)).toEqual(before);
      });
    });

    describe('seedOnce', () => {
      const data = () => ({
        words: [makeWord({ id: 's1', order: 0 }), makeWord({ id: 's2', order: 1 })],
        progress: { unlockedLevelIds: ['l1' as const], completedRaces: 0 },
        garage: { earnedRewardIds: [], stripe: null, sticker: null, horn: 'horn-basic' },
      });

      it('writes the data the first time and returns true', async () => {
        expect(await repo.seedOnce(data())).toBe(true);
        expect((await repo.listWords('l3')).map((w) => w.id)).toEqual(['s1', 's2']);
        expect(await repo.getProgress()).toEqual({ unlockedLevelIds: ['l1'], completedRaces: 0 });
        expect(await repo.getGarage()).toEqual(DEFAULT_GARAGE);
      });

      it('does nothing the second time: deleted words stay deleted, progress is kept', async () => {
        await repo.seedOnce(data());
        await repo.deleteWord('s1');
        await repo.saveProgress({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 2 });
        expect(await repo.seedOnce(data())).toBe(false);
        expect((await repo.listWords('l3')).map((w) => w.id)).toEqual(['s2']);
        expect(await repo.getProgress()).toEqual({
          unlockedLevelIds: ['l1', 'l2'],
          completedRaces: 2,
        });
      });
    });
  });
}
