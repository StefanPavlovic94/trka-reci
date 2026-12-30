import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PROGRESS } from '../core/progress/progress';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { MemoryRepository } from '../storage/memoryRepository';
import { DEFAULT_GARAGE } from '../storage/repository';
import { seedDefaults } from '../storage/seed';
import { SETTINGS_KEY, createSettingsStore } from '../storage/settingsStore';
import {
  garage,
  loadState,
  parentSession,
  progress,
  refreshWordCounts,
  resetState,
  settings,
  wordCounts,
} from './state';

afterEach(resetState);

function settingsStoreWith(raw: string | null) {
  return createSettingsStore(() => ({
    getItem: (k) => (k === SETTINGS_KEY ? raw : null),
    setItem: () => {},
  }));
}

describe('app state', () => {
  it('starts with the default settings and progress', () => {
    expect(settings.value).toEqual(DEFAULT_SETTINGS);
    expect(progress.value).toEqual(DEFAULT_PROGRESS);
    expect(progress.value.unlockedLevelIds).toEqual(['l1']);
  });

  it('starts with the word counts of the default content', () => {
    expect(wordCounts.value).toEqual({ l1: 6, l2: 6, l3: 8, l4: 5 });
  });

  it('holds mutable copies, not the frozen defaults', () => {
    expect(Object.isFrozen(settings.value)).toBe(false);
    expect(Object.isFrozen(progress.value)).toBe(false);
    expect(Object.isFrozen(progress.value.unlockedLevelIds)).toBe(false);
  });

  it('resetState restores the defaults', () => {
    settings.value = { ...settings.value, carName: 'Bobi' };
    progress.value = { unlockedLevelIds: ['l1', 'l2'], completedRaces: 3 };
    wordCounts.value = { l1: 0, l2: 0, l3: 0, l4: 0 };
    resetState();
    expect(settings.value).toEqual(DEFAULT_SETTINGS);
    expect(progress.value).toEqual(DEFAULT_PROGRESS);
    expect(wordCounts.value).toEqual({ l1: 6, l2: 6, l3: 8, l4: 5 });
  });
});

describe('parentSession', () => {
  it('starts closed and resetState closes it', () => {
    expect(parentSession.value).toBe(false);
    parentSession.value = true;
    resetState();
    expect(parentSession.value).toBe(false);
  });
});

describe('loadState', () => {
  it('loads settings from the settings store and progress and word counts from the repository', async () => {
    const repo = new MemoryRepository();
    await seedDefaults(repo);
    await repo.saveProgress({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 2 });
    await repo.deleteWord('l1-aaa');
    await repo.deleteWord('l1-iii');
    const savedGarage = {
      earnedRewardIds: ['stripe-yellow'],
      stripe: 'stripe-yellow',
      sticker: null,
      horn: 'horn-basic',
    };
    await repo.saveGarage(savedGarage);

    await loadState({
      repo,
      settingsStore: settingsStoreWith(JSON.stringify({ carName: 'Bobi', carNumber: 12 })),
    });

    expect(settings.value).toEqual({ ...DEFAULT_SETTINGS, carName: 'Bobi', carNumber: 12 });
    expect(progress.value).toEqual({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 2 });
    expect(wordCounts.value).toEqual({ l1: 4, l2: 6, l3: 8, l4: 5 });
    expect(garage.value).toEqual(savedGarage);
  });

  it('an empty repository and storage give the defaults and zero words', async () => {
    await loadState({ repo: new MemoryRepository(), settingsStore: settingsStoreWith(null) });
    expect(settings.value).toEqual(DEFAULT_SETTINGS);
    expect(progress.value).toEqual(DEFAULT_PROGRESS);
    expect(garage.value).toEqual(DEFAULT_GARAGE);
    expect(wordCounts.value).toEqual({ l1: 0, l2: 0, l3: 0, l4: 0 });
  });

  it('refreshWordCounts follows later changes of the words', async () => {
    const repo = new MemoryRepository();
    await seedDefaults(repo);
    await refreshWordCounts(repo);
    for (const w of await repo.listWords('l4')) await repo.deleteWord(w.id);
    await refreshWordCounts(repo);
    expect(wordCounts.value.l4).toBe(0);
  });
});
