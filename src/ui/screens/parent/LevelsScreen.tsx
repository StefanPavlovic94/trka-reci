// Levels in the parent area (#/roditelj/nivoi, PRD §3.4/§4, architecture §9.2, §10): the 4 levels
// with their name (link to the level's words), number of words and a manual lock switch. l1 is always
// unlocked; a level without words cannot be played even when it is unlocked.
import { useEffect, useState } from 'preact/hooks';
import { PARENT_HOME_HASH } from '../../../app/router';
import { useServices } from '../../../app/services';
import { progress, refreshWordCounts, wordCounts } from '../../../app/state';
import { LEVELS } from '../../../core/content/defaultContent';
import type { Level } from '../../../core/model';
import { FIRST_LEVEL_ID, isUnlocked, setUnlocked } from '../../../core/progress/progress';
import { BackButton } from '../../components/BackButton';
import { strings } from '../../strings';
import './parent.css';
import './LevelsScreen.css';

/** Hash of a level's word list. */
export const levelWordsHash = (levelId: Level['id']) => `#/roditelj/nivoi/${levelId}`;

export function LevelsScreen() {
  const { repo } = useServices();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  // The counts may be stale (the parent edited words elsewhere): re-read them on entry.
  useEffect(() => {
    refreshWordCounts(repo).catch((e: unknown) => console.error(e));
  }, [repo]);

  const toggle = async (level: Level, unlocked: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      // Read the stored progress (not the signal) so a concurrent completed race is not lost.
      const next = setUnlocked(await repo.getProgress(), level.id, unlocked);
      await repo.saveProgress(next);
      progress.value = next;
    } catch (e) {
      console.error(e);
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const current = progress.value;
  const counts = wordCounts.value;

  return (
    <section
      class="parent-screen parent-levels"
      data-testid="parent-levels"
      aria-labelledby="parent-levels-title"
    >
      <header class="parent-screen__header">
        <BackButton to={PARENT_HOME_HASH} />
        <h1 id="parent-levels-title" class="parent-screen__title">
          {strings.parentLevels.title}
        </h1>
      </header>
      {error && (
        <p class="parent-screen__alert" role="alert">
          {strings.parentLevels.saveFailed}
        </p>
      )}
      <ul class="parent-screen__list" aria-label={strings.parentLevels.list}>
        {LEVELS.map((level) => {
          const first = level.id === FIRST_LEVEL_ID;
          const unlocked = isUnlocked(current, level.id);
          const count = counts[level.id];
          return (
            <li
              key={level.id}
              class="parent-screen__card parent-levels__card"
              data-testid={`parent-level-${level.id}`}
              style={{ '--level-color': level.color }}
            >
              <span class="parent-levels__swatch" aria-hidden="true" />
              <a class="parent-levels__link" href={levelWordsHash(level.id)}>
                <span class="parent-levels__name">{level.name}</span>
                <span class="parent-levels__count" data-testid="word-count">
                  {strings.parentLevels.wordCount(count)}
                </span>
              </a>
              <label class="parent-levels__switch">
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={strings.parentLevels.unlockedLabel(level.name)}
                  checked={unlocked}
                  disabled={first || busy}
                  onChange={(e) => void toggle(level, e.currentTarget.checked)}
                />
                <span aria-hidden="true">{strings.parentLevels.unlocked}</span>
              </label>
              {first && (
                <p class="parent-screen__note">{strings.parentLevels.firstAlwaysUnlocked}</p>
              )}
              {count === 0 && <p class="parent-screen__note">{strings.parentLevels.noWords}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
