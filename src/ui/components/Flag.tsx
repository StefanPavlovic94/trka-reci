// A track flag (architecture §10): a pole with a colored pennant that is lowered until the car
// reaches it and then raised to the top. Drawn in SVG; must be rendered inside the Track <svg>.

/** Pole height in viewBox units. */
export const POLE_HEIGHT = 130;
const CLOTH_WIDTH = 50;
const CLOTH_HEIGHT = 34;
/** How far the pennant slides down the pole when lowered. */
export const LOWERED_OFFSET = POLE_HEIGHT - CLOTH_HEIGHT - 8;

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
      <ellipse cx="0" cy="0" rx="9" ry="3.5" fill="#33691E" opacity="0.45" />
      <line
        x1="0"
        y1="0"
        x2="0"
        y2={-POLE_HEIGHT}
        stroke="#37474F"
        stroke-width="5"
        stroke-linecap="round"
      />
      <circle cx="0" cy={-POLE_HEIGHT - 4} r="6" fill="#FFD54F" stroke="#37474F" stroke-width="2" />
      <g
        class={raised ? 'flag__cloth flag__cloth--raised' : 'flag__cloth'}
        data-testid={`flag-${index}-cloth`}
        style={{ transform: `translateY(${raised ? 0 : LOWERED_OFFSET}px)` }}
      >
        <path
          data-testid={`flag-${index}-pennant`}
          d={`M2 ${-POLE_HEIGHT + 2} Q${CLOTH_WIDTH / 2} ${-POLE_HEIGHT - 6} ${CLOTH_WIDTH} ${
            -POLE_HEIGHT + 4
          } L${CLOTH_WIDTH - 6} ${-POLE_HEIGHT + CLOTH_HEIGHT / 2 + 2} L${CLOTH_WIDTH} ${
            -POLE_HEIGHT + CLOTH_HEIGHT
          } Q${CLOTH_WIDTH / 2} ${-POLE_HEIGHT + CLOTH_HEIGHT - 8} 2 ${-POLE_HEIGHT + CLOTH_HEIGHT} Z`}
          fill={color}
          stroke="#37474F"
          stroke-width="2"
          stroke-linejoin="round"
        />
      </g>
    </g>
  );
}
