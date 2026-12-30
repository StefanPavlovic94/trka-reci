import { describe, expect, it } from 'vitest';
import type { Word } from '../model';
import {
  FINISH_FLAG,
  finishText,
  initRace,
  type Phase,
  praiseText,
  type RaceConfig,
  type RaceEffect,
  type RaceEvent,
  raceReducer,
  type RaceState,
  TIMING,
} from './raceMachine';

const TEXTS = ['auto', 'lopta', 'kuca', 'maca', 'riba'];
const WORDS: Word[] = TEXTS.map((text, i) => ({
  id: `w${i}`,
  levelId: 'l2',
  text,
  passPhrases: [],
  order: i,
  image: { kind: 'emoji', emoji: '🚗' },
}));

const CONFIG: RaceConfig = {
  maxAttempts: 3,
  sensitivity: 'medium',
  matchMode: 'words',
  micEnabled: true,
  childName: '',
  carName: 'Kiki',
};

const ALL_PHASES: Phase[] = [
  'idle',
  'speaking',
  'gap',
  'listening',
  'waitingConfirm',
  'speakingFinal',
  'advancing',
  'finishing',
  'finished',
];

const MISS = 'xyz qqq';

function cfg(over: Partial<RaceConfig> = {}): RaceConfig {
  return { ...CONFIG, ...over };
}

function fresh(config = CONFIG): RaceState {
  return initRace('l2', WORDS, config);
}

/** Feeds events one by one; returns the final state and the effects of the last event. */
function run(state: RaceState, events: RaceEvent[], config = CONFIG) {
  let step = { state, effects: [] as RaceEffect[] };
  for (const e of events) step = raceReducer(step.state, e, config);
  return step;
}

/** A state in the given phase on flag `flagIndex` (for focused rule tests). */
function inPhase(phase: Phase, over: Partial<RaceState> = {}): RaceState {
  return { ...fresh(), phase, ...over };
}

const START: RaceEvent = { type: 'START' };
const SPEECH_ENDED: RaceEvent = { type: 'SPEECH_ENDED' };
const TIMER_GAP: RaceEvent = { type: 'TIMER', id: 'gap' };
const TIMER_SILENCE: RaceEvent = { type: 'TIMER', id: 'silence' };
const CONFIRM: RaceEvent = { type: 'PARENT_CONFIRM' };
const TAP: RaceEvent = { type: 'BUBBLE_TAP' };
const ADVANCE: RaceEvent = { type: 'ADVANCE_DONE' };
const FINISH: RaceEvent = { type: 'FINISH_DONE' };
const MIC_OFF: RaceEvent = { type: 'MIC_UNAVAILABLE', reason: 'not-allowed' };
const say = (text: string, isFinal = true): RaceEvent => ({
  type: 'RESULT',
  alternatives: [text],
  isFinal,
});

/** From idle to 'listening' on the first flag (mic mode). */
const TO_LISTENING: RaceEvent[] = [START, SPEECH_ENDED, TIMER_GAP];

describe('TIMING', () => {
  it('matches architecture §8', () => {
    expect(TIMING).toEqual({ gapMs: 600, silenceMs: 8000, driveMs: 1500, finishMs: 2000 });
  });

  it('drives to a flag and through the finish in 1–2 s (PRD §3.2, T-038)', () => {
    for (const ms of [TIMING.driveMs, TIMING.finishMs]) {
      expect(ms).toBeGreaterThanOrEqual(1000);
      expect(ms).toBeLessThanOrEqual(2000);
    }
  });
});

describe('initRace', () => {
  it('starts idle on flag 0 with attempt 1 and nothing raised', () => {
    expect(fresh()).toEqual({
      levelId: 'l2',
      words: WORDS,
      flagIndex: 0,
      attempt: 1,
      phase: 'idle',
      inputMode: 'mic',
      lastOutcome: null,
      raisedFlags: 0,
      micNotice: false,
    });
  });

  it('uses confirmOnly when the microphone is disabled', () => {
    expect(fresh(cfg({ micEnabled: false })).inputMode).toBe('confirmOnly');
  });
});

