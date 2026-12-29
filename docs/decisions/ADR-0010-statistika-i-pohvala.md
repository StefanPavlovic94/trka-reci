# ADR-0010: Semantika statistike i pohvale

**Status:** prihvaćeno

## Kontekst
PRD: za svaku reč broj prikazivanja, broj uspeha prepoznavanjem, broj roditeljskih potvrda, datum poslednjeg uspeha;
liste "danas" i "ukupno"; ime deteta samo u pohvali koju izgovara sinteza. Nije definisano šta je "prikaz" ni kada se
izgovara pohvala.

## Odluka
- "Prikaz" = jedna zastavica sa tom reči (ponavljanja unutar iste zastavice se ne broje ponovo).
- Svaka zastavica završava se tačno jednim od: `recognized`, `confirmed`, `fallback` (fallback se ne beleži kao uspeh).
- Statistika se čuva po (reč, lokalni dan) — "danas" je bucket današnjeg dana, "ukupno" zbir svih.
- Brisanje reči briše i njenu statistiku.
- Pohvala (sinteza) posle svakog uspeha ("Bravo!", "Super!", "Tako je!", uz ime ako je uneto) i na cilju
  ("Bravo[, ime]! <ime auta> je stigao na cilj!"). Posle fallback-a nema pohvale ni prekora.

## Posledice
- `wordPicker` koristi ukupne uspehe (`recognized + confirmed`).
- Ime auta (podešavanje) se čuje na cilju i prikazuje u roditeljskom delu; dečji deo nema teksta.
