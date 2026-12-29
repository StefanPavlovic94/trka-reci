import { describe, expect, it } from 'vitest';
import type { Word, WordStats } from '../model';
import { mulberry32 } from './rng';
import { pickRaceWords, RACE_LENGTH, type WordTotals } from './wordPicker';

function makeWords(n: number): Word[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `w${i}`,
    levelId: 'l2',
    text: `rec${i}`,
    passPhrases: [],
    order: i,
    image: { kind: 'emoji', emoji: '🚗' },
  }));
}

function stats(wordId: string, recognized: number, confirmed = 0): WordStats {
  return { wordId, shown: recognized + confirmed, recognized, confirmed, lastSuccessAt: null };
}

function totalsOf(...entries: WordStats[]): WordTotals {
  return new Map(entries.map((s) => [s.wordId, s]));
}

const NONE: WordTotals = new Map();
const SEEDS = Array.from({ length: 1000 }, (_, i) => i + 1);

describe('pickRaceWords', () => {
  it('returns [] for 0 words', () => {
    expect(pickRaceWords([], NONE, mulberry32(1))).toEqual([]);
  });

  it('returns the single word 5 times for 1 word', () => {
    const [w] = makeWords(1);
    const picked = pickRaceWords([w as Word], NONE, mulberry32(1));
    expect(picked).toHaveLength(RACE_LENGTH);
    expect(picked.every((p) => p === w)).toBe(true);
  });

  it('with ≥ 5 words returns 5 distinct words from the input', () => {
    for (const n of [5, 6, 10, 25]) {
      const words = makeWords(n);
      for (const seed of SEEDS.slice(0, 200)) {
        const picked = pickRaceWords(words, NONE, mulberry32(seed));
        expect(picked).toHaveLength(5);
        expect(new Set(picked.map((w) => w.id)).size).toBe(5);
        for (const p of picked) expect(words).toContain(p);
      }
    }
  });

  it('with 6 words never picks the one with 10 successes', () => {
    const words = makeWords(6);
    const totals = totalsOf(stats('w3', 6, 4), stats('w0', 1), stats('w5', 0, 2));
    for (const seed of SEEDS) {
      const ids = pickRaceWords(words, totals, mulberry32(seed)).map((w) => w.id);
      expect(ids).toHaveLength(5);
      expect(ids).not.toContain('w3');
    }
  });

  it('always includes the words with the fewest successes (recognized + confirmed)', () => {
    const words = makeWords(8);
    // Successes: w0..w2 = 0 (no stats), w3 = 1, w4 = 2 (confirmed), w5 = 3, w6 = 5, w7 = 9.
    const totals = totalsOf(
      stats('w3', 1),
      stats('w4', 0, 2),
      stats('w5', 2, 1),
      stats('w6', 5),
      stats('w7', 4, 5),
    );
    for (const seed of SEEDS.slice(0, 200)) {
      const ids = pickRaceWords(words, totals, mulberry32(seed)).map((w) => w.id);
      expect([...ids].sort()).toEqual(['w0', 'w1', 'w2', 'w3', 'w4']);
    }
  });

  it('breaks ties randomly and shuffles the order', () => {
    const words = makeWords(10);
    const chosen = new Set<string>();
    const firsts = new Set<string>();
    for (const seed of SEEDS.slice(0, 200)) {
      const picked = pickRaceWords(words, NONE, mulberry32(seed));
      picked.forEach((w) => chosen.add(w.id));
      firsts.add((picked[0] as Word).id);
    }
    expect(chosen.size).toBe(10);
    expect(firsts.size).toBeGreaterThan(5);
  });

  it.each([2, 3, 4])(
    'with %i words returns 5 words, all words used, never the same twice in a row (1000 seeds)',
    (n) => {
      const words = makeWords(n);
      for (const seed of SEEDS) {
        const picked = pickRaceWords(words, NONE, mulberry32(seed));
        expect(picked).toHaveLength(5);
        for (const w of words) expect(picked).toContain(w);
        for (let i = 1; i < picked.length; i++) {
          expect(picked[i]).not.toBe(picked[i - 1]);
        }
      }
    },
  );

  it('with 2–4 words repeats the words with the fewest successes first', () => {
    const words = makeWords(3);
    // w0 has most successes, so the top-up (2 extra slots) uses w1 and w2.
    const totals = totalsOf(stats('w0', 7), stats('w1', 1), stats('w2', 2));
    for (const seed of SEEDS.slice(0, 200)) {
      const ids = pickRaceWords(words, totals, mulberry32(seed)).map((w) => w.id);
      expect(ids.filter((id) => id === 'w0')).toHaveLength(1);
      expect(ids.filter((id) => id === 'w1')).toHaveLength(2);
      expect(ids.filter((id) => id === 'w2')).toHaveLength(2);
    }
  });

  it('with 2–4 words produces varied arrangements', () => {
    const words = makeWords(4);
    const seen = new Set<string>();
    for (const seed of SEEDS.slice(0, 200)) {
      seen.add(
        pickRaceWords(words, NONE, mulberry32(seed))
          .map((w) => w.id)
          .join(','),
      );
    }
    expect(seen.size).toBeGreaterThan(10);
  });

  it('is deterministic: the same seed gives the same result', () => {
    for (const n of [0, 1, 2, 3, 4, 5, 6, 12]) {
      const words = makeWords(n);
      const totals = totalsOf(stats('w1', 2), stats('w2', 1));
      for (const seed of SEEDS.slice(0, 100)) {
        const a = pickRaceWords(words, totals, mulberry32(seed)).map((w) => w.id);
        const b = pickRaceWords(words, totals, mulberry32(seed)).map((w) => w.id);
        expect(a).toEqual(b);
      }
    }
  });

  it('does not mutate the input words array', () => {
    const words = makeWords(6);
    const copy = [...words];
    pickRaceWords(words, NONE, mulberry32(3));
    pickRaceWords(words.slice(0, 3), NONE, mulberry32(3));
    expect(words).toEqual(copy);
  });
});
