# Arhitektura — Trka reči

Ovo je izvor istine za sve agente (developere i reviewere). PRD je u `docs/prd/`
(indeks: `docs/prd/index.md`), odluke u `docs/decisions/`, plan u `docs/plan.yaml`.
Ako se ovaj dokument i kod razilaze, važi ovaj dokument dok ga neki task eksplicitno ne
izmeni (izmena arhitekture = izmena ovog fajla u istom PR-u + ADR ako je značajna).

---

## 1. Kontekst i ciljevi

Statička PWA igra za dete od ~3 godine: crveni trkački auto **Kiki** izgovori reč, dete je
ponovi, auto vozi do sledeće zastavice. Nagrađuje se **pokušaj**; igra nikad ne kažnjava.
Roditelj (iza "kapije" držanje 3 s + PIN) podešava reči, snima glas, prati napredak,
pravi backup i uvozi `.gtb` iz aplikacije "Govorni trener".

Ciljevi:
1. Igra radi na Chrome-u za Android (primarno) i ispravno se prikazuje na Safariju za iOS.
2. Nema servera: sve je na uređaju; hostuje se na GitHub Pages (`/trka-reci/`), radi offline
   posle prvog učitavanja (osim prepoznavanja govora, koje koristi servis browsera).
3. Logika igre je čist TypeScript bez DOM-a, pokrivena unit testovima; govor i audio su iza
   interfejsa (portova) i u testovima se zamenjuju lažnim implementacijama.
4. E2E testovi u headless Chromium-u igraju kompletnu stazu sa lažnim prepoznavanjem govora.

### 1.1 Nefunkcionalni zahtevi (iz PRD-a)

| Oblast | Zahtev | Kako ga ispunjavamo |
|---|---|---|
| Privatnost | Podaci samo na uređaju; bez servera, analitike, kolačića trećih strana; u repou nema imena deteta | IndexedDB + localStorage; CSP `<meta>`; nema zavisnosti koje šalju podatke; E2E test da nema zahteva ka drugim origin-ima (T-041); u testovima i fixture-ima koristiti samo placeholder ime `Dete Test` |
| Offline | Radi posle prvog učitavanja | `vite-plugin-pwa` (Workbox) precache celog build-a |
| Platforma | Chrome Android, Safari iOS | Web Speech sa `webkit` prefiksom, MediaRecorder sa izborom MIME tipa, audio "unlock" na prvi dodir, CSS `dvh` + safe-area |
| Jezik | Ceo UI srpski latinica, `sr-RS` | Svi stringovi u `src/ui/strings.ts`; `lang="sr-Latn-RS"` na `<html>` |
| Dete | Bez teksta u dečjem delu, dodirni elementi ≥ 64 px, bez treperenja jačeg od blagog pulsa, bez reklama | Dečji ekrani samo SVG/emoji; CSS var `--touch-min: 64px`; animacije puls ≤ 1 Hz (`tests/infra/flicker.test.ts`: svaka ponavljajuća animacija svetline/boje u `src/` traje ≥ 1 s, samo `animation` skraćenica), `prefers-reduced-motion` (bez njihanja, guma, pulsa, konfeta i tranzicija vožnje) |
| Bez kazne | Nema crvenog X, tužnih zvukova, oduzimanja | Ne postoji "fail" vizuelni ni zvučni asset; reducer nema "greška" ishod, samo `fallback` |
| Performanse | Glatko na prosečnom Android telefonu | Preact (mali bundle, cilj < 150 KB gzip JS), CSS transform animacije, bez teških biblioteka; slike se smanjuju na ≤ 512 px pri uvozu |
| Testabilnost | Logika odvojena; e2e sa lažnim govorom | `src/core/**` bez DOM-a; portovi u `src/platform/ports.ts`; lažni Web Speech API kroz Playwright `addInitScript` |
| Originalnost | Originalan lik, bez preuzetih fajlova | Sva grafika SVG u kodu, svi zvuci Web Audio sinteza; nema slika/audio fajlova u repou osim `public/icon.svg` koji je nacrtan ručno u SVG-u |

---

## 2. Tech stack

| Izbor | Razlog |
|---|---|
| **TypeScript 5 (strict)** | Preporučen u PRD-u; tipovi za model podataka i ugovore. |
| **Vite** (`base: "/trka-reci/"`) | Preporučen u PRD-u; brz build statičke aplikacije; GitHub Pages podputanja. |
| **Preact 10 + JSX (hooks)** | UI ima ~12 ekrana i forme; Preact je React-kompatibilan i ~4 KB. Vidi ADR-0001. |
| **@preact/signals** | Jednostavno deljeno stanje (podešavanja, napredak, roditeljska sesija) bez Redux-a. |
| **idb** | Tanak, dobro podržan Promise wrapper za IndexedDB. Vidi ADR-0003. |
| **vite-plugin-pwa** (Workbox, `generateSW`) | Standardan način za manifest + service worker u Vite-u. Vidi ADR-0007. |
| **Vitest** (+ `happy-dom` za komponente, `fake-indexeddb` za storage) | Preporučen u PRD-u. |
| **@testing-library/preact** | Testovi komponenti gde ima smisla (forme, PIN pad). |
| **Playwright** (`@playwright/test`, Chromium, mobilni viewport) | Preporučen u PRD-u; `addInitScript` za lažni govor. |
| **ESLint (flat config) + typescript-eslint + eslint-plugin-react-hooks, Prettier** | Lint i format u CI. |
| **@resvg/resvg-js** (devDependency) | Generisanje PNG ikonica iz `public/icon.svg` pri build-u (Android/iOS traže PNG). |
| **Node 22 LTS**, npm, `package-lock.json` commitovan | Dostupno lokalno i u Actions. |

Nema backend-a. Nema CSS frameworka (običan CSS sa CSS varijablama, fajl po ekranu/komponenti).
Nema router biblioteke (mali hash router, ADR-0002).

---

## 3. Struktura foldera

```
.
├── index.html                  # <html lang="sr-Latn-RS">, CSP meta, #app
├── vite.config.ts              # base "/trka-reci/", preact, pwa, vitest config
├── playwright.config.ts
├── eslint.config.js, .prettierrc, tsconfig.json
├── tsconfig.node.json          # tipovi za config fajlove, e2e/ i tests/ (Node)
├── public/icon.svg             # ikonica (crveni auto), nacrtana u SVG-u
├── scripts/
│   ├── verify.sh               # sve provere lokalno (kapija za svaki task)
│   └── gen-icons.mjs           # icon.svg -> public/generated/ PNG 192/512/180 (prebuild)
├── .github/workflows/
│   ├── ci.yml                  # PR: lint, typecheck, unit, build, e2e
│   └── deploy.yml              # push develop: build -> GitHub Pages
├── src/
│   ├── main.tsx                # bootstrap: kreira adaptere i repo, renderuje <App>
│   ├── app/
│   │   ├── App.tsx             # router -> ekran
│   │   ├── router.ts           # hash router (parseRoute, navigate)
│   │   ├── services.ts         # AppServices (DI kontejner) + ServicesContext
│   │   ├── bootstrap.ts        # start: otvori repo (fallback Memory), seed, loadState
│   │   └── state.ts            # signali: settings, progress, wordCounts, garage, parentSession
│   ├── core/                   # ČISTA LOGIKA: bez DOM-a, bez window, bez Date.now() (vreme se prosleđuje)
│   │   ├── model.ts            # svi domenski tipovi (sekcija 5)
│   │   ├── content/defaultContent.ts   # 4 nivoa i podrazumevane reči (sekcija 5.3)
│   │   ├── text/normalize.ts   # normalizacija, transliteracija ćirilice, collapseRepeats
│   │   ├── text/levenshtein.ts
│   │   ├── matching/matcher.ts # poređenje reči (sekcija 7)
│   │   ├── race/wordPicker.ts  # izbor 5 reči za vožnju
│   │   ├── race/rng.ts         # seeded rng (mulberry32), randomInt, shuffle
│   │   ├── race/raceMachine.ts # reducer toka staze (sekcija 8)
│   │   ├── progress/progress.ts# otključavanje staza
│   │   ├── rewards/rewards.ts  # katalog nagrada i dodela po redu
│   │   ├── stats/stats.ts      # beleženje i agregacija (danas/ukupno)
│   │   ├── settings/settings.ts# podrazumevana podešavanja + validacija
│   │   ├── backup/backupFormat.ts  # .trka.json: build/parse/validate (bez Blob-ova; data URL stringovi)
│   │   └── gtb/gtbFormat.ts    # .gtb: parse/validate/mapiranje u reči
│   ├── platform/               # portovi i browser adapteri
│   │   ├── ports.ts            # interfejsi (sekcija 6)
│   │   ├── clock.ts            # BrowserClock sa timeScale
│   │   ├── speech/webSpeechRecognizer.ts
│   │   ├── speech/speechSynth.ts
│   │   ├── audio/audioContext.ts   # deljeni AudioContext + unlock na prvi gest
│   │   ├── audio/sfx.ts            # generisani zvuci
│   │   ├── audio/clipPlayer.ts     # puštanje snimaka (HTMLAudioElement)
│   │   ├── audio/recorder.ts       # MediaRecorder
│   │   ├── media/imageResize.ts    # File -> Blob ≤ 512 px
│   │   ├── media/dataUrl.ts        # Blob <-> data URL
│   │   └── fakes/                  # lažne implementacije portova za unit testove
│   ├── storage/
│   │   ├── repository.ts       # interfejs Repository (sekcija 5.4), DEFAULT_GARAGE, zajednički helperi
│   │   ├── repository.contract.ts # zajednički testovi za obe implementacije
│   │   ├── idbRepository.ts    # IndexedDB implementacija
│   │   ├── memoryRepository.ts # in-memory (testovi)
│   │   ├── settingsStore.ts    # localStorage za Settings
│   │   └── seed.ts             # upis podrazumevanog sadržaja pri prvom pokretanju
│   ├── game/
│   │   └── raceController.ts   # izvršava efekte reducer-a preko portova
│   └── ui/
│       ├── strings.ts          # SVI tekstovi interfejsa (srpski latinica)
│       ├── theme.css           # CSS varijable (boje, --touch-min)
│       ├── components/         # Car, Track, trackLayout, camera, RaceStage, Flag, Bubble, Confetti, Trophy, HoldButton,
│       │                       # PinPad, ParentGate, MicBanner, WordImage, BackButton...
│       └── screens/
│           ├── HomeScreen.tsx, RaceScreen.tsx, GarageScreen.tsx
│           └── parent/ ParentHome, LevelsScreen, LevelWordsScreen, WordEditor,
│                       SettingsScreen, ProgressScreen, BackupScreen, AboutScreen
├── tests/infra/                # testovi infrastrukture: lint granice slojeva, verify.sh, ci.yml, deploy.yml,
│                               # playwright.config, privatnost (bez analitike/spoljnih skripti/fontova), treperenje CSS animacija
├── e2e/
│   ├── support/fakes.ts        # init script: lažni SpeechRecognition, speechSynthesis, config
│   ├── support/helpers.ts      # enterParent(), startLevel(), sayWord(), ...
│   ├── fixtures/primer.gtb     # primer Govornog trenera (izmišljen sadržaj)
│   └── *.spec.ts
└── docs/ (prd/, decisions/, architecture.md, plan.yaml)
```

Unit testovi stoje **pored koda**: `foo.ts` → `foo.test.ts` (ili `.test.tsx`). Izuzetak su testovi
konfiguracije/infrastrukture (koji nemaju modul u `src/`): oni su u `tests/infra/`.

Pravila zavisnosti između slojeva (proverava ih review; lint pravilo `no-restricted-imports`
u T-001):
- `core/` ne uvozi ništa iz `platform/`, `storage/`, `game/`, `ui/`, `app/`.
- `platform/` i `storage/` uvoze samo `core/` (tipove i čiste konstante/funkcije, npr. `DEFAULT_PROGRESS`, `sanitizeSettings`).
- `game/` uvozi `core/` i `platform/ports.ts` (ne konkretne adaptere).
- `ui/` uvozi sve, ali konkretne adaptere dobija kroz `AppServices` (context), ne direktnim importom.
- Samo `main.tsx` instancira konkretne adaptere.

---

## 4. Komponente i odgovornosti

| Komponenta | Odgovornost | Ne radi |
|---|---|---|
| `core/matching` | Da li prepoznati tekst "liči" na reč | Ne zna za Web Speech |
| `core/race/raceMachine` | Ceo tok staze kao čist reducer `(state, event) → {state, effects}` | Ne pokreće timere ni zvuk; samo vraća efekte |
| `core/race/wordPicker` | Bira 5 reči za vožnju | |
| `core/stats`, `core/progress`, `core/rewards`, `core/settings` | Čista pravila nad podacima | Ne čitaju storage |
| `core/backup`, `core/gtb` | Parsiranje/validacija/građenje JSON formata | Ne rade sa Blob/File (to radi UI sloj preko `platform/media`) |
| `game/raceController` | Drži stanje staze, prosleđuje događaje reducer-u, izvršava efekte preko portova, piše statistiku/napredak kroz `Repository`, objavljuje stanje UI-ju (signal) | Ne crta |
| `platform/*` | Adapteri prema browser API-jima | Bez poslovnih pravila |
| `storage/*` | Trajno čuvanje | Bez poslovnih pravila |
| `ui/screens/*` | Ekrani, rukovanje dodirom, prikaz stanja | Bez pravila igre (pitaju `core`/`controller`) |

---

## 5. Model podataka

### 5.1 Tipovi (`src/core/model.ts`)

```ts
export type LevelId = 'l1' | 'l2' | 'l3' | 'l4';
export type Sensitivity = 'strict' | 'medium' | 'tolerant';

export interface Level {
  id: LevelId;
  order: number;                // 1..4
  name: string;                 // samo za roditeljski deo
  color: string;                // boja mape staze na početnom ekranu
  matchMode: 'sounds' | 'words';// 'sounds' = nivo 1: uvek tolerantno + collapseRepeats
  stretchTts: boolean;          // nivo 1 i 2: sinteza razvlači reč
}

export type WordImage =
  | { kind: 'emoji'; emoji: string }        // podrazumevano
  | { kind: 'media'; mediaId: string };     // fajl/kamera, Blob u IndexedDB

export interface Word {
  id: string;                   // podrazumevane: stabilni id-jevi ('l1-brrrm'); nove: crypto.randomUUID()
  levelId: LevelId;
  text: string;                 // npr. "auto"
  passPhrases: string[];        // "dovoljno za prolaz"
  order: number;                // redosled u nivou (0..n-1, gusto)
  image: WordImage;
  recordingId?: string;         // MediaRecord.id snimka roditeljevog glasa
}

export interface MediaRecord {
  id: string;
  kind: 'image' | 'audio';
  mimeType: string;
  blob: Blob;
  createdAt: string;            // ISO
}

export interface Settings {
  carName: string;              // podrazumevano "Kiki"
  carNumber: number;            // 0..99, podrazumevano 7
  childName: string;            // podrazumevano "" (samo za pohvalu u sintezi)
  sensitivity: Sensitivity;     // podrazumevano 'medium'
  maxAttempts: number;          // 1..5, podrazumevano 3
  micEnabled: boolean;          // podrazumevano true
  pin: string;                  // 4–6 cifara, podrazumevano "1234"
}

export interface Progress {
  unlockedLevelIds: LevelId[];  // podrazumevano ['l1']
  completedRaces: number;       // ukupno završenih vožnji (određuje sledeću nagradu)
}

export type RewardKind = 'stripe' | 'sticker' | 'horn';
export interface Reward { id: string; kind: RewardKind; value: string } // value: boja / id nalepnice / id trube

export interface Garage {
  earnedRewardIds: string[];    // po redu dobijanja
  stripe: string | null;        // reward id ili null
  sticker: string | null;
  horn: string;                 // 'horn-basic' (uvek dostupna) ili reward id
}

export interface StatBucket {   // jedan red po (reč, lokalni dan)
  wordId: string;
  date: string;                 // 'YYYY-MM-DD' lokalno vreme uređaja
  shown: number;                // prikazivanja (1 po zastavici)
  recognized: number;           // uspesi prepoznavanjem
  confirmed: number;            // roditeljske potvrde
  lastSuccessAt: string | null; // ISO
}
export interface WordStats { wordId: string; shown: number; recognized: number; confirmed: number; lastSuccessAt: string | null }

// Definisani u core jer ih koristi raceMachine; platform/ports.ts ih re-eksportuje (ADR-0012).
export type SfxName = 'engine' | 'engineSoft' | 'tink' | 'joy' | 'fanfare' | 'horn-basic' | 'horn-high' | 'horn-low' | 'horn-melody';
export type RecognizerError = 'not-allowed' | 'unsupported' | 'network' | 'other';
```

