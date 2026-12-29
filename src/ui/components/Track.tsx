// Side view of the race track (PRD §3.2, §6; architecture §10): sky, hills, asphalt with a dashed
// center line, 5 colored flags and a checkered finish. Inline SVG only, no text. The drawing keeps
// its proportions (viewBox + preserveAspectRatio) and scales to the width of its container.
import { Flag } from './Flag';
import {
  FINISH_POSITION,
  FLAG_BASE_Y,
  FLAG_COUNT,
  ROAD_BOTTOM,
  ROAD_CENTER_Y,
  ROAD_TOP,
  TRACK_HEIGHT,
  TRACK_WIDTH,
  trackLayout,
} from './trackLayout';
import './Track.css';

/** Pennant colors of flags 1..5 (all different, none the car's red). */
export const FLAG_COLORS = ['#FFC107', '#4CAF50', '#2196F3', '#9C27B0', '#FF9800'] as const;

const SKY = '#81D4FA';
const SKY_LOW = '#B3E5FC';
const GRASS = '#8BC34A';
const ASPHALT = '#546E7A';
const CURB = '#ECEFF1';
const CHECKER_DARK = '#212121';
const CHECKER_LIGHT = '#FFFFFF';

export interface TrackProps {
  /** How many flags are raised (0..5); flags 1..raisedFlags show their pennant at the top. */
  raisedFlags?: number;
}

/** A grid of alternating squares starting with a dark one in the top-left corner. */
function Checkers({
  x,
  y,
  cols,
  rows,
  size,
}: {
  x: number;
  y: number;
  cols: number;
  rows: number;
  size: number;
}) {
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push(
        <rect
          key={`${r}-${c}`}
          x={x + c * size}
          y={y + r * size}
          width={size}
          height={size}
          fill={(r + c) % 2 === 0 ? CHECKER_DARK : CHECKER_LIGHT}
        />,
      );
    }
  }
  return <>{cells}</>;
}

function Cloud({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} fill="#FFFFFF">
      <ellipse cx="0" cy="0" rx="44" ry="20" />
      <circle cx="-18" cy="-12" r="20" />
      <circle cx="14" cy="-18" r="24" />
    </g>
  );
}

/** Finish: a checkered band across the asphalt and a checkered banner on two poles above it. */
function Finish({ x }: { x: number }) {
  const square = 12;
  const bannerCols = 6;
  const bannerLeft = x - (bannerCols * square) / 2;
  const bannerTop = 176;
  return (
    <g class="track__finish" data-testid="finish-line">
      <Checkers
        x={x - square}
        y={ROAD_TOP}
        cols={2}
        rows={(ROAD_BOTTOM - ROAD_TOP) / square}
        size={square}
      />
      {[bannerLeft - 4, bannerLeft + bannerCols * square + 4].map((poleX) => (
        <line
          key={poleX}
          x1={poleX}
          y1={FLAG_BASE_Y}
          x2={poleX}
          y2={bannerTop - 8}
          stroke="#37474F"
          stroke-width="6"
          stroke-linecap="round"
        />
      ))}
      <rect
        x={bannerLeft - 2}
        y={bannerTop - 2}
        width={bannerCols * square + 4}
        height={2 * square + 4}
        fill="#37474F"
        rx="3"
      />
      <Checkers x={bannerLeft} y={bannerTop} cols={bannerCols} rows={2} size={square} />
    </g>
  );
}

export function Track({ raisedFlags = 0 }: TrackProps) {
  const positions = trackLayout();
  const flagXs = positions.slice(1, FLAG_COUNT + 1);
  const finishX = positions[FINISH_POSITION];

  return (
    <svg
      class="track"
      data-testid="track"
      viewBox={`0 0 ${TRACK_WIDTH} ${TRACK_HEIGHT}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Sky with a lighter band near the horizon, sun and clouds. */}
      <rect
        data-testid="track-sky"
        x="0"
        y="0"
        width={TRACK_WIDTH}
        height={TRACK_HEIGHT}
        fill={SKY}
      />
      <rect x="0" y="140" width={TRACK_WIDTH} height="130" fill={SKY_LOW} />
      <circle cx="110" cy="72" r="36" fill="#FFEB3B" />
      <circle cx="110" cy="72" r="48" fill="#FFF59D" opacity="0.45" />
      <Cloud x={340} y={78} scale={1} />
      <Cloud x={720} y={58} scale={0.8} />

      {/* Two rows of rolling hills. */}
      <path
        data-testid="track-hills"
        d="M0 250 C80 170 170 170 260 230 C340 160 470 150 560 225 C650 165 760 150 850 220 C910 180 970 180 1000 200 L1000 280 L0 280 Z"
        fill="#AED581"
      />
      <path
        d="M0 265 C120 205 230 210 330 255 C440 200 560 205 660 255 C760 210 880 205 1000 250 L1000 290 L0 290 Z"
        fill="#9CCC65"
      />
      <rect x="0" y="270" width={TRACK_WIDTH} height={TRACK_HEIGHT - 270} fill={GRASS} />

      {/* Asphalt with curbs and a dashed center line. */}
      <rect x="0" y={ROAD_TOP - 4} width={TRACK_WIDTH} height="4" fill={CURB} />
      <rect
        data-testid="track-road"
        x="0"
        y={ROAD_TOP}
        width={TRACK_WIDTH}
        height={ROAD_BOTTOM - ROAD_TOP}
        fill={ASPHALT}
      />
      <rect x="0" y={ROAD_BOTTOM} width={TRACK_WIDTH} height="4" fill={CURB} />
      <line
        data-testid="track-center-line"
        x1="0"
        y1={ROAD_CENTER_Y}
        x2={TRACK_WIDTH}
        y2={ROAD_CENTER_Y}
        stroke="#FFFFFF"
        stroke-width="5"
        stroke-dasharray="30 22"
      />

      <Finish x={finishX} />

      {flagXs.map((x, i) => (
        <Flag
          key={i}
          index={i + 1}
          x={x}
          y={FLAG_BASE_Y}
          color={FLAG_COLORS[i]}
          raised={i < raisedFlags}
        />
      ))}
    </svg>
  );
}
