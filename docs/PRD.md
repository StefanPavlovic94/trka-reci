# PRD: Trka reči — igra za podsticanje govora (3+ godine)

## 1. Svrha

Igra za telefon u kojoj crveni trkački auto izgovori reč, a dete je ponovi.
Kad dete ponovi (ili roditelj potvrdi pokušaj), auto vozi do sledeće zastavice.
Cilj je da dete **pokušava da govori** kroz igru. Igra nagrađuje pokušaj, ne
savršen izgovor, i dete nikad ne kažnjava.

Korisnici:
- **Dete** (oko 3 godine) igra, uz roditelja pored sebe. Ne čita.
- **Roditelj** podešava reči i snima svoj glas, prati napredak i potvrđuje pokušaje.

Igra je dodatak vežbama, ne zamena za logopeda. Ta rečenica mora da stoji na
ekranu "O igri" u roditeljskom delu.

## 2. Ograničenja (obavezna)

- **Originalna grafika i likovi.** Glavni lik je originalan crveni trkački auto
  s očima i brojem na boku. Podrazumevano ime je "Kiki", a roditelj ga može
  promeniti. Ne sme da liči na likove iz postojećih filmova ili igara niti da
  koristi njihova imena, logotipe, zvuke ili muziku. Sva grafika se crta u kodu
  (SVG ili canvas), a zvuci se generišu (Web Audio), bez preuzetih fajlova.
- **Privatnost.** Ime deteta, snimci, slike i statistika čuvaju se samo na
  uređaju (IndexedDB i localStorage). Nema servera, analitike, kolačića
  trećih strana ni slanja podataka bilo kuda, osim što prepoznavanje govora
  koristi ugrađeni servis browsera. U kodu i repou nema imena deteta.
- **Platforma.** Statička web aplikacija (PWA) koja radi na Chrome-u za
  Android, uz ispravan prikaz i na Safariju za iOS. Hostuje se na GitHub
  Pages i radi offline posle prvog učitavanja, osim prepoznavanja govora.
- **Jezik.** Ceo interfejs je na srpskom (latinica), i prepoznavanje govora
  koristi `sr-RS`.
- **Testabilnost.** Logika igre (napredak, nivoi, poređenje reči, pokušaji,
  statistika) mora da bude odvojena od iscrtavanja i pokrivena unit testovima.
  Prepoznavanje govora, sinteza govora i audio idu iza interfejsa koji se u
  testovima zamenjuju lažnim implementacijama. E2E testovi u headless browseru
  igraju kompletnu stazu sa lažnim prepoznavanjem govora.
- **Preporučeni stack** (arhitekta sme da odstupi uz obrazloženje):
  TypeScript i Vite, Vitest za unit testove, Playwright za e2e testove.
  Nema backend-a.

## 3. Ekrani

### 3.1 Početni ekran (dete)
- Veliki crveni auto u garaži. Ispod njega su mape staza: otključane su u
  boji, zaključane sive sa katancem.
- Dodir na otključanu stazu pokreće je.
- U gornjem desnom uglu je diskretna ikonica zupčanika za roditelja. Ulaz traži
  držanje 3 sekunde, pa PIN (podrazumevani je `1234` i menja se u podešavanjima).
  Dodir bez držanja ne radi ništa.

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

### 3.3 Garaža i nagrade
- Svaka završena staza daje jednu nagradu po redu: nova boja trake na autu,
  nalepnica (zvezda, munja, plamen, srce, broj), ili novi zvuk trube.
- U garaži dete dodirom bira šta je stavljeno na auto. Izbor se čuva.

### 3.4 Roditeljski deo
- **Nivoi i reči**: lista nivoa (vidi odeljak 4). Za svaku reč: tekst, slika
  (fajl, kamera ili podrazumevani emoji), snimak roditeljevog glasa (snimi,
  pusti, obriši) i lista "dovoljno za prolaz" (npr. za "auto": "au, ato, aut").
  Reči se mogu dodavati, menjati, brisati i preuređivati.
