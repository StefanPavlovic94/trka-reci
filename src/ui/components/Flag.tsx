// A track flag (architecture §10): a pole with a colored pennant that is lowered until the car
// reaches it and then raised to the top. Drawn in SVG; must be rendered inside the Track <svg>.
// Sizes are world units (trackLayout.ts).
import {
  PENNANT_HEIGHT as CLOTH_HEIGHT,
  PENNANT_WIDTH as CLOTH_WIDTH,
  POLE_HEIGHT,
  POLE_KNOB_RADIUS,
} from './trackLayout';

/** How far the pennant slides down the pole when lowered. */
export const LOWERED_OFFSET = POLE_HEIGHT - CLOTH_HEIGHT - 12;

export interface FlagProps {
  /** 1..5, used for the test id `flag-<n>`. */
  index: number;
  /** Base of the pole in viewBox units. */
  x: number;
  y: number;
  color: string;
  raised: boolean;
}

export function Flag({ index, x, y, color, raised }: FlagProps) {
  return (
    <g
      class="flag"
      data-testid={`flag-${index}`}
      data-raised={String(raised)}
      transform={`translate(${x} ${y})`}
    >
      <ellipse cx="0" cy="0" rx="14" ry="5" fill="#33691E" opacity="0.45" />
      <line
        x1="0"
        y1="0"
        x2="0"
        y2={-POLE_HEIGHT}
        stroke="#37474F"
        stroke-width="8"
        stroke-linecap="round"
      />
      <circle
        cx="0"
        cy={-POLE_HEIGHT - POLE_KNOB_RADIUS + 3}
        r={POLE_KNOB_RADIUS}
        fill="#FFD54F"
        stroke="#37474F"
        stroke-width="3"
      />
      <g
        class={raised ? 'flag__cloth flag__cloth--raised' : 'flag__cloth'}
        data-testid={`flag-${index}-cloth`}
        style={{ transform: `translateY(${raised ? 0 : LOWERED_OFFSET}px)` }}
      >
        <path
          data-testid={`flag-${index}-pennant`}
          d={`M3 ${-POLE_HEIGHT + 3} Q${CLOTH_WIDTH / 2} ${-POLE_HEIGHT - 9} ${CLOTH_WIDTH} ${
            -POLE_HEIGHT + 6
          } L${CLOTH_WIDTH - 10} ${-POLE_HEIGHT + CLOTH_HEIGHT / 2 + 3} L${CLOTH_WIDTH} ${
            -POLE_HEIGHT + CLOTH_HEIGHT
          } Q${CLOTH_WIDTH / 2} ${-POLE_HEIGHT + CLOTH_HEIGHT - 12} 3 ${-POLE_HEIGHT + CLOTH_HEIGHT} Z`}
          fill={color}
          stroke="#37474F"
          stroke-width="3"
          stroke-linejoin="round"
        />
      </g>
    </g>
  );
}
