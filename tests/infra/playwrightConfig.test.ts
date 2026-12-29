import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadConfig() {
  vi.resetModules();
  return import('../../playwright.config');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('playwright.config.ts', () => {
  it('uses PW_CHROMIUM_PATH as the Chromium executable when set', async () => {
    vi.stubEnv('PW_CHROMIUM_PATH', '/opt/some/chrome');
    const { default: config } = await loadConfig();
    const project = config.projects?.find((p) => p.name === 'chromium');
    expect(project?.use?.launchOptions?.executablePath).toBe('/opt/some/chrome');
  });

  it('falls back to the default Playwright browser when PW_CHROMIUM_PATH is not set', async () => {
    vi.stubEnv('PW_CHROMIUM_PATH', '');
    const { default: config } = await loadConfig();
    const project = config.projects?.find((p) => p.name === 'chromium');
    expect(project?.use?.launchOptions?.executablePath).toBeUndefined();
  });

  it('serves the production build on 4173 under /trka-reci/ with a Pixel 7 viewport', async () => {
    const { default: config } = await loadConfig();
    expect(config.use?.baseURL).toBe('http://localhost:4173/trka-reci/');
    expect(config.use?.serviceWorkers).toBe('block');
    const webServer = Array.isArray(config.webServer) ? config.webServer[0] : config.webServer;
    expect(webServer?.command).toBe('npm run build && npm run preview -- --port 4173 --strictPort');
    const project = config.projects?.find((p) => p.name === 'chromium');
    expect(project?.use?.isMobile).toBe(true);
    expect(project?.use?.defaultBrowserType).toBe('chromium');
  });

  it('grants the microphone and launches Chromium with a fake media device (T-017)', async () => {
    const { default: config } = await loadConfig();
    const project = config.projects?.find((p) => p.name === 'chromium');
    const permissions = [...(config.use?.permissions ?? []), ...(project?.use?.permissions ?? [])];
    expect(permissions).toContain('microphone');
    const args = project?.use?.launchOptions?.args ?? [];
    expect(args).toContain('--use-fake-ui-for-media-stream');
    expect(args).toContain('--use-fake-device-for-media-stream');
  });
});
