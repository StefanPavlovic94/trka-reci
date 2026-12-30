import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_WORDS } from '../core/content/defaultContent';
import type { LevelId, Settings, Word } from '../core/model';
import { TIMING, type RaceState } from '../core/race/raceMachine';
import { mulberry32 } from '../core/race/rng';
import { DEFAULT_SETTINGS } from '../core/settings/settings';
import { localDate } from '../core/stats/stats';
import {
  FAKE_CLOCK_START,
  FakeClipPlayer,
  FakeClock,
  FakeRecognizer,
  FakeSfx,
  FakeSynth,
} from '../platform/fakes';
import type { SpeakOptions, SpeechSynth } from '../platform/ports';
import { MemoryRepository } from '../storage/memoryRepository';
import {
  createRaceController,
  type RaceController,
  type RaceControllerDeps,
  type RaceControllerOptions,
} from './raceController';

/** Lets pending promise callbacks (speech resolve, repository reads) run. */
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function word(id: string, levelId: LevelId, text: string, extra: Partial<Word> = {}): Word {
  return {
    id,
    levelId,
    text,
    passPhrases: [],
    order: 0,
    image: { kind: 'emoji', emoji: '🚗' },
    ...extra,
  };
}

/** Synth whose cancel() does NOT resolve pending speech — the promise can resolve later. */
class LateSynth implements SpeechSynth {
  readonly calls: { text: string; opts: SpeakOptions; resolve: () => void }[] = [];
  cancelCount = 0;
  speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    return new Promise((resolve) => this.calls.push({ text, opts, resolve }));
  }
  cancel(): void {
    this.cancelCount++;
  }
}

interface Setup {
  repo?: MemoryRepository;
  words?: Word[];
  levelId?: LevelId;
  settings?: Partial<Settings>;
  recognizer?: FakeRecognizer;
  synth?: SpeechSynth;
  clipPlayer?: FakeClipPlayer;
}

const controllers: RaceController[] = [];
afterEach(() => {
  controllers.splice(0).forEach((c) => c.dispose());
  vi.restoreAllMocks();
});

async function setup(opts: Setup = {}) {
  const levelId = opts.levelId ?? 'l1';
  const repo = opts.repo ?? new MemoryRepository();
  const words = opts.words ?? DEFAULT_WORDS.filter((w) => w.levelId === levelId);
  for (const w of words) await repo.saveWord(w);
  const clock = new FakeClock();
  const recognizer = opts.recognizer ?? new FakeRecognizer();
  const synth = opts.synth ?? new FakeSynth();
  const clipPlayer = opts.clipPlayer ?? new FakeClipPlayer();
  const sfx = new FakeSfx();
  const onRaceCompleted = vi.fn();
  const onGarageChanged = vi.fn();
  const deps: RaceControllerDeps = {
    repo,
    clock,
    recognizer,
    synth,
    clipPlayer,
    sfx,
    rng: mulberry32(7),
  };
  const options: RaceControllerOptions = {
    levelId,
    settings: { ...DEFAULT_SETTINGS, ...opts.settings },
    onRaceCompleted,
    onGarageChanged,
  };
  const controller = createRaceController(deps, options);
  controllers.push(controller);
  const state = (): RaceState => controller.raceState.value;
  const currentWord = (): Word => state().words[state().flagIndex] as Word;
  return {
    controller,
    repo,
    clock,
    recognizer,
    synth,
    clipPlayer,
    sfx,
    state,
    currentWord,
    onRaceCompleted,
    onGarageChanged,
  };
}

type Race = Awaited<ReturnType<typeof setup>>;

/** Plays a whole race with recognized words up to `finished` and waits for the repository writes. */
async function finishRace(t: Race): Promise<void> {
  await t.controller.start();
  for (let flag = 0; flag < 5; flag++) {
    await tick();
    t.clock.advance(TIMING.gapMs);
    t.recognizer.emitResult(t.currentWord().text);
    t.clock.advance(TIMING.driveMs);
  }
  t.clock.advance(TIMING.finishMs);
  expect(t.state().phase).toBe('finished');
  await t.controller.flush();
}

