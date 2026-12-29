## 7. Format `.gtb` (uvoz iz Govornog trenera)

JSON objekat: `{ app: "govorni-trener", format: "gtb-json", version: 1,
speechCards: [{ id, word, imageUrl, audioUrl, passPhrases: string[], order }],
easyCards: [{ id, word, imageUrl, audioUrl, soundText, order }] }`.
`imageUrl` i `audioUrl` su data URL-ovi ili http(s) adrese. Uvoze se
`speechCards` (reč, slika, snimak, lista za prolaz), a opcionalno i
`easyCards` (reč, slika, snimak). Neispravan fajl daje jasnu poruku i ne
menja postojeće podatke.

