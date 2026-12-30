// IndexedDB Repository (architecture §5.2, ADR-0003) on top of the `idb` Promise wrapper.
// Database `trka-reci` v1: words (keyPath id, index byLevel), media (keyPath id, Blob),
// stats (keyPath [wordId, date], index byWord), meta (out-of-line keys: progress, garage, seeded).
import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from 'idb';
import { DEFAULT_PROGRESS } from '../core/progress/progress';
import type { Garage, LevelId, MediaRecord, Progress, StatBucket, Word } from '../core/model';
import {
  DEFAULT_GARAGE,
  SEEDED_MARK,
  accumulateStat,
  copyGarage,
  copyProgress,
  mediaIdsOf,
  reorderedWords,
  sortByOrder,
  type Repository,
  type RepositorySnapshot,
  type SeedData,
  type StatDelta,
} from './repository';

export const DB_NAME = 'trka-reci';
export const DB_VERSION = 1;

type MetaValue = Progress | Garage | { version: number };

export interface TrkaDb extends DBSchema {
  words: { key: string; value: Word; indexes: { byLevel: LevelId } };
  media: { key: string; value: MediaRecord };
  stats: { key: [string, string]; value: StatBucket; indexes: { byWord: string } };
  meta: { key: 'progress' | 'garage' | 'seeded'; value: MetaValue };
}

type Store = StoreNames<TrkaDb>;
const ALL_STORES: Store[] = ['words', 'media', 'stats', 'meta'];

/** Opens (and on first use creates) the database. */
export function openTrkaDb(name: string = DB_NAME): Promise<IDBPDatabase<TrkaDb>> {
  return openDB<TrkaDb>(name, DB_VERSION, {
    upgrade(db) {
      const words = db.createObjectStore('words', { keyPath: 'id' });
      words.createIndex('byLevel', 'levelId');
      db.createObjectStore('media', { keyPath: 'id' });
      const stats = db.createObjectStore('stats', { keyPath: ['wordId', 'date'] });
      stats.createIndex('byWord', 'wordId');
      db.createObjectStore('meta');
    },
    blocking(_currentVersion, _blockedVersion, event) {
      // A newer version wants to open (another tab after an update): let it.
      (event.target as IDBDatabase).close();
    },
  });
}

const noop = () => {};

/**
 * Runs `work` in one readwrite transaction over `stores`, all or nothing: if `work` throws (e.g. a
 * synchronous DataError from `put`) or any request fails, the transaction is aborted so none of
 * its writes persist. `work` must not await anything except requests of this transaction.
 */
async function writeTx<S extends Store[], R>(
  database: IDBPDatabase<TrkaDb>,
  stores: S,
  work: (tx: IDBPTransaction<TrkaDb, S, 'readwrite'>) => Promise<R>,
): Promise<R> {
  const tx = database.transaction(stores, 'readwrite');
  // A failed request also rejects `tx.done`; avoid an extra unhandled rejection from it.
  tx.done.catch(noop);
  let result: R;
  try {
    result = await work(tx);
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // Already aborted (a failed request aborts the transaction by itself).
    }
    throw error;
  }
  await tx.done;
  return result;
}

export class IdbRepository implements Repository {
  constructor(private readonly db: IDBPDatabase<TrkaDb>) {}

  /** Opens the app database (or `name`, for tests) and returns a repository on it. */
  static async open(name: string = DB_NAME): Promise<IdbRepository> {
    return new IdbRepository(await openTrkaDb(name));
  }

  close(): void {
    this.db.close();
  }

  async listWords(levelId: LevelId): Promise<Word[]> {
    return sortByOrder(await this.db.getAllFromIndex('words', 'byLevel', levelId));
  }

  getWord(id: string): Promise<Word | undefined> {
    return this.db.get('words', id);
  }

  async saveWord(word: Word): Promise<void> {
    await this.db.put('words', word);
  }

  deleteWord(id: string): Promise<void> {
    return writeTx(this.db, ['words', 'media', 'stats'], async (tx) => {
      const word = await tx.objectStore('words').get(id);
      if (word)
        for (const mediaId of mediaIdsOf(word)) await tx.objectStore('media').delete(mediaId);
      const stats = tx.objectStore('stats');
      for (const key of await stats.index('byWord').getAllKeys(id)) await stats.delete(key);
      await tx.objectStore('words').delete(id);
    });
  }

  reorderWords(levelId: LevelId, orderedIds: string[]): Promise<void> {
    return writeTx(this.db, ['words'], async (tx) => {
      const store = tx.objectStore('words');
      const levelWords = await store.index('byLevel').getAll(levelId);
      for (const w of reorderedWords(levelWords, orderedIds)) await store.put(w);
    });
  }

