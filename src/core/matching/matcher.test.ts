import { describe, expect, it } from 'vitest';
import type { Sensitivity } from '../model';
import { levenshtein, similarity } from '../text/levenshtein';
import {
  buildCandidates,
  buildTargets,
  evaluatePair,
  matchWord,
  passesRule,
  r3MaxDistance,
  r4Threshold,
  THRESHOLDS,
  type MatchInput,
  type MatchRule,
} from './matcher';

const ALL: readonly Sensitivity[] = ['strict', 'medium', 'tolerant'];

function words(
  alternatives: string[],
  text: string,
  sensitivity: Sensitivity,
  passPhrases: string[] = [],
): ReturnType<typeof matchWord> {
  const input: MatchInput = {
    alternatives,
    word: { text, passPhrases },
    sensitivity,
    matchMode: 'words',
  };
  return matchWord(input);
}

function sounds(
  alternatives: string[],
  text: string,
  passPhrases: string[] = [],
  sensitivity: Sensitivity = 'medium',
): ReturnType<typeof matchWord> {
  return matchWord({ alternatives, word: { text, passPhrases }, sensitivity, matchMode: 'sounds' });
}

/** Expected rule (or null = no match) per sensitivity: [strict, medium, tolerant]. */
type Row = [
  label: string,
  candidate: string,
  target: string,
  expected: [MatchRule | null, MatchRule | null, MatchRule | null],
];

function runTable(rows: Row[]): void {
  describe.each(rows)('%s: %j vs %j', (_label, candidate, target, expected) => {
    it.each(ALL.map((s, i) => [s, expected[i]] as const))('%s → %s', (sensitivity, rule) => {
      const res = words([candidate], target, sensitivity);
      if (rule === null) {
        expect(res).toEqual({ matched: false });
      } else {
        expect(res).toEqual({ matched: true, candidate, target, rule });
      }
    });
  });
}

/** Letters used to build long targets; repeating 'abcdefghij' with 'z' substitutions keeps lev exact. */
function longTarget(length: number): string {
  return Array.from({ length }, (_, i) => 'abcdefghij'[i % 10]).join('');
}
/** `target` with the first `edits` letters replaced by 'z' (so the first two letters differ for edits ≥ 1). */
function substituted(target: string, edits: number): string {
  return 'z'.repeat(edits) + target.slice(edits);
}

describe('R1 — exact match or candidate contains the target', () => {
  it.each(ALL)("'auto' passes for alternative 'evo auto ide' on %s", (sensitivity) => {
    const res = words(['evo auto ide'], 'auto', sensitivity);
    expect(res.matched).toBe(true);
    expect(res.rule).toBe('R1');
    expect(res.target).toBe('auto');
    expect(res.candidate).toBe('evo auto ide');
  });

  runTable([
    ['exact', 'auto', 'auto', ['R1', 'R1', 'R1']],
    ['contains', 'autobus', 'auto', ['R1', 'R1', 'R1']],
  ]);
});

describe('R2 — same first two letters and length ≥ k·L (L ≥ 3)', () => {
  it("'aut' passes for 'auto' on medium (3 ≥ 0.6·4) and strict (3 ≥ 0.75·4)", () => {
    for (const s of ['strict', 'medium'] as const) {
      expect(words(['aut'], 'auto', s)).toEqual({
        matched: true,
        candidate: 'aut',
        target: 'auto',
        rule: 'R2',
      });
    }
  });

  it("'au' passes for 'auto' only on tolerant by R2, but always as the pass phrase 'au'", () => {
    expect(words(['au'], 'auto', 'strict').matched).toBe(false);
    expect(words(['au'], 'auto', 'medium').matched).toBe(false);
    expect(words(['au'], 'auto', 'tolerant')).toMatchObject({ matched: true, rule: 'R2' });
    for (const s of ALL) {
      expect(words(['au'], 'auto', s, ['au'])).toEqual({
        matched: true,
        candidate: 'au',
        target: 'au',
        rule: 'R1',
      });
    }
  });

  runTable([
    // strict k=0.75: L=4 → 3 exactly on the threshold, 2 just below
    ['strict on threshold', 'aut', 'auto', ['R2', 'R2', 'R2']],
    ['strict just below / tolerant on threshold', 'au', 'auto', [null, null, 'R2']],
    // medium k=0.6: L=5 → 3 exactly on the threshold (0.6·5), strict needs 3.75
    ['medium on threshold', 'lop', 'lopta', [null, 'R2', 'R2']],
    ['medium just below (2 < 3), tolerant below (2 < 2.5)', 'lo', 'lopta', [null, null, null]],
    // tolerant k=0.5: L=6 → 3 exactly on the threshold, medium needs 3.6
    ['tolerant on threshold', 'kam', 'kamion', [null, null, 'R2']],
    ['tolerant just below', 'ka', 'kamion', [null, null, null]],
    // first two letters differ → R2 does not apply even if long enough
    ['different start', 'atuo', 'auto', [null, null, null]],
  ]);
});

