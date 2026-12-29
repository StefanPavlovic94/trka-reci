import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stretchForTts } from '../../core/text/normalize';
import { FakeClock } from '../fakes';
import {
  NORMAL_RATE,
  SLOW_RATE,
  createSpeechSynth,
  pickVoice,
  speechTimeoutMs,
  type SpeechSynthDeps,
} from './speechSynth';

/** Minimal stand-in for SpeechSynthesisUtterance (the real one does not exist in Node). */
class FakeUtterance {
  voice: SpeechSynthesisVoice | null = null;
  lang = '';
  rate = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

function voice(lang: string, name = lang): SpeechSynthesisVoice {
  return { lang, name, voiceURI: name, default: false, localService: true } as SpeechSynthesisVoice;
}

/** Lazy `speechSynthesis`: records utterances; the test fires their events. */
class FakeSpeechSynthesis {
  voices: SpeechSynthesisVoice[] = [];
  spoken: FakeUtterance[] = [];
  cancel = vi.fn();
  getVoices() {
    return this.voices;
  }
  speak(u: FakeUtterance) {
    this.spoken.push(u);
  }
  get last(): FakeUtterance {
    return this.spoken[this.spoken.length - 1];
  }
}

let synthesis: FakeSpeechSynthesis;
let clock: FakeClock;

function make(overrides: Partial<SpeechSynthDeps> = {}) {
  return createSpeechSynth({
    synthesis: synthesis as unknown as SpeechSynthesis,
    Utterance: FakeUtterance as unknown as typeof SpeechSynthesisUtterance,
    clock,
    ...overrides,
  });
}

/** Resolves to true if `p` has settled after flushing microtasks. */
async function isSettled(p: Promise<unknown>): Promise<boolean> {
  let settled = false;
  void p.then(() => (settled = true));
  await Promise.resolve();
  await Promise.resolve();
  return settled;
}

beforeEach(() => {
  synthesis = new FakeSpeechSynthesis();
  clock = new FakeClock();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pickVoice', () => {
  it('prefers sr-RS over other Serbian, Croatian and Bosnian voices', () => {
    const voices = [voice('en-US'), voice('hr-HR'), voice('sr-ME'), voice('sr-RS'), voice('bs-BA')];
    expect(pickVoice(voices)?.lang).toBe('sr-RS');
  });

  it('falls back to any sr* voice, then hr*/bs*', () => {
    expect(pickVoice([voice('hr-HR'), voice('sr-Latn-ME')])?.lang).toBe('sr-Latn-ME');
    expect(pickVoice([voice('en-GB'), voice('sr')])?.lang).toBe('sr');
    expect(pickVoice([voice('en-GB'), voice('bs-BA'), voice('hr-HR')])?.lang).toBe('bs-BA');
    expect(pickVoice([voice('hr-HR'), voice('bs-BA')])?.lang).toBe('hr-HR');
  });

  it('accepts Android-style and lowercase tags (sr_RS, sr-rs)', () => {
    expect(pickVoice([voice('sr-ME'), voice('sr_RS')])?.lang).toBe('sr_RS');
    expect(pickVoice([voice('sr-ME'), voice('sr-rs')])?.lang).toBe('sr-rs');
  });

  it('does not match other languages that merely start with the same letters', () => {
    expect(pickVoice([voice('srn-SR'), voice('hrx'), voice('bss')])).toBeUndefined();
    expect(pickVoice([])).toBeUndefined();
  });
});

describe('speechSynth.speak', () => {
  it('uses the voice chosen by priority and its language', () => {
    synthesis.voices = [voice('en-US'), voice('hr-HR'), voice('sr-RS')];
    void make().speak('auto');
    expect(synthesis.last.voice?.lang).toBe('sr-RS');
    expect(synthesis.last.lang).toBe('sr-RS');

    synthesis.voices = [voice('en-US'), voice('hr-HR')];
    void make().speak('auto');
    expect(synthesis.last.voice?.lang).toBe('hr-HR');
    expect(synthesis.last.lang).toBe('hr-HR');
  });

  it("without a suitable voice sets utterance.lang = 'sr-RS' and no voice", () => {
    synthesis.voices = [voice('en-US'), voice('de-DE')];
    void make().speak('auto');
    expect(synthesis.last.voice).toBeNull();
    expect(synthesis.last.lang).toBe('sr-RS');
  });

  it('uses rate 0.9 normally and 0.6 when slow', () => {
    const synth = make();
    void synth.speak('auto');
    expect(synthesis.last.rate).toBe(NORMAL_RATE);
    expect(NORMAL_RATE).toBe(0.9);
    void synth.speak('auto', { slow: true });
    expect(synthesis.last.rate).toBe(SLOW_RATE);
    expect(SLOW_RATE).toBe(0.6);
  });

  it('stretch: true sends stretchForTts(text); otherwise the text as is', () => {
    const synth = make();
    void synth.speak('brrrm', { stretch: true });
    expect(synthesis.last.text).toBe(stretchForTts('brrrm'));
    expect(synthesis.last.text).toBe('brrrrrm');
    void synth.speak('bum', { stretch: true, slow: true });
    expect(synthesis.last.text).toBe('buuum');
    void synth.speak('bum');
    expect(synthesis.last.text).toBe('bum');
  });

  it('resolves on onend', async () => {
    const p = make().speak('auto');
    expect(await isSettled(p)).toBe(false);
    synthesis.last.onend?.();
    expect(await isSettled(p)).toBe(true);
    expect(clock.pendingCount).toBe(0); // timeout cleared
  });

  it('resolves on onerror', async () => {
    const p = make().speak('auto');
    synthesis.last.onerror?.();
    expect(await isSettled(p)).toBe(true);
  });

  it('resolves after the timeout when onend never arrives', async () => {
    const p = make().speak('auto'); // 4 letters → max(3000, 1600) = 3000
    clock.advance(2999);
    expect(await isSettled(p)).toBe(false);
    clock.advance(1);
    expect(await isSettled(p)).toBe(true);
  });

  it('the timeout grows with the number of spoken letters (400 ms each, at least 3000 ms)', () => {
    expect(speechTimeoutMs('a')).toBe(3000);
    expect(speechTimeoutMs('ide auto!')).toBe(3000);
    expect(speechTimeoutMs('Bravo, Dete Test')).toBe(13 * 400);
    expect(speechTimeoutMs('ћирилица')).toBe(8 * 400);
  });

  it('a late onend after the timeout is harmless', async () => {
    const p = make().speak('auto');
    clock.advance(3000);
    expect(await isSettled(p)).toBe(true);
    expect(() => synthesis.last.onend?.()).not.toThrow();
  });

  it('resolves immediately when the browser has no speechSynthesis', async () => {
    const p = make({ synthesis: undefined }).speak('auto');
    expect(await isSettled(p)).toBe(true);
    const q = make({ Utterance: undefined }).speak('auto');
    expect(await isSettled(q)).toBe(true);
  });

  it('resolves when speechSynthesis.speak throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    synthesis.speak = () => {
      throw new Error('boom');
    };
    expect(await isSettled(make().speak('auto'))).toBe(true);
  });
});

describe('speechSynth.cancel', () => {
  it('calls speechSynthesis.cancel()', () => {
    make().cancel();
    expect(synthesis.cancel).toHaveBeenCalledTimes(1);
  });

  it('resolves unfinished speech even if the browser fires no error', async () => {
    const synth = make();
    const a = synth.speak('jedan');
    const b = synth.speak('dva');
    synth.cancel();
    expect(await isSettled(a)).toBe(true);
    expect(await isSettled(b)).toBe(true);
    expect(clock.pendingCount).toBe(0);
  });

  it('does nothing without speechSynthesis', () => {
    expect(() => make({ synthesis: undefined }).cancel()).not.toThrow();
  });
});
