// Shared app state as signals (architecture §3). Loaded at startup (`loadState`): settings from
// localStorage, progress, garage and word counts per level from the repository (IndexedDB).
import { signal } from '@preact/signals';
import { DEFAULT_WORDS, LEVELS } from '../core/content/defaultContent';
import { DEFAULT_PROGRESS } from '../core/progress/progress';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import type { Garage, LevelId, Progress, Settings } from '../core/model';
import { DEFAULT_GARAGE, type Repository } from '../storage/repository';
import type { SettingsStore } from '../storage/settingsStore';

export type WordCounts = Record<LevelId, number>;

// The defaults are frozen; signals hold mutable copies.
const defaultSettings = (): Settings => ({ ...DEFAULT_SETTINGS });
const defaultProgress = (): Progress => ({
  ...DEFAULT_PROGRESS,
  unlockedLevelIds: [...DEFAULT_PROGRESS.unlockedLevelIds],
});
const defaultGarage = (): Garage => ({
  ...DEFAULT_GARAGE,
  earnedRewardIds: [...DEFAULT_GARAGE.earnedRewardIds],
});
/** Before loading: the counts of the default content (what the first-run seed writes). */
const defaultWordCounts = (): WordCounts =>
  Object.fromEntries(
    LEVELS.map((l) => [l.id, DEFAULT_WORDS.filter((w) => w.levelId === l.id).length]),
  ) as WordCounts;

export const settings = signal<Settings>(defaultSettings());

export const progress = signal<Progress>(defaultProgress());

/** Earned rewards and what the car wears (architecture §9.3); updated after a granted reward. */
export const garage = signal<Garage>(defaultGarage());

/** Number of words per level; a level without words is shown locked and cannot be started. */
export const wordCounts = signal<WordCounts>(defaultWordCounts());

/**
 * True after the parent passed the gate (hold + PIN). Memory only (ADR-0006): a reload, "Nazad na
 * igru" or leaving the parent area for a child route clears it. Every `#/roditelj*` route needs it.
 */
export const parentSession = signal(false);

/** Re-reads the number of words per level (after the parent adds/deletes words, an import…). */
export async function refreshWordCounts(repo: Repository): Promise<void> {
  const counts = await Promise.all(
    LEVELS.map(async (l) => [l.id, (await repo.listWords(l.id)).length] as const),
  );
  wordCounts.value = Object.fromEntries(counts) as WordCounts;
}

/** Startup: loads settings, progress, garage and word counts into the signals. */
export async function loadState(services: {
  repo: Repository;
  settingsStore: SettingsStore;
}): Promise<void> {
  settings.value = services.settingsStore.load();
  progress.value = await services.repo.getProgress();
  garage.value = await services.repo.getGarage();
  await refreshWordCounts(services.repo);
}

/** Restores the default state (tests). */
export function resetState(): void {
  settings.value = defaultSettings();
  progress.value = defaultProgress();
  garage.value = defaultGarage();
  wordCounts.value = defaultWordCounts();
  parentSession.value = false;
}
