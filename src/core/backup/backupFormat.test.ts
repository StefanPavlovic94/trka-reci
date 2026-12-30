import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../settings/settings';
import type { Settings } from '../model';
import {
  BACKUP_APP,
  BACKUP_ERRORS,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  buildBackup,
  parseBackup,
  type BackupSnapshot,
} from './backupFormat';

const NOW = Date.UTC(2026, 11, 30, 9, 15, 0);

const SETTINGS: Settings = {
  carName: 'Kiki',
  carNumber: 12,
  childName: 'Dete Test',
  sensitivity: 'tolerant',
  maxAttempts: 4,
  micEnabled: false,
  pin: '4321',
};

function snapshot(): BackupSnapshot {
  return {
    words: [
      {
        id: 'l3-pas',
        levelId: 'l3',
        text: 'pas',
        passPhrases: ['pa', 'as'],
        order: 0,
        image: { kind: 'emoji', emoji: '🐶' },
        audioDataUrl: null,
      },
      {
        id: 'w-2',
        levelId: 'l4',
        text: 'auto ide',
        passPhrases: [],
        order: 1,
        image: { kind: 'dataUrl', dataUrl: 'data:image/jpeg;base64,/9j/AA==' },
        audioDataUrl: 'data:audio/webm;base64,GkXfow==',
      },
    ],
    stats: [
      {
        wordId: 'l3-pas',
        date: '2026-12-29',
        shown: 3,
        recognized: 1,
        confirmed: 2,
        lastSuccessAt: '2026-12-29T10:00:00.000Z',
      },
      {
        wordId: 'w-2',
        date: '2026-12-30',
        shown: 1,
        recognized: 0,
        confirmed: 0,
        lastSuccessAt: null,
      },
    ],
    progress: { unlockedLevelIds: ['l1', 'l2'], completedRaces: 5 },
    garage: {
      earnedRewardIds: ['stripe-yellow', 'horn-high'],
      stripe: 'stripe-yellow',
      sticker: null,
      horn: 'horn-high',
    },
  };
}

/** A valid backup as a plain object, for corrupting single fields. */
function validRaw(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(buildBackup(snapshot(), SETTINGS, NOW))) as Record<
    string,
    unknown
  >;
}

function parseRaw(raw: unknown) {
  return parseBackup(JSON.stringify(raw));
}

function errorOf(raw: unknown): string {
  const result = parseRaw(raw);
  if (result.ok) throw new Error('expected parseBackup to fail');
  return result.error;
}

function words(raw: Record<string, unknown>): Record<string, unknown>[] {
  return raw.words as Record<string, unknown>[];
}

function stats(raw: Record<string, unknown>): Record<string, unknown>[] {
  return raw.stats as Record<string, unknown>[];
}

describe('buildBackup', () => {
  it('builds the .trka.json structure with header, settings and exportedAt from now', () => {
    const backup = buildBackup(snapshot(), SETTINGS, NOW);
    expect(backup).toEqual({
      app: 'trka-reci',
      format: 'trka-backup',
      version: 1,
      exportedAt: '2026-12-30T09:15:00.000Z',
      settings: SETTINGS,
      ...snapshot(),
    });
    expect(BACKUP_APP).toBe('trka-reci');
    expect(BACKUP_FORMAT).toBe('trka-backup');
    expect(BACKUP_VERSION).toBe(1);
  });

  it('does not share objects with its inputs', () => {
    const snap = snapshot();
    const settings = { ...SETTINGS };
    const backup = buildBackup(snap, settings, NOW);
    backup.words[0]!.passPhrases.push('x');
    backup.progress.unlockedLevelIds.push('l3');
    backup.garage.earnedRewardIds.push('x');
    backup.stats[0]!.shown = 99;
    backup.settings.carName = 'Drugi';
    expect(snap).toEqual(snapshot());
    expect(settings).toEqual(SETTINGS);
  });
});

describe('parseBackup — round trip', () => {
  it('parseBackup(JSON.stringify(buildBackup(x))) returns ok with data equal to the input', () => {
    const backup = buildBackup(snapshot(), SETTINGS, NOW);
    const result = parseBackup(JSON.stringify(backup));
    expect(result).toEqual({ ok: true, data: backup });
  });

  it('round-trips an empty snapshot with default settings', () => {
    const empty: BackupSnapshot = {
      words: [],
      stats: [],
      progress: { unlockedLevelIds: ['l1'], completedRaces: 0 },
      garage: { earnedRewardIds: [], stripe: null, sticker: null, horn: 'horn-basic' },
    };
    const backup = buildBackup(empty, { ...DEFAULT_SETTINGS }, NOW);
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, data: backup });
  });

  it('accepts a pretty-printed file and drops unknown fields', () => {
    const raw = validRaw();
    raw.extra = 1;
    words(raw)[0]!.extra = 'x';
    stats(raw)[0]!.extra = true;
    (raw.progress as Record<string, unknown>).extra = 1;
    (raw.garage as Record<string, unknown>).extra = 1;
    const result = parseBackup(JSON.stringify(raw, null, 2));
    expect(result).toEqual({ ok: true, data: buildBackup(snapshot(), SETTINGS, NOW) });
  });

  it('treats a missing audioDataUrl as null', () => {
    const raw = validRaw();
    delete words(raw)[0]!.audioDataUrl;
    const result = parseRaw(raw);
    expect(result.ok && result.data.words[0]!.audioDataUrl).toBeNull();
  });
});

