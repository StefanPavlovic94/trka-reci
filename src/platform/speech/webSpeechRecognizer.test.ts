import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeClock } from '../fakes';
import type { RecognizerError } from '../ports';
import {
  MAX_ALTERNATIVES,
  RECOGNITION_LANG,
  RESTART_INTERVAL_MS,
  IGNORE_GRACE_MS,
  browserRecognizerDeps,
  createWebSpeechRecognizer,
  mapRecognitionError,
  microphoneRequester,
  type RecognitionResultEvent,
} from './webSpeechRecognizer';

/**
 * Stand-in for the browser's SpeechRecognition class (Node has none). Like Chrome, `start()` on a
 * running session throws `InvalidStateError`; the test fires `end`/`error`/`result` by hand.
 */
class FakeSpeechRecognition {
  static instances: FakeSpeechRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onresult: ((e: RecognitionResultEvent) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  running = false;
  startCalls = 0;
  stopCalls = 0;

  constructor() {
    FakeSpeechRecognition.instances.push(this);
  }

  start() {
    if (this.running) throw new DOMException('already started', 'InvalidStateError');
    this.running = true;
    this.startCalls++;
  }

  stop() {
    this.stopCalls++;
  }

  abort() {
    this.stopCalls++;
  }

  /** The browser ends the session (silence, stop(), network…). */
  end() {
    this.running = false;
    this.onend?.();
  }

  error(code: string) {
    this.onerror?.({ error: code });
  }

  /** Emits a `results` list: each entry is [alternatives, isFinal]. */
  result(results: [string[], boolean][]) {
    const list = results.map(([alternatives, isFinal]) =>
      Object.assign(
        alternatives.map((transcript) => ({ transcript, confidence: 0.5 })),
        { isFinal },
      ),
    );
    this.onresult?.({ resultIndex: 0, results: list });
  }
}

/** Separate class so the test can tell which constructor was used. */
class FakeWebkitSpeechRecognition extends FakeSpeechRecognition {}

let clock: FakeClock;
let results: { alternatives: string[]; isFinal: boolean }[];
let errors: RecognizerError[];

/** Recognizer built from a fake `window` (as main.tsx does with the real one). */
function make(win: object = { SpeechRecognition: FakeSpeechRecognition }) {
  const recognizer = createWebSpeechRecognizer(browserRecognizerDeps(clock, win));
  recognizer.onResult = (alternatives, isFinal) => results.push({ alternatives, isFinal });
  recognizer.onError = (e) => errors.push(e);
  return recognizer;
}

function only(): FakeSpeechRecognition {
  expect(FakeSpeechRecognition.instances).toHaveLength(1);
  return FakeSpeechRecognition.instances[0];
}

beforeEach(() => {
  FakeSpeechRecognition.instances = [];
  clock = new FakeClock();
  results = [];
  errors = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('browserRecognizerDeps', () => {
  it('prefers SpeechRecognition over webkitSpeechRecognition', () => {
    const deps = browserRecognizerDeps(clock, {
      SpeechRecognition: FakeSpeechRecognition,
      webkitSpeechRecognition: FakeWebkitSpeechRecognition,
    });
    expect(deps.Recognition).toBe(FakeSpeechRecognition);
    expect(deps.clock).toBe(clock);
  });

  it('reads the global window by default', () => {
    vi.stubGlobal('window', { webkitSpeechRecognition: FakeWebkitSpeechRecognition });
    expect(browserRecognizerDeps(clock).Recognition).toBe(FakeWebkitSpeechRecognition);
  });

  it('is undefined when there is no window (non-browser)', () => {
    vi.stubGlobal('window', undefined);
    expect(browserRecognizerDeps(clock).Recognition).toBeUndefined();
  });
});

describe('start', () => {
  it("creates an instance with lang 'sr-RS', continuous, interim results and 5 alternatives", () => {
    const recognizer = make();
    expect(recognizer.supported).toBe(true);
    expect(FakeSpeechRecognition.instances).toHaveLength(0); // lazily, on start()

    recognizer.start();

    const rec = only();
    expect(rec).toBeInstanceOf(FakeSpeechRecognition);
    expect(rec.lang).toBe('sr-RS');
    expect(RECOGNITION_LANG).toBe('sr-RS');
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);
    expect(rec.maxAlternatives).toBe(5);
    expect(MAX_ALTERNATIVES).toBe(5);
    expect(rec.startCalls).toBe(1);
    expect(errors).toEqual([]);
  });

  it('uses webkitSpeechRecognition when SpeechRecognition does not exist', () => {
    const recognizer = make({ webkitSpeechRecognition: FakeWebkitSpeechRecognition });
    expect(recognizer.supported).toBe(true);

    recognizer.start();

    const rec = only();
    expect(rec).toBeInstanceOf(FakeWebkitSpeechRecognition);
    expect(rec.lang).toBe('sr-RS');
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);
    expect(rec.maxAlternatives).toBe(5);
    expect(rec.startCalls).toBe(1);
  });

  it("without either class: supported=false and start() emits onError('unsupported')", () => {
    const recognizer = make({});
    expect(recognizer.supported).toBe(false);

    recognizer.start();
    expect(errors).toEqual(['unsupported']);
    recognizer.start();
    expect(errors).toEqual(['unsupported', 'unsupported']);
    expect(FakeSpeechRecognition.instances).toHaveLength(0);

    expect(() => recognizer.stop()).not.toThrow();
  });

  it('works without onResult/onError handlers', () => {
    const recognizer = createWebSpeechRecognizer(browserRecognizerDeps(clock, {}));
    expect(() => recognizer.start()).not.toThrow();
  });

  it('is idempotent: a second start() creates no second instance and no second session', () => {
    const recognizer = make();
    recognizer.start();
    recognizer.start();
    const rec = only();
    expect(rec.startCalls).toBe(1);
    expect(errors).toEqual([]);
  });

  it('reuses the same instance after stop() and start()', () => {
    const recognizer = make();
    recognizer.start();
    recognizer.stop();
    only().end();
    clock.advance(RESTART_INTERVAL_MS);

    recognizer.start();
    const rec = only();
    expect(rec.startCalls).toBe(2);
  });

  it('start() right after stop(), before the session ends, restarts on end (no InvalidStateError)', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    clock.advance(1000);
    recognizer.stop();
    recognizer.start(); // session is still running: must not call rec.start() yet
    expect(rec.startCalls).toBe(1);
    expect(errors).toEqual([]);

    rec.end();
    expect(rec.startCalls).toBe(2);
    expect(rec.running).toBe(true);
  });

  it("reports 'other' and stops restarting when the browser's start() throws", () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    class Broken extends FakeSpeechRecognition {
      override start(): void {
        throw new Error('boom');
      }
    }
    const recognizer = make({ SpeechRecognition: Broken });
    recognizer.start();
    expect(errors).toEqual(['other']);
    expect(consoleError).toHaveBeenCalled();
    clock.advance(10_000);
    expect(errors).toEqual(['other']);

    // A new start() tries again.
    recognizer.start();
    expect(errors).toEqual(['other', 'other']);
  });
});

