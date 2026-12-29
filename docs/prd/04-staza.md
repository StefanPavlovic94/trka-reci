### 3.2 Staza (glavna igra)
- Bočni pogled na stazu sa **5 zastavica** i ciljem. Auto stoji na startu.
- Za svaku zastavicu:
  1. Iznad auta se pojavi oblačić sa **slikom** reči (bez teksta, jer dete ne
     čita).
  2. Auto **izgovori reč**: pusti se roditeljev snimak ako postoji, inače
     sinteza govora `sr-RS`. Dok "priča", auto se lagano njiše.
  3. Auto prelazi u stanje **"slušam"**: farovi svetle i pulsiraju, a mikrofon
     je uključen.
  4. **Uspeh** (prepoznata reč ili roditeljeva potvrda): zvuk motora "brrrm",
     auto odvozi do sledeće zastavice (animacija 1–2 s), zastavica se podigne,
     i kratko se pojave konfete i radosni zvuk.
  5. **Bez uspeha**: posle 8 sekundi tišine ili neprepoznatog pokušaja auto
     ponovi reč (pokušaj 2). Posle podešenog broja pokušaja (podrazumevano 3)
     auto **polako ponovi reč i ipak krene dalje**, uz blaži zvuk. Ništa ne
     ukazuje na grešku: nema crvenog X, tužnih zvukova ni oduzimanja.
- **Roditeljska potvrda**: diskretno dugme u donjem levom uglu (mala ikonica
  palca, poluprozirna). Dodir računa pokušaj kao uspeh. Ovo je glavni način
  za decu čiji izgovor prepoznavanje ne razume.
- Dodir na oblačić ponovo pušta reč.
- **Cilj**: posle 5. zastavice auto prolazi kroz cilj, pojavi se pehar i
  nagrada (vidi 3.3). Otključava se sledeća staza.
- **Izlaz** sa staze ide istim mehanizmom kao ulaz u roditeljski deo (držanje
  zupčanika i PIN), da dete ne izađe slučajno.
- Ako mikrofon nije dostupan ili je odbijen, igra radi dalje samo sa
  roditeljskom potvrdom i prikaže roditelju kratku poruku (ne detetu, bez
  modalnih prozora koji blokiraju igru).

