// Speech synthesis adapter (architecture §6): Serbian voice when the device has one, slower rate on
// the last attempt, stretched words on levels 1–2, and a timeout so the game never waits forever
// (some Android devices never fire `end`).
import { stretchForTts } from '../../core/text/normalize';
import type { Clock, SpeakOptions, SpeechSynth } from '../ports';

/** Language set on the utterance when no Serbian (or close) voice exists. */
export const SPEECH_LANG = 'sr-RS';
/** `utterance.rate` for normal and slow speech. */
export const NORMAL_RATE = 0.9;
export const SLOW_RATE = 0.6;
/** Safety timeout: `max(MIN_TIMEOUT_MS, MS_PER_LETTER × letters)`. */
export const MIN_TIMEOUT_MS = 3000;
export const MS_PER_LETTER = 400;

/** The subset of `SpeechSynthesisVoice` used for voice selection. */
export type VoiceLike = Pick<SpeechSynthesisVoice, 'lang'>;

function normalizeLang(lang: string): string {
  return lang.replace(/_/g, '-').toLowerCase();
}

/** Voice priority: `sr-RS`, then any `sr*`, then `hr*`/`bs*`; `undefined` when none fits. */
export function pickVoice<V extends VoiceLike>(voices: readonly V[]): V | undefined {
  const tiers: RegExp[] = [/^sr-rs$/, /^sr(-|$)/, /^(hr|bs)(-|$)/];
  for (const tier of tiers) {
    const voice = voices.find((v) => tier.test(normalizeLang(v.lang)));
    if (voice) return voice;
  }
  return undefined;
}

/** Timeout after which `speak` resolves even without `end`. */
export function speechTimeoutMs(text: string): number {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return Math.max(MIN_TIMEOUT_MS, MS_PER_LETTER * letters);
}

export interface SpeechSynthDeps {
  /** `window.speechSynthesis`; `undefined` when the browser has none (speak resolves at once). */
  synthesis: SpeechSynthesis | undefined;
  /** `window.SpeechSynthesisUtterance`. */
  Utterance: typeof SpeechSynthesisUtterance | undefined;
  /** Timeout clock (scaled in e2e, ADR-0004). */
  clock: Clock;
}

/** Browser dependencies from `window` (main.tsx). */
export function browserSpeechDeps(clock: Clock): SpeechSynthDeps {
  return {
    synthesis: typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis,
    Utterance:
      typeof SpeechSynthesisUtterance === 'undefined' ? undefined : SpeechSynthesisUtterance,
    clock,
  };
}

export function createSpeechSynth(deps: SpeechSynthDeps): SpeechSynth {
  const { synthesis, Utterance, clock } = deps;
  /**
   * Finishers of unfinished `speak` calls. Holding them also keeps each utterance referenced, so
   * Chrome does not garbage-collect it before `end` fires.
   */
  const pending = new Set<() => void>();

  return {
    speak(text: string, opts: SpeakOptions = {}): Promise<void> {
      if (!synthesis || !Utterance) return Promise.resolve();
      const spoken = opts.stretch ? stretchForTts(text) : text;

      return new Promise<void>((resolve) => {
        const utterance = new Utterance(spoken);
        const finish = () => {
          if (!pending.delete(finish)) return; // already settled
          clock.clearTimeout(timer);
          utterance.onend = null;
          utterance.onerror = null;
          resolve();
        };
        pending.add(finish);

        const voice = pickVoice(synthesis.getVoices());
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        } else {
          utterance.lang = SPEECH_LANG;
        }
        utterance.rate = opts.slow ? SLOW_RATE : NORMAL_RATE;
        utterance.onend = finish;
        utterance.onerror = finish;
        // finish() runs only after this line (events and the timer are asynchronous).
        const timer = clock.setTimeout(finish, speechTimeoutMs(spoken));

        try {
          synthesis.speak(utterance);
        } catch (error) {
          console.error('speechSynthesis.speak failed', error);
          finish();
        }
      });
    },

    cancel(): void {
      synthesis?.cancel();
      // Some browsers fire no `error` for cancelled utterances: settle them here.
      for (const finish of [...pending]) finish();
    },
  };
}