describe('automatic restart', () => {
  it("calls start() again after 'end' without stop()", () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    clock.advance(RESTART_INTERVAL_MS);

    rec.end();

    expect(rec.startCalls).toBe(2);
    expect(rec.running).toBe(true);
    expect(FakeSpeechRecognition.instances).toHaveLength(1);
  });

  it('does not restart after stop()', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    clock.advance(RESTART_INTERVAL_MS);

    recognizer.stop();
    expect(rec.stopCalls).toBe(1);
    rec.end();
    clock.advance(10_000);

    expect(rec.startCalls).toBe(1);
    expect(clock.pendingCount).toBe(0);
  });

  it('restarts at most once per 250 ms', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();

    // The session ends immediately (e.g. the service drops it): wait until 250 ms after start.
    clock.advance(100);
    rec.end();
    expect(rec.startCalls).toBe(1);
    clock.advance(149);
    expect(rec.startCalls).toBe(1);
    clock.advance(1);
    expect(rec.startCalls).toBe(2);

    // A loop of immediate ends gives at most 4 restarts per second.
    for (let i = 0; i < 20; i++) {
      rec.end();
      clock.advance(50);
    }
    // 20 × 50 ms = 1000 ms → 4 restarts.
    expect(rec.startCalls).toBe(6);
  });

  it('stop() during the restart wait cancels the pending restart', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    rec.end();
    expect(clock.pendingCount).toBe(1);

    recognizer.stop();
    expect(clock.pendingCount).toBe(0);
    expect(rec.stopCalls).toBe(0); // nothing running to stop
    clock.advance(10_000);
    expect(rec.startCalls).toBe(1);
  });

  it('start() during the restart wait does not start twice', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    rec.end();
    recognizer.start();
    expect(rec.startCalls).toBe(1);
    clock.advance(RESTART_INTERVAL_MS);
    expect(rec.startCalls).toBe(2);
  });

  it("keeps restarting after ignored errors ('no-speech', 'aborted') and 'other'", () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    for (const code of ['no-speech', 'aborted', 'audio-capture']) {
      clock.advance(RESTART_INTERVAL_MS);
      rec.error(code);
      rec.end();
    }
    expect(rec.startCalls).toBe(4);
    expect(errors).toEqual(['other']);
  });

  it.each(['not-allowed', 'service-not-allowed', 'network'])(
    "does not restart after '%s' (recognition cannot work); a new start() tries again",
    (code) => {
      const recognizer = make();
      recognizer.start();
      const rec = only();
      clock.advance(RESTART_INTERVAL_MS);
      rec.error(code);
      rec.end();
      clock.advance(10_000);
      expect(rec.startCalls).toBe(1);

      recognizer.start();
      expect(rec.startCalls).toBe(2);
    },
  );
});

