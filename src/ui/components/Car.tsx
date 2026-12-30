import { StickerShape, isStickerId } from './stickers';
import './Car.css';

export type CarState = 'idle' | 'talking' | 'listening' | 'driving';

export interface CarProps {
  /** Visual state (architecture §10: phase → car state mapping is done by the screen). */
  state: CarState;
  /** Racing number on the side, 0–99. Default 7. */
  number?: number;
  /** Stripe color (e.g. a reward value like `#FFD600`); no stripe when absent. */
  stripeColor?: string | null;
  /**
   * Sticker id (reward value: `star`, `lightning`, `flame`, `heart` or `number` — the car number in a
   * circle). Drawn on the rear side panel; nothing (no empty frame) when absent or unknown.
   */
  sticker?: string | null;
  /** Car name, used as the accessible label. */
  name: string;
  /**
   * In `listening`: the headlights shine without pulsing (architecture §10: the race waits for the
   * parent's confirmation). Ignored in other states.
   */
  steadyLights?: boolean;
}

const BODY_RED = '#E53935';
const ARCH_RED = '#B71C1C';
const TRIM_RED = '#C62828';
const TIRE = '#212121';

/** Wheel centers in viewBox units (rear, front). */
const WHEELS = [62, 178] as const;
const WHEEL_Y = 118;
/** Eye centers in the windshield. */
const EYES = [
  { side: 'rear', cx: 121 },
  { side: 'front', cx: 151 },
] as const;

/** Center of the sticker on the rear side panel, behind the door (viewBox units). */
const STICKER_AT = { x: 66, y: 76 } as const;
/** The 40 × 40 sticker drawing scaled to ≈ 26 units, between the cabin and the rear wheel arch. */
const STICKER_SCALE = 0.65;

/** Original red racing car "Kiki", side view facing right, drawn entirely in SVG. */
export function Car({ state, number = 7, stripeColor, sticker, name, steadyLights }: CarProps) {
  const bodyClass = state === 'talking' ? 'car__body car__body--sway' : 'car__body';
  const lightClass =
    state !== 'listening'
      ? 'car__headlight'
      : steadyLights
        ? 'car__headlight car__headlight--steady'
        : 'car__headlight car__headlight--pulse';
  const wheelClass = state === 'driving' ? 'car__wheel car__wheel--spin' : 'car__wheel';
  const drawnSticker = isStickerId(sticker) ? sticker : undefined;

  return (
    <svg
      class="car"
      data-testid="car"
      data-state={state}
      data-sticker={drawnSticker}
      role="img"
      aria-label={name}
      viewBox="0 0 240 150"
      xmlns="http://www.w3.org/2000/svg"
    >
      <ellipse cx="120" cy="141" rx="104" ry="6" fill="#000000" opacity="0.18" />

      <g class={bodyClass} data-testid="car-body">
        {/* Small rear wing. */}
        <path d="M24 70 L28 52 L36 52 L36 68 Z" fill={TRIM_RED} />
        <rect x="10" y="46" width="38" height="8" rx="4" fill="#263238" />

        {/* Rounded body with a dome-shaped cabin. */}
        <path
          data-testid="car-shell"
          d="M26 120 C16 120 12 112 13 102 L16 84 C18 72 26 66 40 64 L72 60 C84 34 104 22 128 22 L148 22 C172 22 188 38 198 58 L214 63 C225 66 231 76 231 88 L231 106 C231 115 225 120 216 120 Z"
          fill={BODY_RED}
        />

        {stripeColor ? (
          <rect
            data-testid="car-stripe"
            x="18"
            y="82"
            width="194"
            height="11"
            rx="5.5"
            fill={stripeColor}
          />
        ) : null}

        {/* Door outline. */}
        <path
          d="M98 66 L170 66 Q176 66 176 72 L176 104 Q176 110 170 110 L104 110 Q98 110 98 104 Z"
          fill="none"
          stroke={ARCH_RED}
          stroke-width="2"
          opacity="0.55"
        />

        {/* Wheel arches. */}
        {WHEELS.map((cx) => (
          <path
            key={cx}
            d={`M${cx - 29} ${WHEEL_Y + 2} A29 29 0 0 1 ${cx + 29} ${WHEEL_Y + 2} Z`}
            fill={ARCH_RED}
          />
        ))}

        {/* Racing number on the side. */}
        <circle cx="137" cy="88" r="16" fill="#FFFFFF" stroke={TIRE} stroke-width="2.5" />
        <text
          data-testid="car-number"
          x="137"
          y="88"
          dy="0.36em"
          text-anchor="middle"
          font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
          font-size="19"
          font-weight="800"
          fill={TIRE}
        >
          {number}
        </text>

        {/* Sticker (garage reward) on the rear side panel, above the stripe. */}
        {drawnSticker ? (
          <g
            data-testid="car-sticker"
            data-sticker={drawnSticker}
            transform={`translate(${STICKER_AT.x} ${STICKER_AT.y}) scale(${STICKER_SCALE})`}
          >
            <StickerShape sticker={drawnSticker} number={number} />
          </g>
        ) : null}

        {/* Windshield with two friendly eyes. */}
        <path
          data-testid="car-windshield"
          d="M82 61 C92 40 108 30 128 30 L148 30 C166 30 180 42 188 61 Z"
          fill="#B3E5FC"
          stroke="#FFFFFF"
          stroke-width="3"
          stroke-linejoin="round"
        />
        <g class="car__eyes" data-testid="car-eyes">
          {EYES.map(({ side, cx }) => (
            <g key={side} data-eye={side}>
              <ellipse
                cx={cx}
                cy="46"
                rx="11"
                ry="12"
                fill="#FFFFFF"
                stroke={TIRE}
                stroke-width="1.5"
              />
              <circle cx={cx + 3} cy="47" r="6" fill="#263238" />
              <circle cx={cx + 5} cy="44.5" r="2" fill="#FFFFFF" />
            </g>
          ))}
        </g>

        {/* Headlights: a big lamp and a small one below it. */}
        <g class={lightClass} data-testid="car-headlight">
          <ellipse class="car__headlight-glow" cx="226" cy="76" rx="13" ry="14" fill="#FFF59D" />
          <ellipse
            class="car__headlight-lamp"
            cx="223"
            cy="76"
            rx="6"
            ry="8"
            fill="#FFF9C4"
            stroke="#F9A825"
            stroke-width="2"
          />
        </g>
        <g class={lightClass} data-testid="car-headlight">
          <circle class="car__headlight-glow" cx="227" cy="93" r="8" fill="#FFF59D" />
          <circle
            class="car__headlight-lamp"
            cx="225"
            cy="93"
            r="3.5"
            fill="#FFF9C4"
            stroke="#F9A825"
            stroke-width="1.5"
          />
        </g>

        {/* Smile on the front bumper. */}
        <path
          data-testid="car-smile"
          d="M207 104 Q219 114 230 103"
          fill="none"
          stroke="#4E0D0D"
          stroke-width="3.5"
          stroke-linecap="round"
        />
      </g>

      {WHEELS.map((cx) => (
        <g key={cx} transform={`translate(${cx} ${WHEEL_Y})`}>
          <g class={wheelClass} data-testid="car-wheel">
            <circle r="22" fill={TIRE} />
            <circle r="11" fill="#B0BEC5" />
            <path
              d="M0 -10 L0 10 M-10 0 L10 0 M-7 -7 L7 7 M-7 7 L7 -7"
              stroke="#607D8B"
              stroke-width="2.5"
              stroke-linecap="round"
            />
            <circle r="3.5" fill="#455A64" />
          </g>
        </g>
      ))}
    </svg>
  );
}
