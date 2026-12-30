import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_WORDS } from '../src/core/content/defaultContent';
import { stretchForTts } from '../src/core/text/normalize';
import { installFakes, playWholeRace, startLevel } from './support/helpers';

/**
 * Rewards (T-029, architecture §9.3, ADR-0005): every finished race grants the next reward of the
 * catalog; a new stripe goes on the car right away and the garage is kept in IndexedDB.
 */

const L1_WORDS = DEFAULT_WORDS.filter((w) => w.levelId === 'l1').map((w) => ({
  text: w.text,
  spoken: stretchForTts(w.text),
}));

const YELLOW = '#FFD600';

/** The garage saved in IndexedDB (`meta` store, key `garage`). */
function storedGarage(page: Page): Promise<unknown> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('trka-reci');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction('meta', 'readonly').objectStore('meta').get('garage');
          req.onsuccess = () => {
            db.close();
            resolve(req.result);
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

async function finishL1(page: Page): Promise<void> {
  await startLevel(page, 'l1');
  await playWholeRace(page, L1_WORDS);
  await expect(page.getByTestId('trophy')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test('the first finished race shows the yellow stripe on the trophy screen and puts it on the car', async ({
  page,
}) => {
  await page.goto('./#/');
  await expect(page.getByTestId('home-car').getByTestId('car-stripe')).toHaveCount(0);

  await finishL1(page);
  const reward = page.getByTestId('reward-new');
  await expect(reward).toBeVisible();
  await expect(reward).toHaveAttribute('data-reward-id', 'stripe-yellow');
  await expect(reward).toHaveAttribute('data-reward-kind', 'stripe');
  await expect(reward.getByTestId('reward-stripe')).toHaveAttribute('fill', YELLOW);
  await expect(reward.getByRole('img', { name: 'Nova traka' })).toBeVisible();

  await page.getByTestId('go-home').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.getByTestId('home-car').getByTestId('car-stripe')).toHaveAttribute(
    'fill',
    YELLOW,
  );
});

test('after a reload the earned reward is still in the garage (and on the car)', async ({
  page,
}) => {
  await finishL1(page);
  await expect(page.getByTestId('reward-new')).toHaveAttribute('data-reward-id', 'stripe-yellow');
  await page.getByTestId('go-home').click();

  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.getByTestId('home-car').getByTestId('car-stripe')).toHaveAttribute(
    'fill',
    YELLOW,
  );
  expect(await storedGarage(page)).toEqual({
    earnedRewardIds: ['stripe-yellow'],
    stripe: 'stripe-yellow',
    sticker: null,
    horn: 'horn-basic',
  });
});

test('the second race grants the star sticker; the third a horn that plays when tapped', async ({
  page,
}) => {
  await finishL1(page);
  await page.getByTestId('go-home').click();

  await finishL1(page);
  await expect(page.getByTestId('reward-new')).toHaveAttribute('data-reward-id', 'sticker-star');
  await expect(
    page.getByTestId('reward-new').getByRole('img', { name: 'Nova nalepnica' }),
  ).toBeVisible();
  await page.getByTestId('go-home').click();
  await expect(page.getByTestId('home-car').getByTestId('car-sticker-slot')).toHaveAttribute(
    'data-sticker',
    'star',
  );

  await finishL1(page);
  await expect(page.getByTestId('reward-new')).toHaveAttribute('data-reward-id', 'horn-high');
  const horn = page.getByRole('button', { name: 'Nova truba' });
  await expect(horn).toBeVisible();
  // A big touch target once the pop-in animation is over (≥ 64 px, architecture §10).
  await expect
    .poll(async () => {
      const size = (await horn.boundingBox())!;
      return Math.min(size.width, size.height);
    })
    .toBeGreaterThanOrEqual(64);
  await horn.click(); // plays the horn; the screen stays on the trophy
  await expect(page.getByTestId('trophy')).toBeVisible();

  await expect
    .poll(() => storedGarage(page))
    .toEqual({
      earnedRewardIds: ['stripe-yellow', 'sticker-star', 'horn-high'],
      stripe: 'stripe-yellow',
      sticker: 'sticker-star',
      horn: 'horn-basic',
    });
});
