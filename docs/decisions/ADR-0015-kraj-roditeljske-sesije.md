# ADR-0015: Roditeljska sesija se završava i pri izlasku na dečju rutu

**Status:** prihvaćeno (T-022)

## Kontekst
ADR-0006: roditeljska sesija je samo u memoriji; briše je reload ili dugme "Nazad na igru". Ali roditelj može
da napusti roditeljski deo i gestom nazad (Android) ili strelicom browsera (`#/roditelj` → `#/`). Tada bi sesija
ostala aktivna, pa bi dete gestom "napred" ili adresom `#/roditelj` ušlo u roditeljski deo bez držanja i PIN-a.

## Odluka
- `App` briše `parentSession` pri svakom prelasku na rutu koja nije `#/roditelj*` (`isParentRoute`), bez obzira
  na to kako se do nje stiglo. "Nazad na igru" i dalje eksplicitno briše sesiju i vodi na `#/`.
- Kretanje unutar roditeljskog dela (meni ↔ podekrani) ne dira sesiju.

## Posledice
- Svaki povratak na dečji deo traži ponovo držanje 3 s i PIN; jednostavno pravilo, testirano u `App.test.tsx`.
- Ekrani roditeljskog dela ne smeju da navigiraju kroz dečje rute (npr. pregled staze) ako žele da zadrže sesiju.
