// Word bubble above the car (PRD §3.2, architecture §10, ADR-0013): a big speech bubble with the
// word's picture — an emoji or the parent's photo — filling most of it, and never the word's text
// (the child cannot read). Tapping it repeats the word (BUBBLE_TAP). It fills the RaceStage bubble
// slot, so it is at least 0.7 × the car width and moves with the camera.
import type { WordImage as WordImageValue } from '../../core/model';
import { WordImage } from './WordImage';
import './Bubble.css';

export interface BubbleProps {
  /** The word's picture. */
  image: WordImageValue;
  /** Accessible label (the word's text is not shown). */
  label: string;
  onTap: () => void;
}

/** Cloud outline in a 180×180 box: rounded body with a short tail pointing down to the car. */
const SHAPE =
  'M34 4 H146 Q176 4 176 34 V124 Q176 154 146 154 H108 L90 176 L72 154 H34 Q4 154 4 124 V34 Q4 4 34 4 Z';

export function Bubble({ image, label, onTap }: BubbleProps) {
  return (
    <button
      type="button"
      class="bubble"
      data-testid="bubble"
      data-image-kind={image.kind}
      aria-label={label}
      onClick={onTap}
    >
      <svg
        class="bubble__shape"
        viewBox="0 0 180 180"
        aria-hidden="true"
        focusable="false"
        preserveAspectRatio="none"
      >
        <path d={SHAPE} fill="#FFFFFF" stroke="#37474F" stroke-width="5" stroke-linejoin="round" />
      </svg>
      <WordImage
        image={image}
        testId="bubble-image"
        emojiClass="bubble__emoji"
        photoClass="bubble__photo"
      />
    </button>
  );
}
