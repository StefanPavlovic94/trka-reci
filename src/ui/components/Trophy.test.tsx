import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { Trophy } from './Trophy';
import trophyCss from './Trophy.css?raw';

afterEach(() => {
  cleanup();
});

describe('Trophy', () => {
  it('is a decorative inline SVG without text or external resources', () => {
    const { container } = render(<Trophy />);
    const trophy = screen.getByTestId('trophy');
    expect(trophy.tagName.toLowerCase()).toBe('svg');
    expect(trophy.getAttribute('aria-hidden')).toBe('true');
    expect(trophy.getAttribute('viewBox')).toBe('0 0 200 220');
    expect(trophy.textContent).toBe('');
    expect(container.querySelectorAll('image, img, use')).toHaveLength(0);
    expect(trophyCss).not.toMatch(/url\(/i);
  });

  it('pops in and respects reduced motion', () => {
    expect(trophyCss).toMatch(/\.trophy\s*\{[^}]*animation:\s*trophy-pop/);
    expect(trophyCss).toMatch(/prefers-reduced-motion:\s*reduce/);
  });
});
