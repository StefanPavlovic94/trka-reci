import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SfxName } from '../ports';
import {
  FakeAudioContext,
  FakeAudioNode,
  FakeAudioParam,
  FakeClock,
  FakeGainNode,
  FakeOscillatorNode,
  type FakeDestination,
} from '../fakes';
import { createAudioContextProvider } from './audioContext';
import { MASTER_GAIN, SOUNDS, START_DELAY_S, createSfx, soundDuration } from './sfx';

const BASIC: SfxName[] = ['engine', 'engineSoft', 'tink', 'joy', 'fanfare', 'horn-basic'];

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(ctx: FakeAudioContext | null = new FakeAudioContext()) {
  const clock = new FakeClock();
  const audio = createAudioContextProvider(ctx ? () => ctx.asAudioContext() : null);
  return { ctx, clock, sfx: createSfx({ audio, clock }) };
}

async function isSettled(p: Promise<unknown>): Promise<boolean> {
  let settled = false;
  void p.then(() => (settled = true));
  for (let i = 0; i < 4; i++) await Promise.resolve();
  return settled;
}

/** Oscillators that produce sound (LFOs end in an AudioParam instead of the destination). */
function voices(ctx: FakeAudioContext): FakeOscillatorNode[] {
  return ctx.oscillators.filter((o) => {
    let current: FakeDestination | undefined = o;
    while (current instanceof FakeAudioNode && current !== ctx.destination) {
      current = current.connections[0];
    }
    return current === ctx.destination;
  });
}

/** Nodes from `node` to the destination, following first connections. */
function pathToDestination(ctx: FakeAudioContext, node: FakeAudioNode): FakeAudioNode[] {
  const path: FakeAudioNode[] = [node];
  let current: FakeDestination | undefined = node;
  while (current instanceof FakeAudioNode && current !== ctx.destination) {
    current = current.connections[0];
    if (!(current instanceof FakeAudioNode)) throw new Error('path does not reach destination');
    path.push(current);
  }
  return path;
}

/** The master gain: the gain node connected to the destination. */
function master(ctx: FakeAudioContext): FakeGainNode {
  const found = ctx.gains.filter((g) => g.connections.includes(ctx.destination));
  expect(found).toHaveLength(1);
  return found[0];
}

/** Envelope gains (connected to the master); their largest value is the sound's peak. */
function envelopePeak(ctx: FakeAudioContext): number {
  const m = master(ctx);
  const envs = ctx.gains.filter((g) => g.connections.includes(m));
  return Math.max(...envs.map((g) => g.gain.max));
}

function rampTarget(param: FakeAudioParam): number {
  return param.events[param.events.length - 1].value;
}

