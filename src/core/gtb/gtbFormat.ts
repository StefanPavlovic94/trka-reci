// .gtb format (import from "Govorni trener"): parse/validate and map cards to word drafts
// (architecture §12.2, PRD §7). Pure: media stay as URL strings (data URL or http(s));
// fetching and Blob conversion are done by the UI.

export const GTB_APP = 'govorni-trener';
export const GTB_FORMAT = 'gtb-json';
export const GTB_VERSION = 1;

/** Which card list a card comes from. */
export type GtbCardKind = 'speech' | 'easy';

const CARD_LABEL: Record<GtbCardKind, string> = { speech: 'Kartica', easy: 'Laka kartica' };

/**
 * Error messages returned by `parseGtb` (Serbian). The UI shows `result.error` as is; the messages
 * live here because core must not import `ui/strings.ts`.
 */
export const GTB_ERRORS = {
  invalidJson: 'Fajl nije ispravan JSON.',
  notGtb: 'Fajl nije iz aplikacije Govorni trener.',
  unsupportedFormat: 'Nepodržan format fajla. Očekuje se izvoz kartica iz Govornog trenera.',
  unsupportedVersion: 'Nepodržana verzija fajla.',
  noSpeechCards: 'Fajl nema listu kartica za govor („speechCards“).',
  invalidEasyCards: 'Lista lakih kartica („easyCards“) nije ispravna.',
  cardInvalid: (kind: GtbCardKind, n: number) => `${CARD_LABEL[kind]} br. ${n} nije ispravna.`,
  cardNoWord: (kind: GtbCardKind, n: number) => `${CARD_LABEL[kind]} br. ${n} nema reč.`,
  cardInvalidPassPhrases: (n: number) =>
    `Kartica br. ${n}: lista za prolaz („passPhrases“) nije ispravna.`,
} as const;

/** A speech card: imported with its word, picture, recording and pass-phrase list. */
export interface GtbSpeechCard {
  id: string;
  word: string;
  /** data URL or http(s) address; absent when the card has none (or an unsupported one). */
  imageUrl?: string;
  audioUrl?: string;
  /** Trimmed, without empty entries. */
  passPhrases: string[];
  order: number;
}

/** An easy card: optionally imported with its word, picture and recording (no pass phrases). */
export interface GtbEasyCard {
  id: string;
  word: string;
  imageUrl?: string;
  audioUrl?: string;
  /** Kept for completeness; never used as a pass-phrase list. */
  soundText?: string;
  order: number;
}

/** Validated contents of a .gtb file. */
export interface GtbFile {
  app: typeof GTB_APP;
  format: typeof GTB_FORMAT;
  version: typeof GTB_VERSION;
  speechCards: GtbSpeechCard[];
  easyCards: GtbEasyCard[];
}

export type ParseGtbResult = { ok: true; data: GtbFile } | { ok: false; error: string };

/** A word to be created by the import (level, id and order are chosen by the UI). */
export interface GtbWordDraft {
  text: string;
  /** Speech cards: the card's list; easy cards: always empty. */
  passPhrases: string[];
  imageUrl?: string;
  audioUrl?: string;
  source: GtbCardKind;
}

/** Parses and fully validates a .gtb file. Never throws. */
export function parseGtb(text: string): ParseGtbResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail(GTB_ERRORS.invalidJson);
  }
  try {
    return { ok: true, data: validateGtb(raw) };
  } catch (e) {
    if (e instanceof GtbError) return fail(e.message);
    throw e;
  }
}

/**
 * Maps cards to word drafts: speech cards sorted by `order`, then (with `includeEasy`) easy cards
 * sorted by `order`. Sorting is stable. The output shares no objects with the input.
 */
export function gtbToWordDrafts(
  gtb: GtbFile,
  options: { includeEasy?: boolean } = {},
): GtbWordDraft[] {
  const speech = sortByOrder(gtb.speechCards).map((c) => draft(c, [...c.passPhrases], 'speech'));
  if (!options.includeEasy) return speech;
  const easy = sortByOrder(gtb.easyCards).map((c) => draft(c, [], 'easy'));
  return [...speech, ...easy];
}

class GtbError extends Error {}

function fail(error: string): ParseGtbResult {
  return { ok: false, error };
}

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new GtbError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const MEDIA_URL = /^(data:|https?:\/\/)/i;

/** A usable media URL (data URL or http(s)), trimmed; anything else is treated as "no media". */
function mediaUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const url = value.trim();
  return MEDIA_URL.test(url) ? url : undefined;
}

function validateGtb(raw: unknown): GtbFile {
  check(isRecord(raw) && raw.app === GTB_APP, GTB_ERRORS.notGtb);
  check(raw.format === GTB_FORMAT, GTB_ERRORS.unsupportedFormat);
  check(raw.version === GTB_VERSION, GTB_ERRORS.unsupportedVersion);
  check(Array.isArray(raw.speechCards), GTB_ERRORS.noSpeechCards);
  const easyRaw = raw.easyCards ?? [];
  check(Array.isArray(easyRaw), GTB_ERRORS.invalidEasyCards);
  return {
    app: GTB_APP,
    format: GTB_FORMAT,
    version: GTB_VERSION,
    speechCards: raw.speechCards.map((c: unknown, i: number) => validateSpeechCard(c, i)),
    easyCards: easyRaw.map((c: unknown, i: number) => validateEasyCard(c, i)),
  };
}

/** Fields shared by both card kinds; `index` is 0-based (messages use 1-based numbers). */
function validateCommon(raw: unknown, kind: GtbCardKind, index: number) {
  const n = index + 1;
  check(isRecord(raw), GTB_ERRORS.cardInvalid(kind, n));
  const word = typeof raw.word === 'string' ? raw.word.trim() : '';
  check(word !== '', GTB_ERRORS.cardNoWord(kind, n));
  const card: Pick<GtbSpeechCard, 'id' | 'word' | 'imageUrl' | 'audioUrl' | 'order'> = {
    id: typeof raw.id === 'string' ? raw.id : '',
    word,
    // A missing or invalid order falls back to the card's position in the list.
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : index,
  };
  const imageUrl = mediaUrl(raw.imageUrl);
  if (imageUrl) card.imageUrl = imageUrl;
  const audioUrl = mediaUrl(raw.audioUrl);
  if (audioUrl) card.audioUrl = audioUrl;
  return { raw, card };
}

function validateSpeechCard(value: unknown, index: number): GtbSpeechCard {
  const { raw, card } = validateCommon(value, 'speech', index);
  const phrases = raw.passPhrases ?? [];
  check(Array.isArray(phrases), GTB_ERRORS.cardInvalidPassPhrases(index + 1));
  const passPhrases = phrases
    .filter((p: unknown): p is string => typeof p === 'string')
    .map((p) => p.trim())
    .filter((p) => p !== '');
  return { ...card, passPhrases };
}

function validateEasyCard(value: unknown, index: number): GtbEasyCard {
  const { raw, card } = validateCommon(value, 'easy', index);
  return typeof raw.soundText === 'string' ? { ...card, soundText: raw.soundText } : card;
}

function sortByOrder<T extends { order: number }>(cards: readonly T[]): T[] {
  return [...cards].sort((a, b) => a.order - b.order);
}

function draft(
  card: GtbSpeechCard | GtbEasyCard,
  passPhrases: string[],
  source: GtbCardKind,
): GtbWordDraft {
  const result: GtbWordDraft = { text: card.word, passPhrases, source };
  if (card.imageUrl) result.imageUrl = card.imageUrl;
  if (card.audioUrl) result.audioUrl = card.audioUrl;
  return result;
}
