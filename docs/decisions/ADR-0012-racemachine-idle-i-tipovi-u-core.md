# ADR-0012: Faza `idle` pre početka staze; `SfxName` i `RecognizerError` u `core/model.ts`

**Status:** prihvaćeno (T-008)

## Kontekst
1. §8 definiše događaj `START` ("daje `phase=speaking`"), ali ne i fazu stanja koje vraća `initRace`. Ako bi
   `initRace` odmah vratio `speaking`, ponovljeni `START` (npr. dupli mount ekrana) ne bi mogao da se razlikuje od
   prvog i duplirao bi `recordStat shown` i govor.
2. `RaceEvent`/`RaceEffect` koriste `RecognizerError` i `SfxName`, koji su u §6 bili definisani u
   `platform/ports.ts`. `core/` ne sme da uvozi iz `platform/` (§3, lint pravilo).

## Opcije
1. (a) `initRace` u `speaking`; (b) dodatno polje `started: boolean`; (c) **nova faza `idle`**.
2. (a) duplirati tipove u core i platform; (b) **definisati ih u `core/model.ts`, a `ports.ts` ih re-eksportuje**.

## Odluka
1(c): `Phase` dobija `'idle'`; `initRace` vraća `idle`, a `START` se prihvata samo u `idle` (i samo ako staza ima
reči). Mapiranje faze na stanje auta (§10, "ostalo → idle") već pokriva ovu fazu.
2(b): jedan izvor istine za tipove, bez kršenja granica slojeva.

## Posledice
- `raceController` (T-016) posle `initRace` šalje `START`; `data-phase` može kratko biti `idle`.
- `platform/ports.ts` (T-013) radi `export type { SfxName, RecognizerError } from '../core/model'`.
