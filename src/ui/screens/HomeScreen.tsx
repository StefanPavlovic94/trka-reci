// Child home screen (PRD §3.1, architecture §10): Kiki in the garage, four track maps, parent gear.
// No visible text: every control has an aria-label instead.
import { navigate } from '../../app/router';
import { progress, settings, wordCounts } from '../../app/state';
import { LEVELS } from '../../core/content/defaultContent';
import type { Level } from '../../core/model';
import { isPlayable } from '../../core/progress/progress';
import { Car } from '../components/Car';
import { GarageBackdrop } from '../components/GarageBackdrop';
import { GearIcon } from '../components/icons';
import { LevelMap } from '../components/LevelMap';
import { strings } from '../strings';
import './HomeScreen.css';

function LevelCard({ level, locked }: { level: Level; locked: boolean }) {
  return (
    <button
      type="button"
      class="level-card"
      data-testid={`level-card-${level.id}`}
      data-locked={String(locked)}
      aria-label={locked ? strings.home.levelLocked(level.order) : strings.home.level(level.order)}
      // Not `disabled`: a locked card stays focusable/tappable and simply does nothing.
      aria-disabled={locked ? 'true' : undefined}
      style={{ '--level-color': level.color }}
      onClick={locked ? undefined : () => navigate(`#/staza/${level.id}`)}
    >
      <LevelMap color={level.color} locked={locked} />
    </button>
  );
}

export function HomeScreen() {
  const { carName, carNumber } = settings.value;
  const currentProgress = progress.value;
  const counts = wordCounts.value;

  return (
    <section class="home" data-testid="home-screen" aria-label={strings.home.screen}>
      <div class="home__garage">
        <GarageBackdrop class="home__garage-bg" />
        <button
          type="button"
          class="home__car"
          data-testid="home-car"
          aria-label={strings.home.car(carName)}
          onClick={() => navigate('#/garaza')}
        >
          <Car state="idle" number={carNumber} name={carName} />
        </button>
      </div>
      {/* Only shown for now; the hold-to-open parent gate comes in T-022. */}
      <button
        type="button"
        class="home__gear"
        data-testid="parent-gear"
        aria-label={strings.home.parentGear}
      >
        <GearIcon />
      </button>
      <ul class="home__levels" aria-label={strings.home.levels}>
        {LEVELS.map((level) => (
          <li key={level.id} class="home__level">
            {/* A level without words is shown locked too (architecture §9.2). */}
            <LevelCard
              level={level}
              locked={!isPlayable(currentProgress, level.id, counts[level.id])}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
