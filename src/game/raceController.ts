// Race controller (architecture §8, ADR-0008): holds the race state, feeds events to the pure
// `raceReducer` and executes its effects through the ports (clock, speech, audio) and the repository.
// It publishes the state as a signal for the UI and draws nothing itself.
import { signal, type ReadonlySignal } from '@preact/signals';
import { getLevel } from '../core/content/defaultContent';
import type { Garage, LevelId, Progress, Reward, Settings, Word } from '../core/model';
import { completeRace } from '../core/progress/progress';
import { grantNext } from '../core/rewards/rewards';
import {
  FINISH_FLAG,
  TIMING,
  initRace,
  raceReducer,
  type RaceConfig,
  type RaceEffect,
  type RaceEvent,
  type RaceState,
  type TimerId,
} from '../core/race/raceMachine';
import type { Rng } from '../core/race/rng';
import { pickRaceWords } from '../core/race/wordPicker';
import { localDate, totalsByWord, type StatKind } from '../core/stats/stats';
import type {
  ClipPlayer,
  Clock,
  RecognizerError,
  Sfx,
  SpeechRecognizer,
  SpeechSynth,
} from '../platform/ports';
import type { Repository } from '../storage/repository';

export interface RaceControllerDeps {
  repo: Repository;
  clock: Clock;
  recognizer: SpeechRecognizer;
  synth: SpeechSynth;
  clipPlayer: ClipPlayer;
  sfx: Sfx;
  /** Randomness for the word pick (tests pass a seeded rng); defaults to `Math.random`. */
  rng?: Rng;
}

export interface RaceControllerOptions {
  levelId: LevelId;
  settings: Settings;
  /** Called with the saved progress after a finished race (e.g. to refresh the app's signal). */
  onRaceCompleted?: (progress: Progress) => void;
  /** Called with the saved garage after a finished race granted a new reward (architecture §9.3). */
  onGarageChanged?: (garage: Garage) => void;
}

export interface RaceController {
  /** Current race state; `phase: 'idle'` with no words until `start()` has picked them. */
  readonly raceState: ReadonlySignal<RaceState>;
  /** Incremented on every `confetti` effect; the UI shows a short confetti burst when it changes. */
  readonly confetti: ReadonlySignal<number>;
  /**
   * The reward granted for this race (shown on the finish screen); null before the finish, when the
   * catalog is used up or when saving it failed.
   */
  readonly newReward: ReadonlySignal<Reward | null>;
  /** Picks the words (wordPicker + statistics from the repository) and sends `START`. Once only. */
  start(): Promise<void>;
  /** Parent's confirmation (PARENT_CONFIRM). */
  confirm(): void;
  /** Tap on the word bubble (BUBBLE_TAP): repeat the word. */
  tapBubble(): void;
  /** Resolves when every repository write issued so far (statistics, progress, garage) has finished. */
  flush(): Promise<void>;
  /** Leaving the track: stops speech, the recognizer and every timer; later events are ignored. */
  dispose(): void;
}

/** Recognizer errors after which the race continues with parent confirmation only. */
const MIC_UNAVAILABLE_ERRORS: readonly RecognizerError[] = [
  'not-allowed',
  'unsupported',
  'network',
];