describe('rule 1: START', () => {
  it("gives phase 'speaking', attempt 1, recordStat shown + speakWord(slow=false) for the first word", () => {
    const { state, effects } = raceReducer(fresh(), START, CONFIG);
    expect(state.phase).toBe('speaking');
    expect(state.attempt).toBe(1);
    expect(state.flagIndex).toBe(0);
    expect(effects).toEqual([
      { type: 'recordStat', wordId: 'w0', kind: 'shown' },
      { type: 'speakWord', word: WORDS[0], slow: false },
    ]);
  });

  it('is ignored once the race has started (no duplicate shown stat)', () => {
    const started = raceReducer(fresh(), START, CONFIG).state;
    const step = raceReducer(started, START, CONFIG);
    expect(step.state).toBe(started);
    expect(step.effects).toEqual([]);
  });

  it('is ignored for a race without words', () => {
    const empty = initRace('l2', [], CONFIG);
    const step = raceReducer(empty, START, CONFIG);
    expect(step.state).toBe(empty);
    expect(step.effects).toEqual([]);
  });
});

describe('rule 2: SPEECH_ENDED in speaking', () => {
  it("mic mode → 'gap' + startTimer gap 600", () => {
    const { state, effects } = run(fresh(), [START, SPEECH_ENDED]);
    expect(state.phase).toBe('gap');
    expect(effects).toEqual([{ type: 'startTimer', id: 'gap', ms: 600 }]);
  });

  it("confirmOnly → 'waitingConfirm' without timers", () => {
    const config = cfg({ micEnabled: false });
    const { state, effects } = run(fresh(config), [START, SPEECH_ENDED], config);
    expect(state.phase).toBe('waitingConfirm');
    expect(effects).toEqual([]);
  });
});

describe('rule 3: TIMER gap', () => {
  it("in 'gap' → 'listening' + startListening + startTimer silence 8000", () => {
    const { state, effects } = run(fresh(), TO_LISTENING);
    expect(state.phase).toBe('listening');
    expect(effects).toEqual([
      { type: 'startListening' },
      { type: 'startTimer', id: 'silence', ms: 8000 },
    ]);
  });

  it("TIMER silence in 'gap' is ignored", () => {
    const s = inPhase('gap');
    expect(raceReducer(s, TIMER_SILENCE, CONFIG)).toEqual({ state: s, effects: [] });
  });

  it("TIMER gap in 'listening' is ignored", () => {
    const s = inPhase('listening');
    expect(raceReducer(s, TIMER_GAP, CONFIG)).toEqual({ state: s, effects: [] });
  });
});

