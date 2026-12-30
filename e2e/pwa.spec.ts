import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { installFakes, startLevel, waitForListening } from './support/helpers';
import type { FakeWindow } from './support/fakes';

/**
 * PWA (T-037, ADR-0007): the built manifest, service worker registration (installability) and offline
 * play after the first load. Service workers are blocked in the other specs; here they are allowed.
 */

test.use({ serviceWorkers: 'allow' });

const dist = join(import.meta.dirname, '..', 'dist');

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface Manifest {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  lang: string;
  display: string;
  orientation: string;
  theme_color: string;
  icons: ManifestIcon[];
}

/** Width and height from the IHDR chunk of a PNG. */
function pngSize(buf: Buffer): string {
  expect(buf.subarray(1, 4).toString('latin1')).toBe('PNG');
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

/** Loads the app and waits until the service worker is active and controls the page. */
async function loadAndWaitForServiceWorker(page: Page): Promise<void> {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state ?? null))
    .toBe('activated');
}

/** Taps the thumb for each of the 5 flags, then waits for the trophy. */
async function finishWithThumb(page: Page): Promise<void> {
  const root = page.getByTestId('race-screen');
  for (let n = 1; n <= 5; n++) {
    await expect(root).toHaveAttribute('data-flag-index', String(n - 1));
    await expect(root).not.toHaveAttribute('data-phase', /idle|advancing/);
    await page.getByTestId('parent-confirm').click();
    await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'true');
  }
  await expect(root).toHaveAttribute('data-phase', 'finished');
  await expect(page.getByTestId('trophy')).toBeVisible();
}

test('dist/manifest.webmanifest: start_url and scope /trka-reci/, name, 192 and 512 PNG icons present in dist', () => {
  const manifest = JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8')) as Manifest;
  expect(manifest).toMatchObject({
    name: 'Trka reči',
    short_name: 'Trka reči',
    start_url: '/trka-reci/',
    scope: '/trka-reci/',
    lang: 'sr-Latn-RS',
    display: 'standalone',
    orientation: 'any',
    theme_color: '#E53935',
  });
  for (const icon of manifest.icons) {
    expect(icon.type).toBe('image/png');
    const file = join(dist, icon.src);
    expect(existsSync(file), `${icon.src} exists in dist`).toBe(true);
    expect(pngSize(readFileSync(file))).toBe(icon.sizes);
  }
  const sizes = (purpose: string) =>
    manifest.icons.filter((i) => (i.purpose ?? 'any') === purpose).map((i) => i.sizes);
  expect(sizes('any')).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(sizes('maskable')).toContain('512x512');
  expect(existsSync(join(dist, 'generated/apple-touch-icon.png'))).toBe(true);
});

test('installable: manifest link, theme color, apple-touch-icon and a service worker with scope /trka-reci/', async ({
  page,
  baseURL,
}) => {
  await installFakes(page);
  await loadAndWaitForServiceWorker(page);

  const manifestHref = await page
    .locator('link[rel="manifest"]')
    .evaluate((el) => (el as HTMLLinkElement).href);
  expect(manifestHref).toBe(new URL('manifest.webmanifest', baseURL).href);
  const manifest = await page.request.get(manifestHref);
  expect(manifest.ok()).toBe(true);
  expect(((await manifest.json()) as Manifest).start_url).toBe('/trka-reci/');

  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#E53935');
  const touchIcon = await page
    .locator('link[rel="apple-touch-icon"]')
    .evaluate((el) => (el as HTMLLinkElement).href);
  const touchIconResponse = await page.request.get(touchIcon);
  expect(touchIconResponse.ok()).toBe(true);
  expect(pngSize(await touchIconResponse.body())).toBe('180x180');

  const registration = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? { scope: reg.scope, script: reg.active?.scriptURL ?? null } : null;
  });
  expect(registration).toEqual({
    scope: new URL('/trka-reci/', baseURL).href,
    script: new URL('/trka-reci/sw.js', baseURL).href,
  });
});

test('offline after the first load: reload shows the home screen and a race can be played with confirmations', async ({
  page,
  context,
}) => {
  await installFakes(page);
  await loadAndWaitForServiceWorker(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.getByTestId('home-car').getByTestId('car')).toBeVisible();
  // Really offline: the network is unreachable from the page.
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);

  await page.getByTestId('level-card-l1').click();
  await expect(page.getByTestId('race-screen')).toBeVisible();
  await finishWithThumb(page);
});

test("offline race without recognition ('network' error): the game switches to the parent's confirmation with a message for the parent", async ({
  page,
  context,
}) => {
  await installFakes(page);
  await loadAndWaitForServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();

  await startLevel(page, 'l1');
  const root = page.getByTestId('race-screen');
  await expect(root).toHaveAttribute('data-input-mode', 'mic');
  await waitForListening(page);
  // Chrome's speech service is online-only: offline it fails with `network`.
  expect(
    await page.evaluate(() => (window as unknown as FakeWindow).__fakeSpeech.error('network')),
  ).toBeGreaterThan(0);

  await expect(root).toHaveAttribute('data-input-mode', 'confirmOnly');
  await expect(root).toHaveAttribute('data-phase', 'waitingConfirm');
  await expect(page.getByTestId('mic-banner')).toHaveText(
    'Mikrofon nije dostupan. Dodirnite palac kad dete pokuša.',
  );
  await finishWithThumb(page);
});
