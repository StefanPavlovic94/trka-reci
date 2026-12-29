import { defineConfig, devices } from '@playwright/test';

/**
 * Local agents use a preinstalled Chromium (PW_CHROMIUM_PATH, set by scripts/verify.sh).
 * CI installs Playwright's own Chromium (`npx playwright install --with-deps chromium`).
 */
export const chromiumExecutablePath = process.env.PW_CHROMIUM_PATH || undefined;

/**
 * Fake microphone for voice recording in e2e (architecture §13.2): auto-accept the media prompt and
 * feed a synthetic audio device. Speech recognition/synthesis are faked by e2e/support/fakes.ts.
 */
export const fakeMediaArgs = [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
];

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173/trka-reci/',
    trace: 'on-first-retry',
    serviceWorkers: 'block',
    permissions: ['microphone'],
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Pixel 7'],
        launchOptions: {
          executablePath: chromiumExecutablePath,
          args: fakeMediaArgs,
        },
      },
    },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173/trka-reci/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
