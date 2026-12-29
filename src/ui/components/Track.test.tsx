import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { FLAG_COLORS, Track } from './Track';
import trackSource from './Track.tsx?raw';
import flagSource from './Flag.tsx?raw';
import trackCss from './Track.css?raw';
import { ROAD_TOP, WORLD_HEIGHT, WORLD_WIDTH, trackLayout } from './trackLayout';

afterEach(cleanup);

const flagIds = [1, 2, 3, 4, 5].map((n) => `flag-${n}`);

/** x of the flag pole from `transform="translate(x y)"`. */
function flagX(el: Element): number {
  const match = el.getAttribute('transform')?.match(/translate\(([\d.]+)/);
  return Number(match?.[1]);
}

describe('Track', () => {
  it('is one inline SVG whose viewBox is the whole world', () => {
    const { container } = render(<Track />);
    const svg = screen.getByTestId('track');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`);
    expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
    // Sized by CSS to the container width, not by fixed pixel attributes.
    expect(svg.hasAttribute('width')).toBe(false);
    expect(svg.hasAttribute('height')).toBe(false);
    expect(trackCss).toMatch(/\.track\s*\{[^}]*width:\s*100%/);
  });

  it('draws sky, hills, asphalt with a dashed center line and a checkered finish', () => {
    render(<Track />);
    expect(screen.getByTestId('track-sky')).toBeTruthy();
    expect(screen.getByTestId('track-hills')).toBeTruthy();
    expect(screen.getByTestId('track-road')).toBeTruthy();
    expect(screen.getByTestId('track-center-line').getAttribute('stroke-dasharray')).toBeTruthy();
    const finish = screen.getByTestId('finish-line');
    const fills = [...finish.querySelectorAll('rect')].map((r) => r.getAttribute('fill'));
    expect(fills.filter((f) => f === '#212121').length).toBeGreaterThanOrEqual(6);
    expect(fills.filter((f) => f === '#FFFFFF').length).toBeGreaterThanOrEqual(6);
  });

  it('draws the background over the whole world, far left of the start and right of the finish', () => {
    render(<Track />);
    const sky = screen.getByTestId('track-sky');
    expect([sky.getAttribute('x'), sky.getAttribute('y')]).toEqual(['0', '0']);
    expect(Number(sky.getAttribute('width'))).toBe(WORLD_WIDTH);
    expect(Number(sky.getAttribute('height'))).toBe(WORLD_HEIGHT);
    for (const id of ['track-road', 'track-grass']) {
      const el = screen.getByTestId(id);
      expect(el.getAttribute('x'), id).toBe('0');
      expect(Number(el.getAttribute('width')), id).toBe(WORLD_WIDTH);
    }
    const grass = screen.getByTestId('track-grass');
    expect(Number(grass.getAttribute('y')) + Number(grass.getAttribute('height'))).toBe(
      WORLD_HEIGHT,
    );
    expect(Number(grass.getAttribute('y'))).toBeLessThan(ROAD_TOP);
    const line = screen.getByTestId('track-center-line');
    expect([line.getAttribute('x1'), line.getAttribute('x2')]).toEqual(['0', String(WORLD_WIDTH)]);
    const positions = trackLayout();
    expect(positions[0]).toBeGreaterThan(300);
    expect(WORLD_WIDTH - positions[6]).toBeGreaterThan(600);
  });

  it('shows 5 lowered flags in 5 different colors at the layout positions', () => {
    render(<Track />);
    const positions = trackLayout();
    flagIds.forEach((id, i) => {
      const flag = screen.getByTestId(id);
      expect(flag.getAttribute('data-raised')).toBe('false');
      expect(flagX(flag)).toBe(positions[i + 1]);
    });
    const colors = flagIds.map((id) => screen.getByTestId(`${id}-pennant`).getAttribute('fill'));
    expect(colors).toEqual([...FLAG_COLORS]);
    expect(new Set(colors).size).toBe(5);
    expect(colors).not.toContain('#E53935'); // the car's red
  });

  it('places the finish at the last layout position', () => {
    render(<Track />);
    const finishX = trackLayout()[6];
    const rects = [...screen.getByTestId('finish-line').querySelectorAll('rect')];
    const xs = rects.map((r) => Number(r.getAttribute('x')));
    expect(Math.min(...xs)).toBeLessThan(finishX);
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(finishX);
  });

  it('raises the first `raisedFlags` flags', () => {
    render(<Track raisedFlags={2} />);
    expect(flagIds.map((id) => screen.getByTestId(id).getAttribute('data-raised'))).toEqual([
      'true',
      'true',
      'false',
      'false',
      'false',
    ]);
  });

  it('is decorative and has no text', () => {
    const { container } = render(<Track raisedFlags={5} />);
    const svg = screen.getByTestId('track');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('text')).toHaveLength(0);
    expect(container.textContent?.trim()).toBe('');
  });

  it('loads no external resources (no <image>, no href, no url())', () => {
    const { container } = render(<Track raisedFlags={3} />);
    expect(container.querySelectorAll('image, use, foreignObject, img')).toHaveLength(0);
    for (const el of Array.from(container.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name, `<${el.tagName}> has ${attr.name}`).not.toMatch(/(^|:)href$/i);
        expect(attr.value, `<${el.tagName} ${attr.name}>`).not.toMatch(/url\(/i);
      }
    }
    for (const source of [trackSource, flagSource, trackCss]) {
      expect(source).not.toMatch(/url\(/i);
      expect(source).not.toMatch(/<image\b|xlink:href|\bhref=/i);
      expect(source).not.toMatch(/@import/i);
    }
  });

  it('turns off the flag animation for prefers-reduced-motion', () => {
    expect(trackCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.flag__cloth[\s\S]*transition:\s*none/,
    );
  });
});