- **Podešavanja**: ime auta, ime deteta (koristi se samo u pohvali koju
  izgovara sinteza, npr. "Bravo, <ime>!", i samo ako je uneto), osetljivost
  prepoznavanja (strogo, srednje, tolerantno), broj pokušaja pre nego što auto
  ipak krene (1–5), da li se koristi mikrofon (ako je isključen, napreduje se
  samo roditeljskom potvrdom), PIN.
- **Napredak**: za svaku reč broj prikazivanja, broj uspeha prepoznavanjem,
  broj roditeljskih potvrda i datum poslednjeg uspeha. Lista "danas" i "ukupno".
  Dugme za brisanje statistike, uz potvrdu.
- **Backup**: izvoz i uvoz svih podešavanja, reči i statistike u jedan JSON
  fajl (`.trka.json`), uz snimke i slike kao data URL-ove.
- **Uvoz iz Govornog trenera**: uvoz `.gtb` fajla iz postojeće aplikacije
  "Govorni trener" (format u odeljku 7). Govorne kartice postaju reči
  izabranog nivoa.
- **O igri**: kratko uputstvo za roditelja i napomena o logopedu.

## 4. Nivoi (podrazumevani sadržaj)

Svaki nivo ima stazu sa 5 zastavica. Svaka vožnja nasumično bira 5 reči iz
nivoa: prvo one sa najmanje uspeha, a ista reč se ne ponavlja dvaput zaredom.
Staze se otključavaju redom, a roditelj može ručno da otključa bilo koju.

1. **Zvuci auta**: brrrm, bi-bip, uuu, aaa, iii, tu-tu (slike su emoji ili
   jednostavne SVG ikone). Ovde je prepoznavanje najtolerantnije.
2. **Slogovi i kratke reči**: ide, stop, gas, bum, auto, ajde.
3. **Reči sa slike**: mama, tata, voda, pas, maca, lopta, kuća, beba. Roditelj
   ovde dodaje i svoje reči (npr. fotografije igračaka).
4. **Dve reči**: auto ide, mama ide, crveni auto, daj vode, još gas.

Za nivo 1 i 2 sinteza govora sme da izgovara reč razvučeno ("brrrrrm").
Svaka podrazumevana reč ima listu "dovoljno za prolaz" s tipičnim dečjim
pojednostavljenjima (npr. "tata": "ta, tat, ata"; "voda": "oda, vo, voa").

## 5. Prepoznavanje govora

- Web Speech API (`SpeechRecognition` ili `webkitSpeechRecognition`), jezik
  `sr-RS`, sa privremenim rezultatima, do 5 alternativa i kontinuiranim
  slušanjem. Posle prekida se slušanje automatski nastavlja dok je auto u
  stanju "slušam".
- **Poređenje**: tekst se normalizuje (mala slova, bez dijakritika, bez
  interpunkcije). Kandidati su ceo tekst, svaka reč i svaki par susednih reči,
  iz svih alternativa. Uspeh je kad neki kandidat "liči" na reč ili na stavku
  iz liste "dovoljno za prolaz", po pravilima osetljivosti:
  - tačno poklapanje, ili kandidat sadrži ciljnu reč;
  - isti prva dva slova i dužina ≥ (0,75 strogo / 0,6 srednje / 0,5
    tolerantno) × dužina cilja, za ciljeve od 3 i više slova;
  - Levenštajnova udaljenost ≤ 1 (cilj do 5 slova) ili ≤ 2 (duži cilj; 1 za
    strogo), uz sličnost ≥ 0,84 / 0,78 / 0,72;
  - sličnost ≥ 0,9 / 0,85 / 0,8 za ciljeve do 4 slova, odnosno
    ≥ 0,86 / 0,8 / 0,75 za duže;
  - kandidati kraći od 2 slova se odbacuju.
  Nivo 1 uvek koristi tolerantna pravila i prihvata ponovljena slova
  ("brrrrm" = "brm", "biiip" = "bip").