export function createRaceController(
  deps: RaceControllerDeps,
  options: RaceControllerOptions,
): RaceController {
  const { repo, clock, recognizer, synth, clipPlayer, sfx } = deps;
  const { levelId, settings } = options;
  const level = getLevel(levelId);
  const config: RaceConfig = {
    maxAttempts: settings.maxAttempts,
    sensitivity: settings.sensitivity,
    matchMode: level.matchMode,
    micEnabled: settings.micEnabled,
    childName: settings.childName,
    carName: settings.carName,
  };

  const raceState = signal<RaceState>(initRace(levelId, [], config));
  const confetti = signal(0);
  const newReward = signal<Reward | null>(null);

  let started = false;
  let disposed = false;
  /**
   * The microphone stays on for the whole race (starting it per flag took seconds on Android and
   * missed a child who answers right away). Results reach the reducer only while it listens; the
   * last one heard between the end of the word and the start of listening is replayed then.
   */
  let accepting = false;
  let collecting = false;
  let pending: { alternatives: string[]; isFinal: boolean } | null = null;
  /** Bumped by every speakWord / cancelSpeech / dispose; a stale speech never sends SPEECH_ENDED. */
  let speechGeneration = 0;
  const timers = new Map<TimerId, number>();
  const driveTimers = new Set<number>();
  /** Repository writes run one after another (completeRace reads, then writes progress). */
  let writes: Promise<void> = Promise.resolve();

  // Events raised while effects run (e.g. a recognizer that errors synchronously in start()) are
  // queued and handled after the current event's effects, so the reducer always sees a stable state.
  const queue: RaceEvent[] = [];
  let dispatching = false;

  function dispatch(event: RaceEvent): void {
    if (disposed) return;
    queue.push(event);
    if (dispatching) return;
    dispatching = true;
    try {
      for (let next = queue.shift(); next && !disposed; next = queue.shift()) {
        const step = raceReducer(raceState.value, next, config);
        raceState.value = step.state;
        for (const effect of step.effects) {
          if (disposed) break;
          run(effect);
        }
        // The microphone turns off at the finish line.
        if (
          config.micEnabled &&
          (step.state.phase === 'finishing' || step.state.phase === 'finished')
        )
          recognizer.stop();
      }
    } finally {
      queue.length = 0;
      dispatching = false;
    }
  }

  function run(effect: RaceEffect): void {
    switch (effect.type) {
      case 'speakWord':
        speakWord(effect.word, effect.slow);
        break;
      case 'speakPhrase':
        synth.speak(effect.text).catch(logError);
        break;
      case 'cancelSpeech':
        cancelSpeech();
        break;
      case 'startListening':
        if (!config.micEnabled) break;
        recognizer.start();
        accepting = true;
        collecting = false;
        if (pending) {
          const heard = pending;
          pending = null;
          dispatch({ type: 'RESULT', ...heard });
        }
        break;
      case 'stopListening':
        if (!config.micEnabled) break;
        accepting = false;
        collecting = false;
        pending = null;
        break;
      case 'startTimer':
        startTimer(effect.id, effect.ms);
        break;
      case 'cancelTimer':
        cancelTimer(effect.id);
        break;
      case 'sfx':
        sfx.play(effect.name).catch(logError);
        break;
      case 'driveTo':
        driveTo(effect.flag);
        break;
      case 'confetti':
        confetti.value += 1;
        break;
      case 'recordStat':
        recordStat(effect.wordId, effect.kind);
        break;
      case 'completeRace':
        enqueueWrite(async () => {
          const progress = completeRace(await repo.getProgress(), effect.levelId);
          await repo.saveProgress(progress);
          options.onRaceCompleted?.(progress);
          // The reward of this race, by the number of finished races (ADR-0005).
          const granted = grantNext(await repo.getGarage(), progress.completedRaces);
          if (!granted.reward) return;
          await repo.saveGarage(granted.garage);
          newReward.value = granted.reward;
          options.onGarageChanged?.(granted.garage);
        });
        break;
    }
  }

  function speakWord(word: Word, slow: boolean): void {
    const generation = ++speechGeneration;
    const isCurrent = () => !disposed && generation === speechGeneration;
    void (async () => {
      const blob = word.recordingId ? await recordingBlob(word.recordingId) : undefined;
      if (!isCurrent()) return;
      if (blob) await clipPlayer.play(blob, { slow });
      else await synth.speak(word.text, { slow, stretch: level.stretchTts });
      if (!isCurrent()) return;
      if (config.micEnabled) {
        // What the microphone heard so far is the car itself; the child's answer comes next.
        recognizer.ignoreCurrent();
        pending = null;
        collecting = !accepting;
      }
      dispatch({ type: 'SPEECH_ENDED' });
    })().catch(logError);
  }

  async function recordingBlob(mediaId: string): Promise<Blob | undefined> {
    try {
      return (await repo.getMedia(mediaId))?.blob;
    } catch (e) {
      logError(e);
      return undefined; // fall back to speech synthesis
    }
  }

  function cancelSpeech(): void {
    speechGeneration++;
    synth.cancel();
    clipPlayer.stop();
  }

  function startTimer(id: TimerId, ms: number): void {
    cancelTimer(id);
    const handle = clock.setTimeout(() => {
      timers.delete(id);
      dispatch({ type: 'TIMER', id });
    }, ms);
    timers.set(id, handle);
  }

  function cancelTimer(id: TimerId): void {
    const handle = timers.get(id);
    if (handle === undefined) return;
    clock.clearTimeout(handle);
    timers.delete(id);
  }

  function driveTo(flag: number): void {
    const finish = flag === FINISH_FLAG;
    const handle = clock.setTimeout(
      () => {
        driveTimers.delete(handle);
        dispatch({ type: finish ? 'FINISH_DONE' : 'ADVANCE_DONE' });
      },
      finish ? TIMING.finishMs : TIMING.driveMs,
    );
    driveTimers.add(handle);
  }

  function recordStat(wordId: string, kind: StatKind): void {
    const now = clock.now();
    const date = localDate(now);
    const successAt = kind === 'shown' ? undefined : new Date(now).toISOString();
    enqueueWrite(() => repo.addStat(wordId, date, { [kind]: 1 }, successAt));
  }

  function enqueueWrite(write: () => Promise<void>): void {
    writes = writes.then(write).catch(logError);
  }

  function logError(e: unknown): void {
    console.error('[raceController]', e);
  }

  const onResult: SpeechRecognizer['onResult'] = (alternatives, isFinal) => {
    if (accepting) dispatch({ type: 'RESULT', alternatives, isFinal });
    else if (collecting) pending = { alternatives, isFinal };
  };
  const onError: SpeechRecognizer['onError'] = (error) => {
    if (!MIC_UNAVAILABLE_ERRORS.includes(error)) return;
    accepting = false;
    collecting = false;
    pending = null;
    recognizer.stop();
    dispatch({ type: 'MIC_UNAVAILABLE', reason: error });
  };
  recognizer.onResult = onResult;
  recognizer.onError = onError;

  return {
    raceState,
    confetti,
    newReward,
    async start() {
      if (started) return;
      started = true;
      const [words, stats] = await Promise.all([repo.listWords(levelId), repo.listStats()]);
      if (disposed) return;
      const picked = pickRaceWords(words, totalsByWord(stats), deps.rng ?? Math.random);
      raceState.value = initRace(levelId, picked, config);
      // Warm the microphone up while the car says the first word.
      if (config.micEnabled) recognizer.start();
      dispatch({ type: 'START' });
    },
    confirm: () => dispatch({ type: 'PARENT_CONFIRM' }),
    tapBubble: () => dispatch({ type: 'BUBBLE_TAP' }),
    flush: () => writes,
    dispose() {
      if (disposed) return;
      disposed = true;
      speechGeneration++;
      synth.cancel();
      clipPlayer.stop();
      recognizer.stop();
      // The recognizer is shared by the app: detach only if a newer race has not taken it over.
      if (recognizer.onResult === onResult) recognizer.onResult = null;
      if (recognizer.onError === onError) recognizer.onError = null;
      for (const handle of timers.values()) clock.clearTimeout(handle);
      for (const handle of driveTimers) clock.clearTimeout(handle);
      timers.clear();
      driveTimers.clear();
    },
  };
}
