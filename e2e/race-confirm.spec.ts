import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS } from '../src/core/settings/settings';
import { TIMING } from '../src/core/race/raceMachine';
import { E2E_TIME_SCALE, type FakeWindow } from './support/fakes';
import { installFakes, spokenTexts, startLevel } from './support/helpers';

/**
 * Parent's confirmation (T-020, PRD §3.2 and §8): the thumb button, the confirm-only mode (microphone
 * off in the settings) and a denied microphone (non-blocking message for the parent).
 */

interface StatRow {
  wordId: string;
  shown: number;
  recognized: number;
  confirmed: number;
}

/** All statistics rows from IndexedDB (`trka-reci` → `stats`). */
async function readStats(page: Page): Promise<StatRow[]> {
  return page.evaluate(
    () =>
      new Promise<StatRow[]>((resolve, reject) => {
        const open = indexedDB.open('trka-reci');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('stats', 'readonly').objectStore('stats').getAll();
          req.onsuccess = () => {
            db.close();
            resolve(req.result as StatRow[]);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

const startCount = (page: Page) =>
  page.evaluate(() => (window as unknown as FakeWindow).__fakeSpeech.startCount);

/** Dialogs or modal elements anywhere on the page (the child's part never shows any). */
const modals = (page: Page) =>
  page.locator('dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"]');

/** Taps the thumb for each of the 5 flags (each tap raises the next flag), then waits for the trophy. */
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

/** Turns the microphone off in the stored settings before the app loads. */
async function disableMic(page: Page): Promise<void> {
  await page.addInitScript(() =>
    localStorage.setItem('trka.settings', JSON.stringify({ micEnabled: false })),
  );
}

test('l1 finished with 5 taps on the thumb (no speech at all) → trophy; statistics record confirmed', async ({
  page,
}) => {
  await installFakes(page);
  await startLevel(page, 'l1');
  await finishWithThumb(page);

  await expect
    .poll(async () => {
      const stats = await readStats(page);
      return {
        shown: stats.reduce((n, s) => n + s.shown, 0),
        confirmed: stats.reduce((n, s) => n + s.confirmed, 0),
        recognized: stats.reduce((n, s) => n + s.recognized, 0),
      };
    })
    .toEqual({ shown: 5, confirmed: 5, recognized: 0 });
});

test('the thumb is in the bottom left corner, semi-transparent and at least 64×64 px (portrait and landscape)', async ({
  page,
}) => {
  await installFakes(page);
  for (const viewport of [
    { width: 412, height: 915 },
    { width: 915, height: 412 },
  ]) {
    await page.setViewportSize(viewport);
    await startLevel(page, 'l1');
    const thumb = page.getByTestId('parent-confirm');
    await expect(thumb).toBeVisible();
    await expect(thumb).toHaveAttribute('aria-label', 'Potvrdi pokušaj');
    const box = (await thumb.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(64);
    expect(box.height).toBeGreaterThanOrEqual(64);
    // Bottom left corner: inside the viewport, in its left and bottom quarter.
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width / 4);
    expect(box.y).toBeGreaterThanOrEqual(viewport.height * 0.75);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    const opacity = Number(await thumb.evaluate((el) => getComputedStyle(el).opacity));
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(1);
    // The thumb does not cover Kiki.
    const car = (await page.getByTestId('car').boundingBox())!;
    expect(box.x + box.width <= car.x || box.y >= car.y + car.height).toBe(true);
  }
});

test('denied microphone: the mic banner shows, confirmOnly, no dialog/modal, the race finishes with the thumb', async ({
  page,
}) => {
  await installFakes(page, { micDenied: true });
  await startLevel(page, 'l1');
  const root = page.getByTestId('race-screen');

  const banner = page.getByTestId('mic-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toHaveText('Mikrofon nije dostupan. Dodirnite palac kad dete pokuša.');
  await expect(root).toHaveAttribute('data-input-mode', 'confirmOnly');
  await expect(root).toHaveAttribute('data-phase', 'waitingConfirm');
  await expect(modals(page)).toHaveCount(0);

  // The banner does not cover the thumb: the game is not blocked.
  const thumb = (await page.getByTestId('parent-confirm').boundingBox())!;
  const strip = (await banner.boundingBox())!;
  expect(strip.x >= thumb.x + thumb.width || strip.y + strip.height <= thumb.y).toBe(true);

  await finishWithThumb(page);
  await expect(modals(page)).toHaveCount(0);
  // The microphone preflight (getUserMedia) is denied, so no recognition session ever starts
  // (Android would otherwise stack one permission prompt per restarted session).
  expect(await startCount(page)).toBe(0);
});

for (const viewport of [
  { width: 412, height: 915 },
  { width: 915, height: 412 },
]) {
  test(`denied microphone ${viewport.width}×${viewport.height}: the banner is near the bottom and covers neither the thumb nor Kiki`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await installFakes(page, { micDenied: true });
    await startLevel(page, 'l1');
    const banner = page.getByTestId('mic-banner');
    await expect(banner).toBeVisible();
    await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'waitingConfirm');
    const strip = (await banner.boundingBox())!;
    const thumb = (await page.getByTestId('parent-confirm').boundingBox())!;
    const car = (await page.getByTestId('car').boundingBox())!;
    const overlaps = (a: typeof strip, b: typeof strip) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlaps(strip, thumb)).toBe(false);
    expect(overlaps(strip, car)).toBe(false);
    expect(strip.y + strip.height).toBeLessThanOrEqual(viewport.height);
    expect(strip.y).toBeGreaterThanOrEqual(viewport.height * 0.6);
  });
}

test('denied microphone: the banner disappears when tapped', async ({ page }) => {
  await installFakes(page, { micDenied: true });
  await startLevel(page, 'l1');
  await expect(page.getByTestId('mic-banner')).toBeVisible();
  await page.getByTestId('mic-banner').click();
  await expect(page.getByTestId('mic-banner')).toHaveCount(0);
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'waitingConfirm');
});

test('denied microphone: the banner disappears by itself after 6 s', async ({ page }) => {
  await installFakes(page, { micDenied: true });
  await startLevel(page, 'l1');
  await expect(page.getByTestId('mic-banner')).toBeVisible();
  await expect(page.getByTestId('mic-banner')).toHaveCount(0, { timeout: 9_000 });
  await expect(page.getByTestId('parent-confirm')).toBeVisible();
});

test('micEnabled=false: the recognizer never starts, no mic banner, the car waits for the parent; the bubble repeats the word', async ({
  page,
}) => {
  await installFakes(page);
  await disableMic(page);
  await startLevel(page, 'l1');
  const root = page.getByTestId('race-screen');
  await expect(root).toHaveAttribute('data-input-mode', 'confirmOnly');
  await expect(root).toHaveAttribute('data-phase', 'waitingConfirm');
  const before = (await spokenTexts(page)).length;

  // Longer than all attempts with their silences would take in mic mode (scaled).
  const allAttemptsMs = DEFAULT_SETTINGS.maxAttempts * TIMING.silenceMs * E2E_TIME_SCALE;
  await page.waitForTimeout(allAttemptsMs * 2);
  await expect(root).toHaveAttribute('data-phase', 'waitingConfirm');
  await expect(root).toHaveAttribute('data-flag-index', '0');
  await expect(root).toHaveAttribute('data-attempt', '1');
  await expect(page.getByTestId('race-car')).toHaveAttribute('data-position', '0');
  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'false');
  expect((await spokenTexts(page)).length).toBe(before);
  expect(await startCount(page)).toBe(0);
  await expect(page.getByTestId('mic-banner')).toHaveCount(0);

  // A tap on the bubble says the word again and waits again.
  const word = (await spokenTexts(page)).at(-1);
  await page.getByTestId('bubble').click();
  await expect.poll(async () => (await spokenTexts(page)).length).toBe(before + 1);
  expect((await spokenTexts(page)).at(-1)).toBe(word);
  await expect(root).toHaveAttribute('data-phase', 'waitingConfirm');
  await expect(root).toHaveAttribute('data-attempt', '1');

  await finishWithThumb(page);
  expect(await startCount(page)).toBe(0);
  await expect(page.getByTestId('mic-banner')).toHaveCount(0);
});
