// Recording player (architecture §6): plays the parent's voice from a Blob through an
// HTMLAudioElement; slow = 0.75× with preserved pitch; the object URL is revoked when playback ends.
import type { ClipPlayer } from '../ports';

/** Playback rate of a slow (last attempt) recording. */
export const SLOW_PLAYBACK_RATE = 0.75;

/** The subset of `URL` used for object URLs. */
export type ObjectUrls = Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;

export interface ClipPlayerDeps {
  /** Creates an audio element (default `new Audio()`). */
  createAudio: () => HTMLAudioElement;
  /** Object URL functions (default the global `URL`). */
  urls: ObjectUrls;
}

/** Browser dependencies (main.tsx). */
export function browserClipPlayerDeps(): ClipPlayerDeps {
  return { createAudio: () => new Audio(), urls: URL };
}

export function createClipPlayer(deps: ClipPlayerDeps): ClipPlayer {
  /** Stops the clip that is playing now (resolves its promise); null when idle. */
  let stopCurrent: (() => void) | null = null;

  return {
    play(blob: Blob, opts: { slow?: boolean } = {}): Promise<void> {
      stopCurrent?.();
      return new Promise<void>((resolve) => {
        const url = deps.urls.createObjectURL(blob);
        const audio = deps.createAudio();
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          audio.removeEventListener('ended', finish);
          audio.removeEventListener('error', finish);
          if (stopCurrent === stop) stopCurrent = null;
          deps.urls.revokeObjectURL(url);
          resolve();
        };
        const stop = () => {
          audio.pause();
          finish();
        };
        stopCurrent = stop;

        audio.addEventListener('ended', finish);
        audio.addEventListener('error', finish);
        audio.src = url;
        const rate = opts.slow ? SLOW_PLAYBACK_RATE : 1;
        // Loading media resets playbackRate to defaultPlaybackRate, so set both.
        audio.defaultPlaybackRate = rate;
        audio.playbackRate = rate;
        audio.preservesPitch = true;

        let started: Promise<void> | undefined;
        try {
          started = audio.play();
        } catch (error) {
          console.error('Audio playback failed', error);
          finish();
          return;
        }
        // Rejected play() (e.g. autoplay blocked, unsupported format): the game goes on. A rejection
        // caused by our own stop() (AbortError after pause) is expected and not logged.
        started?.catch((error: unknown) => {
          if (!done) console.error('Audio playback failed', error);
          finish();
        });
      });
    },

    stop(): void {
      stopCurrent?.();
    },
  };
}
