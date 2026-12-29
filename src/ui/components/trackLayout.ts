// Geometry of the track "world" (architecture §10, ADR-0013). Pure and independent of `core`: the
// camera frames it, RaceStage positions the car and the bubble with it and Track draws it. All values
// are world units; RaceStage renders the world 1 unit = 1 CSS px and the camera scales it.

/** Number of flags (words) on a track. */
export const FLAG_COUNT = 5;

/** Position index of the finish (same as `driveTo` / `FINISH_FLAG` in the race reducer). */
export const FINISH_POSITION = FLAG_COUNT + 1;

/** Car overlay box: the Car SVG viewBox is 240×150, so 1 world unit = 1 car viewBox unit. */
export const CAR_WIDTH = 240;
export const CAR_HEIGHT = 150;

/** x of the start and distance between neighbouring positions (start, flags, finish). */
export const START_X = 600;
export const POSITION_SPACING = 250;

/** Asphalt band (y), its curbs and the dashed center line. */
export const ROAD_TOP = 1800;
export const ROAD_BOTTOM = 1900;
export const CURB_HEIGHT = 8;
export const ROAD_CENTER_Y = (ROAD_TOP + ROAD_BOTTOM) / 2;

/** Flags stand on the far edge of the road. */
export const FLAG_BASE_Y = ROAD_TOP - 2;
/** Flag pole height and the pennant size (world units). */
export const POLE_HEIGHT = 210;
export const PENNANT_WIDTH = 80;
export const PENNANT_HEIGHT = 54;
/** Radius of the knob on top of the pole. */
export const POLE_KNOB_RADIUS = 9;

/** Finish banner: a checkered band of FINISH_SQUARE squares on two poles above the road. */
export const FINISH_SQUARE = 20;
export const FINISH_BANNER_TOP = 1600;

/** Bottom of the car box: the wheels stand on the near lane. */
export const CAR_BOTTOM_Y = 1892;
export const CAR_TOP_Y = CAR_BOTTOM_Y - CAR_HEIGHT;

/** The word bubble slot above the car (ADR-0013: at least 0.7 × the car width). */
export const BUBBLE_SIZE = 180;
export const BUBBLE_GAP = 14;
export const BUBBLE_BOTTOM_Y = CAR_TOP_Y - BUBBLE_GAP;
export const BUBBLE_TOP_Y = BUBBLE_BOTTOM_Y - BUBBLE_SIZE;

/**
 * Vertical band that must always fit the camera window: from a small margin above the bubble down
 * to the bottom curb of the road. Raised flags and the finish banner stay inside it.
 */
export const BAND_TOP = BUBBLE_TOP_Y - 12;
export const BAND_BOTTOM = ROAD_BOTTOM + CURB_HEIGHT;

/**
 * Background reserve around the course, so that the camera window never shows emptiness on the
 * supported viewports (the camera does not stop at the edges of the world).
 */
const RESERVE_RIGHT = 1000;
const GRASS_BELOW_ROAD = 392;

/** World size: the Track SVG viewBox is `0 0 WORLD_WIDTH WORLD_HEIGHT`. */
export const WORLD_WIDTH = START_X + FINISH_POSITION * POSITION_SPACING + RESERVE_RIGHT;
export const WORLD_HEIGHT = BAND_BOTTOM + GRASS_BELOW_ROAD;

/**
 * The 7 x-positions of the track in increasing order: index 0 = start, 1..5 = flags,
 * 6 = finish. The index matches `raisedFlags` / `driveTo(flag)` of the race reducer.
 */
export function trackLayout(): readonly number[] {
  return Array.from({ length: FINISH_POSITION + 1 }, (_, i) => START_X + i * POSITION_SPACING);
}

/** x of track position `position` (rounded and clamped to 0..FINISH_POSITION; not a number → start). */
export function positionX(position: number): number {
  const index = Number.isFinite(position)
    ? Math.min(FINISH_POSITION, Math.max(0, Math.round(position)))
    : 0;
  return START_X + index * POSITION_SPACING;
}
