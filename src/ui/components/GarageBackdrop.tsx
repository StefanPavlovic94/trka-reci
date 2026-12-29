// Garage interior behind the car on the home screen (PRD §3.1). Decorative, no text.

const PLANKS = [40, 80, 120, 160] as const;
const DOOR_SLATS = [8, 16, 24, 32] as const;
const TOOLS = [
  { x: 64, h: 26 },
  { x: 82, h: 34 },
  { x: 100, h: 22 },
] as const;

export function GarageBackdrop({ class: className }: { class?: string }) {
  return (
    <svg
      class={className}
      data-testid="garage-backdrop"
      viewBox="0 0 400 300"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* Back wall with planks. */}
      <rect x="0" y="0" width="400" height="300" fill="#FFE0B2" />
      {PLANKS.map((y) => (
        <line key={y} x1="0" y1={y} x2="400" y2={y} stroke="#FFCC80" stroke-width="3" />
      ))}

      {/* Raised roller door at the top. */}
      <rect x="0" y="0" width="400" height="40" fill="#90A4AE" />
      {DOOR_SLATS.map((y) => (
        <line key={y} x1="0" y1={y} x2="400" y2={y} stroke="#78909C" stroke-width="2" />
      ))}
      <rect x="0" y="38" width="400" height="6" fill="#8D6E63" />

      {/* Hanging lamp. */}
      <line x1="300" y1="44" x2="300" y2="70" stroke="#5D4037" stroke-width="2" />
      <path d="M284 84 L292 70 L308 70 L316 84 Z" fill="#FFB300" />
      <ellipse cx="300" cy="86" rx="8" ry="4" fill="#FFF59D" />

      {/* Pegboard with simple tools. */}
      <rect x="50" y="62" width="70" height="52" rx="6" fill="#BCAAA4" />
      {TOOLS.map(({ x, h }) => (
        <g key={x}>
          <circle cx={x} cy="70" r="2.5" fill="#6D4C41" />
          <rect x={x - 2.5} y="72" width="5" height={h} rx="2.5" fill="#546E7A" />
        </g>
      ))}

      {/* Tire stack in the corner. */}
      <g fill="#37474F">
        <rect x="336" y="196" width="44" height="16" rx="8" />
        <rect x="336" y="212" width="44" height="16" rx="8" />
      </g>

      {/* Floor with a parking line. */}
      <path d="M0 228 L400 228 L400 300 L0 300 Z" fill="#B0BEC5" />
      <rect x="0" y="226" width="400" height="5" fill="#90A4AE" />
      <rect x="120" y="268" width="160" height="6" rx="3" fill="#FFFFFF" opacity="0.7" />
    </svg>
  );
}
