import { expect, test } from '@playwright/test';
import { enterParent, installFakes } from './support/helpers';

/**
 * "O igri" (T-028, PRD §1 and §3.4, architecture §10): a short guide for the parent with the
 * mandatory sentence about the speech therapist; reachable only through the parent gate.
 */

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test('the parent menu opens "O igri" with the guide and the speech therapist sentence', async ({
  page,
}) => {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await enterParent(page);
  await expect(page.getByTestId('parent-home')).toBeVisible();
  await page.getByRole('link', { name: 'O igri' }).click();
  await expect(page).toHaveURL(/#\/roditelj\/o-igri$/);

  const about = page.getByTestId('parent-about');
  await expect(about).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'O igri' })).toBeVisible();
  await expect(about).toContainText('Igra je dodatak vežbama, ne zamena za logopeda.');

  // Parent confirmation (thumb), voice recording and privacy.
  const thumb = page.getByRole('region', { name: 'Roditeljska potvrda (palac)' });
  await expect(thumb).toContainText('palc');
  const recording = page.getByRole('region', { name: 'Snimanje vašeg glasa' });
  await expect(recording).toContainText('Snimi');
  await expect(recording).toContainText('ne zvuči dobro');
  const privacy = page.getByRole('region', { name: 'Privatnost' });
  await expect(privacy).toContainText('Sve ostaje na ovom uređaju');
  await expect(privacy).toContainText('servis browsera');
  const gate = page.getByRole('region', { name: 'Roditeljski deo i PIN' });
  await expect(gate).toContainText('zaboravite PIN');

  // No horizontal scroll on the phone viewport.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // Back arrow → parent menu.
  await page.getByTestId('back').click();
  await expect(page).toHaveURL(/#\/roditelj$/);
  await expect(page.getByTestId('parent-home')).toBeVisible();
});

test('going straight to #/roditelj/o-igri without the PIN redirects to #/', async ({ page }) => {
  await page.goto('./#/roditelj/o-igri');
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.getByTestId('parent-about')).toHaveCount(0);
  await expect(page.getByText('Igra je dodatak vežbama, ne zamena za logopeda.')).toHaveCount(0);

  // Also from inside the running app.
  await page.evaluate(() => {
    window.location.hash = '#/roditelj/o-igri';
  });
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.getByTestId('parent-about')).toHaveCount(0);
});
