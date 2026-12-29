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
