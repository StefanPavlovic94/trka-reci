# ADR-0017: `.gtb` uvoz — `Repository.importWords` u jednoj transakciji; šta se broji kao "bez slike/snimka"

**Status:** prihvaćeno (T-036)

## Kontekst
§12.2 traži da se sve nove reči i njihove slike/snimci iz `.gtb` fajla upišu u **jednoj** transakciji posle pripreme
svih media, bez diranja postojećih podataka. Interfejs `Repository` (§5.4) je imao samo pojedinačne upise
(`saveWord`, `putMedia` — svaki u svojoj transakciji) i `replaceAll` (briše sve). Izveštaj "bez slike/snimka: K"
nije precizno definisao šta se broji.

## Opcije
1. Upis: (a) niz `putMedia` + `saveWord` (prekid na pola ostavlja deo reči i siročad u `media`); (b) `exportAll` +
   `replaceAll` (prepisuje sve, skupo, rizik pri istovremenim izmenama); (c) **nova metoda
   `importWords(words, media)`** — jedna readwrite transakcija nad `words` + `media`.
2. "bez slike/snimka": (a) sve uvezene reči bez slike ili bez snimka; (b) **samo reči čija slika ili snimak je naveden
   u fajlu, a nije mogao da se učita** (http neuspeh, neispravan data URL, pogrešan tip).

## Odluka
1(c): `importWords(words: Word[], media: MediaRecord[]): Promise<void>` — insert ili update prosleđenih zapisa,
sve ili ništa; ostali podaci ostaju. Pokriva ga `repository.contract.ts` nad obe implementacije. Pravila uvoza
(preskakanje, `order` na kraju nivoa, priprema media) su u `ui/screens/parent/gtbImport.ts`, repo samo upisuje.
2(b): izveštaj govori roditelju da nešto **nije uspelo** (§12.2: "neuspeh → … i broji se u izveštaju"); kartica koja
u Govornom treneru nema sliku/snimak nije greška. Reč se broji jednom i kad nedostaju i slika i snimak.

## Posledice
- Interfejs `Repository` ima metodu više; svaka implementacija mora da je podrži (contract test).
- Duplikati istog normalizovanog teksta unutar jednog fajla: uvozi se prvi, ostali se broje kao preskočeni.
- Slike sa http(s) adresa se ne smanjuju (data URL/preuzeti Blob se čuva kakav jeste) — vidi FOLLOWUPS T-036.
