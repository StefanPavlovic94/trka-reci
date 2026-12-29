# ADR-0011: Safari iOS kompatibilnost — WebKit smoke testovi samo u CI

**Status:** prihvaćeno

## Kontekst
PRD traži ispravan prikaz na Safariju za iOS. Lokalno okruženje agenata ima samo Chromium (`/opt/pw-browsers/chromium`)
i zabranjeno je `npx playwright install` lokalno.

## Odluka
- Glavni e2e paket radi na Chromium-u (`devices['Pixel 7']`), lokalno i u CI.
- Dodatni Playwright projekat `webkit-smoke` (`devices['iPhone 13']`) sa malim skupom testova (početni ekran,
  cela staza uz roditeljske potvrde, roditeljski deo se otvara) pokreće se **samo u CI** (`npx playwright install --with-deps webkit`),
  i samo kad je `PW_WEBKIT=1`. `scripts/verify.sh` ga ne pokreće.
- Kod koristi samo API-je dostupne u Safariju 15+ (`webkitSpeechRecognition`, MediaRecorder sa `audio/mp4`, `dvh` sa fallback-om).

## Posledice
- Regresije prikaza na WebKit-u se hvataju u CI; stvarni iPhone test ostaje ručan (roditelj preko Pages linka).
