import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { MemoryRepository } from '../storage/memoryRepository';
import { SETTINGS_KEY, createSettingsStore } from '../storage/settingsStore';
import {
  FakeClipPlayer,
  FakeClock,
  FakeImageResizer,
  FakeRecognizer,
  FakeRecorder,
  FakeSfx,
  FakeSynth,
} from '../platform/fakes';
import { bootstrap } from './bootstrap';
import { progress, resetState, settings, wordCounts } from './state';

afterEach(() => {
  resetState();
  vi.restoreAllMocks();
});

const settingsStore = createSettingsStore(() => ({
  getItem: (k) => (k === SETTINGS_KEY ? JSON.stringify({ carNumber: 12 }) : null),
  setItem: () => {},
}));

const platform = {
  clock: new FakeClock(),
  synth: new FakeSynth(),
  clipPlayer: new FakeClipPlayer(),
  recognizer: new FakeRecognizer(),
  sfx: new FakeSfx(),
  imageResizer: new FakeImageResizer(),
  recorder: new FakeRecorder(),
};

describe('bootstrap', () => {
  it('seeds a fresh repository, loads the state and returns the services', async () => {
    const repo = new MemoryRepository();
    const services = await bootstrap({
      openRepository: async () => repo,
      fallbackRepository: () => {
        throw new Error('not used');
      },
      settingsStore,
      platform,
    });
    expect(services.repo).toBe(repo);
    expect(services.settingsStore).toBe(settingsStore);
    expect(services.clock).toBe(platform.clock);
    expect(services.synth).toBe(platform.synth);
    expect(services.clipPlayer).toBe(platform.clipPlayer);
    expect(services.recognizer).toBe(platform.recognizer);
    expect(services.sfx).toBe(platform.sfx);
    expect(services.imageResizer).toBe(platform.imageResizer);
    expect(services.recorder).toBe(platform.recorder);
    expect(await repo.listWords('l1')).toHaveLength(6);
    expect(progress.value.unlockedLevelIds).toEqual(['l1']);
    expect(wordCounts.value).toEqual({ l1: 6, l2: 6, l3: 8, l4: 5 });
    expect(settings.value).toEqual({ ...DEFAULT_SETTINGS, carNumber: 12 });
  });

  it('keeps existing data: progress of an already seeded repository is loaded, not reset', async () => {
    const repo = new MemoryRepository();
    const deps = {
      openRepository: async () => repo,
      fallbackRepository: () => repo,
      settingsStore,
      platform,
    };
    await bootstrap(deps);
    await repo.saveProgress({ unlockedLevelIds: ['l1', 'l3'], completedRaces: 5 });
    await repo.deleteWord('l1-uuu');
    await bootstrap(deps);
    expect(progress.value).toEqual({ unlockedLevelIds: ['l1', 'l3'], completedRaces: 5 });
    expect(wordCounts.value.l1).toBe(5);
  });

  it('falls back to the in-memory repository when IndexedDB cannot be opened', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fallback = new MemoryRepository();
    const services = await bootstrap({
      openRepository: () => Promise.reject(new Error('blocked')),
      fallbackRepository: () => fallback,
      settingsStore,
      platform,
    });
    expect(services.repo).toBe(fallback);
    expect(services.synth).toBe(platform.synth);
    expect(await fallback.listWords('l2')).toHaveLength(6);
    expect(progress.value.unlockedLevelIds).toEqual(['l1']);
    expect(error).toHaveBeenCalled();
  });
});
