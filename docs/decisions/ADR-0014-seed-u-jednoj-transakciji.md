# ADR-0014: Seed kroz `Repository.seedOnce`; `replaceAll` postavlja `seeded`; fallback na memoriju

**Status:** prihvaćeno (T-012)

## Kontekst
§5.3 traži da se podrazumevani sadržaj upiše samo pri prvom pokretanju (oznaka `meta.seeded`), a §5.4 nije
imao način da se ta oznaka pročita ili upiše. Takođe: `replaceAll` (uvoz backupa) briše sve store-ove, pa i
`meta` — bez oznake bi sledeći start ponovo upisao podrazumevane reči preko uvezenih podataka. I na kraju:
IndexedDB ponekad nije dostupan (privatni režim nekih browsera, blokirana baza).

## Opcije
1. (a) `isSeeded()` + `markSeeded()` u interfejsu (dva koraka; prekid između njih ostavlja polovičan seed);
   (b) generički `getMeta/setMeta`; (c) **jedna metoda `seedOnce(data)`** — provera i upis u jednoj transakciji.
2. `replaceAll`: (a) čuva postojeću oznaku; (b) **uvek postavlja `seeded`**.
3. Neuspeh IndexedDB-a: (a) prazan/greška ekran; (b) **`MemoryRepository` kao rezerva** (igra radi, bez čuvanja).

## Odluka
1(c): `seedOnce(data: SeedData): Promise<boolean>` — ako `seeded` ne postoji, upisuje reči, `Progress`,
`Garage` i `seeded` atomično i vraća `true`; inače ništa ne menja. `storage/seed.ts` određuje **šta** se upisuje
(`DEFAULT_WORDS`, `DEFAULT_PROGRESS`, `DEFAULT_GARAGE`), repo samo **kako**.
2(b): posle uvoza baza je po definiciji inicijalizovana.
3(b): dečji deo nikad ne prikazuje greške (§11.2); greška se loguje (`console.error`).

## Posledice
- Interfejs `Repository` ima metodu više; contract je pokriva nad obe implementacije.
- `DEFAULT_GARAGE` je za sada u `storage/repository.ts` (core/rewards još ne postoji); može se preseliti u core.
- `app/bootstrap.ts` sadrži startnu sekvencu (testabilna bez browsera); `main.tsx` samo prosleđuje adaptere.
