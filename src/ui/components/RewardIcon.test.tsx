import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { REWARDS, getReward } from '../../core/rewards/rewards';
import { RewardIcon } from './RewardIcon';
import rewardCss from './RewardIcon.css?raw';

afterEach(() => {
  cleanup();
});

const reward = (id: string) => getReward(id)!;

describe('RewardIcon', () => {
  it('a stripe is a bar in the stripe color', () => {
    render(<RewardIcon reward={reward('stripe-blue')} />);
    const icon = screen.getByRole('img', { name: 'Nova traka' });
    expect(icon.getAttribute('data-reward-kind')).toBe('stripe');
    expect(screen.getByTestId('reward-stripe').getAttribute('fill')).toBe('#2979FF');
    expect(icon.textContent).toBe('');
  });

  it.each(['star', 'lightning', 'flame', 'heart', 'number'])(
    'the %s sticker is drawn in SVG',
    (sticker) => {
      const r = REWARDS.find((x) => x.kind === 'sticker' && x.value === sticker)!;
      const { container } = render(<RewardIcon reward={r} carNumber={12} />);
      const icon = screen.getByRole('img', { name: 'Nova nalepnica' });
      expect(icon.getAttribute('data-reward-kind')).toBe('sticker');
      expect(icon.querySelector(`[data-sticker-shape="${sticker}"]`)).toBeTruthy();
      expect(container.querySelectorAll('image, img, use')).toHaveLength(0);
      expect(icon.textContent).toBe(sticker === 'number' ? '12' : '');
    },
  );

  it('a horn is a button with a horn icon; a tap calls onHorn', () => {
    const onHorn = vi.fn();
    render(<RewardIcon reward={reward('horn-low')} onHorn={onHorn} />);
    const button = screen.getByRole('button', { name: 'Nova truba' });
    expect(button.getAttribute('data-reward-kind')).toBe('horn');
    expect(button.querySelector('svg')).toBeTruthy();
    expect(button.textContent).toBe('');
    fireEvent.click(button);
    expect(onHorn).toHaveBeenCalledTimes(1);
  });

  it('the horn button is a big touch target and the CSS uses no external resources', () => {
    expect(rewardCss).toMatch(/\.reward-icon--horn\s*\{[^}]*min-width:\s*var\(--touch-min\)/);
    expect(rewardCss).not.toMatch(/url\(/i);
  });
});