### 5.2 Gde se šta čuva

| Podatak | Gde | Ključ / store |
|---|---|---|
| `Settings` | localStorage | `trka.settings` (JSON; nepoznata/neispravna polja → podrazumevana vrednost preko `core/settings.sanitizeSettings`) |
| `Progress` | IndexedDB `meta` | ključ `progress` |
| `Garage` | IndexedDB `meta` | ključ `garage` |
| Oznaka da je seed urađen | IndexedDB `meta` | ključ `seeded` (`{ version: 1 }`) |
| Reči | IndexedDB `words` | keyPath `id`, index `byLevel` (`levelId`) |
| Slike i snimci | IndexedDB `media` | keyPath `id` (Blob) |
| Statistika | IndexedDB `stats` | keyPath `[wordId, date]`, index `byWord` |
| Roditeljska sesija | samo u memoriji (signal) | — |

Ime baze: `trka-reci`, verzija šeme `1`. Nivoi (`Level`) su **fiksni** u kodu
(`defaultContent.ts`) i ne čuvaju se u bazi; PRD ne traži dodavanje nivoa.

### 5.3 Podrazumevani sadržaj (`defaultContent.ts`)

Nivoi:

| id | order | name | color | matchMode | stretchTts |
|---|---|---|---|---|---|
| l1 | 1 | Zvuci auta | `#FFC107` | sounds | true |
| l2 | 2 | Slogovi i kratke reči | `#4CAF50` | words | true |
| l3 | 3 | Reči sa slike | `#2196F3` | words | false |
| l4 | 4 | Dve reči | `#9C27B0` | words | false |

Reči (id = `<nivo>-<ascii tekst bez razmaka i crtica>`, npr. `l1-bibip`, `l4-autoide`, `l3-kuca`):

| Nivo | Tekst | Emoji | Dovoljno za prolaz |
|---|---|---|---|
| l1 | brrrm | 🏎️ | brm, brum, bum, mrm, brr |
| l1 | bi-bip | 📯 | bip, bibip, pip, bibi |
| l1 | uuu | 🚓 | uu, hu, vu, uh |
| l1 | aaa | 😮 | aa, ah, ha, ja |
| l1 | iii | 🐭 | ii, hi, ih, ji |
| l1 | tu-tu | 🚂 | tutu, tu, du du, dudu |
| l2 | ide | 🚶 | de, ie, ite |
| l2 | stop | 🛑 | top, sop, to, tob |
| l2 | gas | ⛽ | ga, das, ka, kas |
| l2 | bum | 💥 | bu, mum, pum |
| l2 | auto | 🚗 | au, ato, aut, ao |
| l2 | ajde | 👋 | ade, aje, ajd, ae |
| l3 | mama | 👩 | ma, mam, ama |
| l3 | tata | 👨 | ta, tat, ata |
| l3 | voda | 💧 | oda, vo, voa |
| l3 | pas | 🐶 | pa, as, ps |
| l3 | maca | 🐱 | aca, ma, mata, maka |
| l3 | lopta | ⚽ | opta, lota, pota, opa, lopa |
| l3 | kuća | 🏠 | uca, kuta, tuca, ku |
| l3 | beba | 👶 | eba, be, bea, baba |
| l4 | auto ide | 🚗💨 | ato ide, auto de, ato de, auto |
| l4 | mama ide | 👩🚶 | mama de, ama ide, mama |
| l4 | crveni auto | 🔴🚗 | ceveni auto, crveni ato, veni auto, auto |
| l4 | daj vode | 💧🤲 | daj ode, da vode, aj vode, daj voe |
| l4 | još gas | ⛽⛽ | jos ga, jo gas, os gas, gas |

API modula: `LEVELS: readonly Level[]`, `getLevel(id): Level` (baca grešku za nepoznat id),
`nextLevel(id): Level | undefined` (sledeći po `order`; posle `l4` → `undefined`), `DEFAULT_WORDS: readonly Word[]`
(zamrznuto — pre izmene napraviti kopiju; `order` 0..n-1 po nivou).

Seed (`storage/seed.ts`, `seedDefaults(repo)`): pri pokretanju, ako `meta.seeded` ne postoji, upiši sve
podrazumevane reči, `Progress` (`['l1']`, 0) i `Garage` (`DEFAULT_GARAGE`: prazan, `horn: 'horn-basic'`) —
sve zajedno sa oznakom `seeded` u **jednoj** transakciji (`repo.seedOnce`, ADR-0014).
Obrisane podrazumevane reči se **ne** vraćaju pri sledećem pokretanju.

Start aplikacije (`app/bootstrap.ts`, poziva ga `main.tsx`): `IdbRepository.open()` → `seedDefaults` →
`loadState` (signali `settings` iz `settingsStore`, `progress` i `wordCounts` — broj reči po nivou — iz
repo-a) → render. Ako IndexedDB ne radi (otvaranje/seed/čitanje baci grešku), koristi se
`MemoryRepository` (igra radi, podaci se ne čuvaju) uz `console.error`. Početni ekran zaključava nivo za
koji `isPlayable(progress, id, wordCounts[id])` nije tačno. Ko menja reči (roditeljski deo, uvoz) posle
upisa poziva `refreshWordCounts(repo)`.
`main.tsx` pravi i platformske servise (`BrowserClock`, `createSpeechSynth`, `createClipPlayer`, `createRecorder`…) i predaje ih
kao `BootstrapDeps.platform` (`PlatformServices = Omit<AppServices, 'repo' | 'settingsStore'>`); `bootstrap`
ih bez izmene stavlja u `AppServices` (novi servisi — recognizer, sfx — dodaju se samo u `AppServices` i `main.tsx`).

### 5.4 Repository (`src/storage/repository.ts`)

```ts
export interface Repository {
  // reči
  listWords(levelId: LevelId): Promise<Word[]>;          // sortirano po order
  getWord(id: string): Promise<Word | undefined>;
  saveWord(word: Word): Promise<void>;                   // insert ili update
  deleteWord(id: string): Promise<void>;                 // briše i njegovu sliku/snimak iz media i njegovu statistiku
  reorderWords(levelId: LevelId, orderedIds: string[]): Promise<void>;
  // media
  putMedia(rec: MediaRecord): Promise<void>;
  getMedia(id: string): Promise<MediaRecord | undefined>;
  deleteMedia(id: string): Promise<void>;
  // meta
  getProgress(): Promise<Progress>;  saveProgress(p: Progress): Promise<void>;
  getGarage(): Promise<Garage>;      saveGarage(g: Garage): Promise<void>;
  // statistika
  addStat(wordId: string, date: string, delta: { shown?: number; recognized?: number; confirmed?: number }, successAt?: string): Promise<void>;
  listStats(): Promise<StatBucket[]>;
  clearStats(): Promise<void>;
  // backup: zamena SVEGA u jednoj IndexedDB transakciji (sve ili ništa); postavlja i meta.seeded
  exportAll(): Promise<RepositorySnapshot>;
  replaceAll(snapshot: RepositorySnapshot): Promise<void>;
  // .gtb uvoz (ADR-0017): upis (insert ili update) prosleđenih media i reči u jednoj transakciji (sve ili ništa)
  importWords(words: Word[], media: MediaRecord[]): Promise<void>;
  // prvo pokretanje (ADR-0014): ako meta.seeded ne postoji, upiše data + seeded u jednoj transakciji → true
  seedOnce(data: SeedData): Promise<boolean>;
}
export interface RepositorySnapshot { words: Word[]; media: MediaRecord[]; stats: StatBucket[]; progress: Progress; garage: Garage }
export interface SeedData { words: Word[]; progress: Progress; garage: Garage }
```

Precizno ponašanje (proverava contract):
- Repo nikad ne deli objekte sa pozivaocem (kopije na ulazu i izlazu). `getProgress`/`getGarage` bez upisa vraćaju
  kopiju `DEFAULT_PROGRESS` / `DEFAULT_GARAGE`.
- `reorderWords`: id-jevi iz liste dobijaju `order` 0..k-1, reči nivoa kojih nema u listi idu iza (zadržavaju
  relativni redosled), nepoznati id-jevi i id-jevi drugog nivoa se ignorišu — `order` ostaje gust.
- `addStat`: nedostajući delta = 0; ako je prosleđen `successAt`, postaje `lastSuccessAt` (zadržava se noviji).
- `replaceAll`: neuspeh bilo kog upisa (npr. zapis bez ključa) poništava celu transakciju — stari podaci ostaju.
  Postavlja `meta.seeded`, da seed na sledećem startu ne bi pregazio uvezeni backup.
- `importWords`: upisuje samo prosleđene zapise (ostale reči, media, statistika i meta ostaju); zapis bez ispravnog
  ključa obara celu transakciju — ništa nije upisano. Prazne liste su dozvoljene.

`settingsStore.ts`: `SettingsStore { load(): Settings; save(s): Settings }`; `load` nikad ne baca (prazan, pokvaren
JSON ili nedostupan localStorage → `DEFAULT_SETTINGS` kroz `sanitizeSettings`); `save` čuva sanitizovana
podešavanja i vraća ih (greška pisanja, npr. kvota, propagira se pozivaocu).

`MemoryRepository` i `IdbRepository` moraju proći **isti** paket testova
(`repository.contract.ts`, pokreće se nad obe; IDB preko `fake-indexeddb`).

---

## 6. Portovi (`src/platform/ports.ts`)

```ts
export interface Clock {
  now(): number;                                         // ms
  setTimeout(fn: () => void, ms: number): number;        // ms se množi sa timeScale u BrowserClock
  clearTimeout(id: number): void;
}

export type { RecognizerError } from '../core/model'; // 'not-allowed' | 'unsupported' | 'network' | 'other'; ADR-0012
export interface SpeechRecognizer {
  readonly supported: boolean;
  start(): void;                       // idempotentno; lang 'sr-RS', continuous, interimResults, maxAlternatives 5
  stop(): void;                        // idempotentno; isključuje automatski restart
  onResult: ((alternatives: string[], isFinal: boolean) => void) | null;
  onError: ((e: RecognizerError) => void) | null;
}

export interface SpeakOptions { slow?: boolean; stretch?: boolean }
export interface SpeechSynth {
  speak(text: string, opts?: SpeakOptions): Promise<void>;   // resolve na kraju (ili na grešku/timeout)
  cancel(): void;
}

export interface ClipPlayer {                // snimci roditeljevog glasa
  play(blob: Blob, opts?: { slow?: boolean }): Promise<void>; // resolve na 'ended' (ili grešku)
  stop(): void;
}

export type { SfxName } from '../core/model';   // definisan u core (reducer ga emituje), ADR-0012
export interface Sfx { play(name: SfxName): Promise<void>; unlock(): void }

export type RecorderError = 'not-allowed' | 'unsupported' | 'failed';   // poruka Error-a kojim start() odbija
export interface Recorder {
  readonly supported: boolean;
  start(): Promise<void>;              // baca 'not-allowed' ako nema dozvole ('unsupported', 'failed')
  stop(): Promise<{ blob: Blob; mimeType: string }>;   // posle auto-stopa vraća taj snimak
  onAutoStop: (() => void) | null;     // sam stao posle 10 s (ADR-0016)
}

export interface ImageResizer {        // slika reči iz fajla/kamere (T-025)
  resize(file: Blob): Promise<Blob>;   // JPEG ≤ 512 px po dužoj strani; odbija ako se ne može dekodirati
}
```

Adapteri — ključna pravila:
- **webSpeechRecognizer**: `window.SpeechRecognition ?? window.webkitSpeechRecognition`;
  ako ne postoji → `supported=false`, `start()` odmah emituje `onError('unsupported')`.
  Na `end` događaj, ako `stop()` nije pozvan, ponovo pozovi `start()` (automatski nastavak;
  max 1 restart po 250 ms da se izbegne petlja). Mapiranje grešaka: `not-allowed`,
  `service-not-allowed` → `not-allowed`; `network` → `network`; `no-speech`, `aborted` → ignorisati;
  ostalo → `other`. `onResult` dobija sve alternative **poslednjeg** rezultata u `event.results`.
- **speechSynth**: glas — prvi sa `lang` `sr-RS`, pa `sr*`, pa `hr*`/`bs*`, inače bez glasa uz
  `utterance.lang='sr-RS'`. `rate`: 0.9 normalno, 0.6 kad je `slow`. `stretch` primenjuje
  `core/text/normalize.stretchForTts` (npr. "brrrm" → "brrrrrm", "bum" → "buuum"). Ako `end` ne stigne
  za `max(3000, 400 ms × broj slova)`, resolve (Android ponekad ne šalje `end`).
- **clipPlayer**: `HTMLAudioElement` + `URL.createObjectURL`; `slow` → `playbackRate=0.75`,
  `preservesPitch=true`; revoke URL posle kraja.
- **sfx**: jedan deljeni `AudioContext` (`audio/audioContext.ts`), master gain 0.3; `unlock()` se
  zove na prvi `pointerdown` u aplikaciji (`resume()`), zbog iOS-a. Zvuci su sintetizovani
  oscilatorima (motor = sawtooth 60→180 Hz kroz lowpass, traje koliko i vožnja `TIMING.driveMs` = 1,5 s; `engineSoft` = sine, upola tiše;
  `tink` = sine 1800 Hz kratko; `joy` = 3 rastuća tona; `fanfare` = kratka 4-tonska melodija;
  trube = različite kombinacije tonova). Bez tužnih/silaznih "neuspeh" zvukova.
- **recorder**: MIME tip prvi podržan od `audio/webm;codecs=opus`, `audio/mp4`, `audio/webm`;
  automatski stop posle 10 s (`onAutoStop`, ADR-0016).
- **BrowserClock**: `timeScale` = `window.__TRKA_E2E__?.timeScale ?? 1` (samo e2e postavlja; vidi §11.3).
  Čita se pri svakom `setTimeout` pozivu; vrednost koja nije konačan broj > 0 → 1. `now()` se ne skalira.

Detalji adaptera (T-013):
- Adapteri su fabrike sa ubrizganim browser zavisnostima, da se testiraju bez globalnih mock-ova:
  `createSpeechSynth({ synthesis, Utterance, clock })` (+ `browserSpeechDeps(clock)`),
  `createClipPlayer({ createAudio, urls })` (+ `browserClipPlayerDeps()`), `new BrowserClock(win = window)`.
- **speechSynth**: glas se bira pri svakom `speak` (Chrome učitava glasove asinhrono); oznaka jezika se
  normalizuje (`sr_RS` → `sr-rs`); sa izabranim glasom `utterance.lang = voice.lang`. Timeout ide kroz `Clock`
  (skaliran u e2e), broje se slova izgovorenog (razvučenog) teksta. Bez `speechSynthesis` ili kad `speak` baci
  izuzetak → resolve odmah. `cancel()` poziva `speechSynthesis.cancel()` i sam resolve-uje sve nedovršene
  `speak` pozive. Promise nikad ne odbija.
- **clipPlayer**: postavlja i `defaultPlaybackRate` (učitavanje medija vraća `playbackRate` na default);
  nova `play()` zaustavlja prethodni snimak; resolve i revoke URL-a na `ended`, `error`, odbijen `play()`
  (autoplay) ili `stop()`. Promise nikad ne odbija.

Detalji adaptera (T-014):
- **webSpeechRecognizer**: `createWebSpeechRecognizer({ Recognition, clock })` + `browserRecognizerDeps(clock, win = window)`
  (`Recognition = win.SpeechRecognition ?? win.webkitSpeechRecognition`). Jedna instanca se pravi pri prvom `start()` i
  koristi za sve restarte i kasnije startove. Restart na `end` ide najranije `RESTART_INTERVAL_MS = 250` ms posle
  prethodnog `start()` instance (čekanje kroz `Clock`, pa je u e2e skalirano). `start()` dok sesija posle `stop()` još
  nije poslala `end` ne zove `start()` instance (Chrome bi bacio `InvalidStateError`), nego se sesija pokreće na `end`.
  Posle `stop()` se rezultati i greške ne prosleđuju. Prosleđena greška `not-allowed` ili `network` gasi automatski
  restart (ponavljala bi se ista greška); `other`, `no-speech` i `aborted` ne. Izuzetak iz `start()` instance →
  `onError('other')` i bez restarta. Novi `start()` posle toga pokušava ponovo. Recognizer je u `AppServices.recognizer`.

