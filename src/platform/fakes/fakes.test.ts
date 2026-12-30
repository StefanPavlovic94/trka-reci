import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type {
  Clock,
  ClipPlayer,
  ImageResizer,
  Recorder,
  Sfx,
  SpeechRecognizer,
  SpeechSynth,
} from '../ports';
import {
  FAKE_CLOCK_START,
  FakeClipPlayer,
  FakeClock,
  FakeImageResizer,
  FakeRecognizer,
  FakeRecorder,
  FakeSfx,
  FakeSynth,
} from './index';

async function isSettled(p: Promise<unknown>): Promise<boolean> {
  let settled = false;
  void p.then(() => (settled = true));
  await Promise.resolve();
  await Promise.resolve();
  return settled;
}

describe('fakes implement the ports', () => {
  it('are assignable to the port interfaces (type-check)', () => {
    expectTypeOf<FakeClock>().toExtend<Clock>();
    expectTypeOf<FakeRecognizer>().toExtend<SpeechRecognizer>();
    expectTypeOf<FakeSynth>().toExtend<SpeechSynth>();
    expectTypeOf<FakeClipPlayer>().toExtend<ClipPlayer>();
    expectTypeOf<FakeSfx>().toExtend<Sfx>();
    expectTypeOf<FakeRecorder>().toExtend<Recorder>();
    expectTypeOf<FakeImageResizer>().toExtend<ImageResizer>();
    // Compile-time assignment too (tsc --noEmit covers test files).
    const ports: [Clock, SpeechRecognizer, SpeechSynth, ClipPlayer, Sfx, Recorder, ImageResizer] = [
      new FakeClock(),
      new FakeRecognizer(),
      new FakeSynth(),
      new FakeClipPlayer(),
      new FakeSfx(),
      new FakeRecorder(),
      new FakeImageResizer(),
    ];
    expect(ports).toHaveLength(7);
  });
});

