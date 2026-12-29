import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PROGRESS } from '../core/progress/progress';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { progress, resetState, settings } from './state';

afterEach(resetState);

describe('app state', () => {
  it('starts with the default settings and progress', () => {
    expect(settings.value).toEqual(DEFAULT_SETTINGS);
    expect(progress.value).toEqual(DEFAULT_PROGRESS);
    expect(progress.value.unlockedLevelIds).toEqual(['l1']);
  });

  it('holds mutable copies, not the frozen defaults', () => {
    expect(Object.isFrozen(settings.value)).toBe(false);
    expect(Object.isFrozen(progress.value)).toBe(false);
    expect(Object.isFrozen(progress.value.unlockedLevelIds)).toBe(false);
  });

  it('resetState restores the defaults', () => {
    settings.value = { ...settings.value, carName: 'Bobi' };
    progress.value = { unlockedLevelIds: ['l1', 'l2'], completedRaces: 3 };
    resetState();
    expect(settings.value).toEqual(DEFAULT_SETTINGS);
    expect(progress.value).toEqual(DEFAULT_PROGRESS);
  });
});