describe('R3 — lev ≤ D and sim ≥ m', () => {
  it("'kopta' for 'lopta' (word without pass phrases): medium/tolerant by R3, strict fails", () => {
    expect(levenshtein('kopta', 'lopta')).toBe(1);
    expect(similarity('kopta', 'lopta')).toBeCloseTo(0.8);
    expect(words(['kopta'], 'lopta', 'medium')).toEqual({
      matched: true,
      candidate: 'kopta',
      target: 'lopta',
      rule: 'R3',
    });
    expect(words(['kopta'], 'lopta', 'tolerant')).toMatchObject({ matched: true, rule: 'R3' });
    expect(words(['kopta'], 'lopta', 'strict')).toEqual({ matched: false });
  });

  it('D = 1 for targets up to 5 letters, 2 for longer ones (strict: always 1)', () => {
    expect(r3MaxDistance(5, 'medium')).toBe(1);
    expect(r3MaxDistance(5, 'tolerant')).toBe(1);
    expect(r3MaxDistance(6, 'medium')).toBe(2);
    expect(r3MaxDistance(6, 'tolerant')).toBe(2);
    expect(r3MaxDistance(6, 'strict')).toBe(1);
    expect(r3MaxDistance(20, 'strict')).toBe(1);
  });

  it('a 6+ letter target with lev 2 passes medium/tolerant when sim is high enough, never strict', () => {
    const target = 'helikopter'; // 10 letters
    const candidate = 'gelikoptar'; // lev 2, sim 0.8, first two letters differ
    expect(levenshtein(candidate, target)).toBe(2);
    for (const s of ['medium', 'tolerant'] as const) {
      expect(words([candidate], target, s)).toEqual({
        matched: true,
        candidate,
        target,
        rule: 'R3',
      });
    }
    expect(words([candidate], target, 'strict')).toEqual({ matched: false });
  });

  runTable([
    // L ≤ 5, lev 1
    ['strict above threshold (sim 0.857 ≥ 0.84)', 'zbcdefg', 'abcdefg', ['R3', 'R3', 'R3']],
    ['strict just below (sim 0.833 < 0.84)', 'zbcdef', 'abcdef', [null, 'R3', 'R3']],
    ['medium (sim 0.8 ≥ 0.78)', 'kopta', 'lopta', [null, 'R3', 'R3']],
    ['medium just below (sim 0.75 < 0.78), tolerant passes', 'bata', 'tata', [null, null, 'R3']],
    ['tolerant just below (sim 0.667 < 0.72)', 'bas', 'pas', [null, null, null]],
    // L > 5, lev 2
    ['lev 2, L=10, sim 0.8', 'gelikoptar', 'helikopter', [null, 'R3', 'R3']],
    ['lev 2, L=9, sim 0.778 (medium just below)', 'zzcdefghi', 'abcdefghi', [null, null, 'R3']],
    ['lev 2, L=8, sim 0.75 (tolerant above)', 'zzcdefgh', 'abcdefgh', [null, null, 'R3']],
    ['lev 2, L=7, sim 0.714 (tolerant just below)', 'zzcdefg', 'abcdefg', [null, null, null]],
    // L ≤ 5: lev 2 exceeds D even for tolerant
    ['lev 2 > D=1 for L=5', 'zzpta', 'lopta', [null, null, null]],
  ]);
});