- Dok auto govori, prepoznavanje se ignoriše, da auto ne "čuje sam sebe".
  Ignoriše se još 600 ms posle kraja snimka.
- Svaki pokušaj se beleži u statistiku (prikaz, uspeh prepoznavanjem ili
  roditeljska potvrda).

## 6. Zvuk i grafika

- Auto je SVG: zaobljena crvena karoserija, veliko vetrobransko staklo sa dva
  prijateljska oka (trepću), osmeh na braniku, broj na boku (podrazumevano 7,
  menja se u podešavanjima), crne gume koje se vrte dok vozi.
- Staza je jednostavna i vedra: nebo, brda, asfalt sa isprekidanom linijom,
  zastavice u bojama i karirani cilj.
- Zvuci se generišu Web Audio API-jem: motor (oscilator koji raste), truba,
  "tink" za zastavicu, kratka fanfara na cilju. Jačina je umerena.
- Veliki elementi za dodir (najmanje 64 px), bez teksta u dečjem delu, bez
  reklama, bez treperenja jačeg od blagog pulsa.
- Radi uspravno i položeno, a staza se prilagođava širini ekrana.

## 7. Format `.gtb` (uvoz iz Govornog trenera)

JSON objekat: `{ app: "govorni-trener", format: "gtb-json", version: 1,
speechCards: [{ id, word, imageUrl, audioUrl, passPhrases: string[], order }],
easyCards: [{ id, word, imageUrl, audioUrl, soundText, order }] }`.
`imageUrl` i `audioUrl` su data URL-ovi ili http(s) adrese. Uvoze se
`speechCards` (reč, slika, snimak, lista za prolaz), a opcionalno i
`easyCards` (reč, slika, snimak). Neispravan fajl daje jasnu poruku i ne
menja postojeće podatke.

## 8. Isporuka i provera

- GitHub Actions: na svaki PR se pokreću lint, unit i e2e testovi. Na push u
  `develop` build se objavljuje na GitHub Pages, da roditelj može da proba na
  telefonu posle svakog milestone-a.
- `scripts/verify.sh` pokreće sve provere lokalno (install, lint, tipovi, unit
  i e2e testovi).
- E2E testovi bar ovo pokrivaju: cela staza sa lažnim prepoznavanjem
  (5 uspeha, pa pehar, pa otključana sledeća staza); staza samo uz
  roditeljske potvrde; neuspeli pokušaji vode do toga da auto ipak krene posle
  N pokušaja; ulaz u roditeljski deo traži držanje i PIN; dodavanje reči sa
  snimkom; izvoz i ponovni uvoz backupa; uvoz `.gtb` primera; odbijen
  mikrofon.
- PWA: manifest (sa ispravnim `start_url`), service worker za offline rad i
  ikonica (crveni auto, nacrtan u kodu ili kao SVG u repou).

## 9. Milestone-i

1. **Osnova**: projekat, CI, Pages deploy, logika igre i poređenje reči sa
   testovima, statična staza sa autom.
2. **Igra**: tok zastavica, sinteza ili snimak, prepoznavanje, pokušaji,
   roditeljska potvrda, cilj i otključavanje.
3. **Roditeljski deo**: PIN, reči po nivoima, snimanje glasa, slike,
   podešavanja.
4. **Nagrade i napredak**: garaža, nagrade, statistika, backup i uvoz `.gtb`.
5. **Doterivanje**: PWA i offline, animacije i zvuci, pristupačnost,
   orijentacija ekrana.

## 10. Van opsega

- Nalozi, server, sinhronizacija između uređaja.
- Ocenjivanje izgovora po glasovima ili bilo kakva dijagnostika.
- Prodavnica, reklame, kupovine.
- Prevod na druge jezike.
