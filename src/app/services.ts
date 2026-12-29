// Dependency container for the UI (architecture §3, §14): concrete adapters (repository, settings
// store, clock, speech, audio…) are created only in main.tsx and reach screens through this context.
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Repository } from '../storage/repository';
import type { SettingsStore } from '../storage/settingsStore';

/**
 * Services available to screens. Later tasks add `clock`, `synth`, `clipPlayer` (T-013),
 * `recognizer` (T-014), `sfx` (T-015)…
 */
export interface AppServices {
  /** Words, media, statistics, progress and garage (IndexedDB). */
  repo: Repository;
  /** Settings (localStorage). */
  settingsStore: SettingsStore;
}

export const ServicesContext = createContext<AppServices | null>(null);

/** Services from the nearest `ServicesContext.Provider`; throws when rendered outside of one. */
export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices() must be used inside <ServicesContext.Provider>');
  return services;
}
