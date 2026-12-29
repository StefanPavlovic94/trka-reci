import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from './repoRoot';

/** Shipped or test code: everything that ends up in the app or drives it. */
const scannedRoots = ['index.html', 'src', 'public', 'e2e', 'package.json'];

function listFiles(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((entry) => listFiles(join(path, entry)));
}

const files = scannedRoots.flatMap((root) => listFiles(join(repoRoot, root)));
const textFiles = files.filter((f) =>
  ['.html', '.ts', '.tsx', '.css', '.json', '.svg', '.js', '.mjs'].includes(extname(f)),
);

const analyticsPattern =
  /google-analytics|googletagmanager|gtag\(|plausible|mixpanel|segment\.(io|com)|posthog|hotjar|sentry|amplitude|matomo|clarity\.ms/i;

describe('privacy and originality constraints', () => {
  it('index.html loads no external scripts, styles or fonts', () => {
    const html = readFileSync(join(repoRoot, 'index.html'), 'utf8');
    const refs = [...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(ref, `external reference in index.html: ${ref}`).not.toMatch(/^(https?:)?\/\//i);
    }
  });

  it('has no analytics or tracking code in shipped files or dependencies', () => {
    const offenders = textFiles.filter((f) => analyticsPattern.test(readFileSync(f, 'utf8')));
    expect(offenders.map((f) => relative(repoRoot, f))).toEqual([]);
  });

  it('contains no font files and no web font services', () => {
    const fontFiles = files.filter((f) => /\.(woff2?|ttf|otf|eot)$/i.test(f));
    expect(fontFiles.map((f) => relative(repoRoot, f))).toEqual([]);
    const fontServices = textFiles.filter((f) =>
      /fonts\.googleapis|fonts\.gstatic|use\.typekit|fonts\.bunny/i.test(readFileSync(f, 'utf8')),
    );
    expect(fontServices.map((f) => relative(repoRoot, f))).toEqual([]);
  });
});
