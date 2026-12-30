// Child home screen (PRD §3.1, architecture §10): Kiki in the garage (wearing the stripe and sticker
// selected in the garage, §9.3), four track maps, parent gear.
// No visible text: every control has an aria-label instead.
import { PARENT_HOME_HASH, navigate } from '../../app/router';
import { useServices } from '../../app/services';
import { garage, parentSession, progress, settings, wordCounts } from '../../app/state';
import { LEVELS } from '../../core/content/defaultContent';
import type { Level } from '../../core/model';
import { isPlayable } from '../../core/progress/progress';
import { carLook } from '../../core/rewards/rewards';
import { Car } from '../components/Car';
import { GarageBackdrop } from '../components/GarageBackdrop';
import { LevelMap } from '../components/LevelMap';
import { ParentGate } from '../components/ParentGate';
import { preventContextMenu } from '../components/preventContextMenu';
import { strings } from '../strings';
import './HomeScreen.css';

function LevelCard({ level, locked }: { level: Level; locked: boolean }) {
  const { sfx, synth } = useServices();
  const start = () => {
    // iOS lets audio and speech start only from a gesture (architecture §11.6): unlock the
    // AudioContext and warm up speech synthesis with an empty utterance before the race starts.
    sfx.unlock();
    synth.speak('').catch(() => {});
    navigate(`#/staza/${level.id}`);
  };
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
      onClick={locked ? undefined : start}
    >
      <LevelMap color={level.color} locked={locked} />
    </button>
  );
}

function openParentArea() {
  parentSession.value = true;
  navigate(PARENT_HOME_HASH);
}

export function HomeScreen() {
  const { carName, carNumber } = settings.value;
  const currentProgress = progress.value;
  const counts = wordCounts.value;
  const { stripeColor, sticker } = carLook(garage.value);

  return (
    <section
      class="home"
      data-testid="home-screen"
      aria-label={strings.home.screen}
      onContextMenu={preventContextMenu}
    >
      <div class="home__garage">
        <GarageBackdrop class="home__garage-bg" />
        <button
          type="button"
          class="home__car"
          data-testid="home-car"
          aria-label={strings.home.car(carName)}
          onClick={() => navigate('#/garaza')}
        >
          <Car
            state="idle"
            number={carNumber}
            name={carName}
            stripeColor={stripeColor}
            sticker={sticker}
          />
        </button>
      </div>
      {/* Hold 3 s + PIN (ADR-0006): opens the parent area. */}
      <ParentGate class="home__gear" onUnlock={openParentArea} />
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
