import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from './repoRoot';

interface Step {
  name?: string;
  uses?: string;
  run?: string;
  if?: string;
  with?: Record<string, unknown>;
}

interface Workflow {
  on: Record<string, { branches?: string[] } | null>;
  jobs: Record<string, { steps: Step[] }>;
}

const workflow = parse(
  readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8'),
) as Workflow;
const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);
const runs = steps.map((s) => s.run ?? '');

describe('.github/workflows/ci.yml', () => {
  it('runs on pull_request and on push to develop', () => {
    expect(Object.keys(workflow.on)).toContain('pull_request');
    expect(workflow.on.push?.branches).toEqual(['develop']);
  });

  it('uses Node 22 with npm cache', () => {
    const setupNode = steps.find((s) => s.uses?.startsWith('actions/setup-node@'));
    expect(setupNode?.with).toMatchObject({ 'node-version': 22, cache: 'npm' });
  });

  it('runs install, lint, typecheck, unit, build, Chromium install and e2e in order', () => {
    const expected = [
      'npm ci',
      'npm run lint',
      'npm run typecheck',
      'npm run test',
      'npm run build',
      'npx playwright install --with-deps chromium',
      'npm run e2e',
    ];
    const indices = expected.map((cmd) => runs.indexOf(cmd));
    expect(indices.every((i) => i >= 0)).toBe(true);
    expect([...indices].sort((a, b) => a - b)).toEqual(indices);
  });

  it('uploads the Playwright report when the job fails', () => {
    const upload = steps.find((s) => s.uses?.startsWith('actions/upload-artifact@'));
    expect(upload?.if).toBe('failure()');
    expect(String(upload?.with?.path)).toContain('playwright-report');
  });
});
