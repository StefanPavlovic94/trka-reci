// Speech recognition adapter (architecture §6): Web Speech `SpeechRecognition` (or the `webkit`
// prefixed class) in Serbian, continuous with interim results and 5 alternatives. The browser ends
// sessions on its own (silence, service limits), so the adapter restarts them until `stop()` —
// at most once per RESTART_INTERVAL_MS to avoid a tight loop.
import { readTimeScale } from '../clock';
import type { Clock, RecognizerError, SpeechRecognizer } from '../ports';

export const RECOGNITION_LANG = 'sr-RS';
export const MAX_ALTERNATIVES = 5;
/** Minimum time between two `start()` calls of the browser recognition. */
export const RESTART_INTERVAL_MS = 250;
/**
 * After `ignoreCurrent()`, a result that first appears within this time still belongs to what was
 * playing (the recognizer reports speech a little late), so it is dropped too.
 */
export const IGNORE_GRACE_MS = 300;

/** The subset of `SpeechRecognitionEvent` the adapter reads (lib.dom has no SpeechRecognition). */
export interface RecognitionResultEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

/** The subset of the browser `SpeechRecognition` instance the adapter uses. */
export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export type RecognitionConstructor = new () => RecognitionLike;

export interface WebSpeechRecognizerDeps {
  /** `SpeechRecognition ?? webkitSpeechRecognition`; `undefined` → unsupported. */
  Recognition: RecognitionConstructor | undefined;
  /** Restart throttle clock. */
  clock: Clock;
  /**
   * Asks for the microphone once, before the first recognition session (`getUserMedia`).
   * Android Chrome otherwise shows a permission prompt for every restarted session; the prompts
   * stack on top of each other and Android refuses them as an overlay ("Ovaj sajt ne može da vam
   * traži dozvolu"). `undefined` → no preflight.
   */
  requestMicrophone?: () => Promise<boolean>;
  /** Grace period of `ignoreCurrent()` in real ms (e2e scales it with the game time). */
  ignoreGraceMs?: number;
}

interface RecognitionWindow {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
}

/** Browser dependencies from `window` (main.tsx); tests pass a fake window. */
export function browserRecognizerDeps(
  clock: Clock,
  win: object | undefined = typeof window === 'undefined' ? undefined : window,
): WebSpeechRecognizerDeps {
  const w = win as RecognitionWindow | undefined;
  return {
    Recognition: w?.SpeechRecognition ?? w?.webkitSpeechRecognition,
    clock,
    requestMicrophone: microphoneRequester(win),
    ignoreGraceMs: IGNORE_GRACE_MS * readTimeScale(win as Window | undefined),
  };
}

interface MediaWindow {
  navigator?: {
    mediaDevices?: {
      getUserMedia?: (c: { audio: boolean }) => Promise<{ getTracks(): { stop(): void }[] }>;
    };
  };
}

