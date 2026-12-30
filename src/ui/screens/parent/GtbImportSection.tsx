// Section "Uvoz iz Govornog trenera" of the BackupScreen (PRD §3.4, §7, architecture §12.2): the parent
// chooses a .gtb file, the target level and whether the easy cards come too, then "Uvezi" runs the
// whole import (gtbImport.importGtb: validate → skip existing words → load media → one transaction)
// and shows the report "Uvezeno: N, preskočeno (već postoji): M, bez slike/snimka: K.". An invalid
// file shows the parser's message and changes nothing.
import { useState } from 'preact/hooks';
import { useServices } from '../../../app/services';
import { refreshWordCounts } from '../../../app/state';
import { LEVELS } from '../../../core/content/defaultContent';
import type { LevelId } from '../../../core/model';
import { strings } from '../../strings';
import { importGtb } from './gtbImport';
import './parent.css';
import './BackupScreen.css';

const t = strings.parentGtb;

/** Cards of "Govorni trener" are words with a picture: level 3 ("Reči sa slike") by default. */
export const DEFAULT_GTB_LEVEL: LevelId = 'l3';

export function GtbImportSection() {
  const { repo, clock } = useServices();
  const [file, setFile] = useState<File | null>(null);
  const [levelId, setLevelId] = useState<LevelId>(DEFAULT_GTB_LEVEL);
  const [includeEasy, setIncludeEasy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const pickFile = (input: HTMLInputElement) => {
    const chosen = input.files?.[0] ?? null;
    // Choosing the same file again must fire `change` again.
    input.value = '';
    if (!chosen) return;
    setFile(chosen);
    setError(null);
    setStatus(null);
  };

  const runImport = async () => {
    if (!file || busy) return;
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      let text: string;
      try {
        text = await file.text();
      } catch (e) {
        console.error(e);
        setError(t.readFailed);
        return;
      }
      let result: Awaited<ReturnType<typeof importGtb>>;
      try {
        result = await importGtb(repo, text, { levelId, includeEasy, now: clock.now() });
      } catch (e) {
        console.error(e);
        setError(t.importFailed);
        return;
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const { imported, skipped, missing } = result.report;
      setStatus(t.report(imported, skipped, missing));
      try {
        await refreshWordCounts(repo);
      } catch (e) {
        console.error(e);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      class="parent-backup__section parent-gtb"
      data-testid="parent-gtb"
      aria-labelledby="parent-gtb-title"
    >
      <h2 id="parent-gtb-title" class="parent-backup__subtitle">
        {t.title}
      </h2>
      <p class="parent-screen__note">{t.hint}</p>

      <div class="parent-backup__actions">
        <label class="parent-screen__button parent-backup__file">
          {t.chooseFile}
          <input
            class="parent-backup__file-input"
            type="file"
            accept=".gtb,.json,application/json,application/octet-stream"
            disabled={busy}
            onChange={(e) => pickFile(e.currentTarget)}
          />
        </label>
      </div>
      <p class="parent-screen__note" data-testid="gtb-file">
        {file ? t.chosenFile(file.name) : t.noFile}
      </p>

      <div class="parent-gtb__field">
        <label class="parent-gtb__label" for="gtb-level">
          {t.level}
        </label>
        <select
          id="gtb-level"
          class="parent-gtb__select"
          value={levelId}
          disabled={busy}
          onChange={(e) => setLevelId(e.currentTarget.value as LevelId)}
        >
          {LEVELS.map((level) => (
            <option key={level.id} value={level.id}>
              {`${level.order}. ${level.name}`}
            </option>
          ))}
        </select>
      </div>

      <label class="parent-gtb__check">
        <input
          type="checkbox"
          checked={includeEasy}
          disabled={busy}
          onChange={(e) => setIncludeEasy(e.currentTarget.checked)}
        />
        {t.includeEasy}
      </label>

      <div class="parent-backup__actions">
        <button
          type="button"
          class="parent-screen__button parent-screen__button--primary"
          disabled={!file || busy}
          onClick={() => void runImport()}
        >
          {t.import}
        </button>
      </div>

      {busy && (
        <p class="parent-screen__note" data-testid="gtb-busy">
          {t.importing}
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
  );
}
