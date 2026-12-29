/**
 * Race flow as a pure reducer (architecture §8, ADR-0008):
 * `(state, event, config) → { state, effects }`. The reducer never starts timers, speech or sound;
 * it only returns effects that `game/raceController` executes. Any state/event combination not
 * covered by the rules leaves the state unchanged (same object) and returns no effects.
 */
import { matchWord } from '../matching/matcher';
import type { Level, LevelId, RecognizerError, Sensitivity, SfxName, Word } from '../model';

export type Phase =
  | 'idle'
  | 'speaking'
  | 'gap'
  | 'listening'
  | 'waitingConfirm'
  | 'speakingFinal'
  | 'advancing'
  | 'finishing'
  | 'finished';

export type InputMode = 'mic' | 'confirmOnly';
export type Outcome = 'recognized' | 'confirmed' | 'fallback';
export type TimerId = 'gap' | 'silence';

export interface RaceState {
  levelId: LevelId;
  /** The race words (wordPicker, normally 5). */
  words: Word[];
  /** 0..words.length-1 = current flag (word). */
  flagIndex: number;
  /** 1..maxAttempts */
  attempt: number;
  phase: Phase;
  inputMode: InputMode;
  lastOutcome: Outcome | null;
  /** 0..words.length */
  raisedFlags: number;
  /** Show the parent a notice about the microphone. */
  micNotice: boolean;
}

export interface RaceConfig {
  maxAttempts: number;
  sensitivity: Sensitivity;
  matchMode: Level['matchMode'];
  micEnabled: boolean;
  childName: string;
  carName: string;
}

export type RaceEvent =
  | { type: 'START' }
  | { type: 'SPEECH_ENDED' }
  | { type: 'TIMER'; id: TimerId }
  | { type: 'RESULT'; alternatives: string[]; isFinal: boolean }
  | { type: 'PARENT_CONFIRM' }
  | { type: 'BUBBLE_TAP' }
  | { type: 'MIC_UNAVAILABLE'; reason: RecognizerError }
  | { type: 'ADVANCE_DONE' }
  | { type: 'FINISH_DONE' };

export type RaceEffect =
  /** Parent's recording if present, otherwise speech synthesis (stretch per level). */
  | { type: 'speakWord'; word: Word; slow: boolean }
  /** Praise (speech synthesis). */
  | { type: 'speakPhrase'; text: string }
  | { type: 'cancelSpeech' }
  | { type: 'startListening' }
  | { type: 'stopListening' }
  | { type: 'startTimer'; id: TimerId; ms: number }
  | { type: 'cancelTimer'; id: TimerId }
  | { type: 'sfx'; name: SfxName }
  /** 1..5 = flag, 6 = finish line. */
  | { type: 'driveTo'; flag: number }
  | { type: 'confetti' }
  | { type: 'recordStat'; wordId: string; kind: 'shown' | 'recognized' | 'confirmed' }
  | { type: 'completeRace'; levelId: LevelId };

export interface RaceStep {
  state: RaceState;
  effects: RaceEffect[];
}

export const TIMING = Object.freeze({ gapMs: 600, silenceMs: 8000, driveMs: 1500, finishMs: 2000 });

/** `driveTo` target of the finish line. */
export const FINISH_FLAG = 6;

/** Praise words, rotated per flag (ADR-0010). */
export const PRAISES = Object.freeze(['Bravo', 'Super', 'Tako je'] as const);

/** Praise after a success on flag `flagIndex`: "Bravo!" or "Bravo, <name>!". */
export function praiseText(flagIndex: number, childName: string): string {
  return withName(PRAISES[flagIndex % PRAISES.length], childName);
}

/** Phrase at the finish line: "Bravo[, <name>]! <carName> je stigao na cilj!". */
export function finishText(childName: string, carName: string): string {
  return `${withName('Bravo', childName)} ${carName} je stigao na cilj!`;
}

function withName(praise: string, childName: string): string {
  const name = childName.trim();
  return name === '' ? `${praise}!` : `${praise}, ${name}!`;
}

export function initRace(levelId: LevelId, words: Word[], config: RaceConfig): RaceState {
  return {
    levelId,
    words,
    flagIndex: 0,
    attempt: 1,
    phase: 'idle',
    inputMode: config.micEnabled ? 'mic' : 'confirmOnly',
    lastOutcome: null,
    raisedFlags: 0,
    micNotice: false,
  };
}

const SUCCESS_PHASES: readonly Phase[] = [
  'speaking',
  'gap',
  'listening',
  'waitingConfirm',
  'speakingFinal',
];
const BUBBLE_PHASES: readonly Phase[] = ['gap', 'listening', 'waitingConfirm'];

function unchanged(state: RaceState): RaceStep {
  return { state, effects: [] };
}

function currentWord(state: RaceState): Word {
  return state.words[state.flagIndex];
}

/** Rule 1: start flag `flagIndex` (first attempt). */
function startFlag(state: RaceState, flagIndex: number, effects: RaceEffect[]): RaceStep {
  const next: RaceState = { ...state, flagIndex, attempt: 1, phase: 'speaking', lastOutcome: null };
  const word = currentWord(next);
  return {
    state: next,
    effects: [
      ...effects,
      { type: 'recordStat', wordId: word.id, kind: 'shown' },
      { type: 'speakWord', word, slow: false },
    ],
  };
}

/** Rule 6: failed attempt (non-matching final result or silence timeout). */
function failedAttempt(state: RaceState, config: RaceConfig): RaceStep {
  const effects: RaceEffect[] = [{ type: 'stopListening' }, { type: 'cancelTimer', id: 'silence' }];
  const word = currentWord(state);
  if (state.attempt < config.maxAttempts) {
    return {
      state: { ...state, attempt: state.attempt + 1, phase: 'speaking' },
      effects: [...effects, { type: 'speakWord', word, slow: false }],
    };
  }
  return {
    state: { ...state, phase: 'speakingFinal' },
    effects: [...effects, { type: 'speakWord', word, slow: true }],
  };
}

