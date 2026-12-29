import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { Flag, LOWERED_OFFSET } from './Flag';

afterEach(cleanup);

function renderFlag(raised: boolean) {
  render(
    <svg>
      <Flag index={3} x={480} y={298} color="#2196F3" raised={raised} />
    </svg>,
  );
  return screen.getByTestId('flag-3');
}

describe('Flag', () => {
  it('is lowered: data-raised="false" and the pennant sits low on the pole', () => {
    const flag = renderFlag(false);
    expect(flag.getAttribute('data-raised')).toBe('false');
    const cloth = screen.getByTestId('flag-3-cloth');
    expect(cloth.classList.contains('flag__cloth--raised')).toBe(false);
    expect(cloth.getAttribute('style')).toContain(`translateY(${LOWERED_OFFSET}px)`);
  });

  it('is raised: data-raised="true" and the pennant is at the top', () => {
    const flag = renderFlag(true);
    expect(flag.getAttribute('data-raised')).toBe('true');
    const cloth = screen.getByTestId('flag-3-cloth');
    expect(cloth.classList.contains('flag__cloth--raised')).toBe(true);
    expect(cloth.getAttribute('style')).toContain('translateY(0px)');
  });

  it('stands at its x position in its color', () => {
    const flag = renderFlag(false);
    expect(flag.getAttribute('transform')).toBe('translate(480 298)');
    expect(screen.getByTestId('flag-3-pennant').getAttribute('fill')).toBe('#2196F3');
  });

  it('has no text', () => {
    const flag = renderFlag(true);
    expect(flag.querySelectorAll('text')).toHaveLength(0);
    expect(flag.textContent?.trim()).toBe('');
  });
});
