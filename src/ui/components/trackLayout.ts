// Track geometry (architecture §10). Pure and independent of `core`: the race screen positions the car
// with it and Track draws the flags and the finish with it. All values are in viewBox units.

/** viewBox of the track: `0 0 TRACK_WIDTH TRACK_HEIGHT`. */
export const TRACK_WIDTH = 1000;
export const TRACK_HEIGHT = 400;

/** Number of flags (words) on a track. */
export const FLAG_COUNT = 5;

/** Position index of the finish (same as `driveTo` / `FINISH_FLAG` in the race reducer). */
export const FINISH_POSITION = FLAG_COUNT + 1;

/** Asphalt band (y) and the dashed center line. */
export const ROAD_TOP = 300;
export const ROAD_BOTTOM = 372;
export const ROAD_CENTER_Y = 336;

/** Flags stand on the far edge of the road. */
export const FLAG_BASE_Y = ROAD_TOP - 2;

/** Car overlay: width in viewBox units and the y of the car box bottom (wheels on the near lane). */
export const CAR_WIDTH = 120;
export const CAR_BOTTOM_Y = 362;

const START_X = 60;
const FLAG_XS = [200, 340, 480, 620, 760] as const;
const FINISH_X = 900;

/**
 * The 7 x-positions of the track in increasing order: index 0 = start, 1..5 = flags,
 * 6 = finish. The index matches `raisedFlags` / `driveTo(flag)` of the race reducer.
 */
export function trackLayout(): readonly number[] {
  return [START_X, ...FLAG_XS, FINISH_X];
}

/** Converts an x in viewBox units to a percentage of the track width (for HTML overlays). */
export function toPercentX(x: number): number {
  return (x / TRACK_WIDTH) * 100;
}

/** Converts a y in viewBox units to a percentage of the track height (for HTML overlays). */
export function toPercentY(y: number): number {
  return (y / TRACK_HEIGHT) * 100;
}
