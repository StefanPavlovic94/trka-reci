// Confirmation before a word is deleted (LevelWordsScreen and WordEditor): role="alertdialog",
// the focus starts on "Otkaži" and Escape closes it.
import { useEffect, useRef } from 'preact/hooks';
import type { Word } from '../../../core/model';
import { strings } from '../../strings';
import './parent.css';
import './ConfirmDelete.css';

export function ConfirmDelete({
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
