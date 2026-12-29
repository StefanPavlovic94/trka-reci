import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DB_NAME, DB_VERSION, IdbRepository, openTrkaDb } from './idbRepository';
import { makeMedia, makeWord, runRepositoryContract } from './repository.contract';
import { DEFAULT_GARAGE, type RepositorySnapshot } from './repository';

let dbCounter = 0;
/** Every test gets its own fresh database. */
const freshName = () => `trka-test-${++dbCounter}`;

runRepositoryContract('IdbRepository', async () => {
  const repo = await IdbRepository.open(freshName());
  return { repo, dispose: () => repo.close() };
});

describe('IdbRepository specifics', () => {
  const opened: IdbRepository[] = [];
  const open = async (name = freshName()) => {
    const repo = await IdbRepository.open(name);
    opened.push(repo);
    return repo;
  };

  afterEach(() => {
    vi.restoreAllMocks();
    for (const repo of opened.splice(0)) repo.close();
  });

  it('uses the database trka-reci v1 by default', () => {
    expect(DB_NAME).toBe('trka-reci');
    expect(DB_VERSION).toBe(1);
  });

  it('creates the stores words/media/stats/meta with their keys and indexes', async () => {
    const db = await openTrkaDb(freshName());
    try {
      expect([...db.objectStoreNames].sort()).toEqual(['media', 'meta', 'stats', 'words']);
      const tx = db.transaction(['words', 'media', 'stats', 'meta']);
      const words = tx.objectStore('words');
      expect(words.keyPath).toBe('id');
      expect([...words.indexNames]).toEqual(['byLevel']);
      expect(words.index('byLevel').keyPath).toBe('levelId');
      expect(tx.objectStore('media').keyPath).toBe('id');
      const stats = tx.objectStore('stats');
      expect(stats.keyPath).toEqual(['wordId', 'date']);
      expect(stats.index('byWord').keyPath).toBe('wordId');
      expect(tx.objectStore('meta').keyPath).toBeNull();
      await tx.done;
    } finally {
      db.close();
    }
  });

  it('data survives closing and reopening the database', async () => {
    const name = freshName();
    const first = await open(name);
    await first.saveWord(makeWord({ id: 'w1' }));
    await first.saveProgress({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 1 });
    first.close();
    const second = await open(name);
    expect(await second.getWord('w1')).toBeDefined();
    expect(await second.getProgress()).toEqual({
      unlockedLevelIds: ['l1', 'l2'],
      completedRaces: 1,
    });
  });

  it('replaceAll: a write that fails in the middle of the transaction rolls everything back', async () => {
    const repo = await open();
    await repo.saveWord(makeWord({ id: 'old', recordingId: 'rec-old' }));
    await repo.putMedia(makeMedia('rec-old', 'audio'));
    await repo.addStat('old', '2026-01-01', { shown: 2 });
    await repo.saveProgress({ unlockedLevelIds: ['l1', 'l3'], completedRaces: 4 });
    const before = await repo.exportAll();

    const snapshot: RepositorySnapshot = {
      words: [makeWord({ id: 'n1' }), makeWord({ id: 'n2', order: 1 })],
      media: [makeMedia('m1')],
      stats: [],
      progress: { unlockedLevelIds: ['l1'], completedRaces: 0 },
      garage: { ...DEFAULT_GARAGE, earnedRewardIds: [] },
    };
    // Simulated failure: the 4th put (after the clears and two words) throws.
    const realPut = IDBObjectStore.prototype.put;
    let calls = 0;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (++calls === 4) throw new DOMException('Simulated disk failure', 'UnknownError');
      return realPut.apply(this, args);
    });

    await expect(repo.replaceAll(snapshot)).rejects.toThrow('Simulated disk failure');
    vi.restoreAllMocks();

    const after = await repo.exportAll();
    expect(after.words).toEqual(before.words);
    expect(after.media.map((m) => m.id)).toEqual(['rec-old']);
    expect(after.stats).toEqual(before.stats);
    expect(after.progress).toEqual({ unlockedLevelIds: ['l1', 'l3'], completedRaces: 4 });
    expect(await repo.getWord('n1')).toBeUndefined();
  });

  it('seedOnce: a failing write leaves the store unseeded so the next start retries', async () => {
    const repo = await open();
    const realPut = IDBObjectStore.prototype.put;
    let calls = 0;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (++calls === 2) throw new DOMException('Simulated disk failure', 'UnknownError');
      return realPut.apply(this, args);
    });
    const data = {
      words: [makeWord({ id: 'a' }), makeWord({ id: 'b', order: 1 })],
      progress: { unlockedLevelIds: ['l1' as const], completedRaces: 0 },
      garage: { ...DEFAULT_GARAGE, earnedRewardIds: [] },
    };
    await expect(repo.seedOnce(data)).rejects.toThrow();
    vi.restoreAllMocks();
    expect(await repo.listWords('l3')).toEqual([]);
    expect(await repo.seedOnce(data)).toBe(true);
    expect((await repo.listWords('l3')).map((w) => w.id)).toEqual(['a', 'b']);
  });
});
