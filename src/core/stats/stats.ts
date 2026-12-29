// Per-word statistics: recording and aggregation (architecture §9.4, ADR-0010).
// Pure functions: the current time and date are passed in.

import type { StatBucket, WordStats } from '../model';

/** What happened at a flag: shown once per flag; a success is recognized OR confirmed. */
export type StatKind = 'shown' | 'recognized' | 'confirmed';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Local calendar day of the device for an epoch-ms timestamp, as 'YYYY-MM-DD'. */
export function localDate(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Returns the later of two ISO timestamps (null-safe). */
function laterIso(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return a >= b ? a : b;
  return tb > ta ? b : a;
}

/**
 * Applies one stat event to the (word, day) bucket and returns a NEW bucket (input is not mutated).
 * - 'shown' increments only `shown`;
 * - 'recognized' / 'confirmed' increments that counter and sets `lastSuccessAt` to `atIso`.
 * A missing bucket starts from zero counters.
 */
export function applyStat(
  bucket: StatBucket | undefined,
  wordId: string,
  date: string,
  kind: StatKind,
  atIso: string,
): StatBucket {
  const base: StatBucket = bucket
    ? { ...bucket }
    : { wordId, date, shown: 0, recognized: 0, confirmed: 0, lastSuccessAt: null };
  switch (kind) {
    case 'shown':
      base.shown += 1;
      break;
    case 'recognized':
      base.recognized += 1;
      base.lastSuccessAt = laterIso(base.lastSuccessAt, atIso);
      break;
    case 'confirmed':
      base.confirmed += 1;
      base.lastSuccessAt = laterIso(base.lastSuccessAt, atIso);
      break;
  }
  return base;
}

function sumByWord(buckets: readonly StatBucket[]): Map<string, WordStats> {
  const map = new Map<string, WordStats>();
  for (const b of buckets) {
    const cur = map.get(b.wordId);
    if (cur) {
      cur.shown += b.shown;
      cur.recognized += b.recognized;
      cur.confirmed += b.confirmed;
      cur.lastSuccessAt = laterIso(cur.lastSuccessAt, b.lastSuccessAt);
    } else {
      map.set(b.wordId, {
        wordId: b.wordId,
        shown: b.shown,
        recognized: b.recognized,
        confirmed: b.confirmed,
        lastSuccessAt: b.lastSuccessAt,
      });
    }
  }
  return map;
}

/**
 * Totals per word over all days (for `pickRaceWords`). `lastSuccessAt` is the latest of all days.
 * Words without any bucket are absent from the map.
 */
export function totalsByWord(buckets: readonly StatBucket[]): Map<string, WordStats> {
  return sumByWord(buckets);
}

/**
 * "Today" and "total" lists for the parent's progress screen.
 * - `today`: only buckets whose `date === today` (one entry per word);
 * - `total`: sum of all days per word, `lastSuccessAt` = the latest.
 * Entries are in the order in which each word first appears in `buckets`.
 */
export function aggregate(
  buckets: readonly StatBucket[],
  today: string,
): { today: WordStats[]; total: WordStats[] } {
  return {
    today: [...sumByWord(buckets.filter((b) => b.date === today)).values()],
    total: [...sumByWord(buckets).values()],
  };
}
