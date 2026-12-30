# ADR-0007: PWA preko vite-plugin-pwa, ikonice generisane iz SVG-a

**Status:** prihvaćeno

## Kontekst
PRD: manifest sa ispravnim `start_url`, service worker za offline, ikonica (crveni auto) nacrtana u kodu ili kao
SVG u repou. Android instalacija i iOS "Add to Home Screen" traže PNG ikonice.

## Opcije
1. Ručno pisan service worker — lako se pogreši sa keširanjem i verzijama.
2. **vite-plugin-pwa (Workbox `generateSW`)** — standard za Vite, precache celog build-a.
PNG: commitovati PNG (nije "nacrtano u kodu") ili **generisati PNG iz `public/icon.svg` pri build-u** (`@resvg/resvg-js`).

## Odluka
`vite-plugin-pwa` sa `registerType: 'autoUpdate'`, manifest: `name: "Trka reči"`, `short_name: "Trka reči"`,
`lang: "sr-Latn-RS"`, `start_url: "/trka-reci/"`, `scope: "/trka-reci/"`, `display: "standalone"`,
`orientation: "any"`, `theme_color: "#E53935"`. Ikonice: `public/icon.svg` (ručno nacrtan SVG) + `scripts/gen-icons.mjs`
(`prebuild`) generiše `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (180) u `public/generated/` (u `.gitignore`).

## Posledice
- Offline radi posle prvog učitavanja; prepoznavanje govora i dalje traži mrežu (pokriveno `MIC_UNAVAILABLE`).
- U e2e su service workeri podrazumevano blokirani; poseban offline test ih dozvoljava.

## Dopuna (T-037, implementacija)
- `clientsClaim: true` u Workbox konfiguraciji: bez njega `vite-plugin-pwa` 2 ne preuzima stranicu koja je
  instalirala SW, pa prva sesija nije pod kontrolom SW-a dok se ne učita ponovo.
- Maskable ikonica je ista `icon-512.png` (puna pozadina, auto unutar sigurnog kruga), kao poseban unos sa
  `purpose: "maskable"` (ne `"any maskable"`). `background_color: "#FFD54F"` (pozadina ikonice).
- `<link rel="manifest">` ubacuje plugin u `dist/index.html`; izvorni `index.html` ima `theme-color`,
  `icon.svg` i `apple-touch-icon`. Detalji: `docs/architecture.md` §11.7.
