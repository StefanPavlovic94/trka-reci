// Race screen (PRD §3.2, architecture §10) — static for now: the track with Kiki waiting at the start.
// The controller, bubble, thumb button and gear are wired in later tasks (T-018+). No visible text.
import { useEffect } from 'preact/hooks';
import { HOME_HASH, navigate } from '../../app/router';
import { progress, settings } from '../../app/state';
import { getLevel } from '../../core/content/defaultContent';
import type { LevelId } from '../../core/model';
import { isUnlocked } from '../../core/progress/progress';
import { Car } from '../components/Car';
import { Track } from '../components/Track';
import {
  CAR_BOTTOM_Y,
  CAR_WIDTH,
  toPercentX,
  toPercentY,
  trackLayout,
} from '../components/trackLayout';
import { strings } from '../strings';
import './RaceScreen.css';

export interface RaceScreenProps {
  levelId: LevelId;
}

/** Inline position of the car overlay so that its center stands on track position `position`. */
function carStyle(position: number) {
  const x = trackLayout()[position];
  return {
    left: `${toPercentX(x - CAR_WIDTH / 2)}%`,
    width: `${toPercentX(CAR_WIDTH)}%`,
    bottom: `${100 - toPercentY(CAR_BOTTOM_Y)}%`,
  };
}

export function RaceScreen({ levelId }: RaceScreenProps) {
  const unlocked = isUnlocked(progress.value, levelId);
  const { carName, carNumber } = settings.value;

  // A locked level cannot be played: back to the home screen, without a history entry.
  useEffect(() => {
    if (!unlocked) navigate(HOME_HASH, { replace: true });
  }, [unlocked]);

  if (!unlocked) return null;

  const position = 0; // the car waits at the start
  return (
    <section
      class="race"
      data-testid="race-screen"
      data-level-id={levelId}
      aria-label={strings.race.screen(getLevel(levelId).order)}
    >
      <div class="race__stage">
        <div class="race__track" data-testid="race-track">
          <Track raisedFlags={0} />
          <div
            class="race__car"
            data-testid="race-car"
            data-position={position}
            style={carStyle(position)}
          >
            <Car state="idle" number={carNumber} name={carName} />
          </div>
        </div>
      </div>
      <div class="race__ground" />
    </section>
  );
}
