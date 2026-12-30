import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from './repoRoot';

/** PWA icons and HTML metadata (T-037, ADR-0007). The built manifest is checked in e2e/pwa.spec.ts. */

const scriptPath = join(repoRoot, 'scripts/gen-icons.mjs');
const script = readFileSync(scriptPath, 'utf8');
const svg = readFileSync(join(repoRoot, 'public/icon.svg'), 'utf8');
const html = readFileSync(join(repoRoot, 'index.html'), 'utf8');
const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
};

/** Width and height from the IHDR chunk of a PNG file (throws if it is not a PNG). */
function pngSize(file: string): { width: number; height: number } {
  const buf = readFileSync(file);
  expect(buf.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const outDir = mkdtempSync(join(tmpdir(), 'trka-icons-'));
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

describe('public/icon.svg', () => {
  it('is a hand-drawn square SVG of the red car, with no text, raster images or external references', () => {
    expect(svg).toMatch(/<svg[^>]*viewBox="0 0 512 512"/);
    expect(svg).toContain('#E53935');
    expect(svg).not.toMatch(/<text|<image|<use|href=|@import|url\(/);
  });
});

describe('scripts/gen-icons.mjs', () => {
  it('runs from prebuild, so `npm run build` (verify.sh, CI and deploy) always generates the icons', () => {
    expect(pkg.scripts.prebuild).toBe('node scripts/gen-icons.mjs');
    expect(pkg.devDependencies).toHaveProperty('@resvg/resvg-js');
    expect(pkg.devDependencies).toHaveProperty('vite-plugin-pwa');
  });

  it('works offline: only local files and the bundled renderer, no system fonts, no network APIs', () => {
    const imports = [...script.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports.sort()).toEqual(['@resvg/resvg-js', 'node:fs', 'node:path', 'node:url']);
    expect(script).not.toMatch(/\bfetch\(|https?:\/\/|node:(https?|net|dns)\b/);
    expect(script).toContain('loadSystemFonts: false');
  });

  it('renders icon-192.png, icon-512.png and apple-touch-icon.png (180) from the SVG', () => {
    // Network access is not needed: point every proxy at a closed port.
    const deadProxy = 'http://127.0.0.1:9';
    execFileSync(process.execPath, [scriptPath, join(repoRoot, 'public/icon.svg'), outDir], {
      env: { ...process.env, HTTP_PROXY: deadProxy, HTTPS_PROXY: deadProxy, NO_PROXY: '' },
      stdio: 'pipe',
    });
    expect(pngSize(join(outDir, 'icon-192.png'))).toEqual({ width: 192, height: 192 });
    expect(pngSize(join(outDir, 'icon-512.png'))).toEqual({ width: 512, height: 512 });
    expect(pngSize(join(outDir, 'apple-touch-icon.png'))).toEqual({ width: 180, height: 180 });
  });

  it('generated PNGs are git-ignored and not committed', () => {
    const ignore = readFileSync(join(repoRoot, '.gitignore'), 'utf8').split('\n');
    expect(ignore).toContain('public/generated/');
    const tracked = execFileSync('git', ['ls-files', '--', 'public/generated', '*.png'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim();
    expect(tracked).toBe('');
  });
});

describe('CI builds the icons before e2e', () => {
  it('ci.yml runs npm run build (prebuild → gen-icons) before the e2e tests', () => {
    const ci = parse(readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8')) as {
      jobs: Record<string, { steps: { run?: string }[] }>;
    };
    const runs = Object.values(ci.jobs).flatMap((j) => j.steps.map((s) => s.run ?? ''));
    const build = runs.indexOf('npm run build');
    const e2e = runs.indexOf('npm run e2e');
    expect(build).toBeGreaterThanOrEqual(0);
    expect(build).toBeLessThan(e2e);
  });
});

describe('index.html', () => {
  it('has the theme color and the apple-touch-icon (the manifest link is injected by vite-plugin-pwa)', () => {
    expect(html).toMatch(/<meta name="theme-color" content="#E53935"\s*\/?>/);
    expect(html).toMatch(
      /<link rel="apple-touch-icon" sizes="180x180" href="\/generated\/apple-touch-icon\.png"\s*\/?>/,
    );
    expect(html).toMatch(/<link rel="icon" type="image\/svg\+xml" href="\/icon\.svg"\s*\/?>/);
  });
});
