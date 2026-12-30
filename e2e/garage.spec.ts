import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEFAULT_WORDS } from '../src/core/content/defaultContent';
import { stretchForTts } from '../src/core/text/normalize';
import { installFakes, playWholeRace, startLevel, storedGarage } from './support/helpers';

/**
 * Garage (T-031, PRD §3.3, architecture §9.3, §10): the child picks the stripe, sticker and horn of
 * the car among the earned rewards; the choice is kept and shown on the home screen and the track.
 */

const L1_WORDS = DEFAULT_WORDS.filter((w) => w.levelId === 'l1').map((w) => ({
  text: w.text,
  spoken: stretchForTts(w.text),
}));

const YELLOW = '#FFD600';

async function finishL1(page: Page): Promise<void> {
  await startLevel(page, 'l1');
  await playWholeRace(page, L1_WORDS);
  await expect(page.getByTestId('trophy')).toBeVisible();
  await page.getByTestId('go-home').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

/** Opens the garage from the home screen (tap on the car). */
async function openGarage(page: Page): Promise<void> {
  await page.getByTestId('home-car').click();
  await expect(page).toHaveURL(/#\/garaza$/);
  await expect(page.getByTestId('garage-screen')).toBeVisible();
}

/** Ids of the visible garage tiles (`garage-item-<id>`), in screen order. */
async function tileIds(page: Page): Promise<string[]> {
  const ids = await page
    .locator('[data-testid^="garage-item-"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!));
  return ids.map((id) => id.replace('garage-item-', ''));
}

const garageCar = (page: Page): Locator => page.getByTestId('garage-car');

/** Every button of the garage is at least 64 × 64 px and labelled; the screen shows no letters. */
async function expectChildFriendly(page: Page): Promise<void> {
  const buttons = page.getByTestId('garage-screen').getByRole('button');
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const button = buttons.nth(i);
    const box = (await button.boundingBox())!;
    const name = (await button.getAttribute('data-testid')) ?? `button ${i}`;
    expect(box.width, name).toBeGreaterThanOrEqual(64);
    expect(box.height, name).toBeGreaterThanOrEqual(64);
    expect((await button.getAttribute('aria-label'))?.trim()).toBeTruthy();
  }
  const text = await page.getByTestId('garage-screen').innerText();
  expect(text).not.toMatch(/\p{L}/u);
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test('without earned rewards the garage shows only the car and the basic horn', async ({
  page,
}) => {
  await page.goto('./#/');
  await openGarage(page);
  expect(await tileIds(page)).toEqual(['horn-basic']);
  await expect(page.getByTestId('garage-item-horn-basic')).toHaveAttribute('data-selected', 'true');
  await expect(garageCar(page).getByTestId('car-stripe')).toHaveCount(0);
  await expectChildFriendly(page);

  await garageCar(page).click(); // plays the basic horn; the screen stays
  await expect(page.getByTestId('garage-screen')).toBeVisible();

  await page.getByTestId('back').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
});

test('after two races: pick decorations, keep them after a reload and see them on the track', async ({
  page,
}) => {
  await page.goto('./#/');
  await finishL1(page); // yellow stripe
  await finishL1(page); // star sticker

  await openGarage(page);
  const yellow = page.getByTestId('garage-item-stripe-yellow');
  const star = page.getByTestId('garage-item-sticker-star');
  // Two reward tiles (plus the empty-slot tiles and the basic horn).
  expect(
    (await tileIds(page)).filter((id) => id.startsWith('stripe-') || id.startsWith('sticker-')),
  ).toEqual(['stripe-yellow', 'sticker-star']);
  await expect(yellow).toBeVisible();
  await expect(star).toBeVisible();
  await expect(yellow).toHaveAttribute('data-selected', 'true');
  await expect(star).toHaveAttribute('data-selected', 'true');
  await expect(garageCar(page).getByTestId('car-stripe')).toHaveAttribute('fill', YELLOW);
  await expectChildFriendly(page);

  // "No stripe" takes the stripe off the car; the yellow stripe tile puts it back.
  await page.getByTestId('garage-item-no-stripe').click();
  await expect(garageCar(page).getByTestId('car-stripe')).toHaveCount(0);
  await expect(page.getByTestId('garage-item-no-stripe')).toHaveAttribute('data-selected', 'true');
  await expect(yellow).toHaveAttribute('data-selected', 'false');
  await yellow.click();
  await expect(garageCar(page).getByTestId('car-stripe')).toHaveAttribute('fill', YELLOW);

  // "No sticker" takes the star off; tapping the star puts it back.
  await page.getByTestId('garage-item-no-sticker').click();
  await expect(garageCar(page).getByTestId('car-sticker')).toHaveCount(0);
  await expect(star).toHaveAttribute('data-selected', 'false');
  await star.click();
  await expect(garageCar(page).getByTestId('car-sticker')).toHaveAttribute('data-sticker', 'star');

  // Final choice: no stripe, the star.
  await page.getByTestId('garage-item-no-stripe').click();
  await expect(garageCar(page).getByTestId('car-stripe')).toHaveCount(0);
  // The screen updates at once and saves in the background: the choice is in IndexedDB before the reload.
  await expect
    .poll(() => storedGarage(page))
    .toEqual({
      earnedRewardIds: ['stripe-yellow', 'sticker-star'],
      stripe: null,
      sticker: 'sticker-star',
      horn: 'horn-basic',
    });

  await page.reload();
  await expect(page.getByTestId('garage-screen')).toBeVisible();
  await expect(page.getByTestId('garage-item-no-stripe')).toHaveAttribute('data-selected', 'true');
  await expect(page.getByTestId('garage-item-sticker-star')).toHaveAttribute(
    'data-selected',
    'true',
  );
  await expect(garageCar(page).getByTestId('car-stripe')).toHaveCount(0);
  await expect(garageCar(page).getByTestId('car')).toHaveAttribute('data-sticker', 'star');

  // Home screen and track show the same choice.
  await page.getByTestId('back').click();
  await expect(page.getByTestId('home-car').getByTestId('car')).toHaveAttribute(
    'data-sticker',
    'star',
  );
  await expect(page.getByTestId('home-car').getByTestId('car-stripe')).toHaveCount(0);
  await startLevel(page, 'l1');
  const raceCar = page.getByTestId('race-car').getByTestId('car');
  await expect(raceCar).toHaveAttribute('data-sticker', 'star');
  await expect(page.getByTestId('race-car').getByTestId('car-stripe')).toHaveCount(0);
});
