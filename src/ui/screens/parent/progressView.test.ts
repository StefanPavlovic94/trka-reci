import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../../core/content/defaultContent';
import type { LevelId, Word, WordStats } from '../../../core/model';
import { NO_DATE, buildProgressGroups, formatSuccessDate } from './progressView';

const word = (id: string, levelId: LevelId, text: string, order: number): Word => ({
  id,
  levelId,
  text,
  passPhrases: [],
  order,
  image: { kind: 'emoji', emoji: '⭐' },
});

describe('formatSuccessDate', () => {
  it('formats the local day as dd.mm.yyyy.', () => {
    expect(formatSuccessDate(new Date(2026, 11, 30, 18, 5).toISOString())).toBe('30.12.2026.');
    expect(formatSuccessDate(new Date(2027, 0, 2, 0, 1).toISOString())).toBe('02.01.2027.');
  });

  it('shows "—" without a success or for an invalid timestamp', () => {
    expect(NO_DATE).toBe('—');
    expect(formatSuccessDate(null)).toBe('—');
    expect(formatSuccessDate('not a date')).toBe('—');
  });
});

describe('buildProgressGroups', () => {
  const words = new Map<LevelId, Word[]>([
    ['l1', [word('a', 'l1', 'aaa', 0), word('b', 'l1', 'bi-bip', 1)]],
    ['l2', []],
    ['l3', [word('c', 'l3', 'mama', 0)]],
  ]);

  it('groups words by level in order; words without statistics get zeros and no date', () => {
    const stats: WordStats[] = [
      {
        wordId: 'b',
        shown: 3,
        recognized: 1,
        confirmed: 2,
        lastSuccessAt: '2026-12-30T10:00:00.000Z',
      },
    ];
    const groups = buildProgressGroups(LEVELS, words, stats);
    expect(groups.map((g) => g.level.id)).toEqual(['l1', 'l3']);
    expect(groups[0].rows).toEqual([
      { wordId: 'a', text: 'aaa', shown: 0, recognized: 0, confirmed: 0, lastSuccessAt: null },
      {
        wordId: 'b',
        text: 'bi-bip',
        shown: 3,
        recognized: 1,
        confirmed: 2,
        lastSuccessAt: '2026-12-30T10:00:00.000Z',
      },
    ]);
    expect(groups[1].rows.map((r) => r.wordId)).toEqual(['c']);
  });

  it('ignores statistics of words that do not exist', () => {
    const stats: WordStats[] = [
      { wordId: 'gone', shown: 9, recognized: 9, confirmed: 9, lastSuccessAt: null },
    ];
    const rows = buildProgressGroups(LEVELS, words, stats).flatMap((g) => g.rows);
    expect(rows.map((r) => r.wordId)).toEqual(['a', 'b', 'c']);
    expect(rows.every((r) => r.shown === 0)).toBe(true);
  });
});
