import { expect, test, type Page } from '@playwright/test';
import type { FakeWindow } from './support/fakes';
import {
  enterParent,
  holdParentGear,
  installFakes,
  spokenTexts,
  startLevel,
  typePin,
  waitForListening,
} from './support/helpers';

/**
 * Parent gate (T-022, PRD §3.1/§3.4/§8, ADR-0006): hold the gear 3 s, then the PIN (default 1234).
 * The same gate stops a race and goes back to the home screen.
 */

async function openHome(page: Page) {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

const fakeListening = (page: Page) =>
  page.evaluate(() => (window as unknown as FakeWindow).__fakeSpeech.listening);

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test.describe('parent gate', () => {
  test('a short tap on the gear does not open the pin pad; holding 3 s does', async ({ page }) => {
    await openHome(page);
    await page.getByTestId('parent-gear').tap();
    await page.getByTestId('parent-gear').click();
    // A hold that ends too early does nothing either.
    await holdParentGear(page, 1500);
    // Longer than the hold time: a (wrong) timer would have fired by now.
    await page.waitForTimeout(3500);
    await expect(page.getByTestId('pin-pad')).toHaveCount(0);
    await expect(page).toHaveURL(/#\/$/);

    await holdParentGear(page, 3200);
    await expect(page.getByTestId('pin-pad')).toBeVisible();
    for (let d = 0; d <= 9; d++) await expect(page.getByTestId(`pin-key-${d}`)).toBeVisible();
    await expect(page.getByTestId('pin-delete')).toBeVisible();
    await expect(page.getByTestId('pin-cancel')).toBeVisible();

    await page.getByTestId('pin-cancel').click();
    await expect(page.getByTestId('pin-pad')).toHaveCount(0);
    await expect(page).toHaveURL(/#\/$/);
  });

  test("a wrong PIN ('0000') empties the entry and stays out; '1234' opens #/roditelj", async ({
    page,
  }) => {
    await openHome(page);
    await enterParent(page, '0000');
    await expect(page.getByTestId('pin-pad')).toBeVisible();
    await expect(page.getByTestId('pin-entry')).toHaveAttribute('data-length', '0');
    await expect(page.getByTestId('pin-entry')).toHaveAttribute('data-wrong', 'true');
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('parent-home')).toHaveCount(0);

    await typePin(page, '12');
    await expect(page.getByTestId('pin-entry')).toHaveAttribute('data-length', '2');
    await page.getByTestId('pin-delete').click();
    await expect(page.getByTestId('pin-entry')).toHaveAttribute('data-length', '1');
    await typePin(page, '234');

    await expect(page).toHaveURL(/#\/roditelj$/);
    await expect(page.getByTestId('pin-pad')).toHaveCount(0);
    await expect(page.getByTestId('parent-home')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Roditeljski deo' })).toBeVisible();
    for (const name of ['Nivoi i reči', 'Podešavanja', 'Napredak', 'Backup i uvoz', 'O igri']) {
      await expect(page.getByRole('link', { name })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: 'Nazad na igru' })).toBeVisible();
  });

  test('going straight to #/roditelj/podesavanja without the PIN redirects to #/', async ({
    page,
  }) => {
    await page.goto('./#/roditelj/podesavanja');
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-route', 'home');

    // Also from inside the running app.
    await page.evaluate(() => {
      window.location.hash = '#/roditelj';
    });
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('home-screen')).toBeVisible();
  });

  test('a reload ends the parent session', async ({ page }) => {
    await openHome(page);
    await enterParent(page);
    await page.getByRole('link', { name: 'Podešavanja' }).click();
    await expect(page).toHaveURL(/#\/roditelj\/podesavanja$/);
    await page.reload();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('home-screen')).toBeVisible();
  });

  test('on the track: hold + PIN goes to the home screen and stops the race', async ({ page }) => {
    await startLevel(page, 'l1');
    await waitForListening(page);
    await enterParent(page);

    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('race-screen')).toHaveCount(0);
    expect(await fakeListening(page)).toBe(false);
    // Nothing keeps running: no new recognizer start and Kiki says nothing more.
    const spoken = (await spokenTexts(page)).length;
    const starts = await page.evaluate(
      () => (window as unknown as FakeWindow).__fakeSpeech.startCount,
    );
    await page.waitForTimeout(1500);
    expect(await fakeListening(page)).toBe(false);
    expect((await spokenTexts(page)).length).toBe(spoken);
    expect(
      await page.evaluate(() => (window as unknown as FakeWindow).__fakeSpeech.startCount),
    ).toBe(starts);
  });

  test('a wrong PIN on the track keeps the race going', async ({ page }) => {
    await startLevel(page, 'l1');
    await waitForListening(page);
    await enterParent(page, '0000');
    await expect(page.getByTestId('pin-pad')).toBeVisible();
    await page.getByTestId('pin-cancel').click();
    await expect(page).toHaveURL(/#\/staza\/l1$/);
    await expect(page.getByTestId('race-screen')).toBeVisible();
  });

  test("'Nazad na igru' goes to #/ and entering again needs the hold and the PIN", async ({
    page,
  }) => {
    await openHome(page);
    await enterParent(page);
    await expect(page).toHaveURL(/#\/roditelj$/);

    await page.getByRole('button', { name: 'Nazad na igru' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('home-screen')).toBeVisible();

    // The session is gone: the parent area is guarded again (also via the history).
    await page.goForward().catch(() => {});
    await page.evaluate(() => {
      window.location.hash = '#/roditelj';
    });
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('parent-home')).toHaveCount(0);

    // A tap does not open the pad; the full gate does.
    await page.getByTestId('parent-gear').tap();
    await page.waitForTimeout(3500);
    await expect(page.getByTestId('pin-pad')).toHaveCount(0);
    await enterParent(page);
    await expect(page).toHaveURL(/#\/roditelj$/);
    await expect(page.getByTestId('parent-home')).toBeVisible();
  });
});