describe('errors', () => {
  it.each([
    ['not-allowed', 'not-allowed'],
    ['service-not-allowed', 'not-allowed'],
    ['network', 'network'],
    ['audio-capture', 'other'],
    ['language-not-supported', 'other'],
    ['something-new', 'other'],
  ] as const)("maps '%s' to '%s'", (code, expected) => {
    expect(mapRecognitionError(code)).toBe(expected);
    const recognizer = make();
    recognizer.start();
    only().error(code);
    expect(errors).toEqual([expected]);
  });

  it.each(['no-speech', 'aborted'])("does not forward '%s'", (code) => {
    expect(mapRecognitionError(code)).toBeNull();
    const recognizer = make();
    recognizer.start();
    only().error(code);
    expect(errors).toEqual([]);
  });

  it('does not forward errors after stop()', () => {
    const recognizer = make();
    recognizer.start();
    recognizer.stop();
    only().error('network');
    expect(errors).toEqual([]);
  });
});

describe('results', () => {
  it('passes all alternatives of the last result and its isFinal', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();

    rec.result([[['auto', 'ауто', 'ato', 'otto', 'a to'], false]]);
    expect(results).toEqual([
      { alternatives: ['auto', 'ауто', 'ato', 'otto', 'a to'], isFinal: false },
    ]);

    rec.result([
      [['mama'], true],
      [['tata', 'data'], true],
    ]);
    expect(results[1]).toEqual({ alternatives: ['tata', 'data'], isFinal: true });

    rec.result([
      [['mama'], true],
      [['tata'], true],
      [['bum', 'bun'], false],
    ]);
    expect(results[2]).toEqual({ alternatives: ['bum', 'bun'], isFinal: false });
  });

  it('ignores an event with no results', () => {
    const recognizer = make();
    recognizer.start();
    only().result([]);
    expect(results).toEqual([]);
  });

  it('does not forward results after stop()', () => {
    const recognizer = make();
    recognizer.start();
    recognizer.stop();
    only().result([[['auto'], true]]);
    expect(results).toEqual([]);
  });

  it('works without handlers', () => {
    const recognizer = createWebSpeechRecognizer(
      browserRecognizerDeps(clock, { SpeechRecognition: FakeSpeechRecognition }),
    );
    recognizer.start();
    const rec = only();
    expect(() => {
      rec.result([[['auto'], true]]);
      rec.error('network');
    }).not.toThrow();
  });
});

describe('stop', () => {
  it('is idempotent and safe before start()', () => {
    const recognizer = make();
    recognizer.stop();
    expect(FakeSpeechRecognition.instances).toHaveLength(0);

    recognizer.start();
    recognizer.stop();
    recognizer.stop();
    expect(only().stopCalls).toBe(1);
  });

  it('logs and swallows an exception from the browser stop()', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    class Throwing extends FakeSpeechRecognition {
      override stop(): void {
        throw new Error('boom');
      }
    }
    const recognizer = make({ SpeechRecognition: Throwing });
    recognizer.start();
    expect(() => recognizer.stop()).not.toThrow();
    expect(consoleError).toHaveBeenCalled();
  });
});