describe('parseBackup — header errors', () => {
  it.each(['', 'not json', '{"app":', '{"app":"trka-reci",}'])(
    'invalid JSON %j → "Fajl nije ispravan JSON."',
    (text) => {
      expect(parseBackup(text)).toEqual({ ok: false, error: 'Fajl nije ispravan JSON.' });
      expect(BACKUP_ERRORS.invalidJson).toBe('Fajl nije ispravan JSON.');
    },
  );

  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'trka-reci'],
    ['wrong app', { ...validRaw(), app: 'govorni-trener' }],
    ['missing app', { ...validRaw(), app: undefined }],
    ['wrong format', { ...validRaw(), format: 'gtb-json' }],
    ['missing format', { ...validRaw(), format: undefined }],
  ])('%s → "Ovo nije backup igre Trka reči."', (_label, raw) => {
    expect(errorOf(raw)).toBe('Ovo nije backup igre Trka reči.');
    expect(BACKUP_ERRORS.notBackup).toBe('Ovo nije backup igre Trka reči.');
  });

  it.each([2, 0, '1', null, undefined, 1.5])('version %j → unsupported version message', (v) => {
    const error = errorOf({ ...validRaw(), version: v });
    expect(error).toBe(BACKUP_ERRORS.unsupportedVersion);
    expect(error).toMatch(/Nepodržana verzija/);
  });

  it.each([undefined, 5, '', 'juče'])('exportedAt %j → invalid field', (v) => {
    expect(errorOf({ ...validRaw(), exportedAt: v })).toBe(
      BACKUP_ERRORS.invalidField('exportedAt'),
    );
  });
});

describe('parseBackup — settings', () => {
  it('passes settings through sanitizeSettings', () => {
    const raw = validRaw();
    raw.settings = {
      carName: '   ',
      carNumber: 150,
      childName: '  Dete Test  ',
      sensitivity: 'loud',
      maxAttempts: 2.6,
      micEnabled: 'yes',
      pin: '12',
      unknown: 'x',
    };
    const result = parseRaw(raw);
    expect(result.ok && result.data.settings).toEqual({
      carName: 'Kiki',
      carNumber: 99,
      childName: 'Dete Test',
      sensitivity: 'medium',
      maxAttempts: 3,
      micEnabled: true,
      pin: '1234',
    });
  });

  it('missing settings fields fall back to defaults', () => {
    const raw = validRaw();
    raw.settings = {};
    const result = parseRaw(raw);
    expect(result.ok && result.data.settings).toEqual(DEFAULT_SETTINGS);
  });

  it.each([undefined, null, 'x', []])('settings %j (not an object) → invalid field', (v) => {
    expect(errorOf({ ...validRaw(), settings: v })).toBe(BACKUP_ERRORS.invalidField('settings'));
  });
});

describe('parseBackup — progress and garage', () => {
  it.each([
    ['progress', null],
    ['progress', []],
    ['progress.unlockedLevelIds', 'l1'],
    ['progress.unlockedLevelIds', ['l1', 'l9']],
    ['progress.unlockedLevelIds', [1]],
    ['progress.completedRaces', -1],
    ['progress.completedRaces', 1.5],
    ['progress.completedRaces', '3'],
  ])('%s = %j → invalid field', (field, value) => {
    const raw = validRaw();
    if (field === 'progress') raw.progress = value;
    else (raw.progress as Record<string, unknown>)[field.split('.')[1]!] = value;
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.invalidField(field));
  });

  it.each([
    ['garage', 'x'],
    ['garage.earnedRewardIds', null],
    ['garage.earnedRewardIds', ['a', 2]],
    ['garage.stripe', 3],
    ['garage.stripe', undefined],
    ['garage.sticker', false],
    ['garage.horn', null],
    ['garage.horn', ''],
  ])('%s = %j → invalid field', (field, value) => {
    const raw = validRaw();
    if (field === 'garage') raw.garage = value;
    else (raw.garage as Record<string, unknown>)[field.split('.')[1]!] = value;
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.invalidField(field));
  });
});

