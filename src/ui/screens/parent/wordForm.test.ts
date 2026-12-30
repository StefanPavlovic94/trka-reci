import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NEW_WORD_EMOJI,
  EMOJI_PALETTE,
  MAX_WORD_TEXT_LENGTH,
  formatPassPhrases,
  isSingleEmoji,
  nextOrder,
  parsePassPhrases,
  validateText,
} from './wordForm';

describe('validateText', () => {
  it('requires a non-blank text', () => {
    expect(validateText('')).toBe('empty');
    expect(validateText('   ')).toBe('empty');
    expect(validateText('kamion')).toBeNull();
    expect(validateText('  kamion  ')).toBeNull();
  });

  it('allows at most 40 characters after trimming', () => {
    expect(MAX_WORD_TEXT_LENGTH).toBe(40);
    expect(validateText('a'.repeat(40))).toBeNull();
    expect(validateText(`  ${'a'.repeat(40)}  `)).toBeNull();
    expect(validateText('a'.repeat(41))).toBe('tooLong');
    expect(validateText('č'.repeat(40))).toBeNull();
  });
});

describe('parsePassPhrases', () => {
  it("' au , , ato ' → ['au', 'ato']", () => {
    expect(parsePassPhrases(' au , , ato ')).toEqual(['au', 'ato']);
  });

  it('splits on commas, trims and drops empty items', () => {
    expect(parsePassPhrases('kamio, amion')).toEqual(['kamio', 'amion']);
    expect(parsePassPhrases('')).toEqual([]);
    expect(parsePassPhrases(' , ,, ')).toEqual([]);
    expect(parsePassPhrases('ato ide,auto de,')).toEqual(['ato ide', 'auto de']);
  });

  it('formatPassPhrases is the editable form of a stored list', () => {
    expect(formatPassPhrases(['au', 'ato', 'aut'])).toBe('au, ato, aut');
    expect(formatPassPhrases([])).toBe('');
    expect(parsePassPhrases(formatPassPhrases(['ato ide', 'auto']))).toEqual(['ato ide', 'auto']);
  });
});

describe('isSingleEmoji', () => {
  it.each(['🚚', ' 🚚 ', '🏎️', '👩‍👩‍👧', '🇷🇸', '👍🏽', '⭐', '1️⃣'])('accepts %s', (value) => {
    expect(isSingleEmoji(value)).toBe(true);
  });

  it.each(['', '  ', 'a', 'ab', '7', '🚗💨', '🚚a', 'č'])('rejects %j', (value) => {
    expect(isSingleEmoji(value)).toBe(false);
  });

  it('every palette emoji and the default are single emoji', () => {
    expect(EMOJI_PALETTE.length).toBeGreaterThanOrEqual(12);
    for (const e of EMOJI_PALETTE) expect(isSingleEmoji(e)).toBe(true);
    expect(new Set(EMOJI_PALETTE).size).toBe(EMOJI_PALETTE.length);
    expect(EMOJI_PALETTE).toContain('🚚');
    expect(isSingleEmoji(DEFAULT_NEW_WORD_EMOJI)).toBe(true);
  });
});

describe('nextOrder', () => {
  it('is after the last word (0 for an empty level)', () => {
    expect(nextOrder([])).toBe(0);
    expect(nextOrder([{ order: 0 }, { order: 1 }, { order: 2 }])).toBe(3);
    expect(nextOrder([{ order: 4 }, { order: 1 }])).toBe(5);
  });
});