Detalji adaptera (T-015):
- **audioContext**: `createAudioContextProvider(browserAudioContextFactory())` (`AudioContext ?? webkitAudioContext`,
  bez njih `null`). Kontekst se pravi lenjo (prvi `unlock()` ili `play()`), jednom za celu aplikaciju; konstruktor koji
  baci izuzetak → `null` (bez ponovnog pokušaja). `unlock()` zove `resume()` (osim za `closed`), odbijanje se guta.
  `installAudioUnlock(document, sfx)` u `main.tsx`: `pointerdown` u capture fazi zove `sfx.unlock()` samo prvi put, pa
  se uklanja; kasniji eksplicitni `sfx.unlock()` (dodir na mapu staze) je rezerva za iOS.
- **sfx**: `createSfx({ audio, clock })`; zvuci su tabela nota `SOUNDS` (talas, frekvencija ili rampa `freq→to`,
  početak, trajanje, vrh 0–1, opcioni lowpass i tremolo). Graf po noti: oscilator → [lowpass] → [tremolo] → envelope →
  master gain (`MASTER_GAIN = 0.3`, jedan po kontekstu) → `destination`; čvorovi se odspajaju na `ended`. Osnovni set:
  `engine` sawtooth 60→180 Hz, lowpass 900 Hz, tremolo 28 Hz, `ENGINE_DUR_S` = `TIMING.driveMs` (1,5 s — ton raste celom vožnjom, T-038); `engineSoft` sine 110→330 Hz, upola tiši;
  `tink` sine 1800 Hz 0,18 s; `joy` C5-E5-G5; `fanfare` G4-C5-E5-G5; `horn-basic` dvaput "bip" terce G4+H4.
  Trube iz garaže (T-030): `horn-high` triput kratak visok "bip" terce C6+E6 (triangle); `horn-low` dvaput dug nizak
  "tuuut" kvinte G3+D4 (square kroz lowpass 900 Hz); `horn-melody` rastuća melodija C5-D5-E5-G5-C6 (triangle).
  Svaka truba ima drugačiju sekvencu tonova (test sa `FakeAudioContext`).
  Nijedna rampa ni niz tonova ne ide naniže (test). `play()` resolve-uje posle `START_DELAY_S` (20 ms) + trajanja,
  kroz `Clock` (u e2e skalirano); bez AudioContext-a, za zvuk koji nije u tabeli ili kad Web Audio
  baci izuzetak → resolve odmah, bez greške. Sfx je u `AppServices.sfx`.

Detalji adaptera (T-025):
- **imageResize** (`platform/media/imageResize.ts`): `resizeImage(file, deps = browserImageResizeDeps())` → JPEG Blob
  (`IMAGE_MIME_TYPE`, `JPEG_QUALITY` = 0.85), veličina `fitWithin(size, MAX_IMAGE_SIZE = 512)` — duža strana ≤ 512 px,
  odnos stranica se čuva, manja slika se **ne** uvećava (zaokruženo, min 1 px). Pre crtanja platno se boji belom
  (providni PNG ne postaje crn JPEG). `deps = { decode(file), createCanvas(w, h) }` (testovi: mock canvas);
  `browserImageResizeDeps(win = window)`: `createImageBitmap` (EXIF orijentacija), a kad ga nema ili odbije format
  (npr. SVG) → `<img>` + object URL (oslobađa se); `<canvas>.toBlob`. Neuspeh dekodiranja/kodiranja → odbijanje.
  Port: `createImageResizer(deps?)` → `ImageResizer`, u `AppServices.imageResizer` (instancira `main.tsx`).
- **dataUrl** (`platform/media/dataUrl.ts`): `blobToDataUrl(blob)` → `data:<type>;base64,…` (bez `FileReader`, radi i u
  Node-u; Blob bez tipa → `application/octet-stream`) i `dataUrlToBlob(url)` (base64 ili percent-encoded; prazan tip →
  `text/plain;charset=US-ASCII`; neispravan URL ili base64 → izuzetak). Međusobno su inverzne (isti MIME tip i bajtovi).

Detalji adaptera (T-026):
- **recorder** (`platform/audio/recorder.ts`): `createRecorder({ MediaRecorder, getUserMedia, timers })` +
  `browserRecorderDeps(win = window)` (`getUserMedia` se traži na `navigator.mediaDevices` pri svakom pozivu).
  `supported` = postoje i `MediaRecorder` i `getUserMedia`. `start()`: `getUserMedia({ audio: true })` →
  `pickMimeType(MediaRecorder.isTypeSupported)` (prvi podržan iz `RECORDING_MIME_TYPES`; nijedan ili nema provere → `''`,
  pa bira browser) → `new MediaRecorder(stream, { mimeType })` → `start()`. Greške: `NotAllowedError`/`SecurityError`/
  `PermissionDeniedError` → `Error('not-allowed')`, bez podrške → `'unsupported'`, sve ostalo → `'failed'`. `start()` dok
  se snima vraća isto obećanje. `stop()` (i dok `start()` još traje) zaustavlja i vraća `{ blob, mimeType }` (tip je
  `MediaRecorder.mimeType`, pa izabrani, pa `audio/webm`; prazni delovi se izbacuju); bez započetog snimanja odbija.
  Posle `MAX_RECORDING_MS` = 10 000 ms adapter sam zove `MediaRecorder.stop()` i, kad se snimak završi, `onAutoStop`;
  sledeći `stop()` vraća taj snimak. Tajmer limita je **realno** vreme (`timers` = `window`, ne `BrowserClock`: 10 s je
  ograničenje veličine snimka, a e2e skalira vreme igre). Mikrofon (sve trake strima) se oslobađa čim snimanje stane
  ili ne uspe. Recorder je u `AppServices.recorder` (instancira `main.tsx`).

`src/platform/fakes/` (uvoz iz `platform/fakes`) sadrži: `FakeClock` (ručno pomeranje vremena `advance(ms)`;
okida dospele callback-ove redom po vremenu dospeća, a iste po redu zakazivanja, uključujući one zakazane
tokom `advance`; `pendingCount`), `FakeRecognizer` (`emitResult`, `emitError`, prati `started`/`startCount`;
`new FakeRecognizer(false)` → `start()` emituje `'unsupported'`), `FakeSynth` (beleži `spoken`/`texts`,
resolve odmah ili ručno sa `{ autoResolve: false }` + `finish()`/`finishAll()`; `cancel()` resolve-uje sve),
`FakeClipPlayer` (beleži `played`, isto auto/ručno; `stop()` resolve-uje), `FakeSfx` (beleži imena,
`unlockCount`), `FakeAudioContext` (lažni Web Audio graf: čvorovi, veze, zakazane promene
`AudioParam`-a, `resumeCount`; za testove `sfx`/`audioContext`), `FakeRecorder` (`{ denied: true }` → `start()` odbija sa `Error('not-allowed')`; `fail` = greška sledećih
`start()` poziva; `autoStop()` glumi limit od 10 s i zove `onAutoStop`; `stop()` vraća nov mali Blob, beleži ih u `results`), `FakeImageResizer` (beleži `files`,
vraća mali `image/jpeg` Blob po pozivu u `results`; `fail = true` → odbija).

---

## 7. Poređenje reči (`src/core/matching/matcher.ts`)

### 7.1 Normalizacija (`core/text/normalize.ts`)
`normalize(s)`:
1. Transliteracija **ćirilice u latinicu** (Chrome `sr-RS` često vraća ćirilicu!):
   а a, б b, в v, г g, д d, ђ dj, е e, ж z, з z, и i, ј j, к k, л l, љ lj, м m, н n, њ nj, о o,
   п p, р r, с s, т t, ћ c, у u, ф f, х h, ц c, ч c, џ dz, ш s (i velika slova).
2. Mala slova; `đ` → `dj`; ukloni dijakritike (NFD + uklanjanje combining znakova: č→c, ć→c, š→s, ž→z).
3. Crtice i interpunkcija → razmak; zadrži samo `[a-z0-9 ]`; više razmaka → jedan; trim.

`collapseRepeats(s)`: niz istih uzastopnih slova → jedno ("brrrrm"→"brm", "biiip"→"bip").
`compact(s)`: ukloni razmake.

### 7.2 Kandidati
Iz **svih** alternativa (do 5): normalizovan ceo tekst, svaka reč, svaki par susednih reči
(spojen razmakom). Duplikati se uklanjaju. Kandidat kraći od 2 slova (posle normalizacije, a
**pre** `collapseRepeats`) se odbacuje.

### 7.3 Ciljevi
Normalizovan `word.text` + svaka normalizovana stavka iz `passPhrases` (prazne se preskaču).

### 7.4 Pravila za par (kandidat `c`, cilj `t`), `L = t.length`
Za osetljivost `s` (za `matchMode: 'sounds'` uvek `tolerant`, a `c` i `t` se pre poređenja
propuštaju kroz `collapseRepeats`). Par se proverava u dva oblika: normalnom i `compact`
(bez razmaka) — uspeh ako bilo koji oblik prođe.

| # | Pravilo | strict | medium | tolerant |
|---|---|---|---|---|
| R1 | `c === t` ili `c.includes(t)` | ✓ | ✓ | ✓ |
| R2 | `L ≥ 3` i `c[0..2] === t[0..2]` i `c.length ≥ k·L` | k=0,75 | k=0,6 | k=0,5 |
| R3 | `lev(c,t) ≤ D` i `sim ≥ m`; `D = 1` ako `L ≤ 5`, inače `2` (strict: uvek `1`) | m=0,84 | m=0,78 | m=0,72 |
| R4 | `sim ≥ n`, `L ≤ 4` | n=0,9 | n=0,85 | n=0,8 |
| R4' | `sim ≥ n`, `L > 4` | n=0,86 | n=0,8 | n=0,75 |

`sim = 1 − lev(c,t) / max(c.length, t.length)`.

API:
```ts
export interface MatchInput { alternatives: string[]; word: Pick<Word,'text'|'passPhrases'>; sensitivity: Sensitivity; matchMode: Level['matchMode'] }
export interface MatchResult { matched: boolean; candidate?: string; target?: string; rule?: 'R1'|'R2'|'R3'|'R4' }
export function matchWord(input: MatchInput): MatchResult;
```

---

## 8. Tok staze — `raceMachine` (čist reducer)

```ts
type Phase = 'idle' | 'speaking' | 'gap' | 'listening' | 'waitingConfirm' | 'speakingFinal'
           | 'advancing' | 'finishing' | 'finished';
interface RaceState {
  levelId: LevelId; words: Word[];      // 5 reči (wordPicker)
  flagIndex: number;                    // 0..words.length-1 = trenutna zastavica (reč)
  attempt: number;                      // 1..maxAttempts
  phase: Phase;
  inputMode: 'mic' | 'confirmOnly';
  lastOutcome: 'recognized' | 'confirmed' | 'fallback' | null;
  raisedFlags: number;                  // 0..5
  micNotice: boolean;                   // prikazati roditelju poruku o mikrofonu
}
interface RaceConfig { maxAttempts: number; sensitivity: Sensitivity; matchMode: 'sounds'|'words'; micEnabled: boolean; childName: string; carName: string }
type RaceEvent =
  | { type: 'START' } | { type: 'SPEECH_ENDED' } | { type: 'TIMER'; id: 'gap' | 'silence' }
  | { type: 'RESULT'; alternatives: string[]; isFinal: boolean }
  | { type: 'PARENT_CONFIRM' } | { type: 'BUBBLE_TAP' } | { type: 'MIC_UNAVAILABLE'; reason: RecognizerError }
  | { type: 'ADVANCE_DONE' } | { type: 'FINISH_DONE' };
type RaceEffect =
  | { type: 'speakWord'; word: Word; slow: boolean }      // snimak ako postoji, inače sinteza (stretch po nivou)
  | { type: 'speakPhrase'; text: string }                 // pohvala (sinteza)
  | { type: 'cancelSpeech' }
  | { type: 'startListening' } | { type: 'stopListening' }
  | { type: 'startTimer'; id: 'gap' | 'silence'; ms: number } | { type: 'cancelTimer'; id: 'gap' | 'silence' }
  | { type: 'sfx'; name: SfxName }
  | { type: 'driveTo'; flag: number }                      // 1..5 = zastavica, 6 = cilj
  | { type: 'confetti' }
  | { type: 'recordStat'; wordId: string; kind: 'shown' | 'recognized' | 'confirmed' }
  | { type: 'completeRace'; levelId: LevelId };
export function initRace(levelId, words, config): RaceState;
export function raceReducer(state, event, config): { state: RaceState; effects: RaceEffect[] };
export const TIMING = { gapMs: 600, silenceMs: 8000, driveMs: 1500, finishMs: 2000 };
export const FINISH_FLAG = 6;                              // driveTo cilja
export const PRAISES = ['Bravo', 'Super', 'Tako je'];
export function praiseText(flagIndex, childName): string;  // "Bravo!" | "Bravo, <ime>!"
export function finishText(childName, carName): string;    // "Bravo[, <ime>]! <carName> je stigao na cilj!"
```

`initRace` vraća `phase='idle'`, `flagIndex=0`, `attempt=1`, `raisedFlags=0`, `lastOutcome=null`,
`micNotice=false` (ADR-0012). Ignorisan događaj vraća **isti** objekat stanja i `effects=[]`; reducer ne menja ulaz.

Pravila prelaza (sve ostale kombinacije stanja/događaja: stanje nepromenjeno, bez efekata):
1. **START** (samo u `idle` i samo ako ima reči) **/ nova zastavica**: `phase=speaking`, `attempt=1`,
   `lastOutcome=null`; efekti `recordStat shown`, `speakWord(slow=false)`.
   `inputMode = micEnabled ? 'mic' : 'confirmOnly'` (postavlja se u `initRace`).
2. **SPEECH_ENDED** u `speaking`: ako `mic` → `phase=gap`, `startTimer gap 600`; ako `confirmOnly` →
   `phase=waitingConfirm` (nema timera ni automatskog napredovanja).
3. **TIMER gap** u `gap` → `phase=listening`; `startListening`, `startTimer silence 8000`.
4. **RESULT** samo u `listening` (u svim drugim fazama se ignoriše — "auto ne čuje sam sebe"):
   `matchWord(...)` uspeh → **uspeh(recognized)**; neuspeh i `isFinal` → **neuspeli pokušaj**;
   neuspeh i interim → `cancelTimer silence` + `startTimer silence 8000` (dete nešto govori).
5. **TIMER silence** u `listening` → **neuspeli pokušaj**.
6. **Neuspeli pokušaj**: `stopListening`, `cancelTimer silence`; ako `attempt < maxAttempts` →
   `attempt+1`, `phase=speaking`, `speakWord(slow=false)`; inače `phase=speakingFinal`, `speakWord(slow=true)`.
7. **SPEECH_ENDED** u `speakingFinal` → `lastOutcome='fallback'`, `phase=advancing`,
   efekti `sfx engineSoft`, `driveTo(flagIndex+1)` (bez konfeta, bez pohvale, bez statistike uspeha).
8. **PARENT_CONFIRM** u `speaking | gap | listening | waitingConfirm | speakingFinal` → **uspeh(confirmed)**.
9. **Uspeh(kind)**: `cancelSpeech`, `stopListening`, `cancelTimer gap`, `cancelTimer silence`,
   `recordStat kind`, `sfx engine`, `speakPhrase(pohvala)`, `driveTo(flagIndex+1)`; `phase=advancing`,
   `lastOutcome=kind`. Pohvala: rotira "Bravo!", "Super!", "Tako je!" po zastavici (`PRAISES[flagIndex % 3]`);
   ako je `childName` unet (posle `trim`, neprazan), dodaje se ime: "Bravo, <ime>!".