describe('rule 4: RESULT', () => {
  it.each(ALL_PHASES.filter((p) => p !== 'listening'))(
    "is ignored in '%s' (matching or not, final or interim)",
    (phase) => {
      const s = inPhase(phase);
      for (const e of [say('auto'), say('auto', false), say(MISS), say(MISS, false)]) {
        const step = raceReducer(s, e, CONFIG);
        expect(step.state).toBe(s);
        expect(step.effects).toEqual([]);
      }
    },
  );

  it('a result while the car speaks or during the gap does not change anything', () => {
    const speaking = run(fresh(), [START]).state;
    expect(raceReducer(speaking, say('auto'), CONFIG)).toEqual({ state: speaking, effects: [] });
    const gap = run(fresh(), [START, SPEECH_ENDED]).state;
    expect(raceReducer(gap, say('auto'), CONFIG)).toEqual({ state: gap, effects: [] });
  });

  it("a match → 'advancing' with recognized stat, engine, praise, driveTo(flagIndex+1), stopListening", () => {
    const { state, effects } = run(fresh(), [...TO_LISTENING, say('auto')]);
    expect(state.phase).toBe('advancing');
    expect(state.lastOutcome).toBe('recognized');
    expect(effects).toEqual([
      { type: 'cancelSpeech' },
      { type: 'stopListening' },
      { type: 'cancelTimer', id: 'gap' },
      { type: 'cancelTimer', id: 'silence' },
      { type: 'recordStat', wordId: 'w0', kind: 'recognized' },
      { type: 'sfx', name: 'engine' },
      { type: 'speakPhrase', text: 'Bravo!' },
      { type: 'driveTo', flag: 1 },
    ]);
  });

  it('an interim match also counts as success', () => {
    const { state, effects } = run(fresh(), [...TO_LISTENING, say('auto', false)]);
    expect(state.phase).toBe('advancing');
    expect(effects).toContainEqual({ type: 'recordStat', wordId: 'w0', kind: 'recognized' });
  });

  it('matches any of the alternatives, using the current word', () => {
    const s = inPhase('listening', { flagIndex: 1 });
    const step = raceReducer(
      s,
      { type: 'RESULT', alternatives: ['nesto', 'lopta'], isFinal: true },
      CONFIG,
    );
    expect(step.state.phase).toBe('advancing');
    expect(step.effects).toContainEqual({ type: 'recordStat', wordId: 'w1', kind: 'recognized' });
    expect(step.effects).toContainEqual({ type: 'driveTo', flag: 2 });
  });

  it('uses the configured match mode (level 1 collapses repeated letters)', () => {
    const brm: Word = { ...WORDS[0], id: 'b', text: 'brm' };
    const s: RaceState = { ...inPhase('listening'), words: [brm] };
    const step = raceReducer(
      s,
      say('brrrrrm'),
      cfg({ matchMode: 'sounds', sensitivity: 'strict' }),
    );
    expect(step.state.phase).toBe('advancing');
  });

  it('an interim non-match restarts the silence timer and keeps the state', () => {
    const listening = run(fresh(), TO_LISTENING).state;
    const step = raceReducer(listening, say(MISS, false), CONFIG);
    expect(step.state).toBe(listening);
    expect(step.effects).toEqual([
      { type: 'cancelTimer', id: 'silence' },
      { type: 'startTimer', id: 'silence', ms: 8000 },
    ]);
  });

  it('a final non-match is a failed attempt', () => {
    const { state, effects } = run(fresh(), [...TO_LISTENING, say(MISS)]);
    expect(state.phase).toBe('speaking');
    expect(state.attempt).toBe(2);
    expect(effects).toEqual([
      { type: 'stopListening' },
      { type: 'cancelTimer', id: 'silence' },
      { type: 'speakWord', word: WORDS[0], slow: false },
    ]);
  });
});

describe('rules 5–7: failed attempts and fallback', () => {
  it('TIMER silence in listening is a failed attempt (same effects as a final non-match)', () => {
    const viaSilence = run(fresh(), [...TO_LISTENING, TIMER_SILENCE]);
    const viaResult = run(fresh(), [...TO_LISTENING, say(MISS)]);
    expect(viaSilence).toEqual(viaResult);
  });

  it('a repeated attempt does not record shown again', () => {
    const { effects } = run(fresh(), [...TO_LISTENING, TIMER_SILENCE]);
    expect(effects.filter((e) => e.type === 'recordStat')).toEqual([]);
  });

  it("maxAttempts=3: after 3 failed attempts → speakWord(slow=true) in 'speakingFinal'", () => {
    const fail = [SPEECH_ENDED, TIMER_GAP, TIMER_SILENCE];
    const after2 = run(fresh(), [START, ...fail, ...fail]);
    expect(after2.state.phase).toBe('speaking');
    expect(after2.state.attempt).toBe(3);

    const after3 = run(after2.state, fail);
    expect(after3.state.phase).toBe('speakingFinal');
    expect(after3.state.attempt).toBe(3);
    expect(after3.effects).toEqual([
      { type: 'stopListening' },
      { type: 'cancelTimer', id: 'silence' },
      { type: 'speakWord', word: WORDS[0], slow: true },
    ]);
  });

  it('SPEECH_ENDED in speakingFinal → engineSoft + driveTo, no confetti, no success stat, no praise', () => {
    const s = inPhase('speakingFinal', { attempt: 3, flagIndex: 2 });
    const { state, effects } = raceReducer(s, SPEECH_ENDED, CONFIG);
    expect(state.phase).toBe('advancing');
    expect(state.lastOutcome).toBe('fallback');
    expect(effects).toEqual([
      { type: 'sfx', name: 'engineSoft' },
      { type: 'driveTo', flag: 3 },
    ]);
  });

  it("maxAttempts=1: the first failure already leads to 'speakingFinal'", () => {
    const config = cfg({ maxAttempts: 1 });
    const { state, effects } = run(fresh(config), [...TO_LISTENING, say(MISS)], config);
    expect(state.phase).toBe('speakingFinal');
    expect(state.attempt).toBe(1);
    expect(effects).toContainEqual({ type: 'speakWord', word: WORDS[0], slow: true });
  });

  it('after a fallback, ADVANCE_DONE gives tink without confetti/joy', () => {
    const s = inPhase('advancing', { lastOutcome: 'fallback' });
    const { effects } = raceReducer(s, ADVANCE, CONFIG);
    expect(effects.slice(0, 1)).toEqual([{ type: 'sfx', name: 'tink' }]);
    expect(effects).not.toContainEqual({ type: 'confetti' });
    expect(effects).not.toContainEqual({ type: 'sfx', name: 'joy' });
  });
});

