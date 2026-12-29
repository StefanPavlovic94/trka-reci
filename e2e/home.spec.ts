import { expect, test, type Page } from '@playwright/test';

const LEVEL_IDS = ['l1', 'l2', 'l3', 'l4'] as const;

async function openHome(page: Page) {
  await page.goto('./#/');
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

const currentHash = (page: Page) => page.evaluate(() => window.location.hash);

test.describe('home screen', () => {
  test('shows Kiki in the garage, four track maps and the parent gear', async ({ page }) => {
    await openHome(page);
    await expect(page.getByTestId('garage-backdrop')).toBeVisible();
    await expect(page.getByTestId('home-car')).toBeVisible();
    await expect(page.getByTestId('home-car').getByTestId('car')).toBeVisible();
    await expect(page.getByTestId('parent-gear')).toBeVisible();
    await expect(page.locator('[data-testid^="level-card-"]')).toHaveCount(4);

    await expect(page.getByTestId('level-card-l1')).toHaveAttribute('data-locked', 'false');
    await expect(page.getByTestId('level-card-l1').getByTestId('level-lock')).toHaveCount(0);
    for (const id of ['l2', 'l3', 'l4']) {
      const card = page.getByTestId(`level-card-${id}`);
      await expect(card).toHaveAttribute('data-locked', 'true');
      await expect(card.getByTestId('level-lock')).toBeVisible();
    }
  });

  test('tapping the unlocked l1 card goes to #/staza/l1', async ({ page }) => {
    await openHome(page);
    await page.getByTestId('level-card-l1').tap();
    await expect(page).toHaveURL(/#\/staza\/l1$/);
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-route', 'race');
  });

  test('tapping a locked card does not change the hash', async ({ page }) => {
    await openHome(page);
    for (const id of ['l2', 'l3', 'l4']) {
      // Locked cards are aria-disabled, which Playwright's locator.tap() would wait on forever;
      // a raw touch at the card's center is exactly what a child's finger does.
      const card = page.getByTestId(`level-card-${id}`);
      await card.scrollIntoViewIfNeeded();
      const box = (await card.boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const hitsCard = await card.evaluate(
        (el, [px, py]) => el.contains(document.elementFromPoint(px, py)),
        [x, y],
      );
      expect(hitsCard, `the touch lands on level-card-${id}`).toBe(true);
      await page.touchscreen.tap(x, y);
    }
    // Give a (wrong) navigation the chance to happen before asserting that nothing changed.
    await page.waitForTimeout(300);
    expect(await currentHash(page)).toBe('#/');
    await expect(page.getByTestId('home-screen')).toBeVisible();
  });

  test('tapping the car opens the garage placeholder, the back arrow returns home', async ({
    page,
  }) => {
    await openHome(page);
    await page.getByTestId('home-car').tap();
    await expect(page).toHaveURL(/#\/garaza$/);
    const back = page.getByTestId('back');
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute('aria-label', /\S/);
    await back.tap();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByTestId('home-screen')).toBeVisible();
  });

  test('has no visible text and every interactive element has an aria-label', async ({ page }) => {
    await openHome(page);
    const text = await page
      .getByTestId('home-screen')
      .evaluate((el) => (el as HTMLElement).innerText);
    // Only emoji and digits (the car number) are allowed on child screens.
    expect(text).toMatch(/^[\s\d\p{Extended_Pictographic}\u{FE0F}\u{200D}]*$/u);

    const interactive = page
      .getByTestId('home-screen')
      .locator(
        'button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])',
      );
    const count = await interactive.count();
    expect(count).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < count; i++) {
      const label = await interactive.nth(i).getAttribute('aria-label');
      expect(label?.trim(), `element #${i} has no aria-label`).toBeTruthy();
    }
  });

  for (const viewport of [
    { name: 'portrait', width: 412, height: 915 },
    { name: 'landscape', width: 915, height: 412 },
  ]) {
    test(`track cards and the gear are at least 64×64 px (${viewport.name})`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openHome(page);
      const targets = [
        ...LEVEL_IDS.map((id) => page.getByTestId(`level-card-${id}`)),
        page.getByTestId('parent-gear'),
        page.getByTestId('home-car'),
      ];
      for (const target of targets) {
        const box = await target.boundingBox();
        expect(box, 'element is rendered').not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(64);
        expect(box!.height).toBeGreaterThanOrEqual(64);
      }
      // The gear sits in the top-right corner.
      const gear = (await page.getByTestId('parent-gear').boundingBox())!;
      expect(gear.y).toBeLessThan(viewport.height / 4);
      expect(gear.x + gear.width).toBeGreaterThan(viewport.width * 0.75);
    });
  }

  test('reload on #/staza/l1 works on the preview build (no 404)', async ({ page }) => {
    const first = await page.goto('./#/staza/l1');
    expect(first?.status()).toBe(200);
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-route', 'race');
    const reloaded = await page.reload();
    expect(reloaded?.status()).toBe(200);
    await expect(page).toHaveURL(/#\/staza\/l1$/);
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-route', 'race');
  });

  test('an unknown route shows home and normalizes the hash', async ({ page }) => {
    await page.goto('./#/nepoznato');
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
  });
});
