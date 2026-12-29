// Settings persistence in localStorage (architecture §5.2, ADR-0003): key 'trka.settings', JSON.
// Synchronous, so the settings are available before the first render.
import { sanitizeSettings } from '../core/settings/settings';
import type { Settings } from '../core/model';

export const SETTINGS_KEY = 'trka.settings';

export interface SettingsStore {
  /** Stored settings; DEFAULT_SETTINGS for missing, broken or unreadable data. Never throws. */
  load(): Settings;
  /** Sanitizes and stores the settings; returns what was stored. Throws if storage fails (quota). */
  save(settings: Settings): Settings;
}

/** Minimal part of the Web Storage API that the store needs. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function createSettingsStore(storage: () => KeyValueStorage): SettingsStore {
  return {
    load() {
      try {
        const raw = storage().getItem(SETTINGS_KEY);
        return sanitizeSettings(raw === null ? null : JSON.parse(raw));
      } catch {
        // Broken JSON or storage not accessible (privacy mode, SecurityError).
        return sanitizeSettings(null);
      }
    },
    save(settings) {
      const clean = sanitizeSettings(settings);
      storage().setItem(SETTINGS_KEY, JSON.stringify(clean));
      return clean;
    },
  };
}

/** The app's store on `window.localStorage` (accessed lazily: reading it may throw). */
export function localSettingsStore(): SettingsStore {
  return createSettingsStore(() => window.localStorage);
}