/** `getUserMedia({ audio: true })` that releases the stream at once; `undefined` if unavailable. */
export function microphoneRequester(win: object | undefined): (() => Promise<boolean>) | undefined {
  const media = (win as MediaWindow | undefined)?.navigator?.mediaDevices;
  if (!media?.getUserMedia) return undefined;
  return async () => {
    try {
      const stream = await media.getUserMedia!({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      return true;
    } catch (error) {
      console.error('getUserMedia failed', error);
      return false;
    }
  };
}

/**
 * Web Speech error code → port error; `null` for codes that are not failures (`no-speech` is a
 * silent session, `aborted` follows our own stop).
 */
export function mapRecognitionError(code: string): RecognizerError | null {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'not-allowed';
    case 'network':
      return 'network';
    case 'no-speech':
    case 'aborted':
      return null;
    default:
      return 'other';
  }
}

/** Errors after which restarting would only repeat the same failure. */
const FATAL_ERRORS: ReadonlySet<RecognizerError> = new Set(['not-allowed', 'network']);

export function createWebSpeechRecognizer(deps: WebSpeechRecognizerDeps): SpeechRecognizer {
  const { Recognition, clock, requestMicrophone } = deps;
  const graceMs = deps.ignoreGraceMs ?? IGNORE_GRACE_MS;
  /** The microphone preflight succeeded (or there is none). */
  let micGranted = requestMicrophone === undefined;
  /** The preflight prompt is open: no session may start until it is answered. */
  let micPending = false;
  let recognition: RecognitionLike | null = null;
  /** Listening is wanted: `start()` was called and neither `stop()` nor a fatal error followed. */
  let active = false;
  /** A browser session is live: its `start()` was called and `end` has not arrived yet. */
  let running = false;
  let lastStartAt = Number.NEGATIVE_INFINITY;
  let restartTimer: number | null = null;
  /** Results seen in the current browser session (index of the next new one). */
  let seen = 0;
  /** Results with a lower index are dropped (`ignoreCurrent`). */
  let ignoreBelow = 0;
  /** `ignoreCurrent()` time: new results first seen before `ignoredAt + IGNORE_GRACE_MS` are dropped. */
  let ignoredAt = Number.NEGATIVE_INFINITY;

  const recognizer: SpeechRecognizer = {
    supported: Recognition !== undefined,
    onResult: null,
    onError: null,

    start(): void {
      if (!Recognition) {
        recognizer.onError?.('unsupported');
        return;
      }
      if (active) return;
      active = true;
      if (!micGranted) {
        askMicrophone(Recognition);
        return;
      }
      // A session still ending after stop() restarts on its `end`; a pending restart runs as planned.
      if (!running && restartTimer === null) launch(Recognition);
    },

    ignoreCurrent(): void {
      ignoreBelow = seen;
      ignoredAt = clock.now();
    },

    stop(): void {
      if (!active) return;
      active = false;
      cancelRestart();
      if (running && recognition) {
        try {
          recognition.stop();
        } catch (error) {
          console.error('SpeechRecognition.stop failed', error);
        }
      }
    },
  };

  function askMicrophone(Ctor: RecognitionConstructor): void {
    if (micPending || !requestMicrophone) return;
    micPending = true;
    void requestMicrophone().then((granted) => {
      micPending = false;
      if (!granted) {
        if (!active) return;
        active = false;
        recognizer.onError?.('not-allowed');
        return;
      }
      micGranted = true;
      if (active && !running && restartTimer === null) launch(Ctor);
    });
  }

  function instance(Ctor: RecognitionConstructor): RecognitionLike {
    if (recognition) return recognition;
    const rec = new Ctor();
    rec.lang = RECOGNITION_LANG;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = MAX_ALTERNATIVES;
    rec.onresult = (event) => {
      const count = event.results.length;
      // New result indexes that appear during the grace period still belong to the ignored audio.
      if (count > seen && clock.now() < ignoredAt + graceMs) ignoreBelow = count;
      seen = Math.max(seen, count);
      if (!active) return;
      if (count - 1 < ignoreBelow) return;
      const last = event.results[count - 1];
      if (!last) return;
      const alternatives = Array.from(last, (alternative) => alternative.transcript);
      recognizer.onResult?.(alternatives, last.isFinal);
    };
    rec.onerror = (event) => {
      if (!active) return;
      const error = mapRecognitionError(event.error);
      if (error === null) return;
      if (FATAL_ERRORS.has(error)) {
        active = false;
        cancelRestart();
      }
      recognizer.onError?.(error);
    };
    rec.onend = () => {
      running = false;
      seen = 0;
      ignoreBelow = 0;
      if (active) scheduleRestart(Ctor);
    };
    recognition = rec;
    return rec;
  }

  function launch(Ctor: RecognitionConstructor): void {
    const rec = instance(Ctor);
    lastStartAt = clock.now();
    try {
      rec.start();
      running = true;
    } catch (error) {
      console.error('SpeechRecognition.start failed', error);
      active = false;
      recognizer.onError?.('other');
    }
  }

  function scheduleRestart(Ctor: RecognitionConstructor): void {
    if (restartTimer !== null) return;
    const wait = lastStartAt + RESTART_INTERVAL_MS - clock.now();
    if (wait <= 0) {
      launch(Ctor);
      return;
    }
    restartTimer = clock.setTimeout(() => {
      restartTimer = null;
      if (active && !running) launch(Ctor);
    }, wait);
  }

  function cancelRestart(): void {
    if (restartTimer === null) return;
    clock.clearTimeout(restartTimer);
    restartTimer = null;
  }

  return recognizer;
}
