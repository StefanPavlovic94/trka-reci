import { describe, expect, it } from 'vitest';
import {
  FINISH_POSITION,
  FLAG_COUNT,
  TRACK_HEIGHT,
  TRACK_WIDTH,
  toPercentX,
  toPercentY,
  trackLayout,
} from './trackLayout';

describe('trackLayout', () => {
  it('returns 7 x-positions: start, 5 flags, finish', () => {
    const positions = trackLayout();
    expect(positions).toHaveLength(7);
    expect(positions).toHaveLength(FLAG_COUNT + 2);
    expect(FINISH_POSITION).toBe(6);
  });

  it('positions are strictly increasing', () => {
    const positions = trackLayout();
    for (let i = 1; i < positions.length; i++) {
      expect(positions[i]).toBeGreaterThan(positions[i - 1]);
    }
  });

  it('matches architecture §10: start 60, flags 200..760, finish 900', () => {
    expect(trackLayout()).toEqual([60, 200, 340, 480, 620, 760, 900]);
  });

  it('all positions lie inside the 1000×400 viewBox', () => {
    expect(TRACK_WIDTH).toBe(1000);
    expect(TRACK_HEIGHT).toBe(400);
    for (const x of trackLayout()) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(TRACK_WIDTH);
    }
  });

  it('returns a fresh array each time (callers cannot corrupt the layout)', () => {
    const a = trackLayout() as number[];
    a[0] = 999;
    expect(trackLayout()[0]).toBe(60);
  });

  it('converts viewBox units to percentages', () => {
    expect(toPercentX(60)).toBeCloseTo(6);
    expect(toPercentX(1000)).toBe(100);
    expect(toPercentY(100)).toBe(25);
  });
});
