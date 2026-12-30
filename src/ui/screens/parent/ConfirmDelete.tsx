// Confirmation before a word is deleted (LevelWordsScreen and WordEditor): role="alertdialog",
// the focus starts on "Otkaži" and Escape closes it.
import type { Word } from '../../../core/model';
import { strings } from '../../strings';
import { ConfirmDialog } from './ConfirmDialog';

export function ConfirmDelete({
  word,
  onConfirm,
  onCancel,
}: {
  word: Word;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      title={strings.parentWords.confirmTitle}
      text={strings.parentWords.confirmText(word.text)}
      confirmLabel={strings.parentWords.confirmDelete}
      cancelLabel={strings.parentWords.cancel}
      testId="confirm-delete"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