describe('rules 8–9: PARENT_CONFIRM', () => {
  it.each(['speaking', 'gap', 'listening', 'waitingConfirm', 'speakingFinal'] as Phase[])(
    "in '%s' → success with recordStat confirmed and cancelSpeech",
    (phase) => {
      const s = inPhase(phase, { flagIndex: 3, attempt: 2 });
      const { state, effects } = raceReducer(s, CONFIRM, CONFIG);
      expect(state.phase).toBe('advancing');
      expect(state.lastOutcome).toBe('confirmed');
      expect(state.attempt).toBe(2);
      expect(effects).toEqual([
        { type: 'cancelSpeech' },
        { type: 'stopListening' },
        { type: 'cancelTimer', id: 'gap' },
        { type: 'cancelTimer', id: 'silence' },
        { type: 'recordStat', wordId: 'w3', kind: 'confirmed' },
        { type: 'sfx', name: 'engine' },
        { type: 'speakPhrase', text: 'Bravo!' },
        { type: 'driveTo', flag: 4 },
      ]);
    },
  );

  it.each(['idle', 'advancing', 'finishing', 'finished'] as Phase[])(
    "is ignored in '%s'",
    (phase) => {
      const s = inPhase(phase);
      const step = raceReducer(s, CONFIRM, CONFIG);
      expect(step.state).toBe(s);
      expect(step.effects).toEqual([]);
    },
  );
});

describe('praise (ADR-0010)', () => {
  it('rotates "Bravo!", "Super!", "Tako je!" over the flags', () => {
    expect([0, 1, 2, 3, 4].map((i) => praiseText(i, ''))).toEqual([
      'Bravo!',
      'Super!',
      'Tako je!',
      'Bravo!',
      'Super!',
    ]);
  });

  it('adds the child name only when it is not empty', () => {
    expect(praiseText(0, 'Dete Test')).toBe('Bravo, Dete Test!');
    expect(praiseText(2, 'Dete Test')).toBe('Tako je, Dete Test!');
    expect(praiseText(1, '')).toBe('Super!');
    expect(praiseText(1, '   ')).toBe('Super!');
    expect(finishText('', 'Kiki')).toBe('Bravo! Kiki je stigao na cilj!');
    expect(finishText(' Dete Test ', 'Kiki')).toBe('Bravo, Dete Test! Kiki je stigao na cilj!');
  });

  it('success praise in the reducer contains the child name only when set', () => {
    const named = cfg({ childName: 'Dete Test' });
    const withName = raceReducer(inPhase('listening', { flagIndex: 1 }), CONFIRM, named);
    expect(withName.effects).toContainEqual({ type: 'speakPhrase', text: 'Super, Dete Test!' });
    const without = raceReducer(inPhase('listening', { flagIndex: 1 }), CONFIRM, CONFIG);
    expect(without.effects).toContainEqual({ type: 'speakPhrase', text: 'Super!' });
  });
});

