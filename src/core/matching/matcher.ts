/**
 * Word matching: does the recognized speech "sound like" the word (architecture §7, ADR-0009).
 * Pure functions: no DOM, no globals.
 */
import type { Level, Sensitivity, Word } from '../model';
import { levenshtein, similarity } from '../text/levenshtein';
import { collapseRepeats, compact, normalize } from '../text/normalize';

export type MatchRule = 'R1' | 'R2' | 'R3' | 'R4';

export interface MatchInput {
  alternatives: string[];
  word: Pick<Word, 'text' | 'passPhrases'>;
  sensitivity: Sensitivity;
  matchMode: Level['matchMode'];
}

export interface MatchResult {
  matched: boolean;
  candidate?: string;
  target?: string;
  rule?: MatchRule;
}

export interface RuleThresholds {
  /** R2: minimal candidate length as a fraction of the target length. */
  r2MinLengthRatio: number;
  /** R3: minimal similarity. */
  r3MinSimilarity: number;
  /** R3: maximal edit distance for targets longer than {@link R3_SHORT_TARGET_MAX} letters. */
  r3LongMaxDistance: number;
  /** R4: minimal similarity for targets of at most {@link R4_SHORT_TARGET_MAX} letters. */
  r4ShortMinSimilarity: number;
  /** R4: minimal similarity for longer targets (R4'). */
  r4LongMinSimilarity: number;
}

/** Thresholds per sensitivity (architecture §7.4). */
export const THRESHOLDS: Readonly<Record<Sensitivity, Readonly<RuleThresholds>>> = Object.freeze({
  strict: Object.freeze({
    r2MinLengthRatio: 0.75,
    r3MinSimilarity: 0.84,
    r3LongMaxDistance: 1,
    r4ShortMinSimilarity: 0.9,
    r4LongMinSimilarity: 0.86,
  }),
  medium: Object.freeze({
    r2MinLengthRatio: 0.6,
    r3MinSimilarity: 0.78,
    r3LongMaxDistance: 2,
    r4ShortMinSimilarity: 0.85,
    r4LongMinSimilarity: 0.8,
  }),
  tolerant: Object.freeze({
    r2MinLengthRatio: 0.5,
    r3MinSimilarity: 0.72,
    r3LongMaxDistance: 2,
    r4ShortMinSimilarity: 0.8,
    r4LongMinSimilarity: 0.75,
  }),
});

/** Candidates shorter than this (after normalization, before collapseRepeats) are dropped. */
export const MIN_CANDIDATE_LENGTH = 2;
/** R2 applies only to targets of at least this many letters. */
export const R2_MIN_TARGET_LENGTH = 3;
/** R3: targets up to this length allow edit distance 1. */
export const R3_SHORT_TARGET_MAX = 5;
/** R4: targets up to this length use the "short" similarity threshold. */
export const R4_SHORT_TARGET_MAX = 4;

/** Tolerance for floating-point comparisons exactly on a threshold (e.g. 0.6·5, 1 − 3/20). */
const EPSILON = 1e-9;

const RULE_ORDER: readonly MatchRule[] = ['R1', 'R2', 'R3', 'R4'];

function len(s: string): number {
  return Array.from(s).length;
}

function atLeast(value: number, threshold: number): boolean {
  return value >= threshold - EPSILON;
}

/** R3 maximal edit distance for a target of length `targetLength`. */
export function r3MaxDistance(targetLength: number, sensitivity: Sensitivity): number {
  return targetLength <= R3_SHORT_TARGET_MAX ? 1 : THRESHOLDS[sensitivity].r3LongMaxDistance;
}

/** R4 minimal similarity for a target of length `targetLength`. */
export function r4Threshold(targetLength: number, sensitivity: Sensitivity): number {
  const t = THRESHOLDS[sensitivity];
  return targetLength <= R4_SHORT_TARGET_MAX ? t.r4ShortMinSimilarity : t.r4LongMinSimilarity;
}

/** Does the pair (candidate `c`, target `t`) pass the given rule? Strings are compared as given. */
export function passesRule(
  rule: MatchRule,
  c: string,
  t: string,
  sensitivity: Sensitivity,
): boolean {
  const L = len(t);
  switch (rule) {
    case 'R1':
      return c === t || c.includes(t);
    case 'R2':
      return (
        L >= R2_MIN_TARGET_LENGTH &&
        Array.from(c).slice(0, 2).join('') === Array.from(t).slice(0, 2).join('') &&
        atLeast(len(c), THRESHOLDS[sensitivity].r2MinLengthRatio * L)
      );
    case 'R3':
      return (
        levenshtein(c, t) <= r3MaxDistance(L, sensitivity) &&
        atLeast(similarity(c, t), THRESHOLDS[sensitivity].r3MinSimilarity)
      );
    case 'R4':
      return atLeast(similarity(c, t), r4Threshold(L, sensitivity));
  }
}

/** First rule (R1 → R4) the pair passes, or `null`. Strings are compared as given. */
export function evaluatePair(c: string, t: string, sensitivity: Sensitivity): MatchRule | null {
  return RULE_ORDER.find((rule) => passesRule(rule, c, t, sensitivity)) ?? null;
}

/**
 * Candidates from all alternatives: the whole normalized text, every word and every pair of adjacent
 * words. Duplicates are removed; candidates shorter than 2 characters are dropped.
 */
export function buildCandidates(alternatives: readonly string[]): string[] {
  const out = new Set<string>();
  for (const alt of alternatives) {
    const text = normalize(alt);
    if (text === '') continue;
    const words = text.split(' ');
    out.add(text);
    for (const w of words) out.add(w);
    for (let i = 0; i + 1 < words.length; i++) out.add(`${words[i]} ${words[i + 1]}`);
  }
  return [...out].filter((c) => len(c) >= MIN_CANDIDATE_LENGTH);
}

/** Targets: the normalized word text and every normalized pass phrase (empty ones skipped). */
export function buildTargets(word: Pick<Word, 'text' | 'passPhrases'>): string[] {
  const out = new Set<string>();
  for (const s of [word.text, ...word.passPhrases]) {
    const n = normalize(s);
    if (n !== '') out.add(n);
  }
  return [...out];
}

/** The forms a string is compared in: normal and compact (level 1: both with collapsed repeats). */
function forms(s: string, sounds: boolean): [string, string] {
  return sounds ? [collapseRepeats(s), collapseRepeats(compact(s))] : [s, compact(s)];
}

/**
 * Does any candidate from the recognized alternatives match the word text or one of its pass phrases?
 * `matchMode: 'sounds'` (level 1) always uses tolerant rules and collapses repeated letters on both sides.
 * The returned `rule` is the strongest rule (R1 first) any pair passes; `candidate`/`target` are the
 * normalized strings of that pair.
 */
export function matchWord(input: MatchInput): MatchResult {
  const sounds = input.matchMode === 'sounds';
  const sensitivity: Sensitivity = sounds ? 'tolerant' : input.sensitivity;
  const candidates = buildCandidates(input.alternatives).map((c) => ({ c, f: forms(c, sounds) }));
  const targets = buildTargets(input.word).map((t) => ({ t, f: forms(t, sounds) }));

  for (const rule of RULE_ORDER) {
    for (const cand of candidates) {
      for (const targ of targets) {
        for (let i = 0; i < 2; i++) {
          if (passesRule(rule, cand.f[i], targ.f[i], sensitivity)) {
            return { matched: true, candidate: cand.c, target: targ.t, rule };
          }
        }
      }
    }
  }
  return { matched: false };
}
