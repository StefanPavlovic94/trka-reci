# ADR-0013: Krupna staza — razmera po orijentaciji i kamera koja prati auto

**Status:** prihvaćeno (izmena plana #1; implementira T-044)

## Kontekst
T-011 je napravio stazu kao jedan SVG 1000×400 koji staje u širinu ekrana (sve zastavice i cilj stalno vidljivi,
auto širok 120/1000 = 12 % staze). Na uspravnom telefonu (412×915) to je tanka traka u gornjoj polovini, a Kiki je
širok ~50 px — dete ga jedva vidi, a oblačić sa slikom reči bi bio još manji. Vlasnik projekta traži:
- uspravno: Kiki širok **najmanje 40 %** širine ekrana, staza krupna;
- položeno: Kiki širok **najmanje 25 %** širine ekrana;
- staza prati Kikija (kamera se pomera) umesto da je svih 5 zastavica stalno vidljivo;
- oblačić sa slikom reči **veliki**, iznad Kikija.

PRD (§3.2, §6) traži bočni pogled sa 5 zastavica i ciljem i da se "staza prilagođava širini ekrana"; ne traži da sve
zastavice budu istovremeno vidljive, pa je ovo doterivanje u okviru PRD-a, a ne izmena zahteva.

## Opcije
1. Samo uvećati SVG (`preserveAspectRatio="slice"`) i pustiti da se ivice odseku — auto na startu i na cilju bi
   ispao van ekrana, nema praćenja.
2. Skrolovanje kontejnera (`scrollLeft`) — mešanje sa korisničkim skrolom i gestovima, teško za e2e i Safari.
3. **Svet + kamera**: staza je "svet" fiksne geometrije u svetskim jedinicama; prozor (`race-viewport`,
   `overflow: hidden`) prikazuje isečak sveta, a sloj sveta (`race-world`) se pomera CSS `transform`-om koji računa
   čista funkcija kamere iz veličine prozora i pozicije auta.

## Odluka
Opcija 3.
- `ui/components/trackLayout.ts` ostaje izvor geometrije sveta (x-pozicije start/5 zastavica/cilj, širina auta,
  put, jarboli). Geometrija sme da se menja (npr. veći razmak zastavica, niži jarboli, svet proširen levo od starta
  i desno od cilja) dok `trackLayout()` vraća 7 rastućih x-pozicija sa istim značenjem indeksa (0 start, 1..5
  zastavice, 6 cilj).
- Nova čista funkcija `camera({ width, height }, position)` u `ui/components/camera.ts` (bez DOM-a, unit testovi)
  vraća `{ scale, x, y }` (px po svetskoj jedinici i pomeraj sveta u px):
  - `scale` tako da je auto širok `CAR_SCREEN_FRACTION` širine prozora: uspravno (`height ≥ width`) cilj 0,45
    (minimum 0,40), položeno cilj 0,28 (minimum 0,25). Ako vertikalni pojas koji mora da stane (oblačić iznad auta,
    auto, put) ne bi stao u visinu prozora, `scale` se smanjuje da pojas stane. Geometrija sveta (visina auta,
    oblačića i jarbola) mora biti takva da je rezultat i dalje ≥ minimuma na podržanim viewport-ima (uspravno 360×740 … 430×932 i 768×1024, položeno
    740×360 … 932×430 i 1024×768).
  - Horizontalno: centar auta stoji na fiksnom udelu širine prozora (`CAR_SCREEN_X`, ~0,35), pa je ispred auta
    vidljiva sledeća zastavica (ili cilj). Kamera se **ne** zaključava na ivice sveta; Track crta pozadinu (nebo,
    brda, trava, put) i levo od starta i desno od cilja dovoljno daleko da prozor uvek bude popunjen. Zato auto na
    startu nije u levom uglu i ne preklapa palac (dole levo).
  - Vertikalno: put je u donjem delu prozora; u uspravnom položaju ispod puta ostaje trava (mesto za palac), a nebo
    popunjava prostor iznad. Oblačić i vrh podignute zastavice moraju biti u prozoru.
- `RaceStage` (`ui/components/RaceStage.tsx`) sklapa prozor, svet (Track + sloj auta) i slot za oblačić; veličinu
  prozora prati `ResizeObserver`-om (promena orijentacije samo preračuna kameru, stanje igre se ne dira).
  Auto se u svetu pozicionira `transform`-om; kada se `position` promeni, auto i svet prelaze istom CSS tranzicijom
  (trajanje `TIMING.driveMs`, odnosno `finishMs` za cilj, skalirano `timeScale`-om), pa auto vizuelno ostaje na
  `CAR_SCREEN_X` a staza klizi ispod njega. Controller i dalje ne čeka `transitionend` (§8).
- **Oblačić** je deo sveta (prati auto), stoji iznad auta, širok najmanje 0,7 × širina auta, a slika reči
  (emoji/slika) zauzima većinu oblačića. Ceo oblačić je u prozoru.

## Posledice
- e2e provere iz T-011 "sve zastavice i cilj su na ekranu" i "staza drži 5:2 i staje u širinu" više ne važe;
  T-044 ih zamenjuje proverama veličine auta, vidljivosti auta i sledeće zastavice i odsustva skrola.
- T-018 (oblačić, vožnja), T-019 (cilj), T-038 (glatka vožnja) i T-040 (orijentacija) grade na `RaceStage`.
- `data-testid` dobija `race-viewport` i `race-world` (§10.1); `race-car` + `data-position` ostaju.
- Na veoma širokim/niskim ekranima van podržanog opsega auto može biti manji od minimuma (scale ograničen
  visinom) — prihvatljivo; igra i dalje radi.
