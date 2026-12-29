# ADR-0004: E2E — lažni Web Speech API kroz init script i `timeScale`

**Status:** prihvaćeno

## Kontekst
PRD traži E2E u headless browseru sa lažnim prepoznavanjem govora, uključujući čekanje od 8 s tišine i
N pokušaja. Headless Chromium nema pouzdan `speechSynthesis` ni prepoznavanje govora.

## Opcije
1. Test-only build sa lažnim adapterima — produkcioni kod se ne testira kroz pravi adapter.
2. Playwright `page.clock` za vreme — nepouzdano u kombinaciji sa media API-jima i animacijama.
3. **Init script koji zamenjuje `window.(webkit)SpeechRecognition` i `window.speechSynthesis`** lažnim
   implementacijama koje kontroliše test, plus opcioni `window.__TRKA_E2E__.timeScale` koji skraćuje čekanja igre.

## Odluka
Opcija 3. Produkcioni adapteri (`webSpeechRecognizer`, `speechSynth`) rade nad lažnim browser API-jem, pa se
testira i njihova logika. Jedini test hook u produkcionom kodu je čitanje `window.__TRKA_E2E__?.timeScale`
u `BrowserClock`. Odbijen mikrofon simulira se greškom `not-allowed` i odbijanjem `getUserMedia`.
Snimanje glasa koristi Chromium flagove za lažni mikrofon. Držanje zupčanika (3 s) se NE skalira.

## Posledice
- E2E su brzi i deterministički (8 s → 400 ms pri `timeScale: 0.05`).
- Svako čekanje igre mora ići kroz `Clock` port (ne direktan `setTimeout`), inače neće biti skalirano.
