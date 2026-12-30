import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/preact';
import { TIMING } from '../../core/race/raceMachine';
import { camera, worldTransform } from './camera';
import { DRIVE_EASING, RaceStage, driveTransition, type RaceStageProps } from './RaceStage';
import stageCss from './RaceStage.css?raw';
import { BUBBLE_SIZE, CAR_WIDTH, WORLD_HEIGHT, WORLD_WIDTH, trackLayout } from './trackLayout';

/** ResizeObserver stand-in: reports the size set by `FakeResizeObserver.size` on observe and on `resize`. */
class FakeResizeObserver {
  static size = { width: 412, height: 915 };
  static instances: FakeResizeObserver[] = [];
  private readonly callback: ResizeObserverCallback;
  private target: Element | null = null;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element) {
    this.target = target;
    this.emit();
  }

  unobserve() {
    this.target = null;
  }

  disconnect() {
    this.target = null;
  }

  emit() {
    if (!this.target) return;
    const { width, height } = FakeResizeObserver.size;
    const entry = { target: this.target, contentRect: { width, height } } as ResizeObserverEntry;
    this.callback([entry], this as unknown as ResizeObserver);
  }

  static resize(width: number, height: number) {
    FakeResizeObserver.size = { width, height };
    for (const o of FakeResizeObserver.instances) o.emit();
  }
}