describe('microphone preflight (Android: one prompt instead of one per restarted session)', () => {
  /** Fake getUserMedia whose prompt the test answers by hand. */
  function mediaWindow() {
    const stopped: number[] = [];
    let answer: ((granted: boolean) => void) | null = null;
    const getUserMedia = vi.fn(
      () =>
        new Promise<{ getTracks(): { stop(): void }[] }>((resolve, reject) => {
          answer = (granted) =>
            granted
              ? resolve({ getTracks: () => [{ stop: () => stopped.push(1) }] })
              : reject(new DOMException('denied', 'NotAllowedError'));
        }),
    );
    const win = {
      SpeechRecognition: FakeSpeechRecognition,
      navigator: { mediaDevices: { getUserMedia } },
    };
    return { win, getUserMedia, stopped, answer: (granted: boolean) => answer?.(granted) };
  }

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('asks once and starts no session until the prompt is answered', async () => {
    const m = mediaWindow();
    const recognizer = make(m.win);
    recognizer.start();
    recognizer.stop();
    recognizer.start();
    expect(m.getUserMedia).toHaveBeenCalledTimes(1);
    expect(FakeSpeechRecognition.instances).toHaveLength(0);

    m.answer(true);
    await flush();
    expect(only().startCalls).toBe(1);
    expect(m.stopped).toEqual([1]); // the probe stream is released

    // later restarts do not ask again
    only().end();
    clock.advance(RESTART_INTERVAL_MS);
    recognizer.stop();
    recognizer.start();
    expect(m.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("denied: reports 'not-allowed' once and never starts a session", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const m = mediaWindow();
    const recognizer = make(m.win);
    recognizer.start();
    m.answer(false);
    await flush();
    expect(errors).toEqual(['not-allowed']);
    expect(FakeSpeechRecognition.instances).toHaveLength(0);
  });

  it('stop() before the answer: no session and no error after it', async () => {
    const m = mediaWindow();
    const recognizer = make(m.win);
    recognizer.start();
    recognizer.stop();
    m.answer(false);
    await flush();
    expect(errors).toEqual([]);
    expect(FakeSpeechRecognition.instances).toHaveLength(0);
  });

  it('no mediaDevices → no preflight', () => {
    expect(microphoneRequester({ navigator: {} })).toBeUndefined();
    expect(microphoneRequester(undefined)).toBeUndefined();
  });
});

describe('ignoreCurrent (the car voice)', () => {
  it('drops the utterance in progress and keeps later ones', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    rec.result([[['auto'], false]].map(([a, f]) => [a, f] as [string[], boolean]));
    recognizer.ignoreCurrent();
    rec.result([[['auto'], true]]); // same index 0, now final: still the car
    clock.advance(IGNORE_GRACE_MS);
    rec.result([
      [['auto'], true],
      [['ato'], false],
    ]); // index 1: the child
    expect(results).toEqual([
      { alternatives: ['auto'], isFinal: false },
      { alternatives: ['ato'], isFinal: false },
    ]);
  });

  it('a new utterance that shows up within the grace period is still dropped', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    recognizer.ignoreCurrent();
    clock.advance(IGNORE_GRACE_MS - 1);
    rec.result([[['bip'], false]]); // late report of the car's word
    clock.advance(1000);
    rec.result([[['bip'], true]]);
    rec.result([
      [['bip'], true],
      [['bi bip'], true],
    ]);
    expect(results).toEqual([{ alternatives: ['bi bip'], isFinal: true }]);
  });

  it('a new browser session starts counting from zero', () => {
    const recognizer = make();
    recognizer.start();
    const rec = only();
    rec.result([
      [['a'], true],
      [['b'], true],
    ]);
    recognizer.ignoreCurrent();
    clock.advance(IGNORE_GRACE_MS);
    rec.end();
    clock.advance(RESTART_INTERVAL_MS);
    rec.result([[['mama'], true]]);
    expect(results.at(-1)).toEqual({ alternatives: ['mama'], isFinal: true });
  });
});
