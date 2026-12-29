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

