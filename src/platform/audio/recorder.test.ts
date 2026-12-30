import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeClock } from '../fakes';
import {
  FALLBACK_RECORDING_MIME,
  MAX_RECORDING_MS,
  RECORDING_MIME_TYPES,
  browserRecorderDeps,
  createRecorder,
  mapMediaError,
  pickMimeType,
  type MediaRecorderLike,
  type RecorderDeps,
} from './recorder';

/** Fake microphone stream: counts stopped tracks. */
class TestStream {
  readonly tracks = [{ stopped: false, stop: vi.fn(() => (this.tracks[0]!.stopped = true)) }];
  getTracks() {
    return this.tracks;
  }
  get released() {
    return this.tracks.every((t) => t.stopped);
  }
}

/** Fake MediaRecorder: the test (or stop()) drives its events. */
class TestMediaRecorder implements MediaRecorderLike {
  static supported = new Set<string>(RECORDING_MIME_TYPES);
  static instances: TestMediaRecorder[] = [];
  static throwOnStart = false;
  static isTypeSupported = vi.fn((type: string) => TestMediaRecorder.supported.has(type));

  readonly mimeType: string;
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  stopCalls = 0;

  constructor(
    readonly stream: TestStream,
    readonly options?: { mimeType?: string },
  ) {
    this.mimeType = options?.mimeType ?? '';
    TestMediaRecorder.instances.push(this);
  }

  start(): void {
    if (TestMediaRecorder.throwOnStart) throw new DOMException('bad state', 'NotSupportedError');
    this.state = 'recording';
  }

  stop(): void {
    this.stopCalls++;
    this.state = 'inactive';
    // Like the browser: last data chunk, then `stop`, asynchronously.
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['voice'], { type: this.mimeType }) });
      this.ondataavailable?.({ data: new Blob([]) });
      this.onstop?.();
    });
  }
}

let clock: FakeClock;
let streams: TestStream[];
let getUserMedia: ReturnType<typeof vi.fn<RecorderDeps['getUserMedia'] & object>>;

function deps(overrides: Partial<RecorderDeps> = {}): RecorderDeps {
  return {
    MediaRecorder: TestMediaRecorder as unknown as RecorderDeps['MediaRecorder'],
    getUserMedia,
    timers: clock,
    ...overrides,
  };
}

const lastMedia = () => TestMediaRecorder.instances.at(-1)!;

