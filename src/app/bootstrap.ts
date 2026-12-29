// App startup (architecture §5.3, ADR-0014): open the repository, seed the first-run content and
// load the shared state. main.tsx passes the concrete adapters in.
import type { Repository } from '../storage/repository';
import { seedDefaults } from '../storage/seed';
import type { SettingsStore } from '../storage/settingsStore';
import type { AppServices, PlatformServices } from './services';
import { loadState } from './state';

export interface BootstrapDeps {
  /** Opens the persistent repository (IndexedDB). */
  openRepository: () => Promise<Repository>;
  /** In-memory repository used when the persistent one fails (the game still works, unsaved). */
  fallbackRepository: () => Repository;
  settingsStore: SettingsStore;
  /** Clock, speech and audio adapters; passed through to the services unchanged. */
  platform: PlatformServices;
}

async function prepare(repo: Repository, deps: BootstrapDeps): Promise<AppServices> {
  const services: AppServices = { ...deps.platform, repo, settingsStore: deps.settingsStore };
  await seedDefaults(repo);
  await loadState(services);
  return services;
}

/** Never rejects because of storage: falls back to the in-memory repository (and logs why). */
export async function bootstrap(deps: BootstrapDeps): Promise<AppServices> {
  try {
    return await prepare(await deps.openRepository(), deps);
  } catch (error) {
    console.error('IndexedDB is not available; data will not be saved.', error);
    return prepare(deps.fallbackRepository(), deps);
  }
}