10. **ADVANCE_DONE** u `advancing`: `raisedFlags+1`, efekat `sfx tink` (+ `confetti` i `sfx joy` ako je
    `lastOutcome ≠ fallback`). Ako ima još zastavica → sledeća zastavica (pravilo 1). Ako je to bila
    poslednja (5.) → `phase=finishing`, `driveTo(6)`.
11. **FINISH_DONE** u `finishing` → `phase=finished`; efekti `sfx fanfare`, `completeRace`,
    `speakPhrase("Bravo[, <ime>]! <carName> je stigao na cilj!")`.
12. **BUBBLE_TAP** u `gap | listening | waitingConfirm` → `stopListening`, `cancelTimer gap/silence`,
    `phase=speaking`, `speakWord(slow=false)` (isti `attempt`). U ostalim fazama ignoriše se.
13. **MIC_UNAVAILABLE** (u bilo kojoj fazi pre `finished`): `inputMode='confirmOnly'`, `micNotice=true`,
    `stopListening`, `cancelTimer silence/gap`; ako je faza `gap | listening` → `waitingConfirm`.

`raceController` (`src/game/raceController.ts`):
- Kreira stanje (`wordPicker` + `initRace`, faza `idle`), objavljuje ga kao signal `raceState` za UI i šalje `START`.
- `speakWord`: ako reč ima `recordingId` i media postoji → `ClipPlayer.play(blob,{slow})`; inače
  `SpeechSynth.speak(text, {slow, stretch: level.stretchTts})`. Kad se završi → `SPEECH_ENDED`.
  `cancelSpeech` zaustavlja oba; obećanje otkazanog govora ne sme da pošalje `SPEECH_ENDED`
  (token/generation counter).
- `driveTo`: UI animira (CSS transition `TIMING.driveMs`); controller šalje `ADVANCE_DONE` /
  `FINISH_DONE` posle `clock.setTimeout(TIMING.driveMs|finishMs)` (ne oslanja se na `transitionend`,
  da bi bilo determinističko).
- Recognizer `onResult` → `RESULT`; `onError('not-allowed'|'unsupported'|'network')` → `MIC_UNAVAILABLE`.
  Ako `micEnabled=false`, recognizer se nikad ne startuje.
- `recordStat` → `repo.addStat(wordId, localDate(clock.now()), …)`; `completeRace` → `progress.completeRace`
  + `rewards.grantNext` + snimanje `Progress`/`Garage` (nagrada se pamti u stanju za prikaz na pehar ekranu).
- `dispose()` (izlaz sa staze): zaustavi govor, recognizer, sve timere.

Detalji controllera (T-016):
- API: `createRaceController(deps, options): RaceController`; `deps = { repo, clock, recognizer, synth, clipPlayer,
  sfx, rng? }` (podrazumevano `Math.random`), `options = { levelId, settings, onRaceCompleted? }`. `RaceConfig` se
  pravi iz `settings` + `getLevel(levelId).matchMode`. Kontroler vraća `raceState` (signal; do `start()` je to
  `initRace(levelId, [])`, faza `idle`), `confetti` (signal-brojač, raste na svaki `confetti` efekat), `start()`
  (jednom: `listWords` + `totalsByWord(listStats)` → `pickRaceWords` → `initRace` → `START`; ako je u međuvremenu
  pozvan `dispose()`, vožnja ne kreće; nivo bez reči ostaje `idle`), `confirm()` (`PARENT_CONFIRM`), `tapBubble()`
  (`BUBBLE_TAP`), `flush()` (čeka sve dosadašnje upise u repo) i `dispose()`.
- Događaji nastali dok se izvršavaju efekti (npr. recognizer koji sinhrono javi grešku iz `start()`) idu u red i
  obrađuju se posle efekata tekućeg događaja.
- Govor: svaki `speakWord`, `cancelSpeech` i `dispose` povećava brojač generacije; `SPEECH_ENDED` se šalje samo ako
  je generacija nepromenjena. Snimak se čita iz repo-a (`getMedia`) pre puštanja — ako je govor u međuvremenu otkazan,
  ne pušta se; nedostajući snimak ili greška čitanja → sinteza. `speakPhrase` je sinteza bez `SPEECH_ENDED`.
- Tajmeri: `startTimer` istog id-ja prvo poništi prethodni; `driveTo` koristi zasebne tajmere (`ADVANCE_DONE` posle
  `TIMING.driveMs`, `FINISH_DONE` za `FINISH_FLAG` posle `TIMING.finishMs`).
- Recognizer: `startListening`/`stopListening` se izvršavaju samo kad je `micEnabled`; greška `other` se ignoriše.
  Recognizer je deljen (`AppServices`), pa `dispose()` skida `onResult`/`onError` samo ako ih nije preuzela novija vožnja.
- Upisi u repo idu serijski (`recordStat`: `addStat(wordId, localDate(now), {[kind]: 1}, uspeh ? ISO(now) : —)`;
  `completeRace`: `getProgress` → `progress.completeRace` → `saveProgress` → `onRaceCompleted(progress)`, npr. da UI
  osveži signal `progress`). Greška upisa se loguje (`console.error`) i ne zaustavlja igru.
- Nagrada (T-029): posle `saveProgress` u istom serijskom upisu `getGarage` → `grantNext(garage,
  progress.completedRaces)`; ako postoji nova nagrada → `saveGarage` → signal kontrolera `newReward` (`Reward | null`,
  prikaz na pehar ekranu) → `options.onGarageChanged?(garage)` (UI osvežava signal `garage`). Bez nove nagrade (katalog
  potrošen) garaža se ne upisuje i `newReward` ostaje `null`; neuspeo upis garaže se loguje, napredak ostaje sačuvan.

---

## 9. Ostala pravila igre

### 9.1 Izbor reči (`wordPicker`)
`pickRaceWords(words, totals: WordTotals, rng: Rng): Word[]` — `WordTotals = ReadonlyMap<wordId, {recognized, confirmed}>`
(rezultat `totalsByWord`; reč bez unosa = 0 uspeha). `RACE_LENGTH = 5`.
- `n = 0` → `[]` (staza se ne može pokrenuti; na početnom ekranu prikazuje se kao zaključana).
- Ukupni uspesi reči = `recognized + confirmed` (ukupno, svi dani).
- Sortiraj po uspesima rastuće; jednaki uspesi u nasumičnom redu (`rng`).
- `n ≥ 5`: uzmi prvih 5 (različite), pa ih nasumično promešaj.
- `1 < n < 5`: uzmi sve, pa dopunjuj ponovo od početka sortirane liste do 5, i rasporedi tako da
  **ista reč nikad nije dvaput zaredom**.
- `n = 1`: ista reč 5 puta (neizbežno).
- `rng: () => number` se prosleđuje (testovi koriste seed: `mulberry32(seed)` iz `core/race/rng.ts`;
  aplikacija `Math.random`). Isti seed → isti rezultat.
- Raspored za `1 < n < 5`: na svakom koraku nasumično se bira među rečima različitim od prethodne za koje
  ostatak i dalje može da se rasporedi (uvek terminira, bez ponovnog pokušaja).

### 9.2 Otključavanje (`progress`)
- Početno otključan samo `l1`. `completeRace(progress, levelId)` → `completedRaces+1` i otključava
  sledeći nivo po `order` (ako postoji). Roditelj može ručno otključati (i ponovo zaključati) bilo koji
  nivo osim `l1` (`setUnlocked`).
- Nivo sa 0 reči se prikazuje kao zaključan i ne može da se pokrene.
- Ugovor (`core/progress/progress.ts`, sve funkcije vraćaju nov objekat, ulaz se ne menja):
  `DEFAULT_PROGRESS` (zamrznut: `['l1']`, 0); `completeRace(progress, levelId): Progress`;
  `setUnlocked(progress, levelId, unlocked): Progress` (`l1` ostaje otključan i kad se traži
  zaključavanje); `isUnlocked(progress, levelId): boolean`;
  `isPlayable(progress, levelId, wordCount): boolean` = otključan **i** `wordCount ≥ 1`.
  `unlockedLevelIds` u rezultatu je uvek bez duplikata, sortiran po `order` i uvek sadrži `l1`.

### 9.3 Nagrade (`rewards`)
Katalog (fiksan redosled, dodeljuje se po jedna nagrada za **svaku** završenu vožnju dok se
katalog ne potroši; posle toga pehar bez nove nagrade):

| # | id | vrsta | vrednost |
|---|---|---|---|
| 1 | stripe-yellow | stripe | `#FFD600` |
| 2 | sticker-star | sticker | star |
| 3 | horn-high | horn | horn-high |
| 4 | stripe-white | stripe | `#FFFFFF` |
| 5 | sticker-lightning | sticker | lightning |
| 6 | stripe-blue | stripe | `#2979FF` |
| 7 | sticker-flame | sticker | flame |
| 8 | horn-low | horn | horn-low |
| 9 | stripe-green | stripe | `#00C853` |
| 10 | sticker-heart | sticker | heart |
| 11 | sticker-number | sticker | number |
| 12 | horn-melody | horn | horn-melody |

`grantNext(garage, completedRaces)` → vraća novu nagradu (ili `null`) i ažuriran `Garage`
(dodaje u `earnedRewardIds`; novu traku/nalepnicu automatski stavlja na auto). Izbor u garaži:
`selectReward(garage, rewardId)` / `clearSlot(garage, kind)` — samo zarađene nagrade.

Ugovor (`core/rewards/rewards.ts`, T-029; sve funkcije vraćaju nov `Garage`, ulaz se ne menja):
- `REWARDS: readonly Reward[]` (zamrznut, redosled tabele), `BASIC_HORN = 'horn-basic'`, `getReward(id)`,
  `rewardForRace(n)` (`REWARDS[n-1]`, inače `undefined`).
- `grantNext(garage, completedRaces): { reward: Reward | null; garage }` — `completedRaces` je broj završenih vožnji
  **posle** ove (1 → `stripe-yellow`, 12 → `horn-melody`, 13+ i ≤ 0 → `null`). Truba se samo dodaje u
  `earnedRewardIds` (izabrana truba se ne menja). Već zarađena nagrada se ne dodeljuje ponovo (`null`, garaža ista).
- `selectReward(garage, rewardId)`: zarađena traka/nalepnica ide u svoj slot, zarađena truba (ili `BASIC_HORN`, uvek
  dostupna) u `horn`; nezarađena ili nepoznata nagrada se odbija — vraća se nepromenjena garaža (bez izuzetka).
  `isEarned(garage, rewardId)` je ista provera.
- `clearSlot(garage, kind)`: `stripe`/`sticker` → `null`; `horn` → `BASIC_HORN`.
- Prikaz: `carLook(garage) → { stripeColor, sticker }` (vrednosti izabranih nagrada za `Car`),
  `hornSound(hornId): SfxName` (truba iz kataloga ili osnovna).
- App signal `garage` (`app/state.ts`) puni `loadState` iz repo-a; početni ekran crta auto sa `carLook(garage)`.

### 9.4 Statistika (`stats`)
- Po zastavici: tačno jedan `shown`; uspeh → tačno jedan `recognized` **ili** `confirmed`
  (i `lastSuccessAt`); `fallback` ne beleži uspeh.
- `applyStat(bucket | undefined, wordId, date, kind: 'shown'|'recognized'|'confirmed', atIso): StatBucket` —
  vraća novi bucket (ulaz se ne menja; nepostojeći bucket kreće od nula); `shown` menja samo `shown`, uspeh
  povećava svoj brojač i postavlja `lastSuccessAt` (zadržava se noviji).
- `aggregate(buckets, today)` → `{ today: WordStats[]; total: WordStats[] }` — `today` samo bucket-i sa
  `date === today`, `total` zbir svih dana; po jedan unos po reči, redom prvog pojavljivanja; `lastSuccessAt` najnoviji.
- `totalsByWord(buckets)` → `Map<wordId, WordStats>` (svi dani) za `wordPicker`.
- Datum je lokalni dan uređaja (`localDate(ms)` u `core/stats`, vreme se prosleđuje).

### 9.5 Podešavanja (`settings`)
`DEFAULT_SETTINGS`, `sanitizeSettings(unknown): Settings` (clamp `maxAttempts` 1–5, `carNumber` 0–99,
`pin` mora `^\d{4,6}$` inače "1234", `carName` prazan → "Kiki", trim stringova, max 20 znakova za imena).
Precizno: ulaz koji nije objekat (null, string, niz…) → kopija `DEFAULT_SETTINGS`; svako nedostajuće ili
neispravno polje (pogrešan tip, nepoznata `sensitivity`) → njegova podrazumevana vrednost; brojevi se zaokružuju
(`Math.round`) pa ograničavaju, `NaN`/`Infinity`/string → podrazumevano; imena se skraćuju po kodnim tačkama
(emoji se ne cepa); PIN se trimuje pre provere; nepoznata polja se odbacuju.

---

## 10. UI, ekrani i rute

Hash router (`#/...`, ADR-0002). Rute:

| Ruta | Ekran | Napomena |
|---|---|---|
| `#/` | HomeScreen | auto u garaži (dodir na auto → garaža), 4 mape staza, zupčanik |
| `#/staza/:levelId` | RaceScreen | nevažeći ili zaključan nivo → `#/` |
| `#/garaza` | GarageScreen | auto sa ukrasima (dodir → truba), pločice zarađenih ukrasa, dugme nazad (strelica, bez teksta) |
| `#/roditelj` | ParentHome | meni roditeljskog dela |
| `#/roditelj/nivoi` | LevelsScreen | 4 nivoa, broj reči, ručno otključavanje |
| `#/roditelj/nivoi/:levelId` | LevelWordsScreen | lista reči, gore/dole, brisanje, "Dodaj reč" |
| `#/roditelj/rec/:wordId` i `#/roditelj/nivoi/:levelId/nova` | WordEditor | |
| `#/roditelj/podesavanja` | SettingsScreen | |
| `#/roditelj/napredak` | ProgressScreen | |
| `#/roditelj/backup` | BackupScreen | izvoz/uvoz `.trka.json` + uvoz `.gtb` |
| `#/roditelj/o-igri` | AboutScreen | |

- `src/app/router.ts`: `parseRoute(hash): Route` je čista funkcija; `Route` je unija po `name`:
  `home`, `race {levelId}`, `garage`, `parentHome`, `parentLevels`, `parentLevelWords {levelId}`,
  `wordNew {levelId}` (`…/nova`), `wordEdit {wordId}` (`#/roditelj/rec/:wordId`, dekodiran
  `decodeURIComponent`), `parentSettings`, `parentProgress`, `parentBackup`, `parentAbout`.
  Nepoznata ruta, višak segmenata i nepostojeći `levelId` (npr. `l9`) → `home`; `App` tada
  zamenjuje hash u `#/` bez novog unosa u istoriji (`navigate('#/', { replace: true })`).
  Zaključan (ali postojeći) nivo ruter ne proverava — to radi ekran (RaceScreen).
  `navigate(path)` postavlja `location.hash`; `useRoute()` prati `hashchange`.
- Sve `#/roditelj*` rute zahtevaju `parentSession=true` (signal u `app/state.ts`; postavlja ga HomeScreen
  posle tačnog PIN-a u ParentGate-u); inače preusmeri na `#/`. Guard je u `App`: `isParentRoute(route)`
  (`app/router.ts`) bez sesije → renderuje se početni ekran i hash se zamenjuje u `#/` (`replace`).
  Sesija traje dok se roditelj ne vrati na dečji deo ili do reload-a: dugme "Nazad na igru" je briše, a
  `App` je briše i pri svakom prelasku na ne-roditeljsku rutu (npr. gest nazad iz `#/roditelj` na `#/`),
  pa ni "napred" u istoriji ne vraća u roditeljski deo bez držanja i PIN-a (ADR-0015).
- **ParentHome** (`ui/screens/parent/ParentHome.tsx`, `data-testid="parent-home"`): naslov "Roditeljski deo",
  `nav` "Meni roditelja" sa linkovima (`<a href>`) Nivoi i reči (`#/roditelj/nivoi`), Podešavanja, Napredak,
  Backup i uvoz (`#/roditelj/backup`), O igri, i dugme "Nazad na igru" (briše sesiju, `#/`). Svaka ruta ima svoj
  ekran (privremeni placeholder ekran je uklonjen u T-034); strelica nazad svih roditeljskih ekrana vodi na
  `#/roditelj` (`PARENT_HOME_HASH`).
