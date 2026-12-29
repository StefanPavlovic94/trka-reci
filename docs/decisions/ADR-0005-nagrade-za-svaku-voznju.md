# ADR-0005: Nagrada za svaku završenu vožnju, po fiksnom katalogu

**Status:** prihvaćeno

## Kontekst
PRD: "Svaka završena staza daje jednu nagradu po redu: nova boja trake, nalepnica (zvezda, munja, plamen,
srce, broj), ili novi zvuk trube." Nije rečeno da li važi i za ponovljene vožnje iste staze.

## Opcije
1. Nagrada samo pri prvom završetku svake staze — samo 4 nagrade ukupno, brzo dosadno.
2. **Nagrada za svaku završenu vožnju dok se katalog ne potroši**.

## Odluka
Opcija 2. Fiksni katalog od 12 nagrada (4 trake, 5 nalepnica, 3 trube; redosled u architecture.md §9.3),
dodela redom po `Progress.completedRaces`. Nova traka/nalepnica se automatski stavlja na auto; dete u garaži
menja izbor. Posle 12. nagrade pehar se i dalje prikazuje, bez nove nagrade. Osnovna truba je uvek dostupna.

## Posledice
- Dete dobija nagradu i kad ponavlja istu stazu (motivacija za vežbu).
- Backup čuva `completedRaces` i `Garage`.
