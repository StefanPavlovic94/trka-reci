// Gold trophy shown at the finish (PRD §3.2, architecture §10). Pure inline SVG, no text; it pops in
// with a short CSS animation and shines. Decorative: the finish region around it carries the label.
import './Trophy.css';

export function Trophy() {
  return (
    <svg
      class="trophy"
      data-testid="trophy"
      viewBox="0 0 200 220"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="trophy-gold" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#FFB300" />
          <stop offset="0.45" stop-color="#FFE082" />
          <stop offset="1" stop-color="#FF8F00" />
        </linearGradient>
      </defs>
      {/* Handles */}
      <path
        d="M52 46 C14 46 14 108 62 114"
        fill="none"
        stroke="#FFA000"
        stroke-width="12"
        stroke-linecap="round"
      />
      <path
        d="M148 46 C186 46 186 108 138 114"
        fill="none"
        stroke="#FFA000"
        stroke-width="12"
        stroke-linecap="round"
      />
      {/* Cup */}
      <path
        d="M44 26 H156 V60 C156 104 132 130 100 134 C68 130 44 104 44 60 Z"
        fill="url(#trophy-gold)"
        stroke="#E65100"
        stroke-width="4"
        stroke-linejoin="round"
      />
      <ellipse cx="100" cy="26" rx="56" ry="9" fill="#FFE082" stroke="#E65100" stroke-width="4" />
      {/* Star on the cup */}
      <path
        d="M100 56 L108 74 L127 75 L112 87 L117 106 L100 95 L83 106 L88 87 L73 75 L92 74 Z"
        fill="#FFFFFF"
        opacity="0.9"
      />
      {/* Stem and base */}
      <rect
        x="90"
        y="132"
        width="20"
        height="30"
        fill="#FFA000"
        stroke="#E65100"
        stroke-width="4"
      />
      <path
        d="M64 162 H136 L144 188 H56 Z"
        fill="url(#trophy-gold)"
        stroke="#E65100"
        stroke-width="4"
        stroke-linejoin="round"
      />
      <rect
        x="46"
        y="188"
        width="108"
        height="22"
        rx="6"
        fill="#6D4C41"
        stroke="#3E2723"
        stroke-width="4"
      />
      {/* Shine */}
      <path
        class="trophy__shine"
        d="M62 40 C60 70 66 96 82 116"
        fill="none"
        stroke="#FFFFFF"
        stroke-width="8"
        stroke-linecap="round"
        opacity="0.7"
      />
    </svg>
  );
}
