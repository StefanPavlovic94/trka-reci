// Sticker drawings of the reward catalog (architecture §9.3): star, lightning, flame, heart and a
// number in a circle. Original simple shapes, pure SVG, drawn around the origin in a 40 × 40 box
// (-20..20), so they can be placed with a `transform` (finish screen now, the car and garage later).

/** Ids of the stickers that have a drawing (the values of the sticker rewards). */
export const STICKER_IDS = ['star', 'lightning', 'flame', 'heart', 'number'] as const;
export type StickerId = (typeof STICKER_IDS)[number];

/** True when `id` is a sticker with a drawing (unknown ids draw nothing). */
export function isStickerId(id: string | null | undefined): id is StickerId {
  return (STICKER_IDS as readonly (string | null | undefined)[]).includes(id);
}

export interface StickerShapeProps {
  /** Sticker id (the reward's value): 'star' | 'lightning' | 'flame' | 'heart' | 'number'. */
  sticker: string;
  /** Number of the 'number' sticker (the car's racing number). */
  number?: number;
}

const OUTLINE = { stroke: '#FFFFFF', 'stroke-width': 2.5, 'stroke-linejoin': 'round' } as const;

/** Five-pointed star: outer radius 19, inner 8, first point up. */
const STAR_POINTS = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 === 0 ? 19 : 8;
  const a = (Math.PI / 5) * i - Math.PI / 2;
  return `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
}).join(' ');

export function StickerShape({ sticker, number = 7 }: StickerShapeProps) {
  switch (sticker) {
    case 'star':
      return (
        <g data-sticker-shape="star">
          <polygon points={STAR_POINTS} fill="#FFC400" {...OUTLINE} />
        </g>
      );
    case 'lightning':
      return (
        <g data-sticker-shape="lightning">
          <path d="M5 -19 L-12 3 L-1 3 L-6 19 L12 -4 L1 -4 Z" fill="#FFEA00" {...OUTLINE} />
        </g>
      );
    case 'flame':
      return (
        <g data-sticker-shape="flame">
          <path
            d="M0 19 C-12 19 -16 9 -14 1 C-12 -7 -5 -9 -5 -19 C4 -13 4 -6 3 -2 C7 -5 8 -9 8 -12 C14 -6 16 3 14 9 C12 15 7 19 0 19 Z"
            fill="#FF6D00"
            {...OUTLINE}
          />
          <path
            d="M0 16 C-6 16 -7 10 -5 6 C-3 2 0 1 0 -4 C5 1 7 6 6 10 C5 14 3 16 0 16 Z"
            fill="#FFD600"
          />
        </g>
      );
    case 'heart':
      return (
        <g data-sticker-shape="heart">
          <path
            d="M0 17 C-10 9 -18 3 -18 -6 C-18 -13 -12 -17 -7 -17 C-3 -17 -1 -15 0 -12 C1 -15 3 -17 7 -17 C12 -17 18 -13 18 -6 C18 3 10 9 0 17 Z"
            fill="#FF4081"
            {...OUTLINE}
          />
        </g>
      );
    case 'number':
      return (
        <g data-sticker-shape="number">
          <circle r="18" fill="#1565C0" {...OUTLINE} />
          <text
            y="0"
            dy="0.36em"
            text-anchor="middle"
            font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
            font-size="20"
            font-weight="800"
            fill="#FFFFFF"
          >
            {number}
          </text>
        </g>
      );
    default:
      return null;
  }
}
