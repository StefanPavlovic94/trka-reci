// Default settings and validation of untrusted settings (architecture §9.5).
import type { Sensitivity, Settings } from '../model';

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  carName: 'Kiki',
  carNumber: 7,
  childName: '',
  sensitivity: 'medium',
  maxAttempts: 3,
  micEnabled: true,
  pin: '1234',
});

export const MIN_ATTEMPTS = 1;
export const MAX_ATTEMPTS = 5;
export const MIN_CAR_NUMBER = 0;
export const MAX_CAR_NUMBER = 99;
/** Max length (in characters) of carName and childName. */
export const MAX_NAME_LENGTH = 20;
export const PIN_PATTERN = /^\d{4,6}$/;

const SENSITIVITIES: readonly Sensitivity[] = ['strict', 'medium', 'tolerant'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function name(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  // Truncate by code points so characters outside the BMP (emoji) are never split.
  const trimmed = Array.from(value.trim()).slice(0, MAX_NAME_LENGTH).join('').trim();
  return trimmed === '' ? fallback : trimmed;
}

function pin(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_SETTINGS.pin;
  const trimmed = value.trim();
  return PIN_PATTERN.test(trimmed) ? trimmed : DEFAULT_SETTINGS.pin;
}

/**
 * Turns any value (e.g. parsed localStorage JSON or a backup) into valid Settings.
 * Each missing or invalid field falls back to its default; unknown fields are dropped.
 */
export function sanitizeSettings(input: unknown): Settings {
  if (!isRecord(input)) return { ...DEFAULT_SETTINGS };
  return {
    carName: name(input.carName, DEFAULT_SETTINGS.carName),
    carNumber: clampInt(
      input.carNumber,
      MIN_CAR_NUMBER,
      MAX_CAR_NUMBER,
      DEFAULT_SETTINGS.carNumber,
    ),
    childName: name(input.childName, DEFAULT_SETTINGS.childName),
    sensitivity: SENSITIVITIES.includes(input.sensitivity as Sensitivity)
      ? (input.sensitivity as Sensitivity)
      : DEFAULT_SETTINGS.sensitivity,
    maxAttempts: clampInt(
      input.maxAttempts,
      MIN_ATTEMPTS,
      MAX_ATTEMPTS,
      DEFAULT_SETTINGS.maxAttempts,
    ),
    micEnabled:
      typeof input.micEnabled === 'boolean' ? input.micEnabled : DEFAULT_SETTINGS.micEnabled,
    pin: pin(input.pin),
  };
}
