// Short confetti burst after a flag is reached (PRD §3.2, architecture §10): colored SVG pieces fall
// over the screen for ~1 s (CSS animation) and then disappear. Decorative, ignores touches.
import { useEffect, useState } from 'preact/hooks';
import './Confetti.css';

/** How long a burst stays on screen (ms). */
export const CONFETTI_MS = 1000;
/** Upper bound for a burst (T-038): the element and every piece's animation are gone by then. */
export const CONFETTI_MAX_MS = 1500;
/** Fall animation of one piece (ms); must match `confetti-fall` in Confetti.css. */
export const CONFETTI_FALL_MS = 800;

const COLORS = ['#FFD600', '#2979FF', '#00C853', '#FF6D00', '#D500F9', '#FFFFFF'] as const;
export const CONFETTI_PIECES = 24;

/** Fixed, evenly spread pieces (no randomness: the same burst every time). */
const PIECES = Array.from({ length: CONFETTI_PIECES }, (_, i) => ({
  x: ((i * 37) % 100) + 0.5, // % of the width
  delay: (i % 6) * 40, // ms
  drift: ((i % 5) - 2) * 6, // vw
  turn: i % 2 === 0 ? 1 : -1,
  color: COLORS[i % COLORS.length],
  round: i % 3 === 0,
}));

export interface ConfettiProps {
  /** Burst counter: every change (> 0) starts a new burst. 0 = nothing yet. */
  burst: number;
}

export function Confetti({ burst }: ConfettiProps) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (burst <= 0) return;
    setShown(burst);
    const id = window.setTimeout(() => setShown(0), CONFETTI_MS);
    return () => window.clearTimeout(id);
  }, [burst]);

  if (shown === 0) return null;
  return (
    // `key` restarts the CSS animation for every burst.
    <div key={shown} class="confetti" data-testid="confetti" aria-hidden="true">
      {PIECES.map((p, i) => (
        <svg
          key={i}
          class="confetti__piece"
          viewBox="0 0 10 10"
          focusable="false"
          style={{
            left: `${p.x}%`,
            animationDelay: `${p.delay}ms`,
            '--confetti-drift': `${p.drift}vw`,
            '--confetti-turn': `${p.turn * 540}deg`,
          }}
        >
          {p.round ? (
            <circle cx="5" cy="5" r="4.5" fill={p.color} />
          ) : (
            <rect x="0.5" y="2" width="9" height="6" rx="1" fill={p.color} />
          )}
        </svg>
      ))}
    </div>
  );
}
