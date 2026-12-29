import { describe, expect, it } from 'vitest';
import type { Progress } from '../model';
import { completeRace, DEFAULT_PROGRESS, isPlayable, isUnlocked, setUnlocked } from './progress';

describe('DEFAULT_PROGRESS', () => {
  it('has only l1 unlocked and zero completed races', () => {
    expect(DEFAULT_PROGRESS).toEqual({ unlockedLevelIds: ['l1'], completedRaces: 0 });
  });

  it('is frozen', () => {
    expect(Object.isFrozen(DEFAULT_PROGRESS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_PROGRESS.unlockedLevelIds)).toBe(true);
  });
});

describe('completeRace', () => {
  it('l1 unlocks l2 and increments completedRaces', () => {
    expect(completeRace(DEFAULT_PROGRESS, 'l1')).toEqual({
      unlockedLevelIds: ['l1', 'l2'],
      completedRaces: 1,
    });
  });

  it('unlocks the next level by order (l2 → l3, l3 → l4)', () => {
    const p: Progress = { unlockedLevelIds: ['l1', 'l2'], completedRaces: 3 };
    expect(completeRace(p, 'l2')).toEqual({
      unlockedLevelIds: ['l1', 'l2', 'l3'],
      completedRaces: 4,
    });
    expect(completeRace(completeRace(p, 'l2'), 'l3').unlockedLevelIds).toEqual([
      'l1',
      'l2',
      'l3',
      'l4',
    ]);
  });

  it('l4 unlocks nothing new but increments the counter', () => {
    const p: Progress = { unlockedLevelIds: ['l1', 'l2', 'l3', 'l4'], completedRaces: 9 };
    expect(completeRace(p, 'l4')).toEqual({
      unlockedLevelIds: ['l1', 'l2', 'l3', 'l4'],
      completedRaces: 10,
    });
  });

  it('l4 unlocked manually alone: completing it does not unlock other levels', () => {
    const p: Progress = { unlockedLevelIds: ['l1', 'l4'], completedRaces: 0 };
    expect(completeRace(p, 'l4')).toEqual({ unlockedLevelIds: ['l1', 'l4'], completedRaces: 1 });
  });

  it('completing the same level again does not duplicate ids', () => {
    let p: Progress = DEFAULT_PROGRESS;
    for (let i = 0; i < 3; i++) p = completeRace(p, 'l1');
    expect(p).toEqual({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 3 });
  });

  it('removes pre-existing duplicates and keeps level order', () => {
    const p: Progress = { unlockedLevelIds: ['l3', 'l1', 'l3'], completedRaces: 0 };
    expect(completeRace(p, 'l1').unlockedLevelIds).toEqual(['l1', 'l2', 'l3']);
  });

  it('does not mutate the input', () => {
    const p: Progress = { unlockedLevelIds: ['l1'], completedRaces: 0 };
    completeRace(p, 'l1');
    expect(p).toEqual({ unlockedLevelIds: ['l1'], completedRaces: 0 });
  });
});

describe('setUnlocked', () => {
  it('unlocks l3 without l2', () => {
    const p = setUnlocked(DEFAULT_PROGRESS, 'l3', true);
    expect(p).toEqual({ unlockedLevelIds: ['l1', 'l3'], completedRaces: 0 });
    expect(isUnlocked(p, 'l2')).toBe(false);
    expect(isUnlocked(p, 'l3')).toBe(true);
  });

  it('locks l3 again', () => {
    const p = setUnlocked(setUnlocked(DEFAULT_PROGRESS, 'l3', true), 'l3', false);
    expect(p).toEqual({ unlockedLevelIds: ['l1'], completedRaces: 0 });
  });

  it('can lock a level that was unlocked by completing a race', () => {
    const p = setUnlocked(completeRace(DEFAULT_PROGRESS, 'l1'), 'l2', false);
    expect(p).toEqual({ unlockedLevelIds: ['l1'], completedRaces: 1 });
  });

  it('l1 cannot be locked', () => {
    const p: Progress = { unlockedLevelIds: ['l1', 'l2'], completedRaces: 5 };
    expect(setUnlocked(p, 'l1', false)).toEqual({
      unlockedLevelIds: ['l1', 'l2'],
      completedRaces: 5,
    });
  });

  it('unlocking an already unlocked level does not duplicate it', () => {
    const p: Progress = { unlockedLevelIds: ['l1', 'l2'], completedRaces: 0 };
    expect(setUnlocked(p, 'l2', true).unlockedLevelIds).toEqual(['l1', 'l2']);
    expect(setUnlocked(p, 'l1', true).unlockedLevelIds).toEqual(['l1', 'l2']);
  });

  it('keeps ids in level order', () => {
    const p = setUnlocked(setUnlocked(DEFAULT_PROGRESS, 'l4', true), 'l2', true);
    expect(p.unlockedLevelIds).toEqual(['l1', 'l2', 'l4']);
  });

  it('does not change completedRaces and does not mutate the input', () => {
    const p: Progress = { unlockedLevelIds: ['l1', 'l3'], completedRaces: 2 };
    expect(setUnlocked(p, 'l3', false).completedRaces).toBe(2);
    expect(p).toEqual({ unlockedLevelIds: ['l1', 'l3'], completedRaces: 2 });
  });
});

describe('isPlayable', () => {
  it('is false for a locked level, even with words', () => {
    expect(isPlayable(DEFAULT_PROGRESS, 'l2', 6)).toBe(false);
  });

  it('is false for an unlocked level with 0 words', () => {
    expect(isPlayable(DEFAULT_PROGRESS, 'l1', 0)).toBe(false);
  });

  it('is true for an unlocked level with at least 1 word', () => {
    expect(isPlayable(DEFAULT_PROGRESS, 'l1', 1)).toBe(true);
    expect(isPlayable(DEFAULT_PROGRESS, 'l1', 6)).toBe(true);
    expect(isPlayable(setUnlocked(DEFAULT_PROGRESS, 'l3', true), 'l3', 8)).toBe(true);
  });

  it('is false for a level that was locked again', () => {
    const p = setUnlocked(setUnlocked(DEFAULT_PROGRESS, 'l3', true), 'l3', false);
    expect(isPlayable(p, 'l3', 8)).toBe(false);
  });
});
