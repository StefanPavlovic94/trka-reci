// Modal confirmation of a destructive action in the parent area (deleting a word, clearing the
// statistics): role="alertdialog", the focus starts on the safe choice ("Otkaži") and Escape cancels.
import { useEffect, useId, useRef } from 'preact/hooks';
import './parent.css';
import './ConfirmDelete.css';

export interface ConfirmDialogProps {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  testId: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  cancelLabel,
  testId,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const id = useId();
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
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        data-testid={testId}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-text`}>{text}</p>
        <div class="parent-words__dialog-actions">
          <button ref={cancelRef} type="button" class="parent-screen__button" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            class="parent-screen__button parent-screen__button--danger"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
