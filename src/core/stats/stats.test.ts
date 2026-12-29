import { describe, expect, it } from 'vitest';
import type { StatBucket } from '../model';
import { aggregate, applyStat, localDate, totalsByWord } from './stats';

function bucket(partial: Partial<StatBucket> & Pick<StatBucket, 'wordId' | 'date'>): StatBucket {
  return { shown: 0, recognized: 0, confirmed: 0, lastSuccessAt: null, ...partial };
}

describe('localDate', () => {
  it('formats the local calendar day as YYYY-MM-DD', () => {
    expect(localDate(new Date(2026, 0, 5, 12, 0).getTime())).toBe('2026-01-05');
    expect(localDate(new Date(2026, 11, 31, 9, 30).getTime())).toBe('2026-12-31');
  });

  it('uses local time at day boundaries', () => {
    expect(localDate(new Date(2026, 2, 7, 0, 0, 0, 0).getTime())).toBe('2026-03-07');
    expect(localDate(new Date(2026, 2, 7, 23, 59, 59, 999).getTime())).toBe('2026-03-07');
  });
});

describe('applyStat', () => {
  const at = '2026-12-29T10:00:00.000Z';

  it("'shown' creates a bucket and increments only shown", () => {
    const b = applyStat(undefined, 'w1', '2026-12-29', 'shown', at);
    expect(b).toEqual({
      wordId: 'w1',
      date: '2026-12-29',
      shown: 1,
      recognized: 0,
      confirmed: 0,
      lastSuccessAt: null,
    });
    const b2 = applyStat(b, 'w1', '2026-12-29', 'shown', at);
    expect(b2).toMatchObject({ shown: 2, recognized: 0, confirmed: 0, lastSuccessAt: null });
  });

  it("'shown' does not touch an existing lastSuccessAt", () => {
    const prev = bucket({ wordId: 'w1', date: 'd', recognized: 1, lastSuccessAt: at });
    expect(applyStat(prev, 'w1', 'd', 'shown', '2027-01-01T00:00:00.000Z')).toEqual({
      ...prev,
      shown: 1,
    });
  });

  it("'recognized' increments recognized and sets lastSuccessAt", () => {
    const b = applyStat(bucket({ wordId: 'w1', date: 'd', shown: 1 }), 'w1', 'd', 'recognized', at);
    expect(b).toMatchObject({ shown: 1, recognized: 1, confirmed: 0, lastSuccessAt: at });
  });

  it("'confirmed' increments confirmed and sets lastSuccessAt", () => {
    const b = applyStat(bucket({ wordId: 'w1', date: 'd', shown: 1 }), 'w1', 'd', 'confirmed', at);
    expect(b).toMatchObject({ shown: 1, recognized: 0, confirmed: 1, lastSuccessAt: at });
  });

  it('keeps the newer lastSuccessAt', () => {
    const later = '2026-12-29T11:00:00.000Z';
    const b1 = applyStat(undefined, 'w1', 'd', 'recognized', later);
    expect(applyStat(b1, 'w1', 'd', 'confirmed', at).lastSuccessAt).toBe(later);
    expect(applyStat(b1, 'w1', 'd', 'confirmed', '2026-12-29T12:00:00.000Z').lastSuccessAt).toBe(
      '2026-12-29T12:00:00.000Z',
    );
  });

  it('does not mutate the input bucket', () => {
    const prev = bucket({ wordId: 'w1', date: 'd', shown: 3 });
    const snapshot = { ...prev };
    applyStat(prev, 'w1', 'd', 'recognized', at);
    expect(prev).toEqual(snapshot);
  });
});

