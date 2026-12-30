/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

/** GitHub Pages serves the app from https://<owner>.github.io/trka-reci/ (also the PWA scope). */
const APP_BASE = '/trka-reci/';

export default defineConfig({
  base: '/trka-reci/', // = APP_BASE
  plugins: [
    preact(),
    // PWA (ADR-0007): Workbox generateSW precaches the whole build so the game works offline after the
    // first load; the SW registers itself (injected registerSW.js) with scope = base (/trka-reci/).
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'generateSW',
      injectRegister: 'script',
      // Written to dist/manifest.webmanifest; the plugin injects <link rel="manifest"> into index.html.
      // Icon paths are relative to the manifest (public/generated/ comes from scripts/gen-icons.mjs).
      manifest: {
        id: APP_BASE,
        name: 'Trka reči',
        short_name: 'Trka reči',
        description: 'Igra za vežbanje govora: crveni auto Kiki vozi kad dete ponovi reč.',
        lang: 'sr-Latn-RS',
        dir: 'ltr',
        start_url: APP_BASE,
        scope: APP_BASE,
        display: 'standalone',
        orientation: 'any',
        theme_color: '#E53935',
        background_color: '#FFD54F',
        icons: [
          { src: 'generated/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'generated/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          // Full-bleed background, the car stays inside the maskable safe circle (public/icon.svg).
          {
            src: 'generated/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      // globPatterns already precache every file of dist/ (icons included); avoid duplicate entries.
      includeManifestIcons: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Take control of the page that installed the SW (first load), so it is offline-ready at once.
        clientsClaim: true,
      },
    }),
  ],
  test: {
    // Node environment by default (core logic has no DOM); component tests (*.test.tsx) use happy-dom.
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'happy-dom',
          include: ['src/**/*.test.tsx'],
          // Vitest stubs CSS as empty strings; let `*.css?raw` through so component tests can
          // inspect stylesheet rules (e.g. Car.css animations, reduced motion).
          css: { include: [/\.css\?raw$/] },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/core/**'],
      exclude: ['src/core/**/*.test.ts', 'src/core/**/*.test.tsx'],
      reporter: ['text', 'html'],
      // Lines threshold for the pure game logic (architecture §13.1).
      // Per-module thresholds required by individual tasks are listed as globs.
      thresholds: {
        lines: 90,
        'src/core/backup/**': { lines: 90 },
        'src/core/gtb/**': { lines: 90 },
      },
    },
  },
});