describe('raceController: a full race', () => {
  it('5 recognized words → finished; progress unlocks the next level and counts the race', async () => {
    const t = await setup();
    expect(t.state().phase).toBe('idle');
    await t.controller.start();
    expect(t.state().words).toHaveLength(5);
    for (let flag = 0; flag < 5; flag++) {
      await tick(); // speech resolves → SPEECH_ENDED
      expect(t.state()).toMatchObject({ phase: 'gap', flagIndex: flag });
      t.clock.advance(TIMING.gapMs);
      expect(t.state().phase).toBe('listening');
      expect(t.recognizer.started).toBe(true);
      t.recognizer.emitResult(t.currentWord().text);
      expect(t.state()).toMatchObject({ phase: 'advancing', lastOutcome: 'recognized' });
      expect(t.recognizer.started).toBe(true); // the microphone stays on between flags
      t.clock.advance(TIMING.driveMs);
      expect(t.state().raisedFlags).toBe(flag + 1);
    }
    expect(t.state().phase).toBe('finishing');
    expect(t.recognizer.started).toBe(false); // off at the finish line
    t.clock.advance(TIMING.finishMs);
    expect(t.state().phase).toBe('finished');
    await t.controller.flush();

    const progress = await t.repo.getProgress();
    expect(progress.unlockedLevelIds).toEqual(['l1', 'l2']);
    expect(progress.completedRaces).toBe(1);
    expect(t.onRaceCompleted).toHaveBeenCalledWith(progress);
    expect(t.controller.confetti.value).toBe(5);
    expect(t.sfx.played.filter((n) => n === 'engine')).toHaveLength(5);
    expect(t.sfx.played.at(-1)).toBe('fanfare');
    expect((t.synth as FakeSynth).texts.at(-1)).toBe('Bravo! Kiki je stigao na cilj!');
    expect(t.clock.pendingCount).toBe(0);
  });

  it('statistics: 5 shown and 5 recognized in total, dated today by the clock', async () => {
    const t = await setup();
    await t.controller.start();
    const raceWords = t.state().words;
    for (let flag = 0; flag < 5; flag++) {
      await tick();
      t.clock.advance(TIMING.gapMs);
      t.recognizer.emitResult(t.currentWord().text);
      t.clock.advance(TIMING.driveMs);
    }
    t.clock.advance(TIMING.finishMs);
    await t.controller.flush();

    const stats = await t.repo.listStats();
    const today = localDate(FAKE_CLOCK_START);
    expect(today).toBe('2026-01-15');
    expect(stats.every((b) => b.date === today)).toBe(true);
    expect(stats.reduce((n, b) => n + b.shown, 0)).toBe(5);
    expect(stats.reduce((n, b) => n + b.recognized, 0)).toBe(5);
    expect(stats.reduce((n, b) => n + b.confirmed, 0)).toBe(0);
    // Per word: each race word was shown and recognized once (5 different words out of 6).
    for (const w of raceWords) {
      const bucket = stats.find((b) => b.wordId === w.id);
      expect(bucket).toMatchObject({ shown: 1, recognized: 1 });
      expect(bucket?.lastSuccessAt).not.toBeNull();
    }
  });

  it('picks the words with the fewest successes (statistics from the repository)', async () => {
    const repo = new MemoryRepository();
    const l1 = DEFAULT_WORDS.filter((w) => w.levelId === 'l1');
    const practiced = l1[0] as Word;
    await repo.addStat(practiced.id, '2026-01-01', { recognized: 3 });
    const t = await setup({ repo });
    await t.controller.start();
    expect(t.state().words.map((w) => w.id)).not.toContain(practiced.id);
  });

  it('a level without words stays idle', async () => {
    const t = await setup({ levelId: 'l3', words: [] });
    await t.controller.start();
    expect(t.state()).toMatchObject({ phase: 'idle', words: [] });
    expect((t.synth as FakeSynth).spoken).toHaveLength(0);
  });
});