describe('aggregate', () => {
  const buckets: StatBucket[] = [
    bucket({
      wordId: 'a',
      date: '2026-12-27',
      shown: 4,
      recognized: 2,
      confirmed: 1,
      lastSuccessAt: '2026-12-27T08:00:00.000Z',
    }),
    bucket({
      wordId: 'b',
      date: '2026-12-27',
      shown: 2,
      confirmed: 2,
      lastSuccessAt: '2026-12-27T09:00:00.000Z',
    }),
    bucket({
      wordId: 'a',
      date: '2026-12-29',
      shown: 3,
      recognized: 1,
      lastSuccessAt: '2026-12-29T07:00:00.000Z',
    }),
    bucket({ wordId: 'c', date: '2026-12-29', shown: 1 }),
    bucket({ wordId: 'b', date: '2026-12-28', shown: 1, lastSuccessAt: null }),
  ];

  it("'today' contains only buckets of today's date", () => {
    const { today } = aggregate(buckets, '2026-12-29');
    expect(today).toEqual([
      {
        wordId: 'a',
        shown: 3,
        recognized: 1,
        confirmed: 0,
        lastSuccessAt: '2026-12-29T07:00:00.000Z',
      },
      { wordId: 'c', shown: 1, recognized: 0, confirmed: 0, lastSuccessAt: null },
    ]);
  });

  it("'total' sums all days per word with the newest lastSuccessAt", () => {
    const { total } = aggregate(buckets, '2026-12-29');
    expect(total).toEqual([
      {
        wordId: 'a',
        shown: 7,
        recognized: 3,
        confirmed: 1,
        lastSuccessAt: '2026-12-29T07:00:00.000Z',
      },
      {
        wordId: 'b',
        shown: 3,
        recognized: 0,
        confirmed: 2,
        lastSuccessAt: '2026-12-27T09:00:00.000Z',
      },
      { wordId: 'c', shown: 1, recognized: 0, confirmed: 0, lastSuccessAt: null },
    ]);
  });

  it('newest lastSuccessAt wins regardless of bucket order', () => {
    const reversed = [...buckets].reverse();
    const a = aggregate(reversed, '2026-12-29').total.find((s) => s.wordId === 'a');
    expect(a?.lastSuccessAt).toBe('2026-12-29T07:00:00.000Z');
  });

  it('returns empty lists for no buckets and for a day without activity', () => {
    expect(aggregate([], '2026-12-29')).toEqual({ today: [], total: [] });
    expect(aggregate(buckets, '2027-01-01').today).toEqual([]);
  });

  it('does not mutate the input buckets', () => {
    const copy = structuredClone(buckets);
    aggregate(buckets, '2026-12-29');
    totalsByWord(buckets);
    expect(buckets).toEqual(copy);
  });
});

describe('totalsByWord', () => {
  it('maps word id to totals over all days', () => {
    const totals = totalsByWord([
      bucket({
        wordId: 'a',
        date: 'd1',
        shown: 2,
        recognized: 1,
        lastSuccessAt: '2026-01-01T00:00:00.000Z',
      }),
      bucket({
        wordId: 'a',
        date: 'd2',
        shown: 1,
        confirmed: 1,
        lastSuccessAt: '2026-01-02T00:00:00.000Z',
      }),
      bucket({ wordId: 'b', date: 'd1', shown: 1 }),
    ]);
    expect(totals.size).toBe(2);
    expect(totals.get('a')).toEqual({
      wordId: 'a',
      shown: 3,
      recognized: 1,
      confirmed: 1,
      lastSuccessAt: '2026-01-02T00:00:00.000Z',
    });
    expect(totals.get('b')).toMatchObject({ recognized: 0, confirmed: 0 });
    expect(totals.get('missing')).toBeUndefined();
  });

  it('compares non-ISO lastSuccessAt strings lexicographically as a fallback', () => {
    const totals = totalsByWord([
      bucket({ wordId: 'a', date: 'd1', lastSuccessAt: 'x-2' }),
      bucket({ wordId: 'a', date: 'd2', lastSuccessAt: 'x-1' }),
    ]);
    expect(totals.get('a')?.lastSuccessAt).toBe('x-2');
  });
});