describe('rule 10: ADVANCE_DONE', () => {
  it('after a success: tink + confetti + joy, then the next flag (shown for the new word)', () => {
    const s = inPhase('advancing', { lastOutcome: 'recognized', attempt: 3 });
    const { state, effects } = raceReducer(s, ADVANCE, CONFIG);
    expect(state).toMatchObject({
      phase: 'speaking',
      flagIndex: 1,
      attempt: 1,
      raisedFlags: 1,
      lastOutcome: null,
    });
    expect(effects).toEqual([
      { type: 'sfx', name: 'tink' },
      { type: 'confetti' },
      { type: 'sfx', name: 'joy' },
      { type: 'recordStat', wordId: 'w1', kind: 'shown' },
      { type: 'speakWord', word: WORDS[1], slow: false },
    ]);
  });

  it("after the 5th flag → 'finishing' + driveTo(6)", () => {
    const s = inPhase('advancing', { lastOutcome: 'confirmed', flagIndex: 4, raisedFlags: 4 });
    const { state, effects } = raceReducer(s, ADVANCE, CONFIG);
    expect(state.phase).toBe('finishing');
    expect(state.raisedFlags).toBe(5);
    expect(effects).toEqual([
      { type: 'sfx', name: 'tink' },
      { type: 'confetti' },
      { type: 'sfx', name: 'joy' },
      { type: 'driveTo', flag: FINISH_FLAG },
    ]);
    expect(FINISH_FLAG).toBe(6);
  });

  it.each(ALL_PHASES.filter((p) => p !== 'advancing'))("is ignored in '%s'", (phase) => {
    const s = inPhase(phase);
    expect(raceReducer(s, ADVANCE, CONFIG)).toEqual({ state: s, effects: [] });
  });
});

describe('rule 11: FINISH_DONE', () => {
  it("in 'finishing' → 'finished' with fanfare, completeRace(levelId) and a phrase with carName", () => {
    const s = inPhase('finishing', { flagIndex: 4, raisedFlags: 5 });
    const { state, effects } = raceReducer(s, FINISH, cfg({ carName: 'Munja' }));
    expect(state.phase).toBe('finished');
    expect(effects).toEqual([
      { type: 'sfx', name: 'fanfare' },
      { type: 'completeRace', levelId: 'l2' },
      { type: 'speakPhrase', text: 'Bravo! Munja je stigao na cilj!' },
    ]);
  });

  it('the finish phrase contains the child name when set', () => {
    const s = inPhase('finishing');
    const { effects } = raceReducer(s, FINISH, cfg({ childName: 'Dete Test' }));
    expect(effects).toContainEqual({
      type: 'speakPhrase',
      text: 'Bravo, Dete Test! Kiki je stigao na cilj!',
    });
  });

  it.each(ALL_PHASES.filter((p) => p !== 'finishing'))("is ignored in '%s'", (phase) => {
    const s = inPhase(phase);
    expect(raceReducer(s, FINISH, CONFIG)).toEqual({ state: s, effects: [] });
  });
});

describe('rule 12: BUBBLE_TAP', () => {
  it.each(['gap', 'listening', 'waitingConfirm'] as Phase[])(
    "in '%s' repeats the word without increasing attempt",
    (phase) => {
      const s = inPhase(phase, { flagIndex: 2, attempt: 2 });
      const { state, effects } = raceReducer(s, TAP, CONFIG);
      expect(state.phase).toBe('speaking');
      expect(state.attempt).toBe(2);
      expect(effects).toEqual([
        { type: 'stopListening' },
        { type: 'cancelTimer', id: 'gap' },
        { type: 'cancelTimer', id: 'silence' },
        { type: 'speakWord', word: WORDS[2], slow: false },
      ]);
    },
  );

  it.each(['idle', 'speaking', 'speakingFinal', 'advancing', 'finishing', 'finished'] as Phase[])(
    "is ignored in '%s'",
    (phase) => {
      const s = inPhase(phase);
      expect(raceReducer(s, TAP, CONFIG)).toEqual({ state: s, effects: [] });
    },
  );
});

