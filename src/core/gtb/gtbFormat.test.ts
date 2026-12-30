import { describe, expect, it } from 'vitest';
import {
  GTB_APP,
  GTB_ERRORS,
  GTB_FORMAT,
  GTB_VERSION,
  gtbToWordDrafts,
  parseGtb,
  type GtbFile,
} from './gtbFormat';
// The e2e example file (architecture §3: e2e/fixtures/primer.gtb), loaded as text.
import PRIMER from '../../../e2e/fixtures/primer.gtb?raw';

function parsePrimer(): GtbFile {
  const result = parseGtb(PRIMER);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

function base(): Record<string, unknown> {
  return {
    app: GTB_APP,
    format: GTB_FORMAT,
    version: GTB_VERSION,
    speechCards: [{ id: 's1', word: 'sunce', passPhrases: ['sun'], order: 0 }],
    easyCards: [],
  };
}

function parseObject(raw: unknown) {
  return parseGtb(JSON.stringify(raw));
}

function expectError(raw: unknown, error: string) {
  expect(parseObject(raw)).toEqual({ ok: false, error });
}

describe('parseGtb — primer.gtb', () => {
  it('parses the example file with 3 speech cards and 2 easy cards', () => {
    const result = parseGtb(PRIMER);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.app).toBe('govorni-trener');
    expect(result.data.format).toBe('gtb-json');
    expect(result.data.version).toBe(1);
    expect(result.data.speechCards).toHaveLength(3);
    expect(result.data.easyCards).toHaveLength(2);
  });

  it('the example covers a data URL image, a data URL recording and an http image', () => {
    const { speechCards } = parsePrimer();
    expect(speechCards.some((c) => c.imageUrl?.startsWith('data:image/'))).toBe(true);
    expect(speechCards.some((c) => c.audioUrl?.startsWith('data:audio/'))).toBe(true);
    expect(speechCards.some((c) => c.imageUrl?.startsWith('http://'))).toBe(true);
  });

  it('keeps card fields and filters empty items', () => {
    const { speechCards, easyCards } = parsePrimer();
    const kapa = speechCards.find((c) => c.word === 'kapa');
    expect(kapa).toEqual({
      id: 'sc-kapa',
      word: 'kapa',
      imageUrl: 'http://example.com/govorni-trener/kapa.png',
      passPhrases: ['apa', 'kaba'],
      order: 2,
    });
    const ovca = easyCards.find((c) => c.word === 'ovca');
    expect(ovca).toEqual({ id: 'ec-ovca', word: 'ovca', soundText: 'beee, bee', order: 1 });
  });
});

