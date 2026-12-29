// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SLOW_PLAYBACK_RATE, createClipPlayer, type ObjectUrls } from './clipPlayer';

/** Audio element whose play() resolves without loading anything; the test dispatches events. */
class TestAudio extends EventTarget {
  src = '';
  playbackRate = 1;
  defaultPlaybackRate = 1;
  preservesPitch = false;
  paused = true;
  play = vi.fn((): Promise<void> => {
    if (throwNextPlay) throw new Error('not supported');
    this.paused = false;
    return rejectNextPlay
      ? Promise.reject(new DOMException('blocked', 'NotAllowedError'))
      : Promise.resolve();
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
}

let audios: TestAudio[];
let rejectNextPlay = false;
let throwNextPlay = false;
let urls: ObjectUrls & { created: string[]; revoked: string[] };

function make() {
  return createClipPlayer({
    createAudio: () => {
      const a = new TestAudio();
      audios.push(a);
      return a as unknown as HTMLAudioElement;
    },
    urls,
  });
}

async function isSettled(p: Promise<unknown>): Promise<boolean> {
  let settled = false;
  void p.then(() => (settled = true));
  for (let i = 0; i < 4; i++) await Promise.resolve();
  return settled;
}

const blob = new Blob(['x'], { type: 'audio/webm' });

beforeEach(() => {
  audios = [];
  rejectNextPlay = false;
  throwNextPlay = false;
  let n = 0;
  urls = {
    created: [],
    revoked: [],
    createObjectURL(b: Blob | MediaSource) {
      void b;
      const url = `blob:test/${++n}`;
      this.created.push(url);
      return url;
    },
    revokeObjectURL(url: string) {
      this.revoked.push(url);
    },
  };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('clipPlayer.play', () => {
  it("plays the blob through an object URL and resolves on 'ended', revoking the URL", async () => {
    const p = make().play(blob);
    const audio = audios[0];
    expect(audio.src).toBe('blob:test/1');
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.playbackRate).toBe(1);
    expect(await isSettled(p)).toBe(false);
    expect(urls.revoked).toEqual([]);

    audio.dispatchEvent(new Event('ended'));
    expect(await isSettled(p)).toBe(true);
    expect(urls.revoked).toEqual(['blob:test/1']);
  });

  it('slow: playbackRate 0.75 (also the default rate) with preserved pitch', () => {
    void make().play(blob, { slow: true });
    const audio = audios[0];
    expect(SLOW_PLAYBACK_RATE).toBe(0.75);
    expect(audio.playbackRate).toBe(0.75);
    expect(audio.defaultPlaybackRate).toBe(0.75);
    expect(audio.preservesPitch).toBe(true);
  });

  it("resolves and revokes on 'error'", async () => {
    const p = make().play(blob);
    audios[0].dispatchEvent(new Event('error'));
    expect(await isSettled(p)).toBe(true);
    expect(urls.revoked).toEqual(['blob:test/1']);
  });

  it('resolves and revokes when play() is rejected (autoplay blocked)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    rejectNextPlay = true;
    const p = make().play(blob);
    expect(await isSettled(p)).toBe(true);
    expect(urls.revoked).toEqual(['blob:test/1']);
    expect(error).toHaveBeenCalled();
  });

  it('resolves and revokes when play() throws synchronously', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    throwNextPlay = true;
    const p = make().play(blob);
    expect(await isSettled(p)).toBe(true);
    expect(urls.revoked).toEqual(['blob:test/1']);
  });

  it('stop() pauses the clip, resolves play() and revokes the URL', async () => {
    const player = make();
    const p = player.play(blob);
    player.stop();
    expect(audios[0].pause).toHaveBeenCalled();
    expect(await isSettled(p)).toBe(true);
    expect(urls.revoked).toEqual(['blob:test/1']);
    expect(() => player.stop()).not.toThrow(); // idle stop is a no-op
  });

  it('a new play() stops the previous clip first', async () => {
    const player = make();
    const first = player.play(blob);
    const second = player.play(blob, { slow: true });
    expect(audios[0].pause).toHaveBeenCalled();
    expect(await isSettled(first)).toBe(true);
    expect(await isSettled(second)).toBe(false);
    expect(urls.revoked).toEqual(['blob:test/1']);
    audios[1].dispatchEvent(new Event('ended'));
    expect(await isSettled(second)).toBe(true);
    expect(urls.revoked).toEqual(['blob:test/1', 'blob:test/2']);
  });

  it('revokes the URL only once even if several end events arrive', async () => {
    const p = make().play(blob);
    audios[0].dispatchEvent(new Event('ended'));
    audios[0].dispatchEvent(new Event('error'));
    await isSettled(p);
    expect(urls.revoked).toEqual(['blob:test/1']);
  });
});
