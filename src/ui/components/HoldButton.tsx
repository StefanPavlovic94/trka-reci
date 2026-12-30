// Button that acts only after being held down (architecture §10, ADR-0006): `pointerdown` starts a
// timer of `holdMs` **real** time (setTimeout, not the game clock / timeScale); releasing, leaving or a
// cancelled pointer before it expires cancels it, so a short tap does nothing. The long-press context
// menu (Android/iOS) is suppressed.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import './HoldButton.css';

/** How long the parent gear must be held (ms, real time). */
export const HOLD_MS = 3000;

export interface HoldButtonProps {
  /** Called once per hold, as soon as the button has been held for `holdMs`. */
  onHold: () => void;
  label: string;
  holdMs?: number;
  testId?: string;
  class?: string;
  children?: ComponentChildren;
}

export function HoldButton({
  onHold,
  label,
  holdMs = HOLD_MS,
  testId,
  class: className,
  children,
}: HoldButtonProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The latest callback, so a re-render during the hold does not need to restart the timer.
  const onHoldRef = useRef(onHold);
  onHoldRef.current = onHold;

  const cancel = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => cancel, []);

  const start = (e: PointerEvent) => {
    if (e.button !== 0 || timer.current !== null) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      onHoldRef.current();
    }, holdMs);
  };

  return (
    <button
      type="button"
      class={className ? `hold-button ${className}` : 'hold-button'}
      data-testid={testId}
      aria-label={label}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}
