import { expect, test, type Locator, type Page } from '@playwright/test';
import { installFakes } from './support/helpers';

const FLAGS = [1, 2, 3, 4, 5] as const;
const PORTRAIT = { name: 'portrait', width: 412, height: 915 } as const;
const LANDSCAPE = { name: 'landscape', width: 915, height: 412 } as const;
const VIEWPORTS = [PORTRAIT, LANDSCAPE] as const;
/** Car center on screen as a fraction of the width (CAR_SCREEN_X in src/ui/components/camera.ts). */
const CAR_SCREEN_X = 0.35;

type Box = { x: number; y: number; width: number; height: number };

/**
 * Opens the track and waits until the race stands still at the start: with the microphone denied the
 * car says the first word and then waits for the parent's confirmation (it never drives on its own),
 * so the layout below is measured with the car at position 0.
 */
async function openRace(page: Page, levelId = 'l1') {
  await page.goto(`./#/staza/${levelId}`);
  await expect(page.getByTestId('race-screen')).toBeVisible();
  await expect(page.getByTestId('race-screen')).toHaveAttribute('data-phase', 'waitingConfirm');
}

test.beforeEach(async ({ page }) => {
  await installFakes(page, { micDenied: true });
});

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox();
  expect(b, 'element has a bounding box').not.toBeNull();
  return b!;
}

/** The whole box lies inside the viewport (±0.5 px). */
function isInside(b: Box, viewport: { width: number; height: number }): boolean {
  return (
    b.x >= -0.5 &&
    b.y >= -0.5 &&
    b.x + b.width <= viewport.width + 0.5 &&
    b.y + b.height <= viewport.height + 0.5
  );
}

/** The box does not intersect the viewport at all. */
function isOutside(b: Box, viewport: { width: number; height: number }): boolean {
  return (
    b.x >= viewport.width || b.y >= viewport.height || b.x + b.width <= 0 || b.y + b.height <= 0
  );
}

/** The page cannot be scrolled in either direction. */
async function expectNoPageScroll(page: Page) {
  const scroll = await page.evaluate(() => ({
    docW: document.documentElement.scrollWidth,
    bodyW: document.body.scrollWidth,
    clientW: document.documentElement.clientWidth,
    docH: document.documentElement.scrollHeight,
    bodyH: document.body.scrollHeight,
    clientH: document.documentElement.clientHeight,
  }));
  expect(scroll.docW).toBeLessThanOrEqual(scroll.clientW);
  expect(scroll.bodyW).toBeLessThanOrEqual(scroll.clientW);
  expect(scroll.docH).toBeLessThanOrEqual(scroll.clientH);
  expect(scroll.bodyH).toBeLessThanOrEqual(scroll.clientH);
  await page.mouse.move(100, 100);
  await page.mouse.wheel(300, 300);
  expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
}

