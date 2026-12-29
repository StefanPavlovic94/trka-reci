import { describe, expect, it } from 'vitest';
import {
  CAR_SCREEN_FRACTION,
  CAR_SCREEN_X,
  camera,
  isPortrait,
  worldTransform,
  type CameraView,
  type ViewSize,
} from './camera';
import {
  BAND_BOTTOM,
  BAND_TOP,
  BUBBLE_SIZE,
  BUBBLE_TOP_Y,
  CAR_BOTTOM_Y,
  CAR_TOP_Y,
  CAR_WIDTH,
  FINISH_POSITION,
  FLAG_COUNT,
  PENNANT_WIDTH,
  POLE_KNOB_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  trackLayout,
} from './trackLayout';

const POSITIONS = [0, 1, 2, 3, 4, 5, 6] as const;

/**
 * Supported viewports (ADR-0013: portrait 360×740…430×932 and 768×1024, landscape the same turned):
 * common phone sizes inside that range (aspect ratio up to 20:9) plus the e2e sizes.
 */
const PORTRAIT: ViewSize[] = [
  { width: 360, height: 740 },
  { width: 360, height: 800 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 393, height: 873 },
  { width: 412, height: 915 },
  { width: 430, height: 932 },
  { width: 384, height: 854 },
  { width: 400, height: 889 },
  { width: 768, height: 1024 },
];
const LANDSCAPE: ViewSize[] = PORTRAIT.map(({ width, height }) => ({
  width: height,
  height: width,
}));

/** Screen rectangle of a world box under `cam`. */
function toScreen(cam: CameraView, left: number, top: number, right: number, bottom: number) {
  return {
    left: cam.x + cam.scale * left,
    right: cam.x + cam.scale * right,
    top: cam.y + cam.scale * top,
    bottom: cam.y + cam.scale * bottom,
  };
}

function carBox(cam: CameraView, position: number) {
  const x = trackLayout()[position];
  return toScreen(cam, x - CAR_WIDTH / 2, CAR_TOP_Y, x + CAR_WIDTH / 2, CAR_BOTTOM_Y);
}

function inside(box: ReturnType<typeof toScreen>, size: ViewSize, tolerance = 0.5) {
  return (
    box.left >= -tolerance &&
    box.top >= -tolerance &&
    box.right <= size.width + tolerance &&
    box.bottom <= size.height + tolerance
  );
}

/** Screen box of the whole flag at world x (pole knob to base, pennant to the right). */
function flagBox(cam: CameraView, x: number) {
  return toScreen(cam, x - POLE_KNOB_RADIUS, BAND_TOP, x + PENNANT_WIDTH, BAND_BOTTOM);
}

