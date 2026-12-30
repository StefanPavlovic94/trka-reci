// Words of one level in the parent area (#/roditelj/nivoi/:levelId, PRD §3.4, architecture §10):
// picture, text and a recording mark per word; up/down buttons reorder (repo.reorderWords), delete
// asks for confirmation first (repo.deleteWord); "Dodaj reč" opens the editor for a new word and a
// tap on a row opens the editor of that word.
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { useServices } from '../../../app/services';
import { refreshWordCounts } from '../../../app/state';
import { getLevel } from '../../../core/content/defaultContent';
import type { LevelId, Word } from '../../../core/model';
import { BackButton } from '../../components/BackButton';
import { MISSING_IMAGE_EMOJI } from '../../components/Bubble';
import { strings } from '../../strings';
import './parent.css';
import './LevelWordsScreen.css';

/** Hash of the parent's level list. */
export const PARENT_LEVELS_HASH = '#/roditelj/nivoi';
/** Hash of the editor of an existing word (`#/roditelj/rec/:wordId`). */
export const wordEditHash = (wordId: string) => `#/roditelj/rec/${encodeURIComponent(wordId)}`;
/** Hash of the editor of a new word in `levelId`. */
export const wordNewHash = (levelId: LevelId) => `#/roditelj/nivoi/${levelId}/nova`;

/** `ids` with the item at `index` swapped with its neighbour in direction `delta` (-1 up, +1 down). */
export function moveId(ids: readonly string[], index: number, delta: -1 | 1): string[] {
  const target = index + delta;
  const next = [...ids];
  if (index < 0 || index >= ids.length || target < 0 || target >= ids.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function WordPicture({ word }: { word: Word }) {
  // Photos (kind 'media') are shown by WordImage from T-025; until then the placeholder emoji.
  const emoji = word.image.kind === 'emoji' ? word.image.emoji : MISSING_IMAGE_EMOJI;
  return (
    <span class="parent-words__image" aria-hidden="true">
      {emoji}
    </span>
  );
}

function ConfirmDelete({
  word,
  onConfirm,
  onCancel,
}: {
  word: Word;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The safe choice gets the focus.
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div class="parent-words__dialog-backdrop">
      <div
        class="parent-words__dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-title"
        aria-describedby="confirm-delete-text"
        data-testid="confirm-delete"
      >
        <h2 id="confirm-delete-title">{strings.parentWords.confirmTitle}</h2>
        <p id="confirm-delete-text">{strings.parentWords.confirmText(word.text)}</p>
        <div class="parent-words__dialog-actions">
          <button ref={cancelRef} type="button" class="parent-screen__button" onClick={onCancel}>
            {strings.parentWords.cancel}
          </button>
          <button
            type="button"
            class="parent-screen__button parent-screen__button--danger"
            onClick={onConfirm}
          >
            {strings.parentWords.confirmDelete}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LevelWordsScreen({ levelId }: { levelId: LevelId }) {
  const { repo } = useServices();
  const level = getLevel(levelId);
  const [words, setWords] = useState<Word[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Word | null>(null);

  useEffect(() => {
    let active = true;
    repo.listWords(levelId).then(
      (list) => active && setWords(list),
      (e: unknown) => {
        console.error(e);
        if (active) setError(strings.parentWords.loadFailed);
      },
    );
    return () => {
      active = false;
    };
  }, [repo, levelId]);

  /** Runs one change against the repository, then shows the stored list (one change at a time). */
  const change = async (write: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await write();
      setWords(await repo.listWords(levelId));
      // The home screen locks a level without words.
      await refreshWordCounts(repo);
    } catch (e) {
      console.error(e);
      setError(strings.parentWords.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, delta: -1 | 1) => {
    if (!words || busy) return;
    const ids = moveId(
      words.map((w) => w.id),
      index,
      delta,
    );
    void change(() => repo.reorderWords(levelId, ids));
  };

  const cancelDelete = useCallback(() => setToDelete(null), []);
  const confirmDelete = () => {
    const word = toDelete;
    setToDelete(null);
    if (word) void change(() => repo.deleteWord(word.id));
  };

  return (
    <section
      class="parent-screen parent-words"
      data-testid="parent-level-words"
      data-level-id={levelId}
      aria-labelledby="parent-words-title"
    >
      <header class="parent-screen__header">
        <BackButton to={PARENT_LEVELS_HASH} />
        <h1 id="parent-words-title" class="parent-screen__title">
          {level.name}
        </h1>
      </header>
      {error && (
        <p class="parent-screen__alert" role="alert">
          {error}
        </p>
      )}
      {words === null && !error && <p class="parent-screen__note">{strings.parentWords.loading}</p>}
      {words?.length === 0 && <p class="parent-screen__note">{strings.parentWords.empty}</p>}
      {words && words.length > 0 && (
        <ul class="parent-screen__list" aria-label={strings.parentWords.list(level.name)}>
          {words.map((word, index) => (
            <li
              key={word.id}
              class="parent-screen__card parent-words__row"
              data-testid={`word-row-${word.id}`}
            >
              <a class="parent-words__link" href={wordEditHash(word.id)}>
                <WordPicture word={word} />
                <span class="parent-words__text">{word.text}</span>
                {word.recordingId && (
                  <span
                    class="parent-words__recording"
                    data-testid="has-recording"
                    role="img"
                    aria-label={strings.parentWords.hasRecording}
                    title={strings.parentWords.hasRecording}
                  >
                    🎙️
                  </span>
                )}
              </a>
              <div class="parent-words__actions">
                <button
                  type="button"
                  class="parent-screen__button"
                  aria-label={strings.parentWords.moveUp(word.text)}
                  disabled={busy || index === 0}
                  onClick={() => move(index, -1)}
                >
                  ▲
                </button>
                <button
                  type="button"
                  class="parent-screen__button"
                  aria-label={strings.parentWords.moveDown(word.text)}
                  disabled={busy || index === words.length - 1}
                  onClick={() => move(index, 1)}
                >
                  ▼
                </button>
                <button
                  type="button"
                  class="parent-screen__button"
                  aria-label={strings.parentWords.deleteLabel(word.text)}
                  disabled={busy}
                  onClick={() => setToDelete(word)}
                >
                  {strings.parentWords.delete}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <a
        class="parent-screen__button parent-screen__button--primary parent-words__add"
        href={wordNewHash(levelId)}
      >
        {strings.parentWords.addWord}
      </a>
      {toDelete && (
        <ConfirmDelete word={toDelete} onConfirm={confirmDelete} onCancel={cancelDelete} />
      )}
    </section>
  );
}
