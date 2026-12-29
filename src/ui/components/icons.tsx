// Small decorative SVG icons. They are always inside a labelled control, so they are aria-hidden.

const GEAR_TEETH = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/** Gear for the parent area (discreet grey). */
export function GearIcon() {
  return (
    <svg class="icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <g fill="#607D8B">
        {GEAR_TEETH.map((angle) => (
          <rect
            key={angle}
            x="20"
            y="3"
            width="8"
            height="10"
            rx="2"
            transform={`rotate(${angle} 24 24)`}
          />
        ))}
        <circle cx="24" cy="24" r="14" />
      </g>
      <circle cx="24" cy="24" r="6" fill="#ECEFF1" />
    </svg>
  );
}

/** Closed padlock (locked track). Drawn around the origin, ~28×34 units. */
export function PadlockShape() {
  return (
    <g data-testid="level-lock">
      <circle r="21" fill="#FFFFFF" opacity="0.85" />
      <path
        d="M-8 -3 L-8 -9 A8 8 0 0 1 8 -9 L8 -3"
        fill="none"
        stroke="#616161"
        stroke-width="4"
        stroke-linecap="round"
      />
      <rect x="-12" y="-4" width="24" height="18" rx="4" fill="#616161" />
      <circle cx="0" cy="4" r="3" fill="#FFFFFF" />
      <rect x="-1.2" y="5" width="2.4" height="5" rx="1" fill="#FFFFFF" />
    </g>
  );
}

/** Arrow pointing left (back). */
export function ArrowBackIcon() {
  return (
    <svg class="icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        d="M30 10 L16 24 L30 38"
        fill="none"
        stroke="#37474F"
        stroke-width="6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}

/** House (back to the home screen). */
export function HomeIcon() {
  return (
    <svg class="icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        d="M6 24 L24 8 L42 24"
        fill="none"
        stroke="#C62828"
        stroke-width="5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path d="M11 22 L24 11 L37 22 V41 H11 Z" fill="#FFF8E1" />
      <path d="M11 22 V41 H37 V22" fill="none" stroke="#5D4037" stroke-width="3" />
      <rect x="20" y="28" width="8" height="13" rx="1.5" fill="#1E88E5" />
    </svg>
  );
}
