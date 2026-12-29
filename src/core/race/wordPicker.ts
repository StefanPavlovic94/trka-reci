// Picks the 5 words for one race (architecture §9.1, PRD 07, ADR-0010).
// Pure: randomness comes from the passed `rng`.

import type { Word, WordStats } from '../model';
import { randomInt, shuffle, type Rng } from './rng';

/** Number of flags (words) in one race. */
export const RACE_LENGTH = 5;

/** Per-word totals over all days (e.g. `totalsByWord(buckets)`); only the success counters are used. */
export type WordTotals = ReadonlyMap<string, Pick<WordStats, 'recognized' | 'confirmed'>>;

function successes(totals: WordTotals, wordId: string): number {
  const t = totals.get(wordId);
  return t ? t.recognized + t.confirmed : 0;
}

/**
 * Words sorted by total successes ascending; ties in random order.
 * (Shuffle first, then a stable sort keeps the random order among equal successes.)
 */
function sortBySuccess(words: readonly Word[], totals: WordTotals, rng: Rng): Word[] {
  return shuffle(words, rng)
    .map((word) => ({ word, s: successes(totals, word.id) }))
    .sort((a, b) => a.s - b.s)
    .map((x) => x.word);
}

/**
 * Randomly arranges a multiset so that the same word never appears twice in a row.
 * At each step it picks uniformly among the candidates that keep the rest arrangeable.
 * Precondition: the multiset is arrangeable (max count ≤ ceil(total / 2)).
 */
function arrangeNoRepeats(items: readonly Word[], rng: Rng): Word[] {
  const counts = new Map<Word, number>();
  for (const w of items) counts.set(w, (counts.get(w) ?? 0) + 1);

  const out: Word[] = [];
  let prev: Word | undefined;
  for (let remaining = items.length; remaining > 0; remaining--) {
    const rest = remaining - 1;
    const candidates = [...counts.keys()].filter((x) => {
      if (x === prev || (counts.get(x) ?? 0) === 0) return false;
      // After placing x: x cannot start the rest, so it may fill at most floor(rest/2) slots;
      // any other word may fill at most ceil(rest/2).
      for (const [y, c] of counts) {
        const left = y === x ? c - 1 : c;
        const limit = y === x ? Math.floor(rest / 2) : Math.ceil(rest / 2);
        if (left > limit) return false;
      }
      return true;
    });
    const pick = candidates[randomInt(rng, candidates.length)] as Word;
    out.push(pick);
    counts.set(pick, (counts.get(pick) ?? 0) - 1);
    prev = pick;
  }
  return out;
}

/**
 * Picks the words for one race:
 * - 0 words → [] (the level cannot be started);
 * - 1 word → that word 5 times;
 * - 2–4 words → all words, topped up from the start of the success-sorted list to 5,
 *   arranged so the same word is never twice in a row;
 * - ≥ 5 words → the 5 with the fewest total successes (ties random), in random order.
 */
export function pickRaceWords(words: readonly Word[], totals: WordTotals, rng: Rng): Word[] {
  const n = words.length;
  if (n === 0) return [];
  if (n === 1) return Array.from({ length: RACE_LENGTH }, () => words[0] as Word);

  const sorted = sortBySuccess(words, totals, rng);
  if (n >= RACE_LENGTH) return shuffle(sorted.slice(0, RACE_LENGTH), rng);

  const pool = Array.from({ length: RACE_LENGTH }, (_, i) => sorted[i % n] as Word);
  return arrangeNoRepeats(pool, rng);
}
