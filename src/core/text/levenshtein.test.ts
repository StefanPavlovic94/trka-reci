import { describe, expect, it } from 'vitest';
import { levenshtein, similarity } from './levenshtein';

describe('levenshtein', () => {
  it.each([
    ['auto', 'ato', 1],
    ['', 'abc', 3],
    ['abc', '', 3],
    ['', '', 0],
    ['maca', 'maka', 1],
    ['kitten', 'sitting', 3],
    ['flaw', 'lawn', 2],
    ['auto', 'auto', 0],
    ['abc', 'cba', 2],
    ['brm', 'brrrm', 2],
    ['kuća', 'kuca', 1],
  ])('levenshtein(%j, %j) === %d', (a, b, expected) => {
    expect(levenshtein(a, b)).toBe(expected);
    expect(levenshtein(b, a)).toBe(expected);
  });
});

describe('similarity', () => {
  it.each([
    ['maca', 'maka', 0.75],
    ['', '', 1],
    ['auto', 'auto', 1],
    ['', 'abc', 0],
    ['auto', 'ato', 0.75],
    ['abcd', 'wxyz', 0],
    ['kitten', 'sitting', 1 - 3 / 7],
  ])('similarity(%j, %j) ≈ %d', (a, b, expected) => {
    expect(similarity(a, b)).toBeCloseTo(expected, 10);
    expect(similarity(b, a)).toBeCloseTo(expected, 10);
  });

  it('is exactly 0.75 for maca/maka', () => {
    expect(similarity('maca', 'maka')).toBe(0.75);
  });
});