test.describe('race screen layout (car at the start)', () => {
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
    await expect(car).toHaveAttribute('data-state', 'listening');

    await expect(page.getByTestId('race-car')).toHaveAttribute('data-position', '0');

    // The camera keeps the car's center at CAR_SCREEN_X of the width, flag 1 ahead of it, and the
    // car stands on the road.
    const viewport = page.viewportSize()!;
    const carBox = await box(car);
    const carCenter = carBox.x + carBox.width / 2;
    expect(Math.abs(carCenter - CAR_SCREEN_X * viewport.width)).toBeLessThanOrEqual(1);
    const flag1 = await box(page.getByTestId('flag-1'));
    expect(carCenter).toBeLessThan(flag1.x);
    const road = await box(page.getByTestId('track-road'));
    expect(carBox.y + carBox.height).toBeGreaterThan(road.y);
    expect(carBox.y + carBox.height).toBeLessThanOrEqual(road.y + road.height + 1);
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

    // Only the number on the car's side and the picture (emoji) in the word bubble — no letters.
    // The one exception is the microphone message for the parent (T-020): with the denied microphone
    // of this suite it is on screen, so it is checked separately and left out of the child's text.
    await expect(page.getByTestId('mic-banner')).toHaveText(
      'Mikrofon nije dostupan. Dodirnite palac kad dete pokuša.',
    );
    const text = await root.evaluate((el) => {
      const banner = el.querySelector<HTMLElement>('[data-testid="mic-banner"]');
      return (el as HTMLElement).innerText.replace(banner?.innerText ?? '', '');
    });
    expect(text).not.toMatch(/\p{L}/u);
    const bubbleText = await page.getByTestId('bubble').innerText();
    expect(text.replace(bubbleText, '')).toMatch(/^[\s\d]*$/);
  });

  test('portrait 412×915: Kiki is big and the camera shows a part of the track', async ({
    page,
  }) => {
    await page.setViewportSize(PORTRAIT);
    await openRace(page);

    const car = await box(page.getByTestId('car'));
    expect(car.width).toBeGreaterThanOrEqual(0.4 * PORTRAIT.width);
    expect(isInside(car, PORTRAIT), 'car inside the viewport').toBe(true);
    expect(isInside(await box(page.getByTestId('flag-1')), PORTRAIT), 'flag-1 inside').toBe(true);

    // A camera, not the whole track: something further down the track is off screen.
    const far = await Promise.all(
      ['flag-4', 'flag-5', 'finish-line'].map(async (id) =>
        isOutside(await box(page.getByTestId(id)), PORTRAIT),
      ),
    );
    expect(far.some(Boolean), 'flag-4, flag-5 or the finish is off screen').toBe(true);

    // Grass below the road (room for the parent's thumb button, T-020).
    const road = await box(page.getByTestId('track-road'));
    expect(PORTRAIT.height - (road.y + road.height)).toBeGreaterThanOrEqual(0.15 * PORTRAIT.height);
  });

  test('landscape 915×412: Kiki is big and flag 1 (whole pole with the pennant) is on screen', async ({
    page,
  }) => {
    await page.setViewportSize(LANDSCAPE);
    await openRace(page);

    const car = await box(page.getByTestId('car'));
    expect(car.width).toBeGreaterThanOrEqual(0.25 * LANDSCAPE.width);
    expect(isInside(car, LANDSCAPE), 'car inside the viewport').toBe(true);
    expect(isInside(await box(page.getByTestId('flag-1')), LANDSCAPE), 'flag-1 inside').toBe(true);
    expect(isInside(await box(page.getByTestId('flag-1-pennant')), LANDSCAPE)).toBe(true);
  });

  for (const viewport of VIEWPORTS) {
    test(`no page scrolling and no empty parts of the screen (${viewport.name} ${viewport.width}×${viewport.height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openRace(page);

      await expectNoPageScroll(page);

      // The camera window covers the whole viewport …
      const stage = await box(page.getByTestId('race-viewport'));
      expect(stage.x).toBeLessThanOrEqual(0.5);
      expect(stage.y).toBeLessThanOrEqual(0.5);
      expect(stage.x + stage.width).toBeGreaterThanOrEqual(viewport.width - 0.5);
      expect(stage.y + stage.height).toBeGreaterThanOrEqual(viewport.height - 0.5);
      // … and the world layer covers the whole camera window.
      const world = await box(page.getByTestId('race-world'));
      expect(world.x).toBeLessThanOrEqual(stage.x + 0.5);
      expect(world.y).toBeLessThanOrEqual(stage.y + 0.5);
      expect(world.x + world.width).toBeGreaterThanOrEqual(stage.x + stage.width - 0.5);
      expect(world.y + world.height).toBeGreaterThanOrEqual(stage.y + stage.height - 0.5);
      // The track SVG fills the world layer.
      const track = await box(page.getByTestId('track'));
      expect(Math.abs(track.x - world.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(track.width - world.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(track.height - world.height)).toBeLessThanOrEqual(1);
    });
  }

  test('turning the screen 412×915 → 915×412 recomputes the camera without a reload', async ({
    page,
  }) => {
    await page.setViewportSize(PORTRAIT);
    await openRace(page);
    await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
    expect((await box(page.getByTestId('car'))).width).toBeGreaterThanOrEqual(0.4 * PORTRAIT.width);

    await page.setViewportSize(LANDSCAPE);
    await expect
      .poll(async () => {
        const car = await box(page.getByTestId('car'));
        return car.width >= 0.25 * LANDSCAPE.width && isInside(car, LANDSCAPE);
      })
      .toBe(true);
    const car = await box(page.getByTestId('car'));
    expect(car.width).toBeLessThanOrEqual(0.3 * LANDSCAPE.width); // the landscape scale, not portrait
    expect(Math.abs(car.x + car.width / 2 - CAR_SCREEN_X * LANDSCAPE.width)).toBeLessThanOrEqual(1);
    expect(
      await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
    ).toBe(true);
    await expect(page.getByTestId('race-car')).toHaveAttribute('data-position', '0');
    await expectNoPageScroll(page);
  });
});
