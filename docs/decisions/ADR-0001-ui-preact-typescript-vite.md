# ADR-0001: UI sa Preact + TypeScript + Vite

**Status:** prihvaćeno

## Kontekst
PRD preporučuje TypeScript, Vite, Vitest i Playwright, bez backend-a. Aplikacija ima ~12 ekrana:
dečji deo (SVG animacije) i roditeljski deo sa formama (reči, podešavanja, backup). PRD ne bira UI biblioteku.

## Opcije
1. Vanilla TS + ručni DOM — bez zavisnosti, ali mnogo ručnog koda za forme i ponovno iscrtavanje.
2. React — poznat, ali ~45 KB gzip.
3. **Preact (+ @preact/signals)** — React API (JSX, hooks), ~4 KB, dobra podrška za Vite i Testing Library.
4. Svelte/Vue — dobri, ali drugačiji model; manje poznat agentima koji pišu React-stil koda.

## Odluka
Preact 10 sa JSX-om i hooks-ima, `@preact/signals` za deljeno stanje, `@preact/preset-vite`.
Ostatak stack-a kao u PRD-u (TypeScript strict, Vite, Vitest, Playwright).

## Posledice
- Mali bundle, brzo učitavanje na telefonu.
- Komponente se testiraju sa `@testing-library/preact` + happy-dom.
- Logika igre NE živi u komponentama (vidi `src/core/`), pa je izbor UI biblioteke zamenljiv.
