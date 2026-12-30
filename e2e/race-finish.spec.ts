import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEFAULT_WORDS } from '../src/core/content/defaultContent';
import { stretchForTts } from '../src/core/text/normalize';
import { installFakes, playWholeRace, spokenTexts, startLevel } from './support/helpers';

/**
 * The finish (T-019, PRD §3.2 and §8): a whole race with fake recognition → trophy → the next level
 * unlocked on the home screen (and still unlocked after a reload).
 */

const L1_WORDS = DEFAULT_WORDS.filter((w) => w.levelId === 'l1').map((w) => ({
  text: w.text,
  spoken: stretchForTts(w.text),
}));

type Box = { x: number; y: number; width: number; height: number };
type Viewport = { width: number; height: number };

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  expect(b, 'element has a bounding box').not.toBeNull();
  return b!;
}

function isInside(b: Box, v: Viewport): boolean {
  return (
    b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= v.width + 0.5 && b.y + b.height <= v.height + 0.5
  );
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Whether the topmost element at the center of `testId`'s box belongs to that element. */
async function isOnTop(page: Page, testId: string): Promise<boolean> {
  return page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return hit !== null && (el === hit || el.contains(hit));
  }, testId);
}

test.beforeEach(async ({ page }) => {
  await installFakes(page);
});

test('5 successes on l1 → trophy with fanfare and praise, home button → l2 unlocked, also after a reload', async ({
  page,
}) => {
  await page.goto('./#/');
  await expect(page.getByTestId('level-card-l2')).toHaveAttribute('data-locked', 'true');

  await startLevel(page, 'l1');
  await playWholeRace(page, L1_WORDS);

  await expect(page.getByTestId('trophy')).toBeVisible();
  // The first finished race brings the first reward (details in rewards.spec.ts).
  await expect(page.getByTestId('reward-new')).toBeVisible();
  // Praise with the car's name after the fanfare (FINISH_DONE: sfx fanfare + speakPhrase).
  await expect
    .poll(async () => (await spokenTexts(page)).at(-1))
    .toBe('Bravo! Kiki je stigao na cilj!');
  expect((await spokenTexts(page)).some((t) => t.includes('Kiki'))).toBe(true);

  await page.getByTestId('go-home').click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.getByTestId('level-card-l2')).toHaveAttribute('data-locked', 'false');
  await expect(page.getByTestId('level-card-l3')).toHaveAttribute('data-locked', 'true');

  await page.reload();
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.getByTestId('level-card-l2')).toHaveAttribute('data-locked', 'false');

  // The newly unlocked level can be played.
  await page.getByTestId('level-card-l2').click();
  await expect(page).toHaveURL(/#\/staza\/l2$/);
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-level-id', 'l2');
});

test('racing l1 again after finishing works and keeps l2 unlocked', async ({ page }) => {
  await startLevel(page, 'l1');
  await playWholeRace(page, L1_WORDS);
  await page.getByTestId('go-home').click();
  await expect(page.getByTestId('level-card-l2')).toHaveAttribute('data-locked', 'false');

  // A fresh race: car back at the start, flags down, no trophy.
  await startLevel(page, 'l1');
  await expect(page.getByTestId('race-car')).toHaveAttribute('data-position', '0');
  await expect(page.getByTestId('flag-1')).toHaveAttribute('data-raised', 'false');
  await expect(page.getByTestId('trophy')).toHaveCount(0);

  await playWholeRace(page, L1_WORDS);
  await expect(page.getByTestId('trophy')).toBeVisible();
  await page.getByTestId('go-home').click();
  await expect(page.getByTestId('level-card-l2')).toHaveAttribute('data-locked', 'false');

  await page.reload();
  await expect(page.getByTestId('level-card-l2')).toHaveAttribute('data-locked', 'false');
});

for (const viewport of [
  { name: 'portrait', width: 412, height: 915 },
  { name: 'landscape', width: 915, height: 412 },
] as const) {
  test(`${viewport.name} ${viewport.width}×${viewport.height}: at the finish the camera followed the car; trophy, new reward and home button are on top of the track`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await startLevel(page, 'l1');
    await playWholeRace(page, L1_WORDS);
    await expect(page.getByTestId('race-car')).toHaveAttribute('data-position', '6');

    await expect(page.getByTestId('trophy')).toBeVisible();
    await expect(page.getByTestId('go-home')).toBeVisible();
    await expect
      .poll(async () => {
        const car = await box(page.getByTestId('car'));
        const finish = await box(page.getByTestId('finish-line'));
        const trophy = await box(page.getByTestId('trophy'));
        const home = await box(page.getByTestId('go-home'));
        const reward = await box(page.getByTestId('reward-new'));
        return {
          carInside: isInside(car, viewport),
          finishInside: isInside(finish, viewport),
          trophyInside: isInside(trophy, viewport),
          homeInside: isInside(home, viewport),
          rewardInside: isInside(reward, viewport),
          // The finish overlay stays clear of Kiki.
          trophyOverCar: overlaps(trophy, car),
          homeOverCar: overlaps(home, car),
          rewardOverCar: overlaps(reward, car),
          // Nothing of the track covers them.
          trophyOnTop: await isOnTop(page, 'trophy'),
          homeOnTop: await isOnTop(page, 'go-home'),
          rewardOnTop: await isOnTop(page, 'reward-new'),
          rewardOnTop: await isOnTop(page, 'reward-new'),
        };
      })
      .toEqual({
        carInside: true,
        finishInside: true,
        trophyInside: true,
        homeInside: true,
        rewardInside: true,
        trophyOverCar: false,
        homeOverCar: false,
        rewardOverCar: false,
        trophyOnTop: true,
        homeOnTop: true,
        rewardOnTop: true,
      });

    // A big touch target (≥ 64 px, architecture §10).
    const home = await box(page.getByTestId('go-home'));
    expect(Math.min(home.width, home.height)).toBeGreaterThanOrEqual(64);
  });
}
