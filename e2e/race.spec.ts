import { expect, test, type Page } from '@playwright/test';

const FLAGS = [1, 2, 3, 4, 5] as const;
const VIEWPORTS = [
  { name: 'portrait', width: 412, height: 915 },
  { name: 'landscape', width: 915, height: 412 },
] as const;

async function openRace(page: Page, levelId = 'l1') {
  await page.goto(`./#/staza/${levelId}`);
  await expect(page.getByTestId('race-screen')).toBeVisible();
}

test.describe('race screen (static)', () => {
  test('#/staza/l1 shows the track, 5 lowered flags, the checkered finish and the car at the start', async ({
    page,
  }) => {
    await openRace(page);
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-route', 'race');
    await expect(page.getByTestId('track')).toBeVisible();
    await expect(page.locator('[data-testid^="flag-"][data-raised]')).toHaveCount(5);
    for (const n of FLAGS) {
      await expect(page.getByTestId(`flag-${n}`)).toBeVisible();
      await expect(page.getByTestId(`flag-${n}`)).toHaveAttribute('data-raised', 'false');
    }
    await expect(page.getByTestId('finish-line')).toBeVisible();
    const car = page.getByTestId('car');
    await expect(car).toBeVisible();
    await expect(car).toHaveAttribute('data-state', 'idle');

    // The car's center stands at x = 60 of the 1000-wide track, left of flag 1.
    const track = (await page.getByTestId('track').boundingBox())!;
    const carBox = (await car.boundingBox())!;
    const carCenter = carBox.x + carBox.width / 2;
    expect(Math.abs(carCenter - (track.x + track.width * 0.06))).toBeLessThan(track.width * 0.01);
    const flag1 = (await page.getByTestId('flag-1').boundingBox())!;
    expect(carCenter).toBeLessThan(flag1.x);
    // The car stands on the road, inside the track.
    expect(carBox.y).toBeGreaterThan(track.y);
    expect(carBox.y + carBox.height).toBeLessThanOrEqual(track.y + track.height + 1);
  });

  test('#/staza/l9 (invalid level) redirects to #/', async ({ page }) => {
    await page.goto('./#/staza/l9');
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('race-screen')).toHaveCount(0);
  });

  test('#/staza/l3 (locked level) redirects to #/', async ({ page }) => {
    await page.goto('./#/staza/l3');
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('race-screen')).toHaveCount(0);
    await expect(page.getByTestId('level-card-l3')).toHaveAttribute('data-locked', 'true');
  });

  test('all graphics are inline SVG and there is no visible text', async ({ page }) => {
    await openRace(page);
    const root = page.getByTestId('race-screen');
    await expect(root.locator('img, image, picture, canvas, video, object, embed')).toHaveCount(0);
    expect(await root.locator('svg').count()).toBeGreaterThanOrEqual(2); // track + car

    // No CSS background images anywhere on the screen.
    const backgroundImages = await root.evaluate((el) =>
      [el, ...el.querySelectorAll('*')]
        .map((e) => getComputedStyle(e).backgroundImage)
        .filter((b) => b !== 'none'),
    );
    expect(backgroundImages).toEqual([]);

    // Only the number on the car's side is allowed (as on the home screen).
    const text = await root.evaluate((el) => (el as HTMLElement).innerText);
    expect(text).toMatch(/^[\s\d]*$/);
  });

  for (const viewport of VIEWPORTS) {
    test(`the track fits the screen width without horizontal scrolling (${viewport.name} ${viewport.width}×${viewport.height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openRace(page);

      const scroll = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(scroll.doc).toBeLessThanOrEqual(scroll.client);
      expect(scroll.body).toBeLessThanOrEqual(scroll.client);
      await page.mouse.wheel(300, 0);
      expect(await page.evaluate(() => window.scrollX)).toBe(0);

      // The track keeps its 5:2 proportions, is inside the viewport and fills its width (or height
      // when the screen is too flat).
      const track = (await page.getByTestId('track').boundingBox())!;
      expect(track.x).toBeGreaterThanOrEqual(0);
      expect(track.x + track.width).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(track.y).toBeGreaterThanOrEqual(0);
      expect(track.y + track.height).toBeLessThanOrEqual(viewport.height + 0.5);
      expect(track.width / track.height).toBeCloseTo(2.5, 1);
      expect(track.width).toBeGreaterThanOrEqual(viewport.width * 0.95);

      // Car, all flags and the finish are on screen.
      for (const id of ['car', 'finish-line', ...FLAGS.map((n) => `flag-${n}`)]) {
        const box = (await page.getByTestId(id).boundingBox())!;
        expect(box.x, `${id} left`).toBeGreaterThanOrEqual(-0.5);
        expect(box.x + box.width, `${id} right`).toBeLessThanOrEqual(viewport.width + 0.5);
        expect(box.y, `${id} top`).toBeGreaterThanOrEqual(-0.5);
        expect(box.y + box.height, `${id} bottom`).toBeLessThanOrEqual(viewport.height + 0.5);
      }
    });
  }
});
