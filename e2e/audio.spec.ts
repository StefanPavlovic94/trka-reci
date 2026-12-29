import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __audioResumeCount?: number;
  }
}

test('the first touch in the app resumes the AudioContext (unlock), only once', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__audioResumeCount = 0;
    const original = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function (this: AudioContext) {
      window.__audioResumeCount = (window.__audioResumeCount ?? 0) + 1;
      return original.call(this);
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  expect(await page.evaluate(() => window.__audioResumeCount)).toBe(0);

  await page.getByTestId('garage-backdrop').tap({ position: { x: 10, y: 10 } });
  await expect.poll(() => page.evaluate(() => window.__audioResumeCount)).toBe(1);

  await page.getByTestId('garage-backdrop').tap({ position: { x: 20, y: 20 } });
  await page.getByTestId('home-car').tap();
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__audioResumeCount)).toBe(1);
  expect(errors).toEqual([]);
});
