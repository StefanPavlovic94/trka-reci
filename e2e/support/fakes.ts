/**
 * Fake Web Speech API for e2e (architecture §13.2, ADR-0004).
 *
 * `fakeSpeechInitScript` runs in the page through `page.addInitScript` before any app code. It
 * replaces `window.SpeechRecognition`/`webkitSpeechRecognition`, `window.speechSynthesis` and
 * `window.SpeechSynthesisUtterance`, sets `window.__TRKA_E2E__ = { timeScale: 0.05 }` and exposes the
 * test controller `window.__fakeSpeech`. The production adapters run unchanged on top of these fakes.
 *
 * The init script is serialized with `Function.prototype.toString`, so it must be fully
 * self-contained: no imports and no references to anything outside its own body.
 */

export interface FakeSpeechOptions {
  /** Microphone permission denied: recognition `start()` fails with `not-allowed`, getUserMedia rejects. */
  micDenied?: boolean;
}

export interface SayOptions {
  /** `false` emits an interim result (`isFinal=false`). Default `true`. */
  final?: boolean;
}

/** Test controller, available in the page as `window.__fakeSpeech`. */
export interface FakeSpeechController {
  /**
   * Emits a result to every started recognition instance. A string array gives the alternatives of a
   * single result (best first). Returns the number of instances that received it (0 when nobody listens).
   */
  say(text: string | string[], opts?: SayOptions): number;
  /** Emits `onerror({ error: code })` followed by `onend` to every started instance. Returns the count. */
  error(code: string): number;
  /** True while at least one recognition instance is started. */
  readonly listening: boolean;
  /** Total number of successful and failed `start()` calls. */
  readonly startCount: number;
  /** `lang` of the most recently started instance (`null` before the first `start()`). */
  readonly lang: string | null;
  /** Texts passed to `speechSynthesis.speak`, in call order. */
  readonly spoken: string[];
  /** `utterance.rate` of each `speechSynthesis.speak` call, parallel to `spoken`. */
  readonly rates: number[];
}

export interface TrkaE2EConfig {
  timeScale: number;
}

/** `window` as seen by e2e code after `installFakes`. Use inside `page.evaluate` callbacks. */
export type FakeWindow = Window & {
  __fakeSpeech: FakeSpeechController;
  __TRKA_E2E__: TrkaE2EConfig;
};

/** Delay before a fake utterance ends (architecture §13.2). */
export const FAKE_UTTERANCE_MS = 20;

/** Game time scale used by every e2e test (ADR-0004: 8 s silence → 400 ms). */
export const E2E_TIME_SCALE = 0.05;

