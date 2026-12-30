// Backup in the parent area (#/roditelj/backup, PRD §3.4, architecture §10, §12.1), section "Backup":
// "Izvezi" downloads everything (words with photos and recordings as data URLs, settings, progress,
// garage, statistics) as trka-reci-YYYY-MM-DD.trka.json; "Uvezi" reads such a file, validates it fully
// (parseBackup, data URLs decoded), asks "Ovo će zameniti sve postojeće podatke" and only then replaces
// all data (settingsStore.save + repo.replaceAll in one transaction) and reloads the signals. Any error
// is shown inline and leaves the data untouched. Below it: the section "Uvoz iz Govornog trenera"
// (GtbImportSection, .gtb import).
import { useCallback, useState } from 'preact/hooks';
import { PARENT_HOME_HASH } from '../../../app/router';
import { useServices } from '../../../app/services';
import { loadState, settings } from '../../../app/state';
import { buildBackup, parseBackup, type BackupFile } from '../../../core/backup/backupFormat';
import type { RepositorySnapshot } from '../../../storage/repository';
import { BackButton } from '../../components/BackButton';
import { strings } from '../../strings';
import {
  applyBackup,
  backupFileName,
  backupToSnapshot,
  downloadText,
  snapshotToBackup,
} from './backupTransfer';
import { ConfirmDialog } from './ConfirmDialog';
import { GtbImportSection } from './GtbImportSection';
import './parent.css';
import './BackupScreen.css';

const t = strings.parentBackup;

/** A validated backup with its media already decoded, waiting for the parent's confirmation. */
interface PendingImport {
  file: BackupFile;
  snapshot: RepositorySnapshot;
}

type Busy = 'export' | 'import' | null;

export function BackupScreen() {
  const services = useServices();
  const { repo, settingsStore, clock } = services;
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);

  const clearMessages = () => {
    setError(null);
    setStatus(null);
  };

  const exportBackup = async () => {
    clearMessages();
    setBusy('export');
    try {
      const now = clock.now();
      const snapshot = await snapshotToBackup(await repo.exportAll());
      const file = buildBackup(snapshot, settings.peek(), now);
      const name = backupFileName(now);
      downloadText(name, JSON.stringify(file));
      setStatus(t.exported(name));
    } catch (e) {
      console.error(e);
      setError(t.exportFailed);
    } finally {
      setBusy(null);
    }
  };

  /** A chosen file: read, validate and decode everything; ask for confirmation only if all is fine. */
  const pickFile = async (input: HTMLInputElement) => {
    const chosen = input.files?.[0];
    // Choosing the same file again must fire `change` again.
    input.value = '';
    if (!chosen) return;
    clearMessages();
    setBusy('import');
    try {
      let text: string;
      try {
        text = await chosen.text();
      } catch (e) {
        console.error(e);
        setError(t.readFailed);
        return;
      }
      const result = parseBackup(text);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      let snapshot: RepositorySnapshot;
      try {
        snapshot = backupToSnapshot(result.data, { now: clock.now() });
      } catch (e) {
        console.error(e);
        setError(t.mediaInvalid);
        return;
      }
      setPending({ file: result.data, snapshot });
    } finally {
      setBusy(null);
    }
  };

  const cancelImport = useCallback(() => {
    setPending(null);
    setStatus(t.importCancelled);
  }, []);

  const confirmImport = async () => {
    if (!pending) return;
    const { file, snapshot } = pending;
    setPending(null);
    clearMessages();
    setBusy('import');
    try {
      await applyBackup({ repo, settingsStore }, snapshot, file.settings);
    } catch (e) {
      console.error(e);
      setError(t.importFailed);
      setBusy(null);
      return;
    }
    try {
      // Settings, progress, garage and word counts as stored now.
      await loadState({ repo, settingsStore });
    } catch (e) {
      console.error(e);
    }
    setStatus(t.imported(snapshot.words.length));
    setBusy(null);
  };

  return (
    <section
      class="parent-screen parent-backup"
      data-testid="parent-backup"
      aria-labelledby="parent-backup-title"
    >
      <header class="parent-screen__header">
        <BackButton to={PARENT_HOME_HASH} />
        <h1 id="parent-backup-title" class="parent-screen__title">
          {t.title}
        </h1>
      </header>

      <section class="parent-backup__section" aria-labelledby="parent-backup-section-title">
        <h2 id="parent-backup-section-title" class="parent-backup__subtitle">
          {t.backup}
        </h2>
        <p class="parent-screen__note">{t.backupHint}</p>
        <div class="parent-backup__actions">
          <button
            type="button"
            class="parent-screen__button parent-screen__button--primary"
            disabled={busy !== null}
            onClick={() => void exportBackup()}
          >
            {t.export}
          </button>
          <label class="parent-screen__button parent-backup__file">
            {t.import}
            <input
              class="parent-backup__file-input"
              type="file"
              accept=".json,.trka.json"
              disabled={busy !== null}
              aria-describedby="parent-backup-import-hint"
              onChange={(e) => void pickFile(e.currentTarget)}
            />
          </label>
        </div>
        <p id="parent-backup-import-hint" class="parent-screen__note">
          {t.importHint}
        </p>
        {busy && (
          <p class="parent-screen__note" data-testid="backup-busy">
            {busy === 'export' ? t.exporting : t.importing}
          </p>
        )}
        {error && (
          <p class="parent-screen__alert" role="alert">
            {error}
          </p>
        )}
        <p class="parent-backup__status" role="status">
          {status ?? ''}
        </p>
      </section>

      <GtbImportSection />

      {pending && (
        <ConfirmDialog
          title={t.confirmTitle}
          text={t.confirmText}
          confirmLabel={t.confirmImport}
          cancelLabel={t.cancel}
          testId="confirm-import"
          onConfirm={() => void confirmImport()}
          onCancel={cancelImport}
        />
      )}
    </section>
  );
}
