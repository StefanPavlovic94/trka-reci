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
npm run build      # produkcioni build u dist/ (base /trka-reci/)
npm run e2e        # Playwright e2e (build + preview na portu 4173)
```

Sve provere odjednom: `bash scripts/verify.sh` (isto što radi CI).

E2E koristi Chromium iz promenljive `PW_CHROMIUM_PATH` ako je postavljena (verify.sh je sam
postavlja na `/opt/pw-browsers/chromium` kad taj fajl postoji); inače podrazumevani Playwright
browser (`npx playwright install chromium`).

## Deploy

Na svaki push u `develop` (i ručno preko „Run workflow“) workflow `.github/workflows/deploy.yml`
pravi build (`npm run build`, base `/trka-reci/`) i objavljuje `dist/` na GitHub Pages:
https://<owner>.github.io/trka-reci/

Ručni preduslov (jednom po repozitorijumu): Settings → Pages → Build and deployment → Source =
„GitHub Actions“. Bez toga deploy job pada.
