# PRD indeks — Trka reči

Originalni PRD: [`docs/PRD.md`](../PRD.md). Fajlovi u ovom folderu sadrže originalni tekst
PRD-a **doslovno**, podeljen po sekcijama. Ovaj indeks sadrži naslov i delove bez zahteva.

## Naslov (doslovno iz PRD-a)

# PRD: Trka reči — igra za podsticanje govora (3+ godine)

## Mapa sekcija

| Fajl | O čemu je | Ključni zahtevi |
|---|---|---|
| [01-svrha.md](01-svrha.md) | Svrha igre i korisnici | Auto izgovori reč, dete ponovi, auto vozi do zastavice; nagrađuje se pokušaj, nikad kazna; dete ne čita; rečenica o logopedu na ekranu "O igri" |
| [02-ogranicenja.md](02-ogranicenja.md) | Obavezna ograničenja | Originalni lik "Kiki" (crveni auto s očima i brojem), grafika u kodu (SVG/canvas), zvuci Web Audio; podaci samo na uređaju (IndexedDB/localStorage), bez servera/analitike; PWA na Chrome Android + Safari iOS, GitHub Pages, offline; srpski latinica, `sr-RS`; logika odvojena i pokrivena unit testovima, govor/audio iza interfejsa, E2E sa lažnim prepoznavanjem; TS + Vite + Vitest + Playwright |
| [03-pocetni-ekran.md](03-pocetni-ekran.md) | Početni ekran (dete) | Auto u garaži, mape staza (otključane u boji, zaključane sive s katancem); dodir pokreće stazu; zupčanik: držanje 3 s + PIN (podrazumevano `1234`) |
| [04-staza.md](04-staza.md) | Staza, glavna igra | 5 zastavica + cilj; oblačić sa slikom; auto izgovara reč (snimak ili sinteza) i njiše se; stanje "slušam"; uspeh → brrrm, vožnja, zastavica, konfete; 8 s tišine/neuspeh → ponavljanje; posle N pokušaja polako ponovi i krene; roditeljska potvrda (palac dole levo); dodir oblačića ponavlja reč; cilj → pehar, nagrada, otključavanje; izlaz preko zupčanika + PIN; odbijen mikrofon → samo potvrda + poruka roditelju bez modala |
| [05-garaza-nagrade.md](05-garaza-nagrade.md) | Garaža i nagrade | Svaka završena staza daje nagradu po redu (traka, nalepnica, truba); dete bira u garaži; izbor se čuva |
| [06-roditeljski-deo.md](06-roditeljski-deo.md) | Roditeljski deo | Nivoi i reči (tekst, slika fajl/kamera/emoji, snimak glasa, lista za prolaz, CRUD + preuređivanje); podešavanja (ime auta, ime deteta, osetljivost, broj pokušaja 1–5, mikrofon, PIN); napredak (danas/ukupno, brisanje uz potvrdu); backup `.trka.json`; uvoz `.gtb`; "O igri" |
| [07-nivoi.md](07-nivoi.md) | Podrazumevani nivoi i reči | 4 nivoa; vožnja bira 5 reči (najmanje uspeha prvo, bez ponavljanja zaredom); otključavanje redom + ručno; razvučena sinteza za nivo 1–2; liste "dovoljno za prolaz" |
| [08-prepoznavanje-govora.md](08-prepoznavanje-govora.md) | Prepoznavanje govora | Web Speech `sr-RS`, interim, 5 alternativa, kontinuirano s automatskim nastavkom; normalizacija; kandidati; pravila sličnosti po osetljivosti; nivo 1 tolerantan + ponovljena slova; ignorisanje dok auto govori + 600 ms; svaki pokušaj u statistiku |
| [09-zvuk-grafika.md](09-zvuk-grafika.md) | Zvuk i grafika | SVG auto (oči trepću, osmeh, broj 7, gume se vrte); vedra staza; Web Audio zvuci (motor, truba, tink, fanfara), umerena jačina; dodirni elementi ≥ 64 px, bez teksta u dečjem delu; uspravno i položeno |
| [10-format-gtb.md](10-format-gtb.md) | Format `.gtb` | JSON šema Govornog trenera; uvoz `speechCards` (+ opciono `easyCards`); data URL ili http(s); neispravan fajl → jasna poruka, bez izmena |
| [11-isporuka-provera.md](11-isporuka-provera.md) | Isporuka i provera | CI na PR (lint, unit, e2e); deploy na Pages na push u `develop`; `scripts/verify.sh`; obavezni E2E scenariji; PWA manifest, service worker, ikonica |
| [12-milestones.md](12-milestones.md) | Milestone-i | Osnova → Igra → Roditeljski deo → Nagrade i napredak → Doterivanje |

## Van opsega (doslovno iz PRD-a, bez zahteva za implementaciju)

## 10. Van opsega

- Nalozi, server, sinhronizacija između uređaja.
- Ocenjivanje izgovora po glasovima ili bilo kakva dijagnostika.
- Prodavnica, reklame, kupovine.
- Prevod na druge jezike.
