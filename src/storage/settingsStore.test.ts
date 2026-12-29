import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { SETTINGS_KEY, createSettingsStore, type KeyValueStorage } from './settingsStore';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: KeyValueStorage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
  };
  return { data, storage };
}

describe('settingsStore', () => {
  it("uses the localStorage key 'trka.settings'", () => {
    expect(SETTINGS_KEY).toBe('trka.settings');
  });

  it('returns DEFAULT_SETTINGS for empty storage', () => {
    const { storage } = memoryStorage();
    expect(createSettingsStore(() => storage).load()).toEqual(DEFAULT_SETTINGS);
  });

  it.each([
    ['broken JSON', '{"carName": "Bobi"'],
    ['not an object', '"Kiki"'],
    ['null', 'null'],
    ['an array', '[1,2,3]'],
  ])('returns DEFAULT_SETTINGS for %s', (_name, raw) => {
    const { storage } = memoryStorage({ [SETTINGS_KEY]: raw });
    expect(createSettingsStore(() => storage).load()).toEqual(DEFAULT_SETTINGS);
  });

  it('returns DEFAULT_SETTINGS when storage cannot be read', () => {
    const store = createSettingsStore(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(store.load()).toEqual(DEFAULT_SETTINGS);
  });

  it('returns a mutable copy, not the frozen defaults', () => {
    const { storage } = memoryStorage();
    expect(Object.isFrozen(createSettingsStore(() => storage).load())).toBe(false);
  });

  it('sanitizes invalid fields field by field', () => {
    const { storage } = memoryStorage({
      [SETTINGS_KEY]: JSON.stringify({ carName: 'Bobi', carNumber: 500, pin: 'abc', extra: 1 }),
    });
    expect(createSettingsStore(() => storage).load()).toEqual({
      ...DEFAULT_SETTINGS,
      carName: 'Bobi',
      carNumber: 99,
    });
  });

  it('saves changes, which a new store instance loads back', () => {
    const { storage, data } = memoryStorage();
    const changed = {
      ...DEFAULT_SETTINGS,
      carName: 'Bobi',
      carNumber: 12,
      childName: 'Dete Test',
      sensitivity: 'tolerant' as const,
      maxAttempts: 5,
      micEnabled: false,
      pin: '4321',
    };
    expect(createSettingsStore(() => storage).save(changed)).toEqual(changed);
    expect(JSON.parse(data.get(SETTINGS_KEY)!)).toEqual(changed);
    expect(createSettingsStore(() => storage).load()).toEqual(changed);
  });

  it('save stores the sanitized settings', () => {
    const { storage } = memoryStorage();
    const saved = createSettingsStore(() => storage).save({
      ...DEFAULT_SETTINGS,
      carName: '  ',
      maxAttempts: 9,
    });
    expect(saved).toEqual({ ...DEFAULT_SETTINGS, maxAttempts: 5 });
    expect(createSettingsStore(() => storage).load()).toEqual(saved);
  });
});
