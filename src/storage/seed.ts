// First-run content (architecture §5.3, ADR-0014): default words, progress ['l1'] and an empty
// garage. Written once (`meta.seeded`); deleted default words do not come back on later starts.
import { DEFAULT_WORDS } from '../core/content/defaultContent';
import { DEFAULT_PROGRESS } from '../core/progress/progress';
import { DEFAULT_GARAGE, copyGarage, copyProgress, copyWord, type Repository } from './repository';

/** Seeds the default content if this repository has never been seeded. Returns true if it did. */
export function seedDefaults(repo: Repository): Promise<boolean> {
  return repo.seedOnce({
    words: DEFAULT_WORDS.map(copyWord),
    progress: copyProgress(DEFAULT_PROGRESS),
    garage: copyGarage(DEFAULT_GARAGE),
  });
}
