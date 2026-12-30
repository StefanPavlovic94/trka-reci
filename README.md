# Trka reči

Statička PWA igra za vežbanje govora (Preact + TypeScript + Vite). Detalji: `docs/prd/` i
`docs/architecture.md`.

## Razvoj

Potreban je Node 22 i npm.

```bash
npm ci
npm run dev        # razvojni server (http://localhost:5173/trka-reci/)
npm run lint       # ESLint (bez upozorenja) + Prettier provera
npm run typecheck  # tsc --noEmit
npm run test       # Vitest unit testovi sa pokrivenošću (src/core ≥ 90 % linija)
npm run build      # ikonice (prebuild: scripts/gen-icons.mjs) + produkcioni build u dist/ (base /trka-reci/)
npm run e2e        # Playwright e2e (build + preview na portu 4173)
```

Sve provere odjednom: `bash scripts/verify.sh` (isto što radi CI).

E2E koristi Chromium iz promenljive `PW_CHROMIUM_PATH` ako je postavljena (verify.sh je sam
postavlja na `/opt/pw-browsers/chromium` kad taj fajl postoji); inače podrazumevani Playwright
browser (`npx playwright install chromium`).

## PWA i offline

Build pravi `manifest.webmanifest` i service worker (`vite-plugin-pwa`), koji kešira celu aplikaciju:
posle prvog učitavanja igra radi i bez mreže (osim prepoznavanja govora — tada auto čeka roditeljsku
potvrdu). PNG ikonice se generišu iz `public/icon.svg` u `public/generated/` pri svakom build-u i
nisu u repou.

## Deploy

Na svaki push u `develop` (i ručno preko „Run workflow“) workflow `.github/workflows/deploy.yml`
pravi build (`npm run build`, base `/trka-reci/`) i objavljuje `dist/` na GitHub Pages:
https://<owner>.github.io/trka-reci/

Ručni preduslov (jednom po repozitorijumu): Settings → Pages → Build and deployment → Source =
„GitHub Actions“. Bez toga deploy job pada.