describe('parseBackup — words', () => {
  it.each([undefined, null, {}, 'x'])('words %j (not an array) → invalid field', (v) => {
    expect(errorOf({ ...validRaw(), words: v })).toBe(BACKUP_ERRORS.invalidField('words'));
  });

  it('a word that is not an object → message names the word', () => {
    const raw = validRaw();
    words(raw)[1] = 'auto' as unknown as Record<string, unknown>;
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.wordInvalid(2));
  });

  it('unknown levelId → message names the word and the level', () => {
    const raw = validRaw();
    words(raw)[1]!.levelId = 'l5';
    const error = errorOf(raw);
    expect(error).toBe(BACKUP_ERRORS.wordUnknownLevel(2, 'l5'));
    expect(error).toContain('Reč br. 2');
    expect(error).toContain('l5');
  });

  it.each([undefined, null, 3])('levelId %j → unknown level message', (v) => {
    const raw = validRaw();
    words(raw)[0]!.levelId = v;
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.wordUnknownLevel(1, String(v)));
  });

  it.each([undefined, null, '', '   ', 7])('text %j → "word has no text" message', (v) => {
    const raw = validRaw();
    words(raw)[0]!.text = v;
    const error = errorOf(raw);
    expect(error).toBe(BACKUP_ERRORS.wordNoText(1));
    expect(error).toMatch(/Reč br\. 1 nema tekst/);
  });

  it.each([
    ['id', ''],
    ['id', 5],
    ['passPhrases', 'pa'],
    ['passPhrases', ['pa', 1]],
    ['order', -1],
    ['order', 0.5],
    ['order', '0'],
    ['image', null],
    ['image', { kind: 'media', mediaId: 'm1' }],
    ['image', { kind: 'emoji' }],
    ['image', { kind: 'emoji', emoji: '' }],
    ['image', { kind: 'dataUrl' }],
    ['audioDataUrl', 5],
  ])('%s = %j → message names the word and the field', (field, value) => {
    const raw = validRaw();
    words(raw)[0]![field] = value;
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.wordInvalidField(1, field));
  });

  it('image data URL that does not start with "data:" → error', () => {
    const raw = validRaw();
    words(raw)[1]!.image = { kind: 'dataUrl', dataUrl: 'https://example.com/a.jpg' };
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.wordInvalidDataUrl(2, 'image.dataUrl'));
  });

  it('audio data URL that does not start with "data:" → error', () => {
    const raw = validRaw();
    words(raw)[1]!.audioDataUrl = 'blob:http://localhost/123';
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.wordInvalidDataUrl(2, 'audioDataUrl'));
  });

  it('duplicate word id → error', () => {
    const raw = validRaw();
    words(raw)[1]!.id = 'l3-pas';
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.wordDuplicateId(2, 'l3-pas'));
  });
});

describe('parseBackup — stats', () => {
  it.each([undefined, null, {}])('stats %j (not an array) → invalid field', (v) => {
    expect(errorOf({ ...validRaw(), stats: v })).toBe(BACKUP_ERRORS.invalidField('stats'));
  });

  it('a stat that is not an object → message names the stat', () => {
    const raw = validRaw();
    stats(raw)[0] = null as unknown as Record<string, unknown>;
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.statInvalid(1));
  });

  it.each(['shown', 'recognized', 'confirmed'])('negative %s → message names the problem', (f) => {
    const raw = validRaw();
    stats(raw)[1]![f] = -2;
    const error = errorOf(raw);
    expect(error).toBe(BACKUP_ERRORS.statNegative(2, f));
    expect(error).toContain('Statistika br. 2');
    expect(error).toContain(f);
    expect(error).toMatch(/negativ/);
  });

  it.each([
    ['wordId', ''],
    ['wordId', undefined],
    ['date', '30.12.2026'],
    ['date', 20261230],
    ['shown', 1.5],
    ['recognized', '1'],
    ['confirmed', null],
    ['shown', Number.MAX_SAFE_INTEGER + 2],
    ['lastSuccessAt', 5],
    ['lastSuccessAt', undefined],
  ])('%s = %j → message names the stat and the field', (field, value) => {
    const raw = validRaw();
    stats(raw)[0]![field] = value;
    expect(errorOf(raw)).toBe(BACKUP_ERRORS.statInvalidField(1, field));
  });
});

describe('BACKUP_ERRORS', () => {
  it('all messages are non-empty Serbian sentences', () => {
    const messages = [
      BACKUP_ERRORS.invalidJson,
      BACKUP_ERRORS.notBackup,
      BACKUP_ERRORS.unsupportedVersion,
      BACKUP_ERRORS.invalidField('words'),
      BACKUP_ERRORS.wordInvalid(1),
      BACKUP_ERRORS.wordUnknownLevel(1, 'l9'),
      BACKUP_ERRORS.wordNoText(1),
      BACKUP_ERRORS.wordInvalidField(1, 'order'),
      BACKUP_ERRORS.wordInvalidDataUrl(1, 'audioDataUrl'),
      BACKUP_ERRORS.wordDuplicateId(2, 'a'),
      BACKUP_ERRORS.statInvalid(1),
      BACKUP_ERRORS.statNegative(1, 'shown'),
      BACKUP_ERRORS.statInvalidField(1, 'date'),
    ];
    for (const m of messages) expect(m).toMatch(/^\S.*\.$/);
  });
});