describe('parseGtb — errors', () => {
  it('rejects invalid JSON', () => {
    expect(parseGtb('{ "app": ')).toEqual({ ok: false, error: GTB_ERRORS.invalidJson });
    expect(parseGtb('')).toEqual({ ok: false, error: GTB_ERRORS.invalidJson });
  });

  it('rejects non-object JSON', () => {
    expectError([], GTB_ERRORS.notGtb);
    expectError(null, GTB_ERRORS.notGtb);
    expectError('govorni-trener', GTB_ERRORS.notGtb);
  });

  it('rejects a wrong app', () => {
    expectError({ ...base(), app: 'trka-reci' }, GTB_ERRORS.notGtb);
    const noApp = base();
    delete noApp.app;
    expectError(noApp, GTB_ERRORS.notGtb);
  });

  it('rejects a wrong format', () => {
    expectError({ ...base(), format: 'trka-backup' }, GTB_ERRORS.unsupportedFormat);
  });

  it('rejects a wrong version', () => {
    expectError({ ...base(), version: 2 }, GTB_ERRORS.unsupportedVersion);
    expectError({ ...base(), version: '1' }, GTB_ERRORS.unsupportedVersion);
  });

  it('rejects a missing or non-array speechCards', () => {
    const missing = base();
    delete missing.speechCards;
    expectError(missing, GTB_ERRORS.noSpeechCards);
    expectError({ ...base(), speechCards: {} }, GTB_ERRORS.noSpeechCards);
  });

  it('rejects a non-array easyCards but accepts a missing or null one', () => {
    expectError({ ...base(), easyCards: 'x' }, GTB_ERRORS.invalidEasyCards);
    const missing = base();
    delete missing.easyCards;
    const result = parseObject(missing);
    expect(result.ok && result.data.easyCards).toEqual([]);
    const nullEasy = parseObject({ ...base(), easyCards: null });
    expect(nullEasy.ok && nullEasy.data.easyCards).toEqual([]);
  });

  it('rejects a card without a word', () => {
    expectError(
      { ...base(), speechCards: [{ id: 'a', word: 'auto' }, { id: 'b' }] },
      GTB_ERRORS.cardNoWord('speech', 2),
    );
    expectError({ ...base(), speechCards: [{ word: '   ' }] }, GTB_ERRORS.cardNoWord('speech', 1));
    expectError({ ...base(), speechCards: [{ word: 7 }] }, GTB_ERRORS.cardNoWord('speech', 1));
    expectError(
      { ...base(), easyCards: [{ soundText: 'muuu' }] },
      GTB_ERRORS.cardNoWord('easy', 1),
    );
  });

  it('rejects a card that is not an object', () => {
    expectError({ ...base(), speechCards: ['auto'] }, GTB_ERRORS.cardInvalid('speech', 1));
    expectError({ ...base(), easyCards: [null] }, GTB_ERRORS.cardInvalid('easy', 1));
  });

  it('rejects a passPhrases value that is not a list', () => {
    expectError(
      { ...base(), speechCards: [{ word: 'auto', passPhrases: 'au, ato' }] },
      GTB_ERRORS.cardInvalidPassPhrases(1),
    );
  });

  it('error messages are in Serbian and name the card', () => {
    expect(GTB_ERRORS.notGtb).toBe('Fajl nije iz aplikacije Govorni trener.');
    expect(GTB_ERRORS.unsupportedVersion).toBe('Nepodržana verzija fajla.');
    expect(GTB_ERRORS.invalidJson).toBe('Fajl nije ispravan JSON.');
    expect(GTB_ERRORS.cardNoWord('speech', 3)).toContain('br. 3');
    expect(GTB_ERRORS.cardNoWord('easy', 1)).toBe('Laka kartica br. 1 nema reč.');
  });

  it('never throws on arbitrary input', () => {
    for (const text of ['1', 'true', '"x"', '[1,2]', '{}', '{"app":"govorni-trener"}']) {
      expect(() => parseGtb(text)).not.toThrow();
      expect(parseGtb(text).ok).toBe(false);
    }
  });
});