describe('rule 13: MIC_UNAVAILABLE', () => {
  const STOP_EFFECTS: RaceEffect[] = [
    { type: 'stopListening' },
    { type: 'cancelTimer', id: 'silence' },
    { type: 'cancelTimer', id: 'gap' },
  ];

  it.each(['gap', 'listening'] as Phase[])(
    "in '%s' → confirmOnly, micNotice and 'waitingConfirm'",
    (phase) => {
      const { state, effects } = raceReducer(inPhase(phase), MIC_OFF, CONFIG);
      expect(state).toMatchObject({
        phase: 'waitingConfirm',
        inputMode: 'confirmOnly',
        micNotice: true,
      });
      expect(effects).toEqual(STOP_EFFECTS);
    },
  );

  it.each([
    'idle',
    'speaking',
    'waitingConfirm',
    'speakingFinal',
    'advancing',
    'finishing',
  ] as Phase[])("in '%s' switches to confirmOnly but keeps the phase", (phase) => {
    const { state, effects } = raceReducer(
      inPhase(phase),
      { type: 'MIC_UNAVAILABLE', reason: 'network' },
      CONFIG,
    );
    expect(state).toMatchObject({ phase, inputMode: 'confirmOnly', micNotice: true });
    expect(effects).toEqual(STOP_EFFECTS);
  });

  it("is ignored in 'finished'", () => {
    const s = inPhase('finished');
    expect(raceReducer(s, MIC_OFF, CONFIG)).toEqual({ state: s, effects: [] });
  });

  it('afterwards SPEECH_ENDED leads to waitingConfirm without timers', () => {
    const { state, effects } = run(fresh(), [START, MIC_OFF, SPEECH_ENDED]);
    expect(state.phase).toBe('waitingConfirm');
    expect(effects).toEqual([]);
  });

  it('in confirmOnly the car waits: no timers, results ignored, parent confirm advances', () => {
    const waiting = run(fresh(), [...TO_LISTENING, MIC_OFF]).state;
    for (const e of [TIMER_GAP, TIMER_SILENCE, say('auto'), SPEECH_ENDED]) {
      expect(raceReducer(waiting, e, CONFIG)).toEqual({ state: waiting, effects: [] });
    }
    const confirmed = raceReducer(waiting, CONFIRM, CONFIG);
    expect(confirmed.state.phase).toBe('advancing');
    // The next flag in confirmOnly also ends in waitingConfirm after speaking.
    const next = run(confirmed.state, [ADVANCE, SPEECH_ENDED]);
    expect(next.state).toMatchObject({ phase: 'waitingConfirm', flagIndex: 1 });
    expect(next.effects).toEqual([]);
  });
});

describe('ignored combinations', () => {
  const EVENTS: RaceEvent[] = [
    START,
    SPEECH_ENDED,
    TIMER_GAP,
    TIMER_SILENCE,
    say('auto'),
    say(MISS, false),
    CONFIRM,
    TAP,
    MIC_OFF,
    ADVANCE,
    FINISH,
  ];

  // Combinations handled by rules 1–13 (everything else must be a no-op).
  const HANDLED: Record<string, Phase[]> = {
    START: ['idle'],
    SPEECH_ENDED: ['speaking', 'speakingFinal'],
    'TIMER:gap': ['gap'],
    'TIMER:silence': ['listening'],
    RESULT: ['listening'],
    PARENT_CONFIRM: ['speaking', 'gap', 'listening', 'waitingConfirm', 'speakingFinal'],
    BUBBLE_TAP: ['gap', 'listening', 'waitingConfirm'],
    MIC_UNAVAILABLE: ALL_PHASES.filter((p) => p !== 'finished'),
    ADVANCE_DONE: ['advancing'],
    FINISH_DONE: ['finishing'],
  };
  const key = (e: RaceEvent) => (e.type === 'TIMER' ? `TIMER:${e.id}` : e.type);

  const cases = ALL_PHASES.flatMap((phase) =>
    EVENTS.filter((e) => !HANDLED[key(e)].includes(phase)).map(
      (e) => [phase, key(e), e] as [Phase, string, RaceEvent],
    ),
  );

  it.each(cases)("'%s' + %s: state unchanged, no effects", (phase, _name, event) => {
    const s = inPhase(phase);
    const step = raceReducer(s, event, CONFIG);
    expect(step.state).toBe(s);
    expect(step.effects).toEqual([]);
  });
});

