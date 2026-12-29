// Fake Web Audio graph for unit tests (architecture §6): records created nodes, their connections and
// every scheduled AudioParam change, so tests can inspect what a sound would play.

export type ParamEventType = 'set' | 'linear' | 'exp';

export interface ParamEvent {
  type: ParamEventType;
  value: number;
  time: number;
}

export class FakeAudioParam {
  readonly events: ParamEvent[] = [];
  constructor(public value: number) {}

  setValueAtTime(value: number, time: number): this {
    this.events.push({ type: 'set', value, time });
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.events.push({ type: 'linear', value, time });
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    this.events.push({ type: 'exp', value, time });
    return this;
  }
  /** Largest value this param takes (initial value or any scheduled one). */
  get max(): number {
    return Math.max(this.value, ...this.events.map((e) => e.value));
  }
}

export type FakeDestination = FakeAudioNode | FakeAudioParam;

export class FakeAudioNode {
  readonly connections: FakeDestination[] = [];
  disconnected = false;
  constructor(readonly kind: string) {}

  connect<T extends FakeDestination>(destination: T): T {
    this.connections.push(destination);
    return destination;
  }
  disconnect(): void {
    this.disconnected = true;
    this.connections.length = 0;
  }
}

export class FakeGainNode extends FakeAudioNode {
  readonly gain = new FakeAudioParam(1);
  constructor() {
    super('gain');
  }
}

export class FakeBiquadFilterNode extends FakeAudioNode {
  type = 'lowpass';
  readonly frequency = new FakeAudioParam(350);
  readonly Q = new FakeAudioParam(1);
  constructor() {
    super('filter');
  }
}

export class FakeOscillatorNode extends FakeAudioNode {
  type = 'sine';
  readonly frequency = new FakeAudioParam(440);
  startTime: number | null = null;
  stopTime: number | null = null;
  onended: (() => void) | null = null;
  constructor() {
    super('oscillator');
  }

  start(when = 0): void {
    this.startTime = when;
  }
  stop(when = 0): void {
    this.stopTime = when;
  }
  /** Test helper: the browser fires `ended` after `stop` time. */
  end(): void {
    this.onended?.();
  }
}

export class FakeAudioContext {
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  readonly destination = new FakeAudioNode('destination');
  readonly oscillators: FakeOscillatorNode[] = [];
  readonly gains: FakeGainNode[] = [];
  readonly filters: FakeBiquadFilterNode[] = [];
  resumeCount = 0;
  /** When set, `resume()` rejects with this error (e.g. no user activation). */
  resumeError: Error | null = null;

  resume(): Promise<void> {
    this.resumeCount++;
    if (this.resumeError) return Promise.reject(this.resumeError);
    this.state = 'running';
    return Promise.resolve();
  }
  createOscillator(): FakeOscillatorNode {
    const node = new FakeOscillatorNode();
    this.oscillators.push(node);
    return node;
  }
  createGain(): FakeGainNode {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node;
  }
  createBiquadFilter(): FakeBiquadFilterNode {
    const node = new FakeBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  /** This fake typed as the real thing, for code under test. */
  asAudioContext(): AudioContext {
    return this as unknown as AudioContext;
  }
}
