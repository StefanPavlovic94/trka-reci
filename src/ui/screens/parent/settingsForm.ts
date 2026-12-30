// Pure helpers of the settings form (T-027, architecture §9.5, §10): validation of the car number,
// the names and the PIN change. The stored values still go through `sanitizeSettings` (settingsStore).
import type { Sensitivity, Settings } from '../../../core/model';
import {
  MAX_ATTEMPTS,
  MAX_CAR_NUMBER,
  MAX_NAME_LENGTH,
  MIN_ATTEMPTS,
  MIN_CAR_NUMBER,
  PIN_PATTERN,
} from '../../../core/settings/settings';

/** Order of the sensitivity choices on the screen. */
export const SENSITIVITY_OPTIONS: readonly Sensitivity[] = Object.freeze([
  'strict',
  'medium',
  'tolerant',
]);

/** The only values the attempts picker offers: 1..5. */
export const ATTEMPT_OPTIONS: readonly number[] = Object.freeze(
  Array.from({ length: MAX_ATTEMPTS - MIN_ATTEMPTS + 1 }, (_, i) => MIN_ATTEMPTS + i),
);

/** Editable fields of the general settings form (raw input; the PIN has its own form). */
export interface SettingsDraft {
  carName: string;
  carNumber: string;
  childName: string;
  sensitivity: Sensitivity;
  maxAttempts: number;
  micEnabled: boolean;
}

export function draftFrom(s: Settings): SettingsDraft {
  return {
    carName: s.carName,
    carNumber: String(s.carNumber),
    childName: s.childName,
    sensitivity: s.sensitivity,
    maxAttempts: s.maxAttempts,
    micEnabled: s.micEnabled,
  };
}

/** Length of a name in characters (code points, so an emoji counts once — like `sanitizeSettings`). */
const nameLength = (s: string) => Array.from(s.trim()).length;

/** Car number entered as text: a whole number 0..99 (digits only), otherwise `null`. */
export function parseCarNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= MIN_CAR_NUMBER && n <= MAX_CAR_NUMBER ? n : null;
}

export type CarNameError = 'empty' | 'tooLong';

/** The car's name is required (it is spoken at the finish) and has at most 20 characters. */
export function validateCarName(name: string): CarNameError | null {
  if (name.trim() === '') return 'empty';
  return nameLength(name) > MAX_NAME_LENGTH ? 'tooLong' : null;
}

/** The child's name is optional (empty = no name in the praise), at most 20 characters. */
export function validateChildName(name: string): 'tooLong' | null {
  return nameLength(name) > MAX_NAME_LENGTH ? 'tooLong' : null;
}

export interface DraftErrors {
  carName: CarNameError | null;
  carNumber: boolean;
  childName: 'tooLong' | null;
}

export function draftErrors(d: SettingsDraft): DraftErrors {
  return {
    carName: validateCarName(d.carName),
    carNumber: parseCarNumber(d.carNumber) === null,
    childName: validateChildName(d.childName),
  };
}

export const hasErrors = (e: DraftErrors) =>
  e.carName !== null || e.carNumber || e.childName !== null;

/**
 * Applies a valid draft to the current settings (the PIN is kept). Returns `null` when the draft is
 * invalid. Strings are trimmed; the store sanitizes again.
 */
export function applyDraft(current: Settings, d: SettingsDraft): Settings | null {
  const carNumber = parseCarNumber(d.carNumber);
  if (carNumber === null || hasErrors(draftErrors(d))) return null;
  return {
    ...current,
    carName: d.carName.trim(),
    carNumber,
    childName: d.childName.trim(),
    sensitivity: d.sensitivity,
    maxAttempts: Math.min(MAX_ATTEMPTS, Math.max(MIN_ATTEMPTS, Math.round(d.maxAttempts))),
    micEnabled: d.micEnabled,
  };
}

export type PinChangeError = 'format' | 'mismatch';

/**
 * A new PIN entered twice: 4–6 digits (`PIN_PATTERN`, no spaces) and both entries the same. The
 * format is checked first, so "12a4"/"12a4" reports the format, not a match.
 */
export function validatePinChange(pin: string, repeat: string): PinChangeError | null {
  if (!PIN_PATTERN.test(pin)) return 'format';
  return pin === repeat ? null : 'mismatch';
}
