import { describe, expect, it } from 'vitest';
import { mulberry32, randomInt, shuffle } from './rng';

describe('mulberry32', () => {
  it('produces the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(Array.from({ length: 5 }, () => a())).not.toEqual(Array.from({ length: 5 }, () => b()));
  });

  it('returns numbers in [0, 1)', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 10_000; i++) {
      const x = rng();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('randomInt', () => {
  it('stays within [0, n) even for an rng returning 1', () => {
    expect(randomInt(() => 1, 3)).toBe(2);
    expect(randomInt(() => 0, 3)).toBe(0);
    const rng = mulberry32(3);
    for (let i = 0; i < 1000; i++) {
      const v = randomInt(rng, 4);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(4);
    }
  });
});

describe('shuffle', () => {
  it('returns a permutation without mutating the input', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const out = shuffle(input, mulberry32(9));
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...out].sort()).toEqual(input);
  });

  it('is deterministic for the same seed', () => {
    expect(shuffle([1, 2, 3, 4, 5], mulberry32(5))).toEqual(
      shuffle([1, 2, 3, 4, 5], mulberry32(5)),
    );
  });
});
