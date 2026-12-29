import { render } from 'preact';
import { App } from './app/App';
import { bootstrap } from './app/bootstrap';
import { ServicesContext } from './app/services';
import { browserClipPlayerDeps, createClipPlayer } from './platform/audio/clipPlayer';
import { BrowserClock } from './platform/clock';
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
  const services = await bootstrap({
    openRepository: () => IdbRepository.open(),
    fallbackRepository: () => new MemoryRepository(),
    settingsStore: localSettingsStore(),
    platform: {
      clock,
      synth: createSpeechSynth(browserSpeechDeps(clock)),
      clipPlayer: createClipPlayer(browserClipPlayerDeps()),
      recognizer: createWebSpeechRecognizer(browserRecognizerDeps(clock)),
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
