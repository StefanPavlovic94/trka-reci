// Pure view helpers of the progress screen (#/roditelj/napredak, PRD §3.4, architecture §9.4, §10):
// rows per level built from the words and the aggregated statistics, and the date of the last success.
import type { Level, Word, WordStats } from '../../../core/model';

/** Which list the progress screen shows. */
export type ProgressPeriod = 'today' | 'total';

/** One row of the statistics table. */
export interface ProgressRow {
  wordId: string;
  text: string;
  shown: number;
  recognized: number;
  confirmed: number;
  lastSuccessAt: string | null;
}

/** The rows of one level (words in their order). */
export interface ProgressGroup {
  level: Level;
  rows: ProgressRow[];
}

/** Shown instead of a date when a word has no success yet. */
export const NO_DATE = '—';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Date of the last success in the device's local time as `dd.mm.yyyy.`; `null` or an invalid
 * timestamp → `NO_DATE`.
 */
export function formatSuccessDate(iso: string | null): string {
  if (iso === null) return NO_DATE;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return NO_DATE;
  const d = new Date(ms);
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}.`;
}

/**
 * Groups the words by level (levels in the given order, words in the given order) and joins each word
 * with its statistics; a word without statistics gets zeros and no date. Levels without words are left
 * out, and statistics of words that do not exist are ignored.
 */
export function buildProgressGroups(
  levels: readonly Level[],
  wordsByLevel: ReadonlyMap<Level['id'], readonly Word[]>,
  stats: readonly WordStats[],
): ProgressGroup[] {
  const byWord = new Map(stats.map((s) => [s.wordId, s]));
  const groups: ProgressGroup[] = [];
  for (const level of levels) {
    const words = wordsByLevel.get(level.id) ?? [];
    if (words.length === 0) continue;
    groups.push({
      level,
      rows: words.map((word) => {
        const s = byWord.get(word.id);
        return {
          wordId: word.id,
          text: word.text,
          shown: s?.shown ?? 0,
          recognized: s?.recognized ?? 0,
          confirmed: s?.confirmed ?? 0,
          lastSuccessAt: s?.lastSuccessAt ?? null,
        };
      }),
    });
  }
  return groups;
}
