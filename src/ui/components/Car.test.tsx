import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { Car, type CarState } from './Car';
import carSource from './Car.tsx?raw';
import carCss from './Car.css?raw';

afterEach(cleanup);

const states: CarState[] = ['idle', 'talking', 'listening', 'driving'];

function renderCar(props: Partial<Parameters<typeof Car>[0]> = {}) {
  render(<Car state="idle" name="Kiki" {...props} />);
  return screen.getByTestId('car');
}

describe('Car', () => {
  it.each(states)(
    'renders exactly one <svg> with data-testid="car" and data-state="%s"',
    (state) => {
      const { container } = render(<Car state={state} name="Kiki" />);
      const svgs = container.querySelectorAll('svg');
      expect(svgs).toHaveLength(1);
      const car = screen.getByTestId('car');
      expect(car).toBe(svgs[0]);
      expect(car.tagName.toLowerCase()).toBe('svg');
      expect(car.getAttribute('data-state')).toBe(state);
    },
  );

  it('shows number 7 on the side by default', () => {
    renderCar();
    expect(screen.getByTestId('car-number').textContent).toBe('7');
  });

  it('shows the number given in the prop', () => {
    renderCar({ number: 42 });
    expect(screen.getByTestId('car-number').textContent).toBe('42');
  });

  it('shows 0 when number is 0 (not the default)', () => {
    renderCar({ number: 0 });
    expect(screen.getByTestId('car-number').textContent).toBe('0');
  });

  it('pulses the headlights only while listening', () => {
    for (const state of states) {
      cleanup();
      renderCar({ state });
      const lights = screen.getAllByTestId('car-headlight');
      expect(lights.length).toBeGreaterThanOrEqual(2);
      for (const light of lights) {
        expect(light.classList.contains('car__headlight')).toBe(true);
        expect(light.classList.contains('car__headlight--pulse')).toBe(state === 'listening');
      }
    }
  });

  it('steadyLights: while listening the headlights shine without pulsing; other states ignore it', () => {
    for (const state of states) {
      cleanup();
      renderCar({ state, steadyLights: true });
      for (const light of screen.getAllByTestId('car-headlight')) {
        expect(light.classList.contains('car__headlight--pulse')).toBe(false);
        expect(light.classList.contains('car__headlight--steady')).toBe(state === 'listening');
      }
    }
    // Lit like the pulse, but without the animation.
    expect(carCss).toMatch(/\.car__headlight--steady \.car__headlight-glow/);
    expect(carCss).not.toMatch(/\.car__headlight--steady\s*\{[^}]*animation/);
  });

  it('spins the wheels only while driving', () => {
    for (const state of states) {
      cleanup();
      renderCar({ state });
      const wheels = screen.getAllByTestId('car-wheel');
      expect(wheels).toHaveLength(2);
      for (const wheel of wheels) {
        expect(wheel.classList.contains('car__wheel')).toBe(true);
        expect(wheel.classList.contains('car__wheel--spin')).toBe(state === 'driving');
      }
    }
  });

  it('sways the body only while talking', () => {
    for (const state of states) {
      cleanup();
      renderCar({ state });
      const body = screen.getByTestId('car-body');
      expect(body.classList.contains('car__body')).toBe(true);
      expect(body.classList.contains('car__body--sway')).toBe(state === 'talking');
    }
  });

  it('draws a red rounded body (#E53935)', () => {
    renderCar();
    expect(screen.getByTestId('car-shell').getAttribute('fill')).toBe('#E53935');
  });

  it('draws two eyes in the windshield that blink', () => {
    renderCar();
    const eyes = screen.getByTestId('car-eyes');
    expect(eyes.classList.contains('car__eyes')).toBe(true);
    expect(eyes.querySelectorAll('[data-eye]')).toHaveLength(2);
    expect(screen.getByTestId('car-windshield')).toBeTruthy();
    expect(screen.getByTestId('car-smile')).toBeTruthy();
  });

  it('draws the stripe in the given color', () => {
    renderCar({ stripeColor: '#FFD600' });
    const stripe = screen.getByTestId('car-stripe');
    expect(stripe.getAttribute('fill')).toBe('#FFD600');
  });

  it('does not draw a stripe without stripeColor', () => {
    renderCar();
    expect(screen.queryByTestId('car-stripe')).toBeNull();
  });

  const stickers = ['star', 'lightning', 'flame', 'heart', 'number'] as const;

  it.each(stickers)('draws the %s sticker as an SVG group with data-sticker', (sticker) => {
    const car = renderCar({ sticker });
    const drawn = screen.getByTestId('car-sticker');
    expect(drawn.tagName.toLowerCase()).toBe('g');
    expect(drawn.getAttribute('data-sticker')).toBe(sticker);
    expect(car.getAttribute('data-sticker')).toBe(sticker);
    // The matching drawing, made of SVG shapes inside the car's own <svg>.
    expect(drawn.querySelector(`[data-sticker-shape="${sticker}"]`)).not.toBeNull();
    expect(drawn.querySelectorAll('path, polygon, circle').length).toBeGreaterThan(0);
    expect(car.contains(drawn)).toBe(true);
    expect(car.querySelectorAll('svg')).toHaveLength(0);
    // No external resources.
    expect(car.querySelectorAll('image, use, foreignObject, img')).toHaveLength(0);
    for (const el of Array.from(drawn.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name).not.toMatch(/(^|:)href$/i);
        expect(attr.value).not.toMatch(/url\(/i);
      }
    }
  });

  it('draws different shapes for different stickers', () => {
    const shapes = stickers.map((sticker) => {
      cleanup();
      renderCar({ sticker });
      return screen.getByTestId('car-sticker').innerHTML;
    });
    expect(new Set(shapes).size).toBe(stickers.length);
  });

  it('the number sticker shows the car number in a circle', () => {
    renderCar({ sticker: 'number', number: 42 });
    const drawn = screen.getByTestId('car-sticker');
    expect(drawn.querySelector('circle')).not.toBeNull();
    expect(drawn.querySelector('text')?.textContent).toBe('42');
  });

  it('draws the sticker on the body, after (above) the stripe', () => {
    const car = renderCar({ sticker: 'star', stripeColor: '#FFFFFF' });
    const body = screen.getByTestId('car-body');
    const drawn = screen.getByTestId('car-sticker');
    expect(body.contains(drawn)).toBe(true);
    const all = Array.from(car.querySelectorAll('*'));
    expect(all.indexOf(drawn)).toBeGreaterThan(all.indexOf(screen.getByTestId('car-stripe')));
  });

  it.each([undefined, null, '', 'bogus'])(
    'draws no sticker and no empty frame for sticker=%s',
    (sticker) => {
      const car = renderCar({ sticker, stripeColor: '#FFD600' });
      expect(screen.queryByTestId('car-sticker')).toBeNull();
      expect(screen.queryByTestId('car-sticker-slot')).toBeNull();
      expect(car.querySelector('[data-sticker]')).toBeNull();
      expect(car.querySelector('[data-sticker-shape]')).toBeNull();
      // The stripe is still drawn in its color.
      expect(screen.getByTestId('car-stripe').getAttribute('fill')).toBe('#FFD600');
    },
  );

  it('without a stripe and a sticker, draws neither', () => {
    const car = renderCar();
    expect(screen.queryByTestId('car-stripe')).toBeNull();
    expect(screen.queryByTestId('car-sticker')).toBeNull();
    expect(car.hasAttribute('data-sticker')).toBe(false);
  });

  it('is an image with the car name as its accessible label', () => {
    const car = renderCar({ name: 'Munja' });
    expect(car.getAttribute('role')).toBe('img');
    expect(car.getAttribute('aria-label')).toBe('Munja');
    expect(screen.getByRole('img', { name: 'Munja' })).toBe(car);
  });

  it('reads the real component sources (guards the source-level checks below)', () => {
    expect(carCss).toMatch(/\.car__wheel--spin/);
    expect(carSource).toMatch(/export function Car/);
  });

  it('loads no external resources (no <image>, no href, no url() to files)', () => {
    for (const state of states) {
      cleanup();
      const { container } = render(
        <Car state={state} name="Kiki" number={9} stripeColor="#2979FF" sticker="heart" />,
      );
      expect(container.querySelectorAll('image, use, foreignObject, img')).toHaveLength(0);
      for (const el of Array.from(container.querySelectorAll('*'))) {
        for (const attr of Array.from(el.attributes)) {
          expect(attr.name, `<${el.tagName}> has ${attr.name}`).not.toMatch(/(^|:)href$/i);
          expect(attr.value, `<${el.tagName} ${attr.name}>`).not.toMatch(/url\(/i);
        }
      }
    }
    // Source-level guard: neither the stylesheet nor the component refer to files via url()/href.
    for (const source of [carCss, carSource]) {
      expect(source).not.toMatch(/url\(\s*['"]?(?!#)/i);
      expect(source).not.toMatch(/<image\b|xlink:href|\bhref=/i);
      expect(source).not.toMatch(/@import/i);
    }
  });

  it('turns off sway and wheel rotation for prefers-reduced-motion', () => {
    const reduced = carCss.match(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*)\}\s*$/,
    );
    expect(reduced, 'Car.css ends with a prefers-reduced-motion block').not.toBeNull();
    const block = reduced?.[1] ?? '';
    expect(block).toMatch(/\.car__body--sway/);
    expect(block).toMatch(/\.car__wheel--spin/);
    expect(block).toMatch(/animation:\s*none/);
  });

  it('keeps the headlight pulse at or below 1 Hz', () => {
    const rule = carCss.match(/\.car__headlight--pulse\s*\{[^}]*animation:\s*([^;]+);/);
    expect(rule).not.toBeNull();
    const duration = rule?.[1].match(/(\d+(?:\.\d+)?)(ms|s)\b/);
    expect(duration).not.toBeNull();
    const seconds = duration?.[2] === 'ms' ? Number(duration[1]) / 1000 : Number(duration?.[1]);
    expect(seconds).toBeGreaterThanOrEqual(1);
  });

  it('blinks roughly every 4 seconds', () => {
    const rule = carCss.match(/\.car__eyes\s*\{[^}]*animation:\s*([^;]+);/);
    expect(rule?.[1]).toMatch(/\b4s\b/);
  });
});