beforeEach(() => {
  FakeResizeObserver.size = { width: 412, height: 915 };
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base: RaceStageProps = {
  position: 0,
  raisedFlags: 0,
  carState: 'idle',
  carNumber: 7,
  carName: 'Kiki',
};

/** [x, y] of `translate(xpx, ypx)` in an inline transform. */
function translateOf(el: HTMLElement): [number, number] {
  const match = el.style.transform.match(/translate\(\s*(-?[\d.e+-]+)px,\s*(-?[\d.e+-]+)px\)/);
  expect(match, el.style.transform).toBeTruthy();
  return [Number(match![1]), Number(match![2])];
}

/** Camera values parsed from the world transform. */
function worldCamera(el: HTMLElement) {
  const [x, y] = translateOf(el);
  const scale = Number(el.style.transform.match(/scale\(([\d.e+-]+)\)/)?.[1]);
  return { x, y, scale };
}

function expectCamera(el: HTMLElement, expected: ReturnType<typeof camera>) {
  const actual = worldCamera(el);
  expect(actual.scale).toBeCloseTo(expected.scale, 6);
  expect(actual.x).toBeCloseTo(expected.x, 4);
  expect(actual.y).toBeCloseTo(expected.y, 4);
}

describe('RaceStage', () => {
  it('position 3: race-car has data-position="3" and race-world the camera transform', () => {
    render(<RaceStage {...base} position={3} raisedFlags={3} />);
    const viewport = screen.getByTestId('race-viewport');
    const world = screen.getByTestId('race-world');
    const car = screen.getByTestId('race-car');
    expect(viewport.contains(world)).toBe(true);
    expect(world.contains(car)).toBe(true);
    expect(car.getAttribute('data-position')).toBe('3');
    const expected = camera({ width: 412, height: 915 }, 3);
    expectCamera(world, expected);
    expect(world.style.transform.replace(/\s/g, '')).toBe(
      worldTransform(expected).replace(/\s/g, ''),
    );
  });

  it('lays out the world 1 unit = 1 px with the track and puts the car at its position', () => {
    render(<RaceStage {...base} position={3} raisedFlags={3} />);
    const world = screen.getByTestId('race-world');
    expect(world.style.width).toBe(`${WORLD_WIDTH}px`);
    expect(world.style.height).toBe(`${WORLD_HEIGHT}px`);
    expect(world.contains(screen.getByTestId('track'))).toBe(true);
    const car = screen.getByTestId('race-car');
    const [carLeft] = translateOf(car);
    expect(carLeft + CAR_WIDTH / 2).toBe(trackLayout()[3]);
    expect(car.style.width).toBe(`${CAR_WIDTH}px`);
    expect(car.contains(screen.getByTestId('car'))).toBe(true);
  });

  it('passes the car state, number, name and raised flags through', () => {
    render(
      <RaceStage {...base} carState="listening" carNumber={12} carName="Bobi" raisedFlags={2} />,
    );
    const car = screen.getByTestId('car');
    expect(car.getAttribute('data-state')).toBe('listening');
    expect(car.getAttribute('aria-label')).toBe('Bobi');
    expect(screen.getByTestId('car-number').textContent).toBe('12');
    expect(screen.getByTestId('flag-2').getAttribute('data-raised')).toBe('true');
    expect(screen.getByTestId('flag-3').getAttribute('data-raised')).toBe('false');
  });

  it('the car wears the given stripe and sticker; none by default', () => {
    const { rerender } = render(<RaceStage {...base} />);
    expect(screen.queryByTestId('car-stripe')).toBeNull();
    expect(screen.getByTestId('car').hasAttribute('data-sticker')).toBe(false);
    rerender(<RaceStage {...base} carStripeColor="#2979FF" carSticker="star" />);
    expect(screen.getByTestId('car-stripe').getAttribute('fill')).toBe('#2979FF');
    expect(screen.getByTestId('car').getAttribute('data-sticker')).toBe('star');
  });

  it('passes carSteadyLights to the car (steady headlights while listening)', () => {
    render(<RaceStage {...base} carState="listening" carSteadyLights />);
    for (const light of screen.getAllByTestId('car-headlight')) {
      expect(light.classList.contains('car__headlight--steady')).toBe(true);
    }
  });

  it('renders the passed bubble above the car inside race-world', () => {
    render(
      <RaceStage
        {...base}
        position={3}
        bubble={
          <span data-testid="test-bubble" aria-label="oblačić">
            🐶
          </span>
        }
      />,
    );
    const world = screen.getByTestId('race-world');
    const slot = screen.getByTestId('race-bubble');
    expect(world.contains(slot)).toBe(true);
    expect(slot.contains(screen.getByTestId('test-bubble'))).toBe(true);
    const [slotX, slotY] = translateOf(slot);
    const [carX, carY] = translateOf(screen.getByTestId('race-car'));
    expect(slotY + BUBBLE_SIZE).toBeLessThanOrEqual(carY); // above the car
    expect(slotX + BUBBLE_SIZE / 2).toBe(carX + CAR_WIDTH / 2); // centered over it
    expect(BUBBLE_SIZE).toBeGreaterThanOrEqual(0.7 * CAR_WIDTH);
  });

  it('has no bubble slot without a bubble', () => {
    render(<RaceStage {...base} />);
    expect(screen.queryByTestId('race-bubble')).toBeNull();
  });

  it('moves the car, the bubble and the world with the same transition (driveMs)', async () => {
    const { rerender } = render(<RaceStage {...base} driveMs={75} bubble={<span>🐶</span>} />);
    const world = screen.getByTestId('race-world');
    // The first camera is applied without a transition, then transitions turn on.
    await waitFor(() => expect(world.style.transition).toContain('75ms'));
    rerender(<RaceStage {...base} position={1} driveMs={75} bubble={<span>🐶</span>} />);
    for (const id of ['race-world', 'race-car', 'race-bubble']) {
      expect(screen.getByTestId(id).style.transition, id).toMatch(/transform 75ms ease-in-out/);
    }
    expect(screen.getByTestId('race-car').getAttribute('data-position')).toBe('1');
    expectCamera(world, camera({ width: 412, height: 915 }, 1));
  });

  it('uses TIMING.driveMs by default', () => {
    render(<RaceStage {...base} />);
    expect(screen.getByTestId('race-car').style.transition).toContain(`${TIMING.driveMs}ms`);
  });

  it('drives with a gentle ease-in-out transform transition shared by car, bubble and camera (T-038)', async () => {
    expect(DRIVE_EASING).toBe('ease-in-out');
    expect(driveTransition(1500)).toBe('transform 1500ms ease-in-out');
    expect(driveTransition(-5)).toBe('transform 0ms ease-in-out');

    const { rerender } = render(<RaceStage {...base} bubble={<span>🐶</span>} />);
    const world = screen.getByTestId('race-world');
    await waitFor(() => expect(world.style.transition).not.toBe('none'));
    rerender(<RaceStage {...base} position={3} bubble={<span>🐶</span>} />);
    const transitions = ['race-world', 'race-car', 'race-bubble'].map((id) => {
      const el = screen.getByTestId(id);
      // Moved only by transform: no top/left offsets in the inline style.
      expect(el.style.left, id).toBe('');
      expect(el.style.top, id).toBe('');
      expect(el.style.transform, id).not.toBe('');
      return el.style.transition;
    });
    expect(new Set(transitions)).toEqual(new Set([driveTransition(TIMING.driveMs)]));
  });

  it('a window resize only recomputes the camera (no transition, car untouched)', async () => {
    render(<RaceStage {...base} position={2} />);
    const world = screen.getByTestId('race-world');
    await waitFor(() => expect(world.style.transition).not.toBe('none'));
    const carBefore = screen.getByTestId('race-car').style.transform;

    act(() => FakeResizeObserver.resize(915, 412));
    expectCamera(world, camera({ width: 915, height: 412 }, 2));
    expect(world.style.transition).toBe('none');
    expect(screen.getByTestId('race-car').style.transform).toBe(carBefore);
    expect(screen.getByTestId('race-car').getAttribute('data-position')).toBe('2');
    await waitFor(() => expect(world.style.transition).not.toBe('none'));
  });

  it('falls back to window resize events without ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(<RaceStage {...base} />);
    const viewport = screen.getByTestId('race-viewport');
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 800 });
    Object.defineProperty(viewport, 'clientHeight', { configurable: true, value: 400 });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expectCamera(screen.getByTestId('race-world'), camera({ width: 800, height: 400 }, 0));
  });

  it('the viewport clips the world; the world transforms from its top-left corner', () => {
    expect(stageCss).toMatch(/\.race-stage\s*\{[^}]*overflow:\s*hidden/);
    expect(stageCss).toMatch(/\.race-stage\s*\{[^}]*overflow:\s*clip/);
    expect(stageCss).toMatch(/\.race-stage\s*\{[^}]*inset:\s*0/);
    expect(stageCss).toMatch(/\.race-stage__world\s*\{[^}]*transform-origin:\s*0 0/);
    expect(stageCss).not.toMatch(/url\(/i);
  });

  it('turns off the drive transition for prefers-reduced-motion', () => {
    expect(stageCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.race-stage__world[\s\S]*transition:\s*none/,
    );
  });

  it('has no visible text except the car number', () => {
    render(<RaceStage {...base} />);
    const text = (screen.getByTestId('race-viewport').textContent ?? '').replace(/\s/g, '');
    expect(text).toBe('7');
  });
});