describe('camera', () => {
  it('portrait means height ≥ width', () => {
    expect(isPortrait({ width: 412, height: 915 })).toBe(true);
    expect(isPortrait({ width: 500, height: 500 })).toBe(true);
    expect(isPortrait({ width: 915, height: 412 })).toBe(false);
  });

  it('exposes the fractions from ADR-0013', () => {
    expect(CAR_SCREEN_FRACTION.portrait).toEqual({ target: 0.45, min: 0.4 });
    expect(CAR_SCREEN_FRACTION.landscape).toEqual({ target: 0.28, min: 0.25 });
    expect(CAR_SCREEN_X).toBeCloseTo(0.35);
  });

  it.each([
    [412, 915, 0.4],
    [360, 740, 0.4],
    [915, 412, 0.25],
    [740, 360, 0.25],
  ])('%i×%i: the car is at least %f of the window width wide', (width, height, min) => {
    for (const position of POSITIONS) {
      const cam = camera({ width, height }, position);
      expect(cam.scale * CAR_WIDTH).toBeGreaterThanOrEqual(min * width);
    }
  });

  it('keeps the minimum car width on all supported viewports', () => {
    for (const size of PORTRAIT) {
      expect(
        camera(size, 0).scale * CAR_WIDTH,
        `${size.width}×${size.height}`,
      ).toBeGreaterThanOrEqual(CAR_SCREEN_FRACTION.portrait.min * size.width);
    }
    for (const size of LANDSCAPE) {
      expect(
        camera(size, 0).scale * CAR_WIDTH,
        `${size.width}×${size.height}`,
      ).toBeGreaterThanOrEqual(CAR_SCREEN_FRACTION.landscape.min * size.width);
    }
  });

  it('aims at the target fraction when the band fits (portrait phone)', () => {
    const cam = camera({ width: 412, height: 915 }, 0);
    expect(cam.scale * CAR_WIDTH).toBeCloseTo(0.45 * 412);
  });

  it('shrinks the scale only when bubble + car + road do not fit the height', () => {
    // 915×412: the target (0.28·915 px) would not leave room for the band → limited by the height.
    const flat = camera({ width: 915, height: 412 }, 0);
    expect(flat.scale * CAR_WIDTH).toBeLessThan(0.28 * 915);
    expect(flat.y + flat.scale * BAND_TOP).toBeCloseTo(0);
    // 1024×768: plenty of height → target fraction.
    const tablet = camera({ width: 1024, height: 768 }, 0);
    expect(tablet.scale * CAR_WIDTH).toBeCloseTo(0.28 * 1024);
  });

  it('centers the car on CAR_SCREEN_X·width (±1 px) and keeps it whole inside the window', () => {
    for (const size of [...PORTRAIT, ...LANDSCAPE]) {
      for (const position of POSITIONS) {
        const cam = camera(size, position);
        const car = carBox(cam, position);
        const label = `${size.width}×${size.height} @${position}`;
        expect(
          Math.abs((car.left + car.right) / 2 - CAR_SCREEN_X * size.width),
          label,
        ).toBeLessThanOrEqual(1);
        expect(inside(car, size), label).toBe(true);
      }
    }
  });

  it('keeps the bubble above the car whole inside the window', () => {
    for (const size of [...PORTRAIT, ...LANDSCAPE]) {
      for (const position of POSITIONS) {
        const cam = camera(size, position);
        const x = trackLayout()[position];
        const bubble = toScreen(
          cam,
          x - BUBBLE_SIZE / 2,
          BUBBLE_TOP_Y,
          x + BUBBLE_SIZE / 2,
          CAR_TOP_Y,
        );
        expect(inside(bubble, size), `${size.width}×${size.height} @${position}`).toBe(true);
      }
    }
  });

  it('shows the next position (flag or finish) ahead of the car', () => {
    const positions = trackLayout();
    for (const size of [...PORTRAIT, ...LANDSCAPE]) {
      for (let position = 0; position < FINISH_POSITION; position++) {
        const cam = camera(size, position);
        const label = `${size.width}×${size.height} @${position}`;
        expect(inside(flagBox(cam, positions[position + 1]), size), label).toBe(true);
      }
    }
  });

  it('412×915: never shows all 5 flags at once (a camera, not the whole track)', () => {
    const size = { width: 412, height: 915 };
    const flagXs = trackLayout().slice(1, FLAG_COUNT + 1);
    for (const position of POSITIONS) {
      const cam = camera(size, position);
      const visible = flagXs.filter((x) => inside(flagBox(cam, x), size));
      expect(visible.length, `@${position}`).toBeLessThan(FLAG_COUNT);
    }
  });

  it('portrait leaves grass below the road (room for the thumb button)', () => {
    for (const size of PORTRAIT) {
      const cam = camera(size, 0);
      const roadBottom = cam.y + cam.scale * BAND_BOTTOM;
      expect(size.height - roadBottom).toBeGreaterThanOrEqual(0.2 * size.height - 0.5);
    }
  });

  it('the world always covers the whole window (no empty parts)', () => {
    for (const size of [...PORTRAIT, ...LANDSCAPE]) {
      for (const position of POSITIONS) {
        const world = toScreen(camera(size, position), 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
        const label = `${size.width}×${size.height} @${position}`;
        expect(world.left, label).toBeLessThanOrEqual(0);
        expect(world.top, label).toBeLessThanOrEqual(0);
        expect(world.right, label).toBeGreaterThanOrEqual(size.width);
        expect(world.bottom, label).toBeGreaterThanOrEqual(size.height);
      }
    }
  });

  it('only the horizontal shift depends on the position', () => {
    const size = { width: 412, height: 915 };
    const a = camera(size, 0);
    const b = camera(size, 3);
    expect(b.scale).toBe(a.scale);
    expect(b.y).toBe(a.y);
    expect(a.x - b.x).toBeCloseTo(a.scale * (trackLayout()[3] - trackLayout()[0]));
  });

  it('clamps out-of-range positions and survives an empty window', () => {
    const size = { width: 412, height: 915 };
    expect(camera(size, -3)).toEqual(camera(size, 0));
    expect(camera(size, 42)).toEqual(camera(size, 6));
    expect(camera(size, Number.NaN)).toEqual(camera(size, 0));
    const empty = camera({ width: 0, height: 0 }, 2);
    expect(empty).toEqual({ scale: 0, x: 0, y: 0 });
  });

  it('formats the world transform', () => {
    expect(worldTransform({ scale: 0.5, x: -10, y: 20.25 })).toBe(
      'translate(-10px, 20.25px) scale(0.5)',
    );
  });
});