- **LevelsScreen** (`ui/screens/parent/LevelsScreen.tsx`, `data-testid="parent-levels"`, T-023): strelica nazad
  → `#/roditelj`; kartica po nivou (`parent-level-<levelId>`): naziv kao link na `#/roditelj/nivoi/:levelId`,
  broj reči (`word-count`, iz signala `wordCounts`, koji ekran osvežava `refreshWordCounts` pri ulasku) i prekidač
  `role="switch"` "Otključan: <naziv>" → `setUnlocked(await repo.getProgress(), …)` → `repo.saveProgress` →
  signal `progress`. `l1` je uvek uključen i onemogućen; nivo bez reči nosi napomenu da se ne može igrati.
- **LevelWordsScreen** (`ui/screens/parent/LevelWordsScreen.tsx`, `data-testid="parent-level-words"`, T-023):
  strelica nazad → `#/roditelj/nivoi`; red po reči (`word-row-<wordId>`) je link na `#/roditelj/rec/<encodeURIComponent(id)>`
  sa slikom (`WordImage`, `word-image`: emoji ili fotografija 40 × 40 px), tekstom i oznakom snimka
  (`has-recording`, `aria-label` "ima snimak"); dugmad "Pomeri gore/dole: <tekst>" (zamena sa susedom →
  `repo.reorderWords`) i "Obriši: <tekst>" → dijalog potvrde (`role="alertdialog"`, `confirm-delete`, fokus na
  "Otkaži", Escape zatvara) → `repo.deleteWord`. Posle svake izmene lista se ponovo čita iz repo-a i zove se
  `refreshWordCounts` (početni ekran zaključava nivo bez reči). Dok izmena traje, dugmad su onemogućena; greška →
  inline `role="alert"`. Link "Dodaj reč" → `#/roditelj/nivoi/:levelId/nova`. Dijalog potvrde je
  `ui/screens/parent/ConfirmDelete.tsx` (deli ga WordEditor).
