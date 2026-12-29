import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDocument } from 'yaml';
import { repoRoot } from './repoRoot';

interface Step {
  name?: string;
  uses?: string;
  run?: string;
  id?: string;
  with?: Record<string, unknown>;
}

interface Job {
  'runs-on': string;
  needs?: string | string[];
  environment?: { name: string; url?: string };
  steps: Step[];
}

interface Workflow {
  on: Record<string, { branches?: string[] } | null>;
  permissions: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress'?: boolean };
  jobs: Record<string, Job>;
}

const source = readFileSync(join(repoRoot, '.github/workflows/deploy.yml'), 'utf8');
const doc = parseDocument(source, { uniqueKeys: true, strict: true });
const workflow = doc.toJS() as Workflow;

describe('.github/workflows/deploy.yml', () => {
  it('is valid YAML without parse errors or warnings', () => {
    expect(doc.errors).toEqual([]);
    expect(doc.warnings).toEqual([]);
  });

  it('runs on push to develop and on workflow_dispatch only', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['push', 'workflow_dispatch']);
    expect(workflow.on.push?.branches).toEqual(['develop']);
  });

  it('has exactly the permissions Pages deploy needs', () => {
    expect(workflow.permissions).toEqual({
      contents: 'read',
      pages: 'write',
      'id-token': 'write',
    });
  });

  it('uses the "pages" concurrency group', () => {
    expect(workflow.concurrency.group).toBe('pages');
  });

  it('build job installs with npm ci, runs the same npm run build as CI and uploads dist', () => {
    const build = workflow.jobs.build;
    expect(build).toBeDefined();
    const uses = build.steps.map((s) => s.uses ?? '');
    const runs = build.steps.map((s) => s.run ?? '');

    expect(uses.some((u) => u.startsWith('actions/checkout@'))).toBe(true);
    const setupNode = build.steps.find((s) => s.uses?.startsWith('actions/setup-node@'));
    expect(setupNode?.with).toMatchObject({ 'node-version': 22, cache: 'npm' });

    const order = [runs.indexOf('npm ci'), runs.indexOf('npm run build')];
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order[0]).toBeLessThan(order[1]);

    const upload = build.steps.find((s) => s.uses?.startsWith('actions/upload-pages-artifact@'));
    expect(upload?.with?.path).toBe('dist');
    expect(build.steps.indexOf(upload as Step)).toBeGreaterThan(order[1]);
  });

  it('CI builds with the same command', () => {
    const ci = readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toMatch(/run: npm run build$/m);
  });

  it('builds with the GitHub Pages base path /trka-reci/', () => {
    const viteConfig = readFileSync(join(repoRoot, 'vite.config.ts'), 'utf8');
    expect(viteConfig).toMatch(/base:\s*'\/trka-reci\/'/);
  });

  it('deploy job depends on build and deploys to the github-pages environment', () => {
    const deploy = workflow.jobs.deploy;
    expect(deploy).toBeDefined();
    expect([deploy.needs].flat()).toContain('build');
    const step = deploy.steps.find((s) => s.uses?.startsWith('actions/deploy-pages@'));
    expect(step).toBeDefined();
    expect(deploy.environment?.name).toBe('github-pages');
    expect(deploy.environment?.url).toBe(`\${{ steps.${step?.id}.outputs.page_url }}`);
  });
});

describe('README.md', () => {
  const readme = readFileSync(join(repoRoot, 'README.md'), 'utf8');

  it('has a Deploy section with the manual Pages prerequisite and the site URL', () => {
    const section = readme.split(/^## /m).find((s) => s.startsWith('Deploy'));
    expect(section).toBeDefined();
    expect(section).toContain('Settings → Pages');
    expect(section).toContain('GitHub Actions');
    expect(section).toContain('https://<owner>.github.io/trka-reci/');
  });
});
