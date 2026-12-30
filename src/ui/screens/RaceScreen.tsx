// Race screen (PRD §3.2, architecture §10): the playable track. On entry it creates the race
// controller from the app services and starts the race; on exit it disposes it. It shows the race
// state through RaceStage (camera over the track world, ADR-0013): Kiki in the state of the phase,
// the big word bubble above him (tap → repeat the word), the drive to the next flag, raised flags and
// a short confetti burst; at the finish the trophy and the big house button (back to #/). The
// discreet thumb button (bottom left) is the parent's confirmation; when the microphone is unavailable
// a non-blocking strip tells the parent to use it (the only text, meant for the parent). The parent
// gear (top right, hold 3 s + PIN) stops the race and goes to the home screen (ADR-0006). The finish
// shows the icon of the reward granted for the race (architecture §9.3).
import { useEffect, useState } from 'preact/hooks';
import { HOME_HASH, navigate } from '../../app/router';
import { useServices, type AppServices } from '../../app/services';
import { garage, progress, settings } from '../../app/state';
import { getLevel } from '../../core/content/defaultContent';
import type { LevelId, Reward } from '../../core/model';
import { isUnlocked } from '../../core/progress/progress';
import { carLook, hornSound } from '../../core/rewards/rewards';
import { createRaceController, type RaceController } from '../../game/raceController';
import { readTimeScale } from '../../platform/clock';
import { Bubble } from '../components/Bubble';
import { Confetti } from '../components/Confetti';
import { HomeIcon, ThumbUpIcon } from '../components/icons';
import { MicBanner } from '../components/MicBanner';
import { ParentGate } from '../components/ParentGate';
import { RaceStage } from '../components/RaceStage';
import { RewardIcon } from '../components/RewardIcon';
import { Trophy } from '../components/Trophy';
import { preventContextMenu } from '../components/preventContextMenu';
import { strings } from '../strings';
import {
  carPosition,
  carStateForPhase,
  driveDurationMs,
  hasSteadyLights,
  showsBubble,
} from './raceView';
import './RaceScreen.css';

export interface RaceScreenProps {
  levelId: LevelId;
}

export function RaceScreen({ levelId }: RaceScreenProps) {
  const unlocked = isUnlocked(progress.value, levelId);

  // A locked level cannot be played: back to the home screen, without a history entry.
  useEffect(() => {
    if (!unlocked) navigate(HOME_HASH, { replace: true });
  }, [unlocked]);

  if (!unlocked) return null;
  return <RacePlay levelId={levelId} />;
}

/** A race controller for one visit of the track (settings as they are on entry). */
function newController(services: AppServices, levelId: LevelId): RaceController {
  const { repo, clock, recognizer, synth, clipPlayer, sfx } = services;
  return createRaceController(
    { repo, clock, recognizer, synth, clipPlayer, sfx },
    {
      levelId,
      settings: settings.peek(),
      // The home screen shows the newly unlocked level right away.
      onRaceCompleted: (saved) => {
        progress.value = saved;
      },
      // The home screen's car wears the new stripe/sticker right away.
      onGarageChanged: (saved) => {
        garage.value = saved;
      },
    },
  );
}

function RacePlay({ levelId }: RaceScreenProps) {
  const services = useServices();
  // Created once per mount (App remounts the screen for another level); started and disposed by the
  // effect below, so leaving the track stops speech, the recognizer and every timer.
  const [controller] = useState(() => newController(services, levelId));
  useEffect(() => {
    void controller.start();
    return () => controller.dispose();
  }, [controller]);

  const { carName, carNumber } = settings.value;
  // Kiki wears the stripe and sticker selected in the garage (architecture §9.3).
  const look = carLook(garage.value);
  const state = controller.raceState.value;
  const { phase } = state;
  const word = showsBubble(phase) ? state.words[state.flagIndex] : undefined;

  return (
    <section
      class="race"
      data-testid="race-screen"
      data-level-id={levelId}
      data-phase={phase}
      data-flag-index={state.flagIndex}
      data-attempt={state.attempt}
      data-input-mode={state.inputMode}
      aria-label={strings.race.screen(getLevel(levelId).order)}
      onContextMenu={preventContextMenu}
    >
      <RaceStage
        position={carPosition(state)}
        raisedFlags={state.raisedFlags}
        carState={carStateForPhase(phase)}
        carSteadyLights={hasSteadyLights(phase)}
        carNumber={carNumber}
        carName={carName}
        carStripeColor={look.stripeColor}
        carSticker={look.sticker}
        driveMs={driveDurationMs(phase, readTimeScale(window))}
        bubble={
          word && (
            <Bubble
              // A new element for every flag (fresh fade-in, no stale photo).
              key={`${state.flagIndex}-${word.id}`}
              image={word.image}
              label={strings.race.bubble}
              onTap={controller.tapBubble}
            />
          )
        }
      />
      {phase !== 'finished' && (
        <button
          type="button"
          class="race__confirm"
          data-testid="parent-confirm"
          aria-label={strings.race.parentConfirm}
          onClick={controller.confirm}
        >
          <ThumbUpIcon />
        </button>
      )}
      <div class="race__mic">
        <MicBanner show={state.micNotice} />
      </div>
      <Confetti burst={controller.confetti.value} />
      {phase === 'finished' && (
        <RaceFinish
          reward={controller.newReward.value}
          carNumber={carNumber}
          onHorn={(reward) => void services.sfx.play(hornSound(reward.value)).catch(() => {})}
        />
      )}
      <ParentGate
        class="race__gear"
        onUnlock={() => {
          // Stop speech, the recognizer and every timer right away (unmounting disposes again,
          // which is a no-op). `replace`: a back gesture on home does not restart the race.
          controller.dispose();
          navigate(HOME_HASH, { replace: true });
        }}
      />
    </section>
  );
}

interface RaceFinishProps {
  /** The reward granted for this race; null (empty slot, hidden) when there is none (yet). */
  reward: Reward | null;
  carNumber: number;
  onHorn: (reward: Reward) => void;
}

/**
 * The finish (PRD §3.2): trophy, the icon of the new reward (`reward-new`; empty when the catalog is
 * used up) and the big house button back to the home screen. The progress is saved by the controller (completeRace);
 * leaving unmounts the screen, which disposes the race. `replace`: a back gesture on the home screen
 * does not restart the finished race.
 */
function RaceFinish({ reward, carNumber, onHorn }: RaceFinishProps) {
  return (
    <div
      class="race__finish"
      data-testid="race-finish"
      role="group"
      aria-label={strings.race.finish}
    >
      <div class="race__trophy">
        <Trophy />
      </div>
      <div class="race__finish-row">
        <div
          class="race__reward"
          data-testid="reward-new"
          data-reward-id={reward?.id}
          data-reward-kind={reward?.kind}
        >
          {reward && (
            <RewardIcon reward={reward} carNumber={carNumber} onHorn={() => onHorn(reward)} />
          )}
        </div>
        <button
          type="button"
          class="race__home"
          data-testid="go-home"
          aria-label={strings.race.goHome}
          onClick={() => navigate(HOME_HASH, { replace: true })}
        >
          <HomeIcon />
        </button>
      </div>
    </div>
  );
}
