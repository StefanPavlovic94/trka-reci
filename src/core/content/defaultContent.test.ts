import { describe, expect, it } from 'vitest';
import type { LevelId } from '../model';
import { DEFAULT_WORDS, LEVELS, getLevel, nextLevel } from './defaultContent';

const LEVEL_IDS: LevelId[] = ['l1', 'l2', 'l3', 'l4'];

/** Id rule from architecture §5.3: `<level>-<ascii text without spaces and hyphens>`. */
function expectedId(levelId: LevelId, text: string): string {
  const ascii = text
    .toLowerCase()
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]/g, '');
  return `${levelId}-${ascii}`;
}

function wordsOf(levelId: LevelId) {
  return DEFAULT_WORDS.filter((w) => w.levelId === levelId);
}

function phrasesOf(text: string): string[] {
  const word = DEFAULT_WORDS.find((w) => w.text === text);
  if (!word) throw new Error(`missing word ${text}`);
  return word.passPhrases;
}

describe('LEVELS', () => {
  it('has exactly the four levels l1..l4 in order', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(LEVEL_IDS);
    expect(LEVELS.map((l) => l.order)).toEqual([1, 2, 3, 4]);
  });

  it('matches the table in architecture §5.3', () => {
    expect(LEVELS).toEqual([
      {
        id: 'l1',
        order: 1,
        name: 'Zvuci auta',
        color: '#FFC107',
        matchMode: 'sounds',
        stretchTts: true,
      },
      {
        id: 'l2',
        order: 2,
        name: 'Slogovi i kratke reči',
        color: '#4CAF50',
        matchMode: 'words',
        stretchTts: true,
      },
      {
        id: 'l3',
        order: 3,
        name: 'Reči sa slike',
        color: '#2196F3',
        matchMode: 'words',
        stretchTts: false,
      },
      {
        id: 'l4',
        order: 4,
        name: 'Dve reči',
        color: '#9C27B0',
        matchMode: 'words',
        stretchTts: false,
      },
    ]);
  });

  it("only l1 uses matchMode 'sounds'; stretchTts only for l1 and l2", () => {
    expect(LEVELS.filter((l) => l.matchMode === 'sounds').map((l) => l.id)).toEqual(['l1']);
    expect(LEVELS.filter((l) => l.stretchTts).map((l) => l.id)).toEqual(['l1', 'l2']);
  });
});

describe('getLevel / nextLevel', () => {
  it('getLevel returns the level by id', () => {
    for (const id of LEVEL_IDS) expect(getLevel(id).id).toBe(id);
    expect(getLevel('l3').name).toBe('Reči sa slike');
  });

  it('getLevel throws for an unknown id', () => {
    expect(() => getLevel('l9' as LevelId)).toThrow(/l9/);
  });

  it('nextLevel follows order and ends after l4', () => {
    expect(nextLevel('l1')?.id).toBe('l2');
    expect(nextLevel('l2')?.id).toBe('l3');
    expect(nextLevel('l3')?.id).toBe('l4');
    expect(nextLevel('l4')).toBeUndefined();
  });
});

