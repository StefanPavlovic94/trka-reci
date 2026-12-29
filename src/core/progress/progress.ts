// Track unlocking rules (architecture §9.2).
import { LEVELS, nextLevel } from '../content/defaultContent';
import type { LevelId, Progress } from '../model';

/** The level that is always unlocked and can never be locked. */
export const FIRST_LEVEL_ID: LevelId = 'l1';

export const DEFAULT_PROGRESS: Readonly<Progress> = Object.freeze({
  unlockedLevelIds: Object.freeze([FIRST_LEVEL_ID]) as unknown as LevelId[],
  completedRaces: 0,
});

/**
 * Returns the unlocked ids without duplicates, in level order, always including l1.
 */
function normalizeUnlocked(ids: Iterable<LevelId>): LevelId[] {
  const set = new Set<LevelId>(ids);
  set.add(FIRST_LEVEL_ID);
  return LEVELS.filter((l) => set.has(l.id)).map((l) => l.id);
}

export function isUnlocked(progress: Progress, levelId: LevelId): boolean {
  return levelId === FIRST_LEVEL_ID || progress.unlockedLevelIds.includes(levelId);
}

/**
 * A finished race: increments `completedRaces` and unlocks the level that follows
 * `levelId` by `order` (if any). Returns a new object; the input is not changed.
 */
export function completeRace(progress: Progress, levelId: LevelId): Progress {
  const next = nextLevel(levelId);
  const ids = next ? [...progress.unlockedLevelIds, next.id] : progress.unlockedLevelIds;
  return {
    unlockedLevelIds: normalizeUnlocked(ids),
    completedRaces: progress.completedRaces + 1,
  };
}

/**
 * Parent's manual (un)lock of any level, independent of order. l1 always stays unlocked.
 * Returns a new object; the input is not changed.
 */
export function setUnlocked(progress: Progress, levelId: LevelId, unlocked: boolean): Progress {
  const ids = unlocked
    ? [...progress.unlockedLevelIds, levelId]
    : progress.unlockedLevelIds.filter((id) => id !== levelId);
  return {
    unlockedLevelIds: normalizeUnlocked(ids),
    completedRaces: progress.completedRaces,
  };
}

/** A level can be started only if it is unlocked and has at least one word. */
export function isPlayable(progress: Progress, levelId: LevelId, wordCount: number): boolean {
  return isUnlocked(progress, levelId) && wordCount >= 1;
}
