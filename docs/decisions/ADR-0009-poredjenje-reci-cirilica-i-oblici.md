# ADR-0009: Detalji poređenja reči (ćirilica, crtice, ponovljena slova)

**Status:** prihvaćeno

## Kontekst
PRD (§5) definiše normalizaciju i pravila sličnosti, ali ne pokriva: (1) Chrome `sr-RS` često vraća tekst na
ćirilici; (2) ciljevi sa crticom ("bi-bip", "tu-tu") vs. prepoznato "bibip"; (3) nivo 1 sa "uuu"/"aaa" koji se posle
sažimanja ponovljenih slova svode na jedno slovo, a kandidati kraći od 2 slova se odbacuju; (4) `đ` nema NFD dekompoziciju.

## Odluka
1. Normalizacija prvo transliteriše ćirilicu u latinicu bez dijakritika (tabela u architecture.md §7.1).
2. `đ` → `dj`; crtice i interpunkcija → razmak.
3. Svaki par kandidat/cilj se proverava i u `compact` obliku (bez razmaka).
4. Provera minimalne dužine kandidata (≥ 2) radi se pre `collapseRepeats`; podrazumevane liste za prolaz za nivo 1
   sadrže 2-slovne varijante ("aa", "ah", "uu"...).
5. Prepoznaju se i interim rezultati (brža reakcija); neuspeli pokušaj se računa tek na finalnom rezultatu ili posle 8 s tišine
   (interim bez poklapanja resetuje tajmer tišine).

## Posledice
- Matcher je tolerantniji prema realnom izlazu Web Speech-a; sve je pokriveno tabelarnim unit testovima.
