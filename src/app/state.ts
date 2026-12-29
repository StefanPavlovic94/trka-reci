// Shared app state as signals (architecture §3). In-memory only for now; T-012 loads and persists
// settings (localStorage) and progress (IndexedDB).
import { signal } from '@preact/signals';
import { DEFAULT_PROGRESS } from '../core/progress/progress';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import type { Progress, Settings } from '../core/model';

// The defaults are frozen; signals hold mutable copies.
const defaultSettings = (): Settings => ({ ...DEFAULT_SETTINGS });
const defaultProgress = (): Progress => ({
  ...DEFAULT_PROGRESS,
  unlockedLevelIds: [...DEFAULT_PROGRESS.unlockedLevelIds],
});

export const settings = signal<Settings>(defaultSettings());

export const progress = signal<Progress>(defaultProgress());

/** Restores the default state (tests). */
export function resetState(): void {
  settings.value = defaultSettings();
  progress.value = defaultProgress();
}
