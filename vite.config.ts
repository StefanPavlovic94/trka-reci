/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  // GitHub Pages serves the app from https://<owner>.github.io/trka-reci/
  base: '/trka-reci/',
  plugins: [preact()],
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