- **WordEditor** (`ui/screens/parent/WordEditor.tsx`, `data-testid="word-editor"` + `data-mode="new|edit"`, T-024):
  props `{ levelId }` (nova reč, `#/roditelj/nivoi/:levelId/nova`) ili `{ wordId }` (`#/roditelj/rec/:wordId`;
  nepostojeća reč → `role="alert"` "Reč nije pronađena…", bez forme). Polja: "Tekst reči" (obavezno, čuva se
  `trim`, najviše `MAX_WORD_TEXT_LENGTH` = 40 znakova, `maxLength`), "Dovoljno za prolaz" (unos odvojen zarezima →
  `parsePassPhrases`: trim, prazne stavke se izbacuju; prikaz kao čipovi `pass-phrase-chip`), "Slika": paleta
  `EMOJI_PALETTE` (dugmad "Emoji <e>", `aria-pressed`) i "Drugi emoji" (slobodan unos tačno jednog emoji-ja,
  `isSingleEmoji` preko `Intl.Segmenter`), izabrana slika `word-picture` (`data-image-kind`). Nova reč počinje sa
  `DEFAULT_NEW_WORD_EMOJI` ⭐. Čiste pomoćne funkcije su u `ui/screens/parent/wordForm.ts`. Prazan/predug tekst ili
  neispravan slobodan emoji → Sačuvaj onemogućeno + inline `role="alert"` (poruka o tekstu tek kad roditelj dirne
  polje). Sačuvaj: nova reč `id = crypto.randomUUID()`, `order = nextOrder(listWords(levelId))` (kraj liste);
  izmena čuva `id`, `levelId`, `order`, `recordingId`. Posle Sačuvaj/Obriši (`ConfirmDelete` → `repo.deleteWord`) poziva se
  `refreshWordCounts`; Sačuvaj, Otkaži i Obriši vode na listu reči nivoa sa `replace`. Strelica nazad → lista reči
  nivoa. Greška upisa → `role="alert"`, editor ostaje otvoren.
  Slika iz fajla ili kamere (T-025, slot `data-slot="image-media"`): "Izaberi sliku" (`<input type="file"
  accept="image/*">`) i "Slikaj" (isti input sa `capture="environment"`) su `<label>` stilizovane kao dugmad oko vizuelno
  skrivenog inputa (pouzdano otvara izbor na iOS-u; input dobija ime iz labele). Izabrani fajl ide kroz
  `AppServices.imageResizer` (dok traje: `role="status"` "Obrađujem sliku…", Sačuvaj onemogućeno; neuspeh → `role="alert"`,
  slika se ne menja), pa se prikazuje kao pregled u `word-picture` (`data-image-kind="media"`, `<img>`
  `word-picture-image`). Nova slika se čuva **tek na Sačuvaj**: `putMedia({ id: crypto.randomUUID(), kind: 'image',
  mimeType, blob, createdAt })` → `saveWord` sa `image = { kind: 'media', mediaId }` → `deleteMedia` prethodne fotografije
  (best-effort). Ako `saveWord` padne, novi `MediaRecord` se briše (bez siročadi). Otkaži ne upisuje ništa. "Vrati emoji"
  (samo dok je slika fotografija) vraća poslednji emoji forme (za reč koja je već imala fotografiju ⭐); izbor emoji-ja
  (paleta, "Drugi emoji" ili "Vrati emoji") odbacuje izabranu fotografiju, a pri čuvanju se stari `MediaRecord` briše.
  Snimak glasa (T-026, `fieldset` "Snimak glasa", `data-slot="recording"`): stanje `recording-state` sa
  `data-recording="none|stored|new"` i tekstom ("Nema snimka…", "Reč ima snimak.", "Novi snimak — čuva se kad pritisnete
  Sačuvaj.", posle brisanja sačuvanog "Snimak će biti obrisan kad pritisnete Sačuvaj."). "Snimi" → `AppServices.recorder.start()`
  (dok se otvara mikrofon `role="status"` "Uključujem mikrofon…"); dok snima: `recording-now` (`role="status"`, crvena
  tačka sa pulsom 1 Hz, "Snimam… Pritisnite Stop…") i dugme "Stop" umesto "Snimi"; Sačuvaj je onemogućeno. "Stop" ili
  auto-stop posle 10 s (`recorder.onAutoStop`) → snimak postaje novi snimak reči. "Pusti" (novi snimak, inače sačuvani iz
  `media`) → `AppServices.clipPlayer.play` (dok svira `recording-playing` "Puštam snimak…"; nema medija → `role="alert"`
  "Snimak nije pronađen."). "Obriši snimak" (ime različito od brisanja reči) uklanja snimak iz forme. Kao fotografija,
  izmena se upisuje **tek na Sačuvaj**: novi snimak `putMedia({ id: crypto.randomUUID(), kind: 'audio', mimeType, blob,
  createdAt })` → `saveWord` sa `recordingId` (bez snimka polje se izostavlja) → `deleteMedia` starog snimka (best-effort);
  ako `saveWord` padne, novi snimak se briše. Odbijen mikrofon → `role="alert"` "Mikrofon nije dozvoljen. Dozvolite
  pristup mikrofonu u podešavanjima browsera, pa pokušajte ponovo." (editor radi dalje, reč se može sačuvati); ostale
  greške → "Snimanje nije uspelo…"; bez podrške (`recorder.supported=false`) napomena i bez "Snimi" (sačuvani snimak
  se i dalje može pustiti/obrisati). Izlazak iz editora zaustavlja snimanje (oslobađa mikrofon) i puštanje.
  Na stazi kontroler pušta snimak umesto sinteze, a pri poslednjem ponavljanju sporo (`ClipPlayer` `slow` → 0,75).
- **SettingsScreen** (`ui/screens/parent/SettingsScreen.tsx`, `data-testid="parent-settings"`, T-027): strelica nazad →
  `#/roditelj`. Forma "Igra" (polja se menjaju lokalno, upis tek na **Sačuvaj**): "Ime auta" (obavezno, ≤ 20 znakova),
  "Broj na autu" (tekst `inputmode="numeric"`, ceo broj 0–99), "Ime deteta (nije obavezno)" (≤ 20 znakova; napomena da
  se koristi samo u izgovorenoj pohvali i ostaje na uređaju; prazno = pohvala bez imena), radio grupa "Osetljivost
  prepoznavanja" (Strogo/Srednje/Tolerantno), `<select>` "Broj pokušaja pre nego što auto ipak krene" (samo 1–5) i
  prekidač `role="switch"` "Koristi mikrofon". Neispravno polje → inline `role="alert"` i Sačuvaj onemogućeno.
  Zasebna forma "Promena PIN-a": "Novi PIN" i "Ponovite novi PIN" (`type="password"`, `inputmode="numeric"`) i dugme
  "Promeni PIN"; PIN koji nije `PIN_PATTERN` (4–6 cifara) ili nepoklapanje unosa → `role="alert"`, PIN se ne menja;
  menja se samo PIN (nesačuvane izmene forme "Igra" ostaju nesačuvane). Oba čuvanja: `settingsStore.save(...)` →
  signal `settings` (uspeh `role="status"`, greška upisa → `role="alert"`). Početni ekran odmah prikazuje ime/broj auta,
  `ParentGate` odmah traži novi PIN, a staza pri sledećem ulasku koristi osetljivost, pokušaje, mikrofon i imena
  (`RaceScreen` čita `settings` pri ulasku). Čiste pomoćne funkcije (`parseCarNumber`, `validateCarName`,
  `validateChildName`, `applyDraft`, `validatePinChange`) su u `ui/screens/parent/settingsForm.ts`.
- **ProgressScreen** (`ui/screens/parent/ProgressScreen.tsx`, `data-testid="parent-progress"` + `data-period`, T-032):
  strelica nazad → `#/roditelj`. Prekidač `role="group"` "Prikaz statistike" sa dugmadima "Danas" (podrazumevano) i
  "Ukupno" (`aria-pressed`). Pri ulasku čita `listWords` svih nivoa i `listStats`, pa prikazuje
  `aggregate(buckets, localDate(clock.now()))[period]` (`clock` iz `AppServices`). Po jedna tabela po nivou
  (`stats-level-<levelId>`, `<caption>` "<naziv nivoa> — danas|ukupno"; nivo bez reči se ne prikazuje) sa redom
  `stats-row-<wordId>` za **svaku** reč nivoa po `order` (i bez statistike): tekst reči (`<th scope="row">`), Prikazano,
  Prepoznato, Potvrđeno, Poslednji uspeh (ćelije `data-col="shown|recognized|confirmed|last-success"`); reč bez
  statistike ima nule, a bez uspeha "—". Datum je lokalni dan uređaja `dd.mm.yyyy.`. Statistika reči koje ne postoje
  se ignoriše. Čiste funkcije `buildProgressGroups` i `formatSuccessDate` su u `ui/screens/parent/progressView.ts`.
  "Obriši statistiku" → dijalog potvrde (`confirm-clear-stats`, "Otkaži" / "Obriši") → `repo.clearStats` → tabela
  se ponovo čita (nule) uz `role="status"` "Statistika je obrisana."; greška čitanja/brisanja → `role="alert"`.
  Dijalozi potvrde u roditeljskom delu dele `ui/screens/parent/ConfirmDialog.tsx` (`role="alertdialog"`, fokus na
  "Otkaži", Escape otkazuje); `ConfirmDelete` je njegova varijanta za brisanje reči.
- **AboutScreen** (`ui/screens/parent/AboutScreen.tsx`, `data-testid="parent-about"`, T-028): strelica nazad →
  `#/roditelj`. Statičan tekst iz `strings.parentAbout`: istaknuta obavezna rečenica "Igra je dodatak vežbama, ne zamena
  za logopeda." (PRD §1) i odeljci `<section aria-labelledby>` sa `<h2>`: Kako se igra, Roditeljska potvrda (palac),
  Snimanje vašeg glasa (uz preporuku da roditelj snimi glas kad sinteza ne zvuči dobro), Roditeljski deo i PIN (kapija i
  zaboravljen PIN po ADR-0006) i Privatnost (sve na uređaju; prepoznavanje koristi servis browsera). Tekst koristi
  trenutno ime auta iz `settings`. Guard je isti kao za sve `#/roditelj*` rute.
- **BackupScreen** (`ui/screens/parent/BackupScreen.tsx`, `data-testid="parent-backup"`, T-034): strelica nazad →
  `#/roditelj`. Sekcija "Backup" (`<section>` sa `<h2>`; T-036 dodaje sekciju za `.gtb`): dugme "Izvezi" i "Uvezi"
  (`<label>` sa skrivenim `<input type="file" accept=".json,.trka.json">`). Izvoz: `repo.exportAll` →
  `snapshotToBackup` (Blob → data URL) → `buildBackup(…, settings, clock.now())` → `downloadText` (object URL +
  `<a download>`, ime `backupFileName(now)`) → `role="status"` "Backup je sačuvan kao „…“.". Uvoz: `file.text()` →
  `parseBackup` (greška → `role="alert"` sa `result.error`) → `backupToSnapshot` (data URL → nov `MediaRecord`;
  neispravan data URL → poruka) → tek tada dijalog `confirm-import` ("Ovo će zameniti sve postojeće podatke.",
  "Otkaži" / "Zameni") → `applyBackup` → `loadState` (signali `settings`, `progress`, `garage`, `wordCounts`).
  "Otkaži"/Escape ne menja ništa. Dok traje izvoz/uvoz dugmad su onemogućena (`backup-busy`). Pomoćne funkcije su u
  `ui/screens/parent/backupTransfer.ts` (vidi §12.1).
  Ispod nje sekcija "Uvoz iz Govornog trenera" (`GtbImportSection.tsx`, `data-testid="parent-gtb"`, T-036, vidi §12.2):
  `<label>` "Izaberi .gtb fajl" sa skrivenim `<input type="file">` (`gtb-file` prikazuje izabrani fajl), `<select>`
  "Nivo" (svi nivoi, podrazumevano `l3`), checkbox "Uvezi i lake kartice", dugme "Uvezi" (onemogućeno bez fajla i dok
  traje uvoz — `gtb-busy`). Svaka sekcija ima svoj `role="status"` i `role="alert"`.
- **WordImage** (`ui/components/WordImage.tsx`, T-025): `{ image: WordImage, blob?, emojiClass?, photoClass?, testId? }`.
  Emoji → `<span aria-hidden>`; `media` → čita `MediaRecord` iz `AppServices.repo` i prikazuje `<img alt="">` preko
  object URL-a; `blob` (nesačuvana slika editora) ima prednost nad sačuvanom. URL se oslobađa (`revokeObjectURL`) pri
  promeni slike i uklanjanju komponente; ako se ukloni pre nego što se slika pročita, URL se i ne pravi. Dok slika nije
  učitana ili je nema → `MISSING_IMAGE_EMOJI` 🖼️. Koren nosi `data-image-kind` onoga što je prikazano. Koriste je
  `Bubble`, lista reči i editor.
- **ParentGate**: `HoldButton` (zupčanik, `data-testid="parent-gear"`) — `pointerdown` pokreće timer
  3000 ms (realno vreme, ne `timeScale`), `pointerup/leave/cancel` pre isteka poništava; dodir bez
  držanja ne radi ništa. Posle 3 s otvara `PinPad` (overlay, cifre 0–9, brisanje, "Otkaži"); tačan
  PIN → callback (`onUnlock`); pogrešan → polje se isprazni uz blagu "shake" animaciju. Na
  HomeScreen `onUnlock` → `#/roditelj`; na RaceScreen `onUnlock` → `controller.dispose()` i `#/`.
  Komponente: `HoldButton { onHold, label, holdMs = HOLD_MS (3000), testId?, class? }` (okida jednom po
  držanju, samo primarno dugme; `contextmenu` preventDefault; CSS `touch-action: none`,
  `-webkit-touch-callout: none`); `PinPad { pin, onSuccess, onCancel }` (`role="dialog"`, unos se proverava
  čim ima dužinu PIN-a; tačke unosa `pin-entry` sa `data-length` i `data-wrong`; bez teksta greške i bez
  `role="alert"` jer overlay stoji nad dečjim ekranom); `ParentGate { onUnlock, class? }` (PIN iz signala
  `settings`). Na stazi je zupčanik `race__gear` gore desno (`z-index` iznad sloja cilja), a izlaz ide na
  `#/` sa `replace` (gest nazad ne pokreće ponovo vožnju).
- **RaceScreen** prikazuje: `RaceStage` (kamera, vidi niže) sa `Track` (nebo, brda, asfalt sa isprekidanom
  linijom, 5 zastavica u bojama, karirani cilj), `Car` na poziciji `raisedFlags` i velikim `Bubble` iznad auta
  (slika reči; dodir → `BUBBLE_TAP`),
  dugme palca dole levo (poluprozirno, `PARENT_CONFIRM`), zupčanik gore desno, `MicBanner`
  (neblokirajuća traka pri dnu, tekst za roditelja, nestaje posle 6 s ili dodirom), `Confetti`, na kraju
  `Trophy` + ikonica nove nagrade + veliko dugme "kućica" za povratak (`#/`).
- **Car** (`ui/components/Car.tsx`): SVG, props `{ state: 'idle'|'talking'|'listening'|'driving', number,
  stripeColor?, sticker?, name }`. Zaobljena crvena karoserija (`#E53935`), veliko vetrobransko staklo
  sa dva oka (treptanje CSS animacijom svakih ~4 s), osmeh na braniku, broj na boku, crne gume (rotiraju u
  `driving`), farovi (pulsiraju ≤ 1 Hz u `listening`), lagano njihanje u `talking`. Ne sme da liči na
  postojeće likove (bez usta-rešetke tipičnih crtanih automobila, bez munje kao podrazumevane, broj 7).
  Ukrasi (T-030): `stripeColor` → zaobljena traka te boje preko boka (`car-stripe`); `sticker` (`star`, `lightning`,
  `flame`, `heart`, `number` = broj auta u krugu) → crtež `StickerShape` iz `stickers.tsx` na zadnjem boku iza vrata
  (centar 66, 76; razmera 0,65), iznad trake, kao `<g data-testid="car-sticker" data-sticker="…">`; isti
  `data-sticker` nosi i koren `car`. Bez nalepnice (ili sa nepoznatim id-jem, `isStickerId`) ne crta se ništa — nema
  praznog okvira ni atributa.
- Mapiranje faze → stanje auta: `speaking|speakingFinal` → `talking`; `gap|listening|waitingConfirm` →
  `listening` (u `waitingConfirm` farovi svetle bez pulsa); `advancing|finishing` → `driving`; ostalo `idle`.
- **Track** layout (ADR-0013, T-044): `ui/components/trackLayout.ts` je `core`-nezavisna geometrija **sveta** staze u
  svetskim jedinicama; svet je `WORLD_WIDTH × WORLD_HEIGHT` = 3100 × 2300 (`viewBox` Track-a), auto `CAR_WIDTH ×
  CAR_HEIGHT` = 240 × 150 (isto kao `viewBox` auta). x-pozicije: start `START_X` = 600, razmak `POSITION_SPACING` = 250
  (zastavice 850…1850, cilj 2100); levo od starta 600, desno od cilja 1000 jedinica pozadine. y: put 1800–1900 sa
  ivičnjacima, dno auta 1892, oblačić `BUBBLE_SIZE` = 180 iznad auta, jarbol `POLE_HEIGHT` = 210, baner cilja na 1600;
  `BAND_TOP`…`BAND_BOTTOM` je vertikalni pojas (oblačić + auto + put, ≈ 1,55 × širina auta) koji kamera uvek prikazuje.
  `trackLayout()` vraća niz od 7 rastućih x-pozicija gde je indeks = pozicija auta: 0 start, 1..5 zastavice, 6 cilj —
  isto kao `raisedFlags` / `driveTo(flag)`; `positionX(position)` vraća jednu (zaokruženo i ograničeno na 0..6).
  `Track` je samo SVG sveta (dekorativan, `aria-hidden`), crta nebo, oblake, brda, travu i put preko celog sveta, pa
  prozor kamere na podržanim viewport-ima nikad ne pokazuje prazninu.
- **Kamera** (ADR-0013, T-044): staza se **ne** skuplja da stane u širinu ekrana. `RaceStage`
  (`ui/components/RaceStage.tsx`) ima prozor `race-viewport` (ceo ekran staze, `overflow: hidden`) i u njemu sloj
  sveta `race-world` (Track + `race-car` + slot za oblačić) koji se pomera CSS `transform`-om
  (`translate(x, y) scale(s)`). Vrednosti daje čista funkcija `camera({ width, height }, position) → { scale, x, y }`
  (`ui/components/camera.ts`, unit testovi):
  - auto je širok `CAR_SCREEN_FRACTION` širine prozora — uspravno (visina ≥ širina) cilj 0,45, **minimum 0,40**;
    položeno cilj 0,28, **minimum 0,25**; ako pojas oblačić + auto + put ne staje u visinu, `scale` se smanjuje
    (geometrija je takva da minimumi važe na uspravnim 360×740…430×932, 768×1024 i položenim 740×360…932×430,
    1024×768);
  - centar auta je na `CAR_SCREEN_X` (~0,35 širine prozora), pa se ispred auta vidi sledeća zastavica (ili cilj);
    kamera se ne zaključava na ivice sveta, pa auto na startu ne zalazi u donji levi ugao (palac);
  - vertikalno: put u donjem delu prozora (uspravno ispod njega ostaje trava za palac), oblačić i vrh podignute
    zastavice unutar prozora. Ne prikazuju se sve zastavice odjednom.
  Formula: `scale = min(cilj · width / CAR_WIDTH, groundY / (BAND_BOTTOM − BAND_TOP))`, gde je
  `groundY = height · (1 − GRASS_SCREEN_FRACTION)` (uspravno 0,2 — trava za palac; položeno 0,04);
  `x = CAR_SCREEN_X · width − scale · positionX(position)`, `y = groundY − scale · BAND_BOTTOM`; transform sveta je
  `worldTransform()` = `translate(x px, y px) scale(scale)` uz `transform-origin: 0 0`.
  `RaceStage` props: `{ position, raisedFlags, carState, carSteadyLights?, carNumber, carName, carStripeColor?, carSticker?, bubble?: ComponentChildren, driveMs? }`
  (`carStripeColor`/`carSticker` = `carLook(garage)`: auto na stazi nosi ukrase izabrane u garaži, T-031)
  (`driveMs` podrazumevano `TIMING.driveMs`; ekran prosleđuje već skalirano trajanje, za cilj `finishMs`). Prozor je
  `overflow: clip` (nije skrol-kontejner). Bez `ResizeObserver`-a koristi `resize` događaj prozora.
  `race-car` je HTML sloj u svetu pozicioniran `transform`-om; promena `position` pokreće istu CSS tranziciju na
  autu i na svetu (trajanje `TIMING.driveMs`, za cilj `finishMs`, skalirano `timeScale`-om), pa auto vizuelno stoji,
  a staza klizi. Veličinu prozora `RaceStage` prati `ResizeObserver`-om; promena orijentacije samo preračuna kameru.
  Tranziciju daje `driveTransition(ms)` = `transform <ms>ms DRIVE_EASING` (`DRIVE_EASING = 'ease-in-out'`, blago
  ubrzanje i usporenje) — ista vrednost za `race-car`, `race-bubble` i `race-world`, pa auto ne poskakuje na ekranu
  (T-038; e2e `race-motion.spec.ts` meri položaj auta na ekranu kroz celu vožnju). Pomeraj ide samo kroz `transform`
  (nikad `top`/`left`). Uz `prefers-reduced-motion` tranzicije su isključene (auto i kamera skoče na novu poziciju).
- **Bubble** je u svetu, iznad auta (prati ga kamerom), širok ≥ 0,7 × širina auta, slika reči (emoji/slika)
  zauzima većinu oblačića; ceo oblačić je u prozoru.
  `Flag` ima stanje spuštena/podignuta (`data-raised`; zastavica klizi uz jarbol CSS tranzicijom).
- **Igriva staza** (T-018):
  - `RaceScreen` (samo za otključan nivo) pri ulasku pravi `createRaceController` iz `AppServices` (+ `settings`
    kakva su pri ulasku; `onRaceCompleted` osvežava signal `progress`), poziva `start()`, a pri izlasku (unmount)
    `dispose()`. `App` ekranu daje `key = levelId` (nova vožnja za svaki nivo).
  - Čiste funkcije prikaza su u `ui/screens/raceView.ts`: `carStateForPhase(phase)` (mapiranje iznad),
    `hasSteadyLights(phase)` (`waitingConfirm` → `Car` prop `steadyLights`, kroz `RaceStage` prop `carSteadyLights`),
    `carPosition(state)` (`advancing` → `raisedFlags + 1` odmah, da auto i kamera krenu; `finishing|finished` → 6;
    inače `raisedFlags` — zastavica se podiže na `ADVANCE_DONE`, kad auto stigne), `driveDurationMs(phase, timeScale)`
    (`driveMs`, za cilj `finishMs`, puta `readTimeScale(window)` iz `platform/clock` — isto čekanje kao u kontroleru),
    `showsBubble(phase)` (oblačić u `speaking | gap | listening | waitingConfirm | speakingFinal`; tokom vožnje i na
    cilju nema oblačića).
  - `Bubble` (`ui/components/Bubble.tsx`): `{ image: WordImage, label, onTap }`; dugme (`aria-label`
    "Ponovi reč") koje popunjava slot `race-bubble` (180 × 180 sveta = 0,75 × širina auta); SVG oblačić sa repom
    nadole, emoji ~60 % širine ili fotografija 78 %; bez teksta reči; dodir → `controller.tapBubble()`; pojavljuje se
    samo prelivom providnosti (ne smanjuje se). Sliku crta `WordImage` (`bubble-image`; fotografiju čita iz repo-a i
    oslobađa object URL pri promeni zastavice/izlasku); `data-image-kind` oblačića je vrsta slike reči (`image.kind`).
  - `Confetti` (`ui/components/Confetti.tsx`): prop `burst` (signal-brojač `controller.confetti`); svaka promena
    prikazuje 24 SVG komadića ~1 s (`CONFETTI_MS`, CSS pad + providnost, `pointer-events: none`, `data-testid="confetti"`).
    Najkasniji komadić završava pad (`CONFETTI_FALL_MS` 800 ms + kašnjenje ≤ 200 ms) pre uklanjanja; gornja granica je
    `CONFETTI_MAX_MS` = 1500 ms. Uz `prefers-reduced-motion` sloj konfeta je `display: none` (zvuk `joy` i dalje svira).
  - Koren `race-screen` nosi `data-phase`, `data-flag-index`, `data-attempt`, `data-input-mode` iz `raceState`.
  - Dodir na mapu staze (HomeScreen) poziva `sfx.unlock()` i `synth.speak('')` (prazan warm-up, §11.6), pa navigira.
- **Cilj** (T-019): posle 5. zastavice `carPosition` = 6 i `RaceStage` vozi auto i kameru kroz karirani cilj prelazom
  `finishMs`. Na `FINISH_DONE` (faza `finished`) kontroler pušta `sfx fanfare`, izgovara `finishText` (ime auta, i
  deteta ako je uneto) i čuva napredak (`completeRace` → `onRaceCompleted` osvežava signal `progress`, pa početni
  ekran odmah prikazuje sledeću stazu otključanu). `RaceScreen` u fazi `finished` prikazuje sloj `race-finish`
  (`role="group"`, `aria-label` "Cilj! Pehar", iznad staze `z-index`): `Trophy` (`ui/components/Trophy.tsx`, SVG
  zlatni pehar, `data-testid="trophy"`, iskače kratkom CSS animacijom), slot `reward-new` sa ikonom nove nagrade
  (T-029, `data-reward-id`/`data-reward-kind`; bez nove nagrade prazan i skriven) i veliko okruglo dugme kućica `go-home` (`aria-label` "Kući", ≥ 96 px) →
  `navigate('#/', { replace: true })` (gest nazad na početnom ekranu ne pokreće ponovo završenu vožnju). Izlaskom se
  ekran demontira i vožnja se gasi (`dispose`), a započet upis napretka se završava. Raspored: uspravno sloj stoji
  gore, na nebu iznad auta; položeno desno od auta (auto je na ~35 % širine), pa pehar i dugme ne zaklanjaju Kikija.
  Nagrada i kućica stoje u redu ispod pehara (staje u visinu položenog ekrana).
- **Nova nagrada** (T-029): `RewardIcon` (`ui/components/RewardIcon.tsx`, `reward-icon`) na beloj kartici
  (`clamp(80px, 20vmin, 112px)`, kratko iskakanje): traka = obojen zaobljen pravougaonik (`reward-stripe`, sa obrubom
  da bela traka bude vidljiva), `aria-label` "Nova traka"; nalepnica = SVG crtež iz `ui/components/stickers.tsx`
  (`StickerShape { sticker, number }`, oko koordinatnog početka u kutiji 40 × 40; `number` je broj auta), "Nova
  nalepnica"; truba = dugme (≥ 64 px) sa `HornIcon`, "Nova truba", dodir → `sfx.play(hornSound(value))`.
- **Roditeljska potvrda i mikrofon** (T-020): dugme palca `parent-confirm` (`aria-label` "Potvrdi pokušaj", SVG palac
  `ThumbUpIcon`) stoji dole levo (`safe-area` + 12 px, 72 px, `opacity` 0,6) i poziva `controller.confirm()`
  (`PARENT_CONFIRM`); na cilju (`finished`) se ne prikazuje. `MicBanner` (`ui/components/MicBanner.tsx`, prop `show` =
  `raceState.micNotice`) je traka `mic-banner` (`role="status"`, bez modala i bez blokiranja dodira ispod) sa tekstom
  `strings.race.micBanner` — jedini tekst na stazi, namenjen roditelju. Stoji pri dnu desno od palca (uspravno), odnosno
  desno od auta (položeno, od 52 % širine), pa ne pokriva ni palac ni Kikija. Nestaje posle `MIC_BANNER_MS` = 6000 ms
  **realnog** vremena (ne `timeScale` — tekst mora da se pročita) ili dodirom i ne vraća se tokom iste vožnje
  (`micNotice` ostaje `true`). Sa `micEnabled=false` staza je od početka `confirmOnly` (faza `waitingConfirm`, bez
  tajmera), recognizer se ne startuje i traka se ne prikazuje.
- **Neuspeli pokušaji** (T-021): tok je ceo u reduceru (pravila 5–7, 10); UI nema poseban prikaz za njega.
  `data-attempt` raste 1 → `maxAttempts` i vraća se na 1 za sledeću zastavicu; u `speakingFinal` Kiki "priča"
  (`talking`) sporijim govorom (`slow`), pa u `advancing` vozi uz `engineSoft`. Fallback nema konfete, pohvalu ni
  statistiku uspeha, i nigde se ne prikazuje znak greške (crveni X, tekst greške, `error` klasa, `role="alert"`) —
  to proverava `e2e/race-fallback.spec.ts` (PRD §8).
- **Garaža** (T-031, `ui/screens/GarageScreen.tsx`, `data-testid="garage-screen"`; ulaz dodirom na `home-car`): gore
  (položeno levo) veliki auto `garage-car` (`data-horn`, `aria-label` "<ime auta>, zatrubi") sa `carLook(garage)` na
  `GarageBackdrop`; dodir pušta izabranu trubu (`sfx.unlock()` + `sfx.play(hornSound(garage.horn))`). Strelica nazad
  (`back`) gore levo → `#/`. Ispod (položeno desno) grupe pločica (`<ul aria-label>` Trake / Nalepnice / Trube,
  `garage-group-<kind>`), svaka pločica je dugme ≥ 64 × 64 px bez teksta (`clamp(64px, 18vmin, 96px)`), `data-testid="garage-item-<id>"`,
  `data-kind`, `data-selected` + `aria-pressed`, `aria-label` iz `strings.garage`. Čista funkcija
  `garageGroups(garage)` (`ui/screens/garageView.ts`) daje grupe: samo **zarađene** nagrade (redosled kataloga);
  `no-stripe` / `no-sticker` pločica postoji tek kad je zarađena bar jedna traka / nalepnica; osnovna truba
  `horn-basic` je uvek tu (prazna garaža = samo auto i osnovna truba). Izbor koji nije zarađena nagrada te vrste računa
  se kao prazan slot / osnovna truba. Dodir: traka/nalepnica → `selectReward`, `no-*` → `clearSlot(kind)`, truba →
  `selectReward` + puštanje. Novi izbor odmah ide u signal `garage` (početni ekran i staza ga crtaju) i upisuje se
  `repo.saveGarage` (upisi idu redom dodira; isti izbor se ne upisuje ponovo; greška upisa se samo loguje — dete ne
  vidi grešku). Izabrana pločica ima zeleni okvir. `HornIcon` prima boje (`bell`, `rim`, `neck`) da se trube razlikuju.
- Dečji ekrani: **bez teksta** (samo SVG/emoji); svaki interaktivni element ima `aria-label` (srpski) i
  min 64×64 px. Roditeljski ekrani: tekst, standardne forme, takođe ≥ 48 px dugmad.
- **Pristupačnost** (T-039): `e2e/a11y.spec.ts` automatski proverava dečje ekrane (početni — zaključane i
  otključane mape; staza — slušanje i cilj sa trubom; garaža — sve nagrade): svako `button`/`[role=button]` ≥ 64 × 64
  px (posle konačnih animacija) i sa nepraznim `aria-label`, `innerText` i SVG `<text>` bez slova (`\p{L}`; dozvoljeni
  emoji i cifre, npr. broj auta), `user-select: none` i sprečen `contextmenu`. Jedini tekst na stazi je `MicBanner`
  (za roditelja, samo kad mikrofon ne radi) i on nije deo te provere. Roditeljske rute (sve iz tabele iznad + dijalog
  potvrde): svako `input`/`select`/`textarea` ima `<label>`, `aria-label` ili `aria-labelledby`, svako dugme/link ima
  pristupačno ime, a vidljiv tekst (osim onemogućenih kontrola) kontrast ≥ 4,5 : 1 prema stvarnoj pozadini.
  `tests/infra/uiStrings.test.ts` (TypeScript AST) proverava `<html lang="sr-Latn-RS">` i da nijedan `.tsx` u `src/`
  (osim `*.test.tsx`) ni `.ts` u `ui/`/`app/` (osim `strings.ts`) ne piše tekst interfejsa direktno: JSX tekst sa
  slovima, literal u vidljivom atributu (`aria-label`, `title`, `alt`, `placeholder`, `label`…) ili kao JSX dete,
  literal sa č/ć/š/ž/đ/ćirilicom ili rečenica; izuzeci idu u `ALLOWLIST` u tom testu (uz razlog).

### 10.1 `data-testid` konvencija (e2e se oslanja na ovo)

| testid | element |
|---|---|
| `level-card-<levelId>` + `data-locked="true|false"` | mapa staze na početnom ekranu |
| `home-car` | auto na početnom ekranu (vodi u garažu) |
| `parent-gear` | zupčanik (početni i staza) |
| `pin-pad`, `pin-key-<0-9>`, `pin-delete`, `pin-cancel` | PIN overlay |
| `race-screen` + `data-phase`, `data-flag-index`, `data-attempt`, `data-input-mode` | koren staze |
| `car` + `data-state`, `data-sticker` (samo sa nalepnicom) | auto |
| `car-stripe` (`fill` = boja), `car-sticker` + `data-sticker` | traka i nalepnica na autu (samo kad postoje) |
| `track` | SVG staze (svet) |
| `race-viewport` | prozor kamere (ceo ekran staze, `overflow: hidden`) |
| `race-world` | sloj sveta koji kamera pomera (`transform`) |
| `race-car` + `data-position` (0 start, 1..5, 6 cilj) | sloj sa autom na stazi |
| `race-bubble` | slot za oblačić iznad auta (u `race-world`, samo kad ekran prosledi `bubble`) |
| `flag-<1..5>` + `data-raised` | zastavice |
| `finish-line` | karirani cilj |
| `bubble` + `data-image-kind` (`emoji`/`media` = vrsta slike reči), `bubble-image` (`<img>` kad je fotografija učitana) | oblačić i slika u njemu |
| `confetti` | konfete (~1 s posle zastavice) |
| `parent-confirm` | palac |
| `mic-banner` | poruka o mikrofonu |
| `trophy`, `reward-new` + `data-reward-id`, `data-reward-kind`, `go-home` | kraj staze |
| `reward-icon` + `data-reward-kind`, `reward-stripe` | ikona nagrade (traka: obojen pravougaonik) |
| `garage-screen`, `garage-car` + `data-horn` | garaža i veliki auto u njoj (dodir → truba) |
| `garage-item-<id>` + `data-selected`, `data-kind` (`<id>` = id nagrade, `horn-basic`, `no-stripe`, `no-sticker`), `garage-group-<kind>` | pločice garaže |
| `back` | strelica nazad |

Roditeljski ekrani koriste pristupačne uloge/labele (`getByRole('button', { name: 'Sačuvaj' })`), testid samo
gde je potrebno (`parent-levels`, `parent-level-<levelId>` + `word-count`, `parent-level-words`,
`word-row-<wordId>` + `has-recording`, `confirm-delete`, `word-editor` + `data-mode`, `pass-phrase-chip`,
`word-picture` + `data-image-kind`, `word-picture-image`, `word-image` (slika u redu liste), `recording-state` +
`data-recording`, `recording-now`, `recording-playing`, `parent-settings`, `parent-progress` + `data-period`,
`stats-level-<levelId>`, `stats-row-<wordId>` (ćelije `data-col`), `confirm-clear-stats`, `parent-backup`, `confirm-import`, `backup-busy`, `parent-gtb`, `gtb-file`, `gtb-busy`).

---

## 11. Zajednička pitanja

### 11.1 Autentifikacija / autorizacija
Nema naloga. Jedina "autorizacija" je roditeljska kapija (držanje 3 s + PIN) koja štiti od slučajnog
ulaska deteta — nije bezbednosna mera. PIN se čuva u `Settings` (localStorage) kao običan string (ADR-0006).

### 11.2 Greške
- Dečji deo **nikad** ne prikazuje greške ni modale. Kvar govora/audija → igra nastavlja (sinteza ne radi →
  `speak` resolve posle timeout-a; mikrofon ne radi → `confirmOnly` + `MicBanner`).
- Roditeljski deo: poruke inline (`role="alert"`) na srpskom iz `strings.ts`. Uvoz backup/gtb: prvo potpuna
  validacija, tek onda upis u jednoj transakciji; neuspeh → poruka, podaci netaknuti.
- Neuhvaćene greške: `window.onerror`/`unhandledrejection` → `console.error` (bez slanja bilo gde).

### 11.3 Logovanje i dijagnostika
Samo `console.debug` iza `import.meta.env.DEV`. Nema telemetrije.
E2E konfiguracija: ako postoji `window.__TRKA_E2E__ = { timeScale: number }` (postavlja ga **samo**
Playwright init script), `BrowserClock` množi sva čekanja igre tim faktorom (npr. 0.05 → 8 s tišine = 400 ms).
Ovo je jedini "test hook" u produkcionom kodu.

### 11.4 Konfiguracija
- `vite.config.ts`: `base: '/trka-reci/'`. Nema `.env` tajni. `import.meta.env.BASE_URL` za putanje.
- CSP (`index.html` meta): `default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:;
  style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' http: https:; worker-src 'self'`
  (`connect-src http: https:` samo zbog preuzimanja slika/snimaka iz `.gtb` sa http(s) adresa na zahtev roditelja).

### 11.5 Privatnost
- Nema fetch/XHR poziva osim: preuzimanja `imageUrl`/`audioUrl` pri `.gtb` uvozu (eksplicitna akcija roditelja).
- Ime deteta se koristi samo u `speakPhrase` pohvali. U repou (kod, testovi, fixture-i, docs) nema stvarnih imena
  dece — u testovima koristiti `"Dete Test"`.

### 11.6 Platformske napomene (Safari iOS)
- Audio i sinteza moraju se prvi put pokrenuti iz korisničkog gesta: dodir na mapu staze poziva `sfx.unlock()`
  i "prazan" `speechSynthesis.speak` warm-up pre navigacije.
- `100dvh` + `env(safe-area-inset-*)`; `touch-action: manipulation`; `user-select: none` u dečjem delu;
  onemogućiti kontekst meni na dugom držanju zupčanika (`contextmenu` preventDefault, `-webkit-touch-callout: none`).
  Ceo dečji deo (T-039): koreni `home-screen`, `race-screen` i `garage-screen` imaju `user-select: none`,
  `-webkit-touch-callout: none` i `onContextMenu={preventContextMenu}` (`ui/components/preventContextMenu.ts`), pa
  dugo držanje bilo gde (auto, mapa, oblačić, pločica) ne otvara meni browsera.

### 11.7 PWA (T-037, ADR-0007)
- `vite-plugin-pwa` u `vite.config.ts`: `strategies: 'generateSW'`, `registerType: 'autoUpdate'`,
  `injectRegister: 'script'` (plugin ubacuje `registerSW.js` i `<link rel="manifest">` u `dist/index.html`;
  izvorni `index.html` zato nema manifest link). SW (`dist/sw.js`) se registruje sa scope `/trka-reci/`.
- Workbox: `globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}']` (precache celog `dist/`, ikonice uključene;
  `includeManifestIcons: false` da nema duplih unosa), `navigateFallback: 'index.html'`, `cleanupOutdatedCaches`,
  `clientsClaim: true` (SW preuzima stranicu već pri prvom učitavanju; `skipWaiting` dolazi od `autoUpdate`).
- Manifest (`dist/manifest.webmanifest`): `id`/`start_url`/`scope` `/trka-reci/`, `name`/`short_name` "Trka reči",
  `lang: sr-Latn-RS`, `display: standalone`, `orientation: any`, `theme_color: #E53935`, `background_color: #FFD54F`;
  ikonice `generated/icon-192.png`, `generated/icon-512.png` (`any`) i `generated/icon-512.png` (`maskable`).
- `public/icon.svg` (512×512, puna pozadina, auto unutar sigurnog kruga 40 % za maskable, bez `<text>` — broj je
  putanja) → `scripts/gen-icons.mjs` (`prebuild`, `@resvg/resvg-js`, bez sistemskih fontova i bez mreže) →
  `public/generated/{icon-192,icon-512,apple-touch-icon}.png` (u `.gitignore`).
- `index.html`: `<meta name="theme-color" content="#E53935">`, `<link rel="icon" href="/icon.svg">`,
  `<link rel="apple-touch-icon" sizes="180x180" href="/generated/apple-touch-icon.png">` (Vite dodaje base).
- Testovi: `tests/infra/pwaIcons.test.ts` (ikonice, prebuild, gitignore, `index.html`), `e2e/pwa.spec.ts`
  (`serviceWorkers: 'allow'`: manifest u `dist/`, registracija SW-a, offline reload + staza, `network` greška).

---

## 12. Backup i uvoz

### 12.1 `.trka.json` (`core/backup/backupFormat.ts`)
```json
{
  "app": "trka-reci", "format": "trka-backup", "version": 1, "exportedAt": "ISO",
  "settings": { ...Settings },
  "progress": { "unlockedLevelIds": ["l1"], "completedRaces": 0 },
  "garage": { "earnedRewardIds": [], "stripe": null, "sticker": null, "horn": "horn-basic" },
  "words": [ { "id": "...", "levelId": "l3", "text": "...", "passPhrases": [], "order": 0,
               "image": { "kind": "emoji", "emoji": "🐶" } | { "kind": "dataUrl", "dataUrl": "data:image/jpeg;base64,..." },
               "audioDataUrl": "data:audio/webm;base64,..." | null } ],
  "stats": [ { ...StatBucket } ]
}
```
- `buildBackup(snapshot-with-dataUrls, settings, now)` i `parseBackup(text): { ok: true, data } | { ok: false, error: string }`
  su čisti; konverzija Blob ↔ data URL je u `platform/media/dataUrl.ts`.
- Tipovi: `BackupWord` (= `Word` bez `image.mediaId`/`recordingId`, sa `image: { kind: 'emoji' } | { kind: 'dataUrl' }`
  i `audioDataUrl: string | null`), `BackupSnapshot { words: BackupWord[]; stats; progress; garage }` (ulaz `buildBackup`),
  `BackupFile` (ceo fajl). `now` je u ms (`Clock.now()`), `exportedAt = new Date(now).toISOString()`. Izlaz ne deli
  objekte sa ulazom.
- `parseBackup` redom proverava: JSON → objekat sa `app`/`format` → `version === 1` → `exportedAt` (datum) →
  `settings` je objekat (polja kroz `sanitizeSettings`, neispravno polje ne obara uvoz) → `progress`
  (`unlockedLevelIds` ⊆ l1..l4, `completedRaces` ceo ≥ 0) → `garage` → `words` (neprazan `id`, jedinstven; `levelId`
  u l1..l4; tekst neprazan; `passPhrases` niz stringova; `order` ceo ≥ 0; slika emoji ili data URL; `audioDataUrl`
  `null`/nedostaje ili data URL; data URL = string koji počinje sa `data:`) → `stats` (`wordId`, `date` `YYYY-MM-DD`,
  brojači celi ≥ 0, `lastSuccessAt` string ili `null`). Prva greška se vraća; nepoznata polja se odbacuju.
- Poruke grešaka (srpski) su u konstanti `BACKUP_ERRORS` u `backupFormat.ts` (core ne sme da uvozi `ui/strings.ts`);
  UI prikazuje `result.error` bez izmene. Npr. „Fajl nije ispravan JSON.", „Ovo nije backup igre Trka reči.",
  „Nepodržana verzija backupa…", „Reč br. 2 ima nepoznat nivo „l5“.", „Statistika br. 1: „shown“ ne sme biti
  negativan broj.". Pokrivenost `src/core/backup` ≥ 90 % (prag u `vite.config.ts`).
- Uvoz **zamenjuje sve** (posle potvrde "Ovo će zameniti sve postojeće podatke"): `repo.replaceAll` (jedna transakcija)
  + `settingsStore.save`. Ime fajla izvoza: `trka-reci-YYYY-MM-DD.trka.json`.
- UI most (`ui/screens/parent/backupTransfer.ts`, T-034): `backupFileName(now)` (lokalni dan uređaja);
  `snapshotToBackup(RepositorySnapshot)` → `BackupSnapshot` (slika/snimak → data URL; reč čija slika nedostaje dobija
  `MISSING_IMAGE_EMOJI` 🖼️, snimak koji nedostaje → `null`; media na koje se nijedna reč ne poziva se ne izvozi);
  `backupToSnapshot(file, { now, newId? })` → `RepositorySnapshot` (svaki data URL → nov `MediaRecord` sa id-jem
  `crypto.randomUUID()`, `mimeType` iz data URL-a, `createdAt = now`; baca na neispravan data URL — poziva se pre bilo
  kakvog upisa); `applyBackup({ repo, settingsStore }, snapshot, settings)`: prvo `settingsStore.save` (sinhrono; greška
  → ništa nije promenjeno), pa `repo.replaceAll`; ako `replaceAll` ne uspe, vraćaju se prethodna podešavanja i greška se
  prosleđuje — neuspeo uvoz ne menja ni reči ni podešavanja. Uvoz menja i PIN (deo `Settings`).

### 12.2 `.gtb` (`core/gtb/gtbFormat.ts`)
- `parseGtb(text)` validira: `app === "govorni-trener"`, `format === "gtb-json"`, `version === 1`, `speechCards` je niz,
  svaka kartica ima neprazan string `word`; `easyCards` opciono niz. Greška → `{ ok:false, error }` sa jasnom porukom
  (npr. "Fajl nije iz aplikacije Govorni trener.", "Nepodržana verzija fajla.", "Fajl nije ispravan JSON.").
  Redosled provera: JSON → objekat sa `app` → `format` → `version` → `speechCards` niz → `easyCards` (nedostaje/`null`
  = prazno, inače niz) → kartice redom (objekat, neprazan `word` posle trim-a; `passPhrases` nedostaje ili niz). Prva
  greška se vraća. Poruke su u konstanti `GTB_ERRORS` u `gtbFormat.ts` (npr. „Kartica br. 2 nema reč.", „Laka kartica
  br. 1 nema reč."); UI prikazuje `result.error` bez izmene.
- Opciona polja su blaga (ne obaraju uvoz): `id` nedostaje → `''`; `order` nedostaje/nije broj → pozicija u nizu;
  `passPhrases` se trim-uju, a prazne i ne-string stavke odbacuju; `imageUrl`/`audioUrl` se zadržavaju samo ako su
  (posle trim-a) data URL ili `http(s)://` adresa — prazan ili drugi URL (`javascript:`, `file:`…) = kartica bez
  slike/snimka; `soundText` (samo easy) se čuva, ali se nikad ne koristi kao lista za prolaz. Nepoznata polja se odbacuju.
- Tipovi: `GtbSpeechCard`, `GtbEasyCard`, `GtbFile`, `ParseGtbResult`, `GtbWordDraft`.
- `gtbToWordDrafts(gtb, { includeEasy })` → nacrti reči sortirani po `order` (speech pa easy; stabilno): `text = word`,
  `passPhrases` (samo speech; easy uvek `[]`), `imageUrl?`, `audioUrl?`, `source: 'speech' | 'easy'`. Nivo, id i
  `order` nove reči bira UI. Izlaz ne deli objekte sa ulazom. Pokrivenost `src/core/gtb` ≥ 90 % (prag u `vite.config.ts`).
- `e2e/fixtures/primer.gtb`: izmišljen primer — 3 speech kartice (`sunce`, `riba`, `kapa`: SVG data URL slike, `riba`
  ima data URL snimak (WAV), `kapa` ima http URL slike) i 2 easy (`krava`, `ovca`); reči ne postoje u podrazumevanom l3.
- UI most (`ui/screens/parent/gtbImport.ts`, T-036): `importGtb(repo, text, { levelId, includeEasy, now, fetchFn?, newId? })`
  → `{ ok: true, report: { imported, skipped, missing } } | { ok: false, error }` (neispravan fajl — ništa se ne
  upisuje; neuspeo upis baca). Delovi: `planGtbImport(drafts, existing)` (preskakanje po `normalize(text)`, i
  duplikati unutar fajla — prvi se uvozi), `loadMediaBlob(url, kind)` (data URL → `dataUrlToBlob`; http(s) → `fetch`
  sa `credentials: 'omit'` i timeout-om 15 s; prihvata se samo `ok` odgovor, neprazan Blob i tip prazan /
  `application/octet-stream` / `image/*` za sliku, `audio/*`/`video/*` za snimak; inače `null`) i
  `prepareGtbImport(drafts, { levelId, startOrder, now })` (nove reči sa id-jem `crypto.randomUUID()`, `order` od
  kraja nivoa — `nextOrder`; slika koja nedostaje ili nije učitana → `MISSING_IMAGE_EMOJI` 🖼️). `missing` broji reči
  čija je slika ili snimak **naveden u fajlu**, a nije mogao da se učita (kartica bez slike/snimka se ne broji).
  Posle upisa UI zove `refreshWordCounts(repo)`.
- UI (BackupScreen): izbor fajla, izbor nivoa, checkbox "Uvezi i lake kartice"; data URL → Blob; http(s) →
  `fetch` (neuspeh → podrazumevani emoji 🖼️ / bez snimka, i broji se u izveštaju). Reči čiji normalizovan tekst već
  postoji u izabranom nivou se preskaču. Nove reči se dodaju na kraj nivoa. Ceo upis je jedna transakcija posle
  pripreme svih media (`repo.importWords`, ADR-0017); ako validacija ne prođe → poruka i ništa se ne menja.
  Izveštaj: "Uvezeno: N, preskočeno (već postoji): M, bez slike/snimka: K."

---

## 13. Strategija testiranja i CI

### 13.1 Nivoi testova
| Nivo | Alat | Šta | Gde |
|---|---|---|---|
| Unit (core) | Vitest, node env | normalize, matcher (tabela slučajeva po pravilu i osetljivosti), wordPicker (seed rng), raceMachine (svaki prelaz iz §8), progress, rewards, stats, settings, backup, gtb | `src/core/**/*.test.ts` |
| Unit (controller) | Vitest + fakes iz `platform/fakes` | raceController sa FakeClock/FakeRecognizer/FakeSynth/MemoryRepository: cela vožnja, otkazivanje govora, statistika upisana | `src/game/*.test.ts` |
| Storage | Vitest + `fake-indexeddb` | `repository.contract.ts` nad Memory i Idb; `replaceAll` atomično | `src/storage/*.test.ts` |
| Komponente | Vitest + happy-dom + @testing-library/preact | PinPad, HoldButton (fake timers), forme roditeljskog dela | `src/ui/**/*.test.tsx` |
| Infrastruktura | Vitest, node env | lint granice, verify.sh, CI/deploy, privatnost, treperenje, ikonice, tekstovi samo u `strings.ts` (AST) | `tests/infra/*.test.ts` |
| E2E | Playwright, Chromium, `devices['Pixel 7']`, `vite preview` build-a | scenariji iz PRD §8 + offline + privatnost | `e2e/*.spec.ts` |

Pokrivenost: Vitest coverage (v8) prag **90 % linija za `src/core/**`** (CI pada ispod praga).

### 13.2 E2E lažni govor (`e2e/support/fakes.ts`)
Init script (`page.addInitScript`) pre učitavanja aplikacije:
- `window.__TRKA_E2E__ = { timeScale: 0.05 }`.
- Zamenjuje `window.SpeechRecognition` i `window.webkitSpeechRecognition` klasom `FakeSpeechRecognition`
  (implementira `start/stop/abort`, `onresult/onerror/onend`, `continuous`, `interimResults`, `maxAlternatives`, `lang`).
  Kontroler: `window.__fakeSpeech = { say(text | string[], { final = true }), error(code), listening: boolean, startCount, lang, spoken, rates }`
  — `say` emituje `SpeechRecognitionEvent`-oliki objekat (`results[i][j].transcript`, `isFinal`, `resultIndex`)
  svim startovanim instancama i vraća njihov broj (0 ako niko ne sluša); `error(code)` emituje `onerror` pa `onend`.
  Kao u Chrome-u: `continuous` sesija gomila rezultate (interim se zamenjuje sledećim), `stop()`/`abort()` šalju
  `onend`, ponovni `start()` startovane instance baca `InvalidStateError`.
- Zamenjuje `window.speechSynthesis` (`Object.defineProperty`) lažnim objektom: `speak(u)` zabeleži `u.text` u
  `__fakeSpeech.spoken` i `u.rate` u `__fakeSpeech.rates` (paralelni nizovi; sporo ponavljanje = `SLOW_RATE`), posle 20 ms pozove `u.onend` (red čekanja, jedan po jedan); `getVoices()` vraća jedan
  `sr-RS` glas; `cancel()` šalje `onerror({ error: 'interrupted' })` neizgovorenim. Menja i
  `window.SpeechSynthesisUtterance`, jer pravi `utterance.voice` odbija glas koji nije nativni.
- Opcija `{ micDenied: true }`: `start()` emituje `onerror({ error: 'not-allowed' })`, a
  `navigator.mediaDevices.getUserMedia` odbija sa `NotAllowedError`.
- Helperi (`e2e/support/helpers.ts`): `installFakes(page, opts)`, `enterParent(page, pin='1234')` (drži zupčanik
  3,2 s preko `mouse.down`/`waitForTimeout`/`mouse.up`, pa unese PIN; delovi su i zasebni helperi
  `holdParentGear(page, ms)` i `typePin(page, digits)`), `startLevel(page, id)`,
  `waitForListening(page)` (čeka `data-phase="listening"` i `__fakeSpeech.listening`), `say(page, text)`.
- Snimanje glasa u e2e: Chromium flagovi `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`
  + `permissions: ['microphone']`.
- Service worker: `serviceWorkers: 'block'` podrazumevano; `e2e/pwa.spec.ts` (T-037) ga eksplicitno dozvoljava
  (`test.use({ serviceWorkers: 'allow' })`) i offline simulira sa `context.setOffline(true)`.

### 13.3 Playwright konfiguracija
- `webServer`: `npm run build && npm run preview -- --port 4173 --strictPort`, `baseURL: http://localhost:4173/trka-reci/`.
- `launchOptions.executablePath: process.env.PW_CHROMIUM_PATH || undefined`.
- **Ne** pokretati `npx playwright install` lokalno. U GitHub Actions: `npx playwright install --with-deps chromium`.
- `retries: process.env.CI ? 1 : 0`, `trace: 'on-first-retry'`.

### 13.4 `scripts/verify.sh`
```bash
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${PW_CHROMIUM_PATH:-}" ] && [ -e /opt/pw-browsers/chromium ]; then export PW_CHROMIUM_PATH=/opt/pw-browsers/chromium; fi
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run lint        # eslint + prettier --check
npm run typecheck   # tsc --noEmit
npm run test        # vitest run --coverage
npm run build       # gen-icons (prebuild) + vite build
npm run e2e         # playwright test
```
Svaki task mora završiti sa `scripts/verify.sh` → exit 0.

### 13.5 CI (GitHub Actions)
- `ci.yml`: `on: pull_request` (+ `push` na `develop`); Node 22 sa npm cache; `npm ci`, lint, typecheck,
  test, build, `npx playwright install --with-deps chromium`, e2e; upload Playwright report kao artefakt kad padne.
- `deploy.yml`: `on: push: branches [develop]` (+ `workflow_dispatch`); `permissions: contents: read, pages: write,
  id-token: write`; `concurrency: pages`; job `build`: `npm ci`, `npm run build`, `actions/upload-pages-artifact`
  (`path: dist`); job `deploy`: `actions/deploy-pages`, `environment: github-pages`.
  Preduslov (ručno, jednom): Settings → Pages → Source = "GitHub Actions".

---

## 14. Konvencije

- **Jezik**: identifikatori, imena fajlova i komentari u kodu na engleskom; svi tekstovi interfejsa na srpskom
  (latinica, ekavica) isključivo u `src/ui/strings.ts`; dokumentacija na srpskom.
- **Imenovanje**: `camelCase` funkcije/promenljive, `PascalCase` tipovi i komponente (`Car.tsx`), fajlovi modula
  `camelCase.ts`; testovi `*.test.ts(x)`, e2e `*.spec.ts`.
- **Stil**: Prettier (2 razmaka, single quotes, `printWidth: 100`, trailing commas), ESLint bez upozorenja
  (`--max-warnings 0`), TS `strict`, bez `any` (osim u e2e fakes uz komentar).
- **Funkcije u `core/`** su čiste: vreme (`now`), slučajnost (`rng`) i id-jevi se prosleđuju.
- **Commit poruke**: Conventional Commits, opis na srpskom: `feat(race): dodaj stanje slušanja`,
  `fix(matcher): ...`, `test(e2e): ...`, `chore(ci): ...`, `docs: ...`. U poruci referenciraj task (`T-012`).
- **Grane / PR**: jedna grana po tasku (`task/T-012-kratko-ime`), PR u `develop`, jedan task = jedan PR,
  CI mora biti zelen.
- **Dodavanje novog modula**: (1) čista logika u `src/core/<oblast>/` sa testovima; (2) ako treba browser API —
  port u `platform/ports.ts`, adapter u `platform/`, fake u `platform/fakes/`; (3) servis se dodaje u `AppServices`
  i instancira u `main.tsx`; (4) UI u `src/ui/`; (5) tekstovi u `strings.ts`; (6) ažuriraj ovaj dokument ako se
  menja ugovor.
- **Grafika i zvuk**: samo SVG/CSS/canvas u kodu i Web Audio sinteza; zabranjeno dodavanje slika, fontova ili
  audio fajlova (izuzetak: `public/icon.svg` i iz njega generisani PNG-ovi u `dist/`).

---

## 15. Rizici i otvorena pitanja (sa odlukama)

| Rizik / pitanje | Odluka |
|---|---|
| Chrome `sr-RS` vraća ćirilicu | Normalizacija transliteriše ćirilicu (§7.1). |
| Prepoznavanje ne razume dečji izgovor | Liste za prolaz + roditeljska potvrda kao glavni put; igra uvek ide dalje posle N pokušaja. |
| Nema `sr-RS` glasa za sintezu na uređaju | Fallback `sr*` → `hr*`/`bs*` → podrazumevani glas uz `lang='sr-RS'`; preporuka roditelju (O igri) da snimi svoj glas. |
| `speechSynthesis` ne šalje `end` na nekim Androidima | Timeout resolve (§6). |
| Prepoznavanje ne radi offline (`network` greška) | `MIC_UNAVAILABLE` → samo roditeljska potvrda + poruka roditelju. |
| Safari iOS: autoplay/gest ograničenja, drugačiji MediaRecorder MIME | Unlock na prvi dodir; izbor MIME tipa; CI WebKit smoke projekat (T-042). |
| Auto "čuje sam sebe" | Recognizer se pokreće tek posle govora + 600 ms; rezultati van `listening` se ignorišu. |
| Nivo 1: "uuu"/"aaa" se posle collapse svode na 1 slovo | Provera dužine ≥ 2 je pre `collapseRepeats`; liste za prolaz imaju 2-slovne varijante. |
| GitHub Pages izvor mora biti "GitHub Actions" | Ručni korak vlasnika repoa, opisan u README (T-043). |
| Da li nagrada za svaku vožnju ili samo prvi put po stazi | Za svaku završenu vožnju, redom, dok se katalog ne potroši (ADR-0005). |
| Izlaz sa staze posle PIN-a | Ide na početni ekran (ne u roditeljski deo) (ADR-0006). |
| Na uspravnom telefonu staza je tanka traka, auto sićušan | Svet + kamera koja prati auto; auto ≥ 40 % širine uspravno, ≥ 25 % položeno; veliki oblačić (ADR-0013, T-044). |
| Veličina backupa sa snimcima | Slike se smanjuju na ≤ 512 px JPEG; snimci max 10 s. |

---

## 16. Odluke (ADR)

| ADR | Tema |
|---|---|
| [ADR-0001](decisions/ADR-0001-ui-preact-typescript-vite.md) | Preact + TypeScript + Vite |
| [ADR-0002](decisions/ADR-0002-hash-router.md) | Hash router |
| [ADR-0003](decisions/ADR-0003-skladistenje-indexeddb-localstorage.md) | IndexedDB (idb) + localStorage |
| [ADR-0004](decisions/ADR-0004-e2e-lazni-govor-i-timescale.md) | E2E lažni Web Speech + `timeScale` |
| [ADR-0005](decisions/ADR-0005-nagrade-za-svaku-voznju.md) | Nagrada za svaku vožnju |
| [ADR-0006](decisions/ADR-0006-roditeljska-kapija-pin-i-izlaz.md) | Roditeljska kapija, PIN, izlaz sa staze |
| [ADR-0007](decisions/ADR-0007-pwa-vite-plugin-pwa-ikonice.md) | PWA i ikonice |
| [ADR-0008](decisions/ADR-0008-tok-staze-kao-cist-reducer.md) | Tok staze kao čist reducer |
| [ADR-0009](decisions/ADR-0009-poredjenje-reci-cirilica-i-oblici.md) | Detalji poređenja reči |
| [ADR-0010](decisions/ADR-0010-statistika-i-pohvala.md) | Statistika i pohvala |
| [ADR-0011](decisions/ADR-0011-webkit-smoke-u-ci.md) | WebKit smoke u CI |
| [ADR-0012](decisions/ADR-0012-racemachine-idle-i-tipovi-u-core.md) | `idle` faza staze; `SfxName`/`RecognizerError` u core |
| [ADR-0013](decisions/ADR-0013-krupna-staza-i-kamera.md) | Krupna staza: razmera po orijentaciji, kamera prati auto |
| [ADR-0014](decisions/ADR-0014-seed-u-jednoj-transakciji.md) | Seed kroz `Repository.seedOnce`; `replaceAll` postavlja `seeded`; fallback na memoriju |
| [ADR-0015](decisions/ADR-0015-kraj-roditeljske-sesije.md) | Roditeljska sesija se završava i pri izlasku na dečju rutu |
| [ADR-0016](decisions/ADR-0016-recorder-auto-stop.md) | Recorder: `onAutoStop` u portu, limit 10 s u realnom vremenu, snimak se čuva na Sačuvaj |
| [ADR-0017](decisions/ADR-0017-gtb-uvoz-importwords.md) | `.gtb` uvoz: `Repository.importWords` (jedna transakcija), brojanje "bez slike/snimka" |
