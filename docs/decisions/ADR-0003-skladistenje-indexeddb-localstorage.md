# ADR-0003: Skladištenje — IndexedDB (idb) + localStorage za podešavanja

**Status:** prihvaćeno

## Kontekst
PRD: podaci samo na uređaju (IndexedDB i localStorage). Imamo Blob-ove (slike, snimci), reči, statistiku
po danima, napredak, garažu i podešavanja. Uvoz backupa mora biti "sve ili ništa".

## Opcije
1. Sve u localStorage — limit ~5 MB, nema Blob-ova.
2. Sve u IndexedDB — podešavanja bi bila asinhrona pri startu.
3. **IndexedDB za podatke i media + localStorage za mala podešavanja**.
Biblioteke: sirov IndexedDB API (opširan), Dexie (veća), **idb** (tanak Promise wrapper).

## Odluka
- IndexedDB baza `trka-reci` v1 sa store-ovima `words`, `media`, `stats`, `meta` preko biblioteke `idb`.
- `Settings` u localStorage (`trka.settings`), sinhrono dostupna pri startu.
- Pristup isključivo preko interfejsa `Repository`; `MemoryRepository` za testove; zajednički "contract" testovi.
- `replaceAll` za uvoz backupa radi u jednoj transakciji nad svim store-ovima.
- Nivoi su fiksni u kodu (PRD ne traži dodavanje nivoa).

## Posledice
- Blob-ovi se čuvaju direktno (bez base64 u bazi); u backup idu kao data URL.
- Testovi storage-a koriste `fake-indexeddb`.
- Obrisane podrazumevane reči se ne vraćaju (oznaka `meta.seeded`).
