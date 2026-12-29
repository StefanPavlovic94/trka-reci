import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORDS, LEVELS } from '../core/content/defaultContent';
import { IdbRepository } from './idbRepository';
import { MemoryRepository } from './memoryRepository';
import type { Repository } from './repository';
import { seedDefaults } from './seed';

let dbCounter = 0;

const implementations: [
  string,
  () => Promise<{ repo: Repository; reopen: () => Promise<Repository> }>,
][] = [
  [
    'MemoryRepository',
    async () => {
      const repo = new MemoryRepository();
      return { repo, reopen: async () => repo };
    },
  ],
  [
    'IdbRepository',
    async () => {
      const name = `trka-seed-${++dbCounter}`;
      const repo = await IdbRepository.open(name);
      return {
        repo,
        reopen: async () => {
          repo.close();
          return IdbRepository.open(name);
        },
      };
    },
  ],
];

describe.each(implementations)('seedDefaults over %s', (_name, create) => {
  it('first run writes the 25 default words, progress [l1] and an empty garage', async () => {
    const { repo } = await create();
    expect(await seedDefaults(repo)).toBe(true);

    const all = (await Promise.all(LEVELS.map((l) => repo.listWords(l.id)))).flat();
    expect(all).toHaveLength(25);
    expect(all).toEqual(LEVELS.flatMap((l) => DEFAULT_WORDS.filter((w) => w.levelId === l.id)));
    expect((await repo.listWords('l1')).map((w) => w.text)).toEqual([
      'brrrm',
      'bi-bip',
      'uuu',
      'aaa',
      'iii',
      'tu-tu',
    ]);
    expect(await repo.getProgress()).toEqual({ unlockedLevelIds: ['l1'], completedRaces: 0 });
    expect(await repo.getGarage()).toEqual({
      earnedRewardIds: [],
      stripe: null,
      sticker: null,
      horn: 'horn-basic',
    });
  });

  it('a deleted default word does not come back after seeding again (next start)', async () => {
    const { repo, reopen } = await create();
    await seedDefaults(repo);
    await repo.deleteWord('l1-bibip');
    await repo.saveProgress({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 1 });

    const again = await reopen();
    expect(await seedDefaults(again)).toBe(false);
    expect(await again.getWord('l1-bibip')).toBeUndefined();
    expect(await again.listWords('l1')).toHaveLength(5);
    expect(await again.getProgress()).toEqual({
      unlockedLevelIds: ['l1', 'l2'],
      completedRaces: 1,
    });
  });

  it('stored words are mutable copies (DEFAULT_WORDS stays frozen and unchanged)', async () => {
    const { repo } = await create();
    await seedDefaults(repo);
    const word = (await repo.getWord('l2-auto'))!;
    expect(Object.isFrozen(word)).toBe(false);
    word.passPhrases.push('x');
    await repo.saveWord(word);
    expect(DEFAULT_WORDS.find((w) => w.id === 'l2-auto')!.passPhrases).not.toContain('x');
  });
});
