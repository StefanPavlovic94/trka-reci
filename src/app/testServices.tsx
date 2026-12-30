// Test helper: AppServices built from the fakes in platform/fakes and an in-memory repository, and
// a render wrapper that provides them (component tests of screens that use `useServices`).
import type { ComponentChildren } from 'preact';
import {
  FakeClipPlayer,
  FakeClock,
  FakeImageResizer,
  FakeRecognizer,
  FakeRecorder,
  FakeSfx,
  FakeSynth,
} from '../platform/fakes';
import { MemoryRepository } from '../storage/memoryRepository';
import { createSettingsStore } from '../storage/settingsStore';
import { ServicesContext, type AppServices } from './services';

export interface TestServices extends AppServices {
  repo: MemoryRepository;
  clock: FakeClock;
  synth: FakeSynth;
  clipPlayer: FakeClipPlayer;
  recognizer: FakeRecognizer;
  sfx: FakeSfx;
  imageResizer: FakeImageResizer;
  recorder: FakeRecorder;
}

/** Fresh fake services (empty repository: seed it with `seedDefaults` when words are needed). */
export function createTestServices(overrides: Partial<TestServices> = {}): TestServices {
  return {
    repo: new MemoryRepository(),
    settingsStore: createSettingsStore(() => ({ getItem: () => null, setItem: () => {} })),
    clock: new FakeClock(),
    synth: new FakeSynth(),
    clipPlayer: new FakeClipPlayer(),
    recognizer: new FakeRecognizer(),
    sfx: new FakeSfx(),
    imageResizer: new FakeImageResizer(),
    recorder: new FakeRecorder(),
    ...overrides,
  };
}

/** `ui` inside a ServicesContext provider with `services`. */
export function withServices(ui: ComponentChildren, services: AppServices = createTestServices()) {
  return <ServicesContext.Provider value={services}>{ui}</ServicesContext.Provider>;
}
