// Side view of the race track (PRD §3.2, §6; architecture §10, ADR-0013): sky, hills, asphalt with a
// dashed center line, 5 colored flags and a checkered finish. Inline SVG only, no text. The SVG is the
// whole track "world" (viewBox in world units); RaceStage sizes it 1 unit = 1 px and the camera scales
// and shifts it. The background reaches far beyond the start and the finish, so the camera window is
// always filled.
import { Flag } from './Flag';
import {
  CURB_HEIGHT,
  FINISH_BANNER_TOP,
  FINISH_POSITION,
  FINISH_SQUARE,
  FLAG_BASE_Y,
  FLAG_COUNT,
  ROAD_BOTTOM,
  ROAD_CENTER_Y,
  ROAD_TOP,
  START_X,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  trackLayout,
} from './trackLayout';
import './Track.css';

/** Pennant colors of flags 1..5 (all different, none the car's red). */
export const FLAG_COLORS = ['#FFC107', '#4CAF50', '#2196F3', '#9C27B0', '#FF9800'] as const;

const SKY = '#81D4FA';
const SKY_MID = '#9ADCF9';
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

/**
 * A row of rolling hills across the whole world: bumps of width `period`, whose tops rise
 * `heights[i]` above `baseY`, closed down to `bottomY`.
 */
function hillsPath(
  baseY: number,
  bottomY: number,
  period: number,
  offset: number,
  heights: number[],
) {
  let d = `M0 ${bottomY} L${offset - period} ${baseY}`;
  for (let i = 0, x = offset - period; x < WORLD_WIDTH; i++, x += period) {
    const top = baseY - heights[i % heights.length];
    d += ` C${x + period * 0.3} ${top} ${x + period * 0.7} ${top} ${x + period} ${baseY}`;
  }
  return `${d} L${WORLD_WIDTH} ${bottomY} Z`;
}

/** Clouds spread over the whole sky: [x, y, scale]. */
const CLOUDS: readonly (readonly [number, number, number])[] = Array.from(
  { length: Math.ceil(WORLD_WIDTH / 360) },
  (_, i) => [
    120 + i * 360 + (i % 3) * 40,
    [1180, 1440, 1020, 1300, 1560, 900][i % 6],
    [1.7, 1.2, 1.5, 1.0, 0.9, 1.3][i % 6],
  ],
);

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
  const square = FINISH_SQUARE;
  const bannerCols = 8;
  const bannerLeft = x - (bannerCols * square) / 2;
  const bannerTop = FINISH_BANNER_TOP;
  return (
    <g class="track__finish" data-testid="finish-line">
      <Checkers
        x={x - square}
        y={ROAD_TOP}
        cols={2}
        rows={Math.round((ROAD_BOTTOM - ROAD_TOP) / square)}
        size={square}
      />
      {[bannerLeft - 6, bannerLeft + bannerCols * square + 6].map((poleX) => (
        <line
          key={poleX}
          x1={poleX}
          y1={FLAG_BASE_Y}
          x2={poleX}
          y2={bannerTop + 4}
          stroke="#37474F"
          stroke-width="8"
          stroke-linecap="round"
        />
      ))}
      <rect
        x={bannerLeft - 4}
        y={bannerTop - 4}
        width={bannerCols * square + 8}
        height={2 * square + 8}
        fill="#37474F"
        rx="4"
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
      viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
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
        width={WORLD_WIDTH}
        height={WORLD_HEIGHT}
        fill={SKY}
      />
      <rect x="0" y={ROAD_TOP - 600} width={WORLD_WIDTH} height="600" fill={SKY_MID} />
      <rect x="0" y={ROAD_TOP - 420} width={WORLD_WIDTH} height="420" fill={SKY_LOW} />
      <circle cx={START_X - 150} cy={ROAD_TOP - 190} r="70" fill="#FFF59D" opacity="0.45" />
      <circle cx={START_X - 150} cy={ROAD_TOP - 190} r="50" fill="#FFEB3B" />
      {CLOUDS.map(([x, y, scale]) => (
        <Cloud key={x} x={x} y={y} scale={scale} />
      ))}

      {/* Two rows of rolling hills. */}
      <path
        data-testid="track-hills"
        d={hillsPath(ROAD_TOP - 60, ROAD_TOP, 520, 0, [190, 140, 220, 160])}
        fill="#AED581"
      />
      <path d={hillsPath(ROAD_TOP - 20, ROAD_TOP, 400, 170, [90, 120, 70, 110])} fill="#9CCC65" />
      <rect
        data-testid="track-grass"
        x="0"
        y={ROAD_TOP - 30}
        width={WORLD_WIDTH}
        height={WORLD_HEIGHT - (ROAD_TOP - 30)}
        fill={GRASS}
      />

      {/* Asphalt with curbs and a dashed center line. */}
      <rect x="0" y={ROAD_TOP - CURB_HEIGHT} width={WORLD_WIDTH} height={CURB_HEIGHT} fill={CURB} />
      <rect
        data-testid="track-road"
        x="0"
        y={ROAD_TOP}
        width={WORLD_WIDTH}
        height={ROAD_BOTTOM - ROAD_TOP}
        fill={ASPHALT}
      />
      <rect x="0" y={ROAD_BOTTOM} width={WORLD_WIDTH} height={CURB_HEIGHT} fill={CURB} />
      <line
        data-testid="track-center-line"
        x1="0"
        y1={ROAD_CENTER_Y}
        x2={WORLD_WIDTH}
        y2={ROAD_CENTER_Y}
        stroke="#FFFFFF"
        stroke-width="6"
        stroke-dasharray="40 30"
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
