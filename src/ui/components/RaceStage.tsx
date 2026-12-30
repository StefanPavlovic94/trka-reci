// Race stage (architecture §10, ADR-0013): a camera window (`race-viewport`) over the track world
// (`race-world`: Track + the car + the bubble slot). The world is drawn 1 unit = 1 px and moved by a CSS
// transform from `camera()`; the car and the bubble are placed in the world by transforms. When
// `position` changes, the car, the bubble and the world move with the same CSS transition, so Kiki
// stays at the same place on screen while the track slides under him. A window resize (orientation
// change) only recomputes the camera, without a transition.
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TIMING } from '../../core/race/raceMachine';
import { camera, worldTransform, type ViewSize } from './camera';
import { Car, type CarState } from './Car';
import { Track } from './Track';
import {
  BUBBLE_SIZE,
  BUBBLE_TOP_Y,
  CAR_HEIGHT,
  CAR_TOP_Y,
  CAR_WIDTH,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  positionX,
} from './trackLayout';
import './RaceStage.css';

export interface RaceStageProps {
  /** Car position: 0 start, 1..5 flags, 6 finish. */
  position: number;
  /** Raised flags 0..5. */
  raisedFlags: number;
  carState: CarState;
  /** Headlights shine without pulsing in `listening` (waiting for the parent's confirmation). */
  carSteadyLights?: boolean;
  carNumber: number;
  carName: string;
  /** Stripe color and sticker id the car wears (selected in the garage, `carLook`). */
  carStripeColor?: string | null;
  carSticker?: string | null;
  /** Content of the bubble slot above the car (e.g. `<Bubble>`); no slot when absent. */
  bubble?: ComponentChildren;
  /** Duration of the drive transition in ms (already scaled by timeScale). Default TIMING.driveMs. */
  driveMs?: number;
}

/**
 * Timing function of every drive (PRD §3.2: gentle acceleration and braking). The car, the bubble and
 * the world (camera) share it with the same duration, so Kiki does not jump on screen (T-038).
 */
export const DRIVE_EASING = 'ease-in-out';

/** The CSS transition of one drive: only `transform` moves (never top/left). */
export function driveTransition(driveMs: number): string {
  return `transform ${Math.max(0, driveMs)}ms ${DRIVE_EASING}`;
}

/** Window size before the first measurement: the browser window (the stage covers the screen). */
function initialSize(): ViewSize {
  return typeof window === 'undefined'
    ? { width: 0, height: 0 }
    : { width: window.innerWidth, height: window.innerHeight };
}

interface Measured extends ViewSize {
  /** The size has just changed: apply the new camera without a transition. */
  instant: boolean;
}

/** Tracks the size of `ref`'s element (ResizeObserver; window resize as a fallback). */
function useViewSize(ref: { current: HTMLElement | null }): Measured {
  const [size, setSize] = useState<Measured>(() => ({ ...initialSize(), instant: true }));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = (width: number, height: number) =>
      setSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height, instant: true },
      );
    if (typeof ResizeObserver === 'undefined') {
      const onResize = () => update(el.clientWidth, el.clientHeight);
      onResize();
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }
    const observer = new ResizeObserver((entries) => {
      const rect = entries[entries.length - 1].contentRect;
      update(rect.width, rect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  // Turn transitions back on in the next frame, after the new camera has been applied.
  useEffect(() => {
    if (!size.instant) return;
    const id = requestAnimationFrame(() => setSize((prev) => ({ ...prev, instant: false })));
    return () => cancelAnimationFrame(id);
  }, [size]);

  return size;
}

export function RaceStage({
  position,
  raisedFlags,
  carState,
  carSteadyLights,
  carNumber,
  carName,
  carStripeColor,
  carSticker,
  bubble,
  driveMs = TIMING.driveMs,
}: RaceStageProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const size = useViewSize(viewportRef);
  const view = camera(size, position);
  const carX = positionX(position);

  const drive = driveTransition(driveMs);
  const moving = { transition: drive };

  return (
    <div class="race-stage" data-testid="race-viewport" ref={viewportRef}>
      <div
        class="race-stage__world"
        data-testid="race-world"
        style={{
          width: `${WORLD_WIDTH}px`,
          height: `${WORLD_HEIGHT}px`,
          transform: worldTransform(view),
          transition: size.instant ? 'none' : drive,
        }}
      >
        <Track raisedFlags={raisedFlags} />
        <div
          class="race-stage__car"
          data-testid="race-car"
          data-position={position}
          style={{
            ...moving,
            width: `${CAR_WIDTH}px`,
            height: `${CAR_HEIGHT}px`,
            transform: `translate(${carX - CAR_WIDTH / 2}px, ${CAR_TOP_Y}px)`,
          }}
        >
          <Car
            state={carState}
            steadyLights={carSteadyLights}
            number={carNumber}
            name={carName}
            stripeColor={carStripeColor}
            sticker={carSticker}
          />
        </div>
        {bubble != null && bubble !== false && (
          <div
            class="race-stage__bubble"
            data-testid="race-bubble"
            style={{
              ...moving,
              width: `${BUBBLE_SIZE}px`,
              height: `${BUBBLE_SIZE}px`,
              transform: `translate(${carX - BUBBLE_SIZE / 2}px, ${BUBBLE_TOP_Y}px)`,
            }}
          >
            {bubble}
          </div>
        )}
      </div>
    </div>
  );
}
