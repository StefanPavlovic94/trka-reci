// Pure helpers of the word editor form (T-024, architecture §10): text validation, the
// "dovoljno za prolaz" list, the emoji picker and the order of a new word.
import type { Word } from '../../../core/model';

/** Longest word text the parent can enter. */
export const MAX_WORD_TEXT_LENGTH = 40;

/** Small palette of common emoji for words a child practises (vehicles, animals, food, home…). */
export const EMOJI_PALETTE: readonly string[] = Object.freeze([
  '🚗',
  '🚚',
  '🚌',
  '🚓',
  '🚂',
  '✈️',
  '🐶',
  '🐱',
  '🐮',
  '🐟',
  '🍎',
  '🍌',
  '💧',
  '⚽',
  '🎈',
  '🏠',
  '👶',
  '👩',
  '👨',
  '⭐',
]);

/** Picture of a new word until the parent picks another one. */
export const DEFAULT_NEW_WORD_EMOJI = '⭐';

export type TextError = 'empty' | 'tooLong';

/** Validation of the word text (it is stored trimmed): required, at most 40 characters. */
export function validateText(text: string): TextError | null {
  const trimmed = text.trim();
  if (trimmed === '') return 'empty';
  if (trimmed.length > MAX_WORD_TEXT_LENGTH) return 'tooLong';
  return null;
}

/** "kamio, amion" → ['kamio', 'amion']: comma separated, trimmed, empty items dropped. */
export function parsePassPhrases(input: string): string[] {
  return input
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');
}

/** Editable form of a stored list (inverse of `parsePassPhrases` for lists without commas). */
export function formatPassPhrases(phrases: readonly string[]): string {
  return phrases.join(', ');
}

const PICTOGRAPHIC = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;

/**
 * True when `value` (trimmed) is exactly one emoji: a single grapheme (so 👩‍👩‍👧, 🇷🇸 and 🏎️ count as
 * one) that is pictographic. Letters, digits and two emoji (🚗💨) are rejected.
 */
export function isSingleEmoji(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return false;
  const graphemes = [
    ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(trimmed),
  ];
  return graphemes.length === 1 && PICTOGRAPHIC.test(trimmed);
}

/** `order` of a word added at the end of a level with `words` (0 for an empty level). */
export function nextOrder(words: readonly Pick<Word, 'order'>[]): number {
  return words.reduce((max, w) => Math.max(max, w.order + 1), 0);
}