describe('full race', () => {
  /** Plays a whole race; `outcome(flagIndex)` decides how each flag ends. */
  function playRace(config: RaceConfig, outcome: (i: number) => 'say' | 'confirm' | 'fallback') {
    let state = fresh(config);
    const all: RaceEffect[] = [];
    const feed = (e: RaceEvent) => {
      const step = raceReducer(state, e, config);
      state = step.state;
      all.push(...step.effects);
    };
    feed(START);
    for (let i = 0; i < WORDS.length; i++) {
      const how = outcome(i);
      if (how === 'say') [SPEECH_ENDED, TIMER_GAP, say(TEXTS[i])].forEach(feed);
      if (how === 'confirm') feed(CONFIRM);
      if (how === 'fallback') {
        for (let a = 0; a < config.maxAttempts; a++)
          [SPEECH_ENDED, TIMER_GAP, TIMER_SILENCE].forEach(feed);
        feed(SPEECH_ENDED);
      }
      expect(state.phase).toBe('advancing');
      feed(ADVANCE);
    }
    expect(state.phase).toBe('finishing');
    feed(FINISH);
    return { state, effects: all };
  }

  it('records exactly one shown per flag and one success per successful flag', () => {
    const { state, effects } = playRace(CONFIG, (i) =>
      i === 2 ? 'fallback' : i === 3 ? 'confirm' : 'say',
    );
    expect(state.phase).toBe('finished');
    expect(state.raisedFlags).toBe(5);
    const stats = effects.filter((e) => e.type === 'recordStat');
    expect(stats.filter((e) => e.kind === 'shown').map((e) => e.wordId)).toEqual([
      'w0',
      'w1',
      'w2',
      'w3',
      'w4',
    ]);
    expect(stats.filter((e) => e.kind !== 'shown')).toEqual([
      { type: 'recordStat', wordId: 'w0', kind: 'recognized' },
      { type: 'recordStat', wordId: 'w1', kind: 'recognized' },
      { type: 'recordStat', wordId: 'w3', kind: 'confirmed' },
      { type: 'recordStat', wordId: 'w4', kind: 'recognized' },
    ]);
    expect(effects.filter((e) => e.type === 'confetti')).toHaveLength(4);
    expect(effects.filter((e) => e.type === 'driveTo').map((e) => e.flag)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(effects).toContainEqual({ type: 'completeRace', levelId: 'l2' });
  });

  it.each([1, 3, 5])('never emits a fail/error sound (maxAttempts=%i, all fallbacks)', (max) => {
    const config = cfg({ maxAttempts: max });
    const { effects } = playRace(config, () => 'fallback');
    const sounds = effects.flatMap((e) => (e.type === 'sfx' ? [e.name] : []));
    expect(sounds.every((n) => !/fail|error|sad/i.test(n))).toBe(true);
    expect(sounds).toContain('engineSoft');
    expect(effects.filter((e) => e.type === 'speakPhrase')).toEqual([
      { type: 'speakPhrase', text: 'Bravo! Kiki je stigao na cilj!' },
    ]);
  });

  it('the child name appears in phrases only when set', () => {
    const phrases = (config: RaceConfig) =>
      playRace(config, () => 'say').effects.flatMap((e) =>
        e.type === 'speakPhrase' ? [e.text] : [],
      );
    const named = phrases(cfg({ childName: 'Dete Test' }));
    expect(named).toHaveLength(6);
    expect(named.every((t) => t.includes('Dete Test'))).toBe(true);
    expect(phrases(CONFIG).some((t) => t.includes(','))).toBe(false);
  });

  it('does not mutate the input state', () => {
    const s = inPhase('listening');
    const snapshot = structuredClone(s);
    raceReducer(s, say('auto'), CONFIG);
    raceReducer(s, MIC_OFF, CONFIG);
    expect(s).toEqual(snapshot);
  });
});
