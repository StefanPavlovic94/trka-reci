/**
 * Text normalization used by word matching (architecture §7.1, ADR-0009).
 * Pure functions: no DOM, no globals.
 */

/** Serbian Cyrillic → Latin without diacritics (lowercase; uppercase is lowercased first). */
const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'dj',
  е: 'e',
  ж: 'z',
  з: 'z',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'c',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'c',
  џ: 'dz',
  ш: 's',
};

const CYRILLIC_RE = /[\u0400-\u04FF]/gu;
const COMBINING_MARKS_RE = /[\u0300-\u036f]/g;
const NOT_ALLOWED_RE = /[^a-z0-9]+/g;

/**
 * Normalizes recognized/target text for comparison:
 * Cyrillic → Latin, lowercase, `đ` → `dj`, diacritics removed, hyphens and punctuation → space,
 * only `[a-z0-9 ]` kept, whitespace collapsed and trimmed.
 */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(CYRILLIC_RE, (ch) => CYRILLIC_TO_LATIN[ch] ?? ch)
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(COMBINING_MARKS_RE, '')
    .replace(NOT_ALLOWED_RE, ' ')
    .trim();
}

/** Collapses each run of identical consecutive characters into one ("brrrrm" → "brm"). */
export function collapseRepeats(s: string): string {
  return s.replace(/(.)\1+/gu, '$1');
}

/** Removes all whitespace ("tu tu" → "tutu"). */
export function compact(s: string): string {
  return s.replace(/\s+/g, '');
}

/** Letters whose repeated run is stretched by {@link stretchForTts}. */
const STRETCH_CONSONANTS_RE = /([rmрм])\1+/giu;
/** Any run of two or more identical letters. */
const ANY_REPEAT_RE = /(\p{L})\1/u;
/** Vowels (Latin and Serbian Cyrillic, both cases). */
const VOWEL_RE = /[aeiouаеиоу]/iu;
/** Number of characters a stretched r/m run gets. */
const STRETCHED_RUN = 5;
/** How many times the last vowel is written in a word without repetition. */
const VOWEL_TIMES = 3;

function stretchWord(word: string): string {
  if (ANY_REPEAT_RE.test(word)) {
    return word.replace(STRETCH_CONSONANTS_RE, (_run, ch: string) => ch.repeat(STRETCHED_RUN));
  }
  const chars = Array.from(word);
  for (let i = chars.length - 1; i >= 0; i--) {
    const ch = chars[i];
    if (VOWEL_RE.test(ch)) {
      chars[i] = ch.repeat(VOWEL_TIMES);
      return chars.join('');
    }
  }
  return word;
}

/**
 * Stretches a word for speech synthesis on levels 1–2 (architecture §6, PRD §4 levels):
 * - a word with repeated letters: every run of `r`/`m` becomes exactly 5 letters ("brrrm" → "brrrrrm"),
 *   other runs are kept as they are;
 * - a word without repeated letters: its last vowel is tripled ("bum" → "buuum", "ide" → "ideee");
 *   a word without vowels is unchanged.
 * Words are letter sequences; spaces, hyphens and punctuation are preserved.
 */
export function stretchForTts(text: string): string {
  return text.replace(/\p{L}+/gu, stretchWord);
}
