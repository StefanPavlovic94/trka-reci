# ADR-0002: Sopstveni hash router

**Status:** prihvaćeno

## Kontekst
GitHub Pages servira statičke fajlove sa podputanje `/trka-reci/` i nema rewrite pravila za SPA.
Duboki linkovi tipa `/trka-reci/staza/l2` bi dali 404 pri reload-u. Service worker i manifest `start_url`
moraju biti jednostavni.

## Opcije
1. History API + `404.html` trik — krhko, komplikuje SW.
2. Biblioteka (preact-router, wouter) — dodatna zavisnost za ~10 ruta.
3. **Mali hash router** (`#/staza/l2`) u `src/app/router.ts`.

## Odluka
Hash router: `parseRoute(hash) → Route` (čista funkcija, unit testirana), `navigate(path)`, hook `useRoute()`.
`start_url` = `/trka-reci/` (koren, ruta `#/`).

## Posledice
- Reload na bilo kojoj ruti radi i offline.
- Roditeljske rute imaju guard (`parentSession`) u `App.tsx`.
