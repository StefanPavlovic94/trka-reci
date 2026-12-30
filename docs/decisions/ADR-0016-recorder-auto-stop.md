# ADR-0016: Recorder — `onAutoStop` u portu, limit 10 s u realnom vremenu, snimak se čuva na Sačuvaj

**Status:** prihvaćeno (T-026)

## Kontekst
Arhitektura (§6) traži da recorder sam zaustavi snimanje posle 10 s, ali port `Recorder` je imao samo
`start()`/`stop()`: UI ne bi saznao da je snimanje stalo i i dalje bi prikazivao "Snimam… / Stop". Svako čekanje
igre ide kroz `BrowserClock`, koji e2e skalira (`timeScale` 0.05) — 10 s bi u e2e postalo 0,5 s, pa snimak od ~1 s
iz PRD §8 ne bi bio moguć. Treba odlučiti i kada se snimak upisuje u `media`.

## Odluka
- Port dobija `onAutoStop: (() => void) | null`. Posle `MAX_RECORDING_MS` (10 000) adapter zove
  `MediaRecorder.stop()`, a kad je snimak gotov, `onAutoStop`; sledeći `stop()` vraća taj snimak. Editor na
  `onAutoStop` radi isto što i na "Stop".
- Tajmer limita je realno vreme (`timers` iz `window`), ne `Clock` igre: limit ograničava veličinu snimka
  (backup), nije tempo igre.
- Greške `start()` su `Error` sa porukom iz `RecorderError` (`'not-allowed' | 'unsupported' | 'failed'`).
- Kao fotografija (T-025), snimak se u `media` (`kind: 'audio'`) i `word.recordingId` upisuje tek na Sačuvaj;
  zamena i "Obriši snimak" brišu stari `MediaRecord` posle uspešnog `saveWord`; neuspeh `saveWord` briše novi.

## Posledice
- Svaka implementacija `Recorder`-a (i `FakeRecorder`) mora da podrži `onAutoStop`.
- Otkaži u editoru nikad ne menja podatke; nema siročadi u `media`.
- U e2e limit od 10 s se ne može dostići brzo; pokriva ga unit test sa `FakeClock`-om i lažnim `MediaRecorder`-om.
