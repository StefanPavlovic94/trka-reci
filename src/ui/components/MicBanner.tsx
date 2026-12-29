// Message for the parent when the microphone is unavailable or denied (PRD §3.2, architecture §10,
// §11.2): a non-blocking strip near the bottom of the race screen — no modal, the game goes on with
// the thumb button only. It disappears after MIC_BANNER_MS or when tapped and does not come back
// during the same race.
import { useEffect, useState } from 'preact/hooks';
import { strings } from '../strings';
import './MicBanner.css';

/**
 * How long the strip stays on screen (ms). Real time (not the e2e time scale): it is text the parent
 * has to read, like the 3 s hold of the parent gate.
 */
export const MIC_BANNER_MS = 6000;

export interface MicBannerProps {
  /** Whether the race wants the parent to know about the microphone (`RaceState.micNotice`). */
  show: boolean;
}

export function MicBanner({ show }: MicBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!show) {
      setDismissed(false);
      return;
    }
    const id = window.setTimeout(() => setDismissed(true), MIC_BANNER_MS);
    return () => window.clearTimeout(id);
  }, [show]);

  if (!show || dismissed) return null;
  return (
    <div
      class="mic-banner"
      data-testid="mic-banner"
      role="status"
      aria-live="polite"
      onClick={() => setDismissed(true)}
    >
      <p class="mic-banner__text">{strings.race.micBanner}</p>
    </div>
  );
}