beforeEach(() => {
  clock = new FakeClock(0);
  streams = [];
  TestMediaRecorder.supported = new Set(RECORDING_MIME_TYPES);
  TestMediaRecorder.instances = [];
  TestMediaRecorder.throwOnStart = false;
  getUserMedia = vi.fn(async () => {
    const stream = new TestStream();
    streams.push(stream);
    return stream as unknown as MediaStream;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pickMimeType', () => {
  it('returns the first supported type from the list', () => {
    expect(RECORDING_MIME_TYPES).toEqual(['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']);
    expect(pickMimeType(() => true)).toBe('audio/webm;codecs=opus');
    // Safari iOS: only MP4.
    expect(pickMimeType((t) => t === 'audio/mp4')).toBe('audio/mp4');
    expect(pickMimeType((t) => t === 'audio/webm' || t === 'audio/mp4')).toBe('audio/mp4');
    expect(pickMimeType((t) => t === 'audio/webm')).toBe('audio/webm');
  });

  it("returns '' (browser default) when none or no check is available", () => {
    expect(pickMimeType(() => false)).toBe('');
    expect(pickMimeType(undefined)).toBe('');
    expect(
      pickMimeType(() => {
        throw new Error('boom');
      }),
    ).toBe('');
  });
});

describe('mapMediaError', () => {
  it('maps denied permission to not-allowed and everything else to failed', () => {
    expect(mapMediaError(new DOMException('no', 'NotAllowedError'))).toBe('not-allowed');
    expect(mapMediaError(new DOMException('no', 'SecurityError'))).toBe('not-allowed');
    expect(mapMediaError({ name: 'PermissionDeniedError' })).toBe('not-allowed');
    expect(mapMediaError(new DOMException('no mic', 'NotFoundError'))).toBe('failed');
    expect(mapMediaError(null)).toBe('failed');
  });
});

describe('createRecorder', () => {
  it('records with the first supported MIME type and returns the blob', async () => {
    TestMediaRecorder.supported = new Set(['audio/mp4', 'audio/webm']);
    const recorder = createRecorder(deps());
    expect(recorder.supported).toBe(true);
    await recorder.start();
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(lastMedia().options).toEqual({ mimeType: 'audio/mp4' });
    expect(lastMedia().state).toBe('recording');

    const { blob, mimeType } = await recorder.stop();
    expect(mimeType).toBe('audio/mp4');
    expect(blob.type).toBe('audio/mp4');
    expect(blob.size).toBe(5); // 'voice'; the empty chunk is dropped
    // The microphone is released.
    expect(streams[0]!.released).toBe(true);
  });

  it('lets the browser choose when no listed type is supported', async () => {
    TestMediaRecorder.supported = new Set();
    const recorder = createRecorder(deps());
    await recorder.start();
    expect(lastMedia().options).toBeUndefined();
    const { mimeType, blob } = await recorder.stop();
    expect(mimeType).toBe(FALLBACK_RECORDING_MIME);
    expect(blob.type).toBe(FALLBACK_RECORDING_MIME);
  });

  it('stops by itself after 10 s, calls onAutoStop, and stop() returns the recording', async () => {
    const recorder = createRecorder(deps());
    const onAutoStop = vi.fn();
    recorder.onAutoStop = onAutoStop;
    await recorder.start();
    expect(MAX_RECORDING_MS).toBe(10_000);

    clock.advance(MAX_RECORDING_MS - 1);
    expect(lastMedia().state).toBe('recording');
    clock.advance(1);
    expect(lastMedia().state).toBe('inactive');
    expect(lastMedia().stopCalls).toBe(1);
    await vi.waitFor(() => expect(onAutoStop).toHaveBeenCalledTimes(1));
    expect(streams[0]!.released).toBe(true);

    const { blob, mimeType } = await recorder.stop();
    expect(mimeType).toBe('audio/webm;codecs=opus');
    expect(blob.size).toBe(5);
    expect(lastMedia().stopCalls).toBe(1); // not stopped twice
  });

  it('a stop before 10 s cancels the limit timer', async () => {
    const recorder = createRecorder(deps());
    const onAutoStop = vi.fn();
    recorder.onAutoStop = onAutoStop;
    await recorder.start();
    await recorder.stop();
    expect(clock.pendingCount).toBe(0);
    clock.advance(MAX_RECORDING_MS * 2);
    await Promise.resolve();
    expect(onAutoStop).not.toHaveBeenCalled();
  });

  it("denied permission rejects with 'not-allowed'; a later start can try again", async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'));
    const recorder = createRecorder(deps());
    await expect(recorder.start()).rejects.toThrow('not-allowed');
    await expect(recorder.stop()).rejects.toThrow('not-recording');
    expect(TestMediaRecorder.instances).toHaveLength(0);

    await recorder.start();
    expect(lastMedia().state).toBe('recording');
  });

  it("other microphone errors reject with 'failed'", async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('no device', 'NotFoundError'));
    await expect(createRecorder(deps()).start()).rejects.toThrow('failed');
  });

  it('a MediaRecorder that cannot be created or started fails and releases the microphone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    TestMediaRecorder.throwOnStart = true;
    const recorder = createRecorder(deps());
    await expect(recorder.start()).rejects.toThrow('failed');
    expect(streams[0]!.released).toBe(true);

    const Broken = function () {
      throw new Error('unsupported options');
    } as unknown as RecorderDeps['MediaRecorder'];
    await expect(createRecorder(deps({ MediaRecorder: Broken })).start()).rejects.toThrow('failed');
    expect(streams[1]!.released).toBe(true);
  });

  it('a MediaRecorder error rejects stop() and releases the microphone', async () => {
    const recorder = createRecorder(deps());
    await recorder.start();
    lastMedia().onerror?.();
    await expect(recorder.stop()).rejects.toThrow('failed');
    expect(streams[0]!.released).toBe(true);
    expect(clock.pendingCount).toBe(0);
  });

  it('start() while recording is idempotent; stop() during start waits for it', async () => {
    const recorder = createRecorder(deps());
    const first = recorder.start();
    const second = recorder.start();
    const stopped = recorder.stop();
    await Promise.all([first, second]);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect((await stopped).blob.size).toBe(5);
    await expect(recorder.stop()).rejects.toThrow('not-recording');
  });

  it('after an auto-stop nobody collected, start() begins a new recording', async () => {
    const recorder = createRecorder(deps());
    await recorder.start();
    clock.advance(MAX_RECORDING_MS);
    await vi.waitFor(() => expect(streams[0]!.released).toBe(true));
    await recorder.start();
    expect(TestMediaRecorder.instances).toHaveLength(2);
    expect(lastMedia().state).toBe('recording');
  });

  it('without MediaRecorder or getUserMedia it is unsupported', async () => {
    const noRecorder = createRecorder(deps({ MediaRecorder: undefined }));
    expect(noRecorder.supported).toBe(false);
    await expect(noRecorder.start()).rejects.toThrow('unsupported');
    const noMic = createRecorder(deps({ getUserMedia: undefined }));
    expect(noMic.supported).toBe(false);
    await expect(noMic.start()).rejects.toThrow('unsupported');
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});

describe('browserRecorderDeps', () => {
  it('reads MediaRecorder and getUserMedia from the window at call time', async () => {
    const stream = {} as MediaStream;
    const mediaDevices = { getUserMedia: vi.fn(async () => stream) };
    const win = {
      MediaRecorder: TestMediaRecorder,
      navigator: { mediaDevices },
      setTimeout: vi.fn(() => 7),
      clearTimeout: vi.fn(),
    };
    const d = browserRecorderDeps(win);
    expect(d.MediaRecorder).toBe(TestMediaRecorder);
    expect(await d.getUserMedia!({ audio: true })).toBe(stream);
    // A replaced getUserMedia (e2e: denied microphone) is used.
    const denied = vi.fn(async () => {
      throw new DOMException('no', 'NotAllowedError');
    });
    mediaDevices.getUserMedia = denied;
    await expect(d.getUserMedia!({ audio: true })).rejects.toThrow();
    expect(denied).toHaveBeenCalled();
    const fn = () => {};
    expect(d.timers.setTimeout(fn, 10_000)).toBe(7);
    expect(win.setTimeout).toHaveBeenCalledWith(fn, 10_000);
    d.timers.clearTimeout(7);
    expect(win.clearTimeout).toHaveBeenCalledWith(7);
  });

  it('without mediaDevices or MediaRecorder the recorder is unsupported', () => {
    const d = browserRecorderDeps({ setTimeout: () => 0, clearTimeout: () => {} });
    expect(d.MediaRecorder).toBeUndefined();
    expect(d.getUserMedia).toBeUndefined();
    expect(createRecorder(d).supported).toBe(false);
  });
});