describe('parseGtb — lenient optional fields', () => {
  it('trims the word, defaults id/order/passPhrases and drops unknown fields', () => {
    const result = parseObject({
      ...base(),
      speechCards: [{ word: '  auto  ', extra: 1 }],
      easyCards: [{ word: 'bu', soundText: 5 }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.speechCards).toEqual([{ id: '', word: 'auto', passPhrases: [], order: 0 }]);
    expect(result.data.easyCards).toEqual([{ id: '', word: 'bu', order: 0 }]);
  });

  it('uses the card position when order is missing or invalid', () => {
    const result = parseObject({
      ...base(),
      speechCards: [{ word: 'a', order: 5 }, { word: 'b' }, { word: 'c', order: 'x' }],
    });
    expect(result.ok && result.data.speechCards.map((c) => c.order)).toEqual([5, 1, 2]);
  });

  it('accepts data and http(s) URLs and drops empty or other URLs', () => {
    const result = parseObject({
      ...base(),
      speechCards: [
        {
          word: 'a',
          imageUrl: 'https://example.com/a.png',
          audioUrl: 'data:audio/webm;base64,AA==',
        },
        { word: 'b', imageUrl: 'javascript:alert(1)', audioUrl: 'file:///tmp/a.wav' },
        { word: 'c', imageUrl: '   ', audioUrl: 12 },
        { word: 'd', imageUrl: ' HTTP://example.com/d.png ' },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [a, b, c, d] = result.data.speechCards;
    expect(a.imageUrl).toBe('https://example.com/a.png');
    expect(a.audioUrl).toBe('data:audio/webm;base64,AA==');
    expect(b).not.toHaveProperty('imageUrl');
    expect(b).not.toHaveProperty('audioUrl');
    expect(c).not.toHaveProperty('imageUrl');
    expect(c).not.toHaveProperty('audioUrl');
    expect(d.imageUrl).toBe('HTTP://example.com/d.png');
  });

  it('keeps only non-empty string pass phrases (trimmed)', () => {
    const result = parseObject({
      ...base(),
      speechCards: [{ word: 'auto', passPhrases: [' au ', '', '  ', 3, null, 'ato'] }],
    });
    expect(result.ok && result.data.speechCards[0].passPhrases).toEqual(['au', 'ato']);
  });
});

describe('gtbToWordDrafts', () => {
  it('without includeEasy returns only speech drafts, sorted by order, with pass phrases', () => {
    const drafts = gtbToWordDrafts(parsePrimer(), { includeEasy: false });
    expect(drafts.map((d) => d.text)).toEqual(['sunce', 'riba', 'kapa']);
    expect(drafts.every((d) => d.source === 'speech')).toBe(true);
    expect(drafts.map((d) => d.passPhrases)).toEqual([
      ['sunse', 'unce', 'sun'],
      ['iba', 'liba'],
      ['apa', 'kaba'],
    ]);
  });

  it('includeEasy defaults to false', () => {
    expect(gtbToWordDrafts(parsePrimer())).toEqual(
      gtbToWordDrafts(parsePrimer(), { includeEasy: false }),
    );
  });

  it('with includeEasy appends easy drafts (sorted) without pass phrases', () => {
    const drafts = gtbToWordDrafts(parsePrimer(), { includeEasy: true });
    expect(drafts.map((d) => [d.source, d.text])).toEqual([
      ['speech', 'sunce'],
      ['speech', 'riba'],
      ['speech', 'kapa'],
      ['easy', 'krava'],
      ['easy', 'ovca'],
    ]);
    const easy = drafts.filter((d) => d.source === 'easy');
    // soundText ("beee, bee") is not used as a pass-phrase list.
    expect(easy.map((d) => d.passPhrases)).toEqual([[], []]);
  });

  it('keeps imageUrl and audioUrl and omits missing ones', () => {
    const gtb = parsePrimer();
    const drafts = gtbToWordDrafts(gtb, { includeEasy: true });
    const byText = new Map(drafts.map((d) => [d.text, d]));
    const riba = gtb.speechCards.find((c) => c.word === 'riba');
    expect(byText.get('riba')?.imageUrl).toBe(riba?.imageUrl);
    expect(byText.get('riba')?.audioUrl).toBe(riba?.audioUrl);
    expect(byText.get('riba')?.audioUrl).toMatch(/^data:audio\/wav;base64,/);
    expect(byText.get('kapa')?.imageUrl).toBe('http://example.com/govorni-trener/kapa.png');
    expect(byText.get('kapa')).not.toHaveProperty('audioUrl');
    expect(byText.get('krava')?.imageUrl).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(byText.get('ovca')).toEqual({ text: 'ovca', passPhrases: [], source: 'easy' });
  });

  it('sorting is stable for equal order and does not mutate the input', () => {
    const gtb: GtbFile = {
      app: GTB_APP,
      format: GTB_FORMAT,
      version: GTB_VERSION,
      speechCards: [
        { id: '1', word: 'c', passPhrases: ['x'], order: 3 },
        { id: '2', word: 'a', passPhrases: [], order: 1 },
        { id: '3', word: 'b', passPhrases: [], order: 1 },
      ],
      easyCards: [{ id: '4', word: 'e', order: -1 }],
    };
    const snapshot = structuredClone(gtb);
    const drafts = gtbToWordDrafts(gtb, { includeEasy: true });
    expect(drafts.map((d) => d.text)).toEqual(['a', 'b', 'c', 'e']);
    expect(gtb).toEqual(snapshot);
    drafts[2].passPhrases.push('y');
    expect(gtb.speechCards[0].passPhrases).toEqual(['x']);
  });
});
