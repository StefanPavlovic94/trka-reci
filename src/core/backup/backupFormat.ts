// .trka.json backup format: build and parse/validate (architecture §12.1).
// Pure: no Blob/File — images and recordings travel as data URL strings
// (conversion lives in platform/media/dataUrl.ts).
import { LEVELS } from '../content/defaultContent';
import type { Garage, LevelId, Progress, Settings, StatBucket } from '../model';
import { sanitizeSettings } from '../settings/settings';

export const BACKUP_APP = 'trka-reci';
export const BACKUP_FORMAT = 'trka-backup';
export const BACKUP_VERSION = 1;

/**
 * Error messages returned by `parseBackup` (Serbian). The UI shows `result.error` as is; the messages
 * live here because core must not import `ui/strings.ts`.
 */
export const BACKUP_ERRORS = {
  invalidJson: 'Fajl nije ispravan JSON.',
  notBackup: 'Ovo nije backup igre Trka reči.',
  unsupportedVersion: 'Nepodržana verzija backupa. Ova verzija igre čita samo verziju 1.',
  invalidField: (field: string) => `Backup je oštećen: polje „${field}“ nije ispravno.`,
  wordInvalid: (n: number) => `Reč br. ${n} nije ispravna.`,
  wordUnknownLevel: (n: number, levelId: string) => `Reč br. ${n} ima nepoznat nivo „${levelId}“.`,
  wordNoText: (n: number) => `Reč br. ${n} nema tekst.`,
  wordInvalidField: (n: number, field: string) => `Reč br. ${n}: polje „${field}“ nije ispravno.`,
  wordInvalidDataUrl: (n: number, field: string) =>
    `Reč br. ${n}: polje „${field}“ nije data URL (mora počinjati sa „data:“).`,
  wordDuplicateId: (n: number, id: string) => `Reč br. ${n} ima isti id („${id}“) kao ranija reč.`,
  statInvalid: (n: number) => `Statistika br. ${n} nije ispravna.`,
  statNegative: (n: number, field: string) =>
    `Statistika br. ${n}: „${field}“ ne sme biti negativan broj.`,
  statInvalidField: (n: number, field: string) =>
    `Statistika br. ${n}: polje „${field}“ nije ispravno.`,
} as const;

/** Word image in a backup: an emoji, or the image itself as a data URL. */
export type BackupWordImage =
  { kind: 'emoji'; emoji: string } | { kind: 'dataUrl'; dataUrl: string };

/** A Word with its media inlined as data URLs (instead of mediaId/recordingId). */
export interface BackupWord {
  id: string;
  levelId: LevelId;
  text: string;
  passPhrases: string[];
  order: number;
  image: BackupWordImage;
  /** The parent's voice recording as a data URL, or null. */
  audioDataUrl: string | null;
}

/** Repository snapshot with media already converted to data URLs (input of `buildBackup`). */
export interface BackupSnapshot {
  words: BackupWord[];
  stats: StatBucket[];
  progress: Progress;
  garage: Garage;
}

/** Contents of a .trka.json file. */
export interface BackupFile extends BackupSnapshot {
  app: typeof BACKUP_APP;
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  /** ISO timestamp of the export. */
  exportedAt: string;
  settings: Settings;
}

export type ParseBackupResult = { ok: true; data: BackupFile } | { ok: false; error: string };

/** Builds the backup file contents; `now` is the export time in ms. Inputs are copied, not shared. */
export function buildBackup(snapshot: BackupSnapshot, settings: Settings, now: number): BackupFile {
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    settings: { ...settings },
    progress: copyProgress(snapshot.progress),
    garage: copyGarage(snapshot.garage),
    words: snapshot.words.map(copyWord),
    stats: snapshot.stats.map((s) => ({ ...s })),
  };
}

/** Parses and fully validates a .trka.json file. Never throws. */
export function parseBackup(text: string): ParseBackupResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail(BACKUP_ERRORS.invalidJson);
  }
  try {
    return { ok: true, data: validateBackup(raw) };
  } catch (e) {
    if (e instanceof BackupError) return fail(e.message);
    throw e;
  }
}

class BackupError extends Error {}

function fail(error: string): ParseBackupResult {
  return { ok: false, error };
}

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new BackupError(message);
}

const LEVEL_IDS: readonly string[] = LEVELS.map((l) => l.id);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('data:');
}

function isLevelId(value: unknown): value is LevelId {
  return typeof value === 'string' && LEVEL_IDS.includes(value);
}

function validateBackup(raw: unknown): BackupFile {
  check(
    isRecord(raw) && raw.app === BACKUP_APP && raw.format === BACKUP_FORMAT,
    BACKUP_ERRORS.notBackup,
  );
  check(raw.version === BACKUP_VERSION, BACKUP_ERRORS.unsupportedVersion);
  check(
    typeof raw.exportedAt === 'string' && !Number.isNaN(Date.parse(raw.exportedAt)),
    BACKUP_ERRORS.invalidField('exportedAt'),
  );
  check(isRecord(raw.settings), BACKUP_ERRORS.invalidField('settings'));
  const progress = validateProgress(raw.progress);
  const garage = validateGarage(raw.garage);

  check(Array.isArray(raw.words), BACKUP_ERRORS.invalidField('words'));
  const seenIds = new Set<string>();
  const words = raw.words.map((w: unknown, i: number) => {
    const word = validateWord(w, i + 1);
    check(!seenIds.has(word.id), BACKUP_ERRORS.wordDuplicateId(i + 1, word.id));
    seenIds.add(word.id);
    return word;
  });

  check(Array.isArray(raw.stats), BACKUP_ERRORS.invalidField('stats'));
  const stats = raw.stats.map((s: unknown, i: number) => validateStat(s, i + 1));

  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: raw.exportedAt,
    settings: sanitizeSettings(raw.settings),
    progress,
    garage,
    words,
    stats,
  };
}