/** Rule 9: success by recognition or parent confirmation. */
function success(state: RaceState, kind: 'recognized' | 'confirmed', config: RaceConfig): RaceStep {
  return {
    state: { ...state, phase: 'advancing', lastOutcome: kind },
    effects: [
      { type: 'cancelSpeech' },
      { type: 'stopListening' },
      { type: 'cancelTimer', id: 'gap' },
      { type: 'cancelTimer', id: 'silence' },
      { type: 'recordStat', wordId: currentWord(state).id, kind },
      { type: 'sfx', name: 'engine' },
      { type: 'speakPhrase', text: praiseText(state.flagIndex, config.childName) },
      { type: 'driveTo', flag: state.flagIndex + 1 },
    ],
  };
}

export function raceReducer(state: RaceState, event: RaceEvent, config: RaceConfig): RaceStep {
  const { phase } = state;
  switch (event.type) {
    case 'START':
      // Rule 1. A race without words cannot start.
      if (phase !== 'idle' || state.words.length === 0) return unchanged(state);
      return startFlag(state, 0, []);

    case 'SPEECH_ENDED':
      if (phase === 'speaking') {
        // Rule 2.
        if (state.inputMode === 'mic') {
          return {
            state: { ...state, phase: 'gap' },
            effects: [{ type: 'startTimer', id: 'gap', ms: TIMING.gapMs }],
          };
        }
        return { state: { ...state, phase: 'waitingConfirm' }, effects: [] };
      }
      if (phase === 'speakingFinal') {
        // Rule 7: move on gently; no confetti, no praise, no success stat.
        return {
          state: { ...state, phase: 'advancing', lastOutcome: 'fallback' },
          effects: [
            { type: 'sfx', name: 'engineSoft' },
            { type: 'driveTo', flag: state.flagIndex + 1 },
          ],
        };
      }
      return unchanged(state);

    case 'TIMER':
      if (event.id === 'gap' && phase === 'gap') {
        // Rule 3.
        return {
          state: { ...state, phase: 'listening' },
          effects: [
            { type: 'startListening' },
            { type: 'startTimer', id: 'silence', ms: TIMING.silenceMs },
          ],
        };
      }
      if (event.id === 'silence' && phase === 'listening') {
        // Rule 5.
        return failedAttempt(state, config);
      }
      return unchanged(state);

    case 'RESULT': {
      // Rule 4: results outside 'listening' are ignored ("the car does not hear itself").
      if (phase !== 'listening') return unchanged(state);
      const result = matchWord({
        alternatives: event.alternatives,
        word: currentWord(state),
        sensitivity: config.sensitivity,
        matchMode: config.matchMode,
      });
      if (result.matched) return success(state, 'recognized', config);
      if (event.isFinal) return failedAttempt(state, config);
      // The child is saying something: restart the silence timer.
      return {
        state,
        effects: [
          { type: 'cancelTimer', id: 'silence' },
          { type: 'startTimer', id: 'silence', ms: TIMING.silenceMs },
        ],
      };
    }

    case 'PARENT_CONFIRM':
      // Rule 8.
      if (!SUCCESS_PHASES.includes(phase)) return unchanged(state);
      return success(state, 'confirmed', config);

    case 'ADVANCE_DONE': {
      // Rule 10.
      if (phase !== 'advancing') return unchanged(state);
      const raisedFlags = state.raisedFlags + 1;
      const effects: RaceEffect[] = [{ type: 'sfx', name: 'tink' }];
      if (state.lastOutcome !== 'fallback') {
        effects.push({ type: 'confetti' }, { type: 'sfx', name: 'joy' });
      }
      const advanced: RaceState = { ...state, raisedFlags };
      if (state.flagIndex + 1 < state.words.length) {
        return startFlag(advanced, state.flagIndex + 1, effects);
      }
      return {
        state: { ...advanced, phase: 'finishing' },
        effects: [...effects, { type: 'driveTo', flag: FINISH_FLAG }],
      };
    }

    case 'FINISH_DONE':
      // Rule 11.
      if (phase !== 'finishing') return unchanged(state);
      return {
        state: { ...state, phase: 'finished' },
        effects: [
          { type: 'sfx', name: 'fanfare' },
          { type: 'completeRace', levelId: state.levelId },
          { type: 'speakPhrase', text: finishText(config.childName, config.carName) },
        ],
      };

    case 'BUBBLE_TAP':
      // Rule 12: repeat the word, same attempt.
      if (!BUBBLE_PHASES.includes(phase)) return unchanged(state);
      return {
        state: { ...state, phase: 'speaking' },
        effects: [
          { type: 'stopListening' },
          { type: 'cancelTimer', id: 'gap' },
          { type: 'cancelTimer', id: 'silence' },
          { type: 'speakWord', word: currentWord(state), slow: false },
        ],
      };

    case 'MIC_UNAVAILABLE':
      // Rule 13: continue with parent confirmation only.
      if (phase === 'finished') return unchanged(state);
      return {
        state: {
          ...state,
          inputMode: 'confirmOnly',
          micNotice: true,
          phase: phase === 'gap' || phase === 'listening' ? 'waitingConfirm' : phase,
        },
        effects: [
          { type: 'stopListening' },
          { type: 'cancelTimer', id: 'silence' },
          { type: 'cancelTimer', id: 'gap' },
        ],
      };
  }
}
