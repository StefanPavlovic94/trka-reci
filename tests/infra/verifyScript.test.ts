import { execFileSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from './repoRoot';

const scriptPath = join(repoRoot, 'scripts/verify.sh');
const script = readFileSync(scriptPath, 'utf8');
const lines = script.split('\n');
const chromiumLine = lines.find((l) => l.includes('PW_CHROMIUM_PATH='));

/** Runs only the PW_CHROMIUM_PATH line of verify.sh and prints the resulting value. */
function resolvedChromiumPath(env: Record<string, string>): string {
  const base = { ...process.env };
  delete base.PW_CHROMIUM_PATH;
  return execFileSync(
    'bash',
    ['-c', `set -euo pipefail\n${chromiumLine}\necho "\${PW_CHROMIUM_PATH:-}"`],
    {
      env: { ...base, ...env },
      encoding: 'utf8',
    },
  ).trim();
}

describe('scripts/verify.sh', () => {
  it('is executable and runs with bash strict mode from the repo root', () => {
    expect(() => accessSync(scriptPath, constants.X_OK)).not.toThrow();
    expect(lines[0]).toBe('#!/usr/bin/env bash');
    expect(script).toContain('set -euo pipefail');
    expect(script).toContain('cd "$(dirname "$0")/.."');
  });

  it('runs install, lint, typecheck, unit tests, build and e2e in order', () => {
    const steps = [
      'npm ci',
      'npm run lint',
      'npm run typecheck',
      'npm run test',
      'npm run build',
      'npm run e2e',
    ];
    const positions = steps.map((s) => script.indexOf(s));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('never installs Playwright browsers locally', () => {
    expect(script).not.toMatch(/playwright install/);
  });

  it('keeps an explicitly set PW_CHROMIUM_PATH', () => {
    expect(chromiumLine).toBeDefined();
    expect(resolvedChromiumPath({ PW_CHROMIUM_PATH: '/custom/chrome' })).toBe('/custom/chrome');
  });

  it('sets PW_CHROMIUM_PATH=/opt/pw-browsers/chromium only when that file exists', () => {
    const expected = existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : '';
    expect(resolvedChromiumPath({})).toBe(expected);
  });
});
