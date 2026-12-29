// Fake Sfx for unit tests (architecture §6): records sound names.
import type { Sfx, SfxName } from '../ports';

export class FakeSfx implements Sfx {
  readonly played: SfxName[] = [];
  unlockCount = 0;

  play(name: SfxName): Promise<void> {
    this.played.push(name);
    return Promise.resolve();
  }

  unlock(): void {
    this.unlockCount++;
  }
}
