// PIN overlay of the parent gate (architecture §10, ADR-0006): digits 0–9, delete, "Otkaži". The
// entry is checked as soon as it is as long as the PIN: the right PIN calls `onSuccess`; a wrong one
// empties the entry with a gentle shake (no error text: the overlay may sit over a child screen).
import { useState } from 'preact/hooks';
import { strings } from '../strings';
import './PinPad.css';

export interface PinPadProps {
  /** The PIN to match (4–6 digits, from settings). */
  pin: string;
  onSuccess: () => void;
  onCancel: () => void;
}

const DIGIT_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
] as const;

export function PinPad({ pin, onSuccess, onCancel }: PinPadProps) {
  const [entry, setEntry] = useState('');
  // Bumped on every wrong PIN; used as a key so the shake animation restarts each time.
  const [wrongCount, setWrongCount] = useState(0);

  const press = (digit: string) => {
    const next = entry + digit;
    if (next.length < pin.length) {
      setEntry(next);
    } else if (next === pin) {
      setEntry('');
      onSuccess();
    } else {
      setEntry('');
      setWrongCount((n) => n + 1);
    }
  };

  const digitKey = (digit: string) => (
    <button
      key={digit}
      type="button"
      class="pin-pad__key"
      data-testid={`pin-key-${digit}`}
      onClick={() => press(digit)}
    >
      {digit}
    </button>
  );

  return (
    <div
      class="pin-pad"
      data-testid="pin-pad"
      role="dialog"
      aria-modal="true"
      aria-label={strings.pin.title}
    >
      <div class="pin-pad__panel">
        <p class="pin-pad__title">{strings.pin.title}</p>
        <div
          key={wrongCount}
          class={wrongCount > 0 ? 'pin-pad__dots pin-pad__dots--shake' : 'pin-pad__dots'}
          data-testid="pin-entry"
          data-length={entry.length}
          data-wrong={String(wrongCount > 0)}
          role="img"
          aria-label={strings.pin.entered(entry.length, pin.length)}
        >
          {Array.from({ length: pin.length }, (_, i) => (
            <span
              key={i}
              class={i < entry.length ? 'pin-pad__dot pin-pad__dot--on' : 'pin-pad__dot'}
            />
          ))}
        </div>
        <div class="pin-pad__keys">
          {DIGIT_ROWS.flat().map(digitKey)}
          <button
            type="button"
            class="pin-pad__key pin-pad__key--text"
            data-testid="pin-cancel"
            onClick={onCancel}
          >
            {strings.pin.cancel}
          </button>
          {digitKey('0')}
          <button
            type="button"
            class="pin-pad__key pin-pad__key--text"
            data-testid="pin-delete"
            aria-label={strings.pin.delete}
            disabled={entry.length === 0}
            onClick={() => setEntry(entry.slice(0, -1))}
          >
            ⌫
          </button>
        </div>
      </div>
    </div>
  );
}
