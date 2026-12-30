import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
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
import { ServicesContext, useServices, type AppServices } from './services';

afterEach(cleanup);

function Probe({ onServices }: { onServices: (s: AppServices) => void }) {
  onServices(useServices());
  return null;
}

describe('ServicesContext', () => {
  it('useServices returns the provided services', () => {
    const services: AppServices = {
      repo: new MemoryRepository(),
      settingsStore: createSettingsStore(() => ({ getItem: () => null, setItem: () => {} })),
      clock: new FakeClock(),
      synth: new FakeSynth(),
      clipPlayer: new FakeClipPlayer(),
      recognizer: new FakeRecognizer(),
      sfx: new FakeSfx(),
      imageResizer: new FakeImageResizer(),
      recorder: new FakeRecorder(),
    };
    let received: AppServices | undefined;
    render(
      <ServicesContext.Provider value={services}>
        <Probe onServices={(s) => (received = s)} />
      </ServicesContext.Provider>,
    );
    expect(received).toBe(services);
  });

  it('useServices throws outside of a provider', () => {
    expect(() => render(<Probe onServices={() => {}} />)).toThrow(/ServicesContext/);
  });
});
