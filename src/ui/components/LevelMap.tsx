// Mini track map for a level card on the home screen (PRD §3.1): a winding road in the level's
// color with flags and a checkered finish; grey with a padlock when locked. No text.
import { PadlockShape } from './icons';

const ROAD = 'M16 80 C46 80 46 24 80 24 S114 76 144 40';
/** Flag bases along the road (approximate points on the curve). */
const FLAGS = [
  { x: 46, y: 52 },
  { x: 80, y: 24 },
  { x: 113, y: 46 },
] as const;
const LOCKED_COLOR = '#9E9E9E';

export interface LevelMapProps {
  color: string;
  locked: boolean;
}

export function LevelMap({ color, locked }: LevelMapProps) {
  const main = locked ? LOCKED_COLOR : color;
  return (
    <svg
      class="level-map"
      viewBox="0 0 160 100"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2" y="2" width="156" height="96" rx="14" fill={main} opacity={locked ? 0.25 : 0.3} />
      <path
        d={ROAD}
        fill="none"
        stroke={locked ? '#757575' : '#455A64'}
        stroke-width="13"
        stroke-linecap="round"
      />
      <path d={ROAD} fill="none" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="6 5" />
      {FLAGS.map(({ x, y }) => (
        <g key={x} data-testid="level-map-flag" transform={`translate(${x} ${y - 6})`}>
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="-18"
            stroke="#37474F"
            stroke-width="2"
            stroke-linecap="round"
          />
          <path d="M0 -18 L13 -13.5 L0 -9 Z" fill={main} stroke="#37474F" stroke-width="1" />
        </g>
      ))}
      {/* Checkered finish flag at the end of the road. */}
      <g transform="translate(146 32)">
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="-22"
          stroke="#37474F"
          stroke-width="2"
          stroke-linecap="round"
        />
        <rect
          x="0"
          y="-22"
          width="12"
          height="8"
          fill="#FFFFFF"
          stroke="#37474F"
          stroke-width="1"
        />
        <rect x="0" y="-22" width="4" height="4" fill="#212121" />
        <rect x="8" y="-22" width="4" height="4" fill="#212121" />
        <rect x="4" y="-18" width="4" height="4" fill="#212121" />
      </g>
      {locked ? (
        <g transform="translate(80 54)">
          <PadlockShape />
        </g>
      ) : null}
    </svg>
  );
}
