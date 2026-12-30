// Backup in the parent area (architecture §12.1): the bridge between the repository (Blobs) and the
// pure .trka.json format of core/backup (data URL strings). Export: repo.exportAll → media as data
// URLs → buildBackup. Import: parseBackup → data URLs back to Blobs (everything prepared before any
// write) → settingsStore.save + repo.replaceAll (one transaction); a failed replaceAll restores the
// previous settings, so a failed import leaves all data as it was.
import type { BackupFile, BackupSnapshot, BackupWord } from '../../../core/backup/backupFormat';
import type { MediaRecord, Settings, Word } from '../../../core/model';
import { localDate } from '../../../core/stats/stats';
import { blobToDataUrl, dataUrlToBlob } from '../../../platform/media/dataUrl';
import type { Repository, RepositorySnapshot } from '../../../storage/repository';
import type { SettingsStore } from '../../../storage/settingsStore';
import { MISSING_IMAGE_EMOJI } from '../../components/WordImage';

/** MIME type of the downloaded backup file. */
export const BACKUP_MIME_TYPE = 'application/json';

/** File name of an export: `trka-reci-YYYY-MM-DD.trka.json` (the device's local day of `now`). */
export function backupFileName(now: number): string {
  return `trka-reci-${localDate(now)}.trka.json`;
}

/**
 * The repository snapshot with every photo and recording inlined as a data URL (input of
 * `buildBackup`). A word whose photo is missing gets `MISSING_IMAGE_EMOJI`; a missing recording is
 * exported as `null`. Media records no word refers to are not exported.
 */
export async function snapshotToBackup(snapshot: RepositorySnapshot): Promise<BackupSnapshot> {
  const media = new Map(snapshot.media.map((m) => [m.id, m]));
  const dataUrlOf = async (id: string | undefined): Promise<string | null> => {
    const record = id === undefined ? undefined : media.get(id);
    if (!record) return null;
    // A Blob without a type (some recorders) is exported with the record's MIME type.
    const { blob, mimeType } = record;
    return blobToDataUrl(blob.type || !mimeType ? blob : new Blob([blob], { type: mimeType }));
  };
  const words = await Promise.all(
    snapshot.words.map(async (w): Promise<BackupWord> => {
      let image: BackupWord['image'];
      if (w.image.kind === 'emoji') {
        image = { kind: 'emoji', emoji: w.image.emoji };
      } else {
        const dataUrl = await dataUrlOf(w.image.mediaId);
        image = dataUrl
          ? { kind: 'dataUrl', dataUrl }
          : { kind: 'emoji', emoji: MISSING_IMAGE_EMOJI };
      }
      return {
        id: w.id,
        levelId: w.levelId,
        text: w.text,
        passPhrases: [...w.passPhrases],
        order: w.order,
        image,
        audioDataUrl: await dataUrlOf(w.recordingId),
      };
    }),
  );
  return {
    words,
    stats: snapshot.stats.map((s) => ({ ...s })),
    progress: snapshot.progress,
    garage: snapshot.garage,
  };
}

export interface ToSnapshotOptions {
  /** Time of the import in ms (`createdAt` of the restored media). */
  now: number;
  /** New media id (default `crypto.randomUUID`). */
  newId?: () => string;
}

/**
 * A parsed backup as a repository snapshot: every data URL becomes a new MediaRecord (Blob with the
 * data URL's MIME type). Throws when a data URL cannot be decoded (e.g. broken base64) — call it
 * before writing anything.
 */
export function backupToSnapshot(
  file: BackupFile,
  { now, newId = () => crypto.randomUUID() }: ToSnapshotOptions,
): RepositorySnapshot {
  const createdAt = new Date(now).toISOString();
  const media: MediaRecord[] = [];
  const store = (dataUrl: string, kind: MediaRecord['kind']): string => {
    const blob = dataUrlToBlob(dataUrl);
    const id = newId();
    media.push({ id, kind, mimeType: blob.type, blob, createdAt });
    return id;
  };
  const words = file.words.map((w): Word => {
    const word: Word = {
      id: w.id,
      levelId: w.levelId,
      text: w.text,
      passPhrases: [...w.passPhrases],
      order: w.order,
      image:
        w.image.kind === 'emoji'
          ? { kind: 'emoji', emoji: w.image.emoji }
          : { kind: 'media', mediaId: store(w.image.dataUrl, 'image') },
    };
    if (w.audioDataUrl !== null) word.recordingId = store(w.audioDataUrl, 'audio');
    return word;
  });
  return {
    words,
    media,
    stats: file.stats.map((s) => ({ ...s })),
    progress: {
      unlockedLevelIds: [...file.progress.unlockedLevelIds],
      completedRaces: file.progress.completedRaces,
    },
    garage: { ...file.garage, earnedRewardIds: [...file.garage.earnedRewardIds] },
  };
}

/**
 * Replaces all data with a prepared import: the settings first (synchronous, may throw on quota),
 * then the repository in one transaction. If the repository write fails, the previous settings are
 * stored again and the error is rethrown, so nothing changes. Returns the stored settings.
 */
export async function applyBackup(
  services: { repo: Repository; settingsStore: SettingsStore },
  snapshot: RepositorySnapshot,
  settings: Settings,
): Promise<Settings> {
  const { repo, settingsStore } = services;
  const previous = settingsStore.load();
  const stored = settingsStore.save(settings);
  try {
    await repo.replaceAll(snapshot);
  } catch (e) {
    try {
      settingsStore.save(previous);
    } catch (restoreError) {
      console.error(restoreError);
    }
    throw e;
  }
  return stored;
}

/** Lets the browser download `text` as a file called `name` (an object URL clicked through `<a download>`). */
export function downloadText(name: string, text: string, type = BACKUP_MIME_TYPE): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Revoked later: some browsers (Safari) start reading the URL only after click() returns.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