function validateProgress(raw: unknown): Progress {
  check(isRecord(raw), BACKUP_ERRORS.invalidField('progress'));
  const { unlockedLevelIds, completedRaces } = raw;
  check(
    Array.isArray(unlockedLevelIds) && unlockedLevelIds.every(isLevelId),
    BACKUP_ERRORS.invalidField('progress.unlockedLevelIds'),
  );
  check(isCount(completedRaces), BACKUP_ERRORS.invalidField('progress.completedRaces'));
  return { unlockedLevelIds: [...unlockedLevelIds], completedRaces };
}

function validateGarage(raw: unknown): Garage {
  check(isRecord(raw), BACKUP_ERRORS.invalidField('garage'));
  const { earnedRewardIds, stripe, sticker, horn } = raw;
  check(isStringArray(earnedRewardIds), BACKUP_ERRORS.invalidField('garage.earnedRewardIds'));
  check(isNullableString(stripe), BACKUP_ERRORS.invalidField('garage.stripe'));
  check(isNullableString(sticker), BACKUP_ERRORS.invalidField('garage.sticker'));
  check(isNonEmptyString(horn), BACKUP_ERRORS.invalidField('garage.horn'));
  return { earnedRewardIds: [...earnedRewardIds], stripe, sticker, horn };
}

function validateWordImage(raw: unknown, n: number): BackupWordImage {
  check(isRecord(raw), BACKUP_ERRORS.wordInvalidField(n, 'image'));
  if (raw.kind === 'emoji') {
    check(isNonEmptyString(raw.emoji), BACKUP_ERRORS.wordInvalidField(n, 'image'));
    return { kind: 'emoji', emoji: raw.emoji };
  }
  check(
    raw.kind === 'dataUrl' && typeof raw.dataUrl === 'string',
    BACKUP_ERRORS.wordInvalidField(n, 'image'),
  );
  check(isDataUrl(raw.dataUrl), BACKUP_ERRORS.wordInvalidDataUrl(n, 'image.dataUrl'));
  return { kind: 'dataUrl', dataUrl: raw.dataUrl };
}

function validateWord(raw: unknown, n: number): BackupWord {
  check(isRecord(raw), BACKUP_ERRORS.wordInvalid(n));
  const { id, levelId, text, passPhrases, order } = raw;
  check(isNonEmptyString(id), BACKUP_ERRORS.wordInvalidField(n, 'id'));
  check(isLevelId(levelId), BACKUP_ERRORS.wordUnknownLevel(n, String(levelId)));
  check(isNonEmptyString(text), BACKUP_ERRORS.wordNoText(n));
  check(isStringArray(passPhrases), BACKUP_ERRORS.wordInvalidField(n, 'passPhrases'));
  check(isCount(order), BACKUP_ERRORS.wordInvalidField(n, 'order'));
  const image = validateWordImage(raw.image, n);
  // A missing recording is tolerated and read as "no recording".
  const audio = raw.audioDataUrl ?? null;
  check(
    audio === null || typeof audio === 'string',
    BACKUP_ERRORS.wordInvalidField(n, 'audioDataUrl'),
  );
  check(audio === null || isDataUrl(audio), BACKUP_ERRORS.wordInvalidDataUrl(n, 'audioDataUrl'));
  return { id, levelId, text, passPhrases: [...passPhrases], order, image, audioDataUrl: audio };
}

function validateStat(raw: unknown, n: number): StatBucket {
  check(isRecord(raw), BACKUP_ERRORS.statInvalid(n));
  const { wordId, date, lastSuccessAt } = raw;
  check(isNonEmptyString(wordId), BACKUP_ERRORS.statInvalidField(n, 'wordId'));
  check(
    typeof date === 'string' && DATE_PATTERN.test(date),
    BACKUP_ERRORS.statInvalidField(n, 'date'),
  );
  const counts = { shown: 0, recognized: 0, confirmed: 0 };
  for (const field of ['shown', 'recognized', 'confirmed'] as const) {
    const value = raw[field];
    check(!(typeof value === 'number' && value < 0), BACKUP_ERRORS.statNegative(n, field));
    check(isCount(value), BACKUP_ERRORS.statInvalidField(n, field));
    counts[field] = value;
  }
  check(isNullableString(lastSuccessAt), BACKUP_ERRORS.statInvalidField(n, 'lastSuccessAt'));
  return { wordId, date, ...counts, lastSuccessAt };
}

function copyProgress(p: Progress): Progress {
  return { unlockedLevelIds: [...p.unlockedLevelIds], completedRaces: p.completedRaces };
}

function copyGarage(g: Garage): Garage {
  return { ...g, earnedRewardIds: [...g.earnedRewardIds] };
}

function copyWord(w: BackupWord): BackupWord {
  return { ...w, passPhrases: [...w.passPhrases], image: { ...w.image } };
}