describe('DEFAULT_WORDS', () => {
  it('contains exactly the PRD words per level', () => {
    const textsByLevel = Object.fromEntries(
      LEVEL_IDS.map((id) => [id, wordsOf(id).map((w) => w.text)]),
    );
    expect(textsByLevel).toEqual({
      l1: ['brrrm', 'bi-bip', 'uuu', 'aaa', 'iii', 'tu-tu'],
      l2: ['ide', 'stop', 'gas', 'bum', 'auto', 'ajde'],
      l3: ['mama', 'tata', 'voda', 'pas', 'maca', 'lopta', 'kuća', 'beba'],
      l4: ['auto ide', 'mama ide', 'crveni auto', 'daj vode', 'još gas'],
    });
    expect(LEVEL_IDS.map((id) => wordsOf(id).length)).toEqual([6, 6, 8, 5]);
    expect(DEFAULT_WORDS).toHaveLength(25);
  });

  it('every word has an emoji image and a non-empty pass list without blanks', () => {
    for (const w of DEFAULT_WORDS) {
      expect(w.image.kind).toBe('emoji');
      expect(w.image.kind === 'emoji' && w.image.emoji.length > 0).toBe(true);
      expect(w.passPhrases.length).toBeGreaterThan(0);
      for (const p of w.passPhrases) expect(p.trim()).toBe(p);
      for (const p of w.passPhrases) expect(p).not.toBe('');
      expect(w.recordingId).toBeUndefined();
    }
  });

  it('uses the emoji from architecture §5.3', () => {
    expect(DEFAULT_WORDS.map((w) => (w.image.kind === 'emoji' ? w.image.emoji : ''))).toEqual([
      '🏎️',
      '📯',
      '🚓',
      '😮',
      '🐭',
      '🚂',
      '🚶',
      '🛑',
      '⛽',
      '💥',
      '🚗',
      '👋',
      '👩',
      '👨',
      '💧',
      '🐶',
      '🐱',
      '⚽',
      '🏠',
      '👶',
      '🚗💨',
      '👩🚶',
      '🔴🚗',
      '💧🤲',
      '⛽⛽',
    ]);
  });

  it('pass lists include the PRD examples', () => {
    expect(phrasesOf('auto')).toEqual(expect.arrayContaining(['au', 'ato', 'aut']));
    expect(phrasesOf('tata')).toEqual(expect.arrayContaining(['ta', 'tat', 'ata']));
    expect(phrasesOf('voda')).toEqual(expect.arrayContaining(['oda', 'vo', 'voa']));
  });

  it('pass lists match architecture §5.3', () => {
    expect(Object.fromEntries(DEFAULT_WORDS.map((w) => [w.text, w.passPhrases]))).toEqual({
      brrrm: ['brm', 'brum', 'bum', 'mrm', 'brr'],
      'bi-bip': ['bip', 'bibip', 'pip', 'bibi'],
      uuu: ['uu', 'hu', 'vu', 'uh'],
      aaa: ['aa', 'ah', 'ha', 'ja'],
      iii: ['ii', 'hi', 'ih', 'ji'],
      'tu-tu': ['tutu', 'tu', 'du du', 'dudu'],
      ide: ['de', 'ie', 'ite'],
      stop: ['top', 'sop', 'to', 'tob'],
      gas: ['ga', 'das', 'ka', 'kas'],
      bum: ['bu', 'mum', 'pum'],
      auto: ['au', 'ato', 'aut', 'ao'],
      ajde: ['ade', 'aje', 'ajd', 'ae'],
      mama: ['ma', 'mam', 'ama'],
      tata: ['ta', 'tat', 'ata'],
      voda: ['oda', 'vo', 'voa'],
      pas: ['pa', 'as', 'ps'],
      maca: ['aca', 'ma', 'mata', 'maka'],
      lopta: ['opta', 'lota', 'pota', 'opa', 'lopa'],
      kuća: ['uca', 'kuta', 'tuca', 'ku'],
      beba: ['eba', 'be', 'bea', 'baba'],
      'auto ide': ['ato ide', 'auto de', 'ato de', 'auto'],
      'mama ide': ['mama de', 'ama ide', 'mama'],
      'crveni auto': ['ceveni auto', 'crveni ato', 'veni auto', 'auto'],
      'daj vode': ['daj ode', 'da vode', 'aj vode', 'daj voe'],
      'još gas': ['jos ga', 'jo gas', 'os gas', 'gas'],
    });
  });

  it('ids are unique and stable', () => {
    const ids = DEFAULT_WORDS.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toMatchInlineSnapshot(`
      [
        "l1-brrrm",
        "l1-bibip",
        "l1-uuu",
        "l1-aaa",
        "l1-iii",
        "l1-tutu",
        "l2-ide",
        "l2-stop",
        "l2-gas",
        "l2-bum",
        "l2-auto",
        "l2-ajde",
        "l3-mama",
        "l3-tata",
        "l3-voda",
        "l3-pas",
        "l3-maca",
        "l3-lopta",
        "l3-kuca",
        "l3-beba",
        "l4-autoide",
        "l4-mamaide",
        "l4-crveniauto",
        "l4-dajvode",
        "l4-josgas",
      ]
    `);
  });

  it('ids follow the `<level>-<ascii>` rule', () => {
    for (const w of DEFAULT_WORDS) {
      expect(w.id).toBe(expectedId(w.levelId, w.text));
      expect(w.id).toMatch(/^l[1-4]-[a-z]+$/);
    }
  });

  it('order is dense 0..n-1 within each level', () => {
    for (const id of LEVEL_IDS) {
      const words = wordsOf(id);
      expect(words.map((w) => w.order)).toEqual(words.map((_, i) => i));
    }
  });

  it('is frozen so callers cannot corrupt the defaults', () => {
    const word = DEFAULT_WORDS[0];
    expect(Object.isFrozen(DEFAULT_WORDS)).toBe(true);
    expect(Object.isFrozen(word)).toBe(true);
    expect(Object.isFrozen(word.passPhrases)).toBe(true);
    expect(Object.isFrozen(word.image)).toBe(true);
    expect(Object.isFrozen(LEVELS)).toBe(true);
    expect(Object.isFrozen(LEVELS[0])).toBe(true);
  });
});