describe('R4 — similarity only (tested in isolation: different first two letters, lev > D)', () => {
  it("a 20 letter target with lev 3 (sim 0.85) passes medium/tolerant by 'R4', not strict", () => {
    const target = longTarget(20);
    const candidate = substituted(target, 3);
    expect(levenshtein(candidate, target)).toBe(3);
    expect(similarity(candidate, target)).toBeCloseTo(0.85);
    for (const s of ['medium', 'tolerant'] as const) {
      expect(words([candidate], target, s)).toEqual({
        matched: true,
        candidate,
        target,
        rule: 'R4',
      });
    }
    expect(words([candidate], target, 'strict')).toEqual({ matched: false });
  });

  // [target length, edits, expected per sensitivity]
  const cases: [number, number, [MatchRule | null, MatchRule | null, MatchRule | null]][] = [
    [50, 7, ['R4', 'R4', 'R4']], // sim 0.86: exactly the strict threshold
    [22, 3, ['R4', 'R4', 'R4']], // sim 0.864
    [21, 3, [null, 'R4', 'R4']], // sim 0.857: just below strict
    [15, 3, [null, 'R4', 'R4']], // sim 0.8: exactly the medium threshold
    [14, 3, [null, null, 'R4']], // sim 0.786: just below medium
    [12, 3, [null, null, 'R4']], // sim 0.75: exactly the tolerant threshold
    [11, 3, [null, null, null]], // sim 0.727: just below tolerant
  ];
  describe.each(cases)('L=%i, lev %i', (length, edits, expected) => {
    const target = longTarget(length);
    const candidate = substituted(target, edits);
    it.each(ALL.map((s, i) => [s, expected[i]] as const))('%s → %s', (sensitivity, rule) => {
      expect(levenshtein(candidate, target)).toBe(edits);
      const res = words([candidate], target, sensitivity);
      expect(res).toEqual(
        rule === null ? { matched: false } : { matched: true, candidate, target, rule },
      );
    });
  });

  it('thresholds for targets of at most 4 letters are 0.9 / 0.85 / 0.8 (R4) and 0.86 / 0.8 / 0.75 (R4′)', () => {
    expect(THRESHOLDS.strict.r4ShortMinSimilarity).toBe(0.9);
    expect(THRESHOLDS.medium.r4ShortMinSimilarity).toBe(0.85);
    expect(THRESHOLDS.tolerant.r4ShortMinSimilarity).toBe(0.8);
    expect(THRESHOLDS.strict.r4LongMinSimilarity).toBe(0.86);
    expect(THRESHOLDS.medium.r4LongMinSimilarity).toBe(0.8);
    expect(THRESHOLDS.tolerant.r4LongMinSimilarity).toBe(0.75);
    expect(r4Threshold(4, 'strict')).toBe(0.9);
    expect(r4Threshold(4, 'medium')).toBe(0.85);
    expect(r4Threshold(4, 'tolerant')).toBe(0.8);
    expect(r4Threshold(5, 'strict')).toBe(0.86);
    expect(r4Threshold(5, 'medium')).toBe(0.8);
    expect(r4Threshold(5, 'tolerant')).toBe(0.75);
  });

  it('R4 on a short target (L ≤ 4) uses the short thresholds', () => {
    expect(passesRule('R4', 'zauto', 'auto', 'tolerant')).toBe(true); // sim 0.8 ≥ 0.8
    expect(passesRule('R4', 'zauto', 'auto', 'medium')).toBe(false); // sim 0.8 < 0.85
    expect(passesRule('R4', 'zuto', 'auto', 'tolerant')).toBe(false); // sim 0.75 < 0.8
    // the same similarity on a 5 letter target uses R4′ (0.8 passes medium)
    expect(passesRule('R4', 'zopta', 'lopta', 'medium')).toBe(true);
  });

  it('evaluatePair returns the first passing rule or null', () => {
    expect(evaluatePair('auto', 'auto', 'strict')).toBe('R1');
    expect(evaluatePair('aut', 'auto', 'strict')).toBe('R2');
    expect(evaluatePair('kopta', 'lopta', 'medium')).toBe('R3');
    const t = longTarget(20);
    expect(evaluatePair(substituted(t, 3), t, 'medium')).toBe('R4');
    expect(evaluatePair('mama', 'lopta', 'tolerant')).toBeNull();
  });
});

describe('candidate length and level 1 (matchMode sounds)', () => {
  it("a 1 letter candidate is dropped: 'a' does not pass for 'aaa'", () => {
    expect(sounds(['a'], 'aaa')).toEqual({ matched: false });
    expect(words(['a'], 'aaa', 'tolerant')).toEqual({ matched: false });
    expect(buildCandidates(['a', 'u i'])).toEqual(['u i']);
  });

  it.each(['aaa', 'aaaa', 'aa'])("'%s' passes for 'aaa' on level 1", (said) => {
    expect(sounds([said], 'aaa')).toMatchObject({ matched: true, rule: 'R1', target: 'aaa' });
  });

  it.each(['brrrrm', 'brm'])("'%s' passes for 'brrrm' on level 1", (said) => {
    expect(sounds([said], 'brrrm')).toEqual({
      matched: true,
      candidate: said,
      target: 'brrrm',
      rule: 'R1',
    });
  });

  it("'biiip' passes for 'bi-bip' with pass phrase 'bip' on level 1", () => {
    expect(sounds(['biiip'], 'bi-bip', ['bip'])).toEqual({
      matched: true,
      candidate: 'biiip',
      target: 'bip',
      rule: 'R1',
    });
  });

  it('level 1 rules are tolerant even when sensitivity is strict', () => {
    // 'au' for 'auto' passes by R2 only on tolerant
    expect(words(['au'], 'auto', 'strict')).toEqual({ matched: false });
    expect(sounds(['au'], 'auto', [], 'strict')).toMatchObject({ matched: true, rule: 'R2' });
    // R3 tolerant-only pair
    expect(words(['bata'], 'tata', 'strict').matched).toBe(false);
    expect(sounds(['bata'], 'tata', [], 'strict')).toMatchObject({ matched: true, rule: 'R3' });
  });

  it("repeats are not collapsed outside level 1: 'brrrrm' vs 'brm' is not R1", () => {
    expect(words(['brrrrm'], 'brm', 'strict')).toMatchObject({ matched: true, rule: 'R2' });
    expect(words(['brrrrm'], 'brm', 'strict').rule).not.toBe('R1');
  });
});

