// Persistent storage contract (architecture §5.2, §5.4, ADR-0003, ADR-0014). Implementations:
// MemoryRepository (tests, fallback) and IdbRepository (IndexedDB). Both pass repository.contract.ts.
import type { Garage, LevelId, MediaRecord, Progress, StatBucket, Word } from '../core/model';

export interface StatDelta {
  shown?: number;
  recognized?: number;
  confirmed?: number;
}

/** Everything the repository holds — used by backup export/import (`replaceAll`). */
export interface RepositorySnapshot {
  words: Word[];
  media: MediaRecord[];
  stats: StatBucket[];
  progress: Progress;
  garage: Garage;
}

/** First-run content written by `seedOnce` (see storage/seed.ts). */
export interface SeedData {
  words: Word[];
  progress: Progress;
  garage: Garage;
}

export interface Repository {
  // words
  /** Words of one level, sorted by `order`. */
  listWords(levelId: LevelId): Promise<Word[]>;
  getWord(id: string): Promise<Word | undefined>;
  /** Insert or update. */
  saveWord(word: Word): Promise<void>;
  /** Deletes the word, its image and recording from media and all its statistics. */
  deleteWord(id: string): Promise<void>;
  /**
   * Sets `order` of the level's words: ids in `orderedIds` get 0..k-1, words of the level that are
   * missing from the list follow in their previous relative order. Unknown ids and ids of other
   * levels are ignored, so `order` stays dense (0..n-1).
   */
  reorderWords(levelId: LevelId, orderedIds: string[]): Promise<void>;
  // media
  putMedia(rec: MediaRecord): Promise<void>;
  getMedia(id: string): Promise<MediaRecord | undefined>;
  deleteMedia(id: string): Promise<void>;
  // meta (missing values → defaults)
  getProgress(): Promise<Progress>;
  saveProgress(p: Progress): Promise<void>;
  getGarage(): Promise<Garage>;
  saveGarage(g: Garage): Promise<void>;
  // statistics
  /**
   * Adds `delta` to the (wordId, date) bucket (created with zero counters if missing). When
   * `successAt` is given it becomes `lastSuccessAt` (the later of the two is kept).
   */
  addStat(wordId: string, date: string, delta: StatDelta, successAt?: string): Promise<void>;
  listStats(): Promise<StatBucket[]>;
  clearStats(): Promise<void>;
  // backup
  exportAll(): Promise<RepositorySnapshot>;
  /**
   * Replaces EVERYTHING in one transaction (all or nothing). Also marks the store as seeded so the
   * first-run seed never overwrites imported data.
   */
  replaceAll(snapshot: RepositorySnapshot): Promise<void>;
  // .gtb import
  /**
   * Writes `media` and `words` (insert or update) in one transaction, all or nothing: if any record
   * is invalid nothing is written. Other words, media and data stay untouched.
   */
  importWords(words: Word[], media: MediaRecord[]): Promise<void>;
  // first run
  /**
   * If the store has never been seeded: writes `data` and the `seeded` mark in one transaction and
   * returns true. Otherwise changes nothing and returns false (deleted default words stay deleted).
   */
  seedOnce(data: SeedData): Promise<boolean>;
}

/** Value of the `meta.seeded` mark. */
export const SEEDED_MARK = Object.freeze({ version: 1 });

/** Garage before any reward (architecture §5.3): nothing earned, basic horn. */
export const DEFAULT_GARAGE: Readonly<Garage> = Object.freeze({
  earnedRewardIds: Object.freeze([]) as unknown as string[],
  stripe: null,
  sticker: null,
  horn: 'horn-basic',
});

// --- copies: the repository never shares mutable objects with callers --------------------------

export function copyWord(w: Word): Word {
  return { ...w, passPhrases: [...w.passPhrases], image: { ...w.image } };
}

/** Blob is immutable, so a shallow copy is enough. */
export function copyMedia(m: MediaRecord): MediaRecord {
  return { ...m };
}

export function copyStat(b: StatBucket): StatBucket {
  return { ...b };
}

export function copyProgress(p: Progress): Progress {
  return { unlockedLevelIds: [...p.unlockedLevelIds], completedRaces: p.completedRaces };
}

export function copyGarage(g: Garage): Garage {
  return {
    earnedRewardIds: [...g.earnedRewardIds],
    stripe: g.stripe,
    sticker: g.sticker,
    horn: g.horn,
  };
}

// --- shared rules used by both implementations ---------------------------------------------------

/** Sorts words by `order` (stable; ties by id so the result is deterministic). */
export function sortByOrder(words: Word[]): Word[] {
  return words.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Media ids referenced by a word (image and recording). */
export function mediaIdsOf(word: Word): string[] {
  const ids: string[] = [];
  if (word.image.kind === 'media') ids.push(word.image.mediaId);
  if (word.recordingId) ids.push(word.recordingId);
  return ids;
}

function laterIso(a: string | null, b: string): string {
  if (a === null) return b;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return b > a ? b : a;
  return tb > ta ? b : a;
}

function count(n: number | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

/** Returns a NEW bucket with `delta` added (a missing bucket starts from zero counters). */
export function accumulateStat(
  bucket: StatBucket | undefined,
  wordId: string,
  date: string,
  delta: StatDelta,
  successAt?: string,
): StatBucket {
  const base: StatBucket = bucket
    ? { ...bucket }
    : { wordId, date, shown: 0, recognized: 0, confirmed: 0, lastSuccessAt: null };
  base.shown += count(delta.shown);
  base.recognized += count(delta.recognized);
  base.confirmed += count(delta.confirmed);
  if (successAt !== undefined) base.lastSuccessAt = laterIso(base.lastSuccessAt, successAt);
  return base;
}

/**
 * New `order` for the words of one level (see `Repository.reorderWords`). Returns only the words
 * whose order changes, as updated copies.
 */
export function reorderedWords(levelWords: Word[], orderedIds: string[]): Word[] {
  const byId = new Map(levelWords.map((w) => [w.id, w]));
  const seen = new Set<string>();
  const ordered: Word[] = [];
  for (const id of orderedIds) {
    const w = byId.get(id);
    if (w && !seen.has(id)) {
      seen.add(id);
      ordered.push(w);
    }
  }
  const rest = sortByOrder(levelWords.filter((w) => !seen.has(w.id)));
  return [...ordered, ...rest]
    .map((w, order) => (w.order === order ? null : { ...copyWord(w), order }))
    .filter((w): w is Word => w !== null);
}
