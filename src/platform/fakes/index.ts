// Fake port implementations for unit tests (architecture §6).
export { FakeClock, FAKE_CLOCK_START } from './fakeClock';
export { FakeRecognizer } from './fakeRecognizer';
export { FakeSynth, type SpokenEntry } from './fakeSynth';
export { FakeClipPlayer, type PlayedClip } from './fakeClipPlayer';
export { FakeSfx } from './fakeSfx';
export { FakeRecorder, FAKE_RECORDING_MIME } from './fakeRecorder';
