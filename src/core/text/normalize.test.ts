import { describe, expect, it } from 'vitest';
import { collapseRepeats, compact, normalize, stretchForTts } from './normalize';

describe('normalize', () => {
  it.each([
    // Cyrillic → Latin (Chrome sr-RS often returns Cyrillic)
    ['Ауто иде!', 'auto ide'],
    ['Кућа', 'kuca'],
    ['Ђак', 'djak'],
    ['ђак', 'djak'],
    ['Љуља њива џак', 'ljulja njiva dzak'],
    ['ЖАБА ЧАША ШУМА ЋУП ЦВЕТ', 'zaba casa suma cup cvet'],
    ['абвгдђежзијклљмнњопрстћуфхцчџш', 'abvgddjezzijklljmnnjoprstcufhccdzs'],
    // Latin diacritics, case, punctuation
    ['Kuća, ČAŠA; žaba.', 'kuca casa zaba'],
    ['Đak', 'djak'],
    ['đurđevak', 'djurdjevak'],
    ['bi-bip', 'bi bip'],
    ['tu–tu—tu', 'tu tu tu'],
    ['Brrrm?!', 'brrrm'],
    ['"Auto" (crveni)', 'auto crveni'],
    // whitespace
    ['  auto    ide  ', 'auto ide'],
    ['auto\t\nide', 'auto ide'],
    ['a - b', 'a b'],
    // digits kept, other characters dropped
    ['Auto 2', 'auto 2'],
    ['🚗 auto', 'auto'],
    ['', ''],
    ['!!!', ''],
    // non-Serbian Cyrillic letters are dropped
    ['ы auto', 'auto'],
    // mixed scripts
    ['Kiki иде', 'kiki ide'],
  ])('normalize(%j) === %j', (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it('is idempotent', () => {
    for (const s of ['Ауто иде!', 'Kuća, ČAŠA; žaba.', 'bi-bip', 'Ђак']) {
      expect(normalize(normalize(s))).toBe(normalize(s));
    }
  });
});

describe('collapseRepeats', () => {
  it.each([
    ['brrrrm', 'brm'],
    ['biiip', 'bip'],
    ['uuu', 'u'],
    ['aa', 'a'],
    ['auto', 'auto'],
    ['brrm brrm', 'brm brm'],
    ['', ''],
  ])('collapseRepeats(%j) === %j', (input, expected) => {
    expect(collapseRepeats(input)).toBe(expected);
  });
});

describe('compact', () => {
  it.each([
    ['tu tu', 'tutu'],
    ['bi bip', 'bibip'],
    [' a  b c ', 'abc'],
    ['auto', 'auto'],
    ['', ''],
  ])('compact(%j) === %j', (input, expected) => {
    expect(compact(input)).toBe(expected);
  });
});

describe('stretchForTts', () => {
  it.each([
    // repeated r/m → run of 5
    ['brrrm', 'brrrrrm'],
    ['brrm', 'brrrrrm'],
    ['brrrrrrrm', 'brrrrrm'],
    ['mmm', 'mmmmm'],
    ['Brrrm', 'Brrrrrm'],
    ['хмм', 'хммммм'],
    ['бррм', 'брррррм'],
    // repetition of other letters: kept as is, no vowel stretching
    ['biiip', 'biiip'],
    ['tutt', 'tutt'],
    // no repetition → last vowel tripled
    ['bum', 'buuum'],
    ['ide', 'ideee'],
    ['auto', 'autooo'],
    ['Kiki', 'Kikiii'],
    ['MAMA', 'MAMAAA'],
    ['бум', 'бууум'],
    // several words, separators preserved
    ['bi-bip', 'biii-biiip'],
    ['tu tu', 'tuuu tuuu'],
    ['auto ide!', 'autooo ideee!'],
    // nothing to stretch
    ['brm', 'brm'],
    ['', ''],
    ['123', '123'],
  ])('stretchForTts(%j) === %j', (input, expected) => {
    expect(stretchForTts(input)).toBe(expected);
  });
});