export function fakeSpeechInitScript(options: FakeSpeechOptions = {}): void {
  // `any` is allowed in e2e fakes (architecture §14): we patch untyped browser globals.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const w = window as any;
  const micDenied = options.micDenied === true;
  const utteranceMs = 20; // keep in sync with FAKE_UTTERANCE_MS (no outer references allowed here)

  w.__TRKA_E2E__ = { timeScale: 0.05 }; // keep in sync with E2E_TIME_SCALE

  /** Fires `type` on target: the `on<type>` property first, then `addEventListener` listeners. */
  const fire = (target: any, type: string, props: Record<string, unknown> = {}) => {
    const event: any = new Event(type);
    for (const [key, value] of Object.entries(props)) {
      Object.defineProperty(event, key, { value, enumerable: true });
    }
    const handler = target['on' + type];
    if (typeof handler === 'function') handler.call(target, event);
    if (typeof target.dispatchEvent === 'function') target.dispatchEvent(event);
  };

  /** Array-like list in the shape of SpeechRecognitionResultList / SpeechRecognitionResult. */
  const listOf = <T>(items: T[], extra: Record<string, unknown> = {}) => {
    const list: any = Object.assign([...items], extra);
    list.item = (i: number) => list[i] ?? null;
    return list;
  };

  // ---- Speech recognition ----------------------------------------------------------------------

  const active = new Set<any>();
  const state = {
    startCount: 0,
    lang: null as string | null,
    spoken: [] as string[],
    rates: [] as number[],
  };

  class FakeSpeechRecognition extends EventTarget {
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    grammars: unknown = null;
    onstart: ((e: Event) => void) | null = null;
    onend: ((e: Event) => void) | null = null;
    onresult: ((e: Event) => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    onnomatch: ((e: Event) => void) | null = null;
    onaudiostart: ((e: Event) => void) | null = null;
    onaudioend: ((e: Event) => void) | null = null;
    onsoundstart: ((e: Event) => void) | null = null;
    onsoundend: ((e: Event) => void) | null = null;
    onspeechstart: ((e: Event) => void) | null = null;
    onspeechend: ((e: Event) => void) | null = null;
    /** Results of the current session (continuous mode accumulates them, like Chrome). */
    results: any[] = [];

    start(): void {
      if (active.has(this)) {
        // Same as Chrome: starting an already started recognizer throws.
        throw new DOMException('recognition has already started.', 'InvalidStateError');
      }
      state.startCount += 1;
      state.lang = this.lang;
      this.results = [];
      if (micDenied) {
        setTimeout(() => {
          fire(this, 'error', { error: 'not-allowed', message: 'Permission denied' });
          fire(this, 'end');
        }, 0);
        return;
      }
      active.add(this);
      setTimeout(() => {
        if (active.has(this)) fire(this, 'start');
      }, 0);
    }

    stop(): void {
      this.finish();
    }

    abort(): void {
      this.finish();
    }

    private finish(): void {
      if (!active.delete(this)) return;
      setTimeout(() => fire(this, 'end'), 0);
    }

    /** Called by the controller; synchronous so the test sees the effect right after `say`. */
    deliver(transcripts: string[], isFinal: boolean): void {
      const alternatives = transcripts
        .slice(0, Math.max(1, this.maxAlternatives))
        .map((transcript, i) => ({ transcript, confidence: Math.max(0.1, 0.9 - i * 0.1) }));
      const result = listOf(alternatives, { isFinal });
      const last = this.results[this.results.length - 1];
      // A pending interim result is replaced by the next one; a final result is kept.
      if (last && !last.isFinal) this.results.pop();
      if (!this.continuous) this.results = [];
      this.results.push(result);
      const resultIndex = this.results.length - 1;
      fire(this, 'result', { resultIndex, results: listOf(this.results) });
      if (isFinal && !this.continuous) {
        active.delete(this);
        fire(this, 'end');
      }
    }

    failWith(code: string): void {
      active.delete(this);
      fire(this, 'error', { error: code, message: '' });
      fire(this, 'end');
    }
  }

  for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
    Object.defineProperty(w, name, {
      value: FakeSpeechRecognition,
      writable: true,
      configurable: true,
    });
  }

  // ---- Speech synthesis ------------------------------------------------------------------------

  const voice = {
    voiceURI: 'fake-sr-RS',
    name: 'Srpski (e2e)',
    lang: 'sr-RS',
    localService: true,
    default: true,
  };

  /** Native SpeechSynthesisUtterance rejects a non-native `voice`, so the class is replaced too. */
  class FakeSpeechSynthesisUtterance extends EventTarget {
    text: string;
    lang = '';
    voice: unknown = null;
    rate = 1;
    pitch = 1;
    volume = 1;
    onstart: ((e: Event) => void) | null = null;
    onend: ((e: Event) => void) | null = null;
    onerror: ((e: Event) => void) | null = null;
    onpause: ((e: Event) => void) | null = null;
    onresume: ((e: Event) => void) | null = null;
    onmark: ((e: Event) => void) | null = null;
    onboundary: ((e: Event) => void) | null = null;

    constructor(text = '') {
      super();
      this.text = String(text);
    }
  }

  const queue: any[] = [];
  let current: any = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const playNext = () => {
    current = queue.shift() ?? null;
    if (!current) return;
    const u = current;
    fire(u, 'start', { utterance: u, charIndex: 0, elapsedTime: 0 });
    timer = setTimeout(() => {
      timer = null;
      current = null;
      fire(u, 'end', { utterance: u, charIndex: u.text.length, elapsedTime: utteranceMs });
      playNext();
    }, utteranceMs);
  };

  class FakeSpeechSynthesis extends EventTarget {
    onvoiceschanged: ((e: Event) => void) | null = null;
    paused = false;

    get speaking(): boolean {
      return current !== null;
    }

    get pending(): boolean {
      return queue.length > 0;
    }

    getVoices() {
      return [voice];
    }

    speak(u: any): void {
      state.spoken.push(String(u?.text ?? ''));
      state.rates.push(Number(u?.rate ?? 1));
      queue.push(u);
      if (!current) playNext();
    }

    cancel(): void {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      const dropped = current ? [current, ...queue] : [...queue];
      current = null;
      queue.length = 0;
      for (const u of dropped) {
        fire(u, 'error', { utterance: u, error: 'interrupted', charIndex: 0, elapsedTime: 0 });
      }
    }

    pause(): void {
      this.paused = true;
    }

    resume(): void {
      this.paused = false;
    }
  }

  Object.defineProperty(w, 'speechSynthesis', {
    value: new FakeSpeechSynthesis(),
    writable: true,
    configurable: true,
  });
  Object.defineProperty(w, 'SpeechSynthesisUtterance', {
    value: FakeSpeechSynthesisUtterance,
    writable: true,
    configurable: true,
  });

  // ---- Microphone permission -------------------------------------------------------------------

  if (micDenied && navigator.mediaDevices) {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
      writable: true,
      configurable: true,
    });
  }

  // ---- Controller ------------------------------------------------------------------------------

  const controller = {
    say(text: string | string[], opts: { final?: boolean } = {}): number {
      const transcripts = (Array.isArray(text) ? text : [text]).map(String);
      const isFinal = opts.final !== false;
      const targets = [...active];
      for (const r of targets) r.deliver(transcripts, isFinal);
      return targets.length;
    },
    error(code: string): number {
      const targets = [...active];
      for (const r of targets) r.failWith(String(code));
      return targets.length;
    },
    get listening() {
      return active.size > 0;
    },
    get startCount() {
      return state.startCount;
    },
    get lang() {
      return state.lang;
    },
    get spoken() {
      return state.spoken;
    },
    get rates() {
      return state.rates;
    },
  };

  Object.defineProperty(w, '__fakeSpeech', { value: controller, configurable: true });
  /* eslint-enable @typescript-eslint/no-explicit-any */
}
