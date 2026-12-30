// Icon of a reward (architecture §9.3, §10): a stripe is a colored bar, a sticker its SVG drawing, a
// horn a horn button that plays its sound when tapped. No text: the label is the aria-label.
import type { Reward } from '../../core/model';
import { strings } from '../strings';
import { HornIcon } from './icons';
import { StickerShape } from './stickers';
import './RewardIcon.css';

export interface RewardIconProps {
  reward: Reward;
  /** Racing number shown by the 'number' sticker. */
  carNumber?: number;
  /** Tap on a horn reward (plays its sound). */
  onHorn?: () => void;
}

export function RewardIcon({ reward, carNumber, onHorn }: RewardIconProps) {
  if (reward.kind === 'horn') {
    return (
      <button
        type="button"
        class="reward-icon reward-icon--horn"
        data-testid="reward-icon"
        data-reward-kind="horn"
        aria-label={strings.reward.horn}
        onClick={onHorn}
      >
        <HornIcon />
      </button>
    );
  }
  const stripe = reward.kind === 'stripe';
  return (
    <svg
      class="reward-icon"
      data-testid="reward-icon"
      data-reward-kind={reward.kind}
      viewBox="0 0 48 48"
      role="img"
      aria-label={stripe ? strings.reward.stripe : strings.reward.sticker}
    >
      {stripe ? (
        <rect
          data-testid="reward-stripe"
          x="4"
          y="17"
          width="40"
          height="14"
          rx="7"
          fill={reward.value}
          // Outline: a white stripe stays visible on the white card.
          stroke="#455A64"
          stroke-width="1.5"
        />
      ) : (
        <g transform="translate(24 24)">
          <StickerShape sticker={reward.value} number={carNumber} />
        </g>
      )}
    </svg>
  );
}
