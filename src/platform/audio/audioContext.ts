// Shared AudioContext (architecture §6): one lazily created context for all generated sounds, and the
// "unlock" (resume) that browsers — iOS Safari above all — allow only from a user gesture.

/** Creates the browser's AudioContext; null when Web Audio is not available. */
export type AudioContextFactory = (() => AudioContext) | null;

export interface AudioContextProvider {
  /** The shared context, created on first use; null when Web Audio is missing or creation failed. */
  get(): AudioContext | null;
  /** Resumes the context (creating it if needed). Safe to call any time; never throws. */
  unlock(): void;
}

type AudioWindow = {
  AudioContext?: new () => AudioContext;
  webkitAudioContext?: new () => AudioContext;
};

/** `AudioContext ?? webkitAudioContext` of the given window (main.tsx); null when neither exists. */
export function browserAudioContextFactory(
  win: object | undefined = typeof window === 'undefined' ? undefined : window,
): AudioContextFactory {
  const w = win as AudioWindow | undefined;
  const Ctor = w?.AudioContext ?? w?.webkitAudioContext;
  return Ctor ? () => new Ctor() : null;
}

export function createAudioContextProvider(create: AudioContextFactory): AudioContextProvider {
  let context: AudioContext | null = null;
  /** Creation is attempted once: a failing constructor would fail again on every sound. */
  let attempted = false;

  function get(): AudioContext | null {
    if (!attempted) {
      attempted = true;
      try {
        context = create?.() ?? null;
      } catch (error) {
        console.error('AudioContext is not available', error);
        context = null;
      }
    }
    return context;
  }

  return {
    get,
    unlock(): void {
      const ctx = get();
      if (!ctx || ctx.state === 'closed') return;
      try {
        // Rejects without a user activation; the next gesture (e.g. tapping the track map) retries.
        ctx.resume().catch(() => {});
      } catch {
        // Old implementations may throw synchronously; sounds stay silent, the game goes on.
      }
    },
  };
}

/** The part of EventTarget used to listen for the first gesture (`document` in main.tsx). */
export type GestureTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * Calls `unlock()` on the first `pointerdown` anywhere in the app, only once (iOS needs the first
 * resume inside a gesture). Returns a function that removes the listener if it has not fired yet.
 */
export function installAudioUnlock(target: GestureTarget, sfx: { unlock(): void }): () => void {
  const options = { capture: true } as const;
  const onPointerDown = () => {
    target.removeEventListener('pointerdown', onPointerDown, options);
    sfx.unlock();
  };
  target.addEventListener('pointerdown', onPointerDown, { ...options, passive: true });
  return () => target.removeEventListener('pointerdown', onPointerDown, options);
}
