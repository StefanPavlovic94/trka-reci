# ADR-0008: Tok staze kao čist reducer sa efektima; mikrofon samo u stanju "slušam"

**Status:** prihvaćeno

## Kontekst
Tok zastavice (govor → slušanje → uspeh/pokušaji → vožnja) ima mnogo vremenskih i asinhronih grana
(tišina 8 s, 600 ms posle govora, roditeljska potvrda u bilo kom trenutku, odbijen mikrofon). PRD traži da logika
bude odvojena od iscrtavanja i pokrivena unit testovima.

## Opcije
1. Logika u komponenti uz `setTimeout`-ove — teško testirati.
2. XState — moćno, ali dodatna zavisnost i krivulja učenja.
3. **Ručno pisan čist reducer `(state, event, config) → { state, effects }`** + `raceController` koji izvršava efekte.

Za mikrofon: (a) kontinuirano slušanje cele vožnje uz filtriranje, ili (b) **start tek posle govora + 600 ms, stop
pri izlasku iz "slušam"** uz filtriranje rezultata van `listening`.

## Odluka
Opcija 3 i (b). Tajmeri su efekti sa id-jem (`gap`, `silence`), a vreme isteka dolazi kao događaj `TIMER`.
Prepoznavanje radi kontinuirano i automatski se nastavlja dok je auto u "slušam" (zahtev PRD-a), a rezultati u drugim
fazama se ignorišu.

## Posledice
- Svaki prelaz je unit testabilan bez browsera.
- Kad je mikrofon isključen/odbijen (`confirmOnly`), nema tajmera ni automatskog napredovanja: auto čeka roditeljsku
  potvrdu (dodir oblačića ponavlja reč).
- "Fallback" (posle N pokušaja) ne beleži uspeh i nema konfeta, ali ni bilo kakav znak greške.
