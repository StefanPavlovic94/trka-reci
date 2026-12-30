// Progress of the words in the parent area (#/roditelj/napredak, PRD §3.4, architecture §9.4, §10,
// ADR-0010): a "Danas" / "Ukupno" switch and one table per level with, for every word, how often it was
// shown, recognized and confirmed and the date of its last success. "Obriši statistiku" clears all
// statistics after a confirmation (repo.clearStats).
import { useCallback, useEffect, useState } from 'preact/hooks';
import { PARENT_HOME_HASH } from '../../../app/router';
import { useServices } from '../../../app/services';
import { LEVELS } from '../../../core/content/defaultContent';
import type { LevelId, StatBucket, Word } from '../../../core/model';
import { aggregate, localDate } from '../../../core/stats/stats';
import { BackButton } from '../../components/BackButton';
import { strings } from '../../strings';
import { ConfirmDialog } from './ConfirmDialog';
import {
  buildProgressGroups,
  formatSuccessDate,
  type ProgressPeriod,
  type ProgressRow,
} from './progressView';
import './parent.css';
import './ProgressScreen.css';

const t = strings.parentProgress;

interface Loaded {
  words: Map<LevelId, Word[]>;
  buckets: StatBucket[];
  /** Local day of the device ('YYYY-MM-DD') when the statistics were read. */
  today: string;
}

function StatsRow({ row }: { row: ProgressRow }) {
  return (
    <tr data-testid={`stats-row-${row.wordId}`}>
      <th scope="row" class="progress__word">
        {row.text}
      </th>
      <td data-col="shown">{row.shown}</td>
      <td data-col="recognized">{row.recognized}</td>
      <td data-col="confirmed">{row.confirmed}</td>
      <td data-col="last-success">{formatSuccessDate(row.lastSuccessAt)}</td>
    </tr>
  );
}

export function ProgressScreen() {
  const { repo, clock } = useServices();
  const [period, setPeriod] = useState<ProgressPeriod>('today');
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async (): Promise<Loaded> => {
    const lists = await Promise.all(LEVELS.map((level) => repo.listWords(level.id)));
    const buckets = await repo.listStats();
    return {
      words: new Map(LEVELS.map((level, i) => [level.id, lists[i]])),
      buckets,
      today: localDate(clock.now()),
    };
  }, [repo, clock]);

  useEffect(() => {
    let active = true;
    load().then(
      (loaded) => active && setData(loaded),
      (e: unknown) => {
        console.error(e);
        if (active) setError(t.loadFailed);
      },
    );
    return () => {
      active = false;
    };
  }, [load]);

  const cancelClear = useCallback(() => setConfirming(false), []);
  const confirmClear = async () => {
    setConfirming(false);
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await repo.clearStats();
      setData(await load());
      setStatus(t.cleared);
    } catch (e) {
      console.error(e);
      setError(t.clearFailed);
    } finally {
      setBusy(false);
    }
  };

  const lists = data ? aggregate(data.buckets, data.today) : null;
  const groups = data && lists ? buildProgressGroups(LEVELS, data.words, lists[period]) : null;
  const periodLabel = period === 'today' ? t.today : t.total;

  return (
    <section
      class="parent-screen progress"
      data-testid="parent-progress"
      data-period={period}
      aria-labelledby="parent-progress-title"
    >
      <header class="parent-screen__header">
        <BackButton to={PARENT_HOME_HASH} />
        <h1 id="parent-progress-title" class="parent-screen__title">
          {t.title}
        </h1>
      </header>
      <div class="progress__period" role="group" aria-label={t.period}>
        {(['today', 'total'] as const).map((p) => (
          <button
            key={p}
            type="button"
            class="parent-screen__button progress__period-button"
            aria-pressed={period === p}
            onClick={() => setPeriod(p)}
          >
            {p === 'today' ? t.today : t.total}
          </button>
        ))}
      </div>
      {error && (
        <p class="parent-screen__alert" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p class="parent-screen__note" role="status">
          {status}
        </p>
      )}
      {data === null && !error && <p class="parent-screen__note">{t.loading}</p>}
      {groups?.length === 0 && <p class="parent-screen__note">{t.empty}</p>}
      {groups?.map((group) => (
        <div class="progress__scroll" key={group.level.id}>
          <table class="progress__table" data-testid={`stats-level-${group.level.id}`}>
            <caption class="progress__caption">
              {t.levelTable(group.level.name, periodLabel)}
            </caption>
            <thead>
              <tr>
                <th scope="col">{t.word}</th>
                <th scope="col">{t.shown}</th>
                <th scope="col">{t.recognized}</th>
                <th scope="col">{t.confirmed}</th>
                <th scope="col">{t.lastSuccess}</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map((row) => (
                <StatsRow key={row.wordId} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {groups && groups.length > 0 && <p class="parent-screen__note">{t.legend}</p>}
      <button
        type="button"
        class="parent-screen__button parent-screen__button--danger progress__clear"
        disabled={busy || data === null}
        onClick={() => setConfirming(true)}
      >
        {t.clear}
      </button>
      {confirming && (
        <ConfirmDialog
          title={t.confirmTitle}
          text={t.confirmText}
          confirmLabel={t.confirmClear}
          cancelLabel={t.cancel}
          testId="confirm-clear-stats"
          onConfirm={() => void confirmClear()}
          onCancel={cancelClear}
        />
      )}
    </section>
  );
}
