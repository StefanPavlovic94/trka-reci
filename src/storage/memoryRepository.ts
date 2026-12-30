// In-memory Repository (unit tests, and fallback when IndexedDB is unavailable). Behaves like
// IdbRepository: same contract tests (repository.contract.ts), copies in and out, all-or-nothing
// replaceAll (records without a valid key are rejected, like IndexedDB's DataError).
import { DEFAULT_PROGRESS } from '../core/progress/progress';
import type { Garage, LevelId, MediaRecord, Progress, StatBucket, Word } from '../core/model';
import {
  DEFAULT_GARAGE,
  accumulateStat,
  copyGarage,
  copyMedia,
  copyProgress,
  copyStat,
  copyWord,
  mediaIdsOf,
  reorderedWords,
  sortByOrder,
  type Repository,
  type RepositorySnapshot,
  type SeedData,
  type StatDelta,
} from './repository';

const statKey = (wordId: string, date: string) => JSON.stringify([wordId, date]);

function requireKey(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new TypeError(`Invalid key for ${what}`);
  return value;
}

export class MemoryRepository implements Repository {
  private words = new Map<string, Word>();
  private media = new Map<string, MediaRecord>();
  private stats = new Map<string, StatBucket>();
  private progress: Progress | undefined;
  private garage: Garage | undefined;
  private seeded = false;

  async listWords(levelId: LevelId): Promise<Word[]> {
    return sortByOrder([...this.words.values()].filter((w) => w.levelId === levelId)).map(copyWord);
  }

  async getWord(id: string): Promise<Word | undefined> {
    const w = this.words.get(id);
    return w && copyWord(w);
  }

  async saveWord(word: Word): Promise<void> {
    this.words.set(requireKey(word.id, 'word'), copyWord(word));
  }

  async deleteWord(id: string): Promise<void> {
    const word = this.words.get(id);
    if (word) for (const mediaId of mediaIdsOf(word)) this.media.delete(mediaId);
    for (const [key, b] of this.stats) if (b.wordId === id) this.stats.delete(key);
    this.words.delete(id);
  }

  async reorderWords(levelId: LevelId, orderedIds: string[]): Promise<void> {
    const levelWords = [...this.words.values()].filter((w) => w.levelId === levelId);
    for (const w of reorderedWords(levelWords, orderedIds)) this.words.set(w.id, w);
  }

  async putMedia(rec: MediaRecord): Promise<void> {
    this.media.set(requireKey(rec.id, 'media'), copyMedia(rec));
  }

  async getMedia(id: string): Promise<MediaRecord | undefined> {
    const m = this.media.get(id);
    return m && copyMedia(m);
  }

  async deleteMedia(id: string): Promise<void> {
    this.media.delete(id);
  }

  async getProgress(): Promise<Progress> {
    return copyProgress(this.progress ?? DEFAULT_PROGRESS);
  }

  async saveProgress(p: Progress): Promise<void> {
    this.progress = copyProgress(p);
  }

  async getGarage(): Promise<Garage> {
    return copyGarage(this.garage ?? DEFAULT_GARAGE);
  }

  async saveGarage(g: Garage): Promise<void> {
    this.garage = copyGarage(g);
  }

  async addStat(wordId: string, date: string, delta: StatDelta, successAt?: string): Promise<void> {
    const key = statKey(requireKey(wordId, 'stat'), requireKey(date, 'stat'));
    this.stats.set(key, accumulateStat(this.stats.get(key), wordId, date, delta, successAt));
  }

  async listStats(): Promise<StatBucket[]> {
    return [...this.stats.values()].map(copyStat);
  }

  async clearStats(): Promise<void> {
    this.stats.clear();
  }

  async exportAll(): Promise<RepositorySnapshot> {
    return {
      words: sortByOrder([...this.words.values()]).map(copyWord),
      media: [...this.media.values()].map(copyMedia),
      stats: [...this.stats.values()].map(copyStat),
      progress: await this.getProgress(),
      garage: await this.getGarage(),
    };
  }

  async replaceAll(snapshot: RepositorySnapshot): Promise<void> {
    // Build everything first; only swap when every record is valid (all or nothing).
    const words = new Map(snapshot.words.map((w) => [requireKey(w.id, 'word'), copyWord(w)]));
    const media = new Map(snapshot.media.map((m) => [requireKey(m.id, 'media'), copyMedia(m)]));
    const stats = new Map(
      snapshot.stats.map((b) => [
        statKey(requireKey(b.wordId, 'stat'), requireKey(b.date, 'stat')),
        copyStat(b),
      ]),
    );
    const progress = copyProgress(snapshot.progress);
    const garage = copyGarage(snapshot.garage);
    this.words = words;
    this.media = media;
    this.stats = stats;
    this.progress = progress;
    this.garage = garage;
    this.seeded = true;
  }

  async importWords(words: Word[], media: MediaRecord[]): Promise<void> {
    // Validate and copy everything first; only then write (all or nothing).
    const newMedia = media.map((m) => [requireKey(m.id, 'media'), copyMedia(m)] as const);
    const newWords = words.map((w) => [requireKey(w.id, 'word'), copyWord(w)] as const);
    for (const [id, m] of newMedia) this.media.set(id, m);
    for (const [id, w] of newWords) this.words.set(id, w);
  }

  async seedOnce(data: SeedData): Promise<boolean> {
    if (this.seeded) return false;
    const words = data.words.map((w) => [requireKey(w.id, 'word'), copyWord(w)] as const);
    for (const [id, w] of words) this.words.set(id, w);
    this.progress = copyProgress(data.progress);
    this.garage = copyGarage(data.garage);
    this.seeded = true;
    return true;
  }
}