describe('raceController: rewards (T-029)', () => {
  it('the first finished race grants the yellow stripe, puts it on the car and saves the garage', async () => {
    const t = await setup();
    expect(t.controller.newReward.value).toBeNull();
    await finishRace(t);

    expect(t.controller.newReward.value).toEqual({
      id: 'stripe-yellow',
      kind: 'stripe',
      value: '#FFD600',
    });
    const garage = await t.repo.getGarage();
    expect(garage).toEqual({
      earnedRewardIds: ['stripe-yellow'],
      stripe: 'stripe-yellow',
      sticker: null,
      horn: 'horn-basic',
    });
    expect(t.onGarageChanged).toHaveBeenCalledWith(garage);
  });

  it('grants by the number of finished races (3rd race → horn, only added to the earned ones)', async () => {
    const repo = new MemoryRepository();
    await repo.saveProgress({ unlockedLevelIds: ['l1', 'l2'], completedRaces: 2 });
    await repo.saveGarage({
      earnedRewardIds: ['stripe-yellow', 'sticker-star'],
      stripe: null,
      sticker: 'sticker-star',
      horn: 'horn-basic',
    });
    const t = await setup({ repo });
    await finishRace(t);

    expect(t.controller.newReward.value?.id).toBe('horn-high');
    expect(await repo.getGarage()).toEqual({
      earnedRewardIds: ['stripe-yellow', 'sticker-star', 'horn-high'],
      stripe: null,
      sticker: 'sticker-star',
      horn: 'horn-basic',
    });
    expect((await repo.getProgress()).completedRaces).toBe(3);
  });

  it('after the 12th reward the trophy comes without a new reward; the garage is not written', async () => {
    const repo = new MemoryRepository();
    await repo.saveProgress({ unlockedLevelIds: ['l1'], completedRaces: 12 });
    const saveGarage = vi.spyOn(repo, 'saveGarage');
    const t = await setup({ repo });
    await finishRace(t);

    expect(t.controller.newReward.value).toBeNull();
    expect(saveGarage).not.toHaveBeenCalled();
    expect(t.onGarageChanged).not.toHaveBeenCalled();
    expect(t.onRaceCompleted).toHaveBeenCalled();
    expect((await repo.getProgress()).completedRaces).toBe(13);
  });

  it('a failing garage write is logged; the progress is still saved and no reward is shown', async () => {
    const repo = new MemoryRepository();
    vi.spyOn(repo, 'saveGarage').mockRejectedValue(new Error('quota'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const t = await setup({ repo });
    await finishRace(t);

    expect((await repo.getProgress()).completedRaces).toBe(1);
    expect(t.onRaceCompleted).toHaveBeenCalled();
    expect(t.controller.newReward.value).toBeNull();
    expect(t.onGarageChanged).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });
});

describe('raceController: speakWord', () => {
  it('plays the recording through the ClipPlayer, not the synthesis', async () => {
    const repo = new MemoryRepository();
    const blob = new Blob(['voice'], { type: 'audio/webm' });
    await repo.putMedia({
      id: 'rec-1',
      kind: 'audio',
      mimeType: 'audio/webm',
      blob,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const t = await setup({
      repo,
      levelId: 'l3',
      words: [word('w-mama', 'l3', 'mama', { recordingId: 'rec-1' })],
    });
    await t.controller.start();
    await tick();
    expect(t.clipPlayer.played).toHaveLength(1);
    expect(t.clipPlayer.played[0]?.slow).toBe(false);
    expect(t.clipPlayer.played[0]?.blob.size).toBe(blob.size);
    expect((t.synth as FakeSynth).texts).not.toContain('mama');
    expect(t.state().phase).toBe('gap'); // the clip's end sends SPEECH_ENDED
  });

  it('the last attempt plays the recording slowly (ClipPlayer slow → playbackRate 0.75)', async () => {
    const repo = new MemoryRepository();
    await repo.putMedia({
      id: 'rec-1',
      kind: 'audio',
      mimeType: 'audio/webm',
      blob: new Blob(['voice'], { type: 'audio/webm' }),
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const t = await setup({
      repo,
      levelId: 'l3',
      settings: { maxAttempts: 3 },
      words: [word('w-mama', 'l3', 'mama', { recordingId: 'rec-1' })],
    });
    await t.controller.start();
    for (let attempt = 1; attempt <= 3; attempt++) {
      await tick();
      t.clock.advance(TIMING.gapMs + TIMING.silenceMs); // silence → failed attempt
    }
    await tick();
    expect(t.clipPlayer.played.map((p) => p.slow)).toEqual([false, false, false, true]);
    expect((t.synth as FakeSynth).texts).not.toContain('mama');
    expect(t.state()).toMatchObject({ phase: 'advancing', lastOutcome: 'fallback' });
  });

  it('falls back to the synthesis when the recording is missing', async () => {
    const t = await setup({
      levelId: 'l3',
      words: [word('w-mama', 'l3', 'mama', { recordingId: 'gone' })],
    });
    await t.controller.start();
    await tick();
    expect(t.clipPlayer.played).toHaveLength(0);
    expect((t.synth as FakeSynth).texts).toEqual(['mama']);
    expect(t.state().phase).toBe('gap');
  });

  it.each([
    ['l1', true],
    ['l2', true],
    ['l3', false],
    ['l4', false],
  ] as const)(
    'without a recording on %s uses SpeechSynth with stretch=%s',
    async (levelId, stretch) => {
      const t = await setup({ levelId, words: [word(`${levelId}-w`, levelId, 'auto')] });
      await t.controller.start();
      expect((t.synth as FakeSynth).spoken[0]).toEqual({
        text: 'auto',
        opts: { slow: false, stretch },
      });
    },
  );

  it('the last attempt is spoken slowly, then the car moves on without a success stat', async () => {
    const t = await setup({ settings: { maxAttempts: 2 } });
    await t.controller.start();
    const first = t.currentWord();
    for (let attempt = 1; attempt <= 2; attempt++) {
      await tick();
      t.clock.advance(TIMING.gapMs + TIMING.silenceMs); // silence → failed attempt
    }
    const synth = t.synth as FakeSynth;
    expect(synth.spoken.map((s) => s.opts.slow)).toEqual([false, false, true]);
    expect(t.state().phase).toBe('speakingFinal');
    await tick();
    expect(t.state()).toMatchObject({ phase: 'advancing', lastOutcome: 'fallback' });
    expect(t.sfx.played).toContain('engineSoft');
    await t.controller.flush();
    const [bucket] = await t.repo.listStats();
    expect(bucket).toMatchObject({ wordId: first.id, shown: 1, recognized: 0, confirmed: 0 });
  });

  it('a bubble tap while listening repeats the word with the same attempt', async () => {
    const t = await setup();
    await t.controller.start();
    await tick();
    t.clock.advance(TIMING.gapMs);
    t.controller.tapBubble();
    expect(t.recognizer.started).toBe(true);
    expect(t.state()).toMatchObject({ phase: 'speaking', attempt: 1 });
    expect((t.synth as FakeSynth).texts).toEqual([t.currentWord().text, t.currentWord().text]);
    expect(t.clock.pendingCount).toBe(0); // gap and silence timers cancelled
  });
});

describe('raceController: listening', () => {
  it('keeps the microphone on for the whole race; only listening results count', async () => {
    const synth = new FakeSynth({ autoResolve: false });
    const t = await setup({ synth });
    await t.controller.start();
    // On from the first word (Android needs seconds to start it).
    expect(t.recognizer.started).toBe(true);
    expect(t.recognizer.startCount).toBe(1);
    t.recognizer.emitResult(t.currentWord().text); // the car's own voice: ignored
    expect(t.state().phase).toBe('speaking');
    synth.finish();
    await tick();
    expect(t.recognizer.ignoreCount).toBe(1); // what was heard so far is the car
    expect(t.state().phase).toBe('gap');
    t.clock.advance(TIMING.gapMs);
    expect(t.state().phase).toBe('listening');
    // A result while listening that does not match (final) → failed attempt, the mic stays on.
    t.recognizer.emitResult('xyzzy');
    expect(t.state()).toMatchObject({ phase: 'speaking', attempt: 2 });
    expect(t.recognizer.started).toBe(true);
    expect(t.recognizer.stopCount).toBe(0);
  });

  it('a child who answers right after the word (during the gap) is heard', async () => {
    const t = await setup();
    await t.controller.start();
    await tick();
    expect(t.state().phase).toBe('gap');
    t.recognizer.emitResult(t.currentWord().text, false);
    expect(t.state().phase).toBe('gap');
    t.clock.advance(TIMING.gapMs);
    expect(t.state()).toMatchObject({ phase: 'advancing', lastOutcome: 'recognized' });
  });

  it('a non-final result heard in the gap only restarts the silence wait', async () => {
    const t = await setup();
    await t.controller.start();
    await tick();
    t.recognizer.emitResult('xyzzy', false);
    t.clock.advance(TIMING.gapMs);
    expect(t.state()).toMatchObject({ phase: 'listening', attempt: 1 });
  });

  it('ignores results outside listening (the car does not hear itself)', async () => {
    const synth = new FakeSynth({ autoResolve: false });
    const t = await setup({ synth });
    await t.controller.start();
    t.recognizer.emitResult(t.currentWord().text);
    expect(t.state().phase).toBe('speaking');
  });
});

describe('raceController: parent confirmation during speech', () => {
  it('interrupts the speech; a later resolve of that speech does not send SPEECH_ENDED', async () => {
    const synth = new LateSynth();
    const t = await setup({ synth });
    await t.controller.start();
    expect(t.state().phase).toBe('speaking');
    const firstSpeech = synth.calls[0];
    t.controller.confirm();
    expect(synth.cancelCount).toBe(1);
    expect(t.clipPlayer.stopCount).toBe(1);
    expect(t.state()).toMatchObject({ phase: 'advancing', lastOutcome: 'confirmed' });

    t.clock.advance(TIMING.driveMs); // next flag starts speaking
    expect(t.state()).toMatchObject({ phase: 'speaking', flagIndex: 1 });
    firstSpeech?.resolve(); // the cancelled speech of flag 0 ends late
    await tick();
    expect(t.state()).toMatchObject({ phase: 'speaking', flagIndex: 1 });

    synth.calls.at(-1)?.resolve(); // the current word's speech does end the speaking phase
    await tick();
    expect(t.state().phase).toBe('gap');

    await t.controller.flush();
    const stats = await t.repo.listStats();
    expect(stats.reduce((n, b) => n + b.confirmed, 0)).toBe(1);
  });

  it('a confirmation while the recording is being loaded prevents it from playing', async () => {
    const repo = new MemoryRepository();
    await repo.putMedia({
      id: 'rec-1',
      kind: 'audio',
      mimeType: 'audio/webm',
      blob: new Blob(['voice']),
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const t = await setup({
      repo,
      levelId: 'l3',
      words: [word('w-mama', 'l3', 'mama', { recordingId: 'rec-1' })],
    });
    await t.controller.start(); // getMedia still pending
    t.controller.confirm();
    await tick();
    expect(t.clipPlayer.played).toHaveLength(0);
    expect(t.state().phase).toBe('advancing');
  });
});

describe('raceController: microphone', () => {
  it.each(['not-allowed', 'network'] as const)(
    "onError('%s') switches to confirmOnly with micNotice",
    async (error) => {
      const t = await setup();
      await t.controller.start();
      await tick();
      t.clock.advance(TIMING.gapMs);
      expect(t.state().phase).toBe('listening');
      t.recognizer.emitError(error);
      expect(t.state()).toMatchObject({
        phase: 'waitingConfirm',
        inputMode: 'confirmOnly',
        micNotice: true,
      });
      expect(t.recognizer.started).toBe(false);
      expect(t.clock.pendingCount).toBe(0);
      // The race goes on with parent confirmation only.
      t.controller.confirm();
      expect(t.state().phase).toBe('advancing');
    },
  );

  it("an unsupported recognizer ('unsupported' from start) → confirmOnly with micNotice", async () => {
    const t = await setup({ recognizer: new FakeRecognizer(false) });
    await t.controller.start();
    await tick();
    t.clock.advance(TIMING.gapMs);
    expect(t.state()).toMatchObject({
      phase: 'waitingConfirm',
      inputMode: 'confirmOnly',
      micNotice: true,
    });
    expect(t.clock.pendingCount).toBe(0);
  });

  it("ignores 'other' recognizer errors", async () => {
    const t = await setup();
    await t.controller.start();
    await tick();
    t.clock.advance(TIMING.gapMs);
    t.recognizer.emitError('other');
    expect(t.state()).toMatchObject({ phase: 'listening', inputMode: 'mic', micNotice: false });
  });

  it('with micEnabled=false the recognizer is never started; the race finishes by confirmation', async () => {
    const t = await setup({ settings: { micEnabled: false } });
    await t.controller.start();
    expect(t.state().inputMode).toBe('confirmOnly');
    for (let flag = 0; flag < 5; flag++) {
      await tick();
      expect(t.state().phase).toBe('waitingConfirm');
      t.clock.advance(TIMING.silenceMs); // nothing happens on its own
      expect(t.state().phase).toBe('waitingConfirm');
      t.controller.confirm();
      t.clock.advance(TIMING.driveMs);
    }
    t.clock.advance(TIMING.finishMs);
    expect(t.state().phase).toBe('finished');
    expect(t.recognizer.startCount).toBe(0);
  });
});

describe('raceController: dispose', () => {
  it('stops the recognizer, cancels speech and clears every timer', async () => {
    const t = await setup();
    await t.controller.start();
    await tick();
    t.clock.advance(TIMING.gapMs);
    expect(t.recognizer.started).toBe(true);
    expect(t.clock.pendingCount).toBeGreaterThan(0); // silence timer
    const stops = t.recognizer.stopCount;
    t.controller.dispose();
    expect(t.recognizer.stopCount).toBe(stops + 1);
    expect(t.recognizer.started).toBe(false);
    expect((t.synth as FakeSynth).cancelCount).toBe(1);
    expect(t.clipPlayer.stopCount).toBe(1);
    expect(t.clock.pendingCount).toBe(0);
    expect(t.recognizer.onResult).toBeNull();
    expect(t.recognizer.onError).toBeNull();
    const before = t.state();
    t.clock.advance(60_000);
    t.controller.confirm();
    expect(t.state()).toBe(before);
  });

  it('clears the drive timer and ignores a speech that ends after dispose', async () => {
    const synth = new LateSynth();
    const t = await setup({ synth });
    await t.controller.start();
    t.controller.confirm(); // advancing: drive timer pending
    expect(t.clock.pendingCount).toBe(1);
    t.controller.dispose();
    expect(t.clock.pendingCount).toBe(0);
    synth.calls.forEach((c) => c.resolve());
    await tick();
    expect(t.state().phase).toBe('advancing');
  });

  it('dispose before start() finishes: the race never starts', async () => {
    const t = await setup();
    const starting = t.controller.start();
    t.controller.dispose();
    await starting;
    expect(t.state().phase).toBe('idle');
    expect((t.synth as FakeSynth).spoken).toHaveLength(0);
  });

  it('does not detach handlers that a newer race installed on the shared recognizer', async () => {
    const recognizer = new FakeRecognizer();
    const old = await setup({ recognizer });
    const newer = await setup({ recognizer });
    const handler = recognizer.onResult;
    old.controller.dispose();
    expect(recognizer.onResult).toBe(handler);
    newer.controller.dispose();
    expect(recognizer.onResult).toBeNull();
  });
});
