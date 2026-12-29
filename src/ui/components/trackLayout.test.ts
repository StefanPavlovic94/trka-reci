import { describe, expect, it } from 'vitest';
import {
  BAND_BOTTOM,
  BAND_TOP,
  BUBBLE_BOTTOM_Y,
  BUBBLE_SIZE,
  BUBBLE_TOP_Y,
  CAR_BOTTOM_Y,
  CAR_HEIGHT,
  CAR_TOP_Y,
  CAR_WIDTH,
  FINISH_BANNER_TOP,
  FINISH_POSITION,
  FLAG_BASE_Y,
  FLAG_COUNT,
  POLE_HEIGHT,
  POLE_KNOB_RADIUS,
  POSITION_SPACING,
  PENNANT_WIDTH,
  ROAD_BOTTOM,
  ROAD_TOP,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  positionX,
  trackLayout,
} from './trackLayout';

describe('trackLayout', () => {
  it('returns 7 x-positions: start, 5 flags, finish', () => {
    const positions = trackLayout();
    expect(positions).toHaveLength(7);
    expect(positions).toHaveLength(FLAG_COUNT + 2);
    expect(FINISH_POSITION).toBe(6);
  });

  it('positions are strictly increasing and evenly spaced', () => {
    const positions = trackLayout();
    for (let i = 1; i < positions.length; i++) {
      expect(positions[i]).toBeGreaterThan(positions[i - 1]);
      expect(positions[i] - positions[i - 1]).toBe(POSITION_SPACING);
    }
  });

  it('neighbouring positions are further apart than the car is wide', () => {
    expect(POSITION_SPACING).toBeGreaterThan(CAR_WIDTH);
  });

  it('all positions lie inside the world with background reserve on both sides', () => {
    const positions = trackLayout();
    expect(positions[0] - CAR_WIDTH).toBeGreaterThan(0);
    expect(positions[FINISH_POSITION] + CAR_WIDTH).toBeLessThan(WORLD_WIDTH);
  });

  it('returns a fresh array each time (callers cannot corrupt the layout)', () => {
    const a = trackLayout() as number[];
    a[0] = 999;
    expect(trackLayout()[0]).not.toBe(999);
  });

  it('positionX matches trackLayout and clamps', () => {
    const positions = trackLayout();
    positions.forEach((x, i) => expect(positionX(i)).toBe(x));
    expect(positionX(-1)).toBe(positions[0]);
    expect(positionX(9)).toBe(positions[6]);
    expect(positionX(Number.NaN)).toBe(positions[0]);
  });

  it('the car box keeps the Car SVG proportions and stands on the road', () => {
    expect(CAR_WIDTH / CAR_HEIGHT).toBeCloseTo(240 / 150);
    expect(CAR_TOP_Y).toBe(CAR_BOTTOM_Y - CAR_HEIGHT);
    expect(CAR_BOTTOM_Y).toBeGreaterThan(ROAD_TOP);
    expect(CAR_BOTTOM_Y).toBeLessThanOrEqual(ROAD_BOTTOM);
  });

  it('the bubble is big (≥ 0.7 × car width) and sits above the car', () => {
    expect(BUBBLE_SIZE).toBeGreaterThanOrEqual(0.7 * CAR_WIDTH);
    expect(BUBBLE_BOTTOM_Y).toBeLessThan(CAR_TOP_Y);
    expect(BUBBLE_TOP_Y).toBe(BUBBLE_BOTTOM_Y - BUBBLE_SIZE);
  });

  it('the band (bubble + car + road) contains raised flags and the finish banner', () => {
    expect(BAND_TOP).toBeLessThan(BUBBLE_TOP_Y);
    expect(BAND_BOTTOM).toBeGreaterThanOrEqual(ROAD_BOTTOM);
    expect(FLAG_BASE_Y - POLE_HEIGHT - POLE_KNOB_RADIUS * 2).toBeGreaterThanOrEqual(BAND_TOP);
    expect(FINISH_BANNER_TOP).toBeGreaterThanOrEqual(BAND_TOP);
    expect(PENNANT_WIDTH).toBeLessThan(POSITION_SPACING - CAR_WIDTH / 2);
  });

  it('the band is low enough for the landscape minimum (≤ 1.7 car widths)', () => {
    expect((BAND_BOTTOM - BAND_TOP) / CAR_WIDTH).toBeLessThanOrEqual(1.7);
  });

  it('the world has grass below the road and sky above the band', () => {
    expect(WORLD_HEIGHT).toBeGreaterThan(BAND_BOTTOM);
    expect(BAND_TOP).toBeGreaterThan(0);
  });
});
