// Import from "Govorni trener" (architecture §12.2, PRD §3.4, §7): the bridge between the pure .gtb
// format of core/gtb (media as URL strings) and the repository (Blobs). parseGtb → word drafts →
// drafts whose normalized text already exists in the level are skipped → every picture and recording
// is prepared first (data URL → Blob, http(s) → fetch; a failure gives the 🖼️ emoji / no recording
// and is counted) → all new words and media are written in ONE transaction (repo.importWords) at the
// end of the level. An invalid file changes nothing.
import { gtbToWordDrafts, parseGtb, type GtbWordDraft } from '../../../core/gtb/gtbFormat';
import type { LevelId, MediaRecord, Word } from '../../../core/model';
import { normalize } from '../../../core/text/normalize';
import { DEFAULT_MIME_TYPE, dataUrlToBlob } from '../../../platform/media/dataUrl';
import type { Repository } from '../../../storage/repository';
import { MISSING_IMAGE_EMOJI } from '../../components/WordImage';
import { nextOrder } from './wordForm';

/** Counts shown to the parent: "Uvezeno: N, preskočeno (već postoji): M, bez slike/snimka: K." */
export interface GtbImportReport {
  /** New words written to the level. */
  imported: number;
  /** Cards skipped because a word with the same normalized text exists (in the level or earlier in the file). */
  skipped: number;
  /** Imported words whose picture or recording (given in the file) could not be loaded. */
  missing: number;
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** How long one http(s) download may take before it counts as failed. */
export const MEDIA_FETCH_TIMEOUT_MS = 15_000;

export interface MediaLoadOptions {
  /** Default: the browser's `fetch`. */
  fetchFn?: FetchFn;
  timeoutMs?: number;
}

/**
 * Splits the drafts into the ones to import and the number skipped: a draft is skipped when its
 * normalized text equals the one of an existing word or of an earlier draft of the same file.
 */
export function planGtbImport(
  drafts: readonly GtbWordDraft[],
  existing: readonly Pick<Word, 'text'>[],
): { drafts: GtbWordDraft[]; skipped: number } {
  const seen = new Set(existing.map((w) => normalize(w.text)));
  const kept: GtbWordDraft[] = [];
  for (const d of drafts) {
    const key = normalize(d.text);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(d);
  }
  return { drafts: kept, skipped: drafts.length - kept.length };
}

/** Whether a Blob of MIME type `type` can be used as a picture / recording. */
function acceptsType(kind: MediaRecord['kind'], type: string): boolean {
  const t = type.split(';')[0].trim().toLowerCase();
  if (t === '' || t === DEFAULT_MIME_TYPE) return true;
  if (kind === 'image') return t.startsWith('image/');
  // Some recorders label audio-only WebM as video/webm.
  return t.startsWith('audio/') || t.startsWith('video/');
}

const isDataUrl = (url: string) => /^data:/i.test(url);

/**
 * The Blob of a picture or recording URL from a .gtb file: a data URL is decoded, an http(s) URL is
 * downloaded (no cookies, with a timeout). Returns null when it cannot be used (broken data URL,
 * network error, non-2xx status, empty body or a type that is not an image / audio).
 */
export async function loadMediaBlob(
  url: string,
  kind: MediaRecord['kind'],
  {
    fetchFn = (u, init) => fetch(u, init),
    timeoutMs = MEDIA_FETCH_TIMEOUT_MS,
  }: MediaLoadOptions = {},
): Promise<Blob | null> {
  let blob: Blob;
  if (isDataUrl(url)) {
    try {
      blob = dataUrlToBlob(url);
    } catch {
      return null;
    }
  } else {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(url, { credentials: 'omit', signal: controller.signal });
      if (!response.ok) return null;
      blob = await response.blob();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return blob.size > 0 && acceptsType(kind, blob.type) ? blob : null;
}

export interface PrepareOptions extends MediaLoadOptions {
  levelId: LevelId;
  /** `order` of the first new word (the end of the level). */
  startOrder: number;
  /** Time of the import in ms (`createdAt` of the media). */
  now: number;
  /** New word / media id (default `crypto.randomUUID`). */
  newId?: () => string;
}

export interface PreparedImport {
  words: Word[];
  media: MediaRecord[];
  /** Words whose picture or recording could not be loaded. */
  missing: number;
}

/**
 * New words (in draft order, `order` from `startOrder` on) with all their media loaded. A missing or
 * unusable picture becomes `MISSING_IMAGE_EMOJI`; an unusable recording is left out. Never throws
 * for a bad media URL — nothing is written here.
 */
export async function prepareGtbImport(
  drafts: readonly GtbWordDraft[],
  { levelId, startOrder, now, newId = () => crypto.randomUUID(), ...load }: PrepareOptions,
): Promise<PreparedImport> {
  const createdAt = new Date(now).toISOString();
  const loaded = await Promise.all(
    drafts.map(async (d) => ({
      draft: d,
      image: d.imageUrl ? await loadMediaBlob(d.imageUrl, 'image', load) : null,
      audio: d.audioUrl ? await loadMediaBlob(d.audioUrl, 'audio', load) : null,
    })),
  );
  const media: MediaRecord[] = [];
  const store = (blob: Blob, kind: MediaRecord['kind']): string => {
    const id = newId();
    media.push({ id, kind, mimeType: blob.type || DEFAULT_MIME_TYPE, blob, createdAt });
    return id;
  };
  let missing = 0;
  const words = loaded.map(({ draft, image, audio }, i): Word => {
    if ((draft.imageUrl && !image) || (draft.audioUrl && !audio)) missing++;
    const word: Word = {
      id: newId(),
      levelId,
      text: draft.text,
      passPhrases: [...draft.passPhrases],
      order: startOrder + i,
      image: image
        ? { kind: 'media', mediaId: store(image, 'image') }
        : { kind: 'emoji', emoji: MISSING_IMAGE_EMOJI },
    };
    if (audio) word.recordingId = store(audio, 'audio');
    return word;
  });
  return { words, media, missing };
}

export interface ImportGtbOptions extends MediaLoadOptions {
  levelId: LevelId;
  /** Also import the easy cards (word, picture, recording; no pass phrases). */
  includeEasy: boolean;
  now: number;
  newId?: () => string;
}

export type ImportGtbResult = { ok: true; report: GtbImportReport } | { ok: false; error: string };

/**
 * The whole import of a .gtb file's `text` into `levelId`. An invalid file → `{ ok: false, error }`
 * (the parser's message) and nothing is written. A failed repository write rejects (nothing is
 * written either: `importWords` is one transaction).
 */
export async function importGtb(
  repo: Repository,
  text: string,
  { levelId, includeEasy, ...rest }: ImportGtbOptions,
): Promise<ImportGtbResult> {
  const parsed = parseGtb(text);
  if (!parsed.ok) return parsed;
  const existing = await repo.listWords(levelId);
  const plan = planGtbImport(gtbToWordDrafts(parsed.data, { includeEasy }), existing);
  const prepared = await prepareGtbImport(plan.drafts, {
    ...rest,
    levelId,
    startOrder: nextOrder(existing),
  });
  if (prepared.words.length > 0) await repo.importWords(prepared.words, prepared.media);
  return {
    ok: true,
    report: { imported: prepared.words.length, skipped: plan.skipped, missing: prepared.missing },
  };
}
