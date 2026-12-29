// Dependency container for the UI (architecture §3, §14): concrete adapters (repository, settings
// store, clock, speech, audio…) are created only in main.tsx and reach screens through this context.
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';

/**
 * Services available to screens. Empty for now: later tasks add `repo` and `settingsStore`
 * (T-012), `clock`, `synth`, `clipPlayer` (T-013), `recognizer` (T-014), `sfx` (T-015)…
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- grows in later tasks (see above)
export interface AppServices {}

export const ServicesContext = createContext<AppServices | null>(null);

/** Services from the nearest `ServicesContext.Provider`; throws when rendered outside of one. */
export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices() must be used inside <ServicesContext.Provider>');
  return services;
}
