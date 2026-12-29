import { render } from 'preact';
import { App } from './app/App';
import { bootstrap } from './app/bootstrap';
import { ServicesContext } from './app/services';
import { IdbRepository } from './storage/idbRepository';
import { MemoryRepository } from './storage/memoryRepository';
import { localSettingsStore } from './storage/settingsStore';

// The only place where concrete adapters are created (architecture §3).
async function start(root: HTMLElement) {
  const services = await bootstrap({
    openRepository: () => IdbRepository.open(),
    fallbackRepository: () => new MemoryRepository(),
    settingsStore: localSettingsStore(),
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
