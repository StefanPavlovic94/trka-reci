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
