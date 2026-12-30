#!/usr/bin/env node
/**
 * Renders the PWA icons from public/icon.svg (ADR-0007): icon-192.png, icon-512.png and
 * apple-touch-icon.png (180 × 180) into public/generated/ (git-ignored; Vite copies it to dist/).
 *
 * Runs from `prebuild`. Fully offline: only the local SVG and @resvg/resvg-js (native renderer
 * shipped through npm). System fonts are not loaded — the icon has no text.
 *
 * Usage: node scripts/gen-icons.mjs [svgPath] [outDir]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Output file name → square size in px. */
export const ICONS = {
  'icon-192.png': 192,
  'icon-512.png': 512,
  'apple-touch-icon.png': 180,
};

/**
 * Renders every icon of `ICONS` from `svgPath` into `outDir` (created if missing).
 * Returns the written file paths.
 */
export function generateIcons(
  svgPath = join(root, 'public/icon.svg'),
  outDir = join(root, 'public/generated'),
) {
  const svg = readFileSync(svgPath);
  mkdirSync(outDir, { recursive: true });
  return Object.entries(ICONS).map(([name, size]) => {
    const resvg = new Resvg(svg, {
      fitTo: { mode: 'width', value: size },
      font: { loadSystemFonts: false },
    });
    const file = join(outDir, name);
    writeFileSync(file, resvg.render().asPng());
    return file;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [svgPath, outDir] = process.argv.slice(2);
  const files = generateIcons(svgPath && resolve(svgPath), outDir && resolve(outDir));
  for (const file of files) console.log(`gen-icons: ${file}`);
}
