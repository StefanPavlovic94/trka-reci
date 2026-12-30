// Dependency container for the UI (architecture §3, §14): concrete adapters (repository, settings
// store, clock, speech, audio…) are created only in main.tsx and reach screens through this context.
import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type {
  ClipPlayer,
  Clock,
  ImageResizer,
  Recorder,
  Sfx,
  SpeechRecognizer,
  SpeechSynth,
} from '../platform/ports';
import type { Repository } from '../storage/repository';
import type { SettingsStore } from '../storage/settingsStore';

/**
 * Services available to screens.
 */
export interface AppServices {
  /** Words, media, statistics, progress and garage (IndexedDB). */
  repo: Repository;
  /** Settings (localStorage). */
  settingsStore: SettingsStore;
  /** Time source; every game wait goes through it (scaled in e2e, ADR-0004). */
  clock: Clock;
  /** Speech synthesis (Serbian voice when available). */
  synth: SpeechSynth;
  /** Plays the parent's recordings. */
  clipPlayer: ClipPlayer;
  /** Speech recognition ('sr-RS'; restarts itself until `stop()`). */
  recognizer: SpeechRecognizer;
  /** Generated sound effects (Web Audio); `unlock()` on the first gesture. */
  sfx: Sfx;
  /** Shrinks a word's picture from a file or the camera to a ≤ 512 px JPEG (canvas). */
  imageResizer: ImageResizer;
  /** Records the parent's voice for a word (MediaRecorder, at most 10 s). */
  recorder: Recorder;
}

/** Services backed by browser APIs (as opposed to storage), passed to `bootstrap` by main.tsx. */
export type PlatformServices = Omit<AppServices, 'repo' | 'settingsStore'>;

export const ServicesContext = createContext<AppServices | null>(null);

/** Services from the nearest `ServicesContext.Provider`; throws when rendered outside of one. */
export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices() must be used inside <ServicesContext.Provider>');
  return services;
}
