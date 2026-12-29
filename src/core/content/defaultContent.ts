// Fixed levels and the default word set (architecture §5.3, PRD §4).
import type { Level, LevelId, Word } from '../model';

/** The four fixed levels. Levels are not stored in the database. */
export const LEVELS: readonly Level[] = Object.freeze([
  Object.freeze<Level>({
    id: 'l1',
    order: 1,
    name: 'Zvuci auta',
    color: '#FFC107',
    matchMode: 'sounds',
    stretchTts: true,
  }),
  Object.freeze<Level>({
    id: 'l2',
    order: 2,
    name: 'Slogovi i kratke reči',
    color: '#4CAF50',
    matchMode: 'words',
    stretchTts: true,
  }),
  Object.freeze<Level>({
    id: 'l3',
    order: 3,
    name: 'Reči sa slike',
    color: '#2196F3',
    matchMode: 'words',
    stretchTts: false,
  }),
  Object.freeze<Level>({
    id: 'l4',
    order: 4,
    name: 'Dve reči',
    color: '#9C27B0',
    matchMode: 'words',
    stretchTts: false,
  }),
]);

/** Returns the level with the given id; throws for an unknown id (programming error). */
export function getLevel(id: LevelId): Level {
  const level = LEVELS.find((l) => l.id === id);
  if (!level) throw new Error(`Unknown level id: ${String(id)}`);
  return level;
}

/** Returns the level that follows `id` by `order`, or `undefined` for the last level. */
export function nextLevel(id: LevelId): Level | undefined {
  const current = getLevel(id);
  return LEVELS.find((l) => l.order === current.order + 1);
}

/** [stable id, text, emoji, "good enough to pass" phrases] */
type WordRow = readonly [id: string, text: string, emoji: string, passPhrases: readonly string[]];

// Ids are `<level>-<ascii text without spaces and hyphens>` and must never change:
// stats, recordings and backups refer to them.
const WORD_TABLE: Readonly<Record<LevelId, readonly WordRow[]>> = {
  l1: [
    ['l1-brrrm', 'brrrm', '🏎️', ['brm', 'brum', 'bum', 'mrm', 'brr']],
    ['l1-bibip', 'bi-bip', '📯', ['bip', 'bibip', 'pip', 'bibi']],
    ['l1-uuu', 'uuu', '🚓', ['uu', 'hu', 'vu', 'uh']],
    ['l1-aaa', 'aaa', '😮', ['aa', 'ah', 'ha', 'ja']],
    ['l1-iii', 'iii', '🐭', ['ii', 'hi', 'ih', 'ji']],
    ['l1-tutu', 'tu-tu', '🚂', ['tutu', 'tu', 'du du', 'dudu']],
  ],
  l2: [
    ['l2-ide', 'ide', '🚶', ['de', 'ie', 'ite']],
    ['l2-stop', 'stop', '🛑', ['top', 'sop', 'to', 'tob']],
    ['l2-gas', 'gas', '⛽', ['ga', 'das', 'ka', 'kas']],
    ['l2-bum', 'bum', '💥', ['bu', 'mum', 'pum']],
    ['l2-auto', 'auto', '🚗', ['au', 'ato', 'aut', 'ao']],
    ['l2-ajde', 'ajde', '👋', ['ade', 'aje', 'ajd', 'ae']],
  ],
  l3: [
    ['l3-mama', 'mama', '👩', ['ma', 'mam', 'ama']],
    ['l3-tata', 'tata', '👨', ['ta', 'tat', 'ata']],
    ['l3-voda', 'voda', '💧', ['oda', 'vo', 'voa']],
    ['l3-pas', 'pas', '🐶', ['pa', 'as', 'ps']],
    ['l3-maca', 'maca', '🐱', ['aca', 'ma', 'mata', 'maka']],
    ['l3-lopta', 'lopta', '⚽', ['opta', 'lota', 'pota', 'opa', 'lopa']],
    ['l3-kuca', 'kuća', '🏠', ['uca', 'kuta', 'tuca', 'ku']],
    ['l3-beba', 'beba', '👶', ['eba', 'be', 'bea', 'baba']],
  ],
  l4: [
    ['l4-autoide', 'auto ide', '🚗💨', ['ato ide', 'auto de', 'ato de', 'auto']],
    ['l4-mamaide', 'mama ide', '👩🚶', ['mama de', 'ama ide', 'mama']],
    ['l4-crveniauto', 'crveni auto', '🔴🚗', ['ceveni auto', 'crveni ato', 'veni auto', 'auto']],
    ['l4-dajvode', 'daj vode', '💧🤲', ['daj ode', 'da vode', 'aj vode', 'daj voe']],
    ['l4-josgas', 'još gas', '⛽⛽', ['jos ga', 'jo gas', 'os gas', 'gas']],
  ],
};

function toWord(levelId: LevelId, [id, text, emoji, passPhrases]: WordRow, order: number): Word {
  return Object.freeze<Word>({
    id,
    levelId,
    text,
    passPhrases: Object.freeze([...passPhrases]) as string[],
    order,
    image: Object.freeze({ kind: 'emoji', emoji }),
  });
}

/**
 * Default words for all levels (written to storage by the first-run seed).
 * Frozen: copy a word before changing it.
 */
export const DEFAULT_WORDS: readonly Word[] = Object.freeze(
  LEVELS.flatMap((level) => WORD_TABLE[level.id].map((row, order) => toWord(level.id, row, order))),
);
