# ADR-0006: Roditeljska kapija, čuvanje PIN-a i izlaz sa staze

**Status:** prihvaćeno

## Kontekst
PRD: ulaz u roditeljski deo traži držanje zupčanika 3 s pa PIN (podrazumevano 1234). Izlaz sa staze ide istim
mehanizmom. Nema servera ni naloga.

## Odluka
- PIN je zaštita od slučajnog ulaska deteta, ne bezbednosna mera; čuva se kao string u `Settings` (localStorage),
  4–6 cifara.
- Držanje se meri realnim vremenom (3000 ms), dodir/otpuštanje ranije ne radi ništa.
- Posle tačnog PIN-a na stazi vožnja se prekida (`controller.dispose()`) i ide se na početni ekran.
  Na početnom ekranu tačan PIN vodi u roditeljski deo.
- Roditeljska sesija je samo u memoriji; reload ili "Nazad na igru" je briše.

## Posledice
- Jednostavno i testabilno; nema heširanja ni oporavka PIN-a (zaboravljen PIN: brisanje podataka sajta u browseru
  vraća podrazumevani — opisano u "O igri").