describe('Cyrillic input and compact form', () => {
  it.each(ALL)("Cyrillic 'ауто' passes for 'auto' (%s)", (s) => {
    expect(words(['ауто'], 'auto', s)).toEqual({
      matched: true,
      candidate: 'auto',
      target: 'auto',
      rule: 'R1',
    });
  });

  it.each(ALL)("'bibip' passes for 'bi-bip' through the compact form (%s)", (s) => {
    expect(words(['bibip'], 'bi-bip', s)).toEqual({
      matched: true,
      candidate: 'bibip',
      target: 'bi bip',
      rule: 'R1',
    });
  });

  it("'tu tu' passes for 'tutu' through the compact form", () => {
    expect(words(['tu tu'], 'tutu', 'strict')).toMatchObject({ matched: true, rule: 'R1' });
  });
});

describe('candidates from all alternatives and word pairs', () => {
  it('succeeds when only the 4th alternative contains the word', () => {
    const res = words(['mama ide', 'tata', 'voda', 'evo lopta'], 'lopta', 'strict');
    expect(res).toMatchObject({ matched: true, rule: 'R1', target: 'lopta' });
    expect(words(['mama ide', 'tata', 'voda'], 'lopta', 'tolerant').matched).toBe(false);
  });

  it("finds the pair 'crveni auto' in 'evo crveni auto ide'", () => {
    expect(buildCandidates(['evo crveni auto ide'])).toEqual([
      'evo crveni auto ide',
      'evo',
      'crveni',
      'auto',
      'ide',
      'evo crveni',
      'crveni auto',
      'auto ide',
    ]);
    const res = words(['evo crveni auto ide'], 'crveni auto', 'strict');
    expect(res).toMatchObject({ matched: true, rule: 'R1', target: 'crveni auto' });
    // a near pair (without the whole text containing it) passes through the pair candidate
    expect(words(['evo crveni auta ide'], 'crveni auto', 'strict')).toEqual({
      matched: true,
      candidate: 'crveni auta',
      target: 'crveni auto',
      rule: 'R2',
    });
  });

  it('normalizes and de-duplicates candidates; empty alternatives give none', () => {
    expect(buildCandidates(['Auto!', 'auto', '', '  ', '!!!'])).toEqual(['auto']);
    expect(words([], 'auto', 'tolerant')).toEqual({ matched: false });
  });
});

describe('targets', () => {
  it('are the normalized word text plus non-empty normalized pass phrases, de-duplicated', () => {
    expect(buildTargets({ text: 'Kuća', passPhrases: ['kuca', 'ku', '', ' ', 'Кућа'] })).toEqual([
      'kuca',
      'ku',
    ]);
  });

  it('a pass phrase can be the matching target', () => {
    expect(words(['ta'], 'tata', 'strict', ['ta', 'tat', 'ata'])).toEqual({
      matched: true,
      candidate: 'ta',
      target: 'ta',
      rule: 'R1',
    });
  });

  it('a word whose text normalizes to nothing never matches', () => {
    expect(words(['auto'], '!!!', 'tolerant')).toEqual({ matched: false });
  });
});

describe('no match', () => {
  it.each(ALL)("'mama' does not pass for 'lopta' (%s)", (s) => {
    expect(words(['mama'], 'lopta', s)).toEqual({ matched: false });
  });

  it('result carries candidate, target and rule on success', () => {
    const res = words(['evo kopta'], 'lopta', 'medium');
    expect(res).toEqual({ matched: true, candidate: 'kopta', target: 'lopta', rule: 'R3' });
  });

  it('prefers the strongest rule across all pairs (R1 over an earlier R3 candidate)', () => {
    const res = words(['kopta', 'lopta'], 'lopta', 'medium');
    expect(res).toEqual({ matched: true, candidate: 'lopta', target: 'lopta', rule: 'R1' });
  });
});
