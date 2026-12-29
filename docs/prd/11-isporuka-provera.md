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

