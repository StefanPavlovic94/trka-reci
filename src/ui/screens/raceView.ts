// What the race screen shows for a race state (architecture §10). Pure functions, no DOM: the car's
// visual state, where the car stands on the track, how long the drive transition lasts and whether
// the word bubble is shown.
import { FINISH_FLAG, TIMING, type Phase, type RaceState } from '../../core/race/raceMachine';
import type { CarState } from '../components/Car';

/**
 * Phase → car state (architecture §10): speaking → talking, waiting for the child → listening,
 * driving to the next flag or the finish → driving, otherwise idle.
 */
export function carStateForPhase(phase: Phase): CarState {
  switch (phase) {
    case 'speaking':
    case 'speakingFinal':
      return 'talking';
    case 'gap':
    case 'listening':
    case 'waitingConfirm':
      return 'listening';
    case 'advancing':
    case 'finishing':
      return 'driving';
    default:
      return 'idle';
  }
}

/** In `waitingConfirm` the headlights shine without pulsing (nobody is listening, the parent confirms). */
export function hasSteadyLights(phase: Phase): boolean {
  return phase === 'waitingConfirm';
}

/**
 * Car position on the track (0 start, 1..5 flags, 6 finish). While advancing the car is already
 * heading to the next flag (`driveTo(flagIndex + 1)`), so the stage starts the drive transition at
 * once; the flag is raised when it arrives (`raisedFlags` grows on ADVANCE_DONE).
 */
export function carPosition(state: Pick<RaceState, 'phase' | 'raisedFlags'>): number {
  switch (state.phase) {
    case 'advancing':
      return state.raisedFlags + 1;
    case 'finishing':
    case 'finished':
      return FINISH_FLAG;
    default:
      return state.raisedFlags;
  }
}

/**
 * Duration of the drive transition in ms: TIMING.driveMs to a flag, TIMING.finishMs to the finish,
 * multiplied by the e2e time scale — the same waits the controller uses before ADVANCE_DONE /
 * FINISH_DONE.
 */
export function driveDurationMs(phase: Phase, timeScale: number): number {
  const ms = phase === 'finishing' || phase === 'finished' ? TIMING.finishMs : TIMING.driveMs;
  return ms * timeScale;
}

/** The word bubble is shown while the car says the word and waits for the child. */
export function showsBubble(phase: Phase): boolean {
  switch (phase) {
    case 'speaking':
    case 'gap':
    case 'listening':
    case 'waitingConfirm':
    case 'speakingFinal':
      return true;
    default:
      return false;
  }
}
