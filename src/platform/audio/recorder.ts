// Voice recording adapter (architecture §6): `MediaRecorder` over a `getUserMedia` microphone stream.
// The MIME type is the first one the browser supports from RECORDING_MIME_TYPES (Chrome: WebM/Opus,
// Safari iOS: MP4); recording stops by itself after MAX_RECORDING_MS and the microphone is released
// as soon as recording ends.
import type { Clock, Recorder, RecorderError } from '../ports';

/** Preferred recording formats, best first. */
export const RECORDING_MIME_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'] as const;
/** Longest recording; then the recorder stops by itself (`onAutoStop`). */
export const MAX_RECORDING_MS = 10_000;
/** Type of a recording when neither we nor the browser named one. */
export const FALLBACK_RECORDING_MIME = 'audio/webm';

/** The subset of the browser `MediaRecorder` instance the adapter uses. */
export interface MediaRecorderLike {
  readonly mimeType: string;
  readonly state: 'inactive' | 'recording' | 'paused';
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

export interface MediaRecorderConstructor {
  new (stream: MediaStream, options?: { mimeType?: string }): MediaRecorderLike;
  isTypeSupported?(type: string): boolean;
}

export interface RecorderDeps {
  /** `window.MediaRecorder`; `undefined` → unsupported. */
  MediaRecorder: MediaRecorderConstructor | undefined;
  /** `navigator.mediaDevices.getUserMedia`; `undefined` → unsupported. */
  getUserMedia: ((constraints: MediaStreamConstraints) => Promise<MediaStream>) | undefined;
  /**
   * Timer for the 10 s limit. Real time (not the e2e-scaled game clock): the limit is about the size
   * of a recording, not the pace of the game.
   */
  timers: Pick<Clock, 'setTimeout' | 'clearTimeout'>;
}

interface RecorderWindow {
  MediaRecorder?: unknown;
  navigator?: { mediaDevices?: Pick<MediaDevices, 'getUserMedia'> };
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

/** Browser dependencies from `window` (main.tsx); tests pass fakes. */
export function browserRecorderDeps(win: object = window): RecorderDeps {
  const w = win as RecorderWindow;
  const devices = w.navigator?.mediaDevices;
  return {
    // lib.dom's MediaRecorder has richer (overloaded) event types; the adapter uses only this subset.
    MediaRecorder: w.MediaRecorder as MediaRecorderConstructor | undefined,
    // Looked up on every call, so a replaced getUserMedia (e2e: denied microphone) is used.
    getUserMedia:
      typeof devices?.getUserMedia === 'function'
        ? (constraints) => devices.getUserMedia(constraints)
        : undefined,
    timers: {
      setTimeout: (fn, ms) => w.setTimeout(fn, ms),
      clearTimeout: (id) => w.clearTimeout(id),
    },
  };
}

/** The first type of RECORDING_MIME_TYPES the browser can record; '' = let the browser choose. */
export function pickMimeType(isTypeSupported: ((type: string) => boolean) | undefined): string {
  if (typeof isTypeSupported !== 'function') return '';
  for (const type of RECORDING_MIME_TYPES) {
    try {
      if (isTypeSupported(type)) return type;
    } catch {
      // Treat a throwing check as "not supported".
    }
  }
  return '';
}

/** getUserMedia failure → port error. */
export function mapMediaError(error: unknown): RecorderError {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError'
    ? 'not-allowed'
    : 'failed';
}

type Recording = { blob: Blob; mimeType: string };

interface Session {
  /** Resolves once the MediaRecorder runs; rejects with the port error. */
  started: Promise<void>;
  media: MediaRecorderLike | null;
  /** Settles when the MediaRecorder has stopped (by `stop()`, the limit or an error). */
  result: Promise<Recording> | null;
  /** True once the MediaRecorder stopped or failed; a new `start()` then begins a new recording. */
  done: boolean;
  timer: number | null;
}

export function createRecorder(deps: RecorderDeps): Recorder {
  const { MediaRecorder: MediaRecorderClass, getUserMedia, timers } = deps;
  const supported = MediaRecorderClass !== undefined && getUserMedia !== undefined;
  let current: Session | null = null;

  const releaseStream = (stream: MediaStream) => {
    for (const track of stream.getTracks()) track.stop();
  };

  async function begin(session: Session): Promise<void> {
    let stream: MediaStream;
    try {
      stream = await getUserMedia!({ audio: true });
    } catch (error) {
      throw new Error(mapMediaError(error), { cause: error });
    }
    const mimeType = pickMimeType(MediaRecorderClass!.isTypeSupported?.bind(MediaRecorderClass));
    let media: MediaRecorderLike;
    try {
      media = new MediaRecorderClass!(stream, mimeType ? { mimeType } : undefined);
    } catch (error) {
      releaseStream(stream);
      console.error('MediaRecorder failed', error);
      throw new Error('failed', { cause: error });
    }
    const chunks: Blob[] = [];
    const finish = () => {
      session.done = true;
      if (session.timer !== null) timers.clearTimeout(session.timer);
      session.timer = null;
      releaseStream(stream);
    };
    session.result = new Promise<Recording>((resolve, reject) => {
      media.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      media.onstop = () => {
        finish();
        const type = media.mimeType || mimeType || FALLBACK_RECORDING_MIME;
        resolve({ blob: new Blob(chunks, { type }), mimeType: type });
      };
      media.onerror = () => {
        finish();
        reject(new Error('failed'));
      };
    });
    // A recording nobody asks for (component gone) must not become an unhandled rejection.
    session.result.catch(() => {});
    try {
      media.start();
    } catch (error) {
      session.done = true;
      releaseStream(stream);
      console.error('MediaRecorder failed', error);
      throw new Error('failed', { cause: error });
    }
    session.media = media;
    session.timer = timers.setTimeout(() => {
      session.timer = null;
      if (media.state === 'inactive') return;
      media.stop();
      const notify = () => {
        if (current === session) recorder.onAutoStop?.();
      };
      session.result!.then(notify, notify);
    }, MAX_RECORDING_MS);
  }

  const recorder: Recorder = {
    supported,
    onAutoStop: null,

    start(): Promise<void> {
      if (!supported) return Promise.reject(new Error('unsupported'));
      if (current && !current.done) return current.started;
      const session: Session = {
        started: Promise.resolve(),
        media: null,
        result: null,
        done: false,
        timer: null,
      };
      session.started = begin(session).catch((error: unknown) => {
        session.done = true;
        if (current === session) current = null;
        throw error;
      });
      current = session;
      return session.started;
    },

    async stop(): Promise<Recording> {
      const session = current;
      if (!session) throw new Error('not-recording');
      await session.started;
      if (session.media && session.media.state !== 'inactive') session.media.stop();
      try {
        return await session.result!;
      } finally {
        if (current === session) current = null;
      }
    },
  };
  return recorder;
}
