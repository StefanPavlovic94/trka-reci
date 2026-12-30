import { render } from 'preact';
import { App } from './app/App';
import { bootstrap } from './app/bootstrap';
import { ServicesContext } from './app/services';
import {
  browserAudioContextFactory,
  createAudioContextProvider,
  installAudioUnlock,
} from './platform/audio/audioContext';
import { browserClipPlayerDeps, createClipPlayer } from './platform/audio/clipPlayer';
import { browserRecorderDeps, createRecorder } from './platform/audio/recorder';
import { createSfx } from './platform/audio/sfx';
import { BrowserClock } from './platform/clock';
import { createImageResizer } from './platform/media/imageResize';
import { browserSpeechDeps, createSpeechSynth } from './platform/speech/speechSynth';
import {
  browserRecognizerDeps,
  createWebSpeechRecognizer,
} from './platform/speech/webSpeechRecognizer';
import { IdbRepository } from './storage/idbRepository';
import { MemoryRepository } from './storage/memoryRepository';
import { localSettingsStore } from './storage/settingsStore';

// The only place where concrete adapters are created (architecture §3).
async function start(root: HTMLElement) {
  const clock = new BrowserClock();
  const sfx = createSfx({ audio: createAudioContextProvider(browserAudioContextFactory()), clock });
  // iOS lets audio start only from a user gesture: resume the AudioContext on the first touch.
  installAudioUnlock(document, sfx);
  const services = await bootstrap({
    openRepository: () => IdbRepository.open(),
    fallbackRepository: () => new MemoryRepository(),
    settingsStore: localSettingsStore(),
    platform: {
      clock,
      synth: createSpeechSynth(browserSpeechDeps(clock)),
      clipPlayer: createClipPlayer(browserClipPlayerDeps()),
      recognizer: createWebSpeechRecognizer(browserRecognizerDeps(clock)),
      sfx,
      imageResizer: createImageResizer(),
      recorder: createRecorder(browserRecorderDeps()),
    },
  });
  render(
    <ServicesContext.Provider value={services}>
      <App />
    </ServicesContext.Provider>,
    root,
  );
}

const root = document.getElementById('app');
if (root) void start(root);
