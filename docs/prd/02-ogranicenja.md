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

