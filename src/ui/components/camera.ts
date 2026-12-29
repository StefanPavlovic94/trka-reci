// Camera of the race track (architecture §10, ADR-0013). Pure, no DOM: from the size of the camera
// window and the car position it computes how the world layer is scaled and shifted, so that Kiki is
// big on screen and the track slides under him.
import { BAND_BOTTOM, BAND_TOP, CAR_WIDTH, positionX } from './trackLayout';

/** Size of the camera window in CSS px. */
export interface ViewSize {
  width: number;
  height: number;
}

/**
 * World → screen mapping: a world point (wx, wy) is drawn at (x + scale·wx, y + scale·wy) px, i.e. the
 * world layer gets `translate(x, y) scale(scale)` with `transform-origin: 0 0`.
 */
export interface CameraView {
  /** CSS px per world unit. */
  scale: number;
  x: number;
  y: number;
}

/**
 * Width of the car as a fraction of the window width: the camera aims at `target`; the world
 * geometry guarantees at least `min` on the supported viewports (portrait 360×740…430×932 and
 * 768×1024, landscape 740×360…932×430 and 1024×768).
 */
export const CAR_SCREEN_FRACTION = Object.freeze({
  portrait: Object.freeze({ target: 0.45, min: 0.4 }),
  landscape: Object.freeze({ target: 0.28, min: 0.25 }),
});

/** The car's center stands at this fraction of the window width (the next flag is visible ahead). */
export const CAR_SCREEN_X = 0.35;

/**
 * Part of the window height below the road: portrait keeps grass there (room for the thumb button,
 * T-020); landscape only a thin strip.
 */
export const GRASS_SCREEN_FRACTION = Object.freeze({ portrait: 0.2, landscape: 0.04 });

/** Portrait when the window is at least as tall as it is wide. */
export function isPortrait({ width, height }: ViewSize): boolean {
  return height >= width;
}

/**
 * Camera for a window of `size` px with the car at track `position` (0 start, 1..5 flags, 6 finish).
 * The car is `CAR_SCREEN_FRACTION.target` of the window width wide unless the band bubble + car + road
 * would not fit above the grass; then the scale shrinks so that the band fits exactly.
 */
export function camera(size: ViewSize, position: number): CameraView {
  const width = Math.max(0, size.width);
  const height = Math.max(0, size.height);
  const portrait = isPortrait({ width, height });
  const fraction = portrait ? CAR_SCREEN_FRACTION.portrait : CAR_SCREEN_FRACTION.landscape;
  const grass = portrait ? GRASS_SCREEN_FRACTION.portrait : GRASS_SCREEN_FRACTION.landscape;

  // Screen y of the bottom of the road band.
  const groundY = height * (1 - grass);
  const scale = Math.min((fraction.target * width) / CAR_WIDTH, groundY / (BAND_BOTTOM - BAND_TOP));

  return {
    scale,
    x: CAR_SCREEN_X * width - scale * positionX(position),
    y: groundY - scale * BAND_BOTTOM,
  };
}

/** CSS transform of the world layer for `view` (use with `transform-origin: 0 0`). */
export function worldTransform({ scale, x, y }: CameraView): string {
  return `translate(${x}px, ${y}px) scale(${scale})`;
}