describe('Sfx.play graph', () => {
  it.each(BASIC)('%s creates oscillators routed through a master gain ≤ 0.3', (name) => {
    const { ctx, sfx } = setup();
    void sfx.play(name);
    const c = ctx!;
    const m = master(c);
    expect(m.gain.max).toBeLessThanOrEqual(0.3);
    expect(m.gain.value).toBe(MASTER_GAIN);
    const oscs = voices(c);
    expect(oscs.length).toBeGreaterThan(0);
    for (const osc of oscs) {
      const path = pathToDestination(c, osc);
      expect(path).toContain(m);
      expect(path.at(-1)).toBe(c.destination);
      expect(osc.startTime).not.toBeNull();
      expect(osc.stopTime).toBeGreaterThan(osc.startTime!);
      // Envelope stays within 0–1 before the master gain.
      for (const node of path) {
        if (node instanceof FakeGainNode && node !== m)
          expect(node.gain.max).toBeLessThanOrEqual(1);
      }
    }
  });

  it('reuses one master gain for all sounds', () => {
    const { ctx, sfx } = setup();
    for (const name of BASIC) void sfx.play(name);
    master(ctx!);
  });

  it('engine is a sawtooth whose frequency ramps up over the whole sound', () => {
    const { ctx, sfx } = setup();
    void sfx.play('engine');
    const [osc] = voices(ctx!);
    expect(osc.type).toBe('sawtooth');
    const [first, ...rest] = osc.frequency.events;
    expect(first).toMatchObject({ type: 'set', value: 60 });
    expect(rest.at(-1)).toMatchObject({ type: 'exp', value: 180 });
    expect(rampTarget(osc.frequency)).toBeGreaterThan(first.value);
    expect(rest.at(-1)!.time).toBeCloseTo(first.time + soundDuration('engine'));
    // Through a lowpass filter, with an LFO rattle ("brrrm").
    expect(ctx!.filters[0].type).toBe('lowpass');
    expect(ctx!.oscillators.length).toBe(2);
  });

  it('engineSoft is a rising sine, quieter than engine', () => {
    const loud = setup();
    void loud.sfx.play('engine');
    const soft = setup();
    void soft.sfx.play('engineSoft');
    const [osc] = voices(soft.ctx!);
    expect(osc.type).toBe('sine');
    expect(rampTarget(osc.frequency)).toBeGreaterThan(osc.frequency.events[0].value);
    expect(envelopePeak(soft.ctx!)).toBeLessThan(envelopePeak(loud.ctx!));
    expect(envelopePeak(soft.ctx!)).toBeCloseTo(envelopePeak(loud.ctx!) / 2);
  });

  it('tink is a short 1800 Hz sine', () => {
    const { ctx, sfx } = setup();
    void sfx.play('tink');
    const [osc] = voices(ctx!);
    expect(osc.type).toBe('sine');
    expect(osc.frequency.events[0].value).toBe(1800);
    expect(soundDuration('tink')).toBeLessThan(0.3);
  });

  it('joy has three tones and fanfare four, each strictly rising', () => {
    for (const [name, count] of [
      ['joy', 3],
      ['fanfare', 4],
    ] as const) {
      const { ctx, sfx } = setup();
      void sfx.play(name);
      const freqs = voices(ctx!)
        .sort((a, b) => a.startTime! - b.startTime!)
        .map((o) => o.frequency.events[0].value);
      expect(freqs).toHaveLength(count);
      for (let i = 1; i < freqs.length; i++) expect(freqs[i]).toBeGreaterThan(freqs[i - 1]);
    }
  });

  it.each(BASIC)('%s never goes down in pitch (no sad sounds)', (name) => {
    const { ctx, sfx } = setup();
    void sfx.play(name);
    const oscs = voices(ctx!).sort(
      (a, b) => a.startTime! - b.startTime! || a.frequency.value - b.frequency.value,
    );
    // Every ramp goes up (or stays), and each note start is not lower than the previous note
    // starting earlier — chords (same start) are allowed.
    for (const osc of oscs) {
      const values = osc.frequency.events.map((e) => e.value);
      for (let i = 1; i < values.length; i++)
        expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
    }
    const byStart = new Map<number, number[]>();
    for (const osc of oscs) {
      const list = byStart.get(osc.startTime!) ?? [];
      list.push(osc.frequency.events[0].value);
      byStart.set(osc.startTime!, list);
    }
    const lows = [...byStart.keys()].sort((a, b) => a - b).map((t) => Math.min(...byStart.get(t)!));
    for (let i = 1; i < lows.length; i++) expect(lows[i]).toBeGreaterThanOrEqual(lows[i - 1]);
  });

  it('every sound in the table is non-descending', () => {
    for (const notes of Object.values(SOUNDS)) {
      for (const note of notes!)
        if (note.to !== undefined) expect(note.to).toBeGreaterThan(note.freq);
      const sorted = [...notes!].sort((a, b) => a.start - b.start);
      const starts = [...new Set(sorted.map((n) => n.start))];
      const lows = starts.map((s) =>
        Math.min(...sorted.filter((n) => n.start === s).map((n) => n.freq)),
      );
      for (let i = 1; i < lows.length; i++) expect(lows[i]).toBeGreaterThanOrEqual(lows[i - 1]);
    }
  });

  it('schedules from the context time and frees the nodes when a note ends', () => {
    const { ctx, sfx } = setup();
    ctx!.currentTime = 5;
    void sfx.play('tink');
    const [osc] = voices(ctx!);
    expect(osc.startTime).toBeCloseTo(5 + START_DELAY_S);
    const env = ctx!.gains.find((g) => g.connections.includes(master(ctx!)))!;
    osc.end();
    expect(osc.disconnected).toBe(true);
    expect(env.disconnected).toBe(true);
    expect(master(ctx!).disconnected).toBe(false);
  });
});

describe('Sfx.play timing and failures', () => {
  it('resolves when the sound is over (through the Clock)', async () => {
    const { clock, sfx } = setup();
    const ms = Math.ceil((START_DELAY_S + soundDuration('engine')) * 1000);
    expect(ms).toBe(1220);
    const p = sfx.play('engine');
    clock.advance(ms - 1);
    expect(await isSettled(p)).toBe(false);
    clock.advance(1);
    expect(await isSettled(p)).toBe(true);
  });

  it('is a no-op that resolves at once without an AudioContext', async () => {
    const { clock, sfx } = setup(null);
    for (const name of BASIC) {
      const p = sfx.play(name);
      expect(await isSettled(p)).toBe(true);
    }
    expect(clock.pendingCount).toBe(0);
    expect(() => sfx.unlock()).not.toThrow();
  });

  it('resolves at once for a sound that is not defined yet (garage horns, T-030)', async () => {
    const { ctx, sfx } = setup();
    expect(await isSettled(sfx.play('horn-melody'))).toBe(true);
    expect(ctx!.oscillators).toHaveLength(0);
  });

  it('does not throw when Web Audio fails while scheduling', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = new FakeAudioContext();
    ctx.createOscillator = () => {
      throw new Error('boom');
    };
    const { sfx } = setup(ctx);
    expect(await isSettled(sfx.play('joy'))).toBe(true);
    expect(error).toHaveBeenCalled();
  });

  it('unlock() resumes the shared context', async () => {
    const { ctx, sfx } = setup();
    sfx.unlock();
    await Promise.resolve();
    expect(ctx!.resumeCount).toBe(1);
    expect(ctx!.state).toBe('running');
  });
});
