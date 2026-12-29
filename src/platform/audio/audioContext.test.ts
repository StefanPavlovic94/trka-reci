// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeAudioContext } from '../fakes';
import {
  browserAudioContextFactory,
  createAudioContextProvider,
  installAudioUnlock,
} from './audioContext';

afterEach(() => {
  vi.restoreAllMocks();
});

async function flush() {
  for (let i = 0; i < 4; i++) await Promise.resolve();
}

describe('browserAudioContextFactory', () => {
  it('prefers AudioContext, falls back to webkitAudioContext, null without either', () => {
    class A {
      readonly name = 'standard';
    }
    class W {
      readonly name = 'webkit';
    }
    const both = browserAudioContextFactory({ AudioContext: A, webkitAudioContext: W });
    expect((both?.() as unknown as A).name).toBe('standard');
    const webkit = browserAudioContextFactory({ webkitAudioContext: W });
    expect((webkit?.() as unknown as W).name).toBe('webkit');
    expect(browserAudioContextFactory({})).toBeNull();
    expect(browserAudioContextFactory(undefined)).toBeNull();
  });
});

describe('createAudioContextProvider', () => {
  it('creates one shared context lazily', () => {
    const fake = new FakeAudioContext();
    const create = vi.fn(() => fake.asAudioContext());
    const provider = createAudioContextProvider(create);
    expect(create).not.toHaveBeenCalled();
    expect(provider.get()).toBe(fake);
    expect(provider.get()).toBe(fake);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('returns null without Web Audio and when the constructor throws (tried once)', () => {
    expect(createAudioContextProvider(null).get()).toBeNull();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const create = vi.fn((): AudioContext => {
      throw new Error('too many contexts');
    });
    const provider = createAudioContextProvider(create);
    expect(provider.get()).toBeNull();
    expect(provider.get()).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('unlock() resumes the context, creating it if needed', async () => {
    const fake = new FakeAudioContext();
    const provider = createAudioContextProvider(() => fake.asAudioContext());
    provider.unlock();
    await flush();
    expect(fake.resumeCount).toBe(1);
    expect(fake.state).toBe('running');
  });

  it('unlock() never throws: no Web Audio, closed context, rejected or throwing resume', async () => {
    expect(() => createAudioContextProvider(null).unlock()).not.toThrow();

    const closed = new FakeAudioContext();
    closed.state = 'closed';
    createAudioContextProvider(() => closed.asAudioContext()).unlock();
    expect(closed.resumeCount).toBe(0);

    const rejecting = new FakeAudioContext();
    rejecting.resumeError = new Error('NotAllowedError');
    createAudioContextProvider(() => rejecting.asAudioContext()).unlock();
    await flush();
    expect(rejecting.resumeCount).toBe(1);

    const throwing = new FakeAudioContext();
    throwing.resume = () => {
      throw new Error('old Safari');
    };
    expect(() =>
      createAudioContextProvider(() => throwing.asAudioContext()).unlock(),
    ).not.toThrow();
  });
});

describe('installAudioUnlock', () => {
  it('resumes the AudioContext on the first pointerdown in the app, only once', async () => {
    const fake = new FakeAudioContext();
    const provider = createAudioContextProvider(() => fake.asAudioContext());
    const remove = installAudioUnlock(document, provider);
    expect(fake.resumeCount).toBe(0);

    const button = document.createElement('button');
    document.body.append(button);
    button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await flush();
    expect(fake.resumeCount).toBe(1);

    button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    document.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(fake.resumeCount).toBe(1);
    remove();
    button.remove();
  });

  it('fires even when a handler stops propagation (capture phase)', () => {
    const sfx = { unlock: vi.fn() };
    const remove = installAudioUnlock(document, sfx);
    const button = document.createElement('button');
    button.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.append(button);
    button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(sfx.unlock).toHaveBeenCalledTimes(1);
    remove();
    button.remove();
  });

  it('ignores other events and can be removed before it fires', () => {
    const sfx = { unlock: vi.fn() };
    const remove = installAudioUnlock(document, sfx);
    document.dispatchEvent(new Event('click'));
    expect(sfx.unlock).not.toHaveBeenCalled();
    remove();
    document.dispatchEvent(new Event('pointerdown'));
    expect(sfx.unlock).not.toHaveBeenCalled();
  });
});