  async putMedia(rec: MediaRecord): Promise<void> {
    await this.db.put('media', rec);
  }

  getMedia(id: string): Promise<MediaRecord | undefined> {
    return this.db.get('media', id);
  }

  deleteMedia(id: string): Promise<void> {
    return this.db.delete('media', id);
  }

  async getProgress(): Promise<Progress> {
    const stored = (await this.db.get('meta', 'progress')) as Progress | undefined;
    return copyProgress(stored ?? DEFAULT_PROGRESS);
  }

  async saveProgress(p: Progress): Promise<void> {
    await this.db.put('meta', copyProgress(p), 'progress');
  }

  async getGarage(): Promise<Garage> {
    const stored = (await this.db.get('meta', 'garage')) as Garage | undefined;
    return copyGarage(stored ?? DEFAULT_GARAGE);
  }

  async saveGarage(g: Garage): Promise<void> {
    await this.db.put('meta', copyGarage(g), 'garage');
  }

  addStat(wordId: string, date: string, delta: StatDelta, successAt?: string): Promise<void> {
    return writeTx(this.db, ['stats'], async (tx) => {
      const store = tx.objectStore('stats');
      const current = await store.get([wordId, date]);
      await store.put(accumulateStat(current, wordId, date, delta, successAt));
    });
  }

  listStats(): Promise<StatBucket[]> {
    return this.db.getAll('stats');
  }

  clearStats(): Promise<void> {
    return this.db.clear('stats');
  }

  async exportAll(): Promise<RepositorySnapshot> {
    const tx = this.db.transaction(ALL_STORES, 'readonly');
    const [words, media, stats, progress, garage] = await Promise.all([
      tx.objectStore('words').getAll(),
      tx.objectStore('media').getAll(),
      tx.objectStore('stats').getAll(),
      tx.objectStore('meta').get('progress') as Promise<Progress | undefined>,
      tx.objectStore('meta').get('garage') as Promise<Garage | undefined>,
    ]);
    await tx.done;
    return {
      words: sortByOrder(words),
      media,
      stats,
      progress: copyProgress(progress ?? DEFAULT_PROGRESS),
      garage: copyGarage(garage ?? DEFAULT_GARAGE),
    };
  }

  replaceAll(snapshot: RepositorySnapshot): Promise<void> {
    return writeTx(this.db, ALL_STORES, async (tx) => {
      const requests = new Requests();
      for (const name of ALL_STORES) requests.add(tx.objectStore(name).clear());
      for (const w of snapshot.words) requests.add(tx.objectStore('words').put(w));
      for (const m of snapshot.media) requests.add(tx.objectStore('media').put(m));
      for (const b of snapshot.stats) requests.add(tx.objectStore('stats').put(b));
      const meta = tx.objectStore('meta');
      requests.add(meta.put(copyProgress(snapshot.progress), 'progress'));
      requests.add(meta.put(copyGarage(snapshot.garage), 'garage'));
      requests.add(meta.put({ ...SEEDED_MARK }, 'seeded'));
      await requests.all();
    });
  }

  importWords(words: Word[], media: MediaRecord[]): Promise<void> {
    return writeTx(this.db, ['words', 'media'], async (tx) => {
      const requests = new Requests();
      for (const m of media) requests.add(tx.objectStore('media').put(m));
      for (const w of words) requests.add(tx.objectStore('words').put(w));
      await requests.all();
    });
  }

  seedOnce(data: SeedData): Promise<boolean> {
    return writeTx(this.db, ['words', 'meta'], async (tx) => {
      const meta = tx.objectStore('meta');
      if ((await meta.get('seeded')) !== undefined) return false;
      const requests = new Requests();
      for (const w of data.words) requests.add(tx.objectStore('words').put(w));
      requests.add(meta.put(copyProgress(data.progress), 'progress'));
      requests.add(meta.put(copyGarage(data.garage), 'garage'));
      requests.add(meta.put({ ...SEEDED_MARK }, 'seeded'));
      await requests.all();
      return true;
    });
  }
}

/**
 * Requests issued without awaiting each one (faster bulk writes). Each promise gets a handler right
 * away, so when a later `put` throws or the transaction aborts, the already issued (now failing)
 * requests never surface as unhandled rejections.
 */
class Requests {
  private readonly pending: Promise<unknown>[] = [];

  add(request: Promise<unknown>): void {
    request.catch(noop);
    this.pending.push(request);
  }

  /** Resolves when all requests succeeded; rejects with the first failure. */
  async all(): Promise<void> {
    await Promise.all(this.pending);
  }
}