describe('FakeClock', () => {
  it('starts at a fixed time (or the given one) and moves only on advance', () => {
    expect(new FakeClock().now()).toBe(FAKE_CLOCK_START);
    const clock = new FakeClock(1000);
    expect(clock.now()).toBe(1000);
    clock.advance(250);
    expect(clock.now()).toBe(1250);
  });

  it('advance(ms) fires due callbacks in order of due time, not scheduling order', () => {
    const clock = new FakeClock(0);
    const log: string[] = [];
    clock.setTimeout(() => log.push(`c@${clock.now()}`), 300);
    clock.setTimeout(() => log.push(`a@${clock.now()}`), 100);
    clock.setTimeout(() => log.push(`b@${clock.now()}`), 200);
    clock.setTimeout(() => log.push('late'), 1000);
    clock.advance(300);
    expect(log).toEqual(['a@100', 'b@200', 'c@300']);
    expect(clock.pendingCount).toBe(1);
    expect(clock.now()).toBe(300);
  });

  it('fires callbacks with the same due time in scheduling order', () => {
    const clock = new FakeClock(0);
    const log: number[] = [];
    for (let i = 1; i <= 3; i++) clock.setTimeout(() => log.push(i), 50);
    clock.advance(50);
    expect(log).toEqual([1, 2, 3]);
  });

  it('does not fire callbacks that are not yet due', () => {
    const clock = new FakeClock(0);
    const fn = vi.fn();
    clock.setTimeout(fn, 600);
    clock.advance(599);
    expect(fn).not.toHaveBeenCalled();
    clock.advance(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('fires callbacks scheduled during advance when they fall due within the window', () => {
    const clock = new FakeClock(0);
    const log: string[] = [];
    clock.setTimeout(() => {
      log.push(`first@${clock.now()}`);
      clock.setTimeout(() => log.push(`nested@${clock.now()}`), 100);
      clock.setTimeout(() => log.push('outside'), 1000);
    }, 100);
    clock.setTimeout(() => log.push(`other@${clock.now()}`), 150);
    clock.advance(500);
    expect(log).toEqual(['first@100', 'other@150', 'nested@200']);
    expect(clock.pendingCount).toBe(1);
  });

  it('clearTimeout cancels a callback; negative delays count as 0', () => {
    const clock = new FakeClock(0);
    const fn = vi.fn();
    const id = clock.setTimeout(fn, 10);
    clock.clearTimeout(id);
    const now = vi.fn();
    clock.setTimeout(now, -5);
    clock.advance(10);
    expect(fn).not.toHaveBeenCalled();
    expect(now).toHaveBeenCalledTimes(1);
  });
});

describe('FakeRecognizer', () => {
  it('tracks start/stop and forwards emitted results and errors', () => {
    const r = new FakeRecognizer();
    const results: [string[], boolean][] = [];
    const errors: string[] = [];
    r.onResult = (alts, isFinal) => results.push([alts, isFinal]);
    r.onError = (e) => errors.push(e);
    r.start();
    expect(r.started).toBe(true);
    r.emitResult('auto');
    r.emitResult(['ma', 'mama'], false);
    r.emitError('network');
    r.stop();
    expect(r.started).toBe(false);
    expect(r.startCount).toBe(1);
    expect(r.stopCount).toBe(1);
    expect(results).toEqual([
      [['auto'], true],
      [['ma', 'mama'], false],
    ]);
    expect(errors).toEqual(['network']);
  });

  it("unsupported: start() emits 'unsupported' and does not start", () => {
    const r = new FakeRecognizer(false);
    const errors: string[] = [];
    r.onError = (e) => errors.push(e);
    r.start();
    expect(r.supported).toBe(false);
    expect(r.started).toBe(false);
    expect(errors).toEqual(['unsupported']);
  });
});

describe('FakeSynth', () => {
  it('records spoken texts with options and resolves at once by default', async () => {
    const s = new FakeSynth();
    expect(await isSettled(s.speak('auto', { stretch: true }))).toBe(true);
    await s.speak('bum');
    expect(s.spoken).toEqual([
      { text: 'auto', opts: { stretch: true } },
      { text: 'bum', opts: {} },
    ]);
    expect(s.texts).toEqual(['auto', 'bum']);
  });

  it('manual mode resolves on finish(), in order, and cancel() resolves the rest', async () => {
    const s = new FakeSynth({ autoResolve: false });
    const a = s.speak('a');
    const b = s.speak('b');
    const c = s.speak('c');
    expect(s.pendingCount).toBe(3);
    s.finish();
    expect(await isSettled(a)).toBe(true);
    expect(await isSettled(b)).toBe(false);
    s.cancel();
    expect(await isSettled(b)).toBe(true);
    expect(await isSettled(c)).toBe(true);
    expect(s.cancelCount).toBe(1);
  });
});

describe('FakeClipPlayer', () => {
  it('records clips and resolves at once by default', async () => {
    const p = new FakeClipPlayer();
    const blob = new Blob(['x']);
    expect(await isSettled(p.play(blob, { slow: true }))).toBe(true);
    await p.play(blob);
    expect(p.played).toEqual([
      { blob, slow: true },
      { blob, slow: false },
    ]);
  });

  it('manual mode resolves on finish() or stop()', async () => {
    const p = new FakeClipPlayer({ autoResolve: false });
    const a = p.play(new Blob(['a']));
    const b = p.play(new Blob(['b']));
    p.finish();
    expect(await isSettled(a)).toBe(true);
    expect(await isSettled(b)).toBe(false);
    p.stop();
    expect(await isSettled(b)).toBe(true);
    expect(p.stopCount).toBe(1);
    expect(p.pendingCount).toBe(0);
  });
});

describe('FakeSfx', () => {
  it('records sound names and unlocks', async () => {
    const sfx = new FakeSfx();
    await sfx.play('engine');
    await sfx.play('tink');
    sfx.unlock();
    expect(sfx.played).toEqual(['engine', 'tink']);
    expect(sfx.unlockCount).toBe(1);
  });
});

describe('FakeRecorder', () => {
  it('records and returns a blob with its MIME type', async () => {
    const rec = new FakeRecorder();
    await rec.start();
    expect(rec.recording).toBe(true);
    const { blob, mimeType } = await rec.stop();
    expect(rec.recording).toBe(false);
    expect(mimeType).toBe('audio/webm');
    expect(blob.type).toBe('audio/webm');
    expect(blob.size).toBeGreaterThan(0);
  });

  it("denied permission: start() rejects with 'not-allowed'", async () => {
    const rec = new FakeRecorder({ denied: true });
    await expect(rec.start()).rejects.toThrow('not-allowed');
    expect(rec.recording).toBe(false);
    const unsupported = new FakeRecorder({ supported: false });
    expect(unsupported.supported).toBe(false);
    await expect(unsupported.start()).rejects.toThrow('unsupported');
    await expect(unsupported.stop()).rejects.toThrow('not-recording');
  });

  it('autoStop() ends the recording, calls onAutoStop, and stop() still returns it', async () => {
    const rec = new FakeRecorder();
    const onAutoStop = vi.fn();
    rec.onAutoStop = onAutoStop;
    rec.autoStop(); // not recording: nothing happens
    expect(onAutoStop).not.toHaveBeenCalled();
    await rec.start();
    rec.autoStop();
    expect(rec.recording).toBe(false);
    expect(onAutoStop).toHaveBeenCalledTimes(1);
    const first = await rec.stop();
    await rec.start();
    const second = await rec.stop();
    expect(rec.results).toEqual([first.blob, second.blob]);
    expect(second.blob).not.toBe(first.blob);
    expect(rec.startCount).toBe(2);
  });
});

describe('FakeImageResizer', () => {
  it('records the files and returns a JPEG blob per call', async () => {
    const resizer = new FakeImageResizer();
    const file = new Blob(['png'], { type: 'image/png' });
    const out = await resizer.resize(file);
    expect(out.type).toBe('image/jpeg');
    expect(resizer.files).toEqual([file]);
    expect(resizer.results).toEqual([out]);
    expect(await resizer.resize(file)).not.toBe(out);
  });

  it('fail: true rejects', async () => {
    const resizer = new FakeImageResizer({ fail: true });
    await expect(resizer.resize(new Blob(['x']))).rejects.toThrow();
    expect(resizer.files).toHaveLength(1);
  });
});
