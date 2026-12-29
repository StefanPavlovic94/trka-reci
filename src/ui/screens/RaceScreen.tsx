// Race screen (PRD §3.2, architecture §10) — static for now: the race stage (camera over the track
// world, ADR-0013) with Kiki waiting at the start.
// The controller, bubble, thumb button and gear are wired in later tasks (T-018+). No visible text.
import { useEffect } from 'preact/hooks';
import { HOME_HASH, navigate } from '../../app/router';
import { progress, settings } from '../../app/state';
import { getLevel } from '../../core/content/defaultContent';
import type { LevelId } from '../../core/model';
import { isUnlocked } from '../../core/progress/progress';
import { RaceStage } from '../components/RaceStage';
import { strings } from '../strings';
import './RaceScreen.css';

export interface RaceScreenProps {
  levelId: LevelId;
}

export function RaceScreen({ levelId }: RaceScreenProps) {
  const unlocked = isUnlocked(progress.value, levelId);
  const { carName, carNumber } = settings.value;

  // A locked level cannot be played: back to the home screen, without a history entry.
  useEffect(() => {
    if (!unlocked) navigate(HOME_HASH, { replace: true });
  }, [unlocked]);

  if (!unlocked) return null;

  return (
    <section
      class="race"
      data-testid="race-screen"
      data-level-id={levelId}
      aria-label={strings.race.screen(getLevel(levelId).order)}
    >
      {/* Static for now: the car waits at the start (the controller drives it from T-018). */}
      <RaceStage
        position={0}
        raisedFlags={0}
        carState="idle"
        carNumber={carNumber}
        carName={carName}
      />
    </section>
  );
}
